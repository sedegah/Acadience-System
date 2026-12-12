import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";

interface CourseItem {
  id: number;
  code: string;
  name: string;
  level: number;
  enrolled: number;
  sessions?: number;
  lecturerName?: string | null;
  departmentName?: string | null;
  universityShort?: string;
}

export function CourseSettingsPage({ scope }: { scope: "lecturer" | "admin" }) {
  const { user } = useAuth();
  const { push } = useToast();
  const isAdmin = scope === "admin";
  const isPlatformAdmin = isAdmin && Boolean(user?.platformAdmin);

  const [courses, setCourses] = useState<CourseItem[] | null>(null);
  const [institutions, setInstitutions] = useState<{ id: number; name: string; shortName: string }[]>([]);
  const [universityId, setUniversityId] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [target, setTarget] = useState<CourseItem | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [deleting, setDeleting] = useState(false);

  const loadCourses = (selectedUniversityId = universityId) => {
    setError(null);
    if (isPlatformAdmin && !selectedUniversityId) {
      setCourses([]);
      return;
    }
    setCourses(null);
    const endpoint = isAdmin
      ? `/admin/courses${selectedUniversityId ? `?universityId=${encodeURIComponent(selectedUniversityId)}` : ""}`
      : "/lecturer/courses";
    api<{ courses: CourseItem[] }>(endpoint)
      .then((data) => setCourses(data.courses || []))
      .catch((err) => {
        setCourses([]);
        setError((err as Error).message);
      });
  };

  useEffect(() => {
    if (!isPlatformAdmin) return;
    api<{ tenants: { id: number; name: string; shortName: string }[] }>("/admin/platform")
      .then((data) => {
        const list = data.tenants || [];
        setInstitutions(list);
        if (list.length === 1) {
          setUniversityId(String(list[0].id));
        } else {
          setCourses([]);
        }
      })
      .catch((err) => setError((err as Error).message));
  }, [isPlatformAdmin]);

  useEffect(() => {
    loadCourses(universityId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, isPlatformAdmin, universityId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (courses || []).filter(
      (course) =>
        !q ||
        `${course.code} ${course.name} ${course.lecturerName || ""} ${course.departmentName || ""}`
          .toLowerCase()
          .includes(q),
    );
  }, [courses, query]);

  const confirmMatches = Boolean(
    target && confirmCode.trim().toUpperCase() === target.code.trim().toUpperCase(),
  );

  const handleDelete = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!target || !confirmMatches) return;
    setDeleting(true);
    try {
      const endpoint = isAdmin ? `/admin/courses/${target.id}/delete` : `/lecturer/courses/${target.id}/delete`;
      const result = await api<{ deleted: { code: string; name: string; enrolled: number; sessions: number } }>(
        endpoint,
        {
          method: "POST",
          body: { confirmCode: confirmCode.trim().toUpperCase() },
        },
      );
      push({
        title: `${result.deleted.code} deleted`,
        message: `Removed ${result.deleted.enrolled} enrolments and ${result.deleted.sessions} sessions.`,
        tone: "info",
      });
      setTarget(null);
      setConfirmCode("");
      loadCourses(universityId);
    } catch (err) {
      push({ title: "Could not delete course", message: (err as Error).message, tone: "error" });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page settings-page">
      <PageHeader
        eyebrow={isAdmin ? "Administration settings" : "Workspace settings"}
        title="Settings"
        subtitle="Dedicated workspace for sensitive course administration and permanent actions."
      />

      {error && <div className="notice notice--error">{error}</div>}

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">Workspace scope</div>
            <div className="card__sub">Permanent actions on this page are recorded in the institution audit log.</div>
          </div>
          <Badge tone="neutral" symbol={false}>
            {isPlatformAdmin ? "Platform admin" : isAdmin ? "Institution admin" : "Lecturer"}
          </Badge>
        </div>
        <div className="card__body">
          <div className="info-strip">
            <span className="info-chip">
              <Icon name="University" size={13} />
              <b>{user?.universityName || "Acadience"}</b>
            </span>
            <span className="info-chip">
              <Icon name="Course" size={13} />
              <b>{courses ? courses.length : "—"}</b> courses in view
            </span>
            <span className="info-chip">
              <Icon name="Integrity" size={13} />
              Audit trail active
            </span>
          </div>
        </div>
      </section>

      <section className="card danger-zone">
        <div className="card__head danger-zone__head">
          <div>
            <div className="danger-zone__eyebrow">
              <Icon name="Flagged" size={13} />
              Danger zone
            </div>
            <div className="card__title">Delete courses</div>
            <div className="card__sub">
              Deleting a course permanently removes its roster enrolments, attendance sessions and check-in records. Active sessions must be ended first.
            </div>
          </div>
        </div>

        <div className="card__body stack">
          <div className="danger-zone__controls">
            {isPlatformAdmin && (
              <div className="field" style={{ margin: 0, minWidth: 240, flex: "1 1 260px" }}>
                <label htmlFor="settings-institution">Institution</label>
                <select
                  id="settings-institution"
                  className="select"
                  value={universityId}
                  onChange={(event) => {
                    setUniversityId(event.target.value);
                    setQuery("");
                  }}
                >
                  <option value="">Choose an institution…</option>
                  {institutions.map((institution) => (
                    <option key={institution.id} value={institution.id}>
                      {institution.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field" style={{ margin: 0, flex: "1 1 260px" }}>
              <label htmlFor="settings-course-search">Find course</label>
              <input
                id="settings-course-search"
                className="input"
                placeholder="Search by course code, title or lecturer…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>

          {!courses ? (
            <LoadingBlock label="Loading courses" />
          ) : isPlatformAdmin && !universityId ? (
            <Empty compact title="Choose an institution" icon="University">
              Select an institution above to manage or delete its courses.
            </Empty>
          ) : !filtered.length ? (
            <Empty compact title={query ? "No matching courses" : "No courses available"} icon="Course">
              {query
                ? "Try a different search term."
                : isAdmin
                  ? "No courses have been created at this institution yet."
                  : "You have no courses assigned to your workspace."}
            </Empty>
          ) : (
            <div className="danger-list">
              {filtered.map((course) => (
                <div className="danger-row" key={course.id}>
                  <div className="danger-row__info">
                    <div className="danger-row__title">
                      <span className="danger-row__code">{course.code}</span>
                      <b>{course.name}</b>
                    </div>
                    <div className="danger-row__meta">
                      <span>Level {course.level}</span>
                      <span>·</span>
                      <span>{course.enrolled} enrolled</span>
                      {course.sessions != null && (
                        <>
                          <span>·</span>
                          <span>{course.sessions} {course.sessions === 1 ? "session" : "sessions"}</span>
                        </>
                      )}
                      {isAdmin && course.lecturerName && (
                        <>
                          <span>·</span>
                          <span>{course.lecturerName}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <Button
                    size="small"
                    variant="danger"
                    icon="Rejected"
                    onClick={() => {
                      setTarget(course);
                      setConfirmCode("");
                    }}
                  >
                    Delete course
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <Modal
        open={Boolean(target)}
        onClose={() => {
          if (deleting) return;
          setTarget(null);
          setConfirmCode("");
        }}
        title={target ? `Delete ${target.code}?` : "Delete course"}
        subtitle="This action cannot be undone."
        footer={
          <>
            <Button
              disabled={deleting}
              onClick={() => {
                setTarget(null);
                setConfirmCode("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              disabled={!confirmMatches}
              onClick={() => (document.getElementById("delete-course-form") as HTMLFormElement | null)?.requestSubmit()}
            >
              Permanently delete
            </Button>
          </>
        }
      >
        {target && (
          <form id="delete-course-form" className="stack" onSubmit={handleDelete}>
            <div className="notice notice--error">
              <Icon name="Flagged" size={16} />
              <span>
                Deleting <b>{target.code} · {target.name}</b> will permanently erase{" "}
                <b>{target.enrolled}</b> student enrolment{target.enrolled === 1 ? "" : "s"}
                {target.sessions != null
                  ? ` and ${target.sessions} attendance session${target.sessions === 1 ? "" : "s"} with all check-in records`
                  : " and all associated attendance sessions and check-in records"}
                .
              </span>
            </div>

            <div className="field">
              <label htmlFor="confirm-course-code">
                Type <b>{target.code}</b> to confirm
              </label>
              <input
                id="confirm-course-code"
                className="input"
                autoCapitalize="characters"
                autoComplete="off"
                placeholder={target.code}
                value={confirmCode}
                onChange={(event) => setConfirmCode(event.target.value.toUpperCase())}
                required
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
