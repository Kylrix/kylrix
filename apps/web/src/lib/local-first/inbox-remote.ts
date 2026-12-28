import type { RemoteRealtimeDetail } from '../realtime'
import type {
  InboxChannel,
  InboxConversation,
  InboxDraft,
  InboxMessage,
  InboxThread,
  InboxThreadMessage,
} from '../inbox'
import {
  applyRemoteInboxDraft,
  deleteLocalInboxDraft,
  deleteLocalInboxMessage,
  getLocalInboxChannelSync,
  getLocalInboxConversationSync,
  getLocalInboxDraftSync,
  getLocalInboxMessageSync,
  getLocalInboxThreadMessageSync,
  getLocalInboxThreadSync,
  saveLocalInboxChannel,
  saveLocalInboxConversation,
  saveLocalInboxMessage,
  saveLocalInboxThread,
  saveLocalInboxThreadMessage,
  applyRemoteInboxConversation,
} from '../offline/inbox-store'
import { hydrateInboxConversation } from './inbox-hydrate'

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

async function applyConversationPatch(
  conversationId: string | null | undefined,
  rawPatch: unknown,
  options: { viewerId?: string | null; senderId?: string | null; markUnread?: boolean } = {},
): Promise<void> {
  if (!conversationId) return
  const patch = asRecord(rawPatch)
  if (!patch) return
  let current = getLocalInboxConversationSync(conversationId)
  if (!current) {
    await hydrateInboxConversation(conversationId).catch(() => undefined)
    current = getLocalInboxConversationSync(conversationId)
  }
  if (!current || current.pendingDelete) return
  const markUnread = Boolean(
    options.markUnread &&
      options.senderId &&
      options.viewerId &&
      options.senderId !== options.viewerId,
  )
  await saveLocalInboxConversation({
    ...current,
    ...patch,
    ...(markUnread ? { unread: true } : {}),
    id: current.id,
    localOnly: current.localOnly,
    pendingAction: current.pendingAction,
    pendingDelete: current.pendingDelete,
    pendingPatch: current.pendingPatch,
    asAgentId: current.asAgentId,
  })
}

export async function applyRemoteInboxChange(
  detail: RemoteRealtimeDetail,
  viewerId?: string | null,
): Promise<void> {
  const payload = asRecord(detail.payload)
  if (!payload) return
  switch (detail.kind) {
    case 'inbox': {
      if (detail.action === 'delete') {
        if (detail.id) {
          const current = getLocalInboxConversationSync(detail.id)
          if (current) await saveLocalInboxConversation({ ...current, pendingDelete: true })
        }
        return
      }
      const conversation = asRecord(payload.conversation) as InboxConversation | null
      if (conversation && typeof conversation.id === 'string') {
        await applyRemoteInboxConversation(conversation)
      }
      return
    }
    case 'inbox_message': {
      if (detail.action === 'delete') {
        const messageId =
          detail.id ?? (typeof payload.id === 'string' ? payload.id : null)
        if (messageId) {
          const existing = getLocalInboxMessageSync(messageId)
          if (existing && !existing.pendingAction && !existing.localOnly) {
            await deleteLocalInboxMessage(messageId)
          }
        }
        const conversationId =
          typeof payload.conversationId === 'string' ? payload.conversationId : null
        await applyConversationPatch(conversationId, payload.conversation)
        return
      }
      const message = asRecord(payload.message) as InboxMessage | null
      const existingMessage =
        message && typeof message.id === 'string' ? getLocalInboxMessageSync(message.id) : null
      const isNewMessage = Boolean(
        message && typeof message.id === 'string' && !existingMessage,
      )
      if (message && typeof message.id === 'string') {
        if (!existingMessage?.pendingDelete) {
          if (existingMessage && (existingMessage.pendingAction || existingMessage.localOnly)) {
            await saveLocalInboxMessage({
              ...message,
              ...existingMessage,
              localOnly: existingMessage.localOnly,
              pendingAction: existingMessage.pendingAction,
              pendingDelete: false,
              asAgentId: existingMessage.asAgentId,
            })
          } else {
            await saveLocalInboxMessage({
              ...message,
              localOnly: false,
              pendingAction: undefined,
              pendingDelete: false,
              asAgentId: undefined,
            })
          }
        }
      }
      const conversationId =
        typeof payload.conversationId === 'string'
          ? payload.conversationId
          : message?.conversationId
      await applyConversationPatch(conversationId, payload.conversation, {
        viewerId,
        senderId: message?.senderId ?? null,
        markUnread: isNewMessage,
      })
      return
    }
    case 'inbox_channel': {
      const conversationId =
        typeof payload.conversationId === 'string' ? payload.conversationId : null
      if (detail.action === 'delete') {
        const id = detail.id ?? (typeof payload.id === 'string' ? payload.id : null)
        if (!id) return
        const existing = getLocalInboxChannelSync(id)
        if (existing) {
          await saveLocalInboxChannel({ ...existing, pendingDelete: true })
        }
        return
      }
      const channel = asRecord(payload.channel) as InboxChannel | null
      if (channel && typeof channel.id === 'string') {
        await saveLocalInboxChannel({
          ...channel,
          conversationId: channel.conversationId || conversationId || '',
          localOnly: false,
          pendingAction: undefined,
          pendingDelete: false,
          asAgentId: undefined,
        })
      }
      return
    }
    case 'inbox_draft': {
      if (detail.action === 'delete') {
        const id = detail.id ?? (typeof payload.id === 'string' ? payload.id : null)
        if (!id) return
        const existing = getLocalInboxDraftSync(id)
        if (existing && !existing.pendingDelete && !existing.pendingAction && !existing.localOnly) {
          await deleteLocalInboxDraft(id)
        }
        return
      }
      const draft = asRecord(payload.draft) as InboxDraft | null
      if (!draft || typeof draft.id !== 'string') return
      const existing = getLocalInboxDraftSync(draft.id)
      const resolvedUserId = viewerId ?? existing?.userId ?? ''
      if (!resolvedUserId) return
      const conversationId =
        typeof draft.conversationId === 'string' && draft.conversationId
          ? draft.conversationId
          : typeof payload.conversationId === 'string'
            ? payload.conversationId
            : existing?.conversationId ?? ''
      if (!conversationId) return
      await applyRemoteInboxDraft(
        {
          ...draft,
          conversationId,
          scope:
            typeof draft.scope === 'string' && draft.scope
              ? draft.scope
              : typeof payload.scope === 'string' && payload.scope
                ? payload.scope
                : 'main',
        },
        resolvedUserId,
      )
      return
    }
    case 'inbox_thread': {
      const thread = asRecord(payload.thread) as InboxThread | null
      const conversationId =
        typeof payload.conversationId === 'string' ? payload.conversationId : null
      if (thread && typeof thread.id === 'string') {
        const existing = getLocalInboxThreadSync(thread.id)
        await saveLocalInboxThread({
          ...thread,
          conversationId: existing?.conversationId || conversationId || '',
          localOnly: false,
          pendingAction: undefined,
          pendingDelete: false,
          asAgentId: undefined,
        })
      }
      const messageId =
        typeof payload.messageId === 'string' ? payload.messageId : thread?.targetId
      if (messageId) {
        const message = getLocalInboxMessageSync(messageId)
        if (message) {
          await saveLocalInboxMessage({
            ...message,
            threadCount: Math.max(message.threadCount, 1),
          })
        }
      }
      return
    }
    case 'inbox_thread_message': {
      const message = asRecord(payload.message) as InboxThreadMessage | null
      const conversationId =
        typeof payload.conversationId === 'string' ? payload.conversationId : null
      const threadId =
        typeof payload.threadId === 'string' ? payload.threadId : message?.threadId
      const existingMessage =
        message && typeof message.id === 'string'
          ? getLocalInboxThreadMessageSync(message.id)
          : null
      const isNewMessage = Boolean(
        message && typeof message.id === 'string' && !existingMessage,
      )
      if (message && typeof message.id === 'string') {
        if (!existingMessage?.pendingDelete) {
          if (existingMessage && (existingMessage.pendingAction || existingMessage.localOnly)) {
            await saveLocalInboxThreadMessage({
              ...message,
              ...existingMessage,
              conversationId: conversationId ?? existingMessage.conversationId,
              localOnly: existingMessage.localOnly,
              pendingAction: existingMessage.pendingAction,
              pendingDelete: false,
              asAgentId: existingMessage.asAgentId,
            })
          } else {
            await saveLocalInboxThreadMessage({
              ...message,
              conversationId: conversationId ?? undefined,
              localOnly: false,
              pendingAction: undefined,
              pendingDelete: false,
              asAgentId: undefined,
            })
          }
        }
      }
      if (threadId) {
        const thread = getLocalInboxThreadSync(threadId)
        if (thread && message) {
          await saveLocalInboxThread({
            ...thread,
            messageCount: isNewMessage
              ? Math.max(thread.messageCount ?? 0, 0) + 1
              : Math.max(thread.messageCount ?? 0, 1),
            updatedAt: message.updatedAt || message.createdAt,
          })
        }
      }
      await applyConversationPatch(conversationId, payload.conversation, {
        viewerId,
        senderId: message?.senderId ?? null,
        markUnread: isNewMessage,
      })
      return
    }
    default:
      return
  }
}
