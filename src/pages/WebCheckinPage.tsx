import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import type { Check, CheckInResponse, Session } from "../types";
import { getDeviceInfo } from "../lib/device";
import { getHighAccuracyPosition, locationErrorMessage, startLocationWarmup } from "../lib/geolocation";
import {
  clearOfflineCheckin,
  isTransientNetworkError,
  loadOfflineCheckin,
  saveOfflineCheckin,
  useResilientCheckin,
} from "../lib/useResilientCheckin";
import { Badge, Button, StatusBadge, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Brand";
import { GeofenceMap } from "../components/GeofenceMap";
import { formatDate, formatTime } from "../lib/utils";

interface Preview {
  tokenValid: boolean;
  tokenError: string | null;
  rosterUploaded?: boolean;
  session: {
    courseCode: string;
    courseName: string;
    venueName: string;
    venueBuilding?: string;
    radiusM: number;
    startsAt: string;
    endsAt: string;
    lateAfterMin: number;
    status: Session["status"];
  };
  course: { code: string; name: string };
  university: { name: string; short_name: string } | null;
  policy: { minGpsAccuracyM: number; deviceBinding: boolean; flagUncertainGps: boolean };
}

type Coords = { latitude: number; longitude: number; accuracy: number; source: "gps" | "inside" | "weak" | "outside" };

export function WebCheckinPage() {
  const [searchParams] = useSearchParams();
  const { push } = useToast();
  const navigate = useNavigate();
  const [token, setToken] = useState(searchParams.get("token") || "");
  const [tokenInput, setTokenInput] = useState(searchParams.get("token") || "");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [nameLocked, setNameLocked] = useState(false);
  const [rosterToken, setRosterToken] = useState("");
  const [identityLookup, setIdentityLookup] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [identity, setIdentity] = useState({ studentId: "", fullName: "", courseCode: "" });
  const rosterUploaded = preview?.rosterUploaded !== false;
  useEffect(() => {
    if (!preview || !preview.rosterUploaded) {
      setNameLocked(false);
      setRosterToken("");
      setIdentityLookup(false);
      return;
    }
    const studentId = identity.studentId.trim();
    if (!token || studentId.length < 4) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIdentityLookup(true);
      try {
        const data = await api<{ matched: boolean; rosterUploaded?: boolean; maskedName?: string; rosterToken?: string; courseCode?: string }>("/public/check-in/identity", {
          method: "POST",
          retry: false,
          body: { token, studentId },
        });
        if (cancelled) return;
        if (data.matched && data.maskedName) {
          setIdentity((current) => ({ ...current, fullName: data.maskedName || current.fullName, courseCode: data.courseCode || current.courseCode }));
          setRosterToken(data.rosterToken || "");
          setNameLocked(true);
        } else {
          setRosterToken("");
          setNameLocked(false);
        }
      } catch {
        if (!cancelled) {
          setRosterToken("");
          setNameLocked(false);
        }
      } finally {
        if (!cancelled) setIdentityLookup(false);
      }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [identity.studentId, token, preview]);

  const [coords, setCoords] = useState<Coords | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const device = useMemo(getDeviceInfo, []);
  const {
    isOnline,
    retryPending,
    retryAttempt,
    maxRetries,
    retryInSeconds,
    scheduleRetry,
    clearRetry,
    retryNow,
  } = useResilientCheckin();

  const loadPreview = async (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    setLoadingPreview(true);
    setPreview(null);
    setPreviewError(null);
    setResult(null);
    setToken(clean);
    try {
      const next = await api<Preview>("/public/check-in/preview", {
        method: "POST",
        body: { token: clean },
      });
      setPreview(next);
      if (!next.tokenValid) setPreviewError(next.tokenError);
    } catch (err) {
      setPreviewError((err as Error).message);
    } finally {
      setLoadingPreview(false);
    }
  };

  useEffect(() => {
    const stopWarmup = startLocationWarmup();
    const queryToken = searchParams.get("token");
    if (queryToken) loadPreview(queryToken);
    // Replay any offline check-in saved from an earlier dead-zone attempt
    const queued = loadOfflineCheckin();
    if (queued && navigator.onLine) {
      api<CheckInResponse>("/public/check-in", { method: "POST", retry: false, body: queued })
        .then((res) => {
          clearOfflineCheckin();
          setResult(res);
          push({ title: "Saved offline check-in submitted", message: res.message, tone: "success" });
        })
        .catch(() => {
          // Keep queued if still unreachable; user can retry normally
        });
    }
    return () => stopWarmup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestGps = async () => {
    setLocationError(null);
    setLocating(true);
    try {
      const position = await getHighAccuracyPosition(8000);
      setCoords({
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: position.accuracy,
        source: "gps",
      });
    } catch (error) {
      setLocationError(locationErrorMessage(error));
    } finally {
      setLocating(false);
    }
  };

  const attemptSubmit = async (): Promise<boolean> => {
    if (!preview || !coords) return false;
    setSubmitting(true);
    setSubmitError(null);
    const payload = {
      token,
      studentId: identity.studentId,
      fullName: identity.fullName,
      rosterToken: rosterToken || undefined,
      courseCode: identity.courseCode,
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: coords.accuracy,
      deviceId: device.deviceId,
      deviceLabel: device.label,
      capturedAt: new Date().toISOString(),
    };
    try {
      const response = await api<CheckInResponse>("/public/check-in", {
        method: "POST",
        retry: false,
        body: payload,
      });
      clearRetry();
      clearOfflineCheckin();
      setResult(response);
      push({
        title:
          response.result === "rejected"
            ? "Check-in rejected"
            : response.result === "duplicate"
              ? "Already checked in"
              : "Attendance approved",
        message: response.message,
        tone: response.result === "rejected" ? "error" : response.result === "verified" ? "success" : "info",
      });
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.code === "DEVICE_ALREADY_USED_QR" && token) {
        clearRetry();
        navigate(`/check-in/device?token=${encodeURIComponent(token)}`);
        return true;
      }
      if (isTransientNetworkError(err)) {
        saveOfflineCheckin(payload);
        setSubmitError("Weak hall signal — your check-in and GPS are saved on this device and will submit automatically once signal returns.");
        return false;
      }
      clearRetry();
      const message = (err as Error).message;
      setSubmitError(message);
      push({ title: "Could not record attendance", message, tone: "error" });
      return true;
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!preview || !coords) return;
    const done = await attemptSubmit();
    if (!done) {
      scheduleRetry(attemptSubmit);
    }
  };

  const approximateDistance = null;

  const mapMode = useMemo(() => {
    if (!coords) return "venue" as const;
    if (coords.source === "outside") return "outside" as const;
    if (coords.source === "weak" || (preview && coords.accuracy > preview.policy.minGpsAccuracyM)) return "weak" as const;
    return "inside" as const;
  }, [coords, preview]);

  return (
    <div className="webcheck-shell">
      <header className="webcheck-top">
        <Logo variant="dark" size={34} showTagline />
        <div className="webcheck-top__right">
          <span className="badge badge--neutral">Camera scan · web check-in</span>
          <Link to="/login" className="btn btn--small btn--ghost">Open app</Link>
        </div>
      </header>

      <main className="webcheck-layout">
        <section className="webcheck-main">
          {!token || (!preview && !loadingPreview) ? (
            <div className="webcheck-card">
              <div className="eyebrow">Camera check-in</div>
              <h1>Mark attendance from the browser</h1>
              <p className="webcheck-lead">
                Scanning the QR with your phone’s camera opens this page. Enter your student details, confirm your
                course, and verify your location. A valid in-geofence scan is recorded immediately.
              </p>
              <form
                className="stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  loadPreview(tokenInput);
                }}
              >
                <div className="field">
                  <label htmlFor="web-token">Attendance code or link</label>
                  <textarea
                    id="web-token"
                    className="textarea"
                    placeholder="Paste the ACD1.… code or the full check-in link"
                    value={tokenInput}
                    onChange={(event) => setTokenInput(event.target.value)}
                    required
                  />
                </div>
                <Button type="submit" variant="primary" loading={loadingPreview}>Open check-in</Button>
              </form>
              {previewError && <div className="notice notice--error">{previewError}</div>}
            </div>
          ) : loadingPreview ? (
            <div className="webcheck-card">
              <div className="loader" style={{ margin: "40px auto" }} />
              <p className="center tiny muted">Verifying the attendance code…</p>
            </div>
          ) : result ? (
            <div className={`webcheck-result webcheck-result--${result.result === "rejected" ? "rejected" : "verified"}`}>
              <span className="webcheck-result__icon">
                <Icon name={result.result === "rejected" ? "Rejected" : "Verified"} size={25} />
              </span>
              <div className="eyebrow">Check-in result</div>
              <h1>
                {result.result === "verified"
                  ? "Attendance approved"
                  : result.result === "duplicate"
                    ? "Already checked in"
                    : "Check-in rejected"}
              </h1>
              <p>{result.message}</p>
              {preview && (
                <div className="webcheck-result__meta">
                  <span>{preview.course.code} · {preview.course.name}</span>
                  <span>{preview.session.venueName}</span>
                  <span>{formatDate(preview.session.startsAt)} · {formatTime(preview.session.startsAt)}</span>
                </div>
              )}
              {result.checks?.length > 0 && (
                <div className="checks webcheck-checks">
                  {result.checks.map((check: Check) => (
                    <div className="check-row" key={check.key}>
                      <span className={`check-row__mark ${check.status === "valid" ? "is-valid" : check.status === "warning" ? "is-warning" : "is-failed"}`}>
                        <Icon name={check.status === "valid" ? "Verified" : check.status === "warning" ? "Flagged" : "Rejected"} size={12} />
                      </span>
                      <span className="check-row__body"><b>{check.label}</b><span>{check.detail}</span></span>
                    </div>
                  ))}
                </div>
              )}
              {result.result === "verified" && (
                <div className="notice" style={{ marginTop: 16 }}>
                  <Icon name="Verified" size={15} />
                  <span>Your identity and location were verified. No lecturer review is required.</span>
                </div>
              )}
              <div className="inline" style={{ gap: 8, marginTop: 18, flexWrap: "wrap" }}>
                {result.result === "rejected" && (
                  <Button variant="primary" onClick={() => { setResult(null); setCoords(null); }}>Try again</Button>
                )}
                <Button onClick={() => { setResult(null); setPreview(null); setToken(""); setTokenInput(""); }}>Use a new code</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="webcheck-card webcheck-session-card">
                <div className="inline--between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div className="eyebrow">Session verified</div>
                    <h1>{preview?.course.code} · {preview?.course.name}</h1>
                    <p className="webcheck-lead">
                      {preview?.session.venueName} · {formatDate(preview?.session.startsAt || "")} · closes {formatTime(preview?.session.endsAt)}
                    </p>
                  </div>
                  <StatusBadge status={preview?.session.status || "active"} />
                </div>
                <div className="webcheck-facts">
                  <span><Icon name="Geofence" size={13} /> {preview?.session.radiusM} m geofence</span>
                  <span><Icon name="Late" size={13} /> late after {preview?.session.lateAfterMin} min</span>
                  <span><Icon name="University" size={13} /> {preview?.university?.name || "Institution"}</span>
                </div>
              </div>

              {previewError && (
                <div className="notice notice--error">
                  <Icon name="Rejected" size={15} />
                  <span>{previewError} Ask your lecturer to refresh the QR code.</span>
                </div>
              )}

              <form className="webcheck-card" onSubmit={submit}>
                <div className="eyebrow">Step 1 · Confirm identity</div>
                <h2>Enter your student details</h2>
                <p className="webcheck-lead">
                  {rosterUploaded
                    ? "Enter your student ID and the name on your course roster will be filled automatically. Each device can record one check-in per session."
                    : "Enter your student ID, full name, and course code. No class roster has been uploaded yet, so you will be added to the course roster automatically when your check-in is verified."}
                </p>
                <div className="webcheck-form-grid">
                  <div className="field">
                    <label htmlFor="web-student-id">Student ID</label>
                    <input
                      id="web-student-id"
                      className="input"
                      placeholder="e.g. 22237205"
                      value={identity.studentId}
                      onChange={(event) => {
                        const next = event.target.value;
                        setIdentity((current) => ({ ...current, studentId: next }));
                        if (nameLocked) {
                          setNameLocked(false);
                          setRosterToken("");
                          setIdentity((current) => ({ ...current, fullName: "" }));
                        }
                      }}
                      required
                    />
                    {rosterUploaded && identityLookup && <span className="field__hint">Checking the course roster…</span>}
                  </div>
                  <div className="field">
                    <label htmlFor="web-full-name">Full name</label>
                    <input
                      id="web-full-name"
                      className="input"
                      placeholder={rosterUploaded ? "Your full name as registered" : "Type your full name"}
                      value={identity.fullName}
                      onChange={(event) => setIdentity((current) => ({ ...current, fullName: event.target.value }))}
                      readOnly={rosterUploaded && nameLocked}
                      required
                    />
                    {rosterUploaded && nameLocked && <span className="field__hint">Matched to the course roster and locked.</span>}
                    {!rosterUploaded && <span className="field__hint">Enter your full name to be added to this class roster.</span>}
                  </div>
                  <div className="field">
                    <label htmlFor="web-course-code">Course code</label>
                    <input
                      id="web-course-code"
                      className="input"
                      placeholder="e.g. CS 301"
                      autoCapitalize="characters"
                      value={identity.courseCode}
                      onChange={(event) => setIdentity((current) => ({ ...current, courseCode: event.target.value.toUpperCase() }))}
                      required
                    />
                    <span className="field__hint">Type the course code shown on this page.</span>
                  </div>
                </div>

                <div className="webcheck-divider"><span>Step 2 · Verify location</span></div>

                <div className="webcheck-location-grid">
                  <div>
                    <div className="map-frame" style={{ minHeight: 230 }}>
                      <GeofenceMap
                        venueName={preview?.session.venueName || "Venue"}
                        building={preview?.session.venueBuilding}
                        radiusM={preview?.session.radiusM || 50}
                        distanceM={approximateDistance}
                        mode={mapMode}
                        studentName={identity.fullName || "You"}
                        showMeta={false}
                      />
                    </div>
                    <div className="inline--between" style={{ marginTop: 8 }}>
                      <span className="tiny muted">
                        {coords ? `Location captured · ±${Math.round(coords.accuracy)} m accuracy` : "Location not captured"}
                      </span>
                      {coords && <Badge tone={mapMode === "outside" ? "rejected" : mapMode === "weak" ? "flagged" : "verified"}>{mapMode}</Badge>}
                    </div>
                  </div>
                  <div className="stack--sm">
                    <Button type="button" variant="primary" icon="Location" loading={locating} onClick={requestGps}>
                      Use my current location
                    </Button>
                    <p className="tiny muted" style={{ lineHeight: 1.5 }}>
                      Allow precise location. If you are outside the geofence, the check-in will be rejected and you can try again closer to the room.
                    </p>
                    </div>
                </div>

                {locationError && <div className="notice notice--error">{locationError}</div>}
                {submitError && <div className="notice notice--error">{submitError}</div>}
                {(!isOnline || retryPending) && (
                  <div className="notice" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <span>
                      {!isOnline
                        ? "Offline - keep this tab open and your check-in will submit automatically when connection returns."
                        : retryInSeconds > 0
                          ? `Retrying check-in in ${retryInSeconds}s (attempt ${retryAttempt}/${maxRetries})...`
                          : "Still waiting for a stable connection. Tap retry when signal returns."}
                    </span>
                    {retryPending && (
                      <Button type="button" size="small" variant="primary" loading={submitting} onClick={retryNow}>
                        Retry now
                      </Button>
                    )}
                  </div>
                )}

                <div className="webcheck-submit">
                  <div className="notice" style={{ flex: 1 }}>
                    <Icon name="Flagged" size={15} />
                    <span>A valid scan inside the geofence is recorded immediately as attendance.</span>
                  </div>
                  <Button type="submit" variant="primary" size="big" loading={submitting} disabled={!coords || !preview?.tokenValid}>
                    Mark attendance
                  </Button>
                </div>
              </form>
            </>
          )}
        </section>

        <aside className="webcheck-aside">
          <div className="webcheck-aside__card">
            <div className="eyebrow">Why this page exists</div>
            <h3>Scanned with your camera?</h3>
            <p>
              The QR opens the camera check-in when the Acadience app is not installed. Identity details are checked
              against the enrolled roster before anything is recorded.
            </p>
          </div>
          <div className="webcheck-aside__card">
            <div className="eyebrow">Device check</div>
            <h3>One scan per device</h3>
            <p>
              A device that has already checked in or signed in as another student cannot be used for a second
              account. This is how Acadience deters shared-device proxy attendance.
            </p>
          </div>
          <div className="webcheck-aside__card">
            <div className="eyebrow">Integrity</div>
            <h3>Reviewed, not ignored</h3>
            <p>
              Camera check-ins are verified against the roster and geofence. GPS accuracy, distance and the
              identity match are all kept on the record.
            </p>
          </div>
        </aside>
      </main>
      <footer className="webcheck-foot">
        Acadience · Attendance, intelligently verified. · Dynamic QR + GPS geofencing
      </footer>
    </div>
  );
}



