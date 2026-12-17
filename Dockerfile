# syntax=docker/dockerfile:1
# Kylrix self-hosted image: one TanStack Start Node server + local SQLite.
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@12.11.2 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/web/package.json ./apps/web/package.json
RUN pnpm install --frozen-lockfile

FROM deps AS build
ARG NAME=Kylrix
ARG APP_URL=http://localhost:5003
ARG NEXT_PUBLIC_SELFHOSTED=true
ENV SELFHOST_BUILD=1
ENV NODE_ENV=production
COPY tsconfig.base.json ./
COPY turso-schema.sql ./
COPY apps/web ./apps/web
RUN pnpm --filter @kylrix/web build:selfhost

FROM base AS prod-deps
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --prod --frozen-lockfile --filter @kylrix/web...

FROM base AS runtime
ARG NAME=Kylrix
ARG APP_URL=http://localhost:5003
ENV NODE_ENV=production
ENV PORT=3000
ENV BIND_HOST=0.0.0.0
ENV SELFHOSTED=true
ENV TURSO_DATABASE_URL=file:/app/data/kylrix.db
ENV TURSO_AUTH_TOKEN=
ENV APP_URL=${APP_URL}
ENV BETTER_AUTH_URL=${APP_URL}
ENV NEXT_PUBLIC_APP_URL=${APP_URL}
ENV NEXT_PUBLIC_APP_URI=${APP_URL}
ENV NEXT_PUBLIC_ORIGIN=${APP_URL}
ENV AUTH_EMAIL_PASSWORD_SIGNUP=true
ENV AUTH_PASSKEY_SIGNUP=false
ENV AUTH_PASSWORDLESS_MODE=false
ENV PRICING_TIERS_ENABLED=false
ENV NAME=${NAME}

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/web/node_modules ./apps/web/node_modules
COPY package.json pnpm-workspace.yaml ./
COPY packages/protocol ./packages/protocol
COPY packages/sdk ./packages/sdk
COPY apps/web/package.json ./apps/web/package.json
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY apps/web/server.mjs ./apps/web/server.mjs
COPY apps/web/scripts/selfhost-bootstrap.mjs apps/web/scripts/selfhost-paths.mjs ./apps/web/scripts/
COPY turso-schema.sql ./
RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 3000
VOLUME ["/app/data"]

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "const http=require('http');const port=Number(process.env.PORT||3000);const r=http.request({hostname:'127.0.0.1',port,path:'/api/health',timeout:3000},res=>{process.exit(res.statusCode===200?0:1)});r.on('error',()=>process.exit(1));r.end()"

CMD ["sh", "-c", "node apps/web/scripts/selfhost-bootstrap.mjs && exec node apps/web/server.mjs"]
