import { one, run } from "./db.js";
import { hashPassword } from "./auth.js";
import { seedDepartments } from "./departments.js";
import { GHANA_UNIVERSITIES } from "./ghanaUniversities.js";

/**
 * Bootstrap workspace for the MVP.
 * These credentials are intentionally fixed for now, as requested.
 * Rotate/remove this bootstrap before exposing the deployment publicly.
 */
export const BOOTSTRAP_ADMIN_EMAIL = "sedkim370@gmail.com";
export const BOOTSTRAP_ADMIN_PASSWORD = "090806sedegah";

export function ensureBootstrapWorkspace() {
  let university = one("SELECT * FROM universities ORDER BY id LIMIT 1");
  if (!university) {
    const inserted = run(
      "INSERT INTO universities (name, short_name, slug, domain) VALUES (?, ?, ?, ?)",
      "Acadience University",
      "ACU",
      "acadience-university",
      "acadience.edu",
    );
    university = one("SELECT * FROM universities WHERE id = ?", Number(inserted.lastInsertRowid));
  }
  seedDepartments(university.id, run);

  for (const entry of GHANA_UNIVERSITIES) {
    let seeded = one("SELECT * FROM universities WHERE domain = ? COLLATE NOCASE", entry.domain);
    if (!seeded) {
      const inserted = run(
        `INSERT INTO universities (name, short_name, slug, domain, institution_type, location, onboarding_completed)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        entry.name,
        entry.shortName,
        entry.domain.replace(/[^a-z0-9]+/g, "-"),
        entry.domain,
        entry.type,
        entry.location,
      );
      seeded = one("SELECT * FROM universities WHERE id = ?", Number(inserted.lastInsertRowid));
    }
    seedDepartments(seeded.id, run);
  }

  let admin = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE", BOOTSTRAP_ADMIN_EMAIL);
  if (!admin) {
    const inserted = run(
      `INSERT INTO users
         (university_id, department_id, role, email, password_hash, full_name, staff_id, title, verified, active, avatar_color)
       VALUES (?, NULL, 'admin', ?, ?, ?, NULL, 'Administrator', 1, 1, '#1C3358')`,
      university.id,
      BOOTSTRAP_ADMIN_EMAIL,
      hashPassword(BOOTSTRAP_ADMIN_PASSWORD),
      "Sedki Administrator",
    );
    admin = one("SELECT * FROM users WHERE id = ?", Number(inserted.lastInsertRowid));
  } else {
    run(
      "UPDATE users SET role = 'admin', department_id = NULL, verified = 1, active = 1, password_hash = ? WHERE id = ?",
      hashPassword(BOOTSTRAP_ADMIN_PASSWORD),
      admin.id,
    );
  }
  return { university, admin };
}
