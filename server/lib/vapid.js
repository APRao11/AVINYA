import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const toBase64Url = (buffer) => Buffer.from(buffer).toString('base64url');

/** Generates a VAPID key pair (P-256) in the base64url form browsers and web-push expect. */
export function generateVapidKeys() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const publicKey = toBase64Url(
    Buffer.concat([Buffer.from([0x04]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]),
  );
  return { publicKey, privateKey: jwk.d };
}

/**
 * Uses VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY when set. Otherwise keys are created once and stored
 * beside the database, so existing browser subscriptions keep working across restarts.
 */
export function loadOrCreateVapidKeys(config, logger = console) {
  if (config.vapidPublicKey && config.vapidPrivateKey) {
    return { publicKey: config.vapidPublicKey, privateKey: config.vapidPrivateKey };
  }
  const file = path.join(path.dirname(config.databasePath), 'vapid-keys.json');
  try {
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (stored?.publicKey && stored?.privateKey) return stored;
  } catch {
    /* no usable file yet */
  }
  const keys = generateVapidKeys();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  } catch (error) {
    logger.warn?.(`[push] Could not save VAPID keys (${error.message}). Push subscriptions will reset on restart.`);
  }
  return keys;
}
