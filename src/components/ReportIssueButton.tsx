import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { Button, Modal, useToast } from "./ui";
import { Icon } from "./Icon";

const CATEGORIES = ["Account access", "Attendance record", "QR check-in", "Device / login", "Course or roster", "Other"];

export function ReportIssueButton({ compact = false }: { compact?: boolean }) {
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ category: "Account access", subject: "", message: "" });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/issues", { method: "POST", body: form });
      push({ title: "Issue sent", message: "The platform team can now see your report.", tone: "success" });
      setForm({ category: "Account access", subject: "", message: "" });
      setOpen(false);
    } catch (err) {
      push({ title: "Could not send issue", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={compact ? "icon-btn" : "btn btn--ghost btn--small"} onClick={() => setOpen(true)} title="Report an issue" aria-label="Report an issue">
        <Icon name="Flagged" size={compact ? 17 : 14} />
        {!compact && <span>Report an issue</span>}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Report an issue"
        subtitle="Tell the platform team what is wrong. Your account details are attached automatically."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => document.getElementById("issue-form")?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }))}>
              Send issue
            </Button>
          </>
        }
      >
        <form id="issue-form" className="auth-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="issue-category">What is this about?</label>
            <select id="issue-category" className="select" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}>
              {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="issue-subject">Subject</label>
            <input id="issue-subject" className="input" placeholder="Short summary" value={form.subject} onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))} maxLength={120} required />
          </div>
          <div className="field">
            <label htmlFor="issue-message">What happened?</label>
            <textarea id="issue-message" className="textarea" placeholder="Describe the problem, what you expected, and anything you already tried." value={form.message} onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))} rows={5} maxLength={4000} required />
          </div>
        </form>
      </Modal>
    </>
  );
}
