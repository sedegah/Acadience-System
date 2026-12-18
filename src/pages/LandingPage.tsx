import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import QRCode from "qrcode";
import { Link, useNavigate } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import "../styles-landing.css";

const COMPARE_ROWS = [
  ["Proxy check-ins", "Anyone signs for a friend", "Link shared in group chats", "Card passed around", "1-device lock + rotating QR"],
  ["Physical presence", "Unverified", "Unverified", "Fixed doorway reader", "Venue GPS geofence"],
  ["Indoor GPS drift", "N/A", "Auto-fails or ignored", "N/A", "Flagged for 1-click review"],
  ["Class time lost", "8–15 min roll call", "2–4 min link issues", "Doorway bottleneck", "0 min — scan while teaching"],
  ["Student app install", "None", "Often required", "Physical ID card", "None — phone camera"],
  ["Audit & exports", "Manual typing", "Raw CSV cleanup", "Proprietary logs", "1-click PDF, 4-tab Excel & CSV"],
];

const FAQS = [
  [
    "Do students need to install an app?",
    "No. Students point their phone camera at the projected code, sign in once in their mobile browser, and confirm location.",
  ],
  [
    "What happens when lecture-hall walls weaken GPS?",
    "Uncertain GPS accuracy is never silently marked absent. Acadience flags the check-in with its accuracy reading so the lecturer can approve or reject in one click.",
  ],
  [
    "Does Acadience track student location in the background?",
    "Never. Coordinates are checked once at the exact moment a student taps check-in, and nowhere else.",
  ],
  [
    "Can a student screenshot the QR code and send it to an absent friend?",
    "No. Session tokens rotate continuously so forwarded screenshots expire automatically, and each phone hardware profile is bound to one student per session.",
  ],
  [
    "Can one deployment run across multiple departments or universities?",
    "Yes. Acadience is multi-tenant out of the box with isolated institution workspaces, departments, venue geofences, attendance policies, and audit trails.",
  ],
];

/**
 * Wild OS tactile window-manager shuffle controller:
 * Hovering or clicking any lower-z `.wo-win` computes the shortest escape vector
 * clear of higher-z windows, slides it out via `@keyframes wo-wround`, promotes its
 * z-index at the 45% midpoint, and glides it back on top of the stack.
 */
function shuffleWindowToFront(winEl: HTMLElement) {
  const stage = winEl.closest<HTMLElement>(".wo-stage");
  if (!stage || winEl.dataset.animating === "1") return;

  const wins = Array.from(stage.querySelectorAll<HTMLElement>(".wo-win"));
  if (wins.length < 2) return;

  const myZ = Number(winEl.dataset.z || getComputedStyle(winEl).zIndex || 1);
  const maxZ = Math.max(...wins.map((w) => Number(w.dataset.z || getComputedStyle(w).zIndex || 1)));
  if (myZ >= maxZ) return;

  const r1 = winEl.getBoundingClientRect();
  let bestDx = 0;
  let bestDy = 0;

  for (const other of wins) {
    if (other === winEl) continue;
    const oz = Number(other.dataset.z || getComputedStyle(other).zIndex || 1);
    if (oz <= myZ) continue;
    const r2 = other.getBoundingClientRect();
    const ox = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
    const oy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
    if (ox > 4 && oy > 4) {
      const c1x = r1.left + r1.width / 2;
      const c2x = r2.left + r2.width / 2;
      const c1y = r1.top + r1.height / 2;
      const c2y = r2.top + r2.height / 2;
      if (ox < oy) {
        const dirX = c1x <= c2x ? -1 : 1;
        bestDx = dirX * Math.min(ox + 26, 150);
        bestDy = (c1y <= c2y ? -1 : 1) * Math.min(ox * 0.26, 36);
      } else {
        const dirY = c1y <= c2y ? -1 : 1;
        bestDy = dirY * Math.min(oy + 24, 130);
        bestDx = (c1x <= c2x ? -1 : 1) * Math.min(oy * 0.26, 42);
      }
    }
  }

  if (bestDx === 0 && bestDy === 0) {
    bestDx = 24;
    bestDy = -16;
  }

  winEl.dataset.animating = "1";
  winEl.style.setProperty("--dx", `${Math.round(bestDx)}px`);
  winEl.style.setProperty("--dy", `${Math.round(bestDy)}px`);
  winEl.classList.remove("is-moving");
  void winEl.offsetWidth;
  winEl.classList.add("is-moving");

  window.setTimeout(() => {
    const nextZ = maxZ + 1;
    winEl.dataset.z = String(nextZ);
    winEl.style.zIndex = String(nextZ);
  }, 390);

  window.setTimeout(() => {
    winEl.classList.remove("is-moving");
    winEl.dataset.animating = "0";
  }, 880);
}

function resetStageOrder(stageEl: HTMLElement) {
  const wins = Array.from(stageEl.querySelectorAll<HTMLElement>(".wo-win"));
  wins.forEach((w, idx) => {
    const base = idx + 1;
    w.dataset.z = String(base);
    w.style.zIndex = String(base);
  });
}

export function LandingPage() {
  const navigate = useNavigate();
  const [qrSvg, setQrSvg] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [eggVisible, setEggVisible] = useState(false);
  const [eggLeaving, setEggLeaving] = useState(false);
  const logoClicks = useRef(0);
  const clickReset = useRef<number | null>(null);
  const navReset = useRef<number | null>(null);
  const eggTimers = useRef<number[]>([]);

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
    QRCode.toString(`${window.location.origin}/about`, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 1,
      color: { dark: "#0C0D0F", light: "#FFFFFF" },
    })
      .then(setQrSvg)
      .catch(() => setQrSvg(""));

    return () => {
      if (clickReset.current) window.clearTimeout(clickReset.current);
      if (navReset.current) window.clearTimeout(navReset.current);
      eggTimers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".wo-pg");
    if (!page) return;
    const targets = Array.from(
      page.querySelectorAll<HTMLElement>(".wo-say, .wo-stage .wo-win, .wo-ph, .wo-tblw, .wo-faq")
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

  const handleLogoClick = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    logoClicks.current += 1;
    if (clickReset.current) window.clearTimeout(clickReset.current);
    if (navReset.current) window.clearTimeout(navReset.current);
    clickReset.current = window.setTimeout(() => {
      logoClicks.current = 0;
    }, 2200);

    if (logoClicks.current >= 5) {
      logoClicks.current = 0;
      window.clearTimeout(clickReset.current);
      eggTimers.current.forEach((t) => window.clearTimeout(t));
      setEggVisible(true);
      setEggLeaving(false);
      eggTimers.current = [
        window.setTimeout(() => setEggLeaving(true), 4200),
        window.setTimeout(() => {
          setEggVisible(false);
          setEggLeaving(false);
        }, 4700),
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

  return (
    <div className="wo-pg">
      {eggVisible && (
        <div className={`wo-egg ${eggLeaving ? "is-leaving" : ""}`} role="status" aria-live="polite">
          <span className="wo-egg__dot" aria-hidden="true" />
          <div>
            <b>Geofence verified · 6 m inside</b>
            <span>You are right where you should be.</span>
          </div>
        </div>
      )}

      {/* SCENE 1 — DAWN LAKE HERO (Dark Atmospheric Canvas) */}
      <section className="wo-scn dk s-dawn">
        <svg className="wo-scn__bg-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="wo-dawn-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1A3A73" />
              <stop offset="34%" stopColor="#3B5A8E" />
              <stop offset="62%" stopColor="#9B8488" />
              <stop offset="76%" stopColor="#5D6E86" />
              <stop offset="100%" stopColor="#102033" />
            </linearGradient>
            <linearGradient id="wo-dawn-glow" x1="0.3" y1="0.2" x2="0.6" y2="0.9">
              <stop offset="0%" stopColor="#F4B393" stopOpacity="0.38" />
              <stop offset="55%" stopColor="#8FA8FF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0D1A2B" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="1600" height="900" fill="url(#wo-dawn-sky)" />
          <ellipse cx="520" cy="520" rx="560" ry="210" fill="url(#wo-dawn-glow)" />
          <path
            d="M0 590 Q210 535 410 562 T820 530 T1240 558 T1600 525 L1600 900 L0 900 Z"
            fill="#243854"
            opacity="0.58"
          />
          <path
            d="M0 638 Q280 598 540 626 T1080 604 T1600 630 L1600 900 L0 900 Z"
            fill="#16283F"
            opacity="0.82"
          />
          <rect y="675" width="1600" height="225" fill="#0F1E30" opacity="0.76" />
        </svg>

        <div className="wo-wrap">
          <header className="wo-top">
            <Link to="/" className="wo-brand" onClick={handleLogoClick} title="Acadience">
              <BrandMark size={32} variant="light" />
              <span>Acadience</span>
            </Link>

            <nav className={`wo-nav ${menuOpen ? "is-open" : ""}`} aria-label="Primary">
              <a href="#live" onClick={() => setMenuOpen(false)}>Features</a>
              <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>
              <Link to="/about" onClick={() => setMenuOpen(false)}>About</Link>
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

          <div id="main" className="wo-two wo-hero">
            <div className="wo-say">
              <h1>Verified attendance for lecture halls and phones</h1>
              <p>
                Rotating QR codes, GPS venue checks, and one-device lock. Students scan with their
                camera and need no app.
              </p>
              <div className="wo-btns">
                <Link to="/login" className="wo-btn">
                  Open workspace
                </Link>
                <a href="#demo" className="wo-btn line">
                  Book a campus demo
                </a>
              </div>
            </div>

            <div className="wo-hero__visual">
              <div className="wo-stage wo-stage--hero">
                <div className="wo-win d is-in" style={{ width: "100%", position: "relative" }}>
                  <div className="wo-start">
                    <div className="wo-start__search">
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="11" cy="11" r="7" />
                        <path d="m20 20-3.5-3.5" />
                      </svg>
                      <span>DCIT 307 · Software Engineering — Lecture Hall A</span>
                      <em className="wo-pill-run"><i />Live</em>
                    </div>

                    <div className="wo-start__mid">
                      <div className="wo-start__qr-card">
                        <div className="wo-start__qr-box">
                          {qrSvg ? (
                            <div className="wo-start__qr-svg" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                          ) : (
                            <div className="wo-start__qr-svg" />
                          )}
                          <span className="wo-qr-beam" aria-hidden="true" />
                        </div>
                        <div className="wo-start__qr-meta">
                          <b>Token #A84F</b>
                          <span>Refreshes in 09:42</span>
                        </div>
                      </div>

                      <div className="wo-start__pins">
                        <div className="wo-start__label">
                          <span>Active checks</span>
                          <small>All layers ›</small>
                        </div>
                        <div className="wo-pin-grid">
                          <div className="wo-pin">
                            <span className="wo-pin__ico c-blue">QR</span>
                            <small>Rotating QR</small>
                          </div>
                          <div className="wo-pin">
                            <span className="wo-pin__ico c-mint">50m</span>
                            <small>Geofence</small>
                          </div>
                          <div className="wo-pin">
                            <span className="wo-pin__ico c-peri">1:1</span>
                            <small>Device lock</small>
                          </div>
                          <div className="wo-pin">
                            <span className="wo-pin__ico c-amber">±m</span>
                            <small>Fair review</small>
                          </div>
                          <div className="wo-pin">
                            <span className="wo-pin__ico c-rose">75%</span>
                            <small>Risk alerts</small>
                          </div>
                          <div className="wo-pin">
                            <span className="wo-pin__ico c-slate">PDF</span>
                            <small>Exports</small>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="wo-start__recent">
                      <div className="wo-start__label">
                        <span>Arriving right now</span>
                        <small>44 present ›</small>
                      </div>
                      <div className="wo-recent-grid">
                        <div className="wo-recent-item">
                          <span className="wo-dot ok" />
                          <div>
                            <b>Ama Mensah</b>
                            <small>Verified · 6 m from hall centre</small>
                          </div>
                        </div>
                        <div className="wo-recent-item">
                          <span className="wo-dot ok" />
                          <div>
                            <b>Kojo Asare</b>
                            <small>Verified · Device #9F2A bound</small>
                          </div>
                        </div>
                        <div className="wo-recent-item">
                          <span className="wo-dot warn" />
                          <div>
                            <b>Nana Boateng</b>
                            <small>Indoor GPS ±40 m · Queued for review</small>
                          </div>
                        </div>
                        <div className="wo-recent-item">
                          <span className="wo-dot ok" />
                          <div>
                            <b>Akeelah Sedegah</b>
                            <small>Verified · 10:04:18 GMT</small>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="wo-start__foot">
                      <div className="wo-start__user">
                        <span className="wo-avatar">KM</span>
                        <span>Dr. K. Mensah · Computer Science</span>
                      </div>
                      <div className="wo-start__actions" aria-hidden="true">
                        <span>50 m radius</span>
                        <span>No app needed</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 2 — ESTUARY DAYLIGHT AQUA (Light Scene: Lecturer Live Workspace + Quick Controls) */}
      <section id="live" className="wo-scn lt s-estuary">
        <div className="wo-wrap wo-two">
          <div className="wo-col-stage">
            <div
              className="wo-stage"
              style={{ aspectRatio: "740 / 500" }}
              onMouseLeave={(e) => resetStageOrder(e.currentTarget)}
            >
              {/* Background Light OS Window: Lecturer Live Roster */}
              <div
                className="wo-win l"
                data-z="1"
                style={{ width: "90%", left: "10%", top: "0%", zIndex: 1 }}
                onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
                onClick={(e) => shuffleWindowToFront(e.currentTarget)}
              >
                <div className="wo-os-bar l">
                  <span className="wo-os-bar__title">DCIT 307 · Live session — Week 08</span>
                  <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="wo-os-split l">
                  <aside className="wo-os-rail l">
                    <div className="wo-os-rail__item">Dashboard</div>
                    <div className="wo-os-rail__item">Courses</div>
                    <div className="wo-os-rail__item is-on">Live session</div>
                    <div className="wo-os-rail__item">Flagged (2)</div>
                    <div className="wo-os-rail__item">Reports</div>
                  </aside>
                  <div className="wo-os-pane l">
                    <div className="wo-os-metrics l">
                      <div><small>Present</small><b>44</b></div>
                      <div><small>Flagged</small><b>2</b></div>
                      <div><small>Standing</small><b>93.6%</b></div>
                    </div>
                    <div className="wo-os-list l">
                      <div className="wo-os-row">
                        <b>22237205 · Akeelah Sedegah</b>
                        <span>7 m · 10:04</span>
                        <em className="ok">Verified</em>
                      </div>
                      <div className="wo-os-row">
                        <b>22241019 · Ama Mensah</b>
                        <span>6 m · 10:04</span>
                        <em className="ok">Verified</em>
                      </div>
                      <div className="wo-os-row">
                        <b>22241908 · Nana Boateng</b>
                        <span>±40 m · 10:08</span>
                        <em className="warn">Review</em>
                      </div>
                      <div className="wo-os-row">
                        <b>22239812 · Proxy attempt</b>
                        <span>184 m · Outside</span>
                        <em className="off">Blocked</em>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Foreground Light Quick Settings Popover */}
              <div
                className="wo-win l"
                data-z="2"
                style={{ width: "44%", left: "0%", top: "46%", zIndex: 2 }}
                onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
                onClick={(e) => shuffleWindowToFront(e.currentTarget)}
              >
                <div className="wo-qs">
                  <div className="wo-qs__tiles">
                    <div className="wo-qs__tile is-on">
                      <b>Rotating QR</b>
                      <small>Every 10m</small>
                    </div>
                    <div className="wo-qs__tile is-on">
                      <b>Geofence</b>
                      <small>50 m Hall A</small>
                    </div>
                    <div className="wo-qs__tile is-on">
                      <b>Device lock</b>
                      <small>1:1 strict</small>
                    </div>
                    <div className="wo-qs__tile">
                      <b>Late cutoff</b>
                      <small>15 mins</small>
                    </div>
                  </div>
                  <div className="wo-qs__sliders">
                    <div className="wo-slider-row">
                      <span>50 m</span>
                      <div className="wo-slider"><i style={{ width: "58%" }} /></div>
                    </div>
                    <div className="wo-slider-row">
                      <span>15 min</span>
                      <div className="wo-slider"><i style={{ width: "36%" }} /></div>
                    </div>
                  </div>
                  <div className="wo-qs__foot">
                    <span>● Session active · 00:18 elapsed</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="wo-col-copy">
            <div className="wo-say">
              <h2>Open a session in seconds, teach while they scan</h2>
              <p>
                Project the live code at the front of the room. Verified check-ins stream onto your
                roster in real time while paper sheets disappear.
              </p>
              <Link to="/login" className="wo-lnk">
                Open the lecturer workspace
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 3 — EMBER DUSK (Dark Scene: Anti-Proxy & Hardware Device Lock) */}
      <section id="verification" className="wo-scn dk s-ember">
        <div className="wo-wrap wo-two">
          <div className="wo-col-copy">
            <div className="wo-say">
              <h2>Being able to scan never means being there</h2>
              <p>
                Forwarded screenshots expire automatically, shared phones are blocked from signing
                in a second friend, and venue distance is checked at scan time.
              </p>
              <a href="#geofence" className="wo-lnk">
                How geofence verification works
              </a>
            </div>
          </div>

          <div className="wo-col-stage">
            <div
              className="wo-stage"
              style={{ aspectRatio: "740 / 490" }}
              onMouseLeave={(e) => resetStageOrder(e.currentTarget)}
            >
              {/* Background Dark OS Window: Integrity & Device Binding */}
              <div
                className="wo-win d"
                data-z="1"
                style={{ width: "84%", left: "0%", top: "0%", zIndex: 1 }}
                onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
                onClick={(e) => shuffleWindowToFront(e.currentTarget)}
              >
                <div className="wo-os-bar d">
                  <span className="wo-os-bar__title">Security · Anti-proxy verification</span>
                  <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="wo-os-pane d">
                  <div className="wo-os-metrics d">
                    <div><small>Token window</small><b>Signed · Rotating</b></div>
                    <div><small>Hardware lock</small><b>1 student / phone</b></div>
                    <div><small>Proxy attempts</small><b>3 blocked today</b></div>
                  </div>
                  <div className="wo-os-list d">
                    <div className="wo-os-row">
                      <div>
                        <b>Primary phone · Profile #9F2A</b>
                        <small>Bound to 22241019 for session #408</small>
                      </div>
                      <em className="ok">Locked</em>
                    </div>
                    <div className="wo-os-row">
                      <div>
                        <b>Second student ID on #9F2A</b>
                        <small>Same device attempted a proxy check-in</small>
                      </div>
                      <em className="off">Blocked</em>
                    </div>
                    <div className="wo-os-row">
                      <div>
                        <b>Forwarded group-chat screenshot</b>
                        <small>Previous QR token expired 4 minutes ago</small>
                      </div>
                      <em className="warn">Stale QR</em>
                    </div>
                  </div>
                </div>
              </div>

              {/* Foreground Dark Telemetry Widget */}
              <div
                className="wo-win d glass"
                data-z="2"
                style={{ width: "44%", left: "56%", top: "32%", zIndex: 2 }}
                onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
                onClick={(e) => shuffleWindowToFront(e.currentTarget)}
              >
                <div className="wo-telem">
                  <div className="wo-telem__head">
                    <div>
                      <b>Venue boundary</b>
                      <small>Lecture Hall A · 50 m</small>
                    </div>
                    <em className="wo-pill-run"><i />Active</em>
                  </div>
                  <div className="wo-telem__spark">
                    <div className="wo-telem__row">
                      <span>Median scan distance</span>
                      <b>8.4 m</b>
                    </div>
                    <svg viewBox="0 0 220 44" width="100%" height="44" aria-hidden="true">
                      <path
                        d="M0 34 L28 28 L56 31 L84 18 L112 22 L140 12 L168 19 L196 14 L220 16 L220 44 L0 44 Z"
                        fill="rgba(143, 168, 255, 0.16)"
                      />
                      <path
                        d="M0 34 L28 28 L56 31 L84 18 L112 22 L140 12 L168 19 L196 14 L220 16"
                        fill="none"
                        stroke="#8FA8FF"
                        strokeWidth="2"
                      />
                    </svg>
                  </div>
                  <div className="wo-telem__bar-block">
                    <div className="wo-telem__row">
                      <span>Verified inside radius</span>
                      <b>44 of 47</b>
                    </div>
                    <div className="wo-pbar"><i style={{ width: "93.6%" }} /></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 4 — GRAPHITE WAVES (Dark Scene: Fair Indoor GPS & Human-in-the-Loop Review) */}
      <section id="geofence" className="wo-scn dk s-graphite">
        <div className="wo-wrap wo-two">
          <div className="wo-col-stage">
            <div
              className="wo-stage"
              style={{ aspectRatio: "740 / 490" }}
              onMouseLeave={(e) => resetStageOrder(e.currentTarget)}
            >
              {/* Main Dark Settings Window */}
              <div
                className="wo-win d"
                data-z="1"
                style={{ width: "85%", left: "0%", top: "0%", zIndex: 1 }}
                onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
                onClick={(e) => shuffleWindowToFront(e.currentTarget)}
              >
                <div className="wo-os-bar d">
                  <span className="wo-os-bar__title">Policies · Geofence & privacy</span>
                  <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="wo-os-split d">
                  <aside className="wo-os-rail d">
                    <div className="wo-os-rail__item">Institutions</div>
                    <div className="wo-os-rail__item">Venues</div>
                    <div className="wo-os-rail__item is-on">Geofence rules</div>
                    <div className="wo-os-rail__item">Audit trail</div>
                  </aside>
                  <div className="wo-os-pane d">
                    <div className="wo-os-metrics d">
                      <div><small>Inside radius</small><b>Auto-verified</b></div>
                      <div><small>Weak indoor GPS</small><b>Flagged, not failed</b></div>
                    </div>
                    <div className="wo-os-list d">
                      <div className="wo-os-row">
                        <div>
                          <b>One-shot coordinate check</b>
                          <small>Checked only at scan tap — zero background tracking</small>
                        </div>
                        <em className="ok">Enforced</em>
                      </div>
                      <div className="wo-os-row">
                        <div>
                          <b>Immutable review audit log</b>
                          <small>Every manual approval records lecturer & timestamp</small>
                        </div>
                        <em className="ok">Signed</em>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Foreground OS Prompt Card (Wild OS Firewall Prompt Style) */}
              <div
                className="wo-win d"
                data-z="2"
                style={{ width: "46%", left: "54%", top: "40%", zIndex: 2, borderRadius: "16px" }}
                onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
                onClick={(e) => shuffleWindowToFront(e.currentTarget)}
              >
                <div className="wo-prompt">
                  <div className="wo-prompt__head">
                    <span className="wo-dot warn" />
                    <b>Flagged indoor GPS reading</b>
                  </div>
                  <p>
                    <b>Nana Boateng</b> scanned the live code inside the time window, with indoor
                    signal accuracy of <b>±40 m</b> at Lecture Hall A.
                  </p>
                  <div className="wo-prompt__btns">
                    <span className="wo-pbtn">Mark absent</span>
                    <span className="wo-pbtn primary">Approve present</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="wo-col-copy">
            <div className="wo-say">
              <h2>Fair when indoor GPS drifts, private by design</h2>
              <p>
                Concrete walls weaken phone signals. Uncertain accuracy is queued for a one-click
                lecturer decision instead of silently failing a student, and location is never
                read in the background.
              </p>
              <a href="#compare" className="wo-lnk">
                Compare with paper and static QR
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 5 — ORCHARD DAYLIGHT MESH (Light Scene: Full-Width 3-Window Report Cascade) */}
      <section id="reports" className="wo-scn lt s-orchard">
        <div className="wo-wrap wo-stack">
          <div className="wo-say wo-say--wide">
            <h2>Exports PDF, Excel and CSV in one click</h2>
            <p>
              Official session attendance sheets, four-worksheet Excel course workbooks, and
              institution-wide summaries ready for department review.
            </p>
            <Link to="/login" className="wo-lnk">
              See reports in the workspace
            </Link>
          </div>

          <div
            className="wo-stage wo-stage--cascade"
            onMouseLeave={(e) => resetStageOrder(e.currentTarget)}
          >
            {/* Window 1: Excel 4-Sheet Workbook */}
            <div
              className="wo-win l wo-cas-1"
              data-z="1"
              style={{ zIndex: 1 }}
              onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
              onClick={(e) => shuffleWindowToFront(e.currentTarget)}
            >
              <div className="wo-os-bar l">
                <span className="wo-os-bar__title">acadience-DCIT307-report.xlsx — Tables</span>
                <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
              </div>
              <div className="wo-sheet">
                <div className="wo-sheet__ribbon">
                  <span className="wo-file-pill">File</span>
                  <span>Summary</span>
                  <span>Sessions</span>
                  <span>Students</span>
                  <span>Flagged</span>
                  <code>=AVERAGE(D2:D48) → 92.4%</code>
                </div>
                <table className="wo-sheet__grid">
                  <thead>
                    <tr>
                      <th>Student ID</th>
                      <th>Full Name</th>
                      <th>Attended</th>
                      <th>Standing</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td>22237205</td><td>Akeelah Sedegah</td><td>12 / 12</td><td>100%</td><td>On track</td></tr>
                    <tr><td>22241019</td><td>Ama Mensah</td><td>11 / 12</td><td>91.7%</td><td>On track</td></tr>
                    <tr><td>22240551</td><td>Kojo Asare</td><td>11 / 12</td><td>91.7%</td><td>On track</td></tr>
                    <tr className="is-watch"><td>22238190</td><td>Kwesi Mensah</td><td>8 / 12</td><td>66.7%</td><td>At risk (&lt;75%)</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Window 2: Branded PDF Attendance Sheet */}
            <div
              className="wo-win l wo-cas-2"
              data-z="2"
              style={{ zIndex: 2 }}
              onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
              onClick={(e) => shuffleWindowToFront(e.currentTarget)}
            >
              <div className="wo-os-bar l">
                <span className="wo-os-bar__title">DCIT307_Week08_Official_Sheet.pdf — Viewer</span>
                <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
              </div>
              <div className="wo-pdf">
                <div className="wo-pdf__paper">
                  <div className="wo-pdf__head">
                    <div>
                      <b>DEPARTMENT OF COMPUTER SCIENCE</b>
                      <small>DCIT 307 · Software Engineering · Lecture Hall A</small>
                    </div>
                    <span className="wo-pdf__seal">VERIFIED PDF</span>
                  </div>
                  <div className="wo-pdf__stats">
                    <div><small>Enrolled</small><b>47</b></div>
                    <div><small>Verified</small><b>44</b></div>
                    <div><small>Reviewed</small><b>2</b></div>
                    <div><small>Attendance</small><b>97.8%</b></div>
                  </div>
                  <div className="wo-pdf__lines">
                    <span>22237205 · Akeelah Sedegah — Present (QR + 7 m GPS)</span>
                    <span>22241019 · Ama Mensah — Present (QR + 6 m GPS)</span>
                    <span>22241908 · Nana Boateng — Approved by Dr. K. Mensah</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Window 3: Multi-University Admin Control Centre */}
            <div
              className="wo-win d wo-cas-3"
              data-z="3"
              style={{ zIndex: 3 }}
              onMouseEnter={(e) => shuffleWindowToFront(e.currentTarget)}
              onClick={(e) => shuffleWindowToFront(e.currentTarget)}
            >
              <div className="wo-os-bar d">
                <span className="wo-os-bar__title">Administration · Multi-institution overview</span>
                <span className="wo-os-bar__btns" aria-hidden="true"><i /><i /><i /></span>
              </div>
              <div className="wo-os-pane d">
                <div className="wo-os-metrics d">
                  <div><small>Active campuses</small><b>Multi-tenant</b></div>
                  <div><small>Threshold policy</small><b>75% minimum</b></div>
                  <div><small>Early warnings</small><b>Automatic</b></div>
                </div>
                <div className="wo-bars-mini">
                  <div className="wo-bar-row"><span>Computer Science</span><div><i style={{ width: "94%" }} /></div><b>94%</b></div>
                  <div className="wo-bar-row"><span>Business School</span><div><i style={{ width: "89%" }} /></div><b>89%</b></div>
                  <div className="wo-bar-row"><span>Engineering</span><div><i style={{ width: "91%" }} /></div><b>91%</b></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 6 — MIDNIGHT GRAPHITE (Dark Scene: 3 Staggered Student Phones + Comparison + FAQ) */}
      <section id="mobile" className="wo-scn dk s-midnight">
        <div className="wo-wrap wo-two">
          <div className="wo-col-copy">
            <div className="wo-say">
              <h2>Works on every student’s phone</h2>
              <p>
                Students scan with their normal camera, confirm venue presence in seconds, and see
                their exact attendance percentage and early threshold alerts in every course.
              </p>
              <Link to="/register" className="wo-lnk">
                Create a student or staff account
              </Link>
            </div>
          </div>

          <div className="wo-col-stage">
            <div className="wo-phones">
              {/* Phone 1: Camera Scan & Geofence Check */}
              <div className="wo-ph wo-ph--side">
                <div className="wo-ph__screen">
                  <div className="wo-ph__status"><span>09:41</span><span>5G · 98%</span></div>
                  <div className="wo-ph__title">
                    <small>LIVE CHECK-IN</small>
                    <b>DCIT 307 · Hall A</b>
                  </div>
                  <div className="wo-ph__ring">
                    <div className="wo-ph__ring-core">
                      <b>6 m</b>
                      <small>Inside 50 m</small>
                    </div>
                  </div>
                  <div className="wo-ph__checks">
                    <span>✓ Rotating QR valid</span>
                    <span>✓ Device #9F2A bound</span>
                  </div>
                  <div className="wo-ph__cta">Attendance verified</div>
                </div>
              </div>

              {/* Phone 2 (Center Elevated): Live Course Standing */}
              <div className="wo-ph wo-ph--center">
                <div className="wo-ph__screen">
                  <div className="wo-ph__status"><span>09:41</span><span>5G · 98%</span></div>
                  <div className="wo-ph__title">
                    <small>SEMESTER STANDING</small>
                    <b>92.8% overall</b>
                  </div>
                  <div className="wo-ph__courses">
                    <div className="wo-ph__course">
                      <div><b>DCIT 307</b><span>96%</span></div>
                      <div className="wo-pbar"><i style={{ width: "96%" }} /></div>
                    </div>
                    <div className="wo-ph__course">
                      <div><b>DCIT 303</b><span>92%</span></div>
                      <div className="wo-pbar"><i style={{ width: "92%" }} /></div>
                    </div>
                    <div className="wo-ph__course">
                      <div><b>DCIT 305</b><span className="warn">76%</span></div>
                      <div className="wo-pbar warn"><i style={{ width: "76%" }} /></div>
                    </div>
                    <div className="wo-ph__course">
                      <div><b>MATH 351</b><span>90%</span></div>
                      <div className="wo-pbar"><i style={{ width: "90%" }} /></div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Phone 3: Proactive Threshold Alerts */}
              <div className="wo-ph wo-ph--side">
                <div className="wo-ph__screen">
                  <div className="wo-ph__status"><span>09:41</span><span>5G · 98%</span></div>
                  <div className="wo-ph__title">
                    <small>STUDENT ALERTS</small>
                    <b>Early warnings</b>
                  </div>
                  <div className="wo-ph__alerts">
                    <div className="wo-ph__alert warn">
                      <b>Approaching 75% policy</b>
                      <span>DCIT 305 is at 76%. Attend Thursday’s lecture to stay clear.</span>
                    </div>
                    <div className="wo-ph__alert ok">
                      <b>Verified · DCIT 307</b>
                      <span>Recorded at 10:04 in Lecture Hall A.</span>
                    </div>
                    <div className="wo-ph__alert ok">
                      <b>Review approved</b>
                      <span>Dr. Mensah approved Tuesday’s flagged check-in.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Comparison Table inside Midnight Scene (Wild OS .tblw flat slate architecture) */}
        <div id="compare" className="wo-wrap wo-subblock">
          <div className="wo-say wo-say--wide">
            <h2>Why universities replace paper and static QR</h2>
          </div>
          <div className="wo-tblw">
            <table>
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Paper sheets</th>
                  <th>Static QR / forms</th>
                  <th>Door hardware</th>
                  <th className="me">Acadience</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map(([cap, paper, form, door, us]) => (
                  <tr key={cap}>
                    <th>{cap}</th>
                    <td>{paper}</td>
                    <td>{form}</td>
                    <td>{door}</td>
                    <td className="me">{us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Hairline FAQ Accordions (Wild OS .faq architecture) */}
        <div id="faq" className="wo-wrap wo-subblock">
          <div className="wo-say wo-say--wide">
            <h2>Common questions</h2>
          </div>
          <div className="wo-faq">
            {FAQS.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* SCENE 7 — OBSIDIAN FINAL CTA & SINGLE-ROW FOOTER (Wild OS .fin) */}
      <section id="demo" className="wo-scn dk fin">
        <div className="wo-wrap wo-fin">
          <h2 className="wo-big">Bring Acadience to your campus</h2>
          <p className="wo-fin__sub">
            Set up a department in minutes or deploy across multiple universities. No student app
            install needed.
          </p>
          <div className="wo-btns">
            <Link to="/login" className="wo-btn">
              Sign in to workspace
            </Link>
            <Link to="/register" className="wo-btn line">
              Create an account
            </Link>
          </div>

          <footer className="wo-foot">
            <nav className="wo-foot__links" aria-label="Footer">
              <a href="#live">Features</a>
              <a href="#reports">Reports</a>
              <a href="#compare">Comparison</a>
              <a href="#faq">FAQ</a>
              <Link to="/about">About</Link>
              <Link to="/login">Sign in</Link>
            </nav>

            <Link to="/about" className="wo-credit" title="Acadience verified attendance">
              <BrandMark size={16} variant="light" />
              <span>Acadience</span>
            </Link>
          </footer>
        </div>
      </section>
    </div>
  );
}
