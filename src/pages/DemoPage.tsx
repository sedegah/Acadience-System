import { useEffect } from "react";
import { Link } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import { DemoRequestForm } from "../components/DemoRequestForm";
import { MarketingFooter } from "../components/MarketingFooter";
import { useMarketingScroll } from "../lib/useMarketingScroll";

export function DemoPage() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = "Book a Campus Demo · Acadience Attendance";
    const prevTheme = document.documentElement.dataset.theme;
    const prevScheme = document.documentElement.style.colorScheme;
    document.documentElement.dataset.theme = "light";
    document.documentElement.style.colorScheme = "dark";
    return () => {
      document.title = prevTitle;
      let saved: string | null = null;
      try {
        saved = window.localStorage.getItem("acadience.theme");
      } catch {
        saved = prevTheme || "light";
      }
      const next = saved === "chalkboard" || saved === "whiteboard" ? saved : "light";
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next === "chalkboard" ? "dark" : (prevScheme || "light");
    };
  }, []);

  useMarketingScroll(true);

  return (
    <div className="wo-pg">
      <div className="wo-scroll-progress" aria-hidden="true">
        <span className="wo-scroll-progress__bar" />
      </div>

      {/* DAWN ATMOSPHERIC DEMO HERO */}
      <section className="wo-scn dk s-dawn wo-demo-scene">
        <svg className="wo-scn__bg-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="wo-demo-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1A3A73" />
              <stop offset="36%" stopColor="#39588C" />
              <stop offset="64%" stopColor="#9A8388" />
              <stop offset="78%" stopColor="#566882" />
              <stop offset="100%" stopColor="#102033" />
            </linearGradient>
            <linearGradient id="wo-demo-glow" x1="0.3" y1="0.2" x2="0.6" y2="0.9">
              <stop offset="0%" stopColor="#F4B393" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#8FA8FF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0D1A2B" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="1600" height="900" fill="url(#wo-demo-sky)" />
          <ellipse cx="480" cy="520" rx="540" ry="210" fill="url(#wo-demo-glow)" />
          <path
            d="M0 595 Q240 538 460 564 T900 532 T1310 560 T1600 528 L1600 900 L0 900 Z"
            fill="#233753"
            opacity="0.6"
          />
          <path
            d="M0 644 Q300 604 580 628 T1120 606 T1600 632 L1600 900 L0 900 Z"
            fill="#15273E"
            opacity="0.84"
          />
        </svg>

        <div className="wo-wrap">
          <header className="wo-top">
            <Link to="/" className="wo-brand" title="Acadience home">
              <BrandMark size={32} variant="light" />
              <span>Acadience</span>
            </Link>

            <div className="wo-top__right">
              <Link to="/" className="wo-btn sm ghost">
                Overview
              </Link>
              <Link to="/about" className="wo-btn sm ghost">
                About
              </Link>
              <Link to="/login" className="wo-btn sm">
                Sign in
              </Link>
            </div>
          </header>

          <div id="main" className="wo-two wo-demo-layout">
            <div className="wo-say is-in">
              <h1>Book a campus demo</h1>
              <p>
                Tell us a bit about your institution and we’ll reach out to schedule a short
                walkthrough.
              </p>
            </div>

            <div className="wo-demo-stage">
              <div className="wo-win d is-in" style={{ width: "100%", position: "relative" }}>
                <div className="wo-os-bar d">
                  <span className="wo-os-bar__title">Campus demo</span>
                  <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="wo-demo-win-body">
                  <DemoRequestForm />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* OBSIDIAN FOOTER */}
      <section className="wo-scn dk fin wo-demo-fin">
        <div className="wo-wrap wo-fin">
          <MarketingFooter />
        </div>
      </section>
    </div>
  );
}
