# Self-Hosting

Run a complete, isolated instance on your own machine or server. One container, a local SQLite database, and nothing else — no Appwrite, MariaDB, or Redis.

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
| `TURSO_DATABASE_URL` | `file:/app/data/kylrix.db` | SQLite database location |
| `AUTH_EMAIL_PASSWORD_SIGNUP` | `true` | Allow new email/password accounts |
| `PRICING_TIERS_ENABLED` | `false` | Cloud billing UI (off for self-host) |

The database lives in the `kylrix-data` volume and survives restarts, updates, and image re-pulls.

### Custom product name

Set `NAME` before installing:

```bash
NAME=Acme ./selfhost.sh
```

Client-side branding is compiled into the image, so a custom name builds locally automatically.

### Custom domain / HTTPS

Set `APP_URL` and build locally once:

```bash
APP_URL=https://workspace.example.com NAME=Acme ./selfhost.sh
```

Terminate TLS with your own reverse proxy (Caddy, Nginx, Cloudflare Tunnel) and forward to port `5003`.

---

## Operations

```bash
make logs      # follow logs
make status    # container status
make update    # pull newest image and recreate
make backup    # tar the SQLite data volume into ./backups/
make clean     # remove container and data (destructive)
```

The schema is applied automatically on every boot from `turso-schema.sql`. Already-present tables are skipped, so upgrades are safe.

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
