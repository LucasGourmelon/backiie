import { Router } from 'express';
import { z } from 'zod';
import { q, q1, run, tx } from '../db.js';
import { auth, HttpError, parse, roles } from '../lib/http.js';
import { audit, getConfig, nowIso, notify, uuid } from '../lib/core.js';
import { applyImport, buildTemplate, parseWorkbook, planImport } from '../lib/importer.js';

export const runnersRouter = Router();
const orga = [auth, roles('organisateur')] as const;

const bib = z.string().trim().min(1).max(12);
const rname = z.string().trim().min(2).max(100);
const team = z.string().trim().min(1).max(80);
const laps = z.coerce.number().int().min(1).max(10);

runnersRouter.post('/runners', ...orga, (req, res) => {
  const b = parse(
    z.object({ bib, name: rname, participation: z.enum(['solo', 'team']), team_name: team.nullish(), target_laps: laps.default(1) }),
    req.body,
  );
  if (b.participation === 'team' && !b.team_name) throw new HttpError(400, 'Nom d’équipe obligatoire pour un coureur en équipe.');
  const id = uuid();
  run(
    'INSERT INTO runners (id, bib, name, participation, team_name, target_laps, created_at) VALUES (?,?,?,?,?,?,?)',
    id, b.bib, b.name, b.participation, b.participation === 'team' ? b.team_name : null, b.target_laps, nowIso(),
  );
  audit(req.user!.id, 'runner.create', 'runner', id, undefined, b);
  notify('runner');
  res.status(201).json(q1('SELECT * FROM runners WHERE id = ?', id));
});

runnersRouter.post('/teams', ...orga, (req, res) => {
  const b = parse(
    z.object({
      team_name: team, target_laps: laps.default(1),
      members: z.array(z.object({ bib, name: rname })).min(2).max(3),
    }),
    req.body,
  );
  const cfg = getConfig();
  if (b.members.length < cfg.team_min || b.members.length > cfg.team_max)
    throw new HttpError(400, `Une équipe compte de ${cfg.team_min} à ${cfg.team_max} membres.`);
  if (new Set(b.members.map((m) => m.bib)).size !== b.members.length) throw new HttpError(400, 'Dossards en double.');
  tx(() => {
    if (q1('SELECT 1 FROM runners WHERE team_name = ?', b.team_name)) throw new HttpError(409, 'Cette équipe existe déjà.');
    for (const m of b.members)
      run(
        'INSERT INTO runners (id, bib, name, participation, team_name, target_laps, created_at) VALUES (?,?,?,?,?,?,?)',
        uuid(), m.bib, m.name, 'team', b.team_name, b.target_laps, nowIso(),
      );
    audit(req.user!.id, 'team.create', 'runner', null, undefined, b);
  });
  notify('runner');
  res.status(201).json({ ok: true });
});

runnersRouter.get('/runners/import/template', ...orga, async (_req, res, next) => {
  try {
    const buf = await buildTemplate();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="modele-coureurs.xlsx"');
    res.send(buf);
  } catch (e) { next(e); }
});

runnersRouter.post('/runners/import', ...orga, async (req, res, next) => {
  try {
    const b = parse(
      z.object({ file_base64: z.string().min(10), dry_run: z.boolean().default(true), existing: z.enum(['skip', 'update']).default('skip') }),
      req.body,
    );
    const rows = await parseWorkbook(Buffer.from(b.file_base64, 'base64'));
    const plan = planImport(rows, b.existing);
    const errors = plan.filter((p) => p.action === 'error').length;
    if (b.dry_run) return void res.json({ dry_run: true, rows: plan, errors });
    const result = applyImport(plan, req.user!.id);
    notify('runner');
    res.json({ dry_run: false, rows: plan, errors: 0, ...result });
  } catch (e) { next(e); }
});

runnersRouter.patch('/runners/:id', ...orga, (req, res) => {
  const b = parse(
    z.object({
      name: rname.optional(), participation: z.enum(['solo', 'team']).optional(), team_name: team.nullish(),
      target_laps: laps.optional(), status: z.enum(['En course', 'DNF', 'Disqualifié']).optional(),
    }),
    req.body,
  );
  const cur = q1('SELECT * FROM runners WHERE id = ?', req.params.id);
  if (!cur) throw new HttpError(404, 'Coureur introuvable.');
  const participation = b.participation ?? cur.participation;
  const teamName = participation === 'solo' ? null : (b.team_name ?? cur.team_name);
  if (participation === 'team' && !teamName) throw new HttpError(400, 'Nom d’équipe obligatoire.');
  const status = b.status ?? cur.status;
  let dnfLap = cur.dnf_lap, frozen = cur.frozen_laps;
  if (status === 'En course') { dnfLap = null; frozen = null; }
  else if (status !== cur.status) {
    dnfLap = getConfig().current_lap;
    frozen = q1<{ n: number }>("SELECT COUNT(DISTINCT lap) AS n FROM passages WHERE runner_id = ? AND point = 'Arrivée'", cur.id)!.n;
  }
  run(
    'UPDATE runners SET name = ?, participation = ?, team_name = ?, target_laps = ?, status = ?, dnf_lap = ?, frozen_laps = ? WHERE id = ?',
    b.name ?? cur.name, participation, teamName, b.target_laps ?? cur.target_laps, status, dnfLap, frozen, cur.id,
  );
  const after = q1('SELECT * FROM runners WHERE id = ?', cur.id);
  audit(req.user!.id, 'runner.update', 'runner', cur.id, cur, after);
  notify('runner');
  res.json(after);
});

runnersRouter.delete('/runners/:id', ...orga, (req, res) => {
  const cur = q1('SELECT * FROM runners WHERE id = ?', req.params.id);
  if (!cur) throw new HttpError(404, 'Coureur introuvable.');
  const used = q1('SELECT COUNT(*) AS n FROM passages WHERE runner_id = ?', cur.id)!.n;
  if (used > 0) throw new HttpError(409, 'Ce coureur a déjà un historique (passages) : suppression impossible.');
  run('DELETE FROM runners WHERE id = ?', cur.id);
  audit(req.user!.id, 'runner.delete', 'runner', cur.id, cur);
  notify('runner');
  res.json({ ok: true });
});

runnersRouter.put('/challenges/:lap', ...orga, (req, res) => {
  const lap = parse(laps, req.params.lap);
  const { description } = parse(z.object({ description: z.string().trim().max(200) }), req.body);
  if (!description) run('DELETE FROM lap_challenges WHERE lap = ?', lap);
  else run('INSERT INTO lap_challenges (lap, description) VALUES (?,?) ON CONFLICT(lap) DO UPDATE SET description = excluded.description', lap, description);
  audit(req.user!.id, 'challenge.set', 'lap_challenge', String(lap), undefined, { description });
  notify('event');
  res.json({ lap, description });
});

