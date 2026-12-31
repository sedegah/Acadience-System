import { Component, Suspense, lazy, useEffect, type ComponentType, type ErrorInfo, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, homePathForRole, useAuth } from "./lib/auth";
import { Badge, PageLoader, ToastProvider } from "./components/ui";
import { SecretThemeController } from "./components/SecretTheme";
import { AppShell } from "./components/AppShell";
import { StudentShell } from "./components/StudentShell";
import { Logo } from "./components/Brand";
import type { Role } from "./types";

function isChunkLoadError(error: unknown): boolean {
  const message = String((error as Error)?.message || error || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|dynamically imported module/i.test(
    message,
  );
}

function reloadOnceForStaleChunk(): boolean {
  const key = `acadience.chunkReload:${window.location.pathname}`;
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    // Ignore storage restrictions
  }
  window.location.reload();
  return true;
}

function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await factory();
      try {
        sessionStorage.removeItem(`acadience.chunkReload:${window.location.pathname}`);
      } catch {
        // Ignore storage restrictions
      }
      return mod;
    } catch (firstError) {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      try {
        return await factory();
      } catch (secondError) {
        if (isChunkLoadError(secondError) || isChunkLoadError(firstError)) {
          if (reloadOnceForStaleChunk()) {
            return new Promise<never>(() => {});
          }
        }
        throw secondError;
      }
    }
  });
}

class RouteErrorBoundary extends Component<
  { pathname: string; children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    if (isChunkLoadError(error)) {
      reloadOnceForStaleChunk();
    }
  }

  componentDidUpdate(prevProps: { pathname: string }) {
    if (prevProps.pathname !== this.props.pathname && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="loading-screen">
        <div style={{ textAlign: "center", maxWidth: 420, padding: 28 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 22 }}>
            <Logo variant="light" size={38} />
          </div>
          <div className="eyebrow">Page could not load</div>
          <h1 style={{ fontSize: 28, margin: "8px 0 10px", color: "#F5F8FF" }}>
            A fresh version is ready.
          </h1>
          <p className="muted" style={{ fontSize: 13 }}>
            Reload to fetch the latest page bundle and continue where you left off.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            style={{ marginTop: 20, display: "inline-flex" }}
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}

function ResilientRoutes({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <RouteErrorBoundary pathname={location.pathname}>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </RouteErrorBoundary>
  );
}

const SignInPage = lazyWithRetry(() => import("./pages/AuthPages").then((m) => ({ default: m.SignInPage })));
const RegisterPage = lazyWithRetry(() => import("./pages/AuthPages").then((m) => ({ default: m.RegisterPage })));
const AdminSignInPage = lazyWithRetry(() => import("./pages/AuthPages").then((m) => ({ default: m.AdminSignInPage })));
const InstitutionEntryPage = lazyWithRetry(() => import("./pages/AuthPages").then((m) => ({ default: m.InstitutionEntryPage })));
const LandingPage = lazyWithRetry(() => import("./pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const AboutPage = lazyWithRetry(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));
const DemoPage = lazyWithRetry(() => import("./pages/DemoPage").then((m) => ({ default: m.DemoPage })));
const LecturerDashboard = lazyWithRetry(() => import("./pages/LecturerDashboard").then((m) => ({ default: m.LecturerDashboard })));
const LecturerCourses = lazyWithRetry(() => import("./pages/LecturerCourses").then((m) => ({ default: m.LecturerCourses })));
const CourseDetail = lazyWithRetry(() => import("./pages/LecturerCourses").then((m) => ({ default: m.CourseDetail })));
const SessionsPage = lazyWithRetry(() => import("./pages/SessionsPage").then((m) => ({ default: m.SessionsPage })));
const StartSessionPage = lazyWithRetry(() => import("./pages/StartSessionPage").then((m) => ({ default: m.StartSessionPage })));
const LiveSessionPage = lazyWithRetry(() => import("./pages/LiveSessionPage").then((m) => ({ default: m.LiveSessionPage })));
const SessionReviewPage = lazyWithRetry(() => import("./pages/SessionReviewPage").then((m) => ({ default: m.SessionReviewPage })));
const ReportsPage = lazyWithRetry(() => import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const StudentHome = lazyWithRetry(() => import("./pages/StudentHome").then((m) => ({ default: m.StudentHome })));
const StudentScanPage = lazyWithRetry(() => import("./pages/StudentScanPage").then((m) => ({ default: m.StudentScanPage })));
const StudentHistoryPage = lazyWithRetry(() => import("./pages/StudentHistoryPage").then((m) => ({ default: m.StudentHistoryPage })));
const StudentAlertsPage = lazyWithRetry(() => import("./pages/StudentAlertsPage").then((m) => ({ default: m.StudentAlertsPage })));
const StudentProfilePage = lazyWithRetry(() => import("./pages/StudentProfilePage").then((m) => ({ default: m.StudentProfilePage })));
const AdminOverview = lazyWithRetry(() => import("./pages/AdminOverview").then((m) => ({ default: m.AdminOverview })));
const AdminClassesPage = lazyWithRetry(() => import("./pages/AdminClasses").then((m) => ({ default: m.AdminClassesPage })));
const AdminIssuesPage = lazyWithRetry(() => import("./pages/AdminIssues").then((m) => ({ default: m.AdminIssuesPage })));
const AdminDemosPage = lazyWithRetry(() => import("./pages/AdminDemos").then((m) => ({ default: m.AdminDemosPage })));
const AdminReportsPage = lazyWithRetry(() => import("./pages/AdminReports").then((m) => ({ default: m.AdminReportsPage })));
const AdminInstitutionsPage = lazyWithRetry(() => import("./pages/AdminInstitutions").then((m) => ({ default: m.AdminInstitutionsPage })));
const StaffProfilePage = lazyWithRetry(() => import("./pages/StaffProfilePage").then((m) => ({ default: m.StaffProfilePage })));
const AdminUsersPage = lazyWithRetry(() => import("./pages/AdminUsers").then((m) => ({ default: m.AdminUsersPage })));
const AdminUserDetailPage = lazyWithRetry(() => import("./pages/AdminUserDetail").then((m) => ({ default: m.AdminUserDetailPage })));
const AdminVenuesPage = lazyWithRetry(() => import("./pages/AdminVenues").then((m) => ({ default: m.AdminVenuesPage })));
const AdminPoliciesPage = lazyWithRetry(() => import("./pages/AdminPolicies").then((m) => ({ default: m.AdminPoliciesPage })));
const AdminAuditPage = lazyWithRetry(() => import("./pages/AdminAudit").then((m) => ({ default: m.AdminAuditPage })));
const WebCheckinPage = lazyWithRetry(() => import("./pages/WebCheckinPage").then((m) => ({ default: m.WebCheckinPage })));
const DeviceScanPage = lazyWithRetry(() => import("./pages/DeviceScanPage").then((m) => ({ default: m.DeviceScanPage })));
const AttendanceReportPage = lazyWithRetry(() => import("./pages/AttendanceReportPage").then((m) => ({ default: m.AttendanceReportPage })));
const SetupPage = lazyWithRetry(() => import("./pages/SetupPage").then((m) => ({ default: m.SetupPage })));
const OnboardingPage = lazyWithRetry(() => import("./pages/OnboardingPage").then((m) => ({ default: m.OnboardingPage })));
const CourseSettingsPage = lazyWithRetry(() => import("./pages/CourseSettingsPage").then((m) => ({ default: m.CourseSettingsPage })));

function Protected({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to={roles.includes("admin") ? "/admin/login" : "/login"} replace />;
  if (!roles.includes(user.role)) return <Navigate to={homePathForRole(user.role)} replace />;
  if (!user.onboardingCompleted) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

function AppTransition() {
  const { transitioning } = useAuth();
  if (!transitioning) return null;
  return (
    <div className="app-transition">
      <PageLoader />
    </div>
  );
}

function ImpersonationBar() {
  const { user, stopImpersonation } = useAuth();
  if (!user?.impersonatedBy) return null;
  return (
    <div className="impersonation-bar">
      <span><b>Developer mode</b> · viewing Acadience as {user.fullName} ({user.role})</span>
      <button
        type="button"
        onClick={async () => {
          await stopImpersonation();
          window.location.assign("/admin");
        }}
      >
        Return to platform admin
      </button>
    </div>
  );
}
function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);
  return null;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="loading-screen">
      <div style={{ textAlign: "center", maxWidth: 420, padding: 28 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 22 }}>
          <Logo variant="light" size={38} />
        </div>
        <div className="eyebrow">404 · Not found</div>
        <h1 style={{ fontSize: 36, margin: "8px 0 8px", color: "#F5F8FF" }}>This page failed its geofence check.</h1>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}><Badge tone="rejected" symbol={false}>Rejected</Badge></div>
        <p className="muted" style={{ fontSize: 13 }}>
          The page you’re looking for doesn’t exist or you don’t have access to it.
        </p>
        <a
          href={homePathForRole(user?.role)}
          className="btn btn--primary"
          style={{ marginTop: 20, display: "inline-flex" }}
        >
          Back to class
        </a>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <SecretThemeController />
          <AppTransition />
          <ImpersonationBar />
          <ScrollToTop />
          <ResilientRoutes>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<SignInPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/demo" element={<DemoPage />} />
            <Route path="/admin/login" element={<AdminSignInPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/i/:slug" element={<InstitutionEntryPage />} />
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/web-checkin" element={<WebCheckinPage />} />
            <Route path="/check-in/device" element={<DeviceScanPage />} />
            <Route path="/attendance-report" element={<AttendanceReportPage />} />

            <Route
              element={
                <Protected roles={["lecturer"]}>
                  <AppShell role="lecturer" />
                </Protected>
              }
            >
              <Route path="/lecturer" element={<LecturerDashboard />} />
              <Route path="/lecturer/courses" element={<LecturerCourses />} />
              <Route path="/lecturer/courses/:courseId" element={<CourseDetail />} />
              <Route path="/lecturer/sessions" element={<SessionsPage />} />
              <Route path="/lecturer/sessions/new" element={<StartSessionPage />} />
              <Route path="/lecturer/sessions/:sessionId/live" element={<LiveSessionPage />} />
              <Route path="/lecturer/sessions/:sessionId/review" element={<SessionReviewPage />} />
              <Route path="/lecturer/reports" element={<ReportsPage />} />
              <Route path="/lecturer/settings" element={<CourseSettingsPage scope="lecturer" />} />
              <Route path="/lecturer/profile" element={<StaffProfilePage />} />
            </Route>

            <Route
              element={
                <Protected roles={["student"]}>
                  <StudentShell />
                </Protected>
              }
            >
              <Route path="/student" element={<StudentHome />} />
              <Route path="/student/scan" element={<StudentScanPage />} />
              <Route path="/student/history" element={<StudentHistoryPage />} />
              <Route path="/student/alerts" element={<StudentAlertsPage />} />
              <Route path="/student/profile" element={<StudentProfilePage />} />
            </Route>

            <Route
              element={
                <Protected roles={["admin"]}>
                  <AppShell role="admin" />
                </Protected>
              }
            >
              <Route path="/admin" element={<AdminOverview />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/institutions" element={<AdminInstitutionsPage />} />
              <Route path="/admin/users/:id" element={<AdminUserDetailPage />} />
              <Route path="/admin/classes" element={<AdminClassesPage />} />
              <Route path="/admin/demos" element={<AdminDemosPage />} />
              <Route path="/admin/issues" element={<AdminIssuesPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/venues" element={<AdminVenuesPage />} />
              <Route path="/admin/policies" element={<AdminPoliciesPage />} />
              <Route path="/admin/audit" element={<AdminAuditPage />} />
              <Route path="/admin/settings" element={<CourseSettingsPage scope="admin" />} />
              <Route path="/admin/profile" element={<StaffProfilePage />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          </ResilientRoutes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}



