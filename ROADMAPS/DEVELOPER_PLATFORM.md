# Developer Platform & Integrations

> Scope: REST v1, MCP, OAuth 2.1/OIDC provider, CLI, VS Code, chat bots, webhooks, scheduler, SDK/docs.
> Status: `[x]` shipped · `[ ]` open (partial work named explicitly). `P0` release-blocking, `P1` next, `P2` later.

## 1. REST API `/api/v1`

- [x] **Catch-all router + resources** — `app/api/v1/[...path]/route.ts` → `lib/api/v1/dispatch.ts` → `lib/api/resources.ts`. Covers notes, goals, flows (install/run/bindings), workspaces + collaborators, events, forms, chats/channels/messages, threads, agents (provision/keys/identity/harness/sessions), vault items, TOTP, trash, tags, billing, PAT self-service, pairing, sync handshake, export and identities.
- [x] **Authentication** — PAT prefixes (`kyl_pat_`, `kyl_apat_`, `kyl_apk_`, `kyl_aet_`), OAuth access tokens, session JWTs; workspace jailing; `?sealed=1` agent reads (`lib/api/guard.ts`).
- [x] **Scopes** — ~38 developer scopes enforced in `lib/api/scopes.ts`.
- [x] **Rate limits** — tiered 60/min (free) → 600 (Pro) → 3k (Teams) plus daily caps, `RateLimit-*` headers and edge burst shield (`lib/api/rate-limits.ts`, `lib/api/edge-shield.ts`).
- [x] **Error envelope (mostly)** — `jsonOk` → `{ok:true,data}`, `jsonErr` → `{ok:false,error:{code,message}}`.
- [ ] **P0 — One error envelope everywhere.** 429 responses use a flat `{error,message,type,...}` shape and 402 adds x402 headers. Normalize to the `ok/error` envelope with machine-readable codes, keeping payment headers as metadata.
- [ ] **P0 — Cursor pagination.** Only `?limit` (≤100) exists; there is no cursor/offset. Add opaque keyset cursors to notes, goals, events, forms, chats/messages, threads, vault, activity and trash. Return `next_cursor` + `has_more`; keep `limit` semantics. Requires stable sort keys and indexes (see `DATA_SYNC_STORAGE.md`).
- [ ] **P1 — Declarative filters/sort.** Today only a few ad-hoc filters (`workspaceId`, goal `status`, trash `kind`, agent `harness`). Define an allowlist per resource (`updated_after`, `created_before`, `tag`, `q`, `sort`) and reject unknown keys instead of silently ignoring them.
- [ ] **P1 — Versioning policy.** `v1` exists with no deprecation/Sunset contract. Document additive-only changes, deprecation window, and `Sunset` header behavior before the first external consumer ships.
- [ ] **P1 — Remove phantom routes.** `sdk/api/routes.ts` advertises `moments`/`feeds`, which return 404. Either implement read paths or delete the segments from the SDK surface.
- [ ] **P0 — Machine-readable spec.** There is no OpenAPI/JSON Schema file; `docs/api/references/http-api.md` is a 92-line prose table with stale examples (e.g. "12 requests"). Generate an OpenAPI 3.1 document from the dispatcher/resource contracts and publish it at `/docs/api` plus a static file. Single source of truth for REST + MCP.
- [ ] **P2 — Conditional requests/ETags.** For list endpoints and profiles; reduces mobile/CLI bandwidth.

## 2. MCP Server

- [x] **Streamable HTTP + JSON-RPC** — `app/api/v1/mcp/route.ts` POST, GET discovery, legacy SSE (`lib/mcp/sse.ts`, `/api/v1/mcp/messages`), stdio bridge in the CLI.
- [x] **Tool catalog** — 76 tools in `lib/mcp/tool-catalog.ts`, handlers mapped 1:1 onto `ApiResources` (`lib/mcp/dispatch.ts`); same bearer/PAT/OAuth actor; per-tool scope + feature gating (`lib/tools/gate.ts`); rate-limited.
- [x] **Distribution metadata** — `smithery.yaml`, `glama.json`, `mcp/SKILL.md`, `.cursor/mcp.json.example`.
- [x] **OAuth discovery for MCP** — RFC 9728 resource metadata at `/.well-known/oauth-protected-resource[/<path>]`, `401` + `WWW-Authenticate` challenge on MCP requests, dynamic client registration (PKCE required), and a pinned JWT issuer (`lib/auth/base-url.ts`, `lib/mcp/auth-challenge.ts`, `lib/auth/better-auth.ts`). The handshake and list methods now require auth so OAuth clients trigger discovery.
- [ ] **P0/P1 — Close REST↔MCP parity gaps.** Missing tools: TOTP, vault update/delete (create/read exist), `update_form`, PAT create/revoke, semantic search, pairing/identity management. Drive this from the shared spec rather than hand-adding tools.
- [ ] **P1 — Implement `resources/list` and `prompts/list`.** Both are hardcoded `[]` in `lib/mcp/handler.ts`. Expose workspaces/notes as MCP resources and a small prompt library, or remove the capabilities from discovery.
- [ ] **P1 — Consolidate entrypoints.** Three aliases exist (`app/api/v1/mcp`, `app/api/mcp`, `app/mcp`). Keep the canonical v1 path and make the others rewrites, not duplicate handlers.
- [ ] **P2 — Cursor pagination for `tools/list`** when the catalog grows; today it returns everything.

## 3. OAuth 2.1 / OIDC Provider

- [x] **Authorization server** — Better Auth OAuth provider with JWKS, `/api/v1/oauth/token`, `/api/v1/oauth/userinfo`, consent screen at `/oauth/consent`; scope enforcement at the resource server.
- [x] **Client registration/consent storage** — `oauth_apps`, `oauth_app_installs`, `oauth_consent_requests`.
- [ ] **P1 — Document the supported flows precisely.** PKCE requirement, refresh-token rotation, token lifetimes, and which scopes map to which REST endpoints. Put it next to the OpenAPI spec.
- [x] **Dynamic client registration** — enabled at `POST /oauth2/register` (unauthenticated, PKCE required, `application_type` inferred) so MCP clients can self-register.
- [ ] **P2 — OIDC conformance smoke tests** (id_token claims, nonce, `aud`, key rotation).

## 4. CLI (`@kylrix/cli`)

- [x] **Command surface** — 127 registered commands (`packages/cli/src/index.ts`): ideas, goals, vault, env, TOTP, agents, flows, forms, events, chats, threads, collaborators, workspaces, billing, trash, tags, admin, accounts, servers, `setup agent`, `mcp`, `exec`, `search`, `share`.
- [x] **One-command agent setup** — `kylrix setup agent [tool]` signs in, auto-detects (or targets) Claude/Cursor/Gemini/Antigravity/VS Code/Windsurf, merges the MCP config, installs the `kylrix-mcp` skill, and upserts a managed block in `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` (`packages/cli/src/commands/setup.ts`).
- [x] **Local-first cache/sync** — `src/local/sqlite.ts` (node:sqlite, `~/.kylrix`), `sync-resolver.ts`, `sync-source`/`sync-offline`.
- [x] **Zero-leak env injection** — `kylrix exec` implemented (`commands/envs.ts`, `commands/exec.ts`): unlocked secrets go to a child process env and are not written to disk.
- [x] **Auth & pairing** — `login/pair/whoami/logout` via `src/client.ts`, RFC 8628 device pairing, multi-account/multi-server.
- [x] **Updater** — npm registry poll with 12-hour cache (`src/updater/index.ts`).
- [ ] **P1 — Single version source.** `CURRENT_VERSION` is duplicated between `updater/index.ts` and `package.json`; read one at build time.
- [ ] **P1 — Shell completions.** Bash/Zsh/Fish completion with dynamic ID/workspace lookup is still open (`TODO.md` item 4). Static completion first, dynamic after the API gains cursors.
- [ ] **P2 — CI release workflow.** Publishing is human-gated by design (npm 2FA), but building/tagging/test-gating a release can be automated.
- [ ] **P2 — `kylrix connect` context watcher.** Cross-IDE context distillation remains a vision item (`ROADMAP.md` Pillar 3), not started.

## 5. VS Code Extension (`packages/vscode`)

- [x] **High parity** — ~66 commands, 10 activity-bar views, 18 command modules, 10 tree providers; reuses `@/packages/cli/src/config|client` and bundles `@kylrix/*` via `noExternal`.
- [x] **Auth** — PAT, browser pairing, multi-account/server switch, agent-key terminal injection.
- [ ] **P2 — Threads/tags/MCP surfaces** missing compared with CLI.
- [ ] **P2 — Tests** — only `extension.test.ts`; add command-level tests for auth/tree providers.
- [ ] **P2 — Automated packaging** (`vsce package` in CI), human publish retained.
- [ ] **P2 — Keep version lockstep** with CLI protocol changes (shared client module reduces risk; document the contract).

## 6. Chat Bots & Notifications

- [x] **Telegram** — webhook (`app/api/telegram/webhook/route.ts`, 1,383 lines): secret-token verification, pairing codes, `/notes /goals /search`, inline menu, polling fallback, `syncTelegramBot`, connect UI.
- [x] **Discord** — signature verification, ~15 slash commands, components, account linking (`app/api/discord/route.ts`); edge-only, no gateway bot.
- [x] **Email** — Maileroo sending, renderer, 6 templates, `sendKylrixEmailNotification`; scheduler actions `notify.email` / `notify.telegram`.
- [ ] **P1 — Bot parity through tools.** Both bots still contain hand-written resource logic. Route commands through the same dispatcher as REST/MCP so a new capability does not require three implementations (ties into `FUNCTIONAL_MODULARITY.md`).
- [ ] **P1 — Invite/reminder email templates.** Generic templates exist; collaboration invites and reminders rely on inline content.
- [ ] **P2 — Slack integration.** No route/lib exists. Decide: build a thin adapter over the dispatcher or explicitly mark Slack out of scope.
- [ ] **P2 — Discord gateway bot** only if inbound webhooks prove insufficient.

## 7. Webhooks & Event Delivery

- [x] **Inbound payment webhooks** — BlockBee/Bachs signature verification and idempotent fulfillment.
- [x] **GitHub inbound verification** — HMAC check in `app/api/github/webhook/route.ts`.
- [ ] **P0 — Outbound webhook subscriptions.** No user-configurable event delivery exists. Add `webhook_endpoints` (url, secret, events, workspace, active), signing (HMAC + timestamp), retries with backoff, dead-letter state, and a delivery log. Events should be emitted from the middleware pipeline, not per-route.
- [ ] **P1 — GitHub productization or removal.** The webhook currently verifies and logs only; it has no repo↔goal/issue automation or subscription management. Either implement issue/PR → goal linking or remove the endpoint to reduce attack surface.
- [ ] **P2 — Link previews.** `lib/link-preview/settings.ts` exposes a toggle but no scraper/unfurl route exists. Implement a server-side unfurl with SSRF protection, or remove the toggle.

## 8. SDK & Documentation

- [x] **Docs corpus** — 20 docs files (~3.6k lines: API, MCP, CLI, integrations, WebMCP, pairing spec), 33 agent skills, curl samples under `samples/REST/*.sh`, developer settings UI + PAT/OAuth drawers.
- [x] **Zero-dependency client source** — `sdk/api/client.ts` powers internal callers.
- [ ] **P1 — Publish `@kylrix/sdk`.** The client is documented as a package but has no `package.json` and is not in `pnpm-workspace.yaml`. Add the package (or correct the docs); generate typed methods from the OpenAPI spec.
- [ ] **P2 — In-app docs.** `app/(app)/docs/**` only redirects to GitHub for five slugs. Render the OpenAPI/MCP/CLI references in-app, versioned with the app.
- [ ] **P2 — Python/JS examples** beyond shell; one canonical "create note, list goals, call a flow" walkthrough per language.
- [ ] **P2 — Delete doc duplicates** — `docs/AET-IMPLEMENTATION-SPEC{-ALT}.md` near-duplicates; `lib/mcp/tools.ts` and `lib/agentic/tools-registry.ts` are re-export shims; `lib/agentic/runtime.ts` is a thin wrapper.

## 9. Scheduler (platform surface)

- [x] **Durable jobs** — SQL leases, retries/backoff, intervals, builtin actions `agent.run`, `notify.email`, `notify.telegram`, `notify.user`, `flow.run`; `reminders.ts` schedules goal deadlines; tick driver via `app/api/internal/runtime-functions/route.ts` and `.github/workflows/scheduler-tick.yml`.
- [ ] **P1 — User-visible job history** for failures/retries (API + settings UI), not just logs.
- [ ] **P2 — Concurrency limits per workspace** to prevent one tenant from starving the tick.

## 10. Sequencing

1. **P0:** OpenAPI spec → unified error envelope → cursor pagination (unblocks SDK, MCP parity, CLI completions).
2. **P0:** Outbound webhooks with signed retries (biggest missing platform primitive).
3. **P1:** MCP parity + resources/prompts; bot commands through the dispatcher; GitHub decision; docs accuracy.
4. **P2:** Publish SDK, in-app docs, Slack, CI release pipelines.
