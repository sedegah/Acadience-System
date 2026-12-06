import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { getDeviceInfo } from "../lib/device";
import { Logo } from "../components/Brand";
import { Badge, LoadingBlock } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate, formatTime } from "../lib/utils";

interface DeviceScanStatus {
  used: boolean;
  qrStep: number;
  qr: { step: number; issuedAt: string; expiresAt: string };
  session: {
    courseCode: string;
    courseName: string;
    venueName: string;
    startsAt: string;
    endsAt: string;
    status: string;
  };
  scan: {
    status: string;
    checkedInAt: string;
    deviceLabel: string;
    student: { name: string; studentId: string };
  } | null;
}

export function DeviceScanPage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [status, setStatus] = useState<DeviceScanStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Open this page from an attendance check-in link.");
      return;
    }
    const query = new URLSearchParams({ token, deviceId: getDeviceInfo().deviceId });
    api<DeviceScanStatus>(`/public/check-in/device-status?${query.toString()}`, { retry: false })
      .then(setStatus)
      .catch((err: Error) => setError(err.message));
  }, [token]);

  const backLink = `/web-checkin?token=${encodeURIComponent(token)}`;

  return (
    <div className="webcheck-shell device-scan-shell">
      <header className="webcheck-top">
        <Logo variant="dark" size={34} showTagline />
        <div className="webcheck-top__right">
          <Badge tone="neutral">Device scan record</Badge>
          <Link to={backLink} className="btn btn--small btn--ghost">Back to check-in</Link>
        </div>
      </header>

      <main className="device-scan-main">
        <div className="device-scan-card">
          {!status && !error ? (
            <LoadingBlock label="Checking this device" />
          ) : error ? (
            <>
              <span className="device-scan-card__icon device-scan-card__icon--neutral"><Icon name="Alerts" size={24} /></span>
              <div className="eyebrow">Device scan record</div>
              <h1>We couldn’t check this device.</h1>
              <p className="device-scan-lead">{error}</p>
              <Link to="/web-checkin" className="btn btn--primary">Open check-in</Link>
            </>
          ) : status ? (
            <>
              <span className={`device-scan-card__icon ${status.used ? "device-scan-card__icon--used" : "device-scan-card__icon--clear"}`}>
                <Icon name={status.used ? "Rejected" : "Verified"} size={24} />
              </span>
              <div className="eyebrow">{status.used ? "Already scanned" : "No scan found"}</div>
              <h1>{status.used ? "This device already scanned this QR code." : "This device has not used this QR code."}</h1>
              <p className="device-scan-lead">
                {status.used
                  ? "One device can record only one scan for each rotating QR code. Wait for the lecturer’s next code before trying again."
                  : "You can continue to the check-in page and scan this code once."}
              </p>

              <div className="device-scan-course">
                <div>
                  <small>Course</small>
                  <b>{status.session.courseCode}</b>
                  <span>{status.session.courseName}</span>
                </div>
                <div>
                  <small>QR code window</small>
                  <b>{formatTime(status.qr.issuedAt)} – {formatTime(status.qr.expiresAt)}</b>
                  <span>{formatDate(status.qr.issuedAt)}</span>
                </div>
              </div>

              {status.scan ? (
                <div className="device-scan-details">
                  <div><span>Scanned by</span><b>{status.scan.student.name}</b><small>{status.scan.student.studentId}</small></div>
                  <div><span>Device</span><b>{status.scan.deviceLabel}</b></div>
                  <div><span>Scan time</span><b>{formatTime(status.scan.checkedInAt)}</b><small>{formatDate(status.scan.checkedInAt)}</small></div>
                  <div><span>Outcome</span><Badge tone={status.scan.status === "rejected" ? "rejected" : "verified"}>{status.scan.status}</Badge></div>
                </div>
              ) : null}

              <div className="device-scan-actions">
                <Link to={backLink} className="btn btn--primary">Back to check-in</Link>
                <Link to="/" className="btn">Return home</Link>
              </div>
              <small className="device-scan-footnote">This record is tied to this browser’s device ID. If this wasn’t you, contact your lecturer.</small>
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
