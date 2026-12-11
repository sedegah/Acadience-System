import type { AuthPayload } from "../types";
import { getDeviceInfo } from "./device";

const API_BASE = "/api";
let accessToken: string | null = null;
let refreshPromise: Promise<AuthPayload | null> | null = null;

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
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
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
      return api<T>(path, { ...options, retry: false });
    }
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

export async function publicConfig() {
  return api<import("../types").PublicConfig>("/public/config", { retry: false });
}
