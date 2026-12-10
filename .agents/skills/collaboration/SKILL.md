# Collaboration — Universal Resource Sharing

One invite/accept/remove pipeline for every resource kind, backed by the polymorphic `collaborators` table. No per-entity sharing tables, no email/Telegram delivery — notifications land in the Kylrix inbox (conversations/messages).

## Non-negotiables

1. **Why is this resource valid?** The physical table is `collaborators` (`resource_id`, `resource_type`, `user_id`, `permission`, `status`, `accepted`). Never create per-kind share columns.
2. **`workspace_members` is not a sharing mechanism.** It is a vestigial Appwrite-era table with no writer. It must never grant workspace visibility (see `listWorkspacesTurso`), workspace reads (`getWorkspaceTurso`), thread parent access, or form-submission access. Treating it as membership leaked other accounts' workspaces (and their objects) onto shared devices. Only `collaborators` grants access; `workspace_objects` rows record placement, not permission.
3. **Canonical resource types** — always normalize before storage/query:
   `idea→note`, `task→goal`, `secret→vault`, `credential→vault`, `project→workspace`, `workflow→flow`.
   Supported: `note`, `goal`, `event`, `form`, `vault`, `workspace`, `flow`.
4. **Pending ≠ access.** `verifyResourcePermissionSecure` (`lib/actions/secure-ops/shared.ts`) ignores invites with status `pending`/`declined`/`revoked`, and treats `accepted === false` as no access unless `status === 'accepted'`. Do not regress this.
5. **Owner detection** is field-order based: `userId || creatorId || ownerId` on the resource row.
6. **Manage rights**: owner, or a collaborator whose permission is `admin`. Viewers/editors cannot invite or remove others. Self-leave is always allowed.
7. **Permission vocabulary**: `viewer` | `editor` | `admin` at the API surface; legacy `read`/`write` are still mapped in the permission checker (`read→viewer`, `write→editor`).

## Module map

| Layer | File |
|---|---|
| Service (DB + inbox notify) | `lib/services/resource-collaboration.ts` |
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
3. Add `resolveCollaboratorTypeFilter` mapping in `lib/actions/secure-ops/shared.ts` if the tableId differs.
4. Add the kind to `COLLABORATOR_TYPE` in `ObjectDetailShell.tsx` if it renders through the shared detail shell.
5. No migration needed — `collaborators` is polymorphic.

## Gotchas

- `listSharedWithMe` resolves titles with `inArray(table.id, ids)` per type; unknown types are skipped silently.
- Inviting an already-accepted collaborator with the same permission does **not** re-notify (`alreadyCollaborator: true` returned).
- Re-inviting with a different permission resets `status` to `pending` and `accepted` to `false` — access is revoked until they accept again.

## Plan seat caps (2026-12)

- Public share links are **unrestricted on every plan** — never gate `ShareLockButton`, `AccessControlMenuItems`, or the share drawer on `hasPaidKylrixPlan`.
- Explicit collaborators are capped per resource/workspace in `inviteCollaborator` (`lib/services/resource-collaboration.ts`) using `maxExternalCollaboratorsForTier` from `lib/entitlements/limits.ts`: Free 3 total (owner + 2), Pro 5 total (owner + 4), Teams unlimited. Owner holds one seat.
- Pending invites hold a seat; `declined` and `revoked` rows do not. Re-inviting the same target is allowed even when full.
- Seats bill to the **resource owner's** tier (`resolveActorBillingTier(ownerId)`), not the inviter's.
