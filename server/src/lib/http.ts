import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { q1 } from '../db.js';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  role: 'organisateur' | 'chrono';
  email: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
declare module 'express-session' {
  interface SessionData {
    userId?: string;
    oidc?: { state: string; verifier: string; nonce: string };
  }
}

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  throw zodToHttp(r.error);
}

function zodToHttp(e: ZodError) {
  const i = e.issues[0];
  const where = i.path.length ? ` (${i.path.join('.')})` : '';
  return new HttpError(400, `Données invalides${where} : ${i.message}`);
}

export function loadUser(id: string | undefined): AuthUser | undefined {
  if (!id) return undefined;
  return q1<AuthUser>('SELECT id, username, display_name, role, email FROM app_users WHERE id = ? AND disabled = 0', id);
}

export function auth(req: Request, _res: Response, next: NextFunction) {
  const user = loadUser(req.session?.userId);
  if (!user) return next(new HttpError(401, 'Connexion requise.'));
  req.user = user;
  next();
}

export function roles(...allowed: AuthUser['role'][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !allowed.includes(req.user.role)) return next(new HttpError(403, 'Droits insuffisants.'));
    next();
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message, code: err.code });
  if (err instanceof ZodError) {
    const e = zodToHttp(err);
    return void res.status(e.status).json({ error: e.message });
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/UNIQUE constraint failed/.test(msg)) return void res.status(409).json({ error: 'Cette valeur existe déjà.' });
  if (/CHECK constraint failed|FOREIGN KEY constraint failed/.test(msg))
    return void res.status(400).json({ error: 'Données refusées par la base.' });
  if ((err as { type?: string })?.type === 'entity.too.large')
    return void res.status(413).json({ error: 'Fichier trop volumineux.' });
  console.error('[erreur]', err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
}

export function sameOrigin(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return next(new HttpError(403, 'Origine refusée.'));
    } catch {
      return next(new HttpError(403, 'Origine refusée.'));
    }
  }
  next();
}
