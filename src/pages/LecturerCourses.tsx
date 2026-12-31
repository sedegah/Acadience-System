import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { CourseMetrics, PublicConfig, Session, StudentMetric } from "../types";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  LoadingBlock,
  Modal,
  PageHeader,
  ProgressBar,
  StatusBadge,
  useToast,
} from "../components/ui";
import { Icon } from "../components/Icon";
import { Sparkline } from "../components/Charts";
import { formatDate, formatDateTime, formatTime, pct } from "../lib/utils";

function inferLevelFromCode(code: string): string | null {
  const match = code.match(/(?:^|[\sA-Za-z_-])([1-5])\d{2}(?!\d)/);
  return match ? `${match[1]}00` : null;
}

export function LecturerCourses() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [courses, setCourses] = useState<CourseMetrics[] | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [archivingId, setArchivingId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    departmentId: "",
    level: "300",
    schedule: "",
    room: "",
  });

  const load = () => {
    setError(null);
    api<{ courses: CourseMetrics[] }>("/lecturer/courses")
      .then((data) => setCourses(data.courses))
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);
  useEffect(() => {
    const qs = user?.universityId ? `?universityId=${encodeURIComponent(String(user.universityId))}` : "";
    api<PublicConfig>(`/public/config${qs}`)
      .then((data) => {
        setConfig(data);
        setForm((current) => ({ ...current, departmentId: current.departmentId || String(data.departments[0]?.id || "") }));
      })
      .catch(() => null);
  }, [user?.universityId]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const data = await api<{ course: CourseMetrics }>("/lecturer/courses", {
        method: "POST",
        body: {
          ...form,
          departmentId: form.departmentId ? Number(form.departmentId) : null,
          level: Number(form.level),
        },
      });
      push({ title: "Course created", message: `${data.course.code} is ready for enrolment.`, tone: "success" });
      setCreateOpen(false);
      setForm({ code: "", name: "", departmentId: form.departmentId, level: "300", schedule: "", room: "" });
      load();
      navigate(`/lecturer/courses/${data.course.id}`);
    } catch (err) {
      push({ title: "Could not create course", message: (err as Error).message, tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (course: CourseMetrics, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const isArchived = Boolean(course.archivedAt);
    setArchivingId(course.id);
    try {
      await api(`/lecturer/courses/${course.id}/${isArchived ? "unarchive" : "archive"}`, {
        method: "POST",
      });
      push({
        title: isArchived ? "Course restored" : "Course archived",
        message: isArchived
          ? `${course.code} is active again.`
          : `${course.code} moved to archived semesters. Records remain read-only and exportable.`,
        tone: "info",
      });
      load();
    } catch (err) {
      push({ title: "Could not update course", message: (err as Error).message, tone: "error" });
    } finally {
      setArchivingId(null);
    }
  };

  const activeCourses = useMemo(() => (courses || []).filter((c) => !c.archivedAt), [courses]);
  const archivedCourses = useMemo(() => (courses || []).filter((c) => Boolean(c.archivedAt)), [courses]);
  const visibleCourses = tab === "archived" ? archivedCourses : activeCourses;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Course management"
        title="Courses"
        subtitle="Create courses, manage rosters and review attendance per course."
        actions={
          <Button variant="primary" icon="Course" onClick={() => setCreateOpen(true)}>
            Create course
          </Button>
        }
      />

      {error && (
        <div className="notice notice--error">
          {error}
          <button onClick={load} style={{ marginLeft: 10, background: "transparent", border: 0, color: "inherit", fontWeight: 700 }}>
            Retry
          </button>
        </div>
      )}

      {courses && courses.length > 0 && (
        <div className="tabs" style={{ marginBottom: 14 }}>
          <button type="button" className={tab === "active" ? "is-active" : ""} onClick={() => setTab("active")}>
            Active ({activeCourses.length})
          </button>
          <button type="button" className={tab === "archived" ? "is-active" : ""} onClick={() => setTab("archived")}>
            Archived ({archivedCourses.length})
          </button>
        </div>
      )}

      {!courses ? (
        <div className="card"><LoadingBlock label="Loading courses" /></div>
      ) : visibleCourses.length ? (
        <div className="grid grid--3">
          {visibleCourses.map((course) => (
            <Link to={`/lecturer/courses/${course.id}`} key={course.id} className="course-tile">
              <div className="course-tile__top">
                <span className="course-code-mark" style={{ width: 40, height: 40, fontSize: 12 }}>
                  {course.code.split(" ")[1] || course.code}
                </span>
                {course.archivedAt ? (
                  <Badge tone="neutral" symbol={false}>Archived</Badge>
                ) : (
                  <Badge tone={course.rate >= 75 ? "verified" : course.rate >= 60 ? "flagged" : "rejected"} symbol={false}>
                    {course.rate >= 75 ? "On track" : course.rate >= 60 ? "Watch" : "At risk"}
                  </Badge>
                )}
              </div>
              <div>
                <div className="course-tile__code">{course.code} · Level {course.level}</div>
                <h3>{course.name}</h3>
                <p>{course.schedule || "Schedule not set"} · {course.room || "Venue TBC"}</p>
              </div>
              <div className="course-tile__numbers">
                <div><b>{course.enrolled}</b><span>students</span></div>
                <div><b>{course.sessions}</b><span>sessions</span></div>
                <div><b>{course.rate}%</b><span>attendance</span></div>
              </div>
              <div className="course-tile__chart">
                <Sparkline data={(course.trend || []).map((point) => ({ label: point.label, value: point.value }))} height={48} />
              </div>
              <div className="course-tile__foot">
                <span>
                  <Icon name="Students" size={13} /> {course.atRisk} below threshold
                </span>
                <div className="inline" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn--small btn--ghost"
                    disabled={archivingId === course.id}
                    onClick={(event) => toggleArchive(course, event)}
                  >
                    {course.archivedAt ? "Restore" : "Archive"}
                  </button>
                  <span className="course-tile__open">Open <Icon name="Course" size={13} /></span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="card">
          <Empty
            icon="Course"
            title={tab === "archived" ? "No archived courses" : "No active courses"}
            action={tab === "active" ? <Button variant="primary" onClick={() => setCreateOpen(true)}>Create your first course</Button> : undefined}
          >
            {tab === "archived"
              ? "Archived courses from past semesters appear here with read-only records and exports."
              : "Create a course to build a roster, start sessions and track attendance."}
          </Empty>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a course"
        subtitle="You will be assigned as the lecturer for this course."
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={saving} onClick={() => (document.getElementById("create-course-form") as HTMLFormElement | null)?.requestSubmit()}>
              Create course
            </Button>
          </>
        }
      >
        <form id="create-course-form" className="auth-form" onSubmit={create}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="course-code">Course code</label>
              <input
                id="course-code"
                className="input"
                placeholder="DCIT 407"
                autoCapitalize="characters"
                value={form.code}
                onChange={(event) => {
                  const code = event.target.value.toUpperCase();
                  const inferred = inferLevelFromCode(code);
                  setForm((current) => ({
                    ...current,
                    code,
                    level: inferred ?? current.level,
                  }));
                }}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="course-level">Level</label>
              <select
                id="course-level"
                className="select"
                value={form.level}
                onChange={(event) => setForm((current) => ({ ...current, level: event.target.value }))}
              >
                {[100, 200, 300, 400, 500].map((level) => <option key={level} value={level}>{level}</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="course-name">Course name</label>
            <input
              id="course-name"
              className="input"
              placeholder="e.g. Software Engineering"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="course-department">Department</label>
            <select
              id="course-department"
              className="select"
              value={form.departmentId}
              onChange={(event) => setForm((current) => ({ ...current, departmentId: event.target.value }))}
            >
              {(config?.departments || []).map((department) => (
                <option key={department.id} value={department.id}>{department.code} · {department.name}</option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="course-schedule">Schedule</label>
              <input
                id="course-schedule"
                className="input"
                placeholder="Tue & Thu · 09:00–11:00"
                value={form.schedule}
                onChange={(event) => setForm((current) => ({ ...current, schedule: event.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="course-room">Venue</label>
              <input
                id="course-room"
                className="input"
                placeholder="Lecture Hall A"
                value={form.room}
                onChange={(event) => setForm((current) => ({ ...current, room: event.target.value }))}
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}

interface CourseDetailData {
  course: CourseMetrics;
  students: StudentMetric[];
  sessions: Session[];
  policy: { minAttendance: number };
  schedule: { dayLabel: string; time: string; room: string; isToday: boolean }[];
}

type Tab = "students" | "sessions" | "schedule" | "stats";

export function CourseDetail() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { push } = useToast();
  const [data, setData] = useState<CourseDetailData | null>(null);
  const [tab, setTab] = useState<Tab>("students");
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [csv, setCsv] = useState("");
  const [rosterFile, setRosterFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{ id: number; fullName: string; studentId: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [importResult, setImportResult] = useState<{ importedCount: number; skippedCount: number; createdAccounts?: number } | null>(null);

  const load = () => {
    setError(null);
    api<CourseDetailData>(`/lecturer/courses/${courseId}`)
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, [courseId]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = search.toLowerCase().trim();
    if (!q) return data.students;
    return data.students.filter(
      (student) =>
        student.fullName.toLowerCase().includes(q) ||
        student.studentId.toLowerCase().includes(q) ||
        (student.email || "").toLowerCase().includes(q),
    );
  }, [data, search]);

  const addStudent = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api(`/lecturer/courses/${courseId}/students`, {
        method: "POST",
        body: { email: studentQuery, studentId: studentQuery },
      });
      push({ title: "Student enrolled", message: "The roster has been updated.", tone: "success" });
      setStudentQuery("");
      setAddOpen(false);
      load();
    } catch (err) {
      push({ title: "Could not add student", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const toggleRosterLock = async () => {
    if (!data) return;
    const nextLocked = !(data.course as { rosterUploaded?: boolean }).rosterUploaded;
    setLockBusy(true);
    try {
      await api(`/lecturer/courses/${courseId}/roster-lock`, {
        method: "POST",
        body: { locked: nextLocked },
      });
      push({
        title: nextLocked ? "Class roster locked" : "Class roster reopened",
        message: nextLocked
          ? "Web check-in now verifies students against this locked roster."
          : "New students can now type their name during check-in to join this roster.",
        tone: "success",
      });
      load();
    } catch (err) {
      push({ title: "Could not update roster lock", message: (err as Error).message, tone: "error" });
    } finally {
      setLockBusy(false);
    }
  };

  const saveRename = async (event: FormEvent) => {
    event.preventDefault();
    if (!renameTarget) return;
    setBusy(true);
    try {
      await api(`/lecturer/courses/${courseId}/students/${renameTarget.id}`, {
        method: "PATCH",
        body: { fullName: renameValue },
      });
      push({ title: "Student name updated", message: `Updated to ${renameValue.trim()}.`, tone: "success" });
      setRenameTarget(null);
      setRenameValue("");
      load();
    } catch (err) {
      push({ title: "Could not rename student", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const runImport = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setImportResult(null);
    try {
      let body: Record<string, unknown>;
      if (rosterFile) {
        if (rosterFile.size > 12 * 1024 * 1024) {
          throw new Error("Upload a document smaller than 12 MB.");
        }
        const fileBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("The document could not be read."));
          reader.readAsDataURL(rosterFile);
        });
        body = { fileBase64, filename: rosterFile.name };
      } else {
        body = { csv };
      }
      const result = await api<{ importedCount: number; skippedCount: number; createdAccounts?: number }>(
        `/lecturer/courses/${courseId}/import`,
        { method: "POST", body },
      );
      setImportResult(result);
      push({
        title: "Roster import complete",
        message: `${result.importedCount} enrolled${result.createdAccounts ? ` · ${result.createdAccounts} new student records` : ""} · ${result.skippedCount} skipped`,
        tone: result.importedCount ? "success" : "info",
      });
      setRosterFile(null);
      load();
    } catch (err) {
      push({ title: "Import failed", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Course" title="Course detail" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading course roster" /></div>}
      </div>
    );
  }

  const { course, students, sessions, policy } = data;
  const atRisk = students.filter((student) => student.rate < policy.minAttendance);

  return (
    <div className="page">
      <div className="inline" style={{ gap: 8 }}>
        <Link to="/lecturer/courses" className="btn btn--ghost btn--small">
          <Icon name="Course" size={14} /> All courses
        </Link>
        <span className="dim">/</span>
        <span className="tiny muted">{course.code}</span>
      </div>
      <PageHeader
        eyebrow={`${course.departmentName || "Course"} · Level ${course.level}`}
        title={`${course.code} · ${course.name}`}
        subtitle={`${course.schedule || "Schedule not set"} · ${course.room || "Venue TBC"} · ${course.enrolled} enrolled`}
        actions={
          <>
            <Button
              icon={(course as { rosterUploaded?: boolean }).rosterUploaded ? "Verified" : "Flagged"}
              loading={lockBusy}
              onClick={toggleRosterLock}
            >
              {(course as { rosterUploaded?: boolean }).rosterUploaded ? "Roster locked" : "Lock roster"}
            </Button>
            <Button icon="Import CSV" onClick={() => { setImportOpen(true); setImportResult(null); }}>
              Import CSV
            </Button>
            <Button icon="Students" onClick={() => setAddOpen(true)}>
              Add student
            </Button>
            <Button variant="primary" icon="Scan QR" onClick={() => navigate(`/lecturer/sessions/new?courseId=${course.id}`)}>
              Start session
            </Button>
          </>
        }
      />

      <div className="course-summary-strip">
        <div>
          <span>Attendance</span>
          <b>{course.rate}%</b>
          <ProgressBar value={course.rate} />
        </div>
        <div>
          <span>Sessions held</span>
          <b>{course.sessions}</b>
          <em>at {course.room || "venue TBC"}</em>
        </div>
        <div>
          <span>Students at risk</span>
          <b>{atRisk.length}</b>
          <em>below {policy.minAttendance}%</em>
        </div>
        <div>
          <span>Flagged records</span>
          <b>{course.flagged}</b>
          <em>needs lecturer review</em>
        </div>
      </div>

      <div className="inline--between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="tabs">
          {([
            ["students", "Students"],
            ["sessions", "Sessions"],
            ["schedule", "Schedule"],
            ["stats", "Stats"],
          ] as [Tab, string][]).map(([value, label]) => (
            <button key={value} className={tab === value ? "is-active" : ""} onClick={() => setTab(value)}>
              {label}
            </button>
          ))}
        </div>
        {tab === "students" && (
          <div className="search-box">
            <Icon name="Search" size={15} />
            <input
              className="input"
              placeholder="Search roster…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        )}
      </div>

      {tab === "students" && (
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Course roster</div>
              <div className="card__sub">{students.length} enrolled · attendance is based on completed sessions</div>
            </div>
            <div className="info-chip">
              <Icon name="Verified" size={13} /> Threshold {policy.minAttendance}%
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Student ID</th>
                  <th>Attendance</th>
                  <th>Sessions</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length ? (
                  filteredStudents.map((student) => {
                    const status = student.rate < policy.minAttendance ? "at-risk" : student.rate < policy.minAttendance + 6 ? "watch" : "on-track";
                    return (
                      <tr key={student.id}>
                        <td>
                          <div className="cell-person">
                            <Avatar name={student.fullName} color={student.avatarColor} size="sm" />
                            <div>
                              <b>{student.fullName}</b>
                              <span>{student.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="mono">{student.studentId}</td>
                        <td style={{ minWidth: 150 }}>
                          <div className="progress-row">
                            <ProgressBar value={student.rate} quiet={status !== "on-track"} />
                            <b>{student.rate}%</b>
                          </div>
                        </td>
                        <td className="mono">{student.attended}/{student.sessions}</td>
                        <td><StatusBadge status={status} /></td>
                        <td>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn btn--small btn--ghost"
                              onClick={() => {
                                setRenameTarget({ id: student.id, fullName: student.fullName, studentId: student.studentId });
                                setRenameValue(student.fullName);
                              }}
                            >
                              Rename
                            </button>
                            <Link className="btn btn--small" to={`/lecturer/reports?student=${student.id}`}>Report</Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="table-empty">No students match this search.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "sessions" && (
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Attendance sessions</div>
              <div className="card__sub">Signed QR sessions and their verification outcomes</div>
            </div>
            <Button size="small" variant="primary" icon="Scan QR" onClick={() => navigate(`/lecturer/sessions/new?courseId=${course.id}`)}>
              New session
            </Button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Date</th><th>Venue</th><th>Attendance</th><th>Flagged</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {sessions.length ? sessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <div style={{ fontWeight: 650 }}>{formatDate(session.startsAt)}</div>
                      <div className="tiny dim">{formatTime(session.startsAt)} – {formatTime(session.endsAt)}</div>
                    </td>
                    <td className="muted">{session.venueName}</td>
                    <td><b className="mono">{session.attendanceRate}%</b> <span className="tiny dim">({session.accepted}/{session.enrolled})</span></td>
                    <td><Badge tone={session.flagged ? "flagged" : "neutral"}>{session.flagged}</Badge></td>
                    <td><StatusBadge status={session.status} /></td>
                    <td><div className="table-actions"><Link className="btn btn--small" to={`/lecturer/sessions/${session.id}/review`}>Review</Link></div></td>
                  </tr>
                )) : (
                  <tr><td colSpan={6} className="table-empty">No sessions for this course yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "schedule" && (
        <div className="grid grid--2">
          <section className="card">
            <div className="card__head">
              <div><div className="card__title">Weekly schedule</div><div className="card__sub">Course timetable as configured</div></div>
              <Icon name="Schedule" size={18} />
            </div>
            <div className="card__body">
              <div className="schedule-block">
                <div className="schedule-block__time">{data.schedule[0]?.time || course.schedule?.split("·")[1] || "Time not set"}</div>
                <div>
                  <b>{course.schedule?.split("·")[0] || "Schedule not set"}</b>
                  <p>{course.room || "Venue TBC"}</p>
                </div>
              </div>
              <div className="notice" style={{ marginTop: 14 }}>
                <Icon name="Schedule" size={15} />
                <span>Timetable integration is prepared for V2. Sessions currently use the venue selected at start.</span>
              </div>
            </div>
          </section>
          <section className="card">
            <div className="card__head"><div><div className="card__title">Venue</div><div className="card__sub">Registered room for this course</div></div></div>
            <div className="card__body">
              <div className="kv"><span>Room</span><b>{course.room || "Not set"}</b></div>
              <div className="kv"><span>Department</span><b>{course.departmentName || "-"}</b></div>
              <div className="kv"><span>Level</span><b>{course.level}</b></div>
              <div className="kv"><span>Enrolled</span><b>{course.enrolled} students</b></div>
            </div>
          </section>
        </div>
      )}

      {tab === "stats" && (
        <div className="grid grid--wide-left">
          <section className="card">
            <div className="card__head"><div><div className="card__title">Attendance over time</div><div className="card__sub">Percentage present per completed session</div></div></div>
            <div className="card__body">
              <Sparkline data={(course.trend || []).map((point) => ({ label: point.label, value: point.value }))} height={150} />
              <div className="chart-legend" style={{ marginTop: 16 }}>
                {(course.trend || []).map((point) => (
                  <span key={point.label}>{point.label} · <b style={{ color: "var(--ink)" }}>{point.value}%</b></span>
                ))}
              </div>
            </div>
          </section>
          <div className="stack">
            <section className="card">
              <div className="card__body" style={{ display: "flex", gap: 18, alignItems: "center" }}>
                <div className="ring" style={{ "--value": course.rate } as CSSProperties}>
                  <div className="ring__text"><b>{course.rate}%</b><span>Overall</span></div>
                </div>
                <div>
                  <div className="eyebrow">Course attendance</div>
                  <h3 style={{ fontSize: 22, marginTop: 5 }}>{course.accepted} of {course.totalSlots}</h3>
                  <p className="tiny muted" style={{ marginTop: 3 }}>accepted check-ins across all session slots</p>
                </div>
              </div>
            </section>
            <section className="card">
              <div className="card__body">
                <div className="kv"><span>On track</span><b>{students.filter((s) => s.rate >= policy.minAttendance + 6).length}</b></div>
                <div className="kv"><span>Watch</span><b>{students.filter((s) => s.rate >= policy.minAttendance && s.rate < policy.minAttendance + 6).length}</b></div>
                <div className="kv"><span>Below threshold</span><b>{atRisk.length}</b></div>
              </div>
            </section>
          </div>
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a student"
        subtitle={`Enrol an existing ${course.code} student by email or student ID.`}
        footer={
          <>
            <Button onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => (document.getElementById("add-student-form") as HTMLFormElement | null)?.requestSubmit()}>
              Add to roster
            </Button>
          </>
        }
      >
        <form id="add-student-form" className="auth-form" onSubmit={addStudent}>
          <div className="field">
            <label htmlFor="student-query">Student email or ID</label>
            <input
              id="student-query"
              className="input"
              placeholder="student@acadience.edu or 22237205"
              value={studentQuery}
              onChange={(event) => setStudentQuery(event.target.value)}
              required
            />
            <span className="field__hint">The student must already have a verified account at your institution.</span>
          </div>
        </form>
      </Modal>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import roster from a document"
        subtitle="PDF, Word, Excel or CSV · student names with an ID and/or email."
        wide
        footer={
          <>
            <Button onClick={() => setImportOpen(false)}>Close</Button>
            <Button variant="primary" loading={busy} onClick={() => (document.getElementById("import-form") as HTMLFormElement | null)?.requestSubmit()}>
              Import students
            </Button>
          </>
        }
      >
        <form id="import-form" className="auth-form" onSubmit={runImport}>
          <div className="field">
            <label htmlFor="roster-file">Upload roster document</label>
            <input
              id="roster-file"
              className="input"
              type="file"
              accept=".pdf,.docx,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                setRosterFile(file);
                if (file) {
                  setCsv("");
                  push({ title: "Document selected", message: `${file.name} is ready to import.`, tone: "info" });
                }
              }}
            />
            <span className="field__hint">
              Up to 12 MB. The file should list student names with an ID and/or email. Missing accounts are created
              on the course roster so they can be marked present or absent.
            </span>
          </div>
          {rosterFile && (
            <div className="notice">
              <Icon name="Import CSV" size={15} />
              <span>
                <b>{rosterFile.name}</b> · {(rosterFile.size / 1024).toFixed(0)} KB selected.
              </span>
            </div>
          )}
          <div className="field">
            <label htmlFor="csv-text">Or paste CSV rows</label>
            <textarea
              id="csv-text"
              className="textarea"
              placeholder={"student_id,email,name\n22237205,student@acadience.edu,Kwame Boateng"}
              value={csv}
              onChange={(event) => {
                setCsv(event.target.value);
                if (event.target.value) setRosterFile(null);
              }}
            />
          </div>
          <div className="notice notice--plain">
            <Icon name="Students" size={15} />
            <span>
              Imported students without an Acadience account are added as unverified roster records. They appear in
              the session review as present, late or absent based on check-in.
            </span>
          </div>
          {importResult && (
            <div className="notice">
              <Icon name="Verified" size={15} />
              <span>
                <b>{importResult.importedCount} students added to the roster.</b>{" "}
                {importResult.createdAccounts ? `${importResult.createdAccounts} new student records were created. ` : ""}
                {importResult.skippedCount} were skipped as duplicates or incomplete records.
              </span>
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        title="Edit student name"
        subtitle={renameTarget ? `Student ID ${renameTarget.studentId}` : undefined}
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <Button onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={saveRename as any}>Save name</Button>
          </>
        }
      >
        <form className="stack" onSubmit={saveRename}>
          <div className="field">
            <label htmlFor="rename-student-name">Full name</label>
            <input
              id="rename-student-name"
              className="input"
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              placeholder="Student full name"
              required
            />
            <span className="field__hint">Corrects typos from dynamic check-ins across all session sheets and reports.</span>
          </div>
        </form>
      </Modal>
    </div>
  );
}


