import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDateTime } from "../lib/utils";

interface Issue {
  id: number;
  category: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  adminNote: string;
  createdAt: string;
  userRole: string;
  userName: string;
  userEmail: string;
  role: string;
}

interface IssueData {
  issues: Issue[];
  counts: { open: number; inProgress: number; resolved: number };
}

const statusLabel: Record<Issue["status"], string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
};

export function AdminIssuesPage() {
  const { push } = useToast();
  const [data, setData] = useState<IssueData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | Issue["status"]>("all");
  const [active, setActive] = useState<Issue | null>(null);
  const [status, setStatus] = useState<Issue["status"]>("open");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<IssueData>("/admin/issues")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };
  useEffect(load, []);

  const filtered = useMemo(
    () => (data?.issues || []).filter((issue) => filter === "all" || issue.status === filter),
    [data, filter],
  );

  const open = (issue: Issue) => {
    setActive(issue);
    setStatus(issue.status);
    setNote(issue.adminNote || "");
  };

  const save = async () => {
    if (!active) return;
    setBusy(true);
    try {
      await api(`/admin/issues/${active.id}`, { method: "PATCH", body: { status, adminNote: note } });
      push({ title: "Issue updated", message: `${active.subject} is now ${statusLabel[status].toLowerCase()}.`, tone: "success" });
      setActive(null);
      load();
    } catch (err) {
      push({ title: "Could not update issue", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Platform support"
        title="Support issues"
        subtitle="Reports from students and lecturers across Acadience."
      />

      {error && <div className="notice notice--error">{error}</div>}
      {!data ? <div className="card"><LoadingBlock label="Loading support issues" /></div> : (
        <>
          <div className="stat-grid">
            <div className="stat"><div className="stat__top"><span className="stat__label">Open</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{data.counts.open}</div><div className="stat__meta">Needs attention</div></div></div>
            <div className="stat"><div className="stat__top"><span className="stat__label">In progress</span><span className="stat__icon"><Icon name="Schedule" size={14} /></span></div><div><div className="stat__value">{data.counts.inProgress}</div><div className="stat__meta">Being worked on</div></div></div>
            <div className="stat"><div className="stat__top"><span className="stat__label">Resolved</span><span className="stat__icon"><Icon name="Verified" size={14} /></span></div><div><div className="stat__value">{data.counts.resolved}</div><div className="stat__meta">Closed reports</div></div></div>
          </div>

          <div className="inline--between" style={{ flexWrap: "wrap", gap: 12 }}>
            <div className="tabs">
              {(["all", "open", "in_progress", "resolved"] as const).map((value) => (
                <button key={value} className={filter === value ? "is-active" : ""} onClick={() => setFilter(value)}>
                  {value === "all" ? "All" : value === "in_progress" ? "In progress" : value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
            <Button icon="Integrity" onClick={load}>Refresh</Button>
          </div>

          <section className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Issue</th><th>Reported by</th><th>Status</th><th>Received</th><th /></tr></thead>
                <tbody>
                  {filtered.length ? filtered.map((issue) => (
                    <tr key={issue.id}>
                      <td><b>{issue.subject}</b><div className="tiny muted">{issue.category}</div></td>
                      <td><b>{issue.userName}</b><div className="tiny muted">{issue.userEmail} · {issue.role}</div></td>
                      <td><Badge tone={issue.status === "resolved" ? "verified" : issue.status === "in_progress" ? "flagged" : "rejected"} symbol={false}>{statusLabel[issue.status]}</Badge></td>
                      <td className="muted tiny">{formatDateTime(issue.createdAt)}</td>
                      <td><Button size="small" onClick={() => open(issue)}>Open</Button></td>
                    </tr>
                  )) : <tr><td colSpan={5}><Empty compact title="No issues here" icon="Verified">Nothing matches this filter.</Empty></td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <Modal
        open={Boolean(active)}
        onClose={() => setActive(null)}
        title={active?.subject || "Issue"}
        subtitle={active ? `${active.category} · ${active.userName} (${active.userEmail})` : ""}
        wide
        footer={
          <>
            <Button onClick={() => setActive(null)}>Close</Button>
            <Button variant="primary" loading={busy} onClick={save}>Save update</Button>
          </>
        }
      >
        {active && (
          <div className="stack">
            <div className="notice notice--plain"><Icon name="Flagged" size={15} /><span>{active.message}</span></div>
            <div className="field">
              <label htmlFor="issue-status">Status</label>
              <select id="issue-status" className="select" value={status} onChange={(event) => setStatus(event.target.value as Issue["status"])}>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="issue-note">Reply / internal note</label>
              <textarea id="issue-note" className="textarea" rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What did you change or tell the user?" />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
