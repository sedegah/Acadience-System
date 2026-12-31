import crypto from "node:crypto";
import { run } from "./db.js";
import { logger } from "./logger.js";

const DEFAULT_BASE_URL = "https://sms.sasusync.com";

function env() {
  return globalThis.__ACADIENCE_ENV || process.env || {};
}

export function smsConfigured() {
  return Boolean(env().SASUSYNC_API_KEY);
}

export function normalizePhone(value) {
  const raw = String(value || "").trim();
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("233") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`;
  if (digits.length === 9 && /^[2-5]/.test(digits)) return `233${digits}`;
  if (raw.startsWith("+") && digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0")) {
    return digits;
  }
  return null;
}

export const normalizeGhanaPhone = normalizePhone;

export function localGhanaPhone(value) {
  const normalized = normalizePhone(value);
  if (!normalized) return null;
  if (normalized.startsWith("233") && normalized.length === 12) return `0${normalized.slice(3)}`;
  return `+${normalized}`;
}

async function call(path, body) {
  const settings = env();
  const apiKey = settings.SASUSYNC_API_KEY;
  if (!apiKey) {
    const error = new Error("SMS verification is not configured yet.");
    error.code = "SMS_NOT_CONFIGURED";
    throw error;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${settings.SASUSYNC_BASE_URL || DEFAULT_BASE_URL}${path}`, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const message = String(data?.detail || data?.message || data?.error || "The SMS provider rejected the request.");
      logger.error("sms.provider_error", { path, status: response.status, message });
      const error = new Error(message);
      error.status = response.status;
      error.code = "SMS_PROVIDER_ERROR";
      throw error;
    }
    return data || {};
  } catch (error) {
    if (error.name === "AbortError") {
      logger.error("sms.timeout", { path });
      const timeoutError = new Error("The SMS provider did not respond in time. Please try again.");
      timeoutError.code = "SMS_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function hashOtp(code, requestId) {
  const secret = env().ACADIENCE_OTP_SECRET || env().ACADIENCE_JWT_SECRET || "acadience-sms-otp-v1";
  return crypto.createHmac("sha256", secret).update(`${requestId}:${String(code).trim().toUpperCase()}`).digest("hex");
}

export function verifyOtpRow({ table, id, codeHash, attempts, code }) {
  const allowed = ["sms_auth_requests", "phone_verifications"];
  if (!allowed.includes(table)) throw new Error("Invalid OTP table.");
  const idColumn = table === "sms_auth_requests" ? "id" : "user_id";
  const used = Number(attempts || 0);
  if (used >= 5) return { verified: false, reason: "too_many_attempts", attemptsRemaining: 0 };
  const actual = hashOtp(code, id);
  const expected = String(codeHash || "");
  const valid = expected.length === actual.length && crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  if (!valid) {
    run(`UPDATE ${table} SET attempts = attempts + 1 WHERE ${idColumn} = ? AND consumed_at IS NULL AND attempts < 5`, id);
    return { verified: false, reason: "wrong_code", attemptsRemaining: Math.max(0, 4 - used) };
  }
  const claimed = run(
    `UPDATE ${table} SET consumed_at = ? WHERE ${idColumn} = ? AND code_hash = ? AND consumed_at IS NULL AND attempts < 5`,
    new Date().toISOString(),
    id,
    actual,
  );
  if (Number(claimed.changes) !== 1) {
    return { verified: false, reason: "already_verified", attemptsRemaining: 0 };
  }
  return { verified: true, reason: "verified", attemptsRemaining: Math.max(0, 4 - used) };
}

export async function sendPhoneOtp(phone) {
  const number = normalizePhone(phone);
  if (!number) {
    const error = new Error("Enter a valid phone number, for example 0551307929 or +447700900123.");
    error.code = "INVALID_PHONE";
    throw error;
  }
  const code = String(crypto.randomInt(100000, 1000000));
  const data = await call("/api/v1/send", {
    sender: env().SASUSYNC_SENDER_ID || "Acadience",
    recipients: [number],
    message: `Your Acadience verification code is ${code}. It expires in 10 minutes. Do not share it.`,
    route: number.startsWith("233") ? "local" : "international",
  });
  if (!data?.success) {
    const error = new Error("The SMS provider did not accept the verification message.");
    error.code = "SMS_PROVIDER_ERROR";
    throw error;
  }
  return { code, taskId: String(data?.data?.task_id || data?.data?.job_id || ""), phone: number };
}

export async function sendSmsMessage(phone, message) {
  if (!smsConfigured()) return { ok: false, skipped: true };
  const number = normalizePhone(phone);
  if (!number) return { ok: false, skipped: true, reason: "invalid_phone" };
  const data = await call("/api/v1/send", {
    sender: env().SASUSYNC_SENDER_ID || "Acadience",
    recipients: [number],
    message: String(message || "").slice(0, 320),
    route: number.startsWith("233") ? "local" : "international",
  });
  return {
    ok: Boolean(data?.success),
    taskId: String(data?.data?.task_id || data?.data?.job_id || ""),
    phone: number,
  };
}
