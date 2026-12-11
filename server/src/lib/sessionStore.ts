import session from 'express-session';
import { q1, run } from '../db.js';

const TTL = 24 * 60 * 60 * 1000;

export class SqliteStore extends session.Store {
  constructor() {
    super();
    setInterval(() => run('DELETE FROM sessions WHERE expire < ?', Date.now()), 15 * 60 * 1000).unref();
  }
  get(sid: string, cb: (err?: unknown, s?: session.SessionData | null) => void) {
    try {
      const row = q1('SELECT sess, expire FROM sessions WHERE sid = ?', sid);
      if (!row || row.expire < Date.now()) return cb(null, null);
      cb(null, JSON.parse(row.sess));
    } catch (e) { cb(e); }
  }
  set(sid: string, sess: session.SessionData, cb?: (err?: unknown) => void) {
    try {
      const exp = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + TTL;
      run('INSERT INTO sessions (sid, sess, expire) VALUES (?,?,?) ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expire = excluded.expire', sid, JSON.stringify(sess), exp);
      cb?.();
    } catch (e) { cb?.(e); }
  }
  touch(sid: string, sess: session.SessionData, cb?: (err?: unknown) => void) {
    this.set(sid, sess, cb);
  }
  destroy(sid: string, cb?: (err?: unknown) => void) {
    try { run('DELETE FROM sessions WHERE sid = ?', sid); cb?.(); } catch (e) { cb?.(e); }
  }
}

export const SESSION_TTL = TTL;
