#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Kylrix — Mint a self-host environment (non-interactive, idempotent)
# Preserves existing secrets across upgrades; writes mode 0600.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="${PROJECT_DIR}/.env"

gen_secret() {
  openssl rand -hex "${1:-32}" 2>/dev/null || head -c "${1:-32}" /dev/urandom | xxd -p | tr -d '\n'
}

if [ ! -f "$ENV_FILE" ]; then
  touch "$ENV_FILE"
fi

read_env() {
  local key="$1"
  grep -E "^${key}=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true
}

upsert_env() {
  local key="$1"
  local value="$2"
  if grep -qE "^${key}=" "$ENV_FILE" 2>/dev/null; then
    local escaped
    escaped="$(printf '%s' "$value" | sed -e 's/[&|]/\\&/g')"
    sed -i "s|^${key}=.*|${key}=${escaped}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

PROXY_MODE="${KYLRIX_PROXY_MODE:-0}"
APP_PORT="${APP_PORT:-$(read_env APP_PORT)}"
APP_PORT="${APP_PORT:-5003}"
APP_BIND="${APP_BIND:-$(read_env APP_BIND)}"
if [ "$PROXY_MODE" = "1" ]; then
  APP_BIND="${APP_BIND:-127.0.0.1}"
else
  APP_BIND="${APP_BIND:-0.0.0.0}"
fi
NAME="${NAME:-$(read_env NAME)}"
NAME="${NAME:-Kylrix}"
MAINTENANCE_MODE="${MAINTENANCE_MODE:-$(read_env MAINTENANCE_MODE)}"
MAINTENANCE_MODE="${MAINTENANCE_MODE:-off}"

if [ "$PROXY_MODE" = "1" ]; then
  if [ -z "${DOMAIN:-}" ]; then
    echo "DOMAIN is required in proxy mode" >&2
    exit 1
  fi
  APP_URL="https://${DOMAIN%/}"
else
  APP_URL="${APP_URL:-http://localhost:${APP_PORT}}"
fi
APP_URL="${APP_URL%/}"

BETTER_AUTH_SECRET="${BETTER_AUTH_SECRET:-$(read_env BETTER_AUTH_SECRET)}"
if [ -z "$BETTER_AUTH_SECRET" ]; then
  BETTER_AUTH_SECRET="$(gen_secret 32)"
fi

KYLRIX_MEK="${KYLRIX_MEK:-$(read_env KYLRIX_MEK)}"
if [ -z "$KYLRIX_MEK" ]; then
  KYLRIX_MEK="$(gen_secret 32)"
fi

INTERNAL_JOBS_SECRET="${KYLRIX_INTERNAL_JOBS_SECRET:-$(read_env KYLRIX_INTERNAL_JOBS_SECRET)}"
if [ -z "$INTERNAL_JOBS_SECRET" ]; then
  INTERNAL_JOBS_SECRET="$(gen_secret 32)"
fi

ATTACHMENT_SECRET="${ATTACHMENT_URL_SIGNING_SECRET:-$(read_env ATTACHMENT_URL_SIGNING_SECRET)}"
if [ -z "$ATTACHMENT_SECRET" ]; then
  ATTACHMENT_SECRET="$(gen_secret 32)"
fi

TURSO_DATABASE_URL="${TURSO_DATABASE_URL:-$(read_env TURSO_DATABASE_URL)}"
TURSO_DATABASE_URL="${TURSO_DATABASE_URL:-file:/app/data/kylrix.db}"
TURSO_AUTH_TOKEN="${TURSO_AUTH_TOKEN:-$(read_env TURSO_AUTH_TOKEN)}"
TURSO_AUTH_TOKEN="${TURSO_AUTH_TOKEN:-}"

AUTH_EMAIL_PASSWORD_SIGNUP="${AUTH_EMAIL_PASSWORD_SIGNUP:-$(read_env AUTH_EMAIL_PASSWORD_SIGNUP)}"
AUTH_EMAIL_PASSWORD_SIGNUP="${AUTH_EMAIL_PASSWORD_SIGNUP:-true}"
AUTH_PASSKEY_SIGNUP="${AUTH_PASSKEY_SIGNUP:-$(read_env AUTH_PASSKEY_SIGNUP)}"
AUTH_PASSKEY_SIGNUP="${AUTH_PASSKEY_SIGNUP:-false}"
AUTH_PASSWORDLESS_MODE="${AUTH_PASSWORDLESS_MODE:-$(read_env AUTH_PASSWORDLESS_MODE)}"
AUTH_PASSWORDLESS_MODE="${AUTH_PASSWORDLESS_MODE:-false}"

upsert_env "APP_PORT" "$APP_PORT"
upsert_env "APP_BIND" "$APP_BIND"
if [ "$PROXY_MODE" = "1" ]; then upsert_env "DOMAIN" "$DOMAIN"; fi
upsert_env "MAINTENANCE_MODE" "$MAINTENANCE_MODE"
upsert_env "APP_URL" "$APP_URL"
upsert_env "NEXT_PUBLIC_APP_URL" "$APP_URL"
upsert_env "NEXT_PUBLIC_APP_URI" "$APP_URL"
upsert_env "NEXT_PUBLIC_ORIGIN" "$APP_URL"
upsert_env "BETTER_AUTH_URL" "$APP_URL"
upsert_env "BETTER_AUTH_SECRET" "$BETTER_AUTH_SECRET"
upsert_env "KYLRIX_MEK" "$KYLRIX_MEK"
upsert_env "NAME" "$NAME"
upsert_env "SELFHOSTED" "true"
upsert_env "TURSO_DATABASE_URL" "$TURSO_DATABASE_URL"
upsert_env "TURSO_AUTH_TOKEN" "$TURSO_AUTH_TOKEN"
upsert_env "AUTH_EMAIL_PASSWORD_SIGNUP" "$AUTH_EMAIL_PASSWORD_SIGNUP"
upsert_env "AUTH_PASSKEY_SIGNUP" "$AUTH_PASSKEY_SIGNUP"
upsert_env "AUTH_PASSWORDLESS_MODE" "$AUTH_PASSWORDLESS_MODE"
upsert_env "PRICING_TIERS_ENABLED" "false"
upsert_env "KYLRIX_INTERNAL_JOBS_SECRET" "$INTERNAL_JOBS_SECRET"
upsert_env "ATTACHMENT_URL_SIGNING_SECRET" "$ATTACHMENT_SECRET"

chmod 600 "$ENV_FILE" 2>/dev/null || true
echo "Minted self-host .env at ${ENV_FILE}"
