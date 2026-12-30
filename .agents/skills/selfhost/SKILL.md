# Self-Hosting Kylrix

Run Kylrix as a single self-hosted container with local SQLite storage.

## Quick start

```bash
kylrix selfhost
```

- Auto-detects Docker, then Podman (`KYLRIX_CONTAINER_RUNTIME=docker|podman` overrides).
- Pulls `ghcr.io/kylrix/kylrix:latest`, starts container `kylrix`, publishes `5003:3000`, mounts the `kylrix-data` volume, waits for `/api/health`, then switches the CLI base URI to `http://localhost:5003`.
- `--no-start` persists secrets and switches the CLI base URI without starting the container. `--build` builds the current checkout. `--name` requires `--build`.
- Secrets persist in `~/.kylrix/selfhost/env` (0600): `BETTER_AUTH_SECRET`, `KYLRIX_MEK`, `KYLRIX_INTERNAL_JOBS_SECRET`, `ATTACHMENT_URL_SIGNING_SECRET`. Protect and back up `KYLRIX_MEK` (managed-vault seal root) and `BETTER_AUTH_SECRET` (session signing); changing `KYLRIX_MEK` after seal roots exist strands managed vault unlock.
- Health checks target `127.0.0.1` because rootless Podman may publish IPv4 only while `localhost` resolves to `::1`.

## Runtime & data

- Single Node container, non-root `node` user: `ghcr.io/kylrix/kylrix:latest`.
- Local SQLite database at `/app/data/kylrix.db` in the `kylrix-data` volume, with WAL, `busy_timeout=5000`, and `synchronous=NORMAL`.
- One writer only: never point two app replicas at one file-mode volume. Scale vertically or move to an external libSQL/Turso database.
- `SELFHOSTED=true` enables self-host defaults and open entitlements. Do not enable it on a cloud-hosted deployment.
- Realtime is disabled by default on self-host; local-first sync works without it. Set `REALTIME_HOST` explicitly to point at a compatible realtime server.

## Auth & URLs

- Self-host defaults: email/password signup is disabled everywhere (accounts are created with passwordless email OTP), passkey signup disabled, passwordless mode disabled, pricing tiers disabled. Explicit env vars always win. `AUTH_EMAIL_PASSWORD_SIGNUP` is forced false by `kylrix selfhost`; create the first account with email OTP in the browser.
- `APP_URL` and `BETTER_AUTH_URL` must match the URL users open, or trusted-origin checks fail.
- HTTPS: `docker-compose.proxy.yml` + `selfhost/Caddyfile` (or `./selfhost.sh --proxy --domain <domain>`) runs Caddy with automatic TLS, sets `APP_URL`/`BETTER_AUTH_URL` to `https://<domain>`, and binds the app port to `127.0.0.1` by default.

## Maintenance & backups

- `MAINTENANCE_MODE=read_only` gates non-GET requests with a retryable 503; reads, auth, and `/api/health` stay available.
- Upgrade ritual: enable `MAINTENANCE_MODE=read_only`, stop the app, snapshot `/app/data` (or the `kylrix-data` volume), upgrade/migrate, start the app, then set `MAINTENANCE_MODE=off`.
- Check health at `http://127.0.0.1:5003/api/health`. After signing up, restart the container and confirm the account still exists to verify volume persistence.

## Cloud sync (paid)

- Self-hosted local features are free and unlimited; replication to a cloud node requires an active paid cloud billing plan.
