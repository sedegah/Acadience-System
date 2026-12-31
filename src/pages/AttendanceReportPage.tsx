import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { Button, LoadingBlock } from "../components/ui";
import { Icon } from "../components/Icon";
import { downloadAttendancePdf } from "../lib/attendancePdf";

interface ReportData {
  session: {
    courseCode: string;
    courseName: string;
    startsAt: string;
    endsAt: string;
    endedAt?: string | null;
    venueName?: string;
    lecturerName?: string;
    present?: number;
    late?: number;
    flagged?: number;
    absent?: number;
    enrolled?: number;
    attendanceRate?: number;
  };
  course: { code: string; name: string };
  records: { id: number; studentName: string; studentNumber: string; status: string; checkedInAt?: string | null }[];
  absentees: { fullName: string; studentId?: string }[];
}

function dateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function AttendanceReportPage() {
  const [params] = useSearchParams();
  const sessionId = params.get("session") || "";
  const token = params.get("token") || "";
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!sessionId || !token) {
      setError("This attendance report link is incomplete.");
      return;
    }
    api<ReportData>(`/reports/session/${encodeURIComponent(sessionId)}/attendance.json?token=${encodeURIComponent(token)}`)
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, [sessionId, token]);

  const download = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      await downloadAttendancePdf(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  if (error) {
    return (
      <div className="attendance-report-page">
        <div className="attendance-report-error">
          <Icon name="Rejected" size={24} />
          <h1>Report unavailable</h1>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="attendance-report-page">
        <div className="attendance-report-loading"><LoadingBlock label="Preparing attendance report" /></div>
      </div>
    );
  }

  const seenStudentIds = new Set(
    data.records.map((r) => String(r.studentNumber || "").trim().toLowerCase()).filter(Boolean),
  );
  const seenNames = new Set(
    data.records.map((r) => String(r.studentName || "").trim().toLowerCase()).filter(Boolean),
  );
  const uniqueAbsentees = data.absentees.filter((student) => {
    const idKey = String(student.studentId || "").trim().toLowerCase();
    const nameKey = String(student.fullName || "").trim().toLowerCase();
    if (idKey && seenStudentIds.has(idKey)) return false;
    if (!idKey && nameKey && seenNames.has(nameKey)) return false;
    return true;
  });

  const rows = [
    ...data.records.map((record) => ({
      name: record.studentName,
      id: record.studentNumber,
      status: record.status,
      checkedInAt: record.checkedInAt,
    })),
    ...uniqueAbsentees.map((student) => ({
      name: student.fullName,
      id: student.studentId || "",
      status: "absent",
      checkedInAt: null,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="attendance-report-page">
      <div className="attendance-report-toolbar">
        <div>
          <div className="eyebrow">Acadience attendance report</div>
          <h1>{data.course.code} · {data.course.name}</h1>
          <p>{dateTime(data.session.startsAt)} · {data.session.venueName || "Lecturer location"}</p>
        </div>
        <Button variant="primary" icon="Export" loading={downloading} onClick={download}>Download PDF</Button>
      </div>

      <article className="attendance-report-sheet">
        <header className="attendance-report-head">
          <div className="attendance-report-head__top">
            <div className="attendance-report-brand">
              <img src="/brand/acadience-mark-white.png" alt="" />
              <div><b>Acadience</b><span>Attendance, intelligently verified.</span></div>
            </div>
            <div className="attendance-report-head__meta">
              <span>ATTENDANCE</span>
              <b>{data.session.startsAt ? new Date(data.session.startsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "-"}</b>
            </div>
          </div>
          <div className="attendance-report-title">
            <h2>Attendance report</h2>
            <p>{data.course.code} · {data.course.name}</p>
          </div>
        </header>

        <div className="attendance-report-meta">
          <div><span>DATE</span><b>{dateTime(data.session.startsAt).split(",")[0]}</b></div>
          <div><span>STARTED</span><b>{data.session.startsAt ? new Date(data.session.startsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "-"} UTC</b></div>
          <div><span>ENDED</span><b>{data.session.endedAt || data.session.endsAt ? new Date(data.session.endedAt || data.session.endsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "-"} UTC</b></div>
          <div><span>LECTURER</span><b>{data.session.lecturerName || "Lecturer"}</b></div>
          <div><span>LOCATION</span><b>{data.session.venueName || "Lecturer location"}</b></div>
        </div>

        <div className="attendance-report-stats">
          {[
            ["Present", data.session.present || 0, "green"],
            ["Late", data.session.late || 0, "amber"],
            ["Flagged", data.session.flagged || 0, "blue"],
            ["Absent", data.session.absent ?? data.absentees.length, "red"],
            ["Attendance", `${data.session.attendanceRate || 0}%`, "navy"],
          ].map(([label, value, tone]) => (
            <div className={`attendance-report-stat is-${tone}`} key={String(label)}>
              <span>{label}</span><b>{value}</b>
            </div>
          ))}
        </div>

        <div className="attendance-report-table-wrap">
          <table className="attendance-report-table">
            <thead><tr><th>Student</th><th>Student ID</th><th>Status</th><th>Check-in</th></tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.id}-${index}`}>
                  <td><b>{row.name}</b></td>
                  <td>{row.id || "-"}</td>
                  <td><span className={`attendance-report-status is-${row.status}`}>{row.status}</span></td>
                  <td>{row.checkedInAt ? new Date(row.checkedInAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "-"}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={4}>No attendance records for this session.</td></tr>}
            </tbody>
          </table>
        </div>

        <footer className="attendance-report-foot">
          <span>Acadience · Attendance, intelligently verified.</span>
          <span>{data.session.enrolled || rows.length} students · {data.session.attendanceRate || 0}% attendance</span>
        </footer>
      </article>
    </div>
  );
}
