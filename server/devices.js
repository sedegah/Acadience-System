import { one, run, transaction } from "./db.js";

export function readDeviceCookie(req) {
  const raw = String(req.headers?.cookie || "");
  const match = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith("acadience_device="));
  if (!match) return null;
  try { return normalizeDeviceId(decodeURIComponent(match.split("=")[1] || "")); } catch { return null; }
}

export function rememberDevice(res, deviceId, secure = false) {
  if (!deviceId) return;
  const cookie = `acadience_device=${encodeURIComponent(deviceId)}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly${secure ? "; Secure" : ""}`;
  if (typeof res.append === "function") res.append("Set-Cookie", cookie);
  else res.setHeader("Set-Cookie", cookie);
}

export function normalizeDeviceId(value) {
  const id = String(value || "").trim().slice(0, 120);
  if (id.length < 8 || !/^[A-Za-z0-9._:-]+$/.test(id)) return null;
  return id;
}

export function deviceLabel(value) {
  return String(value || "Browser").trim().replace(/\s+/g, " ").slice(0, 80) || "Browser";
}

/**
 * Binds a student device to one account.
 * - A device can never be shared by two student accounts.
 * - When institution device binding is on, a student account can use only one device.
 * Staff accounts are intentionally not device-locked: shared administration
 * workstations are a legitimate use case, and the attendance fraud risk is on
 * student check-ins.
 */
export function resolveStudentDevice({ userId, deviceId, label, deviceBinding = true }) {
  const cleanId = normalizeDeviceId(deviceId);
  if (!cleanId) {
    return { ok: false, code: "DEVICE_REQUIRED", message: "Device identification is required to continue." };
  }
  return transaction(() => {
    const owner = one("SELECT * FROM devices WHERE device_id = ?", cleanId);
    if (owner && owner.user_id !== userId) {
      return {
        ok: false,
        code: "DEVICE_IN_USE",
        message:
          "This device is already linked to another student account. One device cannot be used for two Acadience logins.",
      };
    }
    const existing = one(
      "SELECT * FROM devices WHERE user_id = ? ORDER BY created_at ASC LIMIT 1",
      userId,
    );
    if (deviceBinding && existing && existing.device_id !== cleanId) {
      return {
        ok: false,
        code: "ACCOUNT_DEVICE_LOCKED",
        message:
          "This student account is already bound to a different device. Ask your administrator to reset the registered device.",
      };
    }
    if (owner) {
      run("UPDATE devices SET last_seen_at = ?, label = ? WHERE id = ?", new Date().toISOString(), deviceLabel(label), owner.id);
      return { ok: true, deviceId: cleanId, label: deviceLabel(label), existing: true };
    }
    run(
      "INSERT INTO devices (user_id, device_id, label) VALUES (?, ?, ?)",
      userId,
      cleanId,
      deviceLabel(label),
    );
    return { ok: true, deviceId: cleanId, label: deviceLabel(label), existing: false };
  });
}

export function studentDeviceIsValid(userId, deviceId) {
  const cleanId = normalizeDeviceId(deviceId);
  if (!cleanId) return false;
  const owner = one("SELECT * FROM devices WHERE device_id = ?", cleanId);
  if (!owner) return false;
  return owner.user_id === userId;
}

export function devicesForUser(userId) {
  return one("SELECT COUNT(*) AS count FROM devices WHERE user_id = ?", userId).count;
}
