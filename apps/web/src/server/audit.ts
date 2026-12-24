import { ulid } from '@kylrix/protocol'
import { db } from './db/client'
import { decryptAtRestValue, encryptAtRestValue } from './at-rest'
import type { BearerAuth } from './pats'

export type AuditSource = 'web' | 'api' | 'mcp' | 'auth' | 'worker' | 'system' | 'public'

export type AuditActorFields = {
  accountUserId: string | null
  actorUserId: string | null
  actorEmail: string | null
  actorType: string
  actorId: string | null
  onBehalfOfUserId: string | null
  workspaceId?: string | null
}

export type AuditEventInput = AuditActorFields & {
  action: string
  resourceType?: string | null
  resourceId?: string | null
  workspaceId?: string | null
  status?: string
  source?: AuditSource | string | null
  method?: string | null
  path?: string | null
  ip?: string | null
  userAgent?: string | null
  metadata?: Record<string, unknown> | null
}

export type AuditLogEntry = {
  id: string
  workspaceId: string | null
  userId: string
  actorEmail: string | null
  actorUserId: string | null
  actorType: string | null
  actorId: string | null
  onBehalfOfUserId: string | null
  action: string
  resourceType: string | null
  resourceId: string | null
  status: string
  source: string | null
  method: string | null
  path: string | null
  ip: string | null
  userAgent: string | null
  metadata: string | null
  createdAt: string
}

export type AuditQueryInput = {
  visibility:
    | { admin: true }
    | { accountUserId: string; workspaceIds: string[] }
  action?: string | null
  actionPrefix?: string | null
  workspaceId?: string | null
  actorUserId?: string | null
  onBehalfOfUserId?: string | null
  resourceType?: string | null
  resourceId?: string | null
  status?: string | null
  source?: string | null
  before?: string | null
  beforeId?: string | null
  limit?: number
}

export type AuditQueryResult = {
  entries: AuditLogEntry[]
  nextCursor: string | null
  nextCursorId: string | null
  hasMore: boolean
}

const AUDIT_COLUMNS = [
  'id',
  'workspace_id',
  'user_id',
  'actor_email',
  'actor_user_id',
  'actor_type',
  'actor_id',
  'on_behalf_of_user_id',
  'action',
  'resource_type',
  'resource_id',
  'status',
  'source',
  'method',
  'path',
  'ip',
  'user_agent',
  'metadata',
  'created_at',
] as const

const AUDIT_TABLE_SQL = `CREATE TABLE IF NOT EXISTS team_audit_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT,
  user_id TEXT NOT NULL,
  actor_email TEXT,
  actor_user_id TEXT,
  actor_type TEXT,
  actor_id TEXT,
  on_behalf_of_user_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  status TEXT DEFAULT 'success',
  source TEXT,
  method TEXT,
  path TEXT,
  ip TEXT,
  user_agent TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
)`

const AUDIT_COLUMN_MIGRATIONS: Record<string, string> = {
  actor_user_id: 'TEXT',
  actor_type: 'TEXT',
  actor_id: 'TEXT',
  on_behalf_of_user_id: 'TEXT',
  source: 'TEXT',
  method: 'TEXT',
  path: 'TEXT',
}

const AUDIT_INDEXES = [
  `CREATE INDEX IF NOT EXISTS idx_team_audit_workspace ON team_audit_logs (workspace_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_user ON team_audit_logs (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_action ON team_audit_logs (action, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_user_cursor ON team_audit_logs (user_id, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_workspace_cursor ON team_audit_logs (workspace_id, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_actor_cursor ON team_audit_logs (actor_user_id, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_on_behalf_cursor ON team_audit_logs (on_behalf_of_user_id, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_user_action_cursor ON team_audit_logs (user_id, action, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_workspace_action_cursor ON team_audit_logs (workspace_id, action, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_actor_action_cursor ON team_audit_logs (actor_user_id, action, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_source_cursor ON team_audit_logs (source, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_team_audit_resource_cursor ON team_audit_logs (resource_type, resource_id, created_at DESC)`,
]

let auditSchemaPromise: Promise<void> | null = null
let auditSchemaReady = false

async function migrateAuditSchema(): Promise<void> {
  await db.$client.execute(AUDIT_TABLE_SQL)
  const info = await db.$client.execute(`PRAGMA table_info(team_audit_logs)`)
  const existing = new Set(
    (info.rows as unknown as Array<Record<string, unknown>>).map((row) => String(row.name ?? '')),
  )
  for (const [column, type] of Object.entries(AUDIT_COLUMN_MIGRATIONS)) {
    if (!existing.has(column)) {
      await db.$client.execute(`ALTER TABLE team_audit_logs ADD COLUMN ${column} ${type}`)
    }
  }
  for (const statement of AUDIT_INDEXES) {
    await db.$client.execute(statement)
  }
}

export function ensureAuditSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!auditSchemaPromise) {
    auditSchemaPromise = migrateAuditSchema()
      .then(() => {
        auditSchemaReady = true
      })
      .catch(() => {
        auditSchemaPromise = null
      })
  }
  return auditSchemaPromise
}

function newAuditId(): string {
  return ulid()
}

async function writeAuditRow(input: AuditEventInput): Promise<void> {
  const accountUserId =
    (input.accountUserId || input.actorUserId || input.onBehalfOfUserId || '').trim() ||
    'anonymous'
  const createdAt = new Date().toISOString()
  let metadata: string | null = null
  if (input.metadata) {
    try {
      metadata = JSON.stringify(input.metadata)
      if (metadata && metadata.length > 4096) metadata = metadata.slice(0, 4096)
    } catch {
      metadata = null
    }
  }
  const encryptedMetadata = metadata ? encryptAtRestValue(metadata) : null
  await db.$client.execute({
    sql: `INSERT INTO team_audit_logs (${AUDIT_COLUMNS.join(', ')}) VALUES (${AUDIT_COLUMNS.map(() => '?').join(', ')})`,
    args: [
      newAuditId(),
      input.workspaceId ? String(input.workspaceId).slice(0, 100) : null,
      accountUserId.slice(0, 128),
      input.actorEmail ? encryptAtRestValue(String(input.actorEmail).slice(0, 320)) : null,
      input.actorUserId ? String(input.actorUserId).slice(0, 128) : null,
      (input.actorType || 'unknown').slice(0, 32),
      input.actorId ? String(input.actorId).slice(0, 128) : null,
      input.onBehalfOfUserId ? String(input.onBehalfOfUserId).slice(0, 128) : null,
      (input.action || 'unknown').slice(0, 160),
      input.resourceType ? String(input.resourceType).slice(0, 80) : null,
      input.resourceId ? String(input.resourceId).slice(0, 256) : null,
      (input.status || 'success').slice(0, 32),
      input.source ? String(input.source).slice(0, 32) : null,
      input.method ? String(input.method).slice(0, 16) : null,
      input.path ? encryptAtRestValue(String(input.path).slice(0, 512)) : null,
      input.ip ? encryptAtRestValue(String(input.ip).slice(0, 64)) : null,
      input.userAgent ? encryptAtRestValue(String(input.userAgent).slice(0, 512)) : null,
      encryptedMetadata,
      createdAt,
    ],
  })
}

export function isReadOnlyAuditAction(action: string): boolean {
  const normalized = String(action || '').trim().toLowerCase()
  if (!normalized) return false
  const last = normalized.split(/[.:/]/).filter(Boolean).pop() ?? normalized
  if (
    last === 'list' ||
    last === 'read' ||
    last === 'status' ||
    last === 'initialize' ||
    last === 'ping' ||
    last === 'whoami' ||
    last === 'search'
  ) {
    return true
  }
  return /^(list|get|read|fetch|count|search|check|resolve|inspect|preview|find|load)/.test(last)
}

export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  if (typeof window !== 'undefined') return
  if ((input.status || 'success') === 'success' && isReadOnlyAuditAction(input.action)) return
  try {
    if (auditSchemaReady) {
      await writeAuditRow(input)
      return
    }
    try {
      // Avoid the schema-migration round trips on cold isolates once the table exists.
      await writeAuditRow(input)
      auditSchemaReady = true
      return
    } catch {
      await ensureAuditSchema()
      await writeAuditRow(input)
    }
  } catch (error) {
    // Audit writes must never break product actions.
    console.error('[audit] failed to record event', {
      action: input.action || 'unknown',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

export function auditActorFromBearer(auth: BearerAuth | null | undefined): AuditActorFields {
  if (!auth) {
    return {
      accountUserId: null,
      actorUserId: null,
      actorEmail: null,
      actorType: 'public',
      actorId: null,
      onBehalfOfUserId: null,
    }
  }
  const category = auth.category ?? null
  let actorType: string = auth.kind === 'oauth' ? 'oauth' : 'pat'
  if (category === 'agent_provisioning_key' || category === 'agentic_pat' || category === 'agent_enclave_token') {
    actorType = 'agent'
  } else if (category === 'collaborator_token') {
    actorType = 'collaborator'
  } else if (category === 'punch_token') {
    actorType = 'punch'
  } else if (category === 'workspace_pat') {
    actorType = 'workspace_key'
  }
  return {
    accountUserId: auth.userId,
    actorUserId: auth.userId,
    actorEmail: null,
    actorType,
    actorId: auth.agentId || auth.tokenId || null,
    onBehalfOfUserId: auth.userId,
    workspaceId: auth.workspaceId ?? null,
  }
}

export type AuditRequestMeta = {
  ip: string | null
  userAgent: string | null
  method: string | null
  path: string | null
}

function headerValue(headers: Headers, names: string[]): string | null {
  for (const name of names) {
    const value = headers.get(name)
    if (value) return value
  }
  return null
}

export function auditRequestMetaFromHeaders(
  headers: Headers | null | undefined,
  method?: string | null,
  path?: string | null,
): AuditRequestMeta {
  if (!headers) {
    return { ip: null, userAgent: null, method: method ?? null, path: path ?? null }
  }
  const forwarded = headerValue(headers, ['x-forwarded-for'])
  const forwardedLast = forwarded
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .pop()
  const rawIp =
    headerValue(headers, ['cf-connecting-ip', 'x-real-ip', 'true-client-ip']) ||
    forwardedLast ||
    null
  return {
    ip: rawIp ? rawIp.slice(0, 64) : null,
    userAgent: headerValue(headers, ['user-agent'])?.slice(0, 512) ?? null,
    method: method ?? null,
    path: path ?? null,
  }
}

export function auditRequestMetaFromRequest(request: Request | null | undefined): AuditRequestMeta {
  if (!request) return { ip: null, userAgent: null, method: null, path: null }
  let path: string | null = null
  try {
    path = new URL(request.url).pathname
  } catch {
    path = null
  }
  return auditRequestMetaFromHeaders(request.headers, request.method, path)
}

export function extractWorkspaceId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  for (const key of ['workspaceId', 'projectId', 'workspace_id', 'project_id']) {
    const candidate = record[key]
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim().slice(0, 100)
  }
  return null
}

const RESOURCE_ID_KEYS = [
  'id',
  'resourceId',
  'resource_id',
  'ideaId',
  'goalId',
  'eventId',
  'formId',
  'flowId',
  'vaultId',
  'totpId',
  'workspaceId',
  'projectId',
  'sessionId',
  'agentSessionId',
  'couponId',
  'tokenId',
  'keyId',
  'idOrUrl',
  'targetId',
  'entityId',
  'objectId',
  'shareId',
]

export function extractResourceId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  for (const key of RESOURCE_ID_KEYS) {
    const candidate = record[key]
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate)
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 200)
    }
  }
  return null
}

export async function auditWorkspaceIdsForUser(userId: string): Promise<string[]> {
  if (!userId) return []
  try {
    await ensureAuditSchema()
    const result = await db.$client.execute({
      sql: `SELECT workspace_id AS id FROM workspace_members WHERE user_id = ?
        UNION
        SELECT id FROM workspaces WHERE creator_id = ? OR owner_id = ?`,
      args: [userId, userId, userId],
    })
    return (result.rows as unknown as Array<Record<string, unknown>>)
      .map((row) => String(row.id ?? row.workspace_id ?? ''))
      .filter(Boolean)
  } catch {
    return []
  }
}

function decryptAuditField(value: unknown): string | null {
  if (value == null) return null
  const raw = String(value)
  if (!raw) return null
  return decryptAtRestValue(raw)
}

function mapAuditRow(row: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(row.id || ''),
    workspaceId: row.workspace_id ? String(row.workspace_id) : null,
    userId: String(row.user_id || ''),
    actorEmail: decryptAuditField(row.actor_email),
    actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
    actorType: row.actor_type ? String(row.actor_type) : null,
    actorId: row.actor_id ? String(row.actor_id) : null,
    onBehalfOfUserId: row.on_behalf_of_user_id ? String(row.on_behalf_of_user_id) : null,
    action: String(row.action || ''),
    resourceType: row.resource_type ? String(row.resource_type) : null,
    resourceId: row.resource_id ? String(row.resource_id) : null,
    status: String(row.status || 'success'),
    source: row.source ? String(row.source) : null,
    method: row.method ? String(row.method) : null,
    path: decryptAuditField(row.path),
    ip: decryptAuditField(row.ip),
    userAgent: decryptAuditField(row.user_agent),
    metadata: decryptAuditField(row.metadata),
    createdAt: String(row.created_at || ''),
  }
}

export async function queryAuditLogs(input: AuditQueryInput): Promise<AuditQueryResult> {
  await ensureAuditSchema()
  const limit = Math.min(Math.max(Number(input.limit || 50), 1), 200)
  const conditions: string[] = []
  const args: Array<string | number | null> = []

  if (!('admin' in input.visibility)) {
    const { accountUserId, workspaceIds } = input.visibility
    const parts = ['user_id = ?', 'on_behalf_of_user_id = ?', 'actor_user_id = ?']
    args.push(accountUserId, accountUserId, accountUserId)
    if (workspaceIds.length > 0) {
      parts.push(`workspace_id IN (${workspaceIds.map(() => '?').join(', ')})`)
      args.push(...workspaceIds)
    }
    conditions.push(`(${parts.join(' OR ')})`)
  }

  if (input.action) {
    conditions.push('action = ?')
    args.push(input.action)
  }
  if (input.actionPrefix) {
    conditions.push('action LIKE ?')
    args.push(`${input.actionPrefix.replace(/[%_]/g, '')}%`)
  }
  if (input.workspaceId) {
    conditions.push('workspace_id = ?')
    args.push(input.workspaceId)
  }
  if (input.actorUserId) {
    conditions.push('actor_user_id = ?')
    args.push(input.actorUserId)
  }
  if (input.onBehalfOfUserId) {
    conditions.push('on_behalf_of_user_id = ?')
    args.push(input.onBehalfOfUserId)
  }
  if (input.resourceType) {
    conditions.push('resource_type = ?')
    args.push(input.resourceType)
  }
  if (input.resourceId) {
    conditions.push('resource_id = ?')
    args.push(input.resourceId)
  }
  if (input.status) {
    conditions.push('status = ?')
    args.push(input.status)
  }
  if (input.source) {
    conditions.push('source = ?')
    args.push(input.source)
  }
  if (input.before && input.beforeId) {
    conditions.push('(created_at < ? OR (created_at = ? AND id < ?))')
    args.push(input.before, input.before, input.beforeId)
  } else if (input.before) {
    conditions.push('created_at < ?')
    args.push(input.before)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const result = await db.$client.execute({
    sql: `SELECT ${AUDIT_COLUMNS.join(', ')} FROM team_audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
    args: [...args, limit + 1],
  })
  const rows = result.rows as unknown as Array<Record<string, unknown>>
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  const entries = page.map(mapAuditRow)
  const last = entries.length > 0 ? entries[entries.length - 1] : undefined
  return {
    entries,
    nextCursor: hasMore && last ? last.createdAt : null,
    nextCursorId: hasMore && last ? last.id : null,
    hasMore,
  }
}

export function serverFnActionAndResource(
  meta: { name?: string | null; filename?: string | null; id?: string | null } | null | undefined,
  _method?: string | null,
): { action: string; resourceType: string } {
  const filename = String(meta?.filename || '')
  const base = filename.split(/[\\/]/).pop() || ''
  const moduleName = base.replace(/\.(?:[cm]?[tj]sx?)$/i, '') || 'server'
  const name = String(meta?.name || meta?.id || 'action')
  const action = `${moduleName}.${name}`
  return { action, resourceType: moduleName }
}
