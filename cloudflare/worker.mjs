import { DurableObject } from "cloudflare:workers";
import { createServer } from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";

export class AcadienceProd extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ready = null;
    this.server = null;
  }

  async ensureApp() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      globalThis.__ACADIENCE_DO_SQL = this.ctx.storage.sql;
      globalThis.__ACADIENCE_ENV = this.env;
      globalThis.__ACADIENCE_SECURE_COOKIES = true;
      const { createApp } = await import("../server/app.js");
      const app = createApp();
      this.server = createServer(app).listen(8080);
    })();
    return this.ready;
  }

  async fetch(request) {
    await this.ensureApp();
    return handleAsNodeRequest(8080, request);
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
