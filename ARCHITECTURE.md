# Kylrix Architecture

Kylrix is a local-first workspace for notes, goals, events, forms, flows, chats, workspaces, tags, and zero-knowledge vault items. The web app, REST API, MCP server, CLI, and VS Code extension are one product over one schema; agents are first-class clients rather than a side integration. Every entity belongs to the signed-in human account, and workspace membership is expressed as a join — there are no separate agent accounts.

Appwrite, its `passwordManagerDb`, realtime service, and SDK are gone. The substrate is **Better Auth + libSQL/Turso**.

---

## 1. Runtime and stack

- **Next.js 16** App Router (Turbopack), React 19, TypeScript 5.9, Tailwind CSS 4, vanilla CSS, OpenBricks design system. No MUI.
- Route handlers and MCP run on the **Node.js runtime**; `preferredRegion` is `lhr1` for API routes. `output: 'standalone'` everywhere except Vercel.
- `proxy.ts` is the request gate (Next 16's middleware replacement): security headers, CSP, cache policy, maintenance mode, and host/surface detection. There is no `middleware.ts`.
- **Data**: `@libsql/client` 0.18 + Drizzle 0.45. `turso-schema.sql` at the repo root is the single source of truth (~91 tables); Drizzle in `lib/db/schema.ts` mirrors it and exports aliases (`projects = workspaces`, `projectObjects = workspace_objects`).
- **Auth**: Better Auth 1.7 with `emailOTP`, `bearer`, `jwt`, `multiSession`, `lastLoginMethod`, `twoFactor`, `username`, `genericOAuth`, `passkey`, `oauthProvider` (OIDC provider), and `agentid` plugins, plus trusted-origin and social-provider configuration.
- **Local substrate**: RxDB 17 over IndexedDB via the `LocalEngine`; structured app data never lives in `localStorage`.
- **Realtime**: Cloudflare Durable Objects worker at `realtime.kylrix.space`.
- **Deployables**: web/API on Vercel, edge WAF + realtime on Cloudflare, database on Turso Cloud; or a single self-hosted container.

---

## 2. Deployment topologies

### Cloud
Vercel functions serve the app and `/api/*`; Turso Cloud (`libsql://…turso.io`) is the database; Cloudflare handles DNS/WAF and realtime. Vercel minutes and Turso row traffic are scarce, so reads are cached, limited, and coalesced (§5).

### Self-host (default: single container, file mode)
`./selfhost.sh` mints `.env`, then runs one container from `ghcr.io/kylrix/kylrix` with a SQLite file at `file:/app/data/kylrix.db` in the `kylrix-data` volume. No MariaDB, Redis, or Appwrite. `SELFHOSTED=true` tells boot to apply `turso-schema.sql` idempotently (`CREATE TABLE IF NOT EXISTS`); the bootstrap waits up to 30×2 s for a database that is still starting. File connections set `busy_timeout=5000`, `synchronous=NORMAL`, and WAL is applied at bootstrap.

### Self-host (optional: libSQL server, `--sqld`)
`docker-compose.sqld.yml` adds `libsql-server` (`sqld`, primary node) with its own volume; the app connects over the internal network at `http://sqld:8080` and still applies the schema. This is the same app ⇄ database boundary as Cloud, improving concurrency under many sessions, but the overlay ships **one primary with no failover** — it is a performance/architecture parity move, not HA. Screenshot-capable backups switch to the `kylrix-sqld-data` volume (`make backup-sqld`). Scaling rule: one writer in file mode; sqld owns the file, so app replicas are safe but the primary remains the write bottleneck.

### Self-host (optional: HTTPS, `--proxy`)
`docker-compose.proxy.yml` adds Caddy on ports 80/443, obtains Let's Encrypt certificates for `DOMAIN`, binds the app port to `127.0.0.1` by default, and rewrites `APP_URL`, `NEXT_PUBLIC_*`, and `BETTER_AUTH_URL` to `https://$DOMAIN`. Caddy adds HSTS, `nosniff`, frame protection, strips `Server`, and forwards `X-Forwarded-Proto/Host`.

Cloud and self-host share code paths; environment decides behavior. Cloud must never set `SELFHOSTED` (it would apply boot schema and open self-host entitlements).

---

## 3. Request lifecycle

1. `proxy.ts` classifies the request (page, API, MCP, static) and applies headers: HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, frame policy, and route-specific cache rules. Share routes get `no-store` because decryption material may be in the URL fragment.
2. **Maintenance gate**: when `MAINTENANCE_MODE=read_only`, every non-GET request and every `Next-Action` server-action POST is rejected with `503`, `Retry-After: 60`, and `X-Kylrix-Maintenance: read-only`, except `/api/auth`, `/api/v1/auth`, `/api/v1/pairing`, `/api/health`, `/api/ready`, and webhook paths. Reads, sign-in, and health stay available, and clients treat 503 as retryable so queued local edits survive migrations.
3. API requests enter `app/api/v1/[...path]/route.ts`. Public paths (public vault/notes, pairing, auth, billing webhooks) skip bearer auth; everything else passes `withApiGuard` before `dispatchV1`.
4. `lib/api/v1/dispatch.ts` maps the first path segment to a domain handler: `me, token, pats, notes, goals, flows, workspaces/projects, events, forms, chats, threads, agents, vault, totp, trash, tags, moments, objects, feeds, pairing, auth, billing, identities, collaborators`, plus sync handshake/account replication. Unknown segments return a structured 404.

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

- **Accounts**: Better Auth owns users/sessions. Email+password, passkey, email OTP, and OAuth sign-in are independently gated by env (`AUTH_EMAIL_PASSWORD_SIGNUP`, `AUTH_PASSKEY_SIGNUP`, `AUTH_PASSWORDLESS_MODE`). Multi-session and "last login method" are enabled; 2FA/TOTP is supported.
- **MasterPass / MEK**: users establish a Master Encryption Key before vault use. Derivation is Argon2id (64 MiB, `hash-wasm`) with a PBKDF2-SHA-256 600k fallback for older clients. The derived key encrypts vault data with AES-256-GCM and exists only in page memory; re-unlock goes through a **Sudo mode** modal. Passkeys can unlock the same MEK. The derived key is never sent to the server.
- **PATs**: `kyl_pat_`, `kyl_punch_`, `kyl_apat_`, `kyl_apk_` (and legacy `pat_`) tokens are hashed with SHA-256 at rest; only the prefix is stored in cleartext for display. PATs carry a subset of the 36-scope catalog (notes, goals, forms, events, flows, vault metadata, objects, tools, PATs, workspaces, collaborators, chats, agents, moments, tags, trash, billing, harness/provision), and write scopes are enforced per route.
- **AET (Agent Execution Token)**: `kyl_aet_` uses envelope v1 — HKDF-SHA256-derived AES-256-GCM keys, wrapped DEKs, and a per-request `WeakMap` enclave zeroized on completion. Agents get scoped, short-lived authority, not long-lived secrets.
- **OIDC provider / OAuth 2.1**: Kylrix can act as an identity provider (authorization code + PKCE, consent, JWKS, token exchange) so third-party apps sign in "with Kylrix".
- **Device pairing**: RFC 8628 device flow lets a CLI or agent pair with an account without pasting secrets; pairing endpoints are exempt from the maintenance gate.
- **Cloud sync pairing**: a self-hosted account can pair to a paid cloud account (Pro/Teams); free cloud accounts are rejected with upgrade guidance. This is account replication, not a database tunnel.

---

## 7. API, rate limits, and errors

`/api/v1` is the stable programmatic surface. Authentication is a bearer PAT/AET (or browser session for same-origin calls). Responses are JSON; errors are structured `{ error, message, details? }` with appropriate status (401/403/404/409/422/429/503). Rate limits are per user and per PAT, enforced against `api_user_rate_state` / `pat_rate_state`:

| Tier | Requests/min | Tool calls/day | Collaborators (incl. owner) |
|---|---|---|---|
| Free | 5 | 50 | 3 |
| Pro | 600 | 50,000 | 5 |
| Teams / Org / Lifetime | 3,000 | 500,000 | unlimited |

Limits come from `lib/entitlements/limits.ts`; nothing hardcodes quotas. `429` responses report remaining minute/day budgets and reset epochs. Collaborator caps apply to resource and workspace membership. Inbox/email notifications are capped at 5/month on every plan; Telegram is separate.

---

## 8. MCP, CLI, and editors

- **MCP**: Streamable HTTP JSON-RPC at `/api/v1/mcp` with SSE support and a tool catalog mirroring the API domains (ideas/notes, goals, events, forms, flows, chats, workspaces, tags, trash, vault metadata, agents, search). Tools run with the caller's PAT scopes and user id.
- **CLI (`@kylrix/cli`)**: local-first SQLite cache and domain commands (`notes`, `goals`, `ideas`, `flows`, `workspaces`, `sync`, `selfhost`, `login`, `setup agent`, `mcp`). `kylrix setup agent` writes MCP configs that launch `{ command: "kylrix", args: ["mcp"] }` — a stdio bridge that reads credentials from the managed keychain. **No token is ever written to a config file**; generated config and skill paths are added to `.gitignore`.
- **VS Code extension** (`packages/vscode`) reuses the same API/MCP surface. Generated MCP configs are uncommitted, secret-free launchers.
- **WebMCP and REST** share the same handler and scope checks; MCP is preferred, REST is a fallback for missing capabilities.

---

## 9. Zero-knowledge vault

- Vault items (`vault_items`) and TOTP secrets (`totp_secrets`) store ciphertext, IV, and metadata JSON. Encryption/decryption happens in the browser (WebCrypto/hash-wasm); the server stores opaque blobs and never sees plaintext or the MEK.
- Server-blind CRUD is routed through authenticated server actions; recent hardening moved vault mutations off ad-hoc client paths so every write is authorization-checked. The adapter updates only the fields supplied, so pin/folder/tag edits do not rewrite ciphertext.
- **Sharing**: a share link carries the decryption material in the URL **fragment**, which browsers never send to the server. Public vault/note reads are the only unauthenticated API paths, and shared pages are `no-store`.
- TOTP secrets are encrypted the same way; metadata (issuer, account, pin, folder, share flags) remains mergeable JSON.
- **Agent vault access**: agents read metadata by scope; plaintext requires an AET enclave or a user-present unlock. No server-side escrow of the master key exists.

---

## 10. Workspaces and isolation

- `workspaces` + `workspace_members` define membership; `workspace_objects` is the polymorphic join (`workspace_id, entity_kind, entity_id`) linking any entity to a workspace under the human `userId`.
- Creating an entity inside a workspace (or as a workspace-jailed actor) stamps `is_workspace = true` and `project_id = <workspaceId>` on the row **and** creates/ensures the join. Both are required: the stamp drives fast filtering, the join drives membership-scoped lists.
- Reads filter by workspace and membership server-side; client hooks (`useWorkspaceFilteredItems`, `useProjectObjects`, `useSharedWorkspaceEntities`) share one in-flight/TTL call per `(workspace, kind)`. Realtime `workspaces / workspace_objects / collaborators` events debounce refreshes (800 ms).
- The Personal workspace is virtual; items without a workspace fall back to it. Client-supplied `userId` is always overwritten with the authenticated human id, preventing orphaned or ghost ownership.
- Sharing public/guest state is stored where each resource can actually persist it: `ideas.is_public/is_published`, `goals.metadata`, `vault_items.metadata`, `totp_secrets.metadata`, `forms.is_public`, `events.is_public`, `workflows.is_public/is_guest`. Toggles broadcast the merged row and invalidate the relevant list cache.

---

## 11. Realtime

Cloudflare Durable Objects at `realtime.kylrix.space` host per-user rooms (`user-<userId>`, fallback `global`). Server mutations broadcast through the relay; the client subscribes once per room and fans out locally. Broadcasts are awaited with a 1.5 s abort so Vercel does not freeze before delivery, and relays are cooled down for 30 s per user to avoid amplification. Realtime is an accelerator, never the source of truth — clients reconcile via pulls.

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
- `lib/entitlements/policy.ts` resolves the effective tier (`FREE`, `PRO`, `TEAMS/ORG`, `CONTRIBUTOR`, `LIFETIME`). **Self-hosted deployments open the full suite**; cloud gates features by verified entitlement. Limits and copy read from the same policy source.

---

## 15. Security posture

- **Transport/edge**: HSTS, CSP (`object-src 'none'`, `frame-ancestors 'self'`), `nosniff`, referrer/permissions policy; Cloudflare WAF blocks scanner paths (`.env`, PHP probes, bot paths) with free-plan-sized rate limits and Bot Fight Mode. Caddy mirrors strict headers in self-host proxy mode.
- **Application**: Better Auth sessions with trusted origins; bearer tokens hashed at rest; per-scope authorization; per-user/PAT rate limiting; Sudo re-auth for vault-critical actions; 2FA/passkey support; security and activity logs.
- **Cryptography**: Argon2id (64 MiB) → PBKDF2 600k fallback; AES-256-GCM data encryption; SHA-256 token hashing; HKDF-SHA256-wrapped DEKs for AET envelopes; keys zeroized at request end; fragments for share secrets.
- **Isolation**: server stamps `userId`, workspace flags, and joins; RLS-style filtering in services; client-provided ownership is ignored. Tombstones and pending queues prevent lost writes after 503 maintenance responses.
- **Operational**: maintenance read-only mode for migrations/snapshots; schema bootstrap is idempotent; backups tar the correct volume per mode (`kylrix-data` or `kylrix-sqld-data`).

---

## 16. Operations and delivery

- **Schema upgrades**: additive DDL in `turso-schema.sql`, applied on boot for self-host (`SELFHOSTED=true`) and by migration scripts for Cloud. Because Drizzle selects every declared column, schema and Drizzle must ship together.
- **Self-host**: `./selfhost.sh [--build|--sqld|--proxy --domain|--port|--name|--no-start]`; `make logs/status/update/backup/backup-sqld/clean`. `NAME`/public URLs compile into the client, so custom branding builds locally.
- **CLI install path**: `kylrix selfhost` starts/points the CLI at `:5003`; `kylrix login --url …`; `kylrix server switch …`.
- **Delivery**: OTA governance (`ota.yaml`), Vercel deployments, GHCR image publishing, and Cloudflare edge config. The CLI publishes only with human WebAuthn 2FA; agents bump versions and build, humans publish.

---

## 17. Known trade-offs

- Self-host `sqld` is a single primary: no automatic failover.
- Realtime is best-effort acceleration; correctness depends on pull/reconcile.
- No binary storage surface exists by design; attachments are out of scope.
- Cloud must keep `SELFHOSTED` unset: entitlement policy treats self-host as a full suite, so mis-setting it on Cloud opens paid gates. `isKylrixCloud()` exists but policy does not consult it.
