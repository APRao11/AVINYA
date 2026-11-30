import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { io as ioClient } from 'socket.io-client';
import { startServer } from '../server/app.js';
import { computeRecord } from '../server/services/recordService.js';

const BASE = { lat: 12.9716, lng: 77.5946 };
const KM_PER_DEG_LAT = (6371 * Math.PI) / 180;
const north = (km) => ({ lat: BASE.lat + km / KM_PER_DEG_LAT, lng: BASE.lng });
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const PHOTO = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avinya-record-'));
let server;
let base;

async function call(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function onlineResponder(name, point) {
  const form = new FormData();
  const fields = {
    name,
    role: 'Doctor',
    qualification: 'MBBS',
    identity_id: `ID-${name}`,
    institution: 'City Hospital',
    phone: '+91 98450 12345',
    email: `${name.replace(/\W/g, '').toLowerCase()}@example.com`,
    password: 'supersecret',
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set('document', new Blob([PDF], { type: 'application/pdf' }), 'licence.pdf');
  const res = await fetch(`${base}/api/responders`, { method: 'POST', body: form });
  const id = (await res.json()).responder.id;
  await call('PATCH', `/api/responders/${id}/verification`, { decision: 'verify' });
  await call('PATCH', `/api/responders/${id}/location`, { latitude: point.lat, longitude: point.lng });
  await call('PATCH', `/api/responders/${id}/availability`, { available: true });
  return id;
}

const createEmergency = () =>
  call('POST', '/api/emergencies', { emergency_type: 'Accident', latitude: BASE.lat, longitude: BASE.lng, scene_photo: PHOTO });

before(async () => {
  server = await startServer({
    port: 0,
    databasePath: path.join(tmp, 'test.db'),
    uploadDir: path.join(tmp, 'uploads'),
    geminiApiKey: '',
    pushEnabled: false,
    cleanupIntervalMs: 60 * 60 * 1000,
    serveClient: false,
    logRequests: false,
    logger: { info() {}, warn() {} },
  });
  base = `http://localhost:${server.port}`;
});

after(async () => {
  await server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('who reported the ambulance', () => {
  test('records the bystander, or the responder with their role', async () => {
    const lead = await onlineResponder('Dr. Lead', north(0.2));
    const backup = await onlineResponder('Dr. Backup', north(0.8));

    const first = (await createEmergency()).data.emergency.id;
    const byCaller = await call('PATCH', `/api/emergencies/${first}/ambulance-status`, { ambulance_arrived: true });
    assert.equal(byCaller.status, 200);
    assert.equal(byCaller.data.emergency.ambulance_reported_by_type, 'bystander');
    assert.equal(byCaller.data.emergency.ambulance_reported_by_name, null);

    const second = (await createEmergency()).data.emergency.id;
    await call('PATCH', `/api/emergencies/${second}/accept`, { responder_id: lead });
    await call('PATCH', `/api/emergencies/${second}/accept`, { responder_id: backup });
    const byBackup = await call('PATCH', `/api/emergencies/${second}/ambulance-status`, {
      ambulance_arrived: true,
      responder_id: backup,
    });
    assert.equal(byBackup.status, 200);
    const reported = byBackup.data.emergency;
    assert.equal(reported.ambulance_reported_by_type, 'responder');
    assert.equal(reported.ambulance_reported_by_id, backup);
    assert.equal(reported.ambulance_reported_by_name, 'Dr. Backup');
    assert.equal(reported.ambulance_reported_by_role, 'secondary');

    // The responder feed carries the same fields, so each responder can show "You" or a name.
    const leadFeed = await call('GET', `/api/responder/emergencies?responder_id=${lead}`);
    const item = leadFeed.data.emergencies.find((entry) => entry.id === second);
    assert.equal(item.ambulance_reported_by_id, backup);
  });
});

describe('backup joining', () => {
  test('the accepted event says who joined and who is primary', async () => {
    const lead = await onlineResponder('Dr. Near', north(0.1));
    const helper = await onlineResponder('Dr. Helper', north(0.9));
    const id = (await createEmergency()).data.emergency.id;
    await call('PATCH', `/api/emergencies/${id}/accept`, { responder_id: lead });

    const socket = ioClient(base, { transports: ['websocket'], forceNew: true });
    await new Promise((resolve) => socket.once('connect', resolve));
    socket.emit('joinResponder', lead);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const update = new Promise((resolve) => socket.on('emergency:update', (payload) => payload.reason === 'accepted' && resolve(payload)));
    await call('PATCH', `/api/emergencies/${id}/accept`, { responder_id: helper });
    const payload = await update;
    socket.close();

    assert.equal(payload.responder_id, helper);
    assert.equal(payload.responder_name, 'Dr. Helper');
    assert.equal(payload.assignment_role, 'secondary');
    assert.equal(payload.primary_responder_id, lead);
  });
});

describe('responder record', () => {
  test('survives cleanup and counts responses, primary roles and handled emergencies', async () => {
    const hero = await onlineResponder('Dr. Hero', north(0.1));
    const id = (await createEmergency()).data.emergency.id;
    assert.equal((await call('PATCH', `/api/emergencies/${id}/accept`, { responder_id: hero })).status, 200);
    assert.equal((await call('PATCH', `/api/emergencies/${id}/handled`, { responder_id: hero })).status, 200);

    // Simulate the privacy cleanup removing the emergency entirely.
    server.db.prepare('DELETE FROM emergency_responses WHERE emergency_id = ?').run(id);
    server.db.prepare('DELETE FROM emergencies WHERE id = ?').run(id);

    const { status, data } = await call('GET', `/api/responders/${hero}/record`);
    assert.equal(status, 200);
    const { record } = data;
    assert.deepEqual(
      { responses: record.stats.responses, primary: record.stats.primary, resolved: record.stats.resolved, quick: record.stats.quick },
      { responses: 1, primary: 1, resolved: 1, quick: 1 },
    );
    assert.equal(record.points, undefined, 'no points: this is recognition, not a competition');
    assert.equal(record.level, undefined);
    const reached = record.milestones.map((milestone) => milestone.key);
    assert.deepEqual(reached.sort(), ['first_response', 'quick_to_act', 'took_the_lead']);
    assert.equal(record.recent[0].outcome, 'resolved');

    assert.equal((await call('GET', '/api/responders/99999/record')).status, 404);
  });

  test('a withdrawn response does not count, and milestones appear only once reached', () => {
    const rows = [
      { emergency_id: 1, emergency_type: 'Burns', kind: 'accepted', role: 'secondary', response_seconds: 200, created_at: '2026-11-01T10:00:00Z' },
      { emergency_id: 1, emergency_type: 'Burns', kind: 'withdrew', role: null, response_seconds: null, created_at: '2026-11-01T10:02:00Z' },
    ];
    assert.equal(computeRecord(rows).stats.responses, 0);

    const many = Array.from({ length: 4 }, (_, index) => ({
      emergency_id: 10 + index,
      emergency_type: 'Accident',
      kind: 'accepted',
      role: 'secondary',
      response_seconds: 120,
      created_at: `2026-11-0${index + 1}T10:00:00Z`,
    }));
    const record = computeRecord(many);
    const keys = record.milestones.map((milestone) => milestone.key);
    assert.ok(keys.includes('team_player'));
    assert.ok(!keys.includes('lifeline'), 'unreached milestones are not listed');
  });
});
