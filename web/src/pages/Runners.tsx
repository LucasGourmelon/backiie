import { Fragment, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../store';
import { Bib, Btn, Card, ModeBadge, PageHead, Status } from '../ui';
import { fmtMin, fmtTime } from '../lib';

export default function Runners() {
  const { state } = useApp();
  const { runners } = state!;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="stack">
      <PageHead eyebrow="INSCRITS · CHRONOS" title="Coureurs & temps"
        desc="État des participants et temps détaillés par boucle." />
      <Card title="Table des temps par boucle">
        <div className="table-wrap" style={{ margin: '-19px' }}>
          <table>
            <thead><tr><th>Dossard</th><th>Coureur</th><th>Participation</th><th>État</th><th>Boucles terminées</th><th>Détails</th></tr></thead>
            <tbody>
              {runners.map((r) => (
                <Fragment key={r.id}>
                  <tr className={r.status !== 'En course' ? 'dnf' : ''}>
                    <td><Bib r={r} /></td><td>{r.name}</td><td><ModeBadge r={r} /></td><td><Status r={r} /></td>
                    <td>{r.laps_done}</td>
                    <td><Btn size="small" onClick={() => toggle(r.id)}>{open.has(r.id) ? <>Masquer <ChevronUp size={14} aria-hidden="true" /></> : <>Voir les temps <ChevronDown size={14} aria-hidden="true" /></>}</Btn></td>
                  </tr>
                  {open.has(r.id) && (
                    <tr key={r.id + 'd'}><td colSpan={6} style={{ background: '#ffffff05' }}>
                      <table style={{ minWidth: 0 }}>
                        <thead><tr><th>Boucle</th><th>Départ officiel</th><th>Arrivée</th><th>Temps de boucle</th></tr></thead>
                        <tbody>
                          {r.laps.map((l) => (
                            <tr key={l.lap}>
                              <td>{l.lap}</td><td>{fmtTime(l.start)}</td><td>{fmtTime(l.end)}</td>
                              <td>{l.minutes != null ? fmtMin(l.minutes) : r.status === 'DNF' && r.dnf_lap === l.lap ? 'DNF' : '—'}</td>
                            </tr>
                          ))}
                          {r.status === 'DNF' && r.dnf_lap && !r.laps.some((l) => l.lap === r.dnf_lap) && (
                            <tr><td>{r.dnf_lap}</td><td>—</td><td>—</td><td>DNF</td></tr>
                          )}
                          {!r.laps.length && !(r.status === 'DNF' && r.dnf_lap) && <tr><td colSpan={4} className="muted">Aucun passage.</td></tr>}
                        </tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
