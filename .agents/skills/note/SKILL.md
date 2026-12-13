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
- **The ideas list is a union, never a replacement (goals pattern).** `mergeIdeasWithLiveCopy` updates rows the server page contains and keeps every live row the page did not contain. There is no "complete page" pruning and no page-size heuristic; tombstones are the only removal path. A short/partial server response must never shrink the grid (the old `completeServerPage` heuristic collapsed accounts to one idea).
- **Local hydration unions every source.** `loadNotesFromLocalCopy` merges Nexus cache, RxDB, and `f_notes_list_${userId}` instead of returning the first non-empty one; a one-row thread note or delta echo must never latch the list. Late hydration (after the 1.5s first-paint race) still merges into `setNotes`. Live rows win duplicate ids, and guest→signed-in is the same visit (do not `setNotes([])`).
- **The local list cache may only grow during warm.** `warmNotesLocalCopy` must union the incoming page with the existing `f_notes_list_<uid>` when the cache holds more rows. A short reset page used to overwrite a 200-row cache with one row, so every later hydration (and full reload) showed exactly that one idea.
- **Ordering is deterministic.** The ideas page sorts pinned-first, then newest `$updatedAt`/`updatedAt`, then `$id` as a final tiebreaker. Context `sortPinnedThenCreatedAt` also orders by updated time (despite the name). Never rely on merge insertion order for display.
- **Pins resolve through the shared pin store with a row-flag fallback.** `resolveEffectivePinned` falls back to the row's own `isPinned` while auth is still resolving; returning `false` for a missing actor made the Pinned section flicker.
- **`listNotesTurso` trash filter is NULL-safe.** Legacy `ideas.is_trashed` can be `NULL`; `is_trashed = 0` alone hides those rows. Always use `or(eq(isTrashed, false), isNull(isTrashed))` like goals/forms/events.
- **Local tombstones are per-account.** `LocalEngine` clears and reloads `f_deleted_ids_<uid>` on user switch; never reuse another account's tombstone set.
- **Initial notes fetch bypasses LocalEngine.query.** Local copy paints instantly, then `listNotesTurso(userId, { fresh })` reconciles directly. Only mount/user-change forces `fresh: true`; the 60s poll and 10s-throttled focus pull pass `fresh: false` so the server's 60s cache absorbs them.

## 5. Physical Column Coverage (Do Not Regress)
- The live `ideas` table has `metadata`, `format`, `is_public`, `is_encrypted`, `is_agentic`, `dek`, `article`, `crdt`, `attachments`, `parent_note_id`, `status` (see `turso-schema.sql:420`). `lib/db/schema.ts` must declare every one of them or Drizzle silently drops writes and never returns them on select — this made web public-share toggles, metadata and encrypted-note fields invisible while the API kept writing them.
- `shapeNoteWrite` / `createNote` / `updateNote` / `createNoteSecure` / `updateNoteSecure` must forward those columns (patch-only on update). `isPublic` is a separate physical column from `isPublished`; never conflate them. Remote note persistence is exclusively the sync engine's job; never re-upload fetched rows in a batch.
- `projectId` ⇄ `workspaceId` are aliases: always write both (`shapeNoteWrite` + `resolveNoteWorkspaceId`), and never send a title-only patch that touches workspace columns.

## 6. Shared Idea Page (`/idea/[id]`, `layout="page"`)
- The public/share route is the **only** consumer of `NoteDetailSidebar layout="page"`; drawer mode must stay untouched. Page mode lives inside a centered `max-w-[1000px]` sheet (`IdeaPageClient`) — never let the sidebar span the full desktop viewport again.
- Page layout is a CSS grid: content card + comments in column 1, sticky meta rail (tags, collaborators, timestamps) in column 2 (`lg:grid-cols-[minmax(0,1fr)_280px]`, rail `row-span-2` so it can follow scroll). Below `lg` it collapses to a single stacked column.
- The rail blocks are wrapped in a conditional `<div>` whose drawer class is `contents`, so drawer mode keeps the original flat flex stack without moving JSX.
- Shared toolbar (`SharedWorkspaceBar`) is sticky (`top-3 z-30`) above the sheet; keep it opaque.
- Comments mount via `ObjectComments` only for published/public notes; they belong in the content column, not the meta rail.

