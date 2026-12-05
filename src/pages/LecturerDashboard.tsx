import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Session } from "../types";
import { PageHeader, StatCard, Button, Badge, StatusBadge, Avatar, Empty, LoadingBlock } from "../components/ui";
import { Icon } from "../components/Icon";
import { BarChart } from "../components/Charts";
import { formatTime, greeting, pct, timeAgo } from "../lib/utils";

interface DashboardData {
  stats: {
    sessionsThisWeek: number;
    avgAttendance: number;
    studentsAtRisk: number;
    flaggedCheckIns: number;
    totalStudents: number;
  };
  courses: {
    id: number;
    code: string;
    name: string;
    enrolled: number;
    sessions: number;
    rate: number;
    atRisk: number;
    room: string;
    schedule: string;
  }[];
  activeSession: Session | null;
  recentSessions: Session[];
  schedule: {
    courseId: number;
    code: string;
    name: string;
    room: string;
    time: string;
    dayLabel: string;
    isToday: boolean;
  }[];
  trend: { label: string; value: number; course?: string }[];
  belowThreshold: {
    id: number;
    name: string;
    studentId: string;
    courseCode: string;
    courseId: number;
    rate: number;
  }[];
}

export function LecturerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api<DashboardData>("/lecturer/dashboard")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Lecturer workspace" title={`${greeting()}${user ? `, ${user.fullName.split(" ")[0]}` : ""}`} />
        {error ? (
          <div className="notice notice--error">
            {error} <button onClick={load} style={{ marginLeft: 8, border: 0, background: "transparent", color: "inherit", fontWeight: 700 }}>Retry</button>
          </div>
        ) : (
          <div className="card"><LoadingBlock label="Loading your teaching overview" /></div>
        )}
      </div>
    );
  }

  const firstName = user?.fullName.split(" ")[0] || "there";
  const flaggedTotal = data.recentSessions.reduce((sum, session) => sum + session.flagged, 0);
  const rejectedTotal = data.recentSessions.reduce((sum, session) => sum + session.rejected, 0);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Lecturer workspace"
        title={`${greeting()}, ${firstName}`}
        subtitle="A live view of your courses, sessions and the check-ins that need your attention."
        actions={
          <>
            <Button icon="Report" onClick={() => navigate("/lecturer/reports")}>
              View reports
            </Button>
            <Button variant="primary" icon="Scan QR" onClick={() => navigate("/lecturer/sessions/new")}>
              Start attendance session
            </Button>
          </>
        }
      />

      {data.activeSession && (
        <div className="live-strip">
          <div className="live-strip__pulse">
            <span className="live-strip__dot" />
          </div>
          <div className="live-strip__body">
            <div className="inline" style={{ gap: 8, flexWrap: "wrap" }}>
              <Badge tone="live">Live now</Badge>
              <b style={{ fontSize: 15 }}>
                {data.activeSession.courseCode} · {data.activeSession.courseName}
              </b>
              <span className="muted tiny">
                {data.activeSession.venueName} · ends {formatTime(data.activeSession.endsAt)}
              </span>
            </div>
            <div className="live-strip__meta">
              <span>
                <b>{data.activeSession.accepted}</b> checked in
              </span>
              <span>
                <b>{data.activeSession.attendanceRate}%</b> of {data.activeSession.enrolled}
              </span>
              <span>
                <b>{data.activeSession.flagged}</b> need review
              </span>
            </div>
          </div>
          <div className="live-strip__actions">
            <Link className="btn btn--dark btn--small" to={`/lecturer/sessions/${data.activeSession.id}/review`}>
              Review
            </Link>
            <Link className="btn btn--primary btn--small" to={`/lecturer/sessions/${data.activeSession.id}/live`}>
              Open live session <Icon name="Scan QR" size={14} />
            </Link>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <StatCard
          label="Sessions this week"
          value={data.stats.sessionsThisWeek}
          meta={
            <>
              <Icon name="Schedule" size={12} /> Across {data.courses.length} courses
            </>
          }
          icon="Schedule"
        />
        <StatCard
          label="Average attendance"
          value={`${data.stats.avgAttendance}%`}
          meta={
            <>
              <span className="trend-up">Live data</span> · all completed sessions
            </>
          }
          icon="Analytics"
          hero
        />
        <StatCard
          label="Students at risk"
          value={data.stats.studentsAtRisk}
          meta={
            <>
              <Icon name="Alerts" size={12} /> Below {data.policy?.minAttendance || 75}% threshold
            </>
          }
          icon="Students"
        />
        <StatCard
          label="Flagged check-ins"
          value={data.stats.flaggedCheckIns}
          meta={
            <>
              <Icon name="Integrity" size={12} /> Across recent sessions
            </>
          }
          icon="Flagged"
        />
      </div>

      <div className="grid grid--wide-left">
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Today’s schedule</div>
              <div className="card__sub">Courses you teach this week · start a session in one tap</div>
            </div>
            <Link to="/lecturer/courses" className="btn btn--small btn--ghost">
              All courses <Icon name="Course" size={14} />
            </Link>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Venue</th>
                  <th>When</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.schedule.length ? (
                  data.schedule.map((entry) => (
                    <tr key={entry.courseId}>
                      <td>
                        <div className="cell-person">
                          <span className="course-code-mark">{entry.code.split(" ")[1]?.[0] || "C"}</span>
                          <div>
                            <b>{entry.code}</b>
                            <span>{entry.name}</span>
                          </div>
                        </div>
                      </td>
                      <td className="muted">{entry.room || "Venue TBC"}</td>
                      <td>
                        <div style={{ fontWeight: 650 }}>{entry.dayLabel}</div>
                        <div className="tiny dim">{entry.time}</div>
                      </td>
                      <td>
                        <div className="table-actions">
                          <Link
                            to={`/lecturer/sessions/new?courseId=${entry.courseId}`}
                            className="btn btn--small btn--primary"
                          >
                            Start
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="table-empty">
                      No courses scheduled yet. Create a course to get started.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Attendance trend</div>
              <div className="card__sub">Recent sessions · percentage present</div>
            </div>
            <Badge tone="quiet" symbol={false}>
              Last 7
            </Badge>
          </div>
          <div className="chart-box">
            {data.trend.length ? (
              <>
                <BarChart data={data.trend} height={158} />
                <div className="chart-legend" style={{ marginTop: 12 }}>
                  <span>
                    <span className="legend-dot" /> Attendance rate
                  </span>
                  <span style={{ marginLeft: "auto" }}>
                    {data.trend[data.trend.length - 1]?.value || 0}% latest
                  </span>
                </div>
              </>
            ) : (
              <Empty compact icon="Trend" title="No trend yet">
                Your first completed session will appear here.
              </Empty>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid--wide-left">
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Below attendance threshold</div>
              <div className="card__sub">Students who need an early intervention</div>
            </div>
            <Link to="/lecturer/reports" className="btn btn--small btn--ghost">
              Open reports <Icon name="Report" size={14} />
            </Link>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Course</th>
                  <th>Attendance</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.belowThreshold.length ? (
                  data.belowThreshold.map((student) => (
                    <tr key={`${student.id}-${student.courseId}`}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={student.name} size="sm" color="#C9CCD1" />
                          <div>
                            <b>{student.name}</b>
                            <span>{student.studentId}</span>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>{student.courseCode}</td>
                      <td style={{ width: 130 }}>
                        <div className="progress-row">
                          <div className="progress progress--thin">
                            <div className="progress__fill" style={{ width: `${student.rate}%`, background: "var(--flag)" }} />
                          </div>
                          <b>{student.rate}%</b>
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          <Link className="btn btn--small" to={`/lecturer/courses/${student.courseId}`}>
                            View
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="table-empty">
                      Every student is at or above the {data.policy?.minAttendance || 75}% threshold.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Needs attention</div>
              <div className="card__sub">Verification outcomes, not just absences</div>
            </div>
            <Icon name="Integrity" size={18} />
          </div>
          <div className="card__body">
            <div className="attention-stat">
              <div>
                <span>Flagged GPS readings</span>
                <b>{flaggedTotal}</b>
              </div>
              <Badge tone="flagged">Review</Badge>
            </div>
            <div className="attention-stat">
              <div>
                <span>Rejected check-ins</span>
                <b>{rejectedTotal}</b>
              </div>
              <Badge tone="rejected">Outside</Badge>
            </div>
            <div className="attention-stat">
              <div>
                <span>Students tracked</span>
                <b>{data.stats.totalStudents}</b>
              </div>
              <Badge tone="neutral">Roster</Badge>
            </div>
            <div className="notice" style={{ marginTop: 12 }}>
              <Icon name="Verified" size={15} />
              <span>
                <b>Uncertain GPS is flagged, not failed.</b> Review flagged records in session review
                before they affect a student’s attendance.
              </span>
            </div>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">Recent sessions</div>
            <div className="card__sub">Every session keeps its own signed token history and audit trail</div>
          </div>
          <Link to="/lecturer/sessions" className="btn btn--small btn--ghost">
            All sessions <Icon name="Schedule" size={14} />
          </Link>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Session</th>
                <th>Venue</th>
                <th>Date</th>
                <th>Attendance</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.recentSessions.length ? (
                data.recentSessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <div className="cell-person">
                        <span className="course-code-mark">{session.courseCode.split(" ")[1]?.[0] || "C"}</span>
                        <div>
                          <b>{session.courseCode}</b>
                          <span>{session.courseName}</span>
                        </div>
                      </div>
                    </td>
                    <td className="muted">{session.venueName}</td>
                    <td>
                      <div>{new Date(session.startsAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</div>
                      <div className="tiny dim">{formatTime(session.startsAt)}</div>
                    </td>
                    <td>
                      <div className="inline">
                        <b className="mono">{session.attendanceRate}%</b>
                        <span className="tiny dim">
                          {session.accepted}/{session.enrolled}
                        </span>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={session.status} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <Link className="btn btn--small" to={`/lecturer/sessions/${session.id}/review`}>
                          Review
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="table-empty">
                    No sessions yet. Start your first attendance session.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
