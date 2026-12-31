import express from "express";
import { all, one, run, audit, getPolicies, transaction } from "../db.js";
import { requireAuth, requireRole, clientIp, hashPassword, publicUser, signImpersonationToken } from "../auth.js";
import { requirePermission } from "../access.js";
import { seedDepartments } from "../departments.js";
import { exportDatabaseSnapshot } from "../backup.js";
import { normalizeGhanaPhone, localGhanaPhone } from "../sms.js";
import { runMaintenance } from "../maintenance.js";
import {
  courseMetrics,
  getSession,
  percent,
  reportFor,
  SESSION_SELECT,
  sessionSummary,
} from "../services.js";

export const adminRouter = express.Router();
adminRouter.use((req, res, next) => {
  if (!req.path.startsWith("/admin")) return next();
  return requireAuth(req, res, () => requireRole("admin")(req, res, () => requirePermission("admin:access")(req, res, next)));
});

function scopedUniversityId(req, { allowAll = false, fromBody = false } = {}) {
  if (!req.user.is_platform_admin) return req.user.university_id;
  const raw = fromBody ? req.body?.universityId ?? req.query?.universityId : req.query?.universityId;
  if (raw === "all" && allowAll) return null;
  if (raw !== undefined && raw !== null && raw !== "") {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return allowAll ? null : req.user.university_id;
}

function mapAudit(row) {
  let details = null;
  if (row.details) {
    try {
      details = JSON.parse(row.details);
    } catch {
      details = { note: row.details };
    }
  }
  return {
    id: row.id,
    action: row.action,
    actorId: row.actor_id,
    actorName: row.actor_name || "System",
    entityType: row.entity_type,
    entityId: row.entity_id,
    details,
    ip: row.ip,
    createdAt: row.created_at,
  };
}

function platformTenants(universityId = null) {
  const now = new Date().toISOString();
  return all(
    `SELECT un.id, un.name, un.short_name AS shortName, un.slug, un.domain, un.tenant_type AS tenantType, un.owner_user_id AS ownerUserId, un.logo_url AS logoUrl, un.shard_key AS shardKey, un.created_at AS createdAt,
       (SELECT COUNT(*) FROM users u WHERE u.university_id = un.id AND u.role = 'student' AND u.active = 1) AS students,
       (SELECT COUNT(*) FROM users u WHERE u.university_id = un.id AND u.role = 'lecturer' AND u.active = 1) AS lecturers,
       (SELECT COUNT(*) FROM users u WHERE u.university_id = un.id AND u.role = 'admin' AND u.active = 1) AS admins,
       (SELECT COUNT(*) FROM users u WHERE u.university_id = un.id AND u.active = 1) AS activeUsers,
       (SELECT COUNT(*) FROM users u WHERE u.university_id = un.id AND u.verified = 1) AS verifiedUsers,
       (SELECT COUNT(*) FROM courses c WHERE c.university_id = un.id) AS classes,
       (SELECT COUNT(*) FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE c.university_id = un.id) AS enrolments,
       (SELECT COUNT(*) FROM attendance_sessions s WHERE s.university_id = un.id) AS sessions,
       (SELECT COUNT(*) FROM attendance_sessions s WHERE s.university_id = un.id AND s.status = 'active' AND s.ends_at > ?) AS activeSessions,
       (SELECT COUNT(*) FROM attendance_records r WHERE r.university_id = un.id) AS records,
       (SELECT COUNT(*) FROM attendance_records r WHERE r.university_id = un.id AND r.status = 'flagged') AS flagged,
       (SELECT COUNT(*) FROM attendance_records r WHERE r.university_id = un.id AND r.status IN ('present','late','flagged')) AS accepted,
       (SELECT COUNT(*) FROM issues i WHERE i.university_id = un.id AND i.status <> 'resolved') AS openIssues,
       (SELECT MAX(a.created_at) FROM audit_logs a WHERE a.university_id = un.id) AS lastActivity
     FROM universities un
     ${universityId ? "WHERE un.id = ?" : ""}
     ORDER BY un.name`,
    ...(universityId ? [now, universityId] : [now]),
  ).map((tenant) => ({
    ...tenant,
    attendanceRate: Number(tenant.sessions) && Number(tenant.activeUsers)
      ? Math.round((Number(tenant.accepted) / Math.max(1, Number(tenant.sessions) * Math.max(1, Number(tenant.students)))) * 100)
      : 0,
  }));
}

adminRouter.get("/admin/overview", (req, res) => {
  const universityId = req.user.university_id;
  const platform = Boolean(req.user.is_platform_admin);
  const policy = getPolicies(universityId);
  const count = (sql, ...params) => Number(one(sql, ...params).count || 0);
  const counts = {
    students: count(platform ? "SELECT COUNT(*) AS count FROM users WHERE role = 'student' AND active = 1" : "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND role = 'student' AND active = 1", ...(platform ? [] : [universityId])),
    lecturers: count(platform ? "SELECT COUNT(*) AS count FROM users WHERE role = 'lecturer' AND active = 1" : "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND role = 'lecturer' AND active = 1", ...(platform ? [] : [universityId])),
    courses: count(platform ? "SELECT COUNT(*) AS count FROM courses" : "SELECT COUNT(*) AS count FROM courses WHERE university_id = ?", ...(platform ? [] : [universityId])),
    departments: count(platform ? "SELECT COUNT(*) AS count FROM departments" : "SELECT COUNT(*) AS count FROM departments WHERE university_id = ?", ...(platform ? [] : [universityId])),
    venues: count(platform ? "SELECT COUNT(*) AS count FROM venues" : "SELECT COUNT(*) AS count FROM venues WHERE university_id = ?", ...(platform ? [] : [universityId])),
    activeUsers: count(platform ? "SELECT COUNT(*) AS count FROM users WHERE active = 1" : "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND active = 1", ...(platform ? [] : [universityId])),
    liveSessions: count(platform ? "SELECT COUNT(*) AS count FROM attendance_sessions WHERE status = 'active' AND ends_at > ?" : "SELECT COUNT(*) AS count FROM attendance_sessions WHERE university_id = ? AND status = 'active' AND ends_at > ?", ...(platform ? [new Date().toISOString()] : [universityId, new Date().toISOString()])),
  };
  const departments = all(
    platform ? "SELECT * FROM departments ORDER BY name" : "SELECT * FROM departments WHERE university_id = ? ORDER BY name",
    ...(platform ? [] : [universityId]),
  ).map((department) => {
    const courses = all(
      platform ? "SELECT id FROM courses WHERE department_id = ?" : "SELECT id FROM courses WHERE department_id = ? AND university_id = ?",
      ...(platform ? [department.id] : [department.id, universityId]),
    ).map((course) => courseMetrics(course.id, policy.min_attendance));
    const accepted = courses.reduce((sum, course) => sum + course.accepted, 0);
    const slots = courses.reduce((sum, course) => sum + course.totalSlots, 0);
    return {
      id: department.id,
      name: department.name,
      code: department.code,
      courses: courses.length,
      students: one(
        platform
          ? `SELECT COUNT(DISTINCT e.student_id) AS count FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE c.department_id = ?`
          : `SELECT COUNT(DISTINCT e.student_id) AS count FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE c.department_id = ? AND c.university_id = ?`,
        ...(platform ? [department.id] : [department.id, universityId]),
      ).count,
      rate: percent(accepted, slots),
    };
  });
  const report = reportFor({ universityId: platform ? null : universityId, minAttendance: policy.min_attendance });
  const liveSessions = all(
    platform
      ? `${SESSION_SELECT} WHERE s.status = 'active' AND s.ends_at > ? ORDER BY s.starts_at DESC`
      : `${SESSION_SELECT} WHERE s.university_id = ? AND s.status = 'active' AND s.ends_at > ? ORDER BY s.starts_at DESC`,
    ...(platform ? [new Date().toISOString()] : [universityId, new Date().toISOString()]),
  ).map((row) => sessionSummary(row));
  const recentAudit = all(
    platform
      ? "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 5"
      : "SELECT * FROM audit_logs WHERE university_id = ? ORDER BY created_at DESC LIMIT 5",
    ...(platform ? [] : [universityId]),
  ).map(mapAudit);
  counts.verified = count(platform ? "SELECT COUNT(*) AS count FROM users WHERE role <> 'admin' AND verified = 1" : "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND role <> 'admin' AND verified = 1", ...(platform ? [] : [universityId]));
  counts.unverified = count(platform ? "SELECT COUNT(*) AS count FROM users WHERE role <> 'admin' AND verified = 0" : "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND role <> 'admin' AND verified = 0", ...(platform ? [] : [universityId]));
  counts.inactive = count(platform ? "SELECT COUNT(*) AS count FROM users WHERE active = 0" : "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND active = 0", ...(platform ? [] : [universityId]));
  counts.deviceBound = count(platform ? "SELECT COUNT(DISTINCT user_id) AS count FROM devices" : "SELECT COUNT(DISTINCT d.user_id) AS count FROM devices d JOIN users u ON u.id = d.user_id WHERE u.university_id = ?", ...(platform ? [] : [universityId]));
  counts.enrollments = count(platform ? "SELECT COUNT(*) AS count FROM enrollments" : "SELECT COUNT(*) AS count FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE c.university_id = ?", ...(platform ? [] : [universityId]));
  counts.openIssues = count(platform ? "SELECT COUNT(*) AS count FROM issues WHERE status <> 'resolved'" : "SELECT COUNT(*) AS count FROM issues WHERE university_id = ? AND status <> 'resolved'", ...(platform ? [] : [universityId]));
  const recentUsers = all(
    platform
      ? `SELECT u.id, u.full_name AS fullName, u.email, u.role, u.active, u.verified, u.created_at AS createdAt
           FROM users u ORDER BY u.created_at DESC LIMIT 6`
      : `SELECT u.id, u.full_name AS fullName, u.email, u.role, u.active, u.verified, u.created_at AS createdAt
           FROM users u WHERE u.university_id = ? ORDER BY u.created_at DESC LIMIT 6`,
    ...(platform ? [] : [universityId]),
  );
  const attentionUsers = all(
    platform
      ? `SELECT u.id, u.full_name AS fullName, u.email, u.role, u.active, u.verified
           FROM users u WHERE u.role <> 'admin' AND (u.active = 0 OR u.verified = 0)
          ORDER BY u.created_at DESC LIMIT 6`
      : `SELECT u.id, u.full_name AS fullName, u.email, u.role, u.active, u.verified
           FROM users u WHERE u.university_id = ? AND u.role <> 'admin' AND (u.active = 0 OR u.verified = 0)
          ORDER BY u.created_at DESC LIMIT 6`,
    ...(platform ? [] : [universityId]),
  );
  const managementCourses = all(
    platform
      ? `SELECT c.id, c.code, c.name, c.level, u.full_name AS lecturerName,
                (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enrolled
           FROM courses c LEFT JOIN users u ON u.id = c.lecturer_id
          ORDER BY c.code`
      : `SELECT c.id, c.code, c.name, c.level, u.full_name AS lecturerName,
                (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enrolled
           FROM courses c LEFT JOIN users u ON u.id = c.lecturer_id
          WHERE c.university_id = ?
          ORDER BY c.code`,
    ...(platform ? [] : [universityId]),
  );
  res.json({
    counts,
    recentUsers,
    attentionUsers,
    courses: managementCourses,
    tenants: platformTenants(platform ? null : universityId),
    overview: {
      avgAttendance: report.overallRate,
      flaggedRate: report.flaggedRate,
      sessionsConducted: report.sessionsConducted,
      studentsTracked: report.studentsTracked,
    },
    departments,
    trend: report.trend,
    topCourses: report.courses
      .slice()
      .sort((a, b) => b.attendanceRate - a.attendanceRate)
      .slice(0, 5),
    liveSessions,
    recentAudit,
    policy: { minAttendance: policy.min_attendance },
    platform,
  });
});

adminRouter.get("/admin/users", (req, res) => {
  const role = ["student", "lecturer", "admin"].includes(req.query.role) ? req.query.role : null;
  const q = String(req.query.q || "").trim();
  const platform = Boolean(req.user.is_platform_admin);
  const requestedUniversityId = Number(req.query.universityId);
  const scopedUniversityId = platform && requestedUniversityId ? requestedUniversityId : req.user.university_id;
  const params = [scopedUniversityId];
  let where = "u.university_id = ?";
  if (role) {
    where += " AND u.role = ?";
    params.push(role);
  }
  if (q) {
    where += " AND (u.full_name LIKE ? OR u.email LIKE ? OR u.student_id LIKE ? OR u.staff_id LIKE ?)";
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const users = all(
    `SELECT u.*, d.name AS department_name, d.code AS department_code,
            un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
            (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = u.id) AS course_count,
            (SELECT label FROM devices dv WHERE dv.user_id = u.id ORDER BY dv.created_at DESC LIMIT 1) AS device_label,
            (SELECT device_id FROM devices dv WHERE dv.user_id = u.id ORDER BY dv.created_at DESC LIMIT 1) AS device_id
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       JOIN universities un ON un.id = u.university_id
      WHERE ${where}
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'lecturer' THEN 1 ELSE 2 END, u.full_name`,
    ...params,
  ).map((row) => ({
    ...publicUser(row),
    createdAt: row.created_at,
    courseCount: Number(row.course_count || 0),
    deviceLabel: row.device_label || null,
    deviceId: row.device_id || null,
  }));
  const summary = {
    total: users.length,
    students: users.filter((user) => user.role === "student").length,
    lecturers: users.filter((user) => user.role === "lecturer").length,
    admins: users.filter((user) => user.role === "admin").length,
  };
  res.json({ users, summary });
});

adminRouter.post("/admin/users", (req, res) => {
  const { fullName, email, role, departmentId, studentId, staffId, password, title } = req.body || {};
  const cleanName = String(fullName || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanName.length < 3) return res.status(400).json({ error: "Enter the user’s full name." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return res.status(400).json({ error: "Enter a valid email." });
  if (!["student", "lecturer", "admin"].includes(role)) return res.status(400).json({ error: "Choose a valid role." });
  if (one("SELECT id FROM users WHERE email = ? COLLATE NOCASE", cleanEmail)) {
    return res.status(409).json({ error: "A user with that email already exists." });
  }
  const department = role === "admin" || !departmentId
    ? null
    : one("SELECT * FROM departments WHERE id = ? AND university_id = ?", Number(departmentId), req.user.university_id);
  const initialPassword = String(password || "Acadience123!");
  if (initialPassword.length < 8) return res.status(400).json({ error: "Use a temporary password with at least 8 characters." });
  const result = run(
    `INSERT INTO users (university_id, department_id, role, email, password_hash, full_name, student_id, staff_id, title, verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    req.user.university_id,
    department?.id || null,
    role,
    cleanEmail,
    hashPassword(initialPassword),
    cleanName,
    role === "student" ? String(studentId || "").trim() || null : null,
    null,
    role === "lecturer" ? String(title || "Dr.").trim() : null,
  );
  const user = one("SELECT * FROM users WHERE id = ?", Number(result.lastInsertRowid));
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "user.created",
    entityType: "user",
    entityId: user.id,
    details: { role, email: cleanEmail, temporaryPassword: true },
    ip: clientIp(req),
  });
  res.status(201).json({
    user: {
      ...publicUser({
        ...user,
        university_name: req.user.university_name,
        university_short: req.user.university_short,
        university_domain: req.user.university_domain,
      }),
      temporaryPassword: initialPassword,
    },
  });
});

adminRouter.get("/admin/users/:id", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const row = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ? ${platform ? "" : "AND u.university_id = ?"}`,
    ...(platform ? [Number(req.params.id)] : [Number(req.params.id), req.user.university_id]),
  );
  if (!row) return res.status(404).json({ error: "User not found." });
  const devices = all("SELECT device_id, label, created_at FROM devices WHERE user_id = ? ORDER BY created_at DESC", row.id);
  const courses = row.role === "student"
    ? all(
        `SELECT c.id, c.code, c.name, c.level,
                (SELECT COUNT(*) FROM attendance_records r WHERE r.student_id = ? AND r.session_id IN (SELECT id FROM attendance_sessions WHERE course_id = c.id)) AS attended
           FROM enrollments e JOIN courses c ON c.id = e.course_id
          WHERE e.student_id = ? ORDER BY c.code`,
        row.id, row.id,
      )
    : all("SELECT id, code, name, level FROM courses WHERE lecturer_id = ? ORDER BY code", row.id);
  const attendance = row.role === "student"
    ? one(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS attended,
                SUM(CASE WHEN status = 'flagged' THEN 1 ELSE 0 END) AS flagged
           FROM attendance_records WHERE student_id = ?`,
        row.id,
      )
    : null;
  res.json({
    user: publicUser(row),
    devices: devices.map((device) => ({ deviceId: device.device_id, label: device.label, createdAt: device.created_at })),
    courses,
    attendance: attendance ? {
      total: Number(attendance.total || 0),
      attended: Number(attendance.attended || 0),
      flagged: Number(attendance.flagged || 0),
      rate: attendance.total ? Math.round((Number(attendance.attended || 0) / Number(attendance.total)) * 100) : 0,
    } : null,
  });
});

adminRouter.post("/admin/users/:id/impersonate", (req, res) => {
  if (!req.user.is_platform_admin) {
    return res.status(403).json({ error: "Only the platform developer can open a user workspace." });
  }
  const target = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ? AND u.role <> 'admin'`,
    Number(req.params.id),
  );
  if (!target) return res.status(404).json({ error: "User not found." });
  if (!target.active) return res.status(400).json({ error: "Reactivate this account before opening its workspace." });
  const token = signImpersonationToken(target, req.user.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "user.impersonated",
    entityType: "user",
    entityId: target.id,
    details: { target: target.email, role: target.role },
    ip: clientIp(req),
  });
  res.json({
    accessToken: token,
    expiresIn: 15 * 60,
    user: { ...publicUser(target), impersonatedBy: req.user.id },
    actor: { id: req.user.id, fullName: req.user.full_name, email: req.user.email },
  });
});

adminRouter.patch("/admin/users/:id", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const user = one(
    `SELECT * FROM users WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.params.id)] : [Number(req.params.id), req.user.university_id]),
  );
  if (!user) return res.status(404).json({ error: "User not found." });
  if (user.is_platform_admin && !platform) {
    return res.status(403).json({ error: "You cannot modify a platform administrator account." });
  }
  const body = req.body || {};
  const nextRole = ["student", "lecturer", "admin"].includes(body.role) ? body.role : user.role;
  if (nextRole === "admin" && user.role !== "admin" && !platform) {
    return res.status(403).json({ error: "Only the platform administrator can grant admin roles." });
  }
  const active = body.active === undefined ? user.active : body.active ? 1 : 0;
  if (user.id === req.user.id && (!active || nextRole !== "admin")) {
    return res.status(400).json({ error: "You cannot remove access from your own platform account." });
  }
  const fullName = String(body.fullName ?? user.full_name).trim();
  const email = String(body.email ?? user.email).trim().toLowerCase();
  if (fullName.length < 3) return res.status(400).json({ error: "Enter the user’s full name." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email." });
  if (one("SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id <> ?", email, user.id)) {
    return res.status(409).json({ error: "Another account already uses that email." });
  }
  const targetUniversityId = platform && body.universityId !== undefined ? Number(body.universityId) : user.university_id;
  const targetUniversity = one("SELECT id, shard_key FROM universities WHERE id = ?", targetUniversityId);
  if (!targetUniversity) return res.status(400).json({ error: "Choose a valid institution." });
  let departmentId = nextRole === "admin" ? null : body.departmentId === undefined ? user.department_id : Number(body.departmentId) || null;
  if (departmentId) {
    const department = one("SELECT id FROM departments WHERE id = ? AND university_id = ?", departmentId, targetUniversityId);
    if (!department) return res.status(400).json({ error: "Choose a department from that institution." });
    departmentId = department.id;
  }
  const studentId = nextRole === "student" ? String(body.studentId ?? user.student_id ?? "").trim() || null : null;
  const title = nextRole === "lecturer" ? String(body.title ?? user.title ?? "").trim() || null : null;
  const verified = body.verified === undefined ? user.verified : body.verified ? 1 : 0;
  const requestedPhone = body.phone === undefined ? user.phone : normalizeGhanaPhone(body.phone);
  if (body.phone !== undefined && !requestedPhone) return res.status(400).json({ error: "Enter a valid Ghana phone number." });
  const phone = localGhanaPhone(requestedPhone) || user.phone;
  const phoneVerified = body.phoneVerified === undefined ? user.phone_verified : body.phoneVerified ? 1 : 0;
  const password = body.password === undefined || body.password === "" ? null : String(body.password);
  if (password && password.length < 8) return res.status(400).json({ error: "Use a password with at least 8 characters." });
  run(
    `UPDATE users SET university_id = ?, shard_key = ?, full_name = ?, email = ?, role = ?, department_id = ?, student_id = ?, title = ?, verified = ?, active = ?, phone = ?, phone_verified = ?${password ? ", password_hash = ?, token_version = COALESCE(token_version, 1) + 1" : ""}
      WHERE id = ?`,
    targetUniversityId,
    targetUniversity.shard_key || null,
    fullName,
    email,
    nextRole,
    departmentId,
    studentId,
    title,
    verified,
    active,
    phone,
    phoneVerified,
    ...(password ? [hashPassword(password)] : []),
    user.id,
  );
  if (targetUniversityId !== user.university_id || body.repairTenant === true) {
    transaction(() => {
      if (nextRole === "lecturer") {
        const courses = all("SELECT * FROM courses WHERE lecturer_id = ?", user.id);
        for (const course of courses) {
          const oldDepartment = course.department_id
            ? one("SELECT code FROM departments WHERE id = ?", course.department_id)
            : null;
          const targetDepartment = oldDepartment
            ? one("SELECT id FROM departments WHERE university_id = ? AND code = ?", targetUniversityId, oldDepartment.code)
            : null;
          run(
            "UPDATE courses SET university_id = ?, department_id = ? WHERE id = ?",
            targetUniversityId,
            targetDepartment?.id || null,
            course.id,
          );
          run(
            "DELETE FROM enrollments WHERE course_id = ? AND student_id NOT IN (SELECT id FROM users WHERE university_id = ?)",
            course.id,
            targetUniversityId,
          );
          run(
            "DELETE FROM attendance_records WHERE session_id IN (SELECT id FROM attendance_sessions WHERE course_id = ?) AND student_id NOT IN (SELECT id FROM users WHERE university_id = ?)",
            course.id,
            targetUniversityId,
          );
          run("UPDATE attendance_sessions SET university_id = ? WHERE course_id = ?", targetUniversityId, course.id);
          run(
            "UPDATE attendance_records SET university_id = ? WHERE session_id IN (SELECT id FROM attendance_sessions WHERE course_id = ?)",
            targetUniversityId,
            course.id,
          );
        }
      } else if (nextRole === "student") {
        run(
          "DELETE FROM enrollments WHERE student_id = ? AND course_id NOT IN (SELECT id FROM courses WHERE university_id = ?)",
          user.id,
          targetUniversityId,
        );
        run(
          "DELETE FROM attendance_records WHERE student_id = ? AND session_id IN (SELECT s.id FROM attendance_sessions s JOIN courses c ON c.id = s.course_id WHERE c.university_id <> ?)",
          user.id,
          targetUniversityId,
        );
      }
    });
  }

  audit({
    universityId: targetUniversityId,
    actorId: platform && req.user.university_id !== targetUniversityId ? null : req.user.id,
    actorName: req.user.full_name,
    action: password ? "user.password_reset_by_admin" : "user.updated",
    entityType: "user",
    entityId: user.id,
    details: { name: fullName, role: nextRole, active: Boolean(active), verified: Boolean(verified) },
    ip: clientIp(req),
  });
  const updated = one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain, un.logo_url AS university_logo, un.shard_key AS shard_key,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ?`,
    user.id,
  );
  res.json({ ok: true, user: publicUser(updated), temporaryPassword: password || undefined });
});

adminRouter.delete("/admin/users/:id/device", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const user = one(
    `SELECT * FROM users WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.params.id)] : [Number(req.params.id), req.user.university_id]),
  );
  if (!user) return res.status(404).json({ error: "User not found." });
  const removed = run("DELETE FROM devices WHERE user_id = ?", user.id);
  audit({
    universityId: targetUniversityId,
    actorId: platform && req.user.university_id !== targetUniversityId ? null : req.user.id,
    actorName: req.user.full_name,
    action: "device.reset",
    entityType: "user",
    entityId: user.id,
    details: { name: user.full_name, devicesRemoved: Number(removed.changes || 0) },
    ip: clientIp(req),
  });
  res.json({ ok: true, removed: Number(removed.changes || 0) });
});

adminRouter.get("/admin/enrollments", (req, res) => {
  const universityId = scopedUniversityId(req);
  const courses = all(
    `SELECT c.id, c.code, c.name, c.level, d.name AS department_name, d.code AS department_code,
            (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enrolled
       FROM courses c LEFT JOIN departments d ON d.id = c.department_id
      WHERE c.university_id = ? ORDER BY d.name, c.code`,
    universityId,
  ).map((course) => ({
    ...course,
    department_name: course.department_name || "Unassigned department",
    department_code: course.department_code || "-",
  }));
  const students = all(
    "SELECT id, full_name, student_id, email FROM users WHERE university_id = ? AND role = 'student' AND active = 1 ORDER BY full_name",
    universityId,
  ).map((row) => ({ id: row.id, fullName: row.full_name, studentId: row.student_id, email: row.email }));
  res.json({ courses, students, universityId });
});

adminRouter.post("/admin/enrollments", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const course = one(
    `SELECT * FROM courses WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.body?.courseId)] : [Number(req.body?.courseId), req.user.university_id]),
  );
  if (!course) return res.status(404).json({ error: "Course or student not found." });
  const student = one(
    "SELECT * FROM users WHERE id = ? AND university_id = ? AND role = 'student'",
    Number(req.body?.studentId),
    course.university_id,
  );
  if (!student) return res.status(404).json({ error: "Course or student not found." });
  if (one("SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?", course.id, student.id)) {
    return res.status(409).json({ error: "That student is already enrolled in the course." });
  }
  const result = run(
    "INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)",
    course.id,
    student.id,
  );
  audit({
    universityId: course.university_id,
    actorId: platform && req.user.university_id !== course.university_id ? null : req.user.id,
    actorName: req.user.full_name,
    action: "enrollment.created",
    entityType: "enrollment",
    entityId: result.lastInsertRowid,
    details: { course: course.code, student: student.full_name },
    ip: clientIp(req),
  });
  res.status(201).json({ ok: true });
});

adminRouter.delete("/admin/enrollments/:courseId/:studentId", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const course = one(
    `SELECT * FROM courses WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.params.courseId)] : [Number(req.params.courseId), req.user.university_id]),
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  const result = run(
    "DELETE FROM enrollments WHERE course_id = ? AND student_id = ?",
    course.id,
    Number(req.params.studentId),
  );
  audit({
    universityId: course.university_id,
    actorId: platform && req.user.university_id !== course.university_id ? null : req.user.id,
    actorName: req.user.full_name,
    action: "enrollment.removed",
    entityType: "course",
    entityId: course.id,
    details: { studentId: req.params.studentId },
    ip: clientIp(req),
  });
  res.json({ ok: true, removed: result.changes > 0 });
});

adminRouter.get("/admin/courses/:courseId/roster", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const course = one(
    `SELECT c.*, u.full_name AS lecturer_name FROM courses c
       LEFT JOIN users u ON u.id = c.lecturer_id
      WHERE c.id = ? ${platform ? "" : "AND c.university_id = ?"}`,
    ...(platform ? [Number(req.params.courseId)] : [Number(req.params.courseId), req.user.university_id]),
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  const enrolled = all(
    `SELECT u.id, u.full_name AS fullName, u.email, u.student_id AS studentId, u.verified, u.active
       FROM enrollments e JOIN users u ON u.id = e.student_id
      WHERE e.course_id = ? ORDER BY u.full_name`,
    course.id,
  );
  const available = all(
    `SELECT u.id, u.full_name AS fullName, u.email, u.student_id AS studentId, u.verified, u.active
       FROM users u
      WHERE u.university_id = ? AND u.role = 'student' AND u.active = 1
        AND u.id NOT IN (SELECT student_id FROM enrollments WHERE course_id = ?)
      ORDER BY u.full_name`,
    course.university_id,
    course.id,
  );
  res.json({
    course: { id: course.id, code: course.code, name: course.name, level: course.level, lecturerName: course.lecturer_name, enrolled: enrolled.length },
    enrolled,
    available,
  });
});

adminRouter.post("/admin/courses/:courseId/students", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const course = one(
    `SELECT * FROM courses WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.params.courseId)] : [Number(req.params.courseId), req.user.university_id]),
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  const ids = Array.isArray(req.body?.studentIds) ? [...new Set(req.body.studentIds.map(Number).filter(Number.isInteger))] : [];
  if (!ids.length) return res.status(400).json({ error: "Choose at least one student." });
  let added = 0;
  for (const id of ids) {
    const student = one(
      "SELECT id FROM users WHERE id = ? AND university_id = ? AND role = 'student' AND active = 1",
      id,
      course.university_id,
    );
    if (!student) continue;
    if (one("SELECT id FROM enrollments WHERE course_id = ? AND student_id = ?", course.id, id)) continue;
    run("INSERT INTO enrollments (course_id, student_id) VALUES (?, ?)", course.id, id);
    added += 1;
  }
  audit({
    universityId: course.university_id,
    actorId: platform && req.user.university_id !== course.university_id ? null : req.user.id,
    actorName: req.user.full_name,
    action: "enrollment.bulk_added",
    entityType: "course",
    entityId: course.id,
    details: { course: course.code, added },
    ip: clientIp(req),
  });
  res.json({ ok: true, added });
});

adminRouter.get("/admin/venues", (req, res) => {
  const universityId = scopedUniversityId(req);
  const venues = all(
    `SELECT v.*,
            (SELECT COUNT(*) FROM attendance_sessions s WHERE s.venue_id = v.id) AS session_count
       FROM venues v WHERE v.university_id = ? ORDER BY v.name`,
    universityId,
  ).map((row) => ({
    id: row.id,
    universityId: row.university_id,
    name: row.name,
    building: row.building,
    latitude: row.latitude,
    longitude: row.longitude,
    defaultRadius: row.default_radius,
    sessionCount: Number(row.session_count || 0),
    createdAt: row.created_at,
  }));
  res.json({ venues, universityId });
});

function venuePayload(body) {
  const name = String(body?.name || "").trim();
  const latitude = body?.latitude === "" || body?.latitude == null ? NaN : Number(body.latitude);
  const longitude = body?.longitude === "" || body?.longitude == null ? NaN : Number(body.longitude);
  const rawRadius = body?.defaultRadius;
  const radius = rawRadius === undefined || rawRadius === null || rawRadius === "" ? 250 : Number(rawRadius);
  if (name.length < 2) return { error: "Enter a venue name." };
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90) return { error: "Enter a valid latitude." };
  if (!Number.isFinite(longitude) || Math.abs(longitude) > 180) return { error: "Enter a valid longitude." };
  if (!Number.isFinite(radius) || radius < 15 || radius > 300) return { error: "Choose a geofence radius between 15 and 300 metres." };
  return {
    name,
    building: String(body?.building || "").trim() || null,
    latitude,
    longitude,
    radius: Math.round(radius),
  };
}

adminRouter.post("/admin/venues", (req, res) => {
  const payload = venuePayload(req.body);
  if (payload.error) return res.status(400).json({ error: payload.error });
  const result = run(
    "INSERT INTO venues (university_id, name, building, latitude, longitude, default_radius) VALUES (?, ?, ?, ?, ?, ?)",
    req.user.university_id,
    payload.name,
    payload.building,
    payload.latitude,
    payload.longitude,
    payload.radius,
  );
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "venue.created",
    entityType: "venue",
    entityId: result.lastInsertRowid,
    details: { name: payload.name, radius: payload.radius },
    ip: clientIp(req),
  });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

adminRouter.patch("/admin/venues/:id", (req, res) => {
  const venue = one(
    "SELECT * FROM venues WHERE id = ? AND university_id = ?",
    Number(req.params.id),
    req.user.university_id,
  );
  if (!venue) return res.status(404).json({ error: "Venue not found." });
  const payload = venuePayload({ ...venue, ...req.body, defaultRadius: req.body?.defaultRadius ?? venue.default_radius });
  if (payload.error) return res.status(400).json({ error: payload.error });
  run(
    "UPDATE venues SET name = ?, building = ?, latitude = ?, longitude = ?, default_radius = ? WHERE id = ?",
    payload.name,
    payload.building,
    payload.latitude,
    payload.longitude,
    payload.radius,
    venue.id,
  );
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "venue.updated",
    entityType: "venue",
    entityId: venue.id,
    details: { name: payload.name, radius: payload.radius },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});

adminRouter.get("/admin/policies", (req, res) => {
  const policies = getPolicies(req.user.university_id);
  res.json({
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
  });
});

adminRouter.put("/admin/policies", (req, res) => {
  const body = req.body || {};
  const current = getPolicies(req.user.university_id);
  const num = (val, fallback) => (val === undefined || val === null || val === "" || !Number.isFinite(Number(val)) ? fallback : Number(val));
  const bool = (val, fallback) => (val === undefined ? (fallback ? 1 : 0) : val ? 1 : 0);
  const minAttendance = Math.min(100, Math.max(0, num(body.minAttendance, current.min_attendance ?? 75)));
  const lateWindow = Math.min(60, Math.max(0, num(body.lateWindowMin, current.late_window_min ?? 10)));
  const qrRefresh = Math.min(3600, Math.max(10, num(body.qrRefreshSeconds, current.qr_refresh_seconds ?? 600)));
  const radius = Math.min(300, Math.max(15, num(body.defaultRadiusM, current.default_radius_m ?? 250)));
  const accuracy = Math.min(150, Math.max(5, num(body.minGpsAccuracyM, current.min_gps_accuracy_m ?? 30)));
  run(
    `UPDATE policies SET min_attendance = ?, late_window_min = ?, qr_refresh_seconds = ?, default_radius_m = ?,
        min_gps_accuracy_m = ?, flag_uncertain_gps = ?, device_binding = ?, selfie_verification = ?,
        notify_below_threshold = ?, notify_session_events = ?
      WHERE university_id = ?`,
    Math.round(minAttendance),
    Math.round(lateWindow),
    Math.round(qrRefresh),
    Math.round(radius),
    Math.round(accuracy),
    bool(body.flagUncertainGps, current.flag_uncertain_gps),
    bool(body.deviceBinding, current.device_binding),
    bool(body.selfieVerification, current.selfie_verification),
    bool(body.notifyBelowThreshold, current.notify_below_threshold),
    bool(body.notifySessionEvents, current.notify_session_events),
    req.user.university_id,
  );
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "policy.updated",
    entityType: "policies",
    entityId: req.user.university_id,
    details: {
      minAttendance: Math.round(minAttendance),
      qrRefresh: Math.round(qrRefresh),
      radius: Math.round(radius),
      accuracy: Math.round(accuracy),
      deviceBinding: Boolean(body.deviceBinding),
      selfieVerification: Boolean(body.selfieVerification),
    },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});

adminRouter.get("/admin/departments", (req, res) => {
  const universityId = scopedUniversityId(req);
  const departments = all(
    `SELECT d.*, (SELECT COUNT(*) FROM courses c WHERE c.department_id = d.id) AS course_count,
            (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id) AS user_count
       FROM departments d WHERE d.university_id = ? ORDER BY d.name`,
    universityId,
  );
  res.json({ departments, universityId });
});

adminRouter.post("/admin/departments", (req, res) => {
  const name = String(req.body?.name || "").trim();
  const code = String(req.body?.code || "").trim().toUpperCase();
  if (name.length < 2 || !/^[A-Z]{2,5}$/.test(code)) {
    return res.status(400).json({ error: "Enter a department name and a 2–5 letter code." });
  }
  if (one("SELECT id FROM departments WHERE university_id = ? AND code = ?", req.user.university_id, code)) {
    return res.status(409).json({ error: "That department code already exists." });
  }
  const result = run(
    "INSERT INTO departments (university_id, name, code) VALUES (?, ?, ?)",
    req.user.university_id,
    name,
    code,
  );
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "department.created",
    entityType: "department",
    entityId: result.lastInsertRowid,
    details: { name, code },
    ip: clientIp(req),
  });
  res.status(201).json({ id: Number(result.lastInsertRowid), name, code });
});

adminRouter.get("/admin/courses", (req, res) => {
  const universityId = scopedUniversityId(req, { allowAll: true });
  const courses = all(
    `SELECT c.*, d.name AS department_name, u.full_name AS lecturer_name, un.short_name AS university_short,
            (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS enrolled,
            (SELECT COUNT(*) FROM attendance_sessions s WHERE s.course_id = c.id) AS sessions
       FROM courses c
       JOIN universities un ON un.id = c.university_id
       LEFT JOIN departments d ON d.id = c.department_id
       LEFT JOIN users u ON u.id = c.lecturer_id
      ${universityId ? "WHERE c.university_id = ?" : ""} ORDER BY c.code`,
    ...(universityId ? [universityId] : []),
  ).map((row) => ({
    id: row.id,
    universityId: row.university_id,
    universityShort: row.university_short,
    code: row.code,
    name: row.name,
    level: row.level,
    departmentName: row.department_name,
    lecturerName: row.lecturer_name,
    enrolled: Number(row.enrolled || 0),
    sessions: Number(row.sessions || 0),
    schedule: row.schedule,
    archivedAt: row.archived_at || null,
  }));
  res.json({ courses, universityId });
});

function deleteAdminCourse(req, res) {
  const platform = Boolean(req.user.is_platform_admin);
  const course = one(
    `SELECT * FROM courses WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.params.courseId)] : [Number(req.params.courseId), req.user.university_id]),
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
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
      actorId: platform && req.user.university_id !== course.university_id ? null : req.user.id,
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

adminRouter.delete("/admin/courses/:courseId", deleteAdminCourse);
adminRouter.post("/admin/courses/:courseId/delete", deleteAdminCourse);

adminRouter.post("/admin/semester/archive", (req, res) => {
  const universityId = scopedUniversityId(req, { allowAll: false });
  if (!universityId) return res.status(400).json({ error: "Select an institution to archive its semester." });
  const nowIso = new Date().toISOString();
  const ended = run(
    `UPDATE attendance_sessions
        SET status = 'ended', ended_at = COALESCE(ended_at, ?)
      WHERE university_id = ? AND status IN ('active','paused')`,
    nowIso,
    universityId,
  );
  const archived = run(
    "UPDATE courses SET archived_at = ? WHERE university_id = ? AND archived_at IS NULL",
    nowIso,
    universityId,
  );
  audit({
    universityId,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "semester.archived",
    entityType: "university",
    entityId: universityId,
    details: { archivedCourses: Number(archived.changes || 0), endedSessions: Number(ended.changes || 0) },
    ip: clientIp(req),
  });
  res.json({
    ok: true,
    archivedCourses: Number(archived.changes || 0),
    endedSessions: Number(ended.changes || 0),
    archivedAt: nowIso,
  });
});

adminRouter.post("/admin/courses/:courseId/unarchive", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const course = one(
    `SELECT * FROM courses WHERE id = ? ${platform ? "" : "AND university_id = ?"}`,
    ...(platform ? [Number(req.params.courseId)] : [Number(req.params.courseId), req.user.university_id]),
  );
  if (!course) return res.status(404).json({ error: "Course not found." });
  run("UPDATE courses SET archived_at = NULL WHERE id = ?", course.id);
  audit({
    universityId: course.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "course.unarchived",
    entityType: "course",
    entityId: course.id,
    details: { code: course.code, name: course.name },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});

adminRouter.get("/admin/maintenance/backup", (req, res) => {
  if (!req.user.is_platform_admin) return res.status(403).json({ error: "Only the platform developer can export the database." });
  res.json(exportDatabaseSnapshot({ includeSecrets: true }));
});

adminRouter.post("/admin/maintenance/clear-academics", (req, res) => {
  if (!req.user.is_platform_admin) return res.status(403).json({ error: "Only the platform developer can clear academic data." });
  if (String(req.body?.confirm || "") !== "CLEAR ACADEMIC DATA") {
    return res.status(400).json({ error: 'Send confirm: "CLEAR ACADEMIC DATA" to proceed.' });
  }
  const before = {
    attendance_records: Number(one("SELECT COUNT(*) AS count FROM attendance_records").count || 0),
    attendance_sessions: Number(one("SELECT COUNT(*) AS count FROM attendance_sessions").count || 0),
    enrollments: Number(one("SELECT COUNT(*) AS count FROM enrollments").count || 0),
    courses: Number(one("SELECT COUNT(*) AS count FROM courses").count || 0),
  };
  transaction(() => {
    run("DELETE FROM attendance_records");
    run("DELETE FROM attendance_sessions");
    run("DELETE FROM enrollments");
    run("DELETE FROM courses");
  });
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "maintenance.academics_cleared",
    entityType: "platform",
    entityId: null,
    details: before,
    ip: clientIp(req),
  });
  res.json({ ok: true, cleared: before });
});

adminRouter.get("/admin/platform", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const tenants = platformTenants(platform ? null : req.user.university_id);
  const counts = {
    tenants: tenants.length,
    users: tenants.reduce((sum, tenant) => sum + Number(tenant.activeUsers || 0), 0),
    students: tenants.reduce((sum, tenant) => sum + Number(tenant.students || 0), 0),
    lecturers: tenants.reduce((sum, tenant) => sum + Number(tenant.lecturers || 0), 0),
    classes: tenants.reduce((sum, tenant) => sum + Number(tenant.classes || 0), 0),
    sessions: tenants.reduce((sum, tenant) => sum + Number(tenant.sessions || 0), 0),
    activeSessions: tenants.reduce((sum, tenant) => sum + Number(tenant.activeSessions || 0), 0),
    flagged: tenants.reduce((sum, tenant) => sum + Number(tenant.flagged || 0), 0),
    openIssues: tenants.reduce((sum, tenant) => sum + Number(tenant.openIssues || 0), 0),
  };
  res.json({ generatedAt: new Date().toISOString(), counts, tenants, platform });
});

adminRouter.get("/admin/tenants/:id", (req, res) => {
  if (!req.user.is_platform_admin) return res.status(403).json({ error: "Only the platform developer can manage institutions." });
  const tenant = one("SELECT id, name, short_name AS shortName, slug, domain, created_at AS createdAt FROM universities WHERE id = ?", Number(req.params.id));
  if (!tenant) return res.status(404).json({ error: "Institution not found." });
  const departments = all(
    `SELECT d.id, d.name, d.code,
       (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id) AS users,
       (SELECT COUNT(*) FROM courses c WHERE c.department_id = d.id) AS classes
     FROM departments d WHERE d.university_id = ? ORDER BY d.name`,
    tenant.id,
  );
  res.json({ tenant, departments });
});

adminRouter.post("/admin/tenants", (req, res) => {
  if (!req.user.is_platform_admin) return res.status(403).json({ error: "Only the platform developer can create institutions." });
  const name = String(req.body?.name || "").trim();
  const shortName = String(req.body?.shortName || "").trim().toUpperCase().slice(0, 12);
  const domain = String(req.body?.domain || "").trim().toLowerCase().replace(/^@/, "");
  if (name.length < 2) return res.status(400).json({ error: "Enter the institution name." });
  if (!shortName) return res.status(400).json({ error: "Enter a short name." });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return res.status(400).json({ error: "Enter a valid email domain, such as university.edu." });
  if (one("SELECT id FROM universities WHERE domain = ? COLLATE NOCASE", domain)) return res.status(409).json({ error: "That domain is already used by another institution." });
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "institution";
  if (one("SELECT id FROM universities WHERE slug = ?", slug)) slug = `${slug}-${Date.now().toString(36).slice(-5)}`;
  const result = run("INSERT INTO universities (name, short_name, slug, domain) VALUES (?, ?, ?, ?)", name, shortName, slug, domain);
  const id = Number(result.lastInsertRowid);
  seedDepartments(id, run);
  audit({
    universityId: req.user.university_id, actorId: req.user.id, actorName: req.user.full_name,
    action: "tenant.created", entityType: "university", entityId: id,
    details: { name, domain, shortName }, ip: clientIp(req),
  });
  res.status(201).json({ tenant: { id, name, shortName, slug, domain }, departments: 33 });
});

adminRouter.patch("/admin/tenants/:id", (req, res) => {
  if (!req.user.is_platform_admin) return res.status(403).json({ error: "Only the platform developer can edit institutions." });
  const id = Number(req.params.id);
  const tenant = one("SELECT * FROM universities WHERE id = ?", id);
  if (!tenant) return res.status(404).json({ error: "Institution not found." });
  const name = String(req.body?.name ?? tenant.name).trim();
  const shortName = String(req.body?.shortName ?? tenant.short_name).trim().toUpperCase().slice(0, 12);
  const domain = String(req.body?.domain ?? tenant.domain).trim().toLowerCase().replace(/^@/, "");
  if (name.length < 2) return res.status(400).json({ error: "Enter the institution name." });
  if (!shortName) return res.status(400).json({ error: "Enter a short name." });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return res.status(400).json({ error: "Enter a valid email domain." });
  if (one("SELECT id FROM universities WHERE domain = ? COLLATE NOCASE AND id <> ?", domain, id)) return res.status(409).json({ error: "That domain is already used by another institution." });
  run("UPDATE universities SET name = ?, short_name = ?, domain = ? WHERE id = ?", name, shortName, domain, id);
  audit({
    universityId: req.user.university_id, actorId: req.user.id, actorName: req.user.full_name,
    action: "tenant.updated", entityType: "university", entityId: id,
    details: { name, domain, shortName }, ip: clientIp(req),
  });
  res.json({ tenant: { ...tenant, name, shortName, domain } });
});

adminRouter.post("/admin/tenants/:id/departments", (req, res) => {
  if (!req.user.is_platform_admin) return res.status(403).json({ error: "Only the platform developer can manage departments." });
  const id = Number(req.params.id);
  if (!one("SELECT id FROM universities WHERE id = ?", id)) return res.status(404).json({ error: "Institution not found." });
  const name = String(req.body?.name || "").trim();
  const code = String(req.body?.code || "").trim().toUpperCase();
  if (name.length < 2 || !/^[A-Z]{2,6}$/.test(code)) return res.status(400).json({ error: "Enter a department name and a 2–6 letter code." });
  if (one("SELECT id FROM departments WHERE university_id = ? AND code = ?", id, code)) return res.status(409).json({ error: "That department code already exists." });
  const result = run("INSERT INTO departments (university_id, name, code) VALUES (?, ?, ?)", id, name, code);
  res.status(201).json({ department: { id: Number(result.lastInsertRowid), name, code, users: 0, classes: 0 } });
});

adminRouter.get("/admin/reports", (req, res) => {
  const platform = Boolean(req.user.is_platform_admin);
  const universityId = scopedUniversityId(req, { allowAll: true });
  const policy = getPolicies(universityId || req.user.university_id);
  const report = reportFor({ universityId, minAttendance: policy.min_attendance });
  const counts = {
    students: Number(one(universityId ? "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND role = 'student' AND active = 1" : "SELECT COUNT(*) AS count FROM users WHERE role = 'student' AND active = 1", ...(universityId ? [universityId] : [])).count || 0),
    lecturers: Number(one(universityId ? "SELECT COUNT(*) AS count FROM users WHERE university_id = ? AND role = 'lecturer' AND active = 1" : "SELECT COUNT(*) AS count FROM users WHERE role = 'lecturer' AND active = 1", ...(universityId ? [universityId] : [])).count || 0),
    courses: report.courses.length,
    enrolments: report.courses.reduce((sum, course) => sum + course.enrolled, 0),
  };
  res.json({ ...report, counts, threshold: policy.min_attendance, platform, universityId });
});

adminRouter.get("/admin/audit", (req, res) => {
  const q = String(req.query.q || "").trim();
  const action = String(req.query.action || "").trim();
  const limit = Math.min(300, Math.max(1, Number(req.query.limit) || 100));
  const universityId = scopedUniversityId(req, { allowAll: true });
  const params = [];
  const clauses = [];
  if (universityId) {
    clauses.push("university_id = ?");
    params.push(universityId);
  }
  if (action) {
    clauses.push("action LIKE ?");
    params.push(`${action}%`);
  }
  if (q) {
    clauses.push("(actor_name LIKE ? OR action LIKE ? OR entity_type LIKE ? OR details LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = all(
    `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
    ...params,
    limit,
  ).map(mapAudit);
  const actions = all(
    universityId
      ? "SELECT DISTINCT action FROM audit_logs WHERE university_id = ? ORDER BY action"
      : "SELECT DISTINCT action FROM audit_logs ORDER BY action",
    ...(universityId ? [universityId] : []),
  ).map((row) => row.action);
  res.json({ logs: rows, actions, total: rows.length, universityId });
});

adminRouter.get("/admin/backup", (req, res) => {
  if (!req.user.is_platform_admin) {
    return res.status(403).json({ error: "Only the platform developer can export database backups." });
  }
  const includeSecrets = req.query.includeSecrets === "1";
  const snapshot = exportDatabaseSnapshot({ includeSecrets });
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "platform.backup_exported",
    entityType: "database",
    details: { includeSecrets, counts: snapshot.counts },
    ip: clientIp(req),
  });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Disposition", `attachment; filename="acadience-backup-${stamp}.json"`);
  res.json(snapshot);
});

adminRouter.post("/admin/maintenance", (req, res) => {
  if (!req.user.is_platform_admin) {
    return res.status(403).json({ error: "Only the platform developer can trigger maintenance." });
  }
  const result = runMaintenance();
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "platform.maintenance_ran",
    entityType: "database",
    details: result,
    ip: clientIp(req),
  });
  res.json(result);
});
