# ─────────────────────────────────────────────────────────────────────────────
# Kylrix — Production Self-Host Image
# Single container: Next.js standalone server + local SQLite/libSQL database.
# No Appwrite, MariaDB, or Redis required.
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 0 ── Base with pnpm via corepack ──────────────────────────────────
FROM node:22-alpine AS base

# libc6-compat is required by native Node modules on Alpine
RUN apk add --no-cache libc6-compat

RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# ── Stage 1 ── Install dependencies ────────────────────────────────────────
FROM base AS deps
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/cli/package.json packages/cli/package.json
COPY packages/vscode/package.json packages/vscode/package.json

RUN pnpm install --frozen-lockfile --config.ignore-scripts=false

# ── Stage 2 ── Build the Next.js application ───────────────────────────────
FROM base AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build-time branding. Forks set NAME to rebrand the entire instance.
ARG NAME=Kylrix
ARG APP_URL=http://localhost:5003
ARG NEXT_PUBLIC_SELFHOSTED=true
ARG AUTH_EMAIL_PASSWORD_SIGNUP=true
ARG AUTH_PASSKEY_SIGNUP=false
ARG AUTH_PASSWORDLESS_MODE=false

ENV NAME=$NAME
ENV NEXT_PUBLIC_NAME=$NAME
ENV NEXT_PUBLIC_PRODUCT_NAME=$NAME
ENV NEXT_PUBLIC_APP_URL=$APP_URL
ENV NEXT_PUBLIC_APP_URI=$APP_URL
ENV NEXT_PUBLIC_ORIGIN=$APP_URL
ENV NEXT_PUBLIC_SELFHOSTED=$NEXT_PUBLIC_SELFHOSTED
ENV SELFHOSTED=$NEXT_PUBLIC_SELFHOSTED
ENV AUTH_EMAIL_PASSWORD_SIGNUP=$AUTH_EMAIL_PASSWORD_SIGNUP
ENV AUTH_PASSKEY_SIGNUP=$AUTH_PASSKEY_SIGNUP
ENV AUTH_PASSWORDLESS_MODE=$AUTH_PASSWORDLESS_MODE
ENV NEXT_TELEMETRY_DISABLED=1
# Build-time-only placeholders so server modules can be evaluated while
# prerendering. Runtime always overrides these with real values.
ENV TURSO_DATABASE_URL=file:/tmp/kylrix-build.db
ENV BETTER_AUTH_SECRET=build-time-placeholder-not-used-at-runtime
ENV BETTER_AUTH_URL=$APP_URL

RUN pnpm build

# ── Stage 3 ── Production runner (minimal) ─────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

LABEL org.opencontainers.image.title="Kylrix"
LABEL org.opencontainers.image.description="Self-hosted personal workspace and agent vault"
LABEL org.opencontainers.image.url="https://kylrix.space"
LABEL org.opencontainers.image.source="https://github.com/Kylrix/kylrix"
LABEL org.opencontainers.image.vendor="Kylrix"

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV SELFHOSTED=true
ENV TURSO_DATABASE_URL=file:/app/data/kylrix.db

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs && \
    mkdir -p /app/data && \
    chown -R nextjs:nodejs /app/data

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/scripts/selfhost-bootstrap.mjs ./scripts/selfhost-bootstrap.mjs
COPY --from=builder --chown=nextjs:nodejs /app/turso-schema.sql ./turso-schema.sql

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=5 \
  CMD node -e "const http = require('http'); const req = http.request({hostname:'127.0.0.1',port:3000,path:'/api/health',timeout:3000}, res => { process.exit(res.statusCode === 200 ? 0 : 1) }); req.on('error', () => process.exit(1)); req.end();"

# Apply the SQLite schema (idempotent) then start the standalone server.
CMD ["sh", "-c", "node scripts/selfhost-bootstrap.mjs && node server.js"]
