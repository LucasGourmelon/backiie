import { useEffect, useState } from 'react';
import { Download, Play } from 'lucide-react';
import { useApp } from '../store';
import { Alert, Bib, Btn, Card, Empty, Field, ModeBadge, PageHead } from '../ui';
import { api, errMsg } from '../lib';
import type { EventCfg, Runner } from '../types';

type Msg = { kind: 'ok' | 'error'; text: string } | null;

/** Exécute une action API, affiche le résultat et recharge l'état. */
function useAction() {
  const { reload } = useApp();
  const [msg, setMsg] = useState<Msg>(null);
  async function act<T>(fn: () => Promise<T>, ok: string, then?: (r: T) => void) {
    setMsg(null);
    try { const r = await fn(); setMsg({ kind: 'ok', text: ok }); then?.(r); await reload(); }
    catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }
  return { msg, act, setMsg };
}
const Note = ({ msg }: { msg: Msg }) => (msg ? <Alert kind={msg.kind}>{msg.text}</Alert> : null);

export default function Admin() {
  const { state } = useApp();
  return (
    <div className="stack">
      <PageHead eyebrow="ESPACE ORGANISATEUR" title="Configuration & gestion" />
      <EventSettings />
      <Challenges />
      <div className="grid2"><AddRunner /><AddTeam /></div>
      <ImportRunners />
      <RunnerList />
    </div>
  );
}

function EventSettings() {
  const { state } = useApp();
  const [f, setF] = useState<EventCfg>(state!.event);
  const { msg, act } = useAction();
  useEffect(() => setF(state!.event), [state!.event.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof EventCfg>(k: K, v: EventCfg[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: keyof EventCfg) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never);
  const save = () => act(() => api('PATCH', '/event', {
    name: f.name, event_date: f.event_date, start_time: f.start_time, location: f.location, distance_km: f.distance_km,
    max_laps: f.max_laps, interval_minutes: f.interval_minutes, team_min: f.team_min, team_max: f.team_max,
    current_lap: f.current_lap, finished: !!f.finished,
  }), 'Paramètres enregistrés.');
  return (
    <Card title="Paramètres de l’événement" action={<Btn variant="primary" size="small" disabled={!!state!.event.lap_started_at || !!state!.event.finished} onClick={() => act(() => api('POST', '/laps/start'), 'Timer démarré.')}><Play size={16} aria-hidden="true" /> Démarrer le timer</Btn>}>
      <div className="form-grid">
        <Field label="Nom"><input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Date"><input type="date" value={f.event_date} onChange={(e) => set('event_date', e.target.value)} /></Field>
        <Field label="Heure de départ prévue" hint="Indicatif : le départ officiel est l’heure réelle du clic sur « Démarrer le timer »."><input type="time" value={f.start_time} onChange={(e) => set('start_time', e.target.value)} /></Field>
        <Field label="Lieu"><input value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label="Distance (km)"><input type="number" step="0.1" min={0.1} value={f.distance_km} onChange={num('distance_km')} /></Field>
        <Field label="Boucles max (1–10)"><input type="number" min={1} max={10} value={f.max_laps} onChange={num('max_laps')} /></Field>
        <Field label="Intervalle (min)"><input type="number" min={1} value={f.interval_minutes} onChange={num('interval_minutes')} /></Field>
        <Field label="Équipe min"><input type="number" min={2} max={3} value={f.team_min} onChange={num('team_min')} /></Field>
        <Field label="Équipe max"><input type="number" min={2} max={3} value={f.team_max} onChange={num('team_max')} /></Field>
        <Field label="Boucle courante"><input type="number" min={1} max={10} value={f.current_lap} onChange={num('current_lap')} /></Field>
        <label className="check-item"><input type="checkbox" checked={!!f.finished} onChange={(e) => set('finished', e.target.checked ? 1 : 0)} /> Course terminée</label>
      </div>
      <Note msg={msg} />
      <div className="row" style={{ marginTop: 12 }}><Btn variant="primary" onClick={save}>Enregistrer</Btn></div>
      {state!.event.lap_started_at && <LapStartCorrection />}
    </Card>
  );
}

function LapStartCorrection() {
  const { state } = useApp();
  const { msg, act } = useAction();
  const cur = state!.event.lap_started_at!;
  const toLocal = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 19); };
  const [v, setV] = useState(toLocal(cur));
  const [note, setNote] = useState('');
  useEffect(() => setV(toLocal(cur)), [cur]);
  return (
    <>
      <div className="sep" style={{ margin: '18px 0' }} />
      <div className="eyebrow">Corriger le départ officiel de la boucle {state!.event.current_lap}</div>
      <div className="form-grid">
        <Field label="Heure réelle de départ"><input type="datetime-local" step={1} value={v} onChange={(e) => setV(e.target.value)} /></Field>
        <Field label="Motif"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <Note msg={msg} />
      <div className="row" style={{ marginTop: 12 }}>
        <Btn disabled={note.trim().length < 2} onClick={() => window.confirm('Tous les départs déjà pointés sur cette boucle prendront cette heure. Continuer ?') && act(() => api('PATCH', '/laps/start', { started_at: new Date(v).toISOString(), note }), 'Départ officiel corrigé.', () => setNote(''))}>Corriger l’heure</Btn>
      </div>
    </>
  );
}

function Challenges() {
  const { state } = useApp();
  const { event, challenges } = state!;
  const { msg, act } = useAction();
  const [vals, setVals] = useState<Record<number, string>>({});
  const value = (lap: number) => vals[lap] ?? challenges.find((c) => c.lap === lap)?.description ?? '';
  return (
    <Card title="Défis par boucle" sub="Un défi par boucle, commun à tous. Vide = suppression.">
      <div className="stack">
        {Array.from({ length: event.max_laps }, (_, i) => i + 1).map((lap) => (
          <div key={lap} className="row" style={{ flexWrap: 'nowrap' }}>
            <span className="chip lime" style={{ flex: 'none' }}>Boucle {lap}</span>
            <input value={value(lap)} maxLength={200} onChange={(e) => setVals({ ...vals, [lap]: e.target.value })} aria-label={`Défi boucle ${lap}`} />
            <Btn size="small" onClick={() => act(() => api('PUT', `/challenges/${lap}`, { description: value(lap) }), `Défi ${lap} enregistré.`)}>Enregistrer</Btn>
          </div>
        ))}
      </div>
      <Note msg={msg} />
    </Card>
  );
}

function AddRunner() {
  const { msg, act } = useAction();
  const [f, setF] = useState({ bib: '', name: '', participation: 'solo', team_name: '', target_laps: 3 });
  return (
    <Card title="Ajouter un coureur">
      <div className="form-grid">
        <Field label="Dossard"><input value={f.bib} maxLength={12} onChange={(e) => setF({ ...f, bib: e.target.value })} /></Field>
        <Field label="Nom"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Participation">
          <select value={f.participation} onChange={(e) => setF({ ...f, participation: e.target.value })}><option value="solo">Solo</option><option value="team">Équipe</option></select>
        </Field>
        {f.participation === 'team' && <Field label="Équipe"><input value={f.team_name} onChange={(e) => setF({ ...f, team_name: e.target.value })} /></Field>}
        <Field label="Objectif de boucles"><input type="number" min={1} max={10} value={f.target_laps} onChange={(e) => setF({ ...f, target_laps: Number(e.target.value) })} /></Field>
      </div>
      <Note msg={msg} />
      <div className="row" style={{ marginTop: 12 }}>
        <Btn variant="primary" onClick={() => act(() => api('POST', '/runners', { ...f, team_name: f.participation === 'team' ? f.team_name : null }), 'Coureur ajouté.', () => setF({ ...f, bib: '', name: '' }))}>Ajouter</Btn>
      </div>
    </Card>
  );
}

function AddTeam() {
  const { msg, act } = useAction();
  const [team, setTeam] = useState('');
  const [laps, setLaps] = useState(3);
  const [members, setMembers] = useState([{ bib: '', name: '' }, { bib: '', name: '' }, { bib: '', name: '' }]);
  const filled = members.filter((m) => m.bib || m.name);
  return (
    <Card title="Créer une équipe" sub="2 à 3 membres. Ils courent à tour de rôle (ordre des dossards).">
      <div className="form-grid">
        <Field label="Nom de l’équipe"><input value={team} onChange={(e) => setTeam(e.target.value)} /></Field>
        <Field label="Objectif de boucles"><input type="number" min={1} max={10} value={laps} onChange={(e) => setLaps(Number(e.target.value))} /></Field>
      </div>
      {members.map((m, i) => (
        <div key={i} className="form-grid" style={{ marginTop: 10 }}>
          <Field label={`Membre ${i + 1} · dossard`}><input value={m.bib} maxLength={12} onChange={(e) => setMembers(members.map((x, j) => (j === i ? { ...x, bib: e.target.value } : x)))} /></Field>
          <Field label="Nom"><input value={m.name} onChange={(e) => setMembers(members.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></Field>
        </div>
      ))}
      <Note msg={msg} />
      <div className="row" style={{ marginTop: 12 }}>
        <Btn variant="primary" onClick={() => act(() => api('POST', '/teams', { team_name: team, target_laps: laps, members: filled }), 'Équipe créée.', () => { setTeam(''); setMembers(members.map(() => ({ bib: '', name: '' }))); })}>Créer l’équipe</Btn>
      </div>
    </Card>
  );
}

interface PlanRow { line: number; bib: string; name: string; team: string; laps: number; action: string; message?: string }

function ImportRunners() {
  const { reload } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [existing, setExisting] = useState<'skip' | 'update'>('skip');
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [errors, setErrors] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);

  async function toB64(f: File) {
    const buf = new Uint8Array(await f.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function go(dry: boolean) {
    if (!file) return;
    setMsg(null);
    try {
      const r = await api<{ rows: PlanRow[]; errors: number; created?: number; updated?: number }>('POST', '/runners/import', { file_base64: await toB64(file), dry_run: dry, existing });
      setRows(r.rows); setErrors(r.errors);
      if (!dry) { setMsg({ kind: 'ok', text: `Import terminé : ${r.created} créé(s), ${r.updated} mis à jour.` }); await reload(); }
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }
  const label: Record<string, string> = { create: 'Créer', update: 'Mettre à jour', skip: 'Ignorer', error: 'Erreur' };
  return (
    <Card title="Importer les coureurs depuis Excel" action={<a className="button small" href="/api/runners/import/template"><Download size={16} aria-hidden="true" /> Télécharger le modèle</a>}>
      <div className="form-grid">
        <Field label="Fichier .xlsx"><input type="file" accept=".xlsx" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRows(null); }} /></Field>
        <Field label="Dossards existants">
          <select value={existing} onChange={(e) => setExisting(e.target.value as 'skip' | 'update')}><option value="skip">Ignorer</option><option value="update">Mettre à jour</option></select>
        </Field>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <Btn onClick={() => go(true)} disabled={!file}>Aperçu</Btn>
        <Btn variant="primary" onClick={() => go(false)} disabled={!file || !rows || errors > 0}>Importer</Btn>
      </div>
      {msg && <div style={{ marginTop: 12 }}><Note msg={msg} /></div>}
      {rows && (
        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table><thead><tr><th>Ligne</th><th>Dossard</th><th>Nom</th><th>Équipe</th><th>Boucles</th><th>Résultat</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.line}><td>{r.line}</td><td>{r.bib}</td><td>{r.name}</td><td>{r.team || '—'}</td><td>{r.laps}</td>
                <td><span className={'chip ' + (r.action === 'error' ? 'pink' : r.action === 'create' ? 'good' : r.action === 'update' ? 'amber' : '')}>{label[r.action]}</span> <span className="small muted">{r.message}</span></td></tr>
            ))}</tbody></table>
        </div>
      )}
    </Card>
  );
}

function RunnerList() {
  const { state } = useApp();
  return (
    <Card title="Coureurs" sub={`${state!.runners.length} inscrit(s)`}>
      <div style={{ margin: '-19px' }}>
        {state!.runners.map((r) => <AdminRunner key={r.id} r={r} />)}
        {!state!.runners.length && <div style={{ padding: 19 }}><Empty>Aucun coureur.</Empty></div>}
      </div>
    </Card>
  );
}

function AdminRunner({ r }: { r: Runner }) {
  const { msg, act } = useAction();
  const [f, setF] = useState({ name: r.name, participation: r.participation, team_name: r.team_name ?? '', target_laps: r.target_laps });
  const setStatus = (status: string, text: string) => act(() => api('PATCH', `/runners/${r.id}`, { status }), text);
  return (
    <details className="expander">
      <summary><Bib r={r} /><b>{r.name}</b><ModeBadge r={r} /><span className="chip">{r.status}</span></summary>
      <div className="exp-body">
        <div className="form-grid">
          <Field label="Nom"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Participation"><select value={f.participation} onChange={(e) => setF({ ...f, participation: e.target.value as 'solo' | 'team' })}><option value="solo">Solo</option><option value="team">Équipe</option></select></Field>
          {f.participation === 'team' && <Field label="Équipe"><input value={f.team_name} onChange={(e) => setF({ ...f, team_name: e.target.value })} /></Field>}
          <Field label="Objectif de boucles"><input type="number" min={1} max={10} value={f.target_laps} onChange={(e) => setF({ ...f, target_laps: Number(e.target.value) })} /></Field>
        </div>
        <div className="row">
          <Btn variant="primary" size="small" onClick={() => act(() => api('PATCH', `/runners/${r.id}`, { ...f, team_name: f.participation === 'team' ? f.team_name : null }), 'Fiche enregistrée.')}>Enregistrer</Btn>
          {r.status === 'En course' && <Btn size="small" variant="pink-button" onClick={() => setStatus('DNF', 'Coureur passé en DNF.')}>Passer en DNF</Btn>}
          {r.status !== 'En course' && <Btn size="small" onClick={() => setStatus('En course', 'Coureur réinscrit.')}>Réinscrire</Btn>}
          {r.status !== 'Disqualifié' && <Btn size="small" variant="danger" onClick={() => window.confirm(`Disqualifier ${r.name} ?`) && setStatus('Disqualifié', 'Coureur disqualifié.')}>Disqualifier</Btn>}
          <Btn size="small" variant="danger" onClick={() => window.confirm(`Supprimer ${r.name} ?`) && act(() => api('DELETE', `/runners/${r.id}`), 'Coureur supprimé.')}>Supprimer</Btn>
        </div>
        <Note msg={msg} />
      </div>
    </details>
  );
}
