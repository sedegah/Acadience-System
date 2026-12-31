import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, PageHeader } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate } from "../lib/utils";

interface TenantRow {
  id: number;
  name: string;
  shortName: string;
  domain: string;
  logoUrl?: string | null;
  createdAt: string;
  students: number;
  lecturers: number;
  admins: number;
  activeUsers: number;
  verifiedUsers: number;
  classes: number;
  enrolments: number;
  sessions: number;
  activeSessions: number;
  records: number;
  flagged: number;
  accepted: number;
  openIssues: number;
  lastActivity: string | null;
  attendanceRate: number;
}

interface PlatformData {
  generatedAt: string;
  counts: {
    tenants: number;
    users: number;
    students: number;
    lecturers: number;
    classes: number;
    sessions: number;
    activeSessions: number;
    flagged: number;
    openIssues: number;
  };
  tenants: TenantRow[];
  platform: boolean;
}

export function AdminReportsPage() {
  const [data, setData] = useState<PlatformData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<PlatformData>("/admin/platform")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["Institution", "Domain", "Students", "Lecturers", "Classes", "Enrolments", "Sessions", "Active sessions", "Flagged", "Open issues", "Last activity"],
      ...data.tenants.map((tenant) => [
        tenant.name,
        tenant.domain,
        tenant.students,
        tenant.lecturers,
        tenant.classes,
        tenant.enrolments,
        tenant.sessions,
        tenant.activeSessions,
        tenant.flagged,
        tenant.openIssues,
        tenant.lastActivity || "",
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `acadience-tenants-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Platform intelligence" title="Platform overview" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading institution health" /></div>}
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Multi-tenant platform"
        title="Platform overview"
        subtitle="Health, adoption and support load across every institution on Acadience."
        actions={<Button icon="Export" onClick={exportCsv} disabled={!data.tenants.length}>Export tenants</Button>}
      />

      <div className="stat-grid stat-grid--4">
        <div className="stat"><div className="stat__top"><span className="stat__label">Institutions</span><span className="stat__icon"><Icon name="University" size={14} /></span></div><div><div className="stat__value">{data.counts.tenants}</div><div className="stat__meta">Active tenants on the platform</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Users</span><span className="stat__icon"><Icon name="Students" size={14} /></span></div><div><div className="stat__value">{data.counts.users}</div><div className="stat__meta">{data.counts.students} students · {data.counts.lecturers} lecturers</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Live sessions</span><span className="stat__icon"><Icon name="Scan QR" size={14} /></span></div><div><div className="stat__value">{data.counts.activeSessions}</div><div className="stat__meta">{data.counts.sessions} sessions lifetime</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Support load</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{data.counts.openIssues}</div><div className="stat__meta">{data.counts.flagged} flagged records</div></div></div>
      </div>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Institutions</div><div className="card__sub">Each tenant’s adoption and operating health</div></div>
          <Badge tone="neutral" symbol={false}>{data.tenants.length} tenants</Badge>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Institution</th><th>Users</th><th>Classes</th><th>Sessions</th><th>Live</th><th>Issues</th><th>Last activity</th></tr></thead>
            <tbody>
              {data.tenants.length ? data.tenants.map((tenant) => (
                <tr key={tenant.id}>
                  <td>
                    <div className="inline" style={{ gap: 9 }}>
                      <span className="tenant-mark">
                        {tenant.logoUrl ? <img src={tenant.logoUrl} alt="" /> : tenant.shortName || tenant.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div><b>{tenant.name}</b><div className="tiny muted">{tenant.domain}</div></div>
                    </div>
                  </td>
                  <td><b>{tenant.activeUsers}</b><div className="tiny muted">{tenant.students} students · {tenant.lecturers} lecturers</div></td>
                  <td><b>{tenant.classes}</b><div className="tiny muted">{tenant.enrolments} enrolments</div></td>
                  <td><b>{tenant.sessions}</b><div className="tiny muted">{tenant.records} records</div></td>
                  <td>{tenant.activeSessions ? <Badge tone="live" symbol={false}>{tenant.activeSessions} live</Badge> : <span className="muted tiny">None</span>}</td>
                  <td>{tenant.openIssues ? <Badge tone="rejected" symbol={false}>{tenant.openIssues}</Badge> : <span className="muted tiny">Clear</span>}</td>
                  <td className="muted">{tenant.lastActivity ? formatDate(tenant.lastActivity) : "No activity"}</td>
                </tr>
              )) : <tr><td colSpan={7}><Empty compact title="No institutions yet" icon="University">Tenant health appears when institutions are created.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid--2">
        <section className="card">
          <div className="card__head"><div><div className="card__title">Platform health</div><div className="card__sub">Signals that need developer attention</div></div><Badge tone={data.counts.openIssues ? "flagged" : "verified"} symbol={false}>{data.counts.openIssues ? "Needs attention" : "Healthy"}</Badge></div>
          <div className="card__body stack--sm">
            <div className="kv"><span>Live attendance sessions</span><b>{data.counts.activeSessions}</b></div>
            <div className="kv"><span>Open support issues</span><b>{data.counts.openIssues}</b></div>
            <div className="kv"><span>Flagged attendance records</span><b>{data.counts.flagged}</b></div>
            <div className="kv"><span>Total classes</span><b>{data.counts.classes}</b></div>
            <div className="kv"><span>Report generated</span><b>{formatDate(data.generatedAt)}</b></div>
          </div>
        </section>

        <section className="card">
          <div className="card__head"><div><div className="card__title">Tenant distribution</div><div className="card__sub">Relative platform footprint</div></div><Icon name="Analytics" size={17} /></div>
          <div className="card__body">
            {data.tenants.map((tenant) => {
              const share = data.counts.users ? Math.round((tenant.activeUsers / data.counts.users) * 100) : 0;
              return (
                <div key={tenant.id} style={{ marginBottom: 14 }}>
                  <div className="inline--between" style={{ marginBottom: 5 }}><b>{tenant.name}</b><span className="tiny muted">{tenant.activeUsers} users · {share}%</span></div>
                  <div className="qr-progress"><div className="qr-progress__fill" style={{ width: `${share}%` }} /></div>
                </div>
              );
            })}
            {!data.tenants.length && <Empty compact title="No tenant footprint yet" />}
          </div>
        </section>
      </div>
    </div>
  );
}
