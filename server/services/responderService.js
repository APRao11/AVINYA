import crypto from 'node:crypto';
import path from 'node:path';
import { RESPONDER_ROLES, VERIFICATION } from '../constants.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { parseCoordinates } from '../lib/geo.js';
import { matchesSignature, readFileHead } from '../lib/files.js';
import { nowIso } from '../lib/time.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;

export function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

/** Public view of a responder. Never includes password hash or document path. */
export function toPublicResponder(user) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    qualification: user.qualification,
    identity_id: user.identity_id,
    institution: user.institution,
    phone: user.phone,
    email: user.email,
    verified: user.verified === 1,
    available: user.available === 1,
    verification_status: user.verification_status,
    document_filename: user.document_filename,
    has_document: Boolean(user.document_path),
    location_updated_at: user.location_updated_at,
    created_at: user.created_at,
  };
}

function cleanText(value, maxLength = 200) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function createResponderService({ db, config, files, realtime }) {
  const sql = {
    get: db.prepare('SELECT * FROM users WHERE id = ?'),
    insert: db.prepare(`
      INSERT INTO users (
        name, phone, email, role, qualification, identity_id, institution,
        document_filename, document_path, password_hash,
        verified, available, verification_status, created_at
      ) VALUES (
        @name, @phone, @email, @role, @qualification, @identity_id, @institution,
        @document_filename, @document_path, @password_hash,
        0, 0, 'pending', @created_at
      )
    `),
    list: db.prepare(`
      SELECT * FROM users WHERE role IN ('Doctor', 'Medical Student', 'Trained Volunteer')
      ORDER BY COALESCE(created_at, '') DESC, id DESC
    `),
    verify: db.prepare(
      "UPDATE users SET verified = 1, available = 0, verification_status = 'verified' WHERE id = ? AND verification_status = 'pending'",
    ),
    reject: db.prepare(
      "UPDATE users SET verified = 0, available = 0, verification_status = 'rejected' WHERE id = ? AND verification_status = 'pending'",
    ),
    setAvailability: db.prepare('UPDATE users SET available = ? WHERE id = ?'),
    setLocation: db.prepare('UPDATE users SET latitude = ?, longitude = ?, location_updated_at = ? WHERE id = ?'),
    primaryAssignments: db.prepare(
      "SELECT id FROM emergencies WHERE assigned_responder_id = ? AND status != 'resolved'",
    ),
  };

  function load(id) {
    const user = sql.get.get(id);
    if (!user) throw notFound('Responder account not found.');
    return user;
  }

  /** Validates registration fields. `file` is the multer upload (already size/type filtered). */
  function register(body, file) {
    const fields = {
      name: cleanText(body?.name ?? body?.full_name, 120),
      role: cleanText(body?.role ?? body?.responder_type, 40),
      qualification: cleanText(body?.qualification, 300),
      identity_id: cleanText(body?.identity_id, 80),
      institution: cleanText(body?.institution, 160),
      phone: cleanText(body?.phone, 30),
      email: cleanText(body?.email, 160).toLowerCase(),
    };
    const password = typeof body?.password === 'string' ? body.password : '';

    const errors = {};
    if (!fields.name) errors.name = 'Enter your full name.';
    if (!RESPONDER_ROLES.includes(fields.role)) errors.role = 'Choose Doctor, Medical Student or Trained Volunteer.';
    if (!fields.qualification) errors.qualification = 'Enter your qualification or training details.';
    if (!fields.identity_id) errors.identity_id = 'Enter your Student ID or Doctor ID.';
    if (!fields.institution) errors.institution = 'Enter your institution or hospital.';
    const phoneDigits = fields.phone.replace(/\D/g, '');
    if (!fields.phone) errors.phone = 'Enter your phone number.';
    else if (!/^\+?[\d\s()-]+$/.test(fields.phone) || phoneDigits.length < 10 || phoneDigits.length > 15) {
      errors.phone = 'Enter a valid phone number (10 to 15 digits).';
    }
    if (!fields.email) errors.email = 'Enter your email address.';
    else if (!EMAIL.test(fields.email)) errors.email = 'Enter a valid email address.';
    if (!password) errors.password = 'Create a password.';
    else if (password.length < MIN_PASSWORD_LENGTH) errors.password = 'Use at least 8 characters for your password.';
    if (!file) errors.document = 'Upload your verification document (PDF, JPG or PNG, up to 5 MB).';
    else if (!matchesSignature(readFileHead(file.path), file.mimetype)) {
      errors.document = 'This file does not look like a valid PDF, JPG or PNG. Please choose another file.';
    }

    const errorKeys = Object.keys(errors);
    if (errorKeys.length) {
      if (file) files.removeFile(file.path);
      throw badRequest(errors[errorKeys[0]], { code: 'VALIDATION_FAILED', extra: { fields: errors } });
    }

    const info = sql.insert.run({
      ...fields,
      document_filename: path.basename(file.originalname || 'document').slice(0, 180),
      document_path: file.path,
      password_hash: hashPassword(password, config.passwordSalt),
      created_at: nowIso(),
    });
    return {
      responder: toPublicResponder(sql.get.get(Number(info.lastInsertRowid))),
      message:
        'Your details have been submitted for institutional verification. Your account will become active after verification. An admin will review your registration and uploaded document.',
    };
  }

  function list() {
    return sql.list.all().map(toPublicResponder);
  }

  function decide(id, body) {
    const decision = body?.decision;
    if (decision !== 'verify' && decision !== 'reject') {
      throw badRequest('Decision must be "verify" or "reject".');
    }
    const user = load(id);
    if (user.verification_status !== VERIFICATION.PENDING) {
      throw conflict('This responder has already been reviewed.');
    }
    const result = (decision === 'verify' ? sql.verify : sql.reject).run(id);
    if (result.changes === 0) throw conflict('This responder has already been reviewed.');
    return {
      responder: toPublicResponder(sql.get.get(id)),
      message: decision === 'verify' ? 'Responder verified.' : 'Responder rejected.',
    };
  }

  function getDocument(id) {
    const user = load(id);
    if (!user.document_path || !files.fileExists(user.document_path)) {
      throw notFound('No document is available for this responder.');
    }
    return { path: user.document_path, filename: user.document_filename || path.basename(user.document_path) };
  }

  function setAvailability(id, body) {
    if (typeof body?.available !== 'boolean') throw badRequest('available must be true or false.');
    const user = load(id);
    if (user.verified !== 1) throw forbidden('Only verified responders can go online.');
    sql.setAvailability.run(body.available ? 1 : 0, id);
    return { responder: toPublicResponder(sql.get.get(id)) };
  }

  function setLocation(id, body) {
    const coordinates = parseCoordinates(body?.latitude, body?.longitude);
    if (!coordinates) throw badRequest('A valid latitude and longitude are required.');
    const user = load(id);
    if (user.verified !== 1) throw forbidden('Only verified responders can share their location.');
    const updatedAt = nowIso();
    sql.setLocation.run(coordinates.latitude, coordinates.longitude, updatedAt, id);

    // Let bystanders tracking this responder see the live position without waiting for their poll.
    // Only emergency rooms are notified, so responder dashboards don't loop on their own updates.
    for (const { id: emergencyId } of sql.primaryAssignments.all(id)) {
      realtime.emitEmergencyUpdate(emergencyId, 'responder-location', []);
    }
    return { responder: { id, ...coordinates, location_updated_at: updatedAt } };
  }

  return { register, list, decide, getDocument, setAvailability, setLocation, load };
}
