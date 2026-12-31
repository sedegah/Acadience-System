import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import type { Role } from "../types";
import { Avatar, Badge, IconButton, SignOutIcon } from "./ui";
import { Icon, type IconName } from "./Icon";
import { ReportIssueButton } from "./ReportIssueButton";
import { Logo, BrandMark } from "./Brand";
import { SecretThemeLogo } from "./SecretTheme";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

const lecturerNav: NavItem[] = [
  { to: "/lecturer", label: "Dashboard", icon: "Home", end: true },
  { to: "/lecturer/courses", label: "Courses", icon: "Course" },
  { to: "/lecturer/sessions", label: "Sessions", icon: "Schedule" },
  { to: "/lecturer/reports", label: "Reports", icon: "Report" },
  { to: "/lecturer/settings", label: "Settings", icon: "Settings" },
  { to: "/lecturer/profile", label: "Profile", icon: "Profile" },
];

const adminNav: NavItem[] = [
  { to: "/admin", label: "Control centre", icon: "Home", end: true },
  { to: "/admin/users", label: "Users", icon: "Students" },
  { to: "/admin/institutions", label: "Institutions", icon: "University" },
  { to: "/admin/classes", label: "Classes & rosters", icon: "Course" },
  { to: "/admin/demos", label: "Demo requests", icon: "Schedule" },
  { to: "/admin/issues", label: "Support issues", icon: "Flagged" },
  { to: "/admin/reports", label: "Reports", icon: "Report" },
  { to: "/admin/venues", label: "Venues & geofences", icon: "Geofence" },
  { to: "/admin/policies", label: "Policies", icon: "Settings" },
  { to: "/admin/audit", label: "Audit log", icon: "Integrity" },
  { to: "/admin/settings", label: "Settings", icon: "Settings" },
  { to: "/admin/profile", label: "Profile", icon: "Profile" },
];

const titleMap: Record<string, string> = {
  lecturer: "Lecturer",
  student: "Student",
  admin: "Administration",
  courses: "Courses",
  sessions: "Sessions",
  reports: "Reports",
  users: "Users & enrolment",
  demos: "Demo requests",
  venues: "Venues & geofences",
  policies: "Policies",
  audit: "Audit log",
  start: "Start session",
  live: "Live session",
  review: "Session review",
  scan: "Scan & verify",
  history: "Attendance history",
  alerts: "Alerts",
  settings: "Settings",
  profile: "Profile",
};

export function AppShell({ role }: { role: Role }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const nav = role === "admin" ? adminNav : lecturerNav;

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const segments = location.pathname.split("/").filter(Boolean);
  const current =
    segments.length === 1
      ? role === "admin"
        ? "Overview"
        : "Dashboard"
      : titleMap[segments[segments.length - 1]] || titleMap[segments[segments.length - 2]] || "Acadience";
  const section = role === "admin" ? "Administration" : "Lecturer";

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <div className="web-shell">
      {menuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "is-open" : ""}`}>
        <div className="sidebar__brand">
          <SecretThemeLogo label="Acadience settings"><Logo variant="dark" size={31} showTagline /></SecretThemeLogo>
        </div>
        <div className="sidebar__institution">
          <span className="uni-mark">
            {user?.platformAdmin ? "DEV" : user?.universityLogo ? <img src={user.universityLogo} alt="" /> : user?.universityShort || "ACU"}
          </span>
          <div style={{ minWidth: 0 }}>
            <b>{user?.platformAdmin ? "Acadience Platform" : user?.universityName || "Institution"}</b>
            <span>
              {user?.platformAdmin
                ? "Developer workspace"
                : role === "admin"
                  ? "Institution administration"
                  : user?.departmentName || user?.universityShort || "Institution workspace"}
            </span>
          </div>
        </div>
        <nav className="side-nav" aria-label="Primary navigation">
          <div className="side-nav__section">{role === "admin" ? "Platform" : "Workspace"}</div>
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `side-nav__item ${isActive ? "is-active" : ""}`}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
          {role !== "admin" && (
            <>
              <div className="side-nav__section">Live status</div>
              <div className="side-nav__item" style={{ cursor: "default" }}>
                <Icon name="Verified" size={18} />
                <span>Verification engine</span>
                <span className="side-nav__badge" style={{ background: "#0E8C7F", color: "#05081f" }}>
                  <span className="status-dot" style={{ width: 5, height: 5, background: "#05081f" }} />
                </span>
              </div>
              <div className="sidebar__status">
                <div className="sidebar__status-head">
                  <span className="status-dot" />
                  All systems verified
                </div>
                <p>Signed QR rotation, geofence checks and audit trail are active for this workspace.</p>
              </div>
            </>
          )}
        </nav>
        <div className="sidebar__user">
          <Avatar name={user?.fullName || "User"} color={user?.avatarColor} size="sm" />
          <div className="user-meta">
            <b>{user?.fullName}</b>
            <span>
              {user?.platformAdmin
                ? "Platform developer"
                : role === "admin"
                  ? `Admin · ${user?.universityShort || "Institution"}`
                  : `Lecturer · ${user?.departmentCode || user?.universityShort || "Acadience"}`}
            </span>
          </div>
          <button className="signout-icon" onClick={handleLogout} title="Sign out" aria-label="Sign out">
            <SignOutIcon size={17} />
          </button>
        </div>
      </aside>

      <div className="main-area">
        <div className="mobile-topbar">
          <IconButton icon="Settings" label="Open navigation" onClick={() => setMenuOpen(true)} />
          <BrandMark size={26} variant="dark" />
          <span className="mobile-title">Acadience · {section}</span>
          <span className="spacer" />
          <button className="icon-btn" onClick={handleLogout} aria-label="Sign out" title="Sign out">
            <SignOutIcon size={18} />
          </button>
        </div>

        <div className="topbar">
          <div className="topbar__crumbs">
            <span>{section}</span>
            <span className="topbar__divider" />
            <span className="current">{current}</span>
          </div>
          <div className="topbar__right">
            <span className="topbar__chip">
              <span className="dot" />
              2026/27 · Semester 1
            </span>
            <span className="topbar__chip" style={{ paddingRight: 9 }}>
              <Avatar name={user?.fullName || "User"} color={user?.avatarColor} size="sm" />
              <span style={{ marginRight: 2 }}>{user?.fullName.split(" ")[0]}</span>
            </span>
              {role === "lecturer" && <ReportIssueButton compact />}
              <button className="signout-icon" onClick={handleLogout} title="Sign out" aria-label="Sign out">
              <SignOutIcon size={17} />
            </button>
          </div>
        </div>

        <Outlet />
      </div>
    </div>
  );
}



