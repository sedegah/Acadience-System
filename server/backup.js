import { all } from "./db.js";
import { listMigrations } from "./migrations.js";

const BACKUP_TABLES = [
  "universities",
  "departments",
  "users",
  "courses",
  "enrollments",
  "venues",
  "attendance_sessions",
  "attendance_records",
  "devices",
  "notifications",
  "policies",
  "issues",
  "audit_logs",
];

/**
 * Exports a portable JSON snapshot of the database.
 * Works in both local Node SQLite and Cloudflare Durable Object SQLite.
 * Password hashes and session secrets are omitted by default unless includeSecrets is true.
 */
export function exportDatabaseSnapshot({ includeSecrets = false } = {}) {
  const tables = {};
  const counts = {};

  for (const table of BACKUP_TABLES) {
    let rows = all(`SELECT * FROM ${table}`);
    if (!includeSecrets) {
      if (table === "users") {
        rows = rows.map(({ password_hash: _pw, ...rest }) => rest);
      } else if (table === "attendance_sessions") {
        rows = rows.map(({ secret: _sec, ...rest }) => rest);
      }
    }
    tables[table] = rows;
    counts[table] = rows.length;
  }

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    includeSecrets,
    migrations: listMigrations(all),
    counts,
    tables,
  };
}
