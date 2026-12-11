import os from "node:os";

export function publicOrigin(req) {
  const workerEnv = globalThis.__ACADIENCE_ENV;
  if (workerEnv?.PUBLIC_URL) return String(workerEnv.PUBLIC_URL).replace(/\/+$/, "");
  if (process.env.PUBLIC_URL) return String(process.env.PUBLIC_URL).replace(/\/+$/, "");
  const rawHost = String(req.get("host") || "localhost:4317").trim();
  const host = /^[a-z0-9.-]+(:\d{1,5})?$|^\[::1\](:\d{1,5})?$/i.test(rawHost) ? rawHost : "localhost:4317";
  const trustProxy = Boolean(globalThis.__ACADIENCE_DO_SQL) || process.env.ACADIENCE_TRUST_PROXY === "1";
  const proto = trustProxy && req.headers?.["x-forwarded-proto"] === "https" ? "https" : req.protocol || "http";
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  if (!isLocal) return `${proto}://${host}`;
  const port = host.split(":")[1] || "4317";
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const address of interfaces || []) {
      if (address.family === "IPv4" && !address.internal) {
        return `http://${address.address}:${port}`;
      }
    }
  }
  return `${proto}://${host}`;
}
