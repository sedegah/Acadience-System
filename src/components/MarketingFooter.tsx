import { Link } from "react-router-dom";
import { BrandMark } from "./Brand";

export function MarketingFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="wo-footer">
      <div className="wo-footer__grid">
        <div className="wo-footer__brand">
          <Link to="/" className="wo-brand">
            <BrandMark size={30} variant="light" />
            <span>Acadience</span>
          </Link>
          <p>
            Verified academic attendance for universities, departments, and lecturers — combining
            rotating QR tokens, GPS venue geofencing, one-device binding, and audit-ready exports.
          </p>
          <a href="mailto:sedkim370@gmail.com" className="wo-footer__email">
            sedkim370@gmail.com
          </a>
        </div>

        <div className="wo-footer__col">
          <h4>Platform</h4>
          <a href="/#live">Live sessions</a>
          <a href="/#verification">Anti-proxy lock</a>
          <a href="/#geofence">Geofence &amp; privacy</a>
          <a href="/#reports">PDF &amp; Excel exports</a>
          <a href="/#mobile">Mobile check-in</a>
        </div>

        <div className="wo-footer__col">
          <h4>Workspaces</h4>
          <Link to="/login">Sign in</Link>
          <Link to="/register">Create account</Link>
          <Link to="/web-checkin">Camera check-in</Link>
          <a href="/#compare">System comparison</a>
          <a href="/#faq">Common questions</a>
        </div>

        <div className="wo-footer__col">
          <h4>Resources &amp; Contact</h4>
          <Link to="/about">About Acadience</Link>
          <a href="/about#principles">Core principles</a>
          <a href="/about#workspaces">Role overview</a>
          <a href="mailto:sedkim370@gmail.com">sedkim370@gmail.com</a>
        </div>
      </div>

      <div className="wo-footer__bottom">
        <span>© {year} Acadience. Verified university attendance.</span>
        <span className="wo-footer__builder">
          Built by <b>Kimathi Elikplim Sedegah</b> ·{" "}
          <a href="mailto:sedkim370@gmail.com">sedkim370@gmail.com</a>
        </span>
      </div>
    </footer>
  );
}
