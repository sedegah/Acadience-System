export interface PreciseLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  samples: number;
}

const WARM_MAX_AGE_MS = 45_000;
let warmFix: (PreciseLocation & { capturedAt: number }) | null = null;
let warmWatchCount = 0;
let warmWatchId: number | null = null;

/**
 * Starts a passive background GPS warm-up while the check-in page is open so
 * that by the time the student taps "Use my current location", a high-accuracy
 * fix is already locked (saving 3–6 seconds on mobile phones).
 */
export function startLocationWarmup(): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) return () => {};
  warmWatchCount += 1;
  if (warmWatchId === null) {
    try {
      warmWatchId = navigator.geolocation.watchPosition(
        (position) => {
          const next = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: Math.round(position.coords.accuracy),
            samples: (warmFix?.samples || 0) + 1,
            capturedAt: Date.now(),
          };
          if (
            !warmFix ||
            Date.now() - warmFix.capturedAt > WARM_MAX_AGE_MS ||
            next.accuracy <= warmFix.accuracy + 4
          ) {
            warmFix = next;
          }
        },
        () => {
          // Silent warm-up: ignore permission/timeout errors until user explicitly requests GPS
        },
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: 10_000 },
      );
    } catch {
      warmWatchId = null;
    }
  }
  return () => {
    warmWatchCount = Math.max(0, warmWatchCount - 1);
    if (warmWatchCount === 0 && warmWatchId !== null) {
      navigator.geolocation.clearWatch(warmWatchId);
      warmWatchId = null;
    }
  };
}

/**
 * Browsers expose a single noisy GPS reading. Watching for a few seconds and
 * keeping the most accurate sample is materially better than one-shot
 * getCurrentPosition, especially on phones near a window or inside a hall.
 */
export function getHighAccuracyPosition(timeoutMs = 7000): Promise<PreciseLocation> {
  if (warmFix && Date.now() - warmFix.capturedAt <= WARM_MAX_AGE_MS && warmFix.accuracy <= 25) {
    return Promise.resolve({
      latitude: warmFix.latitude,
      longitude: warmFix.longitude,
      accuracy: warmFix.accuracy,
      samples: warmFix.samples,
    });
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This browser does not support location access."));
      return;
    }
    let best: PreciseLocation | null =
      warmFix && Date.now() - warmFix.capturedAt <= WARM_MAX_AGE_MS
        ? {
            latitude: warmFix.latitude,
            longitude: warmFix.longitude,
            accuracy: warmFix.accuracy,
            samples: warmFix.samples,
          }
        : null;
    let samples = best?.samples || 0;
    let finished = false;
    let watchId = 0;
    const finish = (error?: GeolocationPositionError) => {
      if (finished) return;
      finished = true;
      navigator.geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
      if (best) {
        warmFix = { ...best, capturedAt: Date.now() };
        resolve(best);
      } else {
        reject(error || new Error("Your location could not be determined."));
      }
    };
    const timer = window.setTimeout(() => finish(), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        samples += 1;
        const candidate: PreciseLocation = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy),
          samples,
        };
        if (!best || candidate.accuracy < best.accuracy) best = candidate;
        // A precise reading can finish early; otherwise keep sampling to improve.
        if (candidate.accuracy <= 15) finish();
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) finish(error);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
    );
  });
}

export function locationErrorMessage(error: unknown) {
  const geolocationError = error as GeolocationPositionError | undefined;
  if (geolocationError?.code === 1) {
    return "Location permission was denied. Allow precise location in your browser settings, then try again.";
  }
  if (geolocationError?.code === 3) {
    return "Getting a precise GPS fix timed out. Move near a window or step outside briefly, then retry.";
  }
  return "Your location could not be determined precisely. Move near a window and retry.";
}
