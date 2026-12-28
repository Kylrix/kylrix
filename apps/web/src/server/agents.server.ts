import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import type { JsonObject } from '../lib/json-value'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, desc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { agenticSessionMessages, agenticSessions, workspaceObjects } from './db/schema'
import {
  buildHandoffMarkdown,
  createCheckpoint,
  listRecentCheckpoints,
  loadOwnedSession,
  normalizeCheckpointKind,
  summarizeSessionCheckpoints,
} from './agent-checkpoints'
import type { CheckpointRow, SessionBrief } from './agent-checkpoints'
import { canWriteToWorkspace, getWorkspaceCapabilities } from './workspaces.server'
import { broadcastRealtimeEvent } from './realtime'
import { ensureFeedSchema } from './db/migrate-feed'
import { syncPublishedObjectToFeed } from './feed.server'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import { sanitizeToolCalls } from './agent-tool-types'
import type { AgentToolCall, AgentTurnMetadata } from './agent-tool-types'
import {
  buildObjectAgentContext,
  normalizeObjectTargetType,
  readObjectAgentMeta,
} from './object-agent-sessions.server'

export type AgentSession = {
  id: string
  title: string
  harness: string | null
  status: string | null
  isPinned: boolean
  isPublic: boolean
  isPublished: boolean
  workspaceId: string | null
  targetType?: string | null
  targetId?: string | null
  sessionKind?: 'crud' | 'sidekick' | null
  createdAt: string | null
  updatedAt: string | null
}

export type AgentMessage = {
  id: string
  role: string
  content: string
  source: string | null
  author: string | null
  createdAt: string | null
  isPublic?: boolean
  metadata?: JsonObject | null
  toolCalls?: AgentToolCall[]
}

function shapeOwnedMessage(row: {
  id: string
  role: string
  content: string
  source: string | null
  author: string | null
  metadata: string | null
  createdAt: string | null
}): AgentMessage {
  const metadata = parseMessageMetadata(row.metadata)
  const toolCalls = sanitizeToolCalls(metadata.toolCalls)
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    source: row.source,
    author: row.author,
    createdAt: row.createdAt,
    isPublic: messageIsPublic(row.metadata),
    metadata: Object.keys(metadata).length > 0 ? metadata : null,
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
  }
}

function parseMessageMetadata(raw: string | null): JsonObject {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as JsonObject) : {}
  } catch {
    return {}
  }
}

function messageIsPublic(raw: string | null): boolean {
  const meta = parseMessageMetadata(raw)
  return meta.isPublic === true || meta.isGuest === true
}

type HistoryEntry = { role?: unknown; content?: unknown; at?: unknown }

const LIST_LIMIT = 200
const MESSAGE_LIMIT = 500
const HISTORY_CAP = 200

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function sessionKindFromMetadata(raw: string | null): 'crud' | 'sidekick' | null {
  return readObjectAgentMeta(raw)?.kind ?? null
}

async function ownSessionIncludingTrash(userId: string, sessionId: string) {
  const rows = await db
    .select({
      id: agenticSessions.id,
      chatHistory: agenticSessions.chatHistory,
      workspaceId: agenticSessions.workspaceId,
      projectId: agenticSessions.projectId,
      targetType: agenticSessions.targetType,
      targetId: agenticSessions.targetId,
      metadata: agenticSessions.metadata,
      isPublic: agenticSessions.isPublic,
      isPublished: agenticSessions.isPublished,
      isTrash: agenticSessions.isTrash,
      deletedAt: agenticSessions.deletedAt,
      updatedAt: agenticSessions.updatedAt,
    })
    .from(agenticSessions)
    .where(
      and(
        eq(agenticSessions.id, sessionId),
        eq(agenticSessions.userId, userId),
      ),
    )
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  const workspaceId = row.workspaceId ?? row.projectId ?? null
  if (workspaceId) {
    const capabilities = await getWorkspaceCapabilities(userId)
    if (!capabilities.readIds.includes(workspaceId)) return null
  }
  const links = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, row.id),
        eq(workspaceObjects.entityKind, 'agent_session'),
      ),
    )
    .limit(10)
  if (links.length > 0) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const readable = new Set(capabilities.readIds)
    if (!links.some((link) => readable.has(link.workspaceId))) return null
  }
  return row
}

async function ownSession(userId: string, sessionId: string) {
  const row = await ownSessionIncludingTrash(userId, sessionId)
  if (!row || row.isTrash) return null
  return row
}

function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : []
  } catch {
    return []
  }
}

export const __serverFn_listAgentSessions_handler = async (): Promise<AgentSession[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    await ensureFeedSchema()

    const rows = await db
      .select({
        id: agenticSessions.id,
        sessionTitle: agenticSessions.sessionTitle,
        harness: agenticSessions.harness,
        status: agenticSessions.status,
        isPinned: agenticSessions.isPinned,
        isPublic: agenticSessions.isPublic,
        isPublished: agenticSessions.isPublished,
        workspaceId: agenticSessions.workspaceId,
        targetType: agenticSessions.targetType,
        targetId: agenticSessions.targetId,
        metadata: agenticSessions.metadata,
        createdAt: agenticSessions.createdAt,
        updatedAt: agenticSessions.updatedAt,
      })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)))
      .orderBy(desc(agenticSessions.updatedAt))
      .limit(LIST_LIMIT)

    const capabilities = await getWorkspaceCapabilities(userId)
    const readable = new Set(capabilities.readIds)
    const visibleRows = rows.filter((row) => !row.workspaceId || readable.has(row.workspaceId))
    return visibleRows.map((row) => ({
      id: row.id,
      title: row.sessionTitle ?? '',
      harness: row.harness,
      status: row.status,
      isPinned: Boolean(row.isPinned),
      isPublic: Boolean(row.isPublic),
      isPublished: Boolean(row.isPublished),
      workspaceId: row.workspaceId,
      targetType: row.targetType,
      targetId: row.targetId,
      sessionKind: sessionKindFromMetadata(row.metadata),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
  }
export const listAgentSessions = createServerFn({ method: 'GET' }).handler(__serverFn_listAgentSessions_handler)

export const __serverFn_listAgentMessages_validator = (input: { sessionId: string }) => ({ sessionId: String(input.sessionId) })
export const __serverFn_listAgentMessages_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listAgentMessages_validator> }): Promise<AgentMessage[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    const session = await ownSession(userId, data.sessionId)
    if (!session) return []

    const rows = await db
      .select({
        id: agenticSessionMessages.id,
        role: agenticSessionMessages.role,
        content: agenticSessionMessages.content,
        source: agenticSessionMessages.source,
        author: agenticSessionMessages.author,
        metadata: agenticSessionMessages.metadata,
        createdAt: agenticSessionMessages.createdAt,
      })
      .from(agenticSessionMessages)
      .where(eq(agenticSessionMessages.sessionId, data.sessionId))
      .orderBy(asc(agenticSessionMessages.createdAt), asc(agenticSessionMessages.id))
      .limit(MESSAGE_LIMIT)

    if (rows.length > 0) {
      return rows.map(shapeOwnedMessage)
    }

    return parseHistory(session.chatHistory)
      .filter((entry) => typeof entry.content === 'string')
      .slice(-MESSAGE_LIMIT)
      .map((entry, index) => ({
        id: `history-${index}`,
        role: typeof entry.role === 'string' ? entry.role : 'user',
        content: String(entry.content),
        source: null,
        author: null,
        createdAt: typeof entry.at === 'string' ? entry.at : null,
      }))
  }
export const listAgentMessages = createServerFn({ method: 'GET' }).validator(__serverFn_listAgentMessages_validator).handler(__serverFn_listAgentMessages_handler)

async function appendAgentRow(input: {
  userId: string
  sessionId: string
  role: 'user' | 'assistant' | 'system'
  content: string
  source: string
  metadata?: Record<string, unknown> | null
  sessionOwnerId?: string
}): Promise<{ id: string; createdAt: string }> {
  const ownerId = input.sessionOwnerId || input.userId
  const session = await ownSession(ownerId, input.sessionId)
  if (!session) throw new Error('Session not found')

  const now = new Date().toISOString()
  const id = ulid()
  const metadataJson =
    input.metadata && Object.keys(input.metadata).length > 0
      ? JSON.stringify(input.metadata)
      : null

  await db.insert(agenticSessionMessages).values({
    id,
    sessionId: input.sessionId,
    userId: input.userId,
    role: input.role,
    content: input.content,
    source: input.source,
    metadata: metadataJson,
    createdAt: now,
    updatedAt: now,
  })

  const history = parseHistory(session.chatHistory)
  history.push({ role: input.role, content: input.content, at: now })
  const trimmed = history.slice(-HISTORY_CAP)

  const titleSeed = input.content.slice(0, 80)
  const titleRows = await db
    .select({ sessionTitle: agenticSessions.sessionTitle })
    .from(agenticSessions)
    .where(
      and(
        eq(agenticSessions.id, input.sessionId),
        eq(agenticSessions.userId, ownerId),
        eq(agenticSessions.isTrash, false),
      ),
    )
    .limit(1)

  await db
    .update(agenticSessions)
    .set({
      chatHistory: JSON.stringify(trimmed),
      updatedAt: now,
      ...(titleRows.at(0)?.sessionTitle ? {} : { sessionTitle: titleSeed }),
    })
    .where(and(eq(agenticSessions.id, input.sessionId), eq(agenticSessions.userId, ownerId)))

  const objectMeta = readObjectAgentMeta(session.metadata)
  await broadcastRealtimeEvent({
    userId: ownerId,
    kind: 'agent_message',
    rowId: id,
    action: 'create',
    tableId: 'agentic_session_messages',
    payload: {
      id,
      sessionId: input.sessionId,
      targetType: normalizeObjectTargetType(session.targetType ?? objectMeta?.targetType),
      targetId: session.targetId ?? objectMeta?.targetId ?? null,
      sessionKind: objectMeta?.kind ?? null,
      role: input.role,
      source: input.source,
      createdAt: now,
    },
  }).catch(() => undefined)

  return { id, createdAt: now }
}

export async function appendAgentMessage(
  userId: string,
  sessionId: string,
  content: string,
  source = 'kylrix-web',
  sessionOwnerId?: string,
): Promise<{ id: string; createdAt: string }> {
  return appendAgentRow({
    userId,
    sessionId,
    role: 'user',
    content,
    source,
    sessionOwnerId,
  })
}

export async function appendAgentAssistantMessage(
  userId: string,
  sessionId: string,
  content: string,
  source = 'kylrix-sidekick',
  metadata?: JsonObject | null,
  sessionOwnerId?: string,
): Promise<{ id: string; createdAt: string }> {
  return appendAgentRow({
    userId,
    sessionId,
    role: 'assistant',
    content,
    source,
    metadata: metadata ?? null,
    sessionOwnerId,
  })
}

export const __serverFn_postAgentMessage_validator = (input: { sessionId: string; content?: string }) => ({
    sessionId: String(input.sessionId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, 20_000),
  })
export const __serverFn_postAgentMessage_handler = async ({ data }: { data: ReturnType<typeof __serverFn_postAgentMessage_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to post a message')
    if (!data.content) throw new Error('Write a message first')
    return appendAgentMessage(userId, data.sessionId, data.content)
  }
export const postAgentMessage = createServerFn({ method: 'POST' }).validator(__serverFn_postAgentMessage_validator).handler(__serverFn_postAgentMessage_handler)

export const __serverFn_runAgentTurn_validator = (input: { sessionId: string; content?: string }) => ({
    sessionId: String(input.sessionId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, 20_000),
  })
export const __serverFn_runAgentTurn_handler = async ({ data }: { data: ReturnType<typeof __serverFn_runAgentTurn_validator> }): Promise<{
      sessionId: string
      reply: AgentMessage
      toolCalls: AgentToolCall[]
      provider: string
    }> => {
      const userId = await currentUserId()
      if (!userId) throw new Error('Sign in to run Sidekick')
      if (!data.content) throw new Error('Write a message first')
      const session = await ownSession(userId, data.sessionId)
      if (!session) throw new Error('Session not found')

      const priorRows = await db
        .select({
          role: agenticSessionMessages.role,
          content: agenticSessionMessages.content,
        })
        .from(agenticSessionMessages)
        .where(eq(agenticSessionMessages.sessionId, data.sessionId))
        .orderBy(asc(agenticSessionMessages.createdAt), asc(agenticSessionMessages.id))
        .limit(MESSAGE_LIMIT)

      const history =
        priorRows.length > 0
          ? priorRows.slice(-24).map((row) => ({ role: row.role, content: row.content }))
          : parseHistory(session.chatHistory)
              .filter((entry) => typeof entry.content === 'string')
              .slice(-24)
              .map((entry) => ({
                role: typeof entry.role === 'string' ? entry.role : 'user',
                content: String(entry.content),
              }))

      await appendAgentMessage(userId, data.sessionId, data.content, 'kylrix-web')

      let objectContext: string | undefined
      const objectMeta = readObjectAgentMeta(session.metadata)
      const objectTargetType =
        normalizeObjectTargetType(session.targetType ?? objectMeta?.targetType) ?? null
      const objectTargetId = session.targetId ?? objectMeta?.targetId ?? null
      if (objectTargetType && objectTargetId) {
        try {
          const built = await buildObjectAgentContext(userId, {
            targetType: objectTargetType,
            targetId: objectTargetId,
            kind: objectMeta?.kind ?? 'sidekick',
            workspaceId: session.workspaceId ?? session.projectId ?? null,
            objectTitle: null,
          })
          objectContext = built.context
        } catch (error) {
          console.warn(
            '[sidekick] failed to load object context',
            error instanceof Error ? error.message : error,
          )
        }
      }

      const { runWorkspaceAgent } = await import('./agent-runner')
      const result = await runWorkspaceAgent({
        userId,
        sessionId: data.sessionId,
        workspaceId: session.workspaceId ?? session.projectId ?? null,
        prompt: data.content,
        history,
        context: objectContext,
      })

      const metadata: AgentTurnMetadata = {
        ...(result.toolCalls.length > 0 ? { toolCalls: result.toolCalls } : {}),
        provider: result.provider,
        steps: result.steps,
      }
      const appended = await appendAgentAssistantMessage(
        userId,
        data.sessionId,
        result.reply,
        'kylrix-sidekick',
        metadata,
      )

      return {
        sessionId: data.sessionId,
        reply: {
          id: appended.id,
          role: 'assistant',
          content: result.reply,
          source: 'kylrix-sidekick',
          author: null,
          createdAt: appended.createdAt,
          metadata,
          ...(result.toolCalls.length > 0 ? { toolCalls: result.toolCalls } : {}),
        },
        toolCalls: result.toolCalls,
        provider: result.provider,
      }
    }
export const runAgentTurn = createServerFn({ method: 'POST' }).validator(__serverFn_runAgentTurn_validator).handler(__serverFn_runAgentTurn_handler)

export const __serverFn_getAgentSession_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getAgentSession_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getAgentSession_validator> }): Promise<AgentSession | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    await ensureFeedSchema()
    const rows = await db
      .select({
        id: agenticSessions.id,
        sessionTitle: agenticSessions.sessionTitle,
        harness: agenticSessions.harness,
        status: agenticSessions.status,
        isPinned: agenticSessions.isPinned,
        isPublic: agenticSessions.isPublic,
        isPublished: agenticSessions.isPublished,
        workspaceId: agenticSessions.workspaceId,
        targetType: agenticSessions.targetType,
        targetId: agenticSessions.targetId,
        metadata: agenticSessions.metadata,
        createdAt: agenticSessions.createdAt,
        updatedAt: agenticSessions.updatedAt,
      })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)))
      .limit(1)
    const row = rows.at(0)
    if (!row) return null
    return {
      id: row.id,
      title: row.sessionTitle ?? '',
      harness: row.harness,
      status: row.status,
      isPinned: Boolean(row.isPinned),
      isPublic: Boolean(row.isPublic),
      isPublished: Boolean(row.isPublished),
      workspaceId: row.workspaceId,
      targetType: row.targetType,
      targetId: row.targetId,
      sessionKind: sessionKindFromMetadata(row.metadata),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
export const getAgentSession = createServerFn({ method: 'GET' }).validator(__serverFn_getAgentSession_validator).handler(__serverFn_getAgentSession_handler)

export const __serverFn_createAgentSession_validator = (input: { id?: string; title?: string; workspaceId?: string | null }) => ({
    id:
      typeof input.id === 'string' && input.id.trim()
        ? input.id.trim().slice(0, 64)
        : null,
    title: String(input.title ?? '').trim().slice(0, 120),
    workspaceId:
      typeof input.workspaceId === 'string' && input.workspaceId.trim()
        ? input.workspaceId.trim()
        : null,
  })
export const __serverFn_createAgentSession_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createAgentSession_validator> }): Promise<{ id: string; updatedAt?: string | null; conflict?: 'stale' | 'trashed'; currentUpdatedAt?: string | null }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to start a session')
    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }
    const now = new Date().toISOString()
    const id = data.id ?? ulid()
    const existing = await db
      .select({
        userId: agenticSessions.userId,
        isTrash: agenticSessions.isTrash,
        deletedAt: agenticSessions.deletedAt,
        updatedAt: agenticSessions.updatedAt,
      })
      .from(agenticSessions)
      .where(eq(agenticSessions.id, id))
      .limit(1)
    if (existing[0] && existing[0].userId !== userId) {
      throw new Error('That session id already belongs to another account')
    }
    if (existing[0]?.isTrash) {
      return conflictResult(id, 'trashed', existing[0].updatedAt ?? existing[0].deletedAt)
    }
    await db
      .insert(agenticSessions)
      .values({
        id,
        userId,
        chatHistory: '[]',
        sessionTitle: data.title || 'New session',
        harness: 'kylrix',
        status: 'active',
        isPinned: false,
        isPublic: false,
        isGuest: false,
        isWorkspace: Boolean(data.workspaceId),
        workspaceId: data.workspaceId,
        projectId: data.workspaceId,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
    if (data.workspaceId) {
      await db
        .insert(workspaceObjects)
        .values({
          id: ulid(),
          workspaceId: data.workspaceId,
          entityKind: 'agent_session',
          entityId: id,
          userId,
          createdAt: now,
        })
        .onConflictDoNothing()
    }
    if (!existing[0]) {
      await broadcastRealtimeEvent({
        userId,
        kind: 'agent',
        rowId: id,
        action: 'create',
        tableId: 'agentic_sessions',
        payload: {
          id,
          title: data.title || 'New session',
          harness: 'kylrix',
          status: 'active',
          isPinned: false,
          isPublic: false,
          workspaceId: data.workspaceId,
          createdAt: now,
          updatedAt: now,
        },
      })
    }
    return { id, updatedAt: existing[0]?.updatedAt ?? now }
  }
export const createAgentSession = createServerFn({ method: 'POST' }).validator(__serverFn_createAgentSession_validator).handler(__serverFn_createAgentSession_handler)

export const __serverFn_updateAgentSession_validator = (input: { id: string; title?: string; isPinned?: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    title: input.title === undefined ? null : String(input.title).trim().slice(0, 120),
    isPinned: typeof input.isPinned === 'boolean' ? input.isPinned : null,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_updateAgentSession_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateAgentSession_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a session')
    const session = await ownSessionIncludingTrash(userId, data.id)
    if (!session) throw new Error('Session not found')
    if (session.isTrash) {
      return conflictResult(data.id, 'trashed', session.updatedAt ?? session.deletedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, session.updatedAt)) {
      return conflictResult(data.id, 'stale', session.updatedAt)
    }
    const now = new Date().toISOString()
    const patch: Record<string, unknown> = { updatedAt: now }
    if (data.title) patch.sessionTitle = data.title
    if (data.isPinned !== null) patch.isPinned = data.isPinned
    await db
      .update(agenticSessions)
      .set(patch)
      .where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)))
    await broadcastRealtimeEvent({
      userId,
      kind: 'agent',
      rowId: data.id,
      action: 'update',
      tableId: 'agentic_sessions',
      payload: {
        id: data.id,
        ...(data.title ? { title: data.title } : {}),
        ...(data.isPinned !== null ? { isPinned: data.isPinned } : {}),
        updatedAt: now,
      },
    })
    return { id: data.id, updatedAt: now }
  }
export const updateAgentSession = createServerFn({ method: 'POST' }).validator(__serverFn_updateAgentSession_validator).handler(__serverFn_updateAgentSession_handler)

export const __serverFn_setAgentSessionPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: input.isPublic === true,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setAgentSessionPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setAgentSessionPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a session')
    const session = await ownSessionIncludingTrash(userId, data.id)
    if (!session) throw new Error('Session not found')
    if (session.isTrash) {
      return conflictResult(data.id, 'trashed', session.updatedAt ?? session.deletedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, session.updatedAt)) {
      return conflictResult(data.id, 'stale', session.updatedAt)
    }
    const now = new Date().toISOString()
    await db
      .update(agenticSessions)
      .set({
        isPublic: data.isPublic,
        isGuest: data.isPublic,
        updatedAt: now,
      })
      .where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId), eq(agenticSessions.isTrash, false)))
    await broadcastRealtimeEvent({
      userId,
      kind: 'agent',
      rowId: data.id,
      action: 'update',
      tableId: 'agentic_sessions',
      payload: {
        id: data.id,
        isPublic: data.isPublic,
        isPublished: Boolean(session.isPublished),
        isGuest: data.isPublic,
        updatedAt: now,
      },
    })
    return {
      id: data.id,
      isPublic: data.isPublic,
      isPublished: Boolean(session.isPublished),
      updatedAt: now,
    }
  }
export const setAgentSessionPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setAgentSessionPublic_validator).handler(__serverFn_setAgentSessionPublic_handler)

export type PublicAgentSession = {
  id: string
  title: string
  messages: AgentMessage[]
  createdAt: string | null
  updatedAt: string | null
}

export const __serverFn_getPublicAgentSession_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getPublicAgentSession_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicAgentSession_validator> }): Promise<PublicAgentSession | null> => {
    const rows = await db
      .select({
        id: agenticSessions.id,
        sessionTitle: agenticSessions.sessionTitle,
        chatHistory: agenticSessions.chatHistory,
        isPublic: agenticSessions.isPublic,
        isGuest: agenticSessions.isGuest,
        isPublished: agenticSessions.isPublished,
        createdAt: agenticSessions.createdAt,
        updatedAt: agenticSessions.updatedAt,
      })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.isTrash, false)))
      .limit(1)
    const session = rows.at(0)
    if (!session || (!session.isPublic && !session.isGuest && !session.isPublished)) return null

    const messageRows = await db
      .select({
        id: agenticSessionMessages.id,
        role: agenticSessionMessages.role,
        content: agenticSessionMessages.content,
        source: agenticSessionMessages.source,
        author: agenticSessionMessages.author,
        metadata: agenticSessionMessages.metadata,
        createdAt: agenticSessionMessages.createdAt,
      })
      .from(agenticSessionMessages)
      .where(eq(agenticSessionMessages.sessionId, data.id))
      .orderBy(asc(agenticSessionMessages.createdAt))
      .limit(MESSAGE_LIMIT)

    const messages: AgentMessage[] =
      messageRows.length > 0
        ? messageRows.map((row) => ({
            id: row.id,
            role: row.role,
            content: row.content,
            source: row.source,
            author: row.author,
            createdAt: row.createdAt,
            isPublic: messageIsPublic(row.metadata),
          }))
        : parseHistory(session.chatHistory)
            .filter((entry) => typeof entry.content === 'string')
            .slice(-MESSAGE_LIMIT)
            .map((entry, index) => ({
              id: `history-${index}`,
              role: typeof entry.role === 'string' ? entry.role : 'user',
              content: String(entry.content),
              source: null,
              author: null,
              createdAt: typeof entry.at === 'string' ? entry.at : null,
            }))

    const visible = messages.filter(
      (message) => message.role === 'user' || message.role === 'assistant',
    )
    const firstUser = visible.find((message) => message.role === 'user')
    const title =
      (firstUser?.content || session.sessionTitle || '').trim().slice(0, 96) ||
      'Shared chat with Kylie'

    return {
      id: session.id,
      title,
      messages: visible,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    }
  }
export const getPublicAgentSession = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicAgentSession_validator).handler(__serverFn_getPublicAgentSession_handler)

export type PublicAgentMessage = {
  sessionId: string
  sessionTitle: string
  sessionIsPublic: boolean
  compositeId: string
  message: {
    id: string
    role: 'user' | 'assistant'
    content: string
    author: string | null
    createdAt: string | null
  }
}

export const __serverFn_setAgentMessagePublic_validator = (input: { sessionId: string; messageId: string; isPublic: boolean }) => ({
    sessionId: String(input.sessionId),
    messageId: String(input.messageId),
    isPublic: input.isPublic === true,
  })
export const __serverFn_setAgentMessagePublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setAgentMessagePublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a message')
    const session = await ownSession(userId, data.sessionId)
    if (!session) throw new Error('Session not found')

    const rows = await db
      .select({
        id: agenticSessionMessages.id,
        metadata: agenticSessionMessages.metadata,
      })
      .from(agenticSessionMessages)
      .where(
        and(
          eq(agenticSessionMessages.id, data.messageId),
          eq(agenticSessionMessages.sessionId, data.sessionId),
        ),
      )
      .limit(1)
    const row = rows.at(0)
    if (!row) throw new Error('Message not found')

    const metadata = JSON.stringify({
      ...parseMessageMetadata(row.metadata),
      isPublic: data.isPublic,
      isGuest: data.isPublic,
    })
    await db
      .update(agenticSessionMessages)
      .set({ metadata, updatedAt: new Date().toISOString() })
      .where(eq(agenticSessionMessages.id, data.messageId))

    return { messageId: data.messageId, isPublic: data.isPublic }
  }
export const setAgentMessagePublic = createServerFn({ method: 'POST' }).validator(__serverFn_setAgentMessagePublic_validator).handler(__serverFn_setAgentMessagePublic_handler)

export const __serverFn_getPublicAgentMessage_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getPublicAgentMessage_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicAgentMessage_validator> }): Promise<PublicAgentMessage | null> => {
    const sep = data.id.indexOf('__')
    if (sep <= 0) return null
    const sessionId = data.id.slice(0, sep)
    const messageId = data.id.slice(sep + 2)
    if (!sessionId || !messageId) return null

    const sessionRows = await db
      .select({
        id: agenticSessions.id,
        sessionTitle: agenticSessions.sessionTitle,
        isPublic: agenticSessions.isPublic,
        isGuest: agenticSessions.isGuest,
      })
      .from(agenticSessions)
      .where(eq(agenticSessions.id, sessionId))
      .limit(1)
    const session = sessionRows.at(0)
    if (!session) return null

    const messageRows = await db
      .select({
        id: agenticSessionMessages.id,
        role: agenticSessionMessages.role,
        content: agenticSessionMessages.content,
        author: agenticSessionMessages.author,
        metadata: agenticSessionMessages.metadata,
        createdAt: agenticSessionMessages.createdAt,
      })
      .from(agenticSessionMessages)
      .where(
        and(
          eq(agenticSessionMessages.id, messageId),
          eq(agenticSessionMessages.sessionId, sessionId),
        ),
      )
      .limit(1)
    const row = messageRows.at(0)
    if (!row) return null

    const sessionIsPublic = Boolean(session.isPublic) || Boolean(session.isGuest)
    if (!sessionIsPublic && !messageIsPublic(row.metadata)) return null
    if (row.role !== 'user' && row.role !== 'assistant') return null

    return {
      sessionId,
      sessionTitle: session.sessionTitle ?? '',
      sessionIsPublic,
      compositeId: `${sessionId}__${messageId}`,
      message: {
        id: row.id,
        role: row.role === 'assistant' ? 'assistant' : 'user',
        content: row.content,
        author: row.author,
        createdAt: row.createdAt,
      },
    }
  }
export const getPublicAgentMessage = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicAgentMessage_validator).handler(__serverFn_getPublicAgentMessage_handler)

export const __serverFn_deleteAgentSession_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteAgentSession_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteAgentSession_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a session')
    const session = await ownSessionIncludingTrash(userId, data.id)
    if (!session) throw new Error('Session not found')
    if (session.isTrash) {
      return { id: data.id, updatedAt: session.updatedAt ?? session.deletedAt }
    }
    if (isStaleExpected(data.expectedUpdatedAt, session.updatedAt)) {
      return conflictResult(data.id, 'stale', session.updatedAt)
    }
    const now = new Date().toISOString()
    await db
      .update(agenticSessions)
      .set({ isTrash: true, deletedAt: now, updatedAt: now })
      .where(and(eq(agenticSessions.id, data.id), eq(agenticSessions.userId, userId)))
    await broadcastRealtimeEvent({
      userId,
      kind: 'agent',
      rowId: data.id,
      action: 'delete',
      tableId: 'agentic_sessions',
      payload: { id: data.id, isTrash: true, deletedAt: now, updatedAt: now },
    })
    await syncPublishedObjectToFeed({
      ownerId: userId,
      sourceKind: 'agent_session',
      sourceId: data.id,
      published: false,
    }).catch(() => undefined)
    return { id: data.id, updatedAt: now }
  }
export const deleteAgentSession = createServerFn({ method: 'POST' }).validator(__serverFn_deleteAgentSession_validator).handler(__serverFn_deleteAgentSession_handler)

export type AgentSessionHandoff = {
  brief: SessionBrief | null
  checkpoints: CheckpointRow[]
  markdown: string
} | null

export const __serverFn_getAgentSessionHandoff_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getAgentSessionHandoff_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getAgentSessionHandoff_validator> }): Promise<AgentSessionHandoff> => {
    const userId = await currentUserId()
    if (!userId) return null
    const session = await loadOwnedSession(userId, data.id)
    if (!session) return null
    const { brief } = await summarizeSessionCheckpoints(session)
    const checkpoints = await listRecentCheckpoints(session.id, 12)
    return {
      brief,
      checkpoints,
      markdown: buildHandoffMarkdown({ session, brief, checkpoints }),
    }
  }
export const getAgentSessionHandoff = createServerFn({ method: 'GET' }).validator(__serverFn_getAgentSessionHandoff_validator).handler(__serverFn_getAgentSessionHandoff_handler)

export const __serverFn_addAgentCheckpoint_validator = (input: { id: string; summary?: string; next?: string; kind?: string }) => ({
    id: String(input.id),
    summary: String(input.summary ?? '')
      .trim()
      .slice(0, 8_000),
    next: typeof input.next === 'string' ? input.next.trim().slice(0, 2_000) : '',
    kind: normalizeCheckpointKind(input.kind),
  })
export const __serverFn_addAgentCheckpoint_handler = async ({ data }: { data: ReturnType<typeof __serverFn_addAgentCheckpoint_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to record a checkpoint')
    if (!data.summary) throw new Error('Describe what changed first')
    const session = await loadOwnedSession(userId, data.id)
    if (!session) throw new Error('Session not found')
    const { checkpoint } = await createCheckpoint({
      sessionId: session.id,
      userId,
      workspaceId: session.workspaceId,
      kind: data.kind,
      summary: data.summary,
      state: data.next ? { next: data.next } : null,
    })
    return { id: checkpoint.id, seq: checkpoint.seq }
  }
export const addAgentCheckpoint = createServerFn({ method: 'POST' }).validator(__serverFn_addAgentCheckpoint_validator).handler(__serverFn_addAgentCheckpoint_handler)
