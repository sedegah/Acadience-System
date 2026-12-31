import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useOutletContext } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Alert, CourseMetrics, Session } from "../types";
import type { StudentOutletContext } from "../components/StudentShell";
import { Avatar, Badge, Button, Empty, LoadingBlock, Modal, ProgressBar, StatusBadge, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDay, formatTime, greeting, timeAgo } from "../lib/utils";
import { AttendanceRing } from "../components/Charts";

interface HomeData {
  stats: { overallRate: number; attended: number; sessions: number; courses: number; unreadAlerts: number };
  courses: CourseMetrics[];
  liveSessions: Session[];
  history: {
    id: string;
    courseCode: string;
    courseName: string;
    venueName: string;
    startsAt: string;
    status: string;
    checkedInAt: string | null;
    sessionStatus: string;
  }[];
  alerts: Alert[];
  policy: { minAttendance: number };
}

export function StudentHome() {
  const { user } = useAuth();
  const { setUnread } = useOutletContext<StudentOutletContext>();
  const { push } = useToast();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [leaveTarget, setLeaveTarget] = useState<CourseMetrics | null>(null);
  const [leaving, setLeaving] = useState(false);

  const load = () => {
    setError(null);
    api<HomeData>("/student/home")
      .then((next) => {
        setData(next);
        setUnread(next.stats.unreadAlerts);
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    setJoining(true);
    try {
      const result = await api<{ course: CourseMetrics }>("/student/courses/join", {
        method: "POST",
        body: { code: joinCode },
      });
      push({ title: `Joined ${result.course.code}`, message: "Your attendance will appear after the next session.", tone: "success" });
      setJoinOpen(false);
      setJoinCode("");
      load();
    } catch (err) {
      push({ title: "Could not join course", message: (err as Error).message, tone: "error" });
    } finally {
      setJoining(false);
    }
  };

  const leaveCourse = async () => {
    if (!leaveTarget) return;
    setLeaving(true);
    try {
      await api(`/student/courses/${leaveTarget.id}/leave`, { method: "POST" });
      push({
        title: `Left ${leaveTarget.code}`,
        message: "You have been removed from the course roster. You can rejoin later with the course code.",
        tone: "info",
      });
      setLeaveTarget(null);
      load();
    } catch (err) {
      push({ title: "Could not leave course", message: (err as Error).message, tone: "error" });
    } finally {
      setLeaving(false);
    }
  };

  if (!data) {
    return (
      <>
        <div className="phone-header">
          <div>
            <div className="phone-header__greeting">Student workspace</div>
            <h1>Hi, {user?.fullName.split(" ")[0] || "there"}</h1>
          </div>
        </div>
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading attendance" /></div>}
      </>
    );
  }

  const today = new Date();
  const live = data.liveSessions[0];
  const atRisk = data.courses.filter((course) => course.status === "at-risk");
  const firstName = user?.fullName.split(" ")[0] || "there";

  return (
    <>
      <header className="phone-header">
        <div>
          <div className="phone-header__greeting">
            {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "2-digit", month: "long" }).format(today)}
          </div>
          <h1>{greeting()}, {firstName}</h1>
          <p className="phone-header__sub">{user?.studentId} · {user?.universityShort} · Level 300</p>
        </div>
      </header>

      <div className="phone-content">
        <div className="student-home-grid">
          <div className="student-home-main">
            {live ? (
              <div className="live-banner">
                <div className="live-banner__head">
                  <div className="inline" style={{ gap: 7 }}>
                    <Badge tone="live">Live now</Badge>
                    <b>{live.courseCode}</b>
                  </div>
                  <span className="tiny muted">ends {formatTime(live.endsAt)}</span>
                </div>
                <p>{live.courseName} · {live.venueName}. The lecturer’s code is rotating - get the current code from the front of the room.</p>
                <Link to="/student/scan" className="btn btn--primary btn--small btn--block" style={{ marginTop: 2 }}>
                  <Icon name="Scan QR" size={15} /> Scan attendance code
                </Link>
              </div>
            ) : (
              <Link to="/student/scan" className="scan-cta">
                <span className="scan-cta__icon"><Icon name="Scan QR" size={21} /></span>
                <span style={{ flex: 1 }}>
                  <b>Scan attendance QR</b>
                  <span>Code + location verified in one step</span>
                </span>
                <Icon name="Scan QR" size={18} />
              </Link>
            )}

            {atRisk.length > 0 && (
              <Link to="/student/history" className="alert-card is-unread" style={{ textDecoration: "none" }}>
                <span className="alert-card__icon" style={{ color: "var(--orange)" }}><Icon name="Alerts" size={15} /></span>
                <div>
                  <b>{atRisk[0].code} attendance is {atRisk[0].rate}%</b>
                  <p>Below the {data.policy.minAttendance}% requirement. Attend the next sessions to recover.</p>
                </div>
                <Icon name="Trend" size={15} />
              </Link>
            )}

            <div className="phone-section-title">
              <h2>My courses</h2>
              <button onClick={() => setJoinOpen(true)}>+ Join course</button>
            </div>

            {data.courses.length ? (
              <div className="student-course-grid">
                {data.courses.map((course) => (
                  <Link to={`/student/history?courseId=${course.id}`} key={course.id} className="phone-card course-card">
                    <div className="course-card__top">
                      <div>
                        <div className="course-card__code">{course.code}</div>
                        <div className="course-card__name">{course.name}</div>
                      </div>
                      <StatusBadge status={course.status || "on-track"} />
                    </div>
                    <ProgressBar value={course.rate} quiet={course.status !== "on-track"} />
                    <div className="course-card__meta">
                      <span><b>{course.rate}%</b> attendance</span>
                      <span className="inline" style={{ gap: 8 }}>
                        <span>{course.attended} of {course.sessions} sessions</span>
                        <button
                          type="button"
                          className="btn btn--small btn--ghost"
                          style={{ height: 24, padding: "0 8px", fontSize: 11 }}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setLeaveTarget(course);
                          }}
                        >
                          Leave
                        </button>
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty compact icon="Course" title="No courses yet" action={<Button size="small" variant="primary" onClick={() => setJoinOpen(true)}>Join a course</Button>}>
                Use the course code from your lecturer.
              </Empty>
            )}

            <div className="phone-card phone-card--dark">
              <div className="eyebrow" style={{ marginBottom: 7 }}>How check-in works</div>
              <div className="home-steps">
                <div><span>01</span><p>Scan the lecturer’s rotating code.</p></div>
                <div><span>02</span><p>Acadience confirms your enrolment and location.</p></div>
                <div><span>03</span><p>Your record appears instantly in history.</p></div>
              </div>
            </div>
          </div>

          <aside className="student-home-side">
            <div className="phone-card phone-card--dark">
              <div className="inline--between" style={{ marginBottom: 10 }}>
                <div>
                  <div className="eyebrow">Your record</div>
                  <b style={{ fontSize: 14, display: "block", marginTop: 3 }}>Semester attendance</b>
                </div>
                <Icon name="Analytics" size={18} />
              </div>
              <div className="inline" style={{ gap: 16 }}>
                <AttendanceRing value={data.stats.overallRate} label="Overall" size={94} />
                <div className="home-record-stats">
                  <div><b>{data.stats.attended}/{data.stats.sessions}</b><span>sessions attended</span></div>
                  <div><b>{data.stats.courses}</b><span>active courses</span></div>
                  <div><b>{data.policy.minAttendance}%</b><span>required</span></div>
                </div>
              </div>
            </div>

            <div className="phone-section-title">
              <h2>Recent attendance</h2>
              <Link to="/student/history">View all</Link>
            </div>

            <div className="phone-card" style={{ padding: "3px 13px" }}>
              {data.history.length ? data.history.slice(0, 4).map((item) => {
                const d = formatDay(item.startsAt);
                return (
                  <div className="history-row" key={item.id}>
                    <div className="history-row__date"><b>{d.day}</b><span>{d.month}</span></div>
                    <div className="history-row__body">
                      <b>{item.courseCode} · {item.venueName}</b>
                      <p>{d.weekday} · {d.time}{item.checkedInAt ? ` · checked in ${formatTime(item.checkedInAt)}` : ""}</p>
                    </div>
                    <div className="history-row__status"><StatusBadge status={item.status} /></div>
                  </div>
                );
              }) : <div className="phone-empty" style={{ border: 0 }}>No attendance records yet. Your first session will appear here.</div>}
            </div>

          </aside>
        </div>
      </div>

      <Modal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        title="Join a course"
        subtitle="Enter the course code shared by your lecturer."
        footer={
          <>
            <Button onClick={() => setJoinOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={joining} onClick={() => (document.getElementById("join-course-form") as HTMLFormElement | null)?.requestSubmit()}>
              Join course
            </Button>
          </>
        }
      >
        <form id="join-course-form" className="auth-form" onSubmit={join}>
          <div className="field">
            <label htmlFor="join-code">Course code</label>
            <input
              id="join-code"
              className="input"
              placeholder="e.g. CS 301"
              autoCapitalize="characters"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              required
            />
            <span className="field__hint">Course codes are specific to your institution.</span>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(leaveTarget)}
        onClose={() => setLeaveTarget(null)}
        title={leaveTarget ? `Leave ${leaveTarget.code}?` : "Leave course?"}
        subtitle={leaveTarget ? leaveTarget.name : ""}
        footer={
          <>
            <Button onClick={() => setLeaveTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={leaving} onClick={leaveCourse}>
              Leave course
            </Button>
          </>
        }
      >
        <div className="notice">
          <Icon name="Integrity" size={16} />
          <span>
            You will stop seeing live sessions for this course. Any past attendance records stay preserved, and you can rejoin later with the course code.
          </span>
        </div>
      </Modal>
    </>
  );
}
