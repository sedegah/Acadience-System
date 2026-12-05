import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Policy } from "../types";
import { Badge, Button, LoadingBlock, PageHeader, Switch, useToast } from "../components/ui";
import { Icon } from "../components/Icon";

export function AdminPoliciesPage() {
  const { push } = useToast();
  const [form, setForm] = useState<Policy | null>(null);
  const [original, setOriginal] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () => {
    api<{ policies: Policy }>("/admin/policies")
      .then((data) => {
        setForm(data.policies);
        setOriginal(data.policies);
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const update = <K extends keyof Policy>(key: K, value: Policy[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await api("/admin/policies", { method: "PUT", body: form });
      setOriginal(form);
      push({ title: "Policies saved", message: "New sessions will use these defaults immediately.", tone: "success" });
    } catch (err) {
      push({ title: "Could not save policies", message: (err as Error).message, tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <div className="page">
        <PageHeader eyebrow="Institution" title="Attendance policies" />
        {error ? <div className="notice notice--error">{error}</div> : <div className="card"><LoadingBlock label="Loading attendance policies" /></div>}
      </div>
    );
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(original);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Institution policy"
        title="Attendance policies"
        subtitle="Defaults applied to new attendance sessions. Existing sessions keep the policy that was in force when they started."
        actions={
          <Button variant="primary" icon="Settings" loading={saving} onClick={save} disabled={!dirty}>
            Save policies
          </Button>
        }
      />

      <div className="policy-grid">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Attendance rules</div><div className="card__sub">Thresholds that shape every session</div></div>
            <Icon name="Course" size={18} />
          </div>
          <div className="card__body policy-section">
            <div className="field">
              <label htmlFor="policy-threshold">Minimum attendance</label>
              <div className="radius-output"><b>{form.minAttendance}%</b><span>institution requirement</span></div>
              <input id="policy-threshold" type="range" min={0} max={100} step={1} value={form.minAttendance} onChange={(event) => update("minAttendance", Number(event.target.value))} />
              <span className="field__hint">Students below this level are flagged as at risk.</span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="policy-late">Late window</label>
                <select id="policy-late" className="select" value={form.lateWindowMin} onChange={(event) => update("lateWindowMin", Number(event.target.value))}>
                  {[5, 10, 15, 20, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
                </select>
                <span className="field__hint">Check-ins after this are marked late.</span>
              </div>
              <div className="field">
                <label htmlFor="policy-refresh">QR refresh interval</label>
                <select id="policy-refresh" className="select" value={form.qrRefreshSeconds} onChange={(event) => update("qrRefreshSeconds", Number(event.target.value))}>
                  {[300, 600, 900, 1200].map((seconds) => <option key={seconds} value={seconds}>Every {seconds / 60} minutes</option>)}
                </select>
                <span className="field__hint">Default rotation for new sessions.</span>
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="policy-radius">Default geofence radius</label>
                <select id="policy-radius" className="select" value={form.defaultRadiusM} onChange={(event) => update("defaultRadiusM", Number(event.target.value))}>
                  {[25, 50, 100, 150, 200, 250, 300].map((radius) => <option key={radius} value={radius}>{radius} m</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="policy-accuracy">Minimum GPS accuracy</label>
                <select id="policy-accuracy" className="select" value={form.minGpsAccuracyM} onChange={(event) => update("minGpsAccuracyM", Number(event.target.value))}>
                  {[10, 20, 30, 40, 50].map((accuracy) => <option key={accuracy} value={accuracy}>±{accuracy} m</option>)}
                </select>
              </div>
            </div>
            <div className="notice">
              <Icon name="Geofence" size={16} />
              <span>GPS proves proximity, not physical presence inside a room. Combine geofencing with review and optional device checks for a fair record.</span>
            </div>
          </div>
        </section>

        <section className="stack">
          <div className="card">
            <div className="card__head">
              <div><div className="card__title">Verification & privacy</div><div className="card__sub">Optional safeguards for this institution</div></div>
              <Badge tone="neutral" symbol={false}>{[form.flagUncertainGps, form.deviceBinding, form.selfieVerification].filter(Boolean).length} on</Badge>
            </div>
            <div className="card__body stack">
              <div className="toggle-row">
                <div>
                  <b>Flag uncertain GPS for review</b>
                  <p>Readings outside the accuracy threshold or close to the boundary are flagged, not automatically rejected.</p>
                </div>
                <Switch checked={form.flagUncertainGps} onChange={(value) => update("flagUncertainGps", value)} label="Flag uncertain GPS" />
              </div>
              <div className="toggle-row">
                <div>
                  <b>Bind account to one device</b>
                  <p>A check-in from another device is flagged for lecturer review. The first device is registered automatically.</p>
                </div>
                <Switch checked={form.deviceBinding} onChange={(value) => update("deviceBinding", value)} label="Bind account to one device" />
              </div>
              <div className="toggle-row">
                <div>
                  <b>Selfie verification <span className="badge badge--quiet" style={{ marginLeft: 4 }}>Optional</span></b>
                  <p>Students can opt in. Use only with clear privacy safeguards and a lawful basis.</p>
                </div>
                <Switch checked={form.selfieVerification} onChange={(value) => update("selfieVerification", value)} label="Selfie verification" />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card__head">
              <div><div className="card__title">Notifications</div><div className="card__sub">What students and lecturers receive</div></div>
              <Icon name="Alerts" size={18} />
            </div>
            <div className="card__body stack">
              <div className="toggle-row">
                <div>
                  <b>Notify students below threshold</b>
                  <p>Send an alert when a student falls below the institutional attendance requirement.</p>
                </div>
                <Switch checked={form.notifyBelowThreshold} onChange={(value) => update("notifyBelowThreshold", value)} label="Notify below threshold" />
              </div>
              <div className="toggle-row">
                <div>
                  <b>Notify students when a session starts</b>
                  <p>Students enrolled in the course receive an alert when a lecturer opens attendance.</p>
                </div>
                <Switch checked={form.notifySessionEvents} onChange={(value) => update("notifySessionEvents", value)} label="Notify session events" />
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <div><div className="card__title">Policy summary</div><div className="card__sub">A quick read of the current configuration</div></div>
          <Badge tone={dirty ? "flagged" : "verified"}>{dirty ? "Unsaved changes" : "Saved"}</Badge>
        </div>
        <div className="card__body">
          <div className="info-strip">
            <span className="info-chip"><Icon name="Analytics" size={13} /> <b>{form.minAttendance}%</b> minimum</span>
            <span className="info-chip"><Icon name="Geofence" size={13} /> <b>{form.defaultRadiusM} m</b> default fence</span>
            <span className="info-chip"><Icon name="Scan QR" size={13} /> rotates every <b>{form.qrRefreshSeconds}s</b></span>
            <span className="info-chip"><Icon name="Late" size={13} /> late after <b>{form.lateWindowMin}m</b></span>
            <span className="info-chip"><Icon name="Location" size={13} /> GPS <b>±{form.minGpsAccuracyM} m</b></span>
          </div>
        </div>
      </section>
    </div>
  );
}

