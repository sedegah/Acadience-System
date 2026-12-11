import { Suspense, lazy, useEffect, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, homePathForRole, useAuth } from "./lib/auth";
import { Badge, PageLoader, ToastProvider } from "./components/ui";
import { SecretThemeController } from "./components/SecretTheme";
import { AppShell } from "./components/AppShell";
import { StudentShell } from "./components/StudentShell";
import { Logo } from "./components/Brand";
import type { Role } from "./types";

const SignInPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.SignInPage })));
const RegisterPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.RegisterPage })));
const AdminSignInPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.AdminSignInPage })));
const InstitutionEntryPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.InstitutionEntryPage })));
const LandingPage = lazy(() => import("./pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));
const LecturerDashboard = lazy(() => import("./pages/LecturerDashboard").then((m) => ({ default: m.LecturerDashboard })));
const LecturerCourses = lazy(() => import("./pages/LecturerCourses").then((m) => ({ default: m.LecturerCourses })));
const CourseDetail = lazy(() => import("./pages/LecturerCourses").then((m) => ({ default: m.CourseDetail })));
const SessionsPage = lazy(() => import("./pages/SessionsPage").then((m) => ({ default: m.SessionsPage })));
const StartSessionPage = lazy(() => import("./pages/StartSessionPage").then((m) => ({ default: m.StartSessionPage })));
const LiveSessionPage = lazy(() => import("./pages/LiveSessionPage").then((m) => ({ default: m.LiveSessionPage })));
const SessionReviewPage = lazy(() => import("./pages/SessionReviewPage").then((m) => ({ default: m.SessionReviewPage })));
const ReportsPage = lazy(() => import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const StudentHome = lazy(() => import("./pages/StudentHome").then((m) => ({ default: m.StudentHome })));
const StudentScanPage = lazy(() => import("./pages/StudentScanPage").then((m) => ({ default: m.StudentScanPage })));
const StudentHistoryPage = lazy(() => import("./pages/StudentHistoryPage").then((m) => ({ default: m.StudentHistoryPage })));
const StudentAlertsPage = lazy(() => import("./pages/StudentAlertsPage").then((m) => ({ default: m.StudentAlertsPage })));
const StudentProfilePage = lazy(() => import("./pages/StudentProfilePage").then((m) => ({ default: m.StudentProfilePage })));
const AdminOverview = lazy(() => import("./pages/AdminOverview").then((m) => ({ default: m.AdminOverview })));
const AdminClassesPage = lazy(() => import("./pages/AdminClasses").then((m) => ({ default: m.AdminClassesPage })));
const AdminIssuesPage = lazy(() => import("./pages/AdminIssues").then((m) => ({ default: m.AdminIssuesPage })));
const AdminReportsPage = lazy(() => import("./pages/AdminReports").then((m) => ({ default: m.AdminReportsPage })));
const AdminInstitutionsPage = lazy(() => import("./pages/AdminInstitutions").then((m) => ({ default: m.AdminInstitutionsPage })));
const StaffProfilePage = lazy(() => import("./pages/StaffProfilePage").then((m) => ({ default: m.StaffProfilePage })));
const AdminUsersPage = lazy(() => import("./pages/AdminUsers").then((m) => ({ default: m.AdminUsersPage })));
const AdminUserDetailPage = lazy(() => import("./pages/AdminUserDetail").then((m) => ({ default: m.AdminUserDetailPage })));
const AdminVenuesPage = lazy(() => import("./pages/AdminVenues").then((m) => ({ default: m.AdminVenuesPage })));
const AdminPoliciesPage = lazy(() => import("./pages/AdminPolicies").then((m) => ({ default: m.AdminPoliciesPage })));
const AdminAuditPage = lazy(() => import("./pages/AdminAudit").then((m) => ({ default: m.AdminAuditPage })));
const WebCheckinPage = lazy(() => import("./pages/WebCheckinPage").then((m) => ({ default: m.WebCheckinPage })));
const DeviceScanPage = lazy(() => import("./pages/DeviceScanPage").then((m) => ({ default: m.DeviceScanPage })));
const AttendanceReportPage = lazy(() => import("./pages/AttendanceReportPage").then((m) => ({ default: m.AttendanceReportPage })));
const SetupPage = lazy(() => import("./pages/SetupPage").then((m) => ({ default: m.SetupPage })));
const OnboardingPage = lazy(() => import("./pages/OnboardingPage").then((m) => ({ default: m.OnboardingPage })));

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
          <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<SignInPage />} />
            <Route path="/about" element={<AboutPage />} />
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
              <Route path="/admin/issues" element={<AdminIssuesPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/venues" element={<AdminVenuesPage />} />
              <Route path="/admin/policies" element={<AdminPoliciesPage />} />
              <Route path="/admin/audit" element={<AdminAuditPage />} />
              <Route path="/admin/profile" element={<StaffProfilePage />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}



