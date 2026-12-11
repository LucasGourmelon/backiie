import type { EventCfg, Runner } from './types';

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch('/api' + url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data: unknown = null;
  try { data = await res.json(); } catch { /* corps vide */ }
  if (!res.ok) {
    const err = new Error((data as { error?: string } | null)?.error ?? `Erreur ${res.status}`) as Error & { status: number; code?: string };
    err.status = res.status;
    err.code = (data as { code?: string } | null)?.code;
    throw err;
  }
  return data as T;
}

let clockOffset = 0;
/** Décalage entre l'horloge de l'appareil et celle du serveur. */
export const setClockOffset = (serverTime: string) => { clockOffset = Date.parse(serverTime) - Date.now(); };
export const serverNow = () => Date.now() + clockOffset;
export const errCode = (e: unknown) => (e as { code?: string } | null)?.code;

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const fmtInt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '—';
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
export const fmtMin = (m: number | null | undefined) => (m == null ? '—' : `${m.toFixed(1).replace('.', ',')} min`);
export function fmtHMS(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const teamMembers = (runners: Runner[], team: string | null) =>
  team ? runners.filter((r) => r.team_name === team).sort((a, b) => (a.bib < b.bib ? -1 : a.bib > b.bib ? 1 : 0)) : [];

/** Coureur dont c'est le tour sur la boucle `lap` (relais). */
export function relayRunner(runners: Runner[], r: Runner, lap: number): Runner {
  if (r.participation === 'solo' || !r.team_name) return r;
  const m = teamMembers(runners, r.team_name);
  return m.length ? m[(lap - 1) % m.length] : r;
}

export function runnerState(r: Runner): { key: 'out' | 'arrived' | 'on' | 'wait'; label: string } {
  if (r.status !== 'En course') return { key: 'out', label: r.status };
  if (r.arrived_current) return { key: 'arrived', label: 'Arrivé' };
  if (r.started_current) return { key: 'on', label: 'En course' };
  return { key: 'wait', label: 'À confirmer' };
}

export const lapEndMs = (ev: EventCfg) => (ev.lap_started_at ? Date.parse(ev.lap_started_at) + ev.interval_minutes * 60000 : null);


/** Adresse publique de la page de suivi (celle du QR code). */
export const PUBLIC_HOST = 'backiie.iiens.net';
export const PUBLIC_URL = `https://${PUBLIC_HOST}`;
