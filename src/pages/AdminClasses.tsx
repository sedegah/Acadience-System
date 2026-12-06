import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";

interface Course {
  id: number;
  code: string;
  name: string;
  level: number;
  enrolled: number;
  lecturerName?: string | null;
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
  const { push } = useToast();
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Course | null>(null);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<{ courses: Course[] }>("/admin/enrollments")
      .then((data) => setCourses(data.courses))
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return (courses || []).filter((course) => !q || `${course.code} ${course.name} ${course.lecturerName || ""}`.toLowerCase().includes(q));
  }, [courses, query]);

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

  return (
    <div className="page">
      <PageHeader
        eyebrow="Platform management"
        title="Classes & rosters"
        subtitle="See every class on the platform and populate rosters for lecturers."
      />

      {error && <div className="notice notice--error">{error}</div>}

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
          <div><div className="card__title">All classes</div><div className="card__sub">Enrolment totals and roster access</div></div>
          <Badge tone="neutral" symbol={false}>{filtered.length} classes</Badge>
        </div>
        {!courses ? <LoadingBlock label="Loading classes" /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Course</th><th>Lecturer</th><th>Level</th><th>Students</th><th /></tr></thead>
              <tbody>
                {filtered.length ? filtered.map((course) => (
                  <tr key={course.id}>
                    <td><b>{course.code}</b> <span className="muted tiny">{course.name}</span></td>
                    <td className="muted">{course.lecturerName || "Unassigned"}</td>
                    <td className="muted">{course.level}</td>
                    <td><b>{course.enrolled}</b></td>
                    <td><Button size="small" icon="Students" onClick={() => openRoster(course)}>Manage roster</Button></td>
                  </tr>
                )) : <tr><td colSpan={5}><Empty compact title="No classes yet" icon="Course">Classes created by lecturers will appear here.</Empty></td></tr>}
              </tbody>
            </table>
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
