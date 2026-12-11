import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { formatDate, timeAgo } from "../lib/utils";

interface TenantRow {
  id: number;
  name: string;
  shortName: string;
  slug?: string;
  domain: string;
  logoUrl?: string | null;
  tenantType?: string;
  shardKey?: string | null;
  createdAt?: string | null;
  activeUsers: number;
  students: number;
  lecturers: number;
  admins?: number;
  classes: number;
  enrolments?: number;
  sessions: number;
  activeSessions?: number;
  openIssues: number;
  lastActivity: string | null;
}

interface PlatformData {
  tenants: TenantRow[];
  counts?: {
    tenants: number;
    users: number;
    students: number;
    lecturers: number;
    classes: number;
    sessions: number;
    activeSessions: number;
    flagged: number;
    openIssues: number;
  };
}

interface Department {
  id: number;
  name: string;
  code: string;
  users: number;
  classes: number;
}

interface TenantDetail {
  tenant: { id: number; name: string; shortName: string; slug?: string; domain: string; createdAt?: string };
  departments: Department[];
}

type TenantFilter = "all" | "university" | "individual" | "issues";
type ViewMode = "cards" | "table";

function slugPreview(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "institution";
}

export function AdminInstitutionsPage() {
  const { push } = useToast();
  const [data, setData] = useState<PlatformData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TenantFilter>("all");
  const [view, setView] = useState<ViewMode>("cards");

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: "", shortName: "", domain: "" });
  const [editId, setEditId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TenantDetail | null>(null);
  const [editForm, setEditForm] = useState({ name: "", shortName: "", domain: "" });
  const [deptQuery, setDeptQuery] = useState("");
  const [departmentForm, setDepartmentForm] = useState({ name: "", code: "" });
  const [saving, setSaving] = useState(false);

  const load = () => {
    setError(null);
    api<PlatformData>("/admin/platform")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  };
  useEffect(load, []);

  const openEdit = async (id: number) => {
    setEditId(id);
    setDetail(null);
    setDeptQuery("");
    try {
      const next = await api<TenantDetail>(`/admin/tenants/${id}`);
      setDetail(next);
      setEditForm({ name: next.tenant.name, shortName: next.tenant.shortName, domain: next.tenant.domain });
    } catch (err) {
      push({ title: "Could not load institution", message: (err as Error).message, tone: "error" });
    }
  };

  const createTenant = async (event?: FormEvent) => {
    event?.preventDefault();
    setSaving(true);
    try {
      await api("/admin/tenants", { method: "POST", body: createForm });
      push({ title: "Institution created", message: "The tenant and its department catalog are ready.", tone: "success" });
      setCreateOpen(false);
      setCreateForm({ name: "", shortName: "", domain: "" });
      load();
    } catch (err) {
      push({ title: "Could not create institution", message: (err as Error).message, tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const saveTenant = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!editId) return;
    setSaving(true);
    try {
      await api(`/admin/tenants/${editId}`, { method: "PATCH", body: editForm });
      push({ title: "Institution updated", message: "Tenant identity saved.", tone: "success" });
      await openEdit(editId);
      load();
    } catch (err) {
      push({ title: "Could not update institution", message: (err as Error).message, tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const addDepartment = async (event?: FormEvent) => {
    event?.preventDefault();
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
    } finally {
      setSaving(false);
    }
  };

  const copyEntryLink = async (slug?: string, name?: string) => {
    if (!slug) return;
    const url = `${window.location.origin}/i/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      push({ title: "Portal link copied", message: `${name || "Institution"} entry link copied.`, tone: "success" });
    } catch {
      push({ title: "Copy failed", message: url, tone: "info" });
    }
  };

  const tenants = data?.tenants || [];

  const summary = useMemo(() => {
    const universities = tenants.filter((t) => t.tenantType !== "individual").length;
    const individuals = tenants.length - universities;
    const activeUsers = tenants.reduce((s, t) => s + Number(t.activeUsers || 0), 0);
    const students = tenants.reduce((s, t) => s + Number(t.students || 0), 0);
    const lecturers = tenants.reduce((s, t) => s + Number(t.lecturers || 0), 0);
    const classes = tenants.reduce((s, t) => s + Number(t.classes || 0), 0);
    const sessions = tenants.reduce((s, t) => s + Number(t.sessions || 0), 0);
    const activeSessions = tenants.reduce((s, t) => s + Number(t.activeSessions || 0), 0);
    const openIssues = tenants.reduce((s, t) => s + Number(t.openIssues || 0), 0);
    return { universities, individuals, activeUsers, students, lecturers, classes, sessions, activeSessions, openIssues };
  }, [tenants]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tenants.filter((tenant) => {
      if (filter === "university" && tenant.tenantType === "individual") return false;
      if (filter === "individual" && tenant.tenantType !== "individual") return false;
      if (filter === "issues" && !tenant.openIssues) return false;
      if (!q) return true;
      return (
        tenant.name.toLowerCase().includes(q) ||
        tenant.shortName.toLowerCase().includes(q) ||
        tenant.domain.toLowerCase().includes(q) ||
        (tenant.slug || "").toLowerCase().includes(q) ||
        (tenant.shardKey || "").toLowerCase().includes(q)
      );
    });
  }, [tenants, query, filter]);

  const filteredDepartments = useMemo(() => {
    if (!detail) return [];
    const q = deptQuery.trim().toLowerCase();
    if (!q) return detail.departments;
    return detail.departments.filter(
      (d) => d.name.toLowerCase().includes(q) || d.code.toLowerCase().includes(q),
    );
  }, [detail, deptQuery]);

  return (
    <div className="page inst-page">
      <PageHeader
        eyebrow="Platform management"
        title="Institutions"
        subtitle="Manage every university tenant, portal link, identity and department catalog from one directory."
        actions={
          <Button variant="primary" icon="Plus" onClick={() => setCreateOpen(true)}>
            New institution
          </Button>
        }
      />

      {error && <div className="notice notice--error">{error}</div>}

      <div className="stat-grid">
        <div className="stat">
          <div className="stat__top">
            <span className="stat__label">Institutions</span>
            <span className="stat__icon"><Icon name="University" size={14} /></span>
          </div>
          <div>
            <div className="stat__value">{data ? tenants.length : "—"}</div>
            <div className="stat__meta">
              {summary.universities} {summary.universities === 1 ? "university" : "universities"}
              {summary.individuals ? ` · ${summary.individuals} independent` : ""}
            </div>
          </div>
        </div>

        <div className="stat">
          <div className="stat__top">
            <span className="stat__label">Active accounts</span>
            <span className="stat__icon"><Icon name="Students" size={14} /></span>
          </div>
          <div>
            <div className="stat__value">{data ? summary.activeUsers : "—"}</div>
            <div className="stat__meta">{summary.students} students · {summary.lecturers} lecturers</div>
          </div>
        </div>

        <div className="stat">
          <div className="stat__top">
            <span className="stat__label">Classes & sessions</span>
            <span className="stat__icon"><Icon name="Course" size={14} /></span>
          </div>
          <div>
            <div className="stat__value">{data ? summary.classes : "—"}</div>
            <div className="stat__meta">
              {summary.sessions} sessions{summary.activeSessions ? ` · ${summary.activeSessions} live now` : ""}
            </div>
          </div>
        </div>

        <div className="stat">
          <div className="stat__top">
            <span className="stat__label">Open issues</span>
            <span className="stat__icon"><Icon name={summary.openIssues ? "Flagged" : "Verified"} size={14} /></span>
          </div>
          <div>
            <div className="stat__value">{data ? summary.openIssues : "—"}</div>
            <div className="stat__meta">
              {summary.openIssues ? "Across active institutions" : "All tenants clear"}
            </div>
          </div>
        </div>
      </div>

      <div className="inst-toolbar">
        <div className="inst-search">
          <Icon name="Search" size={15} />
          <input
            className="input"
            placeholder="Search by institution name, short code or domain…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search institutions"
          />
          {query && (
            <button
              type="button"
              className="inst-search__clear"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        <div className="inst-toolbar__right">
          <div className="inst-segmented" role="tablist" aria-label="Filter institutions">
            {([
              ["all", "All", tenants.length],
              ["university", "Universities", summary.universities],
              ...(summary.individuals ? [["individual", "Independent", summary.individuals]] : []),
              ...(summary.openIssues ? [["issues", "Issues", summary.openIssues]] : []),
            ] as [TenantFilter, string, number][]).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={filter === key ? "is-active" : ""}
                onClick={() => setFilter(key)}
              >
                <span>{label}</span>
                <span className="inst-segmented__count">{count}</span>
              </button>
            ))}
          </div>

          <div className="inst-segmented inst-view-toggle" role="group" aria-label="Layout view">
            <button
              type="button"
              className={view === "cards" ? "is-active" : ""}
              onClick={() => setView("cards")}
            >
              Cards
            </button>
            <button
              type="button"
              className={view === "table" ? "is-active" : ""}
              onClick={() => setView("table")}
            >
              Table
            </button>
          </div>
        </div>
      </div>

      {!data ? (
        <section className="card">
          <div className="card__body">
            <LoadingBlock label="Loading institutions" />
          </div>
        </section>
      ) : !filtered.length ? (
        <section className="card">
          <div className="card__body">
            <Empty
              compact
              title={query || filter !== "all" ? "No matching institutions" : "No institutions yet"}
              icon="University"
              action={
                query || filter !== "all" ? (
                  <Button onClick={() => { setQuery(""); setFilter("all"); }}>Reset filters</Button>
                ) : (
                  <Button variant="primary" icon="Plus" onClick={() => setCreateOpen(true)}>Create first institution</Button>
                )
              }
            >
              {query || filter !== "all"
                ? "Try a different search term or clear the active filter."
                : "Create a tenant to seed its department catalog and portal link."}
            </Empty>
          </div>
        </section>
      ) : view === "cards" ? (
        <div className="inst-grid">
          {filtered.map((tenant) => {
            const isIndividual = tenant.tenantType === "individual";
            const liveCount = Number(tenant.activeSessions || 0);
            return (
              <article className="inst-card" key={tenant.id}>
                <div className="inst-card__head">
                  <div className="inst-card__identity">
                    <span className="inst-card__mark">
                      {tenant.logoUrl ? (
                        <img src={tenant.logoUrl} alt="" />
                      ) : (
                        tenant.shortName || tenant.name.slice(0, 3).toUpperCase()
                      )}
                    </span>
                    <div className="inst-card__titles">
                      <h3>{tenant.name}</h3>
                      <div className="inst-card__meta">
                        <span>{tenant.domain}</span>
                        <span className="inst-dot">·</span>
                        <span>{isIndividual ? "Independent lecturer" : tenant.shortName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="inst-card__badges">
                    {liveCount > 0 && (
                      <Badge tone="verified" symbol={false}>
                        {liveCount} live
                      </Badge>
                    )}
                    {tenant.openIssues > 0 ? (
                      <Badge tone="rejected" symbol={false}>
                        {tenant.openIssues} {tenant.openIssues === 1 ? "issue" : "issues"}
                      </Badge>
                    ) : (
                      <Badge tone="neutral" symbol={false}>Healthy</Badge>
                    )}
                  </div>
                </div>

                <div className="inst-card__metrics">
                  <div className="inst-metric">
                    <span>Accounts</span>
                    <b>{tenant.activeUsers}</b>
                    <small>{tenant.students} stu · {tenant.lecturers} lec</small>
                  </div>
                  <div className="inst-metric">
                    <span>Classes</span>
                    <b>{tenant.classes}</b>
                    <small>{tenant.enrolments ?? 0} enrolled</small>
                  </div>
                  <div className="inst-metric">
                    <span>Sessions</span>
                    <b>{tenant.sessions}</b>
                    <small>{liveCount > 0 ? `${liveCount} active` : "Recorded"}</small>
                  </div>
                  <div className="inst-metric">
                    <span>Activity</span>
                    <b className="inst-metric__time">
                      {tenant.lastActivity ? timeAgo(tenant.lastActivity) : "Idle"}
                    </b>
                    <small>{tenant.createdAt ? formatDate(tenant.createdAt) : "—"}</small>
                  </div>
                </div>

                <div className="inst-card__foot">
                  {tenant.slug ? (
                    <button
                      type="button"
                      className="inst-slug-btn"
                      onClick={() => copyEntryLink(tenant.slug, tenant.name)}
                      title="Copy institution portal link"
                    >
                      <Icon name="University" size={12} />
                      <span>/i/{tenant.slug}</span>
                    </button>
                  ) : (
                    <span className="tiny muted">{tenant.shardKey || `Tenant #${tenant.id}`}</span>
                  )}

                  <Button size="small" icon="Settings" onClick={() => openEdit(tenant.id)}>
                    Manage
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="card">
          <div className="card__head">
            <div>
              <div className="card__title">Tenants</div>
              <div className="card__sub">Showing {filtered.length} of {tenants.length} institutions</div>
            </div>
            <Badge tone="neutral" symbol={false}>{filtered.length}</Badge>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Institution</th>
                  <th>Domain</th>
                  <th>Accounts</th>
                  <th>Classes</th>
                  <th>Sessions</th>
                  <th>Issues</th>
                  <th>Last activity</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((tenant) => (
                  <tr key={tenant.id}>
                    <td>
                      <div className="inline" style={{ gap: 10 }}>
                        <span className="tenant-mark">
                          {tenant.logoUrl ? (
                            <img src={tenant.logoUrl} alt="" />
                          ) : (
                            tenant.shortName || tenant.name.slice(0, 2).toUpperCase()
                          )}
                        </span>
                        <div>
                          <b>{tenant.name}</b>
                          <div className="tiny muted">
                            {tenant.tenantType === "individual" ? "Independent lecturer" : tenant.shortName} · {tenant.students} students · {tenant.lecturers} lecturers
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="muted">{tenant.domain}</td>
                    <td><b>{tenant.activeUsers}</b></td>
                    <td><b>{tenant.classes}</b></td>
                    <td><b>{tenant.sessions}</b></td>
                    <td>
                      {tenant.openIssues ? (
                        <Badge tone="rejected" symbol={false}>{tenant.openIssues}</Badge>
                      ) : (
                        <span className="muted tiny">Clear</span>
                      )}
                    </td>
                    <td className="muted">{tenant.lastActivity ? timeAgo(tenant.lastActivity) : "No activity"}</td>
                    <td>
                      <Button size="small" onClick={() => openEdit(tenant.id)}>Manage</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New institution"
        subtitle="Creates an isolated tenant workspace and seeds its default department catalog."
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={() => (document.getElementById("create-tenant-form") as HTMLFormElement | null)?.requestSubmit()}
            >
              Create institution
            </Button>
          </>
        }
      >
        <form id="create-tenant-form" className="stack" onSubmit={createTenant}>
          <div className="inst-preview">
            <span className="inst-card__mark">
              {createForm.shortName || (createForm.name ? createForm.name.slice(0, 3).toUpperCase() : "UNI")}
            </span>
            <div>
              <b>{createForm.name || "Example University"}</b>
              <div className="tiny muted">
                {createForm.domain || "university.edu"} · /i/{slugPreview(createForm.name)}
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="tenant-name">Institution name</label>
            <input
              id="tenant-name"
              className="input"
              value={createForm.name}
              onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })}
              placeholder="e.g. University of Ghana"
              required
            />
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="tenant-short">Short name</label>
              <input
                id="tenant-short"
                className="input"
                autoCapitalize="characters"
                value={createForm.shortName}
                onChange={(event) => setCreateForm({ ...createForm, shortName: event.target.value.toUpperCase() })}
                placeholder="UG"
                maxLength={12}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="tenant-domain">Email domain</label>
              <input
                id="tenant-domain"
                className="input"
                value={createForm.domain}
                onChange={(event) => setCreateForm({ ...createForm, domain: event.target.value.toLowerCase() })}
                placeholder="ug.edu.gh"
                required
              />
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editId)}
        onClose={() => { setEditId(null); setDetail(null); }}
        title={detail?.tenant.name || "Institution"}
        subtitle={detail?.tenant.slug ? `Portal link: /i/${detail.tenant.slug}` : "Tenant identity and departments"}
        wide
        footer={
          <>
            {detail?.tenant.slug && (
              <Button onClick={() => copyEntryLink(detail.tenant.slug, detail.tenant.name)}>
                Copy portal link
              </Button>
            )}
            <Button onClick={() => { setEditId(null); setDetail(null); }}>Close</Button>
          </>
        }
      >
        {!detail ? (
          <LoadingBlock label="Loading institution" />
        ) : (
          <div className="stack">
            <form className="inst-modal-section" onSubmit={saveTenant}>
              <div className="inst-modal-section__head">
                <div>
                  <b>Tenant identity</b>
                  <p className="tiny muted">Applies to sign-in domain matching and workspace headers.</p>
                </div>
                <Button type="submit" size="small" variant="primary" loading={saving}>
                  Save identity
                </Button>
              </div>
              <div className="inst-identity-grid">
                <div className="field">
                  <label htmlFor="edit-tenant-name">Institution name</label>
                  <input
                    id="edit-tenant-name"
                    className="input"
                    value={editForm.name}
                    onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="edit-tenant-short">Short name</label>
                  <input
                    id="edit-tenant-short"
                    className="input"
                    autoCapitalize="characters"
                    value={editForm.shortName}
                    onChange={(event) => setEditForm({ ...editForm, shortName: event.target.value.toUpperCase() })}
                    maxLength={12}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="edit-tenant-domain">Email domain</label>
                  <input
                    id="edit-tenant-domain"
                    className="input"
                    value={editForm.domain}
                    onChange={(event) => setEditForm({ ...editForm, domain: event.target.value.toLowerCase() })}
                    required
                  />
                </div>
              </div>
            </form>

            <div className="inst-modal-section">
              <div className="inst-modal-section__head">
                <div>
                  <b>Departments ({detail.departments.length})</b>
                  <p className="tiny muted">Departments available to students and lecturers in this institution.</p>
                </div>
                <input
                  className="input inst-dept-filter"
                  placeholder="Filter departments…"
                  value={deptQuery}
                  onChange={(event) => setDeptQuery(event.target.value)}
                />
              </div>

              <div className="inst-dept-list">
                {filteredDepartments.length ? (
                  filteredDepartments.map((department) => (
                    <div className="inst-dept-row" key={department.id}>
                      <span className="inst-dept-code">{department.code}</span>
                      <span className="inst-dept-name">{department.name}</span>
                      <span className="inst-dept-counts">
                        {department.users} users · {department.classes} classes
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="tiny muted" style={{ padding: "14px 4px" }}>
                    No departments match "{deptQuery}".
                  </div>
                )}
              </div>

              <form className="inst-dept-add" onSubmit={addDepartment}>
                <div className="field">
                  <label htmlFor="dept-name">Add department</label>
                  <input
                    id="dept-name"
                    className="input"
                    value={departmentForm.name}
                    onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })}
                    placeholder="e.g. Data Science"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="dept-code">Code</label>
                  <input
                    id="dept-code"
                    className="input"
                    autoCapitalize="characters"
                    value={departmentForm.code}
                    onChange={(event) => setDepartmentForm({ ...departmentForm, code: event.target.value.toUpperCase() })}
                    placeholder="DSC"
                    maxLength={6}
                    required
                  />
                </div>
                <Button type="submit" icon="Plus" loading={saving}>
                  Add
                </Button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
