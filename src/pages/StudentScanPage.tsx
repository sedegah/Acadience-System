import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import type { Check, CheckInResponse, Session } from "../types";
import { getDeviceInfo } from "../lib/device";
import { Badge, Button, StatusBadge, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { QrScanner } from "../components/QrScanner";
import { GeofenceMap } from "../components/GeofenceMap";
import { formatTime, countdown } from "../lib/utils";

interface PreviewResponse {
  tokenValid: boolean;
  tokenError: string | null;
  session: Session;
  course: { id: number; code: string; name: string };
  alreadyCheckedIn: { status: string; checkedInAt: string; integrityScore: number } | null;
  policy: { minGpsAccuracyM: number; deviceBinding: boolean; flagUncertainGps: boolean };
  demoLocations: {
    inside: { latitude: number; longitude: number; accuracy: number };
    weak: { latitude: number; longitude: number; accuracy: number };
    outside: { latitude: number; longitude: number; accuracy: number };
  };
}

type Coords = {
  latitude: number;
  longitude: number;
  accuracy: number;
  source: "gps" | "inside" | "weak" | "outside";
};

function coerceToken(value: string) {
  const text = value.trim();
  if (text.includes("token=")) {
    try {
      const url = new URL(text, window.location.origin);
      return url.searchParams.get("token") || text;
    } catch {
      return text;
    }
  }
  return text;
}

function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371008.8;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function StudentScanPage() {
  const [searchParams] = useSearchParams();
  const { push } = useToast();
  const [token, setToken] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const device = useMemo(getDeviceInfo, []);

  const openPreview = async (value: string) => {
    const clean = coerceToken(value);
    if (!clean) return;
    setToken(clean);
    setPreview(null);
    setPreviewError(null);
    setResult(null);
    setCoords(null);
    setPreviewing(true);
    try {
      const next = await api<PreviewResponse>("/student/check-in/preview", {
        method: "POST",
        body: { token: clean },
      });
      setPreview(next);
      if (!next.tokenValid && next.tokenError) setPreviewError(next.tokenError);
      if (next.alreadyCheckedIn) {
        push({
          title: "Already checked in",
          message: "Only one valid attendance record is accepted per session.",
          tone: "info",
        });
      }
    } catch (err) {
      setPreviewError((err as Error).message);
    } finally {
      setPreviewing(false);
    }
  };

  useEffect(() => {
    const queryToken = searchParams.get("token");
    if (queryToken) openPreview(queryToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    setToken("");
    setPreview(null);
    setPreviewError(null);
    setResult(null);
    setCoords(null);
    setLocationError(null);
  };

  const requestGps = () => {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError("This browser does not expose location. Use a demo location below to test the flow.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy),
          source: "gps",
        });
        setLocating(false);
      },
      (error) => {
        setLocating(false);
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow precise location in your browser, or use a demo location below."
            : error.code === error.TIMEOUT
              ? "Getting your location took too long. Try again near a window, or use a demo location below."
              : "Your location could not be determined. Use a demo location below to test the flow.";
        setLocationError(message);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  };

  const chooseDemo = (kind: "inside" | "weak" | "outside") => {
    if (!preview) return;
    const spot = preview.demoLocations[kind];
    setLocationError(null);
    setCoords({ ...spot, source: kind });
    push({
      title: "Demo location selected",
      message:
        kind === "inside"
          ? "Simulating a precise reading inside the geofence."
          : kind === "weak"
            ? "Simulating a weak GPS reading inside the venue."
            : "Simulating a scan from outside the geofence.",
      tone: "info",
    });
  };

  const submit = async () => {
    if (!preview || !coords) return;
    setSubmitting(true);
    setLocationError(null);
    try {
      const response = await api<CheckInResponse>("/student/check-in", {
        method: "POST",
        body: {
          token,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          deviceId: device.deviceId,
          deviceLabel: device.label,
        },
      });
      setResult(response);
      push({
        title:
          response.result === "verified"
            ? "Attendance verified"
            : response.result === "flagged"
              ? "Attendance recorded — needs review"
              : response.result === "duplicate"
                ? "Already checked in"
                : "Check-in rejected",
        message: response.message,
        tone: response.result === "verified" ? "success" : response.result === "rejected" ? "error" : "info",
      });
    } catch (err) {
      setLocationError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const mapMode = useMemo(() => {
    if (!preview || !coords) return "venue" as const;
    if (coords.source === "outside") return "outside" as const;
    if (coords.source === "weak" || coords.accuracy > preview.policy.minGpsAccuracyM) return "weak" as const;
    return "inside" as const;
  }, [preview, coords]);

  const approximateDistance = useMemo(() => {
    if (!preview || !coords) return null;
    return Math.round(distanceMeters(
      { latitude: preview.session.latitude, longitude: preview.session.longitude },
      coords,
    ));
  }, [preview, coords]);

  if (result) {
    const tone =
      result.result === "verified"
        ? "verified"
        : result.result === "flagged"
          ? "flagged"
          : result.result === "rejected"
            ? "rejected"
            : "verified";
    const title =
      result.result === "verified"
        ? "Attendance verified"
        : result.result === "flagged"
          ? "Attendance flagged"
          : result.result === "duplicate"
            ? "Already checked in"
            : "Check-in rejected";
    return (
      <>
        <header className="phone-header student-scan-header">
          <div>
            <div className="phone-header__greeting">Scan & verify</div>
            <h1>{title}</h1>
            <p className="phone-header__sub">{preview?.course.code} · {preview?.session.venueName}</p>
          </div>
          <span className={`result-mark result-mark--${tone}`}>
            <Icon name={tone === "verified" ? "Verified" : tone === "flagged" ? "Flagged" : "Rejected"} size={21} />
          </span>
        </header>

        <div className="phone-content student-scan">
          <div className={`result-card result-card--${tone}`}>
            <div className="result-card__eyebrow">Verification result</div>
            <h2>{title}</h2>
            <p>{result.message}</p>
            <div className="result-card__meta">
              <span>{result.record?.checkedInAt ? formatTime(result.record.checkedInAt) : formatTime(new Date())}</span>
              {result.verification?.distanceM != null && <span>{result.verification.distanceM} m from venue</span>}
              {result.verification?.integrityScore != null && <span>Integrity {result.verification.integrityScore}</span>}
            </div>
          </div>

          <div className="phone-card">
            <div className="inline--between" style={{ marginBottom: 5 }}>
              <b style={{ fontSize: 11.5 }}>Integrity checks</b>
              <Badge tone={tone === "verified" ? "verified" : tone === "flagged" ? "flagged" : "rejected"} symbol={false}>
                {result.result}
              </Badge>
            </div>
            <div className="checks">
              {result.checks.map((check) => (
                <CheckRow key={check.key} check={check} />
              ))}
            </div>
          </div>

          {result.result === "rejected" && (
            <div className="phone-card">
              <div className="eyebrow" style={{ marginBottom: 6 }}>What to try</div>
              <div className="small muted" style={{ lineHeight: 1.6 }}>
                Turn on precise location · move closer to {preview?.session.venueName} · scan the refreshed code.
                A rejected attempt never becomes an absence by itself.
              </div>
            </div>
          )}

          {result.result === "flagged" && (
            <div className="notice">
              <Icon name="Flagged" size={15} />
              <span>Your attendance is recorded. Your lecturer can review the GPS uncertainty — it is not an absence.</span>
            </div>
          )}

          <div className="stack--sm">
            {(result.result === "rejected") && (
              <Button variant="primary" size="big" icon="Scan QR" onClick={() => { setResult(null); setCoords(null); }}>
                Try again
              </Button>
            )}
            {result.result !== "rejected" && (
              <Link to="/student/history" className="btn btn--primary btn--big">
                View attendance history
              </Link>
            )}
            <Button onClick={reset} icon="Scan QR">Scan a different code</Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="phone-header student-scan-header">
        <div>
          <div className="phone-header__greeting">Verify attendance</div>
          <h1>Scan & verify</h1>
          <p className="phone-header__sub">QR · enrolment · location · integrity</p>
        </div>
        {preview ? (
          <button className="phone-icon-btn" onClick={reset} aria-label="Start over">
            <Icon name="Rejected" size={17} />
          </button>
        ) : (
          <span className="phone-step">1 / 2</span>
        )}
      </header>

      <div className="phone-content student-scan">
        {!preview ? (
          <>
            <QrScanner onToken={openPreview} paused={previewing} />

            <div className="scan-actions">
              <Button variant="primary" icon="Scan QR" onClick={() => setManualOpen((value) => !value)}>
                Enter code manually
              </Button>
            </div>

            {manualOpen && (
              <form
                className="phone-card stack--sm"
                onSubmit={(event) => {
                  event.preventDefault();
                  openPreview(token);
                }}
              >
                <div className="field">
                  <label htmlFor="manual-token">Attendance code</label>
                  <textarea
                    id="manual-token"
                    className="textarea"
                    style={{ minHeight: 72, fontSize: 11, fontFamily: "monospace" }}
                    placeholder="Paste the ACD1.… code or check-in link"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    required
                  />
                </div>
                <Button type="submit" variant="primary" loading={previewing} disabled={!token.trim()}>
                  Verify code
                </Button>
              </form>
            )}

            {previewError && <div className="notice notice--error">{previewError}</div>}

            <div className="phone-card">
              <div className="inline" style={{ gap: 8 }}>
                <Icon name="Integrity" size={16} />
                <b style={{ fontSize: 11.5 }}>What we check before recording you</b>
              </div>
              <div className="checks" style={{ marginTop: 6 }}>
                <div className="check-row"><span className="check-row__mark"><Icon name="Scan QR" size={12} /></span><span className="check-row__body"><b>Dynamic QR token</b><span>Signed and valid for seconds, not semesters</span></span></div>
                <div className="check-row"><span className="check-row__mark"><Icon name="Course" size={12} /></span><span className="check-row__body"><b>Course enrolment</b><span>You must be on the roster</span></span></div>
                <div className="check-row"><span className="check-row__mark"><Icon name="Geofence" size={12} /></span><span className="check-row__body"><b>Your location</b><span>Inside the venue geofence</span></span></div>
                <div className="check-row"><span className="check-row__mark"><Icon name="Flagged" size={12} /></span><span className="check-row__body"><b>Uncertain readings</b><span>Flagged for review, never silently absent</span></span></div>
              </div>
            </div>
            {previewing && <div className="scan-status"><span className="loader" style={{ width: 16, height: 16, borderWidth: 2 }} /> Verifying signed token and session…</div>}
          </>
        ) : (
          <>
            <div className="phone-step-row">
              <span className="phone-step is-done">1 Token verified</span>
              <span className="phone-step-line" />
              <span className="phone-step">2 Location</span>
            </div>

            <div className="session-mini">
              <div className="session-mini__head">
                <div>
                  <div className="course-card__code">{preview.course.code}</div>
                  <b>{preview.course.name}</b>
                </div>
                <StatusBadge status={preview.session.status} />
              </div>
              <div className="session-mini__meta">
                <span><Icon name="Location" size={12} /> {preview.session.venueName}</span>
                <span><Icon name="Geofence" size={12} /> {preview.session.radiusM} m fence</span>
                <span><Icon name="Late" size={12} /> closes {formatTime(preview.session.endsAt)}</span>
              </div>
            </div>

            {previewError && (
              <div className="notice notice--error">
                <Icon name="Rejected" size={15} />
                <span>{previewError} Ask your lecturer for the refreshed code.</span>
              </div>
            )}

            {preview.alreadyCheckedIn && (
              <div className="result-card result-card--verified">
                <div className="result-card__eyebrow">Already on record</div>
                <h2>You’re checked in</h2>
                <p>
                  {preview.course.code} · {preview.alreadyCheckedIn.status} at{" "}
                  {formatTime(preview.alreadyCheckedIn.checkedInAt)}. Only one valid record is accepted.
                </p>
                <Link to="/student/history" className="btn btn--dark btn--small" style={{ marginTop: 10 }}>
                  View history
                </Link>
              </div>
            )}

            {!preview.alreadyCheckedIn && preview.tokenValid && (
              <>
                <div className="map-frame" style={{ minHeight: 208 }}>
                  <GeofenceMap
                    venueName={preview.session.venueName}
                    radiusM={preview.session.radiusM}
                    distanceM={approximateDistance}
                    mode={mapMode}
                    studentName="You"
                    showMeta={false}
                  />
                </div>

                <div className="phone-card">
                  <div className="inline--between">
                    <div>
                      <div className="eyebrow">Your location</div>
                      <b style={{ fontSize: 12, display: "block", marginTop: 3 }}>
                        {coords
                          ? coords.source === "gps"
                            ? `GPS ±${coords.accuracy} m`
                            : `Demo · ${coords.source}`
                          : "Not captured yet"}
                      </b>
                      {coords && approximateDistance != null && (
                        <span className="tiny muted">{approximateDistance} m from venue centre</span>
                      )}
                    </div>
                    {coords && (
                      <Badge tone={mapMode === "outside" ? "rejected" : mapMode === "weak" ? "flagged" : "verified"}>
                        {mapMode === "outside" ? "Outside" : mapMode === "weak" ? "Uncertain" : "Inside"}
                      </Badge>
                    )}
                  </div>

                  <Button
                    variant="primary"
                    icon="Location"
                    loading={locating}
                    onClick={requestGps}
                    className="btn--block"
                    style={{ marginTop: 12 }}
                  >
                    Use my precise location
                  </Button>

                  {locationError && <div className="camera-error" style={{ marginTop: 9 }}>{locationError}</div>}

                  <div className="demo-locations">
                    <div className="demo-locations__title">
                      <span>Demo locations</span>
                      <span>for testing this flow</span>
                    </div>
                    <div className="demo-locations__grid">
                      <button onClick={() => chooseDemo("inside")} className={coords?.source === "inside" ? "is-selected" : ""}>
                        <Icon name="Verified" size={13} /> At venue
                      </button>
                      <button onClick={() => chooseDemo("weak")} className={coords?.source === "weak" ? "is-selected" : ""}>
                        <Icon name="Flagged" size={13} /> Weak GPS
                      </button>
                      <button onClick={() => chooseDemo("outside")} className={coords?.source === "outside" ? "is-selected" : ""}>
                        <Icon name="Rejected" size={13} /> Outside
                      </button>
                    </div>
                  </div>
                </div>

                <div className="phone-card" style={{ padding: 11 }}>
                  <div className="inline--between">
                    <span className="tiny muted">Token valid for this session</span>
                    <span className="tiny" style={{ color: "var(--orange)", fontWeight: 700 }}>
                      {countdown(preview.session.endsAt)} left
                    </span>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="big"
                  icon="Verified"
                  loading={submitting}
                  disabled={!coords || !preview.tokenValid}
                  onClick={submit}
                  className="btn--block"
                >
                  Submit verified check-in
                </Button>
                <Button variant="ghost" onClick={reset}>Scan a different code</Button>
              </>
            )}

            {!preview.tokenValid && (
              <Button variant="primary" onClick={reset} icon="Scan QR">Scan a refreshed code</Button>
            )}
          </>
        )}
      </div>
    </>
  );
}

function CheckRow({ check }: { check: Check }) {
  const tone = check.status === "valid" ? "is-valid" : check.status === "warning" ? "is-warning" : check.status === "failed" ? "is-failed" : "";
  return (
    <div className="check-row">
      <span className={`check-row__mark ${tone}`}>
        <Icon name={check.status === "valid" ? "Verified" : check.status === "warning" ? "Flagged" : check.status === "failed" ? "Rejected" : "Late"} size={12} />
      </span>
      <span className="check-row__body">
        <b>{check.label}</b>
        <span>{check.detail}</span>
      </span>
    </div>
  );
}

