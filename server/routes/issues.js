import express from "express";
import { all, one, run, audit } from "../db.js";
import { requireAuth, requireRole, clientIp } from "../auth.js";
import { assertTenant } from "../access.js";
import { promptInjectionReason } from "../security.js";

export const issuesRouter = express.Router();

const CATEGORIES = ["Account access", "Attendance record", "QR check-in", "Device / login", "Course or roster", "Other"];
const STATUSES = ["open", "in_progress", "resolved"];

function mapIssue(row) {
  return {
    id: row.id,
    category: row.category,
    subject: row.subject,
    message: row.message,
    status: row.status,
    adminNote: row.admin_note || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    role: row.role,
    userId: row.user_id,
    userName: row.full_name || null,
    userEmail: row.email || null,
  };
}

issuesRouter.post("/issues", requireAuth, requireRole("student", "lecturer"), (req, res) => {
  const category = CATEGORIES.includes(req.body?.category) ? req.body.category : "Other";
  const subject = String(req.body?.subject || "").trim().slice(0, 120);
  const message = String(req.body?.message || "").trim().slice(0, 4000);
  if (subject.length < 4) return res.status(400).json({ error: "Add a short subject for the issue." });
  if (message.length < 10) return res.status(400).json({ error: "Describe the issue in a little more detail." });
  const promptRisk = promptInjectionReason(subject, message);
  if (promptRisk) return res.status(400).json({ error: promptRisk, code: "PROMPT_INJECTION_BLOCKED" });
  const result = run(
    "INSERT INTO issues (university_id, user_id, role, category, subject, message) VALUES (?, ?, ?, ?, ?, ?)",
    req.user.university_id,
    req.user.id,
    req.user.role,
    category,
    subject,
    message,
  );
  audit({
    universityId: req.user.university_id,
    actorId: req.user.id,
    actorName: req.user.full_name,
    action: "issue.created",
    entityType: "issue",
    entityId: result.lastInsertRowid,
    details: { subject, category },
    ip: clientIp(req),
  });
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

issuesRouter.get("/issues", requireAuth, requireRole("student", "lecturer"), (req, res) => {
  const issues = all(
    "SELECT * FROM issues WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
    req.user.id,
  ).map(mapIssue);
  res.json({ issues });
});

issuesRouter.get("/admin/issues", requireAuth, requireRole("admin"), (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const platform = Boolean(req.user.is_platform_admin);
  const params = [];
  const conditions = [];
  if (!platform) {
    conditions.push("i.university_id = ?");
    params.push(req.user.university_id);
  }
  if (status) {
    conditions.push("i.status = ?");
    params.push(status);
  }
  const rows = all(
    `SELECT i.*, u.full_name, u.email FROM issues i JOIN users u ON u.id = i.user_id
     ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
     ORDER BY CASE i.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, i.created_at DESC LIMIT 200`,
    ...params,
  ).map(mapIssue);
  const countRow = one(
    platform
      ? `SELECT
           SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
           SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_count
         FROM issues`
      : `SELECT
           SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
           SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_count
         FROM issues WHERE university_id = ?`,
    ...(platform ? [] : [req.user.university_id]),
  );
  const counts = {
    open: Number(countRow?.open_count || 0),
    inProgress: Number(countRow?.in_progress_count || 0),
    resolved: Number(countRow?.resolved_count || 0),
  };
  res.json({ issues: rows, counts });
});

issuesRouter.patch("/admin/issues/:id", requireAuth, requireRole("admin"), (req, res) => {
  const issue = one("SELECT * FROM issues WHERE id = ?", Number(req.params.id));
  if (!issue) return res.status(404).json({ error: "Issue not found." });
  assertTenant(req.user, issue, "issue");
  const status = STATUSES.includes(req.body?.status) ? req.body.status : issue.status;
  const note = String(req.body?.adminNote ?? issue.admin_note ?? "").trim().slice(0, 2000);
  const noteRisk = promptInjectionReason(note);
  if (noteRisk) return res.status(400).json({ error: noteRisk, code: "PROMPT_INJECTION_BLOCKED" });
  run("UPDATE issues SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?", status, note || null, new Date().toISOString(), issue.id);
  audit({
    universityId: issue.university_id,
    actorId: req.user.is_platform_admin && req.user.university_id !== issue.university_id ? null : req.user.id,
    actorName: req.user.full_name,
    action: "issue.updated",
    entityType: "issue",
    entityId: issue.id,
    details: { status },
    ip: clientIp(req),
  });
  const updated = one(
    "SELECT i.*, u.full_name, u.email FROM issues i JOIN users u ON u.id = i.user_id WHERE i.id = ?",
    issue.id,
  );
  res.json({ ok: true, issue: mapIssue(updated) });
});


issuesRouter.delete("/admin/issues/:id", requireAuth, requireRole("admin"), (req, res) => {
  const issue = one("SELECT * FROM issues WHERE id = ?", Number(req.params.id));
  if (!issue) return res.status(404).json({ error: "Issue not found." });
  assertTenant(req.user, issue, "issue");
  run("DELETE FROM issues WHERE id = ?", issue.id);
  audit({
    universityId: issue.university_id,
    actorId: req.user.is_platform_admin && req.user.university_id !== issue.university_id ? null : req.user.id,
    actorName: req.user.full_name,
    action: "issue.deleted",
    entityType: "issue",
    entityId: issue.id,
    details: { subject: issue.subject },
    ip: clientIp(req),
  });
  res.json({ ok: true });
});
