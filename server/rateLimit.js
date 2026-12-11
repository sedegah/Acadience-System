import { one, run } from "./db.js";

function trustProxy() {
  const env = globalThis.__ACADIENCE_ENV || process.env || {};
  return Boolean(globalThis.__ACADIENCE_DO_SQL) || env.ACADIENCE_TRUST_PROXY === "1";
}

export function requestIp(req) {
  if (trustProxy()) {
    const cf = req.headers?.["cf-connecting-ip"];
    const forwarded = req.headers?.["x-forwarded-for"];
    if (cf || forwarded) {
      return String(cf || forwarded).split(",")[0].trim().slice(0, 80);
    }
  }
  return String(req.socket?.remoteAddress || "unknown").split(",")[0].trim().slice(0, 80);
}

export function rateLimit({ name, limit, windowMs, key }) {
  return (req, res, next) => {
    try {
      const now = Date.now();
      const windowStart = Math.floor(now / windowMs) * windowMs;
      const identity = String(key ? key(req) : requestIp(req)).slice(0, 180);
      const bucket = `${name}:${identity}:${windowStart}`;
      const row = one(
        `INSERT INTO rate_limit_hits (bucket, window_start, hits)
         VALUES (?, ?, 1)
         ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1
         RETURNING hits`,
        bucket,
        windowStart,
      );
      const hits = Number(row?.hits || 1);
      const remaining = Math.max(0, limit - hits);
      res.setHeader("RateLimit-Limit", String(limit));
      res.setHeader("RateLimit-Remaining", String(remaining));
      res.setHeader("RateLimit-Reset", String(Math.ceil((windowStart + windowMs) / 1000)));
      if (hits > limit) {
        const retry = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
        res.setHeader("Retry-After", String(retry));
        return res.status(429).json({
          error: "Too many attempts. Please wait a moment and try again.",
          code: "RATE_LIMITED",
          retryAfter: retry,
        });
      }
      if (Math.random() < 0.01) {
        run("DELETE FROM rate_limit_hits WHERE window_start < ?", now - 24 * 60 * 60 * 1000);
      }
      return next();
    } catch (error) {
      console.error("Rate limiter failed", error?.message || error);
      return res.status(503).json({ error: "The service is temporarily unavailable. Please try again.", code: "SERVICE_BUSY" });
    }
  };
}
