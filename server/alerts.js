import { all, one, run } from "./db.js";
import { sendEmail } from "./email.js";
import { sendSmsMessage, smsConfigured } from "./sms.js";
import { logger } from "./logger.js";
import { studentCourseMetrics } from "./services.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Checks active courses for students whose attendance has fallen below the institution's
 * minimum threshold (default 75%) after at least 2 finalised/ended sessions.
 * Avoids duplicate nudges by skipping students already notified for that course within 7 days.
 */
export async function runAtRiskAttendanceAlerts(nowMs = Date.now()) {
  const cutoffIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const courses = all(
    `SELECT c.id, c.code, c.name, c.university_id,
            COALESCE(p.min_attendance, 75) AS min_attendance
       FROM courses c
       LEFT JOIN policies p ON p.university_id = c.university_id
      WHERE c.archived_at IS NULL`,
  );

  let createdNotifications = 0;
  let emailed = 0;
  let smsed = 0;

  for (const course of courses) {
    const threshold = Number(course.min_attendance || 75);
    const enrolled = all(
      `SELECT u.id, u.full_name, u.email, u.phone, u.phone_verified
         FROM enrollments e
         JOIN users u ON u.id = e.student_id
        WHERE e.course_id = ? AND u.active = 1`,
      course.id,
    );

    for (const student of enrolled) {
      const metrics = studentCourseMetrics(student.id, course.id, threshold);
      if (metrics.totalSessions < 2) continue;
      if (metrics.rate >= threshold) continue;

      const title = `Attendance warning: ${course.code}`;
      const recent = one(
        `SELECT id FROM notifications
          WHERE user_id = ? AND title = ? AND created_at >= ?
          LIMIT 1`,
        student.id,
        title,
        cutoffIso,
      );
      if (recent) continue;

      const body = `Your attendance in ${course.code} (${course.name}) is currently ${metrics.rate}% (${metrics.attended}/${metrics.totalSessions} sessions), below the ${threshold}% requirement.`;
      run(
        `INSERT INTO notifications (university_id, user_id, type, title, body, entity_type, entity_id)
         VALUES (?, ?, 'warning', ?, ?, 'course', ?)`,
        course.university_id,
        student.id,
        title,
        body,
        String(course.id),
      );
      createdNotifications += 1;

      if (student.email) {
        const res = await sendEmail({
          to: student.email,
          subject: `${title} (${metrics.rate}%)`,
          text: `${body}\n\nPlease attend upcoming sessions to stay above ${threshold}%.`,
          html: `<div style="font-family:Arial,sans-serif;color:#111a33;line-height:1.6">
            <h2 style="margin:0 0 8px">Attendance alert for ${escapeHtml(course.code)}</h2>
            <p>Hi ${escapeHtml(student.full_name)},</p>
            <p>${escapeHtml(body)}</p>
            <p style="color:#667085">Attending your upcoming classes will help bring your record back above ${threshold}%.</p>
          </div>`,
        }).catch(() => ({ ok: false }));
        if (res?.ok) emailed += 1;
      }

      if (smsConfigured() && student.phone && Number(student.phone_verified || 0) === 1) {
        const smsRes = await sendSmsMessage(
          student.phone,
          `Acadience alert: Your ${course.code} attendance is ${metrics.rate}% (${metrics.attended}/${metrics.totalSessions}), below the ${threshold}% minimum.`,
        ).catch(() => ({ ok: false }));
        if (smsRes?.ok) smsed += 1;
      }
    }
  }

  logger.info("alerts.at_risk_completed", { createdNotifications, emailed, smsed });
  return { ok: true, createdNotifications, emailed, smsed };
}

/**
 * Sends a weekly attendance digest to each active lecturer summarizing their courses'
 * sessions over the past 7 days and how many students are below threshold.
 */
export async function runWeeklyLecturerDigest(nowMs = Date.now()) {
  const sinceIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const lecturers = all(
    `SELECT DISTINCT u.id, u.full_name, u.email, u.university_id,
            COALESCE(p.min_attendance, 75) AS min_attendance
       FROM users u
       JOIN courses c ON c.lecturer_id = u.id AND c.archived_at IS NULL
       LEFT JOIN policies p ON p.university_id = u.university_id
      WHERE u.role = 'lecturer' AND u.active = 1 AND u.email IS NOT NULL AND u.email <> ''`,
  );

  let sent = 0;
  for (const lecturer of lecturers) {
    const threshold = Number(lecturer.min_attendance || 75);
    const courses = all(
      `SELECT id, code, name FROM courses WHERE lecturer_id = ? AND archived_at IS NULL ORDER BY code`,
      lecturer.id,
    );
    if (!courses.length) continue;

    const rows = [];
    let totalSessions7d = 0;
    let totalAtRisk = 0;

    for (const course of courses) {
      const sCount = Number(
        one(
          `SELECT COUNT(*) AS c FROM attendance_sessions WHERE course_id = ? AND starts_at >= ?`,
          course.id,
          sinceIso,
        )?.c || 0,
      );
      totalSessions7d += sCount;

      const enrolled = all(`SELECT student_id FROM enrollments WHERE course_id = ?`, course.id);
      let atRisk = 0;
      let rateSum = 0;
      let counted = 0;
      for (const e of enrolled) {
        const m = studentCourseMetrics(e.student_id, course.id, threshold);
        if (m.totalSessions > 0) {
          rateSum += m.rate;
          counted += 1;
          if (m.totalSessions >= 2 && m.rate < threshold) atRisk += 1;
        }
      }
      totalAtRisk += atRisk;
      const avgRate = counted ? Math.round(rateSum / counted) : 0;
      rows.push({ code: course.code, name: course.name, sessions7d: sCount, enrolled: enrolled.length, avgRate, atRisk });
    }

    if (totalSessions7d === 0 && totalAtRisk === 0) continue;

    const html = `<div style="font-family:Arial,sans-serif;color:#111a33;line-height:1.6">
      <h2 style="margin:0 0 8px">Weekly attendance summary</h2>
      <p style="margin:0 0 16px;color:#667085">Hi ${escapeHtml(lecturer.full_name)} — here is your course attendance overview for the past 7 days.</p>
      <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:600px;border:1px solid #e4eaf5">
        <thead>
          <tr style="background:#f4f7fc;text-align:left">
            <th>Course</th><th>Sessions (7d)</th><th>Avg rate</th><th>Below ${threshold}%</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `<tr style="border-top:1px solid #edf1f7">
                <td><b>${escapeHtml(r.code)}</b> ${escapeHtml(r.name)}</td>
                <td>${r.sessions7d}</td>
                <td>${r.avgRate}%</td>
                <td style="color:${r.atRisk > 0 ? "#c83232" : "#16845f"};font-weight:700">${r.atRisk}</td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </div>`;

    const res = await sendEmail({
      to: lecturer.email,
      subject: `Acadience weekly digest · ${totalSessions7d} session${totalSessions7d === 1 ? "" : "s"}, ${totalAtRisk} at-risk`,
      html,
      text: `Weekly attendance summary: ${rows.map((r) => `${r.code}: ${r.avgRate}% avg, ${r.atRisk} below ${threshold}%`).join("; ")}`,
    }).catch(() => ({ ok: false }));
    if (res?.ok) sent += 1;
  }

  logger.info("alerts.weekly_digest_completed", { lecturers: lecturers.length, sent });
  return { ok: true, lecturers: lecturers.length, sent };
}
