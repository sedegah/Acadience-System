import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { AttendanceRecord, Session } from "../types";
import { Badge, Button, LoadingBlock, Modal, PageHeader, StatusBadge, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatTime, timeAgo } from "../lib/utils";
import { getDeviceInfo } from "../lib/device";

interface DetailData {
  session: Session;
  records: AttendanceRecord[];
  notCheckedIn: { id: number; fullName: string; studentId: string }[];
  policy: { minAttendance: number; minGpsAccuracyM: number; deviceBinding: boolean };
}

interface QrPayload {
  token: string;
  checkinUrl?: string;
  image: string;
  expiresAt: string;
  refreshSeconds: number;
}

export function LiveSessionPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { push } = useToast();
  const [data, setData] = useState<DetailData | null>(null);
  const [qr, setQr] = useState<QrPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [statusBusy, setStatusBusy] = useState(false);
  const [batchApproving, setBatchApproving] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const fetchingQr = useRef(false);
  const qrRetryAfter = useRef(0);
  const lastFeedId = useRef<number | null>(null);
  const qrCardRef = useRef<HTMLElement | null>(null);
  const [qrFullscreen, setQrFullscreen] = useState(false);

  const loadDetail = useCallback(
    async (quiet = false) => {
      try {
        const next = await api<DetailData>(`/lecturer/sessions/${sessionId}`);
        setData(next);
        const latest = next.records[0];
        if (latest && lastFeedId.current && latest.id !== lastFeedId.current && !quiet) {
          const isNew = latest.id > lastFeedId.current;
          if (isNew) {
            push({
              title:
                latest.status === "rejected"
                  ? "Check-in rejected"
                  : latest.status === "flagged"
                    ? "Check-in flagged"
                    : "Student checked in",
              message: `${latest.studentName} · ${
                latest.status === "rejected"
                  ? latest.reason || "outside the geofence"
                  : latest.status === "flagged"
                    ? "GPS needs review"
                    : "verified"
              }`,
              tone: latest.status === "rejected" ? "error" : latest.status === "flagged" ? "info" : "success",
            });
          }
        }
        if (latest) lastFeedId.current = Math.max(lastFeedId.current || 0, latest.id);
      } catch (err) {
        if (!quiet) setError((err as Error).message);
      }
    },
    [sessionId, push],
  );

  const loadQr = useCallback(async () => {
    if (fetchingQr.current || Date.now() < qrRetryAfter.current) return;
    fetchingQr.current = true;
    try {
      const next = await api<QrPayload>(`/lecturer/sessions/${sessionId}/qr`);
      qrRetryAfter.current = 0;
      setQr(next);
      setSecondsLeft(Math.max(0, Math.ceil((new Date(next.expiresAt).getTime() - Date.now()) / 1000)));
    } catch (err) {
      qrRetryAfter.current = Date.now() + 5000;
      const message = (err as Error).message;
      if (!/not active|ended/i.test(message)) setError(message);
    } finally {
      fetchingQr.current = false;
    }
  }, [sessionId]);

  useEffect(() => {
    loadDetail(true).then(() => loadQr());
  }, [loadDetail, loadQr]);

  useEffect(() => {
    const source = new EventSource(
      `/api/lecturer/sessions/${sessionId}/stream?deviceId=${encodeURIComponent(getDeviceInfo().deviceId)}`,
    );
    let fallbackTimer: number | null = null;
    const stopFallback = () => {
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };
    const startFallback = () => {
      if (fallbackTimer !== null) return;
      fallbackTimer = window.setInterval(() => {
        if (!document.hidden) loadDetail(true);
      }, 8000);
    };
    const refresh = () => loadDetail();
    source.onopen = stopFallback;
    source.onerror = startFallback;
    source.addEventListener("connected", stopFallback);
    source.addEventListener("attendance.checked_in", refresh);
    source.addEventListener("attendance.rejected", refresh);
    source.addEventListener("attendance.reviewed", refresh);
    source.addEventListener("session.status", refresh);
    source.addEventListener("session.finalised", refresh);
    return () => {
      stopFallback();
      source.close();
    };
  }, [sessionId, loadDetail]);

  useEffect(() => {
    if (!data || data.session.status === "ended") return;
    const timer = window.setInterval(() => {
      if (data.session.status !== "active") return;
      if (qr) {
        const left = Math.max(0, Math.ceil((new Date(qr.expiresAt).getTime() - Date.now()) / 1000));
        setSecondsLeft(left);
        if (left <= 0) loadQr();
      } else {
        loadQr();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [data, qr, loadQr]);

  const setStatus = async (action: "pause" | "resume" | "end") => {
    setStatusBusy(true);
    try {
      const result = await api<{ session: Session }>(`/lecturer/sessions/${sessionId}/status`, {
        method: "POST",
        body: { action },
      });
      if (action === "end") {
        setEndOpen(false);
        push({ title: "Session ended", message: "Review the final attendance before finalising.", tone: "info" });
        navigate(`/lecturer/sessions/${sessionId}/review`);
        return;
      }
      setData((current) => (current ? { ...current, session: result.session } : current));
      if (action === "resume") {
        qrRetryAfter.current = 0;
        loadQr();
      } else {
        setQr(null);
      }
      push({ title: action === "pause" ? "Session paused" : "Session resumed", message: action === "pause" ? "Check-in is temporarily closed." : "Students can check in again.", tone: "info" });
      loadDetail(true);
    } catch (err) {
      push({ title: "Could not update session", message: (err as Error).message, tone: "error" });
    } finally {
      setStatusBusy(false);
    }
  };

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      push({ title: "Copied", message, tone: "success" });
    } catch {
      push({ title: "Copy failed", message: "Select the code and copy it manually.", tone: "error" });
    }
  };

  const approveAllIndoorGps = async () => {
    setBatchApproving(true);
    try {
      const result = await api<{ approvedCount: number; session: Session }>(
        `/lecturer/sessions/${sessionId}/approve-indoor-gps`,
        { method: "POST" },
      );
      setData((current) => (current ? { ...current, session: result.session } : current));
      push({
        title: result.approvedCount > 0 ? "Indoor GPS approved" : "No flagged records",
        message:
          result.approvedCount > 0
            ? `Approved ${result.approvedCount} flagged check-in${result.approvedCount === 1 ? "" : "s"}.`
            : "There are no flagged check-ins left to approve.",
        tone: result.approvedCount > 0 ? "success" : "info",
      });
      loadDetail(true);
    } catch (err) {
      push({ title: "Batch approval failed", message: (err as Error).message, tone: "error" });
    } finally {
      setBatchApproving(false);
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => setQrFullscreen(document.fullscreenElement === qrCardRef.current);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && qrFullscreen && !document.fullscreenElement) {
        setQrFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [qrFullscreen]);

  const toggleQrFullscreen = async () => {
    const element = qrCardRef.current;
    if (!element) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen?.().catch(() => null);
      setQrFullscreen(false);
      return;
    }
    if (element.requestFullscreen) {
      try {
        await element.requestFullscreen();
        return;
      } catch {
        // Fall back to the in-page full-screen treatment.
      }
    }
    setQrFullscreen((current) => !current);
  };

  if (!data) {
    return (
      <div className="page">
        <PageHeader eyebrow="Session" title="Live session" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading live attendance" /></div>}
      </div>
    );
  }

  const { session, records, notCheckedIn } = data;
  const isLive = session.status === "active";
  const total = Math.max(1, qr?.refreshSeconds || session.qrRefreshSeconds || 20);
  const progress = (secondsLeft / total) * 100;
  const latest = records.slice(0, 14);

  return (
    <div className="page">
      <PageHeader
        eyebrow={`${session.courseCode} · attendance session`}
        title={
          <span className="inline" style={{ gap: 10, flexWrap: "wrap" }}>
            Live session
            <StatusBadge status={session.status} />
          </span>
        }
        subtitle={`${session.courseName} · ${session.venueName} · started ${formatTime(session.startsAt)} · closes ${formatTime(session.endsAt)}`}
        actions={
          <>
            <Button variant="primary" icon="Scan QR" onClick={toggleQrFullscreen}>
              Projector mode
            </Button>
            {session.flagged > 0 && (
              <Button icon="Verified" loading={batchApproving} onClick={approveAllIndoorGps}>
                Approve indoor GPS ({session.flagged})
              </Button>
            )}
            {isLive ? (
              <Button icon="Late" loading={statusBusy} onClick={() => setStatus("pause")}>Pause</Button>
            ) : session.status === "paused" ? (
              <Button icon="Scan QR" loading={statusBusy} onClick={() => setStatus("resume")}>Resume</Button>
            ) : null}
            <Link className="btn" to={`/lecturer/sessions/${sessionId}/review`}>Review</Link>
            <Button variant="danger" disabled={session.status === "ended"} onClick={() => setEndOpen(true)}>End session</Button>
          </>
        }
      />

      <div className="live-grid">
        <section ref={qrCardRef} className={`qr-card ${qrFullscreen ? "is-fullscreen" : ""}`}>
          <div className="qr-card__top">
            <div>
              <div className="eyebrow">{qrFullscreen ? `${session.courseCode} · ${session.venueName}` : "Dynamic QR"}</div>
              <div style={{ fontSize: qrFullscreen ? 20 : 13, fontWeight: 700, marginTop: 2 }}>
                {qrFullscreen ? session.courseName : "Scan to check in"}
              </div>
            </div>
            <div className="inline" style={{ gap: 7 }}>
              {qrFullscreen && session.flagged > 0 && (
                <Button size="small" variant="primary" icon="Verified" loading={batchApproving} onClick={approveAllIndoorGps}>
                  Approve indoor GPS ({session.flagged})
                </Button>
              )}
              <button
                type="button"
                className="icon-btn qr-fullscreen-btn"
                onClick={toggleQrFullscreen}
                aria-label={qrFullscreen ? "Exit projector mode" : "Open projector mode"}
                title={qrFullscreen ? "Exit projector mode (Esc)" : "Projector mode"}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  {qrFullscreen ? <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" /><path d="m9 9 6 6M15 9l-6 6" /></> : <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" /></>}
                </svg>
              </button>
              {isLive && secondsLeft > 0 ? <Badge tone="live">Rotating</Badge> : <Badge tone="neutral">{session.status}</Badge>}
            </div>
          </div>

          <div className="qr-projector-stats" aria-live="polite">
            <div><b>{session.present}</b><span>Present</span></div>
            <div><b>{session.late}</b><span>Late</span></div>
            <div className={session.flagged > 0 ? "is-warn" : ""}><b>{session.flagged}</b><span>Flagged</span></div>
            <div><b>{notCheckedIn.length}</b><span>Remaining</span></div>
          </div>

          <div className={`qr-image-wrap ${!isLive ? "is-paused" : ""}`}>
            {qr?.image ? <img src={qr.image} alt={`Attendance QR code for ${session.courseCode}`} /> : <div className="skeleton" style={{ height: "100%" }} />}
          </div>

          <div className="qr-timer">
            <div>
              <div className="qr-timer__label">Code refreshes in</div>
              <div className="qr-timer__value">
                {isLive
                  ? `${String(Math.floor(Math.max(0, secondsLeft) / 60)).padStart(2, "0")}:${String(
                      Math.max(0, secondsLeft) % 60,
                    ).padStart(2, "0")}`
                  : "--:--"}
              </div>
            </div>
            <div className="qr-progress"><div className="qr-progress__fill" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} /></div>
          </div>

          {qr?.token && (
            <div className="qr-token">
              <code>{qr.token}</code>
              <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => copy(qr.token, "Check-in code copied.")} aria-label="Copy QR token">
                <Icon name="Export" size={15} />
              </button>
            </div>
          )}
          <div className="qr-link-row">
            <Button size="small" variant="primary" icon="Scan QR" onClick={() => copy(qr?.token || "", "Check-in code copied. Paste it into the student scan page.")} disabled={!qr?.token}>
              Copy check-in code
            </Button>
            <Button
              size="small"
              onClick={() =>
                copy(
                  qr?.checkinUrl || `${window.location.origin}/web-checkin?token=${encodeURIComponent(qr?.token || "")}`,
                  "Web camera check-in link copied.",
                )
              }
              disabled={!qr?.token}
            >
              Copy web link
            </Button>
          </div>

          <div className="info-strip" style={{ width: "100%" }}>
            <span className="info-chip"><Icon name="Location" size={12} /> {session.venueName}</span>
            <span className="info-chip"><Icon name="Geofence" size={12} /> {session.radiusM} m</span>
            <span className="info-chip"><Icon name="Late" size={12} /> late after {session.lateAfterMin}m</span>
          </div>
        </section>

        <div className="live-side">
          <div className="stat-grid">
            <div className="stat"><div className="stat__top"><span className="stat__label">Present</span><span className="stat__icon"><Icon name="Verified" size={14} /></span></div><div><div className="stat__value">{session.present}</div><div className="stat__meta">verified check-ins</div></div></div>
            <div className="stat"><div className="stat__top"><span className="stat__label">Late</span><span className="stat__icon"><Icon name="Late" size={14} /></span></div><div><div className="stat__value">{session.late}</div><div className="stat__meta">after late window</div></div></div>
            <div className="stat"><div className="stat__top"><span className="stat__label">Flagged</span><span className="stat__icon"><Icon name="Flagged" size={14} /></span></div><div><div className="stat__value">{session.flagged}</div><div className="stat__meta">needs review</div></div></div>
            <div className="stat"><div className="stat__top"><span className="stat__label">Not yet in</span><span className="stat__icon"><Icon name="Students" size={14} /></span></div><div><div className="stat__value">{notCheckedIn.length}</div><div className="stat__meta">of {session.enrolled} enrolled</div></div></div>
          </div>

          <section className="card">
            <div className="card__head">
              <div>
                <div className="card__title">Live check-in feed</div>
                <div className="card__sub">Updates as students scan · QR rotation and location checks happen automatically</div>
              </div>
              <div className="inline">
                <span className="status-dot" />
                <span className="tiny muted">Live</span>
              </div>
            </div>
            <div className="live-feed">
              {latest.length ? latest.map((record) => (
                <div className="feed-item" key={record.id}>
                  <span className="avatar avatar--sm" style={{ "--avatar-bg": record.avatarColor } as CSSProperties}>
                    {record.studentName.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                  </span>
                  <div className="feed-item__body">
                    <b>{record.studentName}</b>
                    <span>
                      {record.distanceM != null ? `${record.distanceM} m from venue` : "location unavailable"}
                      {record.accuracyM != null ? ` · GPS ±${record.accuracyM} m` : ""}
                    </span>
                  </div>
                  <StatusBadge status={record.status} label={record.status === "rejected" ? "Rejected" : record.status === "flagged" ? "Flagged" : record.status === "late" ? "Late" : "Verified"} />
                  <span className="feed-item__time">{formatTime(record.checkedInAt)}</span>
                </div>
              )) : (
                <div className="live-empty">
                  <Icon name="Scan QR" size={26} />
                  <p style={{ marginTop: 8 }}>Waiting for the first scan. The live feed will update automatically.</p>
                </div>
              )}
            </div>
          </section>

          <div className="grid grid--2">
            <section className="card">
              <div className="card__head"><div><div className="card__title">Session checks</div><div className="card__sub">What Acadience checks for each scan</div></div></div>
              <div className="card__body">
                <div className="check-row"><span className="check-row__mark is-valid"><Icon name="Verified" size={12} /></span><span className="check-row__body"><b>Rotating QR code</b><span>Refreshes every {session.qrRefreshSeconds}s</span></span></div>
                <div className="check-row"><span className="check-row__mark is-valid"><Icon name="Verified" size={12} /></span><span className="check-row__body"><b>Geofence</b><span>{session.radiusM} m around {session.venueName}</span></span></div>
                <div className="check-row"><span className="check-row__mark is-valid"><Icon name="Verified" size={12} /></span><span className="check-row__body"><b>Duplicate prevention</b><span>One accepted record per student</span></span></div>
              </div>
            </section>
            <section className="card">
              <div className="card__head"><div><div className="card__title">Not checked in</div><div className="card__sub">{notCheckedIn.length} student{notCheckedIn.length === 1 ? "" : "s"} remaining</div></div></div>
              <div className="card__body">
                <div className="avatar-stack">
                  {notCheckedIn.slice(0, 6).map((student) => (
                    <span className="avatar avatar--sm" key={student.id} style={{ "--avatar-bg": "#CBCBD7" } as CSSProperties} title={student.fullName}>
                      {student.fullName.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                    </span>
                  ))}
                  {notCheckedIn.length === 0 && <span className="tiny muted">Everyone has checked in.</span>}
                </div>
                <p className="tiny muted" style={{ marginTop: 9 }}>
                  {semesterNote(notCheckedIn.length)}
                </p>
                <Link to={`/lecturer/sessions/${sessionId}/review`} className="btn btn--small" style={{ marginTop: 11 }}>
                  Open review
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>

      <Modal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        title="End this attendance session?"
        subtitle="The QR code stops immediately. You can still review every attempt and finalise attendance."
        footer={
          <>
            <Button onClick={() => setEndOpen(false)}>Keep session open</Button>
            <Button variant="primary" loading={statusBusy} onClick={() => setStatus("end")}>End & open review</Button>
          </>
        }
      >
        <div className="notice">
          <Icon name="Integrity" size={16} />
          <span>
            {session.accepted} of {session.enrolled} students have an accepted record. {notCheckedIn.length} have not checked in and will be available as absences in review.
          </span>
        </div>
      </Modal>
    </div>
  );
}

function semesterNote(remaining: number) {
  if (remaining === 0) return "Every enrolled student has an accepted record for this session.";
  if (remaining === 1) return "One student has not checked in. Finalise or mark an absence after review.";
  return "Finalise attendance at the end of the session to add absences only where no valid record exists.";
}


