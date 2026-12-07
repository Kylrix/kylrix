---
name: note
description: Ideas architecture (notes table), decoupled SDK, private/shared/public filtering, crosslink tagging relations, and shared caching.
---

# Ideas Architecture & Discovery

## 1. Idea Partitioning & Filtering
- Ideas are strictly partitioned into:
  - **Personal Ideas**: Owned by user, private by default.
  - **Shared Private**: Shared with specific collaborator user IDs.
  - **Shared Public**: Publicly accessible via share links (\`isPublic: true\`).
- Filtering logic ensures zero data leakage between user spaces and workspace boundaries.

## 2. Crosslink Tagging Pattern
- Relational connections between notes and other entities use prefix tags (e.g. \`source:kylrixnote:id\`, \`project:id\`) avoiding complex relational join tables.

## 3. Global Idea Cache & Decoupled SDK
- Ideas loaded in views are cached in the local RxDB/NotesContext layer for instant navigation.

## 4. Hard-Won Persistence Rules (Do Not Regress)
- **Never write Turso from `pushLiveNote`.** `pushLiveNote(..., { pending: true })` only updates the live copy and enqueues `autonomicSyncEngine`; the engine's coalesced idle flush (1200ms typing / 700ms discrete, 15s hard ceiling) is the sole remote writer. Writing inside `pushLiveNote` caused one network round-trip per keystroke.
- **Client `updateNote` must express workspace intent explicitly.** `projectId: null` / `isWorkspace: false` clears BOTH `project_id` and `workspace_id` (`shapeNoteWrite` personalIntent), otherwise legacy `workspace_id` keeps the idea out of the personal view.
- **`$id` mapping is mandatory.** Drizzle rows use `id`; every list/detail mapper must add `$id` (and `$createdAt`/`$updatedAt`) or the live-copy merge silently drops the row.
- **Short/partial server pages must never prune the live list.** `mergeFetchedNotesWithLocalDrafts` only prunes clean local-only rows when the fetched page is non-empty **and** at least as large as the live list. A one-row/partial response must keep every local idea; otherwise accounts collapse to a single row (seen in production as "where are all my notes?"). Tombstones remain the primary removal path. Compute `completeServerPage` **inside the `setNotes` updater from `prevList.length`** — never from `notesRef.current`, which can be empty/stale while the rendered list is already full, letting a one-row page prune everything.
- **Hydration always unions, even after the first-paint race.** `loadNotesFromLocalCopy` may lose the 1500ms `Promise.race`; the late resolution must still merge into `setNotes` with `prev` winning duplicates. Replacing (or returning early when any row was painted) latched the grid at a single thread note/delta echo until reload.
- **The local list cache may only grow during warm.** `warmNotesLocalCopy` must union the incoming page with the existing `f_notes_list_<uid>` when the cache holds more rows. A short reset page used to overwrite a 200-row cache with one row, so every later hydration (and full reload) showed exactly that one idea.
- **Local hydration unions every source.** `loadNotesFromLocalCopy` merges Nexus cache, RxDB, and `f_notes_list_${userId}` instead of returning the first non-empty one; returning RxDB alone flashed one delta-synced idea before the real list. Live `existingNotes` win duplicate ids, and the guest→signed-in id transition must not `setNotes([])` (it is the same visit, not an account switch).
- **`listNotesTurso` trash filter is NULL-safe.** Legacy `ideas.is_trashed` can be `NULL`; `is_trashed = 0` alone hides those rows. Always use `or(eq(isTrashed, false), isNull(isTrashed))` like goals/forms/events.
- **Local tombstones are per-account.** `LocalEngine` clears and reloads `f_deleted_ids_<uid>` on user switch; never reuse another account's tombstone set.
- **Initial notes fetch bypasses LocalEngine.query.** Local copy paints instantly, then `listNotesTurso(userId, { fresh })` reconciles directly. Only mount/user-change forces `fresh: true`; the 60s poll and 10s-throttled focus pull pass `fresh: false` so the server's 60s cache absorbs them.

## 5. Physical Column Coverage (Do Not Regress)
- The live `ideas` table has `metadata`, `format`, `is_public`, `is_encrypted`, `is_agentic`, `dek`, `article`, `crdt`, `attachments`, `parent_note_id`, `status` (see `turso-schema.sql:420`). `lib/db/schema.ts` must declare every one of them or Drizzle silently drops writes and never returns them on select — this made web public-share toggles, metadata and encrypted-note fields invisible while the API kept writing them.
- `shapeNoteWrite` / `createNote` / `updateNote` / `createNoteSecure` / `updateNoteSecure` / `pushNotesBatchTurso` must forward those columns (patch-only on update). `isPublic` is a separate physical column from `isPublished`; never conflate them.
- `projectId` ⇄ `workspaceId` are aliases: always write both (`shapeNoteWrite` + `resolveNoteWorkspaceId`), and never send a title-only patch that touches workspace columns.
