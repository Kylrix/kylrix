import { ulid } from '@kylrix/protocol'
import { and, desc, eq, gt, isNull, lt, ne, or } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { db } from './db/client'
import { ensureHarnessSchema } from './db/migrate-harnesses'
import {
  agentDriverClaims,
  agentInstructors,
  agenticSessions,
  agents,
  harnesses,
} from './db/schema'
import type { JsonObject } from '../lib/json-value'
import {
  harnessIdentityId,
  isHarnessClaimMode,
  isHarnessClaimTargetType,
  isHarnessPrincipalKind,
  isHarnessTargetType,
  normalizeHarnessField,
  normalizeHarnessRequestIdentity,
} from '../lib/harnesses'
import type {
  AgentInstructorRecord,
  HarnessClaimMode,
  HarnessClaimTargetType,
  HarnessDriverClaim,
  HarnessOverview,
  HarnessPrincipalKind,
  HarnessRecord,
  HarnessRequestIdentity,
  HarnessTargetType,
} from '../lib/harnesses'
import { scheduleBackgroundTask } from './realtime'

export class HarnessError extends Error {
  status: number
  code: string
  constructor(status: number, message: string, code = 'harness_error') {
    super(message)
    this.status = status
    this.code = code
  }
}

type HarnessRow = typeof harnesses.$inferSelect
type ClaimRow = typeof agentDriverClaims.$inferSelect
type InstructorRow = typeof agentInstructors.$inferSelect

const HARNESS_ONLINE_WINDOW_MS = 10 * 60 * 1000
const HARNESS_TOUCH_TTL_MS = 10 * 60 * 1000
const DEFAULT_LEASE_SECONDS = 300
const MIN_LEASE_SECONDS = 30
const MAX_LEASE_SECONDS = 3600

type HarnessTouchCache = Map<string, number>
const globalForHarnessTouch = globalThis as unknown as {
  __kylrixHarnessTouchCache?: HarnessTouchCache
}

function touchCache(): HarnessTouchCache {
  if (!globalForHarnessTouch.__kylrixHarnessTouchCache) {
    globalForHarnessTouch.__kylrixHarnessTouchCache = new Map()
  }
  return globalForHarnessTouch.__kylrixHarnessTouchCache
}

function nowIso(): string {
  return new Date().toISOString()
}

function parseJson(raw: unknown): JsonObject | null {
  if (!raw) return null
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...(raw as JsonObject) }
  if (typeof raw !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : null
  } catch {
    return null
  }
}

function mergeMetadata(existing: unknown, patch: unknown): string | null {
  const base = parseJson(existing) ?? {}
  const next = parseJson(patch)
  if (!next) return Object.keys(base).length > 0 ? JSON.stringify(base) : null
  return JSON.stringify({ ...base, ...next })
}

function harnessStatus(row: Pick<HarnessRow, 'status' | 'lastSeenAt'>): string {
  if (row.status === 'disabled') return 'disabled'
  const seen = Date.parse(row.lastSeenAt)
  if (Number.isFinite(seen) && Date.now() - seen > HARNESS_ONLINE_WINDOW_MS) return 'offline'
  return row.status || 'online'
}

function toHarnessRecord(row: HarnessRow): HarnessRecord {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    version: row.version,
    instanceId: row.instanceId,
    machineId: row.machineId,
    machineLabel: row.machineLabel,
    platform: row.platform,
    status: harnessStatus(row),
    metadata: parseJson(row.metadata),
    firstSeenAt: row.firstSeenAt,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toInstructorRecord(row: InstructorRow): AgentInstructorRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    targetType: row.targetType as HarnessTargetType,
    targetId: row.targetId,
    principalKind: row.principalKind as HarnessPrincipalKind,
    principalId: row.principalId,
    label: row.label,
    permission: row.permission,
    status: row.status,
    grantedBy: row.grantedBy,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toClaimRecord(
  row: ClaimRow,
  harness?: Pick<HarnessRow, 'name' | 'version' | 'machineId' | 'machineLabel'> | null,
): HarnessDriverClaim {
  return {
    id: row.id,
    userId: row.userId,
    harnessId: row.harnessId,
    harnessName: harness?.name ?? null,
    harnessVersion: harness?.version ?? null,
    machineId: harness?.machineId ?? null,
    machineLabel: harness?.machineLabel ?? null,
    targetType: row.targetType as HarnessClaimTargetType,
    targetId: row.targetId,
    mode: row.mode as HarnessClaimMode,
    status: row.status as HarnessDriverClaim['status'],
    leaseExpiresAt: row.leaseExpiresAt,
    lastHeartbeatAt: row.lastHeartbeatAt,
    releasedAt: row.releasedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function normalizeHarnessInput(
  userId: string,
  input: Record<string, unknown>,
): HarnessRequestIdentity {
  const identity = normalizeHarnessRequestIdentity(userId, {
    name: input.name ?? input.harness ?? input.harnessName,
    version: input.version ?? input.harnessVersion,
    instanceId: input.instanceId ?? input.instance_id ?? input.instance,
    machineId: input.machineId ?? input.machine_id ?? input.machine,
    machineLabel: input.machineLabel ?? input.machine_label ?? input.machineName,
    platform: input.platform ?? input.os ?? input.machinePlatform,
  })
  if (!identity) {
    throw new HarnessError(
      400,
      'Harness name is required (e.g. qoder, claude-code, cursor)',
      'harness_name_required',
    )
  }
  return identity
}

export async function touchHarness(
  userId: string,
  identity: HarnessRequestIdentity,
  metadata?: JsonObject | null,
): Promise<HarnessRecord> {
  await ensureHarnessSchema()
  const now = nowIso()
  const patch: Partial<typeof harnesses.$inferInsert> = {
    lastSeenAt: now,
    status: 'online',
    updatedAt: now,
  }
  if (identity.version) patch.version = identity.version
  if (identity.machineLabel) patch.machineLabel = identity.machineLabel
  if (identity.platform) patch.platform = identity.platform
  if (metadata) {
    const existing = await db
      .select({ metadata: harnesses.metadata })
      .from(harnesses)
      .where(eq(harnesses.id, identity.id))
      .limit(1)
    patch.metadata = mergeMetadata(existing[0]?.metadata, metadata)
  }
  await db
    .insert(harnesses)
    .values({
      id: identity.id,
      userId,
      name: identity.name,
      version: identity.version,
      instanceId: identity.instanceId,
      machineId: identity.machineId,
      machineLabel: identity.machineLabel,
      platform: identity.platform,
      status: 'online',
      metadata: metadata ? JSON.stringify(metadata) : null,
      firstSeenAt: now,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({ target: harnesses.id, set: patch })
  const rows = await db.select().from(harnesses).where(eq(harnesses.id, identity.id)).limit(1)
  if (!rows[0]) throw new HarnessError(500, 'Could not register harness')
  return toHarnessRecord(rows[0])
}

export function scheduleHarnessTouch(
  userId: string,
  identity: HarnessRequestIdentity | null | undefined,
): void {
  if (!userId || !identity) return
  const key = `${userId}|${identity.id}|${identity.version}|${identity.machineLabel}|${identity.platform}`
  const cache = touchCache()
  const seen = cache.get(key)
  const now = Date.now()
  if (seen && now - seen < HARNESS_TOUCH_TTL_MS) return
  cache.set(key, now)
  if (cache.size > 2000) {
    for (const [entryKey, timestamp] of cache) {
      if (now - timestamp > HARNESS_TOUCH_TTL_MS) cache.delete(entryKey)
    }
  }
  scheduleBackgroundTask(
    touchHarness(userId, identity).catch(() => {
      cache.delete(key)
    }),
  )
}

export async function registerHarness(
  userId: string,
  input: Record<string, unknown>,
): Promise<HarnessRecord> {
  const identity = normalizeHarnessInput(userId, input)
  const metadata =
    input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
      ? (input.metadata as JsonObject)
      : null
  return touchHarness(userId, identity, metadata)
}

export async function listHarnesses(
  userId: string,
  options: { limit?: number } = {},
): Promise<HarnessRecord[]> {
  await ensureHarnessSchema()
  const limit = Math.min(Math.max(1, Math.floor(options.limit ?? 100)), 200)
  const rows = await db
    .select()
    .from(harnesses)
    .where(eq(harnesses.userId, userId))
    .orderBy(desc(harnesses.lastSeenAt))
    .limit(limit)
  return rows.map(toHarnessRecord)
}

export async function getHarness(userId: string, harnessId: string): Promise<HarnessRecord | null> {
  await ensureHarnessSchema()
  const record = await loadHarness(harnessId)
  if (!record || record.userId !== userId) return null
  return toHarnessRecord(record)
}

async function loadHarness(harnessId: string): Promise<HarnessRow | null> {
  if (!harnessId) return null
  const rows = await db.select().from(harnesses).where(eq(harnesses.id, harnessId)).limit(1)
  return rows[0] ?? null
}

export async function expireClaims(userId: string): Promise<void> {
  const now = nowIso()
  await db
    .update(agentDriverClaims)
    .set({ status: 'expired', updatedAt: now })
    .where(
      and(
        eq(agentDriverClaims.userId, userId),
        eq(agentDriverClaims.status, 'active'),
        lt(agentDriverClaims.leaseExpiresAt, now),
      ),
    )
}

export async function listDriverClaims(
  userId: string,
  options: {
    targetType?: HarnessClaimTargetType | null
    targetId?: string | null
    harnessId?: string | null
    agentId?: string | null
    sessionId?: string | null
    includeInactive?: boolean
  } = {},
): Promise<HarnessDriverClaim[]> {
  await ensureHarnessSchema()
  await expireClaims(userId)
  const filters = [eq(agentDriverClaims.userId, userId)]
  const targetType = options.targetType
  const targetId = options.targetId?.trim()
  if (targetType && targetId) {
    if (!isHarnessClaimTargetType(targetType)) {
      throw new HarnessError(400, 'targetType must be agent or session', 'invalid_target_type')
    }
    filters.push(eq(agentDriverClaims.targetType, targetType))
    filters.push(eq(agentDriverClaims.targetId, targetId))
  } else if (options.agentId) {
    filters.push(eq(agentDriverClaims.targetType, 'agent'))
    filters.push(eq(agentDriverClaims.targetId, options.agentId))
  } else if (options.sessionId) {
    filters.push(eq(agentDriverClaims.targetType, 'session'))
    filters.push(eq(agentDriverClaims.targetId, options.sessionId))
  }
  if (options.harnessId) filters.push(eq(agentDriverClaims.harnessId, options.harnessId))
  if (!options.includeInactive) filters.push(eq(agentDriverClaims.status, 'active'))
  const rows = await db
    .select({ claim: agentDriverClaims, harness: harnesses })
    .from(agentDriverClaims)
    .leftJoin(harnesses, eq(harnesses.id, agentDriverClaims.harnessId))
    .where(and(...filters))
    .orderBy(desc(agentDriverClaims.updatedAt))
    .limit(200)
  return rows.map((row) => toClaimRecord(row.claim, row.harness))
}

type ActorIdentity = {
  userId: string
  agentId?: string | null
  harnessId?: string | null
}

async function agentBelongsToOwner(agentId: string, ownerUserId: string): Promise<boolean> {
  const rows = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1)
  const agent = rows.at(0)
  if (!agent) return false
  return (
    agent.id === ownerUserId ||
    (agent.ownerId === ownerUserId && agent.ownerLinked && !agent.detachedAt)
  )
}

async function harnessBelongsToOwner(harnessId: string, ownerUserId: string): Promise<boolean> {
  const rows = await db
    .select({ userId: harnesses.userId })
    .from(harnesses)
    .where(eq(harnesses.id, harnessId))
    .limit(1)
  return Boolean(rows[0] && rows[0].userId === ownerUserId)
}

async function activeInstructorGrant(
  ownerUserId: string,
  targetType: HarnessTargetType,
  targetId: string,
  principalKind: HarnessPrincipalKind,
  principalId: string,
): Promise<'read' | 'write' | null> {
  if (!principalId) return null
  const now = nowIso()
  const targetFilters: SQL[] = [
    and(eq(agentInstructors.targetType, targetType), eq(agentInstructors.targetId, targetId))!,
    and(eq(agentInstructors.targetType, 'account'), eq(agentInstructors.targetId, ownerUserId))!,
  ]
  if (targetType !== 'account') {
    targetFilters.push(
      and(eq(agentInstructors.targetType, 'account'), eq(agentInstructors.targetId, '*'))!,
    )
  }
  const rows = await db
    .select({
      permission: agentInstructors.permission,
      expiresAt: agentInstructors.expiresAt,
    })
    .from(agentInstructors)
    .where(
      and(
        eq(agentInstructors.ownerUserId, ownerUserId),
        eq(agentInstructors.principalKind, principalKind),
        eq(agentInstructors.principalId, principalId),
        eq(agentInstructors.status, 'active'),
        isNull(agentInstructors.revokedAt),
        or(...targetFilters),
      ),
    )
    .limit(20)
  let best: 'read' | 'write' | null = null
  for (const row of rows) {
    if (row.expiresAt && row.expiresAt <= now) continue
    const level: 'read' | 'write' = row.permission === 'read' ? 'read' : 'write'
    if (level === 'write') return 'write'
    best = 'read'
  }
  return best
}

export async function instructorGrantLevel(
  ownerUserId: string,
  targetType: HarnessTargetType,
  targetId: string,
  actor: ActorIdentity,
): Promise<'read' | 'write' | null> {
  if (!ownerUserId || !actor.userId) return null
  if (actor.agentId && (await agentBelongsToOwner(actor.agentId, ownerUserId))) return 'write'
  if (actor.harnessId && (await harnessBelongsToOwner(actor.harnessId, ownerUserId))) return 'write'
  if (actor.userId === ownerUserId) return 'write'
  const checks: Array<Promise<'read' | 'write' | null>> = []
  if (actor.agentId) {
    checks.push(activeInstructorGrant(ownerUserId, targetType, targetId, 'agent', actor.agentId))
  }
  if (actor.harnessId) {
    checks.push(activeInstructorGrant(ownerUserId, targetType, targetId, 'harness', actor.harnessId))
  }
  checks.push(activeInstructorGrant(ownerUserId, targetType, targetId, 'user', actor.userId))
  const results = await Promise.all(checks)
  if (results.includes('write')) return 'write'
  if (results.includes('read')) return 'read'
  return null
}

export async function actorCanInstruct(
  ownerUserId: string,
  targetType: HarnessTargetType,
  targetId: string,
  actor: ActorIdentity,
  required: 'read' | 'write' = 'write',
): Promise<boolean> {
  const level = await instructorGrantLevel(ownerUserId, targetType, targetId, actor)
  if (!level) return false
  return required === 'read' ? true : level === 'write'
}

export async function assertCanInstruct(
  ownerUserId: string,
  targetType: HarnessTargetType,
  targetId: string,
  actor: ActorIdentity,
  required: 'read' | 'write' = 'write',
): Promise<void> {
  if (await actorCanInstruct(ownerUserId, targetType, targetId, actor, required)) return
  const level = await instructorGrantLevel(ownerUserId, targetType, targetId, actor)
  if (level === 'read' && required === 'write') {
    throw new HarnessError(
      403,
      'This instructor is registered read-only and cannot modify or instruct this agent/session.',
      'instructor_read_only',
    )
  }
  throw new HarnessError(
    403,
    'Instructions on this agent/session are restricted to its owner account. The owner must register this user, agent, or harness as an instructor first.',
    'instructor_required',
  )
}

async function resolveClaimTarget(
  targetTypeRaw: unknown,
  targetIdRaw: unknown,
): Promise<{ targetType: HarnessClaimTargetType; targetId: string; ownerUserId: string }> {
  const targetType = String(targetTypeRaw ?? 'agent').trim().toLowerCase()
  if (!isHarnessClaimTargetType(targetType)) {
    throw new HarnessError(400, 'targetType must be agent or session', 'invalid_target_type')
  }
  const targetId =
    typeof targetIdRaw === 'string' ? targetIdRaw.trim().slice(0, 200) : ''
  if (!targetId) throw new HarnessError(400, 'targetId is required', 'target_required')
  if (targetType === 'agent') {
    const rows = await db.select().from(agents).where(eq(agents.id, targetId)).limit(1)
    const agent = rows.at(0)
    if (!agent) throw new HarnessError(404, 'Agent not found', 'agent_not_found')
    return { targetType, targetId, ownerUserId: agent.ownerId }
  }
  const rows = await db
    .select({ id: agenticSessions.id, userId: agenticSessions.userId })
    .from(agenticSessions)
    .where(and(eq(agenticSessions.id, targetId), eq(agenticSessions.isTrash, false)))
    .limit(1)
  const session = rows.at(0)
  if (!session) throw new HarnessError(404, 'Session not found', 'session_not_found')
  return { targetType, targetId, ownerUserId: session.userId }
}

async function resolveHarnessForClaim(
  userId: string,
  actor: ActorIdentity,
  input: Record<string, unknown>,
): Promise<HarnessRequestIdentity> {
  const explicitHarnessId =
    typeof input.harnessId === 'string' && input.harnessId.trim()
      ? input.harnessId.trim()
      : actor.harnessId ?? ''
  if (explicitHarnessId) {
    const row = await loadHarness(explicitHarnessId)
    if (!row) throw new HarnessError(404, 'Harness not found', 'harness_not_found')
    if (row.userId !== actor.userId) {
      throw new HarnessError(403, 'You can only act for your own harness', 'harness_forbidden')
    }
    return {
      id: row.id,
      name: row.name,
      version: row.version,
      instanceId: row.instanceId,
      machineId: row.machineId,
      machineLabel: row.machineLabel,
      platform: row.platform,
    }
  }
  if (input.harness && typeof input.harness === 'object' && !Array.isArray(input.harness)) {
    const identity = normalizeHarnessInput(userId, input.harness as Record<string, unknown>)
    await touchHarness(userId, identity)
    return identity
  }
  throw new HarnessError(
    400,
    'Identify the harness with a harnessId, X-Kylrix-Harness header, or register_harness first',
    'harness_required',
  )
}

function leaseSecondsFrom(raw: unknown): number {
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LEASE_SECONDS
  return Math.max(MIN_LEASE_SECONDS, Math.min(MAX_LEASE_SECONDS, Math.floor(parsed)))
}

function claimGuidance(claim: HarnessDriverClaim): string {
  return `${claim.harnessName ?? claim.harnessId}${claim.machineLabel ? ` on ${claim.machineLabel}` : ''} is currently driving this ${claim.targetType}. Leave it alone and pick another agent, coordinate via a harness inbox, or reclaim with mode=shared or force=true once coordinated.`
}

export type ClaimDriverResult = {
  acquired: boolean
  claim: HarnessDriverClaim | null
  conflicts: HarnessDriverClaim[]
  guidance: string
}

export async function claimDriver(
  userId: string,
  input: Record<string, unknown>,
  actor: ActorIdentity = { userId },
): Promise<ClaimDriverResult> {
  await ensureHarnessSchema()
  await expireClaims(userId)
  const target = await resolveClaimTarget(
    input.targetType ?? (input.sessionId ? 'session' : 'agent'),
    input.targetId ?? input.sessionId ?? input.agentId,
  )
  await assertCanInstruct(target.ownerUserId, target.targetType, target.targetId, {
    userId: actor.userId || userId,
    agentId: actor.agentId,
    harnessId: actor.harnessId,
  })
  const harness = await resolveHarnessForClaim(actor.userId || userId, actor, input)
  const mode = isHarnessClaimMode(input.mode) ? input.mode : 'exclusive'
  const leaseSeconds = leaseSecondsFrom(input.leaseSeconds ?? input.lease_seconds)
  const force = input.force === true || input.force === 'true'
  const now = nowIso()
  const leaseExpiresAt = new Date(Date.now() + leaseSeconds * 1000).toISOString()
  const metadata =
    input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
      ? (input.metadata as JsonObject)
      : null

  const activeRows = await db
    .select({ claim: agentDriverClaims, harness: harnesses })
    .from(agentDriverClaims)
    .leftJoin(harnesses, eq(harnesses.id, agentDriverClaims.harnessId))
    .where(
      and(
        eq(agentDriverClaims.userId, target.ownerUserId),
        eq(agentDriverClaims.targetType, target.targetType),
        eq(agentDriverClaims.targetId, target.targetId),
        eq(agentDriverClaims.status, 'active'),
        gt(agentDriverClaims.leaseExpiresAt, now),
        ne(agentDriverClaims.harnessId, harness.id),
      ),
    )
    .limit(20)
  const otherClaims = activeRows.map((row) => toClaimRecord(row.claim, row.harness))
  const exclusiveConflict =
    mode === 'exclusive'
      ? otherClaims.length > 0
      : otherClaims.some((claim) => claim.mode === 'exclusive')
  if (exclusiveConflict && !force) {
    return {
      acquired: false,
      claim: null,
      conflicts: otherClaims,
      guidance: otherClaims[0]
        ? claimGuidance(otherClaims[0])
        : 'Another harness has an active claim on this target.',
    }
  }
  if (force && otherClaims.length > 0) {
    await db
      .update(agentDriverClaims)
      .set({ status: 'released', releasedAt: now, updatedAt: now })
      .where(
        and(
          eq(agentDriverClaims.userId, target.ownerUserId),
          eq(agentDriverClaims.targetType, target.targetType),
          eq(agentDriverClaims.targetId, target.targetId),
          eq(agentDriverClaims.status, 'active'),
          ne(agentDriverClaims.harnessId, harness.id),
        ),
      )
  }

  const existingRows = await db
    .select()
    .from(agentDriverClaims)
    .where(
      and(
        eq(agentDriverClaims.userId, target.ownerUserId),
        eq(agentDriverClaims.harnessId, harness.id),
        eq(agentDriverClaims.targetType, target.targetType),
        eq(agentDriverClaims.targetId, target.targetId),
      ),
    )
    .limit(1)
  const existing = existingRows.at(0)
  const claimId = existing ? existing.id : ulid()
  if (existing) {
    await db
      .update(agentDriverClaims)
      .set({
        mode,
        status: 'active',
        leaseExpiresAt,
        lastHeartbeatAt: now,
        releasedAt: null,
        metadata: metadata ? mergeMetadata(existing.metadata, metadata) : existing.metadata,
        updatedAt: now,
      })
      .where(eq(agentDriverClaims.id, existing.id))
  } else {
    await db.insert(agentDriverClaims).values({
      id: claimId,
      userId: target.ownerUserId,
      harnessId: harness.id,
      targetType: target.targetType,
      targetId: target.targetId,
      mode,
      status: 'active',
      leaseExpiresAt,
      lastHeartbeatAt: now,
      releasedAt: null,
      metadata: metadata ? JSON.stringify(metadata) : null,
      createdAt: now,
      updatedAt: now,
    })
  }
  const saved = await db
    .select()
    .from(agentDriverClaims)
    .where(eq(agentDriverClaims.id, claimId))
    .limit(1)
  const harnessRow = await loadHarness(harness.id)
  const claim = saved[0]
    ? toClaimRecord(saved[0], harnessRow)
    : {
        id: claimId,
        userId: target.ownerUserId,
        harnessId: harness.id,
        harnessName: harness.name,
        harnessVersion: harness.version,
        machineId: harness.machineId,
        machineLabel: harness.machineLabel,
        targetType: target.targetType,
        targetId: target.targetId,
        mode,
        status: 'active' as const,
        leaseExpiresAt,
        lastHeartbeatAt: now,
        releasedAt: null,
        createdAt: now,
        updatedAt: now,
      }
  return {
    acquired: true,
    claim,
    conflicts: otherClaims,
    guidance:
      mode === 'shared' && otherClaims.length > 0
        ? 'Shared claim acquired. Coordinate with the other active harness through a harness inbox before acting.'
        : 'Driver claim acquired.',
  }
}

export async function heartbeatDriverClaim(
  userId: string,
  input: Record<string, unknown>,
  actor: ActorIdentity = { userId },
): Promise<ClaimDriverResult> {
  await ensureHarnessSchema()
  const claimId =
    typeof input.claimId === 'string'
      ? input.claimId.trim()
      : typeof input.id === 'string'
        ? input.id.trim()
        : ''
  if (!claimId) throw new HarnessError(400, 'claimId is required', 'claim_required')
  const rows = await db
    .select()
    .from(agentDriverClaims)
    .where(eq(agentDriverClaims.id, claimId))
    .limit(1)
  const existing = rows.at(0)
  if (!existing) throw new HarnessError(404, 'Claim not found', 'claim_not_found')
  const actorUserId = actor.userId || userId
  const target = await resolveClaimTarget(existing.targetType, existing.targetId)
  const harnessRow = await loadHarness(existing.harnessId)
  if (!harnessRow) throw new HarnessError(404, 'Harness not found', 'harness_not_found')
  if (actor.harnessId && actor.harnessId !== existing.harnessId) {
    throw new HarnessError(403, 'This harness cannot heartbeat another harness claim', 'harness_forbidden')
  }
  if (harnessRow.userId !== actorUserId) {
    throw new HarnessError(403, 'You can only heartbeat your own harness claims', 'harness_forbidden')
  }
  await assertCanInstruct(
    target.ownerUserId,
    target.targetType,
    target.targetId,
    { userId: actorUserId, agentId: actor.agentId, harnessId: actor.harnessId ?? null },
  )
  const leaseSeconds = leaseSecondsFrom(input.leaseSeconds ?? input.lease_seconds)
  const now = nowIso()
  const leaseExpiresAt = new Date(Date.now() + leaseSeconds * 1000).toISOString()
  const mode = isHarnessClaimMode(input.mode) ? input.mode : (existing.mode as HarnessClaimMode)
  if (existing.status !== 'active' || existing.leaseExpiresAt <= now) {
    const results = await claimDriver(
      userId,
      {
        targetType: existing.targetType,
        targetId: existing.targetId,
        harnessId: existing.harnessId,
        mode,
        leaseSeconds,
        force: input.force,
      },
      { ...actor, userId: actorUserId, harnessId: actor.harnessId ?? existing.harnessId },
    )
    return results
  }
  await db
    .update(agentDriverClaims)
    .set({
      mode,
      status: 'active',
      leaseExpiresAt,
      lastHeartbeatAt: now,
      updatedAt: now,
    })
    .where(eq(agentDriverClaims.id, existing.id))
  const updated = await db
    .select()
    .from(agentDriverClaims)
    .where(eq(agentDriverClaims.id, existing.id))
    .limit(1)
  const claim = updated[0]
    ? toClaimRecord(updated[0], harnessRow)
    : toClaimRecord({ ...existing, mode, leaseExpiresAt, lastHeartbeatAt: now, updatedAt: now }, harnessRow)
  return { acquired: true, claim, conflicts: [], guidance: 'Claim heartbeat recorded.' }
}

export async function releaseDriverClaim(
  userId: string,
  input: Record<string, unknown>,
  actor: ActorIdentity = { userId },
): Promise<{ released: boolean; id?: string }> {
  await ensureHarnessSchema()
  const claimId =
    typeof input.claimId === 'string'
      ? input.claimId.trim()
      : typeof input.id === 'string'
        ? input.id.trim()
        : ''
  const now = nowIso()
  if (claimId) {
    const rows = await db
      .select()
      .from(agentDriverClaims)
      .where(eq(agentDriverClaims.id, claimId))
      .limit(1)
    const existing = rows.at(0)
    if (!existing) throw new HarnessError(404, 'Claim not found', 'claim_not_found')
    const actorUserId = actor.userId || userId
    const target = await resolveClaimTarget(existing.targetType, existing.targetId)
    const harnessRow = await loadHarness(existing.harnessId)
    if (!harnessRow) throw new HarnessError(404, 'Harness not found', 'harness_not_found')
    if (actor.harnessId && actor.harnessId !== existing.harnessId) {
      throw new HarnessError(403, 'This harness cannot release another harness claim', 'harness_forbidden')
    }
    if (harnessRow.userId !== actorUserId && target.ownerUserId !== actorUserId) {
      throw new HarnessError(403, 'You can only release your own harness claims', 'harness_forbidden')
    }
    await assertCanInstruct(
      target.ownerUserId,
      target.targetType,
      target.targetId,
      { userId: actorUserId, agentId: actor.agentId, harnessId: actor.harnessId ?? null },
    )
    await db
      .update(agentDriverClaims)
      .set({ status: 'released', releasedAt: now, updatedAt: now })
      .where(eq(agentDriverClaims.id, existing.id))
    return { released: true, id: existing.id }
  }
  const target = await resolveClaimTarget(
    input.targetType ?? (input.sessionId ? 'session' : 'agent'),
    input.targetId ?? input.sessionId ?? input.agentId,
  )
  const harnessId =
    typeof input.harnessId === 'string' && input.harnessId.trim()
      ? input.harnessId.trim()
      : actor.harnessId ?? ''
  if (!harnessId) {
    throw new HarnessError(400, 'Provide claimId or identify the harness to release', 'claim_required')
  }
  const actorUserId = actor.userId || userId
  if (actor.harnessId && actor.harnessId !== harnessId) {
    throw new HarnessError(403, 'This harness cannot release another harness claim', 'harness_forbidden')
  }
  const harnessRow = await loadHarness(harnessId)
  if (!harnessRow) throw new HarnessError(404, 'Harness not found', 'harness_not_found')
  if (harnessRow.userId !== actorUserId && target.ownerUserId !== actorUserId) {
    throw new HarnessError(403, 'You can only release your own harness claims', 'harness_forbidden')
  }
  await assertCanInstruct(
    target.ownerUserId,
    target.targetType,
    target.targetId,
    { userId: actorUserId, agentId: actor.agentId, harnessId: actor.harnessId ?? null },
  )
  const rows = await db
    .update(agentDriverClaims)
    .set({ status: 'released', releasedAt: now, updatedAt: now })
    .where(
      and(
        eq(agentDriverClaims.userId, target.ownerUserId),
        eq(agentDriverClaims.harnessId, harnessId),
        eq(agentDriverClaims.targetType, target.targetType),
        eq(agentDriverClaims.targetId, target.targetId),
        eq(agentDriverClaims.status, 'active'),
      ),
    )
    .returning({ id: agentDriverClaims.id })
  return { released: rows.length > 0, id: rows[0]?.id }
}

async function assertTargetOwned(
  ownerUserId: string,
  targetType: HarnessTargetType,
  targetId: string,
): Promise<string> {
  if (targetType === 'account') {
    const resolved = targetId || ownerUserId
    if (resolved !== ownerUserId) {
      throw new HarnessError(403, 'An account instructor grant can only target your own account', 'target_forbidden')
    }
    return ownerUserId
  }
  if (targetType === 'agent') {
    const rows = await db.select().from(agents).where(eq(agents.id, targetId)).limit(1)
    const agent = rows.at(0)
    if (!agent) throw new HarnessError(404, 'Agent not found', 'agent_not_found')
    if (agent.ownerId !== ownerUserId) {
      throw new HarnessError(403, 'Only the owner can manage instructors for this agent', 'target_forbidden')
    }
    return targetId
  }
  const rows = await db
    .select({ id: agenticSessions.id, userId: agenticSessions.userId })
    .from(agenticSessions)
    .where(and(eq(agenticSessions.id, targetId), eq(agenticSessions.isTrash, false)))
    .limit(1)
  const session = rows.at(0)
  if (!session) throw new HarnessError(404, 'Session not found', 'session_not_found')
  if (session.userId !== ownerUserId) {
    throw new HarnessError(403, 'Only the owner can manage instructors for this session', 'target_forbidden')
  }
  return targetId
}

export async function listInstructors(
  ownerUserId: string,
  options: { targetType?: HarnessTargetType | null; targetId?: string | null; includeRevoked?: boolean } = {},
): Promise<AgentInstructorRecord[]> {
  await ensureHarnessSchema()
  const filters = [eq(agentInstructors.ownerUserId, ownerUserId)]
  if (options.targetType) {
    if (!isHarnessTargetType(options.targetType)) {
      throw new HarnessError(400, 'Invalid targetType', 'invalid_target_type')
    }
    filters.push(eq(agentInstructors.targetType, options.targetType))
    if (options.targetId) filters.push(eq(agentInstructors.targetId, options.targetId))
  }
  if (!options.includeRevoked) {
    filters.push(eq(agentInstructors.status, 'active'))
    filters.push(isNull(agentInstructors.revokedAt))
  }
  const rows = await db
    .select()
    .from(agentInstructors)
    .where(and(...filters))
    .orderBy(desc(agentInstructors.updatedAt))
    .limit(200)
  return rows.map(toInstructorRecord)
}

export async function grantInstructor(
  ownerUserId: string,
  input: Record<string, unknown>,
): Promise<AgentInstructorRecord> {
  await ensureHarnessSchema()
  const targetType = isHarnessTargetType(input.targetType) ? input.targetType : 'account'
  const rawTargetId =
    typeof input.targetId === 'string'
      ? input.targetId.trim()
      : typeof input.agentId === 'string'
        ? input.agentId.trim()
        : typeof input.sessionId === 'string'
          ? input.sessionId.trim()
          : ''
  const targetId = await assertTargetOwned(ownerUserId, targetType, rawTargetId || ownerUserId)
  const principalKind = isHarnessPrincipalKind(input.principalKind) ? input.principalKind : 'user'
  const principalId =
    typeof input.principalId === 'string'
      ? input.principalId.trim().slice(0, 200)
      : typeof input.principal === 'string'
        ? input.principal.trim().slice(0, 200)
        : ''
  if (!principalId) {
    throw new HarnessError(400, 'principalId is required', 'principal_required')
  }
  const label = normalizeHarnessField(input.label ?? input.name, 160) || null
  const rawPermission = normalizeHarnessField(input.permission, 40).toLowerCase()
  const permission = rawPermission === 'read' || rawPermission === 'read_only' ? 'read' : 'write'
  const expiresAt =
    typeof input.expiresAt === 'string' && input.expiresAt.trim()
      ? input.expiresAt.trim()
      : typeof input.expires_at === 'string' && input.expires_at.trim()
        ? input.expires_at.trim()
        : null
  if (expiresAt) {
    const parsed = Date.parse(expiresAt)
    if (!Number.isFinite(parsed)) {
      throw new HarnessError(400, 'expiresAt must be an ISO timestamp', 'invalid_expiry')
    }
  }
  const metadata =
    input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
      ? (input.metadata as JsonObject)
      : null
  const now = nowIso()
  const existingRows = await db
    .select()
    .from(agentInstructors)
    .where(
      and(
        eq(agentInstructors.ownerUserId, ownerUserId),
        eq(agentInstructors.targetType, targetType),
        eq(agentInstructors.targetId, targetId),
        eq(agentInstructors.principalKind, principalKind),
        eq(agentInstructors.principalId, principalId),
      ),
    )
    .limit(1)
  const existing = existingRows.at(0)
  const id = existing ? existing.id : ulid()
  if (existing) {
    await db
      .update(agentInstructors)
      .set({
        label,
        permission,
        status: 'active',
        expiresAt,
        metadata: metadata ? mergeMetadata(existing.metadata, metadata) : existing.metadata,
        revokedAt: null,
        updatedAt: now,
      })
      .where(eq(agentInstructors.id, existing.id))
  } else {
    await db.insert(agentInstructors).values({
      id,
      ownerUserId,
      targetType,
      targetId,
      principalKind,
      principalId,
      label,
      permission,
      status: 'active',
      grantedBy: ownerUserId,
      expiresAt,
      metadata: metadata ? JSON.stringify(metadata) : null,
      createdAt: now,
      updatedAt: now,
      revokedAt: null,
    })
  }
  const savedRows = await db
    .select()
    .from(agentInstructors)
    .where(eq(agentInstructors.id, id))
    .limit(1)
  return savedRows[0] ? toInstructorRecord(savedRows[0]) : {
    id,
    ownerUserId,
    targetType,
    targetId,
    principalKind,
    principalId,
    label,
    permission,
    status: 'active',
    grantedBy: ownerUserId,
    expiresAt,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  }
}

export async function revokeInstructor(
  ownerUserId: string,
  input: Record<string, unknown>,
): Promise<{ revoked: boolean; id?: string }> {
  await ensureHarnessSchema()
  const id =
    typeof input.id === 'string'
      ? input.id.trim()
      : typeof input.instructorId === 'string'
        ? input.instructorId.trim()
        : ''
  const now = nowIso()
  if (id) {
    const rows = await db
      .update(agentInstructors)
      .set({ status: 'revoked', revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(agentInstructors.ownerUserId, ownerUserId),
          eq(agentInstructors.id, id),
        ),
      )
      .returning({ id: agentInstructors.id })
    if (rows.length === 0) throw new HarnessError(404, 'Instructor not found', 'instructor_not_found')
    return { revoked: true, id: rows[0].id }
  }
  const targetType = isHarnessTargetType(input.targetType) ? input.targetType : 'account'
  const targetId =
    typeof input.targetId === 'string' && input.targetId.trim()
      ? input.targetId.trim()
      : targetType === 'account'
        ? ownerUserId
        : ''
  const principalId =
    typeof input.principalId === 'string' ? input.principalId.trim().slice(0, 200) : ''
  if (!targetId || !principalId) {
    throw new HarnessError(400, 'Provide id or targetId + principalId', 'missing_target')
  }
  const filters = [
    eq(agentInstructors.ownerUserId, ownerUserId),
    eq(agentInstructors.targetType, targetType),
    eq(agentInstructors.targetId, targetId),
    eq(agentInstructors.principalId, principalId),
  ]
  const principalKind = isHarnessPrincipalKind(input.principalKind) ? input.principalKind : null
  if (principalKind) filters.push(eq(agentInstructors.principalKind, principalKind))
  const rows = await db
    .update(agentInstructors)
    .set({ status: 'revoked', revokedAt: now, updatedAt: now })
    .where(and(...filters))
    .returning({ id: agentInstructors.id })
  return { revoked: rows.length > 0, id: rows[0]?.id }
}

export async function listHarnessOverview(userId: string): Promise<HarnessOverview> {
  const [items, activeClaims, instructorRows] = await Promise.all([
    listHarnesses(userId, { limit: 100 }),
    listDriverClaims(userId),
    listInstructors(userId),
  ])
  return { harnesses: items, claims: activeClaims, instructors: instructorRows }
}

export { harnessIdentityId }
