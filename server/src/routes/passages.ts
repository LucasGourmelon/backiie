import { Router } from 'express';
import { z } from 'zod';
import { q, q1, run, tx, type Row } from '../db.js';
import { auth, HttpError, parse, roles } from '../lib/http.js';
import { audit, getConfig, nowIso, notify, officialStart, setLapStart, relayRunner, toIso, uuid } from '../lib/core.js';
import { settleLoop } from '../lib/laps.js';

export const passagesRouter = Router();
const staff = [auth, roles('organisateur', 'chrono')] as const;

function checkRunnerCanBePunched(runner: Row, lap: number, role: string) {
  if (runner.status === 'Disqualifié') throw new HttpError(409, 'Ce coureur est disqualifié.');
  if (runner.status === 'DNF' && role !== 'organisateur')
    throw new HttpError(409, 'Un organisateur doit réinscrire ce coureur avant une saisie.');
  const relay = relayRunner(runner, lap);
  if (relay.id !== runner.id)
    throw new HttpError(409, `Relais : la boucle ${lap} de l’équipe ${runner.team_name} est courue par ${relay.name} (dossard ${relay.bib}).`);
}

function insertPassage(userId: string, role: string, runnerId: string, lap: number, point: 'Départ' | 'Arrivée', opts: { occurred_at?: string; challenge_success?: boolean; confirm_duplicate?: boolean }) {
  const cfg = getConfig();
  if (cfg.finished) throw new HttpError(409, 'La course est terminée.');
  if (lap > cfg.current_lap) throw new HttpError(400, 'Cette boucle n’a pas encore commencé.');
  const runner = q1('SELECT * FROM runners WHERE id = ?', runnerId);
  if (!runner) throw new HttpError(404, 'Coureur introuvable.');
  checkRunnerCanBePunched(runner, lap, role);
  const start = officialStart(cfg, lap);
  if (!start) throw new HttpError(409, 'Démarre le timer avant de pointer les passages.', 'timer_not_started');
  let occurred: string, official: string | null = null, success: number | null = null;
  if (point === 'Départ') {
    if (q1("SELECT 1 FROM passages WHERE runner_id = ? AND lap = ? AND point = 'Départ'", runnerId, lap))
      throw new HttpError(409, 'Un départ existe déjà pour ce coureur sur cette boucle.');
    official = start;
    occurred = official;
  } else {
    if (lap !== cfg.current_lap && role !== 'organisateur')
      throw new HttpError(409, 'Seul un organisateur peut saisir une arrivée sur une boucle terminée.');
    if (typeof opts.challenge_success !== 'boolean') throw new HttpError(400, 'Le résultat du défi est obligatoire pour une arrivée.');
    if (!q1("SELECT 1 FROM passages WHERE runner_id = ? AND lap = ? AND point = 'Départ'", runnerId, lap))
      throw new HttpError(409, `Aucun départ enregistré pour ${runner.name} sur la boucle ${lap} : pointe d’abord son départ.`, 'no_departure');
    if (!opts.confirm_duplicate && q1("SELECT 1 FROM passages WHERE runner_id = ? AND lap = ? AND point = 'Arrivée'", runnerId, lap))
      throw new HttpError(409, 'Une arrivée est déjà enregistrée pour ce coureur sur cette boucle.', 'duplicate_arrival');
    success = opts.challenge_success ? 1 : 0;
    occurred = opts.occurred_at ? toIso(opts.occurred_at) : nowIso();
    if (Date.parse(occurred) < Date.parse(start)) throw new HttpError(400, 'L’arrivée ne peut pas précéder le départ.');
  }
  const id = uuid();
  run(
    `INSERT INTO passages (id, runner_id, lap, point, occurred_at, official_start_at, created_by, created_at, challenge_success)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    id, runnerId, lap, point, occurred, official, userId, nowIso(), success,
  );
  return q1('SELECT * FROM passages WHERE id = ?', id)!;
}

passagesRouter.post('/passages', ...staff, (req, res) => {
  const b = parse(
    z.object({
      runner_id: z.string().min(1), lap: z.coerce.number().int().min(1).max(10),
      point: z.enum(['Départ', 'Arrivée']),
      occurred_at: z.string().datetime({ offset: true }).optional(),
      challenge_success: z.boolean().optional(),
      confirm_duplicate: z.boolean().optional(),
    }),
    req.body,
  );
  const p = tx(() => insertPassage(req.user!.id, req.user!.role, b.runner_id, b.lap, b.point, b));
  notify('passage');
  res.status(201).json(p);
});

passagesRouter.post('/passages/batch-departure', ...staff, (req, res) => {
  const { runner_ids } = parse(z.object({ runner_ids: z.array(z.string()).min(1).max(500) }), req.body);
  const result = tx(() => {
    const cfg = getConfig();
    if (cfg.finished) throw new HttpError(409, 'La course est terminée.');
    const official = officialStart(cfg, cfg.current_lap);
    if (!official) throw new HttpError(409, 'Démarre le timer avant de pointer les départs.');
    const groupAt = nowIso();
    let created = 0, skipped = 0;
    for (const id of runner_ids) {
      const r = q1('SELECT * FROM runners WHERE id = ?', id);
      if (!r || r.status !== 'En course' || relayRunner(r, cfg.current_lap).id !== r.id
        || q1("SELECT 1 FROM passages WHERE runner_id = ? AND lap = ? AND point = 'Départ'", id, cfg.current_lap)) { skipped++; continue; }
      run(
        `INSERT INTO passages (id, runner_id, lap, point, occurred_at, official_start_at, created_by, created_at, challenge_success)
         VALUES (?,?,?,?,?,?,?,?,NULL)`,
        uuid(), id, cfg.current_lap, 'Départ', official, official, req.user!.id, groupAt,
      );
      created++;
    }
    audit(req.user!.id, 'passage.batch_departure', 'lap', String(cfg.current_lap), undefined, { created, skipped });
    return { created, skipped, official_start_at: official };
  });
  notify('passage');
  res.status(201).json(result);
});

passagesRouter.patch('/passages/:id', ...staff, (req, res) => {
  const b = parse(
    z.object({
      occurred_at: z.string().datetime({ offset: true }).optional(),
      challenge_success: z.boolean().optional(),
      correction_note: z.string().trim().min(2).max(200),
    }),
    req.body,
  );
  const cur = q1('SELECT * FROM passages WHERE id = ?', req.params.id);
  if (!cur) throw new HttpError(404, 'Passage introuvable.');
  if (req.user!.role !== 'organisateur' && cur.created_by !== req.user!.id)
    throw new HttpError(403, 'Tu ne peux corriger que tes propres saisies.');
  if (b.challenge_success !== undefined && cur.point !== 'Arrivée') throw new HttpError(400, 'Le défi ne concerne que les arrivées.');
  if (b.occurred_at && cur.point === 'Départ')
    throw new HttpError(400, 'Pour corriger un départ, corrige le départ officiel de la boucle (page Organisation).');
  if (b.occurred_at) {
    const t = Date.parse(toIso(b.occurred_at));
    const start = officialStart(getConfig(), cur.lap);
    if (start && t < Date.parse(start)) throw new HttpError(400, 'L’arrivée ne peut pas précéder le départ de la boucle.');
    if (t > Date.now() + 60000) throw new HttpError(400, 'L’arrivée ne peut pas être dans le futur.');
  }
  tx(() => {
    run(
      `UPDATE passages SET occurred_at = ?, challenge_success = ?, corrected_at = ?, corrected_by = ?, correction_note = ?,
         official_start_at = CASE WHEN point = 'Départ' AND ? IS NOT NULL THEN ? ELSE official_start_at END WHERE id = ?`,
      b.occurred_at ? toIso(b.occurred_at) : cur.occurred_at,
      b.challenge_success === undefined ? cur.challenge_success : b.challenge_success ? 1 : 0,
      nowIso(), req.user!.id, b.correction_note,
      b.occurred_at ? toIso(b.occurred_at) : null, b.occurred_at ? toIso(b.occurred_at) : null, cur.id,
    );
    audit(req.user!.id, 'passage.correct', 'passage', cur.id, cur, q1('SELECT * FROM passages WHERE id = ?', cur.id));
  });
  notify('passage');
  res.json(q1('SELECT * FROM passages WHERE id = ?', cur.id));
});

/** `?group=1` : annule toute la saisie groupée (même auteur, même instant), p. ex. un départ groupé. */
passagesRouter.delete('/passages/:id', ...staff, (req, res) => {
  const cur = q1('SELECT * FROM passages WHERE id = ?', req.params.id);
  if (!cur) throw new HttpError(404, 'Passage introuvable.');
  if (req.user!.role !== 'organisateur') {
    const last = q1('SELECT id, created_at FROM passages WHERE created_by = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', req.user!.id);
    if (cur.created_by !== req.user!.id || !last || last.created_at !== cur.created_at)
      throw new HttpError(403, 'Tu ne peux annuler que ta dernière saisie.');
  }
  const rows: Row[] = req.query.group === '1' && cur.created_by
    ? q('SELECT * FROM passages WHERE created_by = ? AND created_at = ?', cur.created_by, cur.created_at)
    : [cur];
  tx(() => {
    for (const r of rows) {
      run('DELETE FROM passages WHERE id = ?', r.id);
      audit(req.user!.id, 'passage.delete', 'passage', r.id, r);
    }
  });
  notify('passage');
  res.json({ ok: true, deleted: rows.length });
});

passagesRouter.post('/laps/start', ...staff, (req, res) => {
  tx(() => {
    const cfg = getConfig();
    if (cfg.finished) throw new HttpError(409, 'La course est terminée.');
    if (officialStart(cfg, cfg.current_lap)) throw new HttpError(409, 'Le timer de cette boucle est déjà lancé.');
    const now = nowIso();
    setLapStart(cfg.current_lap, now);
    run('UPDATE event_config SET lap_started_at = ?, updated_at = ? WHERE id = 1', now, now);
    audit(req.user!.id, 'lap.start', 'lap', String(cfg.current_lap), undefined, { started_at: now });
  });
  notify('lap');
  res.json(getConfig());
});

/** Corrige l'heure officielle de départ de la boucle courante (et celle des départs déjà pointés). */
passagesRouter.patch('/laps/start', ...staff, (req, res) => {
  const b = parse(z.object({ started_at: z.string().datetime({ offset: true }), note: z.string().trim().min(2).max(200) }), req.body);
  tx(() => {
    const cfg = getConfig();
    const prev = officialStart(cfg, cfg.current_lap);
    if (!prev) throw new HttpError(409, 'Le timer de cette boucle n’est pas lancé.');
    const iso = toIso(b.started_at);
    if (Date.parse(iso) > Date.now() + 60000) throw new HttpError(400, 'L’heure de départ ne peut pas être dans le futur.');
    setLapStart(cfg.current_lap, iso);
    run('UPDATE event_config SET lap_started_at = ?, updated_at = ? WHERE id = 1', iso, nowIso());
    run("UPDATE passages SET occurred_at = ?, official_start_at = ?, corrected_at = ?, corrected_by = ?, correction_note = ? WHERE lap = ? AND point = 'Départ'",
      iso, iso, nowIso(), req.user!.id, b.note, cfg.current_lap);
    audit(req.user!.id, 'lap.start_correct', 'lap', String(cfg.current_lap), { started_at: prev }, { started_at: iso, note: b.note });
  });
  notify('lap'); notify('passage');
  res.json(getConfig());
});

passagesRouter.post('/laps/finalize', ...staff, (req, res) => {
  const cfg = getConfig();
  if (!cfg.finished && !officialStart(cfg, cfg.current_lap))
    throw new HttpError(409, 'Le timer de la boucle n’est pas lancé : rien à finaliser.', 'timer_not_started');
  res.json(settleLoop(false, req.user!.id));
});

