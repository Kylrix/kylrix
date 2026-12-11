#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Kylrix — One-command self-hosting installer
#
# Runs a single lightweight container: Next.js + local SQLite/libSQL.
# Add --sqld to run the same architecture as Kylrix Cloud: app + libSQL server.
# No Appwrite, MariaDB, or Redis.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Kylrix/kylrix/master/selfhost.sh | bash
#   ./selfhost.sh                    # pull the published image
#   ./selfhost.sh --build            # build this checkout locally
#   ./selfhost.sh --sqld             # app + bundled libSQL server
#   ./selfhost.sh --proxy --domain kylrix.example.com   # automatic HTTPS
#   ./selfhost.sh --port 5003 --name Kylrix
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

BOLD='\033[1m'
CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'
DIM='\033[2m'

BUILD_LOCAL=0
NO_START=0
SQLD_MODE=0
PROXY_MODE=0
DOMAIN="${DOMAIN:-}"
PORT="${KYLRIX_PORT:-}"
PRODUCT_NAME="${NAME:-}"

while [ $# -gt 0 ]; do
  case "$1" in
    --build|--from-source) BUILD_LOCAL=1 ;;
    --no-start) NO_START=1 ;;
    --sqld|--libsql-server) SQLD_MODE=1 ;;
    --proxy|--https) PROXY_MODE=1 ;;
    --domain) DOMAIN="${2:-}"; shift ;;
    --port) PORT="${2:-}"; shift ;;
    --name) PRODUCT_NAME="${2:-}"; shift ;;
    --pull) BUILD_LOCAL=0 ;;
    -h|--help)
      sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo -e "${YELLOW}Ignoring unknown option: $1${NC}" ;;
  esac
  shift
done

echo -e "${CYAN}${BOLD}"
echo "  Kylrix Self-Host Installer"
echo -e "${NC}"

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  COMPOSE_CMD="docker compose"
elif command -v docker >/dev/null 2>&1 && command -v docker-compose >/dev/null 2>&1; then
  COMPOSE_CMD="docker-compose"
elif command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then
  COMPOSE_CMD="podman compose"
elif command -v podman-compose >/dev/null 2>&1; then
  COMPOSE_CMD="podman-compose"
else
  echo -e "${RED}Error: Docker or Podman with Compose is required.${NC}"
  echo -e "  Docker: https://docs.docker.com/engine/install/"
  echo -e "  Podman: https://podman.io/docs/installation"
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="${KYLRIX_DIR:-$REPO_ROOT}"
COMPOSE_FILES=""

if [ ! -f "$INSTALL_DIR/docker-compose.yml" ] || [ ! -f "$INSTALL_DIR/selfhost/mint-env.sh" ]; then
  if command -v git >/dev/null 2>&1; then
    INSTALL_DIR="${KYLRIX_DIR:-$HOME/kylrix-selfhost}"
    if [ -d "$INSTALL_DIR/.git" ]; then
      echo -e "${YELLOW}Updating existing installation at ${INSTALL_DIR}...${NC}"
      git -C "$INSTALL_DIR" pull --ff-only
    else
      echo -e "${YELLOW}Cloning repository into ${INSTALL_DIR}...${NC}"
      mkdir -p "$INSTALL_DIR"
      git clone https://github.com/Kylrix/kylrix.git "$INSTALL_DIR"
    fi
  else
    echo -e "${RED}Error: run this script from a Kylrix checkout (git is required for remote installs).${NC}"
    exit 1
  fi
fi

cd "$INSTALL_DIR"

if [ "$SQLD_MODE" = "1" ]; then
  COMPOSE_FILES="-f docker-compose.yml -f docker-compose.sqld.yml"
  echo -e "${CYAN}libSQL server mode: app ⇄ sqld (internal network only)${NC}"
fi

if [ "$PROXY_MODE" = "1" ]; then
  if [ -z "$DOMAIN" ]; then
    echo -e "${RED}Error: --proxy requires a public hostname, e.g. --domain workspace.example.com${NC}"
    exit 1
  fi
  export DOMAIN
  export APP_BIND="${APP_BIND:-127.0.0.1}"
  COMPOSE_FILES="${COMPOSE_FILES:--f docker-compose.yml} -f docker-compose.proxy.yml"
  echo -e "${CYAN}HTTPS proxy mode: https://${DOMAIN} (app port bound to ${APP_BIND})${NC}"
fi

if [ -n "$PORT" ]; then
  export APP_PORT="$PORT"
fi
if [ -n "$PRODUCT_NAME" ]; then
  export NAME="$PRODUCT_NAME"
fi

bash selfhost/mint-env.sh

# Load the minted values so compose and the health probe agree.
set -a
# shellcheck disable=SC1091
. ./.env
set +a

APP_PORT="${APP_PORT:-5003}"
NAME="${NAME:-Kylrix}"
APP_URL="${APP_URL:-http://localhost:${APP_PORT}}"

# Branding and public URLs are compiled into the client bundle, so a custom
# name or URL requires a local build rather than the stock published image.
if [ "$NAME" != "Kylrix" ] || { [ "$APP_URL" != "http://localhost:5003" ] && [ "$APP_URL" != "http://localhost:${APP_PORT}" ]; }; then
  BUILD_LOCAL=1
fi

if [ "$NO_START" = "1" ]; then
  echo -e "${GREEN}Environment ready.${NC} Start later with: ${CYAN}${COMPOSE_CMD} ${COMPOSE_FILES} up -d${NC}"
  exit 0
fi

if [ "$BUILD_LOCAL" = "1" ]; then
  echo -e "${YELLOW}Building the image locally (custom name/URL or --build)...${NC}"
  $COMPOSE_CMD $COMPOSE_FILES up -d --build kylrix
else
  echo -e "${YELLOW}Pulling ${KYLRIX_IMAGE:-ghcr.io/kylrix/kylrix:latest}...${NC}"
  $COMPOSE_CMD $COMPOSE_FILES pull kylrix sqld 2>/dev/null || $COMPOSE_CMD $COMPOSE_FILES pull kylrix 2>/dev/null || true
  $COMPOSE_CMD $COMPOSE_FILES up -d kylrix
fi

echo -e "\n${YELLOW}Waiting for ${NAME} to become healthy...${NC}"
# Use IPv4 explicitly: rootless Podman can publish only IPv4 while
# localhost may resolve to ::1.
HEALTH_URL="http://127.0.0.1:${APP_PORT}/api/health"
READY=0
for _ in $(seq 1 60); do
  if command -v curl >/dev/null 2>&1; then
    if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
      READY=1
      break
    fi
  elif "$COMPOSE_CMD" ps --status running --services 2>/dev/null | grep -q '^kylrix$'; then
    READY=1
    break
  fi
  sleep 2
done

if [ "$READY" != "1" ]; then
  echo -e "${RED}${NAME} did not report healthy in time.${NC} Check logs with:"
  echo -e "  ${CYAN}${COMPOSE_CMD} logs -f kylrix${NC}"
  exit 1
fi

echo ""
echo -e "${GREEN}${BOLD}✓ ${NAME} is running${NC}"
if [ "$PROXY_MODE" = "1" ]; then
  echo -e "  App:        ${CYAN}${BOLD}https://${DOMAIN}${NC}"
else
  echo -e "  App:        ${CYAN}${BOLD}${APP_URL}${NC}"
fi
echo -e "  Data:       ${DIM}container volume (survives restarts and upgrades)${NC}"
echo -e "  First step: open the app and create your account."
echo -e "  CLI:        ${CYAN}kylrix selfhost${NC}  (points the CLI at this instance)"
echo -e "  Logs:       ${CYAN}${COMPOSE_CMD} logs -f kylrix${NC}"
echo ""
