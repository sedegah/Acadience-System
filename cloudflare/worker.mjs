import { DurableObject } from "cloudflare:workers";
import { createServer } from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";

let appPromise = null;

async function getApp(sql, env) {
  globalThis.__ACADIENCE_DO_SQL = sql;
  globalThis.__ACADIENCE_ENV = env;
  globalThis.__ACADIENCE_SECURE_COOKIES = true;
  if (!appPromise) {
    appPromise = (async () => {
      const { createApp } = await import("../server/app.js");
      return createApp();
    })();
  }
  return appPromise;
}

export class AcadienceProd extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
  }

  async fetch(request) {
    const app = await getApp(this.ctx.storage.sql, this.env);
    const server = createServer(app);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const port = server.address().port;
    try {
      return await handleAsNodeRequest(port, request);
    } finally {
      server.close();
    }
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
