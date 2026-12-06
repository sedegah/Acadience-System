import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { CourseMetrics } from "../types";
import { Button, Empty, LoadingBlock, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { GeofenceMap } from "../components/GeofenceMap";
import { getHighAccuracyPosition, locationErrorMessage } from "../lib/geolocation";

export function StartSessionPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { push } = useToast();
  const [courses, setCourses] = useState<CourseMetrics[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [courseId, setCourseId] = useState<string>(searchParams.get("courseId") || "");
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [radius, setRadius] = useState(user?.policies?.defaultRadiusM || 250);
  const [duration, setDuration] = useState(60);
  const [lateAfter, setLateAfter] = useState(user?.policies?.lateWindowMin || 10);
  const [refresh, setRefresh] = useState(user?.policies?.qrRefreshSeconds || 600);

  useEffect(() => {
    api<{ courses: CourseMetrics[] }>("/lecturer/courses")
      .then((courseData) => {
        setCourses(courseData.courses);
        if (!courseId && courseData.courses[0]) setCourseId(String(courseData.courses[0].id));
      })
      .catch((err) => setError((err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedCourse = useMemo(
    () => courses?.find((course) => String(course.id) === courseId),
    [courses, courseId],
  );
  const requestLocation = async () => {
    setLocationError(null);
    setLocating(true);
    try {
      const position = await getHighAccuracyPosition(8000);
      setCoords({ latitude: position.latitude, longitude: position.longitude, accuracy: position.accuracy });
    } catch (error) {
      setLocationError(locationErrorMessage(error));
    } finally {
      setLocating(false);
    }
  };

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCourse) return;
    if (!coords) {
      setLocationError("Capture your current location before starting the session.");
      return;
    }
    setStarting(true);
    try {
      const data = await api<{ session: { id: string } }>("/lecturer/sessions", {
        method: "POST",
        body: {
          courseId: selectedCourse.id,
          latitude: coords.latitude,
          longitude: coords.longitude,
          radiusM: radius,
          durationMin: duration,
          lateAfterMin: lateAfter,
          qrRefreshSeconds: refresh,
        },
      });
      push({ title: "Session started", message: "The rotating QR code is now live for students.", tone: "success" });
      navigate(`/lecturer/sessions/${data.session.id}/live`, { replace: true });
    } catch (err) {
      push({ title: "Session not started", message: (err as Error).message, tone: "error" });
    } finally {
      setStarting(false);
    }
  };

  if (!courses) {
    return (
      <div className="page">
        <PageHeader eyebrow="Attendance" title="Start attendance session" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading session setup" /></div>}
      </div>
    );
  }

  if (!courses.length) {
    return (
      <div className="page">
        <PageHeader eyebrow="Attendance" title="Start attendance session" />
        <div className="card">
          <Empty icon="Course" title="Create a course first" action={<Button variant="primary" onClick={() => navigate("/lecturer/courses")}>Go to courses</Button>}>
            Sessions belong to a course. Create one to build a roster before you start attendance.
          </Empty>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="inline" style={{ gap: 8 }}>
        <button className="btn btn--ghost btn--small" onClick={() => navigate("/lecturer/sessions")}>
          <Icon name="Schedule" size={14} /> Sessions
        </button>
        <span className="dim">/</span>
        <span className="tiny muted">New session</span>
      </div>
      <PageHeader
        eyebrow="Attendance session"
        title="New attendance session"
        subtitle="Start from wherever you are. Your current coordinates become the session geofence."
      />

      <form className="start-layout" onSubmit={start}>
        <div className="stack">
          <section className="card">
            <div className="card__head">
              <div><div className="card__title">Session setup</div><div className="card__sub">These settings apply only to this session.</div></div>
              <span className="badge badge--neutral">Step 1 of 2</span>
            </div>
            <div className="card__body stack">
              <div className="field">
                <label htmlFor="session-course">Course</label>
                <select id="session-course" className="select" value={courseId} onChange={(event) => setCourseId(event.target.value)}>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} · {course.name} ({course.enrolled} students)
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Session location</label>
                <div className="notice notice--plain">
                  <Icon name="Geofence" size={16} />
                  <span>
                    {coords
                      ? `Location captured · ±${coords.accuracy} m accuracy. Students within ${radius} m of you can check in.`
                      : "No venue needed. Capture your current GPS location to set the attendance geofence."}
                  </span>
                </div>
                <Button type="button" icon="Location" loading={locating} onClick={requestLocation}>
                  {coords ? "Refresh my location" : "Use my current location"}
                </Button>
                {locationError && <div className="notice notice--error">{locationError}</div>}
              </div>

              <div className="two-field-row">
                <div className="field">
                  <label htmlFor="session-radius">Geofence radius</label>
                  <div className="radius-output">
                    <b>{radius} m</b>
                    <span>students must be within this distance</span>
                  </div>
                  <input
                    id="session-radius"
                    type="range"
                    min={15}
                    max={300}
                    step={5}
                    value={radius}
                    onChange={(event) => setRadius(Number(event.target.value))}
                  />
                  <div className="range-ticks"><span>15 m</span><span>100 m</span><span>200 m</span><span>300 m</span></div>
                </div>
                <div className="field">
                  <label htmlFor="session-duration">Duration</label>
                  <div className="segmented">
                    {[30, 45, 60, 90].map((minutes) => (
                      <button key={minutes} type="button" className={duration === minutes ? "is-active" : ""} onClick={() => setDuration(minutes)}>
                        {minutes}m
                      </button>
                    ))}
                  </div>
                  <span className="field__hint">Session closes automatically after this window.</span>
                </div>
              </div>

              <div className="two-field-row">
                <div className="field">
                  <label htmlFor="late-after">Late after</label>
                  <select id="late-after" className="select" value={lateAfter} onChange={(event) => setLateAfter(Number(event.target.value))}>
                    {[5, 10, 15, 20].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="qr-refresh">QR refresh</label>
                  <select id="qr-refresh" className="select" value={refresh} onChange={(event) => setRefresh(Number(event.target.value))}>
                    {[300, 600, 900, 1200].map((seconds) => <option key={seconds} value={seconds}>Every {seconds / 60} minutes</option>)}
                  </select>
                </div>
              </div>

              <div className="start-summary">
                <div className="inline"><Icon name="Verified" size={15} /><b>What gets verified for every scan</b></div>
                <p>Signed rotating token · active session · course enrolment · GPS distance to your captured location · one accepted record per student.</p>
              </div>

              <div className="inline--between" style={{ gap: 8 }}>
                <Button type="button" onClick={() => navigate(-1)}>Cancel</Button>
                <Button type="submit" variant="primary" size="big" loading={starting} disabled={!coords} icon="Scan QR">
                  Start & generate QR
                </Button>
              </div>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <div className="card__head">
              <div><div className="card__title">Geofence preview</div><div className="card__sub">Your location · {radius} m radius</div></div>
              <span className="badge badge--verified">Ready</span>
            </div>
            <div className="card__body--tight">
              <GeofenceMap
                venueName="Your location"
                building={coords ? `±${coords.accuracy} m GPS accuracy` : "Capture GPS"}
                radiusM={radius}
                mode="venue"
                showMeta={false}
                className="map-frame--tall"
              />
            </div>
          </section>

          {selectedCourse && (
            <section className="card">
              <div className="card__head">
                <div><div className="card__title">{selectedCourse.code}</div><div className="card__sub">{selectedCourse.name}</div></div>
                <span className="badge badge--neutral">{selectedCourse.enrolled} enrolled</span>
              </div>
              <div className="card__body">
                <div className="kv"><span>Schedule</span><b>{selectedCourse.schedule || "Not set"}</b></div>
                <div className="kv"><span>Location</span><b>{coords ? "Your current GPS position" : "Not captured"}</b></div>
                <div className="kv"><span>Check-in window</span><b>{duration} minutes</b></div>
                <div className="kv"><span>Late after</span><b>{lateAfter} minutes</b></div>
                <div className="kv"><span>Code refresh</span><b>Every {refresh}s</b></div>
              </div>
            </section>
          )}

          <div className="notice">
            <Icon name="Geofence" size={16} />
            <span>GPS proves proximity, not presence inside a specific room. Use attendance review for uncertain readings — never silently mark them absent.</span>
          </div>
        </div>
      </form>
    </div>
  );
}



