import { ulid } from '@kylrix/protocol'
import {
  dmKeyFor,
  generalChannelId,
  inboxDraftId,
  normalizeChannelSlug,
  normalizeInboxDraftScope,
  sortInboxConversations,
} from '../inbox'
import type {
  InboxChannel,
  InboxConversation,
  InboxDraft,
  InboxMessage,
  InboxThread,
  InboxThreadMessage,
} from '../inbox'
import {
  createLocalStore,
  getLocalStoreRecordSync,
  listLocalStoreSync,
} from './store'

export type LocalInboxConversation = InboxConversation & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  pendingPatch?: Record<string, unknown> | null
  asAgentId?: string | null
}

export type LocalInboxMessage = InboxMessage & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  asAgentId?: string | null
}

export type LocalInboxChannel = InboxChannel & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  asAgentId?: string | null
}

export type LocalInboxThread = InboxThread & {
  conversationId: string
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  asAgentId?: string | null
}

export type LocalInboxThreadMessage = InboxThreadMessage & {
  conversationId?: string
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  asAgentId?: string | null
}

export type LocalInboxDraft = InboxDraft & {
  userId: string
  localOnly?: boolean
  pendingAction?: 'update'
  pendingDelete?: boolean
}

const conversationStore = createLocalStore<LocalInboxConversation>('inboxConversations')
const messageStore = createLocalStore<LocalInboxMessage>('inboxMessages')
const channelStore = createLocalStore<LocalInboxChannel>('inboxChannels')
const threadStore = createLocalStore<LocalInboxThread>('inboxThreads')
const threadMessageStore = createLocalStore<LocalInboxThreadMessage>('inboxThreadMessages')
const draftStore = createLocalStore<LocalInboxDraft>('inboxDrafts')

export function listLocalInboxConversationsSync(): LocalInboxConversation[] {
  return sortInboxConversations(
    listLocalStoreSync<LocalInboxConversation>('inboxConversations').filter(
      (row) => !row.pendingDelete,
    ),
  )
}

export function getLocalInboxConversationSync(id: string): LocalInboxConversation | null {
  return getLocalStoreRecordSync<LocalInboxConversation>('inboxConversations', id)
}

export async function listLocalInboxConversations(): Promise<LocalInboxConversation[]> {
  return listLocalInboxConversationsSync()
}

export async function getLocalInboxConversation(
  id: string,
): Promise<LocalInboxConversation | null> {
  const rows = await conversationStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function findLocalDirectConversation(
  principalIds: string[],
): Promise<LocalInboxConversation | null> {
  const dmKey = dmKeyFor(principalIds)
  const rows = await conversationStore.list()
  return (
    rows.find(
      (row) =>
        !row.pendingDelete &&
        row.type === 'direct' &&
        (row.dmKey === dmKey ||
          row.participants.map((participant) => participant.id).sort().join(':') === dmKey),
    ) ?? null
  )
}

export async function saveLocalInboxConversation(
  conversation: LocalInboxConversation,
): Promise<void> {
  await conversationStore.save(conversation)
}

export async function saveLocalInboxConversations(
  conversations: LocalInboxConversation[],
): Promise<void> {
  await conversationStore.saveMany(conversations)
}

export async function deleteLocalInboxConversation(id: string): Promise<void> {
  await conversationStore.remove(id)
}

function mergeRemoteInboxConversation(
  conversation: InboxConversation,
): LocalInboxConversation | null {
  const existing = getLocalStoreRecordSync<LocalInboxConversation>(
    'inboxConversations',
    conversation.id,
  )
  if (existing?.pendingDelete) return null
  if (existing?.pendingAction || existing?.pendingPatch) {
    return {
      ...conversation,
      ...existing,
      participants:
        existing.participants.length > 0 ? existing.participants : conversation.participants,
      interactionCount: Math.max(conversation.interactionCount, existing.interactionCount),
      lastMessageAt:
        (existing.lastMessageAt ?? '') >= (conversation.lastMessageAt ?? '')
          ? existing.lastMessageAt
          : conversation.lastMessageAt,
    }
  }
  return {
    ...conversation,
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
    pendingPatch: null,
  }
}

export async function applyRemoteInboxConversation(
  conversation: InboxConversation,
): Promise<LocalInboxConversation> {
  const existing = getLocalStoreRecordSync<LocalInboxConversation>(
    'inboxConversations',
    conversation.id,
  )
  if (existing?.pendingDelete) return existing
  const merged = mergeRemoteInboxConversation(conversation)
  if (!merged) return existing ?? conversation
  await conversationStore.save(merged)
  return merged
}

export async function applyRemoteInboxConversations(
  conversations: InboxConversation[],
): Promise<void> {
  const rows: LocalInboxConversation[] = []
  for (const conversation of conversations) {
    const merged = mergeRemoteInboxConversation(conversation)
    if (merged) rows.push(merged)
  }
  if (rows.length > 0) await conversationStore.saveMany(rows)
}

export function listLocalInboxMessagesSync(
  conversationId: string,
  channelId?: string | null,
): LocalInboxMessage[] {
  return listLocalStoreSync<LocalInboxMessage>('inboxMessages')
    .filter((row) => {
      if (row.pendingDelete) return false
      if (row.conversationId !== conversationId) return false
      if (channelId !== undefined && row.channelId !== channelId) return false
      return true
    })
    .sort((a, b) => {
      const at = a.createdAt
      const bt = b.createdAt
      if (at !== bt) return at < bt ? -1 : 1
      return a.id.localeCompare(b.id)
    })
}

export async function listLocalInboxMessages(
  conversationId: string,
  channelId?: string | null,
): Promise<LocalInboxMessage[]> {
  return listLocalInboxMessagesSync(conversationId, channelId)
}

export async function getLocalInboxMessage(id: string): Promise<LocalInboxMessage | null> {
  const rows = await messageStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export function getLocalInboxMessageSync(id: string): LocalInboxMessage | null {
  return getLocalStoreRecordSync<LocalInboxMessage>('inboxMessages', id)
}

export async function saveLocalInboxMessage(message: LocalInboxMessage): Promise<void> {
  await messageStore.save(message)
}

export async function saveLocalInboxMessages(messages: LocalInboxMessage[]): Promise<void> {
  await messageStore.saveMany(messages)
}

export async function deleteLocalInboxMessage(id: string): Promise<void> {
  await messageStore.remove(id)
}

export function buildLocalInboxMessage(input: {
  id?: string
  conversationId: string
  channelId: string | null
  replyTo?: string | null
  senderId: string
  senderKind: 'user' | 'agent'
  senderName?: string
  senderUsername?: string | null
  senderImage?: string | null
  content: string
  isEncrypted?: boolean
  asAgentId?: string | null
}): LocalInboxMessage {
  const now = new Date().toISOString()
  return {
    id: input.id || ulid(),
    conversationId: input.conversationId,
    channelId: input.channelId,
    replyTo: input.replyTo ?? null,
    senderId: input.senderId,
    senderKind: input.senderKind,
    senderName: input.senderName,
    senderUsername: input.senderUsername ?? null,
    senderImage: input.senderImage ?? null,
    content: input.content,
    type: 'text',
    isEncrypted: Boolean(input.isEncrypted),
    threadCount: 0,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
    asAgentId: input.asAgentId ?? null,
  }
}

export function buildLocalInboxConversation(input: {
  id?: string
  creatorId: string
  type: 'direct' | 'group'
  inboxType: InboxConversation['inboxType']
  name?: string | null
  workspaceId?: string | null
  isWorkspace?: boolean
  participants: InboxConversation['participants']
  asAgentId?: string | null
}): LocalInboxConversation {
  const now = new Date().toISOString()
  return {
    id: input.id || ulid(),
    creatorId: input.creatorId,
    type: input.type,
    inboxType: input.inboxType,
    name: input.name ?? null,
    isWorkspace: Boolean(input.isWorkspace),
    workspaceId: input.workspaceId ?? null,
    lastMessageId: null,
    lastMessageAt: null,
    lastMessageText: null,
    lastMessageSenderId: null,
    participantCount: input.participants.length,
    interactionCount: 0,
    dmKey: input.type === 'direct' ? dmKeyFor(input.participants.map((participant) => participant.id)) : null,
    createdAt: now,
    updatedAt: now,
    participants: input.participants,
    pinned: false,
    muted: false,
    unread: false,
    channelsEnabled:
      input.inboxType === 'group' ||
      input.inboxType === 'workspace' ||
      input.inboxType === 'personal',
    localOnly: true,
    pendingAction: 'create',
    asAgentId: input.asAgentId ?? null,
  }
}

export function listLocalInboxChannelsSync(conversationId: string): LocalInboxChannel[] {
  return listLocalStoreSync<LocalInboxChannel>('inboxChannels')
    .filter((row) => !row.pendingDelete && row.conversationId === conversationId)
    .sort((a, b) => {
      if (a.position !== b.position) return a.position - b.position
      return a.createdAt.localeCompare(b.createdAt)
    })
}

export async function listLocalInboxChannels(conversationId: string): Promise<LocalInboxChannel[]> {
  return listLocalInboxChannelsSync(conversationId)
}

export async function getLocalInboxChannel(id: string): Promise<LocalInboxChannel | null> {
  const rows = await channelStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export function getLocalInboxChannelSync(id: string): LocalInboxChannel | null {
  return getLocalStoreRecordSync<LocalInboxChannel>('inboxChannels', id)
}

export async function saveLocalInboxChannel(channel: LocalInboxChannel): Promise<void> {
  await channelStore.save(channel)
}

export async function saveLocalInboxChannels(channels: LocalInboxChannel[]): Promise<void> {
  await channelStore.saveMany(channels)
}

export async function deleteLocalInboxChannel(id: string): Promise<void> {
  await channelStore.remove(id)
}

export function buildLocalInboxChannel(input: {
  id?: string
  conversationId: string
  name: string
  kind?: string
  createdBy: string
  position?: number
  asAgentId?: string | null
}): LocalInboxChannel {
  const now = new Date().toISOString()
  const rawName = input.name.trim().replace(/^#+/, '')
  const name = rawName.slice(0, 64)
  const slug = normalizeChannelSlug(rawName) || rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return {
    id: input.id || ulid(),
    conversationId: input.conversationId,
    name,
    slug,
    kind: input.kind || 'custom',
    position: input.position ?? 1,
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
    asAgentId: input.asAgentId ?? null,
  }
}

export function listLocalInboxThreadsSync(conversationId: string): LocalInboxThread[] {
  return listLocalStoreSync<LocalInboxThread>('inboxThreads')
    .filter((row) => !row.pendingDelete && row.conversationId === conversationId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function listLocalInboxThreads(conversationId: string): Promise<LocalInboxThread[]> {
  return listLocalInboxThreadsSync(conversationId)
}

export async function getLocalInboxThread(id: string): Promise<LocalInboxThread | null> {
  const rows = await threadStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export function getLocalInboxThreadSync(id: string): LocalInboxThread | null {
  return getLocalStoreRecordSync<LocalInboxThread>('inboxThreads', id)
}

export async function saveLocalInboxThread(thread: LocalInboxThread): Promise<void> {
  await threadStore.save(thread)
}

export async function saveLocalInboxThreads(threads: LocalInboxThread[]): Promise<void> {
  await threadStore.saveMany(threads)
}

export async function deleteLocalInboxThread(id: string): Promise<void> {
  await threadStore.remove(id)
}

export function buildLocalInboxThread(input: {
  id?: string
  conversationId: string
  messageId: string
  creatorId: string
  title?: string | null
  asAgentId?: string | null
}): LocalInboxThread {
  const now = new Date().toISOString()
  return {
    id: input.id || ulid(),
    creatorId: input.creatorId,
    targetId: input.messageId,
    conversationId: input.conversationId,
    title: input.title ?? null,
    isLocked: false,
    messageCount: 0,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
    asAgentId: input.asAgentId ?? null,
  }
}

export function listLocalInboxThreadMessagesSync(threadId: string): LocalInboxThreadMessage[] {
  return listLocalStoreSync<LocalInboxThreadMessage>('inboxThreadMessages')
    .filter((row) => !row.pendingDelete && row.threadId === threadId)
    .sort((a, b) => {
      const at = a.createdAt
      const bt = b.createdAt
      if (at !== bt) return at < bt ? -1 : 1
      return a.id.localeCompare(b.id)
    })
}

export async function listLocalInboxThreadMessages(
  threadId: string,
): Promise<LocalInboxThreadMessage[]> {
  return listLocalInboxThreadMessagesSync(threadId)
}

export async function getLocalInboxThreadMessage(
  id: string,
): Promise<LocalInboxThreadMessage | null> {
  const rows = await threadMessageStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export function getLocalInboxThreadMessageSync(
  id: string,
): LocalInboxThreadMessage | null {
  return getLocalStoreRecordSync<LocalInboxThreadMessage>('inboxThreadMessages', id)
}

export async function saveLocalInboxThreadMessage(
  message: LocalInboxThreadMessage,
): Promise<void> {
  await threadMessageStore.save(message)
}

export async function saveLocalInboxThreadMessages(
  messages: LocalInboxThreadMessage[],
): Promise<void> {
  await threadMessageStore.saveMany(messages)
}

export async function deleteLocalInboxThreadMessage(id: string): Promise<void> {
  await threadMessageStore.remove(id)
}

export function buildLocalInboxThreadMessage(input: {
  id?: string
  threadId: string
  conversationId?: string
  senderId: string
  senderKind: 'user' | 'agent'
  senderName?: string
  senderUsername?: string | null
  senderImage?: string | null
  content: string
  isEncrypted?: boolean
  asAgentId?: string | null
}): LocalInboxThreadMessage {
  const now = new Date().toISOString()
  return {
    id: input.id || ulid(),
    threadId: input.threadId,
    conversationId: input.conversationId,
    senderId: input.senderId,
    senderKind: input.senderKind,
    senderName: input.senderName,
    senderUsername: input.senderUsername ?? null,
    senderImage: input.senderImage ?? null,
    content: input.content,
    isEncrypted: Boolean(input.isEncrypted),
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
    asAgentId: input.asAgentId ?? null,
  }
}

export function listLocalInboxDraftsSync(
  conversationId?: string | null,
  userId?: string | null,
): LocalInboxDraft[] {
  return listLocalStoreSync<LocalInboxDraft>('inboxDrafts')
    .filter((row) => {
      if (row.pendingDelete) return false
      if (conversationId && row.conversationId !== conversationId) return false
      if (userId && row.userId !== userId) return false
      return true
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function listLocalInboxDrafts(
  conversationId?: string | null,
  userId?: string | null,
): Promise<LocalInboxDraft[]> {
  const rows = await draftStore.list()
  return rows
    .filter((row) => {
      if (row.pendingDelete) return false
      if (conversationId && row.conversationId !== conversationId) return false
      if (userId && row.userId !== userId) return false
      return true
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function getLocalInboxDraftSync(id: string): LocalInboxDraft | null {
  return getLocalStoreRecordSync<LocalInboxDraft>('inboxDrafts', id)
}

export async function getLocalInboxDraft(id: string): Promise<LocalInboxDraft | null> {
  const rows = await draftStore.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalInboxDraft(draft: LocalInboxDraft): Promise<void> {
  await draftStore.save(draft)
}

export async function saveLocalInboxDrafts(drafts: LocalInboxDraft[]): Promise<void> {
  await draftStore.saveMany(drafts)
}

export async function deleteLocalInboxDraft(id: string): Promise<void> {
  await draftStore.remove(id)
}

export function buildLocalInboxDraft(input: {
  id?: string
  userId: string
  conversationId: string
  scope?: string | null
  content: string
  createdAt?: string
}): LocalInboxDraft {
  const now = new Date().toISOString()
  const scope = normalizeInboxDraftScope(input.scope)
  return {
    id: input.id ?? inboxDraftId(input.userId, input.conversationId, scope),
    userId: input.userId,
    conversationId: input.conversationId,
    scope,
    content: input.content,
    createdAt: input.createdAt ?? now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'update',
    pendingDelete: false,
  }
}

function mergeRemoteInboxDraft(
  draft: InboxDraft,
  userId: string,
): LocalInboxDraft | null {
  const existing = getLocalStoreRecordSync<LocalInboxDraft>('inboxDrafts', draft.id)
  if (existing?.pendingDelete) return null
  if (
    existing &&
    (existing.pendingAction || existing.localOnly) &&
    existing.updatedAt >= draft.updatedAt
  ) {
    return existing
  }
  return {
    ...draft,
    userId: userId || existing?.userId || '',
    scope: normalizeInboxDraftScope(draft.scope),
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
  }
}

export async function applyRemoteInboxDraft(
  draft: InboxDraft,
  userId: string,
): Promise<LocalInboxDraft | null> {
  const merged = mergeRemoteInboxDraft(draft, userId)
  if (!merged) return null
  if (merged === getLocalStoreRecordSync<LocalInboxDraft>('inboxDrafts', draft.id)) {
    return merged
  }
  await draftStore.save(merged)
  return merged
}

export async function applyRemoteInboxDrafts(
  drafts: InboxDraft[],
  userId: string,
): Promise<void> {
  const rows: LocalInboxDraft[] = []
  for (const draft of drafts) {
    const merged = mergeRemoteInboxDraft(draft, userId)
    if (merged && merged.localOnly !== true && merged.pendingDelete !== true) rows.push(merged)
  }
  if (rows.length > 0) await draftStore.saveMany(rows)
}

export function generalChannelForLocalConversation(
  conversation: LocalInboxConversation,
): LocalInboxChannel {
  const existing = listLocalInboxChannelsSync(conversation.id).find(
    (channel) => channel.slug === 'general',
  )
  if (existing) return existing
  const now = new Date().toISOString()
  return {
    id: generalChannelId(conversation.id),
    conversationId: conversation.id,
    name: 'general',
    slug: 'general',
    kind: 'default',
    position: 0,
    createdBy: conversation.creatorId,
    createdAt: now,
    updatedAt: now,
  }
}
