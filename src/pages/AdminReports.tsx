import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, PageHeader } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate } from "../lib/utils";

interface CourseReport {
  id: number;
  code: string;
  name: string;
  enrolled: number;
  sessions: number;
  attendanceRate: number;
  flagged: number;
  atRisk: number;
}

interface StudentReport {
  id: number;
  fullName: string;
  studentId: string;
  email?: string;
  courseCode: string;
  courseName: string;
  rate: number;
  status: string;
}

interface ReportData {
  generatedAt: string;
  scope: string;
  overallRate: number;
  sessionsConducted: number;
  studentsTracked: number;
  flaggedRate: number;
  courses: CourseReport[];
  students: StudentReport[];
  sessions: { id: string; date: string; courseCode: string; venueName: string; rate: number; enrolled: number }[];
  trend: { label: string; value: number; sessions: number }[];
  counts: { students: number; lecturers: number; courses: number; enrolments: number };
  threshold: number;
}

export function AdminReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ReportData>("/admin/reports")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  const atRisk = useMemo(() => {
    if (!data) return [];
    const seen = new Set<number>();
    return data.students.filter((student) => {
      if (student.status === "On track" || seen.has(student.id)) return false;
      seen.add(student.id);
      return true;
    });
  }, [data]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["Course", "Name", "Enrolled", "Sessions", "Attendance rate", "Flagged", "At risk"],
      ...data.courses.map((course) => [course.code, course.name, course.enrolled, course.sessions, `${course.attendanceRate}%`, course.flagged, course.atRisk]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `acadience-platform-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Platform" title="Reports" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Preparing platform report" /></div>}
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Platform reporting"
        title="Reports"
        subtitle="Attendance, enrolment and account health across Acadience."
        actions={<Button icon="Export" onClick={exportCsv} disabled={!data.courses.length}>Export CSV</Button>}
      />

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Users tracked</span><span className="stat__icon"><Icon name="Students" size={14} /></span></div><div><div className="stat__value">{data.counts.students + data.counts.lecturers}</div><div className="stat__meta">{data.counts.students} students · {data.counts.lecturers} lecturers</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Overall attendance</span><span className="stat__icon"><Icon name="Analytics" size={14} /></span></div><div><div className="stat__value">{data.overallRate}%</div><div className="stat__meta">Across {data.sessionsConducted} sessions</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Classes</span><span className="stat__icon"><Icon name="Course" size={14} /></span></div><div><div className="stat__value">{data.counts.courses}</div><div className="stat__meta">{data.counts.enrolments} enrolments</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Flagged rate</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{data.flaggedRate}%</div><div className="stat__meta">Needs lecturer review</div></div></div>
      </div>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Course performance</div><div className="card__sub">Attendance rate and risk per class</div></div>
          <Badge tone="neutral" symbol={false}>{data.courses.length} courses</Badge>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Course</th><th>Enrolled</th><th>Sessions</th><th>Attendance</th><th>Flagged</th><th>At risk</th></tr></thead>
            <tbody>
              {data.courses.length ? data.courses.map((course) => (
                <tr key={course.id}>
                  <td><b>{course.code}</b> <span className="muted tiny">{course.name}</span></td>
                  <td>{course.enrolled}</td>
                  <td>{course.sessions}</td>
                  <td><Badge tone={course.attendanceRate >= data.threshold ? "verified" : "rejected"} symbol={false}>{course.attendanceRate}%</Badge></td>
                  <td>{course.flagged}</td>
                  <td>{course.atRisk}</td>
                </tr>
              )) : <tr><td colSpan={6}><Empty compact title="No course data yet" icon="Course">Reports appear after lecturers start sessions.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid--2">
        <section className="card">
          <div className="card__head"><div><div className="card__title">Students needing support</div><div className="card__sub">Below the {data.threshold}% threshold</div></div><Badge tone="neutral" symbol={false}>{atRisk.length}</Badge></div>
          <div className="card__body">
            {atRisk.length ? atRisk.slice(0, 10).map((student) => (
              <div className="audit-row" key={`${student.id}-${student.courseCode}`} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
                <span className="audit-row__icon"><Icon name="Profile" size={15} /></span>
                <div className="audit-row__body"><b>{student.fullName}</b><p>{student.studentId} · {student.courseCode}</p><div className="meta"><span>{student.status}</span></div></div>
                <Badge tone={student.status === "Below threshold" ? "rejected" : "flagged"} symbol={false}>{student.rate}%</Badge>
              </div>
            )) : <Empty compact title="No at-risk students" icon="Verified">Everyone is above the attendance threshold.</Empty>}
          </div>
        </section>

        <section className="card">
          <div className="card__head"><div><div className="card__title">Recent sessions</div><div className="card__sub">Latest attendance activity</div></div><Badge tone="neutral" symbol={false}>{data.sessions.length}</Badge></div>
          <div className="card__body">
            {data.sessions.length ? data.sessions.slice(0, 8).map((session) => (
              <div className="kv" key={session.id}><span><b>{session.courseCode}</b> · {formatDate(session.date)}</span><b>{session.rate}%</b></div>
            )) : <Empty compact title="No sessions yet" icon="Schedule">Session reports will appear here.</Empty>}
          </div>
        </section>
      </div>
    </div>
  );
}
