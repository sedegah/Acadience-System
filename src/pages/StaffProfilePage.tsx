import { useAuth } from "../lib/auth";
import { Avatar, Badge, PageHeader } from "../components/ui";
import { Icon } from "../components/Icon";
import { PasskeyManager } from "../components/PasskeyManager";
import { formatDate } from "../lib/utils";

export function StaffProfilePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const roleLabel = isAdmin ? "Platform developer" : "Lecturer";
  const department = user?.departmentName || (isAdmin ? "Platform-wide" : "Not assigned");

  return (
    <div className="page profile-page">
      <PageHeader
        eyebrow={isAdmin ? "Platform account" : "Lecturer account"}
        title="Profile"
        subtitle="Your account details, workspace role and security information."
      />

      <section className="profile-hero">
        <Avatar name={user?.fullName || "Acadience"} size="xl" color={user?.avatarColor} />
        <div className="profile-hero__identity">
          <div className="eyebrow">{isAdmin ? "Platform administration" : "Lecturer workspace"}</div>
          <h2>{user?.fullName}</h2>
          <p>{user?.email}</p>
          <div className="profile-badges">
            <Badge tone="verified">{roleLabel}</Badge>
            {user?.verified && <Badge tone="verified">Email verified</Badge>}
            <Badge tone={user?.active === false ? "rejected" : "neutral"}>
              {user?.active === false ? "Inactive" : "Active account"}
            </Badge>
          </div>
        </div>
        <div className="profile-hero__facts">
          <div>
            <span>Role</span>
            <b>{roleLabel}</b>
          </div>
          <div>
            <span>Department</span>
            <b>{department}</b>
          </div>
          <div>
            <span>Staff ID</span>
            <b>{user?.staffId || "Not set"}</b>
          </div>
          <div>
            <span>Member since</span>
            <b>{user?.createdAt ? formatDate(user.createdAt) : "-"}</b>
          </div>
        </div>
      </section>

      <div className="profile-grid">
        <section className="card profile-card">
          <div className="card__head">
            <div>
              <div className="card__title">Account details</div>
              <div className="card__sub">Identity attached to this workspace</div>
            </div>
            <span className="profile-card__icon"><Icon name="Profile" size={17} /></span>
          </div>
          <div className="profile-rows">
            <div className="profile-row">
              <span>Full name</span>
              <b>{user?.fullName || "-"}</b>
            </div>
            <div className="profile-row">
              <span>Email address</span>
              <b>{user?.email || "-"}</b>
            </div>
            <div className="profile-row">
              <span>Workspace</span>
              <b>{isAdmin ? "Platform administration" : "Lecturer workspace"}</b>
            </div>
            <div className="profile-row">
              <span>Department</span>
              <b>{department}</b>
            </div>
            <div className="profile-row">
              <span>Staff ID</span>
              <b>{user?.staffId || "Not set"}</b>
            </div>
            <div className="profile-row">
              <span>Account status</span>
              <b>{user?.active === false ? "Inactive" : "Active"}</b>
            </div>
          </div>
        </section>

        <section className="card profile-card">
          <div className="card__head">
            <div>
              <div className="card__title">Workspace access</div>
              <div className="card__sub">What this account can manage</div>
            </div>
            <span className="profile-card__icon"><Icon name="University" size={17} /></span>
          </div>
          <div className="profile-access">
            <div className="profile-access__item">
              <span className="profile-access__mark"><Icon name="Students" size={15} /></span>
              <div>
                <b>{isAdmin ? "All platform users" : "Your class rosters"}</b>
                <p>{isAdmin ? "Create, edit and support every account." : "Manage attendance for your assigned courses."}</p>
              </div>
            </div>
            <div className="profile-access__item">
              <span className="profile-access__mark"><Icon name="Report" size={15} /></span>
              <div>
                <b>{isAdmin ? "Platform reports" : "Course reports"}</b>
                <p>{isAdmin ? "Review activity across every course and institution." : "Track attendance, risk and session outcomes."}</p>
              </div>
            </div>
            <div className="profile-access__item">
              <span className="profile-access__mark"><Icon name="Integrity" size={15} /></span>
              <div>
                <b>Audited actions</b>
                <p>Private account changes and check-in activity are recorded.</p>
              </div>
            </div>
          </div>
        </section>

        <div className="profile-card--wide">
          <PasskeyManager />
        </div>

        <section className="card profile-card profile-card--wide">
          <div className="card__head">
            <div>
              <div className="card__title">Security</div>
              <div className="card__sub">How this account is protected</div>
            </div>
            <span className="profile-card__icon"><Icon name="Verified" size={17} /></span>
          </div>
          <div className="profile-security">
            <div className="notice notice--plain">
              <Icon name="Integrity" size={15} />
              <span>Signed sessions, role checks and an audited workspace protect this account.</span>
            </div>
            <div className="notice notice--plain">
              <Icon name="Geofence" size={15} />
              <span>Check-in device limits apply per attendance session, not to this account.</span>
            </div>
            <div className="notice notice--plain">
              <Icon name="University" size={15} />
              <span>{isAdmin ? "You can manage every user, class and report on the platform." : "Your classes, rosters and reports are isolated to your lecturer account."}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
