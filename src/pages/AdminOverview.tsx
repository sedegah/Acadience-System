import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Session } from "../types";
import { Badge, Button, Empty, LoadingBlock, PageHeader, StatCard, StatusBadge } from "../components/ui";
import { Icon } from "../components/Icon";
import { BarChart, TrendChart } from "../components/Charts";
import { formatDate, formatDateTime, formatTime, timeAgo } from "../lib/utils";

interface OverviewData {
  counts: { students: number; lecturers: number; courses: number; departments: number; venues: number; activeUsers: number; liveSessions: number };
  overview: { avgAttendance: number; flaggedRate: number; sessionsConducted: number; studentsTracked: number };
  departments: { id: number; name: string; code: string; courses: number; students: number; rate: number }[];
  trend: { label: string; value: number; sessions: number }[];
  topCourses: { id: number; code: string; name: string; enrolled: number; attendanceRate: number; atRisk: number }[];
  liveSessions: Session[];
  recentAudit: {
    id: number;
    action: string;
    actorName: string;
    entityType: string;
    entityId: string;
    details: Record<string, unknown> | null;
    ip: string;
    createdAt: string;
  }[];
  policy: { minAttendance: number };
}

const actionLabels: Record<string, string> = {
  "session.started": "Session started",
  "session.ended": "Session ended",
  "session.finalised": "Attendance finalised",
  "attendance.flagged": "Check-in flagged",
  "attendance.verified": "Check-in verified",
  "attendance.rejected": "Check-in rejected",
  "attendance.approved": "Record approved",
  "policy.updated": "Policies updated",
  "venue.created": "Venue registered",
  "venue.updated": "Venue updated",
  "user.created": "User created",
  "auth.signed_in": "User signed in",
  "report.exported": "Report exported",
};

export function AdminOverview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<OverviewData>("/admin/overview")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  if (!data) {
    return (
      <div className="page page--dashboard">
        <PageHeader eyebrow="Platform" title="Overview" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading platform overview" /></div>}
      </div>
    );
  }

  return (
    <div className="page page--dashboard">
      <PageHeader
        eyebrow="Platform overview"
        title="Acadience platform"
        subtitle="All users, attendance, verification quality and academic activity across the platform."
        actions={
          <>
            <Button icon="Users" onClick={() => navigate("/admin/users")}>Manage users</Button>
            <Button variant="primary" icon="Settings" onClick={() => navigate("/admin/policies")}>Attendance policies</Button>
          </>
        }
      />

      <div className="stat-grid">
        <StatCard label="Live sessions" value={data.counts.liveSessions} meta={<><span className="status-dot" /> QR rotation active</>} icon="Scan QR" />
        <StatCard label="Average attendance" value={`${data.overview.avgAttendance}%`} meta={<><span className="trend-up">Verified data</span> · all completed sessions</>} icon="Analytics" hero />
        <StatCard label="Flagged rate" value={`${data.overview.flaggedRate}%`} meta={<>Of accepted check-ins</>} icon="Flagged" />
        <StatCard label="Active users" value={data.counts.activeUsers} meta={<>{data.counts.students} students · {data.counts.lecturers} lecturers</>} icon="Students" />
      </div>

      <div className="grid grid--wide-left dashboard-row dashboard-row--top">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Platform activity</div><div className="card__sub">Users, courses and venues across your platform</div></div>
            <Badge tone="quiet" symbol={false}>{data.counts.activeUsers} users</Badge>
          </div>
          <div className="card__body">
            <div className="kv"><span>Students</span><b>{data.counts.students}</b></div>
            <div className="kv"><span>Lecturers</span><b>{data.counts.lecturers}</b></div>
            <div className="kv"><span>Platform team</span><b>{Math.max(0, data.counts.activeUsers - data.counts.students - data.counts.lecturers)}</b></div>
            <div className="kv"><span>Active courses</span><b>{data.counts.courses}</b></div>
            <div className="kv"><span>Registered venues</span><b>{data.counts.venues}</b></div>
            <div className="inline" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <span className="tiny muted">Platform threshold {data.policy.minAttendance}%</span>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Verification quality</div><div className="card__sub">The integrity engine at a glance</div></div>
            <Icon name="Integrity" size={18} />
          </div>
          <div className="card__body">
            <div className="inline" style={{ gap: 18, alignItems: "center", marginBottom: 13 }}>
              <div className="ring" style={{ "--value": Math.max(0, 100 - data.overview.flaggedRate), width: 86, height: 86 } as CSSProperties}>
                <div className="ring__text"><b>{Math.max(0, 100 - data.overview.flaggedRate)}%</b><span>clean</span></div>
              </div>
              <div>
                <div className="eyebrow">Verified without review</div>
                <h3 style={{ fontSize: 21, marginTop: 4 }}>{data.overview.sessionsConducted}</h3>
                <p className="tiny muted">sessions conducted · {data.overview.studentsTracked} students tracked</p>
              </div>
            </div>
            <div className="kv"><span>Flagged rate</span><b>{data.overview.flaggedRate}%</b></div>
            <div className="kv"><span>Average attendance</span><b>{data.overview.avgAttendance}%</b></div>
            <div className="kv"><span>Active courses</span><b>{data.counts.courses}</b></div>
            <div className="kv"><span>Registered venues</span><b>{data.counts.venues}</b></div>
          </div>
        </section>
      </div>

      <div className="grid grid--wide-left dashboard-row dashboard-row--bottom">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Platform attendance trend</div><div className="card__sub">Weekly attendance across all courses</div></div>
            <Link to="/admin/audit" className="btn btn--small btn--ghost">Audit log <Icon name="Integrity" size={13} /></Link>
          </div>
          <div className="card__body"><TrendChart data={data.trend} height={170} /></div>
        </section>

        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Live sessions</div><div className="card__sub">Across the platform</div></div>
            <Badge tone="live">{data.liveSessions.length} live</Badge>
          </div>
          <div>
            {data.liveSessions.length ? data.liveSessions.slice(0, 3).map((session) => (
              <div className="audit-row" key={session.id} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
                <span className="audit-row__icon" style={{ color: "var(--orange)" }}><Icon name="Scan QR" size={16} /></span>
                <div className="audit-row__body">
                  <b>{session.courseCode} · {session.courseName}</b>
                  <p>{session.venueName} · {session.lecturerName} · closes {formatTime(session.endsAt)}</p>
                  <div className="meta"><span>{session.accepted}/{session.enrolled} checked in</span><span>{session.attendanceRate}%</span></div>
                </div>
                <div className="audit-row__time"><StatusBadge status="active" /></div>
              </div>
            )) : <Empty compact title="No live sessions" icon="Scan QR">Sessions started by lecturers will appear here in real time.</Empty>}
          </div>
        </section>
      </div>

      <div className="dashboard-footlink">
        <Link to="/admin/audit" className="btn btn--small btn--ghost">
          Open full audit log <Icon name="Integrity" size={14} />
        </Link>
        <span>{data.counts.activeUsers} users · {data.counts.courses} courses · {data.counts.venues} venues</span>
      </div>
    </div>
  );
}

