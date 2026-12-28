import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { InboxError } from './inbox-errors'
import {
  createInboxChannel,
  createInboxConversation,
  createInboxThread,
  deleteInboxChannel,
  deleteInboxDraft,
  deleteInboxConversation,
  deleteInboxMessage,
  ensureWorkspaceInbox,
  getInboxConversation,
  getInboxConversationDetails,
  listInboxChannels,
  listInboxConversations,
  listInboxMessages,
  listInboxThreadMessages,
  listInboxThreads,
  lookupInboxParticipant,
  markInboxRead,
  renameInboxChannel,
  syncInboxConversation,
  upsertInboxDraft,
  upsertInboxMessage,
  upsertInboxThreadMessage,
} from './inbox.server'

async function requireUserId(): Promise<string> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session?.user.id) throw new InboxError(401, 'Authentication required', 'unauthorized')
  return session.user.id
}

export const ensureWorkspaceInboxFn = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId?: string | null; workspaceName?: string | null }) => ({
    workspaceId: input.workspaceId ? String(input.workspaceId) : null,
    workspaceName: input.workspaceName ? String(input.workspaceName) : null,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return ensureWorkspaceInbox(userId, data)
  })

export const listInboxConversationsFn = createServerFn({ method: 'GET' })
  .validator((input: { limit?: number } | undefined) => ({
    limit: input?.limit ? Number(input.limit) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listInboxConversations(userId, { limit: data.limit })
  })

export const lookupInboxParticipantFn = createServerFn({ method: 'GET' })
  .validator((input: { id: string; kind?: 'user' | 'agent' | null }) => ({
    id: String(input.id),
    kind: input.kind === 'agent' ? ('agent' as const) : input.kind === 'user' ? ('user' as const) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return lookupInboxParticipant(userId, data.id, data.kind)
  })

export const getInboxConversationFn = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string }) => ({
    conversationId: String(input.conversationId),
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return getInboxConversation(userId, data.conversationId)
  })

export const getInboxConversationDetailsFn = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string; limit?: number }) => ({
    conversationId: String(input.conversationId),
    limit: input.limit ? Number(input.limit) : undefined,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return getInboxConversationDetails(userId, data.conversationId, { limit: data.limit })
  })

export const syncInboxConversationFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      type?: string | null
      inboxType?: string | null
      name?: string | null
      workspaceId?: string | null
      workspaceName?: string | null
      participantIds?: string[] | null
      participants?: Array<{ id: string; kind?: 'user' | 'agent' }> | null
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : null,
      type: input.type ? String(input.type) : null,
      inboxType: input.inboxType ? String(input.inboxType) : null,
      name: input.name ? String(input.name) : null,
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
      workspaceName: input.workspaceName ? String(input.workspaceName) : null,
      participantIds: Array.isArray(input.participantIds)
        ? input.participantIds.map(String)
        : null,
      participants: Array.isArray(input.participants)
        ? input.participants.map((entry) => ({
            id: String(entry.id),
            kind: entry.kind === 'agent' ? ('agent' as const) : ('user' as const),
          }))
        : null,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return syncInboxConversation(userId, data)
  })

export const createInboxConversationFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      type?: string | null
      inboxType?: string | null
      name?: string | null
      participantIds?: string[] | null
      participants?: Array<{ id: string; kind?: 'user' | 'agent' }> | null
      participantId?: string | null
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : null,
      type: input.type ? String(input.type) : null,
      inboxType: input.inboxType ? String(input.inboxType) : null,
      name: input.name ? String(input.name) : null,
      participantIds: Array.isArray(input.participantIds)
        ? input.participantIds.map(String)
        : null,
      participants: Array.isArray(input.participants)
        ? input.participants.map((entry) => ({
            id: String(entry.id),
            kind: entry.kind === 'agent' ? ('agent' as const) : ('user' as const),
          }))
        : null,
      participantId: input.participantId ? String(input.participantId) : null,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return createInboxConversation(userId, data)
  })

export const deleteInboxConversationFn = createServerFn({ method: 'POST' })
  .validator((input: { conversationId: string; asAgentId?: string | null }) => ({
    conversationId: String(input.conversationId),
    asAgentId: input.asAgentId ? String(input.asAgentId) : null,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteInboxConversation(userId, data.conversationId, { asAgentId: data.asAgentId })
  })

export const markInboxReadFn = createServerFn({ method: 'POST' })
  .validator((input: { conversationId: string; asAgentId?: string | null }) => ({
    conversationId: String(input.conversationId),
    asAgentId: input.asAgentId ? String(input.asAgentId) : null,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return markInboxRead(userId, data.conversationId, { asAgentId: data.asAgentId })
  })

export const listInboxChannelsFn = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string; asAgentId?: string | null }) => ({
    conversationId: String(input.conversationId),
    asAgentId: input.asAgentId ? String(input.asAgentId) : null,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listInboxChannels(userId, data.conversationId, { asAgentId: data.asAgentId })
  })

export const createInboxChannelFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      conversationId: string
      name: string
      slug?: string | null
      kind?: string | null
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : null,
      conversationId: String(input.conversationId),
      name: String(input.name),
      slug: input.slug ? String(input.slug) : null,
      kind: input.kind ? String(input.kind) : null,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return createInboxChannel(userId, data)
  })

export const renameInboxChannelFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      conversationId: string
      channelId: string
      name: string
      asAgentId?: string | null
    }) => ({
      conversationId: String(input.conversationId),
      channelId: String(input.channelId),
      name: String(input.name),
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return renameInboxChannel(userId, data)
  })

export const deleteInboxChannelFn = createServerFn({ method: 'POST' })
  .validator(
    (input: { conversationId: string; channelId: string; asAgentId?: string | null }) => ({
      conversationId: String(input.conversationId),
      channelId: String(input.channelId),
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteInboxChannel(userId, data)
  })

export const listInboxMessagesFn = createServerFn({ method: 'GET' })
  .validator(
    (input: {
      conversationId: string
      channelId?: string | null
      before?: string | null
      limit?: number
      asAgentId?: string | null
    }) => ({
      conversationId: String(input.conversationId),
      channelId:
        input.channelId === undefined
          ? undefined
          : input.channelId === null
            ? null
            : String(input.channelId),
      before: input.before ? String(input.before) : null,
      limit: input.limit ? Number(input.limit) : undefined,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listInboxMessages(userId, data.conversationId, data)
  })

export const upsertInboxMessageFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      conversationId: string
      channelId?: string | null
      replyToMessageId?: string | null
      content: string
      isEncrypted?: boolean
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : null,
      conversationId: String(input.conversationId),
      channelId: input.channelId ? String(input.channelId) : null,
      replyToMessageId: input.replyToMessageId ? String(input.replyToMessageId) : null,
      content: String(input.content),
      isEncrypted: Boolean(input.isEncrypted),
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return upsertInboxMessage(userId, data)
  })

export const deleteInboxMessageFn = createServerFn({ method: 'POST' })
  .validator(
    (input: { id: string; conversationId?: string | null; asAgentId?: string | null }) => ({
      id: String(input.id),
      conversationId: input.conversationId ? String(input.conversationId) : null,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteInboxMessage(userId, data)
  })

export const listInboxThreadsFn = createServerFn({ method: 'GET' })
  .validator((input: { conversationId: string; asAgentId?: string | null }) => ({
    conversationId: String(input.conversationId),
    asAgentId: input.asAgentId ? String(input.asAgentId) : null,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listInboxThreads(userId, data.conversationId, { asAgentId: data.asAgentId })
  })

export const createInboxThreadFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      messageId: string
      title?: string | null
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : null,
      messageId: String(input.messageId),
      title: input.title ? String(input.title) : null,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return createInboxThread(userId, data)
  })

export const listInboxThreadMessagesFn = createServerFn({ method: 'GET' })
  .validator(
    (input: { threadId: string; limit?: number; asAgentId?: string | null }) => ({
      threadId: String(input.threadId),
      limit: input.limit ? Number(input.limit) : undefined,
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return listInboxThreadMessages(userId, data.threadId, data)
  })

export const upsertInboxThreadMessageFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string | null
      threadId: string
      content: string
      isEncrypted?: boolean
      asAgentId?: string | null
    }) => ({
      id: input.id ? String(input.id) : null,
      threadId: String(input.threadId),
      content: String(input.content),
      isEncrypted: Boolean(input.isEncrypted),
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return upsertInboxThreadMessage(userId, data)
  })

export const upsertInboxDraftFn = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      conversationId: string
      scope?: string | null
      content: string
      asAgentId?: string | null
    }) => ({
      conversationId: String(input.conversationId),
      scope: input.scope === undefined ? undefined : input.scope === null ? null : String(input.scope),
      content: typeof input.content === 'string' ? input.content : '',
      asAgentId: input.asAgentId ? String(input.asAgentId) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return upsertInboxDraft(userId, data)
  })

export const deleteInboxDraftFn = createServerFn({ method: 'POST' })
  .validator((input: { conversationId: string; scope?: string | null; asAgentId?: string | null }) => ({
    conversationId: String(input.conversationId),
    scope: input.scope === undefined ? undefined : input.scope === null ? null : String(input.scope),
    asAgentId: input.asAgentId ? String(input.asAgentId) : null,
  }))
  .handler(async ({ data }) => {
    const userId = await requireUserId()
    return deleteInboxDraft(userId, data)
  })
