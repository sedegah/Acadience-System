import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import type { StudentOutletContext } from "../components/StudentShell";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { getDeviceInfo } from "../lib/device";
import { Avatar, Badge, Button, LoadingBlock, Switch, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { PasskeyManager } from "../components/PasskeyManager";
import { formatDate } from "../lib/utils";

interface ProfileData {
  profile: {
    fullName: string;
    email: string;
    studentId: string;
    universityName: string;
    departmentName: string;
    avatarColor: string;
    selfieVerification: boolean;
  };
  devices: { deviceId: string; label: string; createdAt: string; lastSeenAt: string }[];
  stats: { courses: number; overallRate: number; attended: number; sessions: number };
  policy: { deviceBinding: boolean; selfieVerification: boolean; minAttendance: number };
}

export function StudentProfilePage() {
  const { user, setUser } = useAuth();
  const { logout } = useOutletContext<StudentOutletContext>();
  const { push } = useToast();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selfie, setSelfie] = useState(false);
  const [saving, setSaving] = useState(false);
  const device = getDeviceInfo();

  const load = () => {
    api<ProfileData>("/student/profile")
      .then((next) => {
        setData(next);
        setSelfie(next.profile.selfieVerification);
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(() => {
    load();
    api("/auth/device", { method: "POST", body: { deviceId: device.deviceId, label: device.label } }).catch(() => null);
  }, []);

  const toggleSelfie = async (value: boolean) => {
    setSelfie(value);
    try {
      await api("/student/profile", { method: "PATCH", body: { selfieVerification: value } });
      push({
        title: value ? "Selfie verification on" : "Selfie verification off",
        message: value ? "Your institution can request an optional selfie at check-in." : "Your preference has been saved.",
        tone: "success",
      });
    } catch (err) {
      setSelfie(!value);
      push({ title: "Could not save preference", message: (err as Error).message, tone: "error" });
    }
  };

  const signOut = async () => {
    setSaving(true);
    await logout();
  };

  if (!data) {
    return (
      <>
        <header className="phone-header"><div><div className="phone-header__greeting">Account</div><h1>Profile</h1></div></header>
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading profile" /></div>}
      </>
    );
  }

  const currentDevice = data.devices[0];
  return (
    <>
      <header className="phone-header">
        <div>
          <div className="phone-header__greeting">Account</div>
          <h1>Profile</h1>
        </div>
      </header>

      <div className="phone-content">
        <div className="student-profile-layout">
          <div className="student-profile-column">
        <div className="profile-hero">
          <Avatar name={data.profile.fullName} color={data.profile.avatarColor} size="xl" />
          <div>
            <h2>{data.profile.fullName}</h2>
            <p>{data.profile.studentId} · {data.profile.departmentName}</p>
            <span className="badge badge--neutral" style={{ marginTop: 6 }}>Student · verified email</span>
          </div>
        </div>

        <div className="stat-line">
          <div><b>{data.stats.overallRate}%</b><span>attendance</span></div>
          <div><b>{data.stats.attended}/{data.stats.sessions}</b><span>sessions</span></div>
          <div><b>{data.stats.courses}</b><span>courses</span></div>
        </div>

        <div className="phone-section-title"><h2>Account</h2></div>
        <div className="phone-card" style={{ padding: "6px 13px" }}>
          <div className="kv"><span>University</span><b>{data.profile.universityName}</b></div>
          <div className="kv"><span>Email</span><b style={{ fontSize: 10.5 }}>{data.profile.email}</b></div>
          <div className="kv"><span>Department</span><b>{data.profile.departmentName}</b></div>
          <div className="kv"><span>Student ID</span><b className="mono">{data.profile.studentId}</b></div>
          <div className="kv"><span>Minimum attendance</span><b>{data.policy.minAttendance}%</b></div>
        </div>

        <div className="phone-section-title"><h2>Registered device</h2></div>
        <div className="phone-card">
          <div className="inline" style={{ gap: 11, alignItems: "flex-start" }}>
            <span className="device-icon"><Icon name="Device" size={20} /></span>
            <div style={{ flex: 1 }}>
              <b style={{ fontSize: 12 }}>{currentDevice?.label || device.label}</b>
              <p className="tiny muted" style={{ marginTop: 3 }}>
                {currentDevice
                  ? `Registered ${formatDate(currentDevice.createdAt)} · last seen ${formatDate(currentDevice.lastSeenAt, { day: "2-digit", month: "short" })}`
                  : "This browser will be registered on your next check-in."}
              </p>
              <div className="inline" style={{ gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                <Badge tone={data.policy.deviceBinding ? "verified" : "neutral"} symbol={false}>
                  Multiple devices allowed
                </Badge>
                <span className="tiny muted">{device.deviceId.slice(0, 8)}…</span>
              </div>
            </div>
          </div>
          <div className="notice" style={{ marginTop: 11 }}>
            <Icon name="Device" size={14} />
            <span>Check-ins from another device are flagged for lecturer review. They are not automatically rejected.</span>
          </div>
        </div>

          </div>
          <div className="student-profile-column">
        <div className="phone-section-title"><h2>Sign-in &amp; Passkeys</h2></div>
        <PasskeyManager compact />

        <div className="phone-section-title"><h2>Privacy</h2></div>
        <div className="phone-card toggle-row" style={{ padding: 12 }}>
          <div>
            <b>Selfie verification</b>
            <p>Optional. When enabled by your institution, a selfie may be requested at check-in.</p>
          </div>
          <Switch checked={selfie} onChange={toggleSelfie} label="Selfie verification" />
        </div>

        <div className="phone-card">
          <div className="inline" style={{ gap: 8, marginBottom: 8 }}>
            <Icon name="Integrity" size={16} />
            <b style={{ fontSize: 11.5 }}>Your attendance is protected</b>
          </div>
          <p className="tiny muted" style={{ lineHeight: 1.55 }}>
            Secure sessions keep your account safe. Each QR code expires quickly, and only one valid
            attendance record is accepted per session.
          </p>
        </div>

        <Button variant="danger" loading={saving} onClick={signOut} className="btn--block" style={{ marginTop: 2 }}>
          <Icon name="Export" size={16} /> Sign out
        </Button>
        <div className="tiny" style={{ textAlign: "center", color: "var(--muted-2)", marginTop: 2 }}>
          Acadience · attendance, intelligently verified.
        </div>
          </div>
        </div>
      </div>
    </>
  );
}



