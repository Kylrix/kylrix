# Kylrix Architecture

Kylrix gives terminal and agentic developers zero-exposure agent secrets and persistent memory for agents over a local-first workspace for notes, goals, events, forms, flows, chats, workspaces, tags, and client-encrypted vault items. The web app, REST API, MCP server, CLI, and VS Code extension are one product over one schema; agents are first-class clients rather than a side integration. Every entity belongs to the signed-in human account, and workspace membership is expressed as a join — there are no separate agent accounts.

Appwrite, its `passwordManagerDb`, realtime service, and SDK are gone. The substrate is **Better Auth + libSQL/Turso**.

---

## 1. Runtime and stack

- **TanStack Start 1.x** + Vite 8, React 19, TypeScript 6, Tailwind CSS 4, vanilla CSS, OpenBricks design system. No MUI.
- Request gate: `apps/web/src/server.ts` (security headers, rate limits, cache policy, maintenance mode, maintenance tick) wrapped around the TanStack Start server entry.
- **Data**: `@libsql/client` 0.18 + Drizzle 0.45. `turso-schema.sql` at the repo root is the single source of truth (~101 tables); Drizzle in `apps/web/src/server/db/schema.ts` mirrors it and exports aliases (`projects = workspaces`, `projectObjects = workspace_objects`).
- **Auth**: Better Auth 1.7 with `emailOTP`, `bearer`, `jwt`, `multiSession`, `lastLoginMethod`, `twoFactor`, `username`, `passkey`, and `oauthProvider` (OIDC provider) plugins, plus trusted-origin and social-provider configuration.
- **Local substrate**: RxDB 17 over IndexedDB via the `LocalEngine`; structured app data never lives in `localStorage`.
- **Realtime**: Cloudflare Durable Objects worker at `realtime.kylrix.tech` (WebSocket accelerator) plus a durable `realtime_events` polling fallback.
- **Deployables**: TanStack Start app/API on Cloudflare Workers + Turso Cloud; or a single self-hosted Node container with local SQLite.

---

## 2. Deployment topologies

### Cloud
Cloudflare Workers serve the TanStack Start app and `/api/*`; Turso Cloud (`libsql://…turso.io`) is the database; Cloudflare handles DNS/WAF, rate limiting, and realtime. Turso row traffic is scarce, so reads are cached, limited, and coalesced (§5).

### Self-host (single container, local SQLite)
`./selfhost.sh` (or `kylrix selfhost`) mints `.env`, then runs one Node container from `ghcr.io/kylrix/kylrix` with a SQLite file at `file:/app/data/kylrix.db` in the `kylrix-data` volume. No sqld, MariaDB, Redis, or Appwrite. `SELFHOSTED=true` tells boot (`apps/web/scripts/selfhost-bootstrap.mjs`) to apply `turso-schema.sql` idempotently (`CREATE TABLE IF NOT EXISTS`); the bootstrap skips remote databases unless `SELFHOSTED=true`. SQLite connections use WAL, `busy_timeout=5000`, `synchronous=NORMAL`. `apps/web/server.mjs` serves the Vite client build, adapts Node HTTP to the TanStack Start server bundle, runs the maintenance tick and an in-process rate limiter, and handles graceful shutdown. One writer only: never point two app replicas at one file-mode volume. Sqld has been removed as unnecessary complexity.

### Self-host (optional: HTTPS, `--proxy`)
`docker-compose.proxy.yml` adds Caddy on ports 80/443, obtains Let's Encrypt certificates for `DOMAIN`, binds the app port to `127.0.0.1` by default, and rewrites `APP_URL`, `NEXT_PUBLIC_*`, and `BETTER_AUTH_URL` to `https://$DOMAIN`. Caddy adds HSTS, `nosniff`, frame protection, strips `Server`, and forwards `X-Forwarded-Proto/Host`.

Cloud and self-host share code paths; environment decides behavior. Cloud must never set `SELFHOSTED` (it would apply boot schema and open self-host entitlements).

---

## 3. Request lifecycle

1. `proxy.ts` classifies the request (page, API, MCP, static) and applies headers: HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, frame policy, and route-specific cache rules. Share routes get `no-store` because decryption material may be in the URL fragment.
2. **Maintenance gate**: when `MAINTENANCE_MODE=read_only`, every non-GET request and every `Next-Action` server-action POST is rejected with `503`, `Retry-After: 60`, and `X-Kylrix-Maintenance: read-only`, except `/api/auth`, `/api/v1/auth`, `/api/v1/pairing`, `/api/health`, `/api/ready`, and webhook paths. Reads, sign-in, and health stay available, and clients treat 503 as retryable so queued local edits survive migrations.
3. API requests enter `app/api/v1/[...path]/route.ts`. Public paths (public vault/notes, pairing, auth, billing webhooks) skip bearer auth; everything else passes `withApiGuard` before `dispatchV1`.
4. `lib/api/v1/dispatch.ts` maps the first path segment to a domain handler: `me, token, pats, notes, goals, flows, workspaces/projects, events, forms, feed, articles, chats, threads, agents, vault, totp, trash, tags, objects, pairing, auth, billing, identities, collaborators`, plus sync handshake/account replication. Unknown segments return a structured 404.

---

## 4. Data plane

- Schema spans identity (`user, session, account, verification, passkey, two_factor, jwks, oauth_*`), workspace (`workspaces, workspace_members, workspace_objects, join_requests, collaborators`), content (`ideas` = notes, goals, events, forms, workflows, comments, threads, tags, reactions, follows, pins), vault (`vault_items, totp_secrets, keychain, seal_roots, user_seal_keys, managed_key_seals`), communication (`messages, inbox_channels, notifications, telegram_connections, conversation*`), agents (`agents, agentic_sessions/messages/telemetry, tool_calls, agent_byok_keys`), billing (`billing_*, subscriptions, account_ledger, coupons, referrals`), and operations (`security_logs, activity_log, scheduled_jobs, epochs, extensions, source_control, calendars, call_signals`).
- **Read path**: server actions and internal services shape payloads for hydration; list queries are `resourceCache`-backed with coalesced in-flight fetches and explicit invalidation after writes. All list reads carry a `LIMIT` (`LIST_SAFETY_LIMIT = 500`).
- **Write path**: typed `upsert*Turso` helpers split insert vs. patch columns. NOT NULL insert columns are supplied only on insert; updates touch only caller-provided fields. This prevents partial edits (rename, pin, folder change) from clobbering ciphertext or metadata. Metadata JSON is merged, never replaced.
- Drizzle select emits every declared column, so Drizzle blocks must exactly match live tables: a column in Drizzle but not in SQLite breaks the whole query; a live column missing from Drizzle is silently dropped. Treat `turso-schema.sql` as canonical.
- The generic table adapter mirrors `projectId`/`workspaceId` aliases and auto-stamps `is_workspace = true` when a row is written with a workspace link; `undefined` values are skipped, never written as NULL.

---

## 5. Local-first client and sync engine

The UI renders from `LocalEngine`/RxDB immediately; the server is a durable replica. Writes mark rows pending (amber) and an autonomic engine flushes them (green), reconciling remote snapshots without overwriting uncommitted local edits.

- Constants: typing debounce **600 ms**, discrete-action debounce **250 ms**, hard flush ceiling **4 s**, retry base **500 ms** growing ×1.4 to **10 s**, drop after **12 attempts** (the local draft stays; the next edit re-queues). Only `force`/`flushImmediately()` bypass debounce.
- One writer per entity; live composers flush under a client ULID and the commit reuses that same id, preventing orphan drafts and duplicate rows.
- Identity resolution is cached for **60 s** and invalidated on login/logout; the flush loop never calls `getSession()` per write.
- Pulls: soft pull every 60 s against the server cache; freshness TTL 30 s; mount/user change forces a real DB read. Server-fetched pages are never pushed back to Turso — only pending/dirty rows are.
- Workspace joins are idempotent: `(workspace_id, entity_kind, entity_id)` is SELECTed before insert, and `attachEntityToActiveWorkspace` dedupes per session.
- Tombstones propagate deletes; caches carry timestamps so stale entries are evicted, and `invalidate()` clears memory, snapshots, in-flight promises, and RxDB.

---

## 6. Identity, sessions, and tokens

- **Accounts**: Better Auth owns users/sessions. Authentication mirrors the web app: **password signup is never enabled** (`AUTH_EMAIL_PASSWORD_SIGNUP` is ignored/forced off), signup uses passwordless email OTP (unknown emails create a verified account with personal workspace, managed vault, username, and one-time PAT), existing accounts can use email OTP, Telegram OTP when a verified Telegram chat is linked, existing email/password sign-in unless `AUTH_PASSWORDLESS_MODE` disables it, passkey sign-in with signup gated by `AUTH_PASSKEY_SIGNUP`, OAuth 2.1/OIDC, or owner-approved pairing. Instant bootstrap actors, public masterPass recovery, and public account-password setup are retired. Multi-session and "last login method" are enabled; 2FA/TOTP is supported.
- **MasterPass / MEK**: personal-keychain users establish a Master Encryption Key before vault use. Derivation is Argon2id (64 MiB, `hash-wasm`) with a PBKDF2-SHA-256 600k fallback for older clients. The derived key encrypts vault data with AES-256-GCM and exists only in page memory; re-unlock goes through a **Sudo mode** modal. Passkeys can unlock the same MEK. In personal-keychain mode the wrapped MEK is opened only by the user's factor and never sent to the server. Accounts with no personal keychain use lazy managed provisioning: a random MEK is wrapped under a platform-generated secret sealed by a chain rooted in `KYLRIX_MEK`, so the server can unwrap it for zero-prompt use until the user sets a master password or passkey; personal setup adopts the existing MEK and removes escrow dependence. See §9 and `SECURITY.md`.
- **PATs**: `kyl_pat_`, `kyl_punch_`, `kyl_apat_`, `kyl_apk_` (and legacy `pat_`) tokens are hashed with SHA-256 at rest; only the prefix is stored in cleartext for display. PATs carry a subset of the 36-scope catalog (notes, goals, forms, events, flows, vault metadata, objects, tools, PATs, workspaces, collaborators, chats, agents, feed, tags, trash, billing, harness/provision), and write scopes are enforced per route.
- **AET (Agent Execution Token)**: `kyl_aet_` uses envelope v1 — HKDF-SHA256-derived AES-256-GCM keys, wrapped DEKs, and a per-request `WeakMap` enclave zeroized on completion. Agents get scoped, short-lived authority, not long-lived secrets.
- **OIDC provider / OAuth 2.1**: Kylrix can act as an identity provider (authorization code + PKCE, consent, JWKS, token exchange) so third-party apps sign in "with Kylrix".
- **Device pairing**: RFC 8628 device flow lets a CLI or agent pair with an account without pasting secrets; pairing endpoints are exempt from the maintenance gate.
- **Cloud sync pairing**: a self-hosted account can pair to a paid cloud account (Pro/Teams); free cloud accounts are rejected with upgrade guidance. This is account replication, not a database tunnel.

---

## 7. API, rate limits, and errors

`/api/v1` is the stable programmatic surface. Authentication is a bearer PAT/AET/OAuth token (or browser session for same-origin calls). Public auth discovery (`GET /api/v1/auth/status` / MCP `actor_auth_status`) reports deployment methods and, for an email, account existence, Telegram readiness, available signup/signin methods, recommended method, and recovery options. Signup and sign-in use passwordless email OTP (`/auth/otp/send` → `/auth/otp/verify` or MCP `send_email_otp` → `verify_email_otp`): unknown emails create a verified account with a personal workspace, managed vault, username, and one-time full-scope PAT; existing accounts can also use Telegram OTP (`/auth/telegram/send` → `/auth/telegram/verify`) when a verified Telegram chat is connected, existing email/password sign-in only when status reports it enabled, OAuth 2.1/OIDC, or owner-approved device pairing. Recovery uses email OTP, an existing session, or owner-approved pairing/OAuth. Retired `/auth/bootstrap`, `/auth/recover`, `/auth/signup`, and `/auth/account/password` return `410`, and MCP no longer exposes bootstrap/recover tools. Responses are JSON; errors are structured `{ error, message, details? }` with appropriate status (401/403/404/409/410/422/429/503). Rate limits are per user and per PAT, enforced against `api_user_rate_state` / `pat_rate_state`:

| Tier | Requests/min | Requests/day | Workspaces | People per workspace (incl. owner) | Active agent keys |
|---|---|---|---|---|---|
| Free | 30 | 500 | 3 | 2 (owner + 1) | 1 |
| Contributor / Pro | 600 | 50,000 | unlimited | 3 (owner + 2) | unlimited |
| Teams | 3,000 | 500,000 | unlimited | paid seats (5 incl. owner default, up to 100) | unlimited |
| Org / Lifetime | 3,000 | 500,000 | unlimited | unlimited | unlimited |

Rate limits come from `apps/web/src/server/rate-limits.ts` and workspace/member/agent-key entitlements from `apps/web/src/server/billing/entitlements.ts`; pricing comes from `apps/web/src/server/billing/pricing-math.ts` and is presented by the landing pricing page. Nothing hardcodes quotas. Self-hosted deployments (`SELFHOSTED=true`) unlock the full suite and bypass tier API limits. `429` responses report remaining minute/day budgets and reset epochs. Collaborator and member caps apply to resource and workspace membership; Teams caps follow purchased seats (legacy sub-2-seat teams are grandfathered unlimited). Inbox/email notifications are capped at 5 per rolling 30 days on every plan; Telegram is separate.

---

## 8. MCP, CLI, and editors

- **MCP**: Streamable HTTP JSON-RPC at `/mcp` (aliases `/api/v1/mcp`, `/api/mcp`) with a tool catalog mirroring the API domains (ideas/notes, goals, events, forms, flows, chats, workspaces, tags, trash, vault metadata, agents, billing/payments, search). Tools run with the caller's PAT/OAuth scopes and user id. Unauthenticated `tools/call` is allowed for public auth discovery/OTP tools (`actor_auth_status`, `send_email_otp`, `verify_email_otp`, `send_telegram_otp`, `verify_telegram_otp`, `sign_in_actor`) and IP-throttled; protected tools require a bearer token in the header or embedded `bearerToken` argument. Billing tools cover normalized checkout creation, status/list/get/refresh/cancel/resume; signed provider webhooks remain the only fulfillment authority.
- **CLI (`@kylrix/cli`)**: local-first SQLite cache and domain commands (`notes`, `goals`, `ideas`, `flows`, `workspaces`, `sync`, `selfhost`, `login`, `setup agent`, `mcp`). `kylrix setup agent` writes MCP configs that launch `{ command: "kylrix", args: ["mcp"] }` — a stdio bridge that reads credentials from the managed keychain. **No token is ever written to a config file**; generated config and skill paths are added to `.gitignore`.
- **VS Code extension** (`packages/vscode`) reuses the same API/MCP surface. Generated MCP configs are uncommitted, secret-free launchers.
- **WebMCP and REST** share the same handler and scope checks; MCP is preferred, REST is a fallback for missing capabilities.

---

## 9. Client-encrypted vault and security modes

- Vault items (`vault_items`) and TOTP secrets (`totp_secrets`) store ciphertext, IV, and metadata JSON. Encryption/decryption happens in the browser or terminal (WebCrypto/hash-wasm) with AES-256-GCM.
- **Personal keychain (zero-knowledge)**: the MEK is wrapped only by the user's master password or passkey. The server stores opaque blobs and cannot open them. Default public terminology uses zero-exposure for agent/prompt isolation.
- **Default managed provisioning**: accounts without a personal keychain get a random MEK sealed under a chain rooted in `KYLRIX_MEK`. The server can unwrap managed vaults for zero-prompt use until the user sets a master password or passkey; personal setup adopts the existing MEK and removes escrow dependence. Managed accounts are not server-blind.
- **Agent vault access**: the default AET path uses a client-side envelope—the server stores wrapped DEKs but never receives `etkSecret` or plaintext. The opt-in `X-Kylrix-Agent-Token` header mode decrypts in server memory per request (HTTPS/loopback only) and is explicitly non-zero-exposure; never log headers. Agents read metadata by scope.
- Vault mutations are routed through authenticated server actions so every write is authorization-checked. The adapter updates only the fields supplied, so pin/folder/tag edits do not rewrite ciphertext.
- **Sharing**: a share link carries the decryption material in the URL **fragment**, which browsers never send to the server. Public vault/note reads are the only unauthenticated API paths, and shared pages are `no-store`. Treat the full link as the secret.
- TOTP secrets are encrypted the same way; metadata (issuer, account, pin, folder, share flags) remains mergeable JSON. Full cryptographic detail and threat model: `SECURITY.md` and `docs/security-and-vault.md`.

---

## 10. Workspaces and isolation

- `workspaces` + `workspace_members` define membership; `workspace_objects` is the polymorphic join (`workspace_id, entity_kind, entity_id`) linking any entity to a workspace under the human `userId`.
- Creating an entity inside a workspace (or as a workspace-jailed actor) stamps `is_workspace = true` and `project_id = <workspaceId>` on the row **and** creates/ensures the join. Both are required: the stamp drives fast filtering, the join drives membership-scoped lists.
- Reads filter by workspace and membership server-side; client hooks (`useWorkspaceFilteredItems`, `useProjectObjects`, `useSharedWorkspaceEntities`) share one in-flight/TTL call per `(workspace, kind)`. Realtime `workspaces / workspace_objects / collaborators` events debounce refreshes (800 ms).
- The Personal workspace is virtual; items without a workspace fall back to it. Client-supplied `userId` is always overwritten with the authenticated human id, preventing orphaned or ghost ownership.
- Sharing public/guest state is stored where each resource can actually persist it: `ideas.is_public/is_published`, `goals.metadata`, `vault_items.metadata`, `totp_secrets.metadata`, `forms.is_public`, `events.is_public`, `workflows.is_public/is_guest`. Toggles broadcast the merged row and invalidate the relevant list cache.

---

## 11. Realtime

Cloudflare Durable Objects at `realtime.kylrix.tech` host per-user rooms (`user-<userId>`, fallback `global`) on Cloud deployments. Server mutations persist sanitized event rows to `realtime_events` (24 h retention; vault/TOTP payloads stripped to non-secret flags) and broadcast through the relay. Clients poll the cursor-based `pollRealtimeEvents` server function every 1.5 s, scoped to their user id plus accessible workspaces; polling runs even when the WebSocket relay is unreachable or disabled, and the WebSocket remains an accelerator for instant delivery. Broadcasts are awaited with a 1.5 s abort, and relays are cooled down for 30 s per user to avoid amplification. Self-hosted deployments disable outbound cloud realtime by default (`configuredRealtimeHost()` returns empty) unless `REALTIME_HOST` is set, while DB polling still works. Realtime is an accelerator, never the source of truth — clients reconcile via pulls.

---

## 12. Agents and AI

- `agentic_sessions`, `agentic_messages`, and `agentic_telemetry` persist conversations, tool calls, and usage; `agents` stores agent identities and `agent_byok_keys` stores per-user bring-your-own AI keys.
- The in-app runtime supports an AI SDK provider layer, a tools registry, client-side executors, offline completion, context workflows, hint/suggestion engines, and a prompt framework. Agents operate inside workspaces with `isAgentic` sessions and the human's `userId`.
- Server mutation paths for agents stamp workspace ownership and create joins exactly like human writes. A sanitizer strips sensitive material before external AI calls; BYOK keys stay scoped to their owner.
- External agents (Claude Code, Codex, Cursor, VS Code) connect through MCP; the CLI is the tokenless bridge from the managed keychain.
---

## 13. Forms, flows, inbox, notifications

- **Forms** store fields and metadata, support live preview, public submission, and response rows; share state is `forms.is_public`.
- **Flows** are installable plugin workflows (`workflows`, `flow_installs`, `flow_bindings`, `flow_runs`, `flow_reviews`) that can run against workspace data through the same scoped services.
- **Inbox/chats** unify plaintext discussions across notes, goals, workspaces, and objects (`messages`, `inbox_channels`, `threads`, `thread_messages`, `reactions`, `comments`). The `general` channel is implicit.
- **Notifications** are in-app plus email and Telegram bridges; email/inbox notifications share the 5/month cap. **Scheduler** (`scheduled_jobs`) runs tool/agent jobs; **data transfer** handles export/import.

---

## 14. Billing and entitlements

- Checkout: **BlockBee** crypto (Pro/Teams) and **Bachs** cards with webhooks (sandbox/production; method selection in the Pro flow). `BILLING_ENABLED_METHODS` picks rails; `PRICING_TIERS_ENABLED` gates paid UI (off for self-host).
- Subscriptions and account ledgers record entitlements; coupons reduce price; referrals and `$KYLRIX` token minting are tracked in `account_ledger`. Billing webhooks are unauthenticated by design and excluded from maintenance.
- `apps/web/src/server/billing/entitlements.ts` resolves the effective tier (`FREE`, `PRO`, `TEAMS/ORG`, `CONTRIBUTOR`, `LIFETIME`). **Self-hosted deployments open the full suite**; cloud gates features by verified entitlement. Plan pricing comes from `pricing-math.ts` (Pro `$12/mo` or `$126/yr`; Teams `$60/mo` base for 5 seats including the owner, `+$10/mo` per extra seat up to 100, yearly `$630` base plus `$105` per extra seat; yearly bills 10.5 months for 12 months). Limits and public copy read from these sources.

---

## 15. Security posture

- **Transport/edge**: HSTS, CSP (`object-src 'none'`, `frame-ancestors 'self'`), `nosniff`, referrer/permissions policy; Cloudflare WAF blocks scanner paths (`.env`, PHP probes, bot paths) with free-plan-sized rate limits and Bot Fight Mode. Caddy mirrors strict headers in self-host proxy mode.
- **Application**: Better Auth sessions with trusted origins; bearer tokens hashed at rest; per-scope authorization; per-user/PAT rate limiting; Sudo re-auth for vault-critical actions; 2FA/passkey support; security and activity logs.
- **Cryptography**: Argon2id (64 MiB) → PBKDF2 600k fallback; AES-256-GCM data encryption; SHA-256 token hashing; HKDF-SHA256-wrapped DEKs for AET envelopes; byte buffers zeroized at request end; fragments for share secrets.
- **Vault modes**: personal keychains are self-custodial and zero-knowledge; default managed accounts are server-unwrappable under `KYLRIX_MEK` until personal setup; agents never receive raw secrets in prompts by default, and opt-in `X-Kylrix-Agent-Token` requests decrypt in server memory. Disclosure process and model: `SECURITY.md`.
- **Isolation**: server stamps `userId`, workspace flags, and joins; RLS-style filtering in services; client-provided ownership is ignored. Tombstones and pending queues prevent lost writes after 503 maintenance responses.
- **Operational**: maintenance read-only mode for migrations/snapshots; schema bootstrap is idempotent; backups snapshot or tar the `kylrix-data` volume. Protect and back up `KYLRIX_MEK` (managed-vault seal chain root) and `BETTER_AUTH_SECRET` (session signing); self-host helpers mint and persist both. Rotating `KYLRIX_MEK` after seal roots exist strands managed vault unlock unless a managed rotation is completed.

---

## 16. Operations and delivery

- **Schema upgrades**: additive DDL in `turso-schema.sql`, applied on boot for self-host (`SELFHOSTED=true`) and by migration scripts for Cloud. Because Drizzle selects every declared column, schema and Drizzle must ship together.
- **Self-host**: `./selfhost.sh [--build|--proxy --domain|--port|--bind|--name|--no-start]` or `kylrix selfhost`; see `SELFHOST.md` for backups, upgrades, maintenance, and security defaults. Public URLs are runtime env vars; the Node build is `SELFHOST_BUILD=1 pnpm --filter @kylrix/web build:selfhost`.
- **CLI install path**: `kylrix selfhost` starts/points the CLI at `:5003`; `kylrix login --url …`; `kylrix server switch …`.
- **Delivery**: OTA governance (`ota.yaml`), Vercel deployments, GHCR image publishing, and Cloudflare edge config. The CLI publishes only with human WebAuthn 2FA; agents bump versions and build, humans publish.

---

## 17. Known trade-offs

- Self-host file mode is a single writer: one container per SQLite volume; scale vertically or use an external libSQL/Turso database.
- Realtime is best-effort acceleration; correctness depends on pull/reconcile.
- No binary storage surface exists by design; attachments are out of scope.
- Cloud must keep `SELFHOSTED` unset: entitlement policy treats self-host as a full suite, so mis-setting it on Cloud opens paid gates. `isKylrixCloud()` exists but policy does not consult it.
- Managed vault provisioning is a deliberate usability/confidentiality trade-off: the server can unwrap managed-only accounts via `KYLRIX_MEK` until the user sets a personal master password or passkey. High-value or team secrets should use a personal keychain.
- Opt-in `X-Kylrix-Agent-Token` requests decrypt in server memory per request and are not zero-exposure.
- No independent third-party security audit has been completed.
