---
name: sync
description: Canonical offline-first local-first sync engine, RxDB / IndexedDB substrate, pending sync queues, and database reconciliation in Kylrix.
---

# Offline-First Data & Autonomic Sync Architecture

## 1. Core Sync Tenet: Local-First Single Source of Truth
- **Live Copy is SoT**: Local UI state immediately renders from the local RxDB/IndexedDB substrate.
- **Autonomic Sync Engine**: Changes are queued in a persistent local pending queue (amber state) and asynchronously dispatched to Appwrite backend (green state when confirmed).
- **RxDB / IndexedDB Substrate**: Strictly use RxDB / LocalEngine for local storage. Never store structured application data in browser \`localStorage\`.

## 2. Merge Reconciliation & Query Caching
- **Soft Merge**: When remote data arrives, reconcile with pending local modifications to avoid overwriting uncommitted edits.
- **Detail Views Must Not Auto-Save Blindly**: Edit forms hold draft state in memory or dedicated draft stores until user save/commit, preventing mid-typing remote overwrite clobbers.
- **Read-Through TablesDB Row Cache**: Server and client data layers utilize row caching with coalesced inflight queries to eliminate thundering herd requests.
- **Never call a server action on drawer/detail open**: if the list row or a LocalEngine entry exists, render from it. In dev every action invocation re-renders the page RSC, so open-path actions stall the whole drawer; see `forms` SKILL for the canonical fix.
- **Reads are cache-first and bounded**: hydrate from LocalEngine immediately, skip the network while the cache is younger than ~60s, otherwise revalidate silently and replace the cache. Never clear a good cache on a transient failure. Bound every read with `AbortSignal.timeout(...)` and surface an explicit error + Retry state instead of an endless spinner.
- **Never hydrate with a guest/null uid**: loaders must wait until auth resolves before reading. Running the list read during the guest pass paints an empty screen, flips `loading` off, and then refetches when the real user lands — the "half the time it's empty" bug. Keep the skeleton (`loading` stays true) and re-run on the real uid.
- **Never replace a non-empty local list with an empty remote page**: an empty server/action result (transient cache miss, stale server page, partial failure) must not wipe known-good local rows or overwrite their cache. Merge server rows onto local, and only accept emptiness when the local copy is also empty or the copy is verified authoritative.

## 3. Cascading-on-Demand (CoD) & Client-Side Filtering
- Prefer fetching clean baseline entity sets and applying fast client-side filtering/sorting for pinned and shared views rather than complex, brittle multi-compound database queries.

## 4. Realtime + Cache Hard-Won Rules
- Canonical realtime host is `realtime.kylrix.space` (`/room/<roomId>`). `kylrix-party.kylrix.workers.dev` is dead and must always be redirected.
- Server broadcasts go to `user-<userId>` rooms (fallback `global`) via `broadcastRealtimeEvent`; clients subscribe through `realtimeRelay` in `lib/realtime/partykit.ts`. `AuthProvider` now calls `partyRealtime.setUserId(user.$id)` as soon as auth resolves, and `setUserId` late-joins the user room for existing subscriptions. Keep one shared room dispatcher per room; never attach one relay handler per subscription or every event fans out N times.
- Await `broadcastRealtimeEvent` in mutation paths. It now awaits the relay POST with a 1.5s abort timeout; reverting to `void` lets Vercel freeze the function before the event reaches Cloudflare, producing the "sometimes realtime" bug.
- **Relay circuit breaker**: a network failure/timeout trips a 30s module-level cooldown (`relayCooldownUntil`) that short-circuits further broadcasts. Mutation paths broadcast twice (e.g. goals: `tasks` + `goals`), so a dead relay previously cost 1.5–3s per row; an 11-goal backlog flush became ~30s of hanging POSTs. Do not remove the breaker — the write itself must never wait on relay availability.
- **Coalesce flow-install pulls**: `pullAndSyncUserFlowInstalls` shares one in-flight promise and holds a 60–120s TTL per user. `ContextEngine`, `FlowsDrawer`, `/flow/[id]`, and `FlowRuntimeProvider` all mount and ask for installs; without coalescing each surface fired `listMyFlowInstallsSecure` on every mount/navigation. Never call it in a `kylrix:flows-changed` handler without the TTL.
- `LocalEngine` volatile cache entries carry timestamps; `cacheGet(maxAgeMs)` must evict stale entries and `invalidate()` must clear memory + snapshots + inflight + RxDB.
- SQLite UPSERT still enforces NOT NULL on the attempted insert row: partial note patches must include `created_at`/`user_id` in the insert payload (`noteUpsertParts`), while update payloads omit a synthesized `created_at`.
- Never push server-fetched pages back to Turso. There is no fetch-time batch push anymore: `fetchBatch`, `persistGoalsLocalCopy`, and the workspace eager pulls only warm the local copy. Hydration paths that reuse a live mutator must pass `{ pending: false }` (goals, events) so they mirror locally and call `markConfirmed` instead of re-queueing a write. The old `pushNotesBatchTurso` helper was deleted; do not resurrect a "flush everything we just read" path.

## 5. Partial-Update Survival Rules (web CRUD foundation)
- **One writer per entity**: Ideas persist exclusively through `autonomicSyncEngine` flush. `pushLiveNote` must never call Turso directly, and single-row CRUD actions must never fan back out into a batch upsert — doing so re-amplified writes on every keystroke and raced the coalesced idle flush.
- **Patch-aware upserts, not defaults**: A generic `onConflictDoUpdate({ set: payload })` built with `x || fallback` silently clobbers rows on partial patches. Every entity needs insert/update parts:
  - `noteUpsertParts`, `goalUpsertParts`, `eventUpsertParts`, `formUpsertParts` in `lib/actions/turso-ops.ts` supply NOT NULL insert columns but only patch caller-provided update columns.
  - Vault and TOTP upserts are inherently partial (pin, folder, tags): `upsertVaultItemTurso` / `upsertTotpSecretTurso` must patch only sent columns, never rewrite ciphertext/IV/metadata from `|| ''` defaults.
- **Metadata is a merge target**: vault metadata JSON is rehydrated by reading the stored row and overlaying supplied fields; pin-only or folder-only edits must not wipe usernames/URLs/issuers.
- **Secure *_Secure update wrappers must not invent defaults**: `updateEventSecure`/`updateGoalSecure` previously reset title/start/end on any partial patch. Build a `patch` from explicitly provided keys only.
- **Sidebar edits are local-first**: `NoteDetailSidebar` edit handlers call `commitEdit` → `pushLiveNote` (engine enqueue) plus optional host callback. Host shells (e.g. `NoteCard`) may omit `onUpdate`/`onDelete`; never require them for persistence, and delete must fall back to `deleteNote`.

## 6. Create Identity & Silent-Failure Rules (web CRUD foundation)
- **Draft ids are the real ids**: Live composers (`CreateEventComposer`, goal/note composers) flush a pending draft row under a client ULID before the user commits. The commit handler MUST send `$id`/`id` equal to that draft id so the conflict path updates the same row. Minting a second id in `eventApi.create` left an orphan draft event in SQLite plus a duplicate event in the grid.
- **Never return phantom rows**: `unified-object-service` used to swallow create/update/delete errors and return a fake `$id` row, which defeated the typed `create*`/`update*` fallbacks in `lib/kylrixflow.ts`, `FormsService`, and workflow handlers (UI reported success while nothing persisted). Always `console.error` + rethrow; callers already own the fallback/error-toast chain.
- **RxDB DB8 poisons the entire substrate silently**: dev hot-reload re-executes `RxDBManager.ts` (resets `dbPromise`) while the `rxdb` core registry still holds the pre-reload `kylrix_nexus_db_v3` instance → `createRxDatabase` throws DB8 → the rejected `dbPromise` is cached forever and every `LocalEngine.cacheGet/cacheSet` silently returns null (offline reads dead, pages refetch every navigation). The error even links `rx-database.html#ignoreduplicate`. Fix: `ignoreDuplicate: true` on both `createRxDatabase` calls in `lib/webrtc/RxDBManager.ts` plus a `dbPromise.catch(() => { dbPromise = null; })` self-heal so a failed creation retries instead of failing forever. Verify via `GET /api/dev/logs` — the buffer floods with `[Nexus] RxDB Persist failed ... DB8` within seconds.
- **RxDB DB9 mirror trap**: this RxDB version throws DB9 when `ignoreDuplicate: true` is passed while dev mode is OFF — and dev mode is only on if the dev-mode plugin is added (this project never adds it; `overwritable.isDevMode()` defaults to false). So `ignoreDuplicate: true` unconditionally breaks EVERY first creation (prod included), not just hot-reload duplicates. `RxDBManager.ts` therefore gates the flag behind `IS_DEV` and sets `overwritable.isDevMode = () => true` client-side in dev (imported from the `rxdb` root). Do NOT add the full dev-mode plugin — its deep-freeze would break the many places that mutate cached rows.
- **Alias mirroring in the generic table adapter**: `projectId` and `workspaceId` are aliases, but `events`/`forms` only have `workspace_id`. `TursoDatabaseAdapter` now mirrors the alias on insert/update and auto-stamps `is_workspace = true` when a non-null workspace link is written; `undefined` values are skipped so they never become NULL inserts.
- **Alias mirroring in the generic table adapter**: `projectId` and `workspaceId` are aliases, but `events`/`forms` only have `workspace_id`. `TursoDatabaseAdapter` now mirrors the alias on insert/update and auto-stamps `is_workspace = true` when a non-null workspace link is written; `undefined` values are skipped so they never become NULL inserts.

## 7. Live Schema Alignment (Drizzle ⇄ Turso) — v0.45 pitfalls
- **Broken select = empty feature**: Drizzle `select()` emits every declared column. If `lib/db/schema.ts` declares a column that the live SQLite table lacks (`goals.is_trashed`, `comments.reply_to_id`, `web3_transactions.from`), every query on that table throws `no such column` and the whole page silently returns empty. Align the Drizzle block to the live `PRAGMA table_info` output, not the other way around.
- **Live-but-undeclared is also a bug**: columns that exist live but are missing from Drizzle (`events.is_all_day`, `events.metadata`, `forms.is_closed/is_published/fields/metadata`, `ideas.metadata/dek/...`) are silently dropped on create/update and never returned. Add them to the table block; the generic adapter and `upsert*Turso` spreads will persist them with no further wiring.
- **Property alias pattern**: keep the app-facing property name and map the physical name (`from: text('from_addr')`, `to: text('to_addr')`) so callers do not change.
- **Remove never-written phantom columns**: `goals` has no soft-delete column (hard delete), `comments` has no `reply_to_id`/`is_deleted` live. Do not keep them "for later" — they break `select()` today.
- **Adapter partial-update normalizers**: `TursoDatabaseAdapter.updateRow` must only apply normalized vault/TOTP fields that the caller actually sent. Unconditional `Object.assign(updateData, normalizeVaultItemData(data))` reset title, ciphertext, workspace and trash flags on every rename/pin.

### Missing Live Tables

Thirteen Drizzle-declared tables were absent from live Turso (passkey, threads, thread_messages, calendars, call_signals, contexts, knowledge_graph, patterns, agent_byok_keys, user_convenience_sessions, security_logs, extensions, activity_log), silently breaking passkey auth, BYOK, and thread/comment surfaces. Canonical DDL lives in the "Late additive tables" section of `turso-schema.sql`; apply it with `CREATE TABLE IF NOT EXISTS` statements through an additive script against Turso (never print env secret values). After applying, verify with `PRAGMA table_info(<table>)` per drifted table.

## 8. Vercel/Turso Free-Tier Amplification Guards (v0.46)

The web client once turned a single note edit into hundreds of server actions and DB reads. These are now invariants — never reintroduce them:

- **Never retry from inside a React state updater.** `WorkspaceContext` used to `setTimeout(refreshWorkspaces, 3000)` inside `setWorkspaces(prev => …)` when the non-personal list looked empty; under StrictMode this self-perpetuated. Preserve `prev` state only; no timers in reducers/updaters.
- **No per-keystroke flush.** `sync-engine` constants: typing debounce `600ms`, discrete debounce `250ms`, hard ceiling `4_000ms` (immediate safety write at most once per 4s), retry base `500ms`, retry max `10_000ms`. A burst of typing still collapses into one write, but a single edit must feel instant — the earlier 1200/700ms + 15s ceiling made saves feel broken. `markPending` must never map `opts.discrete` to an immediate flush; only `force`/`flushImmediately()` is immediate.
- **Bounded retries.** After `MAX_SYNC_ATTEMPTS` (12) failures an item is dropped from the queue (local draft remains; next edit re-queues). `runCycle` must not reschedule failed items forever.
- **Never touch the Turso client from the browser.** `lib/db` (`@libsql/client`) has no auth token in the client bundle, so any `db.select/insert/update` reached from a client component hangs for minutes before failing. `tryOwnerDirectUpdate{Project,Form,Event}` in `lib/data` were exactly this and were removed; browser writes must go through a `'use server'` action (`client-ops` → `secure-ops` → `upsert*Turso`). Services that also run on the server (`lib/services/forms.ts`, `users.ts`, `chat.ts`) must keep a `typeof window !== 'undefined'` branch that calls the secure action instead of `db`.
- **Awaitable cycles.** `runCycle()` called while a cycle is in-flight records `flushQueuedDuringSync` and resolves to the running cycle instead of returning a no-op. `isSyncing` is set before session resolution so concurrent callers cannot start parallel cycles. Share publishing depends on this to flush queued content before its toggle write.
- **Stuck-queue watchdog.** While items are pending, a 5s self-rearming timer force-flushes if no debounce is armed. It is skipped whenever `failedSyncAttempts` is non-empty, so it can never defeat backoff, and it disarms when the queue empties. `online`, `pagehide`, and `visibilitychange -> hidden` also trigger an immediate flush so background-tab timer throttling cannot strand edits.
- **Cached identity.** `runCycle`/`requestObjectFreshness` share `resolveActiveUserId()` with a 60s cache (invalidated on `kylrix:auth:login`/`logout`). Never call `authClient.getSession()` inside every flush.
- **Idempotent workspace attach.** `addObjectToProjectSecure` SELECTs `(workspace_id, entity_kind, entity_id)` first and returns the existing join row; `attachEntityToActiveWorkspace` additionally dedupes per browser session. Never mint a fresh `ulid()` join row on every autosave.
- **Bounded reads + shared fetches.** All list queries carry a `LIMIT` (`LIST_SAFETY_LIMIT=500` in `turso-ops.ts`; 1–2k in `workspace-payloads.ts`). `resolveAllUserIds` has a 5-minute module cache. `useProjectObjects` and `useSharedWorkspaceEntities` share one in-flight/TTL remote call per `(workspace, kind)`.
- **Coalesce workspace refreshes.** The realtime `projects/project_objects/Collaborators` subscription debounces `refreshWorkspaces` by 800ms.
- **Soft pulls use the server cache.** `NotesContext` polls every 60s with `fetchBatch(true, false)`; only mount/user change forces `fresh: true` DB reads.
- **Indexes required**: `workspace_objects(workspace_id, entity_kind)` (`idx_wo_workspace_kind`) plus the existing per-user/workspace indexes.
- **No second writers on notes**: the experimental `CollaborationService` RxDB replication (`lib/services/collaboration.ts`) was deleted (v0.47). It fed `replicateRxCollection` plain rows without `_rev`/checkpoint metadata — RxDB internals crashed reading `.hash` of undefined and retried every 5s — and it raced `autonomicSyncEngine` as a second writer. If live multi-client note sync is ever rebuilt, it must go through the sync engine, not a parallel RxDB replication.

## 9. Client-side automation rules engine (shipped 2026-12-06)

- `lib/rules/engine.ts` persists rules (plain config, no secrets) in LocalEngine under `automation_rules_${uid}` — safe to `cacheSet`. Evaluation reads ONLY local caches (`f_goals_list_${uid}` → `f_goals_list` → `f_tasks_list`, `f_vault_creds`) on a 60s interval started by `RulesEngineHost` (mounted in `app/(app)/layout.tsx` per signed-in user).
- Dedupe via `lastFiredKey`: `goal_due_soon` keys are `${goalId}:${yyyy-mm-dd}` (once/day), `goal_overdue` keys are `${goalId}` and re-arm when no goal matches anymore, `vault_idle` keys are `${credId}` (once). The `notify` action reuses `pushLocalSystemNotification` (0 DB, passive pill via `kylrix:local-notifications`); `create_note` follows the offline-engine pattern (optimistic `cacheSet` of `note_${id}` + `f_notes_list_${uid}` prepend + `autonomicSyncEngine.markPending`).

## 10. Shared-route reads must not re-fetch what SSR already returned (2026-12)

Shared pages (`/idea/[id]`, `/form/[id]`, `/goal/[id]`, `/vault/<id>`) are server-rendered with `initialData`. The old `syncSharedRoute` ignored it and always ran a server action (+200ms retry) even when the server had just read the same row, so a page that should paint instantly sat on the network.

- **Server snapshot is authoritative**: `SharedOfflineSubstrate.syncSharedRoute` returns immediately when `options.initialData` exists and is not trashed, saving it to `shared_resource:<kind>:<id>` and calling `onLocalHit`. Remote revalidation only runs when `initialData` is absent (or callers pass `initialData: null` for an explicit force-refresh). Do not reintroduce an unconditional `fetchRemote` here.
- **Public client reads do not mint a JWT first.** `getSharedNoteData`, `getSharedGoalData`, `getPublicFormData` in `lib/actions/client-ops.ts` call the `*Secure` action directly; `getActor()` reads the request headers/cookies server-side. Wrapping them in `getJwt()` added a browser roundtrip per shared view for nothing.
- **One row read per shared note.** `getSharedNoteDataSecure` reads the row once (public/owner check) and shapes it; permission fallback only re-reads when the first read was not publicly readable.
- **Session lookups are request-cached.** `getActor` (React `cache`) is the single source of the acting user. `directActionCallerId` in `turso-ops.ts` reuses it instead of calling `auth.api.getSession` a second time per action.
- **Form submit is one action, server-validated.** `FormsService.submitForm` (browser) must NOT pre-read the form from cache (the old cache-key mismatch is what produced "form not found"). `submitPublicFormDataSecure` validates liveness + resolves the owner in a single `forms` read, inserts the submission, and dispatches the owner email via `after()` so the button resolves on the insert. Never await email/JWT minting inside the submit path.
- **Ghost telemetry must never hold a submission.** `resolveGhostFields` (`lib/forms/ghost-fields.ts`) resolves all enabled fields in parallel with a 2.5s per-field cap and a 10-minute per-user value cache; timed-out fields are simply omitted. The GitHub-backed contributor lookups in `lib/actions/contributor-ops.ts` also carry `AbortSignal.timeout(4_000)` — without them a slow/rate-limited GitHub API stalled form submits for tens of seconds.
- **Dev-only `.apply` drift**: after an HMR rebuild, long-lived tabs keep old server-action ids and the server resolves them to `undefined` (`Cannot read properties of undefined (reading 'apply')` in `executeActionAndPrepareForRender`), breaking *every* action call on the page (Setup, Users, Projects, form submit). The form submit handler now detects that signature, tells the user the draft is being restored, and reloads (draft is already mirrored to `form_draft_<id>` in LocalEngine). A hard reload of any other stale tab has the same effect; do not chase this as a per-feature bug.
- **Region alignment**: Turso is `aws-eu-west-1`, so `app/layout.tsx` and the API route handlers export `preferredRegion = 'lhr1'`. Keep this when adding data-heavy routes; `iad1` functions paid a transatlantic roundtrip per query.

## Appwrite-era table IDs that still surface at runtime

- `lib/data/config.ts` still exposes Appwrite collection IDs (`PASSWORD_MANAGER.IDENTITIES = 'identities'`). Any such ID must exist in `TABLE_MAP` (`lib/db/repository.ts`) **and** as a live Turso table, or `createRowSecure` throws `Table not mapped: "<id>"` (500) while reads quietly fall back to local.
- `identities` (E2E identity blobs: `user_id`, `identity_type`, `label`, `public_key`, `passkey_blob`) is now mapped and live. `solve` = add Drizzle block → `TABLE_MAP` alias → `turso-schema.sql` DDL → apply additively to Turso with `CREATE TABLE IF NOT EXISTS`.

## 11. Queue ack revisions must be byte-identical (infinite upsert storm)

`markPending(key, revision, payload)` stores `String(revision)`, and `ack(key, flushedRevision)` refuses to clear the item unless the strings match exactly (that guard exists so a flush never drops a newer edit queued mid-flight). The goal flush path derived its ack revision from the live payload (`goalRevisionOf(payload)`), but live goals carry `updatedAt` as a `Date`; `String(date)` ("Wed Dec 08 2026 ...") never equals the queued ISO revision. Every flush succeeded server-side yet never acked, so `runCycle`/watchdog re-upserted the same rows forever — the "I didn't touch my goals but everything is being upserted every second" storm.

- `goalRevisionOf` MUST normalize `Date`/epoch values with `toISOString()`; opaque non-date revision strings pass through verbatim.
- Never derive an ack revision from a payload field that is also stored as an object; always mirror the exact value handed to `markPending`.
- The other flush paths (`note`, `cred`, `totp`, `form`, `event`) ack with `queuedRevision` and are not affected — keep it that way.
- `pushLiveGoal(..., { pending: false })` means the payload came from a remote refresh/confirm, not a user edit: it may mirror locally and `markConfirmed`, but must NOT call `upsertGoalTurso` again.

## 12. Never wrap Turso batch upserts in an interactive transaction (2026-12)

Turso is reached over `libsql://` HTTPS with a single shared client (`lib/db/index.ts`). Interactive transactions (`db.transaction`) are not durable across that transport: when one row violates a constraint (e.g. `goals.workspace_id` → `workspaces(id)` FK for a stale workspace id in the dirty batch), the server auto-rolls back, the driver's follow-up `ROLLBACK` errors with `SQLITE_UNKNOWN: cannot rollback - no transaction is active`, and the shared client is left wedged. Every later authenticated query on that dev process then fails — including Better Auth `select ... from "session"` — which surfaced as `Unauthorized` at `enforceDirectActionScope` and a retry storm that stalled unrelated writes (form submits sat for minutes).

- `upsertGoalsBatchTurso` and `upsertNotesBatchTurso` now upsert **row-by-row** (single-statement `insert … onConflictDoUpdate`) with a per-row `try/catch`; failures are collected and logged as `row failures`, and realtime broadcasts run only after the loop. One bad row can no longer poison the connection or block its batch siblings.
- Do not reintroduce `db.transaction` for autosave batches. If true atomicity is ever needed, validate FKs up front in the same statement set instead.
- Batch upserts carry a hard `MAX_BULK_UPSERT_ROWS = 25` cap and return `{ success: false }` above it. They exist for explicit multi-row edits only; a caller handing over a page of unchanged rows is a runaway sync loop, not a feature.
- Symptom signature to watch for in dev logs: `upsert*BatchTurso failed` followed by `cannot rollback - no transaction is active` and repeated `[Better Auth]: INTERNAL_SERVER_ERROR ... "session"` — that combination means a poisoned client, not an auth bug.

## 13. Client components must never statically import the action barrels (2026-12)

`lib/actions/client-ops.ts` statically imports ~60 functions from the `lib/actions/secure-ops` barrel. Any client module that imports it (even a single helper) makes Turbopack resolve and register the entire app-wide server-action graph for that route — in dev this showed up as a Responses tab that spun for ten minutes; the same class of bloat had already been removed from the public form page.

- The forms graph is now clean: `SubmissionViewer`/`ResponseDetailDrawer` lazily import `convertResponseToGoalSecure` from `@/lib/actions/secure-ops/projects`, `FormsService` calls the `*Secure` actions from the small modules directly, and `lib/email-notifications.ts` lazily imports `dispatchEmailSecure` from `secure-ops/misc` instead of the barrel.
- `lib/services/forms.ts` no longer imports `@/lib/db`, drizzle, or `email-notifications` at module scope (they are dynamic imports inside the server-only branches), so shared services can be imported by client components without dragging the libSQL stack into the browser graph.
- Rule of thumb: client/shared modules may import `'use server'` functions only from narrow leaf modules (`secure-ops/projects`, `secure-ops/misc`) and only via `await import(...)`; never from `secure-ops.ts` or `client-ops.ts`.
- `listFormSubmissionsSecure` now orders newest-first and caps at 1000 rows so a runaway auto-submit loop cannot turn the Responses tab into an unbounded payload.
