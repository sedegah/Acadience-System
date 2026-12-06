export type AcadienceTheme = "light" | "chalkboard" | "whiteboard";

const THEME_KEY = "acadience.theme";

export function getTheme(): AcadienceTheme {
  const value = document.documentElement.dataset.theme;
  return value === "chalkboard" || value === "whiteboard" ? value : "light";
}

export function applyTheme(theme: AcadienceTheme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === "light" || theme === "whiteboard" ? "light" : "dark";
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Theme still applies for this session when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent("acadience:theme-changed", { detail: { theme } }));
}

export function cycleTheme(): AcadienceTheme {
  const current = getTheme();
  const next: AcadienceTheme = current === "light" ? "chalkboard" : current === "chalkboard" ? "whiteboard" : "light";
  applyTheme(next);
  return next;
}

export const CHALKBOARD_EVENT = "acadience:secret-theme";
