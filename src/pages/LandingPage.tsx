import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Link, useNavigate } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import { Icon, type IconName } from "../components/Icon";
import "../styles-landing.css";

interface StageSlide {
  id: string;
  step: string;
  label: string;
  bg: string;
  dark?: boolean;
  stubBg: string;
  stubInk: string;
  eyebrow: string;
  title: string;
  meta: string;
  badge: string;
  rows: { name: string; time: string; tag: string; tone: "ok" | "warn" | "off" }[];
}

const STAGE_SLIDES: StageSlide[] = [
  {
    id: "live",
    step: "01",
    label: "Live QR",
    bg: "#eaf1ff",
    stubBg: "#ffffff",
    stubInk: "#0e1b2e",
    eyebrow: "DCIT 307 · LECTURE HALL A",
    title: "Software Engineering",
    meta: "Rotating QR · 50 m geofence",
    badge: "ON NOW · LIVE",
    rows: [
      { name: "Ama Mensah", time: "10:04", tag: "Verified", tone: "ok" },
      { name: "Kojo Asare", time: "10:06", tag: "Verified", tone: "ok" },
      { name: "Nana Boateng", time: "10:08", tag: "GPS ±40 m", tone: "warn" },
      { name: "Akeelah Sedegah", time: "10:09", tag: "Verified", tone: "ok" },
    ],
  },
  {
    id: "geo",
    step: "02",
    label: "Geofence",
    bg: "#e6f5f2",
    stubBg: "#f5f8ff",
    stubInk: "#0e1b2e",
    eyebrow: "VENUE BOUNDARY · 6 M INSIDE",
    title: "Physical Presence",
    meta: "Coordinates checked at scan time",
    badge: "GPS VERIFIED",
    rows: [
      { name: "Within 50 m radius", time: "±7 m", tag: "Verified", tone: "ok" },
      { name: "Weak indoor signal", time: "±42 m", tag: "Flagged", tone: "warn" },
      { name: "Outside lecture hall", time: "184 m", tag: "Rejected", tone: "off" },
      { name: "Background tracking", time: "Never", tag: "Privacy", tone: "ok" },
    ],
  },
  {
    id: "device",
    step: "03",
    label: "1-Device",
    bg: "#f6f5fa",
    stubBg: "#ffffff",
    stubInk: "#0e1b2e",
    eyebrow: "ANTI-PROXY LOCK",
    title: "One Student. One Device.",
    meta: "Shared phones blocked automatically",
    badge: "DEVICE BOUND",
    rows: [
      { name: "Primary phone scan", time: "10:04", tag: "Accepted", tone: "ok" },
      { name: "Second account attempt", time: "10:05", tag: "Blocked", tone: "off" },
      { name: "Forwarded screenshot", time: "Expired", tag: "Stale QR", tone: "off" },
      { name: "Roster enrolment check", time: "Matched", tag: "Verified", tone: "ok" },
    ],
  },
  {
    id: "review",
    step: "04",
    label: "Review",
    bg: "#eef4fc",
    stubBg: "#f5f8ff",
    stubInk: "#0e1b2e",
    eyebrow: "HUMAN-IN-THE-LOOP",
    title: "Fair to Every Student",
    meta: "Uncertain GPS is flagged, not failed",
    badge: "LECTURER REVIEW",
    rows: [
      { name: "Nana Boateng", time: "±40 m", tag: "Approve", tone: "warn" },
      { name: "Kwesi Mensah", time: "Late +12m", tag: "Recorded", tone: "warn" },
      { name: "Efua Asante", time: "±6 m", tag: "Clean", tone: "ok" },
      { name: "Audit log entry", time: "Signed", tag: "Immutable", tone: "ok" },
    ],
  },
  {
    id: "reports",
    step: "05",
    label: "Reports",
    bg: "#0e1b2e",
    dark: true,
    stubBg: "#1c3358",
    stubInk: "#f5f8ff",
    eyebrow: "ONE-CLICK EXPORTS",
    title: "Audit-Ready Records",
    meta: "PDF, Excel & CSV in seconds",
    badge: "EXPORT READY",
    rows: [
      { name: "Session attendance sheet", time: "PDF", tag: "Branded", tone: "ok" },
      { name: "Course standing & risk", time: "Excel", tag: "4 sheets", tone: "ok" },
      { name: "Registry & department", time: "CSV", tag: "Raw data", tone: "ok" },
      { name: "At-risk student alerts", time: "< 75%", tag: "Notified", tone: "warn" },
    ],
  },
];

const problems = [
  ["Proxy attendance", "Friends sign for absent friends.", "Login, live QR and location on every check-in."],
  ["Time wasted", "Lectures open with roll call.", "Students check in while you teach."],
  ["Paper and spreadsheets", "Records nobody fully trusts.", "One central, current record."],
  ["Static codes and links", "Easy to share, easy to abuse.", "Codes refresh throughout the session."],
  ["No transparency", "Students can’t see their standing.", "A live percentage for every course."],
  ["Admin overhead", "Hard to monitor across courses.", "Department and institution dashboards."],
];

const features: [IconName, string, string, string][] = [
  ["Scan QR", "Dynamic QR codes", "Short-lived codes. One valid check-in per student per session.", "rl-span-4"],
  ["Geofence", "Geofence verification", "Check-ins outside the chosen radius are rejected, with the reason shown.", "rl-span-2"],
  ["Integrity", "Integrity score", "Verified, Flagged or Rejected. Uncertain location is flagged, never silently absent.", "rl-span-2"],
  ["Analytics", "Live dashboard", "Watch present, late, flagged and rejected check-ins arrive in real time.", "rl-span-2"],
  ["Alerts", "At-risk alerts", "Students hear before they fall below the threshold, not after.", "rl-span-2"],
  ["Report", "One-click reports", "Export course, student and session reports as PDF, CSV or Excel.", "rl-span-6"],
];

const roles = [
  {
    key: "Students",
    kicker: "PHONE CHECK-IN",
    title: "Fast, clear, fair.",
    desc: "Scan in seconds with no app download required and see your live standing in every course.",
    bg: "#2f5fc4",
    ink: "#ffffff",
    items: ["Scan and you’re done", "Live percentage per course", "Alerts before you slip"],
  },
  {
    key: "Lecturers",
    kicker: "LIVE WORKSPACE",
    title: "Less admin, more teaching.",
    desc: "Open a session in seconds, watch verified check-ins arrive, and review flagged edge cases.",
    bg: "#1c3358",
    ink: "#ffffff",
    items: ["Start a session in seconds", "Review flagged check-ins", "Export PDF, CSV & Excel"],
  },
  {
    key: "Administrators",
    kicker: "INSTITUTION CONTROL",
    title: "One view of campus.",
    desc: "Manage departments, venues, attendance policies, and audit trails across every faculty.",
    bg: "#0e1b2e",
    ink: "#ffffff",
    items: ["Departments, venues & policies", "Multi-university ready", "Complete audit trail"],
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [qrSvg, setQrSvg] = useState("");
  const [activeSlide, setActiveSlide] = useState(0);
  const [shutterOpen, setShutterOpen] = useState(false);
  const [eggVisible, setEggVisible] = useState(false);
  const [eggLeaving, setEggLeaving] = useState(false);
  const [geoPulse, setGeoPulse] = useState(false);
  const logoClicks = useRef(0);
  const clickReset = useRef<number | null>(null);
  const navReset = useRef<number | null>(null);
  const eggTimers = useRef<number[]>([]);

  useEffect(() => {
    QRCode.toString(`${window.location.origin}/about`, {
      type: "svg",
      errorCorrectionLevel: "H",
      margin: 1,
      color: { dark: "#0b0b0c", light: "#ffffff" },
    }).then(setQrSvg).catch(() => setQrSvg(""));
    return () => {
      if (clickReset.current) window.clearTimeout(clickReset.current);
      if (navReset.current) window.clearTimeout(navReset.current);
      eggTimers.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    if (shutterOpen) return;
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % STAGE_SLIDES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [shutterOpen]);

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>(".rl .rl-sec"));
    if (!sections.length) return;
    if (typeof IntersectionObserver === "undefined") {
      sections.forEach((sec) => sec.classList.add("is-revealed"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    sections.forEach((sec) => observer.observe(sec));
    return () => observer.disconnect();
  }, []);

  const handleLogoClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    logoClicks.current += 1;
    if (clickReset.current) window.clearTimeout(clickReset.current);
    if (navReset.current) window.clearTimeout(navReset.current);
    clickReset.current = window.setTimeout(() => { logoClicks.current = 0; }, 2200);
    if (logoClicks.current >= 5) {
      logoClicks.current = 0;
      window.clearTimeout(clickReset.current);
      eggTimers.current.forEach((timer) => window.clearTimeout(timer));
      setEggVisible(true);
      setEggLeaving(false);
      setGeoPulse(true);
      eggTimers.current = [
        window.setTimeout(() => setGeoPulse(false), 1700),
        window.setTimeout(() => setEggLeaving(true), 4300),
        window.setTimeout(() => { setEggVisible(false); setEggLeaving(false); }, 4800),
      ];
      return;
    }
    navReset.current = window.setTimeout(() => {
      if (logoClicks.current === 1) {
        logoClicks.current = 0;
        navigate("/");
      }
    }, 300);
  };

  const slide = STAGE_SLIDES[activeSlide];

  return (
    <div className={`rl ${geoPulse ? "is-geofence-hit" : ""}`}>
      {eggVisible && (
        <div className={`nl-geofence-popup ${eggLeaving ? "is-leaving" : ""}`} role="status" aria-live="polite">
          <span className="nl-geofence-popup__icon">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="15" r="12.5" fill="none" stroke="currentColor" strokeWidth="1" opacity=".28" />
              <path d="M16 28.5c4.8-4.5 8.5-9 8.5-14.1a8.5 8.5 0 1 0-17 0c0 5.1 3.7 9.6 8.5 14.1Z" fill="#ffffff" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="m11.4 14.1 3.2 3.2 6.2-6.4" fill="none" stroke="#2f5fc4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div className="nl-geofence-popup__copy"><small>Geofence verified</small><b>You are exactly where you should be.</b></div>
          <span className="nl-geofence-popup__progress" />
        </div>
      )}

      {/* Top ribbed announcement bar + roll-down shutter (Ralli signature) */}
      <div className="rl-bar">
        <span>Rotating QR + GPS geofencing + 1-device lock are live.</span>
        <button type="button" className="rl-bar__btn" onClick={() => setShutterOpen(true)}>
          Peek ↓
        </button>
      </div>

      <div className={`rl-shutter ${shutterOpen ? "is-open" : ""}`} aria-hidden={!shutterOpen}>
        <div className="rl-shutter__inner">
          <div className="rl-shutter__top">
            <span>Built for campus integrity</span>
            <button type="button" className="rl-shutter__close" onClick={() => setShutterOpen(false)}>
              Roll up ↑
            </button>
          </div>
          <h2 className="rl-shutter__title">Verified presence</h2>
          <p className="rl-shutter__sub">
            Every check-in passes three physical checks before it ever lands on the roster.
          </p>
          <div className="rl-posters">
            <article className="rl-poster rl-poster--blue" style={{ ["--tilt" as string]: "-3deg" }}>
              <span className="rl-tape" aria-hidden="true" />
              <small>01 · LIVE CODE</small>
              <h3>Rotating QR</h3>
              <p>Refreshes throughout class so forwarded screenshots expire automatically.</p>
              <div className="rl-poster__pills">
                <span>Signed tokens</span><span>Live feed</span><span>Zero roll call</span>
              </div>
            </article>
            <article className="rl-poster rl-poster--white" style={{ ["--tilt" as string]: "2deg" }}>
              <span className="rl-tape" aria-hidden="true" />
              <span className="rl-ribbon">VERIFIED</span>
              <small>02 · PROXIMITY</small>
              <h3>GPS Geofence</h3>
              <p>Confirms students are physically at the venue. Uncertain GPS is flagged, not failed.</p>
              <div className="rl-poster__pills">
                <span>Venue radius</span><span>Flagged review</span>
              </div>
            </article>
            <article className="rl-poster rl-poster--dark" style={{ ["--tilt" as string]: "-2.2deg" }}>
              <span className="rl-tape" aria-hidden="true" />
              <small>03 · HARDWARE</small>
              <h3>1-Device Lock</h3>
              <p>One student, one device per session. Shared-phone proxy check-ins are blocked.</p>
              <div className="rl-poster__pills">
                <span>Anti-proxy</span><span>Audit trail</span>
              </div>
            </article>
          </div>
          <div className="rl-shutter__foot">
            <span>Ready to see it in a real lecture hall?</span>
            <button type="button" className="rl-pill-btn" onClick={() => setShutterOpen(false)}>
              Back to Acadience ↑
            </button>
          </div>
        </div>
      </div>

      {/* Color-shifting sticky-feel Hero Stage */}
      <section
        className={`rl-stage ${slide.dark ? "is-dark" : ""}`}
        style={{
          backgroundColor: slide.bg,
          ["--stage-bg" as string]: slide.bg,
          ["--stub-bg" as string]: slide.stubBg,
          ["--stub-ink" as string]: slide.stubInk,
        }}
      >
        <header className="rl-header">
          <Link to="/" className="rl-wordmark" onClick={handleLogoClick} title="Acadience home">
            <BrandMark size={28} variant={slide.dark ? "light" : "dark"} />
            <span>acadience<i className="rl-wordmark__dot">.</i></span>
          </Link>
          <nav className="rl-nav" aria-label="Primary">
            <a href="#features" className="rl-nav__link">
              Features <span className="rl-new">LIVE</span>
            </a>
            <Link to="/login" className="rl-nav__link">Sign in</Link>
            <a href="#demo" className="rl-pill-btn rl-pill-btn--sm">Book a demo</a>
          </nav>
        </header>

        <div className="rl-stage__body">
          <h1 className="rl-hero-title">
            Attendance,<br />intelligently verified.
          </h1>

          {/* Tactile spiral-punched open field book with fanned stacked pages */}
          <div
            className={`rl-book ${activeSlide % 2 === 1 ? "is-alt" : ""}`}
            role="region"
            aria-label="Interactive attendance verification book"
          >
            {/* Fanned background spreads peeking behind the open book */}
            <div
              className="rl-book__stack"
              aria-hidden="true"
              onClick={() => setActiveSlide((current) => (current + 1) % STAGE_SLIDES.length)}
              title="Flip to next verification stage"
            >
              <span className="rl-book__back rl-book__back--1" />
              <span className="rl-book__back rl-book__back--2" />
              <span className="rl-book__back rl-book__back--3" />
            </div>

            <div className="rl-book__sheet">
              {/* Left Book Page: Framed Live Verification Pass Artifact */}
              <div className="rl-book__page rl-book__page--left">
                <div className="rl-page-folio">
                  <span>FIELD PASS · ARTIFACT</span>
                  <b>P. {slide.step} / 05</b>
                </div>

                <div className="rl-pass-poster">
                  <div className="rl-pass-poster__head">
                    <span>{slide.eyebrow}</span>
                    <b><i />LIVE</b>
                  </div>

                  <div className="rl-pass-poster__qr">
                    <span className="rl-qr-corner rl-qr-corner--tl" aria-hidden="true" />
                    <span className="rl-qr-corner rl-qr-corner--tr" aria-hidden="true" />
                    <span className="rl-qr-corner rl-qr-corner--bl" aria-hidden="true" />
                    <span className="rl-qr-corner rl-qr-corner--br" aria-hidden="true" />
                    {qrSvg ? (
                      <div className="rl-pass-poster__svg" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                    ) : (
                      <div className="rl-pass-poster__svg" />
                    )}
                    <span className="rl-scanline" />
                  </div>

                  <div className="rl-pass-poster__chips">
                    <span className="rl-pass-chip">
                      <i className="rl-token-dot" aria-hidden="true" />
                      Rotates every 10m
                    </span>
                    <span className="rl-pass-chip">50m Geofence</span>
                  </div>
                </div>

                <div className="rl-page-caption">
                  <span>Scan with phone camera</span>
                  <b>No app required</b>
                </div>
              </div>

              {/* Die-Cut Punched Center Book Spine */}
              <div className="rl-book__spine" aria-hidden="true">
                <span className="rl-spine__cap rl-spine__cap--top" />
                {Array.from({ length: 17 }).map((_, holeIdx) => (
                  <span className="rl-spine__hole" key={holeIdx} />
                ))}
                <span className="rl-spine__cap rl-spine__cap--bot" />
              </div>

              {/* Right Book Page: Editorial Stage Spread & Ruled Ledger */}
              <div className="rl-book__page rl-book__page--right">
                <div className="rl-book__top">
                  <span className="rl-book__kicker">Stage · {slide.label}</span>
                  <span className="rl-book__badge">{slide.badge}</span>
                </div>

                <div className="rl-book__num" key={`num-${slide.id}`}>
                  {slide.step}
                </div>

                <div className="rl-book__headline" key={`title-${slide.id}`}>
                  <h2>{slide.title}</h2>
                  <p>{slide.meta}</p>
                </div>

                <div className="rl-book__ledger" key={`rows-${slide.id}`}>
                  {slide.rows.slice(0, 3).map((row, idx) => (
                    <div
                      className="rl-ledger-row"
                      key={row.name}
                      style={{ ["--row-i" as string]: idx }}
                    >
                      <span className="rl-ledger-row__main">
                        <i className={`rl-ledger-dot rl-ledger-dot--${row.tone}`} aria-hidden="true" />
                        <b>{row.name}</b>
                        <small>{row.time}</small>
                      </span>
                      <em className={`rl-tag rl-tag--${row.tone}`}>{row.tag}</em>
                    </div>
                  ))}
                </div>

                <div className="rl-book__actions">
                  <a href="#demo" className="rl-pill-btn">Book a demo →</a>
                  <a href="#how" className="rl-pill-btn rl-pill-btn--outline">How it works</a>
                </div>
              </div>
            </div>
          </div>

          <p className="rl-hero-sub">
            Scanning a QR code shouldn’t be enough to count as present. Acadience confirms enrolment, device, and physical venue presence.
          </p>

          {/* Bottom pill scrubber (Ralli day-scrubber style) */}
          <nav className="rl-scrubber" aria-label="Verification stages">
            {STAGE_SLIDES.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`rl-scrubber__item ${activeSlide === idx ? "is-active" : ""}`}
                onClick={() => setActiveSlide(idx)}
              >
                <small>{item.step}</small>
                <b>{item.label}</b>
              </button>
            ))}
          </nav>
        </div>
      </section>

      {/* Editorial Problem Section */}
      <section className="rl-sec rl-sec--white">
        <div className="rl-wrap">
          <div className="rl-sec__head">
            <span className="rl-kicker">The problem</span>
            <h2>Being able to scan a code should not mean being present.</h2>
            <p>Traditional attendance breaks in six places. Acadience fixes each one.</p>
          </div>
          <div className="rl-grid rl-grid--3">
            {problems.map(([title, bad, good]) => (
              <article className="rl-card" key={title}>
                <h3>{title}</h3>
                <p className="rl-bad">✕ {bad}</p>
                <p className="rl-good">✓ {good}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="rl-sec rl-sec--cloud">
        <div className="rl-wrap">
          <div className="rl-sec__head">
            <span className="rl-kicker">How it works</span>
            <h2>Four steps. Under a minute.</h2>
          </div>
          <div className="rl-grid rl-grid--4">
            {[
              ["01", "Lecturer starts a session", "Choose the course, capture your location and set the radius."],
              ["02", "A live QR appears", "The code refreshes throughout the session, so screenshots go stale."],
              ["03", "Students scan and verify", "Login, enrolment, timing, duplicates and location are all checked."],
              ["04", "Records and reports", "Attendance lands on the dashboard, ready to export as PDF, CSV or Excel."],
            ].map(([num, title, text]) => (
              <article className="rl-card rl-card--white" key={num}>
                <span className="rl-step">{num}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Features Bento */}
      <section id="features" className="rl-sec rl-sec--white">
        <div className="rl-wrap">
          <div className="rl-sec__head">
            <span className="rl-kicker">Capabilities</span>
            <h2>Built around verification, not just scanning.</h2>
          </div>
          <div className="rl-bento">
            {features.map(([icon, title, text, span]) => (
              <article className={`rl-card rl-card--cloud ${span}`} key={title}>
                <span className="rl-ico"><Icon name={icon} size={22} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                {title === "One-click reports" && (
                  <div className="rl-tags"><span>PDF</span><span>CSV</span><span>Excel</span></div>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Three Roles Perforated Cards (Ralli "After that" 3-col stub style) */}
      <section className="rl-sec rl-sec--cloud">
        <div className="rl-wrap">
          <div className="rl-sec__head">
            <span className="rl-kicker">One platform, three roles</span>
            <h2>From lecture hall to registry.</h2>
          </div>
          <div className="rl-grid rl-grid--3">
            {roles.map((r) => (
              <article className="rl-stub-card" key={r.key}>
                <div className="rl-stub-card__top" style={{ backgroundColor: r.bg, color: r.ink }}>
                  <small>{r.kicker}</small>
                  <h3>{r.key}</h3>
                  <p>{r.title}</p>
                </div>
                <div className="rl-stub-card__tear" aria-hidden="true" />
                <div className="rl-stub-card__body">
                  <p>{r.desc}</p>
                  <ul>
                    {r.items.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Compare */}
      <section id="compare" className="rl-sec rl-sec--white">
        <div className="rl-wrap">
          <div className="rl-sec__head">
            <span className="rl-kicker">Compare</span>
            <h2>Why scanning alone isn’t enough.</h2>
          </div>
          <div className="rl-compare-wrap">
            <table className="rl-compare">
              <thead>
                <tr>
                  <th><span className="sr-only">Capability</span></th>
                  <th>Paper roll call</th>
                  <th>Static QR code</th>
                  <th className="is-us">Acadience</th>
                </tr>
              </thead>
              <tbody>
                <tr><th>Stops friends signing in for friends</th><td>✕ No</td><td>✕ Codes get forwarded</td><td className="is-us">✓ Login plus a live QR</td></tr>
                <tr><th>Resists shared codes and screenshots</th><td>— Not applicable</td><td>✕ Same code every time</td><td className="is-us">✓ Expires throughout session</td></tr>
                <tr><th>Confirms physical location</th><td>✕ No</td><td>✕ No</td><td className="is-us">✓ Geofence check</td></tr>
                <tr><th>Flags uncertain check-ins for review</th><td>✕ No</td><td>✕ No</td><td className="is-us">✓ Verified, Flagged or Rejected</td></tr>
                <tr><th>Reports and at-risk alerts</th><td>✕ Manual</td><td>Varies by tool</td><td className="is-us">✓ Built in, PDF export</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Honest GPS Split */}
      <section className="rl-sec rl-sec--cloud">
        <div className="rl-wrap rl-split">
          <div>
            <span className="rl-kicker">Attendance integrity</span>
            <h2>Honest about GPS. Fair to students.</h2>
            <p className="rl-split__lead">
              GPS shows proximity to a venue, not presence in a specific room. So Acadience records how each check-in was verified and lets lecturers review the uncertain ones.
            </p>
          </div>
          <div className="rl-statuses">
            <div className="rl-status"><div><b>QR valid, inside geofence</b><small>GPS accuracy within limits</small></div><span className="rl-pill-tag rl-pill-tag--ok">Verified</span></div>
            <div className="rl-status"><div><b>QR valid, weak GPS signal</b><small>Sent to the lecturer for review</small></div><span className="rl-pill-tag rl-pill-tag--warn">Flagged</span></div>
            <div className="rl-status"><div><b>QR valid, outside the radius</b><small>Student sees how far and what to try</small></div><span className="rl-pill-tag rl-pill-tag--off">Rejected</span></div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="rl-sec rl-sec--white">
        <div className="rl-wrap rl-faq">
          <div className="rl-sec__head">
            <span className="rl-kicker">FAQ</span>
            <h2>Questions, answered.</h2>
          </div>
          <details><summary>Can students fake their location?</summary><p>Location can be uncertain, so Acadience records accuracy and flags suspicious readings for lecturer review instead of trusting a single number.</p></details>
          <details><summary>Does it need an app?</summary><p>Students check in straight from their phone browser, and lecturers and admins use the web dashboard.</p></details>
          <details><summary>What if a student’s signal is poor?</summary><p>Uncertain readings are flagged for review, not silently marked absent.</p></details>
          <details><summary>Can we export our records?</summary><p>Yes. Export course, student and session reports as PDF, CSV or Excel.</p></details>
          <details><summary>Where does location data go?</summary><p>Coordinates are captured only when a student scans, never tracked in between.</p></details>
        </div>
      </section>

      {/* Ralli-style Split Organizer CTA Row */}
      <section id="demo" className="rl-sec rl-sec--cloud rl-cta-sec">
        <div className="rl-wrap rl-cta-row">
          <div>
            <h2>Bring Acadience to your campus.</h2>
            <p>See a live session, a geofence, and a flagged check-in in a 20-minute walkthrough.</p>
          </div>
          <div className="rl-cta-row__actions">
            <Link to="/register" className="rl-pill-btn">Create workspace →</Link>
            <Link to="/login" className="rl-pill-btn rl-pill-btn--outline">Sign in</Link>
          </div>
        </div>
      </section>

      {/* Ralli-style ultra-clean single-row footer */}
      <footer className="rl-footer">
        <div className="rl-wrap rl-footer__inner">
          <Link to="/" className="rl-wordmark">
            <span>acadience<i className="rl-wordmark__dot">.</i></span>
          </Link>
          <div className="rl-footer__links">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#compare">Compare</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">Sign in</Link>
            <Link to="/register">Create account</Link>
            <Link to="/about">About</Link>
            <span>© {new Date().getFullYear()} Acadience</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
