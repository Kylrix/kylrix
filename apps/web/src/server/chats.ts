import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { conversationMembers, conversations, messages } from './db/schema'
import { createNotification } from './notifications'

export type Conversation = {
  id: string
  name: string
  type: string
  lastMessageText: string
  lastMessageAt: string | null
  participantCount: number
  workspaceId: string | null
}

export type ChatMessage = {
  id: string
  senderId: string
  type: string
  content: string
  createdAt: string
  mine: boolean
}

const LIST_LIMIT = 200
const MESSAGE_LIMIT = 200
const MAX_MESSAGE_LENGTH = 20_000

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

async function canAccessConversation(userId: string, conversationId: string): Promise<boolean> {
  const rows = await db
    .select({ id: conversationMembers.id })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1)
  if (rows.length > 0) return true

  const owned = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.creatorId, userId)))
    .limit(1)
  return owned.length > 0
}

export const listConversations = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Conversation[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const memberships = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId))
    const memberIds = memberships.map((row) => row.conversationId)

    const accessFilter =
      memberIds.length > 0
        ? or(eq(conversations.creatorId, userId), inArray(conversations.id, memberIds))
        : eq(conversations.creatorId, userId)

    const rows = await db
      .select({
        id: conversations.id,
        name: conversations.name,
        title: conversations.title,
        type: conversations.type,
        lastMessageText: conversations.lastMessageText,
        lastMessageAt: conversations.lastMessageAt,
        participantCount: conversations.participantCount,
        workspaceId: conversations.workspaceId,
      })
      .from(conversations)
      .where(and(accessFilter, eq(conversations.isDeleted, false)))
      .orderBy(desc(conversations.lastMessageAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => ({
      id: row.id,
      name: row.name || row.title || (row.type === 'group' ? 'Group chat' : 'Direct chat'),
      type: row.type,
      lastMessageText: row.lastMessageText ?? '',
      lastMessageAt: row.lastMessageAt,
      participantCount: row.participantCount ?? 1,
      workspaceId: row.workspaceId,
    }))
  },
)

export const listChatMessages = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string }) => ({
    conversationId: String(input.conversationId),
  }))
  .handler(async ({ data }): Promise<ChatMessage[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    if (!(await canAccessConversation(userId, data.conversationId))) return []

    const rows = await db
      .select({
        id: messages.id,
        senderId: messages.senderId,
        type: messages.type,
        content: messages.content,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(eq(messages.conversationId, data.conversationId))
      .orderBy(desc(messages.createdAt))
      .limit(MESSAGE_LIMIT)

    return rows
      .reverse()
      .map((row) => ({
        id: row.id,
        senderId: row.senderId,
        type: row.type,
        content: row.content,
        createdAt: row.createdAt,
        mine: row.senderId === userId,
      }))
  })

export const createConversation = createServerFn({ method: 'POST' })
  .validator((input: { name?: string }) => ({
    name: String(input.name ?? '').trim().slice(0, 120),
  }))
  .handler(async ({ data }): Promise<{ id: string }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to start a chat')

    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    const name = data.name || 'My notes'

    await db.insert(conversations).values({
      id,
      creatorId: userId,
      type: 'direct',
      name,
      participantCount: 1,
      createdAt: now,
      updatedAt: now,
    })

    await db.insert(conversationMembers).values({
      id: crypto.randomUUID(),
      conversationId: id,
      userId,
      role: 'owner',
      joinedAt: Date.now(),
    })

    return { id }
  })

export async function sendChatMessageCore(
  userId: string,
  conversationId: string,
  content: string,
  senderName = 'Someone',
  channelId?: string | null,
): Promise<{ id: string; createdAt: string }> {
  if (!(await canAccessConversation(userId, conversationId))) {
    throw new Error('You do not have access to this conversation')
  }

  const now = new Date().toISOString()
  const id = crypto.randomUUID()

  await db.insert(messages).values({
    id,
    conversationId,
    senderId: userId,
    type: 'text',
    content,
    channelId: channelId ?? null,
    createdAt: now,
    updatedAt: now,
  })

  await db
    .update(conversations)
    .set({
      lastMessageId: id,
      lastMessageAt: now,
      lastMessageText: content.slice(0, 160),
      lastMessageSenderId: userId,
      updatedAt: now,
    })
    .where(eq(conversations.id, conversationId))

  try {
    const [targets, conversation] = await Promise.all([
      db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, conversationId)),
      db
        .select({ title: conversations.title, name: conversations.name })
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1),
    ])
    const label = conversation.at(0)?.title || conversation.at(0)?.name || 'Chat'
    await Promise.all(
      targets
        .filter((member) => member.userId !== userId)
        .map((member) =>
          createNotification({
            userId: member.userId,
            originatorId: userId,
            title: `New message from ${senderName}`,
            body: `${label}: ${content.slice(0, 120)}`,
            type: 'chat',
            pointer: `chat:${conversationId}`,
          }),
        ),
    )
  } catch {
    // notifications are best-effort
  }

  return { id, createdAt: now }
}

export const sendChatMessage = createServerFn({ method: 'POST' })
  .validator((input: { conversationId: string; content?: string }) => ({
    conversationId: String(input.conversationId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, MAX_MESSAGE_LENGTH),
  }))
  .handler(async ({ data }) => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) throw new Error('Sign in to send a message')
    if (!data.content) throw new Error('Write a message first')
    return sendChatMessageCore(
      session.user.id,
      data.conversationId,
      data.content,
      session.user.name,
    )
  })
