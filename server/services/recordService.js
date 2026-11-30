import { notFound } from '../lib/errors.js';

// Gentle recognition, not a competition: no points, levels or rankings. Milestones only appear once
// reached (nothing "locked" to chase), and the record is private to the responder.
const QUICK_SECONDS = 60;

const MILESTONES = [
  { key: 'first_response', name: 'First response', description: 'You answered your first call for help', target: 1, stat: 'responses' },
  { key: 'took_the_lead', name: 'Took the lead', description: 'You were the first to reach someone', target: 1, stat: 'primary' },
  { key: 'quick_to_act', name: 'Quick to act', description: 'You answered within a minute of an alert', target: 1, stat: 'quick' },
  { key: 'team_player', name: 'Team player', description: 'You backed up other responders', target: 3, stat: 'backup' },
  { key: 'steady_hands', name: 'Steady hands', description: 'You stayed until help was no longer needed, 5 times', target: 5, stat: 'resolved' },
  { key: 'lifeline', name: 'Lifeline', description: 'You showed up for 10 people', target: 10, stat: 'responses' },
];

/** Folds activity rows (oldest first) into one entry per emergency. */
function byEmergency(rows) {
  const map = new Map();
  for (const row of rows) {
    const entry = map.get(row.emergency_id) ?? {
      emergency_id: row.emergency_id,
      emergency_type: row.emergency_type,
      accepted: false,
      withdrawn: false,
      resolved: false,
      role: null,
      quick: false,
      last_at: row.created_at,
    };
    if (row.kind === 'accepted') {
      entry.accepted = true;
      entry.withdrawn = false;
      entry.role = row.role ?? entry.role;
      if (Number.isFinite(row.response_seconds) && row.response_seconds <= QUICK_SECONDS) entry.quick = true;
    } else if (row.kind === 'withdrew') {
      entry.withdrawn = true;
    } else if (row.kind === 'resolved') {
      entry.resolved = true;
      entry.withdrawn = false;
      entry.role = row.role ?? entry.role; // the role they ended with
    }
    entry.last_at = row.created_at;
    map.set(row.emergency_id, entry);
  }
  return [...map.values()];
}

export function computeRecord(rows) {
  const emergencies = byEmergency(rows).filter((entry) => entry.accepted && !entry.withdrawn);
  const stats = {
    responses: emergencies.length,
    primary: emergencies.filter((entry) => entry.role === 'primary').length,
    backup: emergencies.filter((entry) => entry.role === 'secondary').length,
    quick: emergencies.filter((entry) => entry.quick).length,
    resolved: emergencies.filter((entry) => entry.resolved).length,
  };
  return {
    stats,
    milestones: MILESTONES.filter((milestone) => stats[milestone.stat] >= milestone.target).map((milestone) => ({
      key: milestone.key,
      name: milestone.name,
      description: milestone.description,
    })),
    recent: [...emergencies]
      .sort((a, b) => String(b.last_at).localeCompare(String(a.last_at)) || b.emergency_id - a.emergency_id)
      .slice(0, 6)
      .map((entry) => ({
        emergency_id: entry.emergency_id,
        emergency_type: entry.emergency_type,
        role: entry.role,
        outcome: entry.resolved ? 'resolved' : 'responded',
        quick: entry.quick,
        at: entry.last_at,
      })),
  };
}

export function createRecordService({ db }) {
  const sql = {
    user: db.prepare('SELECT id FROM users WHERE id = ?'),
    activity: db.prepare('SELECT * FROM responder_activity WHERE responder_id = ? ORDER BY created_at ASC, id ASC'),
  };

  function getRecord(responderId) {
    if (!sql.user.get(responderId)) throw notFound('Responder account not found.');
    return { record: computeRecord(sql.activity.all(responderId)) };
  }

  return { getRecord };
}
