import { ulid } from '@kylrix/protocol'
import { and, desc, eq } from 'drizzle-orm'
import { db } from './db/client'
import {
  agenticSessionCheckpoints,
  agenticSessionMessages,
  agenticSessions,
  events,
  feedItems,
  forms,
  goals,
  ideas,
  totpSecrets,
  vaultItems,
  workflows,
  workspaceObjects,
} from './db/schema'
import { getSessionBrief, listRecentCheckpoints } from './agent-checkpoints'
import { sanitizeToolCalls } from './agent-tool-types'
import type { JsonObject } from '../lib/json-value'
import type { AgentToolCall } from './agent-tool-types'
import { broadcastRealtimeEvent } from './realtime'

export type ObjectAgentSessionKind = 'crud' | 'sidekick'

export type ObjectAgentTargetType =
  | 'form'
  | 'flow'
  | 'idea'
  | 'goal'
  | 'event'
  | 'vault'
  | 'totp'
  | 'feed'

export type ObjectSessionMessage = {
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

export type ObjectAgentMeta = {
  kind: ObjectAgentSessionKind
  targetType: ObjectAgentTargetType
  targetId: string
  siblingId: string
}

export type ObjectAgentSessionInfo = {
  id: string
  kind: ObjectAgentSessionKind
  targetType: ObjectAgentTargetType
  targetId: string
  title: string
  workspaceId: string | null
  siblingId: string
  createdAt: string | null
  updatedAt: string | null
  created: boolean
}

const TARGET_ALIASES: Record<string, ObjectAgentTargetType> = {
  form: 'form',
  forms: 'form',
  flow: 'flow',
  flows: 'flow',
  workflow: 'flow',
  workflows: 'flow',
  idea: 'idea',
  ideas: 'idea',
  note: 'idea',
  notes: 'idea',
  goal: 'goal',
  goals: 'goal',
  event: 'event',
  events: 'event',
  vault: 'vault',
  vault_item: 'vault',
  vault_items: 'vault',
  credential: 'vault',
  secret: 'vault',
  totp: 'totp',
  authenticator: 'totp',
  feed: 'feed',
  feeds: 'feed',
  post: 'feed',
  posts: 'feed',
  feed_item: 'feed',
  feed_items: 'feed',
}

export function normalizeObjectTargetType(value: unknown): ObjectAgentTargetType | null {
  const key = String(value ?? '').trim().toLowerCase()
  return TARGET_ALIASES[key] ?? null
}

export function normalizeObjectSessionKind(value: unknown): ObjectAgentSessionKind | null {
  if (value === 'crud') return 'crud'
  if (value === 'sidekick') return 'sidekick'
  return null
}

export function parseSessionMetadata(raw: string | null | undefined): Record<string, unknown> {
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

export function readObjectAgentMeta(raw: string | null | undefined): ObjectAgentMeta | null {
  const metadata = parseSessionMetadata(raw)
  const entry = metadata.agentObject
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
  const record = entry as Record<string, unknown>
  const kind = normalizeObjectSessionKind(record.kind)
  const targetType = normalizeObjectTargetType(record.targetType)
  const targetId = typeof record.targetId === 'string' ? record.targetId.trim() : ''
  const siblingId = typeof record.siblingId === 'string' ? record.siblingId.trim() : ''
  if (!kind || !targetType || !targetId || !siblingId) return null
  return { kind, targetType, targetId, siblingId }
}

function fnv1a(input: string, seed: number): string {
  let hash = seed >>> 0
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function objectAgentSessionId(
  userId: string,
  targetType: ObjectAgentTargetType,
  targetId: string,
  kind: ObjectAgentSessionKind,
): string {
  const key = `${userId}\u0000${targetType}\u0000${targetId}`
  const digest =
    fnv1a(key, 2166136261) +
    fnv1a(`${key}\u0000${kind}`, 2246822519) +
    fnv1a(`${kind}\u0000${key}`, 3266489917)
  return `${kind === 'crud' ? 'objcrud_' : 'objside_'}${digest}`
}

function sessionTitleFor(
  kind: ObjectAgentSessionKind,
  targetType: ObjectAgentTargetType,
  objectTitle?: string | null,
): string {
  const label = kind === 'crud' ? 'CRUD' : 'Sidekick'
  const base = (objectTitle ?? '').trim()
  const fallback = targetType.charAt(0).toUpperCase() + targetType.slice(1)
  return `${base || fallback} · ${label}`.slice(0, 120)
}

async function ensureSessionLink(
  workspaceId: string,
  sessionId: string,
  userId: string,
  now: string,
): Promise<void> {
  await db
    .insert(workspaceObjects)
    .values({
      id: ulid(),
      workspaceId,
      entityKind: 'agent_session',
      entityId: sessionId,
      userId,
      createdAt: now,
    })
    .onConflictDoNothing()
    .catch(() => undefined)
}

async function ensureOneObjectSession(
  userId: string,
  targetType: ObjectAgentTargetType,
  targetId: string,
  kind: ObjectAgentSessionKind,
  options: { workspaceId?: string | null; objectTitle?: string | null },
): Promise<ObjectAgentSessionInfo> {
  const otherKind: ObjectAgentSessionKind = kind === 'crud' ? 'sidekick' : 'crud'
  const id = objectAgentSessionId(userId, targetType, targetId, kind)
  const siblingId = objectAgentSessionId(userId, targetType, targetId, otherKind)
  const workspaceId = options.workspaceId?.trim() || null
  const objectTitle = options.objectTitle?.trim() || ''
  const now = new Date().toISOString()
  const desiredTitle = sessionTitleFor(kind, targetType, objectTitle)

  const existingRows = await db
    .select({
      id: agenticSessions.id,
      userId: agenticSessions.userId,
      sessionTitle: agenticSessions.sessionTitle,
      metadata: agenticSessions.metadata,
      workspaceId: agenticSessions.workspaceId,
      createdAt: agenticSessions.createdAt,
      updatedAt: agenticSessions.updatedAt,
    })
    .from(agenticSessions)
    .where(eq(agenticSessions.id, id))
    .limit(1)
  const existing = existingRows.at(0)

  if (existing) {
    if (existing.userId !== userId) {
      throw new Error('That object session belongs to another account')
    }
    const metadata = parseSessionMetadata(existing.metadata)
    const currentTitle = existing.sessionTitle ?? ''
    const shouldRefreshTitle =
      Boolean(objectTitle) &&
      (!currentTitle ||
        /^(new session|untitled)/i.test(currentTitle) ||
        / · (crud|sidekick)$/i.test(currentTitle))
    const nextTitle = shouldRefreshTitle ? desiredTitle : currentTitle
    const nextWorkspaceId = workspaceId ?? existing.workspaceId ?? null
    await db
      .update(agenticSessions)
      .set({
        targetType,
        targetId,
        metadata: JSON.stringify({
          ...metadata,
          agentObject: { kind, targetType, targetId, siblingId },
        }),
        sessionTitle: nextTitle || desiredTitle,
        isTrash: false,
        deletedAt: null,
        ...(workspaceId
          ? { workspaceId, projectId: workspaceId, isWorkspace: true }
          : {}),
        updatedAt: now,
      })
      .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
    if (nextWorkspaceId) await ensureSessionLink(nextWorkspaceId, id, userId, now)
    return {
      id,
      kind,
      targetType,
      targetId,
      title: nextTitle || desiredTitle,
      workspaceId: nextWorkspaceId,
      siblingId,
      createdAt: existing.createdAt,
      updatedAt: now,
      created: false,
    }
  }

  const metadata = {
    agentObject: { kind, targetType, targetId, siblingId },
  }
  const title = desiredTitle
  await db
    .insert(agenticSessions)
    .values({
      id,
      userId,
      chatHistory: '[]',
      sessionTitle: title,
      harness: 'kylrix',
      status: 'active',
      isPinned: false,
      isPublic: false,
      isGuest: false,
      isWorkspace: Boolean(workspaceId),
      workspaceId,
      projectId: workspaceId,
      targetType,
      targetId,
      metadata: JSON.stringify(metadata),
      isTrash: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  if (workspaceId) await ensureSessionLink(workspaceId, id, userId, now)

  await broadcastRealtimeEvent({
    userId,
    kind: 'agent',
    rowId: id,
    action: 'create',
    tableId: 'agentic_sessions',
    payload: {
      id,
      title,
      harness: 'kylrix',
      status: 'active',
      isPinned: false,
      isPublic: false,
      workspaceId,
      targetType,
      targetId,
      sessionKind: kind,
      createdAt: now,
      updatedAt: now,
    },
  }).catch(() => undefined)

  return {
    id,
    kind,
    targetType,
    targetId,
    title,
    workspaceId,
    siblingId,
    createdAt: now,
    updatedAt: now,
    created: true,
  }
}

export async function ensureObjectAgentSession(
  userId: string,
  input: {
    targetType: unknown
    targetId: unknown
    kind: unknown
    workspaceId?: string | null
    objectTitle?: string | null
  },
): Promise<ObjectAgentSessionInfo> {
  const targetType = normalizeObjectTargetType(input.targetType)
  const targetId = String(input.targetId ?? '').trim().slice(0, 120)
  const kind = normalizeObjectSessionKind(input.kind)
  if (!targetType) throw new Error('Unsupported object type for agent sessions')
  if (!targetId) throw new Error('Object id is required for object agent sessions')
  if (!kind) throw new Error('Session kind must be crud or sidekick')
  const options = {
    workspaceId: input.workspaceId ?? null,
    objectTitle: input.objectTitle ?? null,
  }
  const primary = await ensureOneObjectSession(userId, targetType, targetId, kind, options)
  const siblingKind: ObjectAgentSessionKind = kind === 'crud' ? 'sidekick' : 'crud'
  await ensureOneObjectSession(userId, targetType, targetId, siblingKind, options)
  return primary
}

const RICH_HISTORY_LIMIT = 200

function parseMessageMetadata(raw: string | null): Record<string, unknown> {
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

function shapeSessionMessage(row: {
  id: string
  role: string
  content: string
  source: string | null
  author: string | null
  metadata: string | null
  createdAt: string | null
}): ObjectSessionMessage {
  const metadata = parseMessageMetadata(row.metadata) as JsonObject
  const toolCalls = sanitizeToolCalls(metadata.toolCalls)
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    source: row.source,
    author: row.author,
    createdAt: row.createdAt,
    ...(metadata.isPublic === true || metadata.isGuest === true ? { isPublic: true } : {}),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
  }
}

type HistoryEntry = { role?: unknown; content?: unknown; at?: unknown; source?: unknown; author?: unknown }

function parseHistory(raw: string | null | undefined): HistoryEntry[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : []
  } catch {
    return []
  }
}

async function loadRichSessionHistory(
  sessionId: string,
  limit = RICH_HISTORY_LIMIT,
  chatHistory?: string | null,
): Promise<ObjectSessionMessage[]> {
  const take = Math.min(500, Math.max(1, limit))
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
    .where(eq(agenticSessionMessages.sessionId, sessionId))
    .orderBy(desc(agenticSessionMessages.createdAt), desc(agenticSessionMessages.id))
    .limit(take)
  if (rows.length > 0) return rows.reverse().map(shapeSessionMessage)
  return parseHistory(chatHistory)
    .filter((entry) => typeof entry.content === 'string' && entry.content.trim())
    .slice(-take)
    .map((entry, index) => ({
      id: `history-${index}`,
      role: typeof entry.role === 'string' ? entry.role : 'user',
      content: String(entry.content),
      source: typeof entry.source === 'string' ? entry.source : null,
      author: typeof entry.author === 'string' ? entry.author : null,
      createdAt: typeof entry.at === 'string' ? entry.at : null,
    }))
}

export async function readObjectCrudChat(
  userId: string,
  input: {
    targetType: unknown
    targetId: unknown
    kind?: unknown
    workspaceId?: string | null
    objectTitle?: string | null
  },
): Promise<{ session: ObjectAgentSessionInfo; messages: ObjectSessionMessage[] }> {
  const targetType = normalizeObjectTargetType(input.targetType)
  const targetId = String(input.targetId ?? '').trim().slice(0, 120)
  if (!targetType) throw new Error('Unsupported object type for agent sessions')
  if (!targetId) throw new Error('Object id is required for object agent sessions')
  const kind = normalizeObjectSessionKind(input.kind) ?? 'crud'
  const id = objectAgentSessionId(userId, targetType, targetId, kind)
  const otherKind: ObjectAgentSessionKind = kind === 'crud' ? 'sidekick' : 'crud'
  const siblingId = objectAgentSessionId(userId, targetType, targetId, otherKind)
  const rows = await db
    .select({
      id: agenticSessions.id,
      sessionTitle: agenticSessions.sessionTitle,
      chatHistory: agenticSessions.chatHistory,
      workspaceId: agenticSessions.workspaceId,
      createdAt: agenticSessions.createdAt,
      updatedAt: agenticSessions.updatedAt,
    })
    .from(agenticSessions)
    .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
    .limit(1)
  const row = rows.at(0)
  const messages = await loadRichSessionHistory(id, RICH_HISTORY_LIMIT, row?.chatHistory)
  const title = row?.sessionTitle?.trim() || sessionTitleFor(kind, targetType, input.objectTitle)
  return {
    session: {
      id,
      kind,
      targetType,
      targetId,
      title,
      workspaceId: row?.workspaceId ?? (input.workspaceId?.trim() || null),
      siblingId,
      createdAt: row?.createdAt ?? null,
      updatedAt: row?.updatedAt ?? null,
      created: false,
    },
    messages,
  }
}

export async function deleteObjectAgentSessions(
  userId: string,
  input: { targetType: unknown; targetId: unknown },
): Promise<{ deleted: number }> {
  const targetType = normalizeObjectTargetType(input.targetType)
  const targetId = String(input.targetId ?? '').trim().slice(0, 120)
  if (!targetType || !targetId) return { deleted: 0 }
  const ids = [
    objectAgentSessionId(userId, targetType, targetId, 'crud'),
    objectAgentSessionId(userId, targetType, targetId, 'sidekick'),
  ]
  let deleted = 0
  for (const id of ids) {
    const rows = await db
      .select({ id: agenticSessions.id })
      .from(agenticSessions)
      .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
      .limit(1)
    if (rows.length === 0) continue
    await db.delete(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, id))
    await db.delete(agenticSessionCheckpoints).where(eq(agenticSessionCheckpoints.sessionId, id))
    await db
      .delete(workspaceObjects)
      .where(
        and(
          eq(workspaceObjects.entityId, id),
          eq(workspaceObjects.entityKind, 'agent_session'),
        ),
      )
    await db
      .delete(agenticSessions)
      .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
    deleted += 1
    await broadcastRealtimeEvent({
      userId,
      kind: 'agent',
      rowId: id,
      action: 'delete',
      tableId: 'agentic_sessions',
      payload: { id, targetType, targetId },
    }).catch(() => undefined)
  }
  return { deleted }
}

function summarizeFormFields(raw: string | null | undefined): string {
  if (!raw) return ''
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed
        .map((entry) => {
          if (typeof entry === 'string') return entry
          if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            const label = (entry as Record<string, unknown>).label
            return typeof label === 'string' ? label : ''
          }
          return ''
        })
        .filter(Boolean)
        .slice(0, 16)
        .join('; ')
    }
  } catch {
    /* plain text */
  }
  return String(raw).slice(0, 400)
}

function compact(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export async function loadObjectSnapshot(
  userId: string,
  targetType: ObjectAgentTargetType,
  targetId: string,
): Promise<string> {
  try {
    if (targetType === 'form') {
      const row = (
        await db
          .select({
            title: forms.title,
            description: forms.description,
            isPoll: forms.isPoll,
            pollPublicVotes: forms.pollPublicVotes,
            fields: forms.fields,
          })
          .from(forms)
          .where(and(eq(forms.id, targetId), eq(forms.userId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return [
        `Form title: ${compact(row.title, 200) || 'Untitled'}`,
        `Type: ${row.isPoll ? `poll (public votes: ${row.pollPublicVotes ? 'yes' : 'no'})` : 'form'}`,
        row.description ? `Description: ${compact(row.description, 600)}` : '',
        `Questions: ${summarizeFormFields(row.fields) || 'none yet'}`,
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (targetType === 'idea') {
      const row = (
        await db
          .select({
            title: ideas.title,
            content: ideas.content,
            summary: ideas.summary,
            category: ideas.category,
          })
          .from(ideas)
          .where(and(eq(ideas.id, targetId), eq(ideas.userId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return [
        `Idea title: ${compact(row.title, 200) || 'Untitled'}`,
        row.category ? `Category: ${compact(row.category, 80)}` : '',
        row.summary ? `Summary: ${compact(row.summary, 500)}` : '',
        row.content ? `Content: ${compact(row.content, 1200)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (targetType === 'goal') {
      const row = (
        await db
          .select({
            title: goals.title,
            description: goals.description,
            status: goals.status,
            priority: goals.priority,
            dueDate: goals.dueDate,
          })
          .from(goals)
          .where(and(eq(goals.id, targetId), eq(goals.userId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return [
        `Goal title: ${compact(row.title, 200) || 'Untitled'}`,
        `Status: ${row.status} · Priority: ${row.priority ?? 'medium'}`,
        row.dueDate ? `Due: ${row.dueDate}` : '',
        row.description ? `Description: ${compact(row.description, 1000)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (targetType === 'event') {
      const row = (
        await db
          .select({
            title: events.title,
            description: events.description,
            startTime: events.startTime,
            endTime: events.endTime,
            location: events.location,
          })
          .from(events)
          .where(and(eq(events.id, targetId), eq(events.creatorId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return [
        `Event title: ${compact(row.title, 200) || 'Untitled'}`,
        `Time: ${row.startTime} – ${row.endTime}`,
        row.location ? `Location: ${compact(row.location, 200)}` : '',
        row.description ? `Description: ${compact(row.description, 1000)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (targetType === 'flow') {
      const row = (
        await db
          .select({
            name: workflows.name,
            description: workflows.description,
            niche: workflows.niche,
          })
          .from(workflows)
          .where(and(eq(workflows.id, targetId), eq(workflows.ownerId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return [
        `Flow name: ${compact(row.name, 200) || 'Untitled'}`,
        row.niche ? `Kind/niche: ${compact(row.niche, 80)}` : '',
        row.description ? `Description: ${compact(row.description, 1200)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (targetType === 'feed') {
      const row = (
        await db
          .select({
            title: feedItems.title,
            body: feedItems.body,
            summary: feedItems.summary,
            category: feedItems.category,
          })
          .from(feedItems)
          .where(and(eq(feedItems.id, targetId), eq(feedItems.userId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return [
        `Feed item title: ${compact(row.title, 200) || 'Untitled'}`,
        row.category ? `Category: ${compact(row.category, 80)}` : '',
        row.summary ? `Summary: ${compact(row.summary, 500)}` : '',
        row.body ? `Body: ${compact(row.body, 1200)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (targetType === 'vault') {
      const row = (
        await db
          .select({ title: vaultItems.title, type: vaultItems.type })
          .from(vaultItems)
          .where(and(eq(vaultItems.id, targetId), eq(vaultItems.userId, userId)))
          .limit(1)
      ).at(0)
      if (!row) return ''
      return `Vault item: ${compact(row.title, 200) || 'Untitled'} (${compact(row.type, 40) || 'secret'}). Never reveal or repeat secret values.`
    }
    const totpRow = (
      await db
        .select({ account: totpSecrets.account })
        .from(totpSecrets)
        .where(and(eq(totpSecrets.id, targetId), eq(totpSecrets.userId, userId)))
        .limit(1)
    ).at(0)
    if (!totpRow) return ''
    return `Auth code item: ${compact(totpRow.account, 200) || 'Untitled'}. Never reveal or repeat the secret.`
  } catch {
    return ''
  }
  return ''
}

const HISTORY_CAP = 200

export async function appendObjectSessionMessage(input: {
  userId: string
  sessionId: string
  role: 'user' | 'assistant' | 'system'
  content: string
  source?: string
  metadata?: Record<string, unknown> | null
}): Promise<{ id: string; createdAt: string }> {
  const content = input.content.trim().slice(0, 20_000)
  if (!content) throw new Error('Message content is required')
  const rows = await db
    .select({
      id: agenticSessions.id,
      chatHistory: agenticSessions.chatHistory,
      targetType: agenticSessions.targetType,
      targetId: agenticSessions.targetId,
      metadata: agenticSessions.metadata,
    })
    .from(agenticSessions)
    .where(
      and(
        eq(agenticSessions.id, input.sessionId),
        eq(agenticSessions.userId, input.userId),
      ),
    )
    .limit(1)
  const session = rows.at(0)
  if (!session) throw new Error('Object agent session not found')
  const now = new Date().toISOString()
  const id = ulid()
  const source = input.source ?? 'kylrix-agent'
  const metadataJson =
    input.metadata && Object.keys(input.metadata).length > 0
      ? JSON.stringify(input.metadata)
      : null
  await db.insert(agenticSessionMessages).values({
    id,
    sessionId: input.sessionId,
    userId: input.userId,
    role: input.role,
    content,
    source,
    metadata: metadataJson,
    createdAt: now,
    updatedAt: now,
  })
  let history: HistoryEntry[] = []
  if (session.chatHistory) {
    try {
      const parsed: unknown = JSON.parse(session.chatHistory)
      if (Array.isArray(parsed)) history = parsed as typeof history
    } catch {
      history = []
    }
  }
  history.push({ role: input.role, content, at: now, source })
  await db
    .update(agenticSessions)
    .set({
      chatHistory: JSON.stringify(history.slice(-HISTORY_CAP)),
      updatedAt: now,
    })
    .where(
      and(
        eq(agenticSessions.id, input.sessionId),
        eq(agenticSessions.userId, input.userId),
      ),
    )
  const meta = readObjectAgentMeta(session.metadata)
  const targetType = normalizeObjectTargetType(session.targetType ?? meta?.targetType)
  const targetId = session.targetId ?? meta?.targetId ?? null
  const sessionKind = meta?.kind ?? (input.sessionId.startsWith('objside_') ? 'sidekick' : 'crud')
  await broadcastRealtimeEvent({
    userId: input.userId,
    kind: 'agent_message',
    rowId: id,
    action: 'create',
    tableId: 'agentic_session_messages',
    payload: {
      id,
      sessionId: input.sessionId,
      targetType,
      targetId,
      sessionKind,
      role: input.role,
      source,
      createdAt: now,
    },
  }).catch(() => undefined)
  return { id, createdAt: now }
}

export async function loadSessionHistory(
  sessionId: string,
  limit = 24,
): Promise<Array<{ role: string; content: string }>> {
  const take = Math.min(200, Math.max(1, limit))
  const rows = await db
    .select({
      role: agenticSessionMessages.role,
      content: agenticSessionMessages.content,
    })
    .from(agenticSessionMessages)
    .where(eq(agenticSessionMessages.sessionId, sessionId))
    .orderBy(desc(agenticSessionMessages.createdAt), desc(agenticSessionMessages.id))
    .limit(take)
  return rows
    .reverse()
    .map((row) => ({ role: row.role, content: row.content }))
}

export async function buildObjectAgentContext(
  userId: string,
  input: {
    targetType: unknown
    targetId: unknown
    kind: unknown
    workspaceId?: string | null
    objectTitle?: string | null
    snapshot?: string | null
  },
): Promise<{ context: string; info: ObjectAgentSessionInfo; siblingId: string }> {
  const info = await ensureObjectAgentSession(userId, input)
  const siblingKind: ObjectAgentSessionKind = info.kind === 'crud' ? 'sidekick' : 'crud'
  const siblingId = objectAgentSessionId(userId, info.targetType, info.targetId, siblingKind)
  const siblingRows = await db
    .select()
    .from(agenticSessions)
    .where(and(eq(agenticSessions.id, siblingId), eq(agenticSessions.userId, userId)))
    .limit(1)
  const sibling = siblingRows.at(0)
  const snapshot =
    input.snapshot?.trim() ||
    (await loadObjectSnapshot(userId, info.targetType, info.targetId))

  const lines: string[] = []
  lines.push(
    `You are in the ${info.kind === 'crud' ? 'CRUD' : 'Sidekick'} agent session for this ${info.targetType}. ` +
      `This object has exactly one CRUD session and one Sidekick session (${info.kind === 'crud' ? 'you are in CRUD; your sibling is Sidekick' : 'you are in Sidekick; your sibling is CRUD'}). ` +
      'Both sessions share the object snapshot and each other\'s recent memory. Keep work consistent with that shared memory.',
  )
  if (input.objectTitle?.trim()) lines.push(`Object title: ${compact(input.objectTitle, 200)}`)
  if (snapshot) lines.push(`Object snapshot:\n${snapshot.slice(0, 1600)}`)

  if (sibling) {
    const brief = getSessionBrief(sibling)
    if (brief?.summary) {
      lines.push(
        `Sibling session brief (${siblingKind}):\n${brief.summary.slice(0, 900)}` +
          (brief.decisions.length
            ? `\nDecisions: ${brief.decisions.slice(-6).join('; ').slice(0, 500)}`
            : ''),
      )
    }
    try {
      const messageRows = await db
        .select({
          role: agenticSessionMessages.role,
          content: agenticSessionMessages.content,
        })
        .from(agenticSessionMessages)
        .where(eq(agenticSessionMessages.sessionId, siblingId))
        .orderBy(desc(agenticSessionMessages.createdAt))
        .limit(8)
      const recent = messageRows.reverse()
      if (recent.length > 0) {
        const formatted = recent
          .map((row) => {
            const role = row.role === 'assistant' ? 'Assistant' : row.role === 'user' ? 'User' : row.role
            return `${role}: ${compact(row.content, 420)}`
          })
          .join('\n')
        lines.push(`Recent sibling ${siblingKind} conversation:\n${formatted}`)
      }
    } catch {
      /* sibling messages are best-effort shared memory */
    }
    try {
      const checkpoints = await listRecentCheckpoints(siblingId, 5)
      if (checkpoints.length > 0) {
        const formatted = checkpoints
          .map((entry) => `- ${entry.kind}: ${compact(entry.summary, 260)}`)
          .join('\n')
        lines.push(`Recent sibling ${siblingKind} checkpoints:\n${formatted}`)
      }
    } catch {
      /* checkpoints are best-effort shared memory */
    }
  }

  return {
    context: lines.join('\n\n').slice(0, 3800),
    info,
    siblingId,
  }
}
