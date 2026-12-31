import { publicConfig } from "./api";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          execution?: "render" | "execute";
          appearance?: "always" | "execute" | "interaction-only";
          callback?: (token: string) => void;
          "error-callback"?: () => void;
          "expired-callback"?: () => void;
        },
      ) => string;
      execute: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

let scriptPromise: Promise<void> | null = null;
let cachedSiteKey: string | null | undefined = undefined;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  const p = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="challenges.cloudflare.com/turnstile"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile script failed")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Turnstile script failed"));
    document.head.appendChild(script);
  }).catch((err) => {
    scriptPromise = null;
    throw err;
  });
  scriptPromise = p;
  return p;
}

async function resolveSiteKey(): Promise<string | null> {
  if (cachedSiteKey !== undefined) return cachedSiteKey;
  try {
    const cfg = (await publicConfig()) as { turnstileSiteKey?: string | null };
    cachedSiteKey = cfg?.turnstileSiteKey || null;
  } catch {
    cachedSiteKey = null;
  }
  return cachedSiteKey;
}

/**
 * Obtains a single-use invisible Cloudflare Turnstile token for the given action.
 * Returns null gracefully when Turnstile is not configured (local dev).
 */
export async function getTurnstileToken(action: string): Promise<string | null> {
  const sitekey = await resolveSiteKey();
  if (!sitekey) return null;

  await loadTurnstileScript();
  if (!window.turnstile) return null;

  return new Promise((resolve) => {
    const container = document.createElement("div");
    container.style.position = "fixed";
    container.style.left = "-9999px";
    container.style.top = "-9999px";
    document.body.appendChild(container);

    let settled = false;
    let widgetId: string | null = null;
    const cleanup = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
      } catch {
        // ignore
      }
      container.remove();
      resolve(token);
    };

    const timer = window.setTimeout(() => cleanup(null), 10_000);

    try {
      widgetId = window.turnstile!.render(container, {
        sitekey,
        action,
        execution: "execute",
        appearance: "interaction-only",
        callback: (token) => cleanup(token),
        "error-callback": () => cleanup(null),
        "expired-callback": () => cleanup(null),
      });
      window.turnstile!.execute(widgetId);
    } catch {
      cleanup(null);
    }
  });
}
