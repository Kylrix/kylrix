# Cross-Device User Sync (`user_sync_state`)

Every piece of *user configuration/state* — not entity data — lives in the per-user
key-value table `user_sync_state` and is mirrored across devices in realtime.

## Storage contract

- Table: `user_sync_state (user_id, key, value TEXT/JSON, updated_at)`, PK `(user_id, key)`.
- Server module: `lib/sync/user-sync-state.ts` (`ensureUserSyncSchema`, `read/write/delete`).
- Server actions: `lib/actions/user-sync.ts` (`getUserSyncStateAction`,
  `setUserSyncStateAction`, `setUserSyncStateBatchAction`, `deleteUserSyncStateAction`).
  Writes broadcast on tableId `user_sync_state`, rowId `${userId}:${key}`, payload
  `{ userId, key, value, updatedAt }` to the user's room.
- Client framework-free helpers: `lib/sync/user-sync-client.ts`
  (`readSyncedLocal`, `writeSyncedLocal`, `fetchSyncedValue`, `pushSyncedValue`,
  `subscribeSyncedKey`). **Never import `use-user-sync` from server-action graphs** —
  it is a `'use client'` React module. Use the client helper file instead.
- React binding: `useUserSyncState<T>(userId, key, initial, { debounceMs, onRemoteChange })`
  in `lib/sync/use-user-sync.ts`. LocalStorage paints first, server copy reconciles,
  PartyKit applies other-device writes. Local edits during an in-flight fetch are never
  clobbered (dirty guard); timestamps are server-stamped and compared.

## Keys in use

| Key | Owner | Shape |
|---|---|---|
| `workspace.active` | `context/WorkspaceContext.tsx` | string workspace id |
| `navigation.page-state` | `context/SectionContext.tsx` | `PageState` (activeDetail, scroll, drawers, routes, extra) |
| `navigation.sidebar-memory` | `context/RightRailContext.tsx` | `SidebarMemoryDoc` (per-route layer + agentic) |
| `agentic.active-sessions` | `lib/agentic/session-local-store.ts` | `Record<scope, sessionId \| null>` |
| `draft.note` | `notes/CreateNoteForm.tsx` | `{id?,title?,content?,tags?,isPublic?,isGuest?}` |
| `draft.goal` | `components/objects/CreateGoalComposer.tsx` | `{id?,title?,content?,priority?,dueDate?}` |
| `draft.event` | `components/objects/CreateEventComposer.tsx` | `{id?,content?,title?,startTime?,endTime?,location?,visibility?,autoCreateCall?}` |
| `draft.tag` | `components/overlays/NewTagDrawer.tsx` | `{name,description,color}` |
| `search.history` | `components/layout/ConnectTopbar.tsx` | `string[]`, newest first, max 30 |

## Rules

1. **Do not gate user state on billing tier.** Active workspace sync is available to
   every tier; the old paid-only `updatePreferences` gate was the reset-to-personal bug.
2. **Server wins after mount, local wins while editing.** Hydration applies the server
   snapshot unless a local write is pending. Drafts only apply into an empty composer.
3. **Clear drafts on commit.** Saving/closing a composer must write `null` (or empty)
   to its `draft.*` key so another device does not resurrect a finished draft.
4. **Agentic map hydration must preserve in-flight local changes.** Re-read the local
   map after the fetch and keep scopes the user changed meanwhile.
5. **User preferences** (`user_settings.preferences`) broadcast on tableId
   `user_settings`; `UserPreferencesSync` hydrates the cache + theme globally and
   `PreferencesManager` applies live changes while open.
6. **Workspace ordering:** `sortWorkspacesByActive` pins the active workspace first,
   the personal workspace second (one pin when already active), then sorts the rest
   case-insensitively by title, then id. All workspace lists consume this ordering.
