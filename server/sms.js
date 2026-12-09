const DEFAULT_BASE_URL = "https://sms.sasusync.com";

function env() {
  return globalThis.__ACADIENCE_ENV || process.env || {};
}

export function smsConfigured() {
  return Boolean(env().SASUSYNC_API_KEY);
}

export function normalizeGhanaPhone(value) {
  const raw = String(value || "").trim();
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("233") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`;
  if (digits.length === 9 && /^[2-5]/.test(digits)) return `233${digits}`;
  return null;
}

export function localGhanaPhone(value) {
  const normalized = normalizeGhanaPhone(value);
  return normalized ? `0${normalized.slice(3)}` : null;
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
      const error = new Error(message);
      error.status = response.status;
      error.code = "SMS_PROVIDER_ERROR";
      throw error;
    }
    return data || {};
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("The SMS provider did not respond in time. Please try again.");
      timeoutError.code = "SMS_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendPhoneOtp(phone) {
  const number = normalizeGhanaPhone(phone);
  if (!number) {
    const error = new Error("Enter a valid Ghana phone number, for example 0551307929.");
    error.code = "INVALID_PHONE";
    throw error;
  }
  const data = await call("/otp/generate", {
    number,
    sender_id: env().SASUSYNC_SENDER_ID || "0209253226",
    message: "Your Acadience verification code is %otp_code%. It expires in 5 minutes.",
    medium: "sms",
    otp_type: "numeric",
    expiry: 5,
    length: 6,
  });
  if (!data?.otp_id) {
    const error = new Error("The SMS provider did not return a verification ID.");
    error.code = "SMS_PROVIDER_ERROR";
    throw error;
  }
  return { otpId: String(data.otp_id), phone: number };
}

export async function verifyPhoneOtp(otpId, code) {
  const data = await call("/otp/verify", { otp_id: otpId, code: String(code || "").trim() });
  return {
    verified: Boolean(data?.verified),
    reason: String(data?.reason || ""),
    attemptsRemaining: Number(data?.attempts_remaining ?? NaN),
  };
}
