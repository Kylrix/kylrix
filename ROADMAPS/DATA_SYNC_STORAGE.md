# Data, Sync, Storage & Realtime

> Scope: Turso/libSQL + Drizzle, schema/migrations, LocalEngine/offline, sync/conflicts, realtime, workspace isolation, search, storage, export/backup.
> Status: `[x]` shipped · `[ ]` open (partial work called out). `P0` release/security blocking.

## 1. Turso + Drizzle relational layer

- [x] **Canonical schema exists** — `turso-schema.sql` (1,423 lines, 89 tables, 115 indexes: 105 regular + 10 unique) and `lib/db/schema.ts` (89 `sqliteTable` definitions, 40 declared indexes). `drizzle.config.ts` targets Turso/libSQL.
- [x] **Adapter/repository** — `lib/db/repository.ts` exposes `listRows/getRow/createRow/updateRow/deleteRow/incrementRowColumn` over Drizzle, with table aliases (`notes → ideas`, `tasks → goals`, `project_objects → workspaceObjects`).
- [x] **Provider switch** — `lib/data/index.ts` selects the data provider; Appwrite runtime is gone.
- [ ] **P0 — Reconcile schema drift.** `form_responses` exists in `turso-schema.sql` but not in `lib/db/schema.ts`. Add a CI check that every SQL table has a Drizzle definition and vice versa (name + columns).
- [ ] **P1 — Real migration tooling.** There is no `./drizzle` migration directory, no migration/version table, and no `ALTER TABLE` history; changes are appended manually. Adopt `drizzle-kit generate` with checked-in SQL, a `__schema_version` table, and a startup/CLI preflight that refuses to run on mismatch. The old `scripts/reconcile-and-migrate.mjs` (Appwrite → Turso one-off) has been deleted; it was never migrations.
- [ ] **P1 — Correct stale docs.** `AGENTS.md` still mandates the Appwrite `passwordManagerDb` database while runtime is Turso; `lib/db/index.ts` hardcodes a fallback libSQL URL. Update the invariants and make the URL explicit.
- [ ] **P1 — Query shape.** Default `limit 100`; `total` is `rows.length`, not a count. `listNotesTurso` pulls up to `LIST_SAFETY_LIMIT = 500` and filters client-side. Add keyset pagination + real counts (`DEVELOPER_PLATFORM.md` P0) and stop full-collection fetches.
- [ ] **P2 — Remove N+1 patterns.** `listSharedWorkspaceEntities` loops entity kinds (one query each); `pushNotesDeltaSecure` awaits upserts per row. Batch with `IN (...)` and a single multi-row upsert.
- [ ] **P3 — Postgres option.** Drizzle usage is SQLite-only; “storage agnosticism” is not real until a dialect abstraction exists. Keep as a vision item, not a near-term task.

## 2. Local-first engine & sync

- [x] **LocalEngine substrate** — `lib/services/LocalEngine.ts` over RxDB/Dexie (`kylrix_nexus_db_v3`), memory mirror, idle persistence, localStorage migration, TTL snapshots (`lib/local-first/snapshot.ts`).
- [x] **Outbox + retry** — `autonomicSyncEngine` persists the queue in RxDB, debounces writes, exponential backoff, `MAX_SYNC_ATTEMPTS = 12`, cancels pending work on tombstone.
- [x] **Tombstones** — `f_deleted_ids_<userId>` + RxDB copy, per-account scoping, `markDeleted/unmarkDeleted/isDeleted`, prevents resurrection on refresh.
- [x] **Notes pull replication** — `replicateRxCollection` for notes, wired in `AuthContext`.
- [ ] **P1 — Pull is notes-only and full-refetch.** Other entities use a 30s on-demand freshness request; notes pull calls `listNotesTurso` rather than a delta. Add a `updated_after` delta endpoint per entity with tombstones included.
- [ ] **P1 — Conflict semantics are LWW and undocumented.** `mergeServerPageWithLocalCopy` = pending wins, else newer `updatedAt`; `pushNotesDeltaSecure` returns no conflicts and drops `crdt`. Decide and document: field-level merge, server-authoritative, or CRDT — one, not all three.
- [ ] **P2 — CRDT is decorative today.** `updateNoteCRDT`/`insertCRDT` exist but no write path calls them; the `crdt` column is unused. Either wire Yjs/Automerge for live collaborative editing or delete the surface until needed (ties to `ROADMAP.md` Pillar 5).
- [ ] **P2 — Sync telemetry.** Expose queue depth, oldest pending age and failure reasons to the health check/dashboard.

## 3. Workspace isolation (security-critical)

- [x] **Join table + stamping** — `workspace_objects` (`entity_kind`, `entity_id`, `workspace_id`, `user_id`) with `project_objects` alias; creates stamp `isWorkspace/projectId` and the join row.
- [x] **PAT jailing** — `lib/workspaces/jailing.ts` enforces workspace membership/object location for PAT/MCP calls (`enforceWorkspaceJailing`, `assertObjectInWorkspace`).
- [x] **Client filtering** — `useWorkspaceFilteredItems` partitions personal vs workspace items (`isWorkspace !== true` = personal).
- [ ] **P0 — Enforce membership on workspace list actions.** `getSharedWorkspaceEntitiesSecure` (`lib/actions/secure-ops/projects.ts:1077`) and `listProjectObjectsByKindSecure` (`:520`) authenticate the actor but never check `workspace_members`/owner before querying by caller-supplied `workspaceId`. `listWorkspaceObjectsByKind`/`listSharedWorkspaceEntities` apply no membership predicate. Any signed-in user who knows a workspace ID can read its object list (and returned rows/DEK). Membership checks exist only for form submissions. Fix inside `lib/workspaces/workspace-payloads.ts` (take `actorId`, join/verify membership and `is_public`) so every caller inherits the guard; add regression tests for non-member read attempts.
- [ ] **P1 — Reduce client-side heuristic surface.** Filtering by `projectId | workspaceId | metadata | tags` means a malformed row can leak across contexts. Canonicalize on the join table for reads, not per-component heuristics.
- [ ] **P1 — Audit `listWorkspaceTaggedResources`** and any other helper in `workspace-payloads.ts` for the same missing predicate.

## 4. Realtime

- [x] **Transport** — Cloudflare Durable Object worker (`workers/realtime/src/index.ts`, `wrangler.toml`) + `lib/realtime/client.ts` (WebSocket, 3s reconnect, HTTP POST fallback) + `lib/realtime/partykit.ts` fan-out.
- [x] **Chat subscriptions** — `HangoutsDrawer` and sync engine subscribe to user-room events.
- [ ] **P0 — Authenticate the realtime worker.** Any client may open `/room/<anything>`, and any unauthenticated POST is broadcast to every socket in the room. Require a signed, short-lived room token minted server-side (tie to session/PAT), verify origin, and authorize per room. Without this, a known user ID permits eavesdropping/injection.
- [ ] **P0/P1 — Workspace/collaborator rooms.** All events currently target `user-<userId>`, so collaborators never receive each other’s changes. Add `workspace-<id>` (and object) rooms with membership-checked tokens; keep per-user rooms for private notifications.
- [ ] **P1 — Presence/typing.** No presence or typing service exists (despite docs). Implement as ephemeral messages inside authorized rooms; honor typing/online privacy toggles.
- [ ] **P2 — WebRTC calls.** `lib/webrtc/` is an RxDB folder (misnomer); `call_signals` table is unused and no `RTCPeerConnection` exists. Either build calls or rename the folder and remove the table to stop implying the feature.

## 5. Search

- [x] **Client-side global search** — `lib/search/globalLocalSearch.ts` scans 12 entity kinds from LocalEngine; used by `ConnectTopbar`.
- [x] **Semantic endpoint (gated)** — `app/api/v1/search/semantic/route.ts` + `lib/cloudflare/vectorize.ts` (Workers AI `bge-small-en-v1.5` + Vectorize, per-user namespaced IDs). Requires `CLOUDFLARE_API_TOKEN`.
- [ ] **P1 — SQL FTS5.** Server search is `LIKE '%q%'` (`lib/db/repository.ts`), which cannot use indexes and scans whole tables. Add external-content FTS5 tables + triggers for notes, goals, messages and threads; fall back to `LIKE` only for tiny workspace scopes.
- [ ] **P1 — Semantic indexing pipeline.** Vectors exist only when explicitly POSTed. Enqueue embeddings on write (or nightly backfill) with deletion handling; otherwise semantic results are empty/stale.
- [ ] **P2 — Unified ranking** across local exact matches, FTS and semantic; today three unrelated result sets.

## 6. Storage (file/attachments)

- [x] **Plan gating framework** — `lib/storage/framework.ts` validates size/type against plan limits; client-side image compression exists in profile edit.
- [ ] **P0 — File storage is removed, but UI still calls it.** `lib/services/storage.ts` is a throwing stub after Appwrite Buckets were deleted, yet `CreateNoteForm`, `KylrixWYSIWYGEditor`, `NoteDetailSidebar` and `UnifiedProfileView` still call `uploadFile/getFileView`. Attachments/avatars fail at runtime. Choose and implement one provider interface:
  - self-host: local disk volume behind an authenticated route, or
  - managed: S3-compatible (R2/S3/MinIO) with presigned URLs.
  Encrypt client-side before upload for private/vault files; never route them through an image optimizer or third-party preview.
- [ ] **P1 — Content-addressed storage + dedupe** (optional), and a hard delete/export path for user data.
- [ ] **P2 — Chunked/resumable uploads** for multi-GB backups, with AES-GCM streaming (`TODO.md` item 2).

## 7. Integrity, export & backup

- [x] **Export/import** — `exportUserDataAction`, `lib/data-transfer/{export,import,zip,markdown,client-crypto}.ts`, Porter adapter; category-selective and encrypted round-trip.
- [x] **Trash retention** — `TrashPurgeContext` + `purgeExpiredTrash`; `is_trashed` on seven tables.
- [x] **ULID identifiers** — `lib/utils/ulid.ts`, used across 70+ files.
- [ ] **P1 — Foreign keys are declared but unenforced.** 40 `REFERENCES` clauses, zero `PRAGMA foreign_keys = ON`. Either enable per connection and handle cascade errors, or stop declaring FKs and document application-level integrity. Current state is the worst of both.
- [ ] **P1 — Deletes are hard at the adapter level.** `TursoDatabaseAdapter.deleteRow` issues `db.delete()`; trash relies on app logic and cascade helpers. Make deletion tombstone-first (soft delete + purge job) so offline peers cannot resurrect or lose rows silently.
- [ ] **P1 — Automated backups.** No scheduled Turso dump, snapshot retention or restore drill. Add `libsql` backup to object storage + a documented restore test; this is table stakes for paid tiers.
- [ ] **P2 — Validation at boundaries.** Zod is imported in only three files; server actions hand-roll checks. Adopt the generated schemas from `LOC.md` Phase 5 for API/MCP inputs.

## 8. Sequencing

1. **Now (P0 security/broken):** workspace membership enforcement; authenticated realtime rooms; storage provider or disable attachment UI.
2. **Next (P1 correctness):** schema drift check + migrations; soft-delete/FK decision; FTS5; delta pull; automated backups.
3. **Then (P2):** workspace realtime rooms + presence; semantic indexing; CRDT decision; query batching.
4. **Vision (P3):** Postgres dialect, resumable encrypted blobs, WebRTC calls.
