import crypto from "node:crypto";
import QRCode from "qrcode";

const PREFIX = "ACD1";

export function currentStep(refreshSeconds, now = Date.now()) {
  return Math.floor(now / 1000 / Math.max(5, refreshSeconds));
}

function signature(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url").slice(0, 22);
}

export function createQrToken(session, now = Date.now()) {
  const refresh = Math.max(5, Number(session.qr_refresh_seconds) || 20);
  const step = currentStep(refresh, now);
  const payload = `${PREFIX}.${session.id}.${step}`;
  return {
    token: `${payload}.${signature(payload, session.secret)}`,
    step,
    issuedAt: step * refresh * 1000,
    expiresAt: (step + 1) * refresh * 1000,
    refreshSeconds: refresh,
  };
}

export function parseQrToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const [, sessionId, stepText, sig] = parts;
  const step = Number(stepText);
  if (!sessionId || !Number.isInteger(step) || step < 0) return null;
  return { sessionId, step, signature: sig, payload: `${parts[0]}.${parts[1]}.${parts[2]}` };
}

export function verifyQrToken(token, session, now = Date.now()) {
  const parsed = parseQrToken(token);
  if (!parsed) return { ok: false, code: "INVALID_TOKEN", message: "This is not a valid Acadience code." };
  if (parsed.sessionId !== session.id) {
    return { ok: false, code: "INVALID_TOKEN", message: "This code belongs to a different session." };
  }
  const expected = signature(parsed.payload, session.secret);
  if (
    parsed.signature.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(parsed.signature), Buffer.from(expected))
  ) {
    return { ok: false, code: "INVALID_TOKEN", message: "This code could not be verified." };
  }
  const refresh = Math.max(5, Number(session.qr_refresh_seconds) || 20);
  const current = currentStep(refresh, now);
  if (parsed.step > current + 1) {
    return { ok: false, code: "INVALID_TOKEN", message: "This code is not valid yet." };
  }
  if (parsed.step < current - 2) {
    return {
      ok: false,
      code: "TOKEN_EXPIRED",
      message: "This QR code has expired. Ask your lecturer to show the refreshed code.",
    };
  }
  return {
    ok: true,
    ageSteps: current - parsed.step,
    expiresAt: (parsed.step + 1) * refresh * 1000,
    refreshSeconds: refresh,
  };
}

export async function qrDataUrl(token) {
  // SVG works in Workers; the PNG/canvas path requires a DOM canvas.
  const svg = await QRCode.toString(token, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: "#2A2C2F", light: "#FFFFFF" },
  });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
