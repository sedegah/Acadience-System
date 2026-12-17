import crypto from "node:crypto";
import express from "express";
import { authRouter } from "./routes/auth.js";
import { lecturerRouter } from "./routes/lecturer.js";
import { studentRouter } from "./routes/student.js";
import { adminRouter } from "./routes/admin.js";
import { onboardingRouter } from "./routes/onboarding.js";
import { publicRouter } from "./routes/public.js";
import { issuesRouter } from "./routes/issues.js";
import { userFromRequest } from "./auth.js";
import { ensureBootstrapWorkspace } from "./bootstrap.js";
import { all, one } from "./db.js";
import { sanitizeRequest } from "./security.js";
import { rateLimit, requestIp } from "./rateLimit.js";
import { logger } from "./logger.js";
import { sendEmail } from "./email.js";

let bootstrapped = false;

export function createApp() {
  if (!bootstrapped) {
    ensureBootstrapWorkspace();
    bootstrapped = true;
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16mb" }));
  app.use(sanitizeRequest);
  app.use((req, res, next) => {
    const requestId = String(req.headers["x-request-id"] || "").slice(0, 64) || crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
    );
    if (req.path.startsWith("/api")) res.setHeader("Cache-Control", "no-store");
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    const startedAt = Date.now();
    res.on("finish", () => {
      const durationMs = Date.now() - startedAt;
      if (res.statusCode >= 500 || durationMs >= 1500) {
        logger[res.statusCode >= 500 ? "error" : "warn"]("http.request", {
          requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs,
        });
      }
    });
    next();
  });

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true,
      app: "Acadience",
      version: "1.0.0",
      time: new Date().toISOString(),
    });
  });

  app.use("/api", rateLimit({ name: "apiGlobal", limit: 5000, windowMs: 60_000 }));
  app.use("/api/auth/login", rateLimit({ name: "loginIp", limit: 120, windowMs: 60_000 }));
  app.use(
    "/api/auth/login",
    rateLimit({
      name: "loginAccount",
      limit: 10,
      windowMs: 5 * 60_000,
      key: (req) => String(req.body?.email || "").trim().toLowerCase(),
    }),
  );
  app.use("/api/auth/request-otp", rateLimit({ name: "loginRequestOtp", limit: 5, windowMs: 10 * 60_000, key: (req) => String(req.body?.email || "").trim().toLowerCase() }));
  app.use("/api/auth/request-otp", rateLimit({ name: "loginRequestOtpIp", limit: 300, windowMs: 10 * 60_000 }));
  app.use("/api/auth/verify-otp", rateLimit({ name: "loginVerifyOtp", limit: 60, windowMs: 10 * 60_000 }));
  app.use("/api/auth/refresh", rateLimit({ name: "refresh", limit: 1200, windowMs: 60_000 }));
  app.use("/api/auth/forgot-password", rateLimit({ name: "forgot", limit: 5, windowMs: 15 * 60_000, key: (req) => String(req.body?.email || "").trim().toLowerCase() }));
  app.use("/api/auth/forgot-password", rateLimit({ name: "forgotIp", limit: 300, windowMs: 15 * 60_000 }));
  app.use("/api/auth/reset-password", rateLimit({ name: "reset", limit: 30, windowMs: 15 * 60_000 }));
  app.use("/api/auth/register", rateLimit({ name: "register", limit: 5, windowMs: 60 * 60_000, key: (req) => String(req.body?.email || "").trim().toLowerCase() }));
  app.use("/api/auth/register", rateLimit({ name: "registerIp", limit: 200, windowMs: 60 * 60_000 }));
  app.use("/api/auth/verify-registration", rateLimit({ name: "verifyRegistration", limit: 30, windowMs: 15 * 60_000 }));
  app.use("/api/setup", rateLimit({ name: "setup", limit: 30, windowMs: 60 * 60_000 }));
  app.use("/api/public/check-in", rateLimit({ name: "publicCheckInDevice", limit: 30, windowMs: 60_000, key: (req) => String(req.body?.deviceId || req.headers["x-device-id"] || requestIp(req)).slice(0, 120) }));
  app.use("/api/public/check-in", rateLimit({ name: "publicCheckInIp", limit: 600, windowMs: 60_000 }));
  app.use("/api/issues", rateLimit({ name: "issues", limit: 10, windowMs: 60 * 60_000, key: (req) => String(req.headers["x-device-id"] || requestIp(req)).slice(0, 120) }));
  app.use("/api/student/check-in", rateLimit({ name: "studentCheckIn", limit: 30, windowMs: 60_000, key: (req) => String(req.body?.deviceId || req.headers["x-device-id"] || requestIp(req)).slice(0, 120) }));
  app.use("/api/onboarding/phone", rateLimit({ name: "phoneOtp", limit: 5, windowMs: 10 * 60_000, key: (req) => String(req.body?.phone || req.headers["x-device-id"] || requestIp(req)).slice(0, 120) }));
  app.use("/api/onboarding/phone", rateLimit({ name: "phoneOtpIp", limit: 300, windowMs: 10 * 60_000 }));
  app.use("/api/onboarding", rateLimit({ name: "onboarding", limit: 300, windowMs: 60_000 }));
  app.use("/api/reports", rateLimit({ name: "reports", limit: 60, windowMs: 60_000 }));

  const escapeHtml = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const handleDailyReport = async (req, res) => {
    const env = globalThis.__ACADIENCE_ENV || process.env || {};
    const expected = String(env.HEALTH_REPORT_TOKEN || env.CRON_SECRET || "");
    const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String(req.headers["x-cron-secret"] || "");
    if (!expected || supplied !== expected) return res.status(401).json({ error: "Unauthorized." });
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const stats = one(
      `SELECT
        (SELECT COUNT(*) FROM universities) AS institutions,
        (SELECT COUNT(*) FROM users WHERE active = 1) AS activeUsers,
        (SELECT COUNT(*) FROM users WHERE active = 1 AND role = 'student') AS students,
        (SELECT COUNT(*) FROM users WHERE active = 1 AND role = 'lecturer') AS lecturers,
        (SELECT COUNT(*) FROM courses) AS courses,
        (SELECT COUNT(*) FROM attendance_sessions WHERE starts_at >= ?) AS sessions24h,
        (SELECT COUNT(*) FROM attendance_records WHERE checked_in_at >= ?) AS checkins24h,
        (SELECT COUNT(*) FROM attendance_records WHERE checked_in_at >= ? AND status = 'rejected') AS rejected24h,
        (SELECT COUNT(*) FROM issues WHERE status <> 'resolved') AS openIssues`,
      since, since, since,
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
      <p style="margin:0 0 18px;color:#667085">${new Date().toUTCString()}</p>
      <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:560px">
        <tr><td>Institutions</td><td style="text-align:right"><b>${stats.institutions}</b></td></tr>
        <tr><td>Active users</td><td style="text-align:right"><b>${stats.activeUsers}</b></td></tr>
        <tr><td>Students / lecturers</td><td style="text-align:right"><b>${stats.students} / ${stats.lecturers}</b></td></tr>
        <tr><td>Courses</td><td style="text-align:right"><b>${stats.courses}</b></td></tr>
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
          subject: `Acadience health report · ${new Date().toISOString().slice(0, 10)}`,
          html,
          text: `Acadience daily health: ${stats.activeUsers} active users, ${stats.sessions24h} sessions, ${stats.checkins24h} check-ins, ${stats.rejected24h} rejected, ${stats.openIssues} open issues.`,
        }).catch((error) => ({ ok: false, error: error.message }))
      : { ok: false, skipped: true };
    logger.info("maintenance.daily_report", { stats, email: result });
    return res.json({ ok: true, stats, email: { ok: Boolean(result?.ok), skipped: Boolean(result?.skipped) }, openIssues: openIssues.length });
  };
  app.get("/api/maintenance/daily-report", handleDailyReport);
  app.post("/api/maintenance/daily-report", handleDailyReport);

  app.use("/api", publicRouter);
  app.use("/api", authRouter);
  app.use("/api", lecturerRouter);
  app.use("/api", studentRouter);
  app.use("/api", adminRouter);
  app.use("/api", onboardingRouter);
  app.use("/api", issuesRouter);
  app.use("/api", (req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use((err, req, res, next) => {
    const tenantViolation =
      err.code === "SQLITE_CONSTRAINT_TRIGGER" || String(err.message || "").includes("TENANT_VIOLATION");
    const status = tenantViolation ? 403 : err.status || 500;
    logger[status >= 500 ? "error" : "warn"]("http.error", {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      status,
      code: err.code || (tenantViolation ? "TENANT_VIOLATION" : undefined),
      message: err?.message || String(err),
    });
    if (res.headersSent) return next(err);
    res.status(status).json({
      error: tenantViolation
        ? "That action would cross an institution boundary and was blocked."
        : status === 500
          ? "Something went wrong on our side. Please try again."
          : err.message,
      requestId: req.requestId,
      ...(tenantViolation ? { code: "TENANT_VIOLATION" } : {}),
    });
  });

  return app;
}



