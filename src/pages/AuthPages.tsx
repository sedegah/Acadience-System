import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { homePathForRole, useAuth } from "../lib/auth";
import { publicConfig } from "../lib/api";
import { Button, useToast } from "../components/ui";
import { Logo, BrandMark } from "../components/Brand";
import { Icon } from "../components/Icon";
import type { PublicConfig, Role } from "../types";

const demoFallback = [
  { role: "student" as Role, label: "Student", email: "student@meridian.edu", password: "Acadience123!" },
  { role: "lecturer" as Role, label: "Lecturer", email: "lecturer@meridian.edu", password: "Acadience123!" },
  { role: "admin" as Role, label: "Administrator", email: "admin@meridian.edu", password: "Acadience123!" },
];

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <section className="auth-brand">
        <div className="auth-brand__top">
          <Logo variant="light" size={35} showTagline />
          <span className="auth-brand__badge">
            <span className="status-dot" /> QR + geofence
          </span>
        </div>
        <div className="auth-brand__main">
          <div className="auth-brand__eyebrow">Smart academic attendance</div>
          <h1>
            Attendance,
            <span>intelligently verified.</span>
          </h1>
          <p className="auth-brand__sub">
            The QR code is only the beginning. Acadience verifies the session, the student, the
            device and the distance to the room — so being able to scan never automatically means
            being present.
          </p>
          <div className="auth-brand__features">
            <span>
              <Icon name="Scan QR" size={14} /> Rotating QR
            </span>
            <span>
              <Icon name="Geofence" size={14} /> GPS geofencing
            </span>
            <span>
              <Icon name="Integrity" size={14} /> Integrity score
            </span>
            <span>
              <Icon name="Report" size={14} /> Audit trail
            </span>
          </div>
        </div>
        <div className="auth-brand__bottom">
          <div>
            <div style={{ fontWeight: 750, color: "var(--ink)", marginBottom: 3 }}>ACADIENCE / 2026</div>
            Multi-university attendance infrastructure
          </div>
          <div className="auth-signal">
            <div className="auth-signal__head">
              <b>Live verification</b>
              <span className="badge badge--live">Active</span>
            </div>
            <div className="auth-signal__row">
              <span className="status-dot" /> QR token <span style={{ marginLeft: "auto" }}>signed ✓</span>
            </div>
            <div className="auth-signal__row">
              <span className="status-dot" /> Enrolment <span style={{ marginLeft: "auto" }}>matched ✓</span>
            </div>
            <div className="auth-signal__row">
              <span className="status-dot" /> Geofence <span style={{ marginLeft: "auto" }}>8 m inside</span>
            </div>
            <div className="auth-signal__row" style={{ borderTop: "1px solid var(--line-faint)", marginTop: 3, paddingTop: 7 }}>
              <Icon name="Verified" size={12} />
              <span style={{ color: "var(--ink)", fontWeight: 700 }}>Result: Verified</span>
              <span style={{ marginLeft: "auto", color: "var(--orange)" }}>100</span>
            </div>
          </div>
        </div>
      </section>
      <main className="auth-panel">
        <div className="auth-panel__inner">
          <div className="auth-panel__top">
            <Logo variant="light" size={30} />
            <span className="auth-brand__badge">MU workspace</span>
          </div>
          {children}
          <div className="auth-legal">
            Protected by signed JWT sessions · Dynamic QR tokens · Location data is used only to
            verify attendance and is stored in the audit trail.
          </div>
        </div>
      </main>
    </div>
  );
}

export function SignInPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [role, setRole] = useState<Role>("student");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);

  useEffect(() => {
    publicConfig()
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const demoAccounts = config?.demoAccounts || demoFallback;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your university email and password.");
      return;
    }
    setLoading(true);
    try {
      const account = await login(email.trim(), password, role);
      push({ title: "Signed in", message: `Welcome back, ${account.fullName.split(" ")[0]}.`, tone: "success" });
      navigate(homePathForRole(account.role), { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const useDemo = async (account: (typeof demoAccounts)[number]) => {
    setError(null);
    setDemoLoading(account.role);
    setRole(account.role);
    setEmail(account.email);
    setPassword(account.password);
    try {
      const loggedIn = await login(account.email, account.password, account.role);
      push({ title: `Demo ${account.label.toLowerCase()} signed in`, message: loggedIn.universityName, tone: "success" });
      navigate(homePathForRole(loggedIn.role), { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <AuthFrame>
      <div className="auth-card">
        <div className="auth-card__head">
          <div className="eyebrow" style={{ marginBottom: 7 }}>
            Welcome back
          </div>
          <h2>Sign in</h2>
          <p>{config?.university.name || "Meridian University"} · attendance workspace</p>
        </div>

        <div className="segmented auth-role" role="tablist" aria-label="Choose account type">
          {(["student", "lecturer", "admin"] as Role[]).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={role === option}
              className={role === option ? "is-active" : ""}
              onClick={() => setRole(option)}
            >
              {option === "admin" ? "Admin" : option[0].toUpperCase() + option.slice(1)}
            </button>
          ))}
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="signin-email">University email</label>
            <input
              id="signin-email"
              className="input"
              type="email"
              autoComplete="username"
              placeholder={`name@${config?.university.domain || "university.edu"}`}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading || Boolean(demoLoading)}
            />
          </div>
          <div className="field">
            <div className="inline--between">
              <label htmlFor="signin-password">Password</label>
              <button
                type="button"
                className="eyebrow"
                style={{ border: 0, background: "transparent", color: "var(--muted)" }}
                onClick={() => setVisible((value) => !value)}
              >
                {visible ? "Hide" : "Show"}
              </button>
            </div>
            <input
              id="signin-password"
              className="input"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={loading || Boolean(demoLoading)}
            />
          </div>

          {error && <div className="notice notice--error">{error}</div>}

          <Button type="submit" variant="primary" size="big" loading={loading} disabled={Boolean(demoLoading)}>
            Sign in as {role === "admin" ? "administrator" : role}
          </Button>

          <div className="auth-meta">
            <button
              type="button"
              onClick={() =>
                push({
                  title: "Password reset",
                  message: "This demo workspace has no mail service. Ask the administrator to issue a new password.",
                  tone: "info",
                })
              }
            >
              Forgot password?
            </button>
            <Link to="/register">Create account · verify university email</Link>
          </div>
        </form>

        <div className="auth-divider">Demo accounts · seeded workspace</div>
        <div className="auth-demo">
          {demoAccounts.map((account) => (
            <button
              key={account.role}
              type="button"
              className="auth-demo__account"
              onClick={() => useDemo(account)}
              disabled={Boolean(demoLoading) || loading}
            >
              <span className="avatar avatar--sm" style={{ "--avatar-bg": account.role === "admin" ? "#C9CCD1" : "#FF6B1A" } as React.CSSProperties}>
                {account.role === "student" ? "ST" : account.role === "lecturer" ? "LE" : "AD"}
              </span>
              <span style={{ minWidth: 0 }}>
                <b>{account.role === "student" ? "Kwame Boateng" : account.role === "lecturer" ? "Dr. Amara Mensah" : "Nana Adjei"}</b>
                <span>{account.email}</span>
              </span>
              <span className="role-tag">{demoLoading === account.role ? "Opening…" : "Use"}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="auth-footer">
        New to Acadience? <Link to="/register">Create your account</Link>
      </div>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { user, startRegistration, verifyRegistration } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<"student" | "lecturer">("student");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    departmentId: "",
    studentId: "",
    staffId: "",
    password: "",
    confirm: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpInfo, setOtpInfo] = useState<{ otpId: string; email: string; demoCode: string; universityName: string } | null>(null);

  useEffect(() => {
    publicConfig()
      .then((data) => {
        setConfig(data);
        setForm((current) => ({
          ...current,
          departmentId: current.departmentId || String(data.departments[0]?.id || ""),
        }));
      })
      .catch(() => setConfig(null));
  }, []);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const begin = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (form.password !== form.confirm) {
      setError("The passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const data = await startRegistration({
        fullName: form.fullName,
        email: form.email,
        password: form.password,
        role,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        studentId: role === "student" ? form.studentId : null,
        staffId: role === "lecturer" ? form.staffId : null,
      });
      setOtpInfo(data);
      setStep(2);
      push({ title: "Verification code generated", message: "Use the code shown on screen to verify your university email.", tone: "info" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const verify = async (event: FormEvent) => {
    event.preventDefault();
    if (!otpInfo) return;
    setError(null);
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the six-digit code.");
      return;
    }
    setLoading(true);
    try {
      const account = await verifyRegistration(otpInfo.otpId, otp);
      push({ title: "University email verified", message: "Your Acadience account is ready.", tone: "success" });
      navigate(homePathForRole(account.role), { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame>
      <div className="auth-card">
        <div className="auth-step">
          <span className={`auth-step__dot ${step >= 1 ? "is-active" : ""}`}>1</span>
          <span className="auth-step__line" />
          <span className={`auth-step__dot ${step === 2 ? "is-active" : ""}`}>2</span>
          <span className="tiny muted" style={{ marginLeft: 4 }}>
            {step === 1 ? "Account details" : "Verify university email"}
          </span>
        </div>
        <div className="auth-card__head">
          <div className="eyebrow" style={{ marginBottom: 7 }}>
            {step === 1 ? "Create account" : "One last check"}
          </div>
          <h2>{step === 1 ? "Join Acadience" : "Verify your email"}</h2>
          <p>
            {step === 1
              ? "Use your university email. Every account is verified before it can record attendance."
              : `Enter the six-digit code generated for ${otpInfo?.email}.`}
          </p>
        </div>

        {step === 1 ? (
          <form className="auth-form" onSubmit={begin}>
            <div className="segmented" role="tablist" aria-label="Account type">
              {(["student", "lecturer"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={role === option ? "is-active" : ""}
                  onClick={() => setRole(option)}
                >
                  {option === "student" ? "Student" : "Lecturer"}
                </button>
              ))}
            </div>
            <div className="field">
              <label htmlFor="register-name">Full name</label>
              <input
                id="register-name"
                className="input"
                placeholder="Your full name"
                value={form.fullName}
                onChange={(event) => update("fullName", event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="register-email">University email</label>
              <input
                id="register-email"
                className="input"
                type="email"
                placeholder={`name@${config?.university.domain || "university.edu"}`}
                value={form.email}
                onChange={(event) => update("email", event.target.value)}
                required
              />
              <span className="field__hint">Must end in @{config?.university.domain || "university.edu"} for this workspace.</span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="register-department">Department</label>
                <select
                  id="register-department"
                  className="select"
                  value={form.departmentId}
                  onChange={(event) => update("departmentId", event.target.value)}
                >
                  {(config?.departments || []).map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.code} · {department.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="register-id">{role === "student" ? "Student ID" : "Staff ID"}</label>
                <input
                  id="register-id"
                  className="input"
                  placeholder={role === "student" ? "e.g. 22237205" : "e.g. MU-L-2041"}
                  value={role === "student" ? form.studentId : form.staffId}
                  onChange={(event) => update(role === "student" ? "studentId" : "staffId", event.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="register-password">Password</label>
                <input
                  id="register-password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={form.password}
                  onChange={(event) => update("password", event.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="register-confirm">Confirm password</label>
                <input
                  id="register-confirm"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Repeat password"
                  value={form.confirm}
                  onChange={(event) => update("confirm", event.target.value)}
                  required
                />
              </div>
            </div>
            {error && <div className="notice notice--error">{error}</div>}
            <Button type="submit" variant="primary" size="big" loading={loading}>
              Continue to verification
            </Button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={verify}>
            <div className="verification-banner">
              Demo mail delivery is local. Your verification code is:
              <b>{otpInfo?.demoCode}</b>
            </div>
            <div className="field">
              <label htmlFor="otp-code">Six-digit code</label>
              <input
                id="otp-code"
                className="input otp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </div>
            {error && <div className="notice notice--error">{error}</div>}
            <Button type="submit" variant="primary" size="big" loading={loading}>
              Verify email & create account
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setStep(1);
                setError(null);
                setOtp("");
              }}
            >
              Back to account details
            </Button>
          </form>
        )}

        <div className="auth-footer">
          Already have an account? <Link to="/">Sign in</Link>
        </div>
      </div>
    </AuthFrame>
  );
}
