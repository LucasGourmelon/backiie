import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { q1, run } from '../db.js';
import { auth, HttpError, parse } from '../lib/http.js';
import { buildState } from '../lib/state.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessaie dans quelques minutes.' },
});

authRouter.post('/auth/login', loginLimiter, (req, res, next) => {
  const { username, password } = parse(z.object({ username: z.string().min(1).max(80), password: z.string().min(1).max(200) }), req.body);
  const u = q1('SELECT * FROM app_users WHERE username = ?', username);
  if (!u || u.disabled || !bcrypt.compareSync(password, u.password_hash)) return next(new HttpError(401, 'Identifiants invalides.'));
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.userId = u.id;
    req.session.save((e) => {
      if (e) return next(e);
      res.json(buildState({ id: u.id, username: u.username, display_name: u.display_name, role: u.role, email: u.email }).me);
    });
  });
});

authRouter.post('/auth/logout', auth, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('backyard.sid');
    res.json({ ok: true });
  });
});
