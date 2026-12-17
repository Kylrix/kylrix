import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { conversationMembers, conversations, inboxChannels, messages, user, workspaceMembers } from './db/schema'
import { createNotification } from './notifications-send'
import { canWriteToWorkspace } from './workspaces'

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

export type ChatChannel = {
  id: string
  name: string
  slug: string
  kind: string
  position: number
}

export type ChatInfo = {
  id: string
  name: string
  type: string
  participantCount: number
}

const LIST_LIMIT = 200
const MESSAGE_LIMIT = 200
const MAX_MESSAGE_LENGTH = 20_000
const RESERVED_CHANNEL_SLUGS = new Set(['general', 'new', 'all'])

function slugifyChannelName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

function channelView(row: typeof inboxChannels.$inferSelect): ChatChannel {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    kind: row.kind || 'custom',
    position: Number(row.position) || 0,
  }
}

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

export const getChatInfo = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string }) => ({
    conversationId: String(input.conversationId),
  }))
  .handler(async ({ data }): Promise<ChatInfo | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    if (!(await canAccessConversation(userId, data.conversationId))) return null
    const row = (
      await db
        .select({
          id: conversations.id,
          name: conversations.name,
          title: conversations.title,
          type: conversations.type,
          participantCount: conversations.participantCount,
        })
        .from(conversations)
        .where(and(eq(conversations.id, data.conversationId), eq(conversations.isDeleted, false)))
        .limit(1)
    ).at(0)
    if (!row) return null
    return {
      id: row.id,
      name: row.title || row.name || (row.type === 'group' ? 'Group chat' : 'Direct chat'),
      type: row.type,
      participantCount: row.participantCount ?? 1,
    }
  })

export const listChatChannels = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string }) => ({
    conversationId: String(input.conversationId),
  }))
  .handler(async ({ data }): Promise<ChatChannel[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    if (!(await canAccessConversation(userId, data.conversationId))) return []
    const rows = await db
      .select()
      .from(inboxChannels)
      .where(eq(inboxChannels.conversationId, data.conversationId))
      .orderBy(asc(inboxChannels.position), asc(inboxChannels.createdAt))
    return rows.map((row) => channelView(row))
  })

export const createChatChannel = createServerFn({ method: 'POST' })
  .validator((input: { conversationId: string; name?: string }) => ({
    conversationId: String(input.conversationId),
    name: String(input.name ?? '')
      .trim()
      .slice(0, 60),
  }))
  .handler(async ({ data }): Promise<ChatChannel> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to add a channel')
    if (!(await canAccessConversation(userId, data.conversationId))) {
      throw new Error('You do not have access to this chat')
    }
    const conversation = (
      await db
        .select({ type: conversations.type })
        .from(conversations)
        .where(and(eq(conversations.id, data.conversationId), eq(conversations.isDeleted, false)))
        .limit(1)
    ).at(0)
    if (!conversation) throw new Error('Chat not found')
    if (conversation.type === 'direct') throw new Error('Direct chats do not support channels')

    const name = data.name.trim()
    if (!name) throw new Error('Channel name is required')
    if (name.length > 40) throw new Error('Channel name must be 40 characters or fewer')
    const slug = slugifyChannelName(name)
    if (!slug) throw new Error('Use letters or numbers for the channel name')
    if (RESERVED_CHANNEL_SLUGS.has(slug)) throw new Error('That channel name is reserved')

    const siblings = await db
      .select({ id: inboxChannels.id, slug: inboxChannels.slug })
      .from(inboxChannels)
      .where(eq(inboxChannels.conversationId, data.conversationId))
    if (siblings.some((row) => row.slug === slug)) throw new Error('Channel already exists')

    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    await db.insert(inboxChannels).values({
      id,
      conversationId: data.conversationId,
      name,
      slug,
      kind: 'custom',
      createdBy: userId,
      position: siblings.length + 1,
      createdAt: now,
      updatedAt: now,
    })
    return {
      id,
      name,
      slug,
      kind: 'custom',
      position: siblings.length + 1,
    }
  })

export const deleteChatChannel = createServerFn({ method: 'POST' })
  .validator((input: { conversationId: string; channelId: string }) => ({
    conversationId: String(input.conversationId),
    channelId: String(input.channelId),
  }))
  .handler(async ({ data }): Promise<{ success: true; channelId: string }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to remove a channel')
    if (!(await canAccessConversation(userId, data.conversationId))) {
      throw new Error('You do not have access to this chat')
    }
    const existing = await db
      .select({ id: inboxChannels.id })
      .from(inboxChannels)
      .where(
        and(
          eq(inboxChannels.id, data.channelId),
          eq(inboxChannels.conversationId, data.conversationId),
        ),
      )
      .limit(1)
    if (existing.length === 0) throw new Error('Channel not found')

    await db
      .update(messages)
      .set({ channelId: null })
      .where(
        and(
          eq(messages.conversationId, data.conversationId),
          eq(messages.channelId, data.channelId),
        ),
      )
    await db
      .delete(inboxChannels)
      .where(
        and(
          eq(inboxChannels.id, data.channelId),
          eq(inboxChannels.conversationId, data.conversationId),
        ),
      )
    return { success: true, channelId: data.channelId }
  })

export const listChatMessages = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string; channelId?: string | null }) => ({
    conversationId: String(input.conversationId),
    channelId: input.channelId ? String(input.channelId) : null,
  }))
  .handler(async ({ data }): Promise<ChatMessage[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    if (!(await canAccessConversation(userId, data.conversationId))) return []

    const channelFilter = data.channelId
      ? eq(messages.channelId, data.channelId)
      : isNull(messages.channelId)

    const rows = await db
      .select({
        id: messages.id,
        senderId: messages.senderId,
        type: messages.type,
        content: messages.content,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(and(eq(messages.conversationId, data.conversationId), channelFilter))
      .orderBy(desc(messages.createdAt))
      .limit(MESSAGE_LIMIT)

    return rows
      .reverse()
      .map((row) => ({
        id: row.id,
        senderId: row.senderId,
        type: row.type,
        content: row.content ?? '',
        createdAt: row.createdAt,
        mine: row.senderId === userId,
      }))
  })

export const createConversation = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      name?: string
      type?: string
      participantId?: string
      participantIds?: string[]
      workspaceId?: string | null
    }) => ({
      name: String(input.name ?? '').trim().slice(0, 120),
      type: input.type === 'group' ? ('group' as const) : ('direct' as const),
      participantIds: [
        ...(input.participantId ? [String(input.participantId)] : []),
        ...(Array.isArray(input.participantIds) ? input.participantIds.map(String) : []),
      ],
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
    }),
  )
  .handler(async ({ data }): Promise<{ id: string }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to start a chat')

    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }

    const requested = [...new Set(data.participantIds.filter((id) => id && id !== userId))]
    if (data.participantIds.includes(userId)) {
      throw new Error('Pick someone else to chat with')
    }
    if (data.type === 'direct' && requested.length > 1) {
      throw new Error('A direct chat is between two people')
    }

    let participants: { id: string; name: string; username: string | null }[] = []
    if (requested.length > 0) {
      participants = await db
        .select({ id: user.id, name: user.name, username: user.username })
        .from(user)
        .where(inArray(user.id, requested))
      if (participants.length !== requested.length) {
        throw new Error('Someone in that list could not be found')
      }

      const mine = await db
        .select({ workspaceId: workspaceMembers.workspaceId })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.userId, userId))
      const mineIds = mine
        .map((row) => row.workspaceId)
        .filter((value): value is string => Boolean(value))
      const sharedUsers =
        mineIds.length === 0
          ? []
          : await db
              .select({ userId: workspaceMembers.userId })
              .from(workspaceMembers)
              .where(
                and(
                  inArray(workspaceMembers.workspaceId, mineIds),
                  inArray(workspaceMembers.userId, requested),
                ),
              )
      const reachable = new Set(sharedUsers.map((row) => row.userId))
      if (requested.some((id) => !reachable.has(id))) {
        throw new Error('You can only message people who share a workspace with you')
      }
    }

    const partner = data.type === 'direct' ? participants.at(0) : undefined

    if (partner) {
      const mine = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, userId))
      const mineIds = mine.map((row) => row.conversationId)
      if (mineIds.length > 0) {
        const shared = await db
          .select({ conversationId: conversationMembers.conversationId })
          .from(conversationMembers)
          .where(
            and(
              inArray(conversationMembers.conversationId, mineIds),
              eq(conversationMembers.userId, partner.id),
            ),
          )
        const sharedIds = shared.map((row) => row.conversationId)
        if (sharedIds.length > 0) {
          const existing = await db
            .select({ id: conversations.id })
            .from(conversations)
            .where(
              and(
                inArray(conversations.id, sharedIds),
                eq(conversations.type, 'direct'),
                eq(conversations.isDeleted, false),
              ),
            )
            .limit(1)
          const found = existing.at(0)
          if (found) return { id: found.id }
        }
      }
    }

    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    const name =
      data.name ||
      partner?.name ||
      partner?.username ||
      (data.type === 'group' ? 'New group' : 'My notes')

    await db.insert(conversations).values({
      id,
      creatorId: userId,
      type: data.type,
      name,
      participantCount: 1 + participants.length,
      isWorkspace: Boolean(data.workspaceId),
      workspaceId: data.workspaceId,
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

    for (const participant of participants) {
      await db.insert(conversationMembers).values({
        id: crypto.randomUUID(),
        conversationId: id,
        userId: participant.id,
        role: 'member',
        joinedAt: Date.now(),
      })
    }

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
  if (channelId) {
    const channel = await db
      .select({ id: inboxChannels.id })
      .from(inboxChannels)
      .where(
        and(eq(inboxChannels.id, channelId), eq(inboxChannels.conversationId, conversationId)),
      )
      .limit(1)
    if (channel.length === 0) throw new Error('Channel not found')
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
  .validator((input: { conversationId: string; content?: string; channelId?: string | null }) => ({
    conversationId: String(input.conversationId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, MAX_MESSAGE_LENGTH),
    channelId: input.channelId ? String(input.channelId) : null,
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
      data.channelId,
    )
  })
