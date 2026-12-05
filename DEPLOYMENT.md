# Deployment notes

## Current architecture

- Vite/React SPA served by an Express server (`server/index.js`).
- SQLite database at `data/acadience.db` (WAL mode).
- JWT access/refresh cookies, device-bound student sessions.
- Tenant isolation is enforced on every API query with `university_id` from the authenticated user.

This is a production-shaped single-tenant deployment package, but it is not a horizontally scalable serverless backend. SQLite needs a persistent disk.

## Vercel

Vercel can serve the built `dist/` SPA, but this Express + SQLite API cannot run unchanged on Vercel Functions:
- serverless filesystems are ephemeral;
- SQLite WAL files and write concurrency do not fit the function model;
- long-lived SSE streams need a different transport.

Recommended path:
1. Move the database to managed Postgres (Neon/Supabase/RDS).
2. Replace `node:sqlite` calls with a Postgres client.
3. Deploy API routes as Vercel Functions.
4. Use row-level security (RLS) in Postgres, with `university_id` as the tenant claim.
5. Configure `PUBLIC_URL` and `ACADIENCE_JWT_SECRET`, and use HTTPS so browser geolocation and camera APIs work.

## Cloudflare

A complete Workers + D1 backend has **not** been deployed or applied to an existing Cloudflare account:
- this environment has no `CLOUDFLARE_API_TOKEN`, no account ID and no authenticated Wrangler session;
- deleting Cloudflare resources without explicit account access is unsafe;
- D1 is SQLite, so Postgres-style RLS is not available. Tenant isolation would have to be implemented explicitly in every Worker query, or the data layer moved to Postgres.

If Cloudflare is the target, the next step is a dedicated migration:
1. Provide an API token with Workers, D1, R2 and Pages permissions.
2. Create a Worker (`acadience-api`) and a D1 database.
3. Translate the SQLite schema to D1 migrations.
4. Port JWT, device binding, attendance token HMAC and geofence logic to Worker handlers.
5. Add tenant-scoped prepared statements and tests that prove cross-tenant access is impossible.
6. Point the frontend `VITE_API_BASE_URL` at the Worker and deploy the SPA to Pages.

Do not reuse the SQLite file as the source of truth for a multi-instance deployment.

## Production checklist

- Set a strong `ACADIENCE_JWT_SECRET`; never commit it.
- Set `PUBLIC_URL` to the HTTPS origin so QR codes open on phones.
- Put the SQLite data directory on a persistent volume.
- Configure TLS; geolocation and camera access are blocked on insecure origins.
- Configure an email provider for registration OTP delivery. The current endpoint returns a development code because no mail provider is wired in.
- Back up the database and audit log.
- Replace the local `data/.jwt-secret` with an environment secret.
