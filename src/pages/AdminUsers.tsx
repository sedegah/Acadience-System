import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { CourseMetrics } from "../types";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  LoadingBlock,
  Modal,
  PageHeader,
  useToast,
} from "../components/ui";
import { Icon } from "../components/Icon";

interface AdminUser {
  id: number;
  fullName: string;
  email: string;
  role: "student" | "lecturer" | "admin";
  studentId: string | null;
  staffId: string | null;
  verified: boolean;
  departmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  avatarColor: string;
  active: boolean;
  createdAt: string;
  courseCount: number;
  title: string | null;
  deviceLabel: string | null;
  deviceId: string | null;
}

interface Department {
  id: number;
  name: string;
  code: string;
  course_count?: number;
  user_count?: number;
}

interface EnrollmentData {
  courses: {
    id: number;
    code: string;
    name: string;
    level: number;
    enrolled: number;
    department_name?: string;
    department_code?: string;
  }[];
  students: { id: number; fullName: string; studentId: string; email: string }[];
}

export function AdminUsersPage() {
  const { user: signedInUser } = useAuth();
  const platform = Boolean(signedInUser?.platformAdmin);
  const { push } = useToast();
  const navigate = useNavigate();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [institutions, setInstitutions] = useState<{ id: number; name: string; shortName: string; logoUrl?: string | null }[]>([]);
  const [universityId, setUniversityId] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [enrollment, setEnrollment] = useState<EnrollmentData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<"all" | "student" | "lecturer" | "admin">("all");
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ fullName: string; email: string; temporaryPassword: string } | null>(null);
  const [enrollCourse, setEnrollCourse] = useState("");
  const [enrollStudent, setEnrollStudent] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [rosterFile, setRosterFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ importedCount: number; skippedCount: number; createdAccounts?: number } | null>(null);
  const [searchParams] = useSearchParams();
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: "",
    email: "",
    role: "student" as "student" | "lecturer" | "admin",
    departmentId: "",
    studentId: "",
    title: "",
    verified: true,
    active: true,
    password: "",
  });
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    role: "student" as "student" | "lecturer" | "admin",
    departmentId: "",
    studentId: "",
    staffId: "",
    title: "Dr.",
    password: "Acadience123!",
  });

  const load = (targetUniversityId = universityId) => {
    setError(null);
    if (platform && !targetUniversityId) {
      setUsers([]);
      return;
    }
    const scopedQuery = targetUniversityId ? `?universityId=${encodeURIComponent(targetUniversityId)}` : "";
    Promise.all([
      api<{ users: AdminUser[] }>(`/admin/users${scopedQuery}`),
      api<{ departments: Department[] }>(`/admin/departments${scopedQuery}`),
      api<EnrollmentData>(`/admin/enrollments${scopedQuery}`),
    ])
      .then(([userData, departmentData, enrollmentData]) => {
        setUsers(userData.users);
        setDepartments(departmentData.departments);
        setEnrollment(enrollmentData);
        setForm((current) => ({
          ...current,
          departmentId: departmentData.departments.some((d) => String(d.id) === current.departmentId)
            ? current.departmentId
            : String(departmentData.departments[0]?.id || ""),
        }));
        setEnrollCourse((current) =>
          enrollmentData.courses.some((c) => String(c.id) === current)
            ? current
            : String(enrollmentData.courses[0]?.id || ""),
        );
        setEnrollStudent((current) =>
          enrollmentData.students.some((s) => String(s.id) === current)
            ? current
            : String(enrollmentData.students[0]?.id || ""),
        );
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(() => {
    if (!platform) return;
    api<{ tenants: { id: number; name: string; shortName: string; logoUrl?: string | null }[] }>("/admin/platform")
      .then((data) => {
        setInstitutions(data.tenants || []);
        const requested = Number(searchParams.get("universityId"));
        if (requested) setUniversityId(String(requested));
        else if (data.tenants?.length === 1) setUniversityId(String(data.tenants[0].id));
        else if (!universityId) setUsers([]);
      })
      .catch((err) => setError((err as Error).message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform]);

  useEffect(() => {
    if (!platform || universityId) load(universityId);
    else setUsers([]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, universityId]);

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = query.toLowerCase().trim();
    return users.filter((user) => {
      if (roleFilter !== "all" && user.role !== roleFilter) return false;
      return (
        !q ||
        user.fullName.toLowerCase().includes(q) ||
        user.email.toLowerCase().includes(q) ||
        (user.studentId || "").toLowerCase().includes(q) ||
        (user.staffId || "").toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, query]);

  const counts = useMemo(() => ({
    all: users?.length || 0,
    student: users?.filter((user) => user.role === "student").length || 0,
    lecturer: users?.filter((user) => user.role === "lecturer").length || 0,
    admin: users?.filter((user) => user.role === "admin").length || 0,
  }), [users]);

  const departmentGroups = useMemo(() => {
    const definitions = [
      { key: "admin", code: "DEV", name: "Platform team", role: "admin" as const },
      { key: "lecturer", code: "LEC", name: "Lecturers", role: "lecturer" as const },
      { key: "student", code: "STU", name: "Students", role: "student" as const },
    ];
    return definitions
      .map((definition) => ({
        ...definition,
        users: filtered.filter((user) => user.role === definition.role),
      }))
      .filter((group) => group.users.length > 0);
  }, [filtered]);

  const courseDepartmentGroups = useMemo(() => {
    const courses = enrollment?.courses || [];
    const map = new Map<string, { code: string; name: string; courses: EnrollmentData["courses"] }>();
    for (const course of courses) {
      const code = course.department_code || "—";
      const group = map.get(code) || {
        code,
        name: course.department_name || "Unassigned department",
        courses: [],
      };
      group.courses.push(course);
      map.set(code, group);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [enrollment]);

  const createUser = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setCreated(null);
    try {
      const data = await api<{ user: AdminUser & { temporaryPassword: string } }>("/admin/users", {
        method: "POST",
        body: {
          ...form,
          staffId: null,
          departmentId: form.role === "admin" ? null : form.departmentId ? Number(form.departmentId) : null,
        },
      });
      setCreated({
        fullName: data.user.fullName,
        email: data.user.email,
        temporaryPassword: data.user.temporaryPassword,
      });
      push({ title: "User created", message: `${data.user.fullName} can now sign in with the temporary password.`, tone: "success" });
      load();
    } catch (err) {
      push({ title: "Could not create user", message: (err as Error).message, tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (user: AdminUser) => {
    setEditing(user);
    setEditForm({
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId ? String(user.departmentId) : "",
      studentId: user.studentId || "",
      title: user.title || "",
      verified: Boolean(user.verified ?? true),
      active: Boolean(user.active),
      password: "",
    });
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setEditBusy(true);
    try {
      await api(`/admin/users/${editing.id}`, {
        method: "PATCH",
        body: {
          ...editForm,
          departmentId: editForm.role === "admin" ? null : editForm.departmentId ? Number(editForm.departmentId) : null,
          password: editForm.password || undefined,
        },
      });
      push({ title: "User updated", message: `${editForm.fullName} was updated.`, tone: "success" });
      setEditing(null);
      load();
    } catch (err) {
      push({ title: "Could not update user", message: (err as Error).message, tone: "error" });
    } finally {
      setEditBusy(false);
    }
  };

  const toggleUser = async (user: AdminUser) => {
    try {
      await api(`/admin/users/${user.id}`, { method: "PATCH", body: { active: !user.active } });
      push({ title: user.active ? "User deactivated" : "User reactivated", message: user.fullName, tone: "info" });
      load();
    } catch (err) {
      push({ title: "Could not update user", message: (err as Error).message, tone: "error" });
    }
  };

  const resetDevice = async (user: AdminUser) => {
    try {
      await api(`/admin/users/${user.id}/device`, { method: "DELETE" });
      push({
        title: "Device link reset",
        message: `${user.fullName} can link one new device at their next sign-in.`,
        tone: "success",
      });
      load();
    } catch (err) {
      push({ title: "Could not reset device", message: (err as Error).message, tone: "error" });
    }
  };

  const enrol = async (event: FormEvent) => {
    event.preventDefault();
    if (!enrollCourse || !enrollStudent) return;
    setEnrolling(true);
    try {
      await api("/admin/enrollments", {
        method: "POST",
        body: { courseId: Number(enrollCourse), studentId: Number(enrollStudent) },
      });
      push({ title: "Student enrolled", message: "The course roster has been updated.", tone: "success" });
      load();
    } catch (err) {
      push({ title: "Could not enrol student", message: (err as Error).message, tone: "error" });
    } finally {
      setEnrolling(false);
    }
  };

  useEffect(() => {
    if (!users) return;
    const editId = Number(searchParams.get("edit"));
    if (editId) {
      const user = users.find((entry) => entry.id === editId);
      if (user) openEdit(user);
    }
    if (searchParams.get("add") === "1") setAddOpen(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, searchParams]);

  const roleLabel = (role: AdminUser["role"]) => (role === "admin" ? "Administrator" : role === "lecturer" ? "Lecturer" : "Student");

  const importRosterFile = async (event: FormEvent) => {
    event.preventDefault();
    if (!enrollCourse || !rosterFile) return;
    setImporting(true);
    setImportResult(null);
    try {
      const fileBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("The document could not be read."));
        reader.readAsDataURL(rosterFile);
      });
      const result = await api<{ importedCount: number; skippedCount: number; createdAccounts?: number }>(
        `/lecturer/courses/${enrollCourse}/import`,
        { method: "POST", body: { fileBase64, filename: rosterFile.name } },
      );
      setImportResult(result);
      setRosterFile(null);
      push({
        title: "Roster imported",
        message: `${result.importedCount} students added${result.createdAccounts ? `, ${result.createdAccounts} new records` : ""}.`,
        tone: "success",
      });
      load();
    } catch (err) {
      push({ title: "Import failed", message: (err as Error).message, tone: "error" });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow={platform ? "Institution directory" : "Institution directory"}
        title="Users & enrolment"
        subtitle={platform ? "Choose an institution, then search its lecturers and enter their workspaces." : "Students, lecturers and administrators in your institution."}
        actions={!platform ? (
          <Button variant="primary" icon="Students" onClick={() => { setAddOpen(true); setCreated(null); }}>
            Add user
          </Button>
        ) : undefined}
      />

      {platform && (
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <div className="inline" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <div className="field" style={{ flex: "1 1 320px", margin: 0 }}>
              <label htmlFor="admin-institution-filter">Institution</label>
              <select
                id="admin-institution-filter"
                className="select"
                value={universityId}
                onChange={(event) => {
                  const next = event.target.value;
                  setUniversityId(next);
                  setRoleFilter("all");
                  setQuery("");
                  if (next) load(next);
                }}
              >
                <option value="">Choose an institution…</option>
                {institutions.map((institution) => (
                  <option key={institution.id} value={institution.id}>{institution.name}</option>
                ))}
              </select>
            </div>
            {universityId && (
              <div className="tiny muted">
                Showing users only at {institutions.find((institution) => String(institution.id) === universityId)?.name}.
              </div>
            )}
          </div>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Total users</span><span className="stat__icon"><Icon name="Students" size={14} /></span></div><div><div className="stat__value">{counts.all}</div><div className="stat__meta">Across all roles</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Students</span><span className="stat__icon"><Icon name="Profile" size={14} /></span></div><div><div className="stat__value">{counts.student}</div><div className="stat__meta">{enrollment?.courses.length || 0} courses available</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Lecturers</span><span className="stat__icon"><Icon name="Course" size={14} /></span></div><div><div className="stat__value">{counts.lecturer}</div><div className="stat__meta">Teaching on the platform</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Courses</span><span className="stat__icon"><Icon name="Course" size={14} /></span></div><div><div className="stat__value">{enrollment?.courses.length || 0}</div><div className="stat__meta">Across the platform</div></div></div>
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      <div className="inline--between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="tabs">
          {([["all", "All"], ["student", "Students"], ["lecturer", "Lecturers"], ["admin", "Admins"]] as ["all" | "student" | "lecturer" | "admin", string][]).map(([value, label]) => (
            <button key={value} className={roleFilter === value ? "is-active" : ""} onClick={() => setRoleFilter(value)}>
              {label} {counts[value] > 0 && <span style={{ opacity: 0.65 }}>{counts[value]}</span>}
            </button>
          ))}
        </div>
        <div className="search-box">
          <Icon name="Search" size={15} />
          <input className="input" placeholder="Search name, email or ID…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      </div>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">Platform users</div>
            <div className="card__sub">Everyone using Acadience, grouped by role</div>
          </div>
          <Badge tone="neutral" symbol={false}>{filtered.length} users</Badge>
        </div>
        {!users ? <LoadingBlock label="Loading users" /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>User</th><th>Role</th><th>Courses</th><th>Status</th><th /></tr></thead>
              <tbody>
                {departmentGroups.length ? departmentGroups.map((group) => (
                  <Fragment key={group.key}>
                    <tr className="group-row">
                      <td colSpan={5}>
                        <div className="table-group-head">
                          <span className="table-group-head__code">{group.code}</span>
                          <span className="table-group-head__name">{group.name}</span>
                          <span className="table-group-head__count">
                            {group.users.length} {group.users.length === 1 ? "person" : "people"}
                            {group.key !== "admin" && (
                              <>
                                {" "}· {group.users.filter((user) => user.role === "student").length} students · {group.users.filter((user) => user.role === "lecturer").length} lecturers
                              </>
                            )}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {group.users.map((user) => (
                      <tr key={user.id}>
                        <td>
                          <div className="cell-person">
                            <Avatar name={user.fullName} color={user.avatarColor} size="sm" />
                            <div>
                              <b>{user.title ? `${user.title} ` : ""}{user.fullName}</b>
                              <span>{user.email}</span>
                              {user.role === "student" && user.deviceLabel && (
                                <span className="device-note">Device: {user.deviceLabel}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td><Badge tone={user.role === "admin" ? "rejected" : user.role === "lecturer" ? "verified" : "neutral"} symbol={false}>{roleLabel(user.role)}</Badge></td>
                        <td>{user.role === "student" ? user.courseCount : user.role === "lecturer" ? "Teaching" : "Platform"}</td>
                        <td><Badge tone={user.active ? "neutral" : "rejected"} symbol={false}>{user.active ? "Active" : "Inactive"}</Badge></td>
                        <td>
                          <div className="table-actions">
                            <Button size="small" onClick={() => navigate(`/admin/users/${user.id}`)}>Manage</Button>
                            {user.role !== "admin" && <Button size="small" variant="primary" onClick={() => navigate(`/admin/users/${user.id}`)}>Open workspace</Button>}
                            {user.role === "student" && user.deviceLabel && (
                              <Button size="small" onClick={() => resetDevice(user)} title="Allow this student to link a new device">
                                Reset device
                              </Button>
                            )}
                            <Button size="small" onClick={() => toggleUser(user)} disabled={user.role === "admin"}>
                              {user.active ? "Deactivate" : "Reactivate"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                )) : <tr><td colSpan={6} className="table-empty">No users match this view.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card__head">
          <div>
            <div className="card__title">Bulk roster import</div>
            <div className="card__sub">Upload a PDF, Word or Excel document with student names and IDs/emails</div>
          </div>
          <Badge tone="neutral" symbol={false}>Lecturer + admin</Badge>
        </div>
        <form className="card__body stack" onSubmit={importRosterFile}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="import-course">Course to populate</label>
              <select id="import-course" className="select" value={enrollCourse} onChange={(event) => setEnrollCourse(event.target.value)}>
                {enrollment?.courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.code} · {course.name} ({course.enrolled})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="admin-roster-file">Roster document</label>
              <input
                id="admin-roster-file"
                className="input"
                type="file"
                accept=".pdf,.docx,.xlsx,.xls,.csv"
                onChange={(event) => setRosterFile(event.target.files?.[0] || null)}
              />
              <span className="field__hint">Students without an account are created as unverified roster records.</span>
            </div>
          </div>
          {importResult && (
            <div className="notice">
              <Icon name="Verified" size={15} />
              <span>
                <b>{importResult.importedCount} students added.</b>{" "}
                {importResult.createdAccounts ? `${importResult.createdAccounts} new records created. ` : ""}
                {importResult.skippedCount} skipped. Absences will appear in session review after the first session.
              </span>
            </div>
          )}
          <div className="inline--between">
            <span className="tiny muted">PDF, DOCX, XLSX or CSV · up to 500 students · 12 MB</span>
            <Button type="submit" variant="primary" icon="Import CSV" loading={importing} disabled={!rosterFile || !enrollCourse}>
              Import roster
            </Button>
          </div>
        </form>
      </section>

      <div className="grid grid--2">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Enrol a student</div><div className="card__sub">Add an existing student to a course roster</div></div>
            <Icon name="Import CSV" size={18} />
          </div>
          <form className="card__body stack" onSubmit={enrol}>
            <div className="field">
              <label htmlFor="enrol-student">Student</label>
              <select id="enrol-student" className="select" value={enrollStudent} onChange={(event) => setEnrollStudent(event.target.value)}>
                {enrollment?.students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.studentId}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="enrol-course">Course</label>
              <select id="enrol-course" className="select" value={enrollCourse} onChange={(event) => setEnrollCourse(event.target.value)}>
                {enrollment?.courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name} ({course.enrolled})</option>)}
              </select>
            </div>
            <Button type="submit" variant="primary" loading={enrolling} icon="Students">Enrol student</Button>
          </form>
        </section>

        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Course rosters</div><div className="card__sub">Enrolment totals by course</div></div>
            <Badge tone="neutral" symbol={false}>{enrollment?.courses.length || 0}</Badge>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Course</th><th>Level</th><th>Enrolled</th></tr></thead>
              <tbody>
                {(enrollment?.courses || []).map((course) => (
                  <tr key={course.id}>
                    <td><b>{course.code}</b> <span className="muted tiny">{course.name}</span></td>
                    <td>{course.level}</td>
                    <td><b>{course.enrolled}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Edit ${editing.fullName}` : "Edit user"}
        subtitle="Update account details, repair access or set a new temporary password."
        wide
        footer={
          <>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" loading={editBusy} onClick={() => (document.getElementById("edit-user-form") as HTMLFormElement | null)?.requestSubmit()}>
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-user-form" className="auth-form" onSubmit={saveEdit}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="edit-user-name">Full name</label>
              <input id="edit-user-name" className="input" value={editForm.fullName} onChange={(event) => setEditForm((current) => ({ ...current, fullName: event.target.value }))} required />
            </div>
            <div className="field">
              <label htmlFor="edit-user-email">Email</label>
              <input id="edit-user-email" className="input" type="email" value={editForm.email} onChange={(event) => setEditForm((current) => ({ ...current, email: event.target.value }))} required />
            </div>
            <div className="field">
              <label htmlFor="edit-user-role">Role</label>
              <select id="edit-user-role" className="select" value={editForm.role} disabled={editing?.role === "admin"} onChange={(event) => setEditForm((current) => ({ ...current, role: event.target.value as typeof editForm.role, departmentId: "" }))}>
                <option value="student">Student</option>
                <option value="lecturer">Lecturer</option>
                {editing?.role === "admin" && <option value="admin">Platform administrator</option>}
              </select>
            </div>
            {editForm.role !== "admin" && (
              <div className="field">
                <label htmlFor="edit-user-dept">Department</label>
                <select id="edit-user-dept" className="select" value={editForm.departmentId} onChange={(event) => setEditForm((current) => ({ ...current, departmentId: event.target.value }))}>
                  <option value="">Keep current / unassigned</option>
                  {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
                </select>
              </div>
            )}
            {editForm.role === "student" && (
              <div className="field">
                <label htmlFor="edit-user-student-id">Student ID</label>
                <input id="edit-user-student-id" className="input" value={editForm.studentId} onChange={(event) => setEditForm((current) => ({ ...current, studentId: event.target.value }))} />
              </div>
            )}
            {editForm.role === "lecturer" && (
              <div className="field">
                <label htmlFor="edit-user-title">Title</label>
                <input id="edit-user-title" className="input" value={editForm.title} onChange={(event) => setEditForm((current) => ({ ...current, title: event.target.value }))} />
              </div>
            )}
            <div className="field">
              <label htmlFor="edit-user-password">New password (optional)</label>
              <input id="edit-user-password" className="input" type="text" placeholder="Leave blank to keep current" value={editForm.password} onChange={(event) => setEditForm((current) => ({ ...current, password: event.target.value }))} />
            </div>
          </div>
          <div className="inline" style={{ gap: 20 }}>
            <label className="inline" style={{ gap: 7 }}><input type="checkbox" checked={editForm.active} onChange={(event) => setEditForm((current) => ({ ...current, active: event.target.checked }))} /> Account active</label>
            <label className="inline" style={{ gap: 7 }}><input type="checkbox" checked={editForm.verified} onChange={(event) => setEditForm((current) => ({ ...current, verified: event.target.checked }))} /> Verified</label>
          </div>
        </form>
      </Modal>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a user"
        subtitle="Accounts are created with a temporary password."
        footer={
          created ? (
            <Button variant="primary" onClick={() => setAddOpen(false)}>Done</Button>
          ) : (
            <>
              <Button onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button variant="primary" loading={saving} onClick={() => (document.getElementById("add-user-form") as HTMLFormElement | null)?.requestSubmit()}>
                Create user
              </Button>
            </>
          )
        }
      >
        {created ? (
          <div className="stack">
            <div className="notice">
              <Icon name="Verified" size={16} />
              <span><b>{created.fullName}</b> has been added to Acadience.</span>
            </div>
            <div className="kv"><span>Email</span><b>{created.email}</b></div>
            <div className="kv"><span>Temporary password</span><b className="mono">{created.temporaryPassword}</b></div>
            <div className="notice notice--plain">
              Share these credentials securely. The user can change the password after signing in.
            </div>
          </div>
        ) : (
          <form id="add-user-form" className="auth-form" onSubmit={createUser}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="new-user-name">Full name</label>
                <input id="new-user-name" className="input" value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} required />
              </div>
              <div className="field">
                <label htmlFor="new-user-email">Email</label>
                <input id="new-user-email" className="input" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} required />
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="new-user-role">Role</label>
                <select id="new-user-role" className="select" value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as typeof form.role }))}>
                  <option value="student">Student</option>
                  <option value="lecturer">Lecturer</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              {form.role !== "admin" && (
                <div className="field">
                  <label htmlFor="new-user-dept">Department</label>
                  <select id="new-user-dept" className="select" value={form.departmentId} onChange={(event) => setForm((current) => ({ ...current, departmentId: event.target.value }))}>
                    {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
                  </select>
                </div>
              )}
            </div>
            {form.role === "admin" && (
              <div className="notice">
                <Icon name="Integrity" size={15} />
                <span>Platform administrators have access across Acadience and are not linked to a department.</span>
              </div>
            )}
            <div className="form-grid">
              {form.role === "student" && (
                <div className="field">
                  <label htmlFor="new-user-id">Student ID</label>
                  <input id="new-user-id" className="input" value={form.studentId} onChange={(event) => setForm((current) => ({ ...current, studentId: event.target.value }))} />
                </div>
              )}
              <div className="field">
                <label htmlFor="new-user-password">Temporary password</label>
                <input id="new-user-password" className="input" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} minLength={8} required />
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

