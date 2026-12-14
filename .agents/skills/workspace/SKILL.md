---
name: workspace
description: Workspaces architecture, projects table, project_objects join mapping, workspace-jailed entity filtering, and flow execution.
---

# Workspaces & Workflow Architecture

## 1. Workspace Isolation & Join Mapping
- Workspaces map to the `projects` table.
- Objects linked to a workspace are tracked via the `project_objects` join table linking `(projectId, entityKind, entityId)`.
- When an entity (note, goal, form, event, secret, totp, agent_session) is created in a workspace, set `isWorkspace: true`, stamp `projectId`, and invoke `attachObjectToProject` to create the `project_objects` join record.

## 2. Filtering Quirks & Edge Cases
- **Hook `useWorkspaceFilteredItems`**: Filters items depending on whether a custom workspace or default workspace is active.
- **Reserved Project IDs**: `'inbox'`, `'personal'`, and `'default'` represent non-workspace / personal default views (`isWorkspace: false`).
- **Property Field Dual-Check**: In-memory rows may present `isWorkspace` (camelCase) or `is_workspace` (snake_case) depending on whether they were fetched via raw Turso SQLite queries, Appwrite compatibility wrappers, or LocalEngine cache. Always check both fields (`row.isWorkspace || row.is_workspace`).
- **Defensive Goal & Task Merging**: When live background updates arrive via PartyKit or sync engine, merge incoming items with existing in-memory objects to preserve `projectId`, `isWorkspace`, `subtasks`, `comments`, and `labels`. Failing to preserve these fields will cause items to momentarily disappear from workspace lists.
- **Real-World Bug Priority**: If workspace filtering rules cause user items (e.g. vault secrets or goals) to disappear unexpectedly, prioritize fixing the filtering logic or fallback handling over rigid invariant adherence.

## 3. Flow Workflows & Drafts Persistence
- Workflows live under `/flows` with install counters, review gates, and reversible action negations.
- Localized form drafts persist in uncommitted drafts storage (`form_draft_${formId}`) in LocalEngine without clobbering remote state.

## 4. Server-Action Hydration (Client-Safe Workspace Reads)
- `ProjectsService.listTaggedResources` and `listProjectObjectsByKind` are called from client contexts (`NotesContext`, `TaskContext`, `WorkspaceContext`, EventList, AgenticPanel, `useProjectObjects`). They must never execute `db` queries in the browser; both now branch on `typeof window` and call secure actions.
- Shared server logic lives in `lib/workspaces/workspace-payloads.ts`: `listWorkspaceTaggedResources`, `listWorkspaceObjectsByKind`, `listSharedWorkspaceEntities`.
- Secure actions: `listProjectTaggedResourcesSecure`, `listProjectObjectsByKindSecure`, `getSharedWorkspaceEntitiesSecure` (previously stubs returning empty rows — that stub caused custom/shared workspace lists to always look empty).
- Kind aliases (`note`↔`idea`, `task`↔`goal`, `credential`↔`vault_item`, etc.) are centralized in `getWorkspaceKindAliases`; reuse it instead of ad-hoc arrays.
- `fetchRemoteProjects` is already safe: it calls the `listWorkspacesTurso` server action rather than `db`.

## 5. Personal Workspace Materialization (Do Not Regress)
- The personal workspace is synthesized client-side with `id === userId` and `isPersonal: true`; no physical row is assumed to exist.
- `ensurePersonalWorkspaceSecure` (wrapped by `ProjectsService.ensurePersonalWorkspace`) materializes a real `workspaces` row keyed by the user ID on demand. `id === actor.$id` is the only personal marker; no `isPersonal` column exists.
- Treat a materialized personal row as authoritative for `title`, `inviteCode`, `privacyMode`, and `metadata`. `WorkspaceContext.mapWorkspaceProjectRows` marks `id === personalWorkspaceId` as personal and `refreshWorkspaces`/cache hydration must keep the mapped row instead of prepending the raw synthesized object, or edits appear to be lost.
- `WorkspaceTab` calls `ensurePersonalWorkspace` before loading details and before privacy updates; `rotateWorkspaceInviteCodeSecure` ensures the row when `workspaceId === actor.$id`.
- Personal workspaces are editable and collaborative, but destructive Archive/Purge actions are hidden for them (the row doubles as the account's default scope).
- Joining by invite code validates the stored code exactly, short-circuits owners, and writes a `collaborators` row (`resourceType: 'project'`, `status: 'accepted'`, `accepted: true`) for everyone else.
- Personal items remain `isWorkspace !== true` unless explicitly attached, but a personal workspace is a real shareable workspace: collaborators on `resourceId === ownerId` inherit access to that owner's unlinked objects through `lib/access/object-access.ts` (see the collaboration skill). The row still doubles as the account's default scope.

## 6. Attachment Cost Guards (Do Not Regress)
- `addObjectToProjectSecure` is idempotent: it SELECTs `(workspace_id, entity_kind, entity_id)` and returns the existing join row before inserting. It must never mint a fresh `ulid()` per call — autosave invokes it repeatedly and that duplicated `workspace_objects` rows.
- `linkObjectToWorkspace` (API/MCP/CLI createNote/updateNote path) MUST pass `userId` in the insert data: live `workspace_objects.user_id` is `NOT NULL`. Omitting it made every API-created workspace object fail the join insert, and the error is swallowed by the function's `catch` (`console.warn` only). Symptom: rows stamped `workspace_id/project_id/is_workspace=1` but zero `workspace_objects` rows — invisible to join-driven surfaces while the `projectId` fallback still shows them in the grid. Repair existing orphans with `node scripts/repair-workspace-object-joins.mjs --user=<uid>` (idempotent; only inserts missing `(workspace_id, entity_id)` pairs).
- `attachEntityToActiveWorkspace` dedupes per session (`attachedEntityKeysRef`) and only retries on failure.
- Read paths (`listWorkspaceObjectsByKind`, `listSharedWorkspaceEntities`, `listWorkspaceTaggedResources`) dedupe join rows by `entityKind:entityId` and carry `LIMIT`s (1–2k) so legacy duplicates or runaway rows cannot amplify payloads.
- `useProjectObjects` and `useSharedWorkspaceEntities` share a module-level in-flight/TTL cache per `(workspace, kind)` (20s warm / 3s empty); do not call the secure action directly from each mounted list.
- The `projects`/`project_objects`/`Collaborators` realtime subscription debounces `refreshWorkspaces` by 800ms.
- Index `idx_wo_workspace_kind` on `workspace_objects(workspace_id, entity_kind)` is required for these lookups.

## Workspace Appearance & Presence (v0.47)
- Accent color + icon live in the existing `workspaces.metadata` JSON column (`{ accentColor, icon }`) — `getWorkspaceTheme()` in `lib/utils/workspace-theme.ts`. Never add dedicated columns for theming; Drizzle `select()` breaks on undeclared/mismatched live columns.
- Appearance is edited in `components/settings/WorkspaceTab.tsx` (`saveAppearance` merges into existing metadata, never replaces) and applied in `UnifiedLeftSidebar` (avatar tint/icon) and the `/app` FAB `mainColor`.
- Presence is pure client-side over the existing relay: members heartbeat `{ type: 'presence', userId, name }` to the `presence-<workspaceId>` room every 20s (`realtimeRelay.send`), peers expire after 70s of silence (`useWorkspacePresence`). No server action or new WS host needed — `realtime.kylrix.space` forwards any JSON message to room members.
- Global quick-create (FAB speed-dial, convert-to-kind) goes through `QuickCreateProvider` (`context/QuickCreateContext.tsx`), the single global host of `ObjectCreateDrawer`; per-page local hosts still exist but cannot be opened cross-page.

## Workspace Switcher (desktop, v0.48)
- Desktop `UnifiedLeftSidebar` workspace header toggles a `NativeSidebarMount` (`sidebarKey: 'workspace-switcher'`, `NATIVE_SIDEBAR_WIDTHS.compact`) rendering `components/workspace/WorkspaceSwitcherPanel.tsx` in the real pushed right rail (below the topbar, `GlobalShell` margins `<main>`). Never route it through `RightSidebar`'s MUI Drawer or the old inline dropdown.
- The panel owns switch (closes on select), create (`openUnified('new-project')`), share (`executeInstantShare('project', …)` + `openUnified('share-context')`) and settings (`openUnified('workspace-options', { workspace })`). Every workspace — including the personal one — exposes the same share/settings actions, and the surface is labelled "Agent Workspaces" (same language in `ConnectTopbar` and `ContextMenuContext`).
- Local open state syncs to the shared rail: another surface taking `activeKey`, a route change, or the user's own collapsed-nav preference closes the panel. Do NOT key dismissal off the effective `isCollapsed` — opening any native rail sets `isRightRailPushing` and forces `isCollapsed` true (the left nav contracts by design), which instantly reclosed this panel and produced an open/close pop loop. Use `userCollapsed` from `useSidebar()`.
- Mobile keeps the topbar ecosystem drawer (`ConnectTopbar` workspaceSwitcher path); `UnifiedLeftSidebar` is `display: { xs: 'none', md: 'block' }`.

## TOTP / Auth Codes Workspace Scope
- `totp_secrets` has no `workspace_id` column; workspace membership lives in `workspace_objects` with `entity_kind = 'totp'`.
- `getTotpSecrets` joins those links into `workspaceIds` + `isWorkspace`; `/codes` filters with `vaultItemMatchesScope` and scopes its local cache exactly like `/vault`.
- `createTotpSecret` / `updateTotpSecret` accept `workspaceId`, validate `canWriteToWorkspace`, and attach the join; `deleteTotpSecret` removes join rows. UI creation stamps the active workspace via `TotpComposer`, and `syncTotp` forwards `workspaceId`.
- Unlinked TOTP rows belong to Personal; never render all rows in a workspace or claim authenticators are always personal.
