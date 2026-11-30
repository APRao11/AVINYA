import { badRequest, forbidden, notFound, conflict } from '../lib/errors.js';
import { etaMinutes, hasCoordinates, haversineKm, roundTo } from '../lib/geo.js';
import { loadOrCreateVapidKeys } from '../lib/vapid.js';

const TYPE_LABELS = {
  Accident: 'Road accident',
  'Cardiac emergency': 'Cardiac emergency',
  Burns: 'Fire / burn',
  'Unconscious Person': 'Unconscious person',
};

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_REMEMBERED = 2000;

/**
 * Web Push for responders: a notification (with sound and vibration) reaches a verified, online responder
 * even when AVINYA is closed or the screen is off. Delivery follows the same events as Socket.IO.
 *
 * `sender(subscription, payload, options)` is injectable for tests; by default the optional `web-push`
 * package is loaded. Without it (or with PUSH_ENABLED=false) push is reported as disabled and
 * everything else keeps working.
 */
export function createPushService({ db, config, logger = console, sender } = {}) {
  const sql = {
    upsert: db.prepare(`
      INSERT INTO push_subscriptions (responder_id, endpoint, p256dh, auth)
      VALUES (@responder_id, @endpoint, @p256dh, @auth)
      ON CONFLICT(endpoint) DO UPDATE SET
        responder_id = excluded.responder_id, p256dh = excluded.p256dh, auth = excluded.auth
    `),
    forResponder: db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE responder_id = ?'),
    removeEndpoint: db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?'),
    removeOwned: db.prepare('DELETE FROM push_subscriptions WHERE responder_id = ? AND endpoint = ?'),
    emergency: db.prepare('SELECT id, emergency_type, latitude, longitude, status FROM emergencies WHERE id = ?'),
    response: db.prepare('SELECT status FROM emergency_responses WHERE emergency_id = ? AND responder_id = ?'),
    user: db.prepare('SELECT id, verified, available, latitude, longitude FROM users WHERE id = ?'),
  };

  let keys = null;
  let send = sender ?? null;
  let ready = false;
  const notified = new Set();

  /** Call once at startup. Resolves to whether push can be used. */
  async function init() {
    if (config.pushEnabled === false) return false;
    try {
      keys = loadOrCreateVapidKeys(config, logger);
      if (!send) {
        const module = await import('web-push');
        const webpush = module.default ?? module;
        webpush.setVapidDetails(config.vapidSubject, keys.publicKey, keys.privateKey);
        send = (subscription, payload, options) => webpush.sendNotification(subscription, payload, options);
      }
      ready = true;
    } catch (error) {
      ready = false;
      logger.warn?.(`[push] Web Push is off: ${error.message}. Run "npm install" to add the web-push package.`);
    }
    return ready;
  }

  function publicConfig() {
    return { enabled: ready, public_key: ready ? keys.publicKey : null };
  }

  function loadVerifiedResponder(responderId) {
    const responder = sql.user.get(responderId);
    if (!responder) throw notFound('Responder account not found.');
    if (responder.verified !== 1) throw forbidden('Only verified responders can turn on alerts.');
    return responder;
  }

  function subscribe(responderId, subscription) {
    if (!ready) throw conflict('Push alerts are not available on this server.', { code: 'PUSH_DISABLED' });
    loadVerifiedResponder(responderId);
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;
    if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > MAX_ENDPOINT_LENGTH) {
      throw badRequest('That notification subscription is not valid.');
    }
    if (typeof p256dh !== 'string' || typeof auth !== 'string' || !p256dh || !auth) {
      throw badRequest('That notification subscription is missing its keys.');
    }
    sql.upsert.run({ responder_id: responderId, endpoint, p256dh, auth });
    return { ok: true };
  }

  function unsubscribe(responderId, endpoint) {
    if (typeof endpoint !== 'string' || !endpoint) throw badRequest('An endpoint is required.');
    sql.removeOwned.run(responderId, endpoint);
    return { ok: true };
  }

  async function deliver(subscription, payload, options) {
    try {
      await send(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        payload,
        options,
      );
      return true;
    } catch (error) {
      const status = Number(error?.statusCode ?? error?.status);
      if (status === 404 || status === 410) {
        sql.removeEndpoint.run(subscription.endpoint); // the browser dropped this subscription
      } else {
        logger.warn?.(`[push] Delivery failed (${status || error?.message}).`);
      }
      return false;
    }
  }

  function remember(key) {
    notified.add(key);
    if (notified.size > MAX_REMEMBERED) notified.delete(notified.values().next().value);
  }

  /**
   * Notifies each given responder once per emergency. Skips responders who are offline, unverified,
   * already responded, or have no subscribed device.
   */
  async function notifyNewEmergency(emergencyId, responderIds = []) {
    if (!ready) return 0;
    const emergency = sql.emergency.get(emergencyId);
    if (!emergency || emergency.status === 'resolved') return 0;
    let delivered = 0;

    for (const responderId of new Set(responderIds.filter(Boolean))) {
      const key = `${emergencyId}:${responderId}`;
      if (notified.has(key)) continue;
      if (sql.response.get(emergencyId, responderId)) continue;
      const user = sql.user.get(responderId);
      if (!user || user.verified !== 1 || user.available !== 1) continue;
      const subscriptions = sql.forResponder.all(responderId);
      if (!subscriptions.length) continue;
      remember(key);

      const label = TYPE_LABELS[emergency.emergency_type] ?? emergency.emergency_type;
      let body = `${label} nearby. Open AVINYA to respond.`;
      if (hasCoordinates(user.latitude, user.longitude)) {
        const km = haversineKm(emergency.latitude, emergency.longitude, user.latitude, user.longitude);
        body = `${label} · ${roundTo(km, 1)} km away · about ${etaMinutes(km)} min`;
      }
      const payload = JSON.stringify({
        title: 'New emergency nearby',
        body,
        tag: `emergency-${emergencyId}`,
        emergencyId,
        url: '/responder',
      });
      const results = await Promise.all(
        subscriptions.map((subscription) =>
          deliver(subscription, payload, { TTL: 120, urgency: 'high', topic: `em${emergencyId}` }),
        ),
      );
      delivered += results.filter(Boolean).length;
    }
    return delivered;
  }

  /**
   * Once someone becomes primary, the other alerted responders who haven't answered get their
   * "New emergency" notification replaced (same tag) with an "accept as backup" one. Once per emergency.
   */
  async function notifyPrimaryAssigned(emergencyId, responderIds = [], extra = {}) {
    if (!ready || extra.assignment_role !== 'primary') return 0;
    const key = `primary:${emergencyId}`;
    if (notified.has(key)) return 0;
    const emergency = sql.emergency.get(emergencyId);
    if (!emergency || emergency.status === 'resolved') return 0;
    remember(key);
    const label = TYPE_LABELS[emergency.emergency_type] ?? emergency.emergency_type;
    const who = extra.responder_name ?? 'A responder';
    let delivered = 0;
    for (const responderId of new Set(responderIds.filter(Boolean))) {
      if (responderId === Number(extra.responder_id)) continue;
      if (sql.response.get(emergencyId, responderId)) continue; // already accepted or declined
      const user = sql.user.get(responderId);
      if (!user || user.verified !== 1 || user.available !== 1) continue;
      const subscriptions = sql.forResponder.all(responderId);
      if (!subscriptions.length) continue;
      const payload = JSON.stringify({
        title: 'Accept as backup?',
        body: `${who} is now the primary responder for this ${label.toLowerCase()}. You can still help as backup.`,
        tag: `emergency-${emergencyId}`,
        emergencyId,
        url: '/responder',
        kind: 'primary-assigned',
      });
      const results = await Promise.all(
        subscriptions.map((subscription) => deliver(subscription, payload, { TTL: 300, urgency: 'high', topic: `em${emergencyId}` })),
      );
      delivered += results.filter(Boolean).length;
    }
    return delivered;
  }

  /** Tells the primary responder that someone joined as backup. Once per (emergency, backup). */
  async function notifyBackupJoined(emergencyId, extra = {}) {
    if (!ready) return 0;
    const primaryId = Number(extra.primary_responder_id);
    const backupId = Number(extra.responder_id);
    if (!primaryId || !backupId || primaryId === backupId || extra.assignment_role !== 'secondary') return 0;
    const key = `backup:${emergencyId}:${backupId}`;
    if (notified.has(key)) return 0;
    const emergency = sql.emergency.get(emergencyId);
    if (!emergency || emergency.status === 'resolved') return 0;
    const subscriptions = sql.forResponder.all(primaryId);
    if (!subscriptions.length) return 0;
    remember(key);
    const who = extra.responder_name
      ? `${extra.responder_name}${extra.responder_role ? ` (${extra.responder_role})` : ''}`
      : 'Another responder';
    const payload = JSON.stringify({
      title: 'Backup is on the way',
      body: `${who} joined you as backup.`,
      tag: `backup-${emergencyId}-${backupId}`,
      emergencyId,
      url: '/responder',
      kind: 'backup-joined',
    });
    const results = await Promise.all(
      subscriptions.map((subscription) => deliver(subscription, payload, { TTL: 300, urgency: 'high' })),
    );
    return results.filter(Boolean).length;
  }

  /** Lets a responder check that alerts reach this device (used by the readiness checklist). */
  async function sendTest(responderId) {
    if (!ready) throw conflict('Push alerts are not available on this server.', { code: 'PUSH_DISABLED' });
    loadVerifiedResponder(responderId);
    const subscriptions = sql.forResponder.all(responderId);
    if (!subscriptions.length) {
      throw conflict('Turn on alerts on this device first.', { code: 'NO_SUBSCRIPTION' });
    }
    const payload = JSON.stringify({
      title: 'AVINYA test alert',
      body: 'If you can see and hear this, emergency alerts will reach you.',
      tag: 'avinya-test',
      url: '/responder',
      test: true,
    });
    const results = await Promise.all(subscriptions.map((subscription) => deliver(subscription, payload, { TTL: 60, urgency: 'high' })));
    return { sent: results.filter(Boolean).length };
  }

  return { init, publicConfig, subscribe, unsubscribe, notifyNewEmergency, notifyPrimaryAssigned, notifyBackupJoined, sendTest };
}
