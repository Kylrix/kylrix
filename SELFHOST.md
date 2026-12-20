# Self-hosting Kylrix

Kylrix runs as **one small Node container with a local SQLite file**. No external database,
redis, object store, Appwrite, or sqld sidecar is required. The same container can host Kylrix
itself behind Caddy with automatic HTTPS.

- Image: `ghcr.io/kylrix/kylrix:latest`
- Runtime: TanStack Start built for Node 22 (`apps/web/server.mjs`)
- Data: `/app/data/kylrix.db` on the named volume `kylrix-data` (WAL mode)
- Health: `GET /api/health`
- Internal port: `3000` (published on host `5003` by default)

## Quick start

### 1. CLI (one command)

```bash
npm install -g @kylrix/cli   # once, if you want the CLI
kylrix selfhost
```

The CLI detects Docker or Podman, generates secrets once in `~/.kylrix/selfhost/env` (mode `0600`),
starts/reuses the container `kylrix`, mounts `kylrix-data:/app/data`, waits for `/api/health`, and
points the CLI at `http://localhost:5003`. Open the URL and create the first account in the browser.

Useful flags:

```bash
kylrix selfhost --port 8080        # publish a different host port
kylrix selfhost --no-start         # mint env + point the CLI without starting
kylrix selfhost --build            # build the current checkout instead of pulling
```

### 2. Installer script

From a checkout:

```bash
./selfhost.sh
./selfhost.sh --port 8080
./selfhost.sh --url http://192.168.1.10:5003   # LAN/public non-HTTPS access
./selfhost.sh --build
```

From the internet (clones the `run` branch into `~/kylrix-selfhost`):

```bash
curl -fsSL https://raw.githubusercontent.com/Kylrix/kylrix/run/selfhost.sh | bash
```

The script mints `.env` idempotently (preserving secrets on re-runs), pulls or builds the image,
starts `kylrix` with Compose, and waits for the health check. It works with Docker Compose,
`docker-compose`, Podman Compose, and `podman-compose`.

### 3. Docker directly

```bash
docker run -d --name kylrix --restart unless-stopped \
  -p 5003:3000 \
  -v kylrix-data:/app/data \
  -e BETTER_AUTH_SECRET="$(openssl rand -hex 32)" \
  -e KYLRIX_MEK="$(openssl rand -hex 32)" \
  ghcr.io/kylrix/kylrix:latest
```

Both secrets are required in production: `BETTER_AUTH_SECRET` signs sessions, and `KYLRIX_MEK`
roots the managed-vault seal chain. Keep them secret and backed up. `kylrix selfhost` and
`./selfhost.sh` mint and persist them for you.

Open **http://localhost:5003**. The image defaults to `APP_URL=http://localhost:5003`; if you map
a different public port or hostname, set `APP_URL`, `BETTER_AUTH_URL`, and the `NEXT_PUBLIC_*` URL
variables to the exact URL users open (see [Configuration](#configuration)).

### 4. Compose without the script

```bash
cp env.example .env
# set BETTER_AUTH_SECRET and KYLRIX_MEK (openssl rand -hex 32 each) in .env
docker compose up -d
```

## HTTPS with a domain

Use proxy mode to run Caddy on ports 80/443 with automatic Let's Encrypt certificates. Caddy
proxies to `kylrix:3000` over the private Compose network, the app port is bound to
`127.0.0.1:5003` by default, and public URLs are rewritten to `https://$DOMAIN`.

```bash
./selfhost.sh --proxy --domain workspace.example.com
```

Or manually:

```bash
export DOMAIN=workspace.example.com
export APP_BIND=127.0.0.1
docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d
```

Requirements: DNS `A`/`AAAA` for the domain pointing at the host, ports 80 and 443 reachable (TCP
and UDP/443 for HTTP/3), and a host with a public IP. Caddy stores certificates in the
`caddy-data` volume. Security headers (HSTS, `nosniff`, frame protection, referrer policy) are
applied by both Caddy and the Node server; the app honors `X-Forwarded-Proto`/`X-Forwarded-Host`.

If you terminate TLS with your own reverse proxy instead, forward `Host`, `X-Forwarded-Host`,
`X-Forwarded-Proto`, and `X-Forwarded-For`, and set `APP_URL`/`BETTER_AUTH_URL` to the public
`https://` URL. Better Auth rejects mismatched origins.

## What runs inside the container

1. `apps/web/scripts/selfhost-bootstrap.mjs`
   - creates the SQLite directory,
   - applies `PRAGMA journal_mode=WAL`, `busy_timeout=5000`, `synchronous=NORMAL`,
     `foreign_keys=ON`, `temp_store=MEMORY`,
   - applies `turso-schema.sql` statement by statement, ignoring expected "already exists" and
     "duplicate column" errors so every boot safely upgrades additive schema.
2. `apps/web/server.mjs` (Node 22, non-root user `node`)
   - serves built client assets from `apps/web/dist/client` with immutable caching for hashed
     `/assets/` and ETag/304 support,
   - converts Node HTTP requests to Web `Request`s and forwards them to the TanStack Start server
     bundle (`apps/web/dist/server/index.js`),
   - runs the maintenance tick every 60s in-process (scheduled jobs + expired trash purge), so no
     external cron, queue, or Durable Object is required,
   - uses an in-process rate limiter when the Cloudflare Durable Object binding is absent,
   - handles `SIGTERM`/`SIGINT` gracefully.

Local-first sync, vault crypto, MCP, and auth all continue to work offline/single-node. Outbound
cloud realtime is **disabled** in self-host mode by default (no silent phone-home). Set
`REALTIME_HOST` only if you run a compatible realtime service.

## First account and auth

Self-hosted instances default to:

| Variable | Self-host default |
|---|---|
| `AUTH_EMAIL_PASSWORD_SIGNUP` | `true` |
| `AUTH_PASSKEY_SIGNUP` | `false` |
| `AUTH_PASSWORDLESS_MODE` | `false` |
| `PRICING_TIERS_ENABLED` | `false` |

Open the app and sign up with email + password to create the first account. Explicit environment
variables always win. Passkeys can be enabled later with `AUTH_PASSKEY_SIGNUP=true` once users
exist. No email provider is required for basic email/password auth; configure
`LOOPS_API` (and optionally `LOOPS_NOTIFICATION_TEMPLATE_ID`, `EMAIL_FROM`) if you want verification or reset emails.

Cloud domains (`kylrix.tech`, `kylrix.space`) are not trusted on self-hosted deployments. Keep
`APP_URL`/`BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` set to the exact public origin.

## Configuration

Required:

| Variable | Notes |
|---|---|
| `BETTER_AUTH_SECRET` | Random string, **at least 32 characters** (`openssl rand -hex 32`). Required at boot; signs Better Auth sessions. |
| `KYLRIX_MEK` | Strong random secret (`openssl rand -hex 32`, 32-byte base64, or 64 hex chars) in production. Roots the managed-vault seal chain. Protect and back up it with the database; changing it after seal roots exist strands managed vault unlock. |
| `APP_URL` / `BETTER_AUTH_URL` | Public origin users open, e.g. `https://workspace.example.com` or `http://localhost:5003`. |
| `TURSO_DATABASE_URL` | Defaults to `file:/app/data/kylrix.db`. Use `libsql://…` + `TURSO_AUTH_TOKEN` for an external database. |

Common self-host variables:

| Variable | Default | Notes |
|---|---|---|
| `SELFHOSTED` | `true` in image/server | Enables self-host defaults and local schema bootstrap. Never set on Cloud. |
| `PORT` | `3000` | Internal listen port. |
| `BIND_HOST` | `0.0.0.0` | Set to `127.0.0.1` when a local reverse proxy fronts the app. |
| `APP_PORT` | `5003` | Host port used by Compose/installer. |
| `APP_BIND` | `0.0.0.0` (`127.0.0.1` in proxy mode) | Host bind address for Compose. |
| `DOMAIN` | — | Public hostname for Caddy proxy mode. |
| `NAME` | `Kylrix` | Display/compatibility name. |
| `MAINTENANCE_MODE` | `off` | `read_only` returns 503 for writes while reads/auth/health stay up. |
| `REALTIME_HOST` | empty (disabled) | Optional compatible realtime host. |
| `KYLRIX_INTERNAL_JOBS_SECRET` | minted | Signs internal job requests; also auto-run in-process. |
| `ATTACHMENT_URL_SIGNING_SECRET` | minted | Signs attachment URLs. |
| `PRICING_TIERS_ENABLED` | `false` | Cloud billing UI is hidden on self-host. |

Optional billing providers (`BLOCKBEE_API`, `BACHS_API`, webhook secrets) can be added if you want
to sell plans on your own instance; without them checkout is hidden and the local suite is open.
See `env.example` for the full list.

`TURSO_DATABASE_URL=file:/app/data/kylrix.db` is a local file. If you point at a remote libSQL/
Turso database, set `TURSO_AUTH_TOKEN` and remember the bootstrap applies the schema to remote URLs
only when `SELFHOSTED=true` (which it is in this container).

## Backups and restore

Everything lives in the `kylrix-data` volume. The database can be snapshotted safely while the
container runs with SQLite's online backup:

```bash
mkdir -p backups
docker exec kylrix node -e "
  const { createClient } = require('@libsql/client');
  (async () => {
    const db = createClient({ url: 'file:/app/data/kylrix.db' });
    await db.execute(\"VACUUM INTO '/app/data/backup-$(date +%Y%m%d-%H%M%S).db'\");
    db.close();
  })()
"
docker cp kylrix:/app/data ./backups/
```

Or stop the container and copy the volume:

```bash
docker compose stop kylrix
docker run --rm -v kylrix-data:/data -v "$PWD/backups:/backup" alpine \
  tar czf /backup/kylrix-$(date +%Y%m%d-%H%M%S).tar.gz -C /data .
docker compose start kylrix
```

Restore by stopping the app, replacing `/app/data` contents (including `kylrix.db-wal`/
`kylrix.db-shm`, or removing old WAL files after restoring a clean `.db` snapshot), and starting
again. Always make a backup before upgrading.

## Upgrades

```bash
# pull latest image + recreate container (volume preserved)
docker compose pull kylrix
docker compose up -d kylrix
# or with the installer:
./selfhost.sh
```

Or from source: `./selfhost.sh --build`. The new container bootstraps additive schema changes on
start. Stop writes with `MAINTENANCE_MODE=read_only` for larger migrations, back up the database,
then restart normally.

The published image is built from the `run` branch by
`.github/workflows/docker-publish.yml`. The deploy workflow calls it after its lint + production
build job succeeds, independent of the Cloudflare deploy step. Manual dispatch is available for
verified commits while `vars.SUCCESSFUL_BUILD == 'true'`. Building locally uses
`SELFHOST_BUILD=1 pnpm --filter @kylrix/web build:selfhost` inside Docker.

## Running the Node build without Docker

```bash
pnpm install
pnpm build:selfhost
export BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
export TURSO_DATABASE_URL="file:$PWD/data/kylrix.db"
export APP_URL="http://localhost:3000"
node apps/web/scripts/selfhost-bootstrap.mjs
node apps/web/server.mjs
```

`PORT` defaults to 3000. For local development use `pnpm dev` (port 3005, Vite dev server) instead.

## Security defaults

- Non-root container user, slim Node 22 image, no shell tooling required at runtime.
- `nosniff`, frame protection, strict referrer policy, COOP/CORP, permissions policy; HSTS added
  when the request is HTTPS (including `X-Forwarded-Proto: https` from Caddy).
- Rate limits applied in-process per client IP (auth mutations, API, MCP, page requests).
- Better Auth trusted origins limited to the configured origin (cloud domains excluded on
  self-host).
- Cloud billing gates and outbound cloud realtime disabled by default.
- Maintenance read-only gate returns retryable 503 for non-GET writes while leaving auth, health,
  and reads available.
- Secrets live in `.env` (mode `0600` when minted by scripts) or `~/.kylrix/selfhost/env`; never
  baked into the image or committed. Protect and back up **`KYLRIX_MEK`** and
  **`BETTER_AUTH_SECRET`**. Rotate `BETTER_AUTH_SECRET` by updating `.env` and recreating the
  container (this signs out existing sessions). Do not casually change `KYLRIX_MEK`: after seal
  roots exist it must match the key that sealed them or managed vault unlock fails
  (`Seal root exists but cannot be opened with the current KYLRIX_MEK`); complete a managed
  rotation before changing it.
- Accounts without a personal master password/passkey use managed vault unlock rooted in
  `KYLRIX_MEK`, so anyone who controls the server environment can unwrap managed vaults. Users
  should set a personal master password or passkey to make their vault zero-exposure to the server.
- `selfhost.sh` and `kylrix selfhost` mint and persist `BETTER_AUTH_SECRET`, `KYLRIX_MEK`,
  `KYLRIX_INTERNAL_JOBS_SECRET`, and `ATTACHMENT_URL_SIGNING_SECRET`; preserve them across
  upgrades.
- Do not run multiple app replicas against one SQLite file volume. One container, one writer.
  For higher concurrency move to a remote libSQL/Turso database.

## Troubleshooting

```bash
docker compose ps
docker compose logs -f kylrix
curl -s http://127.0.0.1:5003/api/health
curl -s http://127.0.0.1:3000/api/health   # inside the container network
```

- **`BETTER_AUTH_SECRET must be set...`** — generate one with `openssl rand -hex 32` and put it in
  `.env`, then recreate the container.
- **Health is up but login fails with origin errors** — `APP_URL`/`BETTER_AUTH_URL` do not match
  the browser URL, or a reverse proxy is not forwarding `Host`/`X-Forwarded-Proto`.
- **Port already in use** — pick another host port (`./selfhost.sh --port 8080`) and update
  `APP_URL` accordingly (the script writes it to `.env`).
- **Data did not persist** — confirm the volume mount `kylrix-data:/app/data` and that
  `TURSO_DATABASE_URL=file:/app/data/kylrix.db`.
- **Caddy cannot get a certificate** — ensure DNS points at the host and ports 80/443 are open.
  Check `docker compose -f docker-compose.yml -f docker-compose.proxy.yml logs caddy`.
- **Database locked / slow writes** — ensure only one container writes the file volume; WAL and a
  5s busy timeout are enabled by default.

## Paid cloud sync (optional)

A self-hosted node is fully usable for free with local features. Linking it to a Kylrix Cloud
account for off-site replication requires a paid cloud plan on the destination account (Pro for
individuals, Teams/Org for organizations); pairing approval checks cloud billing status. Local
entitlement overrides never bypass that check. See `ARCHITECTURE.md` for the broader deployment
model.
