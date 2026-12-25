import type { RemoteRealtimeDetail } from '../realtime'
import type {
  InboxChannel,
  InboxConversation,
  InboxMessage,
  InboxThread,
  InboxThreadMessage,
} from '../inbox'
import {
  getLocalInboxChannel,
  getLocalInboxConversation,
  getLocalInboxMessage,
  getLocalInboxThread,
  saveLocalInboxChannel,
  saveLocalInboxConversation,
  saveLocalInboxMessage,
  saveLocalInboxThread,
  saveLocalInboxThreadMessage,
  applyRemoteInboxConversation,
} from '../offline/inbox-store'

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

async function applyConversationPatch(
  conversationId: string | null | undefined,
  rawPatch: unknown,
): Promise<void> {
  if (!conversationId) return
  const patch = asRecord(rawPatch)
  if (!patch) return
  const current = await getLocalInboxConversation(conversationId)
  if (!current || current.pendingDelete) return
  await saveLocalInboxConversation({
    ...current,
    ...patch,
    id: current.id,
    localOnly: current.localOnly,
    pendingAction: current.pendingAction,
    pendingDelete: current.pendingDelete,
    pendingPatch: current.pendingPatch,
    asAgentId: current.asAgentId,
  })
}

export async function applyRemoteInboxChange(detail: RemoteRealtimeDetail): Promise<void> {
  const payload = asRecord(detail.payload)
  if (!payload) return
  switch (detail.kind) {
    case 'inbox': {
      if (detail.action === 'delete') {
        if (detail.id) {
          const current = await getLocalInboxConversation(detail.id)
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
      const message = asRecord(payload.message) as InboxMessage | null
      if (message && typeof message.id === 'string') {
        const existing = await getLocalInboxMessage(message.id)
        if (!existing?.pendingDelete) {
          await saveLocalInboxMessage({
            ...message,
            localOnly: false,
            pendingAction: undefined,
            pendingDelete: false,
            asAgentId: undefined,
          })
        }
      }
      const conversationId =
        typeof payload.conversationId === 'string'
          ? payload.conversationId
          : message?.conversationId
      await applyConversationPatch(conversationId, payload.conversation)
      return
    }
    case 'inbox_channel': {
      const conversationId =
        typeof payload.conversationId === 'string' ? payload.conversationId : null
      if (detail.action === 'delete') {
        const id = detail.id ?? (typeof payload.id === 'string' ? payload.id : null)
        if (!id) return
        const existing = await getLocalInboxChannel(id)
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
    case 'inbox_thread': {
      const thread = asRecord(payload.thread) as InboxThread | null
      const conversationId =
        typeof payload.conversationId === 'string' ? payload.conversationId : null
      if (thread && typeof thread.id === 'string') {
        const existing = await getLocalInboxThread(thread.id)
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
        const message = await getLocalInboxMessage(messageId)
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
      if (message && typeof message.id === 'string') {
        await saveLocalInboxThreadMessage({
          ...message,
          conversationId: conversationId ?? undefined,
          localOnly: false,
          pendingAction: undefined,
          pendingDelete: false,
          asAgentId: undefined,
        })
      }
      if (threadId) {
        const thread = await getLocalInboxThread(threadId)
        if (thread && message) {
          await saveLocalInboxThread({
            ...thread,
            messageCount: Math.max(thread.messageCount ?? 0, 1),
            updatedAt: message.createdAt,
          })
        }
      }
      await applyConversationPatch(conversationId, payload.conversation)
      return
    }
    default:
      return
  }
}
