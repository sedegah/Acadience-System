import { DurableObject } from "cloudflare:workers";
import { createServer } from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";

let serverPromise = null;

async function getServerPort(storage, env) {
  globalThis.__ACADIENCE_DO_SQL = storage.sql;
  globalThis.__ACADIENCE_DO_STORAGE = storage;
  globalThis.__ACADIENCE_ENV = env;
  globalThis.__ACADIENCE_SECURE_COOKIES = true;
  if (!serverPromise) {
    serverPromise = (async () => {
      const { createApp } = await import("../server/app.js");
      const app = createApp();
      const server = createServer(app);
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      return server.address().port;
    })().catch((err) => {
      serverPromise = null;
      throw err;
    });
  }
  return serverPromise;
}

function applyStaticHeaders(response, pathname) {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
  );

  if (pathname.startsWith("/assets/") || pathname.startsWith("/fonts/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (
    pathname === "/" ||
    pathname.endsWith(".html") ||
    !pathname.includes(".")
  ) {
    headers.set("Cache-Control", "no-cache");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export class AcadienceProd extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
  }

  async ensureAlarm() {
    const existing = await this.ctx.storage.getAlarm();
    if (!existing) {
      await this.ctx.storage.setAlarm(Date.now() + 60 * 60_000);
    }
  }

  async runPeriodicMaintenance() {
    await getServerPort(this.ctx.storage, this.env);
    const { runMaintenance } = await import("../server/maintenance.js");
    return runMaintenance();
  }

  async runDailyBackup(today) {
    if (!this.env.BACKUPS) return { ok: false, skipped: true, reason: "no_r2_binding" };
    await getServerPort(this.ctx.storage, this.env);
    const { exportDatabaseSnapshot } = await import("../server/backup.js");
    const snapshot = exportDatabaseSnapshot({ includeSecrets: true });
    const key = `backups/acadience-${today}.json`;
    await this.env.BACKUPS.put(key, JSON.stringify(snapshot), {
      httpMetadata: { contentType: "application/json" },
      customMetadata: { exportedAt: snapshot.exportedAt, schemaVersion: String(snapshot.schemaVersion) },
    });

    // Retain the most recent 30 daily snapshots
    const listed = await this.env.BACKUPS.list({ prefix: "backups/acadience-" });
    const objects = (listed.objects || []).sort((a, b) => a.key.localeCompare(b.key));
    if (objects.length > 30) {
      const toDelete = objects.slice(0, objects.length - 30).map((o) => o.key);
      if (toDelete.length) await this.env.BACKUPS.delete(toDelete);
    }
    return { ok: true, key, counts: snapshot.counts };
  }

  async runScheduledJobs() {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const utcHour = now.getUTCHours();
    const utcDay = now.getUTCDay(); // 1 = Monday

    const maintenance = await this.runPeriodicMaintenance();
    const results = { maintenance };

    // Daily R2 backup (runs once per UTC day)
    const lastBackupDate = await this.ctx.storage.get("lastBackupDate");
    if (lastBackupDate !== today) {
      try {
        results.backup = await this.runDailyBackup(today);
        if (results.backup?.ok) {
          await this.ctx.storage.put("lastBackupDate", today);
        }
      } catch (err) {
        console.error("Daily R2 backup failed:", err);
      }
    }

    // Daily 07:00+ UTC health report & at-risk student alerts
    if (utcHour >= 7) {
      const lastDailyReportDate = await this.ctx.storage.get("lastDailyReportDate");
      if (lastDailyReportDate !== today) {
        try {
          await getServerPort(this.ctx.storage, this.env);
          const { runDailyHealthReport } = await import("../server/dailyReport.js");
          results.dailyReport = await runDailyHealthReport();
          await this.ctx.storage.put("lastDailyReportDate", today);
        } catch (err) {
          console.error("Daily health report failed:", err);
        }
      }

      const lastAtRiskAlertsDate = await this.ctx.storage.get("lastAtRiskAlertsDate");
      if (lastAtRiskAlertsDate !== today) {
        try {
          await getServerPort(this.ctx.storage, this.env);
          const { runAtRiskAttendanceAlerts } = await import("../server/alerts.js");
          results.atRiskAlerts = await runAtRiskAttendanceAlerts();
          await this.ctx.storage.put("lastAtRiskAlertsDate", today);
        } catch (err) {
          console.error("At-risk attendance alerts failed:", err);
        }
      }

      // Weekly lecturer digest every Monday after 07:00 UTC
      if (utcDay === 1) {
        const lastWeeklyDigestDate = await this.ctx.storage.get("lastWeeklyDigestDate");
        if (lastWeeklyDigestDate !== today) {
          try {
            await getServerPort(this.ctx.storage, this.env);
            const { runWeeklyLecturerDigest } = await import("../server/alerts.js");
            results.weeklyDigest = await runWeeklyLecturerDigest();
            await this.ctx.storage.put("lastWeeklyDigestDate", today);
          } catch (err) {
            console.error("Weekly lecturer digest failed:", err);
          }
        }
      }
    }

    return results;
  }

  async alarm() {
    try {
      await this.runScheduledJobs();
    } catch (err) {
      console.error("Durable Object maintenance alarm failed:", err);
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + 60 * 60_000);
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/__internal/maintenance" && request.method === "POST") {
      const result = await this.runScheduledJobs();
      return Response.json(result);
    }
    await this.ensureAlarm();
    const port = await getServerPort(this.ctx.storage, this.env);
    return handleAsNodeRequest(port, request);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api")) {
      const id = env.ACADIENCE_PROD.idFromName("production");
      return env.ACADIENCE_PROD.get(id).fetch(request);
    }
    const assetResponse = await env.ASSETS.fetch(request);
    if (url.pathname.startsWith("/assets/")) {
      const ct = String(assetResponse.headers.get("content-type") || "");
      // Never serve SPA index.html as a JS/CSS asset or cache a missing asset
      if (ct.includes("text/html")) {
        return new Response("Asset not found", {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        });
      }
      const headers = new Headers(assetResponse.headers);
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    return applyStaticHeaders(assetResponse, url.pathname);
  },
  async scheduled(_controller, env, ctx) {
    const id = env.ACADIENCE_PROD.idFromName("production");
    ctx.waitUntil(
      env.ACADIENCE_PROD.get(id).fetch("https://internal/__internal/maintenance", { method: "POST" }),
    );
  },
};
