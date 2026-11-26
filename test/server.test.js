import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import Database from 'better-sqlite3';
import { io as ioClient } from 'socket.io-client';
import { startServer } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { createAiService, parseGuidanceSteps } from '../server/services/aiService.js';
import { choosePrimary } from '../server/services/emergencyService.js';

const BASE = { lat: 12.9716, lng: 77.5946 }; // Bengaluru
const KM_PER_DEG_LAT = (6371 * Math.PI) / 180;
const north = (km) => ({ lat: BASE.lat + km / KM_PER_DEG_LAT, lng: BASE.lng });

// Minimal buffers with correct magic bytes.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const PHOTO = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avinya-test-'));
let server;
let base;

const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();

async function call(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

async function register(overrides = {}, { file = PDF, filename = 'licence.pdf', type = 'application/pdf' } = {}) {
  const fields = {
    name: 'Dr. Test',
    role: 'Doctor',
    qualification: 'MBBS',
    identity_id: 'KMC-1234',
    institution: 'City Hospital',
    phone: '+91 98450 12345',
    email: 'doc@example.com',
    password: 'supersecret',
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) form.set(key, value);
  if (file) form.set('document', new Blob([file], { type }), filename);
  const res = await fetch(`${base}/api/responders`, { method: 'POST', body: form });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function onlineResponder(name, point) {
  const { data } = await register({ name, email: `${name.replace(/\W/g, '').toLowerCase()}@example.com` });
  const id = data.responder.id;
  assert.equal((await call('PATCH', `/api/responders/${id}/verification`, { decision: 'verify' })).status, 200);
  assert.equal((await call('PATCH', `/api/responders/${id}/location`, { latitude: point.lat, longitude: point.lng })).status, 200);
  assert.equal((await call('PATCH', `/api/responders/${id}/availability`, { available: true })).status, 200);
  return id;
}

async function createEmergency(extra = {}) {
  return call('POST', '/api/emergencies', {
    emergency_type: 'Accident',
    latitude: BASE.lat,
    longitude: BASE.lng,
    scene_photo: PHOTO,
    ...extra,
  });
}

const feed = (id, params = '') => call('GET', `/api/responder/emergencies?responder_id=${id}${params}`);
const backdateCreated = (id, ms) => server.db.prepare('UPDATE emergencies SET created_at = ? WHERE id = ?').run(isoAgo(ms), id);

function connectSocket() {
  return new Promise((resolve, reject) => {
    const socket = ioClient(base, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function nextUpdate(socket, predicate = () => true, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('emergency:update', handler);
      reject(new Error('Timed out waiting for emergency:update'));
    }, timeoutMs);
    function handler(payload) {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off('emergency:update', handler);
      resolve(payload);
    }
    socket.on('emergency:update', handler);
  });
}

const tick = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

before(async () => {
  server = await startServer({
    port: 0,
    databasePath: path.join(tmp, 'test.db'),
    uploadDir: path.join(tmp, 'uploads'),
    geminiApiKey: '',
    cleanupIntervalMs: 60 * 60 * 1000,
    serveClient: false,
    logRequests: false,
    logger: { info() {} },
  });
  base = `http://localhost:${server.port}`;
});

after(async () => {
  await server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('responder registration and admin review', () => {
  test('rejects incomplete registrations with a clear message', async () => {
    const shortPassword = await register({ password: 'short' });
    assert.equal(shortPassword.status, 400);
    assert.match(shortPassword.data.error, /8 characters/);

    const noDocument = await register({}, { file: null });
    assert.equal(noDocument.status, 400);
    assert.match(noDocument.data.error, /document/i);

    const wrongType = await register({}, { file: Buffer.from('hello'), filename: 'notes.txt', type: 'text/plain' });
    assert.equal(wrongType.status, 400);

    const fakePdf = await register({}, { file: Buffer.from('not really a pdf'), filename: 'x.pdf' });
    assert.equal(fakePdf.status, 400);

    const tooBig = await register({}, { file: Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]) });
    assert.equal(tooBig.status, 400);
    assert.match(tooBig.data.error, /5 MB/);

    const badRole = await register({ role: 'Surgeon' });
    assert.equal(badRole.status, 400);
  });

  test('new accounts are pending, offline and never expose secrets', async () => {
    const { status, data } = await register({ name: 'Pending Person', email: 'pending@example.com' });
    assert.equal(status, 201);
    assert.match(data.message, /submitted for institutional verification/);
    assert.equal(data.responder.verified, false);
    assert.equal(data.responder.available, false);
    assert.equal(data.responder.verification_status, 'pending');

    const list = await call('GET', '/api/responders');
    const raw = JSON.stringify(list.data);
    assert.ok(!raw.includes('password_hash') && !raw.includes('document_path'));
    assert.equal(list.data.responders[0].name, 'Pending Person', 'newest first');

    const stored = server.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(data.responder.id);
    assert.match(stored.password_hash, /^[0-9a-f]{64}$/, 'scrypt 32 bytes hex');
  });

  test('pending and rejected responders cannot go online, see alerts or photos', async () => {
    const pending = (await register({ name: 'Still Pending', email: 'still@example.com' })).data.responder.id;
    assert.equal((await call('PATCH', `/api/responders/${pending}/availability`, { available: true })).status, 403);
    assert.equal((await feed(pending)).status, 403);

    const rejected = (await register({ name: 'Rejected One', email: 'rej@example.com' })).data.responder.id;
    const decision = await call('PATCH', `/api/responders/${rejected}/verification`, { decision: 'reject' });
    assert.equal(decision.status, 200);
    assert.equal(decision.data.message, 'Responder rejected.');
    assert.equal((await call('PATCH', `/api/responders/${rejected}/availability`, { available: true })).status, 403);

    const again = await call('PATCH', `/api/responders/${rejected}/verification`, { decision: 'verify' });
    assert.equal(again.status, 409);
    assert.equal(again.data.error, 'This responder has already been reviewed.');

    const created = await createEmergency();
    const photoPending = await fetch(`${base}/api/emergencies/${created.data.emergency.id}/photo?responder_id=${pending}`);
    assert.equal(photoPending.status, 403);
    const photoRejected = await fetch(`${base}/api/emergencies/${created.data.emergency.id}/photo?responder_id=${rejected}`);
    assert.equal(photoRejected.status, 403);
    const photoAnonymous = await fetch(`${base}/api/emergencies/${created.data.emergency.id}/photo`);
    assert.equal(photoAnonymous.status, 403);
    await call('PATCH', `/api/emergencies/${created.data.emergency.id}/handled`, { actor: 'bystander' });
  });

  test('verification is final and document downloads keep the original filename', async () => {
    const id = (await register({ name: 'Verify Me', email: 'verify@example.com' }, { filename: 'My Licence.pdf' })).data
      .responder.id;
    const ok = await call('PATCH', `/api/responders/${id}/verification`, { decision: 'verify' });
    assert.equal(ok.data.message, 'Responder verified.');
    assert.equal(ok.data.responder.available, false);
    assert.equal((await call('PATCH', `/api/responders/${id}/verification`, { decision: 'reject' })).status, 409);

    const doc = await fetch(`${base}/api/responders/${id}/document`);
    assert.equal(doc.status, 200);
    assert.match(doc.headers.get('content-disposition'), /My Licence\.pdf/);
  });
});

describe('emergency lifecycle', () => {
  let near; // 0.5 km
  let far; // 1.5 km
  let nearest; // 0.2 km
  let emergencyId;
  let responderSocket;
  let bystanderSocket;

  before(async () => {
    // Earlier tests may have left verified responders online at other points; take them offline.
    server.db.prepare('UPDATE users SET available = 0').run();
    near = await onlineResponder('Asha Near', north(0.5));
    far = await onlineResponder('Farid Far', north(1.5));
    nearest = await onlineResponder('Neha Nearest', north(0.2));
    responderSocket = await connectSocket();
    responderSocket.emit('joinResponder', near);
    await tick();
  });

  after(() => {
    responderSocket?.close();
    bystanderSocket?.close();
  });

  test('socket.io long-polling works alongside Express (no double responses)', async () => {
    const polling = ioClient(base, { transports: ['polling'], forceNew: true });
    await new Promise((resolve, reject) => {
      polling.once('connect', resolve);
      polling.once('connect_error', reject);
    });
    polling.emit('joinResponder', near);
    await tick(100);
    const update = nextUpdate(polling, (p) => p.reason === 'status-changed');
    const created = await createEmergency();
    await call('PATCH', `/api/emergencies/${created.data.emergency.id}/status`, { status: 'Searching for nearby responders' });
    await update;
    polling.close();
    await call('PATCH', `/api/emergencies/${created.data.emergency.id}/handled`, { actor: 'bystander' });
    const health = await call('GET', '/api/health');
    assert.equal(health.status, 200, 'server still alive');
  });

  test('validates alerts: type, location, note and mandatory photo', async () => {
    assert.equal((await createEmergency({ emergency_type: 'Earthquake' })).status, 400);
    assert.equal((await createEmergency({ latitude: null })).status, 400, 'null must not become 0');
    assert.equal((await createEmergency({ latitude: '' })).status, 400);
    assert.equal((await createEmergency({ latitude: 91 })).status, 400);
    assert.equal((await createEmergency({ longitude: Infinity })).status, 400);
    assert.equal((await createEmergency({ description: 'x'.repeat(241) })).status, 400);
    assert.equal((await createEmergency({ scene_photo: undefined })).status, 400);
    assert.equal((await createEmergency({ scene_photo: 'data:image/gif;base64,R0lGODlh' })).status, 400);
    assert.equal((await createEmergency({ scene_photo: 'data:image/jpeg;base64,' })).status, 400);
    const tooLarge = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]);
    const big = await createEmergency({ scene_photo: `data:image/jpeg;base64,${tooLarge.toString('base64')}` });
    assert.equal(big.status, 400);
  });

  test('returns 413 with a friendly message when the body exceeds 20 MB', async () => {
    const huge = JSON.stringify({ emergency_type: 'Accident', scene_photo: 'x'.repeat(21 * 1024 * 1024) });
    const res = await call('POST', '/api/emergencies', huge);
    assert.equal(res.status, 413);
    assert.equal(res.data.error, 'The photo is too large. Please upload a smaller image.');
  });

  test('matches verified online responders within 1 km and notifies them in real time', async () => {
    const update = nextUpdate(responderSocket, (p) => p.reason === 'created');
    const res = await createEmergency({ description: 'Bike skid near the bus stop' });
    assert.equal(res.status, 201);
    emergencyId = res.data.emergency.id;
    const payload = await update;
    assert.equal(payload.emergencyId, emergencyId);

    assert.equal(res.data.matched_responder_count, 2);
    assert.deepEqual(res.data.matched_responders.map((r) => r.id).sort(), [near, nearest].sort());
    assert.equal(res.data.matched_responders.find((r) => r.id === nearest).distance_km, 0.2);
    const emergency = res.data.emergency;
    assert.equal(emergency.status, 'Searching for nearby responders');
    assert.equal(emergency.search_radius_km, 1);
    assert.equal(emergency.has_scene_photo, true);
    assert.ok(!('scene_photo_path' in emergency));
    assert.match(emergency.created_at, /T.*Z$/);

    bystanderSocket = await connectSocket();
    bystanderSocket.emit('joinEmergency', emergencyId);
    await tick();
  });

  test('responder feed includes in-radius alerts with distance, ETA and stage', async () => {
    const nearFeed = await feed(near);
    assert.equal(nearFeed.data.location_status, 'fresh');
    const item = nearFeed.data.emergencies.find((e) => e.id === emergencyId);
    assert.ok(item, 'near responder sees the alert');
    assert.equal(item.distance_km, 0.5);
    assert.equal(item.eta_minutes, 2); // round(0.5 * 3) = 2 (1.5 rounds up)
    assert.equal(item.search_stage, 'Stage 1 (1.0 km initial)');
    assert.equal(item.responder_status, 'incoming');
    assert.equal(item.eta_method, 'straight_line_distance_estimate');
    assert.equal(item.photo_url, `/api/emergencies/${emergencyId}/photo?responder_id=${near}`);

    const farFeed = await feed(far);
    assert.ok(!farFeed.data.emergencies.some((e) => e.id === emergencyId), '1.5 km responder not yet alerted');

    const photo = await fetch(`${base}${item.photo_url}`);
    assert.equal(photo.status, 200);
    assert.equal(Buffer.from(await photo.arrayBuffer()).subarray(0, 3).toString('hex'), 'ffd8ff');
  });

  test('does not expand before 30 seconds', async () => {
    backdateCreated(emergencyId, 29 * 1000);
    const res = await call('GET', `/api/emergencies/${emergencyId}`);
    assert.equal(res.data.emergency.search_radius_km, 1);
  });

  test('expands to 2 km after 30 s with no acceptance and keeps original matches', async () => {
    backdateCreated(emergencyId, 31 * 1000);
    const farSocket = await connectSocket();
    farSocket.emit('joinResponder', far);
    await tick();
    const expansion = nextUpdate(farSocket, (p) => p.reason === 'radius-expanded');

    const res = await call('GET', `/api/emergencies/${emergencyId}`);
    assert.equal(res.data.emergency.search_radius_km, 2);
    assert.equal(res.data.emergency.status, 'Expanding search to 2 km');
    assert.ok(res.data.emergency.radius_expanded_at);
    assert.equal(res.data.emergency.matched_responder_count, 3);
    assert.deepEqual([...res.data.emergency.matched_responder_ids].sort(), [near, far, nearest].sort());
    await expansion;
    farSocket.close();

    const item = (await feed(far)).data.emergencies.find((e) => e.id === emergencyId);
    assert.ok(item, 'newly in-range responder now sees it');
    assert.equal(item.search_stage, 'Stage 2 (2.0 km expanded)');
  });

  test('first acceptance becomes primary; a responder ≥1 min faster replaces them', async () => {
    const accepted = nextUpdate(bystanderSocket, (p) => p.reason === 'accepted');
    const first = await call('PATCH', `/api/emergencies/${emergencyId}/accept`, { responder_id: far });
    assert.equal(first.status, 200);
    assert.equal(first.data.message, 'Emergency accepted. You are the Primary Responder based on the current ETA estimate.');
    assert.equal(first.data.emergency.assigned_responder_id, far);
    assert.equal(first.data.emergency.primary_responder_eta_minutes, 5); // round(1.5 * 3) = round(4.5) = 5
    assert.equal(first.data.emergency.status, 'Primary responder selected');
    await accepted;

    const second = await call('PATCH', `/api/emergencies/${emergencyId}/accept`, { responder_id: near });
    assert.match(second.data.message, /Primary Responder/);
    assert.equal(second.data.emergency.assigned_responder_id, near);

    const third = await call('PATCH', `/api/emergencies/${emergencyId}/accept`, { responder_id: nearest });
    assert.match(third.data.message, /Primary Responder/);
    assert.equal(third.data.emergency.assigned_responder_id, nearest);

    const view = (await call('GET', `/api/emergencies/${emergencyId}`)).data.emergency;
    assert.equal(view.primary_responder_name, 'Neha Nearest');
    assert.equal(view.primary_responder_role, 'Doctor');
    assert.equal(view.primary_responder_eta_minutes, 1);
    assert.ok(Math.abs(view.primary_responder_latitude - north(0.2).lat) < 1e-9);
    assert.equal(view.accepted_count, 3);
    assert.deepEqual(
      view.accepted_responders.map((r) => [r.id, r.assignment_role]),
      [
        [far, 'secondary'],
        [near, 'secondary'],
        [nearest, 'primary'],
      ],
    );

    const farItem = (await feed(far)).data.emergencies.find((e) => e.id === emergencyId);
    assert.equal(farItem.responder_status, 'accepted');
    assert.equal(farItem.responder_assignment_role, 'secondary');
    assert.equal(farItem.accepted_count, 3);
  });

  test('primary is kept unless the new best is at least 1 minute faster', () => {
    const current = { id: 1, eta_minutes: 3, accepted_ms: 1 };
    const sameEta = { id: 2, eta_minutes: 3, accepted_ms: 0 };
    assert.equal(choosePrimary(1, [current, sameEta]).id, 1);
    const faster = { id: 3, eta_minutes: 2, accepted_ms: 5 };
    assert.equal(choosePrimary(1, [current, faster]).id, 3);
    assert.equal(choosePrimary(null, [current, sameEta]).id, 2, 'no current primary: lowest ETA then earliest');
    assert.equal(choosePrimary(99, [current]).id, 1, 'invalid current primary is replaced');
  });

  test('declining primaries are replaced, then the status reverts when nobody remains', async () => {
    let res = await call('PATCH', `/api/emergencies/${emergencyId}/reject`, { responder_id: nearest });
    assert.equal(res.status, 200);
    assert.equal(res.data.message, `Alert #${emergencyId} declined for your account. Other eligible responders remain notified.`);
    assert.equal(res.data.emergency.assigned_responder_id, near);
    assert.equal(res.data.emergency.status, 'Primary responder selected');
    assert.deepEqual(res.data.emergency.rejected_responder_ids, [nearest]);

    res = await call('PATCH', `/api/emergencies/${emergencyId}/reject`, { responder_id: near });
    assert.equal(res.data.emergency.assigned_responder_id, far);

    res = await call('PATCH', `/api/emergencies/${emergencyId}/reject`, { responder_id: far });
    assert.equal(res.data.emergency.assigned_responder_id, null);
    assert.equal(res.data.emergency.status, 'Expanding search to 2 km', 'radius is 2 km');
    assert.deepEqual(res.data.emergency.accepted_responder_ids, []);

    const declined = (await feed(near)).data.emergencies.find((e) => e.id === emergencyId);
    assert.equal(declined.responder_status, 'rejected');

    res = await call('PATCH', `/api/emergencies/${emergencyId}/accept`, { responder_id: near });
    assert.equal(res.data.emergency.assigned_responder_id, near);
    assert.ok(!res.data.emergency.rejected_responder_ids.includes(near));
  });

  test('a 1 km alert reverts to "Searching for nearby responders"', async () => {
    const created = await createEmergency({ emergency_type: 'Cardiac emergency' });
    const id = created.data.emergency.id;
    await call('PATCH', `/api/emergencies/${id}/accept`, { responder_id: nearest });
    const res = await call('PATCH', `/api/emergencies/${id}/reject`, { responder_id: nearest });
    assert.equal(res.data.emergency.status, 'Searching for nearby responders');
    assert.equal(res.data.emergency.assigned_responder_id, null);
    await call('PATCH', `/api/emergencies/${id}/handled`, { actor: 'bystander' });
  });

  test('ambulance status updates and is broadcast', async () => {
    assert.equal((await call('PATCH', `/api/emergencies/${emergencyId}/ambulance-status`, { ambulance_arrived: 'yes' })).status, 400);
    const broadcast = nextUpdate(responderSocket, (p) => p.reason === 'ambulance-status-changed');
    const res = await call('PATCH', `/api/emergencies/${emergencyId}/ambulance-status`, { ambulance_arrived: true });
    assert.equal(res.data.emergency.ambulance_arrival_status, 'arrived');
    await broadcast;
  });

  test('only accepted responders can mark handled; handled alerts linger 2 minutes', async () => {
    const notAccepted = await call('PATCH', `/api/emergencies/${emergencyId}/handled`, { responder_id: far });
    assert.equal(notAccepted.status, 403);

    const resolved = nextUpdate(bystanderSocket, (p) => p.reason === 'resolved');
    const res = await call('PATCH', `/api/emergencies/${emergencyId}/handled`, { responder_id: near });
    assert.equal(res.status, 200);
    assert.equal(res.data.emergency.status, 'resolved');
    assert.equal(res.data.emergency.handled_by_type, 'Primary responder');
    assert.equal(res.data.emergency.handled_by_name, 'Asha Near');
    const payload = await resolved;
    assert.equal(payload.handled_by_type, 'Primary responder');
    assert.equal(payload.handled_by_name, 'Asha Near');

    assert.equal((await call('PATCH', `/api/emergencies/${emergencyId}/handled`, { actor: 'bystander' })).status, 409);
    assert.equal((await call('PATCH', `/api/emergencies/${emergencyId}/accept`, { responder_id: far })).status, 409);

    const list = await call('GET', '/api/emergencies');
    assert.ok(!list.data.emergencies.some((e) => e.id === emergencyId), 'resolved alerts leave the active list');

    assert.ok((await feed(near)).data.emergencies.some((e) => e.id === emergencyId), 'still visible right after');
    server.db.prepare('UPDATE emergencies SET resolved_at = ? WHERE id = ?').run(isoAgo(2 * 60 * 1000 + 5000), emergencyId);
    assert.ok(!(await feed(near)).data.emergencies.some((e) => e.id === emergencyId), 'gone after 2 minutes');
  });

  test('bystander handling records "Bystander" with no name', async () => {
    const id = (await createEmergency()).data.emergency.id;
    const res = await call('PATCH', `/api/emergencies/${id}/handled`, { actor: 'bystander' });
    assert.equal(res.data.emergency.handled_by_type, 'Bystander');
    assert.equal(res.data.emergency.handled_by_name, null);
  });

  test('"Other" alerts take a 3–240 character description without re-notifying', async () => {
    const plain = (await createEmergency()).data.emergency.id;
    assert.equal((await call('PATCH', `/api/emergencies/${plain}/description`, { description: 'Something' })).status, 400);

    const other = (await createEmergency({ emergency_type: 'Other' })).data.emergency;
    assert.equal(other.description, null);
    assert.equal((await call('PATCH', `/api/emergencies/${other.id}/description`, { description: '  ab ' })).status, 400);
    assert.equal(
      (await call('PATCH', `/api/emergencies/${other.id}/description`, { description: 'x'.repeat(241) })).status,
      400,
    );

    let notified = false;
    const listener = () => {
      notified = true;
    };
    responderSocket.on('emergency:update', listener);
    const res = await call('PATCH', `/api/emergencies/${other.id}/description`, { description: '  Child choking  ' });
    await tick(150);
    responderSocket.off('emergency:update', listener);
    assert.equal(res.status, 200);
    assert.equal(res.data.emergency.description, 'Child choking');
    assert.equal(notified, false);
  });

  test('generic status endpoint validates statuses', async () => {
    const id = (await createEmergency()).data.emergency.id;
    assert.equal((await call('PATCH', `/api/emergencies/${id}/status`, { status: 'Done' })).status, 400);
    const res = await call('PATCH', `/api/emergencies/${id}/status`, { status: 'Help on the way' });
    assert.equal(res.data.emergency.status, 'Help on the way');
    assert.ok(!(await call('GET', '/api/emergencies')).data.emergencies.some((e) => e.id === id));
    assert.ok(!(await feed(near)).data.emergencies.some((e) => e.id === id));
  });

  test('stale or missing responder locations return an empty feed', async () => {
    server.db.prepare('UPDATE users SET location_updated_at = ? WHERE id = ?').run(isoAgo(16 * 60 * 1000), far);
    const stale = await feed(far);
    assert.equal(stale.data.location_status, 'stale');
    assert.deepEqual(stale.data.emergencies, []);
    const refreshed = await feed(far, `&latitude=${north(1.5).lat}&longitude=${BASE.lng}`);
    assert.equal(refreshed.data.location_status, 'fresh');

    server.db.prepare('UPDATE users SET location_updated_at = ? WHERE id = ?').run(isoAgo(16 * 60 * 1000), far);
    const accept = await call('PATCH', `/api/emergencies/${(await createEmergency()).data.emergency.id}/accept`, {
      responder_id: far,
    });
    assert.equal(accept.status, 403, 'accept needs a fresh location');
  });

  test('legacy SQLite timestamps without a zone are treated as UTC', async () => {
    const id = (await createEmergency()).data.emergency.id;
    const sqliteStyle = new Date(Date.now() - 31 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    server.db.prepare('UPDATE emergencies SET created_at = ? WHERE id = ?').run(sqliteStyle, id);
    const res = await call('GET', `/api/emergencies/${id}`);
    assert.equal(res.data.emergency.search_radius_km, 2);
  });
});

describe('cleanup', () => {
  test('deletes expired emergencies, their responses and photo files', async () => {
    const unresolved = (await createEmergency()).data.emergency.id;
    const resolved = (await createEmergency()).data.emergency.id;
    const fresh = (await createEmergency()).data.emergency.id;
    await call('PATCH', `/api/emergencies/${resolved}/handled`, { actor: 'bystander' });

    const photoOf = (id) => server.db.prepare('SELECT scene_photo_path FROM emergencies WHERE id = ?').get(id).scene_photo_path;
    const unresolvedPhoto = photoOf(unresolved);
    const resolvedPhoto = photoOf(resolved);
    assert.ok(fs.existsSync(unresolvedPhoto));

    backdateCreated(unresolved, 30 * 60 * 1000 + 1000);
    server.db.prepare('UPDATE emergencies SET resolved_at = ? WHERE id = ?').run(isoAgo(15 * 60 * 1000 + 1000), resolved);

    const orphan = path.join(path.dirname(unresolvedPhoto), 'orphan.jpg');
    fs.writeFileSync(orphan, JPEG);
    const old = new Date(Date.now() - 31 * 60 * 1000);
    fs.utimesSync(orphan, old, old);

    const result = server.services.cleanup.run();
    assert.ok(result.deletedEmergencies.includes(unresolved));
    assert.ok(result.deletedEmergencies.includes(resolved));
    assert.ok(!result.deletedEmergencies.includes(fresh));
    assert.ok(!fs.existsSync(unresolvedPhoto));
    assert.ok(!fs.existsSync(resolvedPhoto));
    assert.ok(!fs.existsSync(orphan));
    assert.equal((await call('GET', `/api/emergencies/${unresolved}`)).status, 404);
    assert.equal(
      server.db.prepare('SELECT COUNT(*) AS n FROM emergency_responses WHERE emergency_id IN (?, ?)').get(unresolved, resolved).n,
      0,
    );
  });

  test('ids are never reused after deletion', async () => {
    const before = (await createEmergency()).data.emergency.id;
    server.db.prepare('DELETE FROM emergencies WHERE id = ?').run(before);
    const afterId = (await createEmergency()).data.emergency.id;
    assert.ok(afterId > before);
  });
});

describe('AI guidance', () => {
  test('returns 503 GEMINI_NOT_CONFIGURED without a key and validates input', async () => {
    const res = await call('POST', '/api/ai/emergency-guidance', { description: 'Person fainted in the heat' });
    assert.equal(res.status, 503);
    assert.equal(res.data.code, 'GEMINI_NOT_CONFIGURED');
    assert.match(res.data.error, /108/);
    assert.equal((await call('POST', '/api/ai/emergency-guidance', { description: '   ' })).status, 400);
    assert.equal((await call('POST', '/api/ai/emergency-guidance', { description: 'x'.repeat(1001) })).status, 400);
  });

  test('the old endpoint is retired with 410', async () => {
    const res = await call('POST', '/api/first-aid/ai', {});
    assert.equal(res.status, 410);
    assert.equal(res.data.replacement, '/api/ai/emergency-guidance');
  });

  test('parses model text into at most four clean steps', () => {
    const steps = parseGuidanceSteps(
      '1. **Make sure** the area is safe before approaching.\n- Stay with the person. Keep them calm and still.\n* ok\n3) Loosen any tight clothing around the neck.\n4. Watch their breathing until help arrives.',
    );
    assert.deepEqual(steps, [
      'Make sure the area is safe before approaching.',
      'Stay with the person.',
      'Keep them calm and still.',
      'Loosen any tight clothing around the neck.',
    ]);
  });

  test('sends only the description, with temperature 0.3, and maps errors', async () => {
    let captured;
    const okService = createAiService(
      { geminiApiKey: 'secret-key', geminiModel: 'test-model', isProduction: false },
      {
        clientFactory: () => ({
          models: {
            generateContent: async (request) => {
              captured = request;
              return { text: 'Keep the person seated and calm.\nDo not leave them alone.' };
            },
          },
        }),
      },
    );
    const result = await okService.getEmergencyGuidance({ description: 'Elderly man dizzy at the market', latitude: 1 });
    assert.equal(result.guidance.title, 'Immediate guidance');
    assert.equal(result.guidance.urgent, true);
    assert.equal(result.guidance.steps.length, 2);
    assert.match(result.guidance.disclaimer, /not a substitute for professional medical care/);
    assert.equal(captured.config.temperature, 0.3);
    assert.equal(captured.model, 'test-model');
    assert.ok(captured.contents.includes('Elderly man dizzy'));
    assert.ok(!JSON.stringify(captured).includes('latitude'));

    const failing = (error) =>
      createAiService(
        { geminiApiKey: 'secret-key', geminiModel: 'm', isProduction: true },
        { clientFactory: () => ({ models: { generateContent: async () => Promise.reject(error) } }) },
      );
    const cases = [
      [Object.assign(new Error('API key not valid: secret-key'), { status: 400 }), 'GEMINI_AUTH_FAILED'],
      [Object.assign(new Error('models/x is not found'), { status: 404 }), 'GEMINI_MODEL_NOT_FOUND'],
      [Object.assign(new Error('Resource exhausted'), { status: 429 }), 'GEMINI_RATE_LIMITED'],
      [Object.assign(new Error('Service Unavailable'), { status: 503 }), 'GEMINI_SERVICE_UNAVAILABLE'],
      [Object.assign(new Error('aborted'), { name: 'AbortError' }), 'GEMINI_TIMEOUT'],
      [new Error('weird'), 'GEMINI_REQUEST_FAILED'],
    ];
    for (const [error, code] of cases) {
      await assert.rejects(failing(error).getEmergencyGuidance({ description: 'Something happened' }), (thrown) => {
        assert.equal(thrown.code, code);
        assert.ok(!JSON.stringify(thrown.extra).includes('secret-key'), 'never leaks the key');
        assert.equal(thrown.extra.detail, undefined, 'no detail in production');
        return true;
      });
    }
  });
});

describe('schema upgrades', () => {
  test('adds missing columns to an old database without losing verified responders', () => {
    const file = path.join(tmp, 'legacy.db');
    const legacy = new Database(file);
    legacy.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL, verified INTEGER DEFAULT 0);
      INSERT INTO users (name, role, verified) VALUES ('Old Doctor', 'Doctor', 1), ('Old Student', 'Medical Student', 0);
      CREATE TABLE emergencies (id INTEGER PRIMARY KEY AUTOINCREMENT, emergency_type TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE emergency_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, emergency_id INTEGER, responder_id INTEGER, status TEXT);
      INSERT INTO emergency_responses (emergency_id, responder_id, status) VALUES (1, 1, 'accepted'), (1, 1, 'rejected');
    `);
    legacy.close();

    const db = openDatabase(file);
    const columns = db.prepare('PRAGMA table_info(emergencies)').all().map((c) => c.name);
    assert.ok(columns.includes('matched_responder_ids') && columns.includes('handled_by_name'));
    const users = db.prepare('SELECT name, verification_status FROM users ORDER BY id').all();
    assert.deepEqual(users, [
      { name: 'Old Doctor', verification_status: 'verified' },
      { name: 'Old Student', verification_status: 'pending' },
    ]);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM emergency_responses').get().n, 1, 'duplicates collapsed');
    db.close();
  });
});
