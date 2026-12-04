'use server';

import { getActor } from '@/lib/actions/secure-ops';
import {
  inviteCollaborator,
  listResourceCollaborators,
  listSharedWithMe,
  removeCollaborator,
  respondToInvite,
  type CollabPermission,
} from '@/lib/services/resource-collaboration';

async function requireActor(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor?.$id) throw new Error('Unauthorized');
  return actor;
}

export async function listResourceCollaboratorsSecure(input: {
  resourceType: string;
  resourceId: string;
  jwt?: string;
}) {
  try {
    const actor = await requireActor(input.jwt);
    const data = await listResourceCollaborators({
      actorId: actor.$id,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
    });
    return { success: true as const, ...data };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to load collaborators', collaborators: [], canManage: false };
  }
}

export async function inviteResourceCollaboratorSecure(input: {
  resourceType: string;
  resourceId: string;
  targetUserId: string;
  permission?: CollabPermission;
  jwt?: string;
}) {
  try {
    const actor = await requireActor(input.jwt);
    const result = await inviteCollaborator({
      actorId: actor.$id,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      targetUserId: input.targetUserId,
      permission: input.permission,
    });
    return result;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to invite collaborator' };
  }
}

export async function removeResourceCollaboratorSecure(input: {
  resourceType: string;
  resourceId: string;
  targetUserId: string;
  jwt?: string;
}) {
  try {
    const actor = await requireActor(input.jwt);
    return await removeCollaborator({
      actorId: actor.$id,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      targetUserId: input.targetUserId,
    });
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to remove collaborator' };
  }
}

export async function respondToCollaborationInviteSecure(input: {
  resourceType: string;
  resourceId: string;
  accept: boolean;
  jwt?: string;
}) {
  try {
    const actor = await requireActor(input.jwt);
    return await respondToInvite({
      actorId: actor.$id,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      accept: input.accept,
    });
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to respond to invite' };
  }
}

export async function listSharedWithMeSecure(jwt?: string) {
  try {
    const actor = await requireActor(jwt);
    const data = await listSharedWithMe(actor.$id);
    return { success: true as const, data };
  } catch (err: any) {
    return { success: false as const, error: err?.message || 'Failed to load shared resources', data: [] };
  }
}
