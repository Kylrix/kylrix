import {
  applyRemoteInboxConversation,
  applyRemoteInboxConversations,
  applyRemoteInboxDrafts,
  deleteLocalInboxDraft,
  getLocalInboxChannelSync,
  getLocalInboxDraftSync,
  getLocalInboxMessageSync,
  getLocalInboxThreadMessageSync,
  getLocalInboxThreadSync,
  listLocalInboxDraftsSync,
  saveLocalInboxChannels,
  saveLocalInboxMessages,
  saveLocalInboxThreadMessages,
  saveLocalInboxThreads,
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
  getInboxConversationDetailsFn,
  getInboxConversationFn,
  listInboxConversationsFn,
  listInboxThreadMessagesFn,
} from '../../server/inbox'

function isPendingRow(row: { pendingAction?: string; pendingDelete?: boolean; localOnly?: boolean } | null): boolean {
  return Boolean(row && (row.pendingDelete || row.pendingAction || row.localOnly))
}

export async function mergeInboxConversation(conversation: InboxConversation): Promise<void> {
  await applyRemoteInboxConversation(conversation)
}

const ensuredKeys = new Set<string>()
const ensuredInflight = new Map<string, Promise<void>>()
const conversationListInflight = new Map<number, Promise<void>>()
const conversationDetailsInflight = new Map<string, Promise<void>>()
const threadMessagesInflight = new Map<string, Promise<void>>()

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
  const inflight = conversationListInflight.get(limit)
  if (inflight) return inflight
  const run = (async () => {
    const rows = await listInboxConversationsFn({ data: { limit } })
    if (!Array.isArray(rows) || rows.length === 0) return
    await applyRemoteInboxConversations(rows)
  })().finally(() => {
    conversationListInflight.delete(limit)
  })
  conversationListInflight.set(limit, run)
  return run
}

export async function hydrateInboxConversationDetails(
  conversationId: string,
  userId?: string | null,
): Promise<void> {
  const inflight = conversationDetailsInflight.get(conversationId)
  if (inflight) return inflight
  const run = (async () => {
    const details = await getInboxConversationDetailsFn({
      data: { conversationId, limit: 200 },
    })
    const channelRows = Array.isArray(details.channels) ? details.channels : []
    const messageRows = Array.isArray(details.messages) ? details.messages : []
    const threadRows = Array.isArray(details.threads) ? details.threads : []
    const draftRows = Array.isArray(details.drafts) ? details.drafts : []

    const channels: LocalInboxChannel[] = []
    for (const channel of channelRows) {
      if (isPendingRow(getLocalInboxChannelSync(channel.id))) continue
      channels.push({
        ...channel,
        conversationId: channel.conversationId || conversationId,
        localOnly: false,
        pendingAction: undefined,
        pendingDelete: false,
        asAgentId: undefined,
      })
    }

    const messages: LocalInboxMessage[] = []
    for (const message of messageRows) {
      if (isPendingRow(getLocalInboxMessageSync(message.id))) continue
      messages.push({
        ...message,
        localOnly: false,
        pendingAction: undefined,
        pendingDelete: false,
        asAgentId: undefined,
      })
    }

    const threads: LocalInboxThread[] = []
    for (const thread of threadRows) {
      if (isPendingRow(getLocalInboxThreadSync(thread.id))) continue
      threads.push({
        ...thread,
        conversationId: thread.conversationId || conversationId,
        localOnly: false,
        pendingAction: undefined,
        pendingDelete: false,
        asAgentId: undefined,
      })
    }

    const writes: Promise<void>[] = []
    if (channels.length > 0) writes.push(saveLocalInboxChannels(channels))
    if (messages.length > 0) writes.push(saveLocalInboxMessages(messages))
    if (threads.length > 0) writes.push(saveLocalInboxThreads(threads))
    if (writes.length > 0) await Promise.all(writes)
    if (userId) {
      await applyRemoteInboxDrafts(draftRows, userId)
      const remoteDraftIds = new Set(draftRows.map((draft) => draft.id))
      for (const localDraft of listLocalInboxDraftsSync(conversationId, userId)) {
        if (remoteDraftIds.has(localDraft.id)) continue
        if (isPendingRow(getLocalInboxDraftSync(localDraft.id))) continue
        await deleteLocalInboxDraft(localDraft.id)
      }
    }
  })().finally(() => {
    conversationDetailsInflight.delete(conversationId)
  })
  conversationDetailsInflight.set(conversationId, run)
  return run
}

export async function hydrateInboxThreadMessages(threadId: string, conversationId?: string | null): Promise<void> {
  const inflight = threadMessagesInflight.get(threadId)
  if (inflight) return inflight
  const run = (async () => {
    const rows = await listInboxThreadMessagesFn({ data: { threadId, limit: 200 } })
    if (!Array.isArray(rows) || rows.length === 0) return
    const messages: LocalInboxThreadMessage[] = []
    for (const message of rows) {
      if (isPendingRow(getLocalInboxThreadMessageSync(message.id))) continue
      messages.push({
        ...message,
        conversationId: conversationId ?? undefined,
        localOnly: false,
        pendingAction: undefined,
        pendingDelete: false,
        asAgentId: undefined,
      })
    }
    if (messages.length > 0) await saveLocalInboxThreadMessages(messages)
  })().finally(() => {
    threadMessagesInflight.delete(threadId)
  })
  threadMessagesInflight.set(threadId, run)
  return run
}
