import { useEffect, useMemo } from 'react';
import { Flag, Footprints, Play, CircleX } from 'lucide-react';
import { Bib, LapTimer } from '../ui';
import { fmtMin, PUBLIC_HOST } from '../lib';
import { usePublicLive } from '../usePublicLive';
import type { EventCfg, Runner } from '../types';

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Infinity);
const ROWS = 9;

/** Écran de salle : une seule page 16:9, sans défilement, qui s'adapte à la taille de l'écran. */
export default function ScreenLive() {
  const { data, offline } = usePublicLive();
  useEffect(() => { document.title = 'BACK’IIE — Écran'; }, []);

  const runners = data?.runners ?? [];
  const ranking = useMemo(() => [...runners].sort((a, b) => {
    const live = Number(b.status === 'En course') - Number(a.status === 'En course');
    if (live) return live;
    if (b.laps_done !== a.laps_done) return b.laps_done - a.laps_done;
    const t = avg(a.laps.flatMap((l) => (l.minutes != null ? [l.minutes] : []))) - avg(b.laps.flatMap((l) => (l.minutes != null ? [l.minutes] : [])));
    return Number.isFinite(t) && t !== 0 ? t : a.bib.localeCompare(b.bib, 'fr', { numeric: true });
  }), [runners]);
  const fastest = useMemo(
    () => runners.flatMap((r) => r.laps.filter((l) => l.minutes != null).map((l) => ({ r, lap: l.lap, m: l.minutes! }))).sort((a, b) => a.m - b.m).slice(0, 4),
    [runners],
  );

  if (!data) return <div className="screen-wrap"><div className="loading">Chargement…</div></div>;
  const ev = data.event as EventCfg;
  const inRace = runners.filter((r) => r.status === 'En course').length;
  const arrived = runners.filter((r) => r.status === 'En course' && r.arrived_current).length;
  const dnf = runners.length - inRace;
  const stateOf = (r: Runner) => (r.status !== 'En course' ? r.status : r.arrived_current ? 'Arrivé' : r.started_current ? 'En course' : 'À confirmer');
  const shown = ranking.slice(0, ROWS);

  return (
    <div className="screen-wrap">
      <div className="screen">
        <header className="sc-head">
          <img src="/logo-backyard.png" alt="BACK'IIE" />
          <h1>Course en direct</h1>
          <div className="sc-url">{PUBLIC_HOST}</div>
        </header>

        <div className="sc-body">
          <section className="sc-left">
            <div className="sc-stats">
              <div className="sc-stat"><span><Footprints aria-hidden="true" /> En course</span><b className="lime">{inRace}</b></div>
              <div className="sc-stat"><span><Flag aria-hidden="true" /> Arrivés</span><b className="good">{arrived}</b></div>
              <div className="sc-stat"><span><Play aria-hidden="true" /> Sur le parcours</span><b>{runners.filter((r) => r.status === 'En course' && r.started_current && !r.arrived_current).length}</b></div>
              <div className="sc-stat"><span><CircleX aria-hidden="true" /> DNF</span><b className="grey">{dnf}</b></div>
            </div>
            <table className="sc-table">
              <thead><tr><th>#</th><th>Dossard</th><th>Coureur</th><th>Boucles</th><th>Dernier temps</th><th>État</th></tr></thead>
              <tbody>
                {shown.map((r, i) => {
                  const last = [...r.laps].reverse().find((l) => l.minutes != null);
                  return (
                    <tr key={r.id} className={r.status !== 'En course' ? 'dnf' : ''}>
                      <td>{i + 1}</td><td><Bib r={r} /></td>
                      <td className="nm">{r.name}{r.team_name ? <small> · {r.team_name}</small> : null}</td>
                      <td>{r.laps_done}</td><td>{last ? fmtMin(last.minutes) : '—'}</td><td>{stateOf(r)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {runners.length > ROWS && <p className="sc-more">+ {runners.length - ROWS} autres coureurs sur {PUBLIC_HOST}</p>}
          </section>

          <aside className="sc-right">
            <div className="sc-card sc-lap">
              <span>Boucle</span>
              <b>{ev.current_lap}<small> / {ev.max_laps}</small></b>
              <LapTimer ev={ev} />
              {data.overdue_ms > 0 && <p className="sc-warn">Clôture en attente de validation</p>}
            </div>
            {data.challenge && <div className="sc-card sc-challenge"><span>Défi de la boucle</span><b>{data.challenge}</b></div>}
            <div className="sc-card">
              <span>Boucles les plus rapides</span>
              {fastest.length ? (
                <ol>{fastest.map((f, i) => <li key={i}><Bib r={f.r} /><em>{f.r.name}</em><b>{fmtMin(f.m)}</b></li>)}</ol>
              ) : <p className="sc-empty">Aucune boucle terminée.</p>}
            </div>
            <div className="sc-card sc-qr">
              <img src="/qr-live.png" alt={`QR code vers ${PUBLIC_HOST}`} />
              <div><span>Suis la course en direct</span><b>{PUBLIC_HOST}</b></div>
            </div>
          </aside>
        </div>
        {offline && <div className="sc-offline">Connexion perdue — nouvelle tentative…</div>}
      </div>
    </div>
  );
}
