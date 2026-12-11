import express from "express";
import { dbFile } from "./db.js";
import { authRouter } from "./routes/auth.js";
import { lecturerRouter } from "./routes/lecturer.js";
import { studentRouter } from "./routes/student.js";
import { adminRouter } from "./routes/admin.js";
import { onboardingRouter } from "./routes/onboarding.js";
import { publicRouter } from "./routes/public.js";
import { issuesRouter } from "./routes/issues.js";
import { userFromRequest } from "./auth.js";
import { ensureBootstrapWorkspace } from "./bootstrap.js";
import { sanitizeRequest } from "./security.js";
import { rateLimit, requestIp } from "./rateLimit.js";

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
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
    if (req.path.startsWith("/api")) res.setHeader("Cache-Control", "no-store");
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    next();
  });

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true,
      app: "Acadience",
      version: "1.0.0",
      database: dbFile,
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
    console.error(err?.stack || err);
    if (res.headersSent) return next(err);
    const tenantViolation =
      err.code === "SQLITE_CONSTRAINT_TRIGGER" || String(err.message || "").includes("TENANT_VIOLATION");
    const status = tenantViolation ? 403 : err.status || 500;
    res.status(status).json({
      error: tenantViolation
        ? "That action would cross an institution boundary and was blocked."
        : status === 500
          ? "Something went wrong on our side. Please try again."
          : err.message,
      ...(tenantViolation ? { code: "TENANT_VIOLATION" } : {}),
    });
  });

  return app;
}



