import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Activity, ChevronDown, ChevronUp, CircleX, Flag, Footprints, Play, Search } from 'lucide-react';
import { Bib, Btn, Card, Empty, LapTimer, ModeBadge, Status } from '../ui';
import { fmtMin, fmtTime, norm } from '../lib';
import type { EventCfg, Runner } from '../types';

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Tableau de bord de course partagé entre l'écran connecté et la page publique /live. */
export default function LiveBoard({ runners, event, overdueMs, challenge }: { runners: Runner[]; event: EventCfg; overdueMs: number; challenge?: string | null }) {
  const stats = useMemo(() => ({
    expected: runners.filter((r) => r.status === 'En course').length,
    arrived: runners.filter((r) => r.status === 'En course' && r.arrived_current).length,
    on: runners.filter((r) => r.status === 'En course' && r.started_current && !r.arrived_current).length,
    dnf: runners.filter((r) => r.status !== 'En course').length,
  }), [runners]);

  const fastest = useMemo(
    () => runners.flatMap((r) => r.laps.filter((l) => l.minutes != null).map((l) => ({ r, lap: l.lap, m: l.minutes! })))
      .sort((a, b) => a.m - b.m).slice(0, 8),
    [runners],
  );
  const solo = useMemo(() => runners.filter((r) => r.participation === 'solo')
    .map((r) => ({ r, ms: r.laps.filter((l) => l.minutes != null).map((l) => l.minutes!) }))
    .filter((x) => x.ms.length).map((x) => ({ r: x.r, a: avg(x.ms) })).sort((a, b) => a.a - b.a), [runners]);
  const teams = useMemo(() => {
    const map = new Map<string, number[]>();
    runners.filter((r) => r.participation === 'team').forEach((r) => {
      const arr = map.get(r.team_name!) ?? [];
      r.laps.forEach((l) => l.minutes != null && arr.push(l.minutes));
      map.set(r.team_name!, arr);
    });
    return [...map.entries()].filter(([, v]) => v.length).map(([t, v]) => ({ t, a: avg(v) })).sort((a, b) => a.a - b.a);
  }, [runners]);

  return (
    <div className="stack">
      {overdueMs > 0 && (
        <div className="alert error" role="alert">La boucle {event.current_lap} est dépassée de {Math.round(overdueMs / 60000)} min : la clôture est en attente de validation par le chronométrage.</div>
      )}

      <div className="grid5">
        <div className="stat-card"><div className="lbl"><Activity size={14} aria-hidden="true" /> Boucle courante</div>
          <div className="val lime">{event.current_lap}<span className="muted small"> / {event.max_laps}</span></div>
          <LapTimer ev={event} /></div>
        <Stat icon={<Footprints size={14} aria-hidden="true" />} label="Coureurs attendus" value={stats.expected} />
        <Stat icon={<Flag size={14} aria-hidden="true" />} label="Arrivés" value={stats.arrived} cls="good" />
        <Stat icon={<Play size={14} aria-hidden="true" />} label="En course" value={stats.on} cls="lime" />
        <Stat icon={<CircleX size={14} aria-hidden="true" />} label="DNF" value={stats.dnf} cls="grey" />
      </div>

      {challenge && <div className="alert ok">Défi de la boucle {event.current_lap} : <b>{challenge}</b></div>}

      <RunnersCard runners={runners} />

      <div className="grid2">
        <Card title="Boucles les plus rapides">
          {fastest.length ? (
            <ol className="rank">{fastest.map((f, i) => (
              <li key={i}><div><span><Bib r={f.r} /> {f.r.name} <span className="muted small">· boucle {f.lap}</span></span><b>{fmtMin(f.m)}</b></div></li>
            ))}</ol>
          ) : <Empty>Aucune boucle terminée pour l’instant.</Empty>}
        </Card>
        <div className="stack">
          <Card title="Temps moyens · Solo">
            {solo.length ? <ol className="rank">{solo.map((x) => <li key={x.r.id}><div><span><Bib r={x.r} /> {x.r.name}</span><b>{fmtMin(x.a)}</b></div></li>)}</ol> : <Empty>Pas encore de temps.</Empty>}
          </Card>
          <Card title="Temps moyens · Équipe">
            {teams.length ? <ol className="rank">{teams.map((x) => <li key={x.t}><div><span>{x.t}</span><b>{fmtMin(x.a)}</b></div></li>)}</ol> : <Empty>Pas encore de temps.</Empty>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, cls = '' }: { icon: ReactNode; label: string; value: number; cls?: string }) {
  return <div className="stat-card"><div className="lbl">{icon} {label}</div><div className={'val ' + cls}>{value}</div></div>;
}

function RunnersCard({ runners }: { runners: Runner[] }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const list = useMemo(() => {
    const t = norm(search.trim());
    return t ? runners.filter((r) => norm(`${r.bib} ${r.name} ${r.team_name ?? ''}`).includes(t)) : runners;
  }, [runners, search]);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <Card title="Coureurs" sub="Mise à jour en direct"
      action={<label className="search"><Search size={16} aria-hidden="true" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Dossard, nom ou équipe…" aria-label="Rechercher un coureur" /></label>}>
      <div className="table-wrap" style={{ margin: '-19px' }}>
        <table>
          <thead><tr><th>Dossard</th><th>Coureur</th><th>Participation</th><th>Boucles</th><th>Dernier passage</th><th>État</th><th>Temps</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <Fragment key={r.id}>
                <tr className={r.status !== 'En course' ? 'dnf' : ''}>
                  <td><Bib r={r} /></td><td>{r.name}</td><td><ModeBadge r={r} /></td>
                  <td>{r.laps_done}{r.status !== 'En course' && r.frozen_laps != null ? ` (fig. ${r.frozen_laps})` : ''}</td>
                  <td>{fmtTime(r.last_passage_at)}</td><td><Status r={r} /></td>
                  <td><Btn size="small" onClick={() => toggle(r.id)} aria-expanded={open.has(r.id)}>
                    {open.has(r.id) ? <>Masquer <ChevronUp size={14} aria-hidden="true" /></> : <>Voir <ChevronDown size={14} aria-hidden="true" /></>}</Btn></td>
                </tr>
                {open.has(r.id) && (
                  <tr><td colSpan={7} style={{ background: '#ffffff05' }}>
                    {r.laps.length || r.dnf_lap ? (
                      <table style={{ minWidth: 0 }}>
                        <thead><tr><th>Boucle</th><th>Départ</th><th>Arrivée</th><th>Temps de boucle</th></tr></thead>
                        <tbody>
                          {r.laps.map((l) => (
                            <tr key={l.lap}><td>{l.lap}</td><td>{fmtTime(l.start)}</td><td>{fmtTime(l.end)}</td>
                              <td>{l.minutes != null ? fmtMin(l.minutes) : r.status === 'DNF' && r.dnf_lap === l.lap ? 'DNF' : '—'}</td></tr>
                          ))}
                          {r.status === 'DNF' && r.dnf_lap && !r.laps.some((l) => l.lap === r.dnf_lap) && (
                            <tr><td>{r.dnf_lap}</td><td>—</td><td>—</td><td>DNF</td></tr>
                          )}
                        </tbody>
                      </table>
                    ) : <span className="muted">Aucun passage.</span>}
                  </td></tr>
                )}
              </Fragment>
            ))}
            {!list.length && <tr><td colSpan={7}><Empty>{runners.length ? 'Aucun coureur ne correspond.' : 'Aucun coureur inscrit.'}</Empty></td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export type { EventCfg };
