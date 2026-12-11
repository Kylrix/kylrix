# Self-Hosting

Run a complete, isolated instance on your own machine or server. One container and a local SQLite/libSQL file by default — no Appwrite, MariaDB, or Redis. An optional libSQL server (`sqld`) mode runs the same database architecture as Kylrix Cloud on your own hardware.

---

## Quick start

### One command (recommended)

```bash
curl -fsSL https://raw.githubusercontent.com/Kylrix/kylrix/master/selfhost.sh | bash
```

Or from a checkout:

```bash
./selfhost.sh          # pull the published image
./selfhost.sh --build  # build this checkout locally
```

The app is available at `http://localhost:5003`. Open it and create your account.

### One-line Docker

```bash
docker run -d --name kylrix -p 5003:3000 -v kylrix-data:/app/data \
  -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) \
  ghcr.io/kylrix/kylrix:latest
```

A `BETTER_AUTH_SECRET` is required in production. Keep the same secret across restarts, or sessions will be invalidated.

Podman works identically — substitute `podman` for `docker`. Rootless Podman publishes IPv4 ports only, so open the app at `http://127.0.0.1:5003` if `localhost` does not resolve; `kylrix selfhost` handles this automatically.

### Docker Compose

```bash
git clone https://github.com/Kylrix/kylrix.git && cd kylrix
./selfhost.sh
# or: docker compose up -d   (after creating .env with ./selfhost/mint-env.sh)
```

---

## Configuration

`./selfhost.sh` generates `.env` automatically. Edit it and restart to change settings.

| Variable | Default | Purpose |
|----------|---------|---------|
| `APP_PORT` | `5003` | Host port |
| `APP_URL` | `http://localhost:5003` | Public URL used for auth and links |
| `NAME` | `Kylrix` | Product name shown across the app |
| `BETTER_AUTH_SECRET` | generated | Session signing secret |
| `TURSO_DATABASE_URL` | `file:/app/data/kylrix.db` | SQLite file, or `http://sqld:8080` in libSQL server mode |
| `AUTH_EMAIL_PASSWORD_SIGNUP` | `true` | Allow new email/password accounts |
| `PRICING_TIERS_ENABLED` | `false` | Cloud billing UI (off for self-host) |

The database lives in the `kylrix-data` volume and survives restarts, updates, and image re-pulls.

### libSQL server mode (optional)

The default file mode is the right choice for a single team on one machine. When you want the same app ⇄ server architecture Kylrix Cloud runs — concurrent sessions, connection multiplexing, and a network boundary instead of a shared file handle — start the bundled `sqld` service:

```bash
./selfhost.sh --sqld
# or: docker compose -f docker-compose.yml -f docker-compose.sqld.yml up -d
```

What changes:

- `sqld` runs in a second container and owns `kylrix-sqld-data:/var/lib/sqld`. Its port is never published to the host.
- The app connects over the internal Compose network at `http://sqld:8080`; `SELFHOSTED` stays `true`, so the app still applies the schema on boot (with a short retry while the server starts).
- Back up the `kylrix-sqld-data` volume instead of `kylrix-data`.

Operational rules:

- **One app writer.** Keep the app at a single replica in file mode. In sqld mode the server owns the file, so app replicas are safe — but a single `sqld` primary remains the write bottleneck and single point of failure.
- **Migrating an existing install.** sqld starts empty. Stop the old stack, copy its `kylrix.db` into the sqld volume as `/var/lib/sqld/kylrix.db` (for example with a temporary container), then start the overlay.
- **Earlier schema DDL is applied by the app, not sqld.** Pin the server image with `KYLRIX_SQLD_IMAGE` before upgrades and take a volume snapshot first.

### Custom product name

Set `NAME` before installing:

```bash
NAME=Acme ./selfhost.sh
```

Client-side branding is compiled into the image, so a custom name builds locally automatically.

### Custom domain / HTTPS

Caddy is bundled as an optional overlay and issues/renews certificates automatically:

```bash
DOMAIN=workspace.example.com ./selfhost.sh --proxy
# or: docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d
```

Point an A/AAAA record (or Cloudflare) at the host, open ports 80/443, and the app is served at `https://$DOMAIN`. `./selfhost.sh --proxy` binds the app port to `127.0.0.1` automatically; with plain Compose, set `APP_BIND=127.0.0.1` in `.env`. The overlay sets the public URL/auth base automatically and adds HSTS, `nosniff`, frame protection, and strips the `Server` header.

If you already run your own proxy, set `APP_URL=https://…` and forward `X-Forwarded-Proto`; keep the app port firewalled. The stock image uses runtime URLs; if any client-side links still point elsewhere, rebuild once with the same `APP_URL`.

---

## Operations

```bash
make logs      # follow logs
make status    # container status
make update    # pull newest image and recreate
make backup    # tar the SQLite data volume into ./backups/
make backup-sqld  # tar the sqld volume when running libSQL server mode
make clean     # remove container and data (destructive)
```

The schema is applied automatically on every boot from `turso-schema.sql`. Already-present tables are skipped, so upgrades are safe. In libSQL server mode the app applies the same schema over HTTP once `sqld` answers.

### Maintenance mode (migrations and snapshots)

Set `MAINTENANCE_MODE=read_only` and restart to pause mutations while keeping reads, sign-in, and the health endpoint available. Writes and server actions return `503` with `Retry-After` and `X-Kylrix-Maintenance`, which clients treat as retryable — local-first edits stay queued on the device.

```bash
# 1. pause writes
sed -i 's/^MAINTENANCE_MODE=.*/MAINTENANCE_MODE=read_only/' .env
docker compose up -d kylrix

# 2. stop the app for a guaranteed-consistent copy, then snapshot
docker compose stop kylrix
make backup

# 3. migrate or restore, then return to off
sed -i 's/^MAINTENANCE_MODE=.*/MAINTENANCE_MODE=off/' .env
docker compose up -d kylrix
```

In sqld mode, stop the app (or set maintenance first), then snapshot the `kylrix-sqld-data` volume with `make backup-sqld`. Sign-up is exempt from the gate; disable `AUTH_EMAIL_PASSWORD_SIGNUP` during long migrations if that matters. Returns the app to service without losing queued client edits.

---

## CLI

Point the CLI at your instance:

```bash
kylrix selfhost                         # start/attach to a local instance on :5003
kylrix selfhost --no-start              # only point the CLI at it
kylrix login --url http://localhost:5003
```

Or, if the instance is already running:

```bash
kylrix server switch http://localhost:5003
```

`kylrix selfhost` always runs file mode. For the libSQL server overlay, start the stack with `./selfhost.sh --sqld` or Compose, then point the CLI at it with `kylrix server switch`.

---

## Cloud sync (paid)

Self-hosted accounts can optionally sync to the hosted cloud. This requires a paid cloud plan on the destination account:

- **Pro** — individual cloud account
- **Teams / Org** — recommended when the self-hosted instance belongs to an organization, since team features only carry over cleanly on those plans.

Pair your self-hosted account from **Settings → Connected Apps → Cloud Sync**. Free cloud accounts are rejected with upgrade guidance.

---

## Troubleshooting

- **Container exits immediately:** set `BETTER_AUTH_SECRET` (at least 32 characters).
- **Port already in use:** `APP_PORT=5010 ./selfhost.sh`.
- **Old Appwrite setup:** delete the old stack and volumes, then use the one-command installer above. Appwrite is no longer supported.
- **Reset everything:** `docker compose down -v` (destructive).
