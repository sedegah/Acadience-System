import { useState, type FormEvent } from "react";
import { api } from "../lib/api";

export function DemoRequestForm() {
  const [form, setForm] = useState({ fullName: "", email: "", institution: "", roleTitle: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; message: string }>("/public/demo-request", {
        method: "POST",
        retry: false,
        body: form,
      });
      setSent(res.message || "Your campus demo request has been received.");
      setForm({ fullName: "", email: "", institution: "", roleTitle: "", notes: "" });
    } catch (err) {
      setError((err as Error).message || "Could not submit your request. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wo-demo-card">
      <div className="wo-demo-card__head">
        <b>Book a campus demo</b>
        <span>Request a walkthrough for your department or university.</span>
      </div>
      {sent ? (
        <div className="wo-demo-card__ok" role="status">
          <span>✓ {sent}</span>
        </div>
      ) : (
        <form className="wo-demo-form" onSubmit={submit}>
          <div className="wo-demo-grid">
            <input
              className="wo-demo-input"
              placeholder="Full name"
              value={form.fullName}
              onChange={(e) => setForm((c) => ({ ...c, fullName: e.target.value }))}
              required
            />
            <input
              className="wo-demo-input"
              type="email"
              placeholder="Work or campus email"
              value={form.email}
              onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))}
              required
            />
            <input
              className="wo-demo-input"
              placeholder="University or institution"
              value={form.institution}
              onChange={(e) => setForm((c) => ({ ...c, institution: e.target.value }))}
              required
            />
            <input
              className="wo-demo-input"
              placeholder="Role / department (optional)"
              value={form.roleTitle}
              onChange={(e) => setForm((c) => ({ ...c, roleTitle: e.target.value }))}
            />
          </div>
          <div className="wo-demo-row">
            <input
              className="wo-demo-input"
              placeholder="Anything we should prepare for your campus? (optional)"
              value={form.notes}
              onChange={(e) => setForm((c) => ({ ...c, notes: e.target.value }))}
            />
            <button type="submit" className="wo-btn" disabled={busy}>
              {busy ? "Sending…" : "Request demo"}
            </button>
          </div>
          {error && <div className="wo-demo-card__err">{error}</div>}
        </form>
      )}
    </div>
  );
}
