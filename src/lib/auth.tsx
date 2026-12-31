import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import type { AuthPayload, Role, User } from "../types";
import { api, refreshAccessToken, setAccessToken, getAccessToken } from "./api";
import { getDeviceInfo } from "./device";
import { getTurnstileToken } from "./turnstile";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  transitioning: boolean;
  login: (email: string, password: string, role?: Role) => Promise<User>;
  loginWithPasskey: (email?: string) => Promise<User>;
  requestLoginOtp: (email: string, role: Role) => Promise<{ requestId: string; phone: string | null; message: string }>;
  verifyLoginOtp: (requestId: string, code: string) => Promise<User>;
  startRegistration: (payload: Record<string, unknown>) => Promise<any>;
  verifyRegistration: (requestId: string, code: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
  refreshUser: () => Promise<User | null>;
  startImpersonation: (accessToken: string, user: User) => void;
  stopImpersonation: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [transitioning, setTransitioning] = useState(false);
  const transitionTimer = useRef<number | null>(null);
  const impersonationBackup = useRef<{ token: string | null; user: User | null } | null>(null);

  const scheduleTransitionEnd = useCallback((delay = 1400) => {
    if (transitionTimer.current) window.clearTimeout(transitionTimer.current);
    transitionTimer.current = window.setTimeout(() => setTransitioning(false), delay);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const data = await refreshAccessToken();
      if (!alive) return;
      if (data?.user) setUser(data.user);
      setLoading(false);
    })();
    const onRefreshed = (event: Event) => {
      const next = (event as CustomEvent<User>).detail;
      if (next) setUser(next);
    };
    const onExpired = () => setUser(null);
    window.addEventListener("acadience:auth-refreshed", onRefreshed);
    window.addEventListener("acadience:session-expired", onExpired);
    return () => {
      alive = false;
      if (transitionTimer.current) window.clearTimeout(transitionTimer.current);
      window.removeEventListener("acadience:auth-refreshed", onRefreshed);
      window.removeEventListener("acadience:session-expired", onExpired);
    };
  }, []);

  const login = useCallback(async (email: string, password: string, role?: Role) => {
    setTransitioning(true);
    const device = getDeviceInfo();
    try {
      const data = await api<AuthPayload>("/auth/login", {
        method: "POST",
        body: { email, password, role, deviceId: device.deviceId, deviceLabel: device.label },
        retry: false,
      });
      setAccessToken(data.accessToken);
      setUser(data.user);
      scheduleTransitionEnd(1400);
      return data.user;
    } catch (error) {
      setTransitioning(false);
      throw error;
    }
  }, [scheduleTransitionEnd]);

  const loginWithPasskey = useCallback(async (email?: string) => {
    const device = getDeviceInfo();
    const { challengeId, options } = await api<{ challengeId: string; options: any }>("/auth/passkey/login/options", {
      method: "POST",
      body: { email: email?.trim() || undefined },
      retry: false,
    });
    const assertion = await startAuthentication({ optionsJSON: options });
    setTransitioning(true);
    try {
      const data = await api<AuthPayload>("/auth/passkey/login/verify", {
        method: "POST",
        body: { challengeId, response: assertion, deviceId: device.deviceId, deviceLabel: device.label },
        retry: false,
      });
      setAccessToken(data.accessToken);
      setUser(data.user);
      scheduleTransitionEnd(1400);
      return data.user;
    } catch (error) {
      setTransitioning(false);
      throw error;
    }
  }, [scheduleTransitionEnd]);

  const requestLoginOtp = useCallback(async (email: string, role: Role) => {
    return api<{ requestId: string; phone: string | null; message: string }>("/auth/request-otp", {
      method: "POST",
      body: { email, role },
      retry: false,
    });
  }, []);

  const verifyLoginOtp = useCallback(async (requestId: string, code: string) => {
    const device = getDeviceInfo();
    const data = await api<AuthPayload>("/auth/verify-otp", {
      method: "POST",
      body: { requestId, code, deviceId: device.deviceId, deviceLabel: device.label },
      retry: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    scheduleTransitionEnd(1400);
    return data.user;
  }, [scheduleTransitionEnd]);

  const startRegistration = useCallback(async (payload: Record<string, unknown>) => {
    const turnstileToken = await getTurnstileToken("register");
    return api<any>("/auth/register", { method: "POST", body: { ...payload, turnstileToken }, retry: false });
  }, []);

  const verifyRegistration = useCallback(async (requestId: string, code: string) => {
    const device = getDeviceInfo();
    const data = await api<AuthPayload>("/auth/verify-registration", {
      method: "POST",
      body: { requestId, code, deviceId: device.deviceId, deviceLabel: device.label },
      retry: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    scheduleTransitionEnd(1400);
    return data.user;
  }, [scheduleTransitionEnd]);

  const startImpersonation = useCallback((accessToken: string, target: User) => {
    impersonationBackup.current = { token: getAccessToken(), user };
    setAccessToken(accessToken);
    setUser(target);
  }, [user]);

  const stopImpersonation = useCallback(async () => {
    const backup = impersonationBackup.current;
    setAccessToken(backup?.token ?? null);
    if (backup?.user) setUser(backup.user);
    impersonationBackup.current = null;
    // The refresh cookie still belongs to the platform administrator.
    // Refreshing here guarantees the next admin request uses an admin token,
    // not the impersonated user's access token.
    const data = await refreshAccessToken();
    if (data?.user) setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    setTransitioning(true);
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // The client session is cleared even if the server is unreachable.
    }
    setAccessToken(null);
    setUser(null);
    scheduleTransitionEnd(1400);
  }, [scheduleTransitionEnd]);

  const refreshUser = useCallback(async () => {
    try {
      const data = await api<{ user: User }>("/auth/me");
      setUser(data.user);
      return data.user;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      transitioning,
      login,
      loginWithPasskey,
      requestLoginOtp,
      verifyLoginOtp,
      startRegistration,
      verifyRegistration,
      logout,
      setUser,
      refreshUser,
      startImpersonation,
      stopImpersonation,
    }),
    [user, loading, transitioning, login, loginWithPasskey, requestLoginOtp, verifyLoginOtp, startRegistration, verifyRegistration, logout, refreshUser, startImpersonation, stopImpersonation],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

export function homePathForRole(role: Role | undefined) {
  if (role === "lecturer") return "/lecturer";
  if (role === "admin") return "/admin";
  return "/student";
}

