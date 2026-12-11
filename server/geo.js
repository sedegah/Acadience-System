const EARTH_RADIUS_M = 6371008.8;

function finiteCoord(value, maxAbs) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || Math.abs(num) > maxAbs) return null;
  return num;
}

export function haversineMeters(a, b) {
  const lat1Deg = finiteCoord(a?.latitude, 90);
  const lon1Deg = finiteCoord(a?.longitude, 180);
  const lat2Deg = finiteCoord(b?.latitude, 90);
  const lon2Deg = finiteCoord(b?.longitude, 180);
  if (lat1Deg == null || lon1Deg == null || lat2Deg == null || lon2Deg == null) {
    return null;
  }
  const toRad = (value) => (value * Math.PI) / 180;
  const lat1 = toRad(lat1Deg);
  const lat2 = toRad(lat2Deg);
  const dLat = lat2 - lat1;
  const dLon = toRad(lon2Deg - lon1Deg);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function classifyLocation({ distance, radius, accuracy, minAccuracy = 30, flagUncertain = true }) {
  const distanceRounded = distance == null || !Number.isFinite(distance) ? null : Math.round(distance);
  const accuracyRounded = accuracy == null || !Number.isFinite(accuracy) ? null : Math.round(accuracy);
  const validRadius = Number.isFinite(Number(radius)) && Number(radius) > 0 ? Number(radius) : null;

  if (distanceRounded == null || validRadius == null) {
    return {
      status: "rejected",
      reason: "Location unavailable",
      distance: null,
      accuracy: accuracyRounded,
      outside: null,
    };
  }
  if (distance > validRadius) {
    return {
      status: "rejected",
      reason: `Outside geofence by ${Math.max(0, Math.round(distance - validRadius))} m`,
      distance: distanceRounded,
      accuracy: accuracyRounded,
      outside: true,
    };
  }
  const accuracyLimit = Number.isFinite(Number(minAccuracy)) && Number(minAccuracy) > 0 ? Number(minAccuracy) : 30;
  if (flagUncertain) {
    if (accuracyRounded == null) {
      return {
        status: "flagged",
        reason: "GPS accuracy unavailable — flagged for lecturer review",
        distance: distanceRounded,
        accuracy: null,
        outside: false,
      };
    }
    if (accuracyRounded > accuracyLimit || distance + accuracyRounded > validRadius) {
      return {
        status: "flagged",
        reason: `GPS accuracy ±${accuracyRounded} m exceeds ±${accuracyLimit} m or overlaps boundary`,
        distance: distanceRounded,
        accuracy: accuracyRounded,
        outside: false,
      };
    }
  }

  return {
    status: "verified",
    reason: null,
    distance: distanceRounded,
    accuracy: accuracyRounded,
    outside: false,
  };
}

export function formatCoords(latitude, longitude) {
  return `${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`;
}
