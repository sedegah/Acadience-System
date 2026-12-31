import { all, one } from "./db.js";
import { sendEmail } from "./email.js";
import { logger } from "./logger.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Computes and emails the 24-hour platform health summary.
 * Shared by the HTTP endpoint (/api/maintenance/daily-report) and the Durable Object daily alarm.
 */
export async function runDailyHealthReport(nowMs = Date.now()) {
  const env = globalThis.__ACADIENCE_ENV || process.env || {};
  const since = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const stats = one(
    `SELECT
      (SELECT COUNT(*) FROM universities) AS institutions,
      (SELECT COUNT(*) FROM users WHERE active = 1) AS activeUsers,
      (SELECT COUNT(*) FROM users WHERE active = 1 AND role = 'student') AS students,
      (SELECT COUNT(*) FROM users WHERE active = 1 AND role = 'lecturer') AS lecturers,
      (SELECT COUNT(*) FROM courses WHERE archived_at IS NULL) AS courses,
      (SELECT COUNT(*) FROM attendance_sessions WHERE starts_at >= ?) AS sessions24h,
      (SELECT COUNT(*) FROM attendance_records WHERE checked_in_at >= ?) AS checkins24h,
      (SELECT COUNT(*) FROM attendance_records WHERE checked_in_at >= ? AND status = 'rejected') AS rejected24h,
      (SELECT COUNT(*) FROM issues WHERE status <> 'resolved') AS openIssues`,
    since,
    since,
    since,
  );
  const openIssues = all(
    "SELECT subject, category, created_at AS createdAt FROM issues WHERE status <> 'resolved' ORDER BY created_at DESC LIMIT 5",
  );
  for (const key of Object.keys(stats || {})) stats[key] = Number(stats[key] || 0);
  const flagged = all(
    "SELECT COUNT(*) AS count FROM attendance_records WHERE checked_in_at >= ? AND status = 'flagged'",
    since,
  ).map((row) => ({ count: Number(row.count || 0) }));

  const emailTo = String(env.HEALTH_REPORT_EMAIL || "").trim();
  const html = `<div style="font-family:Arial,sans-serif;color:#111a33;line-height:1.6">
    <h2 style="margin:0 0 8px">Acadience daily health report</h2>
    <p style="margin:0 0 18px;color:#667085">${new Date(nowMs).toUTCString()}</p>
    <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:560px">
      <tr><td>Institutions</td><td style="text-align:right"><b>${stats.institutions}</b></td></tr>
      <tr><td>Active users</td><td style="text-align:right"><b>${stats.activeUsers}</b></td></tr>
      <tr><td>Students / lecturers</td><td style="text-align:right"><b>${stats.students} / ${stats.lecturers}</b></td></tr>
      <tr><td>Active courses</td><td style="text-align:right"><b>${stats.courses}</b></td></tr>
      <tr><td>Sessions in last 24h</td><td style="text-align:right"><b>${stats.sessions24h}</b></td></tr>
      <tr><td>Check-ins in last 24h</td><td style="text-align:right"><b>${stats.checkins24h}</b></td></tr>
      <tr><td>Rejected in last 24h</td><td style="text-align:right"><b>${stats.rejected24h}</b></td></tr>
      <tr><td>Flagged in last 24h</td><td style="text-align:right"><b>${flagged[0]?.count || 0}</b></td></tr>
      <tr><td>Open support issues</td><td style="text-align:right"><b>${stats.openIssues}</b></td></tr>
    </table>
    ${openIssues.length ? `<h3 style="margin:24px 0 8px">Open incidents</h3><ul>${openIssues.map((issue) => `<li>${escapeHtml(issue.category)}: ${escapeHtml(issue.subject)}</li>`).join("")}</ul>` : "<p style='margin-top:24px;color:#16845f'>No open support incidents.</p>"}
  </div>`;

  const result = emailTo
    ? await sendEmail({
        to: emailTo,
        subject: `Acadience health report · ${new Date(nowMs).toISOString().slice(0, 10)}`,
        html,
        text: `Acadience daily health: ${stats.activeUsers} active users, ${stats.sessions24h} sessions, ${stats.checkins24h} check-ins, ${stats.rejected24h} rejected, ${stats.openIssues} open issues.`,
      }).catch((error) => ({ ok: false, error: error.message }))
    : { ok: false, skipped: true };

  logger.info("maintenance.daily_report", { stats, email: result });
  return {
    ok: true,
    stats,
    flagged24h: flagged[0]?.count || 0,
    email: { ok: Boolean(result?.ok), skipped: Boolean(result?.skipped) },
    openIssues: openIssues.length,
  };
}
