import crypto from "node:crypto";
import express from "express";
import { authRouter } from "./routes/auth.js";
import { authProvidersRouter } from "./routes/authProviders.js";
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
import { runDailyHealthReport } from "./dailyReport.js";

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

  const handleDailyReport = async (req, res) => {
    const env = globalThis.__ACADIENCE_ENV || process.env || {};
    const expected = String(env.HEALTH_REPORT_TOKEN || env.CRON_SECRET || "");
    const supplied = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String(req.headers["x-cron-secret"] || "");
    if (!expected || supplied !== expected) return res.status(401).json({ error: "Unauthorized." });
    const report = await runDailyHealthReport();
    return res.json(report);
  };
  app.get("/api/maintenance/daily-report", handleDailyReport);
  app.post("/api/maintenance/daily-report", handleDailyReport);

  app.use("/api", publicRouter);
  app.use("/api", authRouter);
  app.use("/api", authProvidersRouter);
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



