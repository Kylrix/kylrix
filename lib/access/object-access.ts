import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { getWorkspaceKindAliases } from '@/lib/workspaces/workspace-payloads';

/**
 * Single authorization oracle for every object Kylrix stores.
 *
 * Access is derived in one order:
 *   1. owner fields on the row
 *   2. direct collaborator on the row
 *   3. accepted collaborator on the object's workspace
 *   4. accepted collaborator on the owner's personal agent workspace
 *   5. public/guest read
 *
 * Personal workspaces are real workspace rows (`id === ownerId`) and accept
 * collaborators like any other workspace, so a shared personal workspace makes
 * that person's unlinked objects accessible without a data migration.
 */

export const OBJECT_KINDS = [
  'note',
  'goal',
  'event',
  'form',
  'vault',
  'totp',
  'flow',
  'agent_session',
  'workspace',
] as const;

export type ObjectKind = (typeof OBJECT_KINDS)[number];
export type AccessAction = 'read' | 'update' | 'delete';
export type CollaboratorPermission = 'viewer' | 'editor' | 'admin';

const TABLES: Record<ObjectKind, any> = {
  note: schema.ideas,
  goal: schema.goals,
  event: schema.events,
  form: schema.forms,
  vault: schema.vaultItems,
  totp: schema.totpSecrets,
  flow: schema.workflows,
  agent_session: schema.agenticSessions,
  workspace: schema.workspaces,
};

// Secrets inherit team roles when they are linked to a workspace (viewer reads,
// editor updates, admin deletes). They do NOT inherit from the owner's personal
// workspace: unlinked personal vault rows stay private to the owner.
const NO_PERSONAL_INHERITANCE = new Set<ObjectKind>(['vault', 'totp']);

const RESOURCE_TYPE_TO_KIND: Record<string, ObjectKind> = {
  idea: 'note',
  note: 'note',
  goal: 'goal',
  task: 'goal',
  event: 'event',
  form: 'form',
  secret: 'vault',
  credential: 'vault',
  vault: 'vault',
  totp: 'totp',
  workflow: 'flow',
  flow: 'flow',
  agentsession: 'agent_session',
  session: 'agent_session',
  agent_session: 'agent_session',
  project: 'workspace',
  workspace: 'workspace',
};

export function normalizeCollaboratorPermission(value: unknown): CollaboratorPermission {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'admin' || raw === 'owner' || raw === 'delete') return 'admin';
  if (raw === 'editor' || raw === 'write' || raw === 'update' || raw === 'member') return 'editor';
  return 'viewer';
}

export function permissionAllows(permission: CollaboratorPermission | null, action: AccessAction): boolean {
  if (!permission) return false;
  if (action === 'read') return true;
  if (action === 'update') return permission === 'editor' || permission === 'admin';
  return permission === 'admin';
}

export function objectOwnerId(row: Record<string, any> | null | undefined): string | null {
  if (!row) return null;
  const owner = row.userId || row.ownerId || row.creatorId || null;
  return owner ? String(owner) : null;
}

function isAcceptedCollaborator(row: Record<string, any>): boolean {
  const status = String(row.status || '').trim().toLowerCase();
  if (status === 'pending' || status === 'declined' || status === 'revoked') return false;
  if (row.expiresAt && new Date(String(row.expiresAt)).getTime() < Date.now()) return false;
  if (row.accepted === false || Number(row.accepted) === 0) return status === 'accepted';
  return true;
}

export function isAcceptedCollaboratorRow(row: Record<string, any>): boolean {
  return isAcceptedCollaborator(row);
}

export function objectKindForResourceType(resourceType: unknown): ObjectKind | null {
  const key = String(resourceType || '').trim().toLowerCase();
  return RESOURCE_TYPE_TO_KIND[key] || null;
}

export async function loadObjectRow(kind: ObjectKind, id: string): Promise<Record<string, any> | null> {
  const table = TABLES[kind];
  if (!table || !id) return null;
  try {
    const rows = await db.select().from(table).where(eq(table.id, id)).limit(1);
    return (rows[0] as Record<string, any>) || null;
  } catch {
    return null;
  }
}

async function collaboratorRole(resourceId: string, actorId: string): Promise<CollaboratorPermission | null> {
  if (!resourceId || !actorId) return null;
  try {
    const rows = await db
      .select()
      .from(schema.collaborators)
      .where(and(eq(schema.collaborators.resourceId, resourceId), eq(schema.collaborators.userId, actorId)))
      .limit(10);
    const accepted = rows.find((row) => isAcceptedCollaborator(row as any));
    return accepted ? normalizeCollaboratorPermission(accepted.permission) : null;
  } catch {
    return null;
  }
}

async function workspaceRole(workspaceId: string, actorId: string): Promise<CollaboratorPermission | null> {
  if (!workspaceId) return null;
  const workspace = await loadObjectRow('workspace', workspaceId);
  if (!workspace) return null;
  if (objectOwnerId(workspace) === actorId) return 'admin';
  return collaboratorRole(workspaceId, actorId);
}

export function isPersonalWorkspaceRow(row: Record<string, any> | null | undefined): boolean {
  if (!row) return false;
  const owner = objectOwnerId(row);
  return Boolean(owner && String(row.id || row.$id || '') === owner);
}

export async function canAccessObject(input: {
  actorId: string;
  kind: ObjectKind;
  id: string;
  action: AccessAction;
  row?: Record<string, any> | null;
}): Promise<boolean> {
  const { actorId, kind, id, action } = input;
  if (!actorId || !id) return false;
  const row = input.row !== undefined ? input.row : await loadObjectRow(kind, id);
  if (!row) return false;

  const ownerId = objectOwnerId(row);
  if (ownerId && ownerId === actorId) return true;

  if (kind === 'workspace') {
    if (row.isPublic === true && action === 'read') return true;
    const role = await collaboratorRole(id, actorId);
    if (permissionAllows(role, action)) return true;
    // A personal workspace is addressable by its owner id; direct shares to a
    // personal workspace are the same collaborator row as any other workspace.
    if (ownerId && ownerId !== actorId) {
      const personalRole = await collaboratorRole(ownerId, actorId);
      if (personalRole && String(row.id) === ownerId) return permissionAllows(personalRole, action);
    }
    return false;
  }

  const direct = await collaboratorRole(id, actorId);
  if (permissionAllows(direct, action)) return true;

  const workspaceId = String(row.workspaceId || row.projectId || '').trim();
  if (workspaceId) {
    const role = await workspaceRole(workspaceId, actorId);
    if (permissionAllows(role, action)) return true;
  }

  // Join-only rows (legacy or attach-then-move) may not carry workspaceId on
  // the row itself; fall back to workspace_objects placement.
  if (!workspaceId) {
    try {
      const joins = await db
        .select({ workspaceId: schema.workspaceObjects.workspaceId })
        .from(schema.workspaceObjects)
        .where(
          and(
            eq(schema.workspaceObjects.entityId, id),
            inArray(schema.workspaceObjects.entityKind, getWorkspaceKindAliases(kind)),
          ),
        )
        .limit(5);
      for (const join of joins) {
        const role = await workspaceRole(String(join.workspaceId), actorId);
        if (permissionAllows(role, action)) return true;
      }
    } catch {}
  }

  // Personal agent workspace inheritance: unlinked objects belong to the
  // owner's personal workspace, whose id is the owner id. Secrets opt out.
  if (!workspaceId && ownerId && ownerId !== actorId && !NO_PERSONAL_INHERITANCE.has(kind)) {
    const personalRole = await collaboratorRole(ownerId, actorId);
    if (permissionAllows(personalRole, action)) return true;
  }

  if (action === 'read' && (row.isPublic === true || row.isGuest === true || row.isPublished === true)) {
    return true;
  }

  return false;
}

export async function assertObjectAccess(input: {
  actorId: string;
  kind: ObjectKind;
  id: string;
  action: AccessAction;
  row?: Record<string, any> | null;
  message?: string;
}): Promise<Record<string, any>> {
  const row = input.row !== undefined ? input.row : await loadObjectRow(input.kind, input.id);
  if (!row || !(await canAccessObject({ ...input, row }))) {
    const err = new Error(input.message || `${input.kind.replace('_', ' ')} not found`);
    (err as any).status = 404;
    (err as any).code = 'not_found';
    throw err;
  }
  return row;
}

/** Workspace ids (including the owner's personal workspace) an actor can edit. */
export async function listEditableWorkspaceIds(actorId: string): Promise<Set<string>> {
  const ids = new Set<string>([actorId]);
  try {
    const rows = await db
      .select()
      .from(schema.collaborators)
      .where(eq(schema.collaborators.userId, actorId));
    for (const row of rows) {
      if (!isAcceptedCollaborator(row as any)) continue;
      const role = normalizeCollaboratorPermission(row.permission);
      if (role === 'editor' || role === 'admin') ids.add(String(row.resourceId));
    }
  } catch {}
  return ids;
}

/**
 * Ids of objects the actor can read but does not own: direct collaborators,
 * workspace collaborators via workspace_objects, and collaborators on the
 * owner's personal workspace (which owns that person's unlinked objects).
 * List endpoints union these with the actor's own rows.
 */
export async function listAccessibleForeignObjectIds(input: {
  actorId: string;
  kind: ObjectKind;
  limit?: number;
}): Promise<string[]> {
  const { actorId, kind } = input;
  const limit = Math.min(Math.max(input.limit || 200, 1), 500);
  if (!actorId) return [];
  const ids = new Set<string>();
  try {
    const rows = await db
      .select()
      .from(schema.collaborators)
      .where(eq(schema.collaborators.userId, actorId))
      .limit(500);
    const accepted = rows.filter((row) => isAcceptedCollaborator(row as any));

    for (const row of accepted) {
      if (objectKindForResourceType(row.resourceType) === kind && kind !== 'workspace') {
        ids.add(String(row.resourceId));
      }
    }

    const workspaceIds = accepted
      .filter((row) => objectKindForResourceType(row.resourceType) === 'workspace')
      .map((row) => String(row.resourceId));

    if (kind !== 'workspace') {
      for (const workspaceId of workspaceIds) {
        try {
          const joins = await db
            .select({ entityId: schema.workspaceObjects.entityId })
            .from(schema.workspaceObjects)
            .where(
              and(
                eq(schema.workspaceObjects.workspaceId, workspaceId),
                inArray(schema.workspaceObjects.entityKind, getWorkspaceKindAliases(kind)),
              ),
            )
            .limit(limit);
          for (const join of joins) ids.add(String(join.entityId));
        } catch {}
      }

      if (!NO_PERSONAL_INHERITANCE.has(kind)) {
        const table = TABLES[kind] as any;
        if (table) {
          for (const workspaceId of workspaceIds) {
            const workspace = await loadObjectRow('workspace', workspaceId);
            const ownerId = objectOwnerId(workspace);
            if (!workspace || !ownerId || String(workspace.id) !== ownerId) continue;
            const ownerField = table.userId ? table.userId : table.ownerId ? table.ownerId : table.creatorId;
            if (!ownerField) continue;
            try {
              const owned = await db.select().from(table).where(eq(ownerField, ownerId)).limit(limit);
              for (const row of owned as Record<string, any>[]) {
                const linked = String(row.workspaceId || row.projectId || '').trim();
                if (!linked) ids.add(String(row.id));
              }
            } catch {}
          }
        }
      }
    }
  } catch {}
  return Array.from(ids).slice(0, limit);
}

