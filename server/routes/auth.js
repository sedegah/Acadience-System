import express from "express";
import crypto from "node:crypto";
import { all, one, run, audit, getPolicies, notify, transaction } from "../db.js";
import {
  hashPassword,
  verifyPassword,
  setAuthCookies,
  clearSessionCookie,
  publicUser,
  requireAuth,
  clientIp,
  userFromRequest,
  userFromRefreshToken,
  requestDeviceId,
} from "../auth.js";
import { normalizeDeviceId } from "../devices.js";
import { seedDepartments } from "../departments.js";
import { sendPhoneOtp, hashOtp, verifyOtpRow, normalizeGhanaPhone, localGhanaPhone, smsConfigured } from "../sms.js";
import { isValidStudentId, studentIdRule } from "../institutions.js";
import { claimOrCreateStudentAccount } from "../rosterImport.js";

export const authRouter = express.Router();

function smsFailure(res, error) {
  const status = error.code === "SMS_NOT_CONFIGURED" ? 503 : error.status && error.status >= 400 && error.status < 500 ? error.status : 502;
  return res.status(status).json({ error: error.message || "Could not send the verification code.", code: error.code || "SMS_SEND_FAILED" });
}

function activeSmsRequest(email, purpose) {
  return one(
    "SELECT * FROM sms_auth_requests WHERE email = ? AND purpose = ? AND consumed_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1",
    email,
    purpose,
    new Date().toISOString(),
  );
}

function existingSmsResponse(existing, message) {
  return {
    requestId: existing.id,
    phone: localGhanaPhone(existing.phone),
    expiresAt: existing.expires_at,
    message: message || `A code was already sent by SMS to ${localGhanaPhone(existing.phone)}.`,
  };
}

function otpFailure(res, result) {
  const messages = {
    wrong_code: "That code is not right. Check the SMS and try again.",
    expired: "That code has expired. Request a new one.",
    no_pending_code: "That code is no longer active. Request a new one.",
    already_verified: "That code has already been used.",
    too_many_attempts: "Too many incorrect attempts. Request a new code.",
  };
  return res.status(400).json({
    error: messages[result.reason] || "That code could not be verified.",
    code: result.reason || "OTP_NOT_VERIFIED",
    attemptsRemaining: Number.isFinite(result.attemptsRemaining) ? result.attemptsRemaining : undefined,
  });
}

// A real scrypt hash used for unknown accounts so login timing does not reveal whether an email exists.
const DUMMY_PASSWORD_HASH = hashPassword("acadience-timing-check-only");

function safeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function profileResponse(user) {
  const policies = getPolicies(user.university_id);
  const university = one("SELECT logo_url, shard_key FROM universities WHERE id = ?", user.university_id);
  const unread = one(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL",
    user.id,
  ).count;
  return {
    ...publicUser(user),
    universityLogo: university?.logo_url || user.university_logo || null,
    shardKey: university?.shard_key || user.shard_key || null,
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

authRouter.get("/public/institutions", (req, res) => {
  const institutions = all(
    `SELECT un.id, un.name, un.short_name AS shortName, un.domain, un.slug,
            un.institution_type AS type, un.location, un.shard_key AS shardKey, un.logo_url AS logoUrl,
            un.student_id_rule AS studentIdRule, un.student_id_length AS studentIdLength,
            EXISTS(SELECT 1 FROM users u WHERE u.university_id = un.id AND u.role = 'admin' AND u.active = 1) AS hasAdmin,
            (SELECT COUNT(*) FROM departments d WHERE d.university_id = un.id) AS departmentCount
       FROM universities un
      ORDER BY un.name`,
  );
  res.json({ institutions });
});

authRouter.get("/public/config", (req, res) => {
  const requestedId = Number(req.query.universityId) || 0;
  const universities = all("SELECT id, name, short_name AS shortName, domain, slug, shard_key AS shardKey, logo_url AS logoUrl, student_id_rule AS studentIdRule, student_id_length AS studentIdLength FROM universities ORDER BY name");
  const university = requestedId
    ? one("SELECT * FROM universities WHERE id = ?", requestedId)
    : one("SELECT * FROM universities ORDER BY id LIMIT 1");
  if (!university) return res.status(503).json({ error: "Institution not configured" });
  const departments = all(
    "SELECT id, name, code FROM departments WHERE university_id = ? ORDER BY name",
    university.id,
  );
  res.json({
    institutions: universities,
    university: {
      id: university.id,
      name: university.name,
      shortName: university.short_name,
      domain: university.domain,
      shardKey: university.shard_key || null,
      logoUrl: university.logo_url || null,
      studentIdRule: university.student_id_rule || "text",
      studentIdLength: university.student_id_length || null,
    },
    departments,
  });
});

authRouter.get("/public/institutions/:id/departments", (req, res) => {
  const university = one("SELECT id, name, short_name AS shortName, domain, student_id_rule AS studentIdRule, student_id_length AS studentIdLength FROM universities WHERE id = ?", Number(req.params.id));
  if (!university) return res.status(404).json({ error: "Institution not found." });
  const departments = all("SELECT id, name, code FROM departments WHERE university_id = ? ORDER BY name", university.id);
  res.json({ university, departments });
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
  let universityId;
  let userId;
  try {
    ({ universityId, userId } = transaction(() => {
      const university = run(
        "INSERT INTO universities (name, short_name, slug, domain) VALUES (?, ?, ?, ?)",
        institution,
        institution.split(/\s+/).map((word) => word[0]).join("").slice(0, 4).toUpperCase(),
        slug,
        domain,
      );
      const nextUniversityId = Number(university.lastInsertRowid);
      seedDepartments(nextUniversityId, run);
      if (!one("SELECT id FROM departments WHERE university_id = ? AND code = ?", nextUniversityId, departmentCode)) {
        run("INSERT INTO departments (university_id, name, code) VALUES (?, ?, ?)", nextUniversityId, departmentName, departmentCode);
      }
      const inserted = run(
        `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, staff_id, title, verified, active, avatar_color, onboarding_completed, is_platform_admin)
         VALUES (?, NULL, 'admin', ?, ?, ?, NULL, 'Administrator', 1, 1, '#1C3358', 1, 1)`,
        nextUniversityId,
        email,
        hashPassword(password),
        adminName,
      );
      run("INSERT INTO policies (university_id, default_radius_m, qr_refresh_seconds) VALUES (?, 250, 600)", nextUniversityId);
      return { universityId: nextUniversityId, userId: Number(inserted.lastInsertRowid) };
    }));
  } catch {
    return res.status(409).json({ error: "That institution domain is already registered." });
  }
  const user = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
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
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.email = ? COLLATE NOCASE`,
    email,
  );
  const passwordValid = verifyPassword(password, user?.password_hash || DUMMY_PASSWORD_HASH);
  if (!user || !passwordValid) {
    return res.status(401).json({ error: "Those credentials don’t match our records." });
  }
  if (!user.active) return res.status(403).json({ error: "This account is inactive. Contact your administrator." });
  if (expectedRole && user.role !== expectedRole) {
    return res.status(403).json({
      error: `This account is registered as a ${user.role}. Switch the role tab and try again.`,
      code: "ROLE_MISMATCH",
    });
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

authRouter.post("/auth/request-otp", async (req, res) => {
  const email = safeEmail(req.body?.email);
  const expectedRole = String(req.body?.role || "");
  if (!validEmail(email)) return res.status(400).json({ error: "Enter your university email address." });
  const requestId = crypto.randomUUID();
  const genericMessage = "If that email belongs to an active account with a verified phone, a sign-in code was sent by SMS.";
  const user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND active = 1", email);
  if (!user || !user.phone || (expectedRole && user.role !== expectedRole)) {
    return res.json({ requestId, phone: null, message: genericMessage });
  }
  const existingLogin = activeSmsRequest(email, "login");
  if (existingLogin) return res.json({ ...existingSmsResponse(existingLogin, "A sign-in code was already sent. Use it or wait for it to expire."), phone: localGhanaPhone(existingLogin.phone) });
  if (!smsConfigured()) {
    return res.status(503).json({ error: "SMS sign-in is not configured yet. Ask your administrator to enable it.", code: "SMS_NOT_CONFIGURED" });
  }
  try {
    const result = await sendPhoneOtp(user.phone);
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    run(
      "INSERT INTO sms_auth_requests (id, purpose, email, phone, otp_id, code_hash, payload, expires_at) VALUES (?, 'login', ?, ?, ?, ?, ?, ?)",
      requestId,
      email,
      result.phone,
      result.taskId,
      hashOtp(result.code, requestId),
      JSON.stringify({ userId: user.id, role: user.role }),
      expiresAt,
    );
    return res.json({
      requestId,
      phone: localGhanaPhone(result.phone),
      expiresAt,
      message: `A sign-in code was sent by SMS to ${localGhanaPhone(result.phone)}.`,
    });
  } catch (error) {
    return smsFailure(res, error);
  }
});

authRouter.post("/auth/verify-otp", async (req, res) => {
  const requestId = String(req.body?.requestId || "");
  const code = String(req.body?.code || "").trim();
  const deviceId = requestDeviceId(req);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Enter the code from the SMS." });
  if (!deviceId) return res.status(400).json({ error: "Device identification is required to sign in.", code: "DEVICE_REQUIRED" });
  const request = one("SELECT * FROM sms_auth_requests WHERE id = ? AND purpose = 'login'", requestId);
  if (!request) return res.status(400).json({ error: "That sign-in code is no longer valid. Request a new one." });
  if (new Date(request.expires_at).getTime() < Date.now()) {
    run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
    return res.status(410).json({ error: "That code has expired. Request a new one." });
  }
  try {
    const result = verifyOtpRow({ table: "sms_auth_requests", id: request.id, codeHash: request.code_hash, attempts: request.attempts, code });
    if (!result.verified) return otpFailure(res, result);
    const payload = JSON.parse(request.payload);
    const user = one(
      `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
              d.name AS department_name, d.code AS department_code
         FROM users u
         JOIN universities un ON un.id = u.university_id
         LEFT JOIN departments d ON d.id = u.department_id
        WHERE u.id = ? AND u.active = 1`,
      payload.userId,
    );
    if (!user || user.role !== payload.role) {
      run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
      return res.status(401).json({ error: "That sign-in request is no longer valid." });
    }
    run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
    const tokens = setAuthCookies(res, user, deviceId);
    audit({
      universityId: user.university_id,
      actorId: user.id,
      actorName: user.full_name,
      action: "auth.signed_in",
      entityType: "user",
      entityId: user.id,
      details: { method: "sms_otp", role: user.role, deviceId },
      ip: clientIp(req),
    });
    return res.json({ user: profileResponse(user), ...tokens });
  } catch (error) {
    return smsFailure(res, error);
  }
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
  const tokens = setAuthCookies(res, user, deviceId);
  res.json({ user: profileResponse(user), ...tokens });
});

authRouter.post("/auth/logout", (req, res) => {
  const user = userFromRequest(req) || userFromRefreshToken(req);
  if (user) {
    run("UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?", user.id);
    audit({
      universityId: user.university_id,
      actorId: user.id,
      actorName: user.full_name,
      action: "auth.signed_out",
      entityType: "user",
      entityId: user.id,
      ip: clientIp(req),
    });
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.post("/auth/forgot-password", async (req, res) => {
  const email = safeEmail(req.body?.email);
  if (!validEmail(email)) return res.status(400).json({ error: "Enter your university email address." });
  if (!smsConfigured()) {
    return res.status(503).json({ error: "SMS verification is not configured yet. Ask your administrator to enable it.", code: "SMS_NOT_CONFIGURED" });
  }
  const user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND active = 1", email);
  const requestId = crypto.randomUUID();
  const genericMessage = "If that email belongs to an account with a verified phone, we sent a reset code by SMS.";
  if (!user || !user.phone) {
    return res.json({ requestId, message: genericMessage });
  }
  const existingReset = activeSmsRequest(email, "password_reset");
  if (existingReset) return res.json({ ...existingSmsResponse(existingReset, "A reset code was already sent. Use it or wait for it to expire."), phone: localGhanaPhone(existingReset.phone) });
  try {
    const result = await sendPhoneOtp(user.phone);
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    run(
      "INSERT INTO sms_auth_requests (id, purpose, email, phone, otp_id, code_hash, payload, expires_at) VALUES (?, 'password_reset', ?, ?, ?, ?, ?, ?)",
      requestId,
      email,
      result.phone,
      result.taskId,
      hashOtp(result.code, requestId),
      JSON.stringify({ userId: user.id }),
      expiresAt,
    );
    audit({
      universityId: user.university_id,
      actorId: user.id,
      actorName: user.full_name,
      action: "auth.password_reset_requested",
      entityType: "user",
      entityId: user.id,
      details: { channel: "sms" },
      ip: clientIp(req),
    });
    return res.json({
      requestId,
      expiresAt,
      message: genericMessage,
    });
  } catch (error) {
    return smsFailure(res, error);
  }
});

authRouter.post("/auth/reset-password", async (req, res) => {
  const requestId = String(req.body?.requestId || "");
  const code = String(req.body?.code || "").trim();
  const password = String(req.body?.password || "");
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Enter the code from the SMS." });
  if (password.length < 8) return res.status(400).json({ error: "Use a password with at least 8 characters." });
  const request = one("SELECT * FROM sms_auth_requests WHERE id = ? AND purpose = 'password_reset'", requestId);
  if (!request) return res.status(400).json({ error: "This reset request is no longer valid. Request a new code." });
  if (new Date(request.expires_at).getTime() < Date.now()) {
    run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
    return res.status(410).json({ error: "That reset code has expired. Request a new one." });
  }
  try {
    const result = verifyOtpRow({ table: "sms_auth_requests", id: request.id, codeHash: request.code_hash, attempts: request.attempts, code });
    if (!result.verified) return otpFailure(res, result);
    const user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND active = 1", request.email);
    if (!user) return res.status(400).json({ error: "This reset request is no longer valid." });
    run("UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?", hashPassword(password), user.id);
    run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
    audit({
      universityId: user.university_id,
      actorId: user.id,
      actorName: user.full_name,
      action: "auth.password_reset_completed",
      entityType: "user",
      entityId: user.id,
      details: { channel: "sms" },
      ip: clientIp(req),
    });
    return res.json({ ok: true });
  } catch (error) {
    return smsFailure(res, error);
  }
});

authRouter.post("/auth/register", async (req, res) => {
  const {
    fullName,
    email: rawEmail,
    password,
    role,
    departmentId,
    universityId: rawUniversityId,
    studentId,
    staffId,
    phone: rawPhone,
  } = req.body || {};
  const email = safeEmail(rawEmail);
  const name = String(fullName || "").trim();
  const phone = normalizeGhanaPhone(rawPhone);
  const cleanPassword = typeof password === "string" ? password : "";
  const cleanStudentId = String(studentId || "").trim();
  if (name.length < 3) return res.status(400).json({ error: "Enter your full name." });
  if (!validEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (!phone) return res.status(400).json({ error: "Enter a valid Ghana phone number, for example 0551307929." });
  if (cleanPassword.length < 8) {
    return res.status(400).json({ error: "Use a password with at least 8 characters." });
  }
  if (!["student", "lecturer"].includes(role)) {
    return res.status(400).json({ error: "Choose a student or lecturer account." });
  }
  if (role === "student" && !cleanStudentId) {
    return res.status(400).json({ error: "Enter your student identification number." });
  }
  const requestedUniversity = Number(rawUniversityId);
  if (!Number.isInteger(requestedUniversity) || requestedUniversity <= 0) {
    return res.status(400).json({ error: "Choose your institution." });
  }
  const gmailAccount = email.endsWith("@gmail.com");
  const university = one("SELECT * FROM universities WHERE id = ?", requestedUniversity);
  if (!university) return res.status(400).json({ error: "Choose a valid institution." });
  if (role === "student" && !isValidStudentId(university, cleanStudentId)) {
    return res.status(400).json({ error: `Enter a valid ${university.name} student ID (${studentIdRule(university).hint}).` });
  }
  if (!gmailAccount && university.domain && !email.endsWith(`@${university.domain}`)) {
    return res.status(400).json({ error: `Use an @${university.domain} email for ${university.name}, or a Gmail address.` });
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
  const existingByEmail = one("SELECT id, role, university_id, verified, phone_verified FROM users WHERE email = ? COLLATE NOCASE", email);
  if (existingByEmail) {
    const isClaimablePlaceholder =
      role === "student" &&
      existingByEmail.role === "student" &&
      existingByEmail.university_id === university.id &&
      !existingByEmail.verified &&
      !existingByEmail.phone_verified;
    if (!isClaimablePlaceholder) {
      return res.status(409).json({ error: "An account already exists for this email. Sign in instead." });
    }
  }
  const existingRegistration = activeSmsRequest(email, "registration");
  if (existingRegistration) {
    return res.json({ ...existingSmsResponse(existingRegistration, "A verification code was already sent. Use it or wait for it to expire."), email, universityName: university.name });
  }
  if (!smsConfigured()) {
    return res.status(503).json({ error: "SMS verification is not configured yet. Ask your administrator to enable it.", code: "SMS_NOT_CONFIGURED" });
  }
  const payload = {
    universityId: university.id,
    shardKey: university.shard_key || null,
    departmentId: department?.id || null,
    role,
    fullName: name,
    email,
    phone: localGhanaPhone(phone),
    studentId: role === "student" ? cleanStudentId : null,
    staffId: role === "lecturer" ? String(staffId || "").trim() || null : null,
    passwordHash: hashPassword(cleanPassword),
  };
  const requestId = crypto.randomUUID();
  try {
    const result = await sendPhoneOtp(phone);
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    run(
      "INSERT INTO sms_auth_requests (id, purpose, email, phone, otp_id, code_hash, payload, expires_at) VALUES (?, 'registration', ?, ?, ?, ?, ?, ?)",
      requestId,
      email,
      result.phone,
      result.taskId,
      hashOtp(result.code, requestId),
      JSON.stringify(payload),
      expiresAt,
    );
    return res.json({
      requestId,
      email,
      phone: localGhanaPhone(result.phone),
      universityName: university.name,
      expiresAt,
      message: "A six-digit verification code was sent to your phone by SMS.",
    });
  } catch (error) {
    return smsFailure(res, error);
  }
});

authRouter.post("/auth/verify-registration", async (req, res) => {
  const { requestId, code } = req.body || {};
  const request = one("SELECT * FROM sms_auth_requests WHERE id = ? AND purpose = 'registration'", String(requestId || ""));
  if (!request) return res.status(400).json({ error: "This verification request is no longer valid. Start again." });
  if (new Date(request.expires_at).getTime() < Date.now()) {
    run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
    return res.status(410).json({ error: "That code has expired. Start the account creation again." });
  }
  if (!/^\d{6}$/.test(String(code || "").trim())) return res.status(400).json({ error: "Enter the code from the SMS." });
  const deviceId = normalizeDeviceId(requestDeviceId(req));
  if (!deviceId) {
    return res.status(400).json({ error: "Device identification is required to create an account.", code: "DEVICE_REQUIRED" });
  }
  try {
    const result = verifyOtpRow({ table: "sms_auth_requests", id: request.id, codeHash: request.code_hash, attempts: request.attempts, code });
    if (!result.verified) return otpFailure(res, result);
    const payload = JSON.parse(request.payload);
    const existingByEmail = one("SELECT id, role, university_id, verified, phone_verified FROM users WHERE email = ? COLLATE NOCASE", payload.email);
    if (existingByEmail) {
      const isClaimablePlaceholder =
        payload.role === "student" &&
        existingByEmail.role === "student" &&
        existingByEmail.university_id === payload.universityId &&
        !existingByEmail.verified &&
        !existingByEmail.phone_verified;
      if (!isClaimablePlaceholder) {
        run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
        return res.status(409).json({ error: "An account already exists for this email." });
      }
    }

    let userId;
    let autoEnrolledCourses = [];
    if (payload.role === "student") {
      const claimed = claimOrCreateStudentAccount(payload);
      userId = claimed.userId;
      autoEnrolledCourses = claimed.autoEnrolledCourses;
    } else {
      const inserted = run(
        `INSERT INTO users (university_id, shard_key, department_id, role, email, password_hash, full_name, student_id, staff_id, phone, phone_verified, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
        payload.universityId,
        payload.shardKey,
        payload.departmentId,
        payload.role,
        payload.email,
        payload.passwordHash,
        payload.fullName,
        payload.studentId,
        payload.staffId,
        payload.phone,
      );
      userId = Number(inserted.lastInsertRowid);
    }
    run("DELETE FROM sms_auth_requests WHERE id = ?", request.id);
    const user = one(
      `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
              d.name AS department_name, d.code AS department_code
         FROM users u
         JOIN universities un ON un.id = u.university_id
         LEFT JOIN departments d ON d.id = u.department_id
        WHERE u.id = ?`,
      userId,
    );
    const tokens = setAuthCookies(res, user, deviceId);
    audit({
      universityId: payload.universityId,
      actorId: userId,
      actorName: payload.fullName,
      action: "auth.account_created",
      entityType: "user",
      entityId: userId,
      details: { role: payload.role, email: payload.email, phone: payload.phone, channel: "sms" },
      ip: clientIp(req),
    });
    notify({
      universityId: payload.universityId,
      userId,
      type: "success",
      title: "Welcome to Acadience",
      body:
        payload.role === "student"
          ? autoEnrolledCourses.length
            ? `Your phone is verified. You were automatically enrolled in ${autoEnrolledCourses.join(", ")} from your lecturer's class list.`
            : "Your phone is verified. Join a course with its course code to start tracking attendance."
          : "Your phone is verified. Create your first course to start an attendance session.",
    });
    return res.json({ user: profileResponse(user), ...tokens });
  } catch (error) {
    return smsFailure(res, error);
  }
});

authRouter.post("/auth/device", requireAuth, (req, res) => {
  const deviceId = requestDeviceId(req);
  const label = String(req.body?.label || "This browser").trim().slice(0, 80);
  if (!deviceId) return res.status(400).json({ error: "A device identifier is required." });
  res.json({ ok: true, device: { deviceId, label } });
});


