# Synchronization Engine & Real-Time Orchestration

This document details the mechanics of the `autonomicSyncEngine`, background queue flushing, PartyKit WebSocket real-time events, and LocalEngine tombstone management.

---

## ⚡ Autonomic Sync Engine (`lib/services/sync-engine.ts`)

The `autonomicSyncEngine` manages background bidirectional synchronization between the client storage layer (`LocalEngine`) and the Turso SQLite backend.

```
+-----------------------------------------------------------------------------------+
|                            CLIENT MUTATION OCCURS                                 |
|                         (Note / Goal / Event / Vault)                             |
+-----------------------------------------------------------------------------------+
                                         |
                       Optimistic UI + LocalEngine Write
                                         v
+-----------------------------------------------------------------------------------+
|                        autonomicSyncEngine QUEUE                                  |
|         Keys: `note:<id>`, `goal:<id>`, `cred:<id>`, `totp:<id>`, etc.             |
+-----------------------------------------------------------------------------------+
                                         |
         Debounce: 600ms typing / 250ms discrete / 4s hard ceiling
                                         v
+-----------------------------------------------------------------------------------+
|                     SINGLE-WRITER FLUSH (sync engine only)                        |
|        (Server Actions: per-entity `upsert*Turso`, one queued revision)           |
+-----------------------------------------------------------------------------------+
                                         |
                          Success: Clear Queue & Acknowledge
                                         v
+-----------------------------------------------------------------------------------+
|                        PartyKit WebSocket Broadcast                               |
|                  (`broadcastRealtimeEvent(table, action, id)`)                    |
+-----------------------------------------------------------------------------------+
```

---

## ⏱️ Flush Timings & Hard Ceilings

To balance near-instantaneous sync responsiveness with server request efficiency during active typing:

- **Typing Debounce (`FLUSH_TYPING_DEBOUNCE_MS`):** `600ms`.
- **Discrete Debounce (`FLUSH_DISCRETE_MS`):** `250ms` (toggles, pins, deletes).
- **Hard Ceiling (`HARD_CEILING_MS`):** `4_000ms`. Safety flush for long uninterrupted typing, at most once per ceiling.
- **Single Writer Rule:** `pushLiveNote` never calls Turso directly. It updates the live copy and enqueues the sync engine; the engine is the only remote writer. Direct writes made every keystroke a network round-trip and raced the coalesced flush.
- **Freshness Cache Threshold:** `requestObjectFreshness` skips remote document fetches if a local baseline exists in `LocalEngine` and was verified within 30,000ms (30 seconds).

---

## 🔀 Queue Prefixes & Flush Handlers

Queue item keys in the in-memory `autonomicSyncEngine` map map directly to entity flush handlers (the queue is intentionally not persisted; a page reload drops unflushed items rather than replaying them in a loop):

| Key Prefix | Entity Type | Flush Handler | Target Action / Service |
|---|---|---|---|
| `note:<id>` | Notes | `flushNotePending` | `updateNote` / `createNote` |
| `goal:<id>` | Goals | `flushGoalPending` | `upsertGoalTurso` |
| `event:<id>` | Events | `flushEventPending` | `upsertEventTurso` |
| `cred:<id>` | Credentials | `flushCredentialPending` | `upsertVaultItemTurso` |
| `totp:<id>` | TOTP Secrets | `flushTotpPending` | `upsertTotpSecretTurso` |
| `form:<id>` | Forms | `flushFormPending` | `upsertFormTurso` |

**Preventing Re-Queuing Loops:** Lower-level CRUD actions invoked during flushes pass `{ skipPending: true }` to explicitly prevent the sync engine from re-queuing the item it is currently flushing.

---

## 🌐 Real-Time (Cloudflare Durable Objects + DB polling fallback)

- **Durable feed:** `broadcastRealtimeEvent` persists sanitized rows to `realtime_events` (24 h retention; vault/TOTP payloads stripped to non-secret flags). Clients poll `pollRealtimeEvents` with a cursor every 1.5 s, scoped to `user_id` plus accessible workspaces, so collaborator views update even when the WebSocket relay is unreachable or disabled. WebSockets remain an accelerator.

- **Canonical Host:** `realtime.kylrix.space` (`/room/<roomId>`). The legacy `kylrix-party.kylrix.workers.dev` host is dead; `getRealtimeHost()` redirects it.
- **Room Model:** Server broadcasts target `user-<userId>` (fallback `global`). Clients join both through `realtimeRelay`; auth contexts seed the id with `partyRealtime.setUserId()` so the user room is joined without a session round-trip.
- **Connection Setup (`lib/realtime/partykit.ts`):** Reconnection delay is configured to `3000ms`.
- **On-Open Sync Flush:** Establishing or re-establishing a WebSocket connection (`onopen`) immediately triggers `autonomicSyncEngine.flushImmediately()` to flush pending local mutations.
- **Event Channels:** Shared client views (`IdeaPageClient`, `SharedGoalClient`, `SharedVaultClient`, `SharedTotpClient`, `/form/[id]`) align `realtime.subscribe` channel names with `broadcastRealtimeEvent` table prefixes (`ideas`, `tasks`, `credentials`, `totpSecrets`, `forms`) to trigger live remote revalidation upon updates.

---

## 🪦 Tombstone Management & Deletion Safety

When an item is deleted locally:
1. Local storage keys are purged immediately.
2. A tombstone record is saved in `LocalEngine` (`markDeleted(id, userId)`).
3. Pending queue items for that ID are canceled (`cancelPendingSync(id)`).
4. Subsequent inbound sync sweeps or soft refreshes check tombstones and skip resurrecting deleted items.

---

## 🧩 Partial-Update Semantics (CRUD Safety)

Generic full-row upserts are banned for user-editable entities. SQLite validates NOT NULL columns on the attempted INSERT row even when `ON CONFLICT` resolves to an UPDATE, and defaulting missing fields with `|| ''` overwrites real data on partial patches.

- **Notes / Goals / Events / Forms**: `noteUpsertParts`, `goalUpsertParts`, `eventUpsertParts`, `formUpsertParts` in `lib/actions/turso-ops.ts` build both payloads. Insert payload carries required columns (`user_id`, `title`, `start_time`/`end_time`, `schema_json`, `created_at`); update payload contains only caller-provided fields plus `updated_at`.
- **Vault & TOTP**: `upsertVaultItemTurso` / `upsertTotpSecretTurso` patch only sent columns. Ciphertext, IV and metadata are preserved unless explicitly supplied; metadata edits merge over the stored JSON.
- **Secure wrappers**: `updateEventSecure`, `updateGoalSecure`, `updateVaultCredentialSecure` must forward only provided keys. Secure `update*` functions never inject placeholder titles or timestamps.
- **One remote writer for notes**: `pushLiveNote` writes the live copy and enqueues the sync engine only. `upsertNote` never pushes batches; the engine is the sole Turso writer for typed edits.
- **Sidebar edits**: `NoteDetailSidebar` handlers commit through `commitEdit` → `pushLiveNote`; host callbacks (`onUpdate`/`onDelete`) are optional and must never gate persistence.

---

## 🪪 Create Identity, Phantom Rows & Workspace Aliases

- **Draft ids are final ids**: composers flush a pending draft row under a client ULID before commit. The commit handler must pass that same `$id`/`id` to `eventApi.create` / `tasks.create` / form create; otherwise an orphan draft row stays in SQLite and a duplicate appears in the grid. `EventList.handleCommitEvent` now reuses `eventData.id`.
- **No phantom successes**: `lib/services/unified-object-service.ts` no longer fabricates `$id` rows on failure. It logs and rethrows so `lib/kylrixflow.ts` and `FormsService` fall back to the typed client/server actions, and workflow handlers surface `Workflow Failed` instead of a false success.
- **Workspace alias mirroring**: the generic `TursoDatabaseAdapter` mirrors `projectId` ⇄ `workspaceId` on insert/update (events/forms only have `workspace_id`) and stamps `is_workspace = true` when a non-null workspace link is written. Undefined values are skipped instead of being inserted as NULL.

### Notes Column Coverage

`ideas` carries more columns than the original Drizzle model (`metadata`, `format`, `is_public`, `is_encrypted`, `is_agentic`, `dek`, `article`, `crdt`, `attachments`, `parent_note_id`, `status`). They are now declared in `lib/db/schema.ts` and forwarded by `shapeNoteWrite` and the note create/update wrappers, so public-share toggles, metadata (workspace stamps), and encrypted-note fields survive the web round-trip. `isPublic` (share link) and `isPublished` (legacy) are distinct columns.

### Live Schema Alignment (Drizzle ⇄ Turso)

Drizzle `select()` expands every declared column, so a single phantom column makes an entire table unreadable (`no such column` → feature silently empty). The Drizzle models were aligned to the live database:

- `goals`: `is_trashed` was re-added to the live DB and Drizzle model (deliberate soft-delete contract); `deleteGoalTurso` stamps it, `listGoalsTurso` filters it out, and Trash restore clears it. Missing it previously made goal delete permanently destructive and Trash queries return every goal.
- `events`: added `is_all_day` and `metadata` (existed live, were dropped on write).
- `forms`: added `is_closed`, `fields`, `is_published`, `metadata`.
- `comments`: removed phantom `reply_to_id` / `is_deleted`.
- `web3_transactions`: `from`/`to` now map to physical `from_addr` / `to_addr`.
- `key_mapping`: aligned to live key columns (`key_id`, `public_key`, `wrapped_key`, `key_hash`, `resource_id`, `resource_type`, `grantee`, `encrypted_key`, share flags).
- `agentic_sessions`: declared the live extras (`agent_id`, `agentic_meta`, `session_title`, `status`, `workspace_id`, `metadata`).

Secure wrappers were also fixed to stop dropping fields: `createEventSecure` now forwards calendar/workspace/all-day/metadata and stamps workspace intent, and `createFormSecure`/`updateFormSecure` forward `isClosed`, `isPublished`, `fields`, `metadata` and workspace links. `TursoDatabaseAdapter.updateRow` now patches vault/TOTP normalized fields only when supplied, so renames and pin toggles no longer reset ciphertext, workspace, or trash flags.

### Trash Alias Mapping

`ideas` and `goals` expose `is_trashed`, while events/forms expose `is_trash`. API paths send Appwrite-style `isTrash`/`isDeleted`; the generic adapter maps those aliases onto `isTrashed` only when the table has no native `isTrash` property (`getColumn` does the same for `listRows` filters, so `Query.equal('isTrash', ...)` works on every trashable table). This makes API deletes soft-delete the physical row instead of relying solely on the async Turso mirror.

`updateRowSecure` broadcasts a realtime `update` when the patch restores an item (`isTrash: false` / `isDeleted: false`) so open boards and lists re-add the row without a manual refresh; permanent delete from Trash still goes through cascade delete/hard delete.

### Missing Live Tables (Applied Migration)

Thirteen tables declared in the Drizzle schema did not exist in the live Turso database, so any feature reading or writing them failed silently (passkey sign-in, BYOK settings, threads/comments, calendars, call signals, contexts, knowledge graph, patterns, activity/security logs, extensions). Canonical `CREATE TABLE IF NOT EXISTS` DDL plus indexes was appended to `turso-schema.sql` under "Late additive tables" and applied additively to live Turso. `PRAGMA table_info` now confirms every expected column on `goals`, `events`, `forms`, `comments`, `passkey`, `agent_byok_keys`, `activity_log`, and `web3_transactions`.
