import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AuthPayload, Role, User } from "../types";
import { api, refreshAccessToken, setAccessToken } from "./api";
import { getDeviceInfo } from "./device";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, role?: Role) => Promise<User>;
  startRegistration: (payload: Record<string, unknown>) => Promise<any>;
  verifyRegistration: (otpId: string, code: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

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
      window.removeEventListener("acadience:auth-refreshed", onRefreshed);
      window.removeEventListener("acadience:session-expired", onExpired);
    };
  }, []);

  const login = useCallback(async (email: string, password: string, role?: Role) => {
    const device = getDeviceInfo();
    const data = await api<AuthPayload>("/auth/login", {
      method: "POST",
      body: { email, password, role, deviceId: device.deviceId, deviceLabel: device.label },
      retry: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const startRegistration = useCallback(async (payload: Record<string, unknown>) => {
    return api<any>("/auth/register", { method: "POST", body: payload, retry: false });
  }, []);

  const verifyRegistration = useCallback(async (otpId: string, code: string) => {
    const device = getDeviceInfo();
    const data = await api<AuthPayload>("/auth/verify-registration", {
      method: "POST",
      body: { otpId, code, deviceId: device.deviceId, deviceLabel: device.label },
      retry: false,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // The client session is cleared even if the server is unreachable.
    }
    setAccessToken(null);
    setUser(null);
  }, []);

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
      login,
      startRegistration,
      verifyRegistration,
      logout,
      setUser,
      refreshUser,
    }),
    [user, loading, login, startRegistration, verifyRegistration, logout, refreshUser],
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
