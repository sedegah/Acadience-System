export type Role = "student" | "lecturer" | "admin";

export interface Policy {
  minAttendance: number;
  lateWindowMin: number;
  qrRefreshSeconds: number;
  defaultRadiusM: number;
  minGpsAccuracyM: number;
  flagUncertainGps: boolean;
  deviceBinding: boolean;
  selfieVerification: boolean;
  onboardingCompleted: boolean;
  platformAdmin?: boolean;
  impersonatedBy?: number | null;
  createdAt?: string | null;
  level: string | null;
  phone: string | null;
  office: string | null;
  notifyBelowThreshold: boolean;
  notifySessionEvents: boolean;
}

export interface User {
  id: number;
  universityId: number;
  departmentId: number | null;
  role: Role;
  email: string;
  fullName: string;
  studentId: string | null;
  staffId: string | null;
  title: string | null;
  verified: boolean;
  active: boolean;
  avatarColor: string;
  selfieVerification: boolean;
  onboardingCompleted: boolean;
  platformAdmin?: boolean;
  impersonatedBy?: number | null;
  createdAt?: string | null;
  level: string | null;
  phone: string | null;
  office: string | null;
  universityName: string;
  universityShort: string;
  universityDomain: string;
  universityLogo?: string | null;
  shardKey?: string | null;
  departmentName: string | null;
  departmentCode: string | null;
  initials: string;
  policies?: Policy;
  unreadAlerts?: number;
}

export interface Session {
  id: string;
  universityId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  courseLevel: number;
  lecturerId: number;
  lecturerName: string;
  venueId: number;
  venueName: string;
  venueBuilding: string;
  latitude: number;
  longitude: number;
  radiusM: number;
  startsAt: string;
  endsAt: string;
  lateAfterMin: number;
  qrRefreshSeconds: number;
  status: "active" | "paused" | "ended";
  storedStatus: string;
  expired: boolean;
  endedAt: string | null;
  enrolled: number;
  present: number;
  late: number;
  flagged: number;
  rejected: number;
  absent: number;
  accepted: number;
  attendanceRate: number;
  integrity: number | null;
}

export interface AttendanceRecord {
  id: number;
  sessionId: string;
  studentId: number;
  studentName: string;
  studentNumber: string;
  avatarColor: string;
  status: "present" | "late" | "flagged" | "rejected" | "absent";
  verification: "verified" | "flagged" | "rejected";
  checkedInAt: string;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  distanceM: number | null;
  reason: string | null;
  integrityScore: number;
  deviceId: string | null;
  deviceLabel: string | null;
  reviewedBy: number | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface Check {
  key: string;
  label: string;
  status: "valid" | "warning" | "failed" | "pending";
  detail: string;
}

export interface CheckInResponse {
  result: "verified" | "flagged" | "rejected" | "duplicate";
  code?: string;
  message: string;
  record?: Partial<AttendanceRecord> & { status: string };
  checks: Check[];
  verification?: {
    distanceM: number | null;
    accuracyM: number | null;
    radiusM: number;
    integrityScore?: number;
  };
  session: Session;
}

export interface CourseMetrics {
  id: number;
  code: string;
  name: string;
  level: number;
  schedule: string;
  room: string;
  lecturerName: string;
  departmentName: string;
  enrolled: number;
  sessions: number;
  totalSlots: number;
  accepted: number;
  rate: number;
  flagged: number;
  atRisk: number;
  archivedAt?: string | null;
  attended?: number;
  late?: number;
  status?: "on-track" | "watch" | "at-risk";
  trend?: { label: string; value: number }[];
  recentSessions?: Session[];
  lastSession?: Session | null;
  students?: StudentMetric[];
}

export interface StudentMetric {
  id: number;
  fullName: string;
  studentId: string;
  email?: string;
  avatarColor: string;
  attended?: number;
  sessions?: number;
  rate: number;
  flagged?: number;
  lastCheckIn?: string | null;
  status?: string;
}

export interface Alert {
  id: number;
  type: "success" | "warning" | "info" | "error";
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  read: boolean;
  createdAt: string;
}

export interface Venue {
  id: number;
  name: string;
  building: string;
  latitude: number;
  longitude: number;
  defaultRadius: number;
  sessionCount?: number;
}

export interface PublicConfig {
  institutions: { id: number; name: string; shortName: string; domain: string; slug: string; shardKey?: string | null; logoUrl?: string | null; studentIdRule?: string | null; studentIdLength?: number | null }[];
  university: { id: number; name: string; shortName: string; domain: string; shardKey?: string | null; studentIdRule?: string | null; studentIdLength?: number | null };
  departments: { id: number; name: string; code: string }[];
}

export interface AuthPayload {
  user: User;
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  refreshExpiresIn: number;
}


