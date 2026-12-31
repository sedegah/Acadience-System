import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";

interface Course {
  id: number;
  code: string;
  name: string;
  level: number;
  enrolled: number;
  lecturerName?: string | null;
  universityId?: number;
  universityShort?: string;
  archivedAt?: string | null;
}

interface Student {
  id: number;
  fullName: string;
  email: string;
  studentId: string;
  verified: number | boolean;
  active: number | boolean;
}

interface Roster {
  course: Course & { lecturerName: string | null };
  enrolled: Student[];
  available: Student[];
}

export function AdminClassesPage() {
  const { user } = useAuth();
  const platform = Boolean(user?.platformAdmin);
  const { push } = useToast();
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [institutions, setInstitutions] = useState<{ id: number; name: string; shortName: string; logoUrl?: string | null }[]>([]);
  const [universityId, setUniversityId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Course | null>(null);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archivingSemester, setArchivingSemester] = useState(false);

  const load = (targetUniversityId = universityId) => {
    setError(null);
    if (platform && !targetUniversityId) {
      setCourses([]);
      return;
    }
    setCourses(null);
    const qs = targetUniversityId ? `?universityId=${encodeURIComponent(targetUniversityId)}` : "";
    api<{ courses: Course[] }>(`/admin/courses${qs}`)
      .then((data) => setCourses(data.courses))
      .catch((err) => {
        setCourses([]);
        setError((err as Error).message);
      });
  };

  useEffect(() => {
    if (!platform) return;
    api<{ tenants: { id: number; name: string; shortName: string; logoUrl?: string | null }[] }>("/admin/platform")
      .then((data) => {
        setInstitutions(data.tenants || []);
        if (data.tenants?.length === 1) {
          setUniversityId(String(data.tenants[0].id));
        } else {
          setCourses([]);
        }
      })
      .catch((err) => setError((err as Error).message));
  }, [platform]);

  useEffect(() => {
    load(universityId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, universityId]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const selectedInstitution = useMemo(
    () => institutions.find((institution) => String(institution.id) === universityId) || null,
    [institutions, universityId],
  );

  return (courses || []).filter((course) => !q || `${course.code} ${course.name} ${course.lecturerName || ""}`.toLowerCase().includes(q));
  }, [courses, query]);

  const byLecturer = useMemo(() => {
    const groups = new Map<string, Course[]>();
    for (const course of filtered) {
      const key = course.lecturerName || "Unassigned lecturer";
      groups.set(key, [...(groups.get(key) || []), course]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const openRoster = async (course: Course) => {
    setSelected(course);
    setRoster(null);
    setPicked([]);
    try {
      const data = await api<Roster>(`/admin/courses/${course.id}/roster`);
      setRoster(data);
    } catch (err) {
      push({ title: "Could not load roster", message: (err as Error).message, tone: "error" });
    }
  };

  const addStudents = async () => {
    if (!selected || !picked.length) return;
    setBusy(true);
    try {
      const result = await api<{ added: number }>(`/admin/courses/${selected.id}/students`, {
        method: "POST",
        body: { studentIds: picked },
      });
      push({ title: "Roster updated", message: `${result.added} student${result.added === 1 ? "" : "s"} added.`, tone: "success" });
      await openRoster(selected);
      load();
    } catch (err) {
      push({ title: "Could not add students", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const removeStudent = async (student: Student) => {
    if (!selected) return;
    setBusy(true);
    try {
      await api(`/admin/enrollments/${selected.id}/${student.id}`, { method: "DELETE" });
      push({ title: "Student removed", message: `${student.fullName} was removed from ${selected.code}.`, tone: "info" });
      await openRoster(selected);
      load();
    } catch (err) {
      push({ title: "Could not remove student", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const archiveSemester = async () => {
    setArchivingSemester(true);
    try {
      const qs = universityId ? `?universityId=${encodeURIComponent(universityId)}` : "";
      const result = await api<{ archivedCourses: number; endedSessions: number }>(`/admin/semester/archive${qs}`, {
        method: "POST",
      });
      push({
        title: "Semester archived",
        message: `Archived ${result.archivedCourses} course${result.archivedCourses === 1 ? "" : "s"} and closed ${result.endedSessions} live session${result.endedSessions === 1 ? "" : "s"}.`,
        tone: "success",
      });
      setArchiveOpen(false);
      load(universityId);
    } catch (err) {
      push({ title: "Could not archive semester", message: (err as Error).message, tone: "error" });
    } finally {
      setArchivingSemester(false);
    }
  };

  const restoreCourse = async (course: Course) => {
    try {
      await api(`/admin/courses/${course.id}/unarchive`, { method: "POST" });
      push({ title: "Course restored", message: `${course.code} is active again.`, tone: "info" });
      load(universityId);
    } catch (err) {
      push({ title: "Could not restore course", message: (err as Error).message, tone: "error" });
    }
  };

  const selectedInstitution = useMemo(
    () => institutions.find((institution) => String(institution.id) === universityId) || null,
    [institutions, universityId],
  );
  const activeCount = (courses || []).filter((c) => !c.archivedAt).length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Platform management"
        title="Classes & rosters"
        subtitle="See every class on the platform and populate rosters for lecturers."
        actions={
          (!platform || universityId) && activeCount > 0 ? (
            <Button onClick={() => setArchiveOpen(true)}>
              End semester & archive ({activeCount})
            </Button>
          ) : undefined
        }
      />

      <Modal
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title="End semester & archive active courses?"
        subtitle="All active courses will become read-only. Past attendance records, reports, and audit logs remain preserved and exportable."
        footer={
          <>
            <Button onClick={() => setArchiveOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={archivingSemester} onClick={archiveSemester}>
              Archive {activeCount} course{activeCount === 1 ? "" : "s"}
            </Button>
          </>
        }
      >
        <div className="notice">
          <Icon name="Integrity" size={16} />
          <span>
            Active sessions will be ended and lecturers will start the next semester with a clean active course list. Individual courses can be restored at any time.
          </span>
        </div>
      </Modal>

      {error && <div className="notice notice--error">{error}</div>}

      {platform && (
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div className="field" style={{ margin: 0, maxWidth: 480 }}>
            <label htmlFor="classes-institution">Institution</label>
            <div className="inline" style={{ gap: 10 }}>
              {selectedInstitution && (
                <span className="tenant-mark" style={{ flex: "none" }}>
                  {selectedInstitution.logoUrl ? <img src={selectedInstitution.logoUrl} alt="" /> : selectedInstitution.shortName}
                </span>
              )}
              <select
                id="classes-institution"
                className="select"
                style={{ flex: 1 }}
                value={universityId}
                onChange={(event) => {
                  setUniversityId(event.target.value);
                  setQuery("");
                }}
              >
                <option value="">Choose an institution…</option>
                {institutions.map((institution) => (
                  <option key={institution.id} value={institution.id}>{institution.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      <div className="inline--between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="tabs">
          <button className="is-active">All classes {courses ? `(${courses.length})` : ""}</button>
        </div>
        <div className="search-box">
          <Icon name="Search" size={15} />
          <input className="input" placeholder="Search course, class or lecturer…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      </div>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Classes</div><div className="card__sub">Grouped by institution, lecturer and course</div></div>
          <Badge tone="neutral" symbol={false}>{filtered.length} classes</Badge>
        </div>
        {!courses ? <LoadingBlock label="Loading classes" /> : !universityId && platform ? (
          <Empty compact title="Choose an institution" icon="University">Select a school to see its lecturers and classes.</Empty>
        ) : (
          <div className="stack">
            {byLecturer.length ? byLecturer.map(([lecturer, lecturerCourses]) => (
              <div key={lecturer} className="card" style={{ margin: 12 }}>
                <div className="card__head" style={{ paddingBottom: 8 }}>
                  <div><div className="card__title">{lecturer}</div><div className="card__sub">{lecturerCourses.length} class{lecturerCourses.length === 1 ? "" : "es"}</div></div>
                  {selectedInstitution && (
                    <Badge tone="neutral" symbol={false}>{selectedInstitution.shortName}</Badge>
                  )}
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Course</th><th>Level</th><th>Students</th><th /></tr></thead>
                    <tbody>
                      {lecturerCourses.map((course) => (
                        <tr key={course.id}>
                          <td>
                            <b>{course.code}</b> <span className="muted tiny">{course.name}</span>{" "}
                            {course.archivedAt && <Badge tone="neutral" symbol={false}>Archived</Badge>}
                          </td>
                          <td className="muted">{course.level}</td>
                          <td><b>{course.enrolled}</b></td>
                          <td>
                            <div className="inline" style={{ gap: 6 }}>
                              {course.archivedAt && (
                                <Button size="small" onClick={() => restoreCourse(course)}>Restore</Button>
                              )}
                              <Button size="small" icon="Students" onClick={() => openRoster(course)}>Manage roster</Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )) : <Empty compact title="No classes yet" icon="Course">Classes created by lecturers at this institution will appear here.</Empty>}
          </div>
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => { setSelected(null); setRoster(null); }}
        title={selected ? `${selected.code} roster` : "Class roster"}
        subtitle={selected ? `${selected.name} · ${selected.level} level` : ""}
        wide
        footer={<Button onClick={() => { setSelected(null); setRoster(null); }}>Close</Button>}
      >
        {!roster ? <LoadingBlock label="Loading roster" /> : (
          <div className="stack">
            <div className="inline--between">
              <b style={{ fontSize: 12 }}>Enrolled students</b>
              <Badge tone="neutral" symbol={false}>{roster.enrolled.length}</Badge>
            </div>
            {roster.enrolled.length ? roster.enrolled.map((student) => (
              <div className="audit-row" key={student.id} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
                <span className="audit-row__icon"><Icon name="Profile" size={15} /></span>
                <div className="audit-row__body">
                  <b>{student.fullName}</b>
                  <p>{student.studentId} · {student.email}</p>
                </div>
                <Button size="small" onClick={() => removeStudent(student)} disabled={busy}>Remove</Button>
              </div>
            )) : <Empty compact title="No students enrolled" />}

            <div className="field" style={{ marginTop: 8 }}>
              <label>Add students to this class</label>
              <div className="roster-picker">
                {roster.available.length ? roster.available.map((student) => (
                  <label key={student.id} className={`roster-option ${picked.includes(student.id) ? "is-selected" : ""}`}>
                    <input
                      type="checkbox"
                      checked={picked.includes(student.id)}
                      onChange={(event) =>
                        setPicked((current) => event.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id))
                      }
                    />
                    <span><b>{student.fullName}</b><em>{student.studentId} · {student.email}</em></span>
                  </label>
                )) : <p className="tiny muted">Every active student is already in this class.</p>}
              </div>
            </div>
            <div className="inline--between">
              <span className="tiny muted">{picked.length} selected</span>
              <Button variant="primary" icon="Students" loading={busy} disabled={!picked.length} onClick={addStudents}>
                Add to class
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
