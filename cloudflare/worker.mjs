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

  async alarm() {
    try {
      await this.runPeriodicMaintenance();
    } catch (err) {
      console.error("Durable Object maintenance alarm failed:", err);
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + 60 * 60_000);
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/__internal/maintenance" && request.method === "POST") {
      const result = await this.runPeriodicMaintenance();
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
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller, env, ctx) {
    const id = env.ACADIENCE_PROD.idFromName("production");
    ctx.waitUntil(
      env.ACADIENCE_PROD.get(id).fetch("https://internal/__internal/maintenance", { method: "POST" }),
    );
  },
};
