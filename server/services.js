import { all, one } from "./db.js";

const ACCEPTED = `('present','late','flagged')`;

export function percent(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / Number(total)) * 100);
}

export function sessionSummary(row, now = Date.now()) {
  if (!row) return null;
  const expired = row.status === "active" && new Date(row.ends_at).getTime() < now;
  const enrolled = Number(row.enrolled || 0);
  const accepted = Number(row.accepted || 0);
  return {
    id: row.id,
    universityId: row.university_id,
    courseId: row.course_id,
    courseCode: row.course_code,
    courseName: row.course_name,
    courseLevel: row.course_level,
    lecturerId: row.lecturer_id,
    lecturerName: row.lecturer_name,
    venueId: row.venue_id,
    venueName: row.venue_name || "Lecturer location",
    venueBuilding: row.venue_building || "Session GPS",
    latitude: row.latitude,
    longitude: row.longitude,
    radiusM: row.radius_m,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    lateAfterMin: row.late_after_min,
    qrRefreshSeconds: row.qr_refresh_seconds,
    status: expired ? "ended" : row.status,
    storedStatus: row.status,
    expired,
    endedAt: row.ended_at,
    enrolled,
    present: Number(row.present_count || 0),
    late: Number(row.late_count || 0),
    flagged: Number(row.flagged_count || 0),
    rejected: Number(row.rejected_count || 0),
    absent: Number(row.absent_count || 0),
    accepted,
    attendanceRate: percent(accepted, enrolled),
    integrity: row.integrity_avg == null ? null : Math.round(row.integrity_avg),
  };
}

export const SESSION_SELECT = `
  SELECT s.*, c.code AS course_code, c.name AS course_name, c.level AS course_level,
         v.name AS venue_name, v.building AS venue_building, u.full_name AS lecturer_name,
    (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = s.course_id) AS enrolled,
    (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status = 'present') AS present_count,
    (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status = 'late') AS late_count,
    (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status = 'flagged') AS flagged_count,
    (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status = 'rejected') AS rejected_count,
    (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status = 'absent') AS absent_count,
    (SELECT COUNT(*) FROM attendance_records r WHERE r.session_id = s.id AND r.status IN ${ACCEPTED}) AS accepted,
    (SELECT AVG(r.integrity_score) FROM attendance_records r WHERE r.session_id = s.id AND r.status IN ${ACCEPTED}) AS integrity_avg
  FROM attendance_sessions s
  JOIN courses c ON c.id = s.course_id
  LEFT JOIN venues v ON v.id = s.venue_id
  JOIN users u ON u.id = s.lecturer_id
`;

export function getSessionRow(sessionId) {
  return one(`${SESSION_SELECT} WHERE s.id = ?`, sessionId);
}

export function getSession(sessionId) {
  return sessionSummary(getSessionRow(sessionId));
}

export function recentSessionsForLecturer(lecturerId, limit = 20, universityId = null) {
  return all(
    `${SESSION_SELECT} WHERE s.lecturer_id = ? ${universityId ? "AND s.university_id = ?" : ""} ORDER BY s.starts_at DESC LIMIT ?`,
    ...(universityId ? [lecturerId, universityId, limit] : [lecturerId, limit]),
  ).map((row) => sessionSummary(row));
}

export function activeSessionForLecturer(lecturerId, universityId = null) {
  const row = one(
    `${SESSION_SELECT} WHERE s.lecturer_id = ? ${universityId ? "AND s.university_id = ?" : ""} AND s.status = 'active' AND s.ends_at > ? ORDER BY s.starts_at DESC LIMIT 1`,
    ...(universityId ? [lecturerId, universityId, new Date().toISOString()] : [lecturerId, new Date().toISOString()]),
  );
  return row ? sessionSummary(row) : null;
}

export function getCourse(courseId, universityId = null) {
  const row = one(
    `SELECT c.*, d.name AS department_name, u.full_name AS lecturer_name, u.title AS lecturer_title,
            (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enrolled
       FROM courses c
       LEFT JOIN departments d ON d.id = c.department_id
       LEFT JOIN users u ON u.id = c.lecturer_id
      WHERE c.id = ? ${universityId ? "AND c.university_id = ?" : ""}`,
    ...(universityId ? [courseId, universityId] : [courseId]),
  );
  if (!row) return null;
  return {
    id: row.id,
    universityId: row.university_id,
    departmentId: row.department_id,
    departmentName: row.department_name,
    code: row.code,
    name: row.name,
    lecturerId: row.lecturer_id,
    lecturerName: row.lecturer_name ? `${row.lecturer_title || ""} ${row.lecturer_name}`.trim() : null,
    level: row.level,
    schedule: row.schedule,
    room: row.room,
    color: row.color,
    archivedAt: row.archived_at || null,
    enrolled: Number(row.enrolled || 0),
  };
}

export function courseSessions(courseId, { includeActive = true } = {}) {
  const nowIso = new Date().toISOString();
  const rows = all(
    `${SESSION_SELECT} WHERE s.course_id = ? ${includeActive ? "" : "AND (s.status = 'ended' OR (s.status = 'active' AND s.ends_at <= ?))"} ORDER BY s.starts_at DESC`,
    ...(includeActive ? [courseId] : [courseId, nowIso]),
  );
  return rows.map((row) => sessionSummary(row));
}

export function courseStudents(courseId) {
  const nowIso = new Date().toISOString();
  const totalSessions = Number(
    one(
      "SELECT COUNT(*) AS count FROM attendance_sessions WHERE course_id = ? AND (status = 'ended' OR (status = 'active' AND ends_at <= ?))",
      courseId,
      nowIso,
    ).count || 0,
  );
  const rows = all(
    `SELECT u.id, u.full_name, u.student_id, u.email, u.avatar_color, e.enrolled_at,
            SUM(CASE WHEN r.status IN ${ACCEPTED} THEN 1 ELSE 0 END) AS attended,
            SUM(CASE WHEN r.status = 'flagged' THEN 1 ELSE 0 END) AS flagged,
            MAX(r.checked_in_at) AS last_check_in
       FROM enrollments e
       JOIN users u ON u.id = e.student_id
       JOIN courses c ON c.id = e.course_id AND c.university_id = u.university_id
       LEFT JOIN attendance_sessions s
         ON s.course_id = e.course_id
        AND (s.status = 'ended' OR (s.status = 'active' AND s.ends_at <= ?))
       LEFT JOIN attendance_records r
         ON r.session_id = s.id AND r.student_id = u.id
      WHERE e.course_id = ?
      GROUP BY u.id, u.full_name, u.student_id, u.email, u.avatar_color, e.enrolled_at
      ORDER BY u.full_name`,
    nowIso,
    courseId,
  );
  return rows.map((student) => {
    const attended = Number(student.attended || 0);
    return {
      id: student.id,
      fullName: student.full_name,
      studentId: student.student_id,
      email: student.email,
      avatarColor: student.avatar_color,
      enrolledAt: student.enrolled_at,
      attended,
      sessions: totalSessions,
      rate: percent(attended, totalSessions),
      flagged: Number(student.flagged || 0),
      lastCheckIn: student.last_check_in || null,
    };
  });
}

export function courseMetrics(courseId, minAttendance = 75) {
  const course = getCourse(courseId);
  if (!course) return null;
  const sessions = courseSessions(courseId, { includeActive: false });
  const enrolled = course.enrolled;
  const totalSlots = sessions.length * enrolled;
  const accepted = sessions.reduce((sum, session) => sum + session.accepted, 0);
  const flagged = sessions.reduce((sum, session) => sum + session.flagged, 0);
  const rate = percent(accepted, totalSlots);
  const students = courseStudents(courseId);
  const atRisk = students.filter((student) => student.rate < minAttendance).length;
  const recent = sessions.slice(0, 6).reverse();
  const lastSession = sessions[0] || null;
  return {
    ...course,
    sessions: sessions.length,
    totalSlots,
    accepted,
    rate,
    flagged,
    atRisk,
    students,
    endedSessions: sessions,
    recentSessions: recent,
    lastSession,
    trend: recent.map((session) => ({
      label: session.startsAt.slice(5, 10),
      value: session.attendanceRate,
    })),
  };
}

export function lecturerCourses(lecturerId, minAttendance = 75, universityId = null) {
  return all(
    universityId
      ? "SELECT id FROM courses WHERE lecturer_id = ? AND university_id = ? ORDER BY code"
      : "SELECT id FROM courses WHERE lecturer_id = ? ORDER BY code",
    ...(universityId ? [lecturerId, universityId] : [lecturerId]),
  ).map((row) => courseMetrics(row.id, minAttendance));
}

export function weekTrend(sessionRows, weeks = 7) {
  const buckets = new Map();
  const now = new Date();
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (weeks - 1) * 7);
  for (let i = 0; i < weeks; i += 1) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i * 7);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, { label: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }), accepted: 0, slots: 0, sessions: 0 });
  }
  for (const session of sessionRows) {
    const date = new Date(session.startsAt);
    const diffDays = Math.floor((date - start) / 86400000);
    if (diffDays < 0) continue;
    const index = Math.floor(diffDays / 7);
    const keys = [...buckets.keys()];
    const key = keys[index];
    if (!key) continue;
    const bucket = buckets.get(key);
    bucket.accepted += session.accepted;
    bucket.slots += session.enrolled;
    bucket.sessions += 1;
  }
  return [...buckets.values()].map((bucket) => ({
    label: bucket.label,
    value: percent(bucket.accepted, bucket.slots),
    sessions: bucket.sessions,
  }));
}

export function studentCourseMetrics(studentId, courseId, minAttendance = 75) {
  const course = getCourse(courseId);
  if (!course) return null;
  const totalSessions = one(
    "SELECT COUNT(*) AS count FROM attendance_sessions WHERE course_id = ? AND status IN ('active','paused','ended')",
    courseId,
  ).count;
  const counts = one(
    `SELECT
        SUM(CASE WHEN r.status IN ${ACCEPTED} THEN 1 ELSE 0 END) AS attended,
        SUM(CASE WHEN r.status = 'late' THEN 1 ELSE 0 END) AS late,
        SUM(CASE WHEN r.status = 'flagged' THEN 1 ELSE 0 END) AS flagged
      FROM attendance_records r
      JOIN attendance_sessions s ON s.id = r.session_id
     WHERE r.student_id = ? AND s.course_id = ? AND s.status IN ('active','paused','ended')`,
    studentId,
    courseId,
  );
  const attended = Number(counts.attended || 0);
  const rate = percent(attended, totalSessions);
  return {
    ...course,
    attended,
    sessions: Number(totalSessions || 0),
    rate,
    late: Number(counts.late || 0),
    flagged: Number(counts.flagged || 0),
    status: rate < minAttendance ? "at-risk" : rate < minAttendance + 6 ? "watch" : "on-track",
  };
}

export function studentCourses(studentId, universityId, minAttendance) {
  return all(
    `SELECT c.id FROM enrollments e JOIN courses c ON c.id = e.course_id
      WHERE e.student_id = ? AND c.university_id = ? ORDER BY c.code`,
    studentId,
    universityId,
  ).map((row) => studentCourseMetrics(studentId, row.id, minAttendance));
}

export function studentLiveSessions(studentId, universityId) {
  return all(
    `${SESSION_SELECT}
     WHERE s.university_id = ? AND s.status = 'active' AND s.ends_at > ?
       AND EXISTS (SELECT 1 FROM enrollments e WHERE e.course_id = s.course_id AND e.student_id = ?)
     ORDER BY s.starts_at DESC`,
    universityId,
    new Date().toISOString(),
    studentId,
  ).map((row) => sessionSummary(row));
}

export function todaySchedule(courses, now = new Date()) {
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const longNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const entries = [];
  for (const course of courses) {
    if (!course?.schedule) continue;
    const daysPart = course.schedule.split("·")[0] || "";
    const timePart = course.schedule.split("·")[1]?.trim() || "";
    const matchedDays = dayNames.filter((day) => daysPart.includes(day));
    if (!matchedDays.length) {
      entries.push({
        courseId: course.id,
        code: course.code,
        name: course.name,
        room: course.room,
        time: timePart,
        dayLabel: daysPart.trim(),
        isToday: false,
      });
      continue;
    }
    let offset = 0;
    for (let i = 0; i < 7; i += 1) {
      const candidate = (now.getDay() + i) % 7;
      if (matchedDays.includes(dayNames[candidate])) {
        offset = i;
        break;
      }
    }
    const nextDate = new Date(now);
    nextDate.setDate(now.getDate() + offset);
    entries.push({
      courseId: course.id,
      code: course.code,
      name: course.name,
      room: course.room,
      time: timePart,
      dayLabel: offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : `${longNames[nextDate.getDay()]} · ${nextDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}`,
      isToday: offset === 0,
      order: offset,
    });
  }
  return entries.sort((a, b) => (a.order ?? 8) - (b.order ?? 8)).slice(0, 4);
}

export function serializeRecord(row) {
  return {
    id: row.id,
    sessionId: row.session_id,
    studentId: row.student_id,
    studentName: row.full_name,
    studentNumber: row.student_id_number,
    avatarColor: row.avatar_color,
    status: row.status,
    verification: row.verification,
    checkedInAt: row.checked_in_at,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracyM: row.accuracy_m == null ? null : Math.round(row.accuracy_m),
    distanceM: row.distance_m == null ? null : Math.round(row.distance_m),
    reason: row.reason,
    integrityScore: row.integrity_score,
    deviceId: row.device_id,
    deviceLabel: row.device_label,
    reviewedBy: row.reviewed_by,
    reviewerName: row.reviewer_name,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
  };
}

export function sessionRecords(sessionId) {
  return all(
    `SELECT r.*, u.full_name, u.student_id AS student_id_number, u.avatar_color, rev.full_name AS reviewer_name
       FROM attendance_records r
       JOIN users u ON u.id = r.student_id
       JOIN attendance_sessions s ON s.id = r.session_id AND s.university_id = u.university_id
       LEFT JOIN users rev ON rev.id = r.reviewed_by
      WHERE r.session_id = ?
      ORDER BY r.checked_in_at DESC, r.id DESC`,
    sessionId,
  ).map(serializeRecord);
}

export function sessionStudents(sessionId, courseId) {
  return all(
    `SELECT u.id, u.full_name, u.student_id, u.email, u.avatar_color
       FROM enrollments e
       JOIN users u ON u.id = e.student_id
       JOIN courses c ON c.id = e.course_id AND c.university_id = u.university_id
      WHERE e.course_id = ?
        AND NOT EXISTS (
          SELECT 1 FROM attendance_records r
           WHERE r.session_id = ? AND r.student_id = u.id AND r.status IN ${ACCEPTED}
        )
      ORDER BY u.full_name`,
    courseId,
    sessionId,
  ).map((row) => ({
    id: row.id,
    fullName: row.full_name,
    studentId: row.student_id,
    email: row.email,
    avatarColor: row.avatar_color,
  }));
}

export function lecturerDashboard(lecturerId, universityId, minAttendance) {
  const courses = lecturerCourses(lecturerId, minAttendance, universityId);
  const courseIds = courses.map((course) => course.id);
  const sessions = recentSessionsForLecturer(lecturerId, 50, universityId);
  const ended = sessions.filter((session) => session.status === "ended");
  const accepted = ended.reduce((sum, session) => sum + session.accepted, 0);
  const slots = ended.reduce((sum, session) => sum + session.enrolled, 0);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const sessionsThisWeek = sessions.filter((session) => session.startsAt >= weekAgo).length;
  const flagged = sessions.reduce((sum, session) => sum + session.flagged + session.rejected, 0);
  const atRisk = courses.reduce((sum, course) => sum + course.atRisk, 0);
  const recent = ended.slice(0, 7).reverse();
  return {
    stats: {
      sessionsThisWeek,
      avgAttendance: percent(accepted, slots),
      studentsAtRisk: atRisk,
      flaggedCheckIns: flagged,
      totalStudents: new Set(courses.flatMap((course) => course.students.map((s) => s.id))).size,
    },
    courses: courses.map(({ students, ...course }) => course),
    activeSession: activeSessionForLecturer(lecturerId, universityId),
    recentSessions: sessions.slice(0, 6),
    schedule: todaySchedule(courses),
    trend: recent.map((session) => ({
      label: new Date(session.startsAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      value: session.attendanceRate,
      course: session.courseCode,
    })),
    belowThreshold: courses
      .flatMap((course) =>
        course.students
          .filter((student) => student.rate < minAttendance)
          .map((student) => ({
            id: student.id,
            name: student.fullName,
            studentId: student.studentId,
            courseCode: course.code,
            courseId: course.id,
            rate: student.rate,
          })),
      )
      .sort((a, b) => a.rate - b.rate)
      .slice(0, 6),
    courseIds,
  };
}

export function reportFor({ universityId, lecturerId = null, minAttendance = 75 }) {
  const conditions = [];
  const params = [];
  if (universityId) {
    conditions.push("c.university_id = ?");
    params.push(universityId);
  }
  if (lecturerId) {
    conditions.push("c.lecturer_id = ?");
    params.push(lecturerId);
  }
  const courseRows = all(
    `SELECT c.id FROM courses c ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""} ORDER BY c.code`,
    ...params,
  );
  const courses = courseRows
    .map((row) => courseMetrics(row.id, minAttendance))
    .filter(Boolean);
  const sessions = courses
    .flatMap((course) =>
      (course.endedSessions || []).map((session) => ({
        ...session,
        courseId: course.id,
      })),
    )
    .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));
  const accepted = sessions.reduce((sum, session) => sum + session.accepted, 0);
  const slots = sessions.reduce((sum, session) => sum + session.enrolled, 0);
  const flagged = sessions.reduce((sum, session) => sum + session.flagged, 0);
  const students = courses.flatMap((course) =>
    course.students.map((student) => ({
      ...student,
      courseId: course.id,
      courseCode: course.code,
      courseName: course.name,
      status:
        student.rate < minAttendance
          ? "Below threshold"
          : student.rate < minAttendance + 6
            ? "Watch"
            : "On track",
    })),
  );
  return {
    generatedAt: new Date().toISOString(),
    scope: lecturerId ? "Lecturer" : universityId ? "Institution" : "Platform",
    overallRate: percent(accepted, slots),
    sessionsConducted: sessions.length,
    studentsTracked: new Set(students.map((student) => student.id)).size,
    flaggedRate: percent(flagged, accepted),
    courses: courses.map((course) => ({
      id: course.id,
      code: course.code,
      name: course.name,
      enrolled: course.enrolled,
      sessions: course.sessions,
      attendanceRate: course.rate,
      flagged: course.flagged,
      atRisk: course.atRisk,
    })),
    students,
    sessions: sessions.slice(0, 80).map((session) => ({
      id: session.id,
      date: session.startsAt,
      courseCode: session.courseCode,
      courseName: session.courseName,
      venueName: session.venueName,
      enrolled: session.enrolled,
      present: session.present,
      late: session.late,
      flagged: session.flagged,
      rejected: session.rejected,
      rate: session.attendanceRate,
    })),
    trend: weekTrend(sessions, 8),
  };
}
