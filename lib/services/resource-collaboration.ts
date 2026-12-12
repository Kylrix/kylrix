import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import {
  createConversationTransactionalInternal,
  createMessageInternal,
} from '@/lib/services/internal/chat';
import { UsersService } from '@/lib/services/users';
import { getProductName } from '@/lib/config/product';
import { recordTeamAuditEvent } from '@/lib/services/internal/team-audit';

/**
 * Universal collaboration layer.
 * Collaborators attach to any resource via the polymorphic `collaborators`
 * table (resource_type + resource_id), so notes, goals, events, forms, vault
 * items, flows and workspaces all share one invite/accept/remove pipeline.
 * Notifications go to the Kylrix inbox only — never email/Telegram directly.
 */

export type CollabPermission = 'viewer' | 'editor' | 'admin';

const RESOURCE_TABLES: Record<string, any> = {
  note: schema.ideas,
  idea: schema.ideas,
  goal: schema.goals,
  task: schema.goals,
  event: schema.events,
  form: schema.forms,
  vault: schema.vaultItems,
  secret: schema.vaultItems,
  credential: schema.vaultItems,
  workspace: schema.workspaces,
  project: schema.workspaces,
  flow: schema.workflows,
  workflow: schema.workflows,
};

const CANONICAL_TYPE: Record<string, string> = {
  idea: 'note',
  task: 'goal',
  secret: 'vault',
  credential: 'vault',
  project: 'workspace',
  workflow: 'flow',
};

export function normalizeCollabResourceType(resourceType: string): string {
  const key = String(resourceType || '').trim().toLowerCase();
  return CANONICAL_TYPE[key] || key;
}

function normalizePermission(value: unknown): CollabPermission {
  return value === 'admin' || value === 'editor' || value === 'viewer' ? value : 'viewer';
}

type ResolvedResource = { title: string; ownerId: string | null };

async function resolveResource(resourceType: string, resourceId: string): Promise<ResolvedResource | null> {
  const table = RESOURCE_TABLES[resourceType];
  if (!table) return null;
  try {
    const rows = await db.select().from(table).where(eq(table.id, resourceId)).limit(1);
    const row: any = rows[0];
    if (!row) return null;
    const ownerId = row.userId || row.creatorId || row.ownerId || null;
    const title = row.title || row.name || '';
    return { title: String(title || ''), ownerId: ownerId ? String(ownerId) : null };
  } catch {
    return null;
  }
}

async function getCollaboratorRow(resourceId: string, userId: string) {
  const rows = await db
    .select()
    .from(schema.collaborators)
    .where(
      and(eq(schema.collaborators.resourceId, resourceId), eq(schema.collaborators.userId, userId)),
    )
    .limit(1);
  return rows[0] || null;
}

async function findDirectConversation(actorId: string, recipientId: string): Promise<string | null> {
  const rows = await db
    .select({ id: schema.conversations.id, participants: schema.conversations.participants })
    .from(schema.conversations)
    .where(eq(schema.conversations.type, 'direct'))
    .limit(2000);
  for (const row of rows) {
    let parts: string[] = [];
    try {
      const parsed = row.participants ? JSON.parse(row.participants) : [];
      parts = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      continue;
    }
    if (parts.length === 2 && parts.includes(actorId) && parts.includes(recipientId)) {
      return row.id;
    }
  }
  return null;
}

async function notifyInbox(actorId: string, recipientId: string, content: string): Promise<void> {
  try {
    let conversationId = await findDirectConversation(actorId, recipientId);
    if (!conversationId) {
      const created = await createConversationTransactionalInternal({
        actorId,
        participants: [actorId, recipientId],
        type: 'direct',
        isEncrypted: false,
        encryptionVersion: 'none',
      });
      conversationId = created.id;
    }
    const message = await createMessageInternal({
      conversationId,
      senderId: actorId,
      content,
      type: 'collaboration',
    });
    const now = new Date().toISOString();
    await db
      .update(schema.conversations)
      .set({
        lastMessageId: message.id,
        lastMessageAt: now,
        lastMessageText: content.slice(0, 280),
        lastMessageSenderId: actorId,
        updatedAt: now,
      })
      .where(eq(schema.conversations.id, conversationId));
  } catch (err: any) {
    console.warn('[collaboration] inbox notify failed:', err?.message || err);
  }
}

async function displayName(userId: string): Promise<string> {
  const profile = await UsersService.getProfileById(userId).catch(() => null);
  return profile?.displayName || profile?.username || 'A teammate';
}

export async function listResourceCollaborators(input: {
  actorId: string;
  resourceType: string;
  resourceId: string;
}) {
  const resourceType = normalizeCollabResourceType(input.resourceType);
  const resourceId = String(input.resourceId || '').trim();
  if (!resourceId) return { collaborators: [], canManage: false };

  const resource = await resolveResource(resourceType, resourceId);
  const isOwner = Boolean(resource?.ownerId && resource.ownerId === input.actorId);
  const selfRow = isOwner ? null : await getCollaboratorRow(resourceId, input.actorId);
  if (!isOwner && !selfRow) {
    return { collaborators: [], canManage: false };
  }

  const rows = await db
    .select()
    .from(schema.collaborators)
    .where(
      and(
        eq(schema.collaborators.resourceId, resourceId),
        eq(schema.collaborators.resourceType, resourceType),
      ),
    );

  const collaborators = await Promise.all(
    rows.map(async (row) => {
      const profile = await UsersService.getProfileById(row.userId).catch(() => null);
      return {
        userId: row.userId,
        displayName: profile?.displayName || profile?.username || `${row.userId.slice(0, 6)}…`,
        username: profile?.username || null,
        avatar: profile?.avatar || null,
        permission: normalizePermission(row.permission),
        status: row.status || 'pending',
        accepted: Boolean(row.accepted),
        invitedAt: row.invitedAt || null,
      };
    }),
  );

  const canManage = isOwner || normalizePermission(selfRow?.permission) === 'admin';
  return { collaborators, canManage };
}

export async function inviteCollaborator(input: {
  actorId: string;
  resourceType: string;
  resourceId: string;
  targetUserId: string;
  permission?: CollabPermission;
}): Promise<{ success: boolean; error?: string; alreadyCollaborator?: boolean }> {
  const resourceType = normalizeCollabResourceType(input.resourceType);
  const resourceId = String(input.resourceId || '').trim();
  const targetUserId = String(input.targetUserId || '').trim();
  const permission = normalizePermission(input.permission);

  if (!resourceId || !targetUserId) return { success: false, error: 'resourceId and targetUserId required' };
  if (targetUserId === input.actorId) return { success: false, error: 'You cannot invite yourself' };

  const resource = await resolveResource(resourceType, resourceId);
  if (!resource) return { success: false, error: 'Resource not found' };

  const isOwner = resource.ownerId === input.actorId;
  const selfRow = isOwner ? null : await getCollaboratorRow(resourceId, input.actorId);
  const canManage = isOwner || normalizePermission(selfRow?.permission) === 'admin';
  if (!canManage) return { success: false, error: 'Only the owner or an admin collaborator can invite' };

  // Collaboration is not plan-gated: any owner/admin can invite any number of
  // collaborators on any tier. Plans differentiate by request volume and
  // online AI agent access only.

  const profile = await UsersService.getProfileById(targetUserId).catch(() => null);
  if (!profile) return { success: false, error: 'Recipient not found' };

  const existing = await getCollaboratorRow(resourceId, targetUserId);
  const now = new Date().toISOString();
  let alreadyCollaborator = false;

  if (existing) {
    alreadyCollaborator =
      existing.status === 'accepted' && normalizePermission(existing.permission) === permission;
    await db
      .update(schema.collaborators)
      .set({
        resourceType,
        permission,
        inviterId: input.actorId,
        status: alreadyCollaborator ? existing.status : 'pending',
        accepted: alreadyCollaborator ? Boolean(existing.accepted) : false,
        invitedAt: existing.invitedAt || now,
      })
      .where(eq(schema.collaborators.id, existing.id));
  } else {
    await db.insert(schema.collaborators).values({
      id: ulid(),
      resourceId,
      resourceType,
      userId: targetUserId,
      permission,
      inviterId: input.actorId,
      status: 'pending',
      accepted: false,
      invitedAt: now,
    });
  }

  if (!alreadyCollaborator) {
    const inviterName = await displayName(input.actorId);
    const label = resource.title || resourceType;
    await notifyInbox(
      input.actorId,
      targetUserId,
      `${inviterName} shared “${label}” with you as ${permission}. Open ${getProductName()} to review it.`,
    );
  }

  void recordTeamAuditEvent({
    userId: input.actorId,
    action: existing ? 'collaborator.resend' : 'collaborator.invited',
    workspaceId: resourceType === 'workspace' ? resourceId : null,
    resourceType,
    resourceId,
    metadata: { targetUserId, permission, alreadyCollaborator },
  });

  return { success: true, alreadyCollaborator };
}

export async function removeCollaborator(input: {
  actorId: string;
  resourceType: string;
  resourceId: string;
  targetUserId: string;
}): Promise<{ success: boolean; error?: string }> {
  const resourceType = normalizeCollabResourceType(input.resourceType);
  const resourceId = String(input.resourceId || '').trim();
  const targetUserId = String(input.targetUserId || '').trim();
  if (!resourceId || !targetUserId) return { success: false, error: 'resourceId and targetUserId required' };

  if (targetUserId === input.actorId) {
    await db
      .delete(schema.collaborators)
      .where(
        and(
          eq(schema.collaborators.resourceId, resourceId),
          eq(schema.collaborators.resourceType, resourceType),
          eq(schema.collaborators.userId, input.actorId),
        ),
      );
    void recordTeamAuditEvent({
      userId: input.actorId,
      action: 'collaborator.removed',
      workspaceId: resourceType === 'workspace' ? resourceId : null,
      resourceType,
      resourceId,
      metadata: { targetUserId, self: true },
    });
    return { success: true };
  }

  const resource = await resolveResource(resourceType, resourceId);
  const isOwner = resource?.ownerId === input.actorId;
  const selfRow = isOwner ? null : await getCollaboratorRow(resourceId, input.actorId);
  if (!isOwner && normalizePermission(selfRow?.permission) !== 'admin') {
    return { success: false, error: 'Only the owner or an admin collaborator can remove people' };
  }

  await db
    .delete(schema.collaborators)
    .where(
      and(
        eq(schema.collaborators.resourceId, resourceId),
        eq(schema.collaborators.resourceType, resourceType),
        eq(schema.collaborators.userId, targetUserId),
      ),
    );
  void recordTeamAuditEvent({
    userId: input.actorId,
    action: 'collaborator.removed',
    workspaceId: resourceType === 'workspace' ? resourceId : null,
    resourceType,
    resourceId,
    metadata: { targetUserId },
  });
  return { success: true };
}

export async function respondToInvite(input: {
  actorId: string;
  resourceType: string;
  resourceId: string;
  accept: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const resourceType = normalizeCollabResourceType(input.resourceType);
  const resourceId = String(input.resourceId || '').trim();
  const row = await getCollaboratorRow(resourceId, input.actorId);
  if (!row) return { success: false, error: 'Invite not found' };

  await db
    .update(schema.collaborators)
    .set({
      resourceType,
      status: input.accept ? 'accepted' : 'declined',
      accepted: input.accept,
    })
    .where(eq(schema.collaborators.id, row.id));

  void recordTeamAuditEvent({
    userId: input.actorId,
    action: input.accept ? 'collaborator.joined' : 'collaborator.declined',
    workspaceId: resourceType === 'workspace' ? resourceId : null,
    resourceType,
    resourceId,
  });

  return { success: true };
}

export async function listSharedWithMe(actorId: string) {
  const rows = await db
    .select()
    .from(schema.collaborators)
    .where(eq(schema.collaborators.userId, actorId))
    .limit(200);

  const byType = new Map<string, string[]>();
  for (const row of rows) {
    const type = normalizeCollabResourceType(row.resourceType);
    const list = byType.get(type) || [];
    list.push(row.resourceId);
    byType.set(type, list);
  }

  const titles = new Map<string, string>();
  await Promise.all(
    Array.from(byType.entries()).map(async ([type, ids]) => {
      const table = RESOURCE_TABLES[type];
      if (!table) return;
      try {
        const found = await db.select().from(table).where(inArray(table.id, ids)).limit(200);
        for (const row of found as any[]) {
          titles.set(String(row.id), String(row.title || row.name || ''));
        }
      } catch {}
    }),
  );

  return rows.map((row) => ({
    id: row.id,
    resourceId: row.resourceId,
    resourceType: normalizeCollabResourceType(row.resourceType),
    permission: normalizePermission(row.permission),
    status: row.status || 'pending',
    accepted: Boolean(row.accepted),
    invitedAt: row.invitedAt || null,
    title: titles.get(row.resourceId) || '',
  }));
}
