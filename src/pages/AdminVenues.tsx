import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { Venue } from "../types";
import { Badge, Button, Empty, LoadingBlock, Modal, PageHeader, useToast } from "../components/ui";
import { Icon } from "../components/Icon";
import { GeofenceMap } from "../components/GeofenceMap";

const blankForm = { name: "", building: "", latitude: "5.65062", longitude: "-0.18691", defaultRadius: "250" };

export function AdminVenuesPage() {
  const { push } = useToast();
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Venue | null>(null);
  const [form, setForm] = useState(blankForm);
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<{ venues: Venue[] }>("/admin/venues")
      .then((data) => {
        setVenues(data.venues);
        setSelectedId((current) => current || data.venues[0]?.id || null);
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(load, []);

  const selected = useMemo(() => venues?.find((venue) => venue.id === selectedId) || venues?.[0], [venues, selectedId]);
  const totalSessions = venues?.reduce((sum, venue) => sum + (venue.sessionCount || 0), 0) || 0;
  const avgRadius = venues?.length ? Math.round(venues.reduce((sum, venue) => sum + venue.defaultRadius, 0) / venues.length) : 0;

  const openCreate = () => {
    setEditing(null);
    setForm(blankForm);
    setModalOpen(true);
  };

  const openEdit = (venue: Venue) => {
    setEditing(venue);
    setForm({
      name: venue.name,
      building: venue.building || "",
      latitude: String(venue.latitude),
      longitude: String(venue.longitude),
      defaultRadius: String(venue.defaultRadius),
    });
    setModalOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const body = {
        name: form.name,
        building: form.building,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        defaultRadius: Number(form.defaultRadius),
      };
      if (editing) {
        await api(`/admin/venues/${editing.id}`, { method: "PATCH", body });
        push({ title: "Venue updated", message: `${body.name} has new coordinates or radius.`, tone: "success" });
      } else {
        const result = await api<{ id: number }>("/admin/venues", { method: "POST", body });
        setSelectedId(result.id);
        push({ title: "Venue registered", message: `${body.name} can now be used for sessions.`, tone: "success" });
      }
      setModalOpen(false);
      load();
    } catch (err) {
      push({ title: "Could not save venue", message: (err as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Campus infrastructure"
        title="Venues & geofences"
        subtitle="Registered rooms, reusable coordinates and the default boundary used when a lecturer starts a session."
        actions={<Button variant="primary" icon="Geofence" onClick={openCreate}>Register venue</Button>}
      />

      {error && <div className="notice notice--error">{error}</div>}

      <div className="stat-grid">
        <div className="stat"><div className="stat__top"><span className="stat__label">Venues</span><span className="stat__icon"><Icon name="University" size={14} /></span></div><div><div className="stat__value">{venues?.length ?? "—"}</div><div className="stat__meta">Registered spaces</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Sessions hosted</span><span className="stat__icon"><Icon name="Schedule" size={14} /></span></div><div><div className="stat__value">{totalSessions}</div><div className="stat__meta">Across all time</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Average radius</span><span className="stat__icon"><Icon name="Geofence" size={14} /></span></div><div><div className="stat__value">{avgRadius} m</div><div className="stat__meta">Reusable default</div></div></div>
        <div className="stat"><div className="stat__top"><span className="stat__label">Buildings</span><span className="stat__icon"><Icon name="Location" size={14} /></span></div><div><div className="stat__value">{new Set(venues?.map((venue) => venue.building)).size || 0}</div><div className="stat__meta">Campus coverage</div></div></div>
      </div>

      <div className="grid grid--wide-left">
        <section className="card">
          <div className="card__head">
            <div><div className="card__title">Registered venues</div><div className="card__sub">Select a room to preview its geofence</div></div>
            <Badge tone="neutral" symbol={false}>{venues?.length || 0} venues</Badge>
          </div>
          <div className="card__body">
            {!venues ? <LoadingBlock label="Loading venues" /> : venues.length ? (
              <div className="venue-list">
                {venues.map((venue) => (
                  <button
                    type="button"
                    key={venue.id}
                    className={`venue-list__item ${venue.id === selected?.id ? "is-selected" : ""}`}
                    onClick={() => setSelectedId(venue.id)}
                  >
                    <span className="venue-card__icon"><Icon name="Location" size={17} /></span>
                    <span className="venue-card__body">
                      <b>{venue.name}</b>
                      <p>{venue.building || "Campus venue"} · {Number(venue.latitude).toFixed(5)}, {Number(venue.longitude).toFixed(5)}</p>
                      <span className="venue-card__meta">
                        <span className="tiny muted">{venue.defaultRadius} m geofence</span>
                        <span className="tiny muted">{venue.sessionCount || 0} sessions</span>
                      </span>
                    </span>
                    <span className="venue-list__action">
                      <Button size="small" onClick={(event) => { event.stopPropagation(); openEdit(venue); }}>Edit</Button>
                    </span>
                  </button>
                ))}
              </div>
            ) : <Empty icon="Geofence" title="No venues registered" action={<Button variant="primary" onClick={openCreate}>Register the first venue</Button>}>Add the rooms lecturers use so a session can copy verified coordinates.</Empty>}
          </div>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card__head">
              <div><div className="card__title">{selected?.name || "Geofence preview"}</div><div className="card__sub">{selected?.building || "Select a venue"}</div></div>
              {selected && <Badge tone="verified">{selected.defaultRadius} m</Badge>}
            </div>
            <div className="card__body--tight">
              {selected ? (
                <GeofenceMap
                  venueName={selected.name}
                  building={selected.building}
                  radiusM={selected.defaultRadius}
                  mode="venue"
                  showMeta={false}
                  className="map-frame--tall"
                />
              ) : <div className="skeleton" style={{ height: 300 }} />}
            </div>
          </section>
          {selected && (
            <section className="card">
              <div className="card__body">
                <div className="kv"><span>Coordinates</span><b className="mono">{selected.latitude}, {selected.longitude}</b></div>
                <div className="kv"><span>Default radius</span><b>{selected.defaultRadius} m</b></div>
                <div className="kv"><span>Sessions hosted</span><b>{selected.sessionCount || 0}</b></div>
                <Button className="btn--block" icon="Geofence" onClick={() => openEdit(selected)} style={{ marginTop: 11 }}>
                  Edit geofence
                </Button>
              </div>
            </section>
          )}
          <div className="notice">
            <Icon name="Geofence" size={16} />
            <span>Geofence defaults apply to new sessions. Changing a venue never rewrites the location stored on a past attendance record.</span>
          </div>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit venue" : "Register a venue"}
        subtitle="Coordinates are copied into each session so historical records remain stable."
        footer={
          <>
            <Button onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => document.getElementById("venue-form")?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }))}>
              {editing ? "Save changes" : "Register venue"}
            </Button>
          </>
        }
      >
        <form id="venue-form" className="auth-form" onSubmit={save}>
          <div className="field">
            <label htmlFor="venue-name">Venue name</label>
            <input id="venue-name" className="input" placeholder="e.g. Lecture Hall A" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
          </div>
          <div className="field">
            <label htmlFor="venue-building">Building</label>
            <input id="venue-building" className="input" placeholder="e.g. Engineering Block" value={form.building} onChange={(event) => setForm((current) => ({ ...current, building: event.target.value }))} />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="venue-lat">Latitude</label>
              <input id="venue-lat" className="input" type="number" step="0.00001" value={form.latitude} onChange={(event) => setForm((current) => ({ ...current, latitude: event.target.value }))} required />
            </div>
            <div className="field">
              <label htmlFor="venue-lng">Longitude</label>
              <input id="venue-lng" className="input" type="number" step="0.00001" value={form.longitude} onChange={(event) => setForm((current) => ({ ...current, longitude: event.target.value }))} required />
            </div>
          </div>
          <div className="field">
            <label htmlFor="venue-radius">Default geofence radius</label>
            <div className="radius-output"><b>{form.defaultRadius} m</b><span>15–300 m</span></div>
            <input id="venue-radius" type="range" min={15} max={300} step={5} value={form.defaultRadius} onChange={(event) => setForm((current) => ({ ...current, defaultRadius: event.target.value }))} />
          </div>
          <div className="notice">
            <Icon name="Location" size={15} />
            <span>GPS accuracy is inherently variable. The session policy decides whether an uncertain reading is flagged for review.</span>
          </div>
        </form>
      </Modal>
    </div>
  );
}

