import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "./migrations.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..");
export const DATA_DIR = process.env.ACADIENCE_DATA_DIR || path.join(ROOT, "data");

const doSql = globalThis.__ACADIENCE_DO_SQL || null;
const dbPath = doSql ? ":durable-object:" : process.env.ACADIENCE_DB || path.join(DATA_DIR, "acadience.db");
if (!doSql) fs.mkdirSync(DATA_DIR, { recursive: true });

class DurableStatement {
  constructor(owner, sql) {
    this.owner = owner;
    this.sql = sql;
  }
  get(...params) {
    return this.owner.sql.exec(this.sql, ...params).toArray()[0];
  }
  all(...params) {
    return this.owner.sql.exec(this.sql, ...params).toArray();
  }
  run(...params) {
    const cursor = this.owner.sql.exec(this.sql, ...params);
    const last = this.owner.sql.exec("SELECT last_insert_rowid() AS id").one();
    return {
      changes: Number(cursor.rowsWritten || 0),
      lastInsertRowid: Number(last?.id || 0),
    };
  }
}

class DurableDatabase {
  get sql() {
    return globalThis.__ACADIENCE_DO_SQL;
  }
  prepare(sql) {
    return new DurableStatement(this, sql);
  }
  exec(sql) {
    this.sql.exec(sql);
  }
}

export const db = doSql ? new DurableDatabase() : new DatabaseSync(dbPath);

if (!doSql) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
  `);
}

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

  CREATE TABLE IF NOT EXISTS issues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
    admin_note TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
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

  DROP INDEX IF EXISTS ux_devices_device_id;
  CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_device_session ON attendance_records(session_id, device_id) WHERE device_id IS NOT NULL AND status IN ('present','late','flagged');
  CREATE INDEX IF NOT EXISTS ix_attendance_session ON attendance_records(session_id);
  CREATE INDEX IF NOT EXISTS ix_attendance_student ON attendance_records(student_id);
  CREATE INDEX IF NOT EXISTS ix_issues_university ON issues(university_id, status);
  CREATE UNIQUE INDEX IF NOT EXISTS ux_active_session_course ON attendance_sessions(course_id) WHERE status = 'active';
  CREATE UNIQUE INDEX IF NOT EXISTS ux_active_session_lecturer ON attendance_sessions(lecturer_id) WHERE status = 'active';
  CREATE INDEX IF NOT EXISTS ix_sessions_lecturer ON attendance_sessions(lecturer_id);
  CREATE INDEX IF NOT EXISTS ix_sessions_course ON attendance_sessions(course_id);
  CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications(user_id);
  CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_logs(created_at);
`);

function safeSql(sql) {
  if (typeof sql !== "string" || !sql.trim()) throw new Error("A SQL statement is required.");
  if (sql.length > 100000) throw new Error("SQL statement is too large.");
  if (sql.includes("\0")) throw new Error("Invalid SQL statement.");
  if (/;\s*(select|insert|update|delete|drop|alter|create|attach|detach|pragma|vacuum|replace)\b/i.test(sql)) {
    throw new Error("Stacked SQL statements are not allowed.");
  }
  return sql;
}

export const all = (sql, ...params) => db.prepare(safeSql(sql)).all(...params);
export const one = (sql, ...params) => db.prepare(safeSql(sql)).get(...params);
export const run = (sql, ...params) => db.prepare(safeSql(sql)).run(...params);

export function transaction(fn) {
  const doStorage = globalThis.__ACADIENCE_DO_STORAGE;
  if (doStorage && typeof doStorage.transactionSync === "function") {
    return doStorage.transactionSync(fn);
  }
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

// Tenant-integrity triggers (RLS-equivalent for SQLite).
// These stop a row from referencing another institution even if an API query
// is ever written without a university_id predicate.
db.exec(`
  CREATE TRIGGER IF NOT EXISTS trg_users_tenant_insert
  BEFORE INSERT ON users
  WHEN NEW.department_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM departments d WHERE d.id = NEW.department_id AND d.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: user department'); END;

  CREATE TRIGGER IF NOT EXISTS trg_users_tenant_update
  BEFORE UPDATE OF university_id, department_id ON users
  WHEN NEW.department_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM departments d WHERE d.id = NEW.department_id AND d.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: user department'); END;

  CREATE TRIGGER IF NOT EXISTS trg_courses_tenant_insert
  BEFORE INSERT ON courses
  WHEN (NEW.department_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM departments d WHERE d.id = NEW.department_id AND d.university_id = NEW.university_id
    ))
    OR (NEW.lecturer_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM users u WHERE u.id = NEW.lecturer_id AND u.university_id = NEW.university_id
    ))
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: course'); END;

  CREATE TRIGGER IF NOT EXISTS trg_courses_tenant_update
  BEFORE UPDATE OF university_id, department_id, lecturer_id ON courses
  WHEN (NEW.department_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM departments d WHERE d.id = NEW.department_id AND d.university_id = NEW.university_id
    ))
    OR (NEW.lecturer_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM users u WHERE u.id = NEW.lecturer_id AND u.university_id = NEW.university_id
    ))
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: course'); END;

  CREATE TRIGGER IF NOT EXISTS trg_enrollments_tenant_insert
  BEFORE INSERT ON enrollments
  WHEN NOT EXISTS (
    SELECT 1 FROM courses c JOIN users u ON u.id = NEW.student_id
    WHERE c.id = NEW.course_id AND c.university_id = u.university_id AND u.role = 'student'
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: enrollment'); END;

  CREATE TRIGGER IF NOT EXISTS trg_enrollments_tenant_update
  BEFORE UPDATE OF course_id, student_id ON enrollments
  WHEN NOT EXISTS (
    SELECT 1 FROM courses c JOIN users u ON u.id = NEW.student_id
    WHERE c.id = NEW.course_id AND c.university_id = u.university_id AND u.role = 'student'
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: enrollment'); END;

  CREATE TRIGGER IF NOT EXISTS trg_sessions_tenant_insert
  BEFORE INSERT ON attendance_sessions
  WHEN NOT EXISTS (
      SELECT 1 FROM courses c WHERE c.id = NEW.course_id AND c.university_id = NEW.university_id
    )
    OR NOT EXISTS (
      SELECT 1 FROM users u WHERE u.id = NEW.lecturer_id AND u.university_id = NEW.university_id
    )
    OR (NEW.venue_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM venues v WHERE v.id = NEW.venue_id AND v.university_id = NEW.university_id
    ))
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: session'); END;

  CREATE TRIGGER IF NOT EXISTS trg_sessions_tenant_update
  BEFORE UPDATE OF university_id, course_id, lecturer_id, venue_id ON attendance_sessions
  WHEN NOT EXISTS (
      SELECT 1 FROM courses c WHERE c.id = NEW.course_id AND c.university_id = NEW.university_id
    )
    OR NOT EXISTS (
      SELECT 1 FROM users u WHERE u.id = NEW.lecturer_id AND u.university_id = NEW.university_id
    )
    OR (NEW.venue_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM venues v WHERE v.id = NEW.venue_id AND v.university_id = NEW.university_id
    ))
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: session'); END;

  CREATE TRIGGER IF NOT EXISTS trg_attendance_tenant_insert
  BEFORE INSERT ON attendance_records
  WHEN NOT EXISTS (
      SELECT 1 FROM attendance_sessions s WHERE s.id = NEW.session_id AND s.university_id = NEW.university_id
    )
    OR NOT EXISTS (
      SELECT 1 FROM users u WHERE u.id = NEW.student_id AND u.university_id = NEW.university_id
    )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: attendance'); END;

  CREATE TRIGGER IF NOT EXISTS trg_attendance_tenant_update
  BEFORE UPDATE OF session_id, student_id, university_id ON attendance_records
  WHEN NOT EXISTS (
      SELECT 1 FROM attendance_sessions s WHERE s.id = NEW.session_id AND s.university_id = NEW.university_id
    )
    OR NOT EXISTS (
      SELECT 1 FROM users u WHERE u.id = NEW.student_id AND u.university_id = NEW.university_id
    )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: attendance'); END;

  CREATE TRIGGER IF NOT EXISTS trg_notifications_tenant_insert
  BEFORE INSERT ON notifications
  WHEN NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: notification'); END;

  CREATE TRIGGER IF NOT EXISTS trg_notifications_tenant_update
  BEFORE UPDATE OF user_id, university_id ON notifications
  WHEN NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: notification'); END;

  CREATE TRIGGER IF NOT EXISTS trg_issues_tenant_insert
  BEFORE INSERT ON issues
  WHEN NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: issue'); END;

  CREATE TRIGGER IF NOT EXISTS trg_issues_tenant_update
  BEFORE UPDATE OF university_id, user_id ON issues
  WHEN NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = NEW.user_id AND u.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: issue'); END;

  CREATE TRIGGER IF NOT EXISTS trg_audit_tenant_insert
  BEFORE INSERT ON audit_logs
  WHEN NEW.actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = NEW.actor_id AND u.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: audit actor'); END;

  CREATE TRIGGER IF NOT EXISTS trg_audit_tenant_update
  BEFORE UPDATE OF university_id, actor_id ON audit_logs
  WHEN NEW.actor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = NEW.actor_id AND u.university_id = NEW.university_id
  )
  BEGIN SELECT RAISE(ABORT, 'TENANT_VIOLATION: audit actor'); END;
`);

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
ensureColumn("universities", "tenant_type", "TEXT NOT NULL DEFAULT 'institution'");
ensureColumn("universities", "owner_user_id", "INTEGER");
ensureColumn("universities", "shard_key", "TEXT");
ensureColumn("universities", "logo_url", "TEXT");
ensureColumn("universities", "student_id_rule", "TEXT NOT NULL DEFAULT 'text'");
ensureColumn("universities", "student_id_length", "INTEGER");
ensureColumn("users", "shard_key", "TEXT");
ensureColumn("users", "onboarding_completed", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "is_platform_admin", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "level", "TEXT");
ensureColumn("users", "phone", "TEXT");
ensureColumn("users", "office", "TEXT");
ensureColumn("users", "phone_verified", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("sms_auth_requests", "code_hash", "TEXT");
ensureColumn("sms_auth_requests", "attempts", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("phone_verifications", "code_hash", "TEXT");
ensureColumn("phone_verifications", "attempts", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("sms_auth_requests", "consumed_at", "TEXT");
ensureColumn("phone_verifications", "consumed_at", "TEXT");
ensureColumn("users", "token_version", "INTEGER NOT NULL DEFAULT 1");
ensureColumn("attendance_records", "qr_step", "INTEGER");
db.exec(`
  CREATE TABLE IF NOT EXISTS sms_auth_requests (
    id TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    otp_id TEXT NOT NULL,
    payload TEXT,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS phone_verifications (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    phone TEXT NOT NULL,
    otp_id TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS rate_limit_hits (
    bucket TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    hits INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS ix_rate_limit_window ON rate_limit_hits(window_start);
`);
db.exec(`
  DROP INDEX IF EXISTS ux_attendance_qr_device;
  CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_qr_device
    ON attendance_records(session_id, qr_step, device_id)
    WHERE qr_step IS NOT NULL AND device_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS ix_sms_auth_expires ON sms_auth_requests(expires_at);
  CREATE INDEX IF NOT EXISTS ix_otps_expires ON otps(expires_at);
  CREATE INDEX IF NOT EXISTS ix_users_roster_lookup ON users(university_id, student_id COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS ix_enrollments_roster_lookup ON enrollments(course_id, student_id);
`);

db.exec(`
  UPDATE universities SET shard_key = 'gh-' || lower(replace(replace(slug, ' ', '-'), '_', '-')) WHERE shard_key IS NULL OR shard_key = '';
  UPDATE users SET shard_key = (SELECT u.shard_key FROM universities u WHERE u.id = users.university_id) WHERE shard_key IS NULL;
`);

const hasActiveSmsIndex = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'ux_sms_auth_active'").get();
if (!hasActiveSmsIndex) {
  db.exec(`
    UPDATE sms_auth_requests SET consumed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE consumed_at IS NULL;
    CREATE UNIQUE INDEX ux_sms_auth_active ON sms_auth_requests(purpose, email) WHERE consumed_at IS NULL;
  `);
}

runMigrations(db, { one, run, transaction });

export const dbFile = doSql ? "durable-object" : dbPath;
