# Kylrix Go backend (`kylrixd`) — additive self-host deployment

> **Production status:** Production currently depends on **TanStack Start + Turso + Cloudflare**.
> This Go backend is **additive, proactive AOT preparation** and is **not used in production**.
> Do not subtract or migrate production code paths until the explicit, human-gated cutover.
> Records in the Kylrix workspace repeat this guardrail.

`kylrixd` is the full-featured self-hosted backend target: HTTP API (`/api/v1` and `/api`),
auth/PATs, all workspace/domain services, sync journal, SSE realtime, outbox/flow workers, MCP
Streamable HTTP, and PostgreSQL storage. It replaces Cloudflare-specific runtime pieces with a
plain VPS stack (PostgreSQL behind Caddy).

## Run locally

The entrypoint runs embedded SQL migrations on startup (`KYLRIX_AUTO_MIGRATE=false` disables it).

```sh
docker run --rm -d --name kylrix-pg \
  -e POSTGRES_USER=kylrix -e POSTGRES_PASSWORD=kylrix -e POSTGRES_DB=kylrix \
  -p 55432:5432 postgres:17-alpine

cd apps/server
KYLRIX_ADDR=127.0.0.1:8080 \
KYLRIX_DATABASE_URL='postgres://kylrix:kylrix@127.0.0.1:55432/kylrix?sslmode=disable' \
go run ./cmd/kylrixd
```

Health checks: `GET /health`, `GET /ready`, `GET /metrics`.

## Test locally

Unit tests need no database. The end-to-end HTTP suite runs against PostgreSQL when
`KYLRIX_TEST_DATABASE_URL` is set:

```sh
cd apps/server
go test ./...
KYLRIX_TEST_DATABASE_URL='postgres://kylrix:kylrix@127.0.0.1:55432/kylrix?sslmode=disable' \
  go test ./internal/httpapi -run TestEndToEndHTTPAPI -v
```

## Self-host Compose (VPS)

```sh
cd apps/server/deploy
cp .env.example .env
# edit .env (secret password, domain, frontend origin)
docker compose up -d --build
```

Services: `postgres` (persistent `pgdata` volume), `kylrixd` (internal port 8080),
`caddy` (80/443, automatic TLS, SSE-safe `flush_interval -1`).

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `KYLRIX_ADDR` | `127.0.0.1:8080` (or `BIND_HOST:PORT`) | Listen address |
| `KYLRIX_DATABASE_URL` / `DATABASE_URL` | local Postgres DSN | PostgreSQL connection |
| `KYLRIX_ENV` | `development` | `production` emits JSON logs |
| `KYLRIX_LOG_LEVEL` | `info` | `debug\|info\|warn\|error` |
| `KYLRIX_ALLOWED_ORIGINS` | localhost:3005/5173 | Explicit CORS allowlist (never wildcard) |
| `SELFHOSTED` | `true` | Self-host capability flag in sync handshake |
| `KYLRIX_AUTO_MIGRATE` | `true` | Apply embedded migrations at startup |
| `KYLRIX_JOB_WORKERS` | `2` | Outbox/flow worker goroutines |
| `KYLRIX_JOB_POLL_INTERVAL` | `1s` | Outbox poll interval |
| `KYLRIX_REALTIME_POLL_INTERVAL` | `500ms` | SSE tail poll interval |
| `KYLRIX_DB_MAX_CONNS` | `20` | pgx pool max connections |
| `KYLRIX_RATE_LIMITS_DISABLED` | `false` | Disable in-memory API rate limiting |
| `KYLRIX_READ_TIMEOUT` | `15s` | HTTP read timeout |
| `KYLRIX_WRITE_TIMEOUT` | `0` | HTTP write timeout (0 keeps SSE streams open) |
| `KYLRIX_SHUTDOWN_TIMEOUT` | `10s` | Graceful shutdown budget |

## Current scope

Text-only product: no file/media storage. Vault and TOTP values are accepted/served only as
client-encrypted ciphertext + nonce and ciphertext is redacted from audit payloads. A
`GO_ARCH=true` TanStack switch is intentionally not enabled; local dogfooding of the Go node
uses this API directly until backend parity and the local-only seam are verified.
