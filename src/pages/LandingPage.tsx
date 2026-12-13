import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Link, useNavigate } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import { Icon, type IconName } from "../components/Icon";

const problems = [
  ["Proxy attendance", "Friends sign for absent friends.", "Login, live QR and location on every check-in."],
  ["Time wasted", "Lectures open with roll call.", "Students check in while you teach."],
  ["Paper and spreadsheets", "Records nobody fully trusts.", "One central, current record."],
  ["Static codes and links", "Easy to share, easy to abuse.", "Codes refresh throughout the session."],
  ["No transparency", "Students can’t see their standing.", "A live percentage for every course."],
  ["Admin overhead", "Hard to monitor across courses.", "Department and institution dashboards."],
];

const features: [IconName, string, string, string][] = [
  ["Scan QR", "Dynamic QR codes", "Short-lived codes. One valid check-in per student per session.", "nl-span-4"],
  ["Geofence", "Geofence verification", "Check-ins outside the chosen radius are rejected, with the reason shown.", "nl-span-2"],
  ["Integrity", "Integrity score", "Verified, Flagged or Rejected. Uncertain location is flagged, never silently absent.", "nl-span-2"],
  ["Analytics", "Live dashboard", "Watch present, late, flagged and rejected check-ins arrive in real time.", "nl-span-2"],
  ["Alerts", "At-risk alerts", "Students hear before they fall below the threshold, not after.", "nl-span-2"],
  ["Report", "One-click reports", "Export course, student and session reports as PDF, CSV or Excel.", "nl-span-6"],
];

export function LandingPage() {
  const navigate = useNavigate();
  const [qrSvg, setQrSvg] = useState("");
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
      color: { dark: "#0E1B2E", light: "#FFFFFF" },
    }).then(setQrSvg).catch(() => setQrSvg(""));
    return () => {
      if (clickReset.current) window.clearTimeout(clickReset.current);
      if (navReset.current) window.clearTimeout(navReset.current);
      eggTimers.current.forEach((timer) => window.clearTimeout(timer));
    };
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

  return (
    <div className={`nl ${geoPulse ? "is-geofence-hit" : ""}`}>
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
      <nav className="nl-nav">
        <Link to="/" className="nl-brand" onClick={handleLogoClick} title="Acadience home"><BrandMark size={32} variant="dark" /><b>ACADIENCE</b></Link>
        <Link to="/login" className="nl-btn nl-btn--quiet">Sign in</Link>
        <a href="#demo" className="nl-btn nl-btn--primary">Book a demo</a>
      </nav>

      <header className="nl-wrap nl-hero">
        <div className="nl-hero__copy">
          <span className="nl-pill"><span className="nl-dot" />QR attendance · GPS geofencing</span>
          <h1>Attendance, <span className="nl-mark">intelligently</span> verified.</h1>
          <p>Scanning a QR code shouldn’t be enough to count as present. Acadience also checks that students are physically where class is happening.</p>
          <div className="nl-actions">
            <a href="#demo" className="nl-btn nl-btn--primary">Book a demo →</a>
            <a href="#how" className="nl-btn">See how it works</a>
          </div>
          <small>Import class lists by CSV · Web dashboard for lecturers · Phone check-in for students</small>
        </div>

        <div className="nl-visual">
          <span className="nl-orbit" /><span className="nl-orbit nl-orbit--two" /><span className="nl-orbit nl-orbit--three" />
          <div className="nl-dash">
            <div className="nl-dash__top"><i /><i /><i /><b>DCIT 307 · Live session</b><span><span className="nl-dot" />LIVE</span></div>
            <div className="nl-dash__stats">
              <div><small>Present</small><b>24</b></div><div><small>Late</small><b>3</b></div><div><small>Flagged</small><b>1</b></div>
            </div>
            <div className="nl-feed"><span><b>Ama Mensah</b> <small>10:04</small></span><em className="nl-chip nl-chip--mint">Verified</em></div>
            <div className="nl-feed"><span><b>Kojo Asare</b> <small>10:06</small></span><em className="nl-chip nl-chip--mint">Verified</em></div>
            <div className="nl-feed"><span><b>Nana Boateng</b> <small>10:08</small></span><em className="nl-chip nl-chip--gold">Flagged · GPS ±40 m</em></div>
            <div className="nl-feed"><span><b>Akeelah Sedegah</b> <small>10:09</small></span><em className="nl-chip nl-chip--mint">Verified</em></div>
          </div>
          <div className="nl-phone-float">
            <div className="nl-phone-float__island" aria-hidden="true" />
            <div className="nl-phone-float__head">
              <span className="nl-phone-float__label">DCIT 307</span>
              <span className="nl-phone-float__live"><i />LIVE</span>
            </div>
            <div className="nl-qr">
              {qrSvg ? <div className="nl-qr__code" dangerouslySetInnerHTML={{ __html: qrSvg }} /> : <div className="nl-qr__code" />}
              <span className="nl-scanline" />
            </div>
            <div className="nl-refresh">
              <span className="nl-refresh__spin" aria-hidden="true" />
              <div className="nl-refresh__copy">
                <b>Rotating code</b>
                <small>Geofence · 6 m inside</small>
              </div>
            </div>
            <div className="nl-verified"><Icon name="Verified" size={14} /> Attendance verified</div>
          </div>
          <span className="nl-float nl-float--one">✓ Verified · student</span>
          <span className="nl-float nl-float--two">✕ Rejected · outside radius</span>
        </div>
      </header>

      <div className="nl-marquee" aria-hidden="true">
        <div className="nl-marquee__track">
          <span>SCAN / VERIFY / RECORD / REPORT / SCAN / VERIFY / RECORD / REPORT / SCAN / VERIFY / RECORD / REPORT /</span>
          <span>SCAN / VERIFY / RECORD / REPORT / SCAN / VERIFY / RECORD / REPORT / SCAN / VERIFY / RECORD / REPORT /</span>
        </div>
      </div>

      <section className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">The problem</span>
          <h2 className="nl-h2">Being able to scan a code should not mean being present.</h2>
          <p className="nl-lead">Traditional attendance breaks in six places. Acadience fixes each one.</p>
          <div className="nl-grid nl-grid--3 nl-left" style={{ marginTop: 42 }}>
            {problems.map(([title, bad, good]) => (
              <article className="nl-card" key={title}>
                <h3>{title}</h3>
                <p className="nl-bad">✕ {bad}</p>
                <p className="nl-good">✓ {good}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">How it works</span>
          <h2 className="nl-h2">Four steps. Under a minute.</h2>
          <div className="nl-grid nl-grid--4 nl-left" style={{ marginTop: 42 }}>
            {[["1","Lecturer starts a session","Choose the course, capture your location and set the radius."],["2","A live QR appears","The code refreshes throughout the session, so screenshots go stale."],["3","Students scan and verify","Login, enrolment, timing, duplicates and location are all checked."],["4","Records and reports","Attendance lands on the dashboard, ready to export as PDF."]].map(([num,title,text]) => (
              <article className="nl-card" key={num}><span className="nl-stepnum">{num}</span><h3>{title}</h3><p>{text}</p></article>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">Features</span>
          <h2 className="nl-h2">Built around verification, not just scanning.</h2>
          <div className="nl-bento nl-left">
            {features.map(([icon, title, text, span]) => (
              <article className={`nl-card ${span}`} key={title}>
                <span className="nl-ico"><Icon name={icon} size={24} /></span>
                <h3>{title}</h3><p>{text}</p>
                {title === "One-click reports" && <div className="nl-tags"><span>PDF</span><span>CSV</span><span>Excel</span></div>}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">Live product</span>
          <h2 className="nl-h2">Watch check-ins arrive as they happen.</h2>
          <div className="nl-live">
            <div className="nl-live__top"><i /><i /><i /><b>DCIT 307 · Live session</b><span><span className="nl-dot" />LIVE</span></div>
            <div className="nl-live__body">
              <div className="nl-live__qr"><div className="nl-qr">{qrSvg ? <div className="nl-qr__code" dangerouslySetInnerHTML={{ __html: qrSvg }} /> : <div className="nl-qr__code" />}</div><small>Code refreshes in</small><b className="nl-countdown">10:00</b></div>
              <div className="nl-live__right">
                <div className="nl-live__stats"><div><small>Present</small><b>24</b></div><div><small>Late</small><b>3</b></div><div><small>Flagged</small><b>1</b></div><div><small>Rejected</small><b>0</b></div></div>
                <div className="nl-live__feed"><div className="nl-feedhead">Live check-ins</div><div className="nl-feed"><span><b>Ama Mensah</b> <small>10:04</small></span><em className="nl-chip nl-chip--mint">Verified</em></div><div className="nl-feed"><span><b>Kojo Asare</b> <small>10:06</small></span><em className="nl-chip nl-chip--mint">Verified</em></div><div className="nl-feed"><span><b>Nana Boateng</b> <small>10:08</small></span><em className="nl-chip nl-chip--gold">Flagged</em></div><div className="nl-feed"><span><b>Akeelah Sedegah</b> <small>10:09</small></span><em className="nl-chip nl-chip--mint">Verified</em></div></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="compare" className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">Compare</span>
          <h2 className="nl-h2">Why scanning alone isn’t enough.</h2>
          <div className="nl-compare-wrap">
            <table className="nl-compare">
              <thead><tr><th><span className="sr-only">Capability</span></th><th>Paper roll call</th><th>Static QR code</th><th className="is-us">Acadience</th></tr></thead>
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

      <section className="nl-section">
        <div className="nl-wrap nl-split">
          <div><span className="nl-pill">Attendance integrity</span><h2 className="nl-h2" style={{ marginLeft: 0 }}>Honest about GPS. Fair to students.</h2><p className="nl-lead" style={{ margin: 0 }}>GPS shows proximity to a venue, not presence in a specific room. So Acadience records how each check-in was verified and lets lecturers review the uncertain ones.</p></div>
          <div className="nl-statuses">
            <div className="nl-status"><div><b>QR valid, inside geofence</b><small>GPS accuracy within limits</small></div><span className="nl-chip nl-chip--mint">Verified</span></div>
            <div className="nl-status"><div><b>QR valid, weak GPS signal</b><small>Sent to the lecturer for review</small></div><span className="nl-chip nl-chip--gold">Flagged</span></div>
            <div className="nl-status"><div><b>QR valid, outside the radius</b><small>Student sees how far and what to try</small></div><span className="nl-chip nl-chip--muted">Rejected</span></div>
          </div>
        </div>
      </section>

      <section className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">For everyone</span>
          <h2 className="nl-h2">One platform, three roles.</h2>
          <div className="nl-grid nl-grid--3 nl-left">
            {[["Students","Faster check-ins, clear records.",["Scan and you’re done","Your percentage per course","Alerts before you slip","Request an excuse in the app"]],["Lecturers","Less admin, more teaching.",["Start a session in seconds","Live check-in dashboard","Review flagged check-ins","Download PDF reports"]],["Administrators","One view of the institution.",["Departments, venues, policies","Lecturer compliance","Audit log of every check-in","Multi-university ready"]]].map(([role, desc, items]) => (
              <article className="nl-card" key={String(role)}><span className="nl-ico"><Icon name={role === "Students" ? "Students" : role === "Lecturers" ? "Course" : "University"} size={24} /></span><h3>{role}</h3><p>{desc}</p><ul>{Array.isArray(items) && items.map((item) => <li key={item}>{item}</li>)}</ul></article>
            ))}
          </div>
        </div>
      </section>

      <section className="nl-wrap"><div className="nl-stats"><div><b>1</b><span>workspace to start</span></div><div><b>100%</b><span>location-checked</span></div><div><b>10 min</b><span>rotating QR cycle</span></div><div><b>&lt;1 min</b><span>average check-in</span></div></div></section>

      <section className="nl-section nl-center">
        <div className="nl-wrap">
          <span className="nl-pill">What good looks like</span>
          <h2 className="nl-h2">From lecture hall to registry.</h2>
          <div className="nl-grid nl-grid--3 nl-left">
            <article className="nl-card nl-quote"><span>“</span><p>Attendance should take seconds, not the first ten minutes of a lecture.</p><b>For lecturers</b></article>
            <article className="nl-card nl-quote"><span>“</span><p>Students should be able to see exactly where they stand, in every course.</p><b>For students</b></article>
            <article className="nl-card nl-quote"><span>“</span><p>One institution should never have to guess what is happening in another.</p><b>For administrators</b></article>
          </div>
        </div>
      </section>

      <section id="faq" className="nl-section">
        <div className="nl-wrap nl-faq">
          <div className="nl-center"><span className="nl-pill">FAQ</span><h2 className="nl-h2">Questions, answered.</h2></div>
          <details><summary>Can students fake their location?</summary><p>Location can be uncertain, so Acadience records accuracy and flags suspicious readings for lecturer review instead of trusting a single number.</p></details>
          <details><summary>Does it need an app?</summary><p>Students check in from their phone, and lecturers and admins use the web dashboard.</p></details>
          <details><summary>What if a student’s signal is poor?</summary><p>Uncertain readings are flagged for review, not silently marked absent.</p></details>
          <details><summary>Does it work offline?</summary><p>Offline-aware check-in is on the roadmap. Verified attendance always needs a final validation, so an unverified scan is never treated as confirmed.</p></details>
          <details><summary>Can we export our records?</summary><p>Yes. Export course, student and session reports as PDF, CSV or Excel.</p></details>
          <details><summary>Where does location data go?</summary><p>Coordinates are captured when a student scans, not tracked in between.</p></details>
        </div>
      </section>

      <section id="demo" className="nl-wrap nl-cta-wrap">
        <div className="nl-cta">
          <h2>Bring Acadience to your campus.</h2>
          <p>See a live session, a geofence and a flagged check-in in a 20-minute demo.</p>
          <form className="nl-demo" onSubmit={(event) => event.preventDefault()}>
            <label htmlFor="nl-email" className="sr-only">Work email</label>
            <input id="nl-email" type="email" placeholder="Work email" required />
            <Link to="/register" className="nl-btn nl-btn--dark">Book a demo →</Link>
          </form>
        </div>
      </section>

      <footer className="nl-footer">
        <div className="nl-wrap">
          <div className="nl-footer__top">
            <div className="nl-footer__brand"><Link to="/" className="nl-brand"><BrandMark size={32} variant="dark" /><b>ACADIENCE</b></Link><p>Attendance, intelligently verified.</p></div>
            <div className="nl-footer__links">
              <div><b>Product</b><a href="#features">Features</a><a href="#how">How it works</a><a href="#compare">Compare</a></div>
              <div><b>Access</b><Link to="/login">Sign in</Link><Link to="/register">Create account</Link><Link to="/about">About us</Link></div>
              <div><b>Legal</b><span>Privacy</span><span>Terms</span><span>Support</span></div>
            </div>
          </div>
          <div className="nl-footer__bottom"><span>© {new Date().getFullYear()} Acadience. All rights reserved.</span><span>Built for universities, colleges and independent lecturers.</span></div>
        </div>
      </footer>
    </div>
  );
}
