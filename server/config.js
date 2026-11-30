import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveFromRoot(value) {
  return path.isAbsolute(value) ? value : path.resolve(ROOT_DIR, value);
}

function pick(override, ...candidates) {
  if (override !== undefined) return override;
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== '') return candidate;
  }
  return undefined;
}

/**
 * Builds runtime configuration from environment variables.
 * `overrides` lets tests run isolated servers (temp database, port 0, no Gemini key).
 */
export function loadConfig(overrides = {}) {
  const env = process.env;
  const port = Number(pick(overrides.port, env.PORT, 3001));

  return {
    rootDir: ROOT_DIR,
    port: Number.isFinite(port) ? port : 3001,
    databasePath: resolveFromRoot(pick(overrides.databasePath, env.DATABASE_PATH, './data/emergency-response.db')),
    uploadDir: resolveFromRoot(pick(overrides.uploadDir, env.UPLOAD_DIR, './data/uploads')),
    geminiApiKey: String(pick(overrides.geminiApiKey, env.GEMINI_API_KEY, env.API_KEY, '') ?? '').trim(),
    geminiModel: String(pick(overrides.geminiModel, env.GEMINI_MODEL, 'gemini-3.6-flash')).trim(),
    passwordSalt: String(pick(overrides.passwordSalt, env.PASSWORD_SALT, 'mvp-development-salt')),
    clientOrigin: String(pick(overrides.clientOrigin, env.CLIENT_ORIGIN, 'http://localhost:5173')),
    isProduction: pick(overrides.isProduction, env.NODE_ENV === 'production'),
    cleanupIntervalMs: pick(overrides.cleanupIntervalMs, 60 * 1000),
    serveClient: pick(overrides.serveClient, true),
    logRequests: pick(overrides.logRequests, true),
    // Web Push for responder alerts. Keys are generated and stored next to the database if not provided.
    pushEnabled: pick(overrides.pushEnabled, env.PUSH_ENABLED === 'false' ? false : true),
    vapidPublicKey: String(pick(overrides.vapidPublicKey, env.VAPID_PUBLIC_KEY, '') ?? '').trim(),
    vapidPrivateKey: String(pick(overrides.vapidPrivateKey, env.VAPID_PRIVATE_KEY, '') ?? '').trim(),
    vapidSubject: String(pick(overrides.vapidSubject, env.VAPID_SUBJECT, 'mailto:alerts@avinya.local')).trim(),
  };
}
