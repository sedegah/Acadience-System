import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { homePathForRole, useAuth } from "../lib/auth";
import { Button, useToast } from "../components/ui";
import { Logo } from "../components/Brand";
import type { AuthPayload } from "../types";

export function SetupPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [form, setForm] = useState({
    institutionName: "",
    domain: "",
    adminName: "",
    email: "",
    password: "",
    departmentName: "Computer Science",
    departmentCode: "CS",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const update = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const data = await api<AuthPayload>("/setup", {
        method: "POST",
        body: form,
        retry: false,
      });
      setUser(data.user);
      push({
        title: "Institution ready",
        message: "Your administrator account and workspace have been created.",
        tone: "success",
      });
      navigate("/admin", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="setup-shell">
      <section className="setup-brand">
        <Logo variant="light" size={36} showTagline />
        <div>
          <div className="eyebrow" style={{ color: "rgba(255,255,255,.6)" }}>First-time deployment</div>
          <h1>Set up your institution.</h1>
          <p>
            Create the first administrator workspace. From there you can register lecturers, import students,
            register venues and configure attendance policies.
          </p>
        </div>
        <div className="setup-brand__points">
          <span>One administrator</span>
          <span>One academic department</span>
          <span>Tenant-isolated records</span>
        </div>
      </section>

      <main className="setup-main">
        <div className="auth-card" style={{ width: "100%", maxWidth: 560 }}>
          <div className="auth-card__head">
            <div className="eyebrow" style={{ marginBottom: 7 }}>New workspace</div>
            <h2>Institution setup</h2>
            <p>This screen only appears before the first account is created.</p>
          </div>
          <form className="auth-form" onSubmit={submit}>
            <div className="form-grid">
              <div className="field span-2">
                <label htmlFor="setup-institution">Institution name</label>
                <input id="setup-institution" className="input" placeholder="Acadience University" value={form.institutionName} onChange={(event) => update("institutionName", event.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="setup-domain">Email domain</label>
                <input id="setup-domain" className="input" placeholder="acadience.edu" value={form.domain} onChange={(event) => update("domain", event.target.value)} required />
                <span className="field__hint">Student and staff accounts must use this domain.</span>
              </div>
              <div className="field">
                <label htmlFor="setup-dept-code">Department code</label>
                <input id="setup-dept-code" className="input" placeholder="CS" value={form.departmentCode} onChange={(event) => update("departmentCode", event.target.value.toUpperCase())} maxLength={5} required />
              </div>
              <div className="field span-2">
                <label htmlFor="setup-dept">First department</label>
                <input id="setup-dept" className="input" placeholder="Computer Science" value={form.departmentName} onChange={(event) => update("departmentName", event.target.value)} required />
              </div>
              <div className="field span-2">
                <label htmlFor="setup-admin">Administrator full name</label>
                <input id="setup-admin" className="input" placeholder="Nana Adjei" value={form.adminName} onChange={(event) => update("adminName", event.target.value)} required />
              </div>
              <div className="field span-2">
                <label htmlFor="setup-email">Administrator email</label>
                <input id="setup-email" className="input" type="email" placeholder="admin@acadience.edu" value={form.email} onChange={(event) => update("email", event.target.value)} required />
              </div>
              <div className="field span-2">
                <label htmlFor="setup-password">Administrator password</label>
                <input id="setup-password" className="input" type="password" placeholder="At least 8 characters" value={form.password} onChange={(event) => update("password", event.target.value)} required />
              </div>
            </div>
            {error && <div className="notice notice--error">{error}</div>}
            <Button type="submit" variant="primary" size="big" loading={loading}>
              Create workspace
            </Button>
          </form>
        </div>
        <div className="auth-footer">
          This screen disappears once the first administrator exists.
        </div>
      </main>
    </div>
  );
}
