import { ulid } from '@kylrix/protocol'
import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { db } from './db/client'
import { ensureInboxSchema } from './db/migrate-inbox'
import {
  agentPermissions,
  agents,
  conversationMembers,
  conversations,
  inboxChannels,
  inboxDrafts,
  messages,
  threadMessages,
  threads,
  user,
  workspaceMembers,
  workspaces,
} from './db/schema'
import { broadcastRealtimeEvent, scheduleBackgroundTask } from './realtime'
import { canReadWorkspace } from './workspaces.server'
import {
  dmConversationId,
  dmKeyFor,
  extractInboxMentionNames,
  generalChannelId,
  inboxDraftId,
  inboxHash,
  inboxTypeSupportsChannels,
  isInboxEveryoneMention,
  normalizeChannelSlug,
  normalizeInboxDraftScope,
  normalizeInboxMentionName,
  personalInboxId,
  workspaceInboxId,
} from '../lib/inbox'
import type {
  InboxChannel,
  InboxConversation,
  InboxDraft,
  InboxInboxType,
  InboxMessage,
  InboxParticipant,
  InboxThread,
  InboxThreadMessage,
} from '../lib/inbox'
import { InboxError } from './inbox-errors'
import { createNotification } from './notifications-send'

const MAX_CONTENT_LENGTH = 20_000
const DEFAULT_LIST_LIMIT = 100
const MAX_LIST_LIMIT = 200
const MAX_CONVERSATIONS = 200

type AgentRow = typeof agents.$inferSelect
type ConversationRow = typeof conversations.$inferSelect
type ConversationMemberRow = typeof conversationMembers.$inferSelect
type MessageRow = typeof messages.$inferSelect
type ChannelRow = typeof inboxChannels.$inferSelect
type DraftRow = typeof inboxDrafts.$inferSelect
type ThreadRow = typeof threads.$inferSelect
type ThreadMessageRow = typeof threadMessages.$inferSelect

export type PrincipalInput = {
  id: string
  kind?: 'user' | 'agent'
}

export type InboxActor = {
  id: string
  kind: 'user' | 'agent'
  ownerId: string
  agent: AgentRow | null
}

type PrincipalProfile = InboxParticipant

function nowIso(): string {
  return new Date().toISOString()
}

function clampLimit(value: unknown, fallback = DEFAULT_LIST_LIMIT): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.max(1, Math.min(MAX_LIST_LIMIT, Math.floor(numeric)))
}

function parseJson(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function normalizeContent(raw: unknown): string {
  const content = typeof raw === 'string' ? raw.trim() : ''
  if (!content) throw new InboxError(400, 'Message content is required')
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new InboxError(413, `Message exceeds ${MAX_CONTENT_LENGTH} characters`)
  }
  return content
}

function normalizeDraftContent(raw: unknown): string {
  const content = typeof raw === 'string' ? raw : ''
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new InboxError(413, `Draft exceeds ${MAX_CONTENT_LENGTH} characters`)
  }
  return content
}

function memberIdFor(conversationId: string, principalId: string): string {
  return `cm_${inboxHash(`${conversationId}|${principalId}`)}`
}

export async function ownedAgentIds(userId: string): Promise<string[]> {
  await ensureInboxSchema()
  const rows = await db
    .select({ id: agents.id })
    .from(agents)
    .where(
      and(
        eq(agents.ownerId, userId),
        eq(agents.ownerLinked, true),
        isNull(agents.detachedAt),
      ),
    )
    .limit(500)
  return rows.map((row) => row.id)
}

export async function accessiblePrincipalIds(userId: string): Promise<string[]> {
  const agentIds = await ownedAgentIds(userId)
  return Array.from(new Set([userId, ...agentIds]))
}

async function loadAgent(agentId: string): Promise<AgentRow | null> {
  const rows = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1)
  return rows.at(0) ?? null
}

export async function resolveInboxActor(
  ownerUserId: string,
  requestedAgentId?: string | null,
  authAgentId?: string | null,
): Promise<InboxActor> {
  await ensureInboxSchema()
  const candidate = (requestedAgentId ?? '').trim() || (authAgentId ?? '').trim()
  if (!candidate) {
    return { id: ownerUserId, kind: 'user', ownerId: ownerUserId, agent: null }
  }
  const agent = await loadAgent(candidate)
  if (!agent) throw new InboxError(404, 'Agent identity not found')
  const isSelfAccount = agent.id === ownerUserId
  const isLinkedOwner = agent.ownerId === ownerUserId && agent.ownerLinked && !agent.detachedAt
  if (!isSelfAccount && !isLinkedOwner) {
    throw new InboxError(403, 'You can only act as an agent you own and are linked to')
  }
  return {
    id: agent.id,
    kind: 'agent',
    ownerId: agent.ownerId,
    agent,
  }
}

async function resolvePrincipalInput(
  input: PrincipalInput,
): Promise<{ id: string; kind: 'user' | 'agent'; ownerId?: string }> {
  const id = input.id.trim()
  if (!id) throw new InboxError(400, 'Participant id is required')
  if (input.kind === 'agent') {
    const agent = await loadAgent(id)
    if (!agent) throw new InboxError(404, 'Agent participant not found')
    return { id, kind: 'agent', ownerId: agent.ownerId }
  }
  if (input.kind === 'user') {
    const rows = await db.select({ id: user.id }).from(user).where(eq(user.id, id)).limit(1)
    if (!rows.at(0)) throw new InboxError(404, 'User participant not found')
    return { id, kind: 'user' }
  }
  const agent = await loadAgent(id)
  if (agent) return { id, kind: 'agent', ownerId: agent.ownerId }
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.id, id)).limit(1)
  if (rows.at(0)) return { id, kind: 'user' }
  throw new InboxError(404, 'Participant not found')
}

async function profileForAgent(row: AgentRow): Promise<PrincipalProfile> {
  const config = parseJson(row.config)
  const name =
    (row.displayName || '').trim() ||
    (typeof config.name === 'string' ? config.name.trim() : '') ||
    row.username ||
    'Agent'
  return {
    id: row.id,
    kind: 'agent',
    name,
    username: row.username ?? (typeof config.username === 'string' ? config.username : null),
    image: row.avatarUrl ?? null,
    isAgent: true,
    ownerId: row.ownerId,
    isStandalone: row.isStandalone,
  }
}

type UserProfileRow = {
  id: string
  name: string
  username: string | null
  image: string | null
}

async function loadPrincipalProfiles(ids: string[]): Promise<Map<string, PrincipalProfile>> {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  const map = new Map<string, PrincipalProfile>()
  if (unique.length === 0) return map
  const [userRows, agentRows] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
      })
      .from(user)
      .where(inArray(user.id, unique))
      .limit(500),
    db.select().from(agents).where(inArray(agents.id, unique)).limit(500),
  ])
  for (const row of userRows as UserProfileRow[]) {
    map.set(row.id, {
      id: row.id,
      kind: 'user',
      name: (row.name || row.username || 'Kylrix user').trim(),
      username: row.username ?? null,
      image: row.image ?? null,
      isAgent: false,
    })
  }
  for (const row of agentRows) {
    map.set(row.id, await profileForAgent(row))
  }
  // Preserve ordering-independent fallback for ids that might not exist in either table.
  for (const id of unique) {
    if (!map.has(id)) {
      map.set(id, {
        id,
        kind: 'user',
        name: 'Kylrix user',
        username: null,
        image: null,
        isAgent: false,
      })
    }
  }
  return map
}

async function loadActorProfile(actor: InboxActor): Promise<Map<string, PrincipalProfile>> {
  if (actor.kind === 'agent' && actor.agent) {
    return new Map([[actor.id, await profileForAgent(actor.agent)]])
  }
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
    })
    .from(user)
    .where(eq(user.id, actor.id))
    .limit(1)
  const row = rows.at(0)
  return new Map([
    [
      actor.id,
      {
        id: actor.id,
        kind: 'user',
        name: (row?.name || row?.username || 'Kylrix user').trim(),
        username: row?.username ?? null,
        image: row?.image ?? null,
        isAgent: false,
      },
    ],
  ])
}

async function memberPrincipalIds(conversationId: string): Promise<string[]> {
  const rows = await db
    .select({
      userId: conversationMembers.userId,
      memberKind: conversationMembers.memberKind,
      agentId: conversationMembers.agentId,
    })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId))
    .limit(500)
  return rows.map((row) => row.userId)
}

async function ensureConversationMember(
  conversationId: string,
  principal: { id: string; kind: 'user' | 'agent' },
  role = 'member',
): Promise<ConversationMemberRow> {
  const id = memberIdFor(conversationId, principal.id)
  const existing = await db
    .select()
    .from(conversationMembers)
    .where(eq(conversationMembers.id, id))
    .limit(1)
  if (existing.at(0)) return existing.at(0)!
  const nowMs = Date.now()
  await db
    .insert(conversationMembers)
    .values({
      id,
      conversationId,
      userId: principal.id,
      role,
      joinedAt: nowMs,
      memberKind: principal.kind,
      agentId: principal.kind === 'agent' ? principal.id : null,
      lastReadAt: null,
      isPinned: false,
      isMuted: false,
    })
    .onConflictDoNothing()
  const created = await db
    .select()
    .from(conversationMembers)
    .where(eq(conversationMembers.id, id))
    .limit(1)
  if (!created.at(0)) throw new InboxError(500, 'Failed to add conversation member')
  return created.at(0)!
}

async function findMemberForPrincipals(
  conversationId: string,
  allowedPrincipals: string[],
): Promise<ConversationMemberRow | null> {
  if (allowedPrincipals.length === 0) return null
  const rows = await db
    .select()
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        inArray(conversationMembers.userId, allowedPrincipals),
      ),
    )
    .limit(10)
  if (rows.length === 0) return null
  return rows.find((row) => row.userId === allowedPrincipals[0]) ?? rows[0]
}

async function findConversationRow(conversationId: string): Promise<ConversationRow> {
  const rows = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1)
  const row = rows.at(0)
  if (!row || row.isDeleted) throw new InboxError(404, 'Conversation not found')
  return row
}

async function assertConversationAccess(
  userId: string,
  conversationId: string,
  requestedAgentId?: string | null,
  authAgentId?: string | null,
  harnessId?: string | null,
): Promise<{
  conversation: ConversationRow
  actor: InboxActor
  allowedPrincipals: string[]
  agentContext: boolean
}> {
  await ensureInboxSchema()
  const [conversation, actor] = await Promise.all([
    findConversationRow(conversationId),
    resolveInboxActor(userId, requestedAgentId, authAgentId),
  ])
  let allowedPrincipals: string[]
  let permitted: boolean
  const agentContext = actor.kind === 'agent' || Boolean(authAgentId) || Boolean(harnessId)
  if (conversation.inboxType === 'workspace') {
    // Workspace inbox access is always derived from current workspace membership,
    // never from cached conversation_members rows left behind after removal.
    // Agents and harnesses are strictly siloed from shared workspace inboxes:
    // shared workspace members can never instruct an owner's agent through chat.
    if (agentContext) {
      throw new InboxError(
        403,
        'Agent and harness contexts cannot access shared workspace inboxes. Use owner-only direct chats, and register instructors explicitly on the agent or session.',
        'workspace_inbox_forbidden',
      )
    }
    allowedPrincipals = Array.from(new Set([userId, actor.ownerId, actor.id]))
    permitted = Boolean(
      conversation.workspaceId &&
        (await canReadWorkspace(userId, conversation.workspaceId)),
    )
  } else {
    allowedPrincipals = await accessiblePrincipalIds(userId)
    if (actor.kind === 'user' && !allowedPrincipals.includes(userId)) allowedPrincipals.unshift(userId)
    if (!allowedPrincipals.includes(actor.id)) allowedPrincipals.unshift(actor.id)
    const creatorAllowed = allowedPrincipals.includes(conversation.creatorId)
    if (agentContext) {
      if (!creatorAllowed) {
        throw new InboxError(
          403,
          'Agent and harness contexts only accept conversations from their own owner account.',
          'cross_owner_conversation_forbidden',
        )
      }
      const members = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, conversationId))
        .limit(200)
      if (members.some((member) => !allowedPrincipals.includes(member.userId))) {
        throw new InboxError(
          403,
          'Agent and harness contexts cannot join conversations with external accounts.',
          'external_participant_forbidden',
        )
      }
    }
    if (creatorAllowed) {
      permitted = true
    } else {
      const member = await findMemberForPrincipals(conversationId, allowedPrincipals)
      permitted = Boolean(member)
      if (!permitted && conversation.inboxType === 'personal') {
        permitted = conversation.creatorId === userId
      }
      if (!permitted) {
        // Standalone agents may be granted explicit access through the permissions table.
        const permissionRows = await db
          .select({ id: agentPermissions.id })
          .from(agentPermissions)
          .where(
            and(
              eq(agentPermissions.agentId, conversation.creatorId),
              eq(agentPermissions.principalId, actor.id),
              isNull(agentPermissions.revokedAt),
            ),
          )
          .limit(1)
          .catch(() => [])
        permitted = permissionRows.length > 0
      }
    }
  }
  if (!permitted) throw new InboxError(403, 'You do not have access to this conversation')
  return { conversation, actor, allowedPrincipals, agentContext }
}

async function workspaceParticipantIdsMap(
  workspaceIds: string[],
): Promise<Map<string, string[]>> {
  const unique = Array.from(new Set(workspaceIds.filter(Boolean)))
  const map = new Map<string, string[]>()
  if (unique.length === 0) return map
  const [ownerRows, memberRows] = await Promise.all([
    db
      .select({ id: workspaces.id, creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(inArray(workspaces.id, unique))
      .limit(500),
    db
      .select({ workspaceId: workspaceMembers.workspaceId, userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(inArray(workspaceMembers.workspaceId, unique))
      .limit(2000),
  ])
  const sets = new Map<string, Set<string>>()
  for (const row of ownerRows) {
    const ids = sets.get(row.id) ?? new Set<string>()
    if (row.creatorId) ids.add(row.creatorId)
    if (row.ownerId) ids.add(row.ownerId)
    sets.set(row.id, ids)
  }
  for (const member of memberRows) {
    const ids = sets.get(member.workspaceId) ?? new Set<string>()
    ids.add(member.userId)
    sets.set(member.workspaceId, ids)
  }
  for (const [workspaceId, ids] of sets) {
    map.set(workspaceId, Array.from(ids))
  }
  return map
}

function principalUsernameLabel(participant: PrincipalProfile): string {
  const username = participant.username?.trim().replace(/^@+/, '')
  if (username) return `@${username}`
  return participant.name.trim() || participant.id
}

function cleanWorkspaceChatName(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/\s+inbox$/i, '').trim() || 'Workspace'
}

async function toConversationDtos(
  rows: ConversationRow[],
  viewerPrincipals: string[],
  preferredPrincipal: string,
): Promise<InboxConversation[]> {
  if (rows.length === 0) return []
  const conversationIds = rows.map((row) => row.id)
  const workspaceIds = rows
    .filter((row) => row.inboxType === 'workspace' && row.workspaceId)
    .map((row) => row.workspaceId!)
  const [memberRows, workspaceParticipants] = await Promise.all([
    db
      .select()
      .from(conversationMembers)
      .where(inArray(conversationMembers.conversationId, conversationIds))
      .limit(2000),
    workspaceParticipantIdsMap(workspaceIds),
  ])
  const membersByConversation = new Map<string, ConversationMemberRow[]>()
  for (const row of memberRows) {
    const list = membersByConversation.get(row.conversationId) ?? []
    list.push(row)
    membersByConversation.set(row.conversationId, list)
  }
  const principalIds = new Set<string>()
  for (const row of rows) {
    principalIds.add(row.creatorId)
    for (const member of membersByConversation.get(row.id) ?? []) {
      principalIds.add(member.userId)
    }
    if (row.inboxType === 'workspace' && row.workspaceId) {
      for (const id of workspaceParticipants.get(row.workspaceId) ?? []) {
        principalIds.add(id)
      }
    }
  }
  const profiles = await loadPrincipalProfiles(Array.from(principalIds))
  const viewerSet = new Set(viewerPrincipals)

  return rows.map((row) => {
    const members = membersByConversation.get(row.id) ?? []
    const participantIds = new Set<string>()
    for (const member of members) participantIds.add(member.userId)
    if (row.inboxType === 'workspace' && row.workspaceId) {
      for (const id of workspaceParticipants.get(row.workspaceId) ?? []) {
        participantIds.add(id)
      }
    }
    if (participantIds.size === 0) participantIds.add(row.creatorId)
    const participants = Array.from(participantIds)
      .map((id) => profiles.get(id))
      .filter((entry): entry is PrincipalProfile => Boolean(entry))
    if (participants.length === 0) {
      const fallback = profiles.get(row.creatorId)
      if (fallback) participants.push(fallback)
    }
    const membership =
      members.find((member) => member.userId === preferredPrincipal) ??
      members.find((member) => viewerSet.has(member.userId)) ??
      null
    const workspaceParticipantIds =
      row.inboxType === 'workspace' && row.workspaceId
        ? (workspaceParticipants.get(row.workspaceId) ?? [])
        : []
    const isWorkspaceParticipant = workspaceParticipantIds.some((id) => viewerSet.has(id))
    const canTrackUnread = Boolean(membership || isWorkspaceParticipant)
    const lastReadAt = membership?.lastReadAt ?? null
    const lastSender = row.lastMessageSenderId
    const unread = Boolean(
      canTrackUnread &&
        lastSender &&
        lastSender !== preferredPrincipal &&
        row.lastMessageAt &&
        (!lastReadAt || row.lastMessageAt > lastReadAt),
    )
    const dto: InboxConversation = {
      id: row.id,
      creatorId: row.creatorId,
      type: row.type,
      inboxType: (row.inboxType || 'direct') as InboxInboxType,
      name: row.name ?? row.title ?? null,
      isWorkspace: Boolean(row.isWorkspace),
      workspaceId: row.workspaceId ?? null,
      lastMessageId: row.lastMessageId ?? null,
      lastMessageAt: row.lastMessageAt ?? null,
      lastMessageText: row.lastMessageText ?? null,
      lastMessageSenderId: row.lastMessageSenderId ?? null,
      participantCount:
        row.inboxType === 'workspace'
          ? Math.max(row.participantCount ?? 0, participants.length)
          : (row.participantCount ?? participants.length),
      interactionCount: row.interactionCount,
      dmKey: row.dmKey ?? null,
      createdAt: row.createdAt ?? row.updatedAt ?? nowIso(),
      updatedAt: row.updatedAt ?? row.createdAt ?? nowIso(),
      participants,
      pinned: Boolean(membership?.isPinned),
      muted: Boolean(membership?.isMuted),
      unread,
      channelsEnabled: inboxTypeSupportsChannels(row.inboxType || 'direct'),
    }
    if (dto.inboxType === 'workspace') {
      dto.name = cleanWorkspaceChatName(dto.name)
    } else if (dto.inboxType === 'direct' || dto.inboxType === 'agent_direct') {
      const partner = participants.find((participant) => participant.id !== preferredPrincipal)
      if (partner) dto.name = principalUsernameLabel(partner)
    } else if (dto.inboxType === 'personal') {
      const self =
        participants.find((participant) => participant.id === preferredPrincipal) ??
        participants.at(0)
      if (self) dto.name = principalUsernameLabel(self)
    } else {
      const normalizedName = (dto.name ?? '').trim().toLowerCase()
      if (
        !dto.name?.trim() ||
        normalizedName === 'group inbox' ||
        normalizedName === 'group' ||
        normalizedName === 'direct chat' ||
        normalizedName === 'direct message'
      ) {
        const others = participants.filter((participant) => participant.id !== preferredPrincipal)
        const visible = others.length > 0 ? others : participants
        if (visible.length > 0) {
          dto.name = visible
            .slice(0, 3)
            .map(principalUsernameLabel)
            .join(', ')
        }
      }
    }
    return dto
  })
}

async function ensureDefaultChannel(conversationId: string, createdBy: string): Promise<ChannelRow> {
  const existing = await db
    .select()
    .from(inboxChannels)
    .where(
      and(
        eq(inboxChannels.conversationId, conversationId),
        eq(inboxChannels.slug, 'general'),
      ),
    )
    .limit(1)
  if (existing.at(0)) return existing.at(0)!
  const now = nowIso()
  const id = generalChannelId(conversationId)
  const existingById = await db
    .select()
    .from(inboxChannels)
    .where(eq(inboxChannels.id, id))
    .limit(1)
  if (existingById.at(0)) return existingById.at(0)!
  await db
    .insert(inboxChannels)
    .values({
      id,
      conversationId,
      name: 'general',
      slug: 'general',
      kind: 'default',
      createdBy,
      position: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  const created = await db
    .select()
    .from(inboxChannels)
    .where(eq(inboxChannels.id, id))
    .limit(1)
  if (!created.at(0)) throw new InboxError(500, 'Failed to create general channel')
  return created.at(0)!
}

function toChannelDto(row: ChannelRow): InboxChannel {
  return {
    id: row.id,
    conversationId: row.conversationId,
    name: row.name,
    slug: row.slug,
    kind: row.kind ?? 'custom',
    position: row.position ?? 0,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt ?? nowIso(),
    updatedAt: row.updatedAt ?? row.createdAt ?? nowIso(),
  }
}

function toDraftDto(row: DraftRow): InboxDraft {
  return {
    id: row.id,
    conversationId: row.conversationId,
    scope: row.scope || 'main',
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function broadcastInboxDraft(
  userId: string,
  input: {
    rowId: string
    action: 'create' | 'update' | 'delete'
    conversationId: string
    scope: string
    draft?: InboxDraft
  },
): Promise<void> {
  const task = (async () => {
    try {
      await broadcastRealtimeEvent({
        recipientIds: [userId],
        kind: 'inbox_draft',
        rowId: input.rowId,
        action: input.action,
        workspaceId: null,
        payload: {
          conversationId: input.conversationId,
          scope: input.scope,
          ...(input.draft ? { draft: input.draft } : {}),
        },
      })
    } catch {
      /* realtime is best-effort; durable writes already succeeded */
    }
  })()
  scheduleBackgroundTask(task)
}

function toMessageDto(row: MessageRow, profiles: Map<string, PrincipalProfile>): InboxMessage {
  const sender = profiles.get(row.senderId)
  const senderKind = row.senderKind === 'agent' ? 'agent' : sender?.kind === 'agent' ? 'agent' : 'user'
  return {
    id: row.id,
    conversationId: row.conversationId,
    channelId: row.channelId ?? null,
    replyTo: row.replyTo ?? null,
    senderId: row.senderId,
    senderKind,
    senderName: sender?.name,
    senderUsername: sender?.username ?? null,
    senderImage: sender?.image ?? null,
    content: row.content ?? '',
    type: row.type,
    isEncrypted: Boolean(row.isEncrypted),
    threadCount: row.threadCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toThreadMessageDto(
  row: ThreadMessageRow,
  profiles: Map<string, PrincipalProfile>,
): InboxThreadMessage {
  const sender = profiles.get(row.senderId)
  return {
    id: row.id,
    threadId: row.threadId,
    senderId: row.senderId,
    senderKind: row.senderKind === 'agent' ? 'agent' : sender?.kind === 'agent' ? 'agent' : 'user',
    senderName: sender?.name,
    senderUsername: sender?.username ?? null,
    senderImage: sender?.image ?? null,
    content: row.content,
    isEncrypted: Boolean(row.isEncrypted),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toThreadDto(row: ThreadRow, conversationId: string, messageCount?: number): InboxThread {
  return {
    id: row.id,
    creatorId: row.creatorId,
    targetId: row.targetId,
    conversationId,
    title: row.title ?? null,
    isLocked: Boolean(row.isLocked),
    ...(messageCount !== undefined ? { messageCount } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function conversationRecipientIds(conversation: ConversationRow): Promise<string[]> {
  const [members, workspaceParticipants] = await Promise.all([
    memberPrincipalIds(conversation.id),
    conversation.inboxType === 'workspace' && conversation.workspaceId
      ? workspaceParticipantIdsMap([conversation.workspaceId])
      : Promise.resolve(new Map<string, string[]>()),
  ])
  const ids = new Set<string>([...members, conversation.creatorId].filter(Boolean))
  if (conversation.inboxType === 'workspace' && conversation.workspaceId) {
    for (const id of workspaceParticipants.get(conversation.workspaceId) ?? []) {
      ids.add(id)
    }
  }
  if (ids.size === 0) return []
  const agentRows = await db
    .select({
      id: agents.id,
      ownerId: agents.ownerId,
      ownerLinked: agents.ownerLinked,
      isStandalone: agents.isStandalone,
    })
    .from(agents)
    .where(inArray(agents.id, Array.from(ids)))
    .limit(500)
  const agentMap = new Map(agentRows.map((row) => [row.id, row]))
  const recipients = new Set<string>()
  for (const id of ids) {
    const agent = agentMap.get(id)
    if (!agent) {
      recipients.add(id)
      continue
    }
    if (agent.ownerLinked && agent.ownerId) recipients.add(agent.ownerId)
    if (agent.isStandalone) recipients.add(agent.id)
  }
  return Array.from(recipients)
}

function mentionConversationLabel(conversation: ConversationRow): string {
  const name = (conversation.name ?? '').trim()
  if (conversation.inboxType === 'workspace') return cleanWorkspaceChatName(name)
  if (name) return name.replace(/\s+inbox$/i, '').trim() || name
  if (conversation.inboxType === 'direct' || conversation.inboxType === 'agent_direct') {
    return 'Direct message'
  }
  if (conversation.inboxType === 'group') return 'Group inbox'
  return 'Inbox'
}

export async function notifyInboxMentions(input: {
  conversationId: string
  actor: Pick<InboxActor, 'id' | 'kind' | 'ownerId'>
  messageId: string
  content: string
  channelId?: string | null
  isEncrypted?: boolean
  kind?: 'message' | 'thread'
}): Promise<void> {
  if (input.isEncrypted) return
  const mentionNames = extractInboxMentionNames(input.content).filter(
    (name) => !isInboxEveryoneMention(name),
  )
  if (mentionNames.length === 0) return
  try {
    const conversation = await findConversationRow(input.conversationId)
    const memberIds = await memberPrincipalIds(conversation.id)
    const principalIds = new Set<string>(
      [conversation.creatorId, input.actor.id, input.actor.ownerId, ...memberIds].filter(Boolean),
    )
    if (conversation.inboxType === 'workspace' && conversation.workspaceId) {
      const workspaceParticipants = await workspaceParticipantIdsMap([conversation.workspaceId])
      for (const id of workspaceParticipants.get(conversation.workspaceId) ?? []) {
        principalIds.add(id)
      }
    }
    const profiles = await loadPrincipalProfiles(Array.from(principalIds))
    const mentionKeys = new Set(mentionNames)
    const recipientIds = new Set<string>()
    for (const profile of profiles.values()) {
      const identifiers = [profile.username ?? '', profile.id]
        .map((value) => normalizeInboxMentionName(value))
        .filter(Boolean)
      if (!identifiers.some((value) => mentionKeys.has(value))) continue
      const recipientId =
        profile.kind === 'agent'
          ? profile.isStandalone
            ? null
            : profile.ownerId ?? null
          : profile.id
      if (!recipientId) continue
      if (recipientId === input.actor.ownerId || recipientId === input.actor.id) continue
      recipientIds.add(recipientId)
    }
    if (recipientIds.size === 0) return
    const recipientRows = await db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
      })
      .from(user)
      .where(inArray(user.id, Array.from(recipientIds)))
      .limit(100)
    if (recipientRows.length === 0) return

    const actorProfile = profiles.get(input.actor.id)
    const senderName =
      actorProfile?.name.trim() || (input.actor.kind === 'agent' ? 'An agent' : 'Someone')
    const label = mentionConversationLabel(conversation)
    let channelName: string | null = null
    if (input.channelId) {
      const channel = (
        await db
          .select({ name: inboxChannels.name })
          .from(inboxChannels)
          .where(
            and(
              eq(inboxChannels.id, input.channelId),
              eq(inboxChannels.conversationId, conversation.id),
            ),
          )
          .limit(1)
      ).at(0)
      channelName = channel?.name ?? null
    }
    const location = channelName ? `${label} #${channelName}` : label
    const preview = input.content.replace(/\s+/g, ' ').trim().slice(0, 240)
    const pointer = `/inbox?conversation=${encodeURIComponent(conversation.id)}${
      input.channelId ? `&channel=${encodeURIComponent(input.channelId)}` : ''
    }`
    const kind = input.kind ?? 'message'
    const eventType = kind === 'thread' ? 'inbox_thread_mention' : 'inbox_mention'
    const title = kind === 'thread' ? `New mention in ${location} thread` : `New mention from ${senderName}`
    const body = preview ? `${location}: ${preview}` : `You were mentioned in ${location}.`

    await Promise.all(
      recipientRows.map((recipient) => {
        const recipientName = (recipient.name || recipient.username || '').trim() || null
        const dedupeKey = `${eventType}:${input.messageId}:${recipient.id}`
        return createNotification({
          userId: recipient.id,
          originatorId: input.actor.ownerId || input.actor.id,
          title,
          body,
          type: 'mention',
          pointer,
          awaitDelivery: true,
          delivery: {
            notificationType: 'standard',
            resourceType: 'inbox',
            resourceId: conversation.id,
            ctaUrl: pointer,
            ctaText: 'Open inbox',
            email: recipient.email
              ? {
                  to: recipient.email,
                  recipientName,
                  subject: `New mention in ${location} on Kylrix`,
                  title,
                  paragraphs: [
                    `Hi ${recipientName || 'there'},`,
                    `${senderName} mentioned you in ${location} on Kylrix.`,
                    ...(preview ? [`"${preview}"`] : []),
                    'Open Kylrix to read the message and reply.',
                  ],
                  ctaText: 'Open inbox',
                  skipWhenTelegramPresent: true,
                  throttle: {
                    dedupeKey,
                    eventType,
                    sourceApp: 'inbox',
                    templateKey: 'notification',
                    maxPerWindow: 5,
                    windowDays: 30,
                  },
                }
              : null,
          },
        }).catch(() => undefined)
      }),
    )
  } catch {
    /* mention notifications are best-effort */
  }
}

async function broadcastInbox(
  conversation: ConversationRow,
  input: {
    kind: string
    rowId: string
    action: 'create' | 'update' | 'delete'
    payload: Record<string, unknown>
  },
): Promise<void> {
  const task = (async () => {
    try {
      const recipientIds = await conversationRecipientIds(conversation)
      await broadcastRealtimeEvent({
        recipientIds,
        kind: input.kind,
        rowId: input.rowId,
        action: input.action,
        workspaceId: conversation.workspaceId ?? null,
        payload: input.payload,
      })
    } catch {
      /* realtime is best-effort; durable writes already succeeded */
    }
  })()
  scheduleBackgroundTask(task)
}

async function accessibleWorkspaceIds(userId: string): Promise<string[]> {
  const [owned, membership] = await Promise.all([
    db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))
      .limit(500),
    db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))
      .limit(500),
  ])
  return Array.from(
    new Set([...owned.map((row) => row.id), ...membership.map((row) => row.workspaceId)]),
  )
}

export async function lookupInboxParticipant(
  _userId: string,
  id: string,
  kind?: 'user' | 'agent',
): Promise<InboxParticipant> {
  await ensureInboxSchema()
  const principal = await resolvePrincipalInput({ id, kind })
  const profiles = await loadPrincipalProfiles([principal.id])
  const profile = profiles.get(principal.id)
  if (!profile) throw new InboxError(404, 'Participant not found')
  return profile
}

export async function ensureWorkspaceInbox(
  userId: string,
  input: {
    workspaceId?: string | null
    workspaceName?: string | null
  } = {},
): Promise<InboxConversation> {
  await ensureInboxSchema()
  const workspaceId = input.workspaceId?.trim() || null
  if (workspaceId) {
    let workspaceTitle = input.workspaceName?.trim() || ''
    let access = workspaceId === userId
    if (!access) access = await canReadWorkspace(userId, workspaceId)
    if (!access) throw new InboxError(403, 'You do not have access to this workspace')
    const workspaceRow = (
      await db
        .select({ id: workspaces.id, name: workspaces.name })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1)
    ).at(0)
    if (workspaceRow?.name) workspaceTitle = workspaceRow.name
    if (!workspaceTitle) workspaceTitle = 'Workspace'
    const conversationId = workspaceInboxId(workspaceId)
    const existing = (
      await db.select().from(conversations).where(eq(conversations.id, conversationId)).limit(1)
    ).at(0)
    const now = nowIso()
    let created = false
    if (!existing) {
      await db
        .insert(conversations)
        .values({
          id: conversationId,
          creatorId: userId,
          type: 'group',
          inboxType: 'workspace',
          name: workspaceTitle,
          isDeleted: false,
          isWorkspace: true,
          workspaceId,
          participantCount: 1,
          interactionCount: 0,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
      created = true
    } else if (existing.isDeleted || (existing.name ?? '') !== workspaceTitle) {
      await db
        .update(conversations)
        .set({
          isDeleted: false,
          name: workspaceTitle,
          updatedAt: now,
        })
        .where(eq(conversations.id, conversationId))
    }
    await ensureConversationMember(conversationId, { id: userId, kind: 'user' }, 'admin')
    await ensureDefaultChannel(conversationId, userId)
    const row = await findConversationRow(conversationId)
    const [dto] = await toConversationDtos([row], [userId], userId)
    if (created) {
      await broadcastInbox(row, {
        kind: 'inbox',
        rowId: row.id,
        action: 'create',
        payload: { conversation: dto },
      })
    }
    return dto
  }

  const conversationId = personalInboxId(userId)
  const existing = (
    await db.select().from(conversations).where(eq(conversations.id, conversationId)).limit(1)
  ).at(0)
  const now = nowIso()
  let created = false
  if (!existing) {
    await db
      .insert(conversations)
      .values({
        id: conversationId,
        creatorId: userId,
        type: 'group',
        inboxType: 'personal',
        name: 'Inbox',
        isDeleted: false,
        isWorkspace: false,
        workspaceId: null,
        participantCount: 1,
        interactionCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
    created = true
  } else if (existing.isDeleted) {
    await db
      .update(conversations)
      .set({ isDeleted: false, updatedAt: now })
      .where(eq(conversations.id, conversationId))
  }
  await ensureConversationMember(conversationId, { id: userId, kind: 'user' }, 'admin')
  await ensureDefaultChannel(conversationId, userId)
  const row = await findConversationRow(conversationId)
  const [dto] = await toConversationDtos([row], [userId], userId)
  if (created) {
    await broadcastInbox(row, {
      kind: 'inbox',
      rowId: row.id,
      action: 'create',
      payload: { conversation: dto },
    })
  }
  return dto
}

export async function createInboxConversation(
  userId: string,
  input: {
    id?: string | null
    type?: 'direct' | 'group' | string | null
    inboxType?: string | null
    name?: string | null
    participantIds?: string[] | null
    participants?: PrincipalInput[] | null
    participantId?: string | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxConversation> {
  await ensureInboxSchema()
  const actor = await resolveInboxActor(userId, input.asAgentId, input.authAgentId)
  const type = input.type === 'group' || input.inboxType === 'group' ? 'group' : 'direct'
  const rawParticipants: PrincipalInput[] = []
  if (Array.isArray(input.participants)) rawParticipants.push(...input.participants)
  if (Array.isArray(input.participantIds)) {
    for (const id of input.participantIds) rawParticipants.push({ id })
  }
  if (input.participantId) rawParticipants.push({ id: input.participantId })
  const actorIsAgentContext =
    actor.kind === 'agent' || Boolean(input.authAgentId) || Boolean(input.harnessId)
  const ownedPrincipals = new Set(await accessiblePrincipalIds(userId))
  for (const participant of rawParticipants) {
    const resolved = await resolvePrincipalInput(participant)
    if (resolved.kind === 'agent') {
      if (resolved.ownerId !== userId) {
        throw new InboxError(
          403,
          'This agent belongs to another account. The owner must explicitly register you as an instructor; chat cannot bypass that.',
          'agent_owner_forbidden',
        )
      }
      if (actorIsAgentContext && !ownedPrincipals.has(resolved.id)) {
        throw new InboxError(403, 'Agent contexts can only chat with agents on the same account')
      }
    }
    if (actorIsAgentContext) {
      if (resolved.kind === 'user' && resolved.id !== userId) {
        throw new InboxError(
          403,
          'Agent and harness contexts only accept conversations from their own owner account.',
          'cross_owner_conversation_forbidden',
        )
      }
      if (!ownedPrincipals.has(resolved.id) && resolved.id !== userId) {
        throw new InboxError(403, 'Agent contexts can only chat within their owner account')
      }
    }
  }
  if (
    rawParticipants.length > 0 &&
    rawParticipants.some((participant) => {
      const id = participant.id.trim()
      return id && id !== userId
    })
  ) {
    // For a group mixing an owner's agent with external humans, block creation
    // so a random participant can never instruct the agent by chat.
    const directResolved = await Promise.all(rawParticipants.map((p) => resolvePrincipalInput(p)))
    const hasExternalHuman = directResolved.some(
      (p) => p.kind === 'user' && p.id !== userId && p.id !== actor.id,
    )
    const hasAnyAgent = directResolved.some((p) => p.kind === 'agent') || actor.kind === 'agent'
    if (hasExternalHuman && hasAnyAgent) {
      throw new InboxError(
        403,
        'Groups cannot mix agents with external participants. Keep agent conversations owner-only and register any instructor explicitly on the agent or session.',
        'external_participant_forbidden',
      )
    }
  }

  if (type === 'direct') {
    const targets: Array<{ id: string; kind: 'user' | 'agent' }> = []
    const seenTargets = new Set<string>([actor.id])
    for (const participant of rawParticipants) {
      const resolved = await resolvePrincipalInput(participant)
      if (seenTargets.has(resolved.id)) continue
      seenTargets.add(resolved.id)
      targets.push(resolved)
    }
    if (targets.length !== 1) {
      throw new InboxError(400, 'Direct conversations require exactly one other participant')
    }
    const target = targets[0]
    const dmKey = dmKeyFor([actor.id, target.id])
    const legacyConversationId = dmConversationId([actor.id, target.id])
    const existing = (
      await db
        .select()
        .from(conversations)
        .where(
          and(
            or(eq(conversations.dmKey, dmKey), eq(conversations.id, legacyConversationId)),
            eq(conversations.isDeleted, false),
          ),
        )
        .limit(1)
    ).at(0)
    const requestedId = (input.id ?? '').trim()
    const conversationId =
      existing?.id ??
      (/^[0-9A-HJKMNP-TV-Z]{26}$/i.test(requestedId) ? requestedId : ulid())
    const now = nowIso()
    let created = false
    if (!existing) {
      const inboxType: InboxInboxType =
        actor.kind === 'agent' && target.kind === 'agent' ? 'agent_direct' : 'direct'
      await db
        .insert(conversations)
        .values({
          id: conversationId,
          creatorId: actor.id,
          type: 'direct',
          inboxType,
          dmKey,
          name: null,
          isDeleted: false,
          isWorkspace: false,
          workspaceId: null,
          participantCount: 2,
          interactionCount: 0,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
      created = true
    }
    await ensureConversationMember(conversationId, { id: actor.id, kind: actor.kind })
    await ensureConversationMember(conversationId, target)
    const row = await findConversationRow(conversationId)
    const viewerIds = await accessiblePrincipalIds(userId)
    const [dto] = await toConversationDtos([row], viewerIds, userId)
    if (created) {
      await broadcastInbox(row, {
        kind: 'inbox',
        rowId: row.id,
        action: 'create',
        payload: { conversation: dto },
      })
    }
    return dto
  }

  const id = (input.id ?? '').trim() || ulid()
  const existing = (
    await db.select().from(conversations).where(eq(conversations.id, id)).limit(1)
  ).at(0)
  if (existing && !existing.isDeleted) {
    const viewerIds = await accessiblePrincipalIds(userId)
    const [dto] = await toConversationDtos([existing], viewerIds, userId)
    return dto
  }
  const name = (input.name ?? '').trim().slice(0, 120) || null
  const targetPrincipals: Array<{ id: string; kind: 'user' | 'agent' }> = []
  const seen = new Set<string>([actor.id])
  for (const participant of rawParticipants) {
    const resolved = await resolvePrincipalInput(participant)
    if (seen.has(resolved.id)) continue
    seen.add(resolved.id)
    targetPrincipals.push(resolved)
  }
  const now = nowIso()
  await db
    .insert(conversations)
    .values({
      id,
      creatorId: actor.id,
      type: 'group',
      inboxType: 'group',
      dmKey: null,
      name,
      isDeleted: false,
      isWorkspace: false,
      workspaceId: null,
      participantCount: 1 + targetPrincipals.length,
      interactionCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  await ensureConversationMember(id, { id: actor.id, kind: actor.kind }, 'admin')
  for (const participant of targetPrincipals) {
    await ensureConversationMember(id, participant)
  }
  await ensureDefaultChannel(id, actor.id)
  const row = await findConversationRow(id)
  const viewerIds = await accessiblePrincipalIds(userId)
  const [dto] = await toConversationDtos([row], viewerIds, userId)
  await broadcastInbox(row, {
    kind: 'inbox',
    rowId: row.id,
    action: 'create',
    payload: { conversation: dto },
  })
  return dto
}

export async function syncInboxConversation(
  userId: string,
  input: {
    id?: string | null
    type?: string | null
    inboxType?: string | null
    name?: string | null
    workspaceId?: string | null
    workspaceName?: string | null
    participantIds?: string[] | null
    participants?: PrincipalInput[] | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxConversation> {
  if (input.inboxType === 'workspace' || input.inboxType === 'personal') {
    return ensureWorkspaceInbox(userId, {
      workspaceId: input.inboxType === 'personal' ? null : (input.workspaceId ?? null),
      workspaceName: input.workspaceName ?? null,
    })
  }
  return createInboxConversation(userId, input)
}

export async function deleteInboxConversation(
  userId: string,
  conversationId: string,
  options: { asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<{ id: string; deleted: true }> {
  const { conversation, actor, allowedPrincipals } = await assertConversationAccess(
    userId,
    conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  if (conversation.inboxType === 'workspace' || conversation.inboxType === 'personal') {
    throw new InboxError(400, 'Workspace and personal inboxes cannot be deleted')
  }
  const canDelete =
    conversation.creatorId === actor.id ||
    allowedPrincipals.includes(conversation.creatorId) ||
    (conversation.workspaceId ? await canReadWorkspace(userId, conversation.workspaceId) : false)
  if (!canDelete) throw new InboxError(403, 'Only the conversation creator can delete it')
  const now = nowIso()
  await db
    .update(conversations)
    .set({ isDeleted: true, updatedAt: now })
    .where(eq(conversations.id, conversationId))
  await broadcastInbox(conversation, {
    kind: 'inbox',
    rowId: conversationId,
    action: 'delete',
    payload: { id: conversationId, updatedAt: now },
  })
  return { id: conversationId, deleted: true }
}

export async function listInboxConversations(
  userId: string,
  options: {
    limit?: number
    authAgentId?: string | null
    harnessId?: string | null
    allowedWorkspaceIds?: ReadonlySet<string> | null
    allowPersonal?: boolean
  } = {},
): Promise<InboxConversation[]> {
  await ensureInboxSchema()
  const limit = clampLimit(options.limit, MAX_CONVERSATIONS)
  const allowedPrincipals = await accessiblePrincipalIds(userId)
  if (options.authAgentId && !allowedPrincipals.includes(options.authAgentId)) {
    allowedPrincipals.push(options.authAgentId)
  }
  const agentContext = Boolean(options.authAgentId || options.harnessId)
  const accessibleWsIds = agentContext ? [] : await accessibleWorkspaceIds(userId)
  const workspaceIds = options.allowedWorkspaceIds
    ? accessibleWsIds.filter((id) => options.allowedWorkspaceIds!.has(id))
    : accessibleWsIds
  const allowPersonal = options.allowPersonal !== false
  const memberRows = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(inArray(conversationMembers.userId, allowedPrincipals))
    .limit(1000)
  const memberConversationIds = Array.from(new Set(memberRows.map((row) => row.conversationId)))
  const nonWorkspaceAccess: SQL[] = []
  if (!agentContext && memberConversationIds.length > 0) {
    nonWorkspaceAccess.push(inArray(conversations.id, memberConversationIds))
  }
  nonWorkspaceAccess.push(inArray(conversations.creatorId, allowedPrincipals))
  const clauses: SQL[] = []
  if (allowPersonal) {
    const nonWorkspaceClause = and(
      ne(conversations.inboxType, 'workspace'),
      or(...nonWorkspaceAccess),
    )
    if (nonWorkspaceClause) clauses.push(nonWorkspaceClause)
  }
  if (workspaceIds.length > 0) {
    clauses.push(
      and(
        eq(conversations.inboxType, 'workspace'),
        inArray(conversations.workspaceId, workspaceIds),
      )!,
    )
  }
  if (clauses.length === 0) return []
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.isDeleted, false), or(...clauses)))
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.updatedAt))
    .limit(limit)
  return toConversationDtos(rows, allowedPrincipals, userId)
}

export async function markInboxRead(
  userId: string,
  conversationId: string,
  options: { asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<{ id: string; lastReadAt: string }> {
  const { conversation, actor } = await assertConversationAccess(
    userId,
    conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  const member = await ensureConversationMember(conversation.id, {
    id: actor.id,
    kind: actor.kind,
  })
  const now = nowIso()
  await db
    .update(conversationMembers)
    .set({ lastReadAt: now })
    .where(eq(conversationMembers.id, member.id))
  return { id: conversationId, lastReadAt: now }
}

async function queryInboxChannels(
  conversation: ConversationRow,
  actorId: string,
): Promise<InboxChannel[]> {
  if (!inboxTypeSupportsChannels(conversation.inboxType || 'direct')) return []
  let rows = await db
    .select()
    .from(inboxChannels)
    .where(eq(inboxChannels.conversationId, conversation.id))
    .orderBy(asc(inboxChannels.position), asc(inboxChannels.createdAt))
    .limit(200)
  if (rows.length === 0) {
    await ensureDefaultChannel(conversation.id, actorId)
    rows = await db
      .select()
      .from(inboxChannels)
      .where(eq(inboxChannels.conversationId, conversation.id))
      .orderBy(asc(inboxChannels.position), asc(inboxChannels.createdAt))
      .limit(200)
  }
  return rows.map(toChannelDto)
}

export async function listInboxChannels(
  userId: string,
  conversationId: string,
  options: { asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<InboxChannel[]> {
  const { conversation, actor } = await assertConversationAccess(
    userId,
    conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  return queryInboxChannels(conversation, actor.id)
}

export async function createInboxChannel(
  userId: string,
  input: {
    id?: string | null
    conversationId: string
    name: string
    slug?: string | null
    kind?: string | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxChannel> {
  await ensureInboxSchema()
  const { conversation, actor } = await assertConversationAccess(
    userId,
    input.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  if (!inboxTypeSupportsChannels(conversation.inboxType || 'direct')) {
    throw new InboxError(400, 'This conversation does not support channels')
  }
  const rawName = input.name.trim().replace(/^#+/, '')
  if (!rawName) throw new InboxError(400, 'Channel name is required')
  const displayName = rawName.slice(0, 64)
  const slug = normalizeChannelSlug(input.slug || rawName)
  if (!slug) throw new InboxError(400, 'Invalid or reserved channel name')
  const existing = (
    await db
      .select()
      .from(inboxChannels)
      .where(
        and(
          eq(inboxChannels.conversationId, conversation.id),
          eq(inboxChannels.slug, slug),
        ),
      )
      .limit(1)
  ).at(0)
  if (existing) throw new InboxError(409, `Channel #${slug} already exists`)
  const id = (input.id ?? '').trim() || ulid()
  const existingById = (
    await db.select().from(inboxChannels).where(eq(inboxChannels.id, id)).limit(1)
  ).at(0)
  if (existingById) return toChannelDto(existingById)
  const last = (
    await db
      .select({ position: inboxChannels.position })
      .from(inboxChannels)
      .where(eq(inboxChannels.conversationId, conversation.id))
      .orderBy(desc(inboxChannels.position))
      .limit(1)
  ).at(0)
  const now = nowIso()
  await db.insert(inboxChannels).values({
    id,
    conversationId: conversation.id,
    name: displayName,
    slug,
    kind: input.kind?.trim() || 'custom',
    createdBy: actor.id,
    position: (last?.position ?? 0) + 1,
    createdAt: now,
    updatedAt: now,
  })
  const row = (
    await db.select().from(inboxChannels).where(eq(inboxChannels.id, id)).limit(1)
  ).at(0)!
  const dto = toChannelDto(row)
  await broadcastInbox(conversation, {
    kind: 'inbox_channel',
    rowId: id,
    action: 'create',
    payload: { channel: dto, conversationId: conversation.id },
  })
  return dto
}

export async function renameInboxChannel(
  userId: string,
  input: {
    conversationId: string
    channelId: string
    name: string
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxChannel> {
  await ensureInboxSchema()
  const { conversation } = await assertConversationAccess(
    userId,
    input.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  const channel = (
    await db
      .select()
      .from(inboxChannels)
      .where(
        and(
          eq(inboxChannels.id, input.channelId),
          eq(inboxChannels.conversationId, input.conversationId),
        ),
      )
      .limit(1)
  ).at(0)
  if (!channel) throw new InboxError(404, 'Channel not found')
  const rawName = input.name.trim().replace(/^#+/, '')
  if (!rawName) throw new InboxError(400, 'Channel name is required')
  const now = nowIso()
  await db
    .update(inboxChannels)
    .set({ name: rawName.slice(0, 64), updatedAt: now })
    .where(eq(inboxChannels.id, channel.id))
  const row = (
    await db.select().from(inboxChannels).where(eq(inboxChannels.id, channel.id)).limit(1)
  ).at(0)!
  const dto = toChannelDto(row)
  await broadcastInbox(conversation, {
    kind: 'inbox_channel',
    rowId: channel.id,
    action: 'update',
    payload: { channel: dto, conversationId: conversation.id },
  })
  return dto
}

export async function deleteInboxChannel(
  userId: string,
  input: {
    conversationId: string
    channelId: string
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<{ id: string; deleted: true }> {
  await ensureInboxSchema()
  const { conversation } = await assertConversationAccess(
    userId,
    input.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  const channel = (
    await db
      .select()
      .from(inboxChannels)
      .where(
        and(
          eq(inboxChannels.id, input.channelId),
          eq(inboxChannels.conversationId, input.conversationId),
        ),
      )
      .limit(1)
  ).at(0)
  if (!channel) throw new InboxError(404, 'Channel not found')
  if (channel.kind === 'default' || channel.slug === 'general') {
    throw new InboxError(400, 'The general channel cannot be deleted')
  }
  await db
    .update(messages)
    .set({ channelId: null })
    .where(and(eq(messages.conversationId, conversation.id), eq(messages.channelId, channel.id)))
  await db.delete(inboxChannels).where(eq(inboxChannels.id, channel.id))
  await broadcastInbox(conversation, {
    kind: 'inbox_channel',
    rowId: channel.id,
    action: 'delete',
    payload: { id: channel.id, conversationId: conversation.id },
  })
  return { id: channel.id, deleted: true }
}

async function resolveChannelForMessage(
  conversation: ConversationRow,
  channelIdInput: string | null | undefined,
): Promise<{ id: string; isDefault: boolean } | null> {
  if (!inboxTypeSupportsChannels(conversation.inboxType || 'direct')) return null
  const requested = (channelIdInput ?? '').trim()
  if (!requested) {
    const general = await ensureDefaultChannel(conversation.id, conversation.creatorId)
    return { id: general.id, isDefault: true }
  }
  const normalizedInput = requested.replace(/^#+/, '').trim().toLowerCase()
  if (normalizedInput === 'general' || normalizedInput === 'all') {
    const general = await ensureDefaultChannel(conversation.id, conversation.creatorId)
    return { id: general.id, isDefault: true }
  }
  const byId = (
    await db
      .select()
      .from(inboxChannels)
      .where(
        and(
          eq(inboxChannels.id, requested),
          eq(inboxChannels.conversationId, conversation.id),
        ),
      )
      .limit(1)
  ).at(0)
  if (byId) return { id: byId.id, isDefault: byId.slug === 'general' }
  const requestedSlug = normalizeChannelSlug(normalizedInput) || normalizedInput
  const bySlug = (
    await db
      .select()
      .from(inboxChannels)
      .where(
        and(
          eq(inboxChannels.slug, requestedSlug),
          eq(inboxChannels.conversationId, conversation.id),
        ),
      )
      .limit(1)
  ).at(0)
  if (bySlug) return { id: bySlug.id, isDefault: bySlug.slug === 'general' }
  throw new InboxError(404, 'Channel not found in this inbox')
}

async function queryInboxMessages(
  conversation: ConversationRow,
  options: {
    channelId?: string | null
    before?: string | null
    limit?: number
  } = {},
): Promise<InboxMessage[]> {
  const conversationId = conversation.id
  const limit = clampLimit(options.limit, 120)
  const filters: SQL[] = [eq(messages.conversationId, conversationId)]
  if (options.channelId !== undefined) {
    if (options.channelId === null) {
      filters.push(isNull(messages.channelId))
    } else {
      const resolvedChannel = await resolveChannelForMessage(
        conversation,
        options.channelId,
      )
      if (resolvedChannel === null) {
        filters.push(isNull(messages.channelId))
      } else if (resolvedChannel.isDefault) {
        filters.push(
          or(eq(messages.channelId, resolvedChannel.id), isNull(messages.channelId))!,
        )
      } else {
        filters.push(eq(messages.channelId, resolvedChannel.id))
      }
    }
  }
  if (options.before) filters.push(lt(messages.createdAt, options.before))
  const rows = await db
    .select()
    .from(messages)
    .where(and(...filters))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit)
  const ordered = rows.reverse()
  const profiles = await loadPrincipalProfiles(ordered.map((row) => row.senderId))
  return ordered.map((row) => toMessageDto(row, profiles))
}

export async function listInboxMessages(
  userId: string,
  conversationId: string,
  options: {
    channelId?: string | null
    before?: string | null
    limit?: number
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  } = {},
): Promise<InboxMessage[]> {
  await ensureInboxSchema()
  const { conversation } = await assertConversationAccess(
    userId,
    conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  return queryInboxMessages(conversation, options)
}

export async function upsertInboxMessage(
  userId: string,
  input: {
    id?: string | null
    conversationId: string
    channelId?: string | null
    replyToMessageId?: string | null
    content: string
    isEncrypted?: boolean
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxMessage> {
  await ensureInboxSchema()
  const content = normalizeContent(input.content)
  const { conversation, actor } = await assertConversationAccess(
    userId,
    input.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  const id = (input.id ?? '').trim() || ulid()
  const [, existingRows] = await Promise.all([
    ensureConversationMember(
      conversation.id,
      { id: actor.id, kind: actor.kind },
      conversation.creatorId === actor.id ? 'admin' : 'member',
    ),
    db.select().from(messages).where(eq(messages.id, id)).limit(1),
  ])
  const existing = existingRows.at(0)
  if (existing) {
    if (existing.conversationId !== conversation.id) {
      throw new InboxError(409, 'Message id is already used in another conversation')
    }
    const nextIsEncrypted = input.isEncrypted === undefined ? existing.isEncrypted : Boolean(input.isEncrypted)
    const unchanged = existing.content === content && existing.isEncrypted === nextIsEncrypted
    if (unchanged) {
      const profiles = await loadPrincipalProfiles([existing.senderId])
      return toMessageDto(existing, profiles)
    }
    if (existing.senderId !== actor.id) {
      throw new InboxError(403, 'You can only edit your own messages')
    }
    const now = nowIso()
    await db
      .update(messages)
      .set({ content, isEncrypted: nextIsEncrypted, updatedAt: now })
      .where(eq(messages.id, existing.id))
    const isLast = conversation.lastMessageId === existing.id
    if (isLast) {
      await db
        .update(conversations)
        .set({ lastMessageText: content, updatedAt: now })
        .where(eq(conversations.id, conversation.id))
    }
    const updatedConversation: ConversationRow = isLast
      ? { ...conversation, lastMessageText: content, updatedAt: now }
      : conversation
    const updatedRow: MessageRow = {
      ...existing,
      content,
      isEncrypted: nextIsEncrypted,
      updatedAt: now,
    }
    const profiles = await loadPrincipalProfiles([updatedRow.senderId])
    const dto = toMessageDto(updatedRow, profiles)
    await broadcastInbox(updatedConversation, {
      kind: 'inbox_message',
      rowId: existing.id,
      action: 'update',
      payload: {
        message: dto,
        conversationId: conversation.id,
        channelId: existing.channelId ?? null,
        conversation: {
          id: updatedConversation.id,
          lastMessageId: updatedConversation.lastMessageId,
          lastMessageAt: updatedConversation.lastMessageAt,
          lastMessageText: updatedConversation.lastMessageText,
          lastMessageSenderId: updatedConversation.lastMessageSenderId,
          interactionCount: updatedConversation.interactionCount,
          updatedAt: updatedConversation.updatedAt,
        },
      },
    })
    return dto
  }
  let channelInput = input.channelId
  const replyToId = (input.replyToMessageId ?? '').trim()
  if (replyToId) {
    const target = (
      await db
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          channelId: messages.channelId,
        })
        .from(messages)
        .where(eq(messages.id, replyToId))
        .limit(1)
    ).at(0)
    if (!target || target.conversationId !== conversation.id) {
      throw new InboxError(404, 'Reply target message not found in this inbox')
    }
    channelInput = target.channelId ?? 'general'
  } else if (
    !(typeof channelInput === 'string' && channelInput.trim()) &&
    actor.kind === 'agent' &&
    inboxTypeSupportsChannels(conversation.inboxType || 'direct')
  ) {
    const latest = (
      await db
        .select({ channelId: messages.channelId })
        .from(messages)
        .where(and(eq(messages.conversationId, conversation.id), ne(messages.id, id)))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(1)
    ).at(0)
    if (latest?.channelId) channelInput = latest.channelId
  }
  const resolvedChannel = await resolveChannelForMessage(conversation, channelInput)
  const channelId = resolvedChannel?.id ?? null
  const now = nowIso()
  const profilePromise = loadActorProfile(actor)
  await db
    .insert(messages)
    .values({
      id,
      conversationId: conversation.id,
      senderId: actor.id,
      senderKind: actor.kind,
      type: 'text',
      content,
      channelId,
      replyTo: replyToId || null,
      isEncrypted: Boolean(input.isEncrypted),
      threadCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  await db
    .update(conversations)
    .set({
      lastMessageId: id,
      lastMessageAt: now,
      lastMessageText: content,
      lastMessageSenderId: actor.id,
      interactionCount: sql`${conversations.interactionCount} + 1`,
      updatedAt: now,
    })
    .where(eq(conversations.id, conversation.id))
  const row: MessageRow = {
    id,
    conversationId: conversation.id,
    senderId: actor.id,
    senderKind: actor.kind,
    type: 'text',
    content,
    metadata: null,
    channelId,
    replyTo: replyToId || null,
    isEncrypted: Boolean(input.isEncrypted),
    threadCount: 0,
    createdAt: now,
    updatedAt: now,
  }
  const updatedConversation: ConversationRow = {
    ...conversation,
    lastMessageId: id,
    lastMessageAt: now,
    lastMessageText: content,
    lastMessageSenderId: actor.id,
    interactionCount: conversation.interactionCount + 1,
    updatedAt: now,
  }
  const profiles = await profilePromise
  const dto = toMessageDto(row, profiles)
  await broadcastInbox(updatedConversation, {
    kind: 'inbox_message',
    rowId: id,
    action: 'create',
    payload: {
      message: dto,
      conversationId: conversation.id,
      channelId,
      conversation: {
        id: updatedConversation.id,
        lastMessageId: updatedConversation.lastMessageId,
        lastMessageAt: updatedConversation.lastMessageAt,
        lastMessageText: updatedConversation.lastMessageText,
        lastMessageSenderId: updatedConversation.lastMessageSenderId,
        interactionCount: updatedConversation.interactionCount,
        updatedAt: updatedConversation.updatedAt,
      },
    },
  })
  scheduleBackgroundTask(
    notifyInboxMentions({
      conversationId: conversation.id,
      actor: { id: actor.id, kind: actor.kind, ownerId: actor.ownerId },
      messageId: id,
      content,
      channelId,
      isEncrypted: Boolean(input.isEncrypted),
      kind: 'message',
    }),
  )
  return dto
}

export async function deleteInboxMessage(
  userId: string,
  input: {
    id: string
    conversationId?: string | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<{ id: string; deleted: true }> {
  await ensureInboxSchema()
  const messageId = input.id.trim()
  if (!messageId) throw new InboxError(400, 'Message id is required')
  const row = (
    await db.select().from(messages).where(eq(messages.id, messageId)).limit(1)
  ).at(0)
  if (!row) throw new InboxError(404, 'Message not found')
  if (input.conversationId && row.conversationId !== input.conversationId) {
    throw new InboxError(404, 'Message not found in this inbox')
  }
  const { conversation, actor } = await assertConversationAccess(
    userId,
    row.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  if (row.senderId !== actor.id) {
    throw new InboxError(403, 'You can only delete your own messages')
  }
  const now = nowIso()
  const threadRows = await db
    .select({ id: threads.id })
    .from(threads)
    .where(and(eq(threads.targetKind, 'inbox_message'), eq(threads.targetId, messageId)))
    .limit(100)
  if (threadRows.length > 0) {
    const threadIds = threadRows.map((thread) => thread.id)
    await db.delete(threadMessages).where(inArray(threadMessages.threadId, threadIds))
    await db.delete(threads).where(inArray(threads.id, threadIds))
  }
  await db.delete(messages).where(eq(messages.id, messageId))
  const isLast = conversation.lastMessageId === messageId
  const latest = isLast
    ? (
        await db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, conversation.id))
          .orderBy(desc(messages.createdAt), desc(messages.id))
          .limit(1)
      ).at(0) ?? null
    : null
  await db
    .update(conversations)
    .set({
      ...(isLast
        ? {
            lastMessageId: latest?.id ?? null,
            lastMessageAt: latest?.createdAt ?? null,
            lastMessageText: latest?.content ?? null,
            lastMessageSenderId: latest?.senderId ?? null,
          }
        : {}),
      interactionCount: Math.max(0, conversation.interactionCount - 1),
      updatedAt: now,
    })
    .where(eq(conversations.id, conversation.id))
  const updatedConversation = await findConversationRow(conversation.id)
  await broadcastInbox(updatedConversation, {
    kind: 'inbox_message',
    rowId: messageId,
    action: 'delete',
    payload: {
      id: messageId,
      conversationId: conversation.id,
      channelId: row.channelId ?? null,
      conversation: {
        id: updatedConversation.id,
        lastMessageId: updatedConversation.lastMessageId,
        lastMessageAt: updatedConversation.lastMessageAt,
        lastMessageText: updatedConversation.lastMessageText,
        lastMessageSenderId: updatedConversation.lastMessageSenderId,
        interactionCount: updatedConversation.interactionCount,
        updatedAt: updatedConversation.updatedAt,
      },
    },
  })
  return { id: messageId, deleted: true }
}

async function queryInboxThreads(conversationId: string): Promise<InboxThread[]> {
  const rows = await db
    .select({ thread: threads })
    .from(threads)
    .innerJoin(messages, eq(messages.id, threads.targetId))
    .where(
      and(
        eq(threads.targetKind, 'inbox_message'),
        eq(messages.conversationId, conversationId),
      ),
    )
    .orderBy(desc(threads.updatedAt))
    .limit(100)
  return rows.map((row) => toThreadDto(row.thread, conversationId))
}

export async function listInboxThreads(
  userId: string,
  conversationId: string,
  options: { asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<InboxThread[]> {
  await ensureInboxSchema()
  await assertConversationAccess(userId, conversationId, options.asAgentId, options.authAgentId, options.harnessId)
  return queryInboxThreads(conversationId)
}

export async function getInboxConversationDetails(
  userId: string,
  conversationId: string,
  options: { limit?: number; asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<{
  channels: InboxChannel[]
  messages: InboxMessage[]
  threads: InboxThread[]
  drafts: InboxDraft[]
}> {
  const { conversation, actor } = await assertConversationAccess(
    userId,
    conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  const [channelRows, messageRows, threadRows, draftRows] = await Promise.all([
    queryInboxChannels(conversation, actor.id),
    queryInboxMessages(conversation, { limit: options.limit ?? 200 }),
    queryInboxThreads(conversationId),
    db
      .select()
      .from(inboxDrafts)
      .where(
        and(
          eq(inboxDrafts.userId, userId),
          eq(inboxDrafts.conversationId, conversationId),
        ),
      )
      .orderBy(desc(inboxDrafts.updatedAt))
      .limit(100),
  ])
  return {
    channels: channelRows,
    messages: messageRows,
    threads: threadRows,
    drafts: draftRows.map(toDraftDto),
  }
}

export async function upsertInboxDraft(
  userId: string,
  input: {
    conversationId: string
    scope?: string | null
    content: string
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxDraft> {
  const { conversation } = await assertConversationAccess(
    userId,
    input.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  const scope = normalizeInboxDraftScope(input.scope)
  const content = normalizeDraftContent(input.content)
  const id = inboxDraftId(userId, conversation.id, scope)
  const existing = (
    await db.select().from(inboxDrafts).where(eq(inboxDrafts.id, id)).limit(1)
  ).at(0)
  if (!content) {
    if (existing) {
      await db.delete(inboxDrafts).where(eq(inboxDrafts.id, id))
      await broadcastInboxDraft(userId, {
        rowId: id,
        action: 'delete',
        conversationId: conversation.id,
        scope,
      })
    }
    const now = nowIso()
    return {
      id,
      conversationId: conversation.id,
      scope,
      content: '',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
  }
  const now = nowIso()
  if (existing) {
    await db
      .update(inboxDrafts)
      .set({ content, updatedAt: now })
      .where(eq(inboxDrafts.id, id))
  } else {
    await db.insert(inboxDrafts).values({
      id,
      userId,
      conversationId: conversation.id,
      scope,
      content,
      createdAt: now,
      updatedAt: now,
    })
  }
  const dto: InboxDraft = {
    id,
    conversationId: conversation.id,
    scope,
    content,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  await broadcastInboxDraft(userId, {
    rowId: id,
    action: existing ? 'update' : 'create',
    conversationId: conversation.id,
    scope,
    draft: dto,
  })
  return dto
}

export async function deleteInboxDraft(
  userId: string,
  input: {
    conversationId: string
    scope?: string | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<{
  id: string
  conversationId: string
  scope: string
  deleted: true
  updatedAt: string
}> {
  const { conversation } = await assertConversationAccess(
    userId,
    input.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  const scope = normalizeInboxDraftScope(input.scope)
  const id = inboxDraftId(userId, conversation.id, scope)
  await db
    .delete(inboxDrafts)
    .where(and(eq(inboxDrafts.id, id), eq(inboxDrafts.userId, userId)))
  const updatedAt = nowIso()
  await broadcastInboxDraft(userId, {
    rowId: id,
    action: 'delete',
    conversationId: conversation.id,
    scope,
  })
  return { id, conversationId: conversation.id, scope, deleted: true, updatedAt }
}

export async function createInboxThread(
  userId: string,
  input: {
    id?: string | null
    messageId: string
    title?: string | null
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxThread> {
  await ensureInboxSchema()
  const message = (
    await db.select().from(messages).where(eq(messages.id, input.messageId)).limit(1)
  ).at(0)
  if (!message) throw new InboxError(404, 'Message not found')
  const { conversation, actor } = await assertConversationAccess(
    userId,
    message.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  const existing = (
    await db
      .select()
      .from(threads)
      .where(and(eq(threads.targetKind, 'inbox_message'), eq(threads.targetId, message.id)))
      .limit(1)
  ).at(0)
  if (existing) return toThreadDto(existing, conversation.id)
  const id = (input.id ?? '').trim() || ulid()
  const now = nowIso()
  const title = (input.title ?? '').trim().slice(0, 160) || null
  await db
    .insert(threads)
    .values({
      id,
      creatorId: actor.id,
      targetKind: 'inbox_message',
      targetId: message.id,
      title,
      isLocked: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  await db
    .update(messages)
    .set({ threadCount: sql`${messages.threadCount} + 1` })
    .where(eq(messages.id, message.id))
  const row = (await db.select().from(threads).where(eq(threads.id, id)).limit(1)).at(0)!
  const dto = toThreadDto(row, conversation.id, 0)
  await broadcastInbox(conversation, {
    kind: 'inbox_thread',
    rowId: id,
    action: 'create',
    payload: { thread: dto, conversationId: conversation.id, messageId: message.id },
  })
  return dto
}

async function loadThreadContext(
  threadId: string,
): Promise<{ thread: ThreadRow; message: MessageRow }> {
  const thread = (
    await db.select().from(threads).where(eq(threads.id, threadId)).limit(1)
  ).at(0)
  if (!thread) throw new InboxError(404, 'Thread not found')
  if (thread.targetKind !== 'inbox_message') {
    throw new InboxError(400, 'Thread is not an inbox thread')
  }
  const message = (
    await db.select().from(messages).where(eq(messages.id, thread.targetId)).limit(1)
  ).at(0)
  if (!message) throw new InboxError(404, 'Thread target message not found')
  return { thread, message }
}

export async function resolveInboxMessageConversationId(messageId: string): Promise<string> {
  await ensureInboxSchema()
  const message = (
    await db.select().from(messages).where(eq(messages.id, messageId)).limit(1)
  ).at(0)
  if (!message) throw new InboxError(404, 'Message not found')
  return message.conversationId
}

export async function getInboxThread(
  userId: string,
  threadId: string,
  options: { asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<InboxThread> {
  await ensureInboxSchema()
  const { thread, message } = await loadThreadContext(threadId)
  await assertConversationAccess(
    userId,
    message.conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  const countRows = await db
    .select({ count: sql<number>`count(*)` })
    .from(threadMessages)
    .where(eq(threadMessages.threadId, thread.id))
  return toThreadDto(thread, message.conversationId, Number(countRows[0]?.count ?? 0))
}

export async function listInboxThreadMessages(
  userId: string,
  threadId: string,
  options: { limit?: number; asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<InboxThreadMessage[]> {
  await ensureInboxSchema()
  const { message } = await loadThreadContext(threadId)
  await assertConversationAccess(
    userId,
    message.conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  const limit = clampLimit(options.limit, 200)
  const rows = await db
    .select()
    .from(threadMessages)
    .where(eq(threadMessages.threadId, threadId))
    .orderBy(asc(threadMessages.createdAt), asc(threadMessages.id))
    .limit(limit)
  const profiles = await loadPrincipalProfiles(rows.map((row) => row.senderId))
  return rows.map((row) => toThreadMessageDto(row, profiles))
}

export async function upsertInboxThreadMessage(
  userId: string,
  input: {
    id?: string | null
    threadId: string
    content: string
    isEncrypted?: boolean
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
  },
): Promise<InboxThreadMessage> {
  await ensureInboxSchema()
  const content = normalizeContent(input.content)
  const { thread, message } = await loadThreadContext(input.threadId)
  const { conversation, actor } = await assertConversationAccess(
    userId,
    message.conversationId,
    input.asAgentId,
    input.authAgentId,
    input.harnessId,
  )
  if (thread.isLocked) throw new InboxError(423, 'Thread is locked')
  const id = (input.id ?? '').trim() || ulid()
  const [, existingRows] = await Promise.all([
    ensureConversationMember(conversation.id, { id: actor.id, kind: actor.kind }),
    db.select().from(threadMessages).where(eq(threadMessages.id, id)).limit(1),
  ])
  const existing = existingRows.at(0)
  if (existing) {
    if (existing.threadId !== thread.id) {
      throw new InboxError(409, 'Reply id is already used in another thread')
    }
    const nextIsEncrypted = input.isEncrypted === undefined ? existing.isEncrypted : Boolean(input.isEncrypted)
    const unchanged = existing.content === content && existing.isEncrypted === nextIsEncrypted
    if (unchanged) {
      const profiles = await loadPrincipalProfiles([existing.senderId])
      return toThreadMessageDto(existing, profiles)
    }
    if (existing.senderId !== actor.id) {
      throw new InboxError(403, 'You can only edit your own replies')
    }
    const now = nowIso()
    await db
      .update(threadMessages)
      .set({ content, isEncrypted: nextIsEncrypted, updatedAt: now })
      .where(eq(threadMessages.id, existing.id))
    await db.update(threads).set({ updatedAt: now }).where(eq(threads.id, thread.id))
    const isLastPreview =
      conversation.lastMessageSenderId === existing.senderId &&
      conversation.lastMessageText === existing.content
    if (isLastPreview) {
      await db
        .update(conversations)
        .set({ lastMessageText: content, updatedAt: now })
        .where(eq(conversations.id, conversation.id))
    }
    const updatedConversation: ConversationRow = isLastPreview
      ? { ...conversation, lastMessageText: content, updatedAt: now }
      : conversation
    const updatedRow: ThreadMessageRow = {
      ...existing,
      content,
      isEncrypted: nextIsEncrypted,
      updatedAt: now,
    }
    const profiles = await loadPrincipalProfiles([updatedRow.senderId])
    const dto = toThreadMessageDto(updatedRow, profiles)
    await broadcastInbox(updatedConversation, {
      kind: 'inbox_thread_message',
      rowId: existing.id,
      action: 'update',
      payload: {
        message: dto,
        threadId: thread.id,
        conversationId: conversation.id,
        conversation: {
          id: updatedConversation.id,
          lastMessageAt: updatedConversation.lastMessageAt,
          lastMessageText: updatedConversation.lastMessageText,
          lastMessageSenderId: updatedConversation.lastMessageSenderId,
          interactionCount: updatedConversation.interactionCount,
          updatedAt: updatedConversation.updatedAt,
        },
      },
    })
    return dto
  }
  const now = nowIso()
  const profilePromise = loadActorProfile(actor)
  await db
    .insert(threadMessages)
    .values({
      id,
      threadId: thread.id,
      senderId: actor.id,
      senderKind: actor.kind,
      content,
      isEncrypted: Boolean(input.isEncrypted),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  await db.update(threads).set({ updatedAt: now }).where(eq(threads.id, thread.id))
  await db
    .update(conversations)
    .set({
      lastMessageAt: now,
      lastMessageText: content,
      lastMessageSenderId: actor.id,
      interactionCount: sql`${conversations.interactionCount} + 1`,
      updatedAt: now,
    })
    .where(eq(conversations.id, conversation.id))
  const row: ThreadMessageRow = {
    id,
    threadId: thread.id,
    senderId: actor.id,
    senderKind: actor.kind,
    content,
    metadata: null,
    isEncrypted: Boolean(input.isEncrypted),
    createdAt: now,
    updatedAt: now,
  }
  const updatedConversation: ConversationRow = {
    ...conversation,
    lastMessageAt: now,
    lastMessageText: content,
    lastMessageSenderId: actor.id,
    interactionCount: conversation.interactionCount + 1,
    updatedAt: now,
  }
  const profiles = await profilePromise
  const dto = toThreadMessageDto(row, profiles)
  await broadcastInbox(updatedConversation, {
    kind: 'inbox_thread_message',
    rowId: id,
    action: 'create',
    payload: {
      message: dto,
      threadId: thread.id,
      conversationId: conversation.id,
      conversation: {
        id: updatedConversation.id,
        lastMessageAt: updatedConversation.lastMessageAt,
        lastMessageText: updatedConversation.lastMessageText,
        lastMessageSenderId: updatedConversation.lastMessageSenderId,
        interactionCount: updatedConversation.interactionCount,
        updatedAt: updatedConversation.updatedAt,
      },
    },
  })
  scheduleBackgroundTask(
    (async () => {
      const resolvedChannel =
        message.channelId ??
        (inboxTypeSupportsChannels(conversation.inboxType || 'direct')
          ? (await resolveChannelForMessage(conversation, 'general'))?.id
          : null)
      await notifyInboxMentions({
        conversationId: conversation.id,
        actor: { id: actor.id, kind: actor.kind, ownerId: actor.ownerId },
        messageId: id,
        content,
        channelId: resolvedChannel ?? null,
        isEncrypted: Boolean(input.isEncrypted),
        kind: 'thread',
      })
    })(),
  )
  return dto
}

export async function getInboxConversation(
  userId: string,
  conversationId: string,
  options: { asAgentId?: string | null; authAgentId?: string | null; harnessId?: string | null } = {},
): Promise<InboxConversation> {
  const { conversation } = await assertConversationAccess(
    userId,
    conversationId,
    options.asAgentId,
    options.authAgentId,
    options.harnessId,
  )
  const allowed = await accessiblePrincipalIds(userId)
  const [dto] = await toConversationDtos([conversation], allowed, userId)
  return dto
}

// Kept exported for API/MCP callers that previously depended on the chat surface name.
export async function sendChatMessageCore(
  userId: string,
  conversationId: string,
  content: string,
  _senderName = 'Someone',
  channelId?: string | null,
  options: {
    id?: string | null
    isEncrypted?: boolean
    asAgentId?: string | null
    authAgentId?: string | null
    harnessId?: string | null
    replyToMessageId?: string | null
  } = {},
): Promise<InboxMessage> {
  return upsertInboxMessage(userId, {
    id: options.id,
    conversationId,
    channelId: channelId ?? null,
    replyToMessageId: options.replyToMessageId,
    content,
    isEncrypted: options.isEncrypted,
    asAgentId: options.asAgentId,
    authAgentId: options.authAgentId,
    harnessId: options.harnessId,
  })
}
