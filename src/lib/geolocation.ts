export interface PreciseLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  samples: number;
}

/**
 * Browsers expose a single noisy GPS reading. Watching for a few seconds and
 * keeping the most accurate sample is materially better than one-shot
 * getCurrentPosition, especially on phones near a window or inside a hall.
 */
export function getHighAccuracyPosition(timeoutMs = 7000): Promise<PreciseLocation> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This browser does not support location access."));
      return;
    }
    let best: GeolocationPosition | null = null;
    let samples = 0;
    let finished = false;
    let watchId = 0;
    const finish = (error?: GeolocationPositionError) => {
      if (finished) return;
      finished = true;
      navigator.geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
      if (best) {
        resolve({
          latitude: best.coords.latitude,
          longitude: best.coords.longitude,
          accuracy: Math.round(best.coords.accuracy),
          samples,
        });
      } else {
        reject(error || new Error("Your location could not be determined."));
      }
    };
    const timer = window.setTimeout(() => finish(), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        samples += 1;
        if (!best || position.coords.accuracy < best.coords.accuracy) best = position;
        // A precise reading can finish early; otherwise keep sampling to improve.
        if (position.coords.accuracy <= 12) finish();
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
