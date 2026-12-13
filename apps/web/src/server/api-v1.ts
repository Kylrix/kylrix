import { and, count, desc, eq, inArray, like, or } from 'drizzle-orm'
import { db } from './db/client'
import {
  agenticSessionMessages,
  agenticSessions,
  conversationMembers,
  conversations,
  events,
  formResponses,
  forms,
  goals,
  ideas,
  messages,
  user,
  totpSecrets,
  workspaceMembers,
  workspaceObjects,
  workflows,
  workspaces,
} from './db/schema'
import { appendAgentMessage } from './agents'
import { sendChatMessageCore } from './chats'
import { getFlowForUser, listFlowsForUser } from './flows'
import { parseFields } from './forms'
import { canManageWorkspace, canWriteToWorkspace, myWorkspaceIds } from './workspaces'

const LIST_LIMIT = 200
const SEARCH_LIMIT = 25

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(value)) {
      return value.filter((tag): tag is string => typeof tag === 'string')
    }
  } catch {
    // fall through
  }
  return raw
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function str(value: unknown, max = 200_000): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function optionalStr(value: unknown, max = 500): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === 'true'
}

type ScopeField = 'read' | 'write'

function scopeOk(scopes: readonly string[], resource: string, field: ScopeField): boolean {
  return scopes.includes(`${resource}:${field}`) || scopes.includes(`${resource}:write`)
}

export { scopeOk }

export async function apiProfile(userId: string) {
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Account not found')
  return row
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiListWorkspaces(userId: string) {
  const ids = await myWorkspaceIds(userId)
  if (ids.length === 0) return []
  return db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      description: workspaces.description,
      isAgentic: workspaces.isAgentic,
    })
    .from(workspaces)
    .where(inArray(workspaces.id, ids))
}

async function ideaScope(userId: string) {
  const wsIds = await myWorkspaceIds(userId)
  return wsIds.length > 0
    ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds))
    : eq(ideas.userId, userId)
}

async function goalScope(userId: string) {
  const wsIds = await myWorkspaceIds(userId)
  return wsIds.length > 0
    ? or(eq(goals.userId, userId), inArray(goals.workspaceId, wsIds))
    : eq(goals.userId, userId)
}

export async function apiListIdeas(userId: string) {
  const scope = await ideaScope(userId)
  const rows = await db
    .select()
    .from(ideas)
    .where(and(scope, eq(ideas.isTrashed, false)))
    .orderBy(desc(ideas.isPinned), desc(ideas.updatedAt))
    .limit(LIST_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    summary: row.summary,
    tags: parseTags(row.tags),
    isPinned: Boolean(row.isPinned),
    isLocked: Boolean(row.isLocked),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: Boolean(row.isPublished),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateIdea(userId: string, body: Record<string, unknown>) {
  const title = str(body.title, 206).trim()
  const content = str(body.content)
  if (!title && !content.trim()) throw new ApiError(400, 'Add a title or some content first')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId && !(await canWriteToWorkspace(userId, workspaceId))) {
    throw new ApiError(403, 'You do not have access to that workspace')
  }
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === 'string') : []

  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(ideas).values({
    id,
    userId,
    title: (title || content.trim().split('\n')[0]).slice(0, 206),
    content,
    tags: tags.length > 0 ? JSON.stringify(tags) : null,
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: crypto.randomUUID(),
      workspaceId,
      entityKind: 'note',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return { id, title: title || content.trim().split('\n')[0], content, tags, workspaceId, createdAt: now, updatedAt: now }
}

export async function apiGetIdea(userId: string, id: string) {
  const scope = await ideaScope(userId)
  const rows = await db
    .select()
    .from(ideas)
    .where(and(eq(ideas.id, id), scope, eq(ideas.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Idea not found')
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    summary: row.summary,
    tags: parseTags(row.tags),
    isPinned: Boolean(row.isPinned),
    isLocked: Boolean(row.isLocked),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: Boolean(row.isPublished),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function loadWritableIdea(userId: string, id: string) {
  const rows = await db.select().from(ideas).where(eq(ideas.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Idea not found')
  if (row.userId !== userId) {
    if (!row.workspaceId || !(await canWriteToWorkspace(userId, row.workspaceId))) {
      throw new ApiError(403, 'You do not have access to that idea')
    }
  }
  return row
}

export async function apiUpdateIdea(userId: string, id: string, body: Record<string, unknown>) {
  const row = await loadWritableIdea(userId, id)
  const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() }
  if (body.title !== undefined) patch.title = str(body.title, 206).trim() || row.title
  if (body.content !== undefined) patch.content = str(body.content)
  if (body.isPinned !== undefined) patch.isPinned = bool(body.isPinned)
  if (body.tags !== undefined) {
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : []
    patch.tags = JSON.stringify(tags)
  }
  await db.update(ideas).set(patch).where(eq(ideas.id, id))
  return { id, updatedAt: patch.updatedAt }
}

export async function apiDeleteIdea(userId: string, id: string) {
  await loadWritableIdea(userId, id)
  await db
    .update(ideas)
    .set({ isTrashed: true, updatedAt: new Date().toISOString() })
    .where(eq(ideas.id, id))
  return { id, trashed: true, success: true }
}

export async function apiListGoals(userId: string) {
  const scope = await goalScope(userId)
  const rows = await db
    .select()
    .from(goals)
    .where(and(scope, eq(goals.isTrashed, false)))
    .orderBy(desc(goals.updatedAt))
    .limit(LIST_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority ?? 'medium',
    dueDate: row.dueDate,
    completedAt: row.completedAt,
    tags: parseTags(row.tags),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateGoal(userId: string, body: Record<string, unknown>) {
  const title = str(body.title, 206).trim()
  if (!title) throw new ApiError(400, 'Give the goal a title')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId && !(await canWriteToWorkspace(userId, workspaceId))) {
    throw new ApiError(403, 'You do not have access to that workspace')
  }
  const status = ['todo', 'in_progress', 'done', 'blocked'].includes(str(body.status))
    ? str(body.status)
    : 'todo'
  const priority = ['low', 'medium', 'high'].includes(str(body.priority))
    ? str(body.priority)
    : 'medium'
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === 'string') : []

  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(goals).values({
    id,
    userId,
    title,
    description: str(body.description, 20_000),
    status,
    priority,
    dueDate: optionalStr(body.dueDate, 60),
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    tags: tags.length > 0 ? JSON.stringify(tags) : null,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: crypto.randomUUID(),
      workspaceId,
      entityKind: 'goal',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return { id, title, status, priority, workspaceId, createdAt: now, updatedAt: now }
}

export async function apiGetGoal(userId: string, id: string) {
  const scope = await goalScope(userId)
  const rows = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, id), scope, eq(goals.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Goal not found')
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority ?? 'medium',
    dueDate: row.dueDate,
    completedAt: row.completedAt,
    tags: parseTags(row.tags),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function loadWritableGoal(userId: string, id: string) {
  const rows = await db.select().from(goals).where(eq(goals.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Goal not found')
  if (row.userId !== userId) {
    if (!row.workspaceId || !(await canWriteToWorkspace(userId, row.workspaceId))) {
      throw new ApiError(403, 'You do not have access to that goal')
    }
  }
  return row
}

export async function apiUpdateGoal(userId: string, id: string, body: Record<string, unknown>) {
  const row = await loadWritableGoal(userId, id)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updatedAt: now }
  if (body.title !== undefined) patch.title = str(body.title, 206).trim() || row.title
  if (body.description !== undefined) patch.description = str(body.description, 20_000)
  if (body.status !== undefined && ['todo', 'in_progress', 'done', 'blocked'].includes(str(body.status))) {
    patch.status = str(body.status)
    patch.completedAt = str(body.status) === 'done' ? now : null
  }
  if (body.priority !== undefined && ['low', 'medium', 'high'].includes(str(body.priority))) {
    patch.priority = str(body.priority)
  }
  if (body.dueDate !== undefined) patch.dueDate = optionalStr(body.dueDate, 60)
  if (body.tags !== undefined) {
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : []
    patch.tags = JSON.stringify(tags)
  }
  await db.update(goals).set(patch).where(eq(goals.id, id))
  return { id, updatedAt: now }
}

export async function apiDeleteGoal(userId: string, id: string) {
  await loadWritableGoal(userId, id)
  await db
    .update(goals)
    .set({ isTrashed: true, updatedAt: new Date().toISOString() })
    .where(eq(goals.id, id))
  return { id, trashed: true, success: true }
}

export async function apiListEvents(userId: string) {
  const wsIds = await myWorkspaceIds(userId)
  const scope =
    wsIds.length > 0
      ? or(eq(events.creatorId, userId), inArray(events.workspaceId, wsIds))
      : eq(events.creatorId, userId)
  const rows = await db
    .select()
    .from(events)
    .where(and(scope, eq(events.isTrash, false), eq(events.isDeleted, false)))
    .orderBy(desc(events.startTime))
    .limit(LIST_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    location: row.location,
    isAllDay: Boolean(row.isAllDay),
    isPublic: Boolean(row.isPublic),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateEvent(userId: string, body: Record<string, unknown>) {
  const title = str(body.title, 206).trim()
  if (!title) throw new ApiError(400, 'Give the event a title')
  const startTime = optionalStr(body.startTime, 60)
  if (!startTime) throw new ApiError(400, 'An event needs a start time')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId && !(await canWriteToWorkspace(userId, workspaceId))) {
    throw new ApiError(403, 'You do not have access to that workspace')
  }
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(events).values({
    id,
    creatorId: userId,
    title,
    description: str(body.description, 20_000),
    startTime,
    endTime: optionalStr(body.endTime, 60) ?? startTime,
    location: optionalStr(body.location, 300),
    isAllDay: bool(body.isAllDay),
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    isDeleted: false,
    isTrash: false,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: crypto.randomUUID(),
      workspaceId,
      entityKind: 'event',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return { id, title, startTime, workspaceId, createdAt: now, updatedAt: now }
}

async function loadEventForWrite(userId: string, id: string) {
  const rows = await db.select().from(events).where(eq(events.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Event not found')
  const owns = row.creatorId === userId
  const canEdit = row.workspaceId ? await canWriteToWorkspace(userId, row.workspaceId) : false
  if (!owns && !canEdit) throw new ApiError(403, 'You do not have access to this event')
  return row
}

export async function apiGetEvent(userId: string, id: string) {
  const wsIds = await myWorkspaceIds(userId)
  const scope =
    wsIds.length > 0
      ? or(eq(events.creatorId, userId), inArray(events.workspaceId, wsIds))
      : eq(events.creatorId, userId)
  const rows = await db
    .select()
    .from(events)
    .where(and(eq(events.id, id), scope, eq(events.isTrash, false), eq(events.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Event not found')
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    location: row.location,
    isAllDay: Boolean(row.isAllDay),
    isPublic: Boolean(row.isPublic),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiUpdateEvent(userId: string, id: string, body: Record<string, unknown>) {
  const existing = await loadEventForWrite(userId, id)
  const patch: Partial<typeof events.$inferInsert> = { updatedAt: new Date().toISOString() }

  if (body.title !== undefined) {
    const title = str(body.title, 206).trim()
    if (!title) throw new ApiError(400, 'Give the event a title')
    patch.title = title
  }
  if (body.description !== undefined) patch.description = str(body.description, 20_000)
  if (body.startTime !== undefined) {
    const startTime = optionalStr(body.startTime, 60)
    if (!startTime) throw new ApiError(400, 'An event needs a start time')
    patch.startTime = startTime
  }
  if (body.endTime !== undefined) patch.endTime = optionalStr(body.endTime, 60)
  if (body.location !== undefined) patch.location = optionalStr(body.location, 300)
  if (body.isAllDay !== undefined) patch.isAllDay = bool(body.isAllDay)

  await db.update(events).set(patch).where(eq(events.id, existing.id))
  return apiGetEvent(userId, existing.id)
}

export async function apiDeleteEvent(userId: string, id: string) {
  const existing = await loadEventForWrite(userId, id)
  await db
    .update(events)
    .set({ isTrash: true, isDeleted: true, updatedAt: new Date().toISOString() })
    .where(eq(events.id, existing.id))
  return { id: existing.id, trashed: true, success: true }
}

export async function apiListTags(userId: string) {
  const [ideaRows, goalRows] = await Promise.all([
    db
      .select({ tags: ideas.tags })
      .from(ideas)
      .where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, false)))
      .limit(2000),
    db
      .select({ tags: goals.tags })
      .from(goals)
      .where(and(eq(goals.userId, userId), eq(goals.isTrashed, false)))
      .limit(2000),
  ])
  const counts = new Map<string, { tag: string; ideas: number; goals: number; total: number }>()
  const bump = (tag: string, kind: 'ideas' | 'goals') => {
    const key = tag.toLowerCase()
    const existing = counts.get(key) ?? { tag, ideas: 0, goals: 0, total: 0 }
    existing[kind] += 1
    existing.total += 1
    counts.set(key, existing)
  }
  for (const row of ideaRows) for (const tag of parseTags(row.tags)) bump(tag, 'ideas')
  for (const row of goalRows) for (const tag of parseTags(row.tags)) bump(tag, 'goals')
  return [...counts.values()].sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag))
}

export async function apiSearch(userId: string, query: string) {
  const q = query.trim()
  if (!q) return { ideas: [], goals: [], events: [] }
  const pattern = `%${q.replace(/[%_]/g, '')}%`
  const [ideaRows, goalRows, eventRows] = await Promise.all([
    db
      .select()
      .from(ideas)
      .where(
        and(
          eq(ideas.userId, userId),
          eq(ideas.isTrashed, false),
          or(like(ideas.title, pattern), like(ideas.content, pattern)),
        ),
      )
      .limit(SEARCH_LIMIT),
    db
      .select()
      .from(goals)
      .where(
        and(
          eq(goals.userId, userId),
          eq(goals.isTrashed, false),
          or(like(goals.title, pattern), like(goals.description, pattern)),
        ),
      )
      .limit(SEARCH_LIMIT),
    db
      .select()
      .from(events)
      .where(
        and(
          eq(events.creatorId, userId),
          eq(events.isTrash, false),
          or(like(events.title, pattern), like(events.description, pattern)),
        ),
      )
      .limit(SEARCH_LIMIT),
  ])
  return {
    ideas: ideaRows.map((row) => ({ id: row.id, title: row.title, summary: row.summary })),
    goals: goalRows.map((row) => ({ id: row.id, title: row.title, status: row.status })),
    events: eventRows.map((row) => ({ id: row.id, title: row.title, startTime: row.startTime })),
  }
}

export async function apiListAgentSessions(userId: string) {
  const rows = await db
    .select()
    .from(agenticSessions)
    .where(eq(agenticSessions.userId, userId))
    .orderBy(desc(agenticSessions.updatedAt))
    .limit(LIST_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    title: row.sessionTitle ?? '',
    harness: row.harness,
    status: row.status,
    isPinned: Boolean(row.isPinned),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export async function apiCreateAgentSession(userId: string, body: Record<string, unknown>) {
  const title = str(body.title, 120).trim() || 'New session'
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(agenticSessions).values({
    id,
    userId,
    chatHistory: '[]',
    sessionTitle: title,
    harness: str(body.harness, 40) || 'api',
    status: 'active',
    isPinned: false,
    isWorkspace: false,
    createdAt: now,
    updatedAt: now,
  })
  return { id, title, createdAt: now }
}

export async function apiGetAgentSession(userId: string, id: string) {
  const rows = await db
    .select()
    .from(agenticSessions)
    .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Session not found')
  return {
    id: row.id,
    title: row.sessionTitle ?? '',
    harness: row.harness,
    status: row.status,
    isPinned: Boolean(row.isPinned),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiUpdateAgentSession(
  userId: string,
  id: string,
  body: Record<string, unknown>,
) {
  const existing = await apiGetAgentSession(userId, id)
  const patch: Partial<typeof agenticSessions.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  }
  if (body.title !== undefined) patch.sessionTitle = str(body.title, 120).trim() || 'Untitled session'
  if (body.isPinned !== undefined) patch.isPinned = bool(body.isPinned)
  if (body.status !== undefined) patch.status = optionalStr(body.status, 40) ?? existing.status
  await db
    .update(agenticSessions)
    .set(patch)
    .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
  return apiGetAgentSession(userId, id)
}

export async function apiDeleteAgentSession(userId: string, id: string) {
  await apiGetAgentSession(userId, id)
  await db.delete(agenticSessionMessages).where(eq(agenticSessionMessages.sessionId, id))
  await db
    .delete(agenticSessions)
    .where(and(eq(agenticSessions.id, id), eq(agenticSessions.userId, userId)))
  return { id, deleted: true, success: true }
}

export async function apiListAgentMessages(userId: string, sessionId: string) {
  const sessions = await db
    .select({ id: agenticSessions.id })
    .from(agenticSessions)
    .where(and(eq(agenticSessions.id, sessionId), eq(agenticSessions.userId, userId)))
    .limit(1)
  if (sessions.length === 0) throw new ApiError(404, 'Session not found')
  const rows = await db
    .select()
    .from(agenticSessionMessages)
    .where(eq(agenticSessionMessages.sessionId, sessionId))
    .orderBy(agenticSessionMessages.createdAt)
    .limit(500)
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    source: row.source,
    author: row.author,
    createdAt: row.createdAt,
  }))
}

export async function apiPostAgentMessage(
  userId: string,
  sessionId: string,
  body: Record<string, unknown>,
) {
  const content = str(body.content)
  if (!content.trim()) throw new ApiError(400, 'Write a message first')
  try {
    return await appendAgentMessage(userId, sessionId, content, 'api')
  } catch {
    throw new ApiError(404, 'Session not found')
  }
}

async function formScope(userId: string) {
  const wsIds = await myWorkspaceIds(userId)
  return wsIds.length > 0
    ? or(eq(forms.userId, userId), inArray(forms.workspaceId, wsIds))
    : eq(forms.userId, userId)
}

export async function apiListForms(userId: string) {
  const scope = await formScope(userId)
  const rows = await db
    .select()
    .from(forms)
    .where(and(scope, eq(forms.isTrash, false)))
    .orderBy(desc(forms.updatedAt))
    .limit(LIST_LIMIT)
  return rows.map((row) => {
    const fields = parseFields(row.fields, row.schemaJson)
    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      isPublished: Boolean(row.isPublished),
      isClosed: Boolean(row.isClosed),
      status: row.status,
      workspaceId: row.workspaceId,
      fieldCount: fields.length,
      updatedAt: row.updatedAt,
    }
  })
}

const API_FORM_FIELD_TYPES = new Set([
  'text',
  'textarea',
  'long_text',
  'email',
  'number',
  'select',
  'radio',
  'checkbox',
])

type ApiFormField = {
  id: string
  label: string
  type: string
  required: boolean
  options: string[]
}

function normalizeFormFields(raw: unknown): ApiFormField[] {
  const list = Array.isArray(raw) ? raw : []
  const output: ApiFormField[] = []
  for (const entry of list) {
    if (output.length >= 50) break
    if (typeof entry === 'string') {
      const label = entry.trim().slice(0, 200)
      if (label) {
        output.push({ id: crypto.randomUUID(), label, type: 'text', required: false, options: [] })
      }
      continue
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const label = str(record.label ?? record.title, 200).trim()
    if (!label) continue
    const type = API_FORM_FIELD_TYPES.has(String(record.type)) ? String(record.type) : 'text'
    const options = Array.isArray(record.options)
      ? record.options
          .map((option) => String(option).trim().slice(0, 200))
          .filter(Boolean)
          .slice(0, 20)
      : []
    output.push({
      id: optionalStr(record.id, 120) ?? crypto.randomUUID(),
      label,
      type,
      required: bool(record.required),
      options,
    })
  }
  return output
}

async function loadFormForUser(userId: string, id: string) {
  const scope = await formScope(userId)
  const rows = await db
    .select()
    .from(forms)
    .where(and(eq(forms.id, id), scope, eq(forms.isTrash, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Form not found')
  const canEdit =
    row.userId === userId || (row.workspaceId ? await canWriteToWorkspace(userId, row.workspaceId) : false)
  return { row, canEdit }
}

export async function apiGetForm(userId: string, id: string) {
  const { row } = await loadFormForUser(userId, id)
  const fields = parseFields(row.fields, row.schemaJson)
  const [{ total }] = await db
    .select({ total: count() })
    .from(formResponses)
    .where(eq(formResponses.formId, row.id))
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    isPublished: Boolean(row.isPublished),
    isClosed: Boolean(row.isClosed),
    status: row.status,
    workspaceId: row.workspaceId,
    fieldCount: fields.length,
    responseCount: Number(total),
    fields,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiCreateForm(userId: string, body: Record<string, unknown>) {
  const title = str(body.title, 200).trim()
  if (!title) throw new ApiError(400, 'Give the form a title')
  const fields = normalizeFormFields(body.fields)
  if (fields.length === 0) throw new ApiError(400, 'Add at least one question')
  const workspaceId = optionalStr(body.workspaceId, 120)
  if (workspaceId && !(await canWriteToWorkspace(userId, workspaceId))) {
    throw new ApiError(403, 'You do not have access to that workspace')
  }
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(forms).values({
    id,
    userId,
    title,
    description: str(body.description, 2_000),
    fields: JSON.stringify(fields),
    schemaJson: JSON.stringify({ fields }),
    isPublic: false,
    isPublished: false,
    isClosed: false,
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    status: 'draft',
    isTrash: false,
    createdAt: now,
    updatedAt: now,
  })
  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: crypto.randomUUID(),
      workspaceId,
      entityKind: 'form',
      entityId: id,
      userId,
      createdAt: now,
    })
  }
  return apiGetForm(userId, id)
}

export async function apiUpdateForm(userId: string, id: string, body: Record<string, unknown>) {
  const { row, canEdit } = await loadFormForUser(userId, id)
  if (!canEdit) throw new ApiError(403, 'You do not have access to this form')

  const patch: Partial<typeof forms.$inferInsert> = { updatedAt: new Date().toISOString() }

  if (body.title !== undefined) {
    const title = str(body.title, 200).trim()
    if (!title) throw new ApiError(400, 'Give the form a title')
    patch.title = title
  }
  if (body.description !== undefined) patch.description = str(body.description, 2_000)
  if (body.fields !== undefined) {
    const fields = normalizeFormFields(body.fields)
    if (fields.length === 0) throw new ApiError(400, 'Add at least one question')
    patch.fields = JSON.stringify(fields)
    patch.schemaJson = JSON.stringify({ fields })
  }

  const published =
    body.isPublished !== undefined ? bool(body.isPublished) : Boolean(row.isPublished)
  const closed = body.isClosed !== undefined ? bool(body.isClosed) : Boolean(row.isClosed)
  if (body.isPublished !== undefined) {
    patch.isPublished = published
    patch.isPublic = published
  }
  if (body.isClosed !== undefined) patch.isClosed = closed
  if (body.isPublished !== undefined || body.isClosed !== undefined) {
    patch.status = closed ? 'closed' : published ? 'published' : 'draft'
  }

  await db.update(forms).set(patch).where(eq(forms.id, row.id))
  return apiGetForm(userId, row.id)
}

export async function apiDeleteForm(userId: string, id: string) {
  const { row, canEdit } = await loadFormForUser(userId, id)
  if (!canEdit) throw new ApiError(403, 'You do not have access to this form')
  await db
    .update(forms)
    .set({ isTrash: true, updatedAt: new Date().toISOString() })
    .where(eq(forms.id, row.id))
  return { id: row.id, trashed: true, success: true }
}

export async function apiListFormResponses(userId: string, formId: string) {
  await loadFormForUser(userId, formId)
  const rows = await db
    .select()
    .from(formResponses)
    .where(eq(formResponses.formId, formId))
    .orderBy(desc(formResponses.createdAt))
    .limit(1000)
  return rows.map((row) => ({
    id: row.id,
    data: row.dataJson,
    createdAt: row.createdAt,
  }))
}

async function conversationAccess(userId: string, conversationId: string): Promise<boolean> {
  const member = await db
    .select({ id: conversationMembers.id })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1)
  if (member.length > 0) return true
  const owned = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.creatorId, userId)))
    .limit(1)
  return owned.length > 0
}

export async function apiListChats(userId: string) {
  const memberships = await db
    .select({ conversationId: conversationMembers.conversationId })
    .from(conversationMembers)
    .where(eq(conversationMembers.userId, userId))
  const ids = [...new Set(memberships.map((row) => row.conversationId))]
  const scope =
    ids.length > 0
      ? or(eq(conversations.creatorId, userId), inArray(conversations.id, ids))
      : eq(conversations.creatorId, userId)
  const rows = await db
    .select()
    .from(conversations)
    .where(and(scope, eq(conversations.isDeleted, false)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(LIST_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    name: row.title || row.name || 'Chat',
    type: row.type,
    lastMessage: row.lastMessageText ?? '',
    lastMessageAt: row.lastMessageAt,
    participantCount: row.participantCount ?? 1,
    workspaceId: row.workspaceId,
  }))
}

export async function apiListChatMessages(userId: string, conversationId: string) {
  if (!(await conversationAccess(userId, conversationId))) {
    throw new ApiError(404, 'Conversation not found')
  }
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(200)
  return rows.reverse().map((row) => ({
    id: row.id,
    senderId: row.senderId,
    type: row.type,
    content: row.content,
    createdAt: row.createdAt,
    mine: row.senderId === userId,
  }))
}

export async function apiSendChatMessage(
  userId: string,
  conversationId: string,
  body: Record<string, unknown>,
) {
  const content = str(body.content)
  if (!content.trim()) throw new ApiError(400, 'Write a message first')
  const profile = await apiProfile(userId)
  try {
    return await sendChatMessageCore(userId, conversationId, content, profile.name)
  } catch (error) {
    if (error instanceof Error && error.message.includes('access')) {
      throw new ApiError(404, 'Conversation not found')
    }
    throw error
  }
}

export async function apiGetChat(userId: string, conversationId: string) {
  if (!(await conversationAccess(userId, conversationId))) {
    throw new ApiError(404, 'Conversation not found')
  }
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.isDeleted, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Conversation not found')
  return {
    id: row.id,
    name: row.title || row.name || 'Chat',
    type: row.type,
    lastMessage: row.lastMessageText ?? '',
    lastMessageAt: row.lastMessageAt,
    participantCount: row.participantCount ?? 1,
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiCreateChat(userId: string, body: Record<string, unknown>) {
  const name = (str(body.name, 120) || str(body.title, 120)).trim() || 'My notes'
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(conversations).values({
    id,
    creatorId: userId,
    type: 'direct',
    name,
    participantCount: 1,
    createdAt: now,
    updatedAt: now,
  })
  await db.insert(conversationMembers).values({
    id: crypto.randomUUID(),
    conversationId: id,
    userId,
    role: 'owner',
    joinedAt: Date.now(),
  })
  return apiGetChat(userId, id)
}

function normalizeFlowSteps(raw: unknown): { name: string; description: string }[] {
  const list = Array.isArray(raw) ? raw : []
  const output: { name: string; description: string }[] = []
  for (const entry of list.slice(0, 50)) {
    if (typeof entry === 'string') {
      const name = entry.trim().slice(0, 200)
      if (name) output.push({ name, description: '' })
      continue
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const name = str(
      record.name ?? record.title ?? record.type ?? record.tool,
      200,
    ).trim()
    if (!name) continue
    output.push({
      name,
      description: str(record.description ?? record.prompt ?? record.instruction, 20_000),
    })
  }
  return output
}

export async function apiListFlows(userId: string) {
  return listFlowsForUser(userId)
}

export async function apiGetFlow(userId: string, id: string) {
  const flow = await getFlowForUser(userId, id)
  if (!flow) throw new ApiError(404, 'Flow not found')
  return flow
}

export async function apiCreateFlow(userId: string, body: Record<string, unknown>) {
  const name = (str(body.name, 200) || str(body.title, 200)).trim() || 'Untitled flow'
  const kind = (optionalStr(body.kind, 60) ?? optionalStr(body.flowKind, 60) ?? 'automation').trim()
  const steps = normalizeFlowSteps(body.steps)
  const triggers = normalizeFlowSteps(body.triggers)
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  const workflowId = `wf_${crypto.randomUUID()}`
  await db.insert(workflows).values({
    id,
    workflowId,
    name,
    description: str(body.description, 20_000),
    niche: 'general',
    steps: JSON.stringify(steps),
    triggers: JSON.stringify(triggers),
    flowKind: kind || 'automation',
    reviewStatus: 'approved',
    isPublic: false,
    ownerId: userId,
    installCount: 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
  })
  return apiGetFlow(userId, id)
}

export async function apiDeleteFlow(userId: string, id: string) {
  const flow = await getFlowForUser(userId, id)
  if (!flow) throw new ApiError(404, 'Flow not found')
  await db.delete(workflows).where(and(eq(workflows.id, flow.id), eq(workflows.ownerId, userId)))
  return { id: flow.id, deleted: true, success: true }
}

function parseJsonMeta(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    return {}
  }
  return {}
}

function metaString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.trim() ? value : null
}

function totpView(row: typeof totpSecrets.$inferSelect) {
  const meta = parseJsonMeta(row.metadata)
  const digits = Number(meta.digits)
  const period = Number(meta.period)
  return {
    id: row.id,
    account: row.account,
    accountName: metaString(meta, 'accountName') ?? row.account,
    encryptedSecret: row.encryptedSecret,
    issuer: metaString(meta, 'issuer'),
    url: metaString(meta, 'url'),
    dek: metaString(meta, 'dek'),
    algorithm: typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1',
    digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
    period: Number.isFinite(period) && period > 0 ? period : 30,
    metadata: row.metadata,
    createdAt: row.createdAt,
  }
}

export async function apiListTotp(userId: string) {
  const rows = await db
    .select()
    .from(totpSecrets)
    .where(eq(totpSecrets.userId, userId))
    .orderBy(desc(totpSecrets.createdAt))
    .limit(500)
  return rows.map((row) => totpView(row))
}

export async function apiGetTotp(userId: string, id: string) {
  const rows = await db
    .select()
    .from(totpSecrets)
    .where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw new ApiError(404, 'Authenticator not found')
  return totpView(row)
}

function normalizedMetadata(value: unknown): string | null {
  if (typeof value === 'string') return value.slice(0, 20_000)
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return JSON.stringify(value).slice(0, 20_000)
  }
  return null
}

export async function apiCreateTotp(userId: string, body: Record<string, unknown>) {
  const account = (str(body.account, 200) || str(body.accountName, 200)).trim()
  if (!account) throw new ApiError(400, 'Give the authenticator an account name')
  const encryptedSecret = str(body.encryptedSecret, 20_000)
  if (!encryptedSecret) throw new ApiError(400, 'Missing encrypted secret')
  const id = crypto.randomUUID()
  await db.insert(totpSecrets).values({
    id,
    userId,
    account,
    encryptedSecret,
    metadata: normalizedMetadata(body.metadata),
    createdAt: new Date().toISOString(),
  })
  return apiGetTotp(userId, id)
}

export async function apiUpdateTotp(userId: string, id: string, body: Record<string, unknown>) {
  await apiGetTotp(userId, id)
  const patch: Partial<typeof totpSecrets.$inferInsert> = {}
  if (body.account !== undefined || body.accountName !== undefined) {
    const account = (str(body.account, 200) || str(body.accountName, 200)).trim()
    if (!account) throw new ApiError(400, 'Give the authenticator an account name')
    patch.account = account
  }
  if (body.encryptedSecret !== undefined) {
    const encryptedSecret = str(body.encryptedSecret, 20_000)
    if (!encryptedSecret) throw new ApiError(400, 'Missing encrypted secret')
    patch.encryptedSecret = encryptedSecret
  }
  if (body.metadata !== undefined) patch.metadata = normalizedMetadata(body.metadata)
  if (Object.keys(patch).length > 0) {
    await db
      .update(totpSecrets)
      .set(patch)
      .where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId)))
  }
  return apiGetTotp(userId, id)
}

export async function apiDeleteTotp(userId: string, id: string) {
  await apiGetTotp(userId, id)
  await db
    .delete(totpSecrets)
    .where(and(eq(totpSecrets.id, id), eq(totpSecrets.userId, userId)))
  return { id, deleted: true, success: true }
}

export async function apiGetWorkspace(userId: string, id: string) {
  const rows = await db.select().from(workspaces).where(eq(workspaces.id, id)).limit(1)
  const row = rows.at(0)
  const memberIds = await myWorkspaceIds(userId)
  if (!row || !memberIds.includes(id)) throw new ApiError(404, 'Workspace not found')
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    isAgentic: Boolean(row.isAgentic),
    isPublic: Boolean(row.isPublic),
    role: row.creatorId === userId || row.ownerId === userId ? 'owner' : 'member',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function apiUpdateWorkspace(userId: string, id: string, body: Record<string, unknown>) {
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace owners can update this workspace')
  }
  const patch: Partial<typeof workspaces.$inferInsert> = { updatedAt: new Date().toISOString() }
  if (body.name !== undefined) {
    const name = str(body.name, 120).trim()
    if (!name) throw new ApiError(400, 'Give the workspace a name')
    patch.name = name
  }
  if (body.description !== undefined) patch.description = str(body.description, 500)
  await db.update(workspaces).set(patch).where(eq(workspaces.id, id))
  return apiGetWorkspace(userId, id)
}

export async function apiDeleteWorkspace(userId: string, id: string) {
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace owners can delete this workspace')
  }
  await db.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, id))
  await db.delete(workspaceObjects).where(eq(workspaceObjects.workspaceId, id))
  await db.delete(workspaces).where(eq(workspaces.id, id))
  return { id, deleted: true, success: true }
}

export async function apiListWorkspaceCollaborators(userId: string, id: string) {
  if (!(await canWriteToWorkspace(userId, id))) {
    throw new ApiError(404, 'Workspace not found')
  }
  const rows = await db
    .select({
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, id))
  return rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    email: row.email,
    username: row.username ?? null,
    role: row.role,
    isYou: row.userId === userId,
  }))
}

export async function apiAddWorkspaceCollaborator(
  userId: string,
  id: string,
  body: Record<string, unknown>,
) {
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace owners can add members')
  }
  const identifier = (str(body.identifier, 320) || str(body.email, 320) || str(body.username, 320) || str(body.userId, 320)).trim()
  if (!identifier) throw new ApiError(400, 'Enter an email or username')

  const candidates = await db
    .select({ id: user.id, name: user.name, email: user.email, username: user.username })
    .from(user)
    .where(
      or(
        eq(user.id, identifier),
        eq(user.email, identifier),
        eq(user.username, identifier),
        eq(user.username, identifier.toLowerCase()),
      ),
    )
    .limit(1)
  const found = candidates.at(0)
  if (!found) throw new ApiError(404, 'No account matches that email or username')
  if (found.id === userId) throw new ApiError(400, 'You are already in this workspace')

  const existing = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, found.id)))
    .limit(1)
  if (existing.length > 0) throw new ApiError(400, 'That person is already a member')

  await db.insert(workspaceMembers).values({
    id: crypto.randomUUID(),
    workspaceId: id,
    userId: found.id,
    role: 'member',
    createdAt: new Date().toISOString(),
  })
  return {
    userId: found.id,
    name: found.name,
    email: found.email,
    username: found.username ?? null,
    role: 'member',
    isYou: false,
  }
}

export async function apiRemoveWorkspaceCollaborator(
  userId: string,
  id: string,
  targetUserId: string,
) {
  if (!(await canManageWorkspace(userId, id))) {
    throw new ApiError(403, 'Only workspace owners can remove members')
  }
  const rows = await db
    .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(eq(workspaces.id, id))
    .limit(1)
  const workspace = rows.at(0)
  if (!workspace) throw new ApiError(404, 'Workspace not found')
  if (targetUserId === workspace.creatorId || targetUserId === workspace.ownerId) {
    throw new ApiError(400, 'The workspace owner cannot be removed')
  }
  await db
    .delete(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.userId, targetUserId)))
  return { userId: targetUserId, removed: true, success: true }
}

export async function apiCreateWorkspace(userId: string, body: Record<string, unknown>) {
  const name = str(body.name, 120).trim()
  if (!name) throw new ApiError(400, 'Give the workspace a name')
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  await db.insert(workspaces).values({
    id,
    creatorId: userId,
    ownerId: userId,
    name,
    description: str(body.description, 500).trim(),
    isPublic: false,
    isAgentic: bool(body.isAgentic),
    isLocked: false,
    createdAt: now,
    updatedAt: now,
  })
  await db.insert(workspaceMembers).values({
    id: crypto.randomUUID(),
    workspaceId: id,
    userId,
    role: 'owner',
    createdAt: now,
  })
  return { id, name, createdAt: now }
}
