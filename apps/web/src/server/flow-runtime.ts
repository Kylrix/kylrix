import { ulid } from '@kylrix/protocol'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { db } from './db/client'
import {
  conversationMembers,
  conversations,
  events,
  flowRuns,
  forms,
  goals,
  ideas,
  notifications,
  user,
  workflows,
  workspaceMembers,
} from './db/schema'
import { FlowBindingService, resolveFlowBinding } from './flow-bindings'
import type { FlowSurface } from './flow-bindings'
import { FlowInstallService, hashFlowContent } from './flow-installs'
import { canWriteToWorkspace } from './workspaces'
import { isUserLocked } from './account-lock-store'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'

export type FlowTrigger = {
  type: string
  entityKinds?: string[]
  tags?: string[]
  condition?: string
}

export type FlowStep = {
  actionId?: string
  flowId?: string
  params?: Record<string, unknown>
  condition?: string
  continueOnError?: boolean
}

export type FlowManifest = {
  kind: string
  surfaces: FlowSurface[]
  triggers: FlowTrigger[]
  steps: FlowStep[]
}

export type FlowDefinition = {
  id: string
  workflowId: string
  name: string
  version: number
  contentHash: string
  manifest: FlowManifest
}

type ScopeData = Record<string, unknown>

type FlowRunScope = {
  userId: string
  workspaceId: string | null
  surface: FlowSurface
  object: { kind: string; id: string; row?: Record<string, unknown> } | null
  config: Record<string, unknown>
  depth: number
  runId: string
  flowId: string
}

const DEFAULT_SURFACES: FlowSurface[] = ['web', 'mcp', 'api']
const MAX_DEPTH = 3
const MAX_FLOWS = 12

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

function parseJson(value: string | null): unknown {
  if (!value) return null
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}

function coerceSurfaces(value: unknown): FlowSurface[] {
  if (!Array.isArray(value)) return [...DEFAULT_SURFACES]
  const out = value.filter(
    (entry): entry is FlowSurface => entry === 'web' || entry === 'mcp' || entry === 'api',
  )
  return out.length > 0 ? out : [...DEFAULT_SURFACES]
}

function coerceTriggers(value: unknown): FlowTrigger[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .filter((entry) => typeof entry.type === 'string')
    .map((entry) => ({
      type: String(entry.type),
      entityKinds: Array.isArray(entry.entityKinds) ? entry.entityKinds.map(String) : undefined,
      tags: Array.isArray(entry.tags) ? entry.tags.map(String) : undefined,
      condition: typeof entry.condition === 'string' ? entry.condition : undefined,
    }))
}

function coerceSteps(value: unknown): FlowStep[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .filter(
      (entry) => typeof entry.actionId === 'string' || typeof entry.flowId === 'string',
    )
    .map((entry) => ({
      actionId: typeof entry.actionId === 'string' ? entry.actionId : undefined,
      flowId: typeof entry.flowId === 'string' ? entry.flowId : undefined,
      params: entry.params ? asRecord(entry.params) : undefined,
      condition: typeof entry.condition === 'string' ? entry.condition : undefined,
      continueOnError: entry.continueOnError === true,
    }))
}

export function normalizeFlowManifest(raw: unknown, fallbackSteps: unknown): FlowManifest {
  const manifest = asRecord(raw)
  const steps = coerceSteps(manifest.steps)
  return {
    kind: typeof manifest.kind === 'string' ? manifest.kind : 'automation',
    surfaces: coerceSurfaces(manifest.surfaces),
    triggers: coerceTriggers(manifest.triggers),
    steps: steps.length > 0 ? steps : coerceSteps(fallbackSteps),
  }
}

function manifestFromRow(row: typeof workflows.$inferSelect): FlowManifest {
  const metadata = asRecord(parseJson(row.metadata))
  if (metadata.manifest && typeof metadata.manifest === 'object') {
    return normalizeFlowManifest(metadata.manifest, parseJson(row.steps))
  }
  const steps = parseJson(row.steps)
  const triggers = parseJson(row.triggers)
  if (Array.isArray(triggers) && triggers.length > 0) {
    return normalizeFlowManifest({ steps, triggers }, steps)
  }
  const metadataSteps = coerceSteps(metadata.steps)
  if (metadataSteps.length > 0) {
    return normalizeFlowManifest(
      { surfaces: metadata.surfaces, triggers: metadata.triggers, steps: metadata.steps },
      steps,
    )
  }
  return normalizeFlowManifest(null, steps)
}

function toDefinition(row: typeof workflows.$inferSelect): FlowDefinition {
  return {
    id: row.id,
    workflowId: row.workflowId,
    name: row.name,
    version: Number(row.version ?? 1),
    contentHash: hashFlowContent(row),
    manifest: manifestFromRow(row),
  }
}

function getPath(scope: ScopeData, path: string): unknown {
  if (!path) return undefined
  let current: unknown = scope
  for (const key of path.split('.')) {
    if (current == null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

const ALLOWED_ROOTS = new Set([
  'object',
  'actor',
  'workspace',
  'config',
  'event',
  'inbox',
  'flow',
  'steps',
])
const FORBIDDEN =
  /[;{}]|=>|\b(function|class|new|import|require|eval|globalThis|window|document|process|fetch|XMLHttpRequest)\b/

function resolveToken(token: string, scope: ScopeData): unknown {
  if (token === 'true') return true
  if (token === 'false') return false
  if (token === 'null') return null
  if (token === 'undefined') return undefined
  if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token)
  if (
    (token.startsWith('"') && token.endsWith('"')) ||
    (token.startsWith("'") && token.endsWith("'"))
  ) {
    return token.slice(1, -1)
  }
  const root = token.split('.')[0]
  if (!ALLOWED_ROOTS.has(root)) return undefined
  return getPath(scope, token)
}

function stripParens(expr: string): string {
  let out = expr
  while (out.startsWith('(') && out.endsWith(')')) out = out.slice(1, -1).trim()
  return out
}

function splitTopLevel(expr: string, operator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth -= 1
    else if (depth === 0 && expr.startsWith(operator, i)) {
      parts.push(expr.slice(start, i))
      i += operator.length - 1
      start = i + 1
    }
  }
  parts.push(expr.slice(start))
  return parts
}

function evaluateBoolean(expr: string, scope: ScopeData): boolean {
  const orParts = splitTopLevel(expr, '||')
  if (orParts.length > 1) return orParts.some((part) => evaluateBoolean(part, scope))
  const andParts = splitTopLevel(expr, '&&')
  if (andParts.length > 1) return andParts.every((part) => evaluateBoolean(part, scope))
  const trimmed = stripParens(expr.trim())
  if (trimmed.startsWith('!')) return !evaluateBoolean(trimmed.slice(1), scope)
  const match = trimmed.match(/^(.+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/)
  if (!match) return Boolean(resolveToken(trimmed, scope))
  const left = resolveToken(match[1].trim(), scope)
  const right = resolveToken(match[3].trim(), scope)
  const l = left as number
  const r = right as number
  switch (match[2]) {
    case '===':
      return left === right
    case '!==':
      return left !== right
    case '==':
      return left == right
    case '!=':
      return left != right
    case '>=':
      return l >= r
    case '<=':
      return l <= r
    case '>':
      return l > r
    case '<':
      return l < r
    default:
      return false
  }
}

export function evaluateFlowCondition(
  condition: string | null | undefined,
  scope: ScopeData,
): boolean {
  const expr = String(condition ?? '').trim()
  if (!expr) return true
  if (expr.length > 240 || FORBIDDEN.test(expr)) return false
  if (!/^[\sA-Za-z0-9_.$'"<>=!&|()+\-*/%?:,[\]]+$/.test(expr)) return false
  try {
    return Boolean(evaluateBoolean(expr, scope))
  } catch {
    return false
  }
}

export function interpolateFlowParams<T>(value: T, scope: ScopeData): T {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([A-Za-z0-9_.$]+)\s*\}\}/g, (_match, path: string) => {
      const resolved = resolveToken(path, scope)
      if (resolved == null) return ''
      if (typeof resolved === 'object') {
        try {
          return JSON.stringify(resolved)
        } catch {
          return ''
        }
      }
      return String(resolved)
    }) as unknown as T
  }
  if (Array.isArray(value)) {
    return value.map((entry) => interpolateFlowParams(entry, scope)) as unknown as T
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = interpolateFlowParams(entry, scope)
    }
    return out as unknown as T
  }
  return value
}

/** Shared trigger matcher used by the server surfaces. Manual runs bypass it. */
export function matchesFlowTriggers(
  triggers: FlowTrigger[],
  event: { type: string; kind?: string | null; row?: Record<string, unknown> | null },
): boolean {
  const action = event.type.split('.').pop()
  return triggers.some((trigger) => {
    const typeMatch =
      trigger.type === 'manual'
        ? false
        : trigger.type === event.type ||
          (trigger.type.startsWith('object.') && trigger.type.endsWith(`.${action}`)) ||
          (trigger.type === 'object.updated' && event.type.endsWith('.updated')) ||
          (trigger.type === 'object.created' && event.type.endsWith('.created')) ||
          (trigger.type === 'object.deleted' && event.type.endsWith('.deleted'))
    if (!typeMatch) return false
    if (trigger.entityKinds?.length && event.kind && !trigger.entityKinds.includes(event.kind)) {
      return false
    }
    if (trigger.tags?.length) {
      const tags = event.row?.tags
      const list: string[] = Array.isArray(tags)
        ? tags.map(String)
        : typeof tags === 'string'
          ? tags.split(',').map((tag) => tag.trim()).filter(Boolean)
          : []
      if (!trigger.tags.some((tag) => list.includes(tag))) return false
    }
    return true
  })
}

async function loadDefinitions(ids: string[]): Promise<Map<string, FlowDefinition>> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))]
  if (unique.length === 0) return new Map()
  const rows = await db
    .select()
    .from(workflows)
    .where(and(inArray(workflows.id, unique), eq(workflows.isTrash, false)))
  const byWorkflowId = await db
    .select()
    .from(workflows)
    .where(and(inArray(workflows.workflowId, unique), eq(workflows.isTrash, false)))
  const out = new Map<string, FlowDefinition>()
  for (const row of [...rows, ...byWorkflowId]) {
    const definition = toDefinition(row)
    out.set(definition.id, definition)
    out.set(definition.workflowId, definition)
  }
  return out
}

async function loadActiveFlows(
  userId: string,
  surface: FlowSurface,
  target: { workspaceId?: string | null; entityKind?: string | null; entityId?: string | null },
): Promise<Array<{ flow: FlowDefinition; config: Record<string, unknown> }>> {
  const installs = await FlowInstallService.listForInstaller(userId)
  if (installs.length === 0) return []

  const [definitions, bindings] = await Promise.all([
    loadDefinitions(installs.map((row) => String(row.flowId))),
    FlowBindingService.listForUser(userId),
  ])

  const out: Array<{ flow: FlowDefinition; config: Record<string, unknown> }> = []
  const seen = new Set<string>()
  for (const install of installs) {
    const flow = definitions.get(String(install.flowId))
    if (!flow || seen.has(flow.id)) continue
    if (!install.autoUpdate) {
      const pinned = install.pinnedVersion
      const sameVersion = flow.version === pinned
      const sameContent = install.installedHash
        ? install.installedHash === flow.contentHash
        : true
      if (!sameVersion || !sameContent) continue
    }
    const resolved = resolveFlowBinding(bindings, flow.id, target)
    if (!resolved.enabled) continue
    const surfaces =
      resolved.surfaces && resolved.surfaces.length > 0
        ? resolved.surfaces
        : flow.manifest.surfaces.length > 0
          ? flow.manifest.surfaces
          : DEFAULT_SURFACES
    if (!surfaces.includes(surface)) continue
    seen.add(flow.id)
    out.push({ flow, config: resolved.config })
  }
  return out
}

function jsonish(value: unknown): string | null {
  if (value == null) return null
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return null
  }
}

async function findDirectConversation(
  actorId: string,
  recipientId: string,
): Promise<string | null> {
  const memberships = await db
    .select({ conversationId: conversationMembers.conversationId, userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(inArray(conversationMembers.userId, [actorId, recipientId]))
  const byConversation = new Map<string, Set<string>>()
  for (const row of memberships) {
    const set = byConversation.get(row.conversationId) ?? new Set<string>()
    set.add(row.userId)
    byConversation.set(row.conversationId, set)
  }
  const both = [...byConversation.entries()]
    .filter(([, members]) => members.has(actorId) && members.has(recipientId))
    .map(([id]) => id)
  if (both.length === 0) return null
  const rows = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(inArray(conversations.id, both), eq(conversations.type, 'direct')))
    .limit(1)
  return rows.at(0)?.id ?? null
}

async function sendInboxMessage(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<{ conversationId: string; messageId: string }> {
  const recipientId = asString(params.recipientId ?? params.to ?? params.userId).trim()
  const content = asString(params.content ?? params.message).trim()
  if (!recipientId || !content || recipientId === scope.userId) {
    throw new Error('inbox.send: recipientId and content required')
  }
  const recipient = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, recipientId))
    .limit(1)
  if (recipient.length === 0) throw new Error('inbox.send: recipient not found')

  let conversationId = await findDirectConversation(scope.userId, recipientId)
  if (!conversationId) {
    // New conversations require the recipient to share the workspace that
    // triggered this flow; otherwise an installed flow could exfiltrate data
    // to anyone the actor happens to share any unrelated workspace with.
    if (!scope.workspaceId) {
      throw new Error('inbox.send: start a direct conversation before messaging this person')
    }
    const shared = await db
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, scope.workspaceId),
          eq(workspaceMembers.userId, recipientId),
        ),
      )
      .limit(1)
    if (shared.length === 0) {
      throw new Error('inbox.send: recipient is not a member of the triggering workspace')
    }
    conversationId = ulid()
    const now = new Date().toISOString()
    await db.insert(conversations).values({
      id: conversationId,
      creatorId: scope.userId,
      type: 'direct',
      participantCount: 2,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    })
    await db.insert(conversationMembers).values([
      {
        id: ulid(),
        conversationId,
        userId: scope.userId,
        role: 'owner',
        joinedAt: Date.now(),
      },
      {
        id: ulid(),
        conversationId,
        userId: recipientId,
        role: 'member',
        joinedAt: Date.now(),
      },
    ])
  }

  const { sendChatMessageCore } = await import('./chats')
  const message = await sendChatMessageCore(
    scope.userId,
    conversationId,
    content,
    'Flow',
    params.channelId ? String(params.channelId) : null,
  )
  return { conversationId, messageId: message.id }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

function safeLinkUrl(value: unknown, options: { allowRelative?: boolean } = {}): string | null {
  const raw = typeof value === 'string' ? value.trim().slice(0, 500) : ''
  if (!raw) return null
  if (options.allowRelative && raw.startsWith('/') && !raw.startsWith('//')) return raw
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw)
  if (hasScheme && !/^https?:\/\//i.test(raw)) return null
  if (raw.startsWith('//')) return null
  const candidate = hasScheme ? raw : `https://${raw}`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.toString().slice(0, 500)
  } catch {
    return null
  }
}

async function notifySelf(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<{ delivered: boolean }> {
  const title = asString(params.title || 'Kylrix update').slice(0, 180)
  const body = asString(params.body ?? params.message).slice(0, 8_000)
  const type = asString(params.type || 'flow').slice(0, 64)
  await db.insert(notifications).values({
    id: ulid(),
    originatorId: scope.userId,
    targets: JSON.stringify([scope.userId]),
    targetPointer: safeLinkUrl(params.ctaUrl, { allowRelative: true }),
    type,
    metadata: JSON.stringify({ title, body }),
    isRead: false,
    createdAt: new Date().toISOString(),
  })
  if (body) {
    void import('./telegram')
      .then(({ dispatchTelegramNotification }) =>
        dispatchTelegramNotification(
          scope.userId,
          `<b>${escapeHtml(title)}</b>\n${escapeHtml(body)}`,
        ),
      )
      .catch(() => undefined)
  }
  return { delivered: true }
}

async function latestDigest(scope: FlowRunScope): Promise<Record<string, unknown>> {
  const [ideaRows, goalRows] = await Promise.all([
    db
      .select({ id: ideas.id, title: ideas.title, isTrashed: ideas.isTrashed })
      .from(ideas)
      .where(eq(ideas.userId, scope.userId))
      .orderBy(desc(ideas.createdAt))
      .limit(5),
    db
      .select({ id: goals.id, title: goals.title, status: goals.status, isTrashed: goals.isTrashed })
      .from(goals)
      .where(eq(goals.userId, scope.userId))
      .orderBy(desc(goals.createdAt))
      .limit(5),
  ])
  const idea = ideaRows.find((row) => !row.isTrashed) ?? null
  const goal = goalRows.find((row) => !row.isTrashed) ?? null
  const base = (process.env.PUBLIC_APP_URL || 'https://kylrix.tech').replace(/\/+$/, '')
  const lines = [
    idea?.title ? `Latest idea: ${idea.title}` : 'No ideas saved yet.',
    goal?.title ? `Latest goal: ${goal.title}${goal.status ? ` (${goal.status})` : ''}` : 'No goals saved yet.',
  ]
  return {
    title: 'Your latest idea and goal',
    body: lines.join('\n'),
    ctaUrl: idea?.id ? `${base}/idea/${idea.id}` : goal?.id ? `${base}/goal/${goal.id}` : `${base}/app`,
    idea,
    goal,
  }
}

async function createIdeaFromFlow(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<Record<string, unknown>> {
  const now = new Date().toISOString()
  const id = params.id ? String(params.id) : ulid()
  await db.insert(ideas).values({
    id,
    userId: scope.userId,
    title: asString(params.title) || 'Untitled idea',
    content: asString(params.content),
    isWorkspace: Boolean(scope.workspaceId),
    workspaceId: scope.workspaceId,
    category: params.category ? String(params.category) : null,
    tags: jsonish(params.tags),
    format: params.format ? String(params.format) : null,
    metadata: jsonish(params.metadata),
    createdAt: now,
    updatedAt: now,
  })
  return { id }
}

async function updateIdeaFromFlow(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<Record<string, unknown>> {
  const id = asString(params.id || scope.object?.id).trim()
  if (!id) throw new Error('objects.idea.update: id required')
  const set: Partial<typeof ideas.$inferInsert> = { updatedAt: new Date().toISOString() }
  if (typeof params.title === 'string') set.title = params.title
  if (typeof params.content === 'string') set.content = params.content
  if (typeof params.summary === 'string') set.summary = params.summary
  if (typeof params.category === 'string') set.category = params.category
  if (typeof params.format === 'string') set.format = params.format
  if (params.tags !== undefined) set.tags = jsonish(params.tags)
  if (params.metadata !== undefined) set.metadata = jsonish(params.metadata)
  if (typeof params.isPinned === 'boolean') set.isPinned = params.isPinned
  await db.update(ideas).set(set).where(and(eq(ideas.id, id), eq(ideas.userId, scope.userId)))
  return { id }
}

async function createGoalFromFlow(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<Record<string, unknown>> {
  const now = new Date().toISOString()
  const id = params.id ? String(params.id) : ulid()
  await db.insert(goals).values({
    id,
    userId: scope.userId,
    title: asString(params.title) || 'Untitled goal',
    description: asString(params.description),
    status: params.status ? String(params.status) : 'todo',
    priority: params.priority ? String(params.priority) : 'medium',
    dueDate: params.dueDate ? String(params.dueDate) : null,
    isWorkspace: Boolean(scope.workspaceId),
    workspaceId: scope.workspaceId,
    projectId: scope.workspaceId,
    tags: jsonish(params.tags),
    metadata: jsonish(params.metadata),
    createdAt: now,
    updatedAt: now,
  })
  return { id }
}

async function updateGoalFromFlow(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<Record<string, unknown>> {
  const id = asString(params.id || scope.object?.id).trim()
  if (!id) throw new Error('objects.goal.update: id required')
  const set: Partial<typeof goals.$inferInsert> = { updatedAt: new Date().toISOString() }
  if (typeof params.title === 'string') set.title = params.title
  if (typeof params.description === 'string') set.description = params.description
  if (typeof params.status === 'string') set.status = params.status
  if (typeof params.priority === 'string') set.priority = params.priority
  if (typeof params.dueDate === 'string') set.dueDate = params.dueDate
  if (params.tags !== undefined) set.tags = jsonish(params.tags)
  if (params.metadata !== undefined) set.metadata = jsonish(params.metadata)
  await db.update(goals).set(set).where(and(eq(goals.id, id), eq(goals.userId, scope.userId)))
  return { id }
}

async function createFormFromFlow(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<Record<string, unknown>> {
  const now = new Date().toISOString()
  const id = params.id ? String(params.id) : ulid()
  await db.insert(forms).values({
    id,
    userId: scope.userId,
    title: asString(params.title) || 'Untitled form',
    description: asString(params.description),
    fields: jsonish(params.fields),
    schemaJson: jsonish(params.schema ?? params.schemaJson),
    status: params.status ? String(params.status) : 'draft',
    isWorkspace: Boolean(scope.workspaceId),
    workspaceId: scope.workspaceId,
    createdAt: now,
    updatedAt: now,
  })
  return { id }
}

async function createEventFromFlow(
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<Record<string, unknown>> {
  const startTime = asString(params.startTime ?? params.start)
  const endTime = asString(params.endTime ?? params.end ?? startTime)
  if (!startTime || !endTime) {
    throw new Error('objects.event.create: startTime and endTime required')
  }
  const now = new Date().toISOString()
  const id = params.id ? String(params.id) : ulid()
  await db.insert(events).values({
    id,
    creatorId: scope.userId,
    title: asString(params.title) || 'Untitled event',
    description: asString(params.description),
    startTime,
    endTime,
    location: params.location ? String(params.location) : null,
    isAllDay: params.isAllDay === true,
    meetingUrl: safeLinkUrl(params.meetingUrl),
    isWorkspace: Boolean(scope.workspaceId),
    workspaceId: scope.workspaceId,
    createdAt: now,
    updatedAt: now,
  })
  return { id }
}

async function runAction(
  actionId: string,
  params: Record<string, unknown>,
  scope: FlowRunScope,
): Promise<unknown> {
  switch (actionId) {
    case 'inbox.send':
    case 'inbox.notify':
      return sendInboxMessage(params, scope)
    case 'notify.user':
      return notifySelf(params, scope)
    case 'data.latest_digest':
      return latestDigest(scope)
    case 'objects.idea.create':
      return createIdeaFromFlow(params, scope)
    case 'objects.idea.update':
      return updateIdeaFromFlow(params, scope)
    case 'objects.goal.create':
      return createGoalFromFlow(params, scope)
    case 'objects.goal.update':
      return updateGoalFromFlow(params, scope)
    case 'objects.form.create':
      return createFormFromFlow(params, scope)
    case 'objects.event.create':
      return createEventFromFlow(params, scope)
    case 'workspace.notify':
      return notifySelf(params, scope)
    case 'ui.toast':
    case 'ui.notify':
    case 'ui.navigate':
      return { ok: true }
    default:
      throw new Error(`Action not available on ${scope.surface}: ${actionId}`)
  }
}

export const SERVER_FLOW_ACTIONS = new Set([
  'inbox.send',
  'inbox.notify',
  'notify.user',
  'data.latest_digest',
  'objects.idea.create',
  'objects.idea.update',
  'objects.goal.create',
  'objects.goal.update',
  'objects.form.create',
  'objects.event.create',
  'workspace.notify',
  'ui.toast',
  'ui.notify',
  'ui.navigate',
])

type DispatchInput = {
  userId: string
  surface: FlowSurface
  type: string
  kind?: string
  id?: string
  row?: Record<string, unknown> | null
  workspaceId?: string | null
}

async function executeFlow(
  userId: string,
  surface: FlowSurface,
  flow: FlowDefinition,
  input: DispatchInput,
  config: Record<string, unknown>,
  flowsById: Map<string, FlowDefinition>,
  depth: number,
): Promise<void> {
  if (depth > MAX_DEPTH) return
  if (await isUserLocked(userId)) return

  const runId = ulid()
  const started = Date.now()
  const stepResults: unknown[] = []
  const scopeData: ScopeData = {
    object: input.row ?? (input.kind && input.id ? { id: input.id, kind: input.kind } : null),
    actor: null,
    workspace: input.workspaceId ? { id: input.workspaceId } : null,
    config,
    event: null,
    flow: { id: flow.id, name: flow.name },
    inbox: null,
    steps: stepResults,
  }
  const scope: FlowRunScope = {
    userId,
    workspaceId: input.workspaceId ?? null,
    surface,
    object:
      input.kind && input.id
        ? { kind: input.kind, id: input.id, row: input.row ?? undefined }
        : null,
    config,
    depth,
    runId,
    flowId: flow.id,
  }

  let status: 'ok' | 'error' | 'skipped' = 'ok'
  let error: string | null = null

  for (const step of flow.manifest.steps) {
    if (step.condition && !evaluateFlowCondition(step.condition, scopeData)) continue
    try {
      const targetFlowId =
        step.flowId ||
        (step.actionId === 'flow.run' ? asString(asRecord(step.params).flowId) : '')
      if (targetFlowId) {
        const nested = flowsById.get(targetFlowId)
        if (nested) {
          await executeFlow(userId, surface, nested, input, config, flowsById, depth + 1)
        }
        continue
      }
      const actionId = String(step.actionId ?? '')
      if (!actionId) continue
      if (!SERVER_FLOW_ACTIONS.has(actionId)) {
        status = status === 'error' ? status : 'skipped'
        error = `Action not available on ${surface}: ${actionId}`
        continue
      }
      const params = interpolateFlowParams(asRecord(step.params), scopeData)
      const result = await runAction(actionId, params, scope)
      stepResults.push(result)
      if (status === 'skipped') status = 'ok'
    } catch (err) {
      status = 'error'
      error = err instanceof Error ? err.message : String(err)
      if (!step.continueOnError) break
    }
  }

  try {
    await db.insert(flowRuns).values({
      id: runId,
      userId,
      flowId: flow.id,
      trigger: input.type,
      surface,
      status,
      entityKind: input.kind ?? null,
      entityId: input.id ?? null,
      workspaceId: input.workspaceId ?? null,
      input: JSON.stringify({ type: input.type, id: input.id }).slice(0, 4_000),
      output: status === 'ok' ? JSON.stringify({ runId }) : null,
      error,
      durationMs: Date.now() - started,
      createdAt: new Date().toISOString(),
    })
  } catch {
    // run logging is best-effort
  }
}

/** Fire-and-forget flow dispatch; callers never await failures. */
export function emitFlowEvent(
  surface: FlowSurface,
  userId: string,
  kind: string,
  action: 'created' | 'updated' | 'deleted',
  id: string,
  row: Record<string, unknown> | null,
  workspaceId?: string | null,
): void {
  void dispatchServerFlowEvent({
    userId,
    surface,
    type: `${kind}.${action}`,
    kind,
    id,
    row,
    workspaceId: workspaceId ?? null,
  })
}

/** API/MCP/web writes fire installed flows; never breaks the write path. */
export async function dispatchServerFlowEvent(input: DispatchInput): Promise<void> {
  try {
    if (!input.userId) return
    if (await isUserLocked(input.userId)) return
    const plan = await resolveUserPlanContext(input.userId)
    if (!plan.proAccess && !plan.selfHosted) return
    const target = {
      workspaceId: input.workspaceId ?? null,
      entityKind: input.kind ?? null,
      entityId: input.id ?? null,
    }
    const active = (await loadActiveFlows(input.userId, input.surface, target)).slice(0, MAX_FLOWS)
    if (active.length === 0) return

    const flowsById = new Map<string, FlowDefinition>()
    for (const { flow } of active) flowsById.set(flow.id, flow)

    for (const { flow, config } of active) {
      if (!matchesFlowTriggers(flow.manifest.triggers, input)) continue
      void executeFlow(input.userId, input.surface, flow, input, config, flowsById, 0).catch(
        () => null,
      )
    }
  } catch {
    // dispatch never breaks the write path
  }
}

/** Explicit manual run from MCP/API. Enforces install, binding and surface rules. */
export async function runServerFlow(input: {
  userId: string
  surface: FlowSurface
  flowId: string
  trigger?: string
  kind?: string
  id?: string
  row?: Record<string, unknown> | null
  workspaceId?: string | null
}): Promise<{ ran: boolean; reason?: string }> {
  if (!input.userId || !input.flowId) return { ran: false, reason: 'userId and flowId required' }
  if (await isUserLocked(input.userId)) return { ran: false, reason: 'Account is locked' }
  assertProFeature(await resolveUserPlanContext(input.userId), 'Background flows')
  if (
    input.workspaceId &&
    !(await canWriteToWorkspace(input.userId, input.workspaceId))
  ) {
    return { ran: false, reason: 'Workspace not found' }
  }
  const target = {
    workspaceId: input.workspaceId ?? null,
    entityKind: input.kind ?? null,
    entityId: input.id ?? null,
  }
  const active = await loadActiveFlows(input.userId, input.surface, target)
  const match = active.find((entry) => entry.flow.id === input.flowId)
  if (!match) {
    return { ran: false, reason: 'Flow not installed, disabled, or not allowed on this surface' }
  }
  const flowsById = new Map<string, FlowDefinition>()
  for (const entry of active) flowsById.set(entry.flow.id, entry.flow)
  await executeFlow(
    input.userId,
    input.surface,
    match.flow,
    {
      userId: input.userId,
      surface: input.surface,
      type: input.trigger || 'manual',
      kind: input.kind,
      id: input.id,
      row: input.row ?? null,
      workspaceId: input.workspaceId ?? null,
    },
    match.config,
    flowsById,
    0,
  )
  return { ran: true }
}
