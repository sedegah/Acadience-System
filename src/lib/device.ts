const DEVICE_KEY = "acadience.deviceId";

function browserName() {
  const ua = navigator.userAgent;
  if (ua.includes("Edg/")) return "Edge";
  if (ua.includes("OPR/") || ua.includes("Opera")) return "Opera";
  if (ua.includes("Chrome/") && !ua.includes("Chromium")) return "Chrome";
  if (ua.includes("Firefox/")) return "Firefox";
  if (ua.includes("Safari/")) return "Safari";
  return "Browser";
}

function platformName() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Macintosh|Mac OS X/.test(ua)) return "macOS";
  if (/Linux/.test(ua)) return "Linux";
  return "device";
}

export interface DeviceInfo {
  deviceId: string;
  label: string;
}

let memoryDeviceId: string | null = null;

export function getDeviceInfo(): DeviceInfo {
  let deviceId: string | null = memoryDeviceId;
  try {
    deviceId = localStorage.getItem(DEVICE_KEY) || deviceId;
  } catch {
    // Storage unavailable (private mode or blocked third-party storage)
  }
  if (!deviceId) {
    deviceId =
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `device-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    memoryDeviceId = deviceId;
    try {
      localStorage.setItem(DEVICE_KEY, deviceId);
    } catch {
      // Fall back to in-memory device id for this tab
    }
  } else {
    memoryDeviceId = deviceId;
  }
  return { deviceId, label: `${browserName()} on ${platformName()}` };
}

export function resetDevice() {
  memoryDeviceId = null;
  try {
    localStorage.removeItem(DEVICE_KEY);
  } catch {
    // Ignore storage errors
  }
}
