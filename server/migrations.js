import { syncUniversityDepartments } from "./departments.js";

/**
 * Versioned, idempotent SQLite schema migrations.
 * Works identically on Node's node:sqlite and Cloudflare Durable Object SQLite.
 */

const MIGRATIONS = [
  {
    version: 1,
    name: "baseline_schema_and_indexes",
    up(db) {
      db.exec(`
        DROP INDEX IF EXISTS ux_attendance_qr_device;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance_qr_device
          ON attendance_records(session_id, qr_step, device_id)
          WHERE qr_step IS NOT NULL AND device_id IS NOT NULL AND status IN ('present','late','flagged');
        CREATE INDEX IF NOT EXISTS ix_sms_auth_expires ON sms_auth_requests(expires_at);
        CREATE INDEX IF NOT EXISTS ix_otps_expires ON otps(expires_at);
        CREATE INDEX IF NOT EXISTS ix_phone_verifications_expires ON phone_verifications(expires_at);
        CREATE INDEX IF NOT EXISTS ix_sessions_status_ends ON attendance_sessions(status, ends_at);
      `);
    },
  },
  {
    version: 2,
    name: "course_semester_archival",
    up(db) {
      const cols = db.prepare("PRAGMA table_info(courses)").all();
      const hasArchivedAt = cols.some((col) => col.name === "archived_at");
      if (!hasArchivedAt) {
        db.exec("ALTER TABLE courses ADD COLUMN archived_at TEXT;");
      }
      db.exec("CREATE INDEX IF NOT EXISTS ix_courses_archived ON courses(university_id, archived_at);");
    },
  },
  {
    version: 3,
    name: "passkeys_and_webauthn",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS passkeys (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
          public_key TEXT NOT NULL,
          counter INTEGER NOT NULL DEFAULT 0,
          transports TEXT,
          device_name TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
          last_used_at TEXT
        );
        CREATE INDEX IF NOT EXISTS ix_passkeys_user ON passkeys(user_id);

        CREATE TABLE IF NOT EXISTS webauthn_challenges (
          id TEXT PRIMARY KEY,
          user_id INTEGER,
          purpose TEXT NOT NULL,
          challenge TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        );
        CREATE INDEX IF NOT EXISTS ix_webauthn_challenges_expires ON webauthn_challenges(expires_at);
      `);
    },
  },
  {
    version: 4,
    name: "institution_specific_departments",
    up(db) {
      const universities = db.prepare("SELECT id, slug FROM universities").all();
      const allFn = (sql, ...params) => db.prepare(sql).all(...params);
      const oneFn = (sql, ...params) => db.prepare(sql).get(...params);
      const runFn = (sql, ...params) => db.prepare(sql).run(...params);
      for (const uni of universities) {
        syncUniversityDepartments(uni.id, uni.slug, { all: allFn, one: oneFn, run: runFn });
      }
    },
  },
  {
    version: 5,
    name: "refresh_institution_department_names",
    up(db) {
      const universities = db.prepare("SELECT id, slug FROM universities").all();
      const allFn = (sql, ...params) => db.prepare(sql).all(...params);
      const oneFn = (sql, ...params) => db.prepare(sql).get(...params);
      const runFn = (sql, ...params) => db.prepare(sql).run(...params);
      for (const uni of universities) {
        syncUniversityDepartments(uni.id, uni.slug, { all: allFn, one: oneFn, run: runFn });
      }
    },
  },
];

export function runMigrations(db, { one, run, transaction }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
  `);

  for (const migration of MIGRATIONS) {
    const applied = one("SELECT version FROM schema_migrations WHERE version = ?", migration.version);
    if (applied) continue;
    transaction(() => {
      migration.up(db);
      run(
        "INSERT INTO schema_migrations (version, name) VALUES (?, ?)",
        migration.version,
        migration.name,
      );
    });
  }
}

export function listMigrations(all) {
  return all("SELECT version, name, applied_at AS appliedAt FROM schema_migrations ORDER BY version ASC");
}
