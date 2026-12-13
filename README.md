<p align="center">
  <img src="logo.svg" width="110" alt="Kylrix logo">
</p>

<h1 align="center">Kylrix</h1>

<p align="center">
  <strong>A private workspace your agents can actually remember.</strong><br>
  <em>One shared memory and a vault only you can open — across the web app, CLI, MCP, and your coding tools.</em>
</p>

<p align="center">
  Open source · Self-hostable · Local-first · Your data stays yours
</p>

<p align="center">
  <a href="LICENSE">AGPL-3.0</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="SELFHOST.md">Self-hosting</a> ·
  <a href="https://kylrix.space">kylrix.space</a>
</p>

---

## About this branch

This is the **TanStack Start** implementation of Kylrix. It is a ground-up rewrite of the web app on
[TanStack Start](https://tanstack.com/start), React 19, Vite, Tailwind CSS 4, Better Auth, and
Turso/libSQL, organised as a pnpm monorepo.

- This branch (`run`) is the active development line and the default branch.
- The original Next.js application lives on `master` and is frozen; it remains as reference.
- Feature parity is being shipped continuously. Some documentation pages still mention the Next.js
  file layout until the corresponding page is rewritten.

## What Kylrix does

Kylrix combines two things that are usually missing from a workspace:

- **A vault you control.** Secrets are locked on your device before they leave it.
- **One memory for every tool.** Notes, goals, events, forms, flows, and agent sessions are shared
  across the web app, the CLI, MCP clients, and coding agents. Everything belongs to your account,
  and workspaces keep project context together.

Kylrix is local-first: the UI keeps working from local state and reconciles with the server when it
can. It is also fully self-hostable.

## Repository layout

```
apps/web        The TanStack Start application (routes, server functions, UI)
packages/       Shared TypeScript packages (@kylrix/sdk, @kylrix/protocol, ...)
docs/           Product, API, MCP, security, and architecture documentation
turso-schema.sql Canonical database schema (single source of truth)
```

## Requirements

- Node.js 22 or newer
- pnpm 10 or newer (`corepack enable`)

## Quick start

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts the app on `http://localhost:3005`.

The development script injects environment variables through the Kylrix CLI, so no secret values are
stored in the repository. `apps/web/.env.local` only needs the id of the encrypted bundle:

```
SECRETS_ID=your_bundle_id
```

Create the bundle once from the Kylrix repo with `kylrix env push`, then copy the printed id into
`apps/web/.env.local`.

If you prefer plain environment variables, set these instead of `SECRETS_ID`:

| Variable | Purpose |
|---|---|
| `TURSO_DATABASE_URL` | libSQL/Turso database URL (a local `file:` path works) |
| `TURSO_AUTH_TOKEN` | Turso auth token when using a remote database |
| `BETTER_AUTH_SECRET` | Signing secret for sessions |
| `BETTER_AUTH_URL` | Public base URL of the deployment |
| `BLOCKBEE_API_KEY` | Crypto checkout (optional) |
| `BACHS_SECRET_KEY` | Card checkout (optional) |
| `BACHS_WEBHOOK_SECRET` | Card webhook signing secret (optional) |

Billing is only enabled when a payment provider is configured. Everything in the free tier works
without it.

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start the app on port 3005 |
| `pnpm lint` | Lint the web app |
| `pnpm check` | Prettier check |
| `pnpm build` | Production build |
| `pnpm deploy` | Build and deploy to Cloudflare Workers |

## Documentation

- [docs/README.md](docs/README.md) — documentation index
- [ARCHITECTURE.md](ARCHITECTURE.md) — system topology and data flow
- [SELFHOST.md](SELFHOST.md) — hosting the app yourself
- [CONTRIBUTING.md](CONTRIBUTING.md) — contributor guide
- [TRADEMARK.md](TRADEMARK.md) — name and logo policy

## Security

Please do not open a public issue for a security problem. Report it privately to the maintainers so a
fix can ship before disclosure.

## License

Kylrix is licensed under the [GNU Affero General Public License v3.0](LICENSE).
