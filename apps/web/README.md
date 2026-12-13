# @kylrix/web

The Kylrix web application, built with TanStack Start, React 19, Vite, Tailwind CSS 4, Better Auth,
and Drizzle over Turso/libSQL.

Start from the [repository README](../../README.md). For day-to-day commands:

```bash
pnpm dev        # dev server on http://localhost:3005
pnpm lint       # eslint
pnpm check      # prettier check
pnpm build      # production build
```

## Layout

```
src/routes/     File-based routes (pages, loaders, server handlers)
src/server/     Server functions, auth, database client, billing
src/components/ Shared UI (OpenBricks design system)
src/lib/        Local-first stores, sync helpers, utilities
scripts/        Dev bootstrap (injects env through the Kylrix CLI)
```

The dev script expects `apps/web/.env.local` to contain `SECRETS_ID`, which points at an encrypted
environment bundle created with `kylrix env push`. Plain environment variables also work; see the
root README and [SELFHOST.md](../../SELFHOST.md).

Documentation for the product, API, MCP server, and architecture lives in [`docs/`](../../docs/README.md).
