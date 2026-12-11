import express from "express";
import fs from "node:fs";
import path from "node:path";
import { createApp } from "./app.js";
import { ROOT } from "./db.js";
import { runMaintenance } from "./maintenance.js";
import { seedIfEmpty } from "./seed.js";

const PORT = Number(process.env.PORT || 4317);
const HOST = process.env.HOST || "0.0.0.0";

if (process.env.ACADIENCE_SEED_DEMO === "1") {
  const seedResult = seedIfEmpty();
  if (seedResult.seeded) console.log("Seeded Acadience demo data (explicit ACADIENCE_SEED_DEMO=1).");
}

const app = createApp();
const dist = path.join(ROOT, "dist");
const indexPath = path.join(dist, "index.html");

if (fs.existsSync(indexPath)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (/\.[a-z0-9]{1,8}$/i.test(req.path)) return res.status(404).end();
    res.sendFile(indexPath);
  });
} else {
  app.get("/", (req, res) => {
    res.type("html").send(`
      <!doctype html><html><head><title>Acadience</title>
      <style>body{background:#0E1B2E;color:#F4F4F2;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0}
      main{max-width:560px;padding:32px;border:2px solid #1C3358;background:#111827}h1{color:#18C9A0}
      code{background:#1C3358;padding:3px 7px}</style></head><body><main>
      <h1>Acadience API is running</h1><p>The client bundle has not been built yet.</p>
      <p>Run <code>pnpm build</code>, then restart the server.</p>
      </main></body></html>
    `);
  });
}

const server = app.listen(PORT, HOST, () => {
  console.log(`Acadience running at http://localhost:${PORT}`);
  console.log(`API health: http://localhost:${PORT}/api/health`);
  try { runMaintenance(); } catch (err) { console.error("Initial maintenance failed:", err); }
  setInterval(() => {
    try { runMaintenance(); } catch (err) { console.error("Scheduled maintenance failed:", err); }
  }, 30 * 60_000).unref();
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
