import { one, run } from "./db.js";
import { hashPassword } from "./auth.js";
import { seedDepartments } from "./departments.js";
import { ensureGhanaUniversities } from "./institutions.js";

function env() {
  return globalThis.__ACADIENCE_ENV || process.env || {};
}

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
  ensureGhanaUniversities();
  run("UPDATE universities SET logo_url = ? WHERE slug = ?", "/brand/acadience-icon.png", "acadience-university");

  const settings = env();
  const adminEmail = String(settings.ACADIENCE_BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  const adminPassword = String(settings.ACADIENCE_BOOTSTRAP_ADMIN_PASSWORD || "");
  let admin = null;
  if (adminEmail && adminPassword.length >= 8) {
    admin = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE", adminEmail);
    if (!admin) {
      const inserted = run(
        `INSERT INTO users
           (university_id, department_id, role, email, password_hash, full_name, staff_id, title, verified, active, avatar_color, onboarding_completed, is_platform_admin)
         VALUES (?, NULL, 'admin', ?, ?, ?, NULL, NULL, 1, 1, '#1C3358', 1, 1)`,
        university.id,
        adminEmail,
        hashPassword(adminPassword),
        String(settings.ACADIENCE_BOOTSTRAP_ADMIN_NAME || "Platform Administrator").trim(),
      );
      admin = one("SELECT * FROM users WHERE id = ?", Number(inserted.lastInsertRowid));
    }
  }
  run("UPDATE universities SET onboarding_completed = 1 WHERE id = ?", university.id);
  return { university, admin };
}



