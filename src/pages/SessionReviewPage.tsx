import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { AttendanceRecord, Session } from "../types";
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
import { GeofenceMap } from "../components/GeofenceMap";
import { formatDate, formatTime } from "../lib/utils";

interface DetailData {
  session: Session;
  records: AttendanceRecord[];
  notCheckedIn: { id: number; fullName: string; studentId: string; email: string; avatarColor: string }[];
  policy: { minAttendance: number; minGpsAccuracyM: number; deviceBinding: boolean };
}

type Tab = "attempts" | "waiting";

export function SessionReviewPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { push } = useToast();
  const [data, setData] = useState<DetailData | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("attempts");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [finaliseOpen, setFinaliseOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"approve" | "absent" | "flag" | null>(null);

  const load = async (keepSelection = true) => {
    try {
      const next = await api<DetailData>(`/lecturer/sessions/${sessionId}`);
      setData(next);
      setSelectedId((current) => {
        if (keepSelection && current && next.records.some((record) => record.id === current)) return current;
        return (
          next.records.find((record) => record.status === "flagged")?.id ||
          next.records.find((record) => record.status === "rejected")?.id ||
          next.records[0]?.id ||
          null
        );
      });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const selected = useMemo(
    () => data?.records.find((record) => record.id === selectedId) || null,
    [data, selectedId],
  );

  const act = async () => {
    if (!selected || !pendingAction || !data) return;
    const action = pendingAction;
    const targetRecord = selected;
    const previousData = data;
    const optimisticStatus: AttendanceRecord["status"] =
      action === "approve" ? "present" : action === "flag" ? "flagged" : "absent";
    const optimisticVerification: AttendanceRecord["verification"] =
      action === "approve" ? "verified" : action === "flag" ? "flagged" : "rejected";

    // Optimistic UI update: reflect immediately (0ms) and rollback cleanly if the server rejects.
    setData((current) =>
      current
        ? {
            ...current,
            records: current.records.map((rec) =>
              rec.id === targetRecord.id
                ? { ...rec, status: optimisticStatus, verification: optimisticVerification }
                : rec,
            ),
          }
        : current,
    );
    setReviewOpen(false);
    setPendingAction(null);
    setBusy(true);
    try {
      await api(`/lecturer/sessions/${sessionId}/records/${targetRecord.id}/review`, {
        method: "POST",
        body: { action },
      });
      push({
        title:
          action === "approve"
            ? "Attendance approved"
            : action === "flag"
              ? "Record flagged for review"
              : "Student marked absent",
        message:
          action === "approve"
            ? `${targetRecord.studentName} now has a verified record.`
            : `${targetRecord.studentName} has been updated.`,
        tone: action === "approve" ? "success" : "info",
      });
      await load();
    } catch (err) {
      setData(previousData);
      push({ title: "Could not update record", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const finalise = async () => {
    setBusy(true);
    try {
      const result = await api<{ absencesAdded: number; session: Session }>(
        `/lecturer/sessions/${sessionId}/finalize`,
        { method: "POST" },
      );
      push({
        title: "Attendance finalised",
        message: `${result.absencesAdded} absence${result.absencesAdded === 1 ? "" : "s"} added. Reports are ready.`,
        tone: "success",
      });
      setFinaliseOpen(false);
      await load(false);
    } catch (err) {
      push({ title: "Could not finalise", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Session" title="Session review" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading attendance review" /></div>}
      </div>
    );
  }

  const { session, records, notCheckedIn } = data;
  const checks = selected ? buildChecks(selected, session, data.policy) : [];
  const type = selected?.status === "rejected" ? "outside" : selected?.status === "flagged" ? "weak" : "inside";

  return (
    <div className="page">
      <div className="inline" style={{ gap: 8 }}>
        <Link to="/lecturer/sessions" className="btn btn--ghost btn--small"><Icon name="Schedule" size={14} /> Sessions</Link>
        <span className="dim">/</span>
        <span className="tiny muted">{session.courseCode} · review</span>
      </div>
      <PageHeader
        eyebrow={`${session.courseCode} · ${session.venueName}`}
        title="Session review"
        subtitle={`${formatDate(session.startsAt, { weekday: "long", day: "2-digit", month: "long", year: "numeric" })} · ${formatTime(session.startsAt)}–${formatTime(session.endsAt)} · ${session.enrolled} enrolled`}
        actions={
          <>
            <Button icon="Report" onClick={() => navigate("/lecturer/reports")}>Reports</Button>
            <Button variant="primary" icon="Verified" onClick={() => setFinaliseOpen(true)}>
              Finalise attendance
            </Button>
          </>
        }
      />

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Present</span><span className="stat__icon"><Icon name="Verified" size={14} /></span></div><div><div className="stat__value">{session.present}</div><div className="stat__meta">{session.attendanceRate}% accepted</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Late</span><span className="stat__icon"><Icon name="Late" size={14} /></span></div><div><div className="stat__value">{session.late}</div><div className="stat__meta">after {session.lateAfterMin} min</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Flagged</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{session.flagged}</div><div className="stat__meta">GPS or device review</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Rejected / absent</span><span className="stat__icon"><Icon name="Rejected" size={14} /></span></div><div><div className="stat__value">{session.rejected + session.absent}</div><div className="stat__meta">{notCheckedIn.length} not checked in</div></div></div>
      </div>

      <div className="inline--between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="tabs">
          <button className={tab === "attempts" ? "is-active" : ""} onClick={() => setTab("attempts")}>Check-in attempts ({records.length})</button>
          <button className={tab === "waiting" ? "is-active" : ""} onClick={() => setTab("waiting")}>Not checked in ({notCheckedIn.length})</button>
        </div>
        <div className="inline tiny muted" style={{ gap: 7 }}>
          <Icon name="Integrity" size={14} />
          Review flag before finalising. Approved check-ins are marked verified.
        </div>
      </div>

      <div className="review-layout">
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">{tab === "attempts" ? "Verification records" : "Students without an accepted record"}</div>
              <div className="card__sub">{tab === "attempts" ? "Select a student to inspect the full integrity check" : "These students will be marked absent when you finalise attendance"}</div>
            </div>
            <Badge tone={session.flagged ? "flagged" : "neutral"} symbol={false}>{session.flagged} flagged</Badge>
          </div>
          <div className="table-wrap">
            {tab === "attempts" ? (
              <table className="data-table">
                <thead><tr><th>Student</th><th>Time</th><th>Distance</th><th>GPS</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {records.length ? records.map((record) => (
                    <tr key={record.id} className={record.id === selectedId ? "is-selected" : ""} onClick={() => setSelectedId(record.id)} style={{ cursor: "pointer" }}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={record.studentName} color={record.avatarColor} size="sm" />
                          <div><b>{record.studentName}</b><span>{record.studentNumber}</span></div>
                        </div>
                      </td>
                      <td>{record.checkedInAt ? formatTime(record.checkedInAt) : "-"}</td>
                      <td className="num">{record.distanceM != null ? `${record.distanceM} m` : "-"}</td>
                      <td className="num">{record.accuracyM != null ? `±${record.accuracyM} m` : "-"}</td>
                      <td><StatusBadge status={record.status} /></td>
                      <td><div className="table-actions"><button className="btn btn--small" onClick={(event) => { event.stopPropagation(); setSelectedId(record.id); }}>Inspect</button></div></td>
                    </tr>
                  )) : <tr><td colSpan={6} className="table-empty">No check-in attempts have been recorded.</td></tr>}
                </tbody>
              </table>
            ) : (
              <table className="data-table">
                <thead><tr><th>Student</th><th>Student ID</th><th>Email</th><th>Outcome on finalise</th></tr></thead>
                <tbody>
                  {notCheckedIn.length ? notCheckedIn.map((student) => (
                    <tr key={student.id}>
                      <td><div className="cell-person"><Avatar name={student.fullName} color={student.avatarColor} size="sm" /><div><b>{student.fullName}</b><span>No accepted record</span></div></div></td>
                      <td className="mono">{student.studentId}</td>
                      <td className="muted">{student.email}</td>
                      <td><Badge tone="rejected">Absent</Badge></td>
                    </tr>
                  )) : <tr><td colSpan={4} className="table-empty">Every enrolled student has an accepted record or has been marked absent.</td></tr>}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <aside className="card">
          {selected ? (
            <>
              <div className="card__head">
                <div>
                  <div className="card__title">Integrity check · {selected.studentName.split(" ")[0]}</div>
                  <div className="card__sub">{selected.studentNumber} · {selected.status === "absent" ? "marked absent" : formatTime(selected.checkedInAt)}</div>
                </div>
                <StatusBadge status={selected.status} />
              </div>
              <div className="card__body integrity-panel">
                <div className="integrity-map">
                  <GeofenceMap
                    venueName={session.venueName}
                    building={session.venueBuilding}
                    radiusM={session.radiusM}
                    distanceM={selected.distanceM}
                    mode={type}
                    studentName={selected.studentName}
                    showMeta={false}
                  />
                </div>
                <div className="integrity-score">
                  <div className="integrity-score__value">{selected.integrityScore}</div>
                  <div className="integrity-score__body">
                    <b>Integrity score</b>
                    <span>Code, enrolment, location, accuracy and device combined.</span>
                  </div>
                  <Badge tone={selected.status === "rejected" || selected.status === "absent" ? "rejected" : selected.status === "flagged" ? "flagged" : "verified"} symbol={false}>
                    {selected.status}
                  </Badge>
                </div>
                {selected.reason && <div className="notice notice--error"><Icon name="Flagged" size={15} /><span>{selected.reason}</span></div>}
                <div className="checks">
                  {checks.map((check) => (
                    <div className="check-row" key={check.label}>
                      <span className={`check-row__mark ${check.tone}`}>
                        <Icon name={check.tone === "is-valid" ? "Verified" : check.tone === "is-warning" ? "Flagged" : "Rejected"} size={12} />
                      </span>
                      <span className="check-row__body"><b>{check.label}</b><span>{check.detail}</span></span>
                    </div>
                  ))}
                </div>
                <div className="review-actions">
                  <Button
                    variant="primary"
                    disabled={selected.status === "present" || selected.status === "late"}
                    onClick={() => { setPendingAction("approve"); setReviewOpen(true); }}
                  >
                    Approve
                  </Button>
                  <Button
                    onClick={() => { setPendingAction("absent"); setReviewOpen(true); }}
                    disabled={selected.status === "absent"}
                  >
                    Mark absent
                  </Button>
                </div>
                {(selected.reviewedAt || selected.reviewNote) && (
                  <div className="select-hint">
                    Reviewed by {selected.reviewerName || "lecturer"} · {selected.reviewNote || "No note"}
                  </div>
                )}
              </div>
            </>
          ) : (
            <Empty icon="Integrity" title="Select a record">
              Choose a row to see the QR, geofence, GPS and device checks for that attempt.
            </Empty>
          )}
        </aside>
      </div>

      <Modal
        open={finaliseOpen}
        onClose={() => setFinaliseOpen(false)}
        title="Finalise this attendance session?"
        subtitle="Only students without an accepted record will become absent."
        footer={
          <>
            <Button onClick={() => setFinaliseOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={finalise}>Finalise attendance</Button>
          </>
        }
      >
        <div className="stack">
          <div className="kv"><span>Accepted records</span><b>{session.accepted}</b></div>
          <div className="kv"><span>Not checked in</span><b>{notCheckedIn.length}</b></div>
          <div className="kv"><span>Flagged records</span><b>{session.flagged}</b></div>
          <div className="notice">
            <Icon name="Alerts" size={15} />
            <span>Flagged records already count as accepted. Review them before finalising so an uncertain GPS reading is never silently turned into an absence.</span>
          </div>
        </div>
      </Modal>

      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={pendingAction === "approve" ? "Approve this check-in?" : "Mark this student absent?"}
        subtitle={selected ? `${selected.studentName} · ${session.courseCode}` : undefined}
        footer={
          <>
            <Button onClick={() => setReviewOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={act}>
              {pendingAction === "approve" ? "Approve attendance" : "Mark absent"}
            </Button>
          </>
        }
      >
        <div className="stack">
          {pendingAction === "approve" ? (
            <div className="notice">
              <Icon name="Verified" size={15} />
              <span>The record will be marked verified and will count toward this student’s attendance. This action is recorded in the audit log.</span>
            </div>
          ) : (
            <div className="notice notice--error">
              <Icon name="Alerts" size={15} />
              <span>The student will be marked absent. Only do this after reviewing the evidence and any explanation.</span>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

function buildChecks(
  record: AttendanceRecord,
  session: Session,
  policy: { minGpsAccuracyM: number; deviceBinding: boolean },
) {
  const inside = record.distanceM != null && record.distanceM <= session.radiusM;
  const accuracyOk = record.accuracyM != null && record.accuracyM <= policy.minGpsAccuracyM;
  const accuracyRejected = record.accuracyM == null || record.accuracyM > 100;
  const deviceIssue = Boolean(record.reason && /device/i.test(record.reason));
  return [
    {
      label: "QR code",
      detail: "Rotating · verified automatically",
      tone: "is-valid",
    },
    {
      label: "Enrolment",
      detail: "Student is enrolled in this course",
      tone: "is-valid",
    },
    {
      label: "Inside geofence",
      detail: record.distanceM != null ? `${record.distanceM} m from centre · limit ${session.radiusM} m` : "Location unavailable",
      tone: inside ? "is-valid" : "is-failed",
    },
    {
      label: "GPS accuracy",
      detail: record.accuracyM != null ? `±${record.accuracyM} m · policy ±${policy.minGpsAccuracyM} m` : "Not recorded",
      tone: accuracyRejected ? "is-failed" : accuracyOk ? "is-valid" : "is-warning",
    },
    {
      label: "Duplicate check",
      detail: "One accepted attendance record per session",
      tone: "is-valid",
    },
    {
      label: "Device check",
      detail: record.deviceLabel || "No device recorded",
      tone: policy.deviceBinding && deviceIssue ? "is-warning" : "is-valid",
    },
  ] as { label: string; detail: string; tone: "is-valid" | "is-warning" | "is-failed" }[];
}
