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

  async fetch(request) {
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
};
