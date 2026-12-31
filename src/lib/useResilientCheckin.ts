import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

const RETRY_DELAYS_MS = [2000, 4000, 8000, 12000];
const OFFLINE_QUEUE_KEY = "acadience.offlineCheckin.v1";
const OFFLINE_MAX_AGE_MS = 2 * 60 * 60_000;

export interface QueuedCheckinPayload {
  token: string;
  studentId: string;
  fullName: string;
  rosterToken?: string;
  courseCode: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  deviceId: string;
  deviceLabel: string;
  capturedAt: string;
}

export function saveOfflineCheckin(payload: QueuedCheckinPayload) {
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadOfflineCheckin(): QueuedCheckinPayload | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QueuedCheckinPayload;
    if (!parsed?.token || !parsed?.capturedAt) return null;
    if (Date.now() - new Date(parsed.capturedAt).getTime() > OFFLINE_MAX_AGE_MS) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearOfflineCheckin() {
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // ignore
  }
}

export function isTransientNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof ApiError) {
    return err.status === 0 || err.status === 408 || err.status === 429 || err.status >= 500;
  }
  if (err instanceof TypeError) return true;
  const msg = String((err as Error)?.message || "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("load failed") ||
    msg.includes("connection")
  );
}

/**
 * Provides resilient check-in submission on weak lecture-hall Wi-Fi:
 * - Tracks online/offline status in real time
 * - Automatically retries transient network failures with backoff
 * - Immediately retries as soon as connectivity returns
 */
export function useResilientCheckin() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [retryPending, setRetryPending] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [retryInSeconds, setRetryInSeconds] = useState(0);

  const pendingActionRef = useRef<(() => Promise<boolean>) | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const clearRetry = useCallback(() => {
    clearTimers();
    pendingActionRef.current = null;
    setRetryPending(false);
    setRetryAttempt(0);
    setRetryInSeconds(0);
  }, [clearTimers]);

  const scheduleAttempt = useCallback(
    (action: () => Promise<boolean>, attemptIndex: number) => {
      clearTimers();
      pendingActionRef.current = action;
      setRetryPending(true);
      setRetryAttempt(attemptIndex + 1);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setRetryInSeconds(0);
        return;
      }

      const delay = RETRY_DELAYS_MS[Math.min(attemptIndex, RETRY_DELAYS_MS.length - 1)];
      const targetAt = Date.now() + delay;
      setRetryInSeconds(Math.ceil(delay / 1000));

      countdownTimerRef.current = window.setInterval(() => {
        const left = Math.max(0, Math.ceil((targetAt - Date.now()) / 1000));
        setRetryInSeconds(left);
      }, 250);

      retryTimerRef.current = window.setTimeout(async () => {
        clearTimers();
        const ok = await action();
        if (ok) {
          clearRetry();
        } else if (attemptIndex + 1 < RETRY_DELAYS_MS.length) {
          scheduleAttempt(action, attemptIndex + 1);
        } else {
          // Keep pendingActionRef so manual "Retry now" or "online" event can still flush it
          setRetryInSeconds(0);
        }
      }, delay);
    },
    [clearRetry, clearTimers],
  );

  const retryNow = useCallback(async () => {
    const action = pendingActionRef.current;
    if (!action) return;
    clearTimers();
    setRetryInSeconds(0);
    const ok = await action();
    if (ok) {
      clearRetry();
    } else {
      scheduleAttempt(action, 0);
    }
  }, [clearRetry, clearTimers, scheduleAttempt]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (pendingActionRef.current) {
        retryNow();
      }
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearTimers();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [clearTimers, retryNow]);

  return {
    isOnline,
    retryPending,
    retryAttempt,
    maxRetries: RETRY_DELAYS_MS.length,
    retryInSeconds,
    scheduleRetry: (action: () => Promise<boolean>) => scheduleAttempt(action, 0),
    clearRetry,
    retryNow,
  };
}
