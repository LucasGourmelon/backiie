import bcrypt from 'bcryptjs';
import { assertProductionConfig, config } from './config.js';
import { migrate, q1, run } from './db.js';
import { audit, nowIso, uuid } from './lib/core.js';
import { loadRunnersFromFile } from './lib/importer.js';
import { startAutoLapChecker } from './lib/laps.js';
import { createServer } from './app.js';

async function bootstrap() {
  assertProductionConfig();
  migrate();

  // Profils types : un seul compte par profil, créé au démarrage depuis l'environnement s'il n'existe pas encore.
  const profiles = [
    { role: 'organisateur', label: 'Organisateur', username: config.initialAdminUsername, password: config.initialAdminPassword, env: 'INITIAL_ADMIN' },
    { role: 'chrono', label: 'Chronométrage', username: config.initialChronoUsername, password: config.initialChronoPassword, env: 'INITIAL_CHRONO' },
  ];
  for (const p of profiles) {
    if (q1('SELECT 1 FROM app_users WHERE role = ? AND disabled = 0', p.role)) continue;
    if (!p.username || !p.password) {
      console.warn(`[auth] aucun compte « ${p.role} » : définis ${p.env}_USERNAME et ${p.env}_PASSWORD.`);
      continue;
    }
    if (p.password.length < 14) throw new Error(`${p.env}_PASSWORD doit contenir au moins 14 caractères.`);
    const id = uuid();
    run(
      'INSERT INTO app_users (id, username, display_name, password_hash, role, initial_tokens, created_at) VALUES (?,?,?,?,?,0,?)',
      id, p.username, p.label, bcrypt.hashSync(p.password, 12), p.role, nowIso(),
    );
    audit(null, 'user.bootstrap', 'user', id);
    console.log(`[auth] compte ${p.role} « ${p.username} » créé.`);
  }

  await loadRunnersFromFile();

  const server = createServer();
  server.listen(config.port, () => console.log(`[serveur] Backyard de l’ENSIIE en écoute sur le port ${config.port}`));
  startAutoLapChecker();
}

bootstrap().catch((e) => {
  console.error('[démarrage]', e instanceof Error ? e.message : e);
  process.exit(1);
});
