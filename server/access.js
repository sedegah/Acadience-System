const STUDENT_PERMISSIONS = [
  "student:access",
  "attendance:read",
  "checkin:write",
  "courses:read",
  "profile:read",
  "profile:write",
];

const LECTURER_PERMISSIONS = [
  "lecturer:access",
  "courses:read",
  "courses:write",
  "sessions:read",
  "sessions:write",
  "attendance:review",
  "reports:read",
  "roster:write",
  "profile:read",
  "profile:write",
];

const ADMIN_PERMISSIONS = [
  "admin:access",
  "institution:read",
  "institution:write",
  "departments:read",
  "departments:write",
  "users:read",
  "users:write",
  "devices:reset",
  "venues:read",
  "venues:write",
  "policies:read",
  "policies:write",
  "audit:read",
  "reports:read",
  "courses:read",
  "sessions:read",
  "sessions:review",
  "attendance:review",
  "profile:read",
  "profile:write",
];

export const ROLE_PERMISSIONS = Object.freeze({
  student: new Set(STUDENT_PERMISSIONS),
  lecturer: new Set([...LECTURER_PERMISSIONS, "student:access"]),
  admin: new Set([...ADMIN_PERMISSIONS, ...LECTURER_PERMISSIONS, ...STUDENT_PERMISSIONS]),
});

export function permissionsFor(role) {
  return [...(ROLE_PERMISSIONS[role] || [])].sort();
}

export function hasPermission(user, permission) {
  if (!user?.role) return false;
  if (!permission) return true;
  return ROLE_PERMISSIONS[user.role]?.has(permission) || false;
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Not signed in", code: "UNAUTHENTICATED" });
    if (!hasPermission(req.user, permission)) {
      return res.status(403).json({
        error: "Your role does not allow this action.",
        code: "FORBIDDEN",
        permission,
      });
    }
    next();
  };
}

/**
 * RLS-equivalent guard for code paths that must never trust an id supplied by
 * the client. The database triggers are the final line of defence; this helper
 * makes the intent explicit at the API boundary.
 */
export function assertTenant(user, row, label = "record") {
  if (!user) {
    const error = new Error("Not signed in.");
    error.status = 401;
    error.code = "UNAUTHENTICATED";
    throw error;
  }
  if (!row) return null;
  if (user.is_platform_admin) return row;
  if (Number(row.university_id) !== Number(user.university_id)) {
    const error = new Error(`That ${label} belongs to another institution.`);
    error.status = 404;
    error.code = "TENANT_MISMATCH";
    throw error;
  }
  return row;
}

export function tenantId(user) {
  return user?.university_id ?? null;
}
