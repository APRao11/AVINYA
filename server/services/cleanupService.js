import fs from 'node:fs';
import path from 'node:path';
import { RESOLVED_TTL_MS, STATUS, UNRESOLVED_TTL_MS } from '../constants.js';
import { parseTimestamp } from '../lib/time.js';
import { parseIdList } from './emergencyService.js';

/**
 * Unresolved emergencies are deleted 30 min after creation; resolved ones 15 min after resolved_at.
 * Their responses and scene photos go with them.
 */
export function createCleanupService({ db, files, realtime, logger = console }) {
  const sql = {
    all: db.prepare(`
      SELECT id, status, created_at, resolved_at, scene_photo_path, scene_photo_filename,
             matched_responder_ids, accepted_responder_ids, rejected_responder_ids
      FROM emergencies
    `),
    deleteResponses: db.prepare('DELETE FROM emergency_responses WHERE emergency_id = ?'),
    deleteEmergency: db.prepare('DELETE FROM emergencies WHERE id = ?'),
    photoNames: db.prepare('SELECT scene_photo_filename, scene_photo_path FROM emergencies'),
  };

  function isExpired(row, nowMs) {
    const createdMs = parseTimestamp(row.created_at);
    if (row.status === STATUS.RESOLVED) {
      const resolvedMs = parseTimestamp(row.resolved_at);
      if (resolvedMs !== null) return nowMs - resolvedMs >= RESOLVED_TTL_MS;
    }
    if (createdMs === null) return true; // unreadable timestamp: cannot be shown correctly, remove it
    return nowMs - createdMs >= UNRESOLVED_TTL_MS;
  }

  function removeOrphanPhotos(nowMs) {
    const referenced = new Set();
    for (const row of sql.photoNames.all()) {
      if (row.scene_photo_filename) referenced.add(row.scene_photo_filename);
      if (row.scene_photo_path) referenced.add(path.basename(row.scene_photo_path));
    }
    let removed = 0;
    let entries = [];
    try {
      entries = fs.readdirSync(files.sceneDir);
    } catch {
      return 0;
    }
    for (const name of entries) {
      if (referenced.has(name)) continue;
      const filePath = path.join(files.sceneDir, name);
      try {
        const stats = fs.statSync(filePath);
        if (stats.isFile() && nowMs - stats.mtimeMs >= UNRESOLVED_TTL_MS && files.removeFile(filePath)) removed += 1;
      } catch {
        // File vanished between readdir and stat; nothing to do.
      }
    }
    return removed;
  }

  function run(nowMs = Date.now()) {
    const expired = sql.all.all().filter((row) => isExpired(row, nowMs));
    if (expired.length) {
      db.transaction(() => {
        for (const row of expired) {
          sql.deleteResponses.run(row.id);
          sql.deleteEmergency.run(row.id);
        }
      })();
      for (const row of expired) {
        files.removeFile(row.scene_photo_path);
        if (row.status !== STATUS.RESOLVED) {
          const responderIds = [
            ...parseIdList(row.matched_responder_ids),
            ...parseIdList(row.accepted_responder_ids),
            ...parseIdList(row.rejected_responder_ids),
          ];
          realtime.emitEmergencyUpdate(row.id, 'expired', responderIds);
        }
      }
    }
    const orphans = removeOrphanPhotos(nowMs);
    if (expired.length || orphans) {
      logger.info?.(`[cleanup] Removed ${expired.length} expired emergencies and ${orphans} orphaned photos.`);
    }
    return { deletedEmergencies: expired.map((row) => row.id), deletedOrphanPhotos: orphans };
  }

  return { run };
}
