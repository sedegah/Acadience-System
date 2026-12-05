# Acadience

QR-based smart attendance for universities, with signed rotating QR tokens, GPS geofencing and a lecturer review workflow.

## Run locally

```bash
pnpm install
pnpm build
pnpm start
```

Open `http://localhost:4317`.

On first start the server bootstraps the Acadience University workspace, a catalogue of 33 academic departments, and the bootstrap administrator account defined in `server/bootstrap.js`. Sign in at `/admin/login`.

The database lives in `data/` and is gitignored. To start over, stop the server and delete `data/acadience.db*`; the setup screen returns on the next start.

### Optional local demo data

Demo seeding is disabled by default. It is only available for local development:

```bash
pnpm seed:demo
```

### Environment

Copy `.env.example` to `.env` for production. At minimum set:
- `ACADIENCE_JWT_SECRET` — 64+ random characters
- `PUBLIC_URL` — the public HTTPS origin (used by camera-scanned QR codes)
- `ACADIENCE_DATA_DIR` — persistent data location

Run with `node --env-file=.env server/index.js`.

## Product behaviour

- Students and lecturers sign in at `/`; administrators have a separate entry at `/admin/login`.
- Administrators are not attached to an academic department. Students and lecturers are.
- Staff IDs are not collected yet; student IDs remain in use.
- QR tokens rotate every 10 minutes (`qr_refresh_seconds = 600`).
- The default geofence radius is 250 m.
- One student account can only be bound to one device, and one device cannot be used by two student accounts.
- Camera-scanned QR codes open `/web-checkin`, which requires student ID, full name and course code before a flagged check-in is recorded.
- Lecturers and admins can import PDF, DOCX, XLSX and CSV rosters. Students without an account are created as unverified roster records, so absences can be tracked immediately.
- Session review separates present, late, flagged, rejected and not-checked-in students.

## Deployment status

The application is deployment-ready as a single Node service with a persistent SQLite volume. See [DEPLOYMENT.md](DEPLOYMENT.md) for the Cloudflare and Vercel constraints. A full Cloudflare Workers + D1 port was **not** applied here because this environment has no Cloudflare credentials, and Cloudflare D1 does not provide Postgres-style row-level security.
