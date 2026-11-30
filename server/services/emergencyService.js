import {
  ALLOWED_STATUSES,
  AMBULANCE_STATUS,
  EMERGENCY_TYPES,
  ETA_METHOD,
  EXPANDED_RADIUS_KM,
  HANDLED_BY,
  INITIAL_RADIUS_KM,
  LOCATION_FRESHNESS_MS,
  MAX_DESCRIPTION_LENGTH,
  MIN_OTHER_DESCRIPTION_LENGTH,
  NON_EXPANDABLE_STATUSES,
  PRIMARY_REPLACEMENT_THRESHOLD_MINUTES,
  RADIUS_EXPANSION_MS,
  RESOLVED_VISIBLE_MS,
  SEARCH_STAGE_LABELS,
  STATUS,
} from '../constants.js';
import { badRequest, conflict, forbidden, notFound, parsePositiveInt } from '../lib/errors.js';
import { etaMinutes, hasCoordinates, haversineKm, parseCoordinates, roundTo } from '../lib/geo.js';
import { nowIso, parseTimestamp } from '../lib/time.js';

export function parseIdList(value) {
  if (Array.isArray(value)) return value.map(parsePositiveInt).filter(Boolean);
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? [...new Set(parsed.map(parsePositiveInt).filter(Boolean))] : [];
  } catch {
    return [];
  }
}

const uniqueIds = (...lists) => [...new Set(lists.flat().filter(Boolean))];

export function isFreshLocation(user, nowMs = Date.now()) {
  if (!user || !hasCoordinates(user.latitude, user.longitude)) return false;
  const updated = parseTimestamp(user.location_updated_at);
  return updated !== null && nowMs - updated <= LOCATION_FRESHNESS_MS;
}

function compareAccepted(a, b) {
  const etaA = Number.isFinite(a.eta_minutes) ? a.eta_minutes : Infinity;
  const etaB = Number.isFinite(b.eta_minutes) ? b.eta_minutes : Infinity;
  if (etaA !== etaB) return etaA - etaB;
  const timeA = a.accepted_ms ?? Infinity;
  const timeB = b.accepted_ms ?? Infinity;
  if (timeA !== timeB) return timeA - timeB;
  return a.id - b.id;
}

/** Lowest ETA wins; ties go to the earliest acceptance, then the lowest id. */
export function pickBestResponder(accepted) {
  return accepted.length ? [...accepted].sort(compareAccepted)[0] : null;
}

/**
 * Keeps the current primary unless the best candidate is at least
 * PRIMARY_REPLACEMENT_THRESHOLD_MINUTES faster, or there is no valid current primary.
 */
export function choosePrimary(currentPrimaryId, accepted) {
  const best = pickBestResponder(accepted);
  if (!best) return null;
  const current = accepted.find((responder) => responder.id === currentPrimaryId);
  if (!current || !Number.isFinite(current.eta_minutes)) return best;
  if (best.id === current.id) return current;
  return best.eta_minutes <= current.eta_minutes - PRIMARY_REPLACEMENT_THRESHOLD_MINUTES ? best : current;
}

export function createEmergencyService({ db, realtime, photoStore }) {
  const sql = {
    getEmergency: db.prepare('SELECT * FROM emergencies WHERE id = ?'),
    getUser: db.prepare('SELECT * FROM users WHERE id = ?'),
    candidateResponders: db.prepare(`
      SELECT id, name, role, latitude, longitude, location_updated_at FROM users
      WHERE verified = 1 AND available = 1
        AND latitude IS NOT NULL AND longitude IS NOT NULL AND location_updated_at IS NOT NULL
    `),
    insertEmergency: db.prepare(`
      INSERT INTO emergencies (
        emergency_type, description, latitude, longitude, created_at, status,
        scene_photo_filename, scene_photo_path, matched_responder_count, search_radius_km,
        matched_responder_ids, accepted_responder_ids, rejected_responder_ids
      ) VALUES (
        @emergency_type, @description, @latitude, @longitude, @created_at, @status,
        @scene_photo_filename, @scene_photo_path, @matched_responder_count, @search_radius_km,
        @matched_responder_ids, '[]', '[]'
      )
    `),
    expandRadius: db.prepare(`
      UPDATE emergencies
      SET search_radius_km = @radius, radius_expanded_at = @expanded_at,
          matched_responder_ids = @matched_ids, matched_responder_count = @matched_count, status = @status
      WHERE id = @id AND search_radius_km < @radius AND assigned_responder_id IS NULL
    `),
    activeWithPhoto: db.prepare(`
      SELECT * FROM emergencies
      WHERE scene_photo_path IS NOT NULL AND status NOT IN ('Help on the way', 'rejected', 'resolved')
      ORDER BY created_at DESC, id DESC
    `),
    feedCandidates: db.prepare(`
      SELECT * FROM emergencies
      WHERE scene_photo_path IS NOT NULL AND status NOT IN ('Help on the way', 'rejected')
      ORDER BY created_at DESC, id DESC
    `),
    responsesForResponder: db.prepare('SELECT emergency_id, status FROM emergency_responses WHERE responder_id = ?'),
    getResponse: db.prepare('SELECT * FROM emergency_responses WHERE emergency_id = ? AND responder_id = ?'),
    insertResponse: db.prepare(`
      INSERT INTO emergency_responses (emergency_id, responder_id, status, created_at, eta_minutes, eta_distance_km, eta_method)
      VALUES (@emergency_id, @responder_id, @status, @created_at, @eta_minutes, @eta_distance_km, @eta_method)
    `),
    updateResponse: db.prepare(`
      UPDATE emergency_responses
      SET status = @status, created_at = @created_at, eta_minutes = @eta_minutes,
          eta_distance_km = @eta_distance_km, eta_method = @eta_method
      WHERE emergency_id = @emergency_id AND responder_id = @responder_id
    `),
    updateResponseEta: db.prepare(`
      UPDATE emergency_responses SET eta_minutes = ?, eta_distance_km = ? WHERE emergency_id = ? AND responder_id = ?
    `),
    acceptedResponses: db.prepare(`
      SELECT r.responder_id, r.created_at, r.eta_minutes, r.eta_distance_km,
             u.name, u.role, u.latitude, u.longitude, u.location_updated_at
      FROM emergency_responses r
      JOIN users u ON u.id = r.responder_id
      WHERE r.emergency_id = ? AND r.status = 'accepted'
    `),
    updateAssignment: db.prepare(`
      UPDATE emergencies
      SET status = @status, assigned_responder_id = @assigned_responder_id,
          primary_responder_eta_minutes = @primary_responder_eta_minutes, primary_eta_method = @primary_eta_method,
          accepted_responder_ids = @accepted_responder_ids, rejected_responder_ids = @rejected_responder_ids
      WHERE id = @id
    `),
    markResolved: db.prepare(`
      UPDATE emergencies SET status = 'resolved', resolved_at = ?, handled_by_type = ?, handled_by_name = ? WHERE id = ?
    `),
    setAmbulance: db.prepare(`
      UPDATE emergencies
      SET ambulance_arrival_status = @status, ambulance_reported_by_type = @by_type, ambulance_reported_by_id = @by_id,
          ambulance_reported_by_name = @by_name, ambulance_reported_at = @at
      WHERE id = @id
    `),
    logActivity: db.prepare(`
      INSERT INTO responder_activity (responder_id, emergency_id, emergency_type, kind, role, response_seconds, created_at)
      VALUES (@responder_id, @emergency_id, @emergency_type, @kind, @role, @response_seconds, @created_at)
    `),
    setDescription: db.prepare('UPDATE emergencies SET description = ? WHERE id = ?'),
    setStatus: db.prepare(`
      UPDATE emergencies SET status = @status,
        resolved_at = CASE WHEN @status = 'resolved' AND resolved_at IS NULL THEN @now ELSE resolved_at END
      WHERE id = @id
    `),
    updateResponderLocation: db.prepare(
      'UPDATE users SET latitude = ?, longitude = ?, location_updated_at = ? WHERE id = ?',
    ),
  };

  // ---------- helpers ----------

  function loadEmergency(id) {
    const row = sql.getEmergency.get(id);
    if (!row) throw notFound('This alert could not be found. It may have ended.');
    return row;
  }

  function loadResponder(id) {
    const responder = sql.getUser.get(id);
    if (!responder) throw notFound('Responder account not found.');
    return responder;
  }

  /** Adds a line to a responder's permanent record (survives the emergency being cleaned up). */
  function logActivity({ responderId, row, kind, role = null, responseSeconds = null, nowMs = Date.now() }) {
    sql.logActivity.run({
      responder_id: responderId,
      emergency_id: row.id,
      emergency_type: row.emergency_type ?? null,
      kind,
      role,
      response_seconds: responseSeconds,
      created_at: nowIso(nowMs),
    });
  }

  function relatedResponderIds(row) {
    return uniqueIds(
      parseIdList(row.matched_responder_ids),
      parseIdList(row.accepted_responder_ids),
      parseIdList(row.rejected_responder_ids),
    );
  }

  function findEligibleResponders(latitude, longitude, radiusKm, nowMs = Date.now()) {
    return sql.candidateResponders
      .all()
      .filter((user) => isFreshLocation(user, nowMs))
      .map((user) => ({ ...user, distance_km: haversineKm(latitude, longitude, user.latitude, user.longitude) }))
      .filter((user) => user.distance_km <= radiusKm)
      .sort((a, b) => a.distance_km - b.distance_km);
  }

  /** Accepted responders with their current ETA (from live location when known, else the stored estimate). */
  function getAcceptedResponders(row) {
    return sql.acceptedResponses.all(row.id).map((response) => {
      let etaMinutesValue = response.eta_minutes;
      let distanceKm = response.eta_distance_km;
      if (hasCoordinates(response.latitude, response.longitude)) {
        distanceKm = haversineKm(row.latitude, row.longitude, response.latitude, response.longitude);
        etaMinutesValue = etaMinutes(distanceKm);
      }
      return {
        id: response.responder_id,
        name: response.name,
        role: response.role,
        eta_minutes: Number.isFinite(etaMinutesValue) ? etaMinutesValue : null,
        eta_distance_km: roundTo(distanceKm, 2),
        accepted_at: response.created_at,
        accepted_ms: parseTimestamp(response.created_at),
      };
    });
  }

  function tagAccepted(accepted, primaryId) {
    return [...accepted]
      .sort((a, b) => (a.accepted_ms ?? 0) - (b.accepted_ms ?? 0) || a.id - b.id)
      .map(({ accepted_ms: _ignored, ...responder }) => ({
        ...responder,
        assignment_role: responder.id === primaryId ? 'primary' : 'secondary',
      }));
  }

  function serialize(row, nowMs = Date.now()) {
    const radius = Number(row.search_radius_km ?? INITIAL_RADIUS_KM);
    const createdMs = parseTimestamp(row.created_at);
    return {
      id: row.id,
      emergency_type: row.emergency_type,
      description: row.description ?? null,
      latitude: row.latitude,
      longitude: row.longitude,
      created_at: row.created_at,
      status: row.status,
      assigned_responder_id: row.assigned_responder_id ?? null,
      has_scene_photo: Boolean(row.scene_photo_path),
      scene_photo_filename: row.scene_photo_filename ?? null,
      matched_responder_count: row.matched_responder_count ?? 0,
      search_radius_km: radius,
      radius_expanded_at: row.radius_expanded_at ?? null,
      radius_expands_at:
        radius < EXPANDED_RADIUS_KM && createdMs !== null ? nowIso(createdMs + RADIUS_EXPANSION_MS) : null,
      matched_responder_ids: parseIdList(row.matched_responder_ids),
      accepted_responder_ids: parseIdList(row.accepted_responder_ids),
      rejected_responder_ids: parseIdList(row.rejected_responder_ids),
      primary_responder_eta_minutes: row.primary_responder_eta_minutes ?? null,
      primary_eta_method: row.primary_eta_method ?? null,
      ambulance_arrival_status: row.ambulance_arrival_status ?? null,
      ambulance_reported_by_type: row.ambulance_reported_by_type ?? null,
      ambulance_reported_by_id: row.ambulance_reported_by_id ?? null,
      ambulance_reported_by_name: row.ambulance_reported_by_name ?? null,
      ambulance_reported_by_role:
        row.ambulance_reported_by_type === 'responder' && row.ambulance_reported_by_id
          ? row.ambulance_reported_by_id === row.assigned_responder_id
            ? 'primary'
            : 'secondary'
          : null,
      ambulance_reported_at: row.ambulance_reported_at ?? null,
      resolved_at: row.resolved_at ?? null,
      handled_by_type: row.handled_by_type ?? null,
      handled_by_name: row.handled_by_name ?? null,
      server_time: nowIso(nowMs),
    };
  }

  /** Full view for the bystander: primary responder details, live location and recomputed ETA. */
  function serializeDetailed(row, nowMs = Date.now()) {
    const base = serialize(row, nowMs);
    const accepted = getAcceptedResponders(row);
    const primaryId = row.assigned_responder_id ?? null;
    const primaryUser = primaryId ? sql.getUser.get(primaryId) : null;
    const primaryHasLocation = primaryUser && hasCoordinates(primaryUser.latitude, primaryUser.longitude);
    let primaryEta = row.primary_responder_eta_minutes ?? null;
    if (primaryHasLocation) {
      primaryEta = etaMinutes(haversineKm(row.latitude, row.longitude, primaryUser.latitude, primaryUser.longitude));
    }
    return {
      ...base,
      primary_responder_eta_minutes: primaryUser ? primaryEta : base.primary_responder_eta_minutes,
      primary_responder: primaryUser
        ? {
            id: primaryUser.id,
            name: primaryUser.name,
            role: primaryUser.role,
            latitude: primaryHasLocation ? primaryUser.latitude : null,
            longitude: primaryHasLocation ? primaryUser.longitude : null,
            location_updated_at: primaryUser.location_updated_at ?? null,
          }
        : null,
      primary_responder_name: primaryUser?.name ?? null,
      primary_responder_role: primaryUser?.role ?? null,
      primary_responder_latitude: primaryHasLocation ? primaryUser.latitude : null,
      primary_responder_longitude: primaryHasLocation ? primaryUser.longitude : null,
      primary_responder_location_updated_at: primaryUser?.location_updated_at ?? null,
      accepted_responders: tagAccepted(accepted, primaryId),
      accepted_count: accepted.length,
    };
  }

  /**
   * Lazy radius expansion, evaluated whenever an emergency is read. After 30 s with nobody
   * accepted, widen to 2 km and add newly in-range responders to the matched list.
   */
  function maybeExpandRadius(row, nowMs = Date.now()) {
    if (!row) return row;
    if (row.assigned_responder_id) return row;
    if (parseIdList(row.accepted_responder_ids).length > 0) return row;
    if (NON_EXPANDABLE_STATUSES.includes(row.status)) return row;
    if (Number(row.search_radius_km ?? INITIAL_RADIUS_KM) >= EXPANDED_RADIUS_KM) return row;
    const createdMs = parseTimestamp(row.created_at);
    if (createdMs === null || nowMs - createdMs < RADIUS_EXPANSION_MS) return row;

    const eligible = findEligibleResponders(row.latitude, row.longitude, EXPANDED_RADIUS_KM, nowMs);
    const matchedIds = uniqueIds(parseIdList(row.matched_responder_ids), eligible.map((user) => user.id));
    const result = sql.expandRadius.run({
      id: row.id,
      radius: EXPANDED_RADIUS_KM,
      expanded_at: nowIso(nowMs),
      matched_ids: JSON.stringify(matchedIds),
      matched_count: matchedIds.length,
      status: STATUS.EXPANDING,
    });
    const updated = sql.getEmergency.get(row.id);
    if (result.changes > 0) {
      realtime.emitEmergencyUpdate(row.id, 'radius-expanded', relatedResponderIds(updated));
    }
    return updated;
  }

  // ---------- emergencies ----------

  function createEmergency(body) {
    const emergencyType = body?.emergency_type;
    if (typeof emergencyType !== 'string' || !EMERGENCY_TYPES.includes(emergencyType)) {
      throw badRequest('Choose a valid emergency type.');
    }
    const coordinates = parseCoordinates(body.latitude, body.longitude);
    if (!coordinates) throw badRequest('A valid location is required to send an alert.');

    let description = null;
    if (body.description !== undefined && body.description !== null) {
      if (typeof body.description !== 'string') throw badRequest('The note must be text.');
      if (body.description.length > MAX_DESCRIPTION_LENGTH) {
        throw badRequest(`The note can be at most ${MAX_DESCRIPTION_LENGTH} characters.`);
      }
      description = body.description.trim() || null;
    }

    const photo = photoStore.decodeScenePhoto(body.scene_photo);
    const nowMs = Date.now();
    const saved = photoStore.saveScenePhoto(photo);

    try {
      const matched = findEligibleResponders(coordinates.latitude, coordinates.longitude, INITIAL_RADIUS_KM, nowMs);
      const matchedIds = matched.map((user) => user.id);
      const info = sql.insertEmergency.run({
        emergency_type: emergencyType,
        description,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        created_at: nowIso(nowMs),
        status: STATUS.SEARCHING,
        scene_photo_filename: saved.filename,
        scene_photo_path: saved.path,
        matched_responder_count: matchedIds.length,
        search_radius_km: INITIAL_RADIUS_KM,
        matched_responder_ids: JSON.stringify(matchedIds),
      });
      const id = Number(info.lastInsertRowid);
      realtime.emitEmergencyUpdate(id, 'created', matchedIds);
      return {
        emergency: serializeDetailed(sql.getEmergency.get(id), nowMs),
        matched_responder_count: matchedIds.length,
        matched_responders: matched.map((user) => ({
          id: user.id,
          name: user.name,
          role: user.role,
          distance_km: roundTo(user.distance_km, 2),
        })),
      };
    } catch (error) {
      photoStore.removeFile(saved.path);
      throw error;
    }
  }

  function getEmergency(id) {
    const row = maybeExpandRadius(loadEmergency(id));
    return serializeDetailed(row);
  }

  function listActiveEmergencies() {
    const nowMs = Date.now();
    return sql.activeWithPhoto
      .all()
      .map((row) => maybeExpandRadius(row, nowMs))
      .filter((row) => !['Help on the way', 'rejected', 'resolved'].includes(row.status))
      .map((row) => serialize(row, nowMs));
  }

  function getScenePhotoPath(id, responderIdValue) {
    const responderId = parsePositiveInt(responderIdValue);
    if (!responderId) throw forbidden('Only verified responders can view scene photos.');
    const responder = sql.getUser.get(responderId);
    if (!responder || responder.verified !== 1) throw forbidden('Only verified responders can view scene photos.');
    const row = loadEmergency(id);
    if (!row.scene_photo_path) throw notFound('This alert has no scene photo.');
    return row.scene_photo_path;
  }

  // ---------- responder feed ----------

  function getResponderFeed(query) {
    const responderId = parsePositiveInt(query?.responder_id);
    if (!responderId) throw badRequest('A valid responder_id is required.');
    let responder = loadResponder(responderId);
    if (responder.verified !== 1 || responder.available !== 1) {
      throw forbidden('Go online as a verified responder to receive emergency alerts.');
    }

    const nowMs = Date.now();
    const coordinates = parseCoordinates(query.latitude, query.longitude);
    if (coordinates) {
      sql.updateResponderLocation.run(coordinates.latitude, coordinates.longitude, nowIso(nowMs), responderId);
      responder = sql.getUser.get(responderId);
    }

    if (!hasCoordinates(responder.latitude, responder.longitude)) {
      return {
        emergencies: [],
        location_status: 'missing',
        message: 'Share your location to receive nearby emergency alerts.',
      };
    }
    if (!isFreshLocation(responder, nowMs)) {
      return {
        emergencies: [],
        location_status: 'stale',
        message: 'Your location is out of date. Refresh your location to see nearby alerts.',
      };
    }

    const myResponses = new Map(sql.responsesForResponder.all(responderId).map((r) => [r.emergency_id, r.status]));
    const emergencies = [];

    for (const candidate of sql.feedCandidates.all()) {
      const row = maybeExpandRadius(candidate, nowMs);
      if (!row || ['Help on the way', 'rejected'].includes(row.status)) continue;
      if (row.status === STATUS.RESOLVED) {
        const resolvedMs = parseTimestamp(row.resolved_at);
        if (resolvedMs === null || nowMs - resolvedMs > RESOLVED_VISIBLE_MS) continue;
      }

      const distanceKm = haversineKm(responder.latitude, responder.longitude, row.latitude, row.longitude);
      const radius = Number(row.search_radius_km ?? INITIAL_RADIUS_KM);
      const myStatus = myResponses.get(row.id);
      if (!myStatus && distanceKm > radius) continue;

      const accepted = getAcceptedResponders(row);
      const primaryId = row.assigned_responder_id ?? null;
      const responderStatus = myStatus === 'accepted' ? 'accepted' : myStatus === 'rejected' ? 'rejected' : 'incoming';
      emergencies.push({
        ...serialize(row, nowMs),
        distance_km: roundTo(distanceKm, 1),
        eta_minutes: etaMinutes(distanceKm),
        eta_method: ETA_METHOD,
        search_radius_km: radius,
        search_stage: radius >= EXPANDED_RADIUS_KM ? SEARCH_STAGE_LABELS[2] : SEARCH_STAGE_LABELS[1],
        responder_status: responderStatus,
        accepted_responders: tagAccepted(accepted, primaryId),
        accepted_count: accepted.length,
        responder_assignment_role:
          responderStatus === 'accepted' ? (primaryId === responderId ? 'primary' : 'secondary') : null,
        photo_url: `/api/emergencies/${row.id}/photo?responder_id=${responderId}`,
      });
    }

    return {
      emergencies,
      location_status: 'fresh',
      responder_location: {
        latitude: responder.latitude,
        longitude: responder.longitude,
        location_updated_at: responder.location_updated_at,
      },
    };
  }

  // ---------- responder actions ----------

  function upsertResponse({ emergencyId, responderId, status, nowMs, eta = null, distanceKm = null }) {
    const existing = sql.getResponse.get(emergencyId, responderId);
    const record = {
      emergency_id: emergencyId,
      responder_id: responderId,
      status,
      // The timestamp marks when the responder reached this status (used for "earliest accept" ties).
      created_at: existing && existing.status === status ? existing.created_at : nowIso(nowMs),
      eta_minutes: eta,
      eta_distance_km: distanceKm === null ? null : roundTo(distanceKm, 2),
      eta_method: eta === null ? null : ETA_METHOD,
    };
    if (existing) sql.updateResponse.run(record);
    else sql.insertResponse.run(record);
  }

  function acceptEmergency(emergencyId, body) {
    const responderId = parsePositiveInt(body?.responder_id);
    if (!responderId) throw badRequest('A valid responder_id is required.');
    const responder = loadResponder(responderId);
    if (responder.verified !== 1) throw forbidden('Only verified responders can accept emergency alerts.');
    if (responder.available !== 1) throw forbidden('Go online to accept emergency alerts.');
    const nowMs = Date.now();
    if (!isFreshLocation(responder, nowMs)) {
      throw forbidden('We need your current location to accept. Refresh your location and try again.');
    }

    let row = loadEmergency(emergencyId);
    if (row.status === STATUS.RESOLVED) throw conflict('This emergency has already been marked as handled.');

    let primary = null;
    db.transaction(() => {
      row = sql.getEmergency.get(emergencyId);
      const distanceKm = haversineKm(responder.latitude, responder.longitude, row.latitude, row.longitude);
      upsertResponse({
        emergencyId,
        responderId,
        status: 'accepted',
        nowMs,
        eta: etaMinutes(distanceKm),
        distanceKm,
      });

      const accepted = getAcceptedResponders(row);
      for (const responderEntry of accepted) {
        sql.updateResponseEta.run(responderEntry.eta_minutes, responderEntry.eta_distance_km, emergencyId, responderEntry.id);
      }
      primary = choosePrimary(row.assigned_responder_id ?? null, accepted);
      const acceptedIds = tagAccepted(accepted, primary.id).map((entry) => entry.id);
      sql.updateAssignment.run({
        id: emergencyId,
        status: STATUS.PRIMARY_SELECTED,
        assigned_responder_id: primary.id,
        primary_responder_eta_minutes: primary.eta_minutes,
        primary_eta_method: ETA_METHOD,
        accepted_responder_ids: JSON.stringify(acceptedIds),
        rejected_responder_ids: JSON.stringify(parseIdList(row.rejected_responder_ids).filter((id) => id !== responderId)),
      });
    })();

    const updated = sql.getEmergency.get(emergencyId);
    const isPrimary = primary.id === responderId;
    const createdMs = parseTimestamp(updated.created_at);
    logActivity({
      responderId,
      row: updated,
      kind: 'accepted',
      role: isPrimary ? 'primary' : 'secondary',
      responseSeconds: createdMs === null ? null : Math.max(0, Math.round((nowMs - createdMs) / 1000)),
      nowMs,
    });
    realtime.emitEmergencyUpdate(
      emergencyId,
      'accepted',
      uniqueIds(parseIdList(updated.matched_responder_ids), parseIdList(updated.accepted_responder_ids)),
      {
        responder_id: responderId,
        responder_name: responder.name,
        responder_role: responder.role,
        assignment_role: isPrimary ? 'primary' : 'secondary',
        primary_responder_id: primary.id,
      },
    );

    return {
      message: isPrimary
        ? 'Emergency accepted. You are the Primary Responder based on the current ETA estimate.'
        : 'Emergency accepted. You are recorded as a secondary/backup responder.',
      assignment_role: isPrimary ? 'primary' : 'secondary',
      emergency: serializeDetailed(updated, nowMs),
    };
  }

  function rejectEmergency(emergencyId, body) {
    const responderId = parsePositiveInt(body?.responder_id);
    if (!responderId) throw badRequest('A valid responder_id is required.');
    const responder = loadResponder(responderId);
    if (responder.verified !== 1) throw forbidden('Only verified responders can respond to emergency alerts.');

    let row = loadEmergency(emergencyId);
    if (row.status === STATUS.RESOLVED) throw conflict('This emergency has already been marked as handled.');

    const nowMs = Date.now();
    let withdrawn = false; // true when a responder who had already accepted says they can no longer make it
    db.transaction(() => {
      row = sql.getEmergency.get(emergencyId);
      withdrawn = sql.getResponse.get(emergencyId, responderId)?.status === 'accepted';
      upsertResponse({ emergencyId, responderId, status: 'rejected', nowMs });

      const remaining = getAcceptedResponders(row);
      let status = row.status;
      let assignedId = row.assigned_responder_id ?? null;
      let primaryEta = row.primary_responder_eta_minutes ?? null;
      let primaryMethod = row.primary_eta_method ?? null;

      const primaryLeft = assignedId === responderId || (assignedId && !remaining.some((r) => r.id === assignedId));
      if (primaryLeft) {
        const next = pickBestResponder(remaining);
        if (next) {
          assignedId = next.id;
          primaryEta = next.eta_minutes;
          primaryMethod = ETA_METHOD;
        } else {
          assignedId = null;
          primaryEta = null;
          primaryMethod = null;
          if (status === STATUS.ACCEPTED || status === STATUS.PRIMARY_SELECTED) {
            status = Number(row.search_radius_km) >= EXPANDED_RADIUS_KM ? STATUS.EXPANDING : STATUS.SEARCHING;
          }
        }
      }

      sql.updateAssignment.run({
        id: emergencyId,
        status,
        assigned_responder_id: assignedId,
        primary_responder_eta_minutes: primaryEta,
        primary_eta_method: primaryMethod,
        accepted_responder_ids: JSON.stringify(tagAccepted(remaining, assignedId).map((entry) => entry.id)),
        rejected_responder_ids: JSON.stringify(uniqueIds(parseIdList(row.rejected_responder_ids), [responderId])),
      });
    })();

    const updated = sql.getEmergency.get(emergencyId);
    if (withdrawn) logActivity({ responderId, row: updated, kind: 'withdrew', nowMs });
    realtime.emitEmergencyUpdate(emergencyId, 'rejected', relatedResponderIds(updated), { withdrawn });
    return {
      message: `Alert #${emergencyId} declined for your account. Other eligible responders remain notified.`,
      withdrawn,
      emergency: serializeDetailed(updated, nowMs),
    };
  }

  // ---------- bystander / shared actions ----------

  function markHandled(emergencyId, body) {
    const row = loadEmergency(emergencyId);
    if (row.status === STATUS.RESOLVED) {
      throw conflict('This emergency was already marked as handled.', {
        extra: { emergency: serializeDetailed(row) },
      });
    }

    let handledByType;
    let handledByName = null;
    if (body?.actor === 'bystander') {
      handledByType = HANDLED_BY.BYSTANDER;
    } else if (body?.responder_id !== undefined && body?.responder_id !== null) {
      const responderId = parsePositiveInt(body.responder_id);
      if (!responderId) throw badRequest('A valid responder_id is required.');
      const responder = loadResponder(responderId);
      const response = sql.getResponse.get(emergencyId, responderId);
      if (responder.verified !== 1 || !response || response.status !== 'accepted') {
        throw forbidden('Only responders who accepted this emergency can mark it as handled.');
      }
      handledByType = row.assigned_responder_id === responderId ? HANDLED_BY.PRIMARY : HANDLED_BY.SECONDARY;
      handledByName = responder.name;
    } else {
      throw badRequest('Tell us who handled this emergency.');
    }

    const resolvedMs = Date.now();
    db.transaction(() => {
      sql.markResolved.run(nowIso(resolvedMs), handledByType, handledByName, emergencyId);
      // Everyone still responding shares the outcome on their record.
      for (const entry of sql.acceptedResponses.all(emergencyId)) {
        logActivity({
          responderId: entry.responder_id,
          row,
          kind: 'resolved',
          role: entry.responder_id === row.assigned_responder_id ? 'primary' : 'secondary',
          nowMs: resolvedMs,
        });
      }
    })();
    const updated = sql.getEmergency.get(emergencyId);
    realtime.emitEmergencyUpdate(emergencyId, 'resolved', relatedResponderIds(updated), {
      handled_by_type: handledByType,
      handled_by_name: handledByName,
    });
    return { emergency: serializeDetailed(updated) };
  }

  function setAmbulanceStatus(emergencyId, body) {
    if (typeof body?.ambulance_arrived !== 'boolean') {
      throw badRequest('ambulance_arrived must be true or false.');
    }
    loadEmergency(emergencyId);
    let reporter = { by_type: 'bystander', by_id: null, by_name: null };
    if (body.responder_id !== undefined && body.responder_id !== null) {
      // A responder reporting the ambulance must be verified and have accepted this emergency.
      const responderId = parsePositiveInt(body.responder_id);
      if (!responderId) throw badRequest('A valid responder_id is required.');
      const responder = loadResponder(responderId);
      const response = sql.getResponse.get(emergencyId, responderId);
      if (responder.verified !== 1 || !response || response.status !== 'accepted') {
        throw forbidden('Only responders who accepted this emergency can update the ambulance status.');
      }
      reporter = { by_type: 'responder', by_id: responderId, by_name: responder.name };
    }
    const arrived = body.ambulance_arrived;
    sql.setAmbulance.run({
      id: emergencyId,
      status: arrived ? AMBULANCE_STATUS.ARRIVED : AMBULANCE_STATUS.NOT_YET,
      by_type: arrived ? reporter.by_type : null,
      by_id: arrived ? reporter.by_id : null,
      by_name: arrived ? reporter.by_name : null,
      at: arrived ? nowIso() : null,
    });
    const updated = sql.getEmergency.get(emergencyId);
    realtime.emitEmergencyUpdate(emergencyId, 'ambulance-status-changed', relatedResponderIds(updated));
    return { emergency: serializeDetailed(updated) };
  }

  function setDescription(emergencyId, body) {
    const row = loadEmergency(emergencyId);
    if (row.emergency_type !== 'Other') {
      throw badRequest('A description can only be added to alerts of type "Other".');
    }
    if (typeof body?.description !== 'string') throw badRequest('Please describe the emergency.');
    const description = body.description.trim();
    if (description.length < MIN_OTHER_DESCRIPTION_LENGTH) {
      throw badRequest(`Please describe the emergency in at least ${MIN_OTHER_DESCRIPTION_LENGTH} characters.`);
    }
    if (description.length > MAX_DESCRIPTION_LENGTH) {
      throw badRequest(`The description can be at most ${MAX_DESCRIPTION_LENGTH} characters.`);
    }
    // Deliberately no re-matching and no realtime emit.
    sql.setDescription.run(description, emergencyId);
    return { emergency: serializeDetailed(sql.getEmergency.get(emergencyId)) };
  }

  function setStatus(emergencyId, body) {
    const status = body?.status;
    if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status)) {
      throw badRequest(`Status must be one of: ${ALLOWED_STATUSES.join(', ')}.`);
    }
    loadEmergency(emergencyId);
    sql.setStatus.run({ id: emergencyId, status, now: nowIso() });
    const updated = sql.getEmergency.get(emergencyId);
    realtime.emitEmergencyUpdate(emergencyId, 'status-changed', relatedResponderIds(updated));
    return { emergency: serializeDetailed(updated) };
  }

  return {
    createEmergency,
    getEmergency,
    listActiveEmergencies,
    getScenePhotoPath,
    getResponderFeed,
    acceptEmergency,
    rejectEmergency,
    markHandled,
    setAmbulanceStatus,
    setDescription,
    setStatus,
    maybeExpandRadius,
    findEligibleResponders,
    relatedResponderIds,
  };
}
