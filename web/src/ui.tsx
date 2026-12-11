import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Runner } from './types';
import { fmtHMS, lapEndMs, runnerState, serverNow } from './lib';
import type { EventCfg } from './types';

export function Bib({ r, bib }: { r?: Runner; bib?: string }) {
  const out = r && r.status !== 'En course';
  return <span className={'bib' + (out ? ' out' : '')}>{r?.bib ?? bib}</span>;
}

export function ModeBadge({ r }: { r: Runner }) {
  return r.participation === 'solo'
    ? <span className="mode-badge solo">Solo</span>
    : <span className="mode-badge team" title={r.team_name ?? ''}>Par équipe · {r.team_name}</span>;
}

export function Status({ r }: { r: Runner }) {
  const s = runnerState(r);
  return <span className={'status ' + s.key}><i />{s.label}</span>;
}

export function Card({ title, sub, action, children, className = '' }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={'card ' + className}>
      {(title || action) && (
        <header className="card-head">
          <div>{title && <h2>{title}</h2>}{sub && <p className="sub">{sub}</p>}</div>
          {action && <div className="card-action">{action}</div>}
        </header>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function PageHead({ eyebrow, title, desc, action }: { eyebrow: string; title: string; desc?: string; action?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {desc && <p className="desc">{desc}</p>}
      </div>
      {action}
    </div>
  );
}

export function Btn({ variant = '', size = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string }) {
  return <button type="button" {...p} className={['button', variant, size, p.className].filter(Boolean).join(' ')} />;
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'ok'; children: ReactNode }) {
  return <div className={'alert ' + kind} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Coin({ size = 18 }: { size?: number }) {
  return <span className="coin" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Spinner({ text = 'Chargement…' }: { text?: string }) {
  return <div className="loading"><span className="spinner" />{text}</div>;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(serverNow());
  useEffect(() => {
    const t = window.setInterval(() => setNow(serverNow()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function LapTimer({ ev }: { ev: EventCfg }) {
  const now = useNow();
  if (ev.finished) return <span className="timer">TERMINÉ</span>;
  const end = lapEndMs(ev);
  if (end == null) return <span className="timer idle">NON LANCÉ</span>;
  const left = end - now;
  return <span className={'timer' + (left < 600000 ? ' urgent' : '')}>{fmtHMS(left)}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
