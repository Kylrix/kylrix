'use server';

import * as shared from './shared';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, and, or } from 'drizzle-orm';
import { PermissionChangeInput } from './shared';
import { ulid } from '@/lib/utils/ulid';

const { getActor } = shared;

/** Sharing changes require ownership of the underlying resource. */
async function assertCanManageResource(userId: string, resourceType: string, resourceId: string) {
  const kind = String(resourceType || '').toLowerCase();
  if (kind === 'note' || kind === 'idea') {
    const rows = await db.select({ userId: schema.notes.userId }).from(schema.notes)
      .where(eq(schema.notes.id, resourceId)).limit(1);
    if (rows[0]?.userId === userId) return;
  } else if (kind === 'task' || kind === 'goal') {
    const rows = await db.select({ userId: schema.goals.userId }).from(schema.goals)
      .where(eq(schema.goals.id, resourceId)).limit(1);
    if (rows[0]?.userId === userId) return;
  } else if (kind === 'event') {
    const rows = await db.select({ userId: schema.events.userId, creatorId: schema.events.creatorId }).from(schema.events)
      .where(eq(schema.events.id, resourceId)).limit(1);
    if (rows[0]?.userId === userId || rows[0]?.creatorId === userId) return;
  } else if (kind === 'vault' || kind === 'secret' || kind === 'credential') {
    const rows = await db.select({ userId: schema.vaultItems.userId }).from(schema.vaultItems)
      .where(eq(schema.vaultItems.id, resourceId)).limit(1);
    if (rows[0]?.userId === userId) return;
  } else if (kind === 'totp') {
    const rows = await db.select({ userId: schema.totpSecrets.userId }).from(schema.totpSecrets)
      .where(eq(schema.totpSecrets.id, resourceId)).limit(1);
    if (rows[0]?.userId === userId) return;
  } else if (kind === 'flow' || kind === 'workflow') {
    const rows = await db
      .select({ ownerId: schema.workflows.ownerId })
      .from(schema.workflows)
      .where(
        or(
          eq(schema.workflows.workflowId, resourceId),
          eq(schema.workflows.id, resourceId),
        ),
      )
      .limit(1);
    if (rows[0]?.ownerId === userId) return;
  } else if (kind === 'agent_session' || kind === 'agentsession' || kind === 'session') {
    const rows = await db.select({ userId: schema.agenticSessions.userId }).from(schema.agenticSessions)
      .where(eq(schema.agenticSessions.id, resourceId)).limit(1);
    if (rows[0]?.userId === userId) return;
  } else if (kind === 'project' || kind === 'workspace' || kind === 'form') {
    const projects = await db
      .select({ creatorId: schema.projects.creatorId, ownerId: schema.projects.ownerId })
      .from(schema.projects)
      .where(eq(schema.projects.id, resourceId))
      .limit(1);
    const projectOwner = projects[0]?.ownerId || projects[0]?.creatorId;
    if (projectOwner && projectOwner === userId) return;
    const forms = await db
      .select({ userId: schema.forms.userId, creatorId: schema.forms.creatorId })
      .from(schema.forms)
      .where(eq(schema.forms.id, resourceId))
      .limit(1);
    const formOwner = forms[0]?.userId || forms[0]?.creatorId;
    if (formOwner && formOwner === userId) return;
  }
  throw new Error('Forbidden');
}

export async function grantPermissionSecure(input: PermissionChangeInput) {
  const requester = await getActor(input.jwt);
  if (!requester) {
    throw new Error('Unauthorized');
  }

  const { inviteCollaborator } = await import('@/lib/services/resource-collaboration');
  const permission =
    input.permission === 'admin' || input.permission === 'editor' ? input.permission : 'viewer';

  // One pipeline for add and update: accepted collaborators keep their access
  // on a permission tweak (no re-accept), and new recipients get notified.
  const result = await inviteCollaborator({
    actorId: requester.$id,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    targetUserId: input.targetUserId,
    permission,
    autoAccept: true,
    silent: Boolean(input.skipEmail),
  });

  if (result.success) return { success: true };

  // Resource kinds without a canonical table mapping (e.g. huddles, calls)
  // keep the historical direct-grant behaviour.
  if (result.error === 'Resource not found') {
    await assertCanManageResource(requester.$id, input.resourceType, input.resourceId).catch(() => {
      throw new Error('Forbidden');
    });
    const existing = await db
      .select()
      .from(schema.collaborators)
      .where(and(
        eq(schema.collaborators.resourceId, input.resourceId),
        eq(schema.collaborators.userId, input.targetUserId),
      ))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(schema.collaborators)
        .set({ permission, status: 'accepted', accepted: true })
        .where(eq(schema.collaborators.id, existing[0].id));
    } else {
      await db.insert(schema.collaborators).values({
        id: ulid(),
        resourceId: input.resourceId,
        resourceType: input.resourceType,
        userId: input.targetUserId,
        permission,
        inviterId: requester.$id,
        status: 'accepted',
        accepted: true,
        invitedAt: new Date().toISOString(),
      });
    }
    return { success: true };
  }

  return { success: false, error: result.error || 'Failed to add collaborator' };
}

export async function revokePermissionSecure(input: {
  resourceId: string;
  resourceType: string;
  targetUserId: string;
  jwt?: string;
}) {
  const requester = await getActor(input.jwt);
  if (!requester) throw new Error('Unauthorized');
  // One pipeline for every object kind: owners and admin collaborators can
  // remove people, and flow ids resolve through their public workflow id.
  const { removeCollaborator } = await import('@/lib/services/resource-collaboration');
  const result = await removeCollaborator({
    actorId: requester.$id,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    targetUserId: input.targetUserId,
  });
  if (!result.success) throw new Error(result.error || 'Forbidden');
  return { success: true };
}

export async function getResourceCollaboratorsSecure(input: {
  resourceId: string;
  resourceType: string;
  jwt?: string;
}) {
  const requester = await getActor(input.jwt);
  if (!requester) throw new Error('Unauthorized');
  let canView = false;
  try {
    await assertCanManageResource(requester.$id, input.resourceType, input.resourceId);
    canView = true;
  } catch {}
  if (!canView) {
    const ownRow = await db
      .select({ id: schema.collaborators.id })
      .from(schema.collaborators)
      .where(and(
        eq(schema.collaborators.resourceId, input.resourceId),
        eq(schema.collaborators.userId, requester.$id),
      ))
      .limit(1);
    if (ownRow.length === 0) throw new Error('Forbidden');
  }

  try {
    const rows = await db
      .select()
      .from(schema.collaborators)
      .where(eq(schema.collaborators.resourceId, input.resourceId));

    const { UsersService } = await import('@/lib/services/users');
    const collaborators = await Promise.all(
      rows.map(async (collab) => {
        const p = await UsersService.getProfileById(collab.userId);
        if (!p) return null;
        return {
          $id: p.$id,
          userId: p.userId || p.$id,
          username: p.username,
          displayName: p.displayName,
          avatar: p.avatar || null,
          permissionLevel: collab.permission,
          status: collab.status,
          accepted: Boolean(collab.accepted),
        };
      })
    );

    return { collaborators: collaborators.filter(Boolean) };
  } catch {
    return { collaborators: [] };
  }
}

export async function addProjectCollaboratorSecure(projectId: string, targetUserId: string, permissionLevel: string = 'viewer', jwt?: string) {
  return grantPermissionSecure({
    userId: targetUserId,
    resourceId: projectId,
    resourceType: 'project',
    resourceTitle: 'Project',
    targetUserId,
    permission: permissionLevel as any,
    actorName: 'User',
    jwt,
  });
}

export async function removeProjectCollaboratorSecure(projectId: string, targetUserId: string, jwt?: string) {
  return revokePermissionSecure({
    resourceId: projectId,
    resourceType: 'project',
    targetUserId,
    jwt,
  });
}

export async function addFormCollaboratorSecure(formId: string, targetUserId: string, permissionLevel: string = 'viewer', jwt?: string) {
  return grantPermissionSecure({
    userId: targetUserId,
    resourceId: formId,
    resourceType: 'form',
    resourceTitle: 'Form',
    targetUserId,
    permission: permissionLevel as any,
    actorName: 'User',
    jwt,
  });
}

export async function removeFormCollaboratorSecure(formId: string, targetUserId: string, jwt?: string) {
  return revokePermissionSecure({
    resourceId: formId,
    resourceType: 'form',
    targetUserId,
    jwt,
  });
}
