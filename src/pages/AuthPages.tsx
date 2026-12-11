import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { homePathForRole, useAuth } from "../lib/auth";
import { api, publicConfig } from "../lib/api";
import { Button, Modal, useToast } from "../components/ui";
import { Logo } from "../components/Brand";
import { Icon } from "../components/Icon";
import type { PublicConfig, Role, User } from "../types";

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
            <div style={{ fontWeight: 750, color: "#F5F8FF", marginBottom: 3 }}>ACADIENCE / 2026</div>
            Multi-university attendance infrastructure
          </div>
          <div className="auth-signal">
            <div className="auth-signal__head">
              <b>Live verification</b>
              <span className="badge badge--live">Active</span>
            </div>
            <div className="auth-signal__row">
              <span className="status-dot" /> QR code <span style={{ marginLeft: "auto" }}>verified ✓</span>
            </div>
            <div className="auth-signal__row">
              <span className="status-dot" /> Enrolment <span style={{ marginLeft: "auto" }}>matched ✓</span>
            </div>
            <div className="auth-signal__row">
              <span className="status-dot" /> Geofence <span style={{ marginLeft: "auto" }}>8 m inside</span>
            </div>
            <div className="auth-signal__row" style={{ borderTop: "1px solid var(--line-faint)", marginTop: 3, paddingTop: 7 }}>
              <Icon name="Verified" size={12} />
              <span style={{ color: "#F5F8FF", fontWeight: 700 }}>Result: Verified</span>
              <span style={{ marginLeft: "auto", color: "#8FB0D9" }}>100</span>
            </div>
          </div>
        </div>
      </section>
      <main className="auth-panel">
        <div className="auth-panel__inner">
          <div className="auth-panel__top">
            <Logo variant="dark" size={30} />
            <span className="auth-brand__badge">Acadience workspace</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export function InstitutionEntryPage() {
  const { slug } = useParams();
  const [institution, setInstitution] = useState<{ id: number; name: string; shortName: string; slug: string; domain: string; logoUrl?: string | null; shardKey?: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ institutions: any[] }>("/public/institutions", { retry: false })
      .then((data) => {
        const found = data.institutions.find((entry) => entry.slug === slug);
        if (!found) setError("That institution is not on Acadience yet.");
        else setInstitution(found);
      })
      .catch((err) => setError((err as Error).message));
  }, [slug]);

  return (
    <AuthFrame>
      <div className="auth-card institution-entry">
        {error ? (
          <div className="notice notice--error">{error}</div>
        ) : institution ? (
          <>
            <div className="institution-entry__logo">
              {institution.logoUrl ? <img src={institution.logoUrl} alt="" /> : <span>{institution.shortName}</span>}
            </div>
            <div className="eyebrow">Institution workspace</div>
            <h2>{institution.name}</h2>
            <p>Sign in or create an account linked to this institution.</p>
            <div className="institution-entry__actions">
              <Link to={`/login?institution=${encodeURIComponent(institution.slug)}`} className="btn btn--primary">Sign in</Link>
              <Link to={`/register?institution=${encodeURIComponent(institution.slug)}`} className="btn">Create account</Link>
            </div>
          </>
        ) : <div className="loader" />}
      </div>
    </AuthFrame>
  );
}

export function SignInPage() {
  const { user, login, requestLoginOtp, verifyLoginOtp } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [role, setRole] = useState<Role>("student");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [method, setMethod] = useState<"password" | "otp">("password");
  const [otpStep, setOtpStep] = useState<"request" | "code">("request");
  const [otpRequestId, setOtpRequestId] = useState("");
  const [otpPhone, setOtpPhone] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetStep, setResetStep] = useState<"request" | "code">("request");
  const [resetEmail, setResetEmail] = useState("");
  const [resetRequestId, setResetRequestId] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    api<{ needsSetup: boolean }>("/setup/status", { retry: false })
      .then((status) => {
        if (status.needsSetup) {
          navigate("/setup", { replace: true });
          return;
        }
        publicConfig()
          .then(setConfig)
          .catch(() => setConfig(null));
      })
      .catch(() => {
        publicConfig()
          .then(setConfig)
          .catch(() => setConfig(null));
      });
  }, [navigate]);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Enter your university email.");
      return;
    }
    if (method === "password" && !password) {
      setError("Enter your password.");
      return;
    }
    setLoading(true);
    try {
      if (method === "password") {
        const account = await login(email.trim(), password, role);
        push({ title: "Signed in", message: `Welcome back, ${account.fullName.split(" ")[0]}.`, tone: "success" });
        navigate(homePathForRole(account.role), { replace: true });
        return;
      }
      if (otpStep === "request") {
        const data = await requestLoginOtp(email.trim(), role);
        setOtpRequestId(data.requestId);
        setOtpPhone(data.phone);
        setOtpCode("");
        setOtpStep("code");
        push({ title: "Sign-in code sent", message: data.message, tone: "info" });
      } else {
        const account = await verifyLoginOtp(otpRequestId, otpCode);
        push({ title: "Signed in", message: `Welcome back, ${account.fullName.split(" ")[0]}.`, tone: "success" });
        navigate(homePathForRole(account.role), { replace: true });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const requestReset = async (event: FormEvent) => {
    event.preventDefault();
    setResetError(null);
    setResetBusy(true);
    try {
      const data = await api<{ requestId?: string; phone?: string | null; message: string }>("/auth/forgot-password", {
        method: "POST",
        body: { email: resetEmail },
        retry: false,
      });
      if (!data.requestId) {
        setResetError(data.message);
        return;
      }
      setResetRequestId(data.requestId);
      setResetStep("code");
    } catch (err) {
      setResetError((err as Error).message);
    } finally {
      setResetBusy(false);
    }
  };

  const completeReset = async (event: FormEvent) => {
    event.preventDefault();
    setResetError(null);
    setResetBusy(true);
    try {
      await api("/auth/reset-password", {
        method: "POST",
        body: { requestId: resetRequestId, code: resetCode, password: resetPassword },
        retry: false,
      });
      setForgotOpen(false);
      setEmail(resetEmail);
      setOtpStep("request");
      setOtpCode("");
      setResetCode("");
      setResetPassword("");
      setResetRequestId("");
      push({ title: "Password updated", message: "Sign in with your new password.", tone: "success" });
    } catch (err) {
      setResetError((err as Error).message);
    } finally {
      setResetBusy(false);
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
          <p>Acadience · attendance workspace</p>
        </div>

        <div className="segmented auth-role" role="tablist" aria-label="Choose account type">
          {(["student", "lecturer"] as Role[]).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={role === option}
              className={role === option ? "is-active" : ""}
              onClick={() => { setRole(option); setMethod("password"); setOtpStep("request"); setOtpRequestId(""); setOtpCode(""); }}
            >
              {option[0].toUpperCase() + option.slice(1)}
            </button>
          ))}
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="signin-email">Email</label>
            <input
              id="signin-email"
              className="input"
              type="email"
              autoComplete="username"
              placeholder="name@gmail.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
            />
          </div>
          {method === "password" ? (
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
                disabled={loading}
                required
              />
              <button
                type="button"
                className="auth-link-button"
                onClick={() => { setMethod("otp"); setOtpStep("request"); setError(null); }}
              >
                Try another way
              </button>
            </div>
          ) : otpStep === "code" ? (
            <div className="field">
              <div className="inline--between">
                <label htmlFor="signin-otp">Six-digit code</label>
                <button
                  type="button"
                  className="eyebrow"
                  style={{ border: 0, background: "transparent", color: "var(--muted)" }}
                  onClick={() => { setOtpStep("request"); setOtpCode(""); setOtpRequestId(""); }}
                >
                  Change email
                </button>
              </div>
              <input
                id="signin-otp"
                className="input otp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={otpCode}
                onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={loading}
                required
              />
              <span className="field__hint">
                {otpPhone ? `Code sent by SMS to ${otpPhone}.` : "If the account exists, a code was sent to its verified phone."}
                {" "}If it hasn’t arrived, dial <b>*928*01#</b> on that phone to read it.
              </span>
              <button type="button" className="auth-link-button" onClick={() => setMethod("password")}>
                Use password instead
              </button>
            </div>
          ) : (
            <div className="notice">
              <span>We’ll send a one-time code by SMS to the verified phone on this account.</span>
            </div>
          )}

          {error && <div className="notice notice--error">{error}</div>}

          <Button type="submit" variant="primary" size="big" loading={loading}>
            {method === "password" ? "Sign in" : otpStep === "request" ? "Send sign-in code" : "Verify code & sign in"}
          </Button>

          <div className="auth-meta">
            <button
              type="button"
              onClick={() => {
                setResetEmail(email);
                setForgotOpen(true);
                setResetStep("request");
                setResetError(null);
              }}
            >
              Forgot password?
            </button>
            <Link to="/register">Create account</Link>
          </div>
        </form>
      </div>
      <div className="auth-footer">
        New to Acadience? <Link to="/register">Create your account</Link>
      </div>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title={resetStep === "request" ? "Reset your password" : "Enter reset code"}
        subtitle={resetStep === "request" ? "We will send a short-lived reset code to the phone on your account." : resetEmail}
        footer={
          resetStep === "request" ? (
            <>
              <Button onClick={() => setForgotOpen(false)}>Cancel</Button>
              <Button variant="primary" loading={resetBusy} onClick={() => (document.getElementById("forgot-form") as HTMLFormElement | null)?.requestSubmit()}>
                Continue
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => setResetStep("request")}>Back</Button>
              <Button variant="primary" loading={resetBusy} onClick={() => (document.getElementById("reset-form") as HTMLFormElement | null)?.requestSubmit()}>
                Update password
              </Button>
            </>
          )
        }
      >
        {resetStep === "request" ? (
          <form id="forgot-form" className="auth-form" onSubmit={requestReset}>
            <div className="field">
              <label htmlFor="forgot-email">Account email</label>
              <input id="forgot-email" className="input" type="email" value={resetEmail} onChange={(event) => setResetEmail(event.target.value)} required />
            </div>
            {resetError && <div className="notice notice--error">{resetError}</div>}
            <div className="notice">
              <span>The reset code is sent by SMS to the verified phone number on this account.</span>
            </div>
          </form>
        ) : (
          <form id="reset-form" className="auth-form" onSubmit={completeReset}>
            <div className="verification-banner">
              Enter the six-digit code sent by SMS to the phone on this account.
            </div>
            <div className="field">
              <label htmlFor="reset-code">Six-digit reset code</label>
              <input id="reset-code" className="input otp-input" inputMode="numeric" maxLength={6} value={resetCode} onChange={(event) => setResetCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
            </div>
            <div className="field">
              <label htmlFor="reset-password">New password</label>
              <input id="reset-password" className="input" type="password" minLength={8} value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} required />
            </div>
            {resetError && <div className="notice notice--error">{resetError}</div>}
          </form>
        )}
      </Modal>
    </AuthFrame>
  );
}

export function AdminSignInPage() {
  const { user, login, requestLoginOtp, verifyLoginOtp } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [method, setMethod] = useState<"password" | "otp">("password");
  const [otpStep, setOtpStep] = useState<"request" | "code">("request");
  const [otpRequestId, setOtpRequestId] = useState("");
  const [otpPhone, setOtpPhone] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim()) return setError("Enter the administrator email.");
    if (method === "password" && !password) return setError("Enter the administrator password.");
    setLoading(true);
    try {
      if (method === "password") {
        const account = await login(email.trim(), password, "admin");
        if (account.role !== "admin") return setError("This account is not an administrator.");
        push({ title: "Administrator signed in", message: "Welcome to the administration workspace.", tone: "success" });
        navigate("/admin", { replace: true });
        return;
      }
      if (otpStep === "request") {
        const data = await requestLoginOtp(email.trim(), "admin");
        setOtpRequestId(data.requestId);
        setOtpPhone(data.phone);
        setOtpCode("");
        setOtpStep("code");
        push({ title: "Administrator code sent", message: data.message, tone: "info" });
      } else {
        const account = await verifyLoginOtp(otpRequestId, otpCode);
        if (account.role !== "admin") return setError("This account is not an administrator.");
        push({ title: "Administrator signed in", message: "Welcome to the administration workspace.", tone: "success" });
        navigate("/admin", { replace: true });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame>
      <div className="auth-card">
        <div className="auth-card__head">
          <div className="eyebrow" style={{ marginBottom: 7 }}>Restricted access</div>
          <h2>Administrator sign in</h2>
          <p>Administration is a separate workspace from student and lecturer accounts.</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="admin-email">Administrator email</label>
            <input id="admin-email" className="input" type="email" autoComplete="username" placeholder="admin@institution.edu" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </div>
          {method === "password" ? (
            <div className="field">
              <div className="inline--between">
                <label htmlFor="admin-password">Password</label>
                <button type="button" className="eyebrow" style={{ border: 0, background: "transparent", color: "var(--muted)" }} onClick={() => setVisible((value) => !value)}>
                  {visible ? "Hide" : "Show"}
                </button>
              </div>
              <input id="admin-password" className="input" type={visible ? "text" : "password"} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(event) => setPassword(event.target.value)} required />
              <button type="button" className="auth-link-button" onClick={() => { setMethod("otp"); setOtpStep("request"); setError(null); }}>
                Try another way
              </button>
            </div>
          ) : otpStep === "code" ? (
            <div className="field">
              <div className="inline--between">
                <label htmlFor="admin-otp">Six-digit code</label>
                <button type="button" className="eyebrow" style={{ border: 0, background: "transparent", color: "var(--muted)" }} onClick={() => { setOtpStep("request"); setOtpCode(""); setOtpRequestId(""); }}>
                  Change email
                </button>
              </div>
              <input id="admin-otp" className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={otpCode} onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
              <span className="field__hint">
                {otpPhone ? `Code sent by SMS to ${otpPhone}.` : "If the account exists, a code was sent to its verified phone."}
                {" "}If it hasn’t arrived, dial <b>*928*01#</b> on that phone to read it.
              </span>
              <button type="button" className="auth-link-button" onClick={() => setMethod("password")}>
                Use password instead
              </button>
            </div>
          ) : (
            <div className="notice"><span>We’ll send a one-time code by SMS to the administrator’s verified phone.</span></div>
          )}
          {error && <div className="notice notice--error">{error}</div>}
          <Button type="submit" variant="primary" size="big" loading={loading}>
            {method === "password" ? "Open administration" : otpStep === "request" ? "Send administrator code" : "Verify code & open administration"}
          </Button>
          <div className="auth-meta">
            <span />
            <Link to="/login">Student or lecturer sign in</Link>
          </div>
        </form>
      </div>
    </AuthFrame>
  );
}

interface PublicInstitution {
  id: number;
  name: string;
  shortName: string;
  domain: string;
  type: string | null;
  location: string | null;
  hasAdmin: boolean;
  departmentCount: number;
}

export function AdminRegisterPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const { push } = useToast();
  const [institutions, setInstitutions] = useState<PublicInstitution[]>([]);
  const [form, setForm] = useState({ universityId: "", fullName: "", email: "", password: "", confirm: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ institutions: PublicInstitution[] }>("/public/institutions", { retry: false })
      .then((data) => {
        setInstitutions(data.institutions);
        const available = data.institutions.find((institution) => !institution.hasAdmin);
        if (available) setForm((current) => ({ ...current, universityId: String(available.id) }));
      })
      .catch((err) => setError((err as Error).message));
  }, []);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.password !== form.confirm) return setError("Passwords do not match.");
    setLoading(true);
    try {
      const data = await api<{ user: User }>("/admin/onboard", {
        method: "POST",
        body: {
          universityId: Number(form.universityId),
          fullName: form.fullName,
          email: form.email,
          password: form.password,
        },
        retry: false,
      });
      setUser(data.user);
      push({ title: "Institution claimed", message: "Complete the institution setup to open the workspace.", tone: "success" });
      navigate("/onboarding", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const available = institutions.filter((institution) => !institution.hasAdmin);

  return (
    <AuthFrame>
      <div className="auth-card">
        <div className="auth-card__head">
          <div className="eyebrow" style={{ marginBottom: 7 }}>Institution onboarding</div>
          <h2>Claim your institution</h2>
          <p>Create the first administrator account for your university. Your workspace stays isolated from every other institution.</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="admin-institution">Institution</label>
            <select
              id="admin-institution"
              className="select"
              value={form.universityId}
              onChange={(event) => setForm((current) => ({ ...current, universityId: event.target.value }))}
              required
            >
              {available.length === 0 && <option value="">All listed institutions already have administrators</option>}
              {available.map((institution) => (
                <option key={institution.id} value={institution.id}>
                  {institution.name} · {institution.location || institution.shortName}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="admin-name">Full name</label>
            <input id="admin-name" className="input" value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} required />
          </div>
          <div className="field">
            <label htmlFor="admin-register-email">Email</label>
            <input id="admin-register-email" className="input" type="email" placeholder="name@gmail.com" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} required />
            <span className="field__hint">Gmail is supported while institutions are being onboarded.</span>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="admin-register-password">Password</label>
              <input id="admin-register-password" className="input" type="password" minLength={8} value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} required />
            </div>
            <div className="field">
              <label htmlFor="admin-register-confirm">Confirm password</label>
              <input id="admin-register-confirm" className="input" type="password" minLength={8} value={form.confirm} onChange={(event) => setForm((current) => ({ ...current, confirm: event.target.value }))} required />
            </div>
          </div>
          {error && <div className="notice notice--error">{error}</div>}
          <Button type="submit" variant="primary" size="big" loading={loading} disabled={!form.universityId}>
            Create administrator workspace
          </Button>
          <div className="auth-meta">
            <span />
            <Link to="/admin/login">Back to administrator sign in</Link>
          </div>
        </form>
      </div>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { user, startRegistration, verifyRegistration } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { push } = useToast();
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<"student" | "lecturer">("student");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    universityId: "",
    departmentId: "",
    studentId: "",
    staffId: "",
    phone: "",
    password: "",
    confirm: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpInfo, setOtpInfo] = useState<{ requestId: string; email: string; phone: string; universityName: string } | null>(null);
  const [departments, setDepartments] = useState<{ id: number; name: string; code: string }[]>([]);

  useEffect(() => {
    publicConfig()
      .then(async (data) => {
        setConfig(data);
        const slug = searchParams.get("institution");
        const selected = (data.institutions || []).find((entry) => entry.slug === slug);
        if (selected && selected.id !== data.university.id) {
          const selectedDepartments = await api<{ departments: { id: number; name: string; code: string }[] }>(
            `/public/institutions/${selected.id}/departments`,
            { retry: false },
          );
          setDepartments(selectedDepartments.departments);
          setForm((current) => ({
            ...current,
            universityId: String(selected.id),
            departmentId: String(selectedDepartments.departments[0]?.id || ""),
          }));
          return;
        }
        setDepartments(data.departments);
        setForm((current) => ({
          ...current,
          universityId: current.universityId || String(data.university.id),
          departmentId: current.departmentId || String(data.departments[0]?.id || ""),
        }));
      })
      .catch(() => setConfig(null));
  }, [searchParams]);

  if (user) return <Navigate to={homePathForRole(user.role)} replace />;

  const selectedInstitution = config?.institutions?.find((institution) => String(institution.id) === form.universityId);
  const studentIdNumeric = selectedInstitution?.studentIdRule === "numeric";
  const studentIdLength = Number(selectedInstitution?.studentIdLength || 8);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const changeInstitution = async (universityId: string) => {
    setForm((current) => ({ ...current, universityId, departmentId: "" }));
    setError(null);
    try {
      const data = await api<{ departments: { id: number; name: string; code: string }[] }>(`/public/institutions/${universityId}/departments`, { retry: false });
      setDepartments(data.departments);
      setForm((current) => ({ ...current, universityId, departmentId: String(data.departments[0]?.id || "") }));
    } catch (err) {
      setError((err as Error).message);
    }
  };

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
        universityId: Number(form.universityId),
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        studentId: role === "student" ? form.studentId : null,
        staffId: null,
        phone: form.phone,
      });
      setOtpInfo(data);
      setStep(2);
      push({ title: "Verification code sent", message: `Check the SMS sent to ${data.phone}.`, tone: "info" });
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
      const account = await verifyRegistration(otpInfo.requestId, otp);
      push({ title: "Phone verified", message: "Your Acadience account is ready.", tone: "success" });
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
            {step === 1 ? "Account details" : "Verify phone"}
          </span>
        </div>
        <div className="auth-card__head">
          <div className="eyebrow" style={{ marginBottom: 7 }}>
            {step === 1 ? "Create account" : "One last check"}
          </div>
          <h2>{step === 1 ? "Join Acadience" : "Verify your phone"}</h2>
          <p>
            {step === 1
              ? "Use your email. Every account is verified, then you choose your university and department."
              : `Enter the six-digit code sent by SMS to ${otpInfo?.phone}.`}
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
              <label htmlFor="register-institution">Institution</label>
              <select
                id="register-institution"
                className="select"
                value={form.universityId}
                onChange={(event) => changeInstitution(event.target.value)}
                required
              >
                {(config?.institutions || []).map((institution) => (
                  <option key={institution.id} value={institution.id}>{institution.name}</option>
                ))}
              </select>
              <span className="field__hint">Your account will be linked to this institution.</span>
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
              <label htmlFor="register-email">Email</label>
              <input
                id="register-email"
                className="input"
                type="email"
                placeholder="name@gmail.com"
                value={form.email}
                onChange={(event) => update("email", event.target.value)}
                required
              />
              <span className="field__hint">Use Gmail for now. You’ll choose your university and department next.</span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="register-dept">Department</label>
                <select id="register-dept" className="select" value={form.departmentId} onChange={(event) => update("departmentId", event.target.value)} required>
                  {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
                </select>
              </div>
              {role === "student" && (
                <div className="field">
                  <label htmlFor="register-id">Student ID</label>
                  <input
                    id="register-id"
                    className="input"
                    placeholder={studentIdNumeric ? `e.g. ${"1".repeat(studentIdLength)}` : "Your student ID"}
                    value={form.studentId}
                    onChange={(event) => update("studentId", studentIdNumeric ? event.target.value.replace(/\D/g, "").slice(0, studentIdLength) : event.target.value)}
                    inputMode={studentIdNumeric ? "numeric" : "text"}
                    maxLength={studentIdNumeric ? studentIdLength : 20}
                    required
                  />
                  {studentIdNumeric && <span className="field__hint">{studentIdLength} digits, numbers only.</span>}
                </div>
              )}
            </div>
            <div className="field">
              <label htmlFor="register-phone">Phone number</label>
              <input
                id="register-phone"
                className="input"
                type="tel"
                placeholder="0551307929"
                value={form.phone}
                onChange={(event) => update("phone", event.target.value)}
                required
              />
              <span className="field__hint">We’ll text a six-digit code to verify this number.</span>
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
              A six-digit code was sent by SMS to {otpInfo?.phone}. It expires in 10 minutes.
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
              Verify phone & create account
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
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </AuthFrame>
  );
}



