---
name: system.ops
description: System operations, dependency injection registry, Server SDK actions, query mappers, dead code cleanup, build troubleshooting, and relay sync.
---

# System Operations & Engineering Architecture

## 1. Hexagonal Dependency Injection Registry
- Dynamic DI registry with port/adapter decoupling for database, storage, and authentication services.
- Allows seamless switching between local, mock, and production backends during testing.

## 2. Server SDK Actions vs Admin SDK
- Server Actions encapsulate privileged business logic and TablesDB mutations safely.
- Query expressions map cleanly to underlying database drivers.

## 3. Build Troubleshooting & Code Hygiene
- Surgical fixes for Next.js App Router and TypeScript build issues.
- Knip-driven dead code elimination to keep repository footprint minimal.
- Chat relay sync and join request gating for community features.

## 4. Client Component Data Access Rule
- Any module imported by a `'use client'` component must never execute `db` queries in the browser. `lib/db` builds a libSQL client from `process.env.TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`, which are unavailable client-side, so every query fails.
- Wrap CRUD in a `'use server'` action (e.g. `lib/actions/secure-ops/*`, `lib/actions/turso-ops.ts`, `lib/actions/client-ops.ts` wrappers) and branch in shared services with `if (typeof window !== 'undefined')`.
- Server modules are safe to import lazily (`await import('@/lib/actions/...')`) from client code; top-level `lib/db` imports are not.
- Example fixed this way: `lib/services/forms.ts` submission CRUD (`submitForm`/`listSubmissions`/`updateSubmission`/`deleteSubmission`) now routes through `submitPublicFormData`, `listFormSubmissions`, `updateFormSubmission`, `deleteFormSubmission`.
- Audit suspects: `lib/services/{users,social,threads,chat,agentic,agent-identity,wallets,pats,workflows}.ts` still import `db` directly; check every call site in `components/` and `app/` before relying on them client-side.

## 5. Known No-Op Shim Traps (As Of Fix Pass)
- `lib/data` exports legacy Appwrite-style shims: `tablesDB.createRow/updateRow/deleteRow/listRows`, `storage.*`, `users.get`, and `account.get()` originally returned empty/null on both client and server. Never call these for real CRUD.
- `account.get()` is now real: it fetches `/api/auth/get-session`, seeds `kylrix_user_snapshot`, and `AuthContext.refreshUser` keeps the snapshot in sync. Use `getCurrentUserSnapshot()` for synchronous identity.
- `getSettings/updateSettings/createSettings` now persist via `user_settings.preferences` under a `webSettings` key (shared with user prefs without clobbering).
- `listActivityLogs` now delegates to `listAccountLogsSecure`.
- `getAllTags` delegates to `listTagsSecure` in the browser.
- Services converted to `typeof window` branching + secure actions: forms, chat, threads, users, social, agentic, agent-identity, wallets, workspace hydration.
- `tablesDB`/`databases` shims now delegate for real: server → `systemTables()`, browser → `createRowSecure`/`updateRowSecure`/`deleteRowSecure`/`listRowsSecure`/`getRowSecure`/`listRowsSecure` (owner-scoped via `canAccessRow`). This restored Trash restore/delete, ProjectAddObjectModal, and billing/coupon writes.
- `account.getPrefs/updatePrefs` and `users.getPrefs/updatePrefs` persist in `user_settings.preferences` (pro subscription, dev mode, feed settings, active agent session all depend on this).
- Note helpers in `lib/data` now branch: `listNotes`/`listNotesPaginated` → `listNotesTurso`; `updateNote`/`lockNote`/`unlockNote`/`toggleNoteVisibility` → `client-ops.updateNote`; `getNote` → `getRowSecure`; `createComment` → `createRowSecure`; `deleteTag` → `deleteRowSecure`.
- `listFlowTasks`/`listKeepCredentials` (used by ProjectAddObjectModal) → `listGoalsTurso`/`listVaultCredentials`; `lockGoal`/`unlockGoal` → `client-ops.updateGoal`.
- User resource pins use `listResourcePinsSecure`/`pinResourceSecure`/`unpinResourceSecure`; object relations use `attachObjectSecure`/`detachObjectByRelationSecure`/`getObjectsByParentSecure`.
- `getSweptConfigSecure`/`upsertSweptConfigSecure` persist per-project auto-sweep config inside `user_settings.preferences.sweptConfigs`.
- Notification activity (`TelemetryService.recordActivity`) and read-marking now broadcast `app_activity` create/update events on the PartyKit user room.
- Goal extras (reminders, isPinned, isLocked, scheduled, subtasks, comments, attachments, timeEntries, assigneeIds, parentTaskId, dek, labels fallbacks) have no dedicated columns; they persist in `goals.metadata` JSON via `lib/goals/metadata.ts` (`buildGoalMetadata`/`parseGoalMetadata`). `upsertGoalTurso` merges metadata server-side so partial patches never wipe siblings.
- Goal delete is a soft delete: `deleteGoalTurso` sets `goals.is_trashed = 1`, `listGoalsTurso` filters trashed rows, and Trash restore uses `updateRow({ isTrash: false })` (repository maps `isTrash`/`isDeleted` → `isTrashed`; `getColumn` resolves the same alias for `listRows` filters). Forms and events are also soft-deleted (`deleteFormSecure`/`deleteEventSecure` set `is_trash = 1` and broadcast a delete), and `listFormsTurso`/`listEventsTurso` exclude trashed rows. Never add Trash query configs for tables lacking a trash column (`totp_secrets`, `workspaces`/`projects`, `source_control`, join table `objects`): `listRows` silently drops unknown-column conditions and would return every row. When building ownership + trash filters in Drizzle, keep ownership as an `or(...)` union and AND the trash predicate — pushing the trash filter into the same `or(...)` inverts the filter.
- Profile reads are real: `getGlobalProfileStatusSecure(userId)` returns `{ exists, status, customStatus, profile }` from `profiles` + `user` rows, and `getProfilePicturePreviewSecure(ref)` returns direct `http(s):/data:/blob:` avatars or resolves `profiles.avatar/avatar_url` by user id or profile id.

## 6. Strict Type-Check Traps (`pnpm build` runs `tsc`)
- **Circular dynamic-import implicit any (TS7023/TS7022):** Service methods that `await import('@/lib/actions/...')` on the client and are re-entered from those actions (agentic, social, threads, users) lose inference and error with implicit `any`. Fix: annotate the return type on the service method, then annotate the action wrapper. Do not cast the callers.
- **`never` narrowing from array fallbacks:** `const rows = await getObjectsByParent(...).catch(() => [])` yields `T[] | never[]`; `Array.isArray(rows) ? rows : rows?.rows` makes the false branch `never`. Type the local as `any` when a helper may return either an array or `{ rows }` (NoteDetailSidebar, SidekickDrawer).
- **Spread into fixed-arity helpers (TS2556):** `normalizeRowArgs(first, second?, ...)` cannot be called as `normalizeRowArgs(...args)`. Declare the helper as `(...params: any[])` and destructure.
- **Drizzle metadata objects:** `let metaObj: Record<string, any> | null` assigned inside `try/catch` still reads as possibly-null afterwards; add `if (!metaObj) metaObj = {};` before writing fields (vault/TOTP upserts).
- **SDK contracts may omit Appwrite fields:** `NoteRecord` has `id` but no `$id`; cast at legacy call sites (`(created as any)?.$id`) instead of widening the SDK contract.
- **Lint cleanliness is not type cleanliness:** `pnpm lint` can pass while `pnpm build` fails in the tsc stage — run `npx tsc --noEmit` for a fast (~20s) gate before a full build.

## 7. Admin metrics (2026-12-12)
- `getAdminStats` counts the `user` table (not Better Auth sessions) and uses raw SQL with a normalizing `created_s` expression because imported rows carry ISO `created_at` while Better Auth writes integer epochs. The old `totalUsers: 1` fallback and fabricated `activeNow`/`analytics` are gone — never reintroduce hardcoded numbers.
- Returned shape: `totalUsers`, `newUsers7d`, `newUsers30d`, `activeSessions` (= live, unexpired), `workspaces`, `workspaceObjects`, `notes`, `goals`, `events`, `forms`, `vaultItems`, `apiRequestsToday` (sum of `api_user_rate_state.hourCount` for today), `auditEvents24h`, `proUsers`, `teamsUsers`, `paidUsers`, real daily `analytics` (7 days of signups), and `growth` vs the previous 30-day window.
- Each aggregate runs in `Promise.allSettled`-style isolation (`scalar()` catches per-query), so a missing optional table (e.g. `subscriptions`, `team_audit_logs`) yields 0 instead of blanking the dashboard.
- `listAdminUsers` filters in SQL (search/verified) with a real `rawTotal`; it no longer loads `limit` rows then filters, which hid older matches.
