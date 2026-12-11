import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate } from "../lib/utils";

interface TenantRow {
  id: number;
  name: string;
  shortName: string;
  domain: string;
  logoUrl?: string | null;
  tenantType?: string;
  activeUsers: number;
  students: number;
  lecturers: number;
  classes: number;
  sessions: number;
  openIssues: number;
  lastActivity: string | null;
}

interface PlatformData { tenants: TenantRow[] }

interface Department {
  id: number;
  name: string;
  code: string;
  users: number;
  classes: number;
}

interface TenantDetail {
  tenant: { id: number; name: string; shortName: string; domain: string };
  departments: Department[];
}

export function AdminInstitutionsPage() {
  const { push } = useToast();
  const [data, setData] = useState<PlatformData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: "", shortName: "", domain: "" });
  const [editId, setEditId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TenantDetail | null>(null);
  const [editForm, setEditForm] = useState({ name: "", shortName: "", domain: "" });
  const [departmentForm, setDepartmentForm] = useState({ name: "", code: "" });
  const [saving, setSaving] = useState(false);

  const load = () => {
    setError(null);
    api<PlatformData>("/admin/platform").then(setData).catch((err) => setError((err as Error).message));
  };
  useEffect(load, []);

  const openEdit = async (id: number) => {
    setEditId(id);
    setDetail(null);
    try {
      const next = await api<TenantDetail>(`/admin/tenants/${id}`);
      setDetail(next);
      setEditForm({ name: next.tenant.name, shortName: next.tenant.shortName, domain: next.tenant.domain });
    } catch (err) {
      push({ title: "Could not load institution", message: (err as Error).message, tone: "error" });
    }
  };

  const createTenant = async () => {
    setSaving(true);
    try {
      await api("/admin/tenants", { method: "POST", body: createForm });
      push({ title: "Institution created", message: "The tenant and its department catalog are ready.", tone: "success" });
      setCreateOpen(false);
      setCreateForm({ name: "", shortName: "", domain: "" });
      load();
    } catch (err) {
      push({ title: "Could not create institution", message: (err as Error).message, tone: "error" });
    } finally { setSaving(false); }
  };

  const saveTenant = async () => {
    if (!editId) return;
    setSaving(true);
    try {
      await api(`/admin/tenants/${editId}`, { method: "PATCH", body: editForm });
      push({ title: "Institution updated", message: "Tenant identity saved.", tone: "success" });
      await openEdit(editId);
      load();
    } catch (err) {
      push({ title: "Could not update institution", message: (err as Error).message, tone: "error" });
    } finally { setSaving(false); }
  };

  const addDepartment = async () => {
    if (!editId) return;
    setSaving(true);
    try {
      await api(`/admin/tenants/${editId}/departments`, { method: "POST", body: departmentForm });
      setDepartmentForm({ name: "", code: "" });
      await openEdit(editId);
      load();
      push({ title: "Department added", tone: "success" });
    } catch (err) {
      push({ title: "Could not add department", message: (err as Error).message, tone: "error" });
    } finally { setSaving(false); }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Platform management"
        title="Institutions"
        subtitle="Create tenants, manage their identity and maintain their department catalogs."
        actions={<Button variant="primary" icon="Plus" onClick={() => setCreateOpen(true)}>New institution</Button>}
      />

      {error && <div className="notice notice--error">{error}</div>}

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Tenants</div><div className="card__sub">Every institution on Acadience</div></div>
          <Badge tone="neutral" symbol={false}>{data?.tenants.length ?? 0}</Badge>
        </div>
        {!data ? <div className="card__body"><LoadingBlock label="Loading institutions" /></div> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Institution</th><th>Domain</th><th>Users</th><th>Classes</th><th>Sessions</th><th>Issues</th><th>Created</th><th /></tr></thead>
              <tbody>
                {data.tenants.length ? data.tenants.map((tenant) => (
                  <tr key={tenant.id}>
                    <td><div className="inline" style={{ gap: 9 }}><span className="tenant-mark">{tenant.logoUrl ? <img src={tenant.logoUrl} alt="" /> : tenant.shortName || tenant.name.slice(0, 2).toUpperCase()}</span><div><b>{tenant.name}</b><div className="tiny muted">{tenant.tenantType === "individual" ? "Independent lecturer" : tenant.domain} · {tenant.students} students · {tenant.lecturers} lecturers</div></div></div></td>
                    <td className="muted">{tenant.domain}</td>
                    <td><b>{tenant.activeUsers}</b></td>
                    <td><b>{tenant.classes}</b></td>
                    <td><b>{tenant.sessions}</b></td>
                    <td>{tenant.openIssues ? <Badge tone="rejected" symbol={false}>{tenant.openIssues}</Badge> : <span className="muted tiny">Clear</span>}</td>
                    <td className="muted">{tenant.lastActivity ? formatDate(tenant.lastActivity) : "No activity"}</td>
                    <td><Button size="small" onClick={() => openEdit(tenant.id)}>Manage</Button></td>
                  </tr>
                )) : <tr><td colSpan={8}><Empty compact title="No institutions" icon="University">Create the first tenant to begin.</Empty></td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New institution"
        subtitle="A department catalog is seeded automatically."
        footer={<><Button onClick={() => setCreateOpen(false)}>Cancel</Button><Button variant="primary" loading={saving} onClick={createTenant}>Create institution</Button></>}
      >
        <div className="form-grid">
          <div className="field"><label htmlFor="tenant-name">Institution name</label><input id="tenant-name" className="input" value={createForm.name} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })} placeholder="Example University" /></div>
          <div className="field"><label htmlFor="tenant-short">Short name</label><input id="tenant-short" className="input" value={createForm.shortName} onChange={(event) => setCreateForm({ ...createForm, shortName: event.target.value.toUpperCase() })} placeholder="EU" maxLength={12} /></div>
          <div className="field"><label htmlFor="tenant-domain">Email domain</label><input id="tenant-domain" className="input" value={createForm.domain} onChange={(event) => setCreateForm({ ...createForm, domain: event.target.value })} placeholder="university.edu" /></div>
        </div>
      </Modal>

      <Modal
        open={Boolean(editId)}
        onClose={() => { setEditId(null); setDetail(null); }}
        title={detail?.tenant.name || "Institution"}
        subtitle="Tenant identity and departments"
        wide
        footer={<Button onClick={() => { setEditId(null); setDetail(null); }}>Close</Button>}
      >
        {!detail ? <LoadingBlock label="Loading institution" /> : (
          <div className="stack">
            <div className="form-grid">
              <div className="field"><label htmlFor="edit-tenant-name">Institution name</label><input id="edit-tenant-name" className="input" value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} /></div>
              <div className="field"><label htmlFor="edit-tenant-short">Short name</label><input id="edit-tenant-short" className="input" value={editForm.shortName} onChange={(event) => setEditForm({ ...editForm, shortName: event.target.value.toUpperCase() })} maxLength={12} /></div>
              <div className="field"><label htmlFor="edit-tenant-domain">Email domain</label><input id="edit-tenant-domain" className="input" value={editForm.domain} onChange={(event) => setEditForm({ ...editForm, domain: event.target.value })} /></div>
            </div>
            <div className="inline--between"><span className="tiny muted">Changes apply to new sign-ins and domain matching.</span><Button size="small" variant="primary" loading={saving} onClick={saveTenant}>Save identity</Button></div>

            <div className="card__head" style={{ paddingLeft: 0, paddingRight: 0 }}>
              <div><div className="card__title">Departments</div><div className="card__sub">{detail.departments.length} configured</div></div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Code</th><th>Department</th><th>Users</th><th>Classes</th></tr></thead>
                <tbody>
                  {detail.departments.map((department) => (
                    <tr key={department.id}><td><b>{department.code}</b></td><td>{department.name}</td><td>{department.users}</td><td>{department.classes}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="form-grid" style={{ alignItems: "end" }}>
              <div className="field"><label htmlFor="dept-name">New department</label><input id="dept-name" className="input" value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} placeholder="Department name" /></div>
              <div className="field"><label htmlFor="dept-code">Code</label><input id="dept-code" className="input" value={departmentForm.code} onChange={(event) => setDepartmentForm({ ...departmentForm, code: event.target.value.toUpperCase() })} placeholder="CODE" maxLength={6} /></div>
              <Button icon="Plus" loading={saving} onClick={addDepartment}>Add department</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
