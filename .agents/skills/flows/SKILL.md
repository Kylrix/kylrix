# Flows — Live Plugin System

Flows are installable plugins that extend Kylrix behavior and UI at runtime, with no reload. Builtins (`kylrix-*` in `lib/flows/builtins.ts`) and user/community flows are treated identically once installed.

## Architecture

- `lib/flows/manifest.ts` — `FlowManifest` (kind, surfaces, triggers, steps, ui, config). `normalizeManifest` is the only trusted entry; legacy `workflows.steps` rows fall back to a manual manifest.
- `lib/flows/builtins.ts` — shipped flows with full manifests.
- `lib/services/workflows.ts` — DB rows (workflows table: `manifest`, `surfaces`, `triggers` columns) mapped via `manifestFromRow`.
- `lib/services/flow-installs.ts` — install/revoke. Installing ensures schedule jobs; revoking the last install cancels them.
- `lib/services/flow-bindings.ts` + `lib/flows/binding-resolve.ts` — per-scope switches. Resolution order: **object > workspace > user**. Most specific scope decides `enabled`; `surfaces`/`config` fall back/merge to broader scopes.
- `lib/flows/actions.ts` — `FlowActionRegistry` + action groups (ui, inbox, objects, search, flow).
- `lib/flows/expression.ts` — safe condition evaluation and `{{object.title}}` param interpolation.
- `lib/flows/trigger-match.ts` — shared trigger matcher used by client and server runtimes.

## Execution surfaces

| Surface | Trigger source | Runtime |
|---|---|---|
| `web` | `lib/services/sync-engine.ts` → `markPending` calls `emitFlowObjectEvent` | `lib/flows/runtime.ts` (client singleton, `useSyncExternalStore`) |
| `api` | `lib/db/repository.ts` create/update/delete rows | `lib/flows/runtime-server.ts` via `getSurfaceContext().surface === 'api'` |
| `mcp` | same repository hook | `lib/flows/runtime-server.ts` via `getSurfaceContext().surface === 'mcp'` |
| `schedule` | core scheduler (`flow.run` builtin tool) | `runServerFlow` with surface `api` |

Never fire web triggers from the server path — surface context prevents duplicate runs. `runWithSurfaceContext` wraps `/api/v1/[...path]` and `executeMcpTool`.

## UI slots

Manifest `ui[]` entries are rendered live by `components/flows/FlowContributionHost.tsx` through `useFlowUi(slot)`:
`topbar`, `sidebar`, `agent-header`, `agent-footer`, `object-toolbar`, `note-card`.
Presets: `nav.link`, `capture.quick`, `flow.run`, `sidekick.open`, `markdown.math`, `agent.prompts`. UI-kind flows default to `web` only.

## Rules

1. **DB is source of truth:** additive DDL lives in `turso-schema.sql` (`workflows.manifest/surfaces/triggers`, `flow_bindings`, `flow_runs`). Apply live changes with `node scripts/migrate-live-flows.mjs` (idempotent, never prints credentials).
2. **Inbox is the messaging primitive.** Flows call `inbox.send` → conversations/messages. For user-facing alerts use `notify.user` (Telegram → official Kylrix inbox → email) and never choose an email channel directly in a user-creatable flow.
3. **Step outputs are interpolatable.** Server and client runtimes append each action result to `steps`, exposed as `{{steps.0.title}}`, `{{steps.0.body}}`, etc. Use this to build multi-step flows (e.g. `data.latest_digest` → `notify.user`).
4. **Composition:** a step with `flowId`, or action `flow.run` with `params.flowId`, invokes another flow. Depth guard = 3.
5. **Surface safety:** actions not implemented on the current surface are skipped and recorded (`flow_runs.status = skipped`).
6. **Unknown actions never crash a run** — they are recorded and the flow continues unless `continueOnError` is false.
7. **Per-object disabling:** use `ObjectFlowMenu` or `flowRuntime.setEnabled(flowId, enabled, { entityKind, entityId, workspaceId })`; persisted through `set_flow_binding`.

## Core files

- Client runtime: `lib/flows/runtime.ts`, hooks in `lib/flows/use-flows.ts`, provider `components/flows/FlowRuntimeProvider.tsx`.
- Server runtime: `lib/flows/runtime-server.ts` (`dispatchServerFlowEvent`, `runServerFlow`).
- Server actions: `lib/actions/flow-plugins.ts` (catalog, bindings, uninstall, inbox, run log).
- Marketplace: `app/(app)/flows/page.tsx` (discover/installed, detail drawer, surface/config controls, recent runs).
- MCP tools: `list_flow_plugins`, `install_flow`, `uninstall_flow`, `set_flow_binding`, `run_flow`, `list_flow_runs` (`lib/mcp/dispatch.ts`, catalog in `sdk/contracts/flows.ts`).
- Schedule wiring: `lib/flows/schedule.ts` + `flow.run` branch in `lib/scheduler/service.ts`.

## Flow Co-Building (Collaboration)

Flows are ordinary objects in the collaboration system: `resourceType: 'flow'` with the **public workflow id** (`local.id` / `workflowId`) as `resourceId` — never the `workflows.id` primary key. The `collaborators` table grants viewer/editor/admin.

- Authorization is the shared oracle `lib/access/object-access.ts` with `kind: 'flow'` and a row override (`{ ...wf, id: workflowId }`) because flows are keyed by `workflowId` in the service layer. Never compare `ownerId` directly.
- `FlowReviewService.requestPublishReview` allows editors to publish; `setPublishState` still filters by the row owner, so co-builders publish/pass the owner id (see `publishFlow`/`unpublishFlowAction`). Delete requires admin.
- `lib/actions/workflows.ts`: `getFlowAction` returns `isOwner: canEdit` (edit controls for co-builders), `saveWorkflowAction` authorizes `update` and saves under the existing owner id, `unpublishFlowAction` authorizes `update`, `deleteWorkflowAction` authorizes `delete`.
- `listFlowMarketplaceSecure`/`getFlowPluginSecure` include private flows shared with the caller via `listAccessibleForeignObjectIds` + `canAccessObject`.
- `lib/services/resource-collaboration.ts` resolves flow titles/owners via `table.workflowId`; `listFlows` (REST) unions foreign ids through `WorkflowDbService.getByWorkflowId`.
- `listWorkflowsAction` (FlowsDrawer) merges `listAccessibleForeignObjectIds({kind:'flow'})` + `listByWorkflowIds`, so shared flows are listed for co-builders.
- UI: `FlowDetailDrawer` header renders `<CollaboratorsButton resourceType="flow" resourceId={local.id} />`; the `/flows` detail panel also has a Share action opening the generic share drawer with `resourceType:'flow'`.
- Revoking from the share drawer goes through `revokePermissionSecure` → `removeCollaborator` (owner/admin). Its previous `assertCanManageResource` flow branch queried `workflows.id`, which never matched a workflowId — keep flow lookups keyed by `workflowId`.
