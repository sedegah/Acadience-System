import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, PageHeader, useToast } from "../components/ui";
import { formatDate, formatTime } from "../lib/utils";

type DemoStatus = "new" | "contacted" | "scheduled" | "closed";

interface DemoRequestRow {
  id: number;
  fullName: string;
  email: string;
  institution: string;
  roleTitle: string | null;
  campusSize: string | null;
  notes: string | null;
  status: DemoStatus;
  createdAt: string;
}

interface DemoResponse {
  requests: DemoRequestRow[];
  counts: { total: number; new: number; contacted: number; scheduled: number; closed: number };
}

const TONE: Record<DemoStatus, "flagged" | "verified" | "neutral"> = {
  new: "flagged",
  contacted: "neutral",
  scheduled: "verified",
  closed: "neutral",
};

export function AdminDemosPage() {
  const { push } = useToast();
  const [data, setData] = useState<DemoResponse | null>(null);
  const [filter, setFilter] = useState<"" | DemoStatus>("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = (status = filter) => {
    setError(null);
    const q = status ? `?status=${encodeURIComponent(status)}` : "";
    api<DemoResponse>(`/admin/demo-requests${q}`)
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };

  useEffect(() => {
    load(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const updateStatus = async (row: DemoRequestRow, status: DemoStatus) => {
    setBusyId(row.id);
    try {
      await api(`/admin/demo-requests/${row.id}`, { method: "PATCH", body: { status } });
      push({ title: "Demo request updated", message: `${row.institution} marked ${status}.`, tone: "success" });
      load(filter);
    } catch (err) {
      push({ title: "Could not update status", message: (err as Error).message, tone: "error" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Administration"
        title="Campus demo requests"
        subtitle="Leads submitted from acadience.obliquesuite.com/demo — marking a lead contacted or closed removes it from the daily pending count."
      />

      {error && <div className="notice notice--error">{error}</div>}

      <div className="tabs">
        {([
          ["", `All (${data?.counts.total ?? 0})`],
          ["new", `New (${data?.counts.new ?? 0})`],
          ["contacted", `Contacted (${data?.counts.contacted ?? 0})`],
          ["scheduled", `Scheduled (${data?.counts.scheduled ?? 0})`],
          ["closed", `Closed (${data?.counts.closed ?? 0})`],
        ] as [typeof filter, string][]).map(([value, label]) => (
          <button key={value || "all"} className={filter === value ? "is-active" : ""} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="card"><LoadingBlock label="Loading demo requests" /></div>
      ) : data.requests.length === 0 ? (
        <div className="card">
          <Empty title="No demo requests" icon="Schedule">
            No campus demo requests match this filter yet.
          </Empty>
        </div>
      ) : (
        <section className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>Institution</th>
                  <th>Notes</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.requests.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <b>{row.fullName}</b>
                      <div className="tiny muted"><a href={`mailto:${row.email}`}>{row.email}</a></div>
                    </td>
                    <td>
                      <b>{row.institution}</b>
                      {row.roleTitle && <div className="tiny muted">{row.roleTitle}</div>}
                    </td>
                    <td style={{ maxWidth: 280 }}>
                      <span className="tiny muted">{row.notes || "—"}</span>
                    </td>
                    <td className="mono tiny">
                      {formatDate(row.createdAt)} · {formatTime(row.createdAt)}
                    </td>
                    <td>
                      <Badge tone={TONE[row.status]}>{row.status}</Badge>
                    </td>
                    <td>
                      <div className="table-actions">
                        {row.status !== "contacted" && (
                          <Button size="small" loading={busyId === row.id} onClick={() => updateStatus(row, "contacted")}>
                            Contacted
                          </Button>
                        )}
                        {row.status !== "scheduled" && (
                          <Button size="small" variant="primary" loading={busyId === row.id} onClick={() => updateStatus(row, "scheduled")}>
                            Scheduled
                          </Button>
                        )}
                        {row.status !== "closed" && (
                          <Button size="small" variant="ghost" loading={busyId === row.id} onClick={() => updateStatus(row, "closed")}>
                            Close
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
