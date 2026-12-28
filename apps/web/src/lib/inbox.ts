import type { JsonObject } from './json-value'

export type InboxInboxType =
  | 'direct'
  | 'group'
  | 'workspace'
  | 'personal'
  | 'agent_direct'

export type InboxParticipant = {
  id: string
  kind: 'user' | 'agent'
  name: string
  username: string | null
  image: string | null
  isAgent: boolean
  ownerId?: string | null
  isStandalone?: boolean
}

export type InboxConversation = {
  id: string
  creatorId: string
  type: string
  inboxType: InboxInboxType
  name: string | null
  isWorkspace: boolean
  workspaceId: string | null
  lastMessageId: string | null
  lastMessageAt: string | null
  lastMessageText: string | null
  lastMessageSenderId: string | null
  participantCount: number
  interactionCount: number
  dmKey: string | null
  createdAt: string
  updatedAt: string
  participants: InboxParticipant[]
  pinned?: boolean
  muted?: boolean
  unread?: boolean
  channelsEnabled?: boolean
}

export type InboxMessage = {
  id: string
  conversationId: string
  channelId: string | null
  replyTo?: string | null
  senderId: string
  senderKind: 'user' | 'agent'
  senderName?: string
  senderUsername?: string | null
  senderImage?: string | null
  content: string
  type: string
  isEncrypted: boolean
  threadCount: number
  createdAt: string
  updatedAt: string
}

export type InboxChannel = {
  id: string
  conversationId: string
  name: string
  slug: string
  kind: string
  position: number
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export type InboxThread = {
  id: string
  creatorId: string
  targetId: string
  conversationId: string
  title: string | null
  isLocked: boolean
  messageCount?: number
  createdAt: string
  updatedAt: string
}

export type InboxThreadMessage = {
  id: string
  threadId: string
  senderId: string
  senderKind: 'user' | 'agent'
  senderName?: string
  senderUsername?: string | null
  senderImage?: string | null
  content: string
  isEncrypted: boolean
  createdAt: string
  updatedAt: string
}

export type InboxDraft = {
  id: string
  conversationId: string
  scope: string
  content: string
  createdAt: string
  updatedAt: string
}

export const INBOX_DRAFT_SCOPE_MAIN = 'main'

export function normalizeInboxDraftScope(raw: string | null | undefined): string {
  const value = (raw ?? '').trim()
  if (!value || value === INBOX_DRAFT_SCOPE_MAIN) return INBOX_DRAFT_SCOPE_MAIN
  const cleaned = value
    .replace(/[^a-zA-Z0-9:_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160)
  return cleaned || INBOX_DRAFT_SCOPE_MAIN
}

export function inboxDraftId(
  userId: string,
  conversationId: string,
  scope = INBOX_DRAFT_SCOPE_MAIN,
): string {
  return `inbox_draft:${userId}:${conversationId}:${normalizeInboxDraftScope(scope)}`
}

export type AgentIdentity = {
  id: string
  ownerId: string
  parentId: string | null
  name: string
  username: string | null
  email: string | null
  bio: string | null
  avatarUrl: string | null
  agentType: string
  virtualId: string
  publicKey: string
  status: string
  isPublic: boolean
  isStandalone: boolean
  ownerLinked: boolean
  detachedAt: string | null
  createdAt: string
  updatedAt: string
  keychain?: {
    keyId: string
    publicKey: string
    algorithm: string
    mode: string
    status: string
  } | null
}

export type AgentMemoryRecord = {
  id: string
  agentId: string
  ownerId: string
  key: string
  content: string
  metadata?: JsonObject | null
  createdAt: string
  updatedAt: string
}

export type AgentPermissionRecord = {
  id: string
  agentId: string
  principalId: string
  principalKind: string
  permission: string
  grantedBy: string | null
  createdAt: string
  revokedAt: string | null
}

export type AgentOwnershipEventRecord = {
  id: string
  agentId: string
  action: string
  requestedBy: string
  requesterKind: string
  ownerConsentAt: string | null
  agentConsentAt: string | null
  targetOwnerId: string | null
  status: string
  createdAt: string
  updatedAt: string
  resolvedAt: string | null
}

const RESERVED_CHANNEL_SLUGS = new Set(['new', 'all'])

export function inboxHash(value: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36).padStart(7, '0')
}

export function dmKeyFor(principalIds: string[]): string {
  return Array.from(new Set(principalIds.filter(Boolean))).sort().join(':')
}

export function dmConversationId(principalIds: string[]): string {
  return `dm_${inboxHash(dmKeyFor(principalIds))}`
}

export function workspaceInboxId(workspaceId: string): string {
  return `inbox_ws_${workspaceId}`
}

export function personalInboxId(userId: string): string {
  return `inbox_me_${userId}`
}

export function generalChannelId(conversationId: string): string {
  return `ch_${conversationId}_general`
}

export function normalizeChannelSlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  if (!slug || RESERVED_CHANNEL_SLUGS.has(slug)) return ''
  return slug
}

export const INBOX_EVERYONE_MENTION = 'everyone'

export function normalizeInboxMentionName(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
}

export function isInboxEveryoneMention(raw: string | null | undefined): boolean {
  return normalizeInboxMentionName(raw) === INBOX_EVERYONE_MENTION
}

export function extractInboxMentionNames(content: string): string[] {
  const names: string[] = []
  const seen = new Set<string>()
  const regex = /@[A-Za-z0-9][A-Za-z0-9._-]*/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(content))) {
    const index = match.index
    const previous = index > 0 ? content[index - 1] : ''
    if (previous && !/[\s([{,;:]/.test(previous)) continue
    const name = normalizeInboxMentionName(match[0])
    if (!name || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

export function inboxMentionMatchesViewer(
  name: string,
  viewer: { id?: string | null; username?: string | null } | null | undefined,
): boolean {
  const needle = normalizeInboxMentionName(name)
  if (!needle || isInboxEveryoneMention(needle)) return false
  return [viewer?.username, viewer?.id]
    .map((value) => normalizeInboxMentionName(value))
    .some((value) => value.length > 0 && value === needle)
}

export type InboxMentionState = 'explicit' | 'self' | 'everyone' | null

export function inboxMessageMentionState(
  content: string,
  viewer: { id?: string | null; username?: string | null } | null | undefined,
  senderId?: string | null,
): InboxMentionState {
  const names = extractInboxMentionNames(content)
  let mentionedEveryone = false
  for (const name of names) {
    if (isInboxEveryoneMention(name)) {
      mentionedEveryone = true
      continue
    }
    if (inboxMentionMatchesViewer(name, viewer)) {
      return senderId && viewer?.id && senderId === viewer.id ? 'self' : 'explicit'
    }
  }
  return mentionedEveryone ? 'everyone' : null
}

export function normalizeAgentUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32)
}

export function inboxTypeSupportsChannels(inboxType: string): boolean {
  return inboxType === 'workspace' || inboxType === 'personal' || inboxType === 'group'
}

function participantUsernameLabel(participant: InboxParticipant): string {
  const username = participant.username?.trim().replace(/^@+/, '')
  if (username) return `@${username}`
  return participant.name.trim() || participant.id
}

export function conversationDisplayName(
  conversation: Pick<InboxConversation, 'name' | 'inboxType' | 'participants' | 'id'>,
  viewerId: string | null,
): string {
  if (conversation.inboxType === 'workspace') {
    return (conversation.name ?? '').trim().replace(/\s+inbox$/i, '').trim() || 'Workspace'
  }
  if (conversation.inboxType === 'direct' || conversation.inboxType === 'agent_direct') {
    const partner =
      conversation.participants.find((participant) => participant.id !== viewerId) ??
      conversation.participants.at(0)
    return partner ? participantUsernameLabel(partner) : 'Direct message'
  }
  const normalizedName = (conversation.name ?? '').trim().toLowerCase()
  if (
    conversation.inboxType === 'group' &&
    conversation.name?.trim() &&
    normalizedName !== 'group inbox' &&
    normalizedName !== 'group' &&
    normalizedName !== 'direct chat' &&
    normalizedName !== 'direct message'
  ) {
    return conversation.name.trim()
  }
  if (conversation.inboxType === 'personal') {
    const self =
      conversation.participants.find((participant) => participant.id === viewerId) ??
      conversation.participants.at(0)
    return self ? participantUsernameLabel(self) : 'Personal'
  }
  const others = conversation.participants.filter((participant) => participant.id !== viewerId)
  const visible = others.length > 0 ? others : conversation.participants
  if (visible.length > 0) {
    return visible.slice(0, 3).map(participantUsernameLabel).join(', ')
  }
  return 'Conversation'
}

export function sortInboxConversations<T extends InboxConversation>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const at = a.lastMessageAt ?? a.updatedAt
    const bt = b.lastMessageAt ?? b.updatedAt
    if (at !== bt) return bt.localeCompare(at)
    return a.id.localeCompare(b.id)
  })
}

export function formatInboxTime(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

export function participantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}
