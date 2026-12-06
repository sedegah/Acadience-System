export type AcadienceTheme = "light" | "chalkboard";

const THEME_KEY = "acadience.theme";

export function getTheme(): AcadienceTheme {
  return document.documentElement.dataset.theme === "chalkboard" ? "chalkboard" : "light";
}

export function applyTheme(theme: AcadienceTheme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === "chalkboard" ? "dark" : "light";
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Theme still applies for this session when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent("acadience:theme-changed", { detail: { theme } }));
}

export function toggleTheme(): AcadienceTheme {
  const next: AcadienceTheme = getTheme() === "chalkboard" ? "light" : "chalkboard";
  applyTheme(next);
  return next;
}

export const CHALKBOARD_EVENT = "acadience:secret-theme";
