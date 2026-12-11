import express from "express";
import { all, one, run, audit, getPolicies, notify } from "../db.js";
import { clientIp, publicUser } from "../auth.js";
import { haversineMeters, classifyLocation } from "../geo.js";
import { parseQrToken, verifyQrToken } from "../qr.js";
import { verifyReportToken } from "../auth.js";
import { buildAttendancePdf } from "../sessionPdf.js";
import { getSession, getSessionRow, sessionRecords, sessionStudents } from "../services.js";
import { broadcast } from "../events.js";
import { normalizeDeviceId, readDeviceCookie, rememberDevice } from "../devices.js";

export const publicRouter = express.Router();

function maskStudent(name, studentId) {
  const parts = String(name || "Student").trim().split(/\s+/);
  const displayName = parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
  const id = String(studentId || "");
  return { name: displayName, studentId: id.length > 2 ? `${id.slice(0, -2)}••` : id };
}

function qrDeviceScan(sessionId, qrStep, deviceId) {
  return one(
    `SELECT r.id, r.status, r.checked_in_at, r.device_label, r.qr_step, u.full_name, u.student_id AS roster_student_id
       FROM attendance_records r JOIN users u ON u.id = r.student_id
      WHERE r.session_id = ? AND r.qr_step = ? AND r.device_id = ?
        AND r.status IN ('present','late','flagged')
      LIMIT 1`,
    sessionId,
    qrStep,
    deviceId,
  );
}

function deviceScanResponse(session, summary, deviceId, qrStep) {
  const row = qrDeviceScan(session.id, qrStep, deviceId);
  const refresh = Math.max(5, Number(session.qr_refresh_seconds) || 20);
  return {
    used: Boolean(row),
    qrStep,
    qr: {
      step: qrStep,
      issuedAt: new Date(qrStep * refresh * 1000).toISOString(),
      expiresAt: new Date((qrStep + 1) * refresh * 1000).toISOString(),
    },
    session: {
      courseCode: summary.courseCode,
      courseName: summary.courseName,
      venueName: summary.venueName,
      startsAt: summary.startsAt,
      endsAt: summary.endsAt,
      status: summary.status,
    },
    scan: row
      ? {
          status: row.status,
          checkedInAt: row.checked_in_at,
          deviceLabel: row.device_label || "This device",
          student: maskStudent(row.full_name, row.roster_student_id),
        }
      : null,
  };
}

function isQrDeviceUniqueError(error) {
  const message = String(error?.message || "");
  return message.includes("attendance_records.session_id, attendance_records.qr_step, attendance_records.device_id") || message.includes("ux_attendance_qr_device");
}


function safeCheckIn(handler) {
  return (req, res) => {
    try { return handler(req, res); }
    catch (error) {
      console.error("Public check-in failed", error?.stack || error);
      return res.status(500).json({ error: "Check-in could not be completed. Please try again." });
    }
  };
}

const normalize = (value) => String(value || "").trim().replace(/\s+/g, " ").toUpperCase();
const normalizeName = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

function findSession(token) {
  const parsed = parseQrToken(token);
  if (!parsed) return { error: "This is not a valid Acadience attendance code." };
  const session = getSessionRow(parsed.sessionId);
  if (!session) return { error: "This attendance session no longer exists." };
  const check = verifyQrToken(token, session);
  return { session, check, parsed };
}

publicRouter.get("/public/check-in/device-status", (req, res) => {
  const token = String(req.query.token || "").trim();
  const found = findSession(token);
  if (found.error) return res.status(400).json({ error: found.error, code: "INVALID_TOKEN" });
  const deviceId = readDeviceCookie(req) || normalizeDeviceId(req.query.deviceId);
  if (!deviceId) return res.status(400).json({ error: "This browser could not be identified.", code: "DEVICE_REQUIRED" });
  const summary = getSession(found.session.id);
  return res.json(deviceScanResponse(found.session, summary, deviceId, found.parsed.step));
});

function demoLocations(session, policy) {
  return {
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
}

publicRouter.post("/public/check-in/preview", (req, res) => {
  const token = String(req.body?.token || "").trim();
  if (!token) return res.status(400).json({ error: "An attendance code is required." });
  const found = findSession(token);
  if (found.error) return res.status(400).json({ error: found.error, code: "INVALID_TOKEN" });
  if (!found.check.ok) {
    return res.status(400).json({ error: found.check.message, code: found.check.code, tokenValid: false, tokenError: found.check.message });
  }
  const summary = getSession(found.session.id);
  const policy = getPolicies(found.session.university_id);
  const allowDemo = (globalThis.__ACADIENCE_ENV?.ACADIENCE_DEMO_LOCATIONS || process.env.ACADIENCE_DEMO_LOCATIONS) === "1";
  res.json({
    tokenValid: true,
    tokenError: null,
    session: summary,
    course: { id: summary.courseId, code: summary.courseCode, name: summary.courseName },
    university: one("SELECT name, short_name, domain FROM universities WHERE id = ?", found.session.university_id),
    policy: {
      minGpsAccuracyM: policy.min_gps_accuracy_m,
      deviceBinding: Boolean(policy.device_binding),
      flagUncertainGps: Boolean(policy.flag_uncertain_gps),
    },
    ...(allowDemo ? { demoLocations: demoLocations(found.session, policy) } : {}),
  });
});

publicRouter.get("/reports/session/:id/attendance.json", (req, res) => {
  const payload = verifyReportToken(String(req.query.token || ""));
  if (!payload || payload.sid !== String(req.params.id)) {
    return res.status(403).json({ error: "This attendance report link is invalid or has expired." });
  }
  const session = getSession(req.params.id);
  if (!session) return res.status(404).json({ error: "Session not found." });
  const course = one("SELECT * FROM courses WHERE id = ?", session.courseId);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const records = sessionRecords(session.id);
  const absentees = sessionStudents(session.id, session.courseId);
  return res.json({
    session,
    course: { code: course.code, name: course.name },
    records,
    absentees,
    generatedAt: new Date().toISOString(),
  });
});

publicRouter.get("/reports/session/:id/attendance.pdf", (req, res) => {
  const payload = verifyReportToken(String(req.query.token || ""));
  if (!payload || payload.sid !== String(req.params.id)) {
    return res.status(403).json({ error: "This attendance report link is invalid or has expired." });
  }
  const session = getSession(req.params.id);
  if (!session) return res.status(404).json({ error: "Session not found." });
  const course = one("SELECT * FROM courses WHERE id = ?", session.courseId);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const records = sessionRecords(session.id);
  const absentees = sessionStudents(session.id, session.courseId);
  const pdf = buildAttendancePdf({
    session,
    course,
    records,
    absentees,
    lecturerName: session.lecturerName,
  });
  const filename = `${String(course.code || "attendance").replace(/[^A-Za-z0-9_-]+/g, "-")}-attendance.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(pdf);
});

publicRouter.post("/public/check-in/identity", (req, res) => {
  const token = String(req.body?.token || "").trim();
  const studentId = String(req.body?.studentId || "").trim();
  if (!token || !studentId) return res.status(400).json({ error: "A valid code and student ID are required." });
  const found = findSession(token);
  if (found.error) return res.status(400).json({ error: found.error });
  if (!found.check.ok) return res.status(400).json({ error: found.check.message, code: found.check.code });
  if (found.session.status !== "active" || new Date(found.session.ends_at).getTime() < Date.now()) {
    return res.status(409).json({ error: "This attendance session has closed.", code: "SESSION_CLOSED" });
  }
  const course = one("SELECT * FROM courses WHERE id = ?", found.session.course_id);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const student = one(
    `SELECT u.full_name, u.student_id FROM users u
       JOIN enrollments e ON e.student_id = u.id
      WHERE u.university_id = ? AND u.role = 'student'
        AND u.student_id = ? COLLATE NOCASE AND e.course_id = ?`,
    found.session.university_id,
    studentId,
    course.id,
  );
  if (!student) return res.status(404).json({ error: "That student ID is not on this course roster." });
  const masked = maskStudent(student.full_name, student.student_id);
  res.json({
    matched: true,
    fullName: student.full_name,
    maskedName: masked.name,
    studentId: student.student_id,
    courseCode: course.code,
  });
});

function validCoordinate(value, maxAbs) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || Math.abs(num) > maxAbs) return null;
  return num;
}

publicRouter.post("/public/check-in", safeCheckIn((req, res) => {
  const token = String(req.body?.token || "").trim();
  const studentId = String(req.body?.studentId || "").trim();
  const fullName = String(req.body?.fullName || "").trim();
  const courseCode = String(req.body?.courseCode || "").trim();
  const latitude = validCoordinate(req.body?.latitude, 90);
  const longitude = validCoordinate(req.body?.longitude, 180);
  const rawAccuracy = req.body?.accuracy == null || req.body?.accuracy === "" ? null : Number(req.body.accuracy);
  const accuracy = rawAccuracy != null && Number.isFinite(rawAccuracy) && rawAccuracy >= 0 ? rawAccuracy : null;
  const cookieDevice = readDeviceCookie(req);
  const suppliedDevice = normalizeDeviceId(req.body?.deviceId);
  const deviceId = cookieDevice || suppliedDevice;
  const deviceLabel = String(req.body?.deviceLabel || "Web camera check-in").slice(0, 80);

  if (!token) return res.status(400).json({ error: "An attendance code is required.", code: "NO_TOKEN" });
  if (!studentId || !fullName || !courseCode) {
    return res.status(400).json({
      error: "Enter your student ID, full name and course code before marking attendance.",
      code: "IDENTITY_REQUIRED",
    });
  }
  if (!deviceId) {
    return res.status(400).json({ error: "Device identification is required.", code: "DEVICE_REQUIRED" });
  }
  if (!cookieDevice) rememberDevice(res, deviceId, req.protocol === "https" || req.headers["x-forwarded-proto"] === "https");
  const found = findSession(token);
  if (found.error) return res.status(400).json({ error: found.error, code: "INVALID_TOKEN" });
  const { session } = found;
  const summary = getSession(session.id);

  const reject = (code, message, checks, status = 200) =>
    res.status(status).json({ result: "rejected", code, message, checks, session: summary });

  if (!found.check.ok) {
    return reject(found.check.code, found.check.message, [
      { key: "token", label: "QR token", status: "failed", detail: found.check.message },
    ]);
  }
  if (session.status !== "active" || new Date(session.ends_at).getTime() < Date.now()) {
    return reject("SESSION_CLOSED", "This attendance session has closed. Ask your lecturer for a new code.", [
      { key: "session", label: "Session active", status: "failed", detail: "Closed" },
    ]);
  }

  const course = one("SELECT * FROM courses WHERE id = ?", session.course_id);
  if (!course || normalize(course.code) !== normalize(courseCode)) {
    return reject("COURSE_MISMATCH", "The course code does not match this attendance session.", [
      { key: "course", label: "Course", status: "failed", detail: "Course code mismatch" },
    ]);
  }

  const student = one(
    `SELECT u.* FROM users u
       JOIN enrollments e ON e.student_id = u.id
      WHERE u.university_id = ? AND u.role = 'student'
        AND u.student_id = ? COLLATE NOCASE
        AND e.course_id = ?`,
    session.university_id,
    studentId,
    course.id,
  );
  if (!student || normalizeName(student.full_name) !== normalizeName(fullName)) {
    audit({
      universityId: session.university_id,
      actorId: null,
      actorName: fullName || "Unknown",
      action: "attendance.web_identity_failed",
      entityType: "attendance_session",
      entityId: session.id,
      details: { studentId, courseCode },
      ip: clientIp(req),
    });
    return reject("IDENTITY_MISMATCH", "Those details do not match an enrolled student for this course. Check your student ID, full name and course code.", [
      { key: "identity", label: "Student identity", status: "failed", detail: "Does not match the course roster" },
    ]);
  }

  const duplicate = one(
    "SELECT * FROM attendance_records WHERE session_id = ? AND student_id = ? AND status IN ('present','late','flagged')",
    session.id,
    student.id,
  );
  if (duplicate) {
    return res.json({
      result: "duplicate",
      code: "ALREADY_CHECKED_IN",
      message: "This student already has an attendance record for this session.",
      checks: [
        { key: "identity", label: "Student identity", status: "valid", detail: `${student.full_name} · ${student.student_id}` },
        { key: "duplicate", label: "Duplicate check", status: "warning", detail: "Already checked in" },
      ],
      session: summary,
    });
  }

  const qrStep = found.parsed.step;
  const deviceAlreadyUsed = qrDeviceScan(session.id, qrStep, deviceId);
  if (deviceAlreadyUsed) {
    return res.status(409).json({
      error: "This device has already scanned this QR code. Wait for the lecturer's next code before trying again.",
      code: "DEVICE_ALREADY_USED_QR",
      ...deviceScanResponse(session, summary, deviceId, qrStep),
    });
  }
  const binding = { ok: true, label: "One check-in per QR code per device" };

  if (latitude == null || longitude == null) {
    return res.status(400).json({ error: "A valid device location is required.", code: "LOCATION_REQUIRED" });
  }

  const policy = getPolicies(session.university_id);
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

  if (location.status === "rejected" || location.outside) {
    const reason = `Web check-in · ${location.reason}`;
    let result;
    try {
      result = run(
        `INSERT INTO attendance_records
          (session_id, student_id, university_id, status, verification, latitude, longitude, accuracy_m, distance_m, reason, integrity_score, device_id, device_label, qr_step, ip, user_agent)
         VALUES (?, ?, ?, 'rejected', 'rejected', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
        session.id,
        student.id,
        session.university_id,
        latitude,
        longitude,
        accuracy,
        distance,
        reason,
        deviceId,
        deviceLabel,
        qrStep,
        clientIp(req),
        String(req.headers["user-agent"] || "").slice(0, 300),
      );
    } catch (error) {
      if (isQrDeviceUniqueError(error)) {
        return res.status(409).json({
          error: "This device has already scanned this QR code. Wait for the lecturer's next code before trying again.",
          code: "DEVICE_ALREADY_USED_QR",
          ...deviceScanResponse(session, summary, deviceId, qrStep),
        });
      }
      throw error;
    }
    broadcast(session.id, "attendance.rejected", {
      recordId: Number(result.lastInsertRowid),
      studentName: student.full_name,
    });
    audit({
      universityId: session.university_id,
      actorId: student.id,
      actorName: student.full_name,
      action: "attendance.web_rejected",
      entityType: "attendance_record",
      entityId: result.lastInsertRowid,
      details: { reason, distance, course: course.code, channel: "web" },
      ip: clientIp(req),
    });
    return res.json({
      result: "rejected",
      code: mechanismCode(location),
      message: location.outside
        ? `You are ${Math.max(0, Math.round((location.distance || 0) - session.radius_m))} m outside the ${summary.venueName} geofence.`
        : location.reason,
      checks: buildChecks({
        student,
        location,
        policy,
        deviceDetail: binding.label,
        web: true,
      }),
      verification: { distanceM: location.distance, accuracyM: location.accuracy, radiusM: session.radius_m },
      session: summary,
    });
  }

  const late =
    Date.now() > new Date(session.starts_at).getTime() + Number(session.late_after_min) * 60_000;
  const flagged = location.status === "flagged";
  const recordStatus = flagged ? "flagged" : late ? "late" : "present";
  const recordVerification = flagged ? "flagged" : "verified";
  const reasonParts = ["Camera check-in · identity matched to roster · inside geofence"];
  if (location.reason) reasonParts.push(location.reason);
  const integrity = Math.max(
    25,
    20 + 20 + (location.accuracy == null ? 0 : location.accuracy <= policy.min_gps_accuracy_m ? 12 : 6) + (flagged ? 0 : 8),
  );
  let insert;
  try {
    insert = run(
      `INSERT INTO attendance_records
        (session_id, student_id, university_id, status, verification, latitude, longitude, accuracy_m, distance_m, reason, integrity_score, device_id, device_label, qr_step, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      session.id,
      student.id,
      session.university_id,
      recordStatus,
      recordVerification,
      latitude,
      longitude,
      accuracy,
      distance,
      reasonParts.join(" · "),
      integrity,
      deviceId,
      deviceLabel,
      qrStep,
      clientIp(req),
      String(req.headers["user-agent"] || "").slice(0, 300),
    );
  } catch (error) {
    if (isQrDeviceUniqueError(error)) {
      return res.status(409).json({
        error: "This device has already scanned this QR code. Wait for the lecturer's next code before trying again.",
        code: "DEVICE_ALREADY_USED_QR",
        ...deviceScanResponse(session, summary, deviceId, qrStep),
      });
    }
    if (String(error?.message || "").includes("UNIQUE")) {
      return res.json({
        result: "duplicate",
        code: "ALREADY_CHECKED_IN",
        message: "This student already has an attendance record for this session.",
        checks: [
          { key: "identity", label: "Student identity", status: "valid", detail: `${student.full_name} · ${student.student_id}` },
          { key: "duplicate", label: "Duplicate check", status: "warning", detail: "Already checked in" },
        ],
        session: getSession(session.id),
      });
    }
    throw error;
  }
  const recordId = Number(insert.lastInsertRowid);
  const freshSummary = getSession(session.id);
  try {
  audit({
    universityId: session.university_id,
    actorId: student.id,
    actorName: student.full_name,
    action: flagged ? "attendance.web_flagged" : "attendance.web_checkin",
    entityType: "attendance_record",
    entityId: recordId,
    details: {
      course: course.code,
      studentId: student.student_id,
      status: recordStatus,
      reason: flagged ? location.reason : "Camera check-in verified inside geofence",
      distance,
      accuracy,
    },
    ip: clientIp(req),
  });
  notify({
    universityId: session.university_id,
    userId: student.id,
    type: flagged ? "info" : "success",
    title: flagged ? "Attendance flagged for review" : "Attendance recorded",
    body: flagged
      ? `${course.code}: your camera check-in was recorded and flagged for lecturer review due to GPS accuracy.`
      : `${course.code}: your camera check-in was verified and recorded as ${recordStatus}.`,
    entityType: "attendance_session",
    entityId: session.id,
  });
  broadcast(session.id, "attendance.checked_in", {
    recordId,
    studentName: student.full_name,
    status: recordStatus,
    session: freshSummary,
  });
  } catch (sideEffectError) {
    console.error("Check-in side effect failed", sideEffectError?.message || sideEffectError);
  }
  res.json({
    result: flagged ? "flagged" : "verified",
    code: flagged ? "FLAGGED_FOR_REVIEW" : "CHECKED_IN",
    message: flagged ? "Attendance recorded and flagged for lecturer review." : "Attendance recorded and verified.",
    checks: buildChecks({ student, location, policy, deviceDetail: binding.label, web: true }),
    verification: {
      distanceM: location.distance,
      accuracyM: location.accuracy,
      radiusM: session.radius_m,
      integrityScore: integrity,
      late,
    },
    record: {
      id: recordId,
      studentName: student.full_name,
      studentNumber: student.student_id,
      status: recordStatus,
      checkedInAt: new Date().toISOString(),
    },
    session: freshSummary,
  });
}));

function mechanismCode(location) {
  if (location.outside) return "OUTSIDE_GEOFENCE";
  if (location.accuracy == null) return "LOCATION_UNVERIFIED";
  return "LOCATION_REJECTED";
}

function buildChecks({ student, location, policy, deviceDetail, web }) {
  return [
    {
      key: "identity",
      label: "Student identity",
      status: "valid",
      detail: `${student.full_name} · ${student.student_id} · matched to roster`,
    },
    {
      key: "course",
      label: "Course enrolment",
      status: "valid",
      detail: "Student is enrolled in this course",
    },
    {
      key: "geofence",
      label: "Inside geofence",
      status: location.outside ? "failed" : location.status === "flagged" ? "warning" : "valid",
      detail: location.outside
        ? `${location.distance} m from venue`
        : `${location.distance} m from venue centre`,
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
      detail: location.accuracy == null ? "Unavailable" : `±${location.accuracy} m · policy ±${policy.min_gps_accuracy_m} m`,
    },
    {
      key: "device",
      label: "Device check",
      status: "valid",
      detail: deviceDetail || "One check-in per device for this session",
    },
    {
      key: "review",
      label: "Verification channel",
      status: "warning",
      detail: web ? "Camera-web fallback · lecturer review required" : "In-app",
    },
  ];
}




