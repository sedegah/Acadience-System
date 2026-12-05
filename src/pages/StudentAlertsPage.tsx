import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api } from "../lib/api";
import type { Alert } from "../types";
import type { StudentOutletContext } from "../components/StudentShell";
import { Badge, Button, Empty, LoadingBlock, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { timeAgo } from "../lib/utils";

export function StudentAlertsPage() {
  const { setUnread } = useOutletContext<StudentOutletContext>();
  const { push } = useToast();
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<{ alerts: Alert[]; unread: number }>("/student/alerts")
      .then((data) => {
        setAlerts(data.alerts);
        setUnread(data.unread);
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    if (!alerts) return [];
    return filter === "unread" ? alerts.filter((alert) => !alert.read) : alerts;
  }, [alerts, filter]);

  const markAll = async () => {
    setBusy(true);
    try {
      await api("/student/alerts/read", { method: "POST", body: {} });
      setUnread(0);
      load();
      push({ title: "Alerts marked as read", message: "Your notification badge has been cleared.", tone: "success" });
    } catch (err) {
      push({ title: "Could not update alerts", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (!alerts) {
    return (
      <>
        <header className="phone-header">
          <div><div className="phone-header__greeting">Notifications</div><h1>Alerts</h1></div>
        </header>
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading alerts" /></div>}
      </>
    );
  }

  return (
    <>
      <header className="phone-header">
        <div>
          <div className="phone-header__greeting">Notifications</div>
          <h1>Alerts</h1>
          <p className="phone-header__sub">Attendance changes, session starts and risk notices</p>
        </div>
        <span className="phone-icon-btn" style={{ color: "var(--orange)" }}>
          <Icon name="Alerts" size={19} />
        </span>
      </header>

      <div className="phone-content student-alerts-layout">
        <div className="inline--between">
          <div className="segmented segmented--small" style={{ width: 190 }}>
            <button className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")}>All</button>
            <button className={filter === "unread" ? "is-active" : ""} onClick={() => setFilter("unread")}>
              Unread {alerts.filter((alert) => !alert.read).length > 0 ? `(${alerts.filter((alert) => !alert.read).length})` : ""}
            </button>
          </div>
          <Button size="small" variant="ghost" loading={busy} onClick={markAll} disabled={!alerts.some((alert) => !alert.read)}>
            Mark all read
          </Button>
        </div>

        {filtered.length ? (
          <div className="stack--sm">
            {filtered.map((alert) => (
              <article className={`alert-card ${alert.read ? "" : "is-unread"}`} key={alert.id}>
                <span className={`alert-card__icon ${alert.type === "warning" ? "is-warning" : alert.type === "success" ? "is-success" : ""}`}>
                  <Icon
                    name={alert.type === "warning" ? "Alerts" : alert.type === "success" ? "Verified" : alert.type === "error" ? "Rejected" : "Report"}
                    size={15}
                  />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="inline--between" style={{ gap: 7, alignItems: "flex-start" }}>
                    <b>{alert.title}</b>
                    {!alert.read && <span className="status-dot" style={{ marginTop: 5, flexShrink: 0 }} />}
                  </div>
                  <p>{alert.body}</p>
                  <div className="inline--between" style={{ marginTop: 5 }}>
                    <time>{timeAgo(alert.createdAt)}</time>
                    <span className="tiny muted" style={{ textTransform: "uppercase", letterSpacing: ".06em", fontSize: 8 }}>
                      {alert.entityType || "system"}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty compact icon="Alerts" title={filter === "unread" ? "No unread alerts" : "No alerts yet"}>
            {filter === "unread" ? "You’re all caught up." : "Attendance updates and threshold warnings will appear here."}
          </Empty>
        )}

        <div className="notice">
          <Icon name="Verified" size={15} />
          <span>Every successful check-in, flag and absence creates a notification so your record is never a surprise.</span>
        </div>
      </div>
    </>
  );
}
