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

## 5. Attachment Cost Guards (Do Not Regress)
- `addObjectToProjectSecure` is idempotent: it SELECTs `(workspace_id, entity_kind, entity_id)` and returns the existing join row before inserting. It must never mint a fresh `ulid()` per call — autosave invokes it repeatedly and that duplicated `workspace_objects` rows.
- `attachEntityToActiveWorkspace` dedupes per session (`attachedEntityKeysRef`) and only retries on failure.
- Read paths (`listWorkspaceObjectsByKind`, `listSharedWorkspaceEntities`, `listWorkspaceTaggedResources`) dedupe join rows by `entityKind:entityId` and carry `LIMIT`s (1–2k) so legacy duplicates or runaway rows cannot amplify payloads.
- `useProjectObjects` and `useSharedWorkspaceEntities` share a module-level in-flight/TTL cache per `(workspace, kind)` (20s warm / 3s empty); do not call the secure action directly from each mounted list.
- The `projects`/`project_objects`/`Collaborators` realtime subscription debounces `refreshWorkspaces` by 800ms.
- Index `idx_wo_workspace_kind` on `workspace_objects(workspace_id, entity_kind)` is required for these lookups.
