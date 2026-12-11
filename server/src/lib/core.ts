import type { Server } from 'socket.io';
import { q, q1, run, type Row } from '../db.js';
import { randomUUID } from 'node:crypto';

// ---------- Temps réel ----------
let io: Server | null = null;
export const setIo = (s: Server) => (io = s);
export function notify(topic: string) {
  io?.emit('state:changed', { topic, at: new Date().toISOString() });
}

// ---------- Utilitaires ----------
export const uuid = () => randomUUID();
export const nowIso = () => new Date().toISOString();
export const toIso = (v: string | number | Date) => new Date(v).toISOString();

function parisOffsetMs(ts: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ts));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - ts;
}

/** « 2026-05-16 » + « 18:00 » (heure de Paris) → Date UTC. */
export function parisToDate(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  let utc = naive;
  for (let i = 0; i < 2; i++) utc = naive - parisOffsetMs(utc);
  return new Date(utc);
}

export function dateToParis(d: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` };
}

// ---------- Configuration ----------
export const getConfig = (): Row => q1('SELECT * FROM event_config WHERE id = 1')!;

/** Heure officielle de départ d'une boucle : celle du lancement réel, ou null si la boucle n'a pas été lancée. */
export function officialStart(_cfg: Row, lap: number): string | null {
  return q1<{ started_at: string }>('SELECT started_at FROM lap_starts WHERE lap = ?', lap)?.started_at ?? null;
}

export function setLapStart(lap: number, iso: string) {
  run('INSERT INTO lap_starts (lap, started_at) VALUES (?,?) ON CONFLICT(lap) DO UPDATE SET started_at = excluded.started_at', lap, iso);
}

// ---------- Audit ----------
export function audit(actorId: string | null, action: string, entityType: string, entityId: string | null, before?: unknown, after?: unknown) {
  run(
    'INSERT INTO audit_log (actor_id, action, entity_type, entity_id, before_json, after_json, created_at) VALUES (?,?,?,?,?,?,?)',
    actorId, action, entityType, entityId,
    before === undefined ? null : JSON.stringify(before),
    after === undefined ? null : JSON.stringify(after),
    nowIso(),
  );
}

// ---------- Relais ----------
const byBib = (a: Row, b: Row) => (a.bib < b.bib ? -1 : a.bib > b.bib ? 1 : 0);
export function teamMembers(teamName: string): Row[] {
  return q('SELECT * FROM runners WHERE team_name = ?', teamName).sort(byBib);
}
/** Coureur dont c'est le tour sur la boucle `lap`. */
export function relayRunner(r: Row, lap: number): Row {
  if (r.participation === 'solo' || !r.team_name) return r;
  const m = teamMembers(r.team_name);
  return m[(lap - 1) % m.length] ?? r;
}
