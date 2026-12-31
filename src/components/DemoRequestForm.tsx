import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { getTurnstileToken } from "../lib/turnstile";

export function DemoRequestForm() {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    institution: "",
    roleTitle: "",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const turnstileToken = await getTurnstileToken("demo_request");
      const res = await api<{ ok: boolean; message: string }>("/public/demo-request", {
        method: "POST",
        retry: false,
        body: { ...form, turnstileToken },
      });
      setSent(res.message || "Your campus demo request has been received. We will follow up by email.");
      setForm({ fullName: "", email: "", institution: "", roleTitle: "", notes: "" });
    } catch (err) {
      setError((err as Error).message || "Could not submit your request. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="wo-demo-success" role="status" aria-live="polite">
        <span className="wo-demo-success__badge">✓ Request received</span>
        <h3>We’ll be in touch</h3>
        <p>{sent}</p>
        <div className="wo-btns" style={{ marginTop: 18 }}>
          <Link to="/" className="wo-btn">
            Back to overview
          </Link>
          <button type="button" className="wo-btn line" onClick={() => setSent(null)}>
            Send another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="wo-demo-form" onSubmit={submit}>
      <div className="wo-demo-grid">
        <label className="wo-demo-field">
          <span>Full name</span>
          <input
            className="wo-demo-input"
            placeholder="Dr. Kwesi Amponsah"
            value={form.fullName}
            onChange={(e) => setForm((c) => ({ ...c, fullName: e.target.value }))}
            required
          />
        </label>
        <label className="wo-demo-field">
          <span>Email</span>
          <input
            className="wo-demo-input"
            type="email"
            placeholder="name@university.edu.gh"
            value={form.email}
            onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))}
            required
          />
        </label>
        <label className="wo-demo-field">
          <span>Institution</span>
          <input
            className="wo-demo-input"
            placeholder="University of Ghana"
            value={form.institution}
            onChange={(e) => setForm((c) => ({ ...c, institution: e.target.value }))}
            required
          />
        </label>
        <label className="wo-demo-field">
          <span>Role (optional)</span>
          <input
            className="wo-demo-input"
            placeholder="Head of Department"
            value={form.roleTitle}
            onChange={(e) => setForm((c) => ({ ...c, roleTitle: e.target.value }))}
          />
        </label>
      </div>

      <label className="wo-demo-field">
        <span>Notes (optional)</span>
        <textarea
          className="wo-demo-input wo-demo-textarea"
          rows={3}
          placeholder="Preferred day or anything we should know…"
          value={form.notes}
          onChange={(e) => setForm((c) => ({ ...c, notes: e.target.value }))}
        />
      </label>

      {error && <div className="wo-demo-card__err">{error}</div>}

      <div className="wo-demo-submit">
        <button type="submit" className="wo-btn" disabled={busy}>
          {busy ? "Sending…" : "Request demo"}
        </button>
      </div>
    </form>
  );
}
