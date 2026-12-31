import { run } from "./db.js";

/**
 * Periodic database maintenance:
 * 1. Purges expired OTP, SMS auth, phone verification, and stale rate-limit rows.
 * 2. Marks naturally expired active attendance sessions as ended.
 */
export function runMaintenance(nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const rateLimitCutoff = nowMs - 2 * 60 * 60_000; // 2 hours older than any window

  const expiredSms = run(
    "DELETE FROM sms_auth_requests WHERE expires_at < ? OR (consumed_at IS NOT NULL AND consumed_at < ?)",
    nowIso,
    new Date(nowMs - 24 * 60 * 60_000).toISOString(),
  );
  const expiredOtps = run(
    "DELETE FROM otps WHERE expires_at < ? OR consumed_at IS NOT NULL",
    nowIso,
  );
  const expiredPhone = run(
    "DELETE FROM phone_verifications WHERE expires_at < ?",
    nowIso,
  );
  const expiredWebAuthn = run(
    "DELETE FROM webauthn_challenges WHERE expires_at < ?",
    nowIso,
  );
  const staleRateLimits = run(
    "DELETE FROM rate_limit_hits WHERE window_start < ?",
    rateLimitCutoff,
  );
  const closedSessions = run(
    `UPDATE attendance_sessions
        SET status = 'ended', ended_at = COALESCE(ended_at, ends_at)
      WHERE status = 'active' AND ends_at <= ?`,
    nowIso,
  );

  return {
    ranAt: nowIso,
    purged: {
      smsAuthRequests: Number(expiredSms.changes || 0),
      otps: Number(expiredOtps.changes || 0),
      phoneVerifications: Number(expiredPhone.changes || 0),
      rateLimitHits: Number(staleRateLimits.changes || 0),
    },
    closedSessions: Number(closedSessions.changes || 0),
  };
}
