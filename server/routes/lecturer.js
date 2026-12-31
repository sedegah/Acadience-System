import express from "express";
import crypto from "node:crypto";
import { all, one, run, audit, getPolicies, notify, transaction } from "../db.js";
import { requireAuth, requireRole, clientIp, signReportToken } from "../auth.js";
import { requirePermission } from "../access.js";
import { createQrToken, qrDataUrl } from "../qr.js";
import { broadcast, addStream } from "../events.js";
import { publicOrigin } from "../publicUrl.js";
import { parseRosterFile, importRoster } from "../rosterImport.js";
import { sendSessionStartedEmail, sendSessionEndedEmail } from "../email.js";
import {
  activeSessionForLecturer,
  courseMetrics,
  courseSessions,
  courseStudents,
  getSession,
  lecturerDashboard,
  lecturerCourses,
  recentSessionsForLecturer,
  reportFor,
  sessionRecords,
  sessionStudents,
  todaySchedule,
} from "../services.js";

export const lecturerRouter = express.Router();
lecturerRouter.use((req, res, next) => {
  if (!req.path.startsWith("/lecturer")) return next();
  return requireAuth(req, res, () => requireRole("lecturer", "admin")(req, res, () => requirePermission("lecturer:access")(req, res, next)));
});

function ensureCourse(req, res, explicitCourseId = null) {
  const course = one(
    "SELECT * FROM courses WHERE id = ? AND university_id = ?",
    Number(explicitCourseId ?? req.params.courseId ?? req.params.id),
    req.user.university_id,
  );
  if (!course) {
    res.status(404).json({ error: "Course not found." });
    return null;
  }
  if (req.user.role === "lecturer" && course.lecturer_id !== req.user.id) {
    res.status(403).json({ error: "You are not assigned to this course." });
    return null;
  }
  return course;
}

function ensureSession(req, res) {
  const session = one(
    "SELECT * FROM attendance_sessions WHERE id = ? AND university_id = ?",
    req.params.id,
    req.user.university_id,
  );
  if (!session) {
    res.status(404).json({ error: "Attendance session not found." });
    return null;
  }
  if (req.user.role === "lecturer" && session.lecturer_id !== req.user.id) {
    res.status(403).json({ error: "You do not own this attendance session." });
    return null;
  }
  return session;
}

function sessionPayload(id) {
  const session = getSession(id);
  const records = sessionRecords(id);
  const waiting = sessionStudents(id, session.courseId);
  const policy = getPolicies(session.universityId);
  return {
    session,
    records,
    notCheckedIn: waiting,
    policy: {
      minAttendance: policy.min_attendance,
      minGpsAccuracyM: policy.min_gps_accuracy_m,
      flagUncertainGps: Boolean(policy.flag_uncertain_gps),
      deviceBinding: Boolean(policy.device_binding),
    },
  };
}

lecturerRouter.get("/lecturer/dashboard", (req, res) => {
  const policy = getPolicies(req.user.university_id);
  const data = lecturerDashboard(req.user.id, req.user.university_id, policy.min_attendance);
  res.json({ ...data, policy: { minAttendance: policy.min_attendance } });
});

lecturerRouter.get("/lecturer/courses", (req, res) => {
  const policy = getPolicies(req.user.university_id);
  const courses = lecturerCourses(req.user.id, policy.min_attendance, req.user.university_id).map(
    ({ students, ...course }) => course,
  );
  res.json({ courses });
});

lecturerRouter.post("/lecturer/courses", (req, res) => {
  const { code, name, departmentId, level, schedule, room } = req.body || {};
  const cleanCode = String(code || "").trim().toUpperCase();
  const cleanName = String(name || "").trim();
  if (!/^[A-Z]{2,5}\s?\d{3}$/.test(cleanCode)) {
    return res.status(400).json({ error: "Use a course code like CS 301." });
  }
  if (cleanName.length < 3) return res.status(400).json({ error: "Enter the course name." });
  if (one("SELECT id FROM courses WHERE university_id = ? AND code = ?", req.user.university_id, cleanCode)) {
    return res.status(409).json({ error: "A course with that code already exists." });
  }
  const department = departmentId
    ? one(
        "SELECT id FROM departments WHERE id = ? AND university_id = ?",
        Number(departmentId),
        req.user.university_id,
      )
    : null;
  const result = run(
    `INSERT INTO courses (university_id, department_id, code, name, lecturer_id, level, schedule, room)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    req.user.university_id,
    department?.id || req.user.department_id,
    cleanCode,
    cleanName,
    req.user.id,
    Number(level) || 100,
    String(schedule || "").trim() || null,
    String(room || "").trim() || null,
  );
  const courseId = Number(result.lastInsertRowid);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "course.created",
    entityType: "course",
    entityId: courseId,
    details: { code: cleanCode, name: cleanName },
    ip: clientIp(req),
  });
  res.status(201).json({ course: courseMetrics(courseId, getPolicies(req.user.university_id).min_attendance) });
});

lecturerRouter.get("/lecturer/courses/:courseId", (req, res) => {
  const course = ensureCourse(req, res);
  if (!course) return;
  const policy = getPolicies(req.user.university_id);
  const metrics = courseMetrics(course.id, policy.min_attendance);
  const sessions = courseSessions(course.id);
  res.json({
    course: { ...metrics, students: undefined, recentSessions: undefined, trend: undefined },
    students: metrics.students,
    sessions,
    policy: { minAttendance: policy.min_attendance },
    schedule: todaySchedule([metrics]),
  });
});

function deleteLecturerCourse(req, res) {
  const course = ensureCourse(req, res);
  if (!course) return;
  const confirmCode = String(req.body?.confirmCode ?? req.query?.confirmCode ?? "").trim().toUpperCase();
  if (confirmCode !== String(course.code || "").trim().toUpperCase()) {
    return res.status(400).json({ error: `Type ${course.code} to confirm deleting this course.` });
  }
  const activeSession = one(
    "SELECT id FROM attendance_sessions WHERE course_id = ? AND status IN ('active', 'paused') AND ends_at > ?",
    course.id,
    new Date().toISOString(),
  );
  if (activeSession) {
    return res.status(409).json({ error: "End the active attendance session for this course before deleting it." });
  }
  const summary = transaction(() => {
    const enrolled = Number(one("SELECT COUNT(*) AS count FROM enrollments WHERE course_id = ?", course.id)?.count || 0);
    const sessions = Number(one("SELECT COUNT(*) AS count FROM attendance_sessions WHERE course_id = ?", course.id)?.count || 0);
    run("DELETE FROM attendance_records WHERE session_id IN (SELECT id FROM attendance_sessions WHERE course_id = ?)", course.id);
    run("DELETE FROM attendance_sessions WHERE course_id = ?", course.id);
    run("DELETE FROM enrollments WHERE course_id = ?", course.id);
    run("DELETE FROM courses WHERE id = ?", course.id);
    audit({
      universityId: course.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "course.deleted",
      entityType: "course",
      entityId: course.id,
      details: { code: course.code, name: course.name, enrolled, sessions },
      ip: clientIp(req),
    });
    return { id: course.id, code: course.code, name: course.name, enrolled, sessions };
  });
  res.json({ ok: true, deleted: summary });
}

lecturerRouter.delete("/lecturer/courses/:courseId", deleteLecturerCourse);
lecturerRouter.post("/lecturer/courses/:courseId/delete", deleteLecturerCourse);

lecturerRouter.post("/lecturer/courses/:courseId/archive", (req, res) => {
  const course = one(
    "SELECT * FROM courses WHERE id = ? AND lecturer_id = ? AND university_id = ?",
    Number(req.params.courseId),
    req.user.id,
    req.user.university_id,
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  const nowIso = new Date().toISOString();
  run("UPDATE courses SET archived_at = ? WHERE id = ?", nowIso, course.id);
  run(
    "UPDATE attendance_sessions SET status = 'ended', ended_at = COALESCE(ended_at, ?) WHERE course_id = ? AND status IN ('active','paused')",
    nowIso,
    course.id,
  );
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "course.archived",
    entityType: "course",
    entityId: course.id,
    details: { code: course.code, name: course.name },
    ip: clientIp(req),
  });
  res.json({ ok: true, archivedAt: nowIso });
});

lecturerRouter.post("/lecturer/courses/:courseId/unarchive", (req, res) => {
  const course = one(
    "SELECT * FROM courses WHERE id = ? AND lecturer_id = ? AND university_id = ?",
    Number(req.params.courseId),
    req.user.id,
    req.user.university_id,
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  run("UPDATE courses SET archived_at = NULL WHERE id = ?", course.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "course.unarchived",
    entityType: "course",
    entityId: course.id,
    details: { code: course.code, name: course.name },
    ip: clientIp(req),
  });
  res.json({ ok: true, archivedAt: null });
});

lecturerRouter.post("/lecturer/courses/:courseId/students", (req, res) => {
  const course = ensureCourse(req, res);
  if (!course) return;
  const student = one(
    `SELECT * FROM users WHERE university_id = ? AND role = 'student'
       AND (email = ? COLLATE NOCASE OR student_id = ?)`,
    req.user.university_id,
    String(req.body?.email || "").trim(),
    String(req.body?.studentId || "").trim(),
  );
  if (!student) {
    return res.status(404).json({ error: "No student at this institution matches that email or ID." });
  }
  const exists = one(
    "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
    course.id,
    student.id,
  );
  if (exists) return res.status(409).json({ error: "That student is already enrolled." });
  run("INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)", course.id, student.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "enrollment.created",
    entityType: "course",
    entityId: course.id,
    details: { student: student.full_name, studentId: student.student_id },
    ip: clientIp(req),
  });
  res.status(201).json({
    student: {
      id: student.id,
      fullName: student.full_name,
      studentId: student.student_id,
      email: student.email,
    },
  });
});

function parseCsv(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return [];
  const splitRow = (line) =>
    line
      .split(",")
      .map((cell) => cell.trim().replace(/^"|"$/g, ""));
  const header = splitRow(lines[0]).map((cell) => cell.toLowerCase().replace(/\s+/g, "_"));
  const hasHeader = header.some((cell) => ["student_id", "id", "email", "name", "student"].includes(cell));
  const keys = hasHeader ? header : ["student_id", "name", "email"];
  const rows = hasHeader ? lines.slice(1) : lines;
  return rows.map((line) => {
    const values = splitRow(line);
    return Object.fromEntries(keys.map((key, index) => [key, values[index] || ""]));
  });
}

lecturerRouter.post("/lecturer/courses/:courseId/import", async (req, res) => {
  const course = ensureCourse(req, res);
  if (!course) return;
  const university = one("SELECT * FROM universities WHERE id = ?", req.user.university_id);
  let records = [];
  try {
    if (req.body?.fileBase64) {
      const base64 = String(req.body.fileBase64).replace(/^data:[^;]+;base64,/, "");
      const buffer = Buffer.from(base64, "base64");
      if (buffer.length > 12 * 1024 * 1024) {
        return res.status(413).json({ error: "Upload a document smaller than 12 MB." });
      }
      if (!buffer.length) return res.status(400).json({ error: "The uploaded file is empty." });
      records = await parseRosterFile({ buffer, filename: req.body?.filename || "roster" });
    } else if (Array.isArray(req.body?.students)) {
      records = req.body.students.map((row) => ({
        name: row.name || row.full_name || row.fullName || "",
        email: row.email || row.university_email || null,
        studentId: row.studentId || row.student_id || row.id || null,
      }));
    } else {
      records = parseCsv(req.body?.csv).map((row) => ({
        name: row.name || row.full_name || "",
        email: row.email || row.university_email || null,
        studentId: row.student_id || row.studentid || row.id || null,
      }));
    }
  } catch (error) {
    return res.status(422).json({
      error: `The document could not be read: ${error?.message || String(error)}`,
    });
  }
  if (!records.length) {
    return res.status(400).json({
      error: "No student records were found. Use columns for name, student ID and/or email.",
    });
  }
  if (records.length > 500) {
    return res.status(413).json({ error: "Import up to 500 students at a time." });
  }
  const result = importRoster({
    course,
    university,
    records,
    actor: req.user,
    ip: clientIp(req),
  });
  res.json(result);
});

lecturerRouter.get("/lecturer/venues", (req, res) => {
  const venues = all(
    "SELECT * FROM venues WHERE university_id = ? ORDER BY name",
    req.user.university_id,
  ).map((venue) => ({
    id: venue.id,
    name: venue.name,
    building: venue.building,
    latitude: venue.latitude,
    longitude: venue.longitude,
    defaultRadius: venue.default_radius,
  }));
  res.json({ venues });
});

lecturerRouter.get("/lecturer/sessions", (req, res) => {
  const courseId = req.query.courseId ? Number(req.query.courseId) : null;
  let rows;
  if (courseId) {
    const course = ensureCourse(req, res, courseId);
    if (!course) return;
    rows = courseSessions(course.id);
  } else {
    rows = recentSessionsForLecturer(req.user.id, 50);
  }
  res.json({ sessions: rows });
});

lecturerRouter.post("/lecturer/sessions", async (req, res) => {
  try {
  const course = one(
    "SELECT * FROM courses WHERE id = ? AND lecturer_id = ? AND university_id = ?",
    Number(req.body?.courseId),
    req.user.id,
    req.user.university_id,
  );
  if (!course) return res.status(404).json({ error: "Choose one of your courses." });
  if (course.archived_at) {
    return res.status(400).json({ error: "This course is archived. Restore it before starting a new session." });
  }
  const venue = req.body?.venueId
    ? one(
        "SELECT * FROM venues WHERE id = ? AND university_id = ?",
        Number(req.body.venueId),
        req.user.university_id,
      )
    : null;
  const rawLat = venue ? venue.latitude : req.body?.latitude;
  const rawLng = venue ? venue.longitude : req.body?.longitude;
  const latitude = rawLat === null || rawLat === undefined || rawLat === "" || typeof rawLat === "boolean" ? NaN : Number(rawLat);
  const longitude = rawLng === null || rawLng === undefined || rawLng === "" || typeof rawLng === "boolean" ? NaN : Number(rawLng);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return res.status(400).json({ error: "Capture your current location before starting the session." });
  }
  const nowIso = new Date().toISOString();
  // Auto-close naturally expired sessions so unique active-session indexes never deadlock.
  run(
    "UPDATE attendance_sessions SET status = 'ended', ended_at = COALESCE(ended_at, ends_at) WHERE (course_id = ? OR lecturer_id = ?) AND status = 'active' AND ends_at <= ?",
    course.id,
    req.user.id,
    nowIso,
  );
  const activeForCourse = one(
    "SELECT id FROM attendance_sessions WHERE course_id = ? AND status = 'active' AND ends_at > ? LIMIT 1",
    course.id,
    nowIso,
  );
  if (activeForCourse) {
    return res.json({ session: { id: activeForCourse.id }, reused: true });
  }
  const activeForLecturer = one(
    "SELECT s.id, c.code FROM attendance_sessions s JOIN courses c ON c.id = s.course_id WHERE s.lecturer_id = ? AND s.status = 'active' AND s.ends_at > ? LIMIT 1",
    req.user.id,
    nowIso,
  );
  if (activeForLecturer) {
    return res.status(409).json({
      error: `You already have a live session for ${activeForLecturer.code}. End it before starting another.`,
      code: "SESSION_ALREADY_ACTIVE",
    });
  }
  const policy = getPolicies(req.user.university_id);
  const radius = Math.min(300, Math.max(15, Number(req.body?.radiusM) || venue?.default_radius || policy.default_radius_m || 250));
  const duration = Math.min(180, Math.max(5, Number(req.body?.durationMin) || 60));
  const rawLate = req.body?.lateAfterMin;
  const lateAfter = Math.min(60, Math.max(0, rawLate === undefined || rawLate === null || rawLate === "" ? 10 : Number(rawLate)));
  const refresh = Math.min(3600, Math.max(60, Number(req.body?.qrRefreshSeconds) || policy.qr_refresh_seconds || 600));
  const startsAt = new Date();
  const endsAt = new Date(startsAt.getTime() + duration * 60_000);
  const id = crypto.randomUUID();
  const secret = crypto.randomBytes(32).toString("hex");
  try {
    run(
      `INSERT INTO attendance_sessions
        (id, university_id, course_id, lecturer_id, venue_id, latitude, longitude, radius_m,
         starts_at, ends_at, late_after_min, qr_refresh_seconds, status, secret)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      id,
      req.user.university_id,
      course.id,
      req.user.id,
      venue?.id || null,
      latitude,
      longitude,
      radius,
      startsAt.toISOString(),
      endsAt.toISOString(),
      lateAfter,
      refresh,
      secret,
    );
  } catch (insertError) {
    const raced = one(
      "SELECT id FROM attendance_sessions WHERE course_id = ? AND status = 'active' AND ends_at > ? LIMIT 1",
      course.id,
      new Date().toISOString(),
    );
    if (raced) {
      if (String(insertError?.message || "").includes("UNIQUE")) {
        return res.json({ session: { id: raced.id }, reused: true });
      }
    }
    throw insertError;
  }
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "session.started",
    entityType: "attendance_session",
    entityId: id,
    details: { course: course.code, venue: venue?.name || "Lecturer location", latitude, longitude, radius, duration, refresh },
    ip: clientIp(req),
  });
  if (policy.notify_session_events) {
    try {
      const students = all("SELECT student_id FROM enrollments WHERE course_id = ?", course.id);
      for (const student of students) {
        notify({
          universityId: req.user.university_id,
          userId: student.student_id,
          type: "info",
          title: "Attendance session started",
          body: `${course.code} · ${course.name} is live. You have ${duration} minutes to check in.`,
          entityType: "session",
          entityId: id,
        });
      }
    } catch (notificationError) {
      console.error("Session notification failed", notificationError?.message || notificationError);
    }
  }
  sendSessionStartedEmail({
    lecturer: { email: req.user.email, fullName: req.user.full_name },
    course,
    session: {
      startsAt,
      endsAt,
      venueName: venue?.name || "Lecturer location",
      radiusM: radius,
    },
  }).catch((emailError) => {
    console.error("Session start email failed", emailError?.message || emailError);
  });
  res.status(201).json({ session: { id }, policy: { minAttendance: policy.min_attendance } });
  } catch (sessionError) {
    console.error("Session start failed", sessionError?.message || sessionError);
    return res.status(500).json({ error: "Session could not be started. Please try again." });
  }
});

lecturerRouter.get("/lecturer/sessions/:id", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  res.json(sessionPayload(owned.id));
});

lecturerRouter.get("/lecturer/sessions/:id/qr", async (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  if (owned.status !== "active") {
    return res.status(409).json({ error: "This session is not active.", code: "SESSION_NOT_ACTIVE" });
  }
  if (new Date(owned.ends_at).getTime() < Date.now()) {
    return res.status(410).json({ error: "This session has ended.", code: "SESSION_ENDED" });
  }
  const qr = createQrToken(owned);
  const origin = publicOrigin(req);
  const checkinUrl = `${origin}/web-checkin?token=${encodeURIComponent(qr.token)}`;
  const image = await qrDataUrl(checkinUrl);
  res.json({
    token: qr.token,
    checkinUrl,
    image,
    issuedAt: new Date(qr.issuedAt).toISOString(),
    expiresAt: new Date(qr.expiresAt).toISOString(),
    refreshSeconds: qr.refreshSeconds,
    sessionId: owned.id,
  });
});

lecturerRouter.get("/lecturer/sessions/:id/report-link", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  const token = signReportToken(owned.id);
  const origin = publicOrigin(req);
  res.json({
    url: `${origin}/attendance-report?session=${encodeURIComponent(owned.id)}&token=${encodeURIComponent(token)}`,
    expiresInDays: 30,
  });
});

lecturerRouter.post("/lecturer/sessions/:id/status", async (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  const action = req.body?.action;
  if (!["pause", "resume", "end"].includes(action)) {
    return res.status(400).json({ error: "Choose pause, resume, or end." });
  }
  if (action === "resume" && new Date(owned.ends_at).getTime() < Date.now()) {
    return res.status(409).json({ error: "The scheduled end time has already passed. Start a new session." });
  }
  const status = action === "pause" ? "paused" : action === "resume" ? "active" : "ended";
  run(
    "UPDATE attendance_sessions SET status = ?, ended_at = ? WHERE id = ?",
    status,
    action === "end" ? new Date().toISOString() : null,
    owned.id,
  );
  const session = getSession(owned.id);
  broadcast(owned.id, "session.status", { session });
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: `session.${action === "end" ? "ended" : action === "pause" ? "paused" : "resumed"}`,
    entityType: "attendance_session",
    entityId: owned.id,
    details: { course: session.courseCode },
    ip: clientIp(req),
  });
  if (action === "end") {
    const course = one("SELECT * FROM courses WHERE id = ?", owned.course_id);
    const token = signReportToken(owned.id);
    const origin = publicOrigin(req);
    const pdfUrl = `${origin}/attendance-report?session=${encodeURIComponent(owned.id)}&token=${encodeURIComponent(token)}`;
    sendSessionEndedEmail({
      lecturer: { email: req.user.email, fullName: req.user.full_name },
      course,
      session,
      pdfUrl,
    }).catch((emailError) => {
      console.error("Session end email failed", emailError?.message || emailError);
    });
  }
  res.json({ session });
});

lecturerRouter.post("/lecturer/sessions/:id/finalize", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  const course = one("SELECT * FROM courses WHERE id = ?", owned.course_id);
  const enrolled = all(
    "SELECT student_id FROM enrollments WHERE course_id = ?",
    owned.course_id,
  );
  let added = 0;
  for (const student of enrolled) {
    const accepted = one(
      "SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late','flagged')",
      owned.id,
      student.student_id,
    );
    const absent = one(
      "SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ? AND status = 'absent'",
      owned.id,
      student.student_id,
    );
    if (!accepted && !absent) {
      run(
        `INSERT INTO attendance_records
          (session_id, student_id, university_id, status, verification, reason, integrity_score, reviewed_by, reviewed_at, review_note)
         VALUES (?, ?, ?, 'absent', 'rejected', 'No verified check-in before the session closed', 0, ?, ?, 'Finalised by lecturer')`,
        owned.id,
        student.student_id,
        req.user.university_id,
        req.user.id,
        new Date().toISOString(),
      );
      added += 1;
    }
  }
  run(
    "UPDATE attendance_sessions SET status = 'ended', ended_at = COALESCE(ended_at, ?) WHERE id = ?",
    new Date().toISOString(),
    owned.id,
  );
  const session = getSession(owned.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "session.finalised",
    entityType: "attendance_session",
    entityId: owned.id,
    details: { course: course?.code, absencesAdded: added },
    ip: clientIp(req),
  });
  for (const student of enrolled) {
    const record = one(
      "SELECT status FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late','flagged','absent') ORDER BY id DESC LIMIT 1",
      owned.id,
      student.student_id,
    );
    if (record?.status === "absent") {
      notify({
        universityId: req.user.university_id,
        userId: student.student_id,
        type: "warning",
        title: "Marked absent",
        body: `${course?.code} · ${course?.name}: no verified check-in was recorded. Contact your lecturer if this is incorrect.`,
        entityType: "session",
        entityId: owned.id,
      });
    }
  }
  broadcast(owned.id, "session.finalised", { session });
  res.json({ session, absencesAdded: added });
});

lecturerRouter.post("/lecturer/sessions/:id/records/:recordId/review", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  const record = one(
    `SELECT r.*, u.full_name FROM attendance_records r JOIN users u ON u.id = r.student_id
      WHERE r.id = ? AND r.session_id = ?`,
    Number(req.params.recordId),
    owned.id,
  );
  if (!record) return res.status(404).json({ error: "Attendance attempt not found." });
  const action = req.body?.action;
  if (!["approve", "flag", "absent", "reject"].includes(action)) {
    return res.status(400).json({ error: "Choose approve, flag, absent, or reject." });
  }
  if (action === "approve") {
    const conflict = one(
      "SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late','flagged') AND id <> ?",
      owned.id,
      record.student_id,
      record.id,
    );
    if (conflict) return res.status(409).json({ error: "This student already has an accepted attendance record." });
    const late =
      record.checked_in_at &&
      new Date(record.checked_in_at).getTime() >
        new Date(owned.starts_at).getTime() + owned.late_after_min * 60_000;
    run(
      "UPDATE attendance_records SET status = ?, verification = 'verified', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
      late ? "late" : "present",
      req.user.id,
      new Date().toISOString(),
      String(req.body?.note || "Approved after review").slice(0, 300),
      record.id,
    );
  } else if (action === "flag") {
    const conflict = one(
      "SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late','flagged') AND id <> ?",
      owned.id,
      record.student_id,
      record.id,
    );
    if (conflict) return res.status(409).json({ error: "This student already has an accepted attendance record." });
    run(
      "UPDATE attendance_records SET status = 'flagged', verification = 'flagged', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
      req.user.id,
      new Date().toISOString(),
      String(req.body?.note || "Flagged for review").slice(0, 300),
      record.id,
    );
  } else {
    const nextStatus = action === "reject" ? "rejected" : "absent";
    run(
      "UPDATE attendance_records SET status = ?, verification = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
      nextStatus,
      req.user.id,
      new Date().toISOString(),
      String(req.body?.note || (action === "reject" ? "Rejected after review" : "Marked absent after review")).slice(0, 300),
      record.id,
    );
  }
  const updated = sessionRecords(owned.id).find((item) => item.id === record.id);
  broadcast(owned.id, "attendance.reviewed", { record: updated, session: getSession(owned.id) });
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: `attendance.${action}`,
    entityType: "attendance_record",
    entityId: record.id,
    details: { student: record.full_name, session: owned.id, action },
    ip: clientIp(req),
  });
  notify({
    universityId: req.user.university_id,
    userId: record.student_id,
    type: action === "approve" ? "success" : action === "absent" ? "warning" : "info",
    title:
      action === "approve"
        ? "Attendance approved"
        : action === "absent"
          ? "Attendance marked absent"
          : "Attendance under review",
    body: `Your lecturer reviewed your ${courseCode(owned.course_id)} attendance.`,
    entityType: "session",
    entityId: owned.id,
  });
  res.json({ record: updated, session: getSession(owned.id) });
});

lecturerRouter.post("/lecturer/sessions/:id/approve-indoor-gps", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  const flaggedRows = all(
    `SELECT r.*, u.full_name
       FROM attendance_records r
       JOIN users u ON u.id = r.student_id
      WHERE r.session_id = ? AND r.status = 'flagged'`,
    owned.id,
  );

  const nowIso = new Date().toISOString();
  const lateThresholdMs = new Date(owned.starts_at).getTime() + owned.late_after_min * 60_000;
  let approvedCount = 0;

  for (const record of flaggedRows) {
    const conflict = one(
      "SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late') AND id <> ?",
      owned.id,
      record.student_id,
      record.id,
    );
    if (conflict) continue;

    const isLate =
      record.checked_in_at && new Date(record.checked_in_at).getTime() > lateThresholdMs;
    run(
      "UPDATE attendance_records SET status = ?, verification = 'verified', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
      isLate ? "late" : "present",
      req.user.id,
      nowIso,
      "Batch approved indoor GPS check-in",
      record.id,
    );
    approvedCount += 1;

    notify({
      universityId: req.user.university_id,
      userId: record.student_id,
      type: "success",
      title: "Attendance approved",
      body: `Your flagged indoor GPS check-in for ${courseCode(owned.course_id)} was approved.`,
      entityType: "session",
      entityId: owned.id,
    });
  }

  const session = getSession(owned.id);
  if (approvedCount > 0) {
    broadcast(owned.id, "attendance.reviewed", { batchApproved: approvedCount, session });
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "attendance.batch_approve_indoor_gps",
      entityType: "attendance_session",
      entityId: owned.id,
      details: { session: owned.id, approvedCount },
      ip: clientIp(req),
    });
  }

  res.json({ approvedCount, session });
});

function courseCode(courseId) {
  return one("SELECT code FROM courses WHERE id = ?", courseId)?.code || "course";
}

lecturerRouter.get("/lecturer/sessions/:id/stream", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  addStream(owned.id, res);
});

lecturerRouter.post("/lecturer/sessions/:id/delete", (req, res) => {
  const owned = ensureSession(req, res);
  if (!owned) return;
  const code = courseCode(owned.course_id);
  const records = Number(one("SELECT COUNT(*) AS count FROM attendance_records WHERE session_id = ?", owned.id).count || 0);
  run("DELETE FROM attendance_records WHERE session_id = ?", owned.id);
  run("DELETE FROM notifications WHERE entity_type = 'session' AND entity_id = ?", owned.id);
  run("DELETE FROM attendance_sessions WHERE id = ? AND university_id = ?", owned.id, req.user.university_id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "session.deleted",
    entityType: "attendance_session",
    entityId: owned.id,
    details: { course: code, records },
    ip: clientIp(req),
  });
  res.json({ ok: true, recordsDeleted: records });
});

lecturerRouter.get("/lecturer/reports", (req, res) => {
  const policy = getPolicies(req.user.university_id);
  const data = reportFor({
    universityId: req.user.university_id,
    lecturerId: req.user.role === "lecturer" ? req.user.id : null,
    minAttendance: policy.min_attendance,
  });
  res.json({ ...data, policy: { minAttendance: policy.min_attendance } });
});


