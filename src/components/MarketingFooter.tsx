import { Link } from "react-router-dom";
import { BrandMark } from "./Brand";

export function MarketingFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="wo-footer">
      <div className="wo-footer__row">
        <Link to="/" className="wo-brand" aria-label="Acadience home">
          <BrandMark size={26} variant="light" />
          <span>Acadience</span>
        </Link>

        <nav className="wo-footer__links" aria-label="Footer">
          <Link to="/about">About</Link>
          <Link to="/demo">Book demo</Link>
          <Link to="/login">Sign in</Link>
          <Link to="/register">Create account</Link>
          <a href="https://obliquesuite.com/" target="_blank" rel="noopener noreferrer">
            Oblique Suite
          </a>
          <a href="mailto:sedkim370@gmail.com">Contact</a>
        </nav>
      </div>

      <div className="wo-footer__bottom">
        <span>
          © {year} Acadience · Part of{" "}
          <a href="https://obliquesuite.com/" target="_blank" rel="noopener noreferrer">
            Oblique Suite
          </a>
        </span>
        <span>
          Built by <b>Kimathi Elikplim Sedegah</b> ·{" "}
          <a href="mailto:sedkim370@gmail.com">sedkim370@gmail.com</a>
        </span>
      </div>
    </footer>
  );
}
