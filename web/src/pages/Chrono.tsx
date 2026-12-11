import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Flag, Pencil, Play, TriangleAlert, Undo2, X } from 'lucide-react';
import { useApp } from '../store';
import { Alert, Bib, Btn, Card, Empty, Field, ModeBadge, PageHead } from '../ui';
import { api, errCode, errMsg, fmtTime, norm, relayRunner } from '../lib';
import type { Runner } from '../types';

type Msg = { kind: 'ok' | 'error'; text: string } | null;

export default function Chrono() {
  const { state, reload } = useApp();
  const { runners, event, challenges, passages, me } = state!;
  const lap = event.current_lap;
  const started = !!event.lap_started_at;

  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  const inRace = useMemo(() => runners.filter((r) => r.status === 'En course'), [runners]);
  const matches = useMemo(() => {
    const t = norm(query.trim());
    if (!t) return [];
    return inRace.filter((r) => norm(`${r.bib} ${r.name}`).includes(t));
  }, [inRace, query]);

  const exact = useMemo(() => {
    const t = query.trim().toLowerCase();
    return t ? inRace.find((r) => r.bib.toLowerCase() === t) ?? null : null;
  }, [inRace, query]);
  const identified: Runner | null = exact ?? (matches.length === 1 ? matches[0] : matches.find((r) => r.id === picked) ?? null);
  const partial = !!identified && !exact && matches.length === 1;
  const prefixClash = exact ? inRace.filter((r) => r.id !== exact.id && r.bib.toLowerCase().startsWith(exact.bib.toLowerCase())).length : 0;

  const target = identified ? relayRunner(runners, identified, lap) : null;
  const swapped = identified && target && target.id !== identified.id;
  const challenge = challenges.find((c) => c.lap === lap)?.description;

  function reset() {
    setQuery(''); setPicked(null);
    setTimeout(() => input.current?.focus(), 0);
  }

  async function submit(success: boolean) {
    if (!target || busy) return;
    let confirmDuplicate = false;
    if (target.arrived_current) {
      if (!window.confirm('Une arrivée existe déjà pour ce coureur sur cette boucle. En ajouter une autre ?')) return;
      confirmDuplicate = true;
    }
    setBusy(true);
    const send = (confirm_duplicate: boolean) =>
      api('POST', '/passages', { runner_id: target.id, lap, point: 'Arrivée', challenge_success: success, confirm_duplicate });
    try {
      try {
        await send(confirmDuplicate);
      } catch (e) {
        // Doublon détecté par le serveur (saisie d'un autre poste pas encore affichée ici)
        if (errCode(e) === 'duplicate_arrival' && window.confirm(`${errMsg(e)} En ajouter une autre ?`)) await send(true);
        else throw e;
      }
      setMsg({ kind: 'ok', text: `Arrivée ${target.bib} · ${target.name} · défi ${success ? 'réussi' : 'raté'}.` });
      reset();
      void reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errMsg(e) });
    } finally { setBusy(false); }
  }

  async function punchDeparture() {
    if (!target) return;
    try {
      await api('POST', '/passages', { runner_id: target.id, lap, point: 'Départ' });
      setMsg({ kind: 'ok', text: `Départ pointé pour ${target.bib} · ${target.name} (heure officielle de la boucle).` });
      void reload();
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
    input.current?.focus();
  }

  async function startTimer() {
    if (!window.confirm(`Lancer la boucle ${lap} maintenant ? Cette heure sera le départ officiel.`)) return;
    try { await api('POST', '/laps/start'); setMsg({ kind: 'ok', text: 'Timer démarré : départ officiel enregistré.' }); void reload(); }
    catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }

  // Dernière saisie (ou saisie groupée) de l'utilisateur ; l'organisateur : la dernière globale.
  const last = useMemo(() => passages.find((p) => me.role === 'organisateur' || p.created_by === me.id), [passages, me]);
  const lastGroup = useMemo(
    () => (last ? passages.filter((p) => p.created_by === last.created_by && p.created_at === last.created_at).length : 0),
    [passages, last],
  );

  async function undo() {
    if (!last) return;
    const r = runners.find((x) => x.id === last.runner_id);
    const text = lastGroup > 1
      ? `Annuler la saisie groupée de ${lastGroup} ${last.point.toLowerCase()}s (boucle ${last.lap}) ?`
      : `Annuler ${last.point} · dossard ${r?.bib ?? '?'} · boucle ${last.lap} ?`;
    if (!window.confirm(text)) return;
    try {
      await api('DELETE', `/passages/${last.id}?group=1`);
      setMsg({ kind: 'ok', text: lastGroup > 1 ? `${lastGroup} saisies annulées.` : 'Dernière saisie annulée.' });
      void reload();
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
    input.current?.focus();
  }

  async function finalize() {
    const missing = runners.filter((r) => r.status === 'En course' && relayRunner(runners, r, lap).id === r.id && !r.arrived_current);
    const text = `Finaliser la boucle ${lap} et lancer la suivante ?\n\n${missing.length} coureur(s) sans arrivée passeront en DNF`
      + (missing.length && missing.length <= 8 ? ` :\n${missing.map((r) => `• ${r.bib} ${r.name}`).join('\n')}` : '.');
    if (!window.confirm(text)) return;
    try {
      await api('POST', '/laps/finalize');
      setMsg({ kind: 'ok', text: `Boucle ${lap} finalisée.` });
      void reload();
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }

  const noDeparture = !!target && !target.started_current;

  return (
    <div className="stack">
      <PageHead eyebrow="POSTE DE CHRONOMÉTRAGE" title="Départs et arrivées"
        desc="Pointe les coureurs au départ, puis valide chaque arrivée avec le résultat du défi."
        action={<Btn variant="pink-button" onClick={finalize} disabled={!!event.finished || !started}>Finaliser et lancer la suivante</Btn>} />

      {state!.overdue_ms > 0 && (
        <Alert kind="error"><TriangleAlert size={16} aria-hidden="true" /> La boucle {lap} est dépassée de {Math.round(state!.overdue_ms / 60000)} min et la clôture automatique est suspendue (serveur interrompu ?). Vérifie les arrivées puis clique sur « Finaliser ».</Alert>
      )}
      {!started && !event.finished && (
        <Alert kind="error">
          <TriangleAlert size={16} aria-hidden="true" /> Le timer de la boucle {lap} n’est pas lancé : aucun départ ni arrivée ne peut être pointé.{' '}
          <Btn variant="primary" size="small" onClick={startTimer}><Play size={14} aria-hidden="true" /> Démarrer le timer</Btn>
        </Alert>
      )}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <Card className="accent" title={<span className="with-icon"><Flag size={20} aria-hidden="true" /> Arrivée · boucle {lap}</span>}
        action={<Btn size="small" onClick={undo} disabled={!last}><Undo2 size={16} aria-hidden="true" /> Annuler ma dernière saisie{lastGroup > 1 ? ` (${lastGroup})` : ''}</Btn>}>
        <input ref={input} className="chrono-input" value={query} placeholder="Dossard ou nom…" inputMode="search"
          aria-label="Dossard ou nom" autoComplete="off" autoCapitalize="off" spellCheck={false}
          onChange={(e) => { setQuery(e.target.value); setPicked(null); setMsg(null); }}
          onKeyDown={(e) => { if (e.key === 'Escape') reset(); }} />

        {query.trim() && !identified && (
          matches.length ? (
            <div className="pick-list">
              {matches.slice(0, 6).map((r) => (
                <button key={r.id} className="pick" onClick={() => setPicked(r.id)}>
                  <Bib r={r} /><span className="nm">{r.name}</span><ModeBadge r={r} />
                </button>
              ))}
            </div>
          ) : <p className="empty">Aucun coureur en course ne correspond.</p>
        )}

        {target && (
          <>
            <div className="identified">
              <Bib r={target} /><span className="nm">{target.name}</span>
              {target.team_name && <span className="chip pink">{target.team_name}</span>}
            </div>
            {partial && <Alert kind="error"><TriangleAlert size={16} aria-hidden="true" /> Correspondance partielle : vérifie que le dossard {identified!.bib} est le bon.</Alert>}
            {prefixClash > 0 && <p className="small muted">{prefixClash} autre(s) dossard(s) commencent par « {exact!.bib} » : continue de taper si besoin.</p>}
            {swapped && <Alert kind="error"><TriangleAlert size={16} aria-hidden="true" /> Relais : la boucle {lap} est courue par {target.name} (saisi : dossard {identified!.bib}).</Alert>}
            <p className="challenge-line">Défi : <b>{challenge ?? 'Défi de la boucle'}</b></p>
            {target.arrived_current && <Alert kind="error"><TriangleAlert size={16} aria-hidden="true" /> Une arrivée est déjà enregistrée pour cette boucle.</Alert>}
            {noDeparture && started && (
              <div className="stack" style={{ margin: '10px 0' }}>
                <Alert kind="error"><TriangleAlert size={16} aria-hidden="true" /> Aucun départ pointé pour {target.name} sur cette boucle : il faut le pointer avant l’arrivée.</Alert>
                <div className="row"><Btn onClick={punchDeparture}><Play size={16} aria-hidden="true" /> Pointer son départ (heure officielle)</Btn></div>
              </div>
            )}
            <div className="big-actions">
              <button className="big-btn yes" disabled={busy || !started || noDeparture} onClick={() => submit(true)}><Check size={26} aria-hidden="true" /> Défi réussi</button>
              <button className="big-btn no" disabled={busy || !started || noDeparture} onClick={() => submit(false)}><X size={26} aria-hidden="true" /> Défi raté</button>
            </div>
          </>
        )}
      </Card>

      <BatchDeparture started={started} onStart={startTimer} />
      <Corrections />
    </div>
  );
}

function BatchDeparture({ started, onStart }: { started: boolean; onStart: () => void }) {
  const { state, reload } = useApp();
  const { runners, event } = state!;
  const lap = event.current_lap;
  const todo = useMemo(
    () => runners.filter((r) => r.status === 'En course' && relayRunner(runners, r, lap).id === r.id && !r.started_current),
    [runners, lap],
  );
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<Msg>(null);
  const ids = new Set(todo.map((r) => r.id));
  const checked = [...sel].filter((id) => ids.has(id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  async function save() {
    if (!window.confirm(`Enregistrer ${checked.length} départ(s) pour la boucle ${lap} ?`)) return;
    try {
      const r = await api<{ created: number }>('POST', '/passages/batch-departure', { runner_ids: checked });
      setMsg({ kind: 'ok', text: `${r.created} départ(s) enregistré(s).` });
      setSel(new Set());
      void reload();
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }

  return (
    <Card title={`Départ groupé · boucle ${lap}`} sub="Coche les personnes présentes. Tous les départs prennent le même horaire officiel."
      action={<span className="chip lime">{todo.length} à pointer</span>}>
      {!started && (
        <div className="stack" style={{ marginBottom: 14 }}>
          <Alert kind="error"><TriangleAlert size={16} aria-hidden="true" /> Le timer de la boucle {lap} n’est pas lancé : les départs ne peuvent pas être pointés.</Alert>
          <div className="row"><Btn variant="primary" onClick={onStart}><Play size={16} aria-hidden="true" /> Démarrer le timer</Btn></div>
        </div>
      )}
      <div className="row">
        <Btn size="small" onClick={() => setSel(new Set(todo.map((r) => r.id)))}>Tout cocher</Btn>
        <Btn size="small" onClick={() => setSel(new Set())}>Tout décocher</Btn>
        <span className="small muted">Les DNF et les départs déjà saisis sont exclus.</span>
      </div>
      {todo.length ? (
        <div className="check-grid">
          {todo.map((r) => (
            <label key={r.id} className={'check-item' + (sel.has(r.id) ? ' on' : '')}>
              <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} />
              <Bib r={r} /><span className="nm">{r.name}</span><ModeBadge r={r} />
            </label>
          ))}
        </div>
      ) : <Empty>Tous les coureurs encore en course ont déjà un départ pour cette boucle.</Empty>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="row" style={{ marginTop: 12 }}>
        <Btn variant="primary" disabled={!started || !checked.length} onClick={save}>Enregistrer les départs cochés</Btn>
      </div>
    </Card>
  );
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 19);
};

/** Corrige l'heure ou le résultat du défi d'une arrivée déjà saisie. */
function Corrections() {
  const { state, reload } = useApp();
  const { passages, runners, me } = state!;
  const mine = useMemo(
    () => passages.filter((p) => p.point === 'Arrivée' && (me.role === 'organisateur' || p.created_by === me.id)).slice(0, 12),
    [passages, me],
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [time, setTime] = useState('');
  const [ok, setOk] = useState('1');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<Msg>(null);

  function open(id: string) {
    const p = passages.find((x) => x.id === id)!;
    setEditing(id); setTime(toLocalInput(p.occurred_at)); setOk(String(p.challenge_success ?? 1)); setNote(''); setMsg(null);
  }
  async function save() {
    try {
      await api('PATCH', `/passages/${editing}`, { occurred_at: new Date(time).toISOString(), challenge_success: ok === '1', correction_note: note });
      setMsg({ kind: 'ok', text: 'Saisie corrigée (tracée dans l’audit).' });
      setEditing(null);
      void reload();
    } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }
  async function remove(id: string) {
    if (!window.confirm('Supprimer cette arrivée ?')) return;
    try { await api('DELETE', `/passages/${id}`); void reload(); } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
  }

  return (
    <Card title="Corriger une saisie" sub={me.role === 'organisateur' ? 'Dernières arrivées saisies' : 'Tes dernières arrivées'}>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {mine.length ? (
        <div className="stack" style={{ marginTop: msg ? 12 : 0 }}>
          {mine.map((p) => {
            const r = runners.find((x) => x.id === p.runner_id);
            return (
              <div key={p.id} className="stack" style={{ gap: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row">{r && <Bib r={r} />}<span>{r?.name}</span><span className="muted small">boucle {p.lap} · {fmtTime(p.occurred_at)} · défi {p.challenge_success ? 'réussi' : 'raté'}</span></span>
                  <span className="row">
                    <Btn size="small" onClick={() => (editing === p.id ? setEditing(null) : open(p.id))}><Pencil size={14} aria-hidden="true" /> Corriger</Btn>
                    {me.role === 'organisateur' && <Btn size="small" variant="danger" onClick={() => remove(p.id)}>Supprimer</Btn>}
                  </span>
                </div>
                {editing === p.id && (
                  <div className="check-item" style={{ cursor: 'default', display: 'block' }}>
                    <div className="form-grid">
                      <Field label="Heure d’arrivée"><input type="datetime-local" step={1} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
                      <Field label="Défi"><select value={ok} onChange={(e) => setOk(e.target.value)}><option value="1">Réussi</option><option value="0">Raté</option></select></Field>
                      <Field label="Motif"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <Btn variant="primary" size="small" disabled={note.trim().length < 2 || !time} onClick={save}>Enregistrer</Btn>
                      <Btn size="small" onClick={() => setEditing(null)}>Annuler</Btn>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : <Empty>Aucune arrivée à corriger.</Empty>}
    </Card>
  );
}
