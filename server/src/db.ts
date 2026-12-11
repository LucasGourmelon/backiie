import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.sqlitePath), { recursive: true });
export const db = new DatabaseSync(config.sqlitePath);
db.exec('PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

function clean(params: unknown[]): any[] {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

export function q<T = Row>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...clean(params)) as T[];
}
export function q1<T = Row>(sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...clean(params)) as T | undefined;
}
export function run(sql: string, ...params: unknown[]) {
  return db.prepare(sql).run(...clean(params));
}

let depth = 0;
/** Exécute `fn` dans une transaction (imbriquable : seule la plus externe valide). */
export function tx<T>(fn: () => T): T {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

export function migrate() {
  const dir = fileURLToPath(new URL('../db/', import.meta.url));
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(q<{ name: string }>('SELECT name FROM _migrations').map((r) => r.name));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (applied.has(f)) continue;
    tx(() => {
      db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
      run('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)', f, new Date().toISOString());
    });
    console.log(`[db] migration appliquée : ${f}`);
  }
}
