import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { Icon, type IconName } from "./Icon";
import { ReportIssueButton } from "./ReportIssueButton";
import { Avatar, SignOutIcon } from "./ui";
import { Logo, BrandMark } from "./Brand";
import { SecretThemeLogo } from "./SecretTheme";

const tabs: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/student", label: "Home", icon: "Home", end: true },
  { to: "/student/scan", label: "Scan", icon: "Scan QR" },
  { to: "/student/history", label: "History", icon: "Schedule" },
  { to: "/student/alerts", label: "Alerts", icon: "Alerts" },
  { to: "/student/profile", label: "Profile", icon: "Profile" },
];

const titles: Record<string, string> = {
  student: "Home",
  scan: "Scan & verify",
  history: "Attendance history",
  alerts: "Alerts",
  profile: "Profile",
};

export function StudentShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(user?.unreadAlerts || 0);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setUnread(user?.unreadAlerts || 0);
  }, [user?.unreadAlerts]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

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

  const sections = location.pathname.split("/").filter(Boolean);
  const current = titles[sections[1] || "student"] || "Home";
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(new Date());

  return (
    <div className="student-app">
      {mobileOpen && (
        <button
          className="mobile-scrim"
          style={{ display: "block", zIndex: 69 }}
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`student-sidebar ${mobileOpen ? "is-open" : ""}`}>
        <div className="student-sidebar__brand">
          <SecretThemeLogo label="Acadience settings"><Logo variant="dark" size={31} showTagline /></SecretThemeLogo>
        </div>
        <div className="sidebar__institution">
          <span className="uni-mark">
            {user?.universityLogo ? <img src={user.universityLogo} alt="" /> : user?.universityShort || "ACU"}
          </span>
          <div style={{ minWidth: 0 }}>
            <b>{user?.universityName || "Acadience"}</b>
            <span>{[user?.studentId, user?.departmentCode].filter(Boolean).join(" · ") || "Student workspace"}</span>
          </div>
        </div>
        <nav className="side-nav" aria-label="Student navigation">
          <div className="side-nav__section">Student workspace</div>
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) => `side-nav__item ${isActive ? "is-active" : ""}`}
            >
              <Icon name={tab.icon} size={18} />
              <span>{tab.label}</span>
              {tab.label === "Alerts" && unread > 0 && <span className="side-nav__badge">{unread > 9 ? "9+" : unread}</span>}
            </NavLink>
          ))}
          <div className="side-nav__section">Status</div>
          <div className="side-nav__item" style={{ cursor: "default" }}>
            <Icon name="Verified" size={18} />
            <span>Identity verified</span>
            <span className="status-dot" style={{ marginLeft: "auto" }} />
          </div>
        </nav>
        <div className="sidebar__status">
          <div className="sidebar__status-head">
            <span className="status-dot" />
            Attendance protected
          </div>
          <p>Rotating QR, geofence checks and one-record-per-session are active.</p>
        </div>
        <div className="sidebar__user">
          <Avatar name={user?.fullName || "Student"} color={user?.avatarColor} size="sm" />
          <div className="user-meta">
            <b>{user?.fullName}</b>
            <span>Student · {user?.departmentCode || user?.universityShort || "Acadience"}</span>
          </div>
          <button className="icon-btn" onClick={handleLogout} aria-label="Sign out" title="Sign out">
            <SignOutIcon />
          </button>
        </div>
      </aside>

      <div className="student-main">
        <header className="student-topbar">
          <div className="student-topbar__crumbs">
            <span>Student workspace</span>
            <span className="topbar__divider" />
            <span className="current">{current}</span>
          </div>
          <div className="student-topbar__right">
            <span className="topbar__chip">
              <Icon name="Schedule" size={13} />
              {today}
            </span>
              <NavLink to="/student/alerts" className="student-bell" aria-label="Alerts">
              <Icon name="Alerts" size={18} />
              {unread > 0 && <span>{unread > 9 ? "9+" : unread}</span>}
            </NavLink>
            <button className="student-bell" onClick={handleLogout} aria-label="Sign out" title="Sign out">
              <SignOutIcon size={18} />
            </button>
            <span className="topbar__chip" style={{ paddingRight: 9 }}>
              <Avatar name={user?.fullName || "Student"} color={user?.avatarColor} size="sm" />
              <span>{user?.fullName.split(" ")[0]}</span>
            </span>
          </div>
        </header>

        <div className="student-mobilebar">
          <button className="icon-btn" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <BrandMark size={27} variant="dark" />
          <span className="student-mobilebar__title">{current}</span>
          <span className="spacer" />
          <NavLink to="/student/alerts" className="student-bell" aria-label="Alerts">
            <Icon name="Alerts" size={18} />
            {unread > 0 && <span>{unread > 9 ? "9+" : unread}</span>}
          </NavLink>
          <button className="student-bell" onClick={handleLogout} aria-label="Sign out" title="Sign out">
            <SignOutIcon size={18} />
          </button>
        </div>

        <main className={`student-page student-page--${sections[1] || "home"}`}>
          <Outlet context={{ unread, setUnread, logout: handleLogout }} />
        </main>
      </div>

      <nav className="bottom-nav student-bottom-nav" aria-label="Student navigation">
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
