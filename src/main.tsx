import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./styles-extra.css";
import "./styles-courses.css";
import "./styles-app.css";
import "./styles-student-responsive.css";
import "./styles-dashboard.css";
import "./styles-webcheck.css";
import "./styles-theme-light.css";
import "./styles-reverted.css";
import "./styles-chalkboard.css";
import "./styles-whiteboard.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

