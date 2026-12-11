import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  StatusBadge,
  useToast,
} from "../components/ui";
import { Icon } from "../components/Icon";
import { TrendChart } from "../components/Charts";
import { downloadBlob, formatDate, formatDateTime, formatTime } from "../lib/utils";

interface StudentRow {
  id: number;
  fullName: string;
  studentId: string;
  email?: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  attended: number;
  sessions: number;
  rate: number;
  status: string;
  flagged?: number;
}

interface ReportData {
  generatedAt: string;
  scope: string;
  overallRate: number;
  sessionsConducted: number;
  studentsTracked: number;
  flaggedRate: number;
  policy: { minAttendance: number };
  courses: {
    id: number;
    code: string;
    name: string;
    enrolled: number;
    sessions: number;
    attendanceRate: number;
    flagged: number;
    atRisk: number;
  }[];
  students: StudentRow[];
  sessions: {
    id: string;
    date: string;
    courseCode: string;
    courseName: string;
    venueName: string;
    enrolled: number;
    present: number;
    late: number;
    flagged: number;
    rejected: number;
    rate: number;
  }[];
  trend: { label: string; value: number; sessions: number }[];
}

function stamp() {
  return new Date().toISOString().slice(0, 10);
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function ReportsPage() {
  const { push } = useToast();
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [exporting, setExporting] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api<ReportData>("/lecturer/reports")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    return data.students.filter((student) => {
      if (courseFilter !== "all" && String(student.courseId) !== courseFilter) return false;
      if (statusFilter === "below" && student.rate >= data.policy.minAttendance) return false;
      if (statusFilter === "watch" && (student.rate < data.policy.minAttendance || student.rate >= data.policy.minAttendance + 6)) return false;
      if (statusFilter === "on-track" && student.rate < data.policy.minAttendance + 6) return false;
      const q = query.toLowerCase().trim();
      return !q || student.fullName.toLowerCase().includes(q) || student.studentId.toLowerCase().includes(q) || student.courseCode.toLowerCase().includes(q);
    });
  }, [data, courseFilter, statusFilter, query]);

  const exportCsv = () => {
    if (!data) return;
    setExporting("csv");
    const lines: (string | number | undefined)[][] = [
      ["Acadience attendance report"],
      ["Generated", data.generatedAt],
      ["Scope", data.scope],
      ["Overall attendance", `${data.overallRate}%`],
      ["Sessions", String(data.sessionsConducted)],
      ["Students", String(data.studentsTracked)],
      ["Flagged rate", `${data.flaggedRate}%`],
      [],
      ["Courses"],
      ["Code", "Course", "Enrolled", "Sessions", "Attendance %", "Flagged", "At risk"],
      ...data.courses.map((course) => [course.code, course.name, course.enrolled, course.sessions, course.attendanceRate, course.flagged, course.atRisk]),
      [],
      ["Students"],
      ["Student", "ID", "Course", "Attended", "Sessions", "Rate %", "Status"],
      ...filteredStudents.map((student) => [student.fullName, student.studentId, student.courseCode, student.attended, student.sessions, student.rate, student.status]),
      [],
      ["Sessions"],
      ["Date", "Course", "Venue", "Enrolled", "Present", "Late", "Flagged", "Rejected", "Rate %"],
      ...data.sessions.map((session) => [session.date, session.courseCode, session.venueName, session.enrolled, session.present, session.late, session.flagged, session.rejected, session.rate]),
    ];
    const csv = lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `acadience-report-${stamp()}.csv`);
    push({ title: "CSV exported", message: "Your report has been downloaded.", tone: "success" });
    setExporting(null);
  };

  const exportExcel = async () => {
    if (!data) return;
    setExporting("excel");
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      const summary = XLSX.utils.aoa_to_sheet([
        ["Acadience attendance report"],
        ["Generated", formatDateTime(data.generatedAt)],
        ["Scope", data.scope],
        ["Overall attendance", data.overallRate / 100],
        ["Sessions conducted", data.sessionsConducted],
        ["Students tracked", data.studentsTracked],
        ["Flagged rate", data.flaggedRate / 100],
      ]);
      summary["!cols"] = [{ wch: 24 }, { wch: 34 }];
      XLSX.utils.book_append_sheet(workbook, summary, "Summary");
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(data.courses.map((course) => ({
          Code: course.code,
          Course: course.name,
          Enrolled: course.enrolled,
          Sessions: course.sessions,
          "Attendance %": course.attendanceRate,
          Flagged: course.flagged,
          "At risk": course.atRisk,
        }))),
        "Courses",
      );
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(filteredStudents.map((student) => ({
          Student: student.fullName,
          "Student ID": student.studentId,
          Course: student.courseCode,
          Attended: student.attended,
          Sessions: student.sessions,
          "Attendance %": student.rate,
          Status: student.status,
        }))),
        "Students",
      );
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(data.sessions.map((session) => ({
          Date: formatDate(session.date),
          Time: formatTime(session.date),
          Course: session.courseCode,
          Venue: session.venueName,
          Enrolled: session.enrolled,
          Present: session.present,
          Late: session.late,
          Flagged: session.flagged,
          Rejected: session.rejected,
          "Attendance %": session.rate,
        }))),
        "Sessions",
      );
      XLSX.writeFile(workbook, `acadience-report-${stamp()}.xlsx`);
      push({ title: "Excel exported", message: "Four worksheets are in the workbook.", tone: "success" });
    } catch (err) {
      push({ title: "Export failed", message: (err as Error).message, tone: "error" });
    } finally {
      setExporting(null);
    }
  };

  const exportPdf = async () => {
    if (!data) return;
    setExporting("pdf");
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const width = doc.internal.pageSize.getWidth();
      doc.setFillColor(58, 61, 64);
      doc.rect(0, 0, width, 92, "F");
      doc.setFillColor(255, 107, 26);
      doc.rect(0, 0, 7, 92, "F");
      doc.setTextColor(255, 107, 26);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(20);
      doc.text("ACADIENCE", 38, 38);
      doc.setTextColor(244, 244, 242);
      doc.setFontSize(15);
      doc.text("Attendance report", 38, 61);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(201, 204, 209);
      doc.text(`Generated ${formatDateTime(data.generatedAt)}  ·  ${data.scope} scope  ·  ${data.sessionsConducted} sessions  ·  ${data.studentsTracked} students`, 38, 78);
      doc.setTextColor(42, 44, 47);
      doc.setFontSize(9);
      doc.text(`Overall attendance: ${data.overallRate}%`, 38, 122);
      doc.text(`Flagged rate: ${data.flaggedRate}%`, 220, 122);
      doc.text(`Minimum requirement: ${data.policy.minAttendance}%`, 360, 122);

      autoTable(doc, {
        startY: 138,
        head: [["Course", "Students", "Sessions", "Attendance", "Flagged", "At risk"]],
        body: data.courses.map((course) => [course.code, course.enrolled, course.sessions, `${course.attendanceRate}%`, course.flagged, course.atRisk]),
        theme: "grid",
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5, textColor: [42, 44, 47], lineColor: [163, 166, 170] },
        headStyles: { fillColor: [255, 107, 26], textColor: [42, 44, 47], fontStyle: "bold", fontSize: 8 },
        alternateRowStyles: { fillColor: [244, 244, 242] },
        margin: { left: 38, right: 38 },
      });

      doc.addPage("a4", "landscape");
      doc.setTextColor(42, 44, 47);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text("Student attendance", 38, 42);
      autoTable(doc, {
        startY: 55,
        head: [["Student", "ID", "Course", "Attended", "Sessions", "Rate", "Status"]],
        body: filteredStudents.map((student) => [student.fullName, student.studentId, student.courseCode, student.attended, student.sessions, `${student.rate}%`, student.status]),
        theme: "grid",
        styles: { font: "helvetica", fontSize: 8, cellPadding: 4, textColor: [42, 44, 47], lineColor: [163, 166, 170] },
        headStyles: { fillColor: [255, 107, 26], textColor: [42, 44, 47], fontStyle: "bold", fontSize: 7.5 },
        alternateRowStyles: { fillColor: [244, 244, 242] },
        margin: { left: 38, right: 38 },
      });

      doc.addPage("a4", "landscape");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text("Session log", 38, 42);
      autoTable(doc, {
        startY: 55,
        head: [["Date", "Course", "Venue", "Enrolled", "Present", "Late", "Flagged", "Rejected", "Rate"]],
        body: data.sessions.map((session) => [formatDate(session.date), session.courseCode, session.venueName, session.enrolled, session.present, session.late, session.flagged, session.rejected, `${session.rate}%`]),
        theme: "grid",
        styles: { font: "helvetica", fontSize: 7.5, cellPadding: 4, textColor: [42, 44, 47], lineColor: [163, 166, 170] },
        headStyles: { fillColor: [255, 107, 26], textColor: [42, 44, 47], fontStyle: "bold", fontSize: 7 },
        alternateRowStyles: { fillColor: [244, 244, 242] },
        margin: { left: 38, right: 38 },
      });
      doc.setFontSize(7.5);
      doc.setTextColor(120, 123, 127);
      doc.text("Acadience · Attendance, intelligently verified. Dynamic QR + GPS geofencing.", 38, doc.internal.pageSize.getHeight() - 22);
      doc.save(`acadience-report-${stamp()}.pdf`);
      push({ title: "PDF exported", message: "The report is ready to share.", tone: "success" });
    } catch (err) {
      push({ title: "PDF export failed", message: (err as Error).message, tone: "error" });
    } finally {
      setExporting(null);
    }
  };

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Analytics" title="Reports" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Preparing attendance report" /></div>}
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Attendance intelligence"
        title="Reports"
        subtitle="Course and student attendance, verification outcomes and exportable institutional records."
        actions={
          <>
            <Button icon="Export" loading={exporting === "csv"} onClick={exportCsv}>CSV</Button>
            <Button icon="Export" loading={exporting === "excel"} onClick={exportExcel}>Excel</Button>
            <Button variant="primary" icon="Report" loading={exporting === "pdf"} onClick={exportPdf}>Export PDF</Button>
          </>
        }
      />

      <section className="report-cover">
        <div className="report-cover__text">
          <div className="eyebrow" style={{ color: "var(--muted)" }}>Acadience · verified attendance record</div>
          <h2>Attendance report</h2>
          <p>
            Generated {formatDateTime(data.generatedAt)} · {data.sessionsConducted} sessions · {data.studentsTracked} students tracked · threshold {data.policy.minAttendance}%
          </p>
        </div>
        <div className="report-cover__actions">
          <div className="info-chip" style={{ background: "rgba(58,61,64,.55)" }}><Icon name="Verified" size={13} /> Verified data only</div>
          <div className="info-chip" style={{ background: "rgba(58,61,64,.55)" }}><Icon name="Integrity" size={13} /> Audit-backed</div>
        </div>
      </section>

      <div className="report-grid">
        <div className="report-stat"><span>Overall attendance</span><b>{data.overallRate}%</b></div>
        <div className="report-stat"><span>Sessions conducted</span><b>{data.sessionsConducted}</b></div>
        <div className="report-stat"><span>Students tracked</span><b>{data.studentsTracked}</b></div>
        <div className="report-stat"><span>Flagged rate</span><b>{data.flaggedRate}%</b></div>
      </div>

      <div className="grid grid--wide-left">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Attendance trend</div><div className="card__sub">Weekly attendance across all completed sessions</div></div>
            <Badge tone="quiet" symbol={false}>8 weeks</Badge>
          </div>
          <div className="card__body">
            <TrendChart data={data.trend} />
          </div>
        </section>
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Course breakdown</div><div className="card__sub">Average attendance by course</div></div>
            <LinkText href="/lecturer/courses">Courses</LinkText>
          </div>
          <div className="card__body">
            {data.courses.length ? data.courses.map((course) => (
              <div className="course-report-row" key={course.id}>
                <span className="course-report-row__code">{course.code}</span>
                <span className="course-report-row__name">{course.name}</span>
                <span className="course-report-row__bar"><ProgressBar value={course.attendanceRate} /></span>
                <span className="course-report-row__pct">{course.attendanceRate}%</span>
              </div>
            )) : <Empty compact title="No courses" />}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Student performance</div><div className="card__sub">Every enrolment, ranked against the institutional threshold</div></div>
          <div className="inline" style={{ flexWrap: "wrap" }}>
            <select className="select" style={{ minHeight: 35, width: 160, fontSize: 11 }} value={courseFilter} onChange={(event) => setCourseFilter(event.target.value)}>
              <option value="all">All courses</option>
              {data.courses.map((course) => <option key={course.id} value={course.id}>{course.code}</option>)}
            </select>
            <select className="select" style={{ minHeight: 35, width: 155, fontSize: 11 }} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option>
              <option value="on-track">On track</option>
              <option value="watch">Watch</option>
              <option value="below">Below threshold</option>
            </select>
            <div className="search-box" style={{ minWidth: 190 }}>
              <Icon name="Search" size={14} />
              <input className="input" placeholder="Search student…" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Student</th><th>Course</th><th>Attended</th><th>Attendance</th><th>Status</th></tr></thead>
            <tbody>
              {filteredStudents.length ? filteredStudents.slice(0, 120).map((student) => (
                <tr key={`${student.id}-${student.courseId}`}>
                  <td><div className="cell-person"><Avatar name={student.fullName} size="sm" color="#CBCBD7" /><div><b>{student.fullName}</b><span>{student.studentId}</span></div></div></td>
                  <td className="mono">{student.courseCode}</td>
                  <td>{student.attended}/{student.sessions}</td>
                  <td style={{ minWidth: 150 }}><div className="progress-row"><ProgressBar value={student.rate} quiet={student.rate < data.policy.minAttendance} /><b>{student.rate}%</b></div></td>
                  <td><StatusBadge status={student.status === "Below threshold" ? "at-risk" : student.status === "Watch" ? "watch" : "on-track"} label={student.status} /></td>
                </tr>
              )) : <tr><td colSpan={5} className="table-empty">No students match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        {filteredStudents.length > 120 && <div className="card__foot"><span className="tiny muted">Showing 120 of {filteredStudents.length}. Export for the full list.</span></div>}
      </section>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Session log</div><div className="card__sub">Completed sessions and their verification counts</div></div>
          <Badge tone="neutral" symbol={false}>{data.sessions.length} sessions</Badge>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Course</th><th>Venue</th><th>Present</th><th>Late</th><th>Flagged</th><th>Rejected</th><th>Attendance</th></tr></thead>
            <tbody>
              {data.sessions.length ? data.sessions.slice(0, 25).map((session) => (
                <tr key={session.id}>
                  <td><div style={{ fontWeight: 650 }}>{formatDate(session.date)}</div><div className="tiny dim">{formatTime(session.date)}</div></td>
                  <td className="mono">{session.courseCode}</td>
                  <td className="muted">{session.venueName}</td>
                  <td>{session.present}</td>
                  <td>{session.late}</td>
                  <td><Badge tone={session.flagged ? "flagged" : "neutral"}>{session.flagged}</Badge></td>
                  <td><Badge tone={session.rejected ? "rejected" : "neutral"}>{session.rejected}</Badge></td>
                  <td><b>{session.rate}%</b> <span className="tiny dim">({session.enrolled} enrolled)</span></td>
                </tr>
              )) : <tr><td colSpan={8} className="table-empty">No completed sessions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function LinkText({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="btn btn--small btn--ghost">
      {children} <Icon name="Course" size={13} />
    </a>
  );
}


