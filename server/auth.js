import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { one, DATA_DIR } from "./db.js";
import { permissionsFor } from "./access.js";

const secretFile = path.join(DATA_DIR, ".jwt-secret");
function runtimeEnv() {
  return globalThis.__ACADIENCE_ENV || process.env || {};
}
function loadSecret() {
  const workerEnv = globalThis.__ACADIENCE_ENV;
  if (workerEnv?.ACADIENCE_JWT_SECRET) return workerEnv.ACADIENCE_JWT_SECRET;
  if (process.env.ACADIENCE_JWT_SECRET) return process.env.ACADIENCE_JWT_SECRET;
  if (globalThis.__ACADIENCE_DO_SQL) {
    throw new Error("ACADIENCE_JWT_SECRET must be configured as a Worker secret in Cloudflare.");
  }
  if (fs.existsSync(secretFile)) return fs.readFileSync(secretFile, "utf8").trim();
  const secret = crypto.randomBytes(64).toString("base64url");
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
}
const JWT_SECRET = loadSecret();
const ACCESS_COOKIE = "acadience_access";
const REFRESH_COOKIE = "acadience_refresh";
const ACCESS_TTL_SECONDS = Number(runtimeEnv().ACADIENCE_ACCESS_TTL || 60 * 60);
const REFRESH_TTL_SECONDS = Number(runtimeEnv().ACADIENCE_REFRESH_TTL || 60 * 60 * 24 * 7);
const ISSUER = "acadience";
const AUDIENCE = "acadience-web";

export const authConfig = {
  accessTtlSeconds: ACCESS_TTL_SECONDS,
  refreshTtlSeconds: REFRESH_TTL_SECONDS,
  accessCookie: ACCESS_COOKIE,
  refreshCookie: REFRESH_COOKIE,
};

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function jwtSecretFor(type) {
  return crypto.createHmac("sha256", JWT_SECRET).update(`acadience:${type}`).digest();
}

function signJwt(claims, type, expiresInSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: ISSUER,
      aud: AUDIENCE,
      iat: now,
      nbf: now,
      exp: now + expiresInSeconds,
      jti: crypto.randomUUID(),
      type,
      ...claims,
    }),
  );
  const data = `${header}.${payload}`;
  const signature = crypto.createHmac("sha256", jwtSecretFor(type)).update(data).digest("base64url");
  return `${data}.${signature}`;
}

export function signReportToken(sessionId) {
  return signJwt({ sub: String(sessionId), sid: String(sessionId) }, "report", 60 * 60 * 24 * 30);
}

export function verifyReportToken(token) {
  return verifyJwt(token, "report");
}

export function verifyJwt(token, expectedType) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signature] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (header.alg !== "HS256" || header.typ !== "JWT") return null;
  if (payload.type !== expectedType || payload.iss !== ISSUER || payload.aud !== AUDIENCE) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(payload.exp) || payload.exp <= now) return null;
  if (!Number.isFinite(payload.nbf) || payload.nbf > now + 15) return null;
  if (!payload.sub) return null;
  const expected = crypto
    .createHmac("sha256", jwtSecretFor(expectedType))
    .update(`${headerPart}.${payloadPart}`)
    .digest("base64url");
  if (
    signature.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  ) {
    return null;
  }
  return payload;
}

export function requestDeviceId(req) {
  const header = req.headers?.["x-device-id"];
  const query = req.query?.deviceId;
  const body = req.body?.deviceId;
  const value = header || query || body;
  return value ? String(value).trim().slice(0, 120) : null;
}

export function signAccessToken(user, deviceId) {
  return signJwt(
    {
      sub: String(user.id),
      role: user.role,
      email: user.email,
      universityId: user.university_id,
      did: deviceId || null,
      tv: Number(user.token_version || 1),
    },
    "access",
    ACCESS_TTL_SECONDS,
  );
}

export function signImpersonationToken(user, actorId) {
  return signJwt(
    {
      sub: String(user.id),
      role: user.role,
      email: user.email,
      universityId: user.university_id,
      imp: String(actorId),
      tv: Number(user.token_version || 1),
    },
    "access",
    15 * 60,
  );
}

export function signRefreshToken(user, deviceId) {
  return signJwt(
    {
      sub: String(user.id),
      universityId: user.university_id,
      did: deviceId || null,
      tv: Number(user.token_version || 1),
    },
    "refresh",
    REFRESH_TTL_SECONDS,
  );
}

export function parseCookies(header = "") {
  const result = {};
  for (const rawPart of String(header || "").split(";")) {
    const part = rawPart.trim();
    if (!part) continue;
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1);
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function cookieString(name, token, maxAge, pathname = "/") {
  const secure = globalThis.__ACADIENCE_SECURE_COOKIES ? "; Secure" : "";
  return `${name}=${encodeURIComponent(token)}; Path=${pathname}; HttpOnly${secure}; SameSite=Lax; Max-Age=${maxAge}`;
}

function appendCookies(res, cookies) {
  if (typeof res.append === "function") {
    for (const cookie of cookies) res.append("Set-Cookie", cookie);
  } else {
    const existing = res.getHeader?.("Set-Cookie");
    const list = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
    res.setHeader("Set-Cookie", [...list, ...cookies]);
  }
}

export function setAuthCookies(res, user, deviceId) {
  const accessToken = signAccessToken(user, deviceId);
  const refreshToken = signRefreshToken(user, deviceId);
  appendCookies(res, [
    cookieString(ACCESS_COOKIE, accessToken, ACCESS_TTL_SECONDS, "/"),
    cookieString(REFRESH_COOKIE, refreshToken, REFRESH_TTL_SECONDS, "/api/auth"),
  ]);
  return {
    accessToken,
    tokenType: "Bearer",
    expiresIn: ACCESS_TTL_SECONDS,
    refreshExpiresIn: REFRESH_TTL_SECONDS,
  };
}

export function clearSessionCookie(res) {
  appendCookies(res, [
    cookieString(ACCESS_COOKIE, "", 0, "/"),
    cookieString(REFRESH_COOKIE, "", 0, "/api/auth"),
  ]);
}

export function accessTokenFromRequest(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return header.slice(7).trim();
  const cookies = parseCookies(req.headers.cookie || "");
  return cookies[ACCESS_COOKIE] || null;
}

export function refreshTokenFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  return cookies[REFRESH_COOKIE] || null;
}

export function findUserById(userId) {
  return one(
    `SELECT u.*, un.name AS university_name, un.short_name AS university_short, un.domain AS university_domain,
            un.logo_url AS university_logo, un.shard_key AS shard_key,
            d.name AS department_name, d.code AS department_code
       FROM users u
       JOIN universities un ON un.id = u.university_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ? AND u.active = 1`,
    Number(userId),
  );
}

export function userFromRequest(req) {
  const token = accessTokenFromRequest(req);
  const payload = verifyJwt(token, "access");
  if (!payload) return null;
  if (payload.imp) {
    const actor = findUserById(payload.imp);
    if (!actor || !actor.is_platform_admin) return null;
    const impersonated = findUserById(payload.sub);
    if (!impersonated) return null;
    if (payload.tv != null && Number(impersonated.token_version || 1) !== Number(payload.tv)) return null;
    impersonated.impersonated_by = Number(payload.imp);
    return impersonated;
  }
  const deviceId = requestDeviceId(req);
  if (!payload.did || !deviceId || payload.did !== deviceId) return null;
  const user = findUserById(payload.sub);
  if (!user) return null;
  if (payload.tv != null && Number(user.token_version || 1) !== Number(payload.tv)) return null;
  return user;
}

export function userFromRefreshToken(req) {
  const payload = verifyJwt(refreshTokenFromRequest(req), "refresh");
  if (!payload) return null;
  const deviceId = requestDeviceId(req);
  if (!payload.did || !deviceId || payload.did !== deviceId) return null;
  const user = findUserById(payload.sub);
  if (!user) return null;
  if (payload.tv != null && Number(user.token_version || 1) !== Number(payload.tv)) return null;
  return user;
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    universityId: row.university_id,
    departmentId: row.department_id,
    role: row.role,
    email: row.email,
    fullName: row.full_name,
    studentId: row.student_id,
    staffId: row.staff_id,
    title: row.title,
    verified: Boolean(row.verified),
    active: Boolean(row.active),
    avatarColor: row.avatar_color,
    selfieVerification: Boolean(row.selfie_verification),
    onboardingCompleted: Boolean(row.onboarding_completed),
    impersonatedBy: row.impersonated_by || null,
    platformAdmin: Boolean(row.is_platform_admin),
    createdAt: row.created_at || null,
    permissions: permissionsFor(row.role),
    level: row.level || null,
    phone: row.phone || null,
    phoneVerified: Boolean(row.phone_verified),
    office: row.office || null,
    shardKey: row.shard_key || null,
    universityLogo: row.university_logo || null,
    universityName: row.university_name,
    universityShort: row.university_short,
    universityDomain: row.university_domain,
    departmentName: row.department_name,
    departmentCode: row.department_code,
    initials: String(row.full_name || "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  };
}

export function requireAuth(req, res, next) {
  const user = userFromRequest(req);
  if (!user) {
    return res.status(401).json({
      error: "Your session has expired. Please refresh or sign in again.",
      code: "TOKEN_EXPIRED",
    });
  }
  req.user = user;
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Not signed in", code: "UNAUTHENTICATED" });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "You do not have access to this area", code: "FORBIDDEN" });
    }
    next();
  };
}

export function clientIp(req) {
  const trustProxy = Boolean(globalThis.__ACADIENCE_DO_SQL) || runtimeEnv().ACADIENCE_TRUST_PROXY === "1";
  if (trustProxy) {
    const cf = req.headers?.["cf-connecting-ip"];
    const forwarded = req.headers?.["x-forwarded-for"];
    if (cf || forwarded) {
      return String(cf || forwarded).split(",")[0].trim().slice(0, 80);
    }
  }
  return String(req.socket?.remoteAddress || "").split(",")[0].trim().slice(0, 80);
}

export function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

