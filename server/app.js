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

let bootstrapped = false;

export function createApp() {
  if (!bootstrapped) {
    ensureBootstrapWorkspace();
    bootstrapped = true;
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "2mb" }));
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

  // Fail early if the auth module cannot load a signing secret.
  userFromRequest({ headers: {} });
  return app;
}



