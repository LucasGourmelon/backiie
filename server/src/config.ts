import path from 'node:path';

const env = process.env;
const bool = (v: string | undefined) => v === 'true' || v === '1';

export const isProd = env.NODE_ENV === 'production';

export const config = {
  port: Number(env.PORT || 1443),
  sqlitePath: env.SQLITE_PATH || path.resolve(process.cwd(), 'data/backyard.sqlite'),
  sessionSecret: env.SESSION_SECRET || 'dev-only-secret-change-me-dev-only-secret',
  cookieSecure: bool(env.COOKIE_SECURE),
  initialAdminUsername: env.INITIAL_ADMIN_USERNAME || '',
  initialAdminPassword: env.INITIAL_ADMIN_PASSWORD || '',
  initialChronoUsername: env.INITIAL_CHRONO_USERNAME || '',
  initialChronoPassword: env.INITIAL_CHRONO_PASSWORD || '',
  runnersImportFile: env.RUNNERS_IMPORT_FILE || '',
  publicBaseUrl: env.PUBLIC_BASE_URL || '',
};


export function assertProductionConfig() {
  if (isProd && config.sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET doit contenir au moins 32 caractères en production.');
  }
}
