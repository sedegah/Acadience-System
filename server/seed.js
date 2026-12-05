import crypto from "node:crypto";
import { db, run, one, all, transaction } from "./db.js";
import { hashPassword } from "./auth.js";

const DEMO_PASSWORD = "Acadience123!";

const STUDENT_PROFILES = [
  ["Kwame Boateng", "22237205", 96, "#0E1B2E"],
  ["Ama Serwaa", "22237118", 84, "#0E1B2E"],
  ["Kojo Antwi", "22237094", 69, "#0E1B2E"],
  ["Efua Asante", "22237156", 92, "#0E1B2E"],
  ["Yaw Darko", "22237077", 58, "#0E1B2E"],
  ["Akosua Frimpong", "22237230", 78, "#0E1B2E"],
  ["Malik Rahman", "22236988", 47, "#0E1B2E"],
  ["Naa Adjei", "22237244", 88, "#0E1B2E"],
  ["Sena Agbeko", "22237102", 73, "#0E1B2E"],
  ["Abena Osei", "22236971", 64, "#0E1B2E"],
  ["Tunde Adeyemi", "22237260", 56, "#0E1B2E"],
  ["Sarah Mwangi", "22237033", 82, "#0E1B2E"],
];

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60_000);
}

function atTime(daysAgo, hour, minute = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  date.setUTCHours(hour, minute, 0, 0);
  return date;
}

function activeWindow() {
  const now = new Date();
  return { startsAt: addMinutes(now, -4), endsAt: addMinutes(now, 56) };
}

function resetDatabase() {
  const tables = [
    "attendance_records",
    "devices",
    "notifications",
    "audit_logs",
    "otps",
    "attendance_sessions",
    "enrollments",
    "courses",
    "venues",
    "users",
    "policies",
    "departments",
    "universities",
  ];
  for (const table of tables) db.exec(`DELETE FROM ${table};`);
  db.exec("DELETE FROM sqlite_sequence;");
}

function seed() {
  const password = hashPassword(DEMO_PASSWORD);
  const university = run(
    "INSERT INTO universities (name, short_name, slug, domain) VALUES (?, ?, ?, ?)",
    "Meridian University",
    "MU",
    "meridian",
    "meridian.edu",
  );
  const universityId = Number(university.lastInsertRowid);

  const departmentRows = {};
  for (const [name, code] of [
    ["Computer Science", "CS"],
    ["Business Administration", "BUS"],
    ["Engineering", "ENG"],
    ["Mathematics", "MTH"],
  ]) {
    const row = run(
      "INSERT INTO departments (university_id, name, code) VALUES (?, ?, ?)",
      universityId,
      name,
      code,
    );
    departmentRows[code] = Number(row.lastInsertRowid);
  }

  const user = (fields) =>
    Number(
      run(
        `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, student_id, staff_id, title, avatar_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        universityId,
        fields.departmentId || null,
        fields.role,
        fields.email,
        password,
        fields.fullName,
        fields.studentId || null,
        fields.staffId || null,
        fields.title || null,
        fields.avatarColor || "#0E1B2E",
      ).lastInsertRowid,
    );

  const adminId = user({
    role: "admin",
    departmentId: departmentRows.CS,
    email: "admin@meridian.edu",
    fullName: "Nana Adjei",
    staffId: "MU-ADM-001",
    title: "Registrar",
    avatarColor: "#0E1B2E",
  });
  const amaraId = user({
    role: "lecturer",
    departmentId: departmentRows.CS,
    email: "lecturer@meridian.edu",
    fullName: "Amara Mensah",
    staffId: "MU-L-2041",
    title: "Dr.",
    avatarColor: "#0E1B2E",
  });
  const danielId = user({
    role: "lecturer",
    departmentId: departmentRows.BUS,
    email: "daniel.owusu@meridian.edu",
    fullName: "Daniel Owusu",
    staffId: "MU-L-1987",
    title: "Prof.",
    avatarColor: "#0E1B2E",
  });
  const farahId = user({
    role: "lecturer",
    departmentId: departmentRows.MTH,
    email: "farah.nazari@meridian.edu",
    fullName: "Farah Nazari",
    staffId: "MU-L-2210",
    title: "Dr.",
    avatarColor: "#0E1B2E",
  });

  const studentIds = [];
  for (let i = 0; i < STUDENT_PROFILES.length; i += 1) {
    const [name, studentId, , color] = STUDENT_PROFILES[i];
    const email =
      i === 0
        ? "student@meridian.edu"
        : `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@meridian.edu`;
    studentIds.push(
      user({
        role: "student",
        departmentId: departmentRows.CS,
        email,
        fullName: name,
        studentId,
        title: null,
        avatarColor: color,
      }),
    );
  }

  const courseRows = {};
  const courseData = [
    ["CS 301", "Software Engineering", amaraId, departmentRows.CS, 300, "Tue & Thu · 09:00–11:00", "Lecture Hall A"],
    ["CS 305", "Human–Computer Interaction", amaraId, departmentRows.CS, 300, "Mon & Wed · 14:00–16:00", "CS Lab 2"],
    ["CS 410", "Distributed Systems", amaraId, departmentRows.CS, 400, "Fri · 10:00–12:00", "Seminar Room B"],
    ["MTH 201", "Discrete Mathematics", farahId, departmentRows.MTH, 200, "Tue & Thu · 11:30–13:00", "Auditorium"],
    ["BUS 210", "Principles of Marketing", danielId, departmentRows.BUS, 200, "Mon · 10:00–12:00", "Auditorium"],
  ];
  for (const [code, name, lecturerId, departmentId, level, schedule, room] of courseData) {
    const row = run(
      `INSERT INTO courses (university_id, department_id, code, name, lecturer_id, level, schedule, room)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      universityId,
      departmentId,
      code,
      name,
      lecturerId,
      level,
      schedule,
      room,
    );
    courseRows[code] = Number(row.lastInsertRowid);
  }

  const enroll = (courseCode, indices) => {
    for (const index of indices) {
      run(
        "INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)",
        courseRows[courseCode],
        studentIds[index],
      );
    }
  };
  enroll("CS 301", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  enroll("CS 305", [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  enroll("CS 410", [0, 1, 3, 5, 7]);
  enroll("MTH 201", [0, 2, 3, 5, 8, 9, 11]);
  enroll("BUS 210", [1, 4, 6, 7, 8, 9, 10, 11]);

  const venueRows = {};
  for (const [name, building, latitude, longitude, radius] of [
    ["Lecture Hall A", "Engineering Block", 5.65062, -0.18691, 250],
    ["CS Lab 2", "Technology Wing", 5.65121, -0.18762, 250],
    ["Auditorium", "Great Hall", 5.64983, -0.18594, 250],
    ["Seminar Room B", "Science Complex", 5.65196, -0.18841, 250],
  ]) {
    const row = run(
      `INSERT INTO venues (university_id, name, building, latitude, longitude, default_radius)
       VALUES (?, ?, ?, ?, ?, ?)`,
      universityId,
      name,
      building,
      latitude,
      longitude,
      radius,
    );
    venueRows[name] = { id: Number(row.lastInsertRowid), latitude, longitude, radius };
  }

  const makeSession = ({
    courseCode,
    lecturerId,
    venue,
    startsAt,
    endsAt,
    status,
    lateAfter = 10,
    refresh = 20,
  }) => {
    const id = crypto.randomUUID();
    run(
      `INSERT INTO attendance_sessions
        (id, university_id, course_id, lecturer_id, venue_id, latitude, longitude, radius_m,
         starts_at, ends_at, late_after_min, qr_refresh_seconds, status, secret, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      universityId,
      courseRows[courseCode],
      lecturerId,
      venue.id,
      venue.latitude,
      venue.longitude,
      venue.radius,
      startsAt.toISOString(),
      endsAt.toISOString(),
      lateAfter,
      refresh,
      status,
      crypto.randomBytes(32).toString("hex"),
      status === "ended" ? endsAt.toISOString() : null,
    );
    return id;
  };

  const studentRate = new Map(
    studentIds.map((id, index) => [id, STUDENT_PROFILES[index][2]]),
  );

  const addRecord = ({
    sessionId,
    studentId,
    status,
    verification,
    checkedInAt,
    distance,
    accuracy,
    reason,
    integrity,
    device = null,
    reviewedBy = null,
  }) =>
    run(
      `INSERT INTO attendance_records
        (session_id, student_id, university_id, status, verification, checked_in_at, latitude, longitude,
         accuracy_m, distance_m, reason, integrity_score, device_id, device_label, reviewed_by, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sessionId,
      studentId,
      universityId,
      status,
      verification,
      checkedInAt.toISOString(),
      distance == null ? null : venueLat(sessionId) + 0.00005,
      distance == null ? null : venueLng(sessionId) - 0.00003,
      accuracy,
      distance,
      reason,
      integrity,
      device,
      device ? "Chrome · Android" : null,
      reviewedBy,
      reviewedBy ? checkedInAt.toISOString() : null,
    );

  const sessionCoords = new Map();
  function venueLat(sessionId) {
    return sessionCoords.get(sessionId)?.latitude ?? 0;
  }
  function venueLng(sessionId) {
    return sessionCoords.get(sessionId)?.longitude ?? 0;
  }

  const historicalCourses = [
    { code: "CS 301", venue: venueRows["Lecture Hall A"], lecturerId: amaraId, days: [49, 42, 35, 28, 21, 14, 7, 3], indices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
    { code: "CS 305", venue: venueRows["CS Lab 2"], lecturerId: amaraId, days: [47, 40, 33, 26, 19, 12, 5], indices: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    { code: "CS 410", venue: venueRows["Seminar Room B"], lecturerId: amaraId, days: [45, 31, 17, 10, 2], indices: [0, 1, 3, 5, 7] },
    { code: "MTH 201", venue: venueRows.Auditorium, lecturerId: farahId, days: [41, 34, 27, 13, 6], indices: [0, 2, 3, 5, 8, 9, 11] },
    { code: "BUS 210", venue: venueRows.Auditorium, lecturerId: danielId, days: [38, 24, 10, 4], indices: [1, 4, 6, 7, 8, 9, 10, 11] },
  ];

  let sessionCounter = 0;
  for (const course of historicalCourses) {
    for (let j = 0; j < course.days.length; j += 1) {
      const startsAt = atTime(course.days[j], j % 2 === 0 ? 9 : 14, 0);
      const endsAt = addMinutes(startsAt, 60);
      const sessionId = makeSession({
        courseCode: course.code,
        lecturerId: course.lecturerId,
        venue: course.venue,
        startsAt,
        endsAt,
        status: "ended",
        lateAfter: 10,
        refresh: 20,
      });
      sessionCoords.set(sessionId, course.venue);
      sessionCounter += 1;

      for (let k = 0; k < course.indices.length; k += 1) {
        const studentId = studentIds[course.indices[k]];
        const rate = studentRate.get(studentId) || 70;
        const roll = (course.indices[k] * 37 + j * 17 + sessionCounter * 13) % 100;
        if (roll >= rate) continue;
        const minuteOffset = 1 + ((course.indices[k] * 5 + j * 3) % 19);
        const checkedInAt = addMinutes(startsAt, minuteOffset);
        const late = minuteOffset > 10;
        const flagged = (course.indices[k] * 11 + j * 7 + sessionCounter) % 17 === 0;
        const accuracy = flagged ? 38 + (j % 8) : 5 + ((course.indices[k] + j) % 9);
        const distance = 4 + ((course.indices[k] * 3 + j * 5) % 38);
        addRecord({
          sessionId,
          studentId,
          status: flagged ? "flagged" : late ? "late" : "present",
          verification: flagged ? "flagged" : "verified",
          checkedInAt,
          distance,
          accuracy,
          reason: flagged ? `Low GPS accuracy (±${accuracy} m, limit ±30 m)` : null,
          integrity: flagged ? 78 : 100,
          device: `seed-device-${course.indices[k]}`,
        });
      }

      if (j === 2 || j === 5) {
        const outsider = studentIds[course.indices[(j + 3) % course.indices.length]];
        const checkedInAt = addMinutes(startsAt, 8 + j);
        run(
          `INSERT INTO attendance_records
            (session_id, student_id, university_id, status, verification, checked_in_at, latitude, longitude,
             accuracy_m, distance_m, reason, integrity_score, ip)
           VALUES (?, ?, ?, 'rejected', 'rejected', ?, ?, ?, ?, ?, ?, 0, '203.0.113.24')`,
          sessionId,
          outsider,
          universityId,
          checkedInAt.toISOString(),
          course.venue.latitude + 0.004,
          course.venue.longitude + 0.003,
          9,
          512,
          "Outside geofence by 462 m",
        );
      }
    }
  }

  const liveWindow = activeWindow();
  const liveSessionId = makeSession({
    courseCode: "CS 301",
    lecturerId: amaraId,
    venue: venueRows["Lecture Hall A"],
    startsAt: liveWindow.startsAt,
    endsAt: liveWindow.endsAt,
    status: "active",
    lateAfter: 10,
    refresh: 20,
  });
  sessionCoords.set(liveSessionId, venueRows["Lecture Hall A"]);
  for (const [index, status, accuracy, distance] of [
    [1, "present", 7, 18],
    [2, "flagged", 44, 49],
    [3, "present", 4, 6],
    [7, "late", 11, 31],
  ]) {
    addRecord({
      sessionId: liveSessionId,
      studentId: studentIds[index],
      status,
      verification: status === "flagged" ? "flagged" : "verified",
      checkedInAt: addMinutes(liveWindow.startsAt, 2 + index),
      distance,
      accuracy,
      reason: status === "flagged" ? "GPS uncertainty near the geofence boundary" : null,
      integrity: status === "flagged" ? 74 : 100,
      device: `seed-device-${index}`,
    });
  }

  const studentId = studentIds[0];
  const now = new Date();
  const notifications = [
    ["success", "Attendance verified", "CS 301 · Software Engineering — you were marked present in Lecture Hall A.", "attendance", liveSessionId, "2 hours ago"],
    ["warning", "Your CS 305 attendance is 64%", "You are 11 percentage points below the 75% requirement. Attend the next two sessions to get back on track.", "course", String(courseRows["CS 305"]), "1 day ago"],
    ["info", "New session starting", "Dr. Amara Mensah started a CS 301 attendance session at Lecture Hall A. It closes in 60 minutes.", "session", liveSessionId, "4 minutes ago"],
    ["info", "Monthly attendance summary", "You attended 8 of 10 sessions across your courses last month. View your full history for details.", null, null, "5 days ago"],
  ];
  for (const [type, title, body, entityType, entityId, ago] of notifications) {
    const createdAt = new Date(now.getTime() - (ago.includes("day") ? 86400000 : ago.includes("hour") ? 7200000 : 240000));
    run(
      `INSERT INTO notifications (university_id, user_id, type, title, body, entity_type, entity_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      universityId,
      studentId,
      type,
      title,
      body,
      entityType,
      entityId,
      createdAt.toISOString(),
    );
  }

  run("INSERT INTO policies (university_id, default_radius_m, qr_refresh_seconds) VALUES (?, 250, 600)", universityId);

  const audits = [
    ["session.started", "attendance_session", liveSessionId, "CS 301 attendance session started at Lecture Hall A", 0],
    ["attendance.flagged", "attendance_record", "2", "Flagged check-in · GPS uncertainty near boundary", 3],
    ["venue.created", "venue", String(venueRows["Seminar Room B"].id), "Seminar Room B registered with a 30 m geofence", 60],
    ["policy.updated", "policies", String(universityId), "Minimum attendance set to 75% · device binding enabled", 1440],
    ["report.exported", "report", "CS301", "CS 301 attendance report exported as PDF", 2880],
    ["user.created", "user", String(amaraId), "Lecturer account created for Dr. Amara Mensah", 4320],
  ];
  for (const [action, entityType, entityId, details, minutesAgo] of audits) {
    const createdAt = new Date(now.getTime() - minutesAgo * 60_000);
    run(
      `INSERT INTO audit_logs (university_id, actor_id, actor_name, action, entity_type, entity_id, details, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '127.0.0.1', ?)`,
      universityId,
      adminId,
      "Nana Adjei",
      action,
      entityType,
      entityId,
      JSON.stringify({ note: details }),
      createdAt.toISOString(),
    );
  }

  return {
    universityId,
    adminId,
    lecturerId: amaraId,
    studentId,
    password: DEMO_PASSWORD,
    liveSessionId,
  };
}

export function seedIfEmpty({ force = false } = {}) {
  const count = one("SELECT COUNT(*) AS count FROM universities").count;
  if (count > 0 && !force) return { seeded: false };
  transaction(() => {
    if (force) resetDatabase();
    seed();
  });
  return { seeded: true };
}

if (process.argv[1] && process.argv[1].endsWith("seed.js")) {
  const force = process.argv.includes("--force");
  const result = seedIfEmpty({ force });
  console.log(result.seeded ? "Acadience demo data seeded." : "Database already contains data.");
}




