import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { config } from './config.js';
import { SESSION_TTL, SqliteStore } from './lib/sessionStore.js';
import { errorHandler, HttpError, loadUser, sameOrigin } from './lib/http.js';
import { setIo } from './lib/core.js';
import { authRouter } from './routes/auth.js';
import { runnersRouter } from './routes/runners.js';
import { passagesRouter } from './routes/passages.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';

export function createServer() {
  const app = express();
  if (config.cookieSecure) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'", 'ws:', 'wss:'],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'frame-ancestors': ["'self'"],
        },
      },
      strictTransportSecurity: config.cookieSecure,
    }),
  );
  app.use(express.json({ limit: '4mb' }));

  const sessionMiddleware = session({
    name: 'backyard.sid',
    secret: config.sessionSecret,
    store: new SqliteStore(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, maxAge: SESSION_TTL },
  });
  app.use(sessionMiddleware);

  const api = express.Router();
  api.use(sameOrigin);
  api.use(publicRouter, authRouter, runnersRouter, passagesRouter, adminRouter);
  api.use((_req, _res, next) => next(new HttpError(404, 'Route introuvable.')));
  app.use('/api', api);

  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  // Vérifié à chaque requête : `npm run watch` reconstruit web/dist en continu.
  app.use(express.static(webDist, { index: false, etag: true, maxAge: 0 }));
  app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res, next) => {
    const index = path.join(webDist, 'index.html');
    if (!fs.existsSync(index)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
  app.use(errorHandler);

  const server = http.createServer(app);
  const io = new Server(server, { serveClient: false });
  io.engine.use(sessionMiddleware);
  io.use((socket, next) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sess = (socket.request as any).session;
    if (loadUser(sess?.userId)) next();
    else next(new Error('unauthorized'));
  });
  setIo(io);
  return server;
}
