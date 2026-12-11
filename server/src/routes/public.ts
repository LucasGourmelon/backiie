import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { buildPublicState } from '../lib/state.js';

export const publicRouter = Router();

const limiter = rateLimit({ windowMs: 60 * 1000, limit: 3000, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de requêtes.' } });

let cache: { at: number; body: string } | null = null;

/** Suivi en direct sans connexion. Mis en cache 2 s pour absorber beaucoup de spectateurs. */
publicRouter.get('/public/live', limiter, (_req, res) => {
  if (!cache || Date.now() - cache.at > 2000) cache = { at: Date.now(), body: JSON.stringify(buildPublicState()) };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=2');
  res.send(cache.body);
});
