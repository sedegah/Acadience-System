import express from "express";
import { all, one, run, audit, transaction } from "../db.js";
import { requireAuth, requireRole, clientIp } from "../auth.js";
import { DEPARTMENT_CATALOG } from "../departments.js";
import { sendPhoneOtp, hashOtp, verifyOtpRow, normalizeGhanaPhone, localGhanaPhone, smsConfigured } from "../sms.js";
import { isValidStudentId, studentIdRule } from "../institutions.js";
import { mergePreImportedEnrollments } from "../rosterImport.js";

export const onboardingRouter = express.Router();

onboardingRouter.get("/onboarding/status", requireAuth, (req, res) => {
  const university = one("SELECT * FROM universities WHERE id = ?", req.user.university_id);
  const departments = all(
    "SELECT id, name, code FROM departments WHERE university_id = ? ORDER BY name",
    req.user.university_id,
  );
  res.json({
    completed: Boolean(req.user.onboarding_completed),
    role: req.user.role,
    university: {
      id: university.id,
      name: university.name,
      shortName: university.short_name,
      domain: university.domain,
      type: university.institution_type,
      location: university.location,
      academicYear: university.academic_year,
      logoUrl: university.logo_url || null,
      studentIdRule: university.student_id_rule || "text",
      studentIdLength: university.student_id_length || null,
    },
    departments,
    universities: all(
      "SELECT id, name, short_name AS shortName, domain, logo_url AS logoUrl, shard_key AS shardKey FROM universities ORDER BY name",
    ),
    catalog: DEPARTMENT_CATALOG.map(([name, code]) => ({ name, code })),
    profile: {
      fullName: req.user.full_name,
      departmentId: req.user.department_id,
      studentId: req.user.student_id,
      title: req.user.title,
      level: req.user.level,
      phone: req.user.phone,
      phoneVerified: Boolean(req.user.phone_verified),
      office: req.user.office,
    },
  });
});

onboardingRouter.patch("/onboarding/institution", requireAuth, requireRole("admin"), (req, res) => {
  const name = String(req.body?.name || "").trim();
  const shortName = String(req.body?.shortName || "").trim().slice(0, 12).toUpperCase();
  const domain = String(req.body?.domain || "").trim().toLowerCase().replace(/^@/, "");
  const type = String(req.body?.type || "").trim();
  const location = String(req.body?.location || "").trim();
  const academicYear = String(req.body?.academicYear || "").trim();
  if (name.length < 2) return res.status(400).json({ error: "Enter the institution name." });
  if (!shortName) return res.status(400).json({ error: "Enter a short name for the institution." });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "Enter a valid email domain, such as university.edu." });
  }
  const clash = one(
    "SELECT id FROM universities WHERE domain = ? COLLATE NOCASE AND id <> ?",
    domain,
    req.user.university_id,
  );
  if (clash) return res.status(409).json({ error: "That email domain is already in use." });
  run(
    `UPDATE universities SET name = ?, short_name = ?, domain = ?, institution_type = ?, location = ?, academic_year = ?
      WHERE id = ?`,
    name,
    shortName,
    domain,
    type || null,
    location || null,
    academicYear || null,
    req.user.university_id,
  );
  res.json({ ok: true });
});

onboardingRouter.put("/onboarding/departments", requireAuth, requireRole("admin"), (req, res) => {
  const ids = Array.isArray(req.body?.departmentIds)
    ? [...new Set(req.body.departmentIds.map(Number).filter(Number.isInteger))]
    : [];
  const additions = Array.isArray(req.body?.newDepartments) ? req.body.newDepartments : [];
  const current = all("SELECT * FROM departments WHERE university_id = ?", req.user.university_id);
  const currentIds = new Set(current.map((department) => department.id));
  const selected = ids.filter((id) => currentIds.has(id));
  if (!selected.length && !additions.length) {
    return res.status(400).json({ error: "Keep at least one department." });
  }

  let created = 0;
  let removed = 0;
  let retained = 0;
  for (const addition of additions.slice(0, 20)) {
    const name = String(addition?.name || "").trim();
    const code = String(addition?.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    if (name.length < 2 || code.length < 2) continue;
    if (one("SELECT id FROM departments WHERE university_id = ? AND code = ?", req.user.university_id, code)) {
      continue;
    }
    run("INSERT INTO departments (university_id, name, code) VALUES (?, ?, ?)", req.user.university_id, name, code);
    created += 1;
  }

  const keep = new Set(selected);
  const additionsRows = currentIds.size
    ? all(
        "SELECT id FROM departments WHERE university_id = ? AND id NOT IN (" + [...currentIds].join(",") + ")",
        req.user.university_id,
      )
    : all("SELECT id FROM departments WHERE university_id = ?", req.user.university_id);
  // Newly-created departments are kept automatically.
  for (const row of additionsRows) keep.add(row.id);
  if (!keep.size) {
    return res.status(400).json({ error: "Keep at least one department." });
  }

  for (const department of current) {
    if (keep.has(department.id)) continue;
    const users = one("SELECT COUNT(*) AS count FROM users WHERE department_id = ?", department.id).count;
    const courses = one("SELECT COUNT(*) AS count FROM courses WHERE department_id = ?", department.id).count;
    if (Number(users) || Number(courses)) {
      retained += 1;
      continue;
    }
    run("DELETE FROM departments WHERE id = ? AND university_id = ?", department.id, req.user.university_id);
    removed += 1;
  }

  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "onboarding.departments_updated",
    entityType: "university",
    entityId: req.user.university_id,
    details: { created, removed, retained },
    ip: clientIp(req),
  });
  const departments = all(
    "SELECT id, name, code FROM departments WHERE university_id = ? ORDER BY name",
    req.user.university_id,
  );
  res.json({ departments, created, removed, retained });
});

onboardingRouter.post("/onboarding/phone/send-otp", requireAuth, requireRole("student", "lecturer", "admin"), async (req, res) => {
  if (!smsConfigured()) {
    return res.status(503).json({ error: "SMS verification is not configured yet. Ask your administrator to enable it.", code: "SMS_NOT_CONFIGURED" });
  }
  const phone = normalizeGhanaPhone(req.body?.phone || req.user.phone);
  if (!phone) return res.status(400).json({ error: "Enter a valid Ghana phone number, for example 0551307929." });
  const existing = one("SELECT * FROM phone_verifications WHERE user_id = ?", req.user.id);
  if (existing && new Date(existing.expires_at).getTime() > Date.now() && existing.phone === phone) {
    return res.status(429).json({ error: "A code was already sent to this number. Wait for it to expire before requesting another.", code: "OTP_ALREADY_SENT" });
  }
  try {
    const result = await sendPhoneOtp(phone);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();
    run(
      `INSERT INTO phone_verifications (user_id, phone, otp_id, code_hash, sent_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET phone = excluded.phone, otp_id = excluded.otp_id, code_hash = excluded.code_hash, sent_at = excluded.sent_at, expires_at = excluded.expires_at`,
      req.user.id,
      result.phone,
      result.taskId,
      hashOtp(result.code, String(req.user.id)),
      now.toISOString(),
      expiresAt,
    );
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "onboarding.phone_otp_sent",
      entityType: "user",
      entityId: req.user.id,
      details: { phone: localGhanaPhone(result.phone) },
      ip: clientIp(req),
    });
    return res.json({ ok: true, phone: localGhanaPhone(result.phone), expiresAt });
  } catch (error) {
    const status = error.code === "SMS_NOT_CONFIGURED" ? 503 : error.status && error.status >= 400 && error.status < 500 ? error.status : 502;
    return res.status(status).json({ error: error.message || "Could not send the verification code.", code: error.code || "SMS_SEND_FAILED" });
  }
});

onboardingRouter.post("/onboarding/phone/verify-otp", requireAuth, requireRole("student", "lecturer", "admin"), async (req, res) => {
  const code = String(req.body?.code || "").trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Enter the code from the SMS." });
  const pending = one("SELECT * FROM phone_verifications WHERE user_id = ?", req.user.id);
  if (!pending) return res.status(400).json({ error: "Request a verification code first.", code: "NO_PENDING_CODE" });
  if (new Date(pending.expires_at).getTime() < Date.now()) {
    run("DELETE FROM phone_verifications WHERE user_id = ?", req.user.id);
    return res.status(410).json({ error: "That code has expired. Request a new one.", code: "OTP_EXPIRED" });
  }
  try {
    const result = verifyOtpRow({ table: "phone_verifications", id: req.user.id, codeHash: pending.code_hash, attempts: pending.attempts, code });
    if (!result.verified) {
      const messages = {
        wrong_code: "That code is not right. Check the SMS and try again.",
        expired: "That code has expired. Request a new one.",
        no_pending_code: "That code is no longer active. Request a new one.",
      };
      return res.status(400).json({
        error: messages[result.reason] || "That code could not be verified.",
        code: result.reason || "OTP_NOT_VERIFIED",
        attemptsRemaining: Number.isFinite(result.attemptsRemaining) ? result.attemptsRemaining : undefined,
      });
    }
    const phone = localGhanaPhone(pending.phone);
    run("UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?", phone, req.user.id);
    run("DELETE FROM phone_verifications WHERE user_id = ?", req.user.id);
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "onboarding.phone_verified",
      entityType: "user",
      entityId: req.user.id,
      details: { phone },
      ip: clientIp(req),
    });
    return res.json({ ok: true, verified: true, phone });
  } catch (error) {
    return res.status(502).json({ error: error.message || "Could not verify the code.", code: error.code || "SMS_VERIFY_FAILED" });
  }
});

onboardingRouter.put("/onboarding/profile", requireAuth, requireRole("student", "lecturer"), (req, res) => {
  if (req.user.onboarding_completed) {
    return res.status(409).json({ error: "Your onboarding is already complete. Contact your administrator to change institution." });
  }
  const fullName = String(req.body?.fullName || "").trim();
  const individual = req.user.role === "lecturer" && req.body?.individual === true;
  const universityId = Number(req.body?.universityId || req.user.university_id);
  const departmentId = Number(req.body?.departmentId);
  const requestedUniversityId = Number(req.body?.universityId || req.user.university_id);
  const studentId = req.user.role === "student" ? String(req.body?.studentId || "").trim() : null;
  const level = req.user.role === "student" ? String(req.body?.level || "").trim().slice(0, 20) : null;
  const title = req.user.role === "lecturer" ? String(req.body?.title || "Dr.").trim().slice(0, 30) : null;
  const office = req.user.role === "lecturer" ? String(req.body?.office || "").trim().slice(0, 80) : null;
  const phone = String(req.body?.phone || "").trim().slice(0, 30) || null;
  const normalizedPhone = normalizeGhanaPhone(phone);
  if (fullName.length < 3) return res.status(400).json({ error: "Enter your full name." });
  if (!normalizedPhone) return res.status(400).json({ error: "Enter a valid Ghana phone number, for example 0551307929." });
  const currentPhone = one("SELECT phone, phone_verified FROM users WHERE id = ?", req.user.id);
  if (!currentPhone?.phone_verified || normalizeGhanaPhone(currentPhone.phone) !== normalizedPhone) {
    return res.status(400).json({ error: "Verify your phone number before finishing onboarding.", code: "PHONE_NOT_VERIFIED" });
  }
  if (req.user.role === "student" && !studentId) {
    return res.status(400).json({ error: "Enter your student ID." });
  }

  let university;
  let department = null;
  if (individual) {
    university = one("SELECT * FROM universities WHERE tenant_type = 'individual' AND owner_user_id = ?", req.user.id);
    if (!university) {
      const initials = fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 4).toUpperCase() || "IND";
      const slug = `individual-${req.user.id}-${Date.now().toString(36).slice(-6)}`;
      const domain = `${slug}.individual.acadience`;
      const inserted = run(
        "INSERT INTO universities (name, short_name, slug, domain, tenant_type, owner_user_id, onboarding_completed) VALUES (?, ?, ?, ?, 'individual', ?, 1)",
        `${fullName} - Independent`,
        initials,
        slug,
        domain,
        req.user.id,
      );
      university = one("SELECT * FROM universities WHERE id = ?", Number(inserted.lastInsertRowid));
    }
  } else {
    university = one("SELECT * FROM universities WHERE id = ?", requestedUniversityId);
    if (!university) return res.status(400).json({ error: "Choose your institution." });
    department = one(
      "SELECT * FROM departments WHERE id = ? AND university_id = ?",
      departmentId,
      university.id,
    );
    if (!department) return res.status(400).json({ error: "Choose a department from your institution." });
  }
  if (req.user.role === "student" && !isValidStudentId(university, studentId)) {
    return res.status(400).json({ error: `Enter a valid ${university.name} student ID (${studentIdRule(university).hint}).` });
  }
  let autoEnrolledCourses = [];
  const outcome = transaction(() => {
    const updated = run(
      `UPDATE users
          SET university_id = ?, shard_key = ?, full_name = ?, department_id = ?, student_id = ?, level = ?, phone = ?, title = ?, office = ?, onboarding_completed = 1
        WHERE id = ? AND onboarding_completed = 0`,
      university.id,
      university.shard_key || null,
      fullName,
      department?.id || null,
      studentId,
      level,
      localGhanaPhone(normalizedPhone) || phone,
      title,
      office,
      req.user.id,
    );
    if (Number(updated.changes || 0) !== 1) {
      return { alreadyCompleted: true, autoEnrolledCourses: [] };
    }
    const merged =
      req.user.role === "student" && studentId
        ? mergePreImportedEnrollments({
            universityId: university.id,
            userId: req.user.id,
            studentId,
            email: req.user.email,
          })
        : [];
    return { alreadyCompleted: false, autoEnrolledCourses: merged };
  });
  if (outcome.alreadyCompleted) {
    return res.status(409).json({ error: "Your onboarding is already complete." });
  }
  autoEnrolledCourses = outcome.autoEnrolledCourses;
  audit({
    universityId: university.id,
    actorId: req.user.id,
    actorName: fullName,
    action: "onboarding.profile_completed",
    entityType: "user",
    entityId: req.user.id,
    details: { department: department?.code || "independent", tenantType: university.tenant_type || "institution", autoEnrolledCourses },
    ip: clientIp(req),
  });
  res.json({ ok: true, autoEnrolledCourses });
});

onboardingRouter.post("/onboarding/complete", requireAuth, requireRole("admin"), (req, res) => {
  const university = one("SELECT * FROM universities WHERE id = ?", req.user.university_id);
  const count = one(
    "SELECT COUNT(*) AS count FROM departments WHERE university_id = ?",
    req.user.university_id,
  ).count;
  if (!university.name || !university.domain) {
    return res.status(400).json({ error: "Complete the institution details first." });
  }
  if (!Number(count)) return res.status(400).json({ error: "Keep at least one department." });
  const adminPhone = one("SELECT phone, phone_verified FROM users WHERE id = ?", req.user.id);
  if (!adminPhone?.phone_verified) {
    return res.status(400).json({ error: "Verify the administrator phone number before finishing setup.", code: "PHONE_NOT_VERIFIED" });
  }
  const completed = transaction(() => {
    const updated = run(
      "UPDATE users SET onboarding_completed = 1 WHERE id = ? AND onboarding_completed = 0",
      req.user.id,
    );
    if (Number(updated.changes || 0) !== 1) return false;
    run("UPDATE universities SET onboarding_completed = 1 WHERE id = ?", req.user.university_id);
    return true;
  });
  if (!completed) {
    return res.status(409).json({ error: "Institution setup was already completed." });
  }
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "onboarding.completed",
    entityType: "university",
    entityId: req.user.university_id,
    details: { institution: university.name, departments: Number(count) },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});
