import { DurableObject } from "cloudflare:workers";
import { createServer } from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";
import express from "express";
import crypto from "node:crypto";

export class AcadienceDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const app = express();
    app.get("/api/test", (req, res) => {
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS smoke (id INTEGER PRIMARY KEY, value TEXT)");
      this.ctx.storage.sql.exec("INSERT INTO smoke (value) VALUES (?)", new Date().toISOString());
      const rows = this.ctx.storage.sql.exec("SELECT COUNT(*) AS count FROM smoke").toArray();
      res.json({ ok: true, count: rows[0].count });
    });
    app.get("/api/test2", (req, res) => {
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS t1 (id INTEGER PRIMARY KEY, x TEXT); CREATE TABLE IF NOT EXISTS t2 (id INTEGER PRIMARY KEY, y TEXT)");
      const info = this.ctx.storage.sql.exec("PRAGMA table_info(t1)").toArray();
      this.ctx.storage.sql.exec("INSERT INTO t1 (x) VALUES (?)", "hello");
      const id = this.ctx.storage.sql.exec("SELECT last_insert_rowid() AS id").one().id;
      res.json({ info, id });
    });
    app.get("/api/crypto", (req, res) => {
      try { const h = crypto.scryptSync("test", "salt", 16).toString("hex"); res.json({ ok: true, h }); } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });
    this.server = createServer(app).listen(8080);
  }

  async fetch(request) {
    return handleAsNodeRequest(8080, request);
  }
}

export default {
  async fetch(request, env) {
    const id = env.ACADIENCE_DO.idFromName("production");
    return env.ACADIENCE_DO.get(id).fetch(request);
  },
};


