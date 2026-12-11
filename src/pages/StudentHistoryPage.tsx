import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import type { CourseMetrics } from "../types";
import { Badge, Empty, LoadingBlock, ProgressBar, StatusBadge } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate, formatDay, formatTime, groupByDate } from "../lib/utils";

interface HistoryItem {
  id: string;
  sessionId: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  venueName: string;
  startsAt: string;
  endsAt: string;
  sessionStatus: string;
  status: string;
  checkedInAt: string | null;
  distanceM: number | null;
  accuracyM: number | null;
  reason: string | null;
  canCheckIn: boolean;
}

interface HistoryData {
  history: HistoryItem[];
  courses: CourseMetrics[];
  counts: { present: number; late: number; flagged: number; absent: number; rejected: number };
  policy: { minAttendance: number };
}

type Filter = "all" | "present" | "late" | "flagged" | "absent" | "rejected";

export function StudentHistoryPage() {
  const [searchParams] = useSearchParams();
  const initialCourse = searchParams.get("courseId") || "all";
  const [data, setData] = useState<HistoryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState(initialCourse);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    api<HistoryData>("/student/history")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.history.filter((item) => {
      if (courseFilter !== "all" && String(item.courseId) !== courseFilter) return false;
      if (filter === "all") return true;
      if (filter === "absent") return item.status === "absent" || item.status === "missed";
      return item.status === filter;
    });
  }, [data, courseFilter, filter]);

  const groups = useMemo(() => groupByDate(filtered, (item) => item.startsAt), [filtered]);

  if (!data) {
    return (
      <>
        <header className="phone-header">
          <div><div className="phone-header__greeting">Your record</div><h1>Attendance history</h1></div>
        </header>
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading your attendance" /></div>}
      </>
    );
  }

  const selectedCourse = data.courses.find((course) => String(course.id) === courseFilter);
  const selectedAttended = selectedCourse?.attended ?? data.courses.reduce((sum, course) => sum + (course.attended ?? 0), 0);
  const selectedSessions = selectedCourse?.sessions ?? data.courses.reduce((sum, course) => sum + (course.sessions ?? 0), 0);
  const selectedRate = selectedCourse?.rate ?? (selectedSessions ? Math.round((selectedAttended / selectedSessions) * 100) : 0);

  return (
    <>
      <header className="phone-header">
        <div>
          <div className="phone-header__greeting">Your record</div>
          <h1>Attendance history</h1>
          <p className="phone-header__sub">Every accepted, flagged and missed session</p>
        </div>
      </header>

      <div className="phone-content">
        <div className="student-history-layout">
          <aside className="student-history-aside">
        <div className="phone-card phone-card--orange">
          <div className="inline--between" style={{ alignItems: "flex-start" }}>
            <div>
              <div className="eyebrow" style={{ color: "rgba(42,44,47,.62)" }}>
                {selectedCourse ? selectedCourse.code : "All courses"}
              </div>
              <div style={{ fontSize: 38, lineHeight: 1, letterSpacing: "-0.06em", fontWeight: 620, marginTop: 3 }}>{selectedRate}%</div>
              <div className="tiny" style={{ marginTop: 5, opacity: 0.72 }}>{selectedAttended} of {selectedSessions} sessions attended</div>
            </div>
            <span className="result-mark" style={{ background: "rgba(42,44,47,.12)", borderColor: "rgba(42,44,47,.35)", color: "var(--dark)" }}>
              <Icon name="Analytics" size={20} />
            </span>
          </div>
          <div className="progress" style={{ marginTop: 13, borderColor: "rgba(42,44,47,.4)", background: "rgba(42,44,47,.15)" }}>
            <div className="progress__fill" style={{ width: `${selectedRate}%`, background: "var(--dark)" }} />
          </div>
          <div className="tiny" style={{ marginTop: 7, opacity: 0.72 }}>
            Institutional requirement: {data.policy.minAttendance}% · {selectedRate >= data.policy.minAttendance ? "you are on track" : "below threshold"}
          </div>
        </div>

        <div className="phone-card">
          <div className="course-card__code" style={{ marginBottom: 8 }}>Course filter</div>
          <select className="select" value={courseFilter} onChange={(event) => setCourseFilter(event.target.value)}>
            <option value="all">All enrolled courses</option>
            {data.courses.map((course) => (
              <option key={course.id} value={course.id}>{course.code} · {course.name}</option>
            ))}
          </select>
        </div>

        <div className="history-filters">
          {([
            ["all", "All"],
            ["present", "Present"],
            ["late", "Late"],
            ["flagged", "Flagged"],
            ["absent", "Missed"],
            ["rejected", "Rejected"],
          ] as [Filter, string][]).map(([value, label]) => (
            <button key={value} className={filter === value ? "is-active" : ""} onClick={() => setFilter(value)}>
              {label}
              {value !== "all" && <span>{value === "absent" ? data.counts.absent : (data.counts[value] || 0)}</span>}
            </button>
          ))}
        </div>
          </aside>

          <div className="student-history-main">
        <div className="phone-section-title">
          <h2>{filtered.length} session{filtered.length === 1 ? "" : "s"}</h2>
          <span className="tiny muted">{filter === "all" ? "newest first" : filter}</span>
        </div>

        {groups.length ? (
          <div className="stack--sm">
            {groups.map((group) => (
              <div className="date-group date-group--history" key={group.key}>
                <div className="date-group__head">
                  <span>{group.label}</span>
                  <span>{group.items.length} session{group.items.length === 1 ? "" : "s"}</span>
                </div>
                <div className="phone-card" style={{ padding: "3px 13px" }}>
                  {group.items.map((item) => {
                    const d = formatDay(item.startsAt);
                    const statusLabel =
                      item.status === "missed" ? "Missed" : item.status === "open" ? "Open" : item.status;
                    return (
                      <div className="history-row" key={item.id}>
                        <div className="history-row__date"><b>{d.day}</b><span>{d.month}</span></div>
                        <div className="history-row__body">
                          <div className="inline--between" style={{ gap: 8, alignItems: "flex-start" }}>
                            <div>
                              <b>{item.courseCode} · {item.courseName}</b>
                              <p>{item.venueName} · {d.weekday} {d.time}</p>
                            </div>
                            <StatusBadge status={statusLabel.toLowerCase()} />
                          </div>
                          <div className="history-detail-line">
                            {item.checkedInAt && <span><Icon name="Late" size={11} /> {formatTime(item.checkedInAt)}</span>}
                            {item.distanceM != null && <span><Icon name="Geofence" size={11} /> {item.distanceM} m</span>}
                            {item.accuracyM != null && <span><Icon name="Location" size={11} /> ±{item.accuracyM} m</span>}
                          </div>
                          {item.reason && <p style={{ color: "var(--orange)", marginTop: 4 }}>{item.reason}</p>}
                          {item.canCheckIn && item.status === "open" && (
                            <Link to="/student/scan" className="btn btn--primary btn--small" style={{ marginTop: 7 }}>
                              Check in now
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty compact icon="Schedule" title="No sessions in this view">
            Try a different filter, or scan a code when your next class begins.
          </Empty>
        )}

        <div className="notice">
          <Icon name="Integrity" size={15} />
          <span>
            Flagged records still count as attended while your lecturer reviews the GPS uncertainty. A missed session
            is added only after the lecturer finalises attendance.
          </span>
        </div>
          </div>
        </div>
      </div>
    </>
  );
}
