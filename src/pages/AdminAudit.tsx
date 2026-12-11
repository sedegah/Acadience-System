import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, PageHeader } from "../components/ui";
import { Icon, type IconName } from "../components/Icon";
import { downloadBlob, formatDateTime, timeAgo } from "../lib/utils";

interface AuditEntry {
  id: number;
  action: string;
  actorId: number | null;
  actorName: string;
  entityType: string | null;
  entityId: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

const labels: Record<string, string> = {
  "session.started": "Attendance session started",
  "session.paused": "Session paused",
  "session.resumed": "Session resumed",
  "session.ended": "Session ended",
  "session.finalised": "Attendance finalised",
  "attendance.verified": "Check-in verified",
  "attendance.flagged": "Check-in flagged",
  "attendance.rejected": "Check-in rejected",
  "attendance.approve": "Attendance approved",
  "attendance.absent": "Student marked absent",
  "attendance.flag": "Record flagged",
  "attendance.token_rejected": "QR code rejected",
  "attendance.not_enrolled": "Unenrolled check-in blocked",
  "policy.updated": "Attendance policies updated",
  "venue.created": "Venue registered",
  "venue.updated": "Venue updated",
  "user.created": "User account created",
  "user.activated": "User reactivated",
  "user.deactivated": "User deactivated",
  "auth.signed_in": "User signed in",
  "auth.signed_out": "User signed out",
  "auth.account_created": "Account created",
  "device.registered": "Device registered",
  "device.reset": "Student device reset",
  "auth.device_blocked": "Device login blocked",
  "attendance.web_checkin": "Web camera check-in recorded",
  "attendance.web_rejected": "Web camera check-in rejected",
  "attendance.web_identity_failed": "Web check-in identity failed",
  "course.created": "Course created",
  "enrollment.created": "Student enrolled",
  "enrollment.joined": "Student joined course",
  "enrollment.imported": "Roster imported",
  "enrollment.removed": "Enrollment removed",
  "profile.updated": "Profile updated",
  "department.created": "Department created",
  "report.exported": "Report exported",
};

function actionIcon(action: string): IconName {
  if (action.startsWith("attendance")) return "Verified";
  if (action.startsWith("session")) return "Schedule";
  if (action.startsWith("venue")) return "Geofence";
  if (action.startsWith("user") || action.startsWith("auth")) return "Students";
  if (action.startsWith("policy")) return "Settings";
  if (action.startsWith("device")) return "Device";
  if (action.startsWith("enrollment")) return "Course";
  return "Integrity";
}

function detailText(details: Record<string, unknown> | null) {
  if (!details) return "No additional details.";
  const note = details.note;
  if (typeof note === "string") return note;
  return Object.entries(details)
    .slice(0, 4)
    .map(([key, value]) => `${key.replace(/([A-Z])/g, " $1").toLowerCase()}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
    .join(" · ");
}

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditEntry[] | null>(null);
  const [actions, setActions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("");
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (action) params.set("action", action);
    api<{ logs: AuditEntry[]; actions: string[] }>(`/admin/audit?${params.toString()}`)
      .then((data) => {
        setLogs(data.logs);
        setActions(data.actions);
        setError(null);
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = window.setTimeout(load, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, action]);

  const warnings = useMemo(
    () => logs?.filter((log) => log.action.includes("rejected") || log.action.includes("flagged") || log.action.includes("deactivated")).length || 0,
    [logs],
  );

  const exportAudit = () => {
    if (!logs) return;
    const rows = [
      ["ID", "Timestamp", "Action", "Actor", "Entity", "Entity ID", "Details", "IP"],
      ...logs.map((log) => [log.id, log.createdAt, log.action, log.actorName, log.entityType || "", log.entityId || "", detailText(log.details), log.ip || ""]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => (/[",\n]/.test(String(cell)) ? `"${String(cell).replace(/"/g, '""')}"` : cell)).join(","))
      .join("\r\n");
    downloadBlob(new Blob([csv], { type: "text/csv" }), `acadience-audit-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Security & compliance"
        title="Audit log"
        subtitle="An append-only record of attendance, policy, enrolment and security events across Acadience."
        actions={
          <>
            <Button icon="Export" onClick={exportAudit} disabled={!logs?.length}>Export CSV</Button>
            <Button icon="Integrity" onClick={load} loading={loading}>Refresh</Button>
          </>
        }
      />

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Events shown</span><span className="stat__icon"><Icon name="Integrity" size={14} /></span></div><div><div className="stat__value">{logs?.length ?? "—"}</div><div className="stat__meta">Newest first</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Flagged / rejected</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{warnings}</div><div className="stat__meta">In this view</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Action types</span><span className="stat__icon"><Icon name="Analytics" size={14} /></span></div><div><div className="stat__value">{actions.length}</div><div className="stat__meta">Distinct event categories</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Retention</span><span className="stat__icon"><Icon name="University" size={14} /></span></div><div><div className="stat__value" style={{ fontSize: 23 }}>Platform</div><div className="stat__meta">Platform-wide</div></div></div>
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      <section className="card">
        <div className="card__head" style={{ flexWrap: "wrap" }}>
          <div><div className="card__title">Event stream</div><div className="card__sub">Filter by action or search actor, entity and details</div></div>
          <div className="inline" style={{ flexWrap: "wrap" }}>
            <div className="search-box" style={{ minWidth: 210 }}>
              <Icon name="Search" size={15} />
              <input className="input" placeholder="Search audit events…" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <select className="select" style={{ minHeight: 37, width: 185, fontSize: 11 }} value={action} onChange={(event) => setAction(event.target.value)}>
              <option value="">All actions</option>
              {actions.map((item) => <option key={item} value={item}>{labels[item] || item}</option>)}
            </select>
          </div>
        </div>
        {!logs ? <LoadingBlock label="Loading audit trail" /> : logs.length ? (
          <div>
            {logs.map((log) => (
              <div className="audit-row" key={log.id}>
                <span className="audit-row__icon"><Icon name={actionIcon(log.action)} size={15} /></span>
                <div className="audit-row__body">
                  <div className="inline" style={{ gap: 8, flexWrap: "wrap" }}>
                    <b>{labels[log.action] || log.action}</b>
                    <Badge tone={log.action.includes("rejected") || log.action.includes("deactivated") ? "rejected" : log.action.includes("flagged") ? "flagged" : "neutral"} symbol={false}>
                      {log.action.split(".")[0]}
                    </Badge>
                  </div>
                  <p>{detailText(log.details)}</p>
                  <div className="meta">
                    <span><b style={{ color: "var(--muted)" }}>{log.actorName}</b></span>
                    {log.entityType && <span>{log.entityType}{log.entityId ? ` · ${log.entityId}` : ""}</span>}
                    {log.ip && <span>{log.ip}</span>}
                  </div>
                </div>
                <div className="audit-row__time">
                  <div>{formatDateTime(log.createdAt)}</div>
                  <div style={{ opacity: 0.7, marginTop: 2 }}>{timeAgo(log.createdAt)}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty icon="Integrity" title="No audit events match">Try clearing the search or selecting a different action.</Empty>
        )}
      </section>

      <div className="notice">
        <Icon name="Integrity" size={16} />
        <span>Audit records cover the platform. Security credentials, passwords and raw check-in secrets are never written to the audit log.</span>
      </div>
    </div>
  );
}

