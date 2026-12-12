import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { homePathForRole, useAuth } from "../lib/auth";
import { Badge, Button, LoadingBlock, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import type { User } from "../types";

interface Department { id: number; name: string; code: string }
interface Device { deviceId: string; label: string; createdAt: string }
interface CourseRow { id: number; code: string; name: string; level: number; attended?: number }
interface Detail {
  user: User;
  devices: Device[];
  courses: CourseRow[];
  attendance: { total: number; attended: number; flagged: number; rate: number } | null;
}

export function AdminUserDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { startImpersonation } = useAuth();
  const { push } = useToast();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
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

  const load = () => {
    api<Detail>(`/admin/users/${id}`)
      .then(async (data) => {
        const deptQuery = data.user.universityId ? `?universityId=${encodeURIComponent(String(data.user.universityId))}` : "";
        const departmentData = await api<{ departments: Department[] }>(`/admin/departments${deptQuery}`);
        setDetail(data);
        setDepartments(departmentData.departments);
        setForm({
          fullName: data.user.fullName,
          email: data.user.email,
          role: data.user.role,
          departmentId: data.user.departmentId ? String(data.user.departmentId) : "",
          studentId: data.user.studentId || "",
          title: data.user.title || "",
          verified: Boolean(data.user.verified),
          active: Boolean(data.user.active),
          password: "",
        });
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, [id]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api(`/admin/users/${id}`, {
        method: "PATCH",
        body: {
          ...form,
          departmentId: form.role === "admin" ? null : form.departmentId ? Number(form.departmentId) : null,
          password: form.password || undefined,
        },
      });
      push({ title: "Account updated", message: `${form.fullName} has been updated.`, tone: "success" });
      setForm((current) => ({ ...current, password: "" }));
      load();
    } catch (err) {
      push({ title: "Could not update account", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const resetDevice = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      await api(`/admin/users/${detail.user.id}/device`, { method: "DELETE" });
      push({ title: "Device reset", message: "The student can now link a new device.", tone: "success" });
      load();
    } catch (err) {
      push({ title: "Could not reset device", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const impersonate = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      const data = await api<{ accessToken: string; user: User }>(`/admin/users/${detail.user.id}/impersonate`, { method: "POST" });
      startImpersonation(data.accessToken, data.user);
      navigate(homePathForRole(data.user.role), { replace: true });
    } catch (err) {
      push({ title: "Could not open user workspace", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (!detail) {
    return (
      <div className="page">
        <PageHeader eyebrow="Platform management" title="Account detail" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading account" /></div>}
      </div>
    );
  }

  const user = detail.user;
  return (
    <div className="page">
      <div className="inline" style={{ gap: 8 }}>
        <Link to="/admin/users" className="btn btn--ghost btn--small"><Icon name="Students" size={14} /> All users</Link>
        <span className="dim">/</span>
        <span className="tiny muted">{user.email}</span>
      </div>

      <PageHeader
        eyebrow={`${user.role} account`}
        title={user.fullName}
        subtitle={`${user.email} · joined ${new Date(user.createdAt || Date.now()).toLocaleDateString()}`}
        actions={
          <>
            {user.role !== "admin" && (
              <Button variant="primary" icon="Profile" loading={busy} onClick={impersonate}>Open user workspace</Button>
            )}
            <Button icon="Integrity" onClick={() => navigate("/admin/audit")}>Audit log</Button>
          </>
        }
      />

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Role</span><span className="stat__icon"><Icon name="Profile" size={14} /></span></div><div><div className="stat__value" style={{ fontSize: 21 }}>{user.role}</div><div className="stat__meta">Platform access level</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Status</span><span className="stat__icon"><Icon name="Verified" size={14} /></span></div><div><div className="stat__value" style={{ fontSize: 21 }}>{user.active ? "Active" : "Inactive"}</div><div className="stat__meta">{user.verified ? "Verified account" : "Unverified account"}</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Classes</span><span className="stat__icon"><Icon name="Course" size={14} /></span></div><div><div className="stat__value">{detail.courses.length}</div><div className="stat__meta">{user.role === "lecturer" ? "Teaching" : "Enrolled"}</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Attendance</span><span className="stat__icon"><Icon name="Analytics" size={14} /></span></div><div><div className="stat__value">{detail.attendance ? `${detail.attendance.rate}%` : "—"}</div><div className="stat__meta">{detail.attendance ? `${detail.attendance.attended}/${detail.attendance.total} records` : "Lecturer account"}</div></div></div>
      </div>

      <div className="grid grid--2">
        <section className="card">
          <div className="card__head"><div><div className="card__title">Account details</div><div className="card__sub">Edit the user’s account or repair access</div></div><Badge tone="neutral" symbol={false}>{user.role}</Badge></div>
          <form className="card__body stack" onSubmit={save}>
            <div className="form-grid">
              <div className="field"><label htmlFor="ud-name">Full name</label><input id="ud-name" className="input" value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} /></div>
              <div className="field"><label htmlFor="ud-email">Email</label><input id="ud-email" className="input" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} /></div>
              <div className="field"><label htmlFor="ud-role">Role</label><select id="ud-role" className="select" value={form.role} disabled={user.role === "admin"} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as typeof form.role, departmentId: "" }))}><option value="student">Student</option><option value="lecturer">Lecturer</option>{user.role === "admin" && <option value="admin">Platform administrator</option>}</select></div>
              {form.role !== "admin" && (
                <div className="field"><label htmlFor="ud-dept">Department</label><select id="ud-dept" className="select" value={form.departmentId} onChange={(event) => setForm((current) => ({ ...current, departmentId: event.target.value }))}><option value="">Unassigned</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}</select></div>
              )}
              {form.role === "student" && <div className="field"><label htmlFor="ud-student">Student ID</label><input id="ud-student" className="input" value={form.studentId} onChange={(event) => setForm((current) => ({ ...current, studentId: event.target.value }))} /></div>}
              {form.role === "lecturer" && <div className="field"><label htmlFor="ud-title">Title</label><input id="ud-title" className="input" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} /></div>}
              <div className="field"><label htmlFor="ud-password">Set temporary password</label><input id="ud-password" className="input" type="text" placeholder="Leave blank to keep current" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} /></div>
            </div>
            <div className="inline" style={{ gap: 20 }}>
              <label className="inline" style={{ gap: 7 }}><input type="checkbox" checked={form.active} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} /> Active</label>
              <label className="inline" style={{ gap: 7 }}><input type="checkbox" checked={form.verified} onChange={(event) => setForm((current) => ({ ...current, verified: event.target.checked }))} /> Verified</label>
            </div>
            <div className="inline--between">
              {detail.devices.length ? <Button type="button" onClick={resetDevice} disabled={busy}>Reset device ({detail.devices.length})</Button> : <span />}
              <Button type="submit" variant="primary" loading={busy}>Save account</Button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card__head"><div><div className="card__title">{user.role === "lecturer" ? "Classes taught" : "Enrolled classes"}</div><div className="card__sub">Current academic activity</div></div><Badge tone="neutral" symbol={false}>{detail.courses.length}</Badge></div>
          <div className="card__body stack">
            {detail.courses.length ? detail.courses.map((course) => (
              <div className="kv" key={course.id}><span><b>{course.code}</b> · {course.name}</span><b>{user.role === "student" ? `${course.attended || 0} attended` : `Level ${course.level}`}</b></div>
            )) : <p className="tiny muted">No classes yet.</p>}
            <div className="notice notice--plain"><Icon name="Geofence" size={15} /><span>Latest check-in device: {detail.devices[0]?.label || "No check-in device yet"}.</span></div>
          </div>
        </section>
      </div>
    </div>
  );
}
