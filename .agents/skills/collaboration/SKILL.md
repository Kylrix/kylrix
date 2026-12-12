# Collaboration — Universal Resource Sharing

One invite/accept/remove pipeline for every resource kind, backed by the polymorphic `collaborators` table. No per-entity sharing tables. New invitations land in the recipient's direct inbox **and** mailbox (`notifyUser` channel `email`); permission-only adjustments stay silent and never require re-acceptance.

## Non-negotiables

1. **Why is this resource valid?** The physical table is `collaborators` (`resource_id`, `resource_type`, `user_id`, `permission`, `status`, `accepted`). Never create per-kind share columns.
2. **`workspace_members` is not a sharing mechanism.** It is a vestigial Appwrite-era table with no writer. It must never grant workspace visibility (see `listWorkspacesTurso`), workspace reads (`getWorkspaceTurso`), thread parent access, or form-submission access. Treating it as membership leaked other accounts' workspaces (and their objects) onto shared devices. Only `collaborators` grants access; `workspace_objects` rows record placement, not permission.
3. **Canonical resource types** — always normalize before storage/query:
   `idea→note`, `task→goal`, `secret→vault`, `credential→vault`, `project→workspace`, `workflow→flow`, `agentsession→agent_session`, `session→agent_session`.
   Supported: `note`, `goal`, `event`, `form`, `vault`, `totp`, `workspace`, `flow`, `agent_session`.
4. **Look collaborators up by `resource_id` only.** Resource ids are globally unique ULIDs and legacy writers used three different `resource_type` vocabularies (`project`/`workspace`, `task`/`goal`, `secret`/`vault`). Adding a type filter to reads silently hides real collaborators; the query layer has no OR/IN over resourceType anyway. Write canonical types, read by id.
5. **Pending ≠ access.** `verifyResourcePermissionSecure` (`lib/actions/secure-ops/shared.ts`) ignores invites with status `pending`/`declined`/`revoked`, and treats `accepted === false` as no access unless `status === 'accepted'`. Do not regress this.
6. **Owner detection** is field-order based: `userId || creatorId || ownerId` on the resource row.
7. **Manage rights**: owner, or a collaborator whose permission is `admin`. Viewers/editors cannot invite or remove others. Self-leave is always allowed.
8. **Permission vocabulary**: `viewer` | `editor` | `admin` at the API surface; legacy `read`/`write` are still mapped in the permission checker (`read→viewer`, `write→editor`).

## Module map

| Layer | File |
|---|---|
| Service (DB + inbox/email notify) | `lib/services/resource-collaboration.ts` |
| Server actions (`'use server'`) | `lib/actions/collaboration.ts` |
| UI popover | `components/collaboration/CollaboratorsButton.tsx` |
| Detail drawer wiring | `components/objects/ObjectDetailShell.tsx` (`COLLABORATOR_TYPE`) |
| REST v1 | `lib/api/v1/dispatch.ts` → `a === S.collaborators && !b` |
| MCP tools | `lib/mcp/dispatch.ts` handlers + `lib/mcp/tool-catalog.ts` entries |
| Scopes | `lib/api/scopes.ts` (`collaborators:read`, `collaborators:write`) |
| JSON schemas | `sdk/contracts/collaboration.ts` |

⚠️ `lib/services/collaboration.ts` is a **different** module: the RxDB `CollaborationService` (CRDT note replication). Never overwrite it with resource sharing code; imports for sharing must target `resource-collaboration`.

## REST surface (`/api/v1/collaborators`)

- `GET ?resourceType=&resourceId=` → `{ collaborators, canManage }` (caller must be owner or an existing collaborator).
- `GET` without params → `{ shared: [...] }` — everything shared with the caller, including pending invites and titles.
- `POST { resourceType, resourceId, targetUserId, permission }` → invite (owner/admin only, recipient profile must exist).
- `PATCH|PUT { resourceType, resourceId, accept }` → accept/decline.
- `DELETE { resourceType, resourceId, targetUserId }` → remove (or self-leave).

Scope requirements: reads need `collaborators:read`; mutations need `collaborators:write`.

## MCP tools

`list_collaborators`, `invite_collaborator`, `remove_collaborator`, `respond_to_collaboration_invite`, `list_shared_with_me`. Input schemas live in `sdk/contracts/collaboration.ts`; `MCP_COLLAB_LIST_INPUT` is an alias of `MCP_COLLAB_RESOURCE_INPUT` (catalog imports the former).

## Inbox notifications

`notifyInbox(actorId, recipientId, text)`:
1. Finds an existing `direct` conversation whose `participants` JSON is exactly `[actorId, recipientId]` (scans up to 2000 direct rows).
2. Otherwise creates one via `createConversationTransactionalInternal`.
3. Posts with `createMessageInternal({ type: 'collaboration' })` and updates `lastMessage*` fields on the conversation.

Failures are swallowed with a console warning — sharing must still succeed if the inbox write fails.

## Adding a new shareable resource kind

1. Add the table to `RESOURCE_TABLES` (alias entries → same table).
2. Add any alias → canonical mapping in `CANONICAL_TYPE`.
3. Add the kind to `COLLABORATOR_TYPE` in `ObjectDetailShell.tsx` if it renders through the shared detail shell.
4. No migration needed — `collaborators` is polymorphic.

## Universal object access (REST/MCP + UI)

Everything is an object: collaboration grants apply identically to notes, goals, events, forms, flows, vault metadata, agent sessions and workspaces, in personal and shared scopes.

- **Single oracle**: `lib/access/object-access.ts` (`canAccessObject`, `assertObjectAccess`, `listAccessibleForeignObjectIds`). REST `ApiResources` and server actions must call it instead of comparing `userId` directly.
- **Inheritance order**: owner → direct collaborator on the object → collaborator on the containing workspace → collaborator on the owner's **personal** workspace (for unlinked objects) → public/guest read.
- **Personal workspace is a real workspace row** (`workspaces.id === ownerId`). Its collaborator rows grant access to the owner's unlinked objects, so personal workspace gets the same share/settings surface as any other. Never special-case `isPersonal` out of sharing UI.
- **Vault/TOTP**: encrypted fields are sealed under the owner MEK. Role mapping is the same as every other object: viewer reads/pulls, editor updates, admin deletes. Decryption goes through **server-side owner escrow** (`resolveOwnerEscrowMek` in `lib/api/resources.ts`), which only exists for managed keychains. Personal (unmanaged) owners cannot hand out decryption this way: shared readers/editors get `403 owner_key_required` instead of ciphertext being re-sealed under the wrong key. Never let a collaborator's own MEK re-seal an owner row.
- **Secrets inherit workspace roles, not personal-workspace roles.** `canAccessObject` resolves workspace-linked vault rows like any other kind, but `NO_PERSONAL_INHERITANCE` keeps unlinked personal vault/TOTP rows private even when the owner shares their personal workspace. `listAccessibleForeignObjectIds` follows the same split.
- **Flows co-build**: use `collaborators` with `resourceType:'flow'`; editors may run and publish (`FlowReviewService` checks `canAccessObject(...,'update')`), admins may delete.
- **Agent sessions**: `resourceType:'agent_session'`; viewers read messages/checkpoints, editors post messages and checkpoints, admins rename/delete. Shared sessions must appear in `listAgentSessionsSecure`/REST lists.
- `agent_session` maps to `schema.agenticSessions` in `lib/workspaces/workspace-payloads.ts` table aliases and in `lib/actions/secure-ops/permissions.ts`.

## Gotchas

- `listSharedWithMe` resolves titles per type (flows by `workflowId`, everything else by `id`); unknown types are skipped silently.
- `revokePermissionSecure` delegates to `removeCollaborator`, so owners **and** accepted admin collaborators can remove people for every kind. Flow resource ids are public `workflowId`s — never query `workflows.id` with them.
- Pending invitations to individual objects (notes, flows, sessions…) are listed and accepted in Settings → Agent Workspace (`WorkspaceTab` → “Shared With You”), which calls `respondToCollaborationInviteSecure`. UI sharing through `grantPermissionSecure` still auto-accepts; API/MCP invites land pending.
- Inviting an already-accepted collaborator with the same permission does **not** re-notify (`alreadyCollaborator: true` returned).
- Adjusting an accepted collaborator's permission keeps `status='accepted'`/`accepted=true`. Never bounce them back to pending: only genuinely new recipients or pending invites notify.
- Direct adds (`grantPermissionSecure`) delegate to `inviteCollaborator({ autoAccept: true })`; `skipEmail: true` marks a permission tweak and suppresses inbox/email.
- Invite emails for workspaces point at `/workspace/<id>/<inviteCode>` (minted by `ensureWorkspaceInviteCodeSecure`); without a code the CTA falls back to `/settings?tab=workspace` where pending invites are listed via `listSharedWithMeSecure`.
- Invite codes are server-minted only. UI must `await ensureWorkspaceInviteCodeSecure` / `rotateWorkspaceInviteCodeSecure` and copy the returned `inviteCode`; locally generated codes are invalid because the server never stored them.
- `/workspace/:id/:inviteCode` must stay reachable: `next.config.js` must never redirect `/workspace/:projectId/:path+` to the workspace root, and legacy aliases must forward the subpath.

## Plan seat caps (2026-12)

- **There is no native team creation.** Collaboration means adding people to specific objects and workspaces; Settings has no Teams tab and no `create team` surface. `components/settings/TeamsTab.tsx` and `lib/actions/teams.ts` were deleted — do not resurrect them. Workspace collaboration lives in Settings → Agent Workspace (`WorkspaceTab`) and per-object sharing via `CollaboratorsButton`.
- **Audit Logs** (Settings → Audit Logs, `components/settings/AuditLogsTab.tsx`) is a standalone **Teams/Org-only** tab. `listTeamAuditEvents` returns `upgrade_required` for non-admins without `uiTier` TEAMS/ORG; admins and self-hosted installs bypass the tier check but keep workspace scoping. **LIFETIME is Pro-equivalent, not Teams** — never include it in Teams/audit gates.
- Public share links are **unrestricted on every plan** — never gate `ShareLockButton`, `AccessControlMenuItems`, or the share drawer on `hasPaidKylrixPlan`.
- Explicit collaborators are capped per resource/workspace in `inviteCollaborator` (`lib/services/resource-collaboration.ts`) using `maxExternalCollaboratorsForTier` from `lib/entitlements/limits.ts`: Free 3 total (owner + 2), Pro 5 total (owner + 4), Teams unlimited. Owner holds one seat.
- Pending invites hold a seat; `declined` and `revoked` rows do not. Re-inviting the same target is allowed even when full.
- Seats bill to the **resource owner's** tier (`resolveActorBillingTier(ownerId)`), not the inviter's.
