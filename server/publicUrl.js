import os from "node:os";

export function publicOrigin(req) {
  const workerEnv = globalThis.__ACADIENCE_ENV;
  if (workerEnv?.PUBLIC_URL) return workerEnv.PUBLIC_URL.replace(/\/$/, "");
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "");
  const host = req.get("host") || "localhost:4317";
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  if (!isLocal) return `${req.protocol}://${host}`;
  const port = host.split(":")[1] || "4317";
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const address of interfaces || []) {
      if (address.family === "IPv4" && !address.internal) {
        return `http://${address.address}:${port}`;
      }
    }
  }
  return `${req.protocol}://${host}`;
}
