import { eq } from 'drizzle-orm'
import { queryAuditLogs, recordAuditEvent } from './audit'
import type { AuditQueryResult } from './audit'
import { db, schema } from './db/client'
import type { PatCategory } from './pats'

export type AdminAuditActor = {
  userId: string
  kind?: 'pat' | 'oauth' | null
  category?: PatCategory | null
  workspaceId?: string | null
  grant?: unknown
}

export type AdminAuditInput = {
  action?: string | null
  actionPrefix?: string | null
  workspaceId?: string | null
  actorUserId?: string | null
  onBehalfOfUserId?: string | null
  resourceType?: string | null
  resourceId?: string | null
  status?: string | null
  source?: string | null
  limit?: number
  before?: string | null
  beforeId?: string | null
}

type AdminUser = {
  id: string
  email: string
  emailVerified: boolean
}

function optionalText(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

export function isEmailInAdminList(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase()
  if (!normalized) return false
  const adminList = String(process.env.ADMINS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry && !entry.startsWith('id:'))
  return adminList.includes(normalized)
}

export function isUserIdInAdminList(userId?: string | null): boolean {
  const normalized = String(userId || '').trim()
  if (!normalized) return false
  const entries = String(process.env.ADMINS || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  for (const entry of entries) {
    if (entry.startsWith('id:') && entry.slice(3) === normalized) return true
  }
  return String(process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .includes(normalized)
}

/**
 * Admin identity must be a provisioned user id, or an allowlisted email whose
 * ownership was actually verified. An unverified signup that merely claims an
 * allowlisted address must never gain admin access.
 */
export function isAdminAccount(input: {
  userId?: string | null
  email?: string | null
  emailVerified?: boolean | null
}): boolean {
  if (isUserIdInAdminList(input.userId)) return true
  return Boolean(input.emailVerified) && isEmailInAdminList(input.email)
}

export function validateAdminAuditInput(input: unknown): AdminAuditInput {
  const record =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    action: optionalText(record.action),
    actionPrefix: optionalText(record.actionPrefix, 120),
    workspaceId: optionalText(record.workspaceId, 100),
    actorUserId: optionalText(record.actorUserId, 120),
    onBehalfOfUserId: optionalText(record.onBehalfOfUserId, 120),
    resourceType: optionalText(record.resourceType, 80),
    resourceId: optionalText(record.resourceId, 200),
    status: optionalText(record.status, 32),
    source: optionalText(record.source, 32),
    limit: Number(record.limit) || 50,
    before: optionalText(record.before, 64),
    beforeId: optionalText(record.beforeId, 128),
  }
}

async function loadAdminUser(userId: string): Promise<AdminUser | null> {
  const id = String(userId || '').trim()
  if (!id) return null
  const rows = await db
    .select({
      id: schema.user.id,
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
    })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1)
  const row = rows.at(0)
  return row
    ? { id: row.id, email: row.email || '', emailVerified: Boolean(row.emailVerified) }
    : null
}

function adminHttpError(message: string, status: number, code: string): Error {
  const error = new Error(message) as Error & { status: number; code: string }
  error.status = status
  error.code = code
  return error
}

const adminAuditBuckets = new Map<string, { count: number; resetAt: number }>()

function enforceAdminAuditRateLimit(adminId: string): void {
  const key = `${adminId}:admin-audit`
  const now = Date.now()
  const existing = adminAuditBuckets.get(key)
  if (!existing || existing.resetAt <= now) {
    adminAuditBuckets.set(key, { count: 1, resetAt: now + 60_000 })
    if (adminAuditBuckets.size > 500) {
      for (const [entryKey, entry] of adminAuditBuckets) {
        if (entry.resetAt <= now) adminAuditBuckets.delete(entryKey)
      }
    }
    return
  }
  if (existing.count >= 120) {
    throw adminHttpError('Too many admin audit requests. Please wait a moment.', 429, 'rate_limited')
  }
  existing.count += 1
}

export async function requireAdminUser(userId: string, source: string): Promise<AdminUser> {
  const user = await loadAdminUser(userId)
  if (!user) {
    throw adminHttpError('Unauthorized', 401, 'unauthorized')
  }
  if (
    !isAdminAccount({
      userId: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
    })
  ) {
    await recordAuditEvent({
      accountUserId: user.id,
      actorUserId: user.id,
      actorEmail: user.email,
      actorType: 'user',
      actorId: user.id,
      onBehalfOfUserId: user.id,
      workspaceId: null,
      action: 'admin.access.denied',
      resourceType: 'admin',
      resourceId: 'audit',
      status: 'denied',
      source,
      metadata: {
        reason: isEmailInAdminList(user.email)
          ? 'admin_email_not_verified'
          : 'email_not_in_admins_allowlist',
      },
    })
    throw adminHttpError('Forbidden: admin privileges required', 403, 'forbidden')
  }
  return user
}

export async function assertPersonalAdminActor(
  actor: AdminAuditActor,
  source: string,
): Promise<void> {
  const isPersonalPat = actor.kind === 'pat' && (!actor.category || actor.category === 'user_pat')
  const isPersonalOAuth = actor.kind === 'oauth'
  if ((isPersonalPat || isPersonalOAuth) && !actor.workspaceId && !actor.grant) return
  await recordAuditEvent({
    accountUserId: actor.userId,
    actorUserId: actor.userId,
    actorEmail: null,
    actorType: 'user',
    actorId: actor.userId,
    onBehalfOfUserId: actor.userId,
    workspaceId: null,
    action: 'admin.access.denied',
    resourceType: 'admin',
    resourceId: 'audit',
    status: 'denied',
    source,
    metadata: {
      reason: 'admin_audit_requires_personal_credentials',
      kind: actor.kind ?? null,
      category: actor.category ?? null,
      workspaceScoped: Boolean(actor.workspaceId),
      delegated: Boolean(actor.grant),
    },
  })
  throw adminHttpError(
    'Forbidden: admin audit requires your personal account credentials',
    403,
    'forbidden',
  )
}

export async function listAdminAuditLogsForUser(
  actor: AdminAuditActor,
  input: unknown,
  options: { source?: string } = {},
): Promise<AuditQueryResult> {
  const source = options.source || 'api'
  await assertPersonalAdminActor(actor, source)
  const admin = await requireAdminUser(actor.userId, source)
  enforceAdminAuditRateLimit(admin.id)
  const data = validateAdminAuditInput(input)
  try {
    return await queryAuditLogs({
      visibility: { admin: true },
      action: data.action,
      actionPrefix: data.actionPrefix,
      workspaceId: data.workspaceId,
      actorUserId: data.actorUserId,
      onBehalfOfUserId: data.onBehalfOfUserId,
      resourceType: data.resourceType,
      resourceId: data.resourceId,
      status: data.status,
      source: data.source,
      before: data.before,
      beforeId: data.beforeId,
      limit: data.limit,
    })
  } catch {
    return { entries: [], nextCursor: null, nextCursorId: null, hasMore: false }
  }
}
