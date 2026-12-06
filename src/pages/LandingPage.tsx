import { useEffect } from "react";
import { Link } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import { Icon } from "../components/Icon";

const features = [
  { icon: "Scan QR", title: "Dynamic QR codes", text: "Short-lived codes. One valid check-in per student per session." },
  { icon: "Geofence", title: "Geofence verification", text: "Check-ins outside the lecturer’s chosen radius are rejected, with the reason shown." },
  { icon: "Integrity", title: "Integrity score", text: "Every check-in is Verified, Flagged or Rejected. Uncertain location is flagged, never silently absent." },
  { icon: "Analytics", title: "Live lecturer dashboard", text: "Watch present, late, flagged and rejected check-ins arrive in real time." },
  { icon: "Alerts", title: "At-risk alerts", text: "Students hear before they fall below the attendance threshold, not after." },
  { icon: "Report", title: "One-click PDF reports", text: "Export course, student and session reports as PDF, CSV or Excel." },
];

const steps = [
  ["01", "Lecturer starts a session", "Choose the course, capture your location, set the geofence radius and duration."],
  ["02", "A live QR appears", "The code refreshes throughout the session, so screenshots go stale."],
  ["03", "Students scan and verify", "Acadience checks login, enrolment, timing, duplicates and location."],
  ["04", "Records and reports", "Attendance lands on the dashboard, ready to export as PDF."],
];

export function LandingPage() {
  useEffect(() => {
    document.documentElement.classList.add("landing-scroll");
    return () => document.documentElement.classList.remove("landing-scroll");
  }, []);

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-wrap landing-nav">
          <Link to="/" className="landing-brand" aria-label="Acadience home">
            <BrandMark size={36} variant="dark" />
            <span>ACADIENCE</span>
          </Link>
          <nav className="landing-links" aria-label="Landing navigation">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#roles">For everyone</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="landing-nav-actions">
            <Link to="/login" className="landing-btn landing-btn--quiet">Sign in</Link>
            <a href="#demo" className="landing-btn landing-btn--primary">Book a demo</a>
          </div>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-wrap landing-hero__grid">
            <div className="landing-hero__copy">
              <div className="landing-eyebrow">QR attendance · GPS geofencing</div>
              <h1>Attendance, <span>intelligently verified.</span></h1>
              <p>
                Scanning a QR code shouldn’t be enough to count as present. Acadience also checks that students
                are physically where class is happening.
              </p>
              <div className="landing-actions">
                <a href="#demo" className="landing-btn landing-btn--primary landing-btn--large">Book a demo</a>
                <a href="#how" className="landing-btn landing-btn--outline landing-btn--large">See how it works</a>
              </div>
              <div className="landing-trust">
                <span><Icon name="Scan QR" size={14} /> Dynamic QR</span>
                <span><Icon name="Geofence" size={14} /> Geofencing</span>
                <span><Icon name="Integrity" size={14} /> Audit trail</span>
              </div>
            </div>

            <div className="landing-visual" aria-label="Illustration of a live attendance session">
              <div className="landing-orbit landing-orbit--one" />
              <div className="landing-orbit landing-orbit--two" />
              <div className="landing-phone">
                <div className="landing-phone__top"><span>LIVE SESSION</span><span className="landing-live-dot">LIVE</span></div>
                <div className="landing-phone__course">DCIT 307 · Mini Project</div>
                <div className="landing-qr">
                  <svg viewBox="0 0 100 100" role="img" aria-label="Attendance QR code illustration">
                    <rect width="100" height="100" fill="#fff" />
                    <g fill="#0E1B2E">
                      <rect x="7" y="7" width="24" height="24" /><rect x="69" y="7" width="24" height="24" />
                      <rect x="7" y="69" width="24" height="24" /><rect x="39" y="10" width="8" height="8" />
                      <rect x="39" y="39" width="20" height="20" /><rect x="66" y="45" width="10" height="10" />
                      <rect x="80" y="64" width="12" height="12" /><rect x="44" y="72" width="10" height="16" />
                    </g>
                    <g fill="#fff"><rect x="13" y="13" width="12" height="12" /><rect x="75" y="13" width="12" height="12" /><rect x="13" y="75" width="12" height="12" /></g>
                  </svg>
                  <div className="landing-scanline" />
                </div>
                <div className="landing-phone__row"><span className="landing-mini-ring" /><div><small>Code refreshes</small><b>Throughout the session</b></div></div>
                <div className="landing-checkin"><Icon name="Verified" size={16} /> Attendance verified</div>
              </div>
              <span className="landing-float landing-float--one"><b>✓</b> Verified · Student</span>
              <span className="landing-float landing-float--two"><b>!</b> Flagged · GPS ±40 m</span>
            </div>
          </div>
        </section>

        <div className="landing-ticker" aria-hidden="true">
          <div className="landing-ticker__track">
            <span>SCAN · VERIFY · RECORD · REPORT · SCAN · VERIFY · RECORD · REPORT · SCAN · VERIFY · RECORD · REPORT ·</span>
            <span>SCAN · VERIFY · RECORD · REPORT · SCAN · VERIFY · RECORD · REPORT · SCAN · VERIFY · RECORD · REPORT ·</span>
          </div>
        </div>

        <section className="landing-section landing-section--headline">
          <div className="landing-wrap">
            <h2>Being able to scan a code should not automatically mean being <em>present.</em></h2>
            <p>No more proxy sign-ins, shared links or roll calls that eat the first ten minutes of a lecture.</p>
          </div>
        </section>

        <section id="how" className="landing-section landing-section--deep">
          <div className="landing-wrap">
            <div className="landing-eyebrow landing-eyebrow--mint">How it works</div>
            <h2 className="landing-h2">Four steps. Under a minute.</h2>
            <div className="landing-grid landing-grid--four">
              {steps.map(([number, title, text]) => (
                <article className="landing-card landing-step" key={number}><span>{number}</span><h3>{title}</h3><p>{text}</p></article>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="landing-section">
          <div className="landing-wrap">
            <div className="landing-eyebrow">Features</div>
            <h2 className="landing-h2">Built around verification, not just scanning.</h2>
            <div className="landing-grid landing-grid--three">
              {features.map((feature) => (
                <article className="landing-card landing-feature" key={feature.title}>
                  <span className="landing-feature__icon"><Icon name={feature.icon} size={22} /></span>
                  <h3>{feature.title}</h3><p>{feature.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section landing-section--panel">
          <div className="landing-wrap landing-integrity">
            <div>
              <div className="landing-eyebrow landing-eyebrow--mint">Attendance integrity</div>
              <h2 className="landing-h2">Honest about GPS. Fair to students.</h2>
              <p>GPS shows proximity to a venue, not presence in a specific room. So Acadience records how each check-in was verified and lets lecturers review the uncertain ones.</p>
            </div>
            <div className="landing-status-list">
              <div className="landing-status"><div><b>QR valid, inside geofence</b><small>Location accuracy within limits</small></div><span className="landing-pill landing-pill--mint">Verified</span></div>
              <div className="landing-status"><div><b>QR valid, weak GPS signal</b><small>Sent to the lecturer for review</small></div><span className="landing-pill landing-pill--gold">Flagged</span></div>
              <div className="landing-status"><div><b>QR valid, outside the radius</b><small>Student sees how far and what to try</small></div><span className="landing-pill landing-pill--muted">Rejected</span></div>
            </div>
          </div>
        </section>

        <section id="roles" className="landing-section">
          <div className="landing-wrap">
            <div className="landing-eyebrow">For everyone</div>
            <h2 className="landing-h2">One platform, three roles.</h2>
            <div className="landing-grid landing-grid--three">
              <article className="landing-card landing-role"><h3>Students</h3><p>Faster check-ins, clear records.</p><ul><li>Scan and you’re done</li><li>See your percentage per course</li><li>Get alerts before you slip</li><li>Request an excuse in the app</li></ul></article>
              <article className="landing-card landing-role"><h3>Lecturers</h3><p>Less admin, more teaching.</p><ul><li>Start a session in seconds</li><li>Live check-in dashboard</li><li>Review flagged check-ins</li><li>Download PDF reports</li></ul></article>
              <article className="landing-card landing-role"><h3>Administrators</h3><p>One view of the whole institution.</p><ul><li>Departments, venues and policies</li><li>Lecturer compliance tracking</li><li>Audit log of every check-in</li><li>Multi-university ready</li></ul></article>
            </div>
          </div>
        </section>

        <section className="landing-stats">
          <div className="landing-wrap landing-grid landing-grid--four">
            <div><b>1</b><span>workspace to start</span></div>
            <div><b>100%</b><span>location-checked</span></div>
            <div><b>10 min</b><span>rotating QR cycle</span></div>
            <div><b>&lt;1 min</b><span>average check-in</span></div>
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-wrap">
            <div className="landing-eyebrow">Privacy &amp; security</div>
            <h2 className="landing-h2">Your campus data stays yours.</h2>
            <div className="landing-grid landing-grid--three">
              <article className="landing-card"><h3>Location only at check-in</h3><p>Coordinates are captured when a student scans, not tracked in between.</p></article>
              <article className="landing-card"><h3>Role-based access</h3><p>Students, lecturers and admins see only what their role allows.</p></article>
              <article className="landing-card"><h3>Separated by institution</h3><p>Each university gets its own workspace, policies and records.</p></article>
            </div>
          </div>
        </section>

        <section id="faq" className="landing-section landing-section--deep">
          <div className="landing-wrap landing-faq">
            <div className="landing-eyebrow landing-eyebrow--mint">FAQ</div>
            <h2 className="landing-h2">Questions, answered.</h2>
            <details><summary>Can students fake their location?</summary><p>GPS can be spoofed, so Acadience records accuracy and flags suspicious readings for lecturer review instead of trusting a single number.</p></details>
            <details><summary>Does it need an app?</summary><p>Students check in from their phone, and lecturers and admins use the web dashboard.</p></details>
            <details><summary>What if a student’s signal is poor?</summary><p>Uncertain readings are flagged for review, not silently marked absent.</p></details>
            <details><summary>Does it work offline?</summary><p>Offline-aware check-in is on the roadmap. Verified attendance always needs a final validation, so an unverified scan is never treated as confirmed.</p></details>
            <details><summary>Can we export our records?</summary><p>Yes. Export course, student and session reports as PDF, CSV or Excel.</p></details>
          </div>
        </section>

        <section id="demo" className="landing-cta">
          <div className="landing-wrap">
            <h2>Bring Acadience to your campus.</h2>
            <p>See a live session, a geofence and a flagged check-in in a 20-minute demo.</p>
            <form className="landing-demo-form" onSubmit={(event) => event.preventDefault()}>
              <label htmlFor="landing-email" className="sr-only">Work email</label>
              <input id="landing-email" type="email" placeholder="Work email" required />
              <Link to="/register" className="landing-btn landing-btn--dark landing-btn--large">Book a demo</Link>
            </form>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-wrap">
          <div className="landing-footer__top">
            <div className="landing-footer__brand">
              <div className="landing-brand"><BrandMark size={34} variant="dark" /><span>ACADIENCE</span></div>
              <p>Attendance, intelligently verified.</p>
              <small>Built for universities, colleges and independent lecturers.</small>
            </div>
            <div className="landing-footer__links">
              <div><b>Product</b><a href="#features">Features</a><a href="#how">How it works</a><a href="#roles">For everyone</a><a href="#faq">FAQ</a></div>
              <div><b>Access</b><Link to="/login">Sign in</Link><Link to="/register">Create account</Link><Link to="/web-checkin">Camera check-in</Link></div>
              <div><b>Platform</b><a href="#roles">Administrators</a><a href="#features">Reporting</a><a href="#features">Integrity</a><a href="#demo">Book a demo</a></div>
            </div>
          </div>
          <div className="landing-footer__bottom">
            <span>© {new Date().getFullYear()} Acadience. All rights reserved.</span>
            <span>Privacy · Terms · Support</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
