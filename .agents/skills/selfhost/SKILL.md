# Self-Hosting Architecture

Canonical operator docs: `SELFHOST.md`.

## Runtime shape

- One Node container (`node:22-bookworm-slim`, non-root `node`): `ghcr.io/kylrix/kylrix:latest`.
- TanStack Start server built with `SELFHOST_BUILD=1 pnpm --filter @kylrix/web build:selfhost`
  into `apps/web/dist/{client,server}`. Node entry: `apps/web/server.mjs` (Vite client static
  serving + Web Fetch adapter to `dist/server/index.js` + in-process maintenance scheduler).
- Database: local SQLite at `/app/data/kylrix.db` (`TURSO_DATABASE_URL=file:/app/data/kylrix.db`),
  persisted in the `kylrix-data` volume. WAL, `busy_timeout=5000`, `synchronous=NORMAL`.
- No sqld, Appwrite, MariaDB, Redis, or separate API service. Never reintroduce them.
- Boot command: `node apps/web/scripts/selfhost-bootstrap.mjs && exec node apps/web/server.mjs`.
  Bootstrap creates the data dir, applies pragmas, and applies `turso-schema.sql` idempotently
  (ignores "already exists" / "duplicate column"). It skips remote URLs unless `SELFHOSTED=true`.
- `SELFHOSTED=true` enables self-host defaults in `apps/web/server.mjs` and open entitlements.
  Cloud must keep `SELFHOSTED` unset; never build the cloud image with it baked in.
- One writer: never point two app replicas at one file-mode volume. Scale vertically or move to
  an external libSQL/Turso database.
- HTTPS: `docker-compose.proxy.yml` + `selfhost/Caddyfile` (or `./selfhost.sh --proxy --domain …`)
  runs Caddy with automatic TLS, sets runtime `APP_URL`/`BETTER_AUTH_URL` to `https://$DOMAIN`,
  and binds the app port to `127.0.0.1` by default.
- `MAINTENANCE_MODE=read_only` gates non-GET requests in `src/server.ts` with a retryable 503;
  reads, auth, and `/api/health` stay available. Migration ritual: enable read-only, stop app,
  snapshot `/app/data` (or volume `kylrix-data`), upgrade/migrate, start, set `off`.
- Realtime is disabled by default on self-host (`configuredRealtimeHost()` returns empty when
  `VITE_SELFHOSTED`/`SELFHOSTED` is set). Local-first sync works without it; set `REALTIME_HOST`
  explicitly to point at a compatible realtime server.

## Auth & origins

- `src/lib/deployment-mode.ts` centralizes `SELFHOSTED` detection, public origin, trusted cloud
  origin filtering, and realtime host resolution; both server and browser safe.
- Self-host defaults in `server.mjs`: `AUTH_EMAIL_PASSWORD_SIGNUP=true`,
  `AUTH_PASSKEY_SIGNUP=false`, `AUTH_PASSWORDLESS_MODE=false`, `PRICING_TIERS_ENABLED=false`.
  Explicit env vars always win. First account signs up with email/password in the browser.
- `APP_URL`/`BETTER_AUTH_URL` must match the URL users open (or Better Auth trusted-origin checks
  fail). Behind Caddy the proxy sets forwarded proto/host headers; `server.ts` honors
  `x-forwarded-proto` for HSTS.
- Cloud origins (`kylrix.tech`, `kylrix.space`) are excluded from trusted origins when
  `SELFHOSTED=true`.

## CLI (`kylrix selfhost`)

`packages/cli/src/commands/selfhost.ts`:

- Auto-detects Docker, then Podman (`KYLRIX_CONTAINER_RUNTIME=docker|podman` overrides).
- Mints/persists secrets once in `~/.kylrix/selfhost/env` (0600): `BETTER_AUTH_SECRET`,
  `KYLRIX_INTERNAL_JOBS_SECRET`, `ATTACHMENT_URL_SIGNING_SECRET`.
- Starts/reuses container `kylrix`, publishes `5003:3000`, mounts `kylrix-data:/app/data`,
  and points the CLI at `http://localhost:5003`.
- Health polling targets `127.0.0.1` (rootless Podman publishes IPv4 only while localhost may
  resolve to `::1`). `--no-start` persists env + switches the base URI; `--build` builds the
  current checkout (Dockerfile at the TanStack repo root).

## Cloud sync (paid)

- Self-hosted local features are free/unlimited; replication to a cloud node is paid.
- Pairing approval for `clientType === 'self_hosted_sync'` requires paid cloud Billing status in
  `src/server/pairing.ts` (`apiBillingStatus(userId).active`), independent of local self-host
  entitlement overrides.

## GHCR publish ritual

- Workflow: `.github/workflows/docker-publish.yml`. The deploy workflow calls it after its
  lint + production build job succeeds on `run`, independent of the Cloudflare deploy step.
  Manual dispatch is gated on `vars.SUCCESSFUL_BUILD == 'true'`.
- Never publish from an unverified commit. Run `pnpm lint` and `pnpm build` (and
  `pnpm build:selfhost`) first, commit the verified work, then set `SUCCESSFUL_BUILD=true` if asked.
- The image tags `latest` on `run`; `ghcr.io/kylrix/kylrix:latest` is what README, landing,
  compose, and the CLI pull. Keep all references aligned.

## Dogfood checks

```bash
pnpm --filter @kylrix/cli build
KYLRIX_HOME=/tmp/kylrix-cli-test node packages/cli/dist/index.js selfhost --build
curl -s http://127.0.0.1:5003/api/health
```

Then sign up in the browser, restart the container, and confirm the account still exists
(the SQLite volume survives restarts).
