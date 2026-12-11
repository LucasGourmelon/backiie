import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q, q1, run, tx } from '../db.js';
import { auth, HttpError, parse, roles } from '../lib/http.js';
import { audit, getConfig, nowIso, notify, uuid } from '../lib/core.js';
import { buildState } from '../lib/state.js';

export const adminRouter = Router();
const orga = [auth, roles('organisateur')] as const;
const ROLES = ['organisateur', 'chrono', 'participant'] as const;

adminRouter.get('/health', (_req, res) => {
  try {
    q1('SELECT 1');
    res.json({ ok: true, db: true });
  } catch {
    res.status(500).json({ ok: false, db: false });
  }
});

adminRouter.get('/state', auth, (req, res) => {
  res.json(buildState(req.user!));
});

adminRouter.patch('/event', ...orga, (req, res) => {
  const b = parse(
    z.object({
      name: z.string().trim().min(1).max(100), event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      start_time: z.string().regex(/^\d{2}:\d{2}$/), location: z.string().trim().max(120),
      distance_km: z.number().gt(0).max(1000), max_laps: z.number().int().min(1).max(10),
      interval_minutes: z.number().int().min(1).max(1440), team_min: z.number().int().min(2).max(3),
      team_max: z.number().int().min(2).max(3),
      current_lap: z.number().int().min(1).max(10), finished: z.boolean(),
    }).partial(),
    req.body,
  );
  const cur = getConfig();
  const next = { ...cur, ...b };
  if (next.team_max < next.team_min) throw new HttpError(400, 'La taille maximale d’équipe doit être ≥ au minimum.');
  if (next.current_lap > next.max_laps) throw new HttpError(400, 'La boucle courante dépasse le nombre de boucles.');
  run(
    `UPDATE event_config SET name=?, event_date=?, start_time=?, location=?, distance_km=?, max_laps=?, interval_minutes=?, team_min=?, team_max=?,
       current_lap=?, finished=?, updated_at=? WHERE id = 1`,
    next.name, next.event_date, next.start_time, next.location, next.distance_km, next.max_laps, next.interval_minutes, next.team_min, next.team_max,
    next.current_lap, next.finished, nowIso(),
  );
  audit(req.user!.id, 'event.update', 'event', '1', cur, getConfig());
  notify('event');
  res.json(getConfig());
});
