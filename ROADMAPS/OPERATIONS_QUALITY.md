# Operations, Quality & Performance

> Scope: build, CI, self-hosting, testing, static quality, observability, performance, security operations, PWA/a11y/i18n.
> Status legend: `[x]` shipped and verified in this repo · `[ ]` open. Partial items stay `[ ]` and name exactly what is left.
> Snapshot: 2026-12-05 · 227,076 LOC across 983 TS/TSX files (app/components/context/hooks/lib/packages) · 125 Vitest files · 227,076 LOC includes packages; web app LOC is lower.

## 1. Build & CI/CD

- [x] **Next.js 16.5 production build** — `next build --turbopack` script; strict `tsconfig.json` (`strict`, `isolatedModules`); ESLint with core-web-vitals and unused-import gates (`eslint.config.mjs`).
- [x] **Release artifacts** — multi-stage `Dockerfile` (standalone output, non-root user, healthcheck) and `docker-publish.yml`.
- [x] **Scheduled tick driver** — `.github/workflows/scheduler-tick.yml` (5-minute cron) backing durable jobs.
- [ ] **P0 — Make the Docker build actually build.** `Dockerfile:55-82` `sed`-patches `lib/appwrite/config.ts` and `lib/appwrite/client.ts`, but `lib/appwrite/` no longer exists. Under `set -eux` this aborts any image build. Delete the Appwrite patch block and replace it with runtime env injection for the Turso/Better Auth stack. Verify `docker build` locally before the next release.
- [ ] **P0 — PR-gating CI.** Tests/lint/build currently run only on `[ci-build]`/`[enable-ci]` markers or manual dispatch. Add a normal pull-request workflow: install (pnpm cache), `pnpm lint`, `pnpm test --run`, `pnpm build`. Keep fork-sync rules intact.
- [ ] **P1 — Split the web app and package jobs.** Root lint/build must stay siloed from `packages/cli` and `packages/vscode`; add separate jobs so package drift cannot block web releases.
- [ ] **P2 — Dependency review.** Enable Dependabot (npm + GitHub Actions) and a scheduled `pnpm audit --prod` report. GitHub flagged 121 open advisories on `master` on 2026-12-05 (5 critical, 54 high, 48 moderate, 14 low); triage which are runtime vs tooling before the next release.

## 2. Self-Hosting & Backend Modularity

- [x] **Backend toggle** — `BACKEND=false` is real (`env.sample:33`, `selfhost.sh:106-118`); `docker-compose.app-only.yml` exists for app-only runs.
- [x] **One-command self-host plumbing** — `selfhost.sh`, `Makefile` targets (`install/up/bootstrap/schema-push/backup`), `env.sample`.
- [x] **Canonical relational schema** — `turso-schema.sql` is stated as the single source of truth and `lib/db/schema.ts` maps to it.
- [ ] **P0 — Evict the Appwrite container stack.** `docker-compose.yml` still starts `appwrite/appwrite:1.9.6`, MariaDB 10.11 and Redis 7, and injects `NEXT_PUBLIC_APPWRITE_*`. AGENTS.md declares Appwrite permanently dead. Default compose must become Next.js + Turso (embedded libSQL file or remote URL). Keep the old stack only behind an explicitly labeled legacy profile if migration support is still needed.
- [ ] **P0 — Replace Appwrite schema provisioning.** `selfhost/provision-schema.sh` provisions Appwrite collections while the app reads `turso-schema.sql`. Rewrite provisioning to apply `turso-schema.sql` (idempotent), then remove the Appwrite path.
- [ ] **P1 — Verify `BACKEND=false` end-to-end.** Boot app-only compose, create an account, write/read a note offline, restart, and confirm LocalEngine + Turso reconciliation. Record the result in this file.
- [ ] **P1 — Document the two supported topologies.** (a) single-node embedded libSQL, (b) remote Turso. State exactly which env vars each requires and which features (realtime, storage) need external services.
- [ ] **P2 — Backup/restore drill.** Prove `make backup` produces a restorable libSQL snapshot and document RPO/RTO.

## 3. Testing

- [x] **Unit/integration suite** — 125 Vitest files with happy-dom and `__tests__/setup.ts`; coverage spans lib, services, components/forms, sdk, cli, vscode and invariants.
- [x] **Focused security regressions** — passkey strategy/challenge tests, workspace isolation invariants, sync resolver tests.
- [ ] **P0 — Coverage that reflects the product.** `vitest.config.ts:23` only includes `sdk/**` and `utils/**`; thresholds (85/80) therefore say nothing about `lib/`, `app/` or `components/`. Expand `coverage.include` incrementally, starting with `lib/actions`, `lib/api`, `lib/services/sync-engine.ts`, `lib/security`, `lib/workspaces`.
- [ ] **P1 — Critical-path browser E2E.** There is no Playwright config, `e2e/` directory or `.spec.ts`. Add a small smoke suite: sign-up/sign-in, passkey registration + single-prompt login, vault unlock, offline note create → reconnect sync, workspace switch isolation. Respect the repo rule that agents do not run browsers unless asked; CI can run it.
- [ ] **P2 — Contract tests for transports.** One shared fixture set exercised through REST `/api/v1`, MCP dispatch and Server Actions to catch parity drift (supports `FUNCTIONAL_MODULARITY.md`).
- [ ] **P2 — Failure-injection tests.** Simulate Turso timeouts, expired sessions and write conflicts in the sync queue; assert no data loss and bounded retries.

## 4. Static Quality & Dead Code

- [x] **Type safety baseline** — strict TypeScript, path aliases, tests excluded from the app build.
- [x] **Lint gates** — `next/core-web-vitals`, `unused-imports`, `no-unused-vars`, `--max-warnings 50`.
- [x] **Dead-code tooling present** — `knip.json` configured.
- [ ] **P1 — Retire Appwrite-named residue.** Remove root `appwrite.config.json` (447 KB), rename `context/appwrite-context.tsx` (8 consumer imports) to a neutral vault context name, and remove vestigial `appwriteAccountId`/`syncTier1FromAppwrite*` shims once migration data is confirmed unused.
- [ ] **P1 — Delete dead artifacts.** `.Jules/`, `.jules/`, `.idx/`, `.ignore/` scratch scripts, `dev_server.log`, `start_server.log`, `tsconfig.tsbuildinfo` (generated) and `.env.local.bak.*` should not live in the tree. Add ignores first, then remove.
- [ ] **P1 — Reduce `any` hotspots.** ~3,730 occurrences; worst are `lib/api/resources.ts` (221), `lib/actions/turso-ops.ts` (126), `lib/data/index.ts` (116). Type the request/response envelopes first; do not mass-replace with `unknown` casts.
- [ ] **P2 — Split mega-files.** `lib/api/resources.ts` ~4,853 lines, `app/api/discord/route.ts` ~3,422, `ChatWindow.tsx` ~2,897, `ConnectTopbar.tsx` ~2,789. Split by domain/resource; this is a prerequisite for meaningful review and test coverage.
- [ ] **P2 — Make `knip` actionable.** Remove ignore entries that hide real dead code, run in CI in report-only mode, then ratchet.

## 5. Performance

- [x] **Import optimization** — `optimizePackageImports` in `next.config.js`; selective `dynamic()` imports for shell/drawer bodies.
- [x] **Database indexes** — 115 indexes in `turso-schema.sql`, 40 in `lib/db/schema.ts`.
- [x] **Local-first paint** — LocalEngine/RxDB hydration and autonomic sync keep reads off the server path.
- [ ] **P1 — Adopt `next/image`.** Zero usages today. Convert public marketing/docs and avatars first; keep user-uploaded encrypted assets out of the optimizer (they must not transit a third party).
- [ ] **P2 — Server read cache.** No general `unstable_cache` layer; only sitemap/robots/snapshot paths use it. Add tag-based caching for public profiles/published notes, never for vault or workspace-private reads.
- [ ] **P2 — Bundle budget.** Add a CI size report for the app shell; investigate the largest client chunks (Discord route, chat, connect topbar) after the file splits above.
- [ ] **P2 — Query plans.** Use `EXPLAIN QUERY PLAN` on workspace lists, inbox message pages and search; confirm composite indexes match actual predicates (`workspace_id`, `creator_id`, `deleted_at`).

## 6. Observability & Security Operations

- [x] **Structured logging + redaction** — `lib/logger.ts` with secret redaction; Sentry DSN ingestion hook.
- [x] **Security audit trail** — `lib/audit.ts` records auth, vault and MasterPass events.
- [x] **Security headers** — HSTS, nosniff, frame denial, referrer and permissions policies, CSP, no-store on private/API routes (`next.config.js`).
- [x] **Developer diagnostics** — `app/api/dev/logs` ring buffer + SSE, localhost/engineer-guarded.
- [ ] **P0 — Deep health check.** `app/api/health/route.ts` returns static `{status:"ok"}`. Add a bounded DB `SELECT 1`, sync-queue backlog and scheduler lease staleness; return degraded status without leaking internals.
- [ ] **P1 — Real error reporting.** Wire an actual Sentry (or equivalent) SDK, or document that the DSN hook is intentionally a no-op. Today logs never leave the process.
- [ ] **P1 — Metrics + web-vitals.** Export request latency, error rate, sync flush failures and queue depth; capture Web Vitals for the app shell. Keep labels free of user IDs.
- [ ] **P2 — Tighten CSP.** `'unsafe-inline'`/`'unsafe-eval'` remain. Move to nonce/hash-based script policy after confirming Next.js and third-party widgets; remove `unsafe-eval` first.
- [ ] **P2 — Audit retention policy.** Define how long `securityLogs`/audit rows live and how users can export/delete them (privacy requirement).

## 7. PWA, Accessibility & Internationalization

- [ ] **P1 — Real installable PWA.** `public/sw.js` is a session/MEK "zero-network" worker that clears caches; there is no web manifest and no offline shell. Add `app/manifest.ts`, icons, and a separate cache strategy for the app shell. Never cache decrypted vault payloads or API responses.
- [ ] **P2 — Accessibility audit.** ~318 `aria-*`/`role` attributes exist but no automated axe check. Add axe to component tests for drawers, dialogs, forms and topbar; fix focus trapping/return focus.
- [ ] **P3 — Internationalization.** All copy is hardcoded English. Only pursue after the UI surface stabilizes; a half-migrated i18n layer is worse than none.

## 8. Sequencing (realistic)

1. **Week 1:** fix Dockerfile; add PR CI; remove Appwrite compose/provision paths.
2. **Week 2:** health check; expand coverage scope; delete dead artifacts and rename legacy context.
3. **Week 3-4:** E2E smoke; `BACKEND=false` verification; split `resources.ts` and Discord route.
4. **Next:** PWA, metrics, CSP tightening, `next/image`, a11y.

Do not start PWA/i18n before the Appwrite eviction and CI gates are closed; those two are the only items currently capable of blocking a release.
