import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { homePathForRole, useAuth } from "../lib/auth";
import { api, publicConfig } from "../lib/api";
import { getDeviceInfo } from "../lib/device";
import { Button, Modal, useToast } from "../components/ui";
import { Logo } from "../components/Brand";
import { Icon } from "../components/Icon";
import type { PublicConfig, Role, User } from "../types";

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <section className="auth-brand">
        <div className="auth-brand__top">
          <Link to="/" aria-label="Acadience home" style={{ textDecoration: "none", color: "inherit", display: "inline-flex" }}>
            <Logo variant="light" size={35} showTagline />
          </Link>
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
            device and the distance to the room - so being able to scan never automatically means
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
            <Link to="/" aria-label="Acadience home" style={{ textDecoration: "none", color: "inherit", display: "inline-flex" }}>
              <Logo variant="dark" size={30} />
            </Link>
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
  const { user, login, loginWithPasskey, requestLoginOtp, verifyLoginOtp, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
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
  const [passkeyBusy, setPasskeyBusy] = useState(false);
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

  useEffect(() => {
    const oauth = searchParams.get("oauth");
    const oauthError = searchParams.get("oauthError");
    if (oauth === "ok") {
      refreshUser().then((account) => {
        if (account) {
          push({ title: "Signed in with Google", message: `Welcome back, ${account.fullName.split(" ")[0]}.`, tone: "success" });
          navigate(homePathForRole(account.role), { replace: true });
        }
      });
      setSearchParams({}, { replace: true });
    } else if (oauthError) {
      const messages: Record<string, string> = {
        google_not_configured: "Google sign-in is not configured on this server yet. Use email or a passkey.",
        google_cancelled: "Google sign-in was cancelled.",
        google_expired: "Google sign-in timed out. Please try again.",
        google_unverified_email: "Your Google account email must be verified.",
        account_disabled: "This account is currently disabled. Contact your administrator.",
      };
      setError(messages[oauthError] || "Could not sign in with Google. Please try again.");
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, refreshUser, push, navigate]);

  const startGoogleAuth = () => {
    const device = getDeviceInfo();
    const qs = new URLSearchParams({ role, deviceId: device.deviceId });
    window.location.href = `/api/auth/google/start?${qs.toString()}`;
  };

  const handlePasskeyLogin = async () => {
    setError(null);
    setPasskeyBusy(true);
    try {
      const account = await loginWithPasskey(email);
      push({ title: "Signed in with passkey", message: `Welcome back, ${account.fullName.split(" ")[0]}.`, tone: "success" });
      navigate(homePathForRole(account.role), { replace: true });
    } catch (err) {
      const msg = (err as Error)?.message || "Passkey sign-in failed.";
      if (!/not allowed|cancel|abort/i.test(msg)) {
        setError(msg);
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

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

        <button type="button" className="auth-oauth-btn" onClick={startGoogleAuth} disabled={loading || passkeyBusy}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="auth-divider"><span>or with your email</span></div>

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

          <button
            type="button"
            className="auth-oauth-btn"
            onClick={handlePasskeyLogin}
            disabled={loading || passkeyBusy}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
              <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
              <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
              <path d="M2 12a10 10 0 0 1 18-6" />
              <path d="M2 16h.01" />
              <path d="M21.8 16c.2-2 .131-5.354 0-6" />
              <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
              <path d="M8.65 22c.21-.66.45-1.32.57-2" />
              <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
            </svg>
            <span>{passkeyBusy ? "Checking passkey..." : "Sign in with a passkey"}</span>
          </button>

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



