import type { AuthPayload } from "../types";
import { getDeviceInfo } from "./device";

const API_BASE = "/api";
let accessToken: string | null = null;
let refreshPromise: Promise<AuthPayload | null> | null = null;

// Short-lived client SWR cache & in-flight GET deduplication for instant tab switches.
const GET_CACHE = new Map<string, { data: unknown; storedAt: number }>();
const IN_FLIGHT_GET = new Map<string, Promise<unknown>>();
const GET_CACHE_FRESH_MS = 12_000;
const GET_CACHE_STALE_MS = 60_000;

export function clearApiCache() {
  GET_CACHE.clear();
  IN_FLIGHT_GET.clear();
}

function readableMessage(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  if (Array.isArray(value)) {
    return value.map(readableMessage).filter(Boolean).join(" · ");
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["message", "error", "detail", "msg"]) {
      if (record[key] != null) {
        const text = readableMessage(record[key]);
        if (text) return text;
      }
    }
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return String(value);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  payload?: unknown;
  constructor(message: unknown, status: number, code?: string, payload?: unknown) {
    const text = readableMessage(message) || "Something went wrong. Please try again.";
    super(text);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export function setAccessToken(token: string | null) {
  if (accessToken !== token) clearApiCache();
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

function emit(name: string, detail?: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export async function refreshAccessToken(): Promise<AuthPayload | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json", "X-Device-Id": getDeviceInfo().deviceId },
        signal: controller.signal,
      });
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const data = (await res.json()) as AuthPayload;
      accessToken = data.accessToken;
      emit("acadience:auth-refreshed", data.user);
      return data;
    } catch {
      accessToken = null;
      return null;
    } finally {
      window.clearTimeout(timer);
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

interface ApiOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  retry?: boolean;
  cache?: boolean;
}

function isCacheableGet(path: string, method: string, optCache?: boolean): boolean {
  if (optCache === false || method.toUpperCase() !== "GET") return false;
  if (path.startsWith("/public/check-in/device-status")) return false;
  if (path.includes("/qr") || path.includes("/stream")) return false;
  return true;
}

async function fetchApi<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, headers = {}, signal, retry = true } = options;
  const requestHeaders: Record<string, string> = {
    Accept: "application/json",
    "X-Device-Id": getDeviceInfo().deviceId,
    ...headers,
  };
  if (accessToken) requestHeaders.Authorization = `Bearer ${accessToken}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let res: Response;
  const timeoutController = signal ? null : new AbortController();
  const timeoutId = timeoutController ? window.setTimeout(() => timeoutController.abort(), 20_000) : null;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "include",
      headers: requestHeaders,
      body: payload,
      signal: signal || timeoutController?.signal,
    });
  } catch (error) {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    if ((error as Error)?.name === "AbortError") {
      if (signal?.aborted) throw error;
      throw new ApiError("The request timed out. Check your connection and try again.", 0, "TIMEOUT");
    }
    throw new ApiError("Could not reach the Acadience server. Check your connection and try again.", 0);
  }
  if (timeoutId !== null) window.clearTimeout(timeoutId);

  if (res.status === 401 && retry && !path.startsWith("/auth/login") && !path.startsWith("/auth/refresh")) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return fetchApi<T>(path, { ...options, retry: false });
    }
    clearApiCache();
    emit("acadience:session-expired");
  }

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const message =
      readableMessage(data?.error) ||
      readableMessage(data?.message) ||
      (res.status === 401
        ? "Your session has expired. Please sign in again."
        : "Something went wrong. Please try again.");
    throw new ApiError(message, res.status, data?.code, data);
  }
  if (data?.accessToken) accessToken = data.accessToken;
  return data as T;
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  if (method !== "GET") {
    const result = await fetchApi<T>(path, options);
    clearApiCache();
    return result;
  }

  if (!isCacheableGet(path, method, options.cache) || options.signal) {
    return fetchApi<T>(path, options);
  }

  const cacheKey = `${accessToken ? "auth" : "anon"}:${path}`;
  const cached = GET_CACHE.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.storedAt < GET_CACHE_FRESH_MS) {
    return cached.data as T;
  }

  const revalidate = () => {
    const existing = IN_FLIGHT_GET.get(cacheKey);
    if (existing) return existing as Promise<T>;
    const promise = fetchApi<T>(path, options)
      .then((fresh) => {
        GET_CACHE.set(cacheKey, { data: fresh, storedAt: Date.now() });
        if (GET_CACHE.size > 120) {
          const oldestKey = GET_CACHE.keys().next().value;
          if (oldestKey) GET_CACHE.delete(oldestKey);
        }
        return fresh;
      })
      .finally(() => {
        IN_FLIGHT_GET.delete(cacheKey);
      });
    IN_FLIGHT_GET.set(cacheKey, promise);
    return promise;
  };

  if (cached && now - cached.storedAt < GET_CACHE_STALE_MS) {
    // Stale-while-revalidate: return immediately (0ms) and refresh quietly in background.
    revalidate().catch(() => {});
    return cached.data as T;
  }

  return revalidate();
}

export async function publicConfig() {
  return api<import("../types").PublicConfig>("/public/config", { retry: false });
}
