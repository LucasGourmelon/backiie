import { q, q1, type Row } from '../db.js';
import { getConfig } from './core.js';
import { OVERDUE_GRACE_MS } from './laps.js';
import type { AuthUser } from './http.js';

function computeRunners(event: Row) {
  const runnersRaw = q('SELECT * FROM runners ORDER BY bib');

  const lapRows = q(
    `SELECT runner_id, lap, point, occurred_at, challenge_success FROM passages ORDER BY occurred_at ASC`,
  );
  const perRunner = new Map<string, Map<number, { start?: string; end?: string; ok?: number | null }>>();
  const lastAt = new Map<string, string>();
  for (const p of lapRows) {
    const m = perRunner.get(p.runner_id) ?? new Map();
    const o = m.get(p.lap) ?? {};
    if (p.point === 'Départ') o.start ??= p.occurred_at;
    else if (o.end === undefined) { o.end = p.occurred_at; o.ok = p.challenge_success; }
    m.set(p.lap, o);
    perRunner.set(p.runner_id, m);
    if (!lastAt.get(p.runner_id) || lastAt.get(p.runner_id)! < p.occurred_at) lastAt.set(p.runner_id, p.occurred_at);
  }

  const runners = runnersRaw.map((r: Row) => {
    const m = perRunner.get(r.id) ?? new Map();
    const laps = [...m.entries()].sort((a, b) => a[0] - b[0]).map(([lap, v]) => ({
      lap, start: v.start ?? null, end: v.end ?? null, challenge_success: v.ok ?? null,
      minutes: v.start && v.end ? Math.round(((Date.parse(v.end) - Date.parse(v.start)) / 60000) * 100) / 100 : null,
    }));
    const cur = m.get(event.current_lap);
    return {
      ...r,
      laps,
      laps_done: laps.filter((l) => l.end).length,
      started_current: !!cur?.start,
      arrived_current: !!cur?.end,
      last_passage_at: lastAt.get(r.id) ?? null,
    };
  });

  return runners;
}

export function overdueMs(event: Row): number {
  const end = event.lap_started_at && !event.finished ? Date.parse(event.lap_started_at) + event.interval_minutes * 60000 : null;
  return end && Date.now() - end > OVERDUE_GRACE_MS ? Date.now() - end : 0;
}

export function buildState(user: AuthUser) {
  const event = getConfig();
  const runners = computeRunners(event);
  const passages = q('SELECT * FROM passages ORDER BY created_at DESC, rowid DESC LIMIT 500');
  return {
    me: user,
    overdue_ms: overdueMs(event),
    serverTime: new Date().toISOString(),
    event,
    runners,
    passages,
    challenges: q('SELECT * FROM lap_challenges ORDER BY lap'),
    rules: {
      teamMin: event.team_min,
      teamMax: event.team_max,
      relay: 'Dans une équipe, les membres sont triés par dossard ; pour la boucle n, le membre d’indice (n − 1) mod taille court.',
    },
  };
}

/** Données publiques (page /live, sans connexion) : aucun identifiant interne, compte, e-mail ni saisie détaillée. */
export function buildPublicState() {
  const e = getConfig();
  const runners = computeRunners(e).map((r) => ({
    id: r.bib, bib: r.bib, name: r.name, participation: r.participation, team_name: r.team_name, status: r.status,
    dnf_lap: r.dnf_lap, frozen_laps: r.frozen_laps, laps_done: r.laps_done,
    started_current: r.started_current, arrived_current: r.arrived_current, last_passage_at: r.last_passage_at,
    laps: r.laps.map((l: Row) => ({ lap: l.lap, start: l.start, end: l.end, minutes: l.minutes })),
  }));
  return {
    serverTime: new Date().toISOString(),
    overdue_ms: overdueMs(e),
    event: {
      name: e.name, location: e.location, distance_km: e.distance_km, event_date: e.event_date, start_time: e.start_time,
      current_lap: e.current_lap, max_laps: e.max_laps, interval_minutes: e.interval_minutes,
      lap_started_at: e.lap_started_at, finished: e.finished,
    },
    challenge: q1('SELECT description FROM lap_challenges WHERE lap = ?', e.current_lap)?.description ?? null,
    runners,
  };
}
