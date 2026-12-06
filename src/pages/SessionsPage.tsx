import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { Session } from "../types";
import { Badge, Button, Empty, LoadingBlock, PageHeader, StatusBadge, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate, formatTime, groupByDate } from "../lib/utils";

export function SessionsPage() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "ended">("all");
  const [query, setQuery] = useState("");

  const load = () => {
    setError(null);
    api<{ sessions: Session[] }>("/lecturer/sessions")
      .then((data) => setSessions(data.sessions))
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    if (!sessions) return [];
    const q = query.toLowerCase();
    return sessions.filter((session) => {
      if (filter === "active" && session.status !== "active" && session.status !== "paused") return false;
      if (filter === "ended" && session.status !== "ended") return false;
      return (
        !q ||
        session.courseCode.toLowerCase().includes(q) ||
        session.courseName.toLowerCase().includes(q) ||
        session.venueName.toLowerCase().includes(q)
      );
    });
  }, [sessions, filter, query]);

  const groups = useMemo(() => groupByDate(filtered, (session) => session.startsAt), [filtered]);
  const activeCount = sessions?.filter((session) => session.status === "active").length || 0;
  const totalAccepted = sessions?.reduce((sum, session) => sum + session.accepted, 0) || 0;
  const flagged = sessions?.reduce((sum, session) => sum + session.flagged, 0) || 0;

  const openReport = async (session: Session) => {
    try {
      const link = await api<{ url: string }>(`/lecturer/sessions/${session.id}/report-link`);
      window.open(link.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      push({ title: "Could not open report", message: (err as Error).message, tone: "error" });
    }
  };

  const deleteSession = async (session: Session) => {
    if (!window.confirm(`Delete the ${session.courseCode} session from ${formatDate(session.startsAt)}? This removes its attendance records and cannot be undone.`)) return;
    try {
      await api(`/lecturer/sessions/${session.id}/delete`, { method: "POST" });
      push({ title: "Session deleted", message: `${session.courseCode} and its records were removed.`, tone: "success" });
      load();
    } catch (err) {
      push({ title: "Could not delete session", message: (err as Error).message, tone: "error" });
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Attendance sessions"
        title="Sessions"
        subtitle="Every QR session, its live state and the verification outcomes recorded against it."
        actions={
          <Button variant="primary" icon="Scan QR" onClick={() => navigate("/lecturer/sessions/new")}>
            Start new session
          </Button>
        }
      />

      <div className="stat-grid">
        <div className="stat">
          <div className="stat__top"><span className="stat__label">Total sessions</span><span className="stat__icon"><Icon name="Schedule" size={14} /></span></div>
          <div><div className="stat__value">{sessions?.length ?? "—"}</div><div className="stat__meta">Across your courses</div></div>
        </div>
        <div className="stat">
          <div className="stat__top"><span className="stat__label">Live now</span><span className="stat__icon"><Icon name="Scan QR" size={14} /></span></div>
          <div><div className="stat__value">{activeCount}</div><div className="stat__meta"><span className="status-dot" /> QR rotation running</div></div>
        </div>
        <div className="stat">
          <div className="stat__top"><span className="stat__label">Accepted check-ins</span><span className="stat__icon"><Icon name="Verified" size={14} /></span></div>
          <div><div className="stat__value">{totalAccepted}</div><div className="stat__meta">Verified or flagged</div></div>
        </div>
        <div className="stat">
          <div className="stat__top"><span className="stat__label">Flagged</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div>
          <div><div className="stat__value">{flagged}</div><div className="stat__meta">Awaiting lecturer review</div></div>
        </div>
      </div>

      <div className="inline--between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="tabs">
          {([["all", "All"], ["active", "Live & paused"], ["ended", "Completed"]] as ["all" | "active" | "ended", string][]).map(
            ([value, label]) => (
              <button key={value} className={filter === value ? "is-active" : ""} onClick={() => setFilter(value)}>
                {label}
              </button>
            ),
          )}
        </div>
        <div className="search-box">
          <Icon name="Search" size={15} />
          <input className="input" placeholder="Search course or venue…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      {!sessions ? (
        <div className="card"><LoadingBlock label="Loading sessions" /></div>
      ) : filtered.length ? (
        <div className="stack">
          {groups.map((group) => (
            <section className="date-group" key={group.key}>
              <div className="date-group__head">
                <span>{group.label}</span>
                <span>{group.items.length} session{group.items.length === 1 ? "" : "s"}</span>
              </div>
              <div className="stack--sm">
                {group.items.map((session) => (
                  <article className="session-row" key={session.id}>
                    <div className={`session-row__state ${session.status === "active" ? "is-live" : ""}`}>
                      <Icon name={session.status === "active" ? "Scan QR" : session.status === "paused" ? "Late" : "Verified"} size={19} />
                    </div>
                    <div className="session-row__main">
                      <div className="inline" style={{ gap: 8, flexWrap: "wrap" }}>
                        <b className="session-row__code">{session.courseCode}</b>
                        <span className="session-row__name">{session.courseName}</span>
                        <StatusBadge status={session.status} />
                        {session.expired && <Badge tone="quiet" symbol={false}>time elapsed</Badge>}
                      </div>
                      <div className="session-row__meta">
                        <span><Icon name="Location" size={12} /> {session.venueName}</span>
                        <span><Icon name="Schedule" size={12} /> {formatDate(session.startsAt, { day: "2-digit", month: "short", year: "numeric" })} · {formatTime(session.startsAt)}–{formatTime(session.endsAt)}</span>
                        <span><Icon name="Geofence" size={12} /> {session.radiusM} m</span>
                      </div>
                    </div>
                    <div className="session-row__numbers">
                      <div><b>{session.attendanceRate}%</b><span>attendance</span></div>
                      <div><b>{session.accepted}/{session.enrolled}</b><span>checked in</span></div>
                      <div><b>{session.flagged + session.rejected}</b><span>exceptions</span></div>
                    </div>
                    <div className="session-row__actions">
                      {session.status === "active" || session.status === "paused" ? (
                        <>
                          <Link className="btn btn--small" to={`/lecturer/sessions/${session.id}/review`}>Review</Link>
                          <Link className="btn btn--small btn--primary" to={`/lecturer/sessions/${session.id}/live`}>Open live</Link>
                        </>
                      ) : (
                        <Link className="btn btn--small" to={`/lecturer/sessions/${session.id}/review`}>View review</Link>
                      )}
                      <Button size="small" onClick={() => openReport(session)}>PDF report</Button>
                      <Button size="small" onClick={() => deleteSession(session)}>Delete</Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="card">
          <Empty icon="Schedule" title={sessions.length ? "No matching sessions" : "No sessions yet"} action={!sessions.length ? <Button variant="primary" onClick={() => navigate("/lecturer/sessions/new")}>Start a session</Button> : undefined}>
            {sessions.length ? "Try a different filter or search." : "Start an attendance session to generate a rotating QR code."}
          </Empty>
        </div>
      )}
    </div>
  );
}
