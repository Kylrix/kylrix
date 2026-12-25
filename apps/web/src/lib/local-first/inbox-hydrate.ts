import {
  applyRemoteInboxConversation,
  getLocalInboxChannel,
  getLocalInboxMessage,
  getLocalInboxThread,
  getLocalInboxThreadMessage,
  saveLocalInboxChannel,
  saveLocalInboxMessage,
  saveLocalInboxThread,
  saveLocalInboxThreadMessage,
} from '../offline/inbox-store'
import type {
  LocalInboxChannel,
  LocalInboxMessage,
  LocalInboxThread,
  LocalInboxThreadMessage,
} from '../offline/inbox-store'
import type { InboxConversation } from '../inbox'
import {
  ensureWorkspaceInboxFn,
  getInboxConversationFn,
  listInboxChannelsFn,
  listInboxConversationsFn,
  listInboxMessagesFn,
  listInboxThreadMessagesFn,
  listInboxThreadsFn,
} from '../../server/inbox'

function isPendingRow(row: { pendingAction?: string; pendingDelete?: boolean; localOnly?: boolean } | null): boolean {
  return Boolean(row && (row.pendingDelete || row.pendingAction || row.localOnly))
}

export async function mergeInboxConversation(conversation: InboxConversation): Promise<void> {
  await applyRemoteInboxConversation(conversation)
}

const ensuredKeys = new Set<string>()
const ensuredInflight = new Map<string, Promise<void>>()

export async function ensureActiveInbox(input: {
  cacheKey: string
  workspaceId: string | null
  workspaceName?: string | null
}): Promise<void> {
  if (ensuredKeys.has(input.cacheKey)) return
  const inflight = ensuredInflight.get(input.cacheKey)
  if (inflight) return inflight
  const run = (async () => {
    const conversation = await ensureWorkspaceInboxFn({
      data: {
        workspaceId: input.workspaceId,
        workspaceName: input.workspaceName ?? null,
      },
    })
    await mergeInboxConversation(conversation)
    ensuredKeys.add(input.cacheKey)
  })().finally(() => {
    ensuredInflight.delete(input.cacheKey)
  })
  ensuredInflight.set(input.cacheKey, run)
  return run
}

export async function hydrateInboxConversation(conversationId: string): Promise<void> {
  const conversation = await getInboxConversationFn({ data: { conversationId } })
  await mergeInboxConversation(conversation)
}

export async function hydrateInboxConversationList(limit = 200): Promise<void> {
  const rows = await listInboxConversationsFn({ data: { limit } })
  if (!Array.isArray(rows) || rows.length === 0) return
  for (const conversation of rows) {
    await mergeInboxConversation(conversation)
  }
}

export async function hydrateInboxConversationDetails(conversationId: string): Promise<void> {
  const [channels, messages, threads] = await Promise.all([
    listInboxChannelsFn({ data: { conversationId } }).catch(() => []),
    listInboxMessagesFn({ data: { conversationId, limit: 200 } }).catch(() => []),
    listInboxThreadsFn({ data: { conversationId } }).catch(() => []),
  ])
  for (const channel of channels) {
    const existing = await getLocalInboxChannel(channel.id)
    if (isPendingRow(existing)) continue
    const clean: LocalInboxChannel = {
      ...channel,
      conversationId: channel.conversationId || conversationId,
      localOnly: false,
      pendingAction: undefined,
      pendingDelete: false,
      asAgentId: undefined,
    }
    await saveLocalInboxChannel(clean)
  }
  for (const message of messages) {
    const existing = await getLocalInboxMessage(message.id)
    if (isPendingRow(existing)) continue
    const clean: LocalInboxMessage = {
      ...message,
      localOnly: false,
      pendingAction: undefined,
      pendingDelete: false,
      asAgentId: undefined,
    }
    await saveLocalInboxMessage(clean)
  }
  for (const thread of threads) {
    const existing = await getLocalInboxThread(thread.id)
    if (isPendingRow(existing)) continue
    const clean: LocalInboxThread = {
      ...thread,
      conversationId: thread.conversationId || conversationId,
      localOnly: false,
      pendingAction: undefined,
      pendingDelete: false,
      asAgentId: undefined,
    }
    await saveLocalInboxThread(clean)
  }
}

export async function hydrateInboxThreadMessages(threadId: string, conversationId?: string | null): Promise<void> {
  const rows = await listInboxThreadMessagesFn({ data: { threadId, limit: 200 } })
  if (!Array.isArray(rows)) return
  for (const message of rows) {
    const existing = await getLocalInboxThreadMessage(message.id)
    if (isPendingRow(existing)) continue
    const clean: LocalInboxThreadMessage = {
      ...message,
      conversationId: conversationId ?? undefined,
      localOnly: false,
      pendingAction: undefined,
      pendingDelete: false,
      asAgentId: undefined,
    }
    await saveLocalInboxThreadMessage(clean)
  }
}

