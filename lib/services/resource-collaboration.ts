import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import { normalizeCollaboratorPermission } from '@/lib/access/object-access';
import {
  createConversationTransactionalInternal,
  createMessageInternal,
} from '@/lib/services/internal/chat';
import { UsersService } from '@/lib/services/users';
import { getProductName } from '@/lib/config/product';
import { recordTeamAuditEvent } from '@/lib/services/internal/team-audit';
import { notificationAppBaseUrl } from '@/lib/notifications/urls';

/**
 * Universal collaboration layer.
 * Collaborators attach to any resource via the polymorphic `collaborators`
 * table (resource_type + resource_id), so notes, goals, events, forms, vault
 * items, flows and workspaces all share one invite/accept/remove pipeline.
 * New invitations land in the recipient's inbox and mailbox; permission-only
 * adjustments stay silent unless a caller explicitly asks to notify.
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
  totp: schema.totpSecrets,
  workspace: schema.workspaces,
  project: schema.workspaces,
  flow: schema.workflows,
  workflow: schema.workflows,
  agent_session: schema.agenticSessions,
  agentsession: schema.agenticSessions,
  session: schema.agenticSessions,
};

const CANONICAL_TYPE: Record<string, string> = {
  idea: 'note',
  task: 'goal',
  secret: 'vault',
  credential: 'vault',
  project: 'workspace',
  workflow: 'flow',
  agentsession: 'agent_session',
  session: 'agent_session',
};

export function normalizeCollabResourceType(resourceType: string): string {
  const key = String(resourceType || '').trim().toLowerCase();
  return CANONICAL_TYPE[key] || key;
}

function normalizePermission(value: unknown): CollabPermission {
  return normalizeCollaboratorPermission(value);
}

type ResolvedResource = { title: string; ownerId: string | null; inviteCode: string | null };

async function resolveResource(resourceType: string, resourceId: string): Promise<ResolvedResource | null> {
  const table = RESOURCE_TABLES[resourceType];
  if (!table) return null;
  // Flows are addressed by their public workflow id, not the row primary key.
  const idColumn = resourceType === 'flow' ? table.workflowId : table.id;
  try {
    const rows = await db.select().from(table).where(eq(idColumn, resourceId)).limit(1);
    const row: any = rows[0];
    if (!row) return null;
    const ownerId = row.userId || row.creatorId || row.ownerId || null;
    const title = row.title || row.name || row.sessionTitle || row.context || '';
    const inviteCode = row.inviteCode ? String(row.inviteCode) : null;
    return { title: String(title || ''), ownerId: ownerId ? String(ownerId) : null, inviteCode };
  } catch {
    return null;
  }
}

function collaborationCtaUrl(resourceType: string, resourceId: string, inviteCode?: string | null): string {
  const base = notificationAppBaseUrl();
  if (resourceType === 'workspace') {
    return inviteCode
      ? `${base}/workspace/${resourceId}/${inviteCode}`
      : `${base}/settings?tab=workspace`;
  }
  if (resourceType === 'note') return `${base}/idea/${resourceId}`;
  if (resourceType === 'goal') return `${base}/goal/${resourceId}`;
  if (resourceType === 'agent_session') return `${base}/agents/session/${resourceId}`;
  if (resourceType === 'flow') return `${base}/flows?flowId=${resourceId}`;
  return `${base}/app`;
}

function permissionLabel(permission: CollabPermission): string {
  if (permission === 'admin') return 'admin';
  if (permission === 'editor') return 'edit';
  return 'view';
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

  // Resource ids are unique ULIDs and legacy writers used different
  // resourceType spellings, so only the id is a reliable join key.
  const rows = await db
    .select()
    .from(schema.collaborators)
    .where(eq(schema.collaborators.resourceId, resourceId));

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
  /** Direct adds grant access immediately instead of waiting for acceptance. */
  autoAccept?: boolean;
  /** Suppress inbox/email for permission-only adjustments. */
  silent?: boolean;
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

  // Invite emails for workspaces must carry a working join link.
  if (resourceType === 'workspace' && !resource.inviteCode) {
    const code = ulid();
    await db
      .update(schema.workspaces)
      .set({ inviteCode: code, updatedAt: new Date().toISOString() })
      .where(eq(schema.workspaces.id, resourceId));
    resource.inviteCode = code;
  }

  const existing = await getCollaboratorRow(resourceId, targetUserId);
  const now = new Date().toISOString();
  const inviteExpiry = input.autoAccept ? null : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  let alreadyCollaborator = false;
  let wasAccepted = false;

  if (existing) {
    // An accepted collaborator changing permission is an adjustment, not a new
    // invitation: never send them back to pending or ask them to accept again.
    wasAccepted = existing.status === 'accepted' || Boolean(existing.accepted);
    const samePermission = normalizePermission(existing.permission) === permission;
    const nextAccepted = Boolean(input.autoAccept) || wasAccepted;
    alreadyCollaborator = wasAccepted && samePermission;
    await db
      .update(schema.collaborators)
      .set({
        permission,
        inviterId: input.actorId,
        status: nextAccepted ? 'accepted' : 'pending',
        accepted: nextAccepted,
        invitedAt: existing.invitedAt || now,
        expiresAt: nextAccepted ? null : inviteExpiry,
      })
      .where(eq(schema.collaborators.id, existing.id));
  } else {
    const acceptedNow = Boolean(input.autoAccept);
    try {
      await db.insert(schema.collaborators).values({
        id: ulid(),
        resourceId,
        resourceType,
        userId: targetUserId,
        permission,
        inviterId: input.actorId,
        status: acceptedNow ? 'accepted' : 'pending',
        accepted: acceptedNow,
        invitedAt: now,
        expiresAt: acceptedNow ? null : inviteExpiry,
      });
    } catch (err: any) {
      // Two invites can race the (resource_id, user_id) unique index; the
      // loser should update the winner's row instead of failing the request.
      const raced = await getCollaboratorRow(resourceId, targetUserId);
      if (!raced) throw err;
      await db
        .update(schema.collaborators)
        .set({
          permission,
          inviterId: input.actorId,
          status: acceptedNow ? 'accepted' : (raced.status || 'pending'),
          accepted: acceptedNow || Boolean(raced.accepted),
          expiresAt: acceptedNow ? null : (raced.expiresAt || inviteExpiry),
        })
        .where(eq(schema.collaborators.id, raced.id));
    }
  }

  if (resourceType === 'workspace') {
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    await invalidateResourceCache('workspaces').catch(() => {});
  }

  if (!alreadyCollaborator && !input.silent) {
    const inviterName = await displayName(input.actorId);
    const label = resource.title || resourceType;
    const access = permissionLabel(permission);
    const hasAccessNow = Boolean(input.autoAccept) || wasAccepted;
    await notifyInbox(
      input.actorId,
      targetUserId,
      hasAccessNow
        ? `${inviterName} shared “${label}” with you — you can now ${access} it.`
        : `${inviterName} invited you to collaborate on “${label}” (${access} access). Accept it in Settings → Agent Workspace.`,
    );
    if (!existing || !wasAccepted) {
      const { notifyUser } = await import('@/lib/services/internal/notify-user');
      void notifyUser({
        userId: targetUserId,
        title: `${inviterName} invited you to “${label}”`,
        body: `${inviterName} shared “${label}” with you on ${getProductName()}. ${
          hasAccessNow ? `You have ${permission} access.` : 'Accept the invite to start collaborating.'
        }`,
        type: 'collaboration',
        ctaUrl: resourceType === 'workspace' || hasAccessNow
          ? collaborationCtaUrl(resourceType, resourceId, resource.inviteCode)
          : `${notificationAppBaseUrl()}/settings?tab=workspace`,
        ctaText: resourceType === 'workspace' ? 'Join workspace' : hasAccessNow ? 'Open' : 'Review invite',
        channels: ['email'],
      }).catch((err: any) =>
        console.warn('[collaboration] invite email failed:', err?.message || err),
      );
    }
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
          eq(schema.collaborators.userId, input.actorId),
        ),
      );
    if (resourceType === 'workspace') {
      const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
      await invalidateResourceCache('workspaces').catch(() => {});
    }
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
        eq(schema.collaborators.userId, targetUserId),
      ),
    );
  if (resourceType === 'workspace') {
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    await invalidateResourceCache('workspaces').catch(() => {});
  }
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
  if (row.expiresAt && new Date(String(row.expiresAt)).getTime() < Date.now()) {
    return { success: false, error: 'This invite has expired. Ask the owner to resend it.' };
  }

  await db
    .update(schema.collaborators)
    .set({
      status: input.accept ? 'accepted' : 'declined',
      accepted: input.accept,
      expiresAt: input.accept ? null : row.expiresAt,
    })
    .where(eq(schema.collaborators.id, row.id));

  if (resourceType === 'workspace') {
    const { invalidateResourceCache } = await import('@/lib/actions/turso-ops');
    await invalidateResourceCache('workspaces').catch(() => {});
  }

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
      const idColumn = type === 'flow' ? table.workflowId : table.id;
      try {
        const found = await db.select().from(table).where(inArray(idColumn, ids)).limit(200);
        for (const row of found as any[]) {
          const key = String(row.workflowId || row.id);
          titles.set(key, String(row.title || row.name || row.sessionTitle || row.context || ''));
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
