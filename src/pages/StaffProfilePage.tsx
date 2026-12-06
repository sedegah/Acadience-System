import { useAuth } from "../lib/auth";
import { Avatar, Badge, PageHeader } from "../components/ui";
import { Icon } from "../components/Icon";

export function StaffProfilePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  return (
    <div className="page">
      <PageHeader
        eyebrow={isAdmin ? "Platform account" : "Lecturer account"}
        title="Profile"
        subtitle="Your account details, workspace role and security information."
      />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18, alignItems: "start", width: "100%", maxWidth: "100%" }}>
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Account</div>
              <div className="card__sub">Identity attached to this workspace</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <Avatar name={user?.fullName || "Acadience"} size="xl" color={user?.avatarColor} />
            <div>
              <h3>{user?.fullName}</h3>
              <p>{user?.email}</p>
              <div className="inline" style={{ marginTop: 7 }}>
                <Badge tone="verified">{isAdmin ? "Platform developer" : "Lecturer"}</Badge>
                {user?.verified && <Badge tone="verified">Email verified</Badge>}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 18 }}>
            <div className="kv"><span>Workspace</span><b>{isAdmin ? "Platform administration" : "Lecturer workspace"}</b></div>
            <div className="kv"><span>Department</span><b>{user?.departmentName || (isAdmin ? "Platform-wide" : "Not assigned")}</b></div>
            <div className="kv"><span>Staff ID</span><b>{user?.staffId || "Not set"}</b></div>
            <div className="kv"><span>Account status</span><b>{user?.active === false ? "Inactive" : "Active"}</b></div>
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Security</div>
              <div className="card__sub">How this account is protected</div>
            </div>
          </div>
          <div className="stack--sm">
            <div className="notice notice--plain">
              <Icon name="Integrity" size={16} />
              <span>Signed sessions, role checks and an audited workspace protect this account.</span>
            </div>
            <div className="notice notice--plain">
              <Icon name="Geofence" size={16} />
              <span>Check-in device limits apply per attendance session, not to this account.</span>
            </div>
            <div className="notice notice--plain">
              <Icon name="University" size={16} />
              <span>{isAdmin ? "You can manage every user, class and report on the platform." : "Your classes, rosters and reports are isolated to your lecturer account."}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

