import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { startServer } from '../server/app.js';

const BASE = { lat: 12.9716, lng: 77.5946 };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const PHOTO = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avinya-push-'));
let server;
let base;
const sent = [];
let failWith = null;

async function call(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function register(name) {
  const form = new FormData();
  const fields = {
    name, role: 'Doctor', qualification: 'MBBS', identity_id: 'KMC-1', institution: 'City Hospital',
    phone: '+91 98450 12345', email: `${name.replace(/\W/g, '').toLowerCase()}@example.com`, password: 'supersecret',
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set('document', new Blob([PDF], { type: 'application/pdf' }), 'licence.pdf');
  const res = await fetch(`${base}/api/responders`, { method: 'POST', body: form });
  return (await res.json()).responder.id;
}

async function onlineResponder(name, { verify = true, available = true } = {}) {
  const id = await register(name);
  if (verify) await call('PATCH', `/api/responders/${id}/verification`, { decision: 'verify' });
  await call('PATCH', `/api/responders/${id}/location`, { latitude: BASE.lat, longitude: BASE.lng });
  if (verify && available) await call('PATCH', `/api/responders/${id}/availability`, { available: true });
  return id;
}

const subscription = (n) => ({ endpoint: `https://push.example.com/send/${n}`, keys: { p256dh: `p${n}`, auth: `a${n}` } });
const createEmergency = () =>
  call('POST', '/api/emergencies', { emergency_type: 'Accident', latitude: BASE.lat, longitude: BASE.lng, scene_photo: PHOTO });
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

before(async () => {
  server = await startServer({
    port: 0,
    databasePath: path.join(tmp, 'push.db'),
    uploadDir: path.join(tmp, 'uploads'),
    geminiApiKey: '',
    cleanupIntervalMs: 60 * 60 * 1000,
    serveClient: false,
    logRequests: false,
    logger: { info() {}, warn() {} },
    pushSender: async (sub, payload, options) => {
      if (failWith) throw Object.assign(new Error('gone'), { statusCode: failWith });
      sent.push({ sub, payload: JSON.parse(payload), options });
    },
  });
  base = `http://localhost:${server.port}`;
});

after(async () => {
  await server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('web push', () => {
  test('publishes a public key and keeps the private key out of the response', async () => {
    const { status, data } = await call('GET', '/api/push/config');
    assert.equal(status, 200);
    assert.equal(data.enabled, true);
    assert.match(data.public_key, /^[A-Za-z0-9_-]{80,}$/);
    assert.ok(!JSON.stringify(data).includes('private'));
    assert.ok(fs.existsSync(path.join(tmp, 'vapid-keys.json')), 'keys are stored next to the database');
  });

  test('only verified responders can subscribe, and bad subscriptions are rejected', async () => {
    const unverified = await onlineResponder('Pending Person', { verify: false });
    assert.equal((await call('POST', `/api/responders/${unverified}/push-subscription`, { subscription: subscription(1) })).status, 403);
    const id = await onlineResponder('Verified One');
    assert.equal((await call('POST', `/api/responders/${id}/push-subscription`, { subscription: { endpoint: 'http://insecure' } })).status, 400);
    assert.equal((await call('POST', `/api/responders/${id}/push-subscription`, { subscription: { endpoint: 'https://x.example/1' } })).status, 400);
    assert.equal((await call('POST', `/api/responders/${id}/push-subscription`, { subscription: subscription(2) })).status, 201);
  });

  test('a new emergency notifies online, subscribed responders exactly once', async () => {
    const online = await onlineResponder('Online Subscribed');
    const offline = await onlineResponder('Offline Subscribed', { available: false });
    const noDevice = await onlineResponder('Online No Device');
    for (const [id, n] of [[online, 10], [offline, 11]]) {
      await call('POST', `/api/responders/${id}/push-subscription`, { subscription: subscription(n) });
    }
    sent.length = 0;
    const created = await createEmergency();
    assert.equal(created.status, 201);
    await settle();

    const endpoints = sent.filter((s) => s.payload.emergencyId === created.data.emergency.id).map((s) => s.sub.endpoint);
    assert.ok(endpoints.includes(subscription(10).endpoint), 'online responder is notified');
    assert.ok(!endpoints.includes(subscription(11).endpoint), 'offline responder is not');
    assert.equal(new Set(endpoints).size, endpoints.length, 'no duplicate notifications');
    const mine = sent.find((s) => s.sub.endpoint === subscription(10).endpoint);
    assert.equal(mine.payload.url, '/responder');
    assert.equal(mine.options.urgency, 'high');
    assert.match(mine.payload.body, /Road accident/);
    assert.ok(noDevice);
  });

  test('once someone is primary, the others still deciding are asked to accept as backup', async () => {
    const lead = await onlineResponder('Backup Test Lead');
    const deciding = await onlineResponder('Backup Test Deciding');
    for (const [id, n] of [[lead, 40], [deciding, 41]]) {
      await call('POST', `/api/responders/${id}/push-subscription`, { subscription: subscription(n) });
    }
    const created = await createEmergency();
    const id = created.data.emergency.id;
    await settle();
    sent.length = 0;

    assert.equal((await call('PATCH', `/api/emergencies/${id}/accept`, { responder_id: lead })).status, 200);
    await settle();

    const toDeciding = sent.filter((s) => s.sub.endpoint === subscription(41).endpoint && s.payload.kind === 'primary-assigned');
    assert.equal(toDeciding.length, 1, 'the responder still deciding gets one accept-as-backup notification');
    assert.equal(toDeciding[0].payload.title, 'Accept as backup?');
    assert.equal(toDeciding[0].payload.tag, `emergency-${id}`, 'it replaces the earlier new-emergency notification');
    assert.ok(
      !sent.some((s) => s.sub.endpoint === subscription(40).endpoint && s.payload.kind === 'primary-assigned'),
      'the new primary is not asked to accept as backup',
    );
  });

  test('responders who already declined are not notified again, and gone subscriptions are removed', async () => {
    const id = await onlineResponder('Will Decline');
    await call('POST', `/api/responders/${id}/push-subscription`, { subscription: subscription(20) });
    const created = await createEmergency();
    await settle();
    await call('PATCH', `/api/emergencies/${created.data.emergency.id}/reject`, { responder_id: id });
    sent.length = 0;
    await server.services.push.notifyNewEmergency(created.data.emergency.id, [id]);
    assert.equal(sent.length, 0);

    const gone = await onlineResponder('Stale Device');
    await call('POST', `/api/responders/${gone}/push-subscription`, { subscription: subscription(30) });
    failWith = 410;
    await createEmergency();
    await settle();
    failWith = null;
    const left = server.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint = ?').get(subscription(30).endpoint).n;
    assert.equal(left, 0, 'a 410 response removes the subscription');
  });

  test('test notification works only with a subscribed device', async () => {
    const lonely = await onlineResponder('No Subscription');
    assert.equal((await call('POST', `/api/responders/${lonely}/push-test`)).status, 409);
    await call('POST', `/api/responders/${lonely}/push-subscription`, { subscription: subscription(40) });
    sent.length = 0;
    const res = await call('POST', `/api/responders/${lonely}/push-test`);
    assert.equal(res.status, 200);
    assert.equal(res.data.sent, 1);
    assert.equal(sent[0].payload.test, true);
  });

  test('unsubscribing removes only that device', async () => {
    const id = await onlineResponder('Two Devices');
    await call('POST', `/api/responders/${id}/push-subscription`, { subscription: subscription(50) });
    await call('POST', `/api/responders/${id}/push-subscription`, { subscription: subscription(51) });
    await call('DELETE', `/api/responders/${id}/push-subscription`, { endpoint: subscription(50).endpoint });
    const rows = server.db.prepare('SELECT endpoint FROM push_subscriptions WHERE responder_id = ?').all(id);
    assert.deepEqual(rows.map((r) => r.endpoint), [subscription(51).endpoint]);
  });
});

describe('responders on an accepted emergency', () => {
  test('can report the ambulance; outsiders cannot; withdrawing is flagged', async () => {
    const helper = await onlineResponder('Helper');
    const outsider = await onlineResponder('Outsider');
    const created = await createEmergency();
    const id = created.data.emergency.id;

    const early = await call('PATCH', `/api/emergencies/${id}/ambulance-status`, { ambulance_arrived: true, responder_id: helper });
    assert.equal(early.status, 403, 'must accept first');

    assert.equal((await call('PATCH', `/api/emergencies/${id}/accept`, { responder_id: helper })).status, 200);
    assert.equal((await call('PATCH', `/api/emergencies/${id}/ambulance-status`, { ambulance_arrived: true, responder_id: outsider })).status, 403);
    const ok = await call('PATCH', `/api/emergencies/${id}/ambulance-status`, { ambulance_arrived: true, responder_id: helper });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.emergency.ambulance_arrival_status, 'arrived');

    const withdrawn = await call('PATCH', `/api/emergencies/${id}/reject`, { responder_id: helper });
    assert.equal(withdrawn.data.withdrawn, true);
    const declined = await call('PATCH', `/api/emergencies/${id}/reject`, { responder_id: outsider });
    assert.equal(declined.data.withdrawn, false, 'declining without accepting is not a withdrawal');
  });
});
