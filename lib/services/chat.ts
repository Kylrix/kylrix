import { ulid } from '@/lib/utils/ulid';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import {
  getConversationsAction,
  getConversationByIdAction,
  getMessagesAction,
  createMessageAction,
  createConversationTransactionalAction,
  deleteConversationFullyAction,
  deleteMessageAction,
  updateMessageAction,
  updateConversationAction,
} from '@/lib/actions/chat';

export function rememberConversationRoster(_conversations: any[]) {}

export const ChatService = {
  isSelfChatConversation(conv: any, userId: string): boolean {
    if (!conv || !userId) return false;
    const parts = Array.isArray(conv.participants) ? conv.participants : [];
    return parts.length === 1 && parts[0] === userId;
  },

  async getConversationKey(_convOrId: any, _userId: string, ..._args: any[]) {
    return null;
  },

  async getConversationById(conversationId: string, _userId?: string) {
    if (typeof window !== 'undefined') {
      return await getConversationByIdAction({ conversationId });
    }
    try {
      const rows = await db
        .select()
        .from(schema.conversations)
        .where(eq(schema.conversations.id, conversationId))
        .limit(1);

      if (rows.length > 0) {
        const r = rows[0];
        return {
          ...r,
          $id: r.id,
          participants: r.participants ? JSON.parse(r.participants) : [],
        };
      }
    } catch {}

    return null;
  },

  async getConversations(userId: string, _options?: any) {
    try {
      const res = await getConversationsAction({ userId });
      return {
        total: (res.rows || []).length,
        rows: res.rows || [],
        authoritative: true,
      };
    } catch {
      return { total: 0, rows: [], authoritative: false };
    }
  },

  async createConversation(participants: string[], type: 'direct' | 'group' = 'direct', name?: string, _opts?: any) {
    if (typeof window !== 'undefined') {
      return await createConversationTransactionalAction({
        participants,
        type,
        name,
        isEncrypted: Boolean(_opts?.encrypted),
        isWorkspace: Boolean(_opts?.isWorkspace),
        contextType: _opts?.contextType,
        contextId: _opts?.contextId,
        isPublic: Boolean(_opts?.isPublic),
      });
    }
    const id = ulid();
    const now = new Date().toISOString();

    await db.insert(schema.conversations).values({
      id,
      creatorId: participants[0] || 'user',
      type,
      name: name || 'Chat',
      participants: JSON.stringify(participants),
      createdAt: now,
      updatedAt: now,
    });

    return {
      $id: id,
      id,
      creatorId: participants[0] || 'user',
      type,
      name: name || 'Chat',
      participants,
      createdAt: now,
      updatedAt: now,
    };
  },

  async sendMessage(
    conversationId: string,
    senderId: string,
    content: string,
    type: 'text' | 'image' | 'video' | 'audio' | 'file' | 'call_signal' | 'system' | 'attachment' = 'text',
    attachments: string[] = [],
    replyTo?: string,
    _arg7?: any,
    _arg8?: any,
    _metadata?: any
  ) {
    return await createMessageAction({
      conversationId,
      senderId,
      content,
      type,
      attachments,
      replyTo,
    });
  },

  async getMessages(conversationId: string, limit = 50) {
    if (typeof window !== 'undefined') {
      return await getMessagesAction({ conversationId, limit });
    }
    try {
      const rows = await db
        .select()
        .from(schema.messages)
        .where(eq(schema.messages.conversationId, conversationId))
        .orderBy(desc(schema.messages.createdAt))
        .limit(limit);

      const items = rows.map((r) => ({
        ...r,
        $id: r.id,
      }));

      return {
        total: items.length,
        rows: items,
      };
    } catch {
      return { total: 0, rows: [] };
    }
  },

  async deleteMessage(messageId: string) {
    if (typeof window !== 'undefined') {
      return await deleteMessageAction({ messageId });
    }
    await db.delete(schema.messages).where(eq(schema.messages.id, messageId));
    return { success: true };
  },

  async updateMessage(messageId: string, data: any) {
    if (typeof window !== 'undefined') {
      return await updateMessageAction({ messageId, data });
    }
    await db
      .update(schema.messages)
      .set(data)
      .where(eq(schema.messages.id, messageId));
    return { $id: messageId, id: messageId, ...data };
  },

  async updateConversation(conversationId: string, data: any) {
    if (typeof window !== 'undefined') {
      return await updateConversationAction({ conversationId, data });
    }
    const now = new Date().toISOString();
    await db
      .update(schema.conversations)
      .set({ ...data, updatedAt: now })
      .where(eq(schema.conversations.id, conversationId));

    return { $id: conversationId, id: conversationId, ...data };
  },

  async deleteConversationFully(conversationId: string) {
    if (typeof window !== 'undefined') {
      return await deleteConversationFullyAction({ conversationId });
    }
    await db.delete(schema.conversations).where(eq(schema.conversations.id, conversationId));
    await db.delete(schema.messages).where(eq(schema.messages.id, conversationId));
    return { success: true, conversationId };
  },

  async _decryptConversation(conv: any, _userId: string) {
    return conv;
  },

  async getOrCreateWorkspaceConversation(workspaceId: string, workspaceTitle?: string, userId?: string) {
    const name = workspaceTitle ? `Workspace: ${workspaceTitle}` : `Workspace Chat`;
    const existing = await this.getConversationById(workspaceId);
    if (existing) return existing;
    return await this.createConversation([userId || 'user'], 'group', name);
  },

  async decryptMessageRows(rows: any[], _conversationOrUserId: any, _userId?: string, _options?: any) {
    return rows;
  },

  async clearChatForMe(conversationId: string, _userId: string) {
    return { success: true, conversationId };
  },

  async wipeMyFootprint(conversationId: string, _userId: string) {
    return { success: true, conversationId };
  },

  async nuclearWipe(conversationId: string) {
    return { success: true, conversationId };
  },

  async reactToMessage(conversationId: string, messageId: string, emoji: string, userId?: string) {
    if (typeof window !== 'undefined') {
      const { toggleChatReactionAction } = await import('@/lib/actions/chat');
      return await toggleChatReactionAction({ conversationId, messageId, emoji });
    }
    if (!userId) return { success: true, conversationId, messageId, emoji };
    const existing = await db
      .select({ id: schema.reactions.id })
      .from(schema.reactions)
      .where(and(
        eq(schema.reactions.resourceId, messageId),
        eq(schema.reactions.resourceType, 'chat_message'),
        eq(schema.reactions.userId, userId),
        eq(schema.reactions.emoji, emoji),
      ))
      .limit(1);
    if (existing[0]) {
      await db.delete(schema.reactions).where(eq(schema.reactions.id, existing[0].id));
      return { success: true, added: false };
    }
    const id = ulid();
    await db.insert(schema.reactions).values({
      id,
      resourceId: messageId,
      resourceType: 'chat_message',
      userId,
      emoji,
      createdAt: new Date().toISOString(),
    });
    return { success: true, added: true, id };
  },
};
