import { q, q1, run, tx } from '../db.js';
import { HttpError } from './http.js';
import { audit, getConfig, setLapStart, notify, nowIso, relayRunner, teamMembers } from './core.js';

export function settleLoop(auto: boolean, actorId: string | null) {
  const summary = tx(() => {
    const cfg = getConfig();
    if (cfg.finished) throw new HttpError(409, 'La course est terminée.');
    const lap = cfg.current_lap;

    const arrivals = q(
      `SELECT p.runner_id, MIN(p.occurred_at) AS t FROM passages p JOIN runners r ON r.id = p.runner_id
       WHERE p.lap = ? AND p.point = 'Arrivée' AND r.status <> 'Disqualifié' GROUP BY p.runner_id ORDER BY t`, lap,
    );
    const arrived = new Set(arrivals.map((a) => a.runner_id));

    const dnf = new Set<string>();
    const doneTeams = new Set<string>();
    for (const r of q("SELECT * FROM runners WHERE status = 'En course'")) {
      if (r.participation === 'solo' || !r.team_name) {
        if (!arrived.has(r.id)) dnf.add(r.id);
      } else if (!doneTeams.has(r.team_name)) {
        doneTeams.add(r.team_name);
        const relay = relayRunner(r, lap);
        if (!arrived.has(relay.id)) {
          for (const m of teamMembers(r.team_name)) if (m.status === 'En course') dnf.add(m.id);
        }
      }
    }
    for (const id of dnf) {
      const frozen = q1<{ n: number }>(
        "SELECT COUNT(DISTINCT lap) AS n FROM passages WHERE runner_id = ? AND point = 'Arrivée'", id,
      )!.n;
      run("UPDATE runners SET status = 'DNF', dnf_lap = ?, frozen_laps = ? WHERE id = ?", lap, frozen, id);
    }

    if (lap >= cfg.max_laps) {
      run('UPDATE event_config SET finished = 1, lap_started_at = NULL, updated_at = ? WHERE id = 1', nowIso());
    } else {
      const next = auto && cfg.lap_started_at
        ? new Date(Date.parse(cfg.lap_started_at) + cfg.interval_minutes * 60000).toISOString()
        : nowIso();
      setLapStart(lap + 1, next);
      run('UPDATE event_config SET current_lap = ?, lap_started_at = ?, updated_at = ? WHERE id = 1', lap + 1, next, nowIso());
    }
    const result = { arrived: arrived.size, dnf: dnf.size };
    audit(auto ? null : actorId, auto ? 'lap.auto_finalize' : 'lap.finalize', 'lap', String(lap), undefined, result);
    return result;
  });
  notify('lap');
  return summary;
}

export const OVERDUE_GRACE_MS = 2 * 60 * 1000;
const warned = new Set<number>();

/** Vérifie toutes les 5 s si la boucle courante doit être clôturée automatiquement. */
export function startAutoLapChecker() {
  return setInterval(() => {
    try {
      const cfg = getConfig();
      if (cfg.finished || !cfg.lap_started_at) return;
      const end = Date.parse(cfg.lap_started_at) + cfg.interval_minutes * 60000;
      if (Date.now() < end) return;
      // Serveur interrompu ou en retard : la boucle s'est déroulée sans saisie possible. On ne clôture pas
      // automatiquement (tout le monde passerait en DNF) : un humain vérifie puis finalise.
      if (Date.now() - end > OVERDUE_GRACE_MS) {
        if (!warned.has(cfg.current_lap)) { warned.add(cfg.current_lap); console.warn(`[laps] boucle ${cfg.current_lap} dépassée : clôture automatique suspendue.`); }
        return;
      }
      // relecture sous transaction : un autre déclenchement a pu passer entre-temps
      const fresh = getConfig();
      if (fresh.current_lap !== cfg.current_lap || fresh.finished) return;
      settleLoop(true, null);
      console.log(`[laps] boucle ${cfg.current_lap} clôturée automatiquement`);
    } catch (e) {
      console.error('[laps] clôture automatique échouée', e);
    }
  }, 5000);
}
