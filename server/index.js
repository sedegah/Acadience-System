import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, dbFile } from "./db.js";
import { seedIfEmpty } from "./seed.js";
import { authRouter } from "./routes/auth.js";
import { lecturerRouter } from "./routes/lecturer.js";
import { studentRouter } from "./routes/student.js";
import { adminRouter } from "./routes/admin.js";
import { onboardingRouter } from "./routes/onboarding.js";
import { publicRouter } from "./routes/public.js";
import { userFromRequest } from "./auth.js";
import { ensureBootstrapWorkspace } from "./bootstrap.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 4317);
const HOST = process.env.HOST || "0.0.0.0";

if (process.env.ACADIENCE_SEED_DEMO === "1") {
  const seedResult = seedIfEmpty();
  if (seedResult.seeded) console.log("Seeded Acadience demo data (explicit ACADIENCE_SEED_DEMO=1).");
}

ensureBootstrapWorkspace();

app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  if (req.path.startsWith("/api")) res.setHeader("Cache-Control", "no-store");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    app: "Acadience",
    version: "1.0.0",
    database: path.basename(dbFile),
    time: new Date().toISOString(),
  });
});

app.use("/api", publicRouter);
app.use("/api", authRouter);
app.use("/api", lecturerRouter);
app.use("/api", studentRouter);
app.use("/api", adminRouter);
app.use("/api", onboardingRouter);
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});

const dist = path.join(ROOT, "dist");
const indexPath = path.join(dist, "index.html");
if (fs.existsSync(indexPath)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    res.sendFile(indexPath);
  });
} else {
  app.get("/", (req, res) => {
    res.type("html").send(`
      <!doctype html><html><head><title>Acadience</title>
      <style>body{background:#696C70;color:#F4F4F2;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0}
      main{max-width:560px;padding:32px;border:2px solid #A3A6AA;background:#3A3D40}h1{color:#FF6B1A}
      code{background:#2A2C2F;padding:3px 7px}</style></head><body><main>
      <h1>Acadience API is running</h1><p>The client bundle has not been built yet.</p>
      <p>Run <code>pnpm build</code>, then restart the server. For development use <code>pnpm dev</code>.</p>
      </main></body></html>
    `);
  });
}

app.use((err, req, res, next) => {
  console.error(err);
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

const server = app.listen(PORT, HOST, () => {
  console.log(`Acadience running at http://localhost:${PORT}`);
  console.log(`API health: http://localhost:${PORT}/api/health`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Touch the auth module at boot so a missing session secret fails early.
userFromRequest({ headers: {} });
