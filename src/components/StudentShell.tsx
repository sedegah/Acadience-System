import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Brand";
import { useEffect, useState } from "react";

const tabs: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/student", label: "Home", icon: "Home", end: true },
  { to: "/student/scan", label: "Scan", icon: "Scan QR" },
  { to: "/student/history", label: "History", icon: "Schedule" },
  { to: "/student/alerts", label: "Alerts", icon: "Alerts" },
  { to: "/student/profile", label: "Profile", icon: "Profile" },
];

export function StudentShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(user?.unreadAlerts || 0);

  useEffect(() => {
    setUnread(user?.unreadAlerts || 0);
  }, [user?.unreadAlerts]);

  useEffect(() => {
    const onCount = (event: Event) => {
      const count = (event as CustomEvent<number>).detail;
      if (typeof count === "number") setUnread(count);
    };
    window.addEventListener("acadience:unread-alerts", onCount);
    return () => window.removeEventListener("acadience:unread-alerts", onCount);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div className="student-stage">
      <section className="student-stage__brand">
        <Logo variant="light" size={38} showTagline />
        <div>
          <h1>
            Attendance,
            <br />
            <span>intelligently verified.</span>
          </h1>
          <p>
            Your check-in is more than a scan. Acadience confirms the session, your enrolment, the
            rotating code and your proximity to the room — all before it records you present.
          </p>
        </div>
        <div className="student-stage__signal">
          <div className="student-stage__signal-head">
            <b>What gets verified</b>
            <span className="status-dot" />
          </div>
          {[
            ["Rotating QR token", "Signed · expires in 20s"],
            ["Course enrolment", "Matched to your record"],
            ["Geofence", "Venue · GPS accuracy"],
            ["Duplicate check", "One valid record per session"],
          ].map(([label, detail]) => (
            <div className="student-stage__signal-row" key={label}>
              <Icon name="Verified" size={13} />
              <span style={{ color: "var(--ink)", fontWeight: 650 }}>{label}</span>
              <span style={{ marginLeft: "auto" }}>{detail}</span>
            </div>
          ))}
        </div>
        <div className="student-stage__facts">
          <div>
            <b>QR</b>
            dynamic
          </div>
          <div>
            <b>GPS</b>
            geofenced
          </div>
          <div>
            <b>Audit</b>
            every action
          </div>
        </div>
      </section>

      <div className="student-phone">
        <div className="phone-scroll">
          <Outlet context={{ unread, setUnread, logout: handleLogout }} />
        </div>
        <nav className="bottom-nav" aria-label="Student navigation">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) => `bottom-nav__item ${isActive ? "is-active" : ""}`}
            >
              <Icon name={tab.icon} size={19} />
              <span>{tab.label}</span>
              {tab.label === "Alerts" && unread > 0 && <span className="nav-badge">{unread > 9 ? "9+" : unread}</span>}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

export interface StudentOutletContext {
  unread: number;
  setUnread: (value: number) => void;
  logout: () => Promise<void>;
}

export function useStudentOutlet() {
  return useOutletContext<StudentOutletContext>();
}
