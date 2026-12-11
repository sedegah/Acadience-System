import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate } from "../lib/utils";

interface ManagementUser {
  id: number;
  fullName: string;
  email: string;
  role: string;
  active: number | boolean;
  verified: number | boolean;
  createdAt?: string;
}

interface ManagementCourse {
  id: number;
  code: string;
  name: string;
  level: number;
  lecturerName: string | null;
  enrolled: number;
}

interface TenantSummary {
  id: number;
  name: string;
  shortName: string;
  domain: string;
  logoUrl?: string | null;
  activeUsers: number;
  students: number;
  lecturers: number;
  classes: number;
  sessions: number;
  activeSessions: number;
  openIssues: number;
  lastActivity: string | null;
}

interface OverviewData {
  counts: {
    students: number;
    lecturers: number;
    activeUsers: number;
    verified: number;
    unverified: number;
    inactive: number;
    deviceBound: number;
    courses: number;
    enrollments: number;
    openIssues: number;
  };
  recentUsers: ManagementUser[];
  attentionUsers: ManagementUser[];
  courses: ManagementCourse[];
  tenants: TenantSummary[];
}

export function AdminOverview() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api<OverviewData>("/admin/overview")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  if (!data) {
    return (
      <div className="page page--dashboard">
        <PageHeader eyebrow="Platform" title="Control centre" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading platform management data" /></div>}
      </div>
    );
  }

  return (
    <div className="page page--dashboard">
      <PageHeader
        eyebrow="Platform management"
        title="Control centre"
        subtitle="Platform-wide health across every institution, account and class on Acadience."
        actions={
          <>
            <Button icon="Students" onClick={() => navigate("/admin/users")}>All users</Button>
            <Button icon="Report" onClick={() => navigate("/admin/reports")}>Reports</Button>
            <Button variant="primary" icon="Plus" onClick={() => navigate("/admin/users?add=1")}>Add user</Button>
          </>
        }
      />

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Total users</span><span className="stat__icon"><Icon name="Students" size={14} /></span></div><div><div className="stat__value">{data.counts.activeUsers + data.counts.inactive}</div><div className="stat__meta">{data.counts.students} students · {data.counts.lecturers} lecturers</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Verified accounts</span><span className="stat__icon"><Icon name="Verified" size={14} /></span></div><div><div className="stat__value">{data.counts.verified}</div><div className="stat__meta">{data.counts.unverified} awaiting verification</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Open issues</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{data.counts.openIssues}</div><div className="stat__meta">Student and lecturer reports</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Institutions</span><span className="stat__icon"><Icon name="University" size={14} /></span></div><div><div className="stat__value">{data.tenants.length}</div><div className="stat__meta">{data.counts.courses} classes · {data.counts.enrollments} enrolments</div></div></div>
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      <div className="grid grid--2">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Users needing attention</div><div className="card__sub">Inactive or unverified accounts</div></div>
            <Badge tone="neutral" symbol={false}>{data.attentionUsers.length}</Badge>
          </div>
          <div className="card__body">
            {data.attentionUsers.length ? data.attentionUsers.map((user) => (
              <div className="audit-row" key={user.id} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
                <span className="audit-row__icon"><Icon name="Profile" size={15} /></span>
                <div className="audit-row__body">
                  <b>{user.fullName}</b>
                  <p>{user.email}</p>
                  <div className="meta">
                    <span>{user.role}</span>
                    <span>{!user.active ? "Inactive" : "Unverified"}</span>
                  </div>
                </div>
                <Button size="small" onClick={() => navigate(`/admin/users/${user.id}`)}>Fix</Button>
              </div>
            )) : <Empty compact title="No account issues" icon="Verified">Every active account is verified and in good standing.</Empty>}
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Recent users</div><div className="card__sub">Newest accounts on the platform</div></div>
            <Link to="/admin/users" className="btn btn--small btn--ghost">Manage users</Link>
          </div>
          <div className="card__body">
            {data.recentUsers.length ? data.recentUsers.map((user) => (
              <div className="audit-row" key={user.id} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
                <span className="audit-row__icon"><Icon name={user.role === "lecturer" ? "Course" : user.role === "admin" ? "Settings" : "Profile"} size={15} /></span>
                <div className="audit-row__body">
                  <b>{user.fullName}</b>
                  <p>{user.email}</p>
                  <div className="meta"><span>{user.role}</span>{user.createdAt && <span>{formatDate(user.createdAt)}</span>}</div>
                </div>
                <Button size="small" onClick={() => navigate(`/admin/users/${user.id}`)}>Edit</Button>
              </div>
            )) : <Empty compact title="No users yet" />}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Institutions</div><div className="card__sub">Tenant-level adoption, activity and support load</div></div>
          <Badge tone="neutral" symbol={false}>{data.tenants.length} tenants</Badge>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Institution</th><th>Users</th><th>Classes</th><th>Sessions</th><th>Open issues</th><th>Last activity</th></tr></thead>
            <tbody>
              {data.tenants.length ? data.tenants.map((tenant) => (
                <tr key={tenant.id}>
                  <td><div className="inline" style={{ gap: 9 }}><span className="tenant-mark">{tenant.logoUrl ? <img src={tenant.logoUrl} alt="" /> : tenant.shortName || tenant.name.slice(0, 2).toUpperCase()}</span><div><b>{tenant.name}</b><div className="tiny muted">{tenant.domain}</div></div></div></td>
                  <td><b>{tenant.activeUsers}</b><div className="tiny muted">{tenant.students} students · {tenant.lecturers} lecturers</div></td>
                  <td><b>{tenant.classes}</b></td>
                  <td><b>{tenant.sessions}</b>{tenant.activeSessions > 0 && <div className="tiny muted">{tenant.activeSessions} live now</div>}</td>
                  <td>{tenant.openIssues ? <Badge tone="rejected" symbol={false}>{tenant.openIssues}</Badge> : <span className="muted tiny">Clear</span>}</td>
                  <td className="muted">{tenant.lastActivity ? formatDate(tenant.lastActivity) : "No activity"}</td>
                </tr>
              )) : <tr><td colSpan={6}><Empty compact title="No institutions yet" icon="University">Tenant health appears when institutions are created.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="dashboard-footlink">
        <Link to="/admin/audit" className="btn btn--small btn--ghost">Open audit log <Icon name="Integrity" size={14} /></Link>
        <span>Platform management · {data.counts.inactive} inactive accounts</span>
      </div>
    </div>
  );
}
