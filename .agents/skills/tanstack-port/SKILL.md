# TanStack Start Port (`tanstack/`)

The public product also ships as a TanStack Start app under `tanstack/`. It is a
1:1 parity port of the Next.js surfaces, wired straight to Better Auth + Turso
(no Appwrite, no shims). This skill records the quirks that cost real time.

## Route tree is generated, never hand-edited

`apps/web/src/routeTree.gen.ts` is output. After adding/removing any file under
`routes/`, regenerate without running a build:

```bash
cd tanstack/apps/web && node --input-type=module -e "
const mod = await import('file:///home/nathfavour/code/kylrix/kylrix/tanstack/node_modules/.pnpm/@tanstack+router-generator@1.169.1_supports-color@10.2.2/node_modules/@tanstack/router-generator/dist/esm/index.js');
const { Generator, getConfig } = mod;
const config = getConfig({ target: 'react' }, process.cwd());
await new Generator({ config, root: process.cwd() }).run();
"
```

Then verify with `grep -n "<route>" src/routeTree.gen.ts`.

## File-name conventions

- `/api/v1/mcp` → `routes/api/v1/mcp.ts`; `/api/v1/mcp/messages` →
  `routes/api/v1/mcp/messages.ts`. Server handlers live in
  `Route.server.handlers.{GET,POST,OPTIONS,DELETE}`.
- Dot paths use brackets: `.well-known/jwks.json` → `routes/[.]well-known/jwks[.]json.ts`.
- A dollar file is a splat: `routes/api/v1/$.ts` serves everything under
  `/api/v1/*` that has no more specific static route. Static routes always win,
  so aliases like `/api/v1/oauth/token` do not collide with the `$` splat.

## Better Auth aliases

Public docs advertise `/api/v1/oauth/token` and `/api/v1/oauth/userinfo`, but
Better Auth actually serves `/api/auth/oauth2/*`. Keep thin aliases that
rewrite `url.pathname` and call `auth.handler(new Request(url, {...}))`. Read
the body with `await request.text()` and pass it as a string — passing the raw
stream needs `duplex: 'half'` on Node and is not portable to Workers types.

The `.well-known/oauth-authorization-server` metadata comes from
`oauthProviderAuthServerMetadata(auth)` exactly like Next; do not hand-roll it.

## AgentID sign-in

- Provider comes from `@agentmail/agentid-better-auth` wired through
  `genericOAuth` in `server/auth.ts`, gated on both `AGENTID_CLIENT_ID` and
  `AGENTID_CLIENT_SECRET`. The in-app button calls
  `authClient.signIn.social({ provider: 'agentid' })`; `GET /agentid` supports
  shareable links with `?login_hint=` by calling
  `auth.api.signInSocial({ returnHeaders: true })` server-side and forwarding
  every `Set-Cookie` onto the 302. `getAuthMethods()` reports `agentid` so the
  button self-hides when unconfigured. `AuthForm` should not optional-chain
  `response.url` — the inferred type is non-null and lint rejects `?.`.

## MCP endpoint

- `/api/v1/mcp` GET = discovery JSON, POST = JSON-RPC via `handleMcp(request, auth)`.
- Auth order: PAT (`verifyBearer`) → OAuth (`verifyOAuthAccessToken`), then
  filter scopes against `PAT_SCOPES`.
- On 401 return `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource"`.
- `/mcp` is a short alias of the same handlers. Shared logic lives in
  `server/mcp-endpoint.ts`; routes stay one-liners.
- Legacy SSE (`/api/v1/mcp/messages`) returns 410 — never resurrect it.

## Agent discovery manifests

`/.well-known/agent.json` and `/.well-known/ai-plugin.json` are public
manifests consumed by agent registries. Shared content lives in
`server/agent-manifest.ts`; derive the origin from forwarded headers, not a
hardcoded domain.

## Discord bridge

- Signature verification is Ed25519 over `timestamp + rawBody` via Web Crypto;
  accept the bot bearer (`Authorization: Bearer <DISCORD_BOT_TOKEN>`) only as a
  literal, constant-time match for registration/sync calls.
- Link storage is the dedicated `discord_connections` table (`id` = Discord
  caller id) with lazy idempotent DDL (`CREATE TABLE IF NOT EXISTS`) plus an
  in-memory cache. Legacy `oauth_consent` rows (`client_id='discord_account'`)
  are read-only fallback. Never write `oauth_consent`: `oauth_client` FKs make
  arbitrary inserts fail.
- Unlinked callers act in a sandbox `{ userId: callerId }`; never persist an
  active workspace for them (the cache would make them look linked).
- Ephemerality is enforced server-side: always OR flag `64` onto responses and
  convert type 7 (UPDATE_MESSAGE) to type 4 unless the source message was
  already ephemeral.
- Goal statuses: TanStack uses `todo | in_progress | done | blocked`; accept
  legacy `completed` as input, always write `done`.
- Outbound webhooks must pass the SSRF guard (`discord.com`/`discordapp.com`
  hosts only, exact `/api/webhooks/<snowflake>/<token>` path, https:443).

## Cloudflare Vectorize (semantic search)

`server/vectorize.ts` is REST-only — no Workers bindings needed, so Node dev
works too. Vector ids are namespaced `${userId}:${id}` and queries always pass
`{ userId: { $eq } }` as the metadata filter; filter returned matches by id
prefix as a second guard.

## Form submissions

The Next `/api/forms/[id]/submissions` GET existed because Next server actions
were flaky. TanStack server functions are reliable, so the Responses tab uses
`listFormResponses` directly; do not add the API route.

## Agent keys, AET enclaves, and provisioning

- `server/pats.ts` owns every token grammar. Categories map to prefixes:
  `user_pat`→`kyl_pat_`, `agent_provisioning_key`→`kyl_apk_`,
  `agentic_pat`→`kyl_apat_`, `workspace_pat`→`kyl_wpat_`, `punch_token`→
  `kyl_punch_`, `agent_enclave_token`→`kyl_aet_`. Never add a bare-prefix
  branch for a new category — extend `CATEGORY_PREFIX` so `parseToken`,
  `verifyBearer` cache entries, and `TokenView.category` stay in sync.
- AET grammar lives in `server/zero-knowledge.ts`: bearer =
  `kyl_aet_<8hex>_<32 base64url>`, full key appends `.etk_<64hex>`.
  `toBearerCredential` strips the unlock half before hashing; anything with a
  stray `.` is rejected (legacy `kyl_apk_x.etk_…` must not authenticate).
  `verifyBearer` returns `category`/`agentId`; OAuth actors leave them unset.
- Envelopes are stored at `apikey.metadata.aet`, size-capped
  (`AET_MAX_ENVELOPE_CHARS`), shape-validated by `validateAetEnvelope` before
  insert. `GET /api/v1/token/enclave` serves `{envelope, scopes, expiresAt}`
  with `Cache-Control: no-store`, and only to the authenticating
  `agent_enclave_token`. REST `POST /pats` must reject `keyCategory:
  'agent_enclave_token'` and any `aetEnvelope` — AETs are minted client-side
  (MEK never leaves the browser).
- Provisioning lives in `server/agent-keys.ts`. `POST /agents/keys` mints an
  `agent_provisioning_key` force-scoped to `agents:provision`; agents
  themselves may not mint keys. `POST /agents/provision` (and
  `POST /agents/:id/identity`) creates/updates the `agents` row, an
  `is_agentic` workspace, and a profile row keyed by `agent_<id>`, then mints
  an `agentic_pat`. Identity sealing is one-way: repeat calls return 409
  unless `forceReset`. Provisioning tokens are allowed by any of
  `agents:provision`, `agents:write`, or `pats:write`.
- TanStack's `agents` table matches the live SQLite shape; because installs
  predating it exist, `ensureAgentsSchema` runs memoized
  `CREATE TABLE IF NOT EXISTS` before the first read/write. Profiles upsert is
  best-effort (it is cosmetic and must never fail provisioning).

## Flow installs, bindings, and plugins

- Tables: `flow_installs`, `flow_bindings`, `flow_runs` (Drizzle declarations
  in `schema.ts`; DDL already in `turso-schema.sql`). Installs are keyed by
  `(installer_id, scope_key)`; bindings by `(user_id, flow_id, scope_type,
  scope_key)` with default `enabled = 1`.
- `server/flow-installs.ts` builds deterministic scope keys
  (`user` / `all` / `kind:<k>` / `object:<kind>:<id>`) and refuses private
  flows to non-owners. Installs are idempotent; `installCount` is bumped with
  `COALESCE(install_count, 0) + 1`, never read-modify-write.
- `server/flow-bindings.ts` holds scope helpers (`objectScopeKey`,
  `workspaceScopeKey`), the precedence resolver (object > workspace > user,
  most specific row decides `enabled`, surfaces/config fall back), and the
  upsert. Upsert must not rewrite `surfaces`/`config` when the caller omitted
  them — only explicit values override.
- REST: `GET /flows/installations`, `POST|DELETE /flows/:id/installations`
  (POST accepts `flows:install` OR `flows:write`), and
  `GET|PUT|PATCH|DELETE /flows/:id/bindings`. Place these checks **before**
  the generic `/flows/:id` GET/PATCH/DELETE handlers or they get swallowed as
  flow ids.
- Web UI: `server/flows.ts` exposes `getFlowActivation`, `installFlow`,
  `uninstallFlow`, `updateFlowActivation` (user-scope binding) and
  `runFlowNow` (surface `web`, manual trigger). The flow detail page renders an
  Activation card (install/pause, web/mcp/api toggles, Run now); the list page
  shows an Installed chip via `listInstalledFlowIds`. These server functions
  resolve ids through `loadFlowRow` (owner-only) and always operate on the
  physical `workflows.id`, never the public `workflowId`.
- Per-object toggles: `getObjectFlows({kind,id,workspaceId})` returns installed
  flows with the resolved state for that object (object > workspace > user
  chain) and `setObjectFlowEnabled` upserts an `object` binding at
  `objectScopeKey(kind,id)`. Do not owner-filter the read — installed shared
  flows owned by others must appear. Toggling on writes an explicit
  `enabled:true` row instead of deleting it. The UI is
  `components/flows/ObjectFlowMenu.tsx` (self-hides when nothing is installed,
  optimistic toggle with rollback); it is mounted on the goal and event detail
  headers.
- Discover: `listSharedFlows` lists public flows owned by others (install
  count desc); `installSharedFlow` / `uninstallSharedFlow` go straight through
  `FlowInstallService` (no owner check, public-only guard lives there). The
  flows page renders a Discover grid where installed rows toggle their state.
- MCP: `list_flow_plugins`, `install_flow`, `uninstall_flow`,
  `set_flow_binding` (all `flows:read`/`flows:write`).

## Flow execution runtime

- `server/flow-runtime.ts` is the server twin of the web runtime. A run is
  allowed only when the flow is installed by the caller AND the binding chain
  (object > workspace > user) resolves enabled AND the resolved surfaces
  include the caller's surface (`api` or `mcp`). Manual runs bypass trigger
  matching; event dispatch (`dispatchServerFlowEvent`) requires a matching
  trigger.
- Manifest resolution order: `workflows.metadata.manifest`, then a manifest
  object in `metadata`, then the `steps`/`triggers` JSON columns. Plain
  `{name, description}` steps (the UI editor shape) have no `actionId` and are
  inert — only `actionId`/`flowId` steps execute.
- Conditions and `{{object.title}}` interpolation are the same fail-closed
  grammar as Next (`server/flow-runtime.ts`); unsupported actions mark the run
  `skipped` rather than failing it, and `continueOnError` decides whether an
  action error breaks the chain. Nested `flow.run`/`step.flowId` targets are
  capped at depth 3.
- Server-supported actions: `inbox.send`/`inbox.notify` (find-or-create direct
  conversation + chat message), `notify.user` (notification row + best-effort
  Telegram), `data.latest_digest`, idea/goal create+update, form create, event
  create, and no-op `workspace.notify`/`ui.*`. Vault actions have no server
  path because secrets are encrypted client-side; they show up as skipped.
- Every attempt is logged to `flow_runs` with trigger, surface, status,
  entity, error and duration (logging is best-effort and never breaks the run).
- Surfaces: `POST /flows/:id/run` (flows:write, returns
  `{success,flowId}` or `{success:false,error}`) and MCP `run_flow` /
  `list_flow_runs`. These live before the generic `/flows/:id` handler too.
- Write events: `api-v1.ts` exports take an optional trailing
  `surface: 'api' | 'mcp' = 'api'`; `emitFlowWrite(...)` fires
  `dispatchServerFlowEvent` (fire-and-forget) for idea→`note.created|updated|
  deleted`, goal, event and form writes. MCP handlers must pass `'mcp'` so
  flows restricted to the mcp surface still fire; REST defaults to `'api'`.
  Never make the emit awaitable or throwing — CRUD must not fail on flows.
- Web surface: unlike Next (client runtime in `sync-engine`), TanStack has **no
  client flow runtime**, so web server functions (`ideas.ts`, `goals.ts`,
  `events.ts`, `forms.ts`) call `emitFlowEvent('web', ...)`. If a client
  runtime is ever added, remove the server-side web emits in the same change —
  keeping both double-runs flows.

## Scheduler (scheduled notifications and flow runs)

- Table `scheduled_jobs` mirrors the Next shape exactly (epoch-ms `next_run_at`,
  `lease_until`, attempts/max attempts). The Drizzle block lives in
  `schema.ts`; the DDL is already in `turso-schema.sql`.
- `server/scheduler.ts` owns `createScheduledJob`, `listScheduledJobs`,
  `cancelScheduledJob`, `rescheduleJob`, `getScheduledJob` and
  `runDueScheduledJobs`. Built-in tool ids in TanStack are only
  `notify.user`, `notify.telegram`, and `flow.run` — there is no AI runner or
  tool registry in this app, so `agent.run`/registry tools must be rejected as
  unknown rather than silently stored.
- Tick contract: `POST /api/internal/runtime-functions` with
  `{job:"run_scheduled_jobs", payload:{batchSize}}`, guarded by
  `x-kylrix-jobs-secret` matching `KYLRIX_INTERNAL_JOBS_SECRET` (constant-time,
  min 32 chars, 503 when unset). The Next cron drivers can be retargeted with
  `KYLRIX_APP_URL`; the route must never be public.
- Lease rules: select due pending ids, then a conditional update to `running`
  (attempts+1, lease 120s) with `.returning()` so concurrent ticks cannot run
  the same job twice. Stop between jobs on the time budget and release
  unprocessed leased rows back to `pending`. Success: one-shot → `succeeded`;
  repeating → `pending` with `next_run_at` advanced by the interval (min 60s)
  and attempts reset. Failure: exponential backoff (1m→1h) until
  `max_attempts`, then `failed`. Terminal rows older than 30 days are purged
  best-effort.
- MCP: `schedule_job`, `list_scheduled_jobs`, `cancel_scheduled_job`,
  `reschedule_scheduled_job`, all gated by the literal `tools:execute` scope
  (ToolDef carries an optional `scope` override because that scope is not
  expressible as `resource:read/write`).
- `flow.run` jobs call `runServerFlow(..., surface:'api', trigger:'schedule')`,
  so the flow must be installed, enabled, and allowed on the `api` surface.
- Visibility: `server/scheduled-jobs.ts` wraps `listScheduledJobs` into
  `listMyScheduledJobs` (pending/running only, soonest first, title from
  `params.title` with per-tool fallback labels) and `cancelMyScheduledJob`.
  The Settings page loads it in the main loader and renders a "Scheduled
  reminders" card with cancel buttons; re-run `router.invalidate()` after
  cancelling.
- Goal deadlines auto-schedule through `server/reminders.ts`
  (`syncGoalReminder`), called from both web server functions and
  `api-v1` goal create/update/delete. Future due dates get one `notify.user`
  job at `dueDate - 10m`; done/trashed/overdue goals cancel it. The job id,
  due ms, title and run-at live in `goals.metadata`
  (`reminderJobId`/`reminderDueMs`/`reminderTitle`/`reminderRunAt`), and
  unchanged deadline+title is a no-op so autosaves never churn jobs.
- Event start times get the same treatment via `syncEventReminder` (metadata
  keys identical, cta `/event/<id>`). Cancel when deleted/trashed, status is
  done/completed/cancelled, or `startTime` has already passed.
- Opt-out is `metadata.scheduled === false` (honored by both sync functions;
  the flag survives the reminder-key cleanup). `setGoalReminderEnabled` /
  `setEventReminderEnabled` cancel the tracked job, then either strip the
  tracking keys (on) or persist the opt-out (off). Goal/event detail pages
  expose a bell toggle wired to those server functions, and `Goal` /
  `EventItem` carry `reminderEnabled` (true unless explicitly opted out).
  Local offline builders must include `reminderEnabled: true`.

## Schema

Every new table must be added in three places: Drizzle in
`apps/web/src/server/db/schema.ts`, DDL in `tanstack/turso-schema.sql`, and —
for tables read before a migration is guaranteed — a lazy idempotent
`db.run(sql\`CREATE TABLE IF NOT EXISTS ...\`)` guarded by a module-level memo.
