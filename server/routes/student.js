import express from "express";
import { all, one, run, audit, getPolicies, notify } from "../db.js";
import { requireAuth, requireRole, clientIp, publicUser } from "../auth.js";
import { requirePermission } from "../access.js";
import { haversineMeters, classifyLocation } from "../geo.js";
import { parseQrToken, verifyQrToken, createQrToken } from "../qr.js";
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
      canCheckIn: live,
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
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
  if (ids?.length) {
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
  const tokenCheck = verifyQrToken(token, session);
  const summary = sessionSummary(session);
  const existing = acceptedRecord(session.id, req.user.id);
  const policy = getPolicies(req.user.university_id);
  const demoLocations = {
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
  };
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
    demoLocations,
  });
});

studentRouter.post("/student/check-in", (req, res) => {
  const token = String(req.body?.token || "").trim();
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  const requestedAccuracy = req.body?.accuracy == null ? null : Number(req.body.accuracy);
  const accuracy = Number.isFinite(requestedAccuracy) ? requestedAccuracy : null;
  const deviceId = String(req.body?.deviceId || "").trim().slice(0, 120);
  const deviceLabel = String(req.body?.deviceLabel || "Browser").trim().slice(0, 80);

  if (!token) return res.status(400).json({ error: "An attendance token is required.", code: "NO_TOKEN" });
  const found = findSessionForToken(token);
  if (found.error) return res.status(400).json({ error: found.error, code: "INVALID_TOKEN" });
  const { session } = found;
  const tokenCheck = verifyQrToken(token, session);
  if (!tokenCheck.ok) {
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "attendance.token_rejected",
      entityType: "attendance_session",
      entityId: session.id,
      details: { code: tokenCheck.code },
      ip: clientIp(req),
    });
    return res.status(200).json({
      result: "rejected",
      code: tokenCheck.code,
      message: tokenCheck.message,
      checks: [
        { key: "token", label: "QR token", status: "failed", detail: tokenCheck.message },
        { key: "enrollment", label: "Course enrollment", status: "valid", detail: summaryLabel(session.course_id) },
        { key: "geofence", label: "Inside geofence", status: "pending", detail: "Not evaluated" },
        { key: "accuracy", label: "GPS accuracy", status: "pending", detail: "Not evaluated" },
      ],
      session: getSession(session.id),
    });
  }

  const summary = getSession(session.id);
  if (session.status === "paused") {
    return res.status(200).json({
      result: "rejected",
      code: "SESSION_PAUSED",
      message: "This attendance session is paused. Wait for your lecturer to resume it.",
      checks: [
        { key: "token", label: "QR token", status: "valid", detail: "Signed and current" },
        { key: "session", label: "Session active", status: "failed", detail: "Paused by lecturer" },
      ],
      session: summary,
    });
  }
  if (session.status !== "active" || new Date(session.ends_at).getTime() < Date.now()) {
    return res.status(200).json({
      result: "rejected",
      code: "SESSION_ENDED",
      message: "This attendance session has closed. Check-in is no longer available.",
      checks: [
        { key: "token", label: "QR token", status: "valid", detail: "Signed and current" },
        { key: "session", label: "Session active", status: "failed", detail: "Session ended" },
      ],
      session: summary,
    });
  }

  const enrolled = one(
    "SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?",
    session.course_id,
    req.user.id,
  );
  if (!enrolled) {
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "attendance.not_enrolled",
      entityType: "attendance_session",
      entityId: session.id,
      details: { courseId: session.course_id },
      ip: clientIp(req),
    });
    return res.status(200).json({
      result: "rejected",
      code: "NOT_ENROLLED",
      message: "You are not enrolled in this course, so this check-in cannot be recorded.",
      checks: [
        { key: "token", label: "QR token", status: "valid", detail: "Signed and current" },
        { key: "enrollment", label: "Course enrollment", status: "failed", detail: "Not enrolled" },
      ],
      session: summary,
    });
  }

  const existing = acceptedRecord(session.id, req.user.id);
  if (existing) {
    return res.status(200).json({
      result: "duplicate",
      code: "ALREADY_CHECKED_IN",
      message: "Your attendance for this session is already recorded. Only one check-in is accepted.",
      record: {
        status: existing.status,
        checkedInAt: existing.checked_in_at,
        integrityScore: existing.integrity_score,
      },
      checks: [
        { key: "token", label: "QR token", status: "valid", detail: "Signed and current" },
        { key: "duplicate", label: "Duplicate check", status: "warning", detail: "Existing attendance record" },
      ],
      session: summary,
    });
  }

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return res.status(400).json({ error: "A valid device location is required to verify attendance.", code: "LOCATION_REQUIRED" });
  }

  const policy = getPolicies(req.user.university_id);
  const distance = haversineMeters(
    { latitude: session.latitude, longitude: session.longitude },
    { latitude, longitude },
  );
  const location = classifyLocation({
    distance,
    radius: session.radius_m,
    accuracy,
    minAccuracy: policy.min_gps_accuracy_m,
    flagUncertain: Boolean(policy.flag_uncertain_gps),
  });

  let device = null;
  let deviceMismatch = false;
  let deviceDetail = "Not bound";
  if (deviceId) {
    device = one("SELECT * FROM devices WHERE user_id = ? AND device_id = ?", req.user.id, deviceId);
    if (!device) {
      const registered = one("SELECT * FROM devices WHERE user_id = ? ORDER BY created_at LIMIT 1", req.user.id);
      if (!registered) {
        run("INSERT INTO devices (user_id, device_id, label) VALUES (?, ?, ?)", req.user.id, deviceId, deviceLabel);
        deviceDetail = "Registered on this check-in";
      } else if (policy.device_binding) {
        deviceMismatch = true;
        deviceDetail = `Different from ${registered.label}`;
      }
    } else {
      run("UPDATE devices SET last_seen_at = ? WHERE id = ?", new Date().toISOString(), device.id);
      deviceDetail = "Matched registered device";
    }
  } else if (policy.device_binding) {
    deviceDetail = "Device identifier missing";
  }

  const checks = [
    {
      key: "token",
      label: "QR token",
      status: "valid",
      detail: tokenCheck.ageSteps > 0 ? "Valid · previous rotation" : "Signed and current",
    },
    {
      key: "enrollment",
      label: "Course enrollment",
      status: "valid",
      detail: summaryLabel(session.course_id),
    },
    {
      key: "geofence",
      label: "Inside geofence",
      status: location.outside ? "failed" : location.status === "flagged" ? "warning" : "valid",
      detail: location.outside
        ? `${location.distance} m from venue · limit ${session.radius_m} m`
        : `${location.distance} m from venue center · limit ${session.radius_m} m`,
    },
    {
      key: "accuracy",
      label: "GPS accuracy",
      status:
        location.accuracy == null || location.accuracy > 100
          ? "failed"
          : location.accuracy > policy.min_gps_accuracy_m
            ? "warning"
            : "valid",
      detail:
        location.accuracy == null
          ? "Unavailable"
          : `±${location.accuracy} m · policy ±${policy.min_gps_accuracy_m} m`,
    },
    {
      key: "duplicate",
      label: "Duplicate check",
      status: "valid",
      detail: "No existing attendance record",
    },
    {
      key: "device",
      label: "Device binding",
      status: deviceMismatch ? "warning" : "valid",
      detail: deviceDetail,
    },
  ];

  if (location.status === "rejected") {
    const record = insertAttempt({
      session,
      user: req.user,
      latitude,
      longitude,
      accuracy,
      distance,
      status: "rejected",
      verification: "rejected",
      reason: location.reason,
      integrity: 0,
      deviceId,
      deviceLabel,
      req,
    });
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "attendance.rejected",
      entityType: "attendance_record",
      entityId: record.id,
      details: { reason: location.reason, distance: location.distance, session: session.id },
      ip: clientIp(req),
    });
    notify({
      universityId: req.user.university_id,
      userId: req.user.id,
      type: "warning",
      title: "Check-in rejected",
      body: `${summary.courseCode}: ${location.reason}. Move closer to ${summary.venueName} and scan the refreshed code.`,
      entityType: "attendance_session",
      entityId: session.id,
    });
    broadcast(session.id, "attendance.rejected", { record, session: getSession(session.id) });
    return res.status(200).json({
      result: "rejected",
      code: location.outside ? "OUTSIDE_GEOFENCE" : "LOCATION_UNVERIFIED",
      message:
        location.outside
          ? `You are ${Math.max(0, Math.round((location.distance || 0) - session.radius_m))} m outside the ${summary.venueName} geofence.`
          : `${location.reason}. Move closer to the venue and try again.`,
      record,
      checks,
      verification: { distanceM: location.distance, accuracyM: location.accuracy, radiusM: session.radius_m },
      session: getSession(session.id),
    });
  }

  const late =
    Date.now() >
    new Date(session.starts_at).getTime() + Number(session.late_after_min) * 60_000;
  const flagged = location.status === "flagged" || deviceMismatch;
  const reasonParts = [];
  if (location.reason) reasonParts.push(location.reason);
  if (deviceMismatch) reasonParts.push("Check-in from an unregistered device");
  const integrity = Math.max(
    20,
    25 +
      20 +
      (location.outside ? 0 : 30) +
      (location.accuracy == null ? 0 : location.accuracy <= policy.min_gps_accuracy_m ? 15 : 8) +
      5 +
      (deviceMismatch ? 0 : 5),
  );
  const record = insertAttempt({
    session,
    user: req.user,
    latitude,
    longitude,
    accuracy,
    distance,
    status: flagged ? "flagged" : late ? "late" : "present",
    verification: flagged ? "flagged" : "verified",
    reason: reasonParts.length ? reasonParts.join(" · ") : null,
    integrity,
    deviceId,
    deviceLabel,
    req,
  });
  const updatedSession = getSession(session.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: flagged ? "attendance.flagged" : "attendance.verified",
    entityType: "attendance_record",
    entityId: record.id,
    details: { status: record.status, distance: location.distance, accuracy: location.accuracy },
    ip: clientIp(req),
  });
  notify({
    universityId: req.user.university_id,
    userId: req.user.id,
    type: flagged ? "warning" : "success",
    title: flagged ? "Attendance flagged for review" : "Attendance verified",
    body: `${summary.courseCode} · ${summary.venueName}: ${
      flagged
        ? "Your GPS reading needs a quick review by your lecturer. This is not an absence."
        : late
          ? "You were checked in and marked late."
          : "You were marked present."
    }`,
    entityType: "attendance_session",
    entityId: session.id,
  });
  broadcast(session.id, "attendance.checked_in", { record, session: updatedSession });
  res.status(200).json({
    result: flagged ? "flagged" : "verified",
    message: flagged
      ? "Your attendance was recorded, but the GPS reading is flagged for lecturer review."
      : late
        ? "Attendance verified. You were marked late for this session."
        : "Attendance verified. You are on the record for this session.",
    record,
    checks,
    verification: {
      distanceM: location.distance,
      accuracyM: location.accuracy,
      radiusM: session.radius_m,
      integrityScore: integrity,
    },
    session: updatedSession,
  });
});

function summaryLabel(courseId) {
  return one("SELECT code FROM courses WHERE id = ?", courseId)?.code || "Enrolled";
}

function insertAttempt({
  session,
  user,
  latitude,
  longitude,
  accuracy,
  distance,
  status,
  verification,
  reason,
  integrity,
  deviceId,
  deviceLabel,
  req,
}) {
  const result = run(
    `INSERT INTO attendance_records
      (session_id, student_id, university_id, status, verification, latitude, longitude,
       accuracy_m, distance_m, reason, integrity_score, device_id, device_label, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    session.id,
    user.id,
    user.university_id,
    status,
    verification,
    latitude,
    longitude,
    accuracy,
    distance,
    reason,
    integrity,
    deviceId || null,
    deviceLabel || null,
    clientIp(req),
    String(req.headers["user-agent"] || "").slice(0, 300),
  );
  return sessionRecords(session.id).find((record) => record.id === Number(result.lastInsertRowid));
}
