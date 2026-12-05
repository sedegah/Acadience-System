import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..");
export const DATA_DIR = process.env.ACADIENCE_DATA_DIR || path.join(ROOT, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const dbPath = process.env.ACADIENCE_DB || path.join(DATA_DIR, "acadience.db");
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS universities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    domain TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (university_id, code)
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    role TEXT NOT NULL CHECK (role IN ('student','lecturer','admin')),
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    student_id TEXT,
    staff_id TEXT,
    title TEXT,
    verified INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    avatar_color TEXT NOT NULL DEFAULT '#FF6B1A',
    selfie_verification INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    lecturer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    level INTEGER NOT NULL DEFAULT 100,
    schedule TEXT,
    room TEXT,
    color TEXT NOT NULL DEFAULT '#FF6B1A',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (university_id, code)
  );

  CREATE TABLE IF NOT EXISTS enrollments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    enrolled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (course_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS venues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    building TEXT,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    default_radius INTEGER NOT NULL DEFAULT 250,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE IF NOT EXISTS attendance_sessions (
    id TEXT PRIMARY KEY,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    lecturer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    venue_id INTEGER REFERENCES venues(id) ON DELETE SET NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    radius_m INTEGER NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    late_after_min INTEGER NOT NULL DEFAULT 10,
    qr_refresh_seconds INTEGER NOT NULL DEFAULT 600,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','ended')),
    secret TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    ended_at TEXT
  );

  CREATE TABLE IF NOT EXISTS attendance_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('present','late','flagged','rejected','absent')),
    verification TEXT NOT NULL CHECK (verification IN ('verified','flagged','rejected')),
    checked_in_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    latitude REAL,
    longitude REAL,
    accuracy_m REAL,
    distance_m REAL,
    reason TEXT,
    integrity_score INTEGER NOT NULL DEFAULT 0,
    device_id TEXT,
    device_label TEXT,
    ip TEXT,
    user_agent TEXT,
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    review_note TEXT
  );

  CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_accepted
    ON attendance_records(session_id, student_id)
    WHERE status IN ('present','late','flagged');

  CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (user_id, device_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_name TEXT,
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    details TEXT,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE IF NOT EXISTS policies (
    university_id INTEGER PRIMARY KEY REFERENCES universities(id) ON DELETE CASCADE,
    min_attendance INTEGER NOT NULL DEFAULT 75,
    late_window_min INTEGER NOT NULL DEFAULT 10,
    qr_refresh_seconds INTEGER NOT NULL DEFAULT 600,
    default_radius_m INTEGER NOT NULL DEFAULT 250,
    min_gps_accuracy_m INTEGER NOT NULL DEFAULT 30,
    flag_uncertain_gps INTEGER NOT NULL DEFAULT 1,
    device_binding INTEGER NOT NULL DEFAULT 1,
    selfie_verification INTEGER NOT NULL DEFAULT 0,
    notify_below_threshold INTEGER NOT NULL DEFAULT 1,
    notify_session_events INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS otps (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    payload TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE UNIQUE INDEX IF NOT EXISTS ux_devices_device_id ON devices(device_id);
  CREATE INDEX IF NOT EXISTS ix_attendance_session ON attendance_records(session_id);
  CREATE INDEX IF NOT EXISTS ix_attendance_student ON attendance_records(student_id);
  CREATE INDEX IF NOT EXISTS ix_sessions_lecturer ON attendance_sessions(lecturer_id);
  CREATE INDEX IF NOT EXISTS ix_sessions_course ON attendance_sessions(course_id);
  CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications(user_id);
  CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_logs(created_at);
`);

export const all = (sql, ...params) => db.prepare(sql).all(...params);
export const one = (sql, ...params) => db.prepare(sql).get(...params);
export const run = (sql, ...params) => db.prepare(sql).run(...params);

export function transaction(fn) {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function audit({
  universityId,
  actorId,
  actorName,
  action,
  entityType = null,
  entityId = null,
  details = null,
  ip = null,
}) {
  run(
    `INSERT INTO audit_logs (university_id, actor_id, actor_name, action, entity_type, entity_id, details, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    universityId,
    actorId,
    actorName,
    action,
    entityType,
    entityId == null ? null : String(entityId),
    details ? JSON.stringify(details) : null,
    ip,
  );
}

export function notify({ universityId, userId, type = "info", title, body, entityType, entityId }) {
  run(
    `INSERT INTO notifications (university_id, user_id, type, title, body, entity_type, entity_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    universityId,
    userId,
    type,
    title,
    body,
    entityType || null,
    entityId == null ? null : String(entityId),
  );
}

export function getPolicies(universityId) {
  let policies = one("SELECT * FROM policies WHERE university_id = ?", universityId);
  if (!policies) {
    run("INSERT INTO policies (university_id) VALUES (?)", universityId);
    policies = one("SELECT * FROM policies WHERE university_id = ?", universityId);
  }
  return policies;
}

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn("universities", "onboarding_completed", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("universities", "institution_type", "TEXT");
ensureColumn("universities", "location", "TEXT");
ensureColumn("universities", "academic_year", "TEXT");
ensureColumn("users", "onboarding_completed", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "level", "TEXT");
ensureColumn("users", "phone", "TEXT");
ensureColumn("users", "office", "TEXT");

export const dbFile = dbPath;
