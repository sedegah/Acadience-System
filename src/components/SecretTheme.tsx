import { useEffect, useRef, type ReactNode } from "react";
import { useToast } from "./ui";
import { CHALKBOARD_EVENT, cycleTheme } from "../lib/theme";

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

export function SecretThemeController() {
  const { push } = useToast();
  const progress = useRef<string[]>([]);

  useEffect(() => {
    const announce = (theme: string) => {
      const title = theme === "chalkboard"
        ? "Chalkboard mode enabled."
        : theme === "whiteboard"
          ? "Whiteboard mode enabled."
          : "Back to the light workspace.";
      const message = theme === "chalkboard"
        ? "The lecture hall has changed its lighting."
        : theme === "whiteboard"
          ? "Blue, red and green markers are ready."
          : "Workspace restored.";
      push({ title, message, tone: "success" });
    };

    const isMarketingPage = () =>
      document.querySelector(".wo-pg") !== null ||
      window.location.pathname === "/" ||
      window.location.pathname === "/about";

    const onKeyDown = (event: KeyboardEvent) => {
      if (isMarketingPage()) return;
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const expected = KONAMI[progress.current.length];
      if (key === expected) {
        progress.current.push(key);
        if (progress.current.length === KONAMI.length) {
          progress.current = [];
          announce(cycleTheme());
        }
        return;
      }
      progress.current = key === KONAMI[0] ? [key] : [];
    };

    const onSecret = () => {
      if (isMarketingPage()) return;
      announce(cycleTheme());
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(CHALKBOARD_EVENT, onSecret);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(CHALKBOARD_EVENT, onSecret);
    };
  }, [push]);

  return null;
}

export function SecretThemeLogo({ children, label = "Acadience" }: { children: ReactNode; label?: string }) {
  const taps = useRef(0);
  const reset = useRef<number | null>(null);

  return (
    <span
      className="secret-theme-logo"
      role="button"
      tabIndex={0}
      aria-label={label}
      title={label}
      onClick={() => {
        taps.current += 1;
        if (reset.current) window.clearTimeout(reset.current);
        reset.current = window.setTimeout(() => { taps.current = 0; }, 1800);
        if (taps.current >= 5) {
          taps.current = 0;
          if (reset.current) window.clearTimeout(reset.current);
          window.dispatchEvent(new CustomEvent(CHALKBOARD_EVENT));
        }
      }}
    >
      {children}
    </span>
  );
}
