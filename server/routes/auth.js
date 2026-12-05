import express from "express";
import crypto from "node:crypto";
import { all, one, run, audit, getPolicies, notify } from "../db.js";
import {
  hashPassword,
  verifyPassword,
  setAuthCookies,
  clearSessionCookie,
  publicUser,
  requireAuth,
  clientIp,
  generateOtp,
  userFromRefreshToken,
  requestDeviceId,
} from "../auth.js";
import { resolveStudentDevice, studentDeviceIsValid } from "../devices.js";
import { seedDepartments } from "../departments.js";

export const authRouter = express.Router();

function safeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function profileResponse(user) {
  const policies = getPolicies(user.university_id);
  const unread = one(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL",
    user.id,
  ).count;
  return {
    ...publicUser(user),
    policies: {
      minAttendance: policies.min_attendance,
      lateWindowMin: policies.late_window_min,
      qrRefreshSeconds: policies.qr_refresh_seconds,
      defaultRadiusM: policies.default_radius_m,
      minGpsAccuracyM: policies.min_gps_accuracy_m,
      flagUncertainGps: Boolean(policies.flag_uncertain_gps),
      deviceBinding: Boolean(policies.device_binding),
      selfieVerification: Boolean(policies.selfie_verification),
      notifyBelowThreshold: Boolean(policies.notify_below_threshold),
      notifySessionEvents: Boolean(policies.notify_session_events),
    },
    unreadAlerts: Number(unread || 0),
  };
}

authRouter.get("/public/config", (req, res) => {
  const university = one("SELECT * FROM universities ORDER BY id LIMIT 1");
  if (!university) return res.status(503).json({ error: "Institution not configured" });
  const departments = all(
    "SELECT id, name, code FROM departments WHERE university_id = ? ORDER BY name",
    university.id,
  );
  res.json({
    university: {
      id: university.id,
      name: university.name,
      shortName: university.short_name,
      domain: university.domain,
    },
    departments,
  });
});

authRouter.get("/public/institutions", (req, res) => {
  const institutions = all(
    `SELECT u.id, u.name, u.short_name, u.domain, u.institution_type, u.location,
            (SELECT COUNT(*) FROM users a WHERE a.university_id = u.id AND a.role = 'admin' AND a.active = 1) AS admin_count,
            (SELECT COUNT(*) FROM departments d WHERE d.university_id = u.id) AS department_count
       FROM universities u
      WHERE u.domain <> 'acadience.edu'
      ORDER BY u.name`,
  );
  res.json({
    institutions: institutions.map((row) => ({
      id: row.id,
      name: row.name,
      shortName: row.short_name,
      domain: row.domain,
      type: row.institution_type,
      location: row.location,
      hasAdmin: Number(row.admin_count) > 0,
      departmentCount: Number(row.department_count),
    })),
  });
});

authRouter.post("/admin/onboard", (req, res) => {
  const universityId = Number(req.body?.universityId);
  const name = String(req.body?.fullName || "").trim();
  const email = safeEmail(req.body?.email);
  const password = String(req.body?.password || "");
  const university = one("SELECT * FROM universities WHERE id = ?", universityId);
  if (!university) return res.status(400).json({ error: "Choose the institution you are onboarding." });
  if (name.length < 3) return res.status(400).json({ error: "Enter your full name." });
  if (!validEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (password.length < 8) return res.status(400).json({ error: "Use a password with at least 8 characters." });
  if (one("SELECT id FROM users WHERE email = ? COLLATE NOCASE", email)) {
    return res.status(409).json({ error: "An account already exists for this email. Sign in instead." });
  }
  const existingAdmin = one(
    "SELECT id, full_name FROM users WHERE university_id = ? AND role = 'admin' AND active = 1 LIMIT 1",
    universityId,
  );
  if (existingAdmin) {
    return res.status(409).json({ error: `${university.name} already has an administrator.` });
  }
  const inserted = run(
    `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, staff_id, title, verified, active, avatar_color, onboarding_completed)
     VALUES (?, NULL, 'admin', ?, ?, ?, NULL, 'Administrator', 1, 1, '#1C3358', 0)`,
    universityId,
    email,
    hashPassword(password),
    name,
  );
  const userId = Number(inserted.lastInsertRowid);
  const user = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ?`,
    userId,
  );
  const tokens = setAuthCookies(res, user, requestDeviceId(req));
  audit({
    universityId,
    actorId: userId,
    actorName: name,
    action: "institution.administrator_onboarded",
    entityType: "university",
    entityId: universityId,
    details: { institution: university.name },
    ip: clientIp(req),
  });
  res.status(201).json({ user: profileResponse(user), ...tokens });
});

authRouter.get("/setup/status", (req, res) => {
  const users = one("SELECT COUNT(*) AS count FROM users").count;
  const universities = one("SELECT COUNT(*) AS count FROM universities").count;
  res.json({ needsSetup: Number(users) === 0 && Number(universities) === 0 });
});

authRouter.post("/setup", (req, res) => {
  const users = one("SELECT COUNT(*) AS count FROM users").count;
  if (Number(users) > 0) {
    return res.status(409).json({ error: "Acadience has already been set up. Sign in as an administrator." });
  }
  const institution = String(req.body?.institutionName || "").trim();
  const domain = String(req.body?.domain || "").trim().toLowerCase().replace(/^@/, "").replace(/^https?:\/\//, "");
  const adminName = String(req.body?.adminName || "").trim();
  const email = safeEmail(req.body?.email);
  const password = String(req.body?.password || "");
  const departmentName = String(req.body?.departmentName || "General Studies").trim();
  const departmentCode = String(req.body?.departmentCode || "GEN").trim().toUpperCase();
  if (institution.length < 2) return res.status(400).json({ error: "Enter the institution name." });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return res.status(400).json({ error: "Enter a valid email domain, such as university.edu." });
  if (adminName.length < 3) return res.status(400).json({ error: "Enter the administrator’s full name." });
  if (!validEmail(email) || !email.endsWith(`@${domain}`)) {
    return res.status(400).json({ error: `The administrator email must end in @${domain}.` });
  }
  if (password.length < 8) return res.status(400).json({ error: "Use an administrator password with at least 8 characters." });
  if (departmentName.length < 2 || !/^[A-Z]{2,5}$/.test(departmentCode)) {
    return res.status(400).json({ error: "Enter a department name and a 2–5 letter code." });
  }
  const slug = institution.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "institution";
  let university;
  try {
    university = run(
      "INSERT INTO universities (name, short_name, slug, domain) VALUES (?, ?, ?, ?)",
      institution,
      institution.split(/\s+/).map((word) => word[0]).join("").slice(0, 4).toUpperCase(),
      slug,
      domain,
    );
  } catch {
    return res.status(409).json({ error: "That institution domain is already registered." });
  }
  const universityId = Number(university.lastInsertRowid);
  seedDepartments(universityId, run);
  const inserted = run(
    `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, staff_id, title, verified, active, avatar_color)
     VALUES (?, NULL, 'admin', ?, ?, ?, NULL, 'Administrator', 1, 1, '#1C3358')`,
    universityId,
    email,
    hashPassword(password),
    adminName,
  );
  const userId = Number(inserted.lastInsertRowid);
  run("INSERT INTO policies (university_id, default_radius_m, qr_refresh_seconds) VALUES (?, 250, 600)", universityId);
  const user = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ?`,
    userId,
  );
  const tokens = setAuthCookies(res, user, requestDeviceId(req));
  audit({
    universityId,
    actorId: userId,
    actorName: adminName,
    action: "institution.created",
    entityType: "university",
    entityId: universityId,
    details: { institution, domain, department: departmentCode },
    ip: clientIp(req),
  });
  res.status(201).json({ user: profileResponse(user), ...tokens });
});

authRouter.post("/auth/login", (req, res) => {
  const email = safeEmail(req.body?.email);
  const password = String(req.body?.password || "");
  const expectedRole = req.body?.role;
  const deviceId = requestDeviceId(req);
  if (!validEmail(email) || !password) {
    return res.status(400).json({ error: "Enter your university email and password." });
  }
  if (!deviceId) {
    return res.status(400).json({
      error: "Device identification is required. Enable browser storage and try again.",
      code: "DEVICE_REQUIRED",
    });
  }
  const user = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.email = ? COLLATE NOCASE`,
    email,
  );
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "Those credentials don’t match our records." });
  }
  if (!user.active) return res.status(403).json({ error: "This account is inactive. Contact your administrator." });
  if (expectedRole && user.role !== expectedRole) {
    return res.status(403).json({
      error: `This account is registered as a ${user.role}. Switch the role tab and try again.`,
      code: "ROLE_MISMATCH",
    });
  }
  if (user.role === "student") {
    const policy = getPolicies(user.university_id);
    const binding = resolveStudentDevice({
      userId: user.id,
      deviceId,
      label: req.body?.deviceLabel,
      deviceBinding: Boolean(policy.device_binding),
    });
    if (!binding.ok) {
      audit({
        universityId: user.university_id,
        actorId: user.id,
        actorName: user.full_name,
        action: "auth.device_blocked",
        entityType: "device",
        entityId: deviceId,
        details: { code: binding.code },
        ip: clientIp(req),
      });
      return res.status(binding.code === "DEVICE_IN_USE" ? 409 : 403).json({
        error: binding.message,
        code: binding.code,
      });
    }
  }
  const tokens = setAuthCookies(res, user, deviceId);
  audit({
    universityId: user.university_id,
    actorId: user.id,
    actorName: user.full_name,
    action: "auth.signed_in",
    entityType: "user",
    entityId: user.id,
    details: { method: "jwt", deviceId },
    ip: clientIp(req),
  });
  res.json({ user: profileResponse(user), ...tokens });
});

authRouter.get("/auth/me", requireAuth, (req, res) => {
  res.json({ user: profileResponse(req.user) });
});

authRouter.post("/auth/refresh", (req, res) => {
  const user = userFromRefreshToken(req);
  const deviceId = requestDeviceId(req);
  if (!user || !deviceId) {
    clearSessionCookie(res);
    return res.status(401).json({ error: "Your refresh token is invalid or has expired.", code: "REFRESH_EXPIRED" });
  }
  if (user.role === "student" && !studentDeviceIsValid(user.id, deviceId)) {
    clearSessionCookie(res);
    return res.status(403).json({
      error: "This device is no longer linked to your student account. Sign in again or ask your administrator to reset the device.",
      code: "DEVICE_UNLINKED",
    });
  }
  const tokens = setAuthCookies(res, user, deviceId);
  res.json({ user: profileResponse(user), ...tokens });
});

authRouter.post("/auth/logout", (req, res) => {
  if (req.user) {
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "auth.signed_out",
      entityType: "user",
      entityId: req.user.id,
      ip: clientIp(req),
    });
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.post("/auth/forgot-password", (req, res) => {
  const email = safeEmail(req.body?.email);
  if (!validEmail(email)) return res.status(400).json({ error: "Enter your university email address." });
  const user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND active = 1", email);
  if (!user) {
    return res.json({
      message: "If that email belongs to an account, a reset code has been created. Ask your administrator if you do not receive one.",
    });
  }
  const code = generateOtp();
  const otpId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  run(
    "INSERT INTO otps (id, email, code, payload, expires_at) VALUES (?, ?, ?, ?, ?)",
    otpId,
    email,
    code,
    JSON.stringify({ purpose: "password_reset", email }),
    expiresAt,
  );
  audit({
    universityId: user.university_id,
    actorId: user.id,
    actorName: user.full_name,
    action: "auth.password_reset_requested",
    entityType: "user",
    entityId: user.id,
    ip: clientIp(req),
  });
  res.json({
    message: "A password reset code has been created.",
    otpId,
    demoCode: code,
    expiresAt,
  });
});

authRouter.post("/auth/reset-password", (req, res) => {
  const otpId = String(req.body?.otpId || "");
  const code = String(req.body?.code || "").trim();
  const password = String(req.body?.password || "");
  const otp = one("SELECT * FROM otps WHERE id = ?", otpId);
  if (!otp || otp.consumed_at) return res.status(400).json({ error: "This reset request is no longer valid." });
  if (new Date(otp.expires_at).getTime() < Date.now()) return res.status(410).json({ error: "That reset code has expired. Request a new one." });
  if (code !== otp.code) return res.status(401).json({ error: "That reset code is incorrect." });
  if (password.length < 8) return res.status(400).json({ error: "Use a password with at least 8 characters." });
  const payload = JSON.parse(otp.payload);
  if (payload.purpose !== "password_reset") return res.status(400).json({ error: "This reset request is invalid." });
  const user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND active = 1", payload.email);
  if (!user) return res.status(404).json({ error: "Account not found." });
  run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(password), user.id);
  run("UPDATE otps SET consumed_at = ? WHERE id = ?", new Date().toISOString(), otp.id);
  audit({
    universityId: user.university_id,
    actorId: user.id,
    actorName: user.full_name,
    action: "auth.password_reset_completed",
    entityType: "user",
    entityId: user.id,
    ip: clientIp(req),
  });
  res.json({ ok: true });
});
authRouter.post("/auth/register", (req, res) => {
  const {
    fullName,
    email: rawEmail,
    password,
    role,
    departmentId,
    studentId,
    staffId,
  } = req.body || {};
  const email = safeEmail(rawEmail);
  const name = String(fullName || "").trim();
  if (name.length < 3) return res.status(400).json({ error: "Enter your full name." });
  if (!validEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (String(password || "").length < 8) {
    return res.status(400).json({ error: "Use a password with at least 8 characters." });
  }
  if (!["student", "lecturer"].includes(role)) {
    return res.status(400).json({ error: "Choose a student or lecturer account." });
  }
  if (!studentId && role === "student") {
    return res.status(400).json({ error: "Enter your student identification number." });
  }
  const gmailAccount = email.endsWith("@gmail.com");
  const university = gmailAccount
    ? one("SELECT * FROM universities ORDER BY id LIMIT 1")
    : one("SELECT * FROM universities WHERE ? LIKE '%@' || domain", email);
  if (!university) {
    return res.status(400).json({ error: "Use a Gmail address for now, or an email from a registered institution." });
  }
  const department = departmentId
    ? one(
        "SELECT id FROM departments WHERE id = ? AND university_id = ?",
        Number(departmentId),
        university.id,
      )
    : null;
  if (departmentId && !department) {
    return res.status(400).json({ error: "Choose a valid department." });
  }
  if (one("SELECT id FROM users WHERE email = ? COLLATE NOCASE", email)) {
    return res.status(409).json({ error: "An account already exists for this email. Sign in instead." });
  }
  const code = generateOtp();
  const otpId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  const payload = {
    universityId: university.id,
    departmentId: department?.id || null,
    role,
    fullName: name,
    email,
    studentId: role === "student" ? String(studentId).trim() : null,
    staffId: role === "lecturer" ? String(staffId || "").trim() || null : null,
    passwordHash: hashPassword(password),
  };
  run(
    "INSERT INTO otps (id, email, code, payload, expires_at) VALUES (?, ?, ?, ?, ?)",
    otpId,
    email,
    code,
    JSON.stringify(payload),
    expiresAt,
  );
  res.json({
    otpId,
    email,
    universityName: university.name,
    expiresAt,
    demoCode: code,
    message: "A six-digit verification code was generated for your university email.",
  });
});

authRouter.post("/auth/verify-registration", (req, res) => {
  const { otpId, code } = req.body || {};
  const otp = one("SELECT * FROM otps WHERE id = ?", String(otpId || ""));
  if (!otp) return res.status(400).json({ error: "This verification request is no longer valid." });
  if (otp.consumed_at) return res.status(409).json({ error: "This verification code has already been used." });
  if (new Date(otp.expires_at).getTime() < Date.now()) {
    return res.status(410).json({ error: "That code has expired. Start the account creation again." });
  }
  if (String(code || "").trim() !== otp.code) {
    return res.status(401).json({ error: "That verification code is incorrect." });
  }
  const payload = JSON.parse(otp.payload);
  const deviceId = requestDeviceId(req);
  if (!deviceId) {
    return res.status(400).json({ error: "Device identification is required to create an account.", code: "DEVICE_REQUIRED" });
  }
  const deviceOwner = one("SELECT user_id FROM devices WHERE device_id = ?", deviceId);
  if (deviceOwner) {
    return res.status(409).json({
      error: "This device is already linked to another Acadience student account.",
      code: "DEVICE_IN_USE",
    });
  }
  if (one("SELECT id FROM users WHERE email = ? COLLATE NOCASE", payload.email)) {
    return res.status(409).json({ error: "An account already exists for this email." });
  }
  const inserted = run(
    `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, student_id, staff_id, verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    payload.universityId,
    payload.departmentId,
    payload.role,
    payload.email,
    payload.passwordHash,
    payload.fullName,
    payload.studentId,
    payload.staffId,
  );
  run("UPDATE otps SET consumed_at = ? WHERE id = ?", new Date().toISOString(), otp.id);
  const userId = Number(inserted.lastInsertRowid);
  const user = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ?`,
    userId,
  );
  if (payload.role === "student") {
    const binding = resolveStudentDevice({
      userId,
      deviceId,
      label: req.body?.deviceLabel,
      deviceBinding: Boolean(getPolicies(payload.universityId).device_binding),
    });
    if (!binding.ok) {
      return res.status(409).json({ error: binding.message, code: binding.code });
    }
  }
  const tokens = setAuthCookies(res, user, deviceId);
  audit({
    universityId: payload.universityId,
    actorId: userId,
    actorName: payload.fullName,
    action: "auth.account_created",
    entityType: "user",
    entityId: userId,
    details: { role: payload.role, email: payload.email, deviceId },
    ip: clientIp(req),
  });
  notify({
    universityId: payload.universityId,
    userId,
    type: "success",
    title: "Welcome to Acadience",
    body:
      payload.role === "student"
        ? "Your university email is verified. Join a course with its course code to start tracking attendance."
        : "Your university email is verified. Create your first course to start an attendance session.",
  });
  res.json({ user: profileResponse(user), ...tokens });
});

authRouter.post("/auth/device", requireAuth, (req, res) => {
  const deviceId = requestDeviceId(req);
  const label = String(req.body?.label || "This browser").trim().slice(0, 80);
  if (!deviceId) return res.status(400).json({ error: "A device identifier is required." });
  if (req.user.role !== "student") {
    return res.json({ ok: true, device: { deviceId, label } });
  }
  const policy = getPolicies(req.user.university_id);
  const binding = resolveStudentDevice({
    userId: req.user.id,
    deviceId,
    label,
    deviceBinding: Boolean(policy.device_binding),
  });
  if (!binding.ok) {
    return res.status(409).json({ error: binding.message, code: binding.code });
  }
  {
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "device.registered",
      entityType: "device",
      entityId: deviceId,
      details: { label },
      ip: clientIp(req),
    });
  }
  res.json({ ok: true, device: { deviceId, label } });
});


