import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
document.documentElement.dataset.acadienceBuild = "20261231b";
import "./styles.css";
import "./styles-extra.css";
import "./styles-courses.css";
import "./styles-app.css";
import "./styles-student-responsive.css";
import "./styles-dashboard.css";
import "./styles-webcheck.css";
import "./styles-theme-light.css";
import "./styles-brand.css";
import "./styles-wildos-system.css";
import "./styles-landing.css";
import "./styles-chalkboard.css";
import "./styles-whiteboard.css";

// Automatically recover once if a stale lazy-loaded chunk fails after a new deploy.
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  const key = `acadience.chunkReload:${window.location.pathname}`;
  try {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

