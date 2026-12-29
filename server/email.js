import { logger } from "./logger.js";

const NAVY = "#111a33";
const BLUE = "#2f5fc4";
const ORANGE = "#ff6b1a";
const MUTED = "#667085";

function escape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function timeLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function shell({ eyebrow, title, intro, content, footerNote }) {
  const env = globalThis.__ACADIENCE_ENV || process.env || {};
  const brandUrl = String(env.PUBLIC_URL || "https://acadience.sedegahkimathi.workers.dev").replace(/\/+$/, "");
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:Arial,Helvetica,sans-serif;color:${NAVY};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fb;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 12px 34px rgba(17,26,51,0.12);">
<tr><td style="background:${NAVY};padding:26px 30px 22px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;"><img src="${escape(brandUrl)}/brand/acadience-mark-white.png" width="34" height="34" alt="Acadience" style="display:block;border:0;" /></td><td><div style="font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:${ORANGE};font-weight:700;">Acadience</div><div style="font-size:11px;color:#c7d2e8;margin-top:5px;">Attendance, intelligently verified.</div></td></tr></table>
</td></tr>
<tr><td style="height:5px;background:${ORANGE};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:30px 30px 8px;">
<div style="font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED};font-weight:700;">${escape(eyebrow)}</div>
<h1 style="margin:8px 0 8px;font-size:25px;line-height:1.18;color:${NAVY};">${escape(title)}</h1>
<p style="margin:0;color:${MUTED};font-size:13px;line-height:1.6;">${escape(intro)}</p>
</td></tr>
<tr><td style="padding:20px 30px 30px;">${content}</td></tr>
<tr><td style="padding:18px 30px 24px;background:#f7f9fd;border-top:1px solid #e4eaf5;">
<p style="margin:0;color:${MUTED};font-size:10.5px;line-height:1.55;">${escape(footerNote || "This message was sent by Acadience because you are a lecturer on the platform.")}</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function detailRow(label, value) {
  return `<tr>
<td style="padding:10px 0;border-bottom:1px solid #edf1f7;color:${MUTED};font-size:12px;">${escape(label)}</td>
<td style="padding:10px 0;border-bottom:1px solid #edf1f7;color:${NAVY};font-size:12px;font-weight:700;text-align:right;">${escape(value)}</td>
</tr>`;
}

export async function sendEmail({ to, subject, html, text }) {
  const env = globalThis.__ACADIENCE_ENV || process.env || {};
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY is not configured; email not sent.");
    return { ok: false, skipped: true };
  }
  const from = env.RESEND_FROM || "Acadience <onboarding@resend.dev>";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
      signal: controller.signal,
    });
    if (!response.ok) {
      logger.error("email.resend_failed", { status: response.status, body: await response.text().catch(() => "") });
      return { ok: false, status: response.status };
    }
    return { ok: true, body: await response.json() };
  } catch (error) {
    logger.error("email.resend_error", { message: error?.message || String(error) });
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendSessionStartedEmail({ lecturer, session, course }) {
  const content = `
    <div style="border:1px solid #dfe7f5;border-radius:12px;padding:4px 16px;margin-bottom:18px;background:#fbfcff;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${detailRow("Course", `${course.code} · ${course.name}`)}
        ${detailRow("Date", dateLabel(session.startsAt))}
        ${detailRow("Started", `${timeLabel(session.startsAt)} UTC`)}
        ${detailRow("Ends", `${timeLabel(session.endsAt)} UTC`)}
        ${detailRow("Location", session.venueName || "Lecturer location")}
        ${detailRow("Geofence", `${session.radiusM || 250} m`)}
      </table>
    </div>
    <div style="background:#eef4ff;border-radius:10px;padding:14px 16px;margin-bottom:20px;color:${BLUE};font-size:12px;line-height:1.55;">
      Your attendance session is live. Students can now scan the rotating QR code. You will receive a completion email with the attendance PDF when the session ends.
    </div>
    <p style="margin:0;color:${MUTED};font-size:11.5px;">Open your lecturer workspace to monitor the live check-in feed.</p>`;
  const html = shell({
    eyebrow: "Attendance session started",
    title: `${course.code} is now live`,
    intro: `Your ${course.name} attendance session has started.`,
    content,
  });
  return sendEmail({
    to: lecturer.email,
    subject: `Attendance started — ${course.code}`,
    html,
    text: `${course.code} attendance session started at ${timeLabel(session.startsAt)} UTC. Location: ${session.venueName || "Lecturer location"}.`,
  });
}

export async function sendSessionEndedEmail({ lecturer, session, course, pdfUrl }) {
  const stats = [
    ["Present", session.present || 0, "#0e8c5b"],
    ["Late", session.late || 0, "#b77905"],
    ["Flagged", session.flagged || 0, BLUE],
    ["Absent", session.absent || 0, "#b83232"],
  ];
  const statCells = stats.map(([name, value, color]) => `
    <td width="25%" align="center" style="padding:12px 5px;background:#f7f9fd;border:1px solid #e6ecf7;border-radius:9px;">
      <div style="font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:${MUTED};font-weight:700;">${escape(name)}</div>
      <div style="font-size:22px;font-weight:800;color:${color};margin-top:4px;">${escape(value)}</div>
    </td>`).join("");
  const content = `
    <div style="border:1px solid #dfe7f5;border-radius:12px;padding:4px 16px;margin-bottom:18px;background:#fbfcff;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${detailRow("Course", `${course.code} · ${course.name}`)}
        ${detailRow("Date", dateLabel(session.startsAt))}
        ${detailRow("Session", `${timeLabel(session.startsAt)} – ${timeLabel(session.endedAt || session.endsAt)} UTC`)}
        ${detailRow("Attendance", `${session.accepted || 0} of ${session.enrolled || 0} students (${session.attendanceRate || 0}%)`)}
      </table>
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:22px;"><tr>${statCells}</tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
      <a href="${escape(pdfUrl)}" style="display:inline-block;background:${BLUE};color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:14px 24px;border-radius:10px;">Download attendance PDF</a>
    </td></tr></table>
    <p style="margin:16px 0 0;text-align:center;color:${MUTED};font-size:10.5px;">The PDF opens the full roster with present, late, flagged and absent students.</p>`;
  const html = shell({
    eyebrow: "Attendance session ended",
    title: `${course.code} session complete`,
    intro: `Your attendance report for ${course.name} is ready.`,
    content,
  });
  return sendEmail({
    to: lecturer.email,
    subject: `Attendance ended — ${course.code}`,
    html,
    text: `${course.code} attendance session ended. Present: ${session.present}, late: ${session.late}, absent: ${session.absent}. Download PDF: ${pdfUrl}`,
  });
}

