# Self-hosting Kylrix (TanStack Start)

Kylrix runs as a standard TanStack Start application backed by Turso/libSQL and Better Auth. You can
run it locally with Node, or deploy it to your own Cloudflare account. No Kylrix-hosted services are
required — the app talks to the database and the auth secret you provide, and nothing else.

> The full container stack (Postgres-compatible services, bundled CLI, one-command Compose setup)
> belongs to the Next.js implementation on the `master` branch. This page covers the TanStack Start
> deployment that is actively developed on `run`.

## What you need

- Node.js 22+ and pnpm 10+
- A libSQL/Turso database (remote Turso, or a local `file:` database for single-node setups)
- Optional: a crypto or card payment provider if you want to sell plans

## 1. Install

```bash
git clone https://github.com/Kylrix/kylrix.git
cd kylrix
git checkout run
pnpm install
```

## 2. Configure the database

Create a libSQL database and keep its URL and token. For a single-node install you can point at a file:

```
TURSO_DATABASE_URL=file:/var/lib/kylrix/kylrix.db
```

Remote Turso:

```
TURSO_DATABASE_URL=libsql://your-db.turso.io
TURSO_AUTH_TOKEN=your-token
```

Apply [`turso-schema.sql`](turso-schema.sql) to the database before the first run. That file is the
single source of truth for the schema, including workspaces, notes, goals, events, forms, flows,
vault tables, billing tables, and the object join table.

```bash
# with the Turso CLI
turso db shell your-db < turso-schema.sql

# or with the libSQL CLI
sqlite3 /var/lib/kylrix/kylrix.db < turso-schema.sql
```

## 3. Configure the app

Set the required variables in your environment:

| Variable | Required | Notes |
|---|---|---|
| `TURSO_DATABASE_URL` | Yes | libSQL/Turso URL, including `file:` paths |
| `TURSO_AUTH_TOKEN` | Remote only | Token for the Turso database |
| `BETTER_AUTH_SECRET` | Yes | Long random string used to sign sessions |
| `BETTER_AUTH_URL` | Yes in production | Public base URL, e.g. `https://app.example.com` |
| `BLOCKBEE_API_KEY` | No | Enables crypto checkout |
| `BLOCKBEE_WEBHOOK_SECRET` / public key configuration | No | Webhook verification |
| `BACHS_SECRET_KEY` | No | Enables card checkout |
| `BACHS_WEBHOOK_SECRET` | No | Card webhook verification |

Billing is optional. With no provider configured, checkout is hidden and the free tier keeps working.

Locally, the development script can pull these values from an encrypted bundle managed by the Kylrix
CLI. `apps/web/.env.local` then only contains `SECRETS_ID`.

## 4. Run locally

```bash
pnpm dev
```

The app starts on `http://localhost:3005`.

## 5. Deploy

The production build targets Cloudflare Workers through the Cloudflare Vite plugin and Wrangler.

```bash
# one-time: authenticate Wrangler
npx wrangler login

# set production secrets
npx wrangler secret put TURSO_DATABASE_URL
npx wrangler secret put TURSO_AUTH_TOKEN
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
# optional payment providers
npx wrangler secret put BLOCKBEE_API_KEY
npx wrangler secret put BACHS_SECRET_KEY
npx wrangler secret put BACHS_WEBHOOK_SECRET

pnpm deploy
```

`pnpm deploy` builds the app and uploads the Worker. Rename the Worker in `apps/web/wrangler.jsonc`
before deploying to production so it does not collide with another deployment.

Point your domain at the Worker and make sure `BETTER_AUTH_URL` matches that public URL. Payment
webhook URLs are derived from `BETTER_AUTH_URL` (or `BILLING_CALLBACK_BASE_URL` when set), so
configure them at the provider after the first deploy:

- Crypto (BlockBee): `https://your-domain/billing/notify`
- Card (Bachs): `https://your-domain/billing/bachs/notify`

## Updating

```bash
git pull origin run
pnpm install
pnpm deploy
```

Database changes are additive. Back up the database before applying schema updates, and follow the
migration notes in the release commit.

## Notes

- The app is local-first: offline edits are queued on the device and reconciled with the database
  when the network returns.
- Authentication is handled by Better Auth using the database you configure. No external identity
  provider is required.
- Nothing phones home. There is no telemetry endpoint in this application.
