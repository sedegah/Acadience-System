import express from "express";
import { all, one, run, audit, getPolicies, notify } from "../db.js";
import { requireAuth, requireRole, clientIp, publicUser } from "../auth.js";
import { requirePermission } from "../access.js";
import { haversineMeters, classifyLocation } from "../geo.js";
import { normalizeDeviceId, readDeviceCookie, rememberDevice, resolveStudentDevice } from "../devices.js";
import { parseQrToken, verifyQrToken } from "../qr.js";
import { broadcast } from "../events.js";
import {
  getSession,
  getSessionRow,
  percent,
  sessionRecords,
  sessionSummary,
  studentCourseMetrics,
  studentCourses,
  studentLiveSessions,
} from "../services.js";

export const studentRouter = express.Router();

studentRouter.use((req, res, next) => {
  if (!req.path.startsWith("/student")) return next();
  return requireAuth(req, res, () => requireRole("student")(req, res, () => requirePermission("student:access")(req, res, next)));
});

function acceptedRecord(sessionId, studentId) {
  return one(
    "SELECT * FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late','flagged')",
    sessionId,
    studentId,
  );
}

function studentHistory(studentId, universityId, courseId = null) {
  const rows = all(
    `SELECT s.id AS session_id, s.starts_at, s.ends_at, s.status AS session_status, s.radius_m,
            c.id AS course_id, c.code AS course_code, c.name AS course_name, c.color,
            v.name AS venue_name,
            r.id AS record_id, r.status AS record_status, r.verification, r.checked_in_at,
            r.distance_m, r.accuracy_m, r.reason, r.integrity_score
       FROM enrollments e
       JOIN courses c ON c.id = e.course_id
       JOIN attendance_sessions s ON s.course_id = c.id
       LEFT JOIN venues v ON v.id = s.venue_id
       LEFT JOIN attendance_records r ON r.id = (
          SELECT ar.id FROM attendance_records ar
           WHERE ar.session_id = s.id AND ar.student_id = ?
           ORDER BY CASE ar.status
             WHEN 'present' THEN 1 WHEN 'late' THEN 2 WHEN 'flagged' THEN 3
             WHEN 'absent' THEN 4 ELSE 5 END, ar.checked_in_at DESC LIMIT 1
       )
      WHERE e.student_id = ? AND c.university_id = ?
        ${courseId ? "AND c.id = ?" : ""}
      ORDER BY s.starts_at DESC`,
    ...(courseId
      ? [studentId, studentId, universityId, Number(courseId)]
      : [studentId, studentId, universityId]),
  );
  return rows.map((row) => {
    const now = Date.now();
    const live = row.session_status === "active" && new Date(row.ends_at).getTime() > now;
    let status = "missed";
    if (row.record_status === "present") status = "present";
    else if (row.record_status === "late") status = "late";
    else if (row.record_status === "flagged") status = "flagged";
    else if (row.record_status === "absent") status = "absent";
    else if (row.record_status === "rejected") status = "rejected";
    else if (live) status = "open";
    return {
      id: row.record_id ? `r-${row.record_id}` : `s-${row.session_id}`,
      sessionId: row.session_id,
      courseId: row.course_id,
      courseCode: row.course_code,
      courseName: row.course_name,
      color: row.color,
      venueName: row.venue_name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      sessionStatus: live ? "live" : row.session_status,
      status,
      verification: row.verification,
      checkedInAt: row.checked_in_at,
      distanceM: row.distance_m == null ? null : Math.round(row.distance_m),
      accuracyM: row.accuracy_m == null ? null : Math.round(row.accuracy_m),
      reason: row.reason,
      integrityScore: row.integrity_score,
      canCheckIn: live && !["present", "late", "flagged"].includes(status),
    };
  });
}

studentRouter.get("/student/home", (req, res) => {
  const policy = getPolicies(req.user.university_id);
  const courses = studentCourses(req.user.id, req.user.university_id, policy.min_attendance);
  const live = studentLiveSessions(req.user.id, req.user.university_id);
  const history = studentHistory(req.user.id, req.user.university_id).slice(0, 6);
  const notifications = all(
    "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 4",
    req.user.id,
  ).map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    entityType: row.entity_type,
    entityId: row.entity_id,
    read: Boolean(row.read_at),
    createdAt: row.created_at,
  }));
  const totalAttended = courses.reduce((sum, course) => sum + course.attended, 0);
  const totalSessions = courses.reduce((sum, course) => sum + course.sessions, 0);
  const unread = one(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL",
    req.user.id,
  ).count;
  res.json({
    stats: {
      overallRate: percent(totalAttended, totalSessions),
      attended: totalAttended,
      sessions: totalSessions,
      courses: courses.length,
      unreadAlerts: Number(unread || 0),
    },
    courses,
    liveSessions: live,
    history,
    alerts: notifications,
    policy: { minAttendance: policy.min_attendance },
  });
});

studentRouter.get("/student/courses", (req, res) => {
  const policy = getPolicies(req.user.university_id);
  const courses = studentCourses(req.user.id, req.user.university_id, policy.min_attendance).map(
    ({ students, ...course }) => course,
  );
  res.json({ courses, policy: { minAttendance: policy.min_attendance } });
});

studentRouter.post("/student/courses/join", (req, res) => {
  const code = String(req.body?.code || "").trim().toUpperCase();
  if (!code) return res.status(400).json({ error: "Enter the course code." });
  const course = one(
    "SELECT * FROM courses WHERE university_id = ? AND code = ? COLLATE NOCASE",
    req.user.university_id,
    code,
  );
  if (!course) return res.status(404).json({ error: "No course with that code was found at your institution." });
  if (course.archived_at) return res.status(400).json({ error: "This course has been archived and is no longer accepting enrolments." });
  if (one("SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?", course.id, req.user.id)) {
    return res.status(409).json({ error: "You are already enrolled in this course." });
  }
  run("INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)", course.id, req.user.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "enrollment.joined",
    entityType: "course",
    entityId: course.id,
    details: { code: course.code },
    ip: clientIp(req),
  });
  notify({
    universityId: req.user.university_id,
    userId: req.user.id,
    type: "success",
    title: `Joined ${course.code}`,
    body: `You are now enrolled in ${course.name}. Your attendance will appear here after each session.`,
    entityType: "course",
    entityId: course.id,
  });
  const policy = getPolicies(req.user.university_id);
  res.status(201).json({ course: studentCourseMetrics(req.user.id, course.id, policy.min_attendance) });
});

function leaveStudentCourse(req, res) {
  const courseId = Number(req.params.courseId);
  const course = one(
    "SELECT * FROM courses WHERE id = ? AND university_id = ?",
    courseId,
    req.user.university_id,
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  const existing = one(
    "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
    course.id,
    req.user.id,
  );
  if (!existing) return res.status(404).json({ error: "You are not enrolled in this course." });
  run("DELETE FROM enrollments WHERE course_id = ? AND student_id = ?", course.id, req.user.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "enrollment.left",
    entityType: "course",
    entityId: course.id,
    details: { code: course.code, name: course.name },
    ip: clientIp(req),
  });
  res.json({ ok: true, courseId: course.id, code: course.code });
}
studentRouter.delete("/student/courses/:courseId", leaveStudentCourse);
studentRouter.post("/student/courses/:courseId/leave", leaveStudentCourse);

studentRouter.get("/student/history", (req, res) => {
  const courseId = req.query.courseId ? Number(req.query.courseId) : null;
  const history = studentHistory(req.user.id, req.user.university_id, courseId);
  const policy = getPolicies(req.user.university_id);
  const courses = studentCourses(req.user.id, req.user.university_id, policy.min_attendance);
  const counts = {
    present: history.filter((row) => row.status === "present").length,
    late: history.filter((row) => row.status === "late").length,
    flagged: history.filter((row) => row.status === "flagged").length,
    absent: history.filter((row) => row.status === "absent" || row.status === "missed").length,
    rejected: history.filter((row) => row.status === "rejected").length,
  };
  res.json({ history, courses, counts, policy: { minAttendance: policy.min_attendance } });
});

studentRouter.get("/student/alerts", (req, res) => {
  const alerts = all(
    "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
    req.user.id,
  ).map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    entityType: row.entity_type,
    entityId: row.entity_id,
    read: Boolean(row.read_at),
    createdAt: row.created_at,
  }));
  res.json({
    alerts,
    unread: alerts.filter((alert) => !alert.read).length,
  });
});

studentRouter.post("/student/alerts/read", (req, res) => {
  if (Array.isArray(req.body?.ids)) {
    const ids = req.body.ids.map(Number).filter((id) => Number.isInteger(id) && id > 0);
    if (!ids.length) return res.json({ ok: true });
    const placeholders = ids.map(() => "?").join(",");
    run(
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND id IN (${placeholders}) AND read_at IS NULL`,
      new Date().toISOString(),
      req.user.id,
      ...ids,
    );
  } else {
    run(
      "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL",
      new Date().toISOString(),
      req.user.id,
    );
  }
  res.json({ ok: true });
});

studentRouter.get("/student/profile", (req, res) => {
  const policy = getPolicies(req.user.university_id);
  const courses = studentCourses(req.user.id, req.user.university_id, policy.min_attendance);
  const devices = all(
    "SELECT device_id, label, created_at, last_seen_at FROM devices WHERE user_id = ? ORDER BY created_at DESC",
    req.user.id,
  ).map((row) => ({
    deviceId: row.device_id,
    label: row.label,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  }));
  const totalAttended = courses.reduce((sum, course) => sum + course.attended, 0);
  const totalSessions = courses.reduce((sum, course) => sum + course.sessions, 0);
  res.json({
    profile: {
      ...publicUser(req.user),
      selfieVerification: Boolean(req.user.selfie_verification),
    },
    devices,
    stats: {
      courses: courses.length,
      overallRate: percent(totalAttended, totalSessions),
      attended: totalAttended,
      sessions: totalSessions,
    },
    policy: {
      deviceBinding: Boolean(policy.device_binding),
      selfieVerification: Boolean(policy.selfie_verification),
      minAttendance: policy.min_attendance,
    },
  });
});

studentRouter.patch("/student/profile", (req, res) => {
  if (typeof req.body?.selfieVerification === "boolean") {
    run(
      "UPDATE users SET selfie_verification = ? WHERE id = ?",
      req.body.selfieVerification ? 1 : 0,
      req.user.id,
    );
  }
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "profile.updated",
    entityType: "user",
    entityId: req.user.id,
    details: { selfieVerification: req.body?.selfieVerification },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});

function findSessionForToken(token) {
  const parsed = parseQrToken(token);
  if (!parsed) return { error: "This is not a valid Acadience QR code." };
  const session = getSessionRow(parsed.sessionId);
  if (!session) return { error: "This attendance session no longer exists." };
  return { session, parsed };
}

studentRouter.post("/student/check-in/preview", (req, res) => {
  const token = String(req.body?.token || "").trim();
  if (!token) return res.status(400).json({ error: "Enter or scan an attendance code." });
  const found = findSessionForToken(token);
  if (found.error) return res.status(400).json({ error: found.error, code: "INVALID_TOKEN" });
  const { session } = found;
  if (session.university_id !== req.user.university_id) {
    return res.status(403).json({ error: "This attendance session belongs to another institution.", code: "TENANT_MISMATCH" });
  }
  const tokenCheck = verifyQrToken(token, session);
  const summary = sessionSummary(session);
  const existing = acceptedRecord(session.id, req.user.id);
  const policy = getPolicies(req.user.university_id);
  const allowDemo = (globalThis.__ACADIENCE_ENV?.ACADIENCE_DEMO_LOCATIONS || process.env.ACADIENCE_DEMO_LOCATIONS) === "1";
  const demoLocations = allowDemo
    ? {
        inside: {
          latitude: Number((session.latitude + 0.00007).toFixed(6)),
          longitude: Number((session.longitude + 0.00003).toFixed(6)),
          accuracy: 7,
        },
        weak: {
          latitude: Number((session.latitude + 0.00008).toFixed(6)),
          longitude: Number((session.longitude + 0.00004).toFixed(6)),
          accuracy: Math.max(38, policy.min_gps_accuracy_m + 12),
        },
        outside: {
          latitude: Number((session.latitude + 0.0011).toFixed(6)),
          longitude: Number((session.longitude + 0.0013).toFixed(6)),
          accuracy: 8,
        },
      }
    : undefined;
  res.json({
    tokenValid: tokenCheck.ok,
    tokenError: tokenCheck.ok ? null : tokenCheck.message,
    session: summary,
    course: {
      id: summary.courseId,
      code: summary.courseCode,
      name: summary.courseName,
    },
    alreadyCheckedIn: existing
      ? {
          status: existing.status,
          checkedInAt: existing.checked_in_at,
          integrityScore: existing.integrity_score,
        }
      : null,
    policy: {
      minGpsAccuracyM: policy.min_gps_accuracy_m,
      deviceBinding: Boolean(policy.device_binding),
      flagUncertainGps: Boolean(policy.flag_uncertain_gps),
    },
    ...(demoLocations ? { demoLocations } : {}),
  });
});

function validCoordinate(value, maxAbs) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || Math.abs(num) > maxAbs) return null;
  return num;
}

studentRouter.post("/student/check-in", (req, res) => {
  const token = String(req.body?.token || "").trim();
  const latitude = validCoordinate(req.body?.latitude, 90);
  const longitude = validCoordinate(req.body?.longitude, 180);
  const rawAccuracy = req.body?.accuracy == null || req.body?.accuracy === "" ? null : Number(req.body.accuracy);
  const accuracy = rawAccuracy != null && Number.isFinite(rawAccuracy) && rawAccuracy >= 0 ? rawAccuracy : null;
  const cookieDevice = readDeviceCookie(req);
  const suppliedDevice = normalizeDeviceId(req.body?.deviceId);
  const deviceId = cookieDevice || suppliedDevice;
  const deviceLabel = String(req.body?.deviceLabel || "Browser").trim().slice(0, 80);
  if (!token) return res.status(400).json({ error: "An attendance token is required.", code: "NO_TOKEN" });
  if (!deviceId) return res.status(400).json({ error: "Device identification is required.", code: "DEVICE_REQUIRED" });
  if (!cookieDevice) rememberDevice(res, deviceId, req.protocol === "https" || req.headers["x-forwarded-proto"] === "https");
  if (latitude == null || longitude == null) return res.status(400).json({ error: "A valid device location is required.", code: "LOCATION_REQUIRED" });
  const parsed = parseQrToken(token);
  const session = parsed ? getSessionRow(parsed.sessionId) : null;
  if (!session) return res.status(400).json({ error: "This attendance session no longer exists.", code: "INVALID_TOKEN" });
  if (session.university_id !== req.user.university_id) {
    return res.status(403).json({ error: "This attendance session belongs to another institution.", code: "TENANT_MISMATCH" });
  }
  const tokenCheck = verifyQrToken(token, session);
  if (!tokenCheck.ok) return res.status(400).json({ error: tokenCheck.message, code: tokenCheck.code });
  if (session.status !== "active" || new Date(session.ends_at).getTime() < Date.now()) {
    return res.status(409).json({ error: "This attendance session has closed.", code: "SESSION_CLOSED" });
  }
  const enrolled = one(
    "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
    session.course_id,
    req.user.id,
  );
  if (!enrolled) {
    return res.status(403).json({ error: "You are not enrolled in this course.", code: "NOT_ENROLLED" });
  }
  const policy = getPolicies(req.user.university_id);
  const deviceCheck = resolveStudentDevice({
    userId: req.user.id,
    deviceId,
    label: deviceLabel,
    deviceBinding: Boolean(policy.device_binding),
  });
  if (!deviceCheck.ok) {
    return res.status(403).json({ error: deviceCheck.message, code: deviceCheck.code });
  }
  const already = acceptedRecord(session.id, req.user.id);
  if (already) return res.json({ result: "duplicate", code: "ALREADY_CHECKED_IN", message: "You are already checked in for this session.", record: already, session: sessionSummary(session) });
  const deviceUsed = one(
    "SELECT id FROM attendance_records WHERE session_id = ? AND device_id = ? AND status IN ('present','late','flagged') LIMIT 1",
    session.id,
    deviceId,
  );
  if (deviceUsed) return res.status(409).json({ error: "This device has already checked in to this session. Each device can record one attendance scan per session.", code: "DEVICE_ALREADY_CHECKED_IN" });
  const distance = haversineMeters({ latitude: session.latitude, longitude: session.longitude }, { latitude, longitude });
  const location = classifyLocation({ distance, radius: session.radius_m, accuracy, minAccuracy: policy.min_gps_accuracy_m, flagUncertain: Boolean(policy.flag_uncertain_gps) });
  if (location.status === "rejected" || location.outside) {
    return res.status(200).json({
      result: "rejected",
      code: location.outside ? "OUTSIDE_GEOFENCE" : "LOCATION_UNVERIFIED",
      message: location.outside ? `You are outside the ${session.radius_m} m geofence for this session.` : location.reason,
      session: sessionSummary(session),
    });
  }
  const late = Date.now() > new Date(session.starts_at).getTime() + Number(session.late_after_min) * 60_000;
  const flagged = location.status === "flagged";
  const status = flagged ? "flagged" : late ? "late" : "present";
  const verification = flagged ? "flagged" : "verified";
  const reason = flagged
    ? `In-app camera check-in · ${location.reason}`
    : "In-app camera check-in · verified inside geofence";
  const integrity = flagged
    ? Math.max(35, 70 - Math.round(distance / 10))
    : Math.max(50, 100 - Math.round(distance / 10));
  let result;
  try {
    result = run(
      `INSERT INTO attendance_records
        (session_id, student_id, university_id, status, verification, latitude, longitude, accuracy_m, distance_m, reason, integrity_score, device_id, device_label, qr_step, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      session.id,
      req.user.id,
      req.user.university_id,
      status,
      verification,
      latitude,
      longitude,
      accuracy,
      distance,
      reason,
      integrity,
      deviceId,
      deviceLabel,
      parsed.step,
      clientIp(req),
      String(req.headers["user-agent"] || "").slice(0, 300),
    );
  } catch (error) {
    const msg = String(error?.message || "");
    if (msg.includes("UNIQUE")) {
      const existingNow = acceptedRecord(session.id, req.user.id);
      if (existingNow) {
        return res.json({ result: "duplicate", code: "ALREADY_CHECKED_IN", message: "You are already checked in for this session.", record: existingNow, session: getSession(session.id) });
      }
      return res.status(409).json({ error: "This device has already checked in to this session.", code: "DEVICE_ALREADY_CHECKED_IN" });
    }
    throw error;
  }
  const recordId = Number(result.lastInsertRowid);
  const freshSession = getSession(session.id);
  try {
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: flagged ? "attendance.flagged" : "attendance.checked_in",
      entityType: "attendance_record",
      entityId: recordId,
      details: { session: session.id, status, distance, accuracy },
      ip: clientIp(req),
    });
    notify({
      universityId: req.user.university_id,
      userId: req.user.id,
      type: flagged ? "info" : "success",
      title: flagged ? "Attendance flagged for review" : "Attendance recorded",
      body: flagged
        ? `${freshSession?.courseCode || "Session"}: your check-in was recorded and flagged for lecturer review due to GPS accuracy.`
        : `${freshSession?.courseCode || "Session"}: your attendance was verified as ${status}.`,
      entityType: "attendance_session",
      entityId: session.id,
    });
    broadcast(session.id, "attendance.checked_in", {
      recordId,
      studentName: req.user.full_name,
      status,
      session: freshSession,
    });
  } catch (sideEffectError) {
    console.error("Student check-in side effect failed", sideEffectError?.message || sideEffectError);
  }
  const record = {
    id: recordId,
    status,
    studentName: req.user.full_name,
    studentNumber: req.user.student_id,
    checkedInAt: new Date().toISOString(),
  };
  res.json({
    result: flagged ? "flagged" : "verified",
    code: flagged ? "FLAGGED_FOR_REVIEW" : "CHECKED_IN",
    message: flagged ? "Attendance recorded and flagged for lecturer review." : "Attendance recorded and verified.",
    record,
    session: freshSession,
  });
});


