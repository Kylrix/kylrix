---
name: selfhost
description: Single-container self-hosting on local SQLite/libSQL, the `kylrix selfhost` CLI path, NAME-based rebranding, paid cloud-sync gating, and GHCR publish rules.
---

# Self-Hosting Architecture

Canonical operator docs: `SELFHOST.md`. Agent-facing repo notes: `selfhost/SKILL.md`.

## Runtime shape

- One Next.js standalone container: `ghcr.io/kylrix/kylrix:latest`.
- Database: a local SQLite file inside the container at `/app/data/kylrix.db`
  (`TURSO_DATABASE_URL=file:/app/data/kylrix.db`), persisted in the `kylrix-data` volume.
- No Appwrite, MariaDB, Redis, or separate API service. Never reintroduce them.
- Optional libSQL server mode: `docker-compose.sqld.yml` overlay (or `./selfhost.sh --sqld`)
  adds `ghcr.io/tursodatabase/libsql-server` with `kylrix-sqld-data:/var/lib/sqld` and points
  the app at `http://sqld:8080`. Port 8080 stays internal. Same architecture as Kylrix Cloud.
- Boot command: `node scripts/selfhost-bootstrap.mjs && node server.js`.
  The bootstrap applies `turso-schema.sql` idempotently (ignores "already exists" / "duplicate column").
  It applies schema to a remote URL only when `SELFHOSTED=true`, and retries for ~60s for sqld.
  Cloud deployments must keep `SELFHOSTED` unset so this bootstrap and entitlement policy stay closed.
- `SELFHOSTED=true` is what makes `lib/db/index.ts` fall back to a local file URL and what
  switches entitlement policy to the open suite.
- Never point two app replicas at one file-mode volume. In sqld mode the server owns the file,
  but keep one primary and back up `kylrix-sqld-data` (not `kylrix-data`).
- HTTPS: `docker-compose.proxy.yml` + `selfhost/Caddyfile` (or `./selfhost.sh --proxy --domain …`)
  runs Caddy with automatic TLS, sets runtime `APP_URL`/`BETTER_AUTH_URL`, and binds the app port
  to `APP_BIND` (default `127.0.0.1` in proxy mode). Keep the app port firewalled behind your own proxy.
- `MAINTENANCE_MODE=read_only` gates writes and server actions in `proxy.ts` with a retryable 503
  while reads/auth/health keep working. Migration ritual: enable read-only, stop the app, snapshot
  the volume, migrate, restore, set `off`. Sign-up is exempt from the gate.

## Branding (`NAME`)

- Server/runtime name: `getProductName()` (`lib/config/product.ts`) from `NAME` or `PRODUCT_NAME`.
- Client name: `getPublicProductName()` (`lib/config/product-client.ts`) from build-time
  `NEXT_PUBLIC_NAME` / `NEXT_PUBLIC_PRODUCT_NAME`.
- `next.config.js` mirrors `NAME` into `NEXT_PUBLIC_NAME`, so custom names require a local build
  (`./selfhost.sh --build`, `NAME=Acme ./selfhost.sh`, or `kylrix selfhost --name Acme --build`).
- Never hardcode the brand in new user-facing copy; import the helper instead.
- Shared `lib/` modules that can reach a client bundle (flows, badges, profile utils, email template
  catalog, WebMCP tools, agent prompts shown in UI) must use `getPublicProductName()`. Using the
  server helper there silently falls back to `Kylrix` in the browser because `NAME` is not inlined.
- Server-only routes/actions (`lib/actions/*`, email renderer, OG cards, scheduler, notifications)
  use `getProductName()`.

## CLI (`kylrix selfhost`)

`packages/cli/src/commands/selfhost.ts`:

- Auto-detects Docker, then Podman (`KYLRIX_CONTAINER_RUNTIME=docker|podman` overrides).
- Mints/persists secrets once in `~/.kylrix/selfhost/env` (mode 0600): `BETTER_AUTH_SECRET`,
  `KYLRIX_INTERNAL_JOBS_SECRET`, `ATTACHMENT_URL_SIGNING_SECRET`.
- Starts/reuses container `kylrix`, publishes `5003:3000`, mounts `kylrix-data:/app/data`,
  and points the CLI at `http://localhost:5003`.
- Health polling targets `127.0.0.1`, because rootless Podman publishes IPv4 only while
  `localhost` may resolve to `::1`.
- `--no-start` only persists env + switches the base URI. `--build` builds the current checkout.
  `--name` requires `--build` (client branding is compiled in).

## Cloud sync (paid)

- Self-hosted local features are free/unlimited; replication to a cloud node is paid.
- Pairing approval for `clientType === 'self_hosted_sync'` calls
  `getVerifiedProEntitlementForUser` + `billingTierHasPaidAccess` in `PairingService.decidePairing`.
- `syncHandshake` / `syncAccount` re-check the same entitlement (`assertCloudSyncPaidActor`).
- Never use `effectiveTierHasPaidAccess` here: on a self-hosted node it always returns `true`
  and silently defeats the paywall. Use the pure `billingTierHasPaidAccess` tier helper.
- Guidance: Pro for individuals; Teams/Org when the self-hosted instance belongs to an organization.

## GHCR publish ritual

- Workflow: `.github/workflows/docker-publish.yml`. It publishes only on `workflow_dispatch`
  or a commit message containing `[ci-build]` / `[enable-ci]`.
- Never publish from an unverified commit. Run `pnpm lint` and `pnpm build` first, commit the
  verified work, then make a second commit adding `[ci-build]` to trigger the image build.
- Immediately make a third commit removing the flag so later pushes do not republish.
- The image tags `latest` on `master`; `ghcr.io/kylrix/kylrix:latest` is what README, landing,
  compose, and the CLI pull. Keep all four references aligned.

## Dogfood checks

```bash
pnpm --filter @kylrix/cli build
KYLRIX_HOME=/tmp/kylrix-cli-test node packages/cli/dist/index.js selfhost --build
curl -s http://127.0.0.1:5003/api/health
```

Then sign up in the browser, restart the container, and confirm the account still exists
(the SQLite volume survives restarts). `--name` only changes branding after a local build.
