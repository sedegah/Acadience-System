const EARTH_RADIUS_M = 6371008.8;

export function haversineMeters(a, b) {
  if (
    !a ||
    !b ||
    !Number.isFinite(Number(a.latitude)) ||
    !Number.isFinite(Number(a.longitude)) ||
    !Number.isFinite(Number(b.latitude)) ||
    !Number.isFinite(Number(b.longitude))
  ) {
    return null;
  }
  const toRad = (value) => (Number(value) * Math.PI) / 180;
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLat = lat2 - lat1;
  const dLon = toRad(Number(b.longitude) - Number(a.longitude));
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function classifyLocation({ distance, radius, accuracy, minAccuracy, flagUncertain = true }) {
  const distanceRounded = distance == null ? null : Math.round(distance);
  const accuracyRounded = accuracy == null ? null : Math.round(accuracy);

  if (distance == null) {
    return {
      status: "rejected",
      reason: "Location unavailable",
      distance: null,
      accuracy: accuracyRounded,
      outside: null,
    };
  }
  if (distance > radius) {
    return {
      status: "rejected",
      reason: `Outside geofence by ${Math.max(0, Math.round(distance - radius))} m`,
      distance: distanceRounded,
      accuracy: accuracyRounded,
      outside: true,
    };
  }
  if (accuracy == null || accuracy <= 0) {
    return {
      status: "rejected",
      reason: "GPS accuracy could not be determined",
      distance: distanceRounded,
      accuracy: null,
      outside: false,
    };
  }
  if (accuracy > 100) {
    return {
      status: "rejected",
      reason: `GPS accuracy too low (±${accuracyRounded} m)`,
      distance: distanceRounded,
      accuracy: accuracyRounded,
      outside: false,
    };
  }
  if (flagUncertain && accuracy > minAccuracy) {
    return {
      status: "flagged",
      reason: `Low GPS accuracy (±${accuracyRounded} m, limit ±${minAccuracy} m)`,
      distance: distanceRounded,
      accuracy: accuracyRounded,
      outside: false,
    };
  }
  if (flagUncertain && distance + accuracy > radius) {
    return {
      status: "flagged",
      reason: "GPS uncertainty near the geofence boundary",
      distance: distanceRounded,
      accuracy: accuracyRounded,
      outside: false,
    };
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
