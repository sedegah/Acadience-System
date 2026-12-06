import { Link } from "react-router-dom";
import { BrandMark } from "../components/Brand";
import { Icon } from "../components/Icon";

export function AboutPage() {
  return (
    <div className="landing about-page">
      <header className="landing-header">
        <div className="landing-wrap landing-nav">
          <Link to="/" className="landing-brand" aria-label="Acadience home">
            <BrandMark size={36} variant="dark" />
            <span>ACADIENCE</span>
          </Link>
          <div className="landing-nav-actions">
            <Link to="/" className="landing-btn landing-btn--quiet">Back home</Link>
            <Link to="/login" className="landing-btn landing-btn--primary">Sign in</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="about-hero">
          <div className="landing-wrap">
            <div className="landing-eyebrow">About Acadience</div>
            <h1>Attendance should mean <span>presence.</span></h1>
            <p>
              Acadience is a QR attendance platform built around a simple idea: being able to scan a code
              should not automatically prove that someone was in the room. We combine dynamic codes, location
              verification and clear review workflows so attendance feels honest for lecturers and fair for students.
            </p>
            <div className="landing-actions">
              <Link to="/register" className="landing-btn landing-btn--primary landing-btn--large">Create your workspace</Link>
              <a href="#story" className="landing-btn landing-btn--outline landing-btn--large">Our story</a>
            </div>
          </div>
        </section>

        <section id="story" className="landing-section landing-section--deep">
          <div className="landing-wrap about-story">
            <div>
              <div className="landing-eyebrow landing-eyebrow--mint">Why we built it</div>
              <h2 className="landing-h2">Roll call is slow. Proxy attendance is easy.</h2>
            </div>
            <div className="about-copy">
              <p>Lecturers lose the first ten minutes of a class to calling names. Shared QR screenshots and friends signing for friends make attendance records unreliable. Students who do attend sometimes get caught in the same broken process.</p>
              <p>Acadience replaces that with one scan and a verification trail: the right student, the right session, the right place. When location is uncertain, the lecturer reviews it instead of silently marking an absence.</p>
            </div>
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-wrap">
            <div className="landing-eyebrow">What we care about</div>
            <h2 className="landing-h2">Verification without punishment.</h2>
            <div className="landing-grid landing-grid--three">
              <article className="landing-card about-value"><span className="landing-feature__icon"><Icon name="Integrity" size={22} /></span><h3>Honest by default</h3><p>Every check-in carries its verification status and reason. Nothing is treated as confirmed without evidence.</p></article>
              <article className="landing-card about-value"><span className="landing-feature__icon"><Icon name="Students" size={22} /></span><h3>Fair to students</h3><p>Poor signal is flagged for review, not turned into an absence. Students can see their record and understand it.</p></article>
              <article className="landing-card about-value"><span className="landing-feature__icon"><Icon name="University" size={22} /></span><h3>Built for real institutions</h3><p>Departments, lecturer workspaces, independent lecturers and multiple institutions share one platform without mixing records.</p></article>
            </div>
          </div>
        </section>

        <section className="landing-section landing-section--panel">
          <div className="landing-wrap about-mission">
            <div className="landing-eyebrow landing-eyebrow--mint">The product</div>
            <h2 className="landing-h2">One place for attendance, from scan to report.</h2>
            <div className="about-mission__grid">
              <div><b>For lecturers</b><span>Start a session, share a rotating code, watch check-ins arrive and download the attendance report.</span></div>
              <div><b>For students</b><span>One scan. See your percentage, alerts and attendance history without chasing anyone.</span></div>
              <div><b>For administrators</b><span>Manage institutions, departments, classes and support from one platform-wide control centre.</span></div>
            </div>
          </div>
        </section>

        <section className="about-cta">
          <div className="landing-wrap">
            <h2>Bring honest attendance to your campus.</h2>
            <p>Start with a class, a department or an entire institution.</p>
            <div className="landing-actions landing-actions--center">
              <Link to="/register" className="landing-btn landing-btn--dark landing-btn--large">Get started</Link>
              <Link to="/login" className="landing-btn landing-btn--outline landing-btn--large">Sign in</Link>
            </div>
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
              <div><b>Product</b><Link to="/">Home</Link><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></div>
              <div><b>Access</b><Link to="/web-checkin">Camera check-in</Link><a href="/#features">Features</a><a href="/#faq">FAQ</a></div>
            </div>
          </div>
          <div className="landing-footer__bottom">
            <span>© {new Date().getFullYear()} Acadience. All rights reserved.</span>
            <span>Attendance, intelligently verified.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
