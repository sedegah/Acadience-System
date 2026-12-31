import crypto from "node:crypto";
import express from "express";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { all, one, run, audit, notify } from "../db.js";
import {
  clientIp,
  hashPassword,
  requestDeviceId,
  requireAuth,
  setAuthCookies,
} from "../auth.js";
import { normalizeDeviceId } from "../devices.js";
import { profileResponse } from "./auth.js";

export const authProvidersRouter = express.Router();

function env() {
  return globalThis.__ACADIENCE_ENV || process.env || {};
}

function getOriginAndRp(req) {
  const settings = env();
  const configured = String(settings.PUBLIC_URL || "").replace(/\/+$/, "");
  const reqOrigin = String(req.headers.origin || "").replace(/\/+$/, "");
  let origin = reqOrigin || configured;
  if (!origin) {
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:5173").split(",")[0].trim();
    origin = `${proto}://${host}`;
  }
  const url = new URL(origin);
  return { origin: url.origin, rpID: url.hostname, rpName: "Acadience" };
}

function fullUserById(userId) {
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

function googleConfig(req) {
  const settings = env();
  const clientId = String(settings.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(settings.GOOGLE_CLIENT_SECRET || "").trim();
  const { origin } = getOriginAndRp(req);
  const baseUrl = String(settings.PUBLIC_URL || origin).replace(/\/+$/, "");
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUri: `${baseUrl}/api/auth/google/callback`,
    baseUrl,
  };
}

authProvidersRouter.get("/auth/providers", (req, res) => {
  const google = googleConfig(req);
  res.json({
    google: google.configured,
    passkey: true,
  });
});

/* ==========================================================================
   PASSKEYS (WebAuthn: Face ID / Touch ID / Windows Hello / Android Biometrics)
   ========================================================================== */

authProvidersRouter.get("/auth/passkeys", requireAuth, (req, res) => {
  const rows = all(
    `SELECT id, device_name AS deviceName, created_at AS createdAt, last_used_at AS lastUsedAt
       FROM passkeys
      WHERE user_id = ?
      ORDER BY created_at DESC`,
    req.user.id,
  );
  res.json({ passkeys: rows });
});

authProvidersRouter.delete("/auth/passkeys/:id", requireAuth, (req, res) => {
  const id = String(req.params.id || "");
  const existing = one("SELECT id, device_name FROM passkeys WHERE id = ? AND user_id = ?", id, req.user.id);
  if (!existing) return res.status(404).json({ error: "Passkey not found." });
  run("DELETE FROM passkeys WHERE id = ? AND user_id = ?", id, req.user.id);
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "auth.passkey_removed",
    entityType: "user",
    entityId: req.user.id,
    details: { deviceName: existing.device_name },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});

authProvidersRouter.post("/auth/passkey/register/options", requireAuth, async (req, res) => {
  try {
    const { rpID, rpName } = getOriginAndRp(req);
    const existing = all("SELECT id, transports FROM passkeys WHERE user_id = ?", req.user.id);
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: req.user.email,
      userDisplayName: req.user.full_name,
      userID: new TextEncoder().encode(String(req.user.id)),
      attestationType: "none",
      excludeCredentials: existing.map((row) => ({
        id: row.id,
        transports: row.transports ? JSON.parse(row.transports) : undefined,
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    run(
      "INSERT INTO webauthn_challenges (id, user_id, purpose, challenge, expires_at) VALUES (?, ?, 'register', ?, ?)",
      challengeId,
      req.user.id,
      options.challenge,
      expiresAt,
    );
    res.json({ challengeId, options });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Could not start passkey registration." });
  }
});

authProvidersRouter.post("/auth/passkey/register/verify", requireAuth, async (req, res) => {
  try {
    const challengeId = String(req.body?.challengeId || "");
    const response = req.body?.response;
    const deviceName = String(req.body?.deviceName || "This device").trim().slice(0, 80);
    const row = one(
      "SELECT * FROM webauthn_challenges WHERE id = ? AND user_id = ? AND purpose = 'register'",
      challengeId,
      req.user.id,
    );
    if (!row) return res.status(400).json({ error: "Passkey challenge expired. Try again." });
    run("DELETE FROM webauthn_challenges WHERE id = ?", challengeId);
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(410).json({ error: "Passkey challenge expired. Try again." });
    }

    const { origin, rpID } = getOriginAndRp(req);
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: row.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });
    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ error: "Could not verify passkey." });
    }

    const { credential } = verification.registrationInfo;
    const publicKeyB64 = Buffer.from(credential.publicKey).toString("base64");
    const transports = JSON.stringify(credential.transports || []);

    run(
      `INSERT INTO passkeys (id, user_id, university_id, public_key, counter, transports, device_name)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      credential.id,
      req.user.id,
      req.user.university_id,
      publicKeyB64,
      Number(credential.counter || 0),
      transports,
      deviceName,
    );
    audit({
      universityId: req.user.university_id,
      actorId: req.user.id,
      actorName: req.user.full_name,
      action: "auth.passkey_registered",
      entityType: "user",
      entityId: req.user.id,
      details: { deviceName },
      ip: clientIp(req),
    });
    res.status(201).json({
      ok: true,
      passkey: { id: credential.id, deviceName, createdAt: new Date().toISOString(), lastUsedAt: null },
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || "Passkey verification failed." });
  }
});

authProvidersRouter.post("/auth/passkey/login/options", async (req, res) => {
  try {
    const { rpID } = getOriginAndRp(req);
    const email = String(req.body?.email || "").trim().toLowerCase();
    let allowCredentials = undefined;
    if (email) {
      const user = one("SELECT id FROM users WHERE email = ? COLLATE NOCASE AND active = 1", email);
      if (user) {
        const creds = all("SELECT id, transports FROM passkeys WHERE user_id = ?", user.id);
        if (creds.length) {
          allowCredentials = creds.map((row) => ({
            id: row.id,
            transports: row.transports ? JSON.parse(row.transports) : undefined,
          }));
        }
      }
    }
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials,
    });
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    run(
      "INSERT INTO webauthn_challenges (id, user_id, purpose, challenge, expires_at) VALUES (?, NULL, 'login', ?, ?)",
      challengeId,
      options.challenge,
      expiresAt,
    );
    res.json({ challengeId, options });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Could not start passkey sign-in." });
  }
});

authProvidersRouter.post("/auth/passkey/login/verify", async (req, res) => {
  try {
    const challengeId = String(req.body?.challengeId || "");
    const response = req.body?.response;
    const deviceId = normalizeDeviceId(requestDeviceId(req));
    if (!deviceId) {
      return res.status(400).json({ error: "Device identification is required to sign in.", code: "DEVICE_REQUIRED" });
    }
    const row = one("SELECT * FROM webauthn_challenges WHERE id = ? AND purpose = 'login'", challengeId);
    if (!row) return res.status(400).json({ error: "Passkey sign-in expired. Try again." });
    run("DELETE FROM webauthn_challenges WHERE id = ?", challengeId);
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(410).json({ error: "Passkey sign-in expired. Try again." });
    }

    const credId = String(response?.id || "");
    const passkey = one("SELECT * FROM passkeys WHERE id = ?", credId);
    if (!passkey) {
      return res.status(401).json({ error: "No Acadience account is linked to this passkey." });
    }
    const user = fullUserById(passkey.user_id);
    if (!user) {
      return res.status(401).json({ error: "This account is no longer active." });
    }

    const { origin, rpID } = getOriginAndRp(req);
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: row.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(Buffer.from(passkey.public_key, "base64")),
        counter: Number(passkey.counter || 0),
        transports: passkey.transports ? JSON.parse(passkey.transports) : undefined,
      },
      requireUserVerification: false,
    });
    if (!verification.verified) {
      return res.status(401).json({ error: "Passkey verification failed." });
    }

    run(
      "UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?",
      Number(verification.authenticationInfo?.newCounter ?? passkey.counter),
      new Date().toISOString(),
      passkey.id,
    );

    const tokens = setAuthCookies(res, user, deviceId);
    audit({
      universityId: user.university_id,
      actorId: user.id,
      actorName: user.full_name,
      action: "auth.passkey_login",
      entityType: "user",
      entityId: user.id,
      details: { passkeyId: passkey.id, deviceName: passkey.device_name },
      ip: clientIp(req),
    });
    res.json({ user: profileResponse(user), ...tokens });
  } catch (err) {
    res.status(401).json({ error: err?.message || "Passkey sign-in failed." });
  }
});

/* ==========================================================================
   GOOGLE OAUTH 2.0 (Authorization Code + PKCE)
   ========================================================================== */

authProvidersRouter.get("/auth/google/start", (req, res) => {
  const cfg = googleConfig(req);
  if (!cfg.configured) {
    return res.redirect(`${cfg.baseUrl}/login?oauthError=google_not_configured`);
  }
  const role = req.query.role === "lecturer" ? "lecturer" : "student";
  const deviceId = normalizeDeviceId(String(req.query.deviceId || "")) || crypto.randomUUID();
  const state = crypto.randomUUID();
  const verifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

  run(
    "INSERT INTO webauthn_challenges (id, user_id, purpose, challenge, expires_at) VALUES (?, NULL, 'google_oauth', ?, ?)",
    state,
    JSON.stringify({ role, deviceId, verifier }),
    expiresAt,
  );

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", cfg.clientId);
  authUrl.searchParams.set("redirect_uri", cfg.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  return res.redirect(authUrl.toString());
});

authProvidersRouter.get("/auth/google/callback", async (req, res) => {
  const cfg = googleConfig(req);
  const state = String(req.query.state || "");
  const code = String(req.query.code || "");
  const error = String(req.query.error || "");

  if (error || !code || !state) {
    return res.redirect(`${cfg.baseUrl}/login?oauthError=google_cancelled`);
  }

  const row = one("SELECT * FROM webauthn_challenges WHERE id = ? AND purpose = 'google_oauth'", state);
  if (!row) {
    return res.redirect(`${cfg.baseUrl}/login?oauthError=google_expired`);
  }
  run("DELETE FROM webauthn_challenges WHERE id = ?", state);
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return res.redirect(`${cfg.baseUrl}/login?oauthError=google_expired`);
  }

  try {
    const { role, deviceId, verifier } = JSON.parse(row.challenge);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    const tokenData = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok || !tokenData?.access_token) {
      return res.redirect(`${cfg.baseUrl}/login?oauthError=google_token_failed`);
    }

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await userRes.json().catch(() => null);
    const email = String(profile?.email || "").trim().toLowerCase();
    const fullName = String(profile?.name || email.split("@")[0] || "Acadience User").trim();
    if (!email || profile?.email_verified === false) {
      return res.redirect(`${cfg.baseUrl}/login?oauthError=google_unverified_email`);
    }

    let user = one("SELECT * FROM users WHERE email = ? COLLATE NOCASE", email);
    let isNew = false;

    if (user) {
      if (!user.active) {
        return res.redirect(`${cfg.baseUrl}/login?oauthError=account_disabled`);
      }
      // If this was an unverified roster placeholder student, claim it and send to onboarding
      if (!user.verified && !user.phone_verified && user.role === "student") {
        run("UPDATE users SET full_name = ?, verified = 1 WHERE id = ?", fullName, user.id);
      }
    } else {
      const domain = email.split("@")[1] || "";
      const matchedUniversity =
        one("SELECT * FROM universities WHERE domain = ? COLLATE NOCASE", domain) ||
        one("SELECT * FROM universities ORDER BY id LIMIT 1");
      if (!matchedUniversity) {
        return res.redirect(`${cfg.baseUrl}/login?oauthError=no_institution`);
      }
      const inserted = run(
        `INSERT INTO users (university_id, shard_key, department_id, role, email, password_hash, full_name, verified, active, onboarding_completed)
         VALUES (?, ?, NULL, ?, ?, ?, ?, 1, 1, 0)`,
        matchedUniversity.id,
        matchedUniversity.shard_key || null,
        role === "lecturer" ? "lecturer" : "student",
        email,
        hashPassword(crypto.randomBytes(24).toString("base64url")),
        fullName,
      );
      user = one("SELECT * FROM users WHERE id = ?", Number(inserted.lastInsertRowid));
      isNew = true;
    }

    const hydrated = fullUserById(user.id);
    if (!hydrated) {
      return res.redirect(`${cfg.baseUrl}/login?oauthError=account_unavailable`);
    }

    setAuthCookies(res, hydrated, deviceId);
    audit({
      universityId: hydrated.university_id,
      actorId: hydrated.id,
      actorName: hydrated.full_name,
      action: isNew ? "auth.google_registered" : "auth.google_login",
      entityType: "user",
      entityId: hydrated.id,
      details: { email, role: hydrated.role },
      ip: clientIp(req),
    });

    if (isNew) {
      notify({
        universityId: hydrated.university_id,
        userId: hydrated.id,
        type: "success",
        title: "Welcome to Acadience",
        body: "Finish setting up your institution details and phone verification to get started.",
      });
    }

    const dest = hydrated.onboarding_completed ? "/login?oauth=ok" : "/onboarding";
    return res.redirect(`${cfg.baseUrl}${dest}`);
  } catch {
    return res.redirect(`${cfg.baseUrl}/login?oauthError=google_failed`);
  }
});
