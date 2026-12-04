import { ulid } from '@/lib/utils/ulid';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

function parseIdList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((id): id is string => typeof id === 'string' && !!id);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && !!id) : [];
  } catch {
    return [];
  }
}

function normalizeChannelId(channelId?: string | null): string | null {
  if (!channelId || channelId === 'general') return null;
  return channelId;
}

async function ensureConversationMembers(
  conversationId: string,
  userIds: string[],
  creatorId: string,
) {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  if (!unique.length) return;
  await db
    .insert(schema.conversationMembers)
    .values(unique.map((userId) => ({
      id: `${conversationId}:${userId}`,
      conversationId,
      userId,
      role: userId === creatorId ? 'owner' : 'member',
    })))
    .onConflictDoNothing();
}

export async function findWorkspaceConversationInternal(workspaceId: string) {
  if (!workspaceId) return null;
  try {
    const rows = await db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.contextId, workspaceId))
      .limit(1);

    if (rows.length > 0) {
      return { ...rows[0], $id: rows[0].id, participants: parseIdList(rows[0].participants) };
    }
  } catch {}
  return null;
}

export async function createMessageInternal(payload: {
  conversationId: string;
  senderId: string;
  content: string;
  type: string;
  attachments?: string[];
  replyTo?: string;
  isBookmark?: boolean;
  channelId?: string | null;
  jwt?: string;
  actorId?: string;
}) {
  const id = ulid();
  const now = new Date().toISOString();
  const channelId = normalizeChannelId(payload.channelId);

  await db.insert(schema.messages).values({
    id,
    conversationId: payload.conversationId,
    senderId: payload.senderId,
    type: payload.type || 'text',
    content: payload.content,
    attachments: payload.attachments ? JSON.stringify(payload.attachments) : null,
    replyTo: payload.replyTo || null,
    isBookmark: Boolean(payload.isBookmark),
    channelId,
    createdAt: now,
    updatedAt: now,
  });

  // Keep inbox ordering/preview in the same round-trip as the message insert.
  try {
    await db
      .update(schema.conversations)
      .set({
        lastMessageId: id,
        lastMessageAt: now,
        lastMessageText: String(payload.content || '').slice(0, 200),
        lastMessageSenderId: payload.senderId,
        updatedAt: now,
      })
      .where(eq(schema.conversations.id, payload.conversationId));
  } catch {}

  return { $id: id, id, ...payload, channelId, createdAt: now, updatedAt: now };
}

export async function clearConversationFootprintInternal(payload: {
  conversationId: string;
  jwt?: string;
  actorId?: string;
}) {
  await db.delete(schema.messages).where(eq(schema.messages.conversationId, payload.conversationId));
  return { success: true, messagesDeleted: 1, reactionsDeleted: 0 };
}

export async function deleteConversationFullyInternal(payload: {
  conversationId: string;
  jwt?: string;
  actorId?: string;
}) {
  await db.delete(schema.conversations).where(eq(schema.conversations.id, payload.conversationId));
  await db.delete(schema.messages).where(eq(schema.messages.conversationId, payload.conversationId));
  await db.delete(schema.conversationMembers).where(eq(schema.conversationMembers.conversationId, payload.conversationId));
  try {
    await db.delete(schema.inboxChannels).where(eq(schema.inboxChannels.conversationId, payload.conversationId));
  } catch {}
  return { success: true, conversationId: payload.conversationId };
}

export async function nuclearWipeConversationInternal(payload: {
  conversationId: string;
  jwt?: string;
  actorId?: string;
}) {
  return deleteConversationFullyInternal(payload);
}

export async function toggleReactionInternal(_payload: {
  conversationId: string;
  messageId: string;
  emoji: string;
  action: 'POST' | 'DELETE';
  jwt?: string;
  actorId?: string;
}) {
  return { success: true };
}

export async function repairConversationInternal(_payload: any) {
  return { success: true };
}

export async function joinRequestInternal(_payload: any) {
  return { success: true };
}

export async function clearChatForMeInternal(_payload: any) {
  return { success: true };
}

export async function updateConversationInternal(payload: {
  conversationId: string;
  data: Record<string, unknown>;
  jwt?: string;
  actorId?: string;
}) {
  const now = new Date().toISOString();
  await db
    .update(schema.conversations)
    .set({ ...payload.data, updatedAt: now })
    .where(eq(schema.conversations.id, payload.conversationId));

  return { $id: payload.conversationId, id: payload.conversationId, ...payload.data };
}

export async function createConversationTransactionalInternal(payload: {
  actorId?: string;
  jwt?: string;
  participants: string[];
  type: 'direct' | 'group';
  name?: string | null;
  isEncrypted: boolean;
  encryptionVersion: string;
  lockboxRows?: Array<any>;
  isWorkspace?: boolean;
  contextType?: string;
  contextId?: string;
  isPublic?: boolean;
}) {
  let id = payload.contextId ? `ws-${payload.contextId}` : ulid();
  const now = new Date().toISOString();
  const creatorId = payload.actorId || 'user';
  let existingParticipants: string | null | undefined;

  // Reuse legacy workspace inboxes that were created before the deterministic id.
  if (payload.isWorkspace && payload.contextId) {
    try {
      const existingRows = await db
        .select({ id: schema.conversations.id, participants: schema.conversations.participants })
        .from(schema.conversations)
        .where(eq(schema.conversations.contextId, payload.contextId))
        .limit(1);
      if (existingRows[0]?.id) {
        id = existingRows[0].id;
        existingParticipants = existingRows[0].participants;
      }
    } catch {}
  }

  let participants = Array.from(new Set([creatorId, ...(payload.participants || [])].filter(Boolean)));

  // Workspace inboxes are group conversations: every workspace member gets access.
  if (payload.isWorkspace && payload.contextId) {
    try {
      const memberRows = await db
        .select({ userId: schema.workspaceMembers.userId })
        .from(schema.workspaceMembers)
        .where(eq(schema.workspaceMembers.workspaceId, payload.contextId));
      participants = Array.from(new Set([...participants, ...memberRows.map((row) => row.userId).filter(Boolean)]));
    } catch {}
  }

  await db.insert(schema.conversations).values({
    id,
    creatorId,
    type: payload.type || 'direct',
    name: payload.name || 'Chat',
    participants: JSON.stringify(participants),
    participantCount: participants.length,
    isEncrypted: Boolean(payload.isEncrypted),
    encryptionVersion: payload.encryptionVersion || null,
    isWorkspace: Boolean(payload.isWorkspace),
    contextType: payload.contextType || null,
    contextId: payload.contextId || null,
    isPublic: Boolean(payload.isPublic),
    createdAt: now,
    updatedAt: now,
  }).onConflictDoNothing();

  await ensureConversationMembers(id, participants, creatorId);

  // Legacy rows may have a stale participant list (before members were backfilled).
  if (existingParticipants !== undefined) {
    const current = new Set(parseIdList(existingParticipants));
    const next = new Set(participants);
    const changed = current.size !== next.size || participants.some((userId) => !current.has(userId));
    if (changed) {
      try {
        await db
          .update(schema.conversations)
          .set({
            participants: JSON.stringify(participants),
            participantCount: participants.length,
            updatedAt: now,
          })
          .where(eq(schema.conversations.id, id));
      } catch {}
    }
  }

  let row: typeof schema.conversations.$inferSelect | undefined;
  try {
    const rows = await db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.id, id))
      .limit(1);
    row = rows[0];
  } catch {}

  if (!row) {
    return { $id: id, id, ...payload, participants, createdAt: now, updatedAt: now };
  }

  return {
    ...row,
    $id: row.id,
    id: row.id,
    participants: parseIdList(row.participants),
    isEncrypted: Boolean(row.isEncrypted),
    isWorkspace: Boolean(row.isWorkspace),
    isPublic: Boolean(row.isPublic),
  };
}
