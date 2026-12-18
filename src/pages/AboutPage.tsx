import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import "../styles-landing.css";

const PRINCIPLES = [
  [
    "Honest by default",
    "Every check-in carries its verification evidence",
    "Token signature, device profile, and venue distance are recorded together — nothing is marked confirmed without proof.",
  ],
  [
    "Fair to students",
    "Weak indoor GPS is reviewed, never punished",
    "Lecture-hall walls weaken phone GPS. Uncertain readings are flagged for a one-click lecturer decision rather than turned into silent absences.",
  ],
  [
    "Private by design",
    "Zero background tracking, zero app install",
    "Location is read once at the exact moment a student taps check-in in their mobile browser, and nowhere else.",
  ],
  [
    "Multi-institution ready",
    "Isolated workspaces on one platform",
    "Universities, faculties, departments, and independent lecturers run side by side with strict tenant isolation and audit logs.",
  ],
];

const ROLES = [
  {
    role: "Lecturers",
    title: "Start in seconds, teach without roll call",
    body: "Open a live session, project the rotating QR code, watch verified check-ins stream in, approve flagged indoor readings in one click, and export official PDF or 4-tab Excel reports.",
    meta: "Web workspace · Live SSE feed · PDF / XLSX / CSV",
  },
  {
    role: "Students",
    title: "Point your camera and see where you stand",
    body: "Scan from the normal phone camera with no app download. See your live attendance percentage in every course and receive early warnings before slipping below the 75% threshold.",
    meta: "Mobile browser · Live percentage · Early risk alerts",
  },
  {
    role: "Administrators",
    title: "One control centre across campus",
    body: "Configure venue geofence coordinates, attendance policies, academic departments, class rosters, support issues, and immutable audit trails across one or many institutions.",
    meta: "Multi-tenant · Venue geofences · Immutable audit log",
  },
];

export function AboutPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const prevTheme = document.documentElement.dataset.theme;
    const prevScheme = document.documentElement.style.colorScheme;
    document.documentElement.dataset.theme = "light";
    document.documentElement.style.colorScheme = "dark";
    return () => {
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

  useEffect(() => {
    window.scrollTo(0, 0);
    const page = document.querySelector<HTMLElement>(".wo-pg");
    if (!page) return;
    const targets = Array.from(
      page.querySelectorAll<HTMLElement>(".wo-say, .wo-stage .wo-win, .wo-spec, .wo-role-win")
    );
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      targets.forEach((el) => el.classList.add("is-in"));
      return;
    }
    page.classList.add("has-rv");
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="wo-pg">
      {/* SCENE 1 — DAWN ATMOSPHERIC HERO */}
      <section className="wo-scn dk s-dawn">
        <svg className="wo-scn__bg-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="wo-about-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1A3A73" />
              <stop offset="36%" stopColor="#39588C" />
              <stop offset="64%" stopColor="#9A8388" />
              <stop offset="78%" stopColor="#566882" />
              <stop offset="100%" stopColor="#102033" />
            </linearGradient>
          </defs>
          <rect width="1600" height="900" fill="url(#wo-about-sky)" />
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

            <nav className={`wo-nav ${menuOpen ? "is-open" : ""}`} aria-label="Primary">
              <Link to="/" onClick={() => setMenuOpen(false)}>Overview</Link>
              <a href="#principles" onClick={() => setMenuOpen(false)}>Principles</a>
              <a href="#workspaces" onClick={() => setMenuOpen(false)}>Workspaces</a>
              <Link to="/login" className="wo-nav__mobile-cta" onClick={() => setMenuOpen(false)}>
                Sign in to workspace
              </Link>
            </nav>

            <div className="wo-top__right">
              <Link to="/login" className="wo-btn sm">
                Sign in
              </Link>
              <button
                type="button"
                className="wo-nvb"
                aria-label="Toggle navigation"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span />
                <span />
                <span />
              </button>
            </div>
          </header>

          <div className="wo-about-hero">
            <div className="wo-say wo-say--wide is-in">
              <h1>Attendance should mean presence</h1>
              <p>
                Acadience was built around one conviction: being able to scan a code should never
                automatically prove that someone was in the lecture room. We pair dynamic QR tokens,
                venue proximity checks, and human review so records stay honest for lecturers and
                fair to every student.
              </p>
              <div className="wo-btns">
                <Link to="/register" className="wo-btn">
                  Create your workspace
                </Link>
                <a href="#story" className="wo-btn line">
                  Read our story
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 2 — ESTUARY DAYLIGHT AQUA: WHY WE BUILT IT */}
      <section id="story" className="wo-scn lt s-estuary">
        <div className="wo-wrap wo-two">
          <div className="wo-col-copy">
            <div className="wo-say">
              <h2>Roll call is slow, and static codes are easy to game</h2>
              <p>
                Lecturers lose the opening ten minutes of class calling names or passing paper
                around. Static QR screenshots travel through group chats in seconds, letting absent
                students sign in from across town.
              </p>
              <Link to="/web-checkin" className="wo-lnk">
                Try the camera check-in flow
              </Link>
            </div>
          </div>

          <div className="wo-col-stage">
            <div className="wo-stage" style={{ minHeight: "310px" }}>
              <div className="wo-win l" style={{ position: "relative", width: "100%" }}>
                <div className="wo-os-bar l">
                  <span className="wo-os-bar__title">Verification trail · Every scan carries proof</span>
                  <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="wo-os-pane l">
                  <div className="wo-os-metrics l">
                    <div><small>1. Session token</small><b>Signed &amp; rotating</b></div>
                    <div><small>2. Hardware profile</small><b>1 student / device</b></div>
                    <div><small>3. Venue boundary</small><b>GPS radius check</b></div>
                  </div>
                  <div className="wo-os-list l">
                    <div className="wo-os-row">
                      <div>
                        <b>Inside venue radius with clean signal</b>
                        <small>Confirmed immediately with zero lecturer friction</small>
                      </div>
                      <em className="ok">Verified</em>
                    </div>
                    <div className="wo-os-row">
                      <div>
                        <b>Weak indoor signal inside concrete hall</b>
                        <small>Queued for lecturer review — never silently marked absent</small>
                      </div>
                      <em className="warn">Flagged</em>
                    </div>
                    <div className="wo-os-row">
                      <div>
                        <b>Outside venue or shared-phone second account</b>
                        <small>Blocked with the exact reason logged on the audit trail</small>
                      </div>
                      <em className="off">Rejected</em>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 3 — GRAPHITE DARK: PRINCIPLES SPECIFICATION SHEET (Wild OS .spec architecture) */}
      <section id="principles" className="wo-scn dk s-graphite">
        <div className="wo-wrap wo-stack">
          <div className="wo-say wo-say--wide">
            <h2>Verification without punishment</h2>
            <p>
              Four architectural rules govern how Acadience treats student data, location signals,
              and institutional records.
            </p>
          </div>

          <div className="wo-spec">
            <div className="wo-spec__head">
              <h3>System principles &amp; guarantees</h3>
            </div>
            {PRINCIPLES.map(([name, summary, detail]) => (
              <div className="wo-spec__row" key={name}>
                <b>{name}</b>
                <span>{detail}</span>
                <em>{summary}</em>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SCENE 4 — ORCHARD DAYLIGHT MESH: THREE WORKSPACES */}
      <section id="workspaces" className="wo-scn lt s-orchard">
        <div className="wo-wrap wo-stack">
          <div className="wo-say wo-say--wide">
            <h2>One platform from scan to registry report</h2>
            <p>
              Purpose-built workspaces for lecturers, students, and campus administrators sharing a
              single live source of truth.
            </p>
          </div>

          <div className="wo-roles-grid">
            {ROLES.map((item) => (
              <article className="wo-role-win" key={item.role}>
                <div className="wo-os-bar l">
                  <span className="wo-os-bar__title">{item.role}</span>
                  <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="wo-role-win__body">
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                  <small>{item.meta}</small>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SCENE 5 — OBSIDIAN FINAL CTA & SINGLE-ROW FOOTER */}
      <section className="wo-scn dk fin">
        <div className="wo-wrap wo-fin">
          <h2 className="wo-big">Bring honest attendance to your campus</h2>
          <p className="wo-fin__sub">
            Start with a single course, an academic department, or an entire university.
          </p>
          <div className="wo-btns">
            <Link to="/register" className="wo-btn">
              Get started
            </Link>
            <Link to="/login" className="wo-btn line">
              Sign in
            </Link>
          </div>

          <footer className="wo-foot">
            <nav className="wo-foot__links" aria-label="Footer">
              <Link to="/">Overview</Link>
              <a href="#principles">Principles</a>
              <Link to="/web-checkin">Camera check-in</Link>
              <Link to="/login">Sign in</Link>
              <Link to="/register">Create account</Link>
            </nav>

            <Link to="/" className="wo-credit" title="Acadience home">
              <BrandMark size={16} variant="light" />
              <span>Acadience</span>
            </Link>
          </footer>
        </div>
      </section>
    </div>
  );
}
