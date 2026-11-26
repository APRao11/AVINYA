import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  role TEXT NOT NULL,
  qualification TEXT,
  identity_id TEXT,
  institution TEXT,
  document_filename TEXT,
  document_path TEXT,
  password_hash TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  latitude REAL,
  longitude REAL,
  location_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS emergencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emergency_type TEXT NOT NULL,
  description TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'Alert created',
  assigned_responder_id INTEGER,
  scene_photo_filename TEXT,
  scene_photo_path TEXT,
  matched_responder_count INTEGER NOT NULL DEFAULT 0,
  search_radius_km REAL NOT NULL DEFAULT 1.0,
  radius_expanded_at TEXT,
  matched_responder_ids TEXT NOT NULL DEFAULT '[]',
  accepted_responder_ids TEXT NOT NULL DEFAULT '[]',
  rejected_responder_ids TEXT NOT NULL DEFAULT '[]',
  primary_responder_eta_minutes INTEGER,
  primary_eta_method TEXT,
  ambulance_arrival_status TEXT,
  resolved_at TEXT,
  handled_by_type TEXT,
  handled_by_name TEXT
);

CREATE TABLE IF NOT EXISTS emergency_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emergency_id INTEGER NOT NULL,
  responder_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  eta_minutes INTEGER,
  eta_distance_km REAL,
  eta_method TEXT,
  UNIQUE (emergency_id, responder_id)
);
`;

// Columns that older databases may be missing. ALTER TABLE ADD COLUMN only allows constant defaults.
const COLUMN_UPGRADES = {
  users: {
    phone: 'TEXT',
    email: 'TEXT',
    role: "TEXT NOT NULL DEFAULT 'Trained Volunteer'",
    qualification: 'TEXT',
    identity_id: 'TEXT',
    institution: 'TEXT',
    document_filename: 'TEXT',
    document_path: 'TEXT',
    password_hash: 'TEXT',
    verified: 'INTEGER NOT NULL DEFAULT 0',
    available: 'INTEGER NOT NULL DEFAULT 0',
    verification_status: "TEXT NOT NULL DEFAULT 'pending'",
    latitude: 'REAL',
    longitude: 'REAL',
    location_updated_at: 'TEXT',
    created_at: 'TEXT',
  },
  emergencies: {
    description: 'TEXT',
    status: "TEXT NOT NULL DEFAULT 'Alert created'",
    assigned_responder_id: 'INTEGER',
    scene_photo_filename: 'TEXT',
    scene_photo_path: 'TEXT',
    matched_responder_count: 'INTEGER NOT NULL DEFAULT 0',
    search_radius_km: 'REAL NOT NULL DEFAULT 1.0',
    radius_expanded_at: 'TEXT',
    matched_responder_ids: "TEXT NOT NULL DEFAULT '[]'",
    accepted_responder_ids: "TEXT NOT NULL DEFAULT '[]'",
    rejected_responder_ids: "TEXT NOT NULL DEFAULT '[]'",
    primary_responder_eta_minutes: 'INTEGER',
    primary_eta_method: 'TEXT',
    ambulance_arrival_status: 'TEXT',
    resolved_at: 'TEXT',
    handled_by_type: 'TEXT',
    handled_by_name: 'TEXT',
  },
  emergency_responses: {
    created_at: 'TEXT',
    eta_minutes: 'INTEGER',
    eta_distance_km: 'REAL',
    eta_method: 'TEXT',
  },
};

function addMissingColumns(db, table, columns) {
  const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name));
  const added = [];
  for (const [name, definition] of Object.entries(columns)) {
    if (existing.has(name)) continue;
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    added.push(name);
  }
  return added;
}

function upgradeSchema(db) {
  const addedUserColumns = addMissingColumns(db, 'users', COLUMN_UPGRADES.users);
  addMissingColumns(db, 'emergencies', COLUMN_UPGRADES.emergencies);
  addMissingColumns(db, 'emergency_responses', COLUMN_UPGRADES.emergency_responses);

  // Older databases tracked verification only through `verified`; keep those people verified.
  if (addedUserColumns.includes('verification_status')) {
    db.exec("UPDATE users SET verification_status = 'verified' WHERE verified = 1");
  }

  // Enforce one response per responder per emergency even on databases created before the constraint.
  db.exec(`
    DELETE FROM emergency_responses
    WHERE id NOT IN (SELECT MAX(id) FROM emergency_responses GROUP BY emergency_id, responder_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_responses_emergency_responder
      ON emergency_responses (emergency_id, responder_id);
    CREATE INDEX IF NOT EXISTS idx_users_eligibility ON users (verified, available);
    CREATE INDEX IF NOT EXISTS idx_emergencies_status ON emergencies (status);
  `);
}

export function openDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new Database(databasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  db.exec(SCHEMA);
  db.transaction(() => upgradeSchema(db))();
  return db;
}
