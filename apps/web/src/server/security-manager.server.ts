import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import type { JsonObject } from '../lib/json-value'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  apiKeys,
  tokenGrants,
  tokenSecurityEvents,
  tokenSecurityStates,
  workspaceMembers,
  workspaces,
} from './db/schema'
import { AccessError } from './access.server'
import {
  ensureTokenSchema,
  getTokenGrantByTokenId,
  getTokenViewById,
  listTokensForUser,
  revokeTokenForUser,
  scopesToPermissions,
} from './pats.server'
import type { BearerAuth, PatScope, TokenView } from './pats'
import { userHasTeamsAccess } from './billing/entitlements'

export type SecurityStatus = 'healthy' | 'watch' | 'restricted' | 'revoked'
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical'

export type TokenSecurityState = {
  tokenId: string
  ownerId: string
  status: SecurityStatus
  riskScore: number
  riskLevel: RiskLevel
  reason: string | null
  firstSeenAt: string | null
  lastSeenAt: string | null
  lastIp: string | null
  lastUserAgent: string | null
  lastPath: string | null
  requestCount: number
  windowStartedAt: string | null
  windowCount: number
  indicators: string[]
  leakDetectedAt: string | null
  restrictedAt: string | null
  revokedAt: string | null
  scopesBeforeRestriction: PatScope[]
  createdAt: string
  updatedAt: string
}

export type SecurityEvent = {
  id: string
  ownerId: string
  tokenId: string | null
  tokenName: string | null
  tokenPrefix: string | null
  type: string
  severity: string
  message: string
  path: string | null
  ip: string | null
  userAgent: string | null
  metadata: JsonObject | null
  createdAt: string
}

export type SecurityTokenItem = {
  token: TokenView
  ownerId: string
  state: TokenSecurityState
}

export type SecurityEndpoint = {
  method: string
  path: string
  scope: string
  description: string
}

export type SecurityManagerOverview = {
  enabled: boolean
  generatedAt: string
  summary: {
    tokens: number
    healthy: number
    watch: number
    restricted: number
    revoked: number
    leaks: number
    openIncidents: number
  }
  tokens: SecurityTokenItem[]
  events: SecurityEvent[]
  protections: string[]
  endpoints: SecurityEndpoint[]
}

type RecentIp = { ip: string; at: string }

let securitySchemaReady: Promise<void> | null = null

function ensureSecuritySchema(): Promise<void> {
  securitySchemaReady ??= (async () => {
    await ensureTokenSchema()
    await db.run(sql`CREATE TABLE IF NOT EXISTS token_security_states (
      token_id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'healthy',
      risk_score INTEGER NOT NULL DEFAULT 0,
      risk_level TEXT NOT NULL DEFAULT 'low',
      reason TEXT,
      first_seen_at TEXT,
      last_seen_at TEXT,
      last_ip TEXT,
      last_user_agent TEXT,
      last_path TEXT,
      request_count INTEGER NOT NULL DEFAULT 0,
      window_started_at TEXT,
      window_count INTEGER NOT NULL DEFAULT 0,
      recent_ips TEXT,
      indicators TEXT,
      leak_detected_at TEXT,
      restricted_at TEXT,
      revoked_at TEXT,
      scopes_before_restriction TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`)
    await db.run(
      sql`CREATE INDEX IF NOT EXISTS token_security_states_owner_idx ON token_security_states(owner_id)`,
    )
    await db.run(
      sql`CREATE INDEX IF NOT EXISTS token_security_states_status_idx ON token_security_states(status)`,
    )
    await db.run(sql`CREATE TABLE IF NOT EXISTS token_security_events (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      token_id TEXT,
      token_name TEXT,
      token_prefix TEXT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      message TEXT NOT NULL,
      path TEXT,
      ip TEXT,
      user_agent TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL
    )`)
    await db.run(
      sql`CREATE INDEX IF NOT EXISTS token_security_events_owner_idx ON token_security_events(owner_id, created_at)`,
    )
    await db.run(
      sql`CREATE INDEX IF NOT EXISTS token_security_events_token_idx ON token_security_events(token_id, created_at)`,
    )
  })().catch((error) => {
    securitySchemaReady = null
    throw error
  })
  return securitySchemaReady
}

async function requireTeams(userId: string): Promise<void> {
  if (!(await userHasTeamsAccess(userId))) {
    throw new AccessError(
      402,
      'Security Manager is available on the Teams and Organization plans',
      'teams_plan_required',
    )
  }
}

function parseRecord(raw: unknown): JsonObject {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as JsonObject)
        : {}
    } catch {
      return {}
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...(raw as JsonObject) }
  return {}
}

function parseStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === 'string')
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string')
  } catch {
    // Fall through to comma-separated parsing.
  }
  return raw
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}

function parseRecentIps(raw: unknown): RecentIp[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: RecentIp[] = []
    for (const entry of parsed) {
      if (entry && typeof entry === 'object') {
        const ip = (entry as { ip?: unknown }).ip
        const at = (entry as { at?: unknown }).at
        if (typeof ip === 'string' && ip && typeof at === 'string') out.push({ ip, at })
      } else if (typeof entry === 'string' && entry) {
        out.push({ ip: entry, at: new Date().toISOString() })
      }
    }
    return out
  } catch {
    return []
  }
}

function mapStateRow(row: typeof tokenSecurityStates.$inferSelect): TokenSecurityState {
  const status = row.status
  const riskLevel = row.riskLevel
  return {
    tokenId: row.tokenId,
    ownerId: row.ownerId,
    status:
      status === 'watch' || status === 'restricted' || status === 'revoked' ? status : 'healthy',
    riskScore: Number(row.riskScore) || 0,
    riskLevel:
      riskLevel === 'medium' || riskLevel === 'high' || riskLevel === 'critical'
        ? riskLevel
        : 'low',
    reason: row.reason ?? null,
    firstSeenAt: row.firstSeenAt ?? null,
    lastSeenAt: row.lastSeenAt ?? null,
    lastIp: row.lastIp ?? null,
    lastUserAgent: row.lastUserAgent ?? null,
    lastPath: row.lastPath ?? null,
    requestCount: Number(row.requestCount) || 0,
    windowStartedAt: row.windowStartedAt ?? null,
    windowCount: Number(row.windowCount) || 0,
    indicators: parseStringArray(row.indicators),
    leakDetectedAt: row.leakDetectedAt ?? null,
    restrictedAt: row.restrictedAt ?? null,
    revokedAt: row.revokedAt ?? null,
    scopesBeforeRestriction: parseStringArray(row.scopesBeforeRestriction) as PatScope[],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function defaultState(tokenId: string, ownerId: string, now: string): TokenSecurityState {
  return {
    tokenId,
    ownerId,
    status: 'healthy',
    riskScore: 0,
    riskLevel: 'low',
    reason: null,
    firstSeenAt: null,
    lastSeenAt: null,
    lastIp: null,
    lastUserAgent: null,
    lastPath: null,
    requestCount: 0,
    windowStartedAt: null,
    windowCount: 0,
    indicators: [],
    leakDetectedAt: null,
    restrictedAt: null,
    revokedAt: null,
    scopesBeforeRestriction: [],
    createdAt: now,
    updatedAt: now,
  }
}

function riskLevelFor(score: number): RiskLevel {
  if (score >= 90) return 'critical'
  if (score >= 70) return 'high'
  if (score >= 30) return 'medium'
  return 'low'
}

const INDICATOR_WEIGHTS: Record<string, number> = {
  leak_reported: 100,
  leak_suspected: 95,
  abuse_burst: 85,
  burst_requests: 45,
  ip_spread: 45,
  sensitive_probe: 30,
}

function scoreIndicators(indicators: string[]): number {
  const set = new Set(indicators)
  if (set.has('leak_reported') || set.has('leak_suspected')) return 100
  let score = 0
  for (const indicator of set) score += INDICATOR_WEIGHTS[indicator] ?? 0
  return Math.min(100, score)
}

type TelemetryEntry = {
  state: TokenSecurityState
  recentIps: RecentIp[]
  lastPersistAt: number
  lastSeenAt: number
  version: number
  flushing: boolean
}

const TELEMETRY_PERSIST_INTERVAL_MS = 15_000
const TELEMETRY_CACHE_MAX = 2_000
const telemetryCache = new Map<string, TelemetryEntry>()

async function saveState(
  state: TokenSecurityState,
  options?: { recentIps?: RecentIp[] },
): Promise<void> {
  const cached = telemetryCache.get(state.tokenId)
  if (cached && cached.state !== state) telemetryCache.delete(state.tokenId)
  const recentIps = options?.recentIps ? JSON.stringify(options.recentIps) : null
  const values = {
    tokenId: state.tokenId,
    ownerId: state.ownerId,
    status: state.status,
    riskScore: state.riskScore,
    riskLevel: state.riskLevel,
    reason: state.reason,
    firstSeenAt: state.firstSeenAt,
    lastSeenAt: state.lastSeenAt,
    lastIp: state.lastIp,
    lastUserAgent: state.lastUserAgent,
    lastPath: state.lastPath,
    requestCount: state.requestCount,
    windowStartedAt: state.windowStartedAt,
    windowCount: state.windowCount,
    recentIps,
    indicators: JSON.stringify(state.indicators),
    leakDetectedAt: state.leakDetectedAt,
    restrictedAt: state.restrictedAt,
    revokedAt: state.revokedAt,
    scopesBeforeRestriction: JSON.stringify(state.scopesBeforeRestriction),
    createdAt: state.createdAt,
    updatedAt: new Date().toISOString(),
  }
  await db
    .insert(tokenSecurityStates)
    .values(values)
    .onConflictDoUpdate({
      target: tokenSecurityStates.tokenId,
      set: {
        status: values.status,
        riskScore: values.riskScore,
        riskLevel: values.riskLevel,
        reason: values.reason,
        firstSeenAt: values.firstSeenAt,
        lastSeenAt: values.lastSeenAt,
        lastIp: values.lastIp,
        lastUserAgent: values.lastUserAgent,
        lastPath: values.lastPath,
        requestCount: values.requestCount,
        windowStartedAt: values.windowStartedAt,
        windowCount: values.windowCount,
        ...(recentIps !== null ? { recentIps } : {}),
        indicators: values.indicators,
        leakDetectedAt: values.leakDetectedAt,
        restrictedAt: values.restrictedAt,
        revokedAt: values.revokedAt,
        scopesBeforeRestriction: values.scopesBeforeRestriction,
        updatedAt: values.updatedAt,
      },
    })
}

async function saveStateWithIps(state: TokenSecurityState, recentIps: RecentIp[]): Promise<void> {
  await saveState(state, { recentIps })
}

async function insertEvent(input: {
  ownerId: string
  tokenId?: string | null
  tokenName?: string | null
  tokenPrefix?: string | null
  type: string
  severity: string
  message: string
  path?: string | null
  ip?: string | null
  userAgent?: string | null
  metadata?: Record<string, unknown> | null
}): Promise<SecurityEvent> {
  const event = {
    id: ulid(),
    ownerId: input.ownerId,
    tokenId: input.tokenId ?? null,
    tokenName: input.tokenName ?? null,
    tokenPrefix: input.tokenPrefix ?? null,
    type: input.type,
    severity: input.severity,
    message: input.message,
    path: input.path ?? null,
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    createdAt: new Date().toISOString(),
  }
  await db.insert(tokenSecurityEvents).values(event)
  return {
    id: event.id,
    ownerId: event.ownerId,
    tokenId: event.tokenId,
    tokenName: event.tokenName,
    tokenPrefix: event.tokenPrefix,
    type: event.type,
    severity: event.severity,
    message: event.message,
    path: event.path,
    ip: event.ip,
    userAgent: event.userAgent,
    metadata: (input.metadata as JsonObject | null | undefined) ?? null,
    createdAt: event.createdAt,
  }
}

function mapEventRow(row: typeof tokenSecurityEvents.$inferSelect): SecurityEvent {
  return {
    id: row.id,
    ownerId: row.ownerId,
    tokenId: row.tokenId ?? null,
    tokenName: row.tokenName ?? null,
    tokenPrefix: row.tokenPrefix ?? null,
    type: row.type,
    severity: row.severity,
    message: row.message,
    path: row.path ?? null,
    ip: row.ip ?? null,
    userAgent: row.userAgent ?? null,
    metadata: row.metadata ? parseRecord(row.metadata) : null,
    createdAt: row.createdAt,
  }
}

async function loadStateWithIps(
  tokenId: string,
): Promise<{ state: TokenSecurityState; recentIps: RecentIp[] } | null> {
  const rows = await db
    .select()
    .from(tokenSecurityStates)
    .where(eq(tokenSecurityStates.tokenId, tokenId))
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  return { state: mapStateRow(row), recentIps: parseRecentIps(row.recentIps) }
}

async function loadState(tokenId: string): Promise<TokenSecurityState | null> {
  return (await loadStateWithIps(tokenId))?.state ?? null
}

const RESOURCE_SCOPES: Record<string, PatScope> = {
  note: 'notes:read',
  goal: 'goals:read',
  event: 'events:read',
  form: 'forms:read',
  flow: 'flows:read',
  vault: 'vault:read',
  totp: 'vault:read',
  workspace: 'workspaces:read',
  agent_session: 'agents:read',
  feed: 'feed:read',
}

const SAFE_READ_SCOPES = new Set<string>([
  'profile:read',
  'notes:read',
  'goals:read',
  'forms:read',
  'events:read',
  'flows:read',
  'workspaces:read',
  'objects:read',
  'tags:read',
  'chats:read',
  'agents:read',
  'feed:read',
])

function restrictedScopesForToken(token: TokenView): PatScope[] {
  if (token.category === 'collaborator_token' && token.grant) {
    const targets = token.grant.resources.length
      ? token.grant.resources
      : [{ resourceType: token.grant.resourceType, resourceId: token.grant.resourceId }]
    const scopes = new Set<PatScope>()
    for (const target of targets) {
      const type =
        target.resourceType === 'idea'
          ? 'note'
          : target.resourceType === 'project'
            ? 'workspace'
            : target.resourceType
      const readScope = (RESOURCE_SCOPES as Partial<Record<string, PatScope>>)[type]
      if (readScope) scopes.add(readScope)
    }
    return [...scopes]
  }
  const safe = token.scopes.filter((scope) => SAFE_READ_SCOPES.has(scope))
  if (safe.length > 0) return safe
  return []
}

async function applyRestriction(input: {
  token: TokenView
  ownerId: string
  state: TokenSecurityState
  reason: string
  eventType: string
  severity: string
  message: string
  nextScopes?: PatScope[]
  leak?: boolean
  path?: string | null
  ip?: string | null
  userAgent?: string | null
}): Promise<TokenSecurityState> {
  const { token, ownerId, state } = input
  const now = new Date().toISOString()
  const nextScopes = input.nextScopes ?? restrictedScopesForToken(token)
  const previousScopes = state.scopesBeforeRestriction.length > 0 ? state.scopesBeforeRestriction : token.scopes
  try {
    await auth.api.updateApiKey({
      body: {
        keyId: token.id,
        userId: ownerId,
        permissions: scopesToPermissions(nextScopes),
      },
    })
  } catch {
    // Keep the incident recorded even if the plugin rejects a no-op permission update.
  }
  if (token.category === 'collaborator_token') {
    await db
      .update(tokenGrants)
      .set({ permission: 'viewer' })
      .where(eq(tokenGrants.tokenId, token.id))
      .catch(() => undefined)
  }
  state.status = 'restricted'
  state.reason = input.reason
  state.restrictedAt = state.restrictedAt ?? now
  state.scopesBeforeRestriction = previousScopes
  state.indicators = [...new Set([...state.indicators, input.eventType.includes('leak') ? 'leak_reported' : 'manager_restricted'])]
  state.riskScore = Math.max(state.riskScore, scoreIndicators(state.indicators))
  state.riskLevel = riskLevelFor(state.riskScore)
  if (input.leak) state.leakDetectedAt = state.leakDetectedAt ?? now
  await saveState(state)
  await insertEvent({
    ownerId,
    tokenId: token.id,
    tokenName: token.name,
    tokenPrefix: token.prefix,
    type: input.eventType,
    severity: input.severity,
    message: input.message,
    path: input.path,
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: { scopes: nextScopes, previousScopes, reason: input.reason },
  })
  await insertEvent({
    ownerId,
    tokenId: token.id,
    tokenName: token.name,
    tokenPrefix: token.prefix,
    type: 'scope_restricted',
    severity: input.severity,
    message: `Scopes reduced to ${nextScopes.length ? nextScopes.join(', ') : 'no access'}`,
    path: input.path,
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: { scopes: nextScopes, previousScopes, reason: input.reason },
  })
  return state
}

function requestIp(request: Request): string | null {
  const headers = request.headers
  const direct =
    headers.get('cf-connecting-ip') || headers.get('x-real-ip') || headers.get('true-client-ip')
  if (direct?.trim()) return direct.trim().slice(0, 64)
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const last = forwarded
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .pop()
    return last ? last.slice(0, 64) : null
  }
  return null
}

const SENSITIVE_PATH = /(?:^|\/)(?:export|pats|tokens|billing|checkout|security|unlock|keys)(?:\/|$)/i

export async function recordTokenRequestSignal(bearerAuth: BearerAuth, request: Request): Promise<void> {
  if (bearerAuth.kind !== 'pat' || !bearerAuth.tokenId || !bearerAuth.userId) return
  await ensureSecuritySchema()
  const now = new Date()
  const nowMs = now.getTime()
  const nowIso = now.toISOString()
  const tokenId = bearerAuth.tokenId

  let entry = telemetryCache.get(tokenId)
  if (!entry) {
    const loaded = await loadStateWithIps(tokenId)
    entry = {
      state:
        loaded?.state ?? defaultState(tokenId, bearerAuth.userId, nowIso),
      recentIps: loaded?.recentIps ?? [],
      lastPersistAt: 0,
      lastSeenAt: nowMs,
      version: 0,
      flushing: false,
    }
    if (telemetryCache.size >= TELEMETRY_CACHE_MAX) {
      for (const [key, value] of telemetryCache) {
        if (nowMs - value.lastSeenAt > 10 * 60_000 && !value.flushing) {
          telemetryCache.delete(key)
        }
      }
      if (telemetryCache.size >= TELEMETRY_CACHE_MAX) telemetryCache.clear()
    }
    telemetryCache.set(tokenId, entry)
  }

  const { state } = entry
  const path = (() => {
    try {
      return new URL(request.url).pathname
    } catch {
      return '/'
    }
  })()
  const ip = requestIp(request)
  const userAgent = request.headers.get('user-agent')
  const previousRisk = state.riskScore
  const previousStatus = state.status
  entry.version += 1
  entry.lastSeenAt = nowMs

  state.firstSeenAt = state.firstSeenAt ?? nowIso
  state.lastSeenAt = nowIso
  state.lastIp = ip ?? state.lastIp
  state.lastUserAgent = userAgent ?? state.lastUserAgent
  state.lastPath = path
  state.requestCount += 1

  const windowStart = state.windowStartedAt ? Date.parse(state.windowStartedAt) : 0
  if (!windowStart || nowMs - windowStart > 60_000) {
    state.windowStartedAt = nowIso
    state.windowCount = 1
  } else {
    state.windowCount += 1
  }

  const recent = entry.recentIps.filter(
    (item) => nowMs - Date.parse(item.at) <= 15 * 60_000,
  )
  if (ip) recent.push({ ip, at: nowIso })
  entry.recentIps = recent.slice(-25)
  const distinctIps = new Set(entry.recentIps.map((item) => item.ip)).size

  const indicators = new Set(state.indicators)
  if (state.windowCount >= 240) indicators.add('burst_requests')
  if (state.windowCount >= 600) indicators.add('abuse_burst')
  if (distinctIps >= 3) indicators.add('ip_spread')
  if (distinctIps >= 5) indicators.add('leak_suspected')
  if (SENSITIVE_PATH.test(path) && (distinctIps >= 2 || state.windowCount >= 120)) {
    indicators.add('sensitive_probe')
  }

  state.indicators = [...indicators]
  state.riskScore = scoreIndicators(state.indicators)
  state.riskLevel = riskLevelFor(state.riskScore)
  if (state.status === 'healthy' && state.riskScore >= 30) state.status = 'watch'

  const persistEntry = async (): Promise<void> => {
    const target = telemetryCache.get(tokenId) ?? entry
    if (target.flushing) return
    target.flushing = true
    target.lastPersistAt = nowMs
    try {
      await db
        .update(apiKeys)
        .set({ lastRequest: now, updatedAt: now })
        .where(eq(apiKeys.id, tokenId))
        .catch(() => undefined)
      await saveStateWithIps(target.state, target.recentIps)
    } catch (error) {
      target.lastPersistAt = 0
      throw error
    } finally {
      target.flushing = false
    }
  }

  if (state.status === 'revoked') {
    await persistEntry()
    return
  }

  const hasLeak = indicators.has('leak_suspected') || indicators.has('leak_reported')
  if (state.riskScore >= 70 && state.status !== 'restricted') {
    const token = await getTokenViewById(tokenId)
    if (token) {
      await applyRestriction({
        token,
        ownerId: bearerAuth.userId,
        state,
        reason: hasLeak
          ? 'Automatic leak response: token used from multiple networks'
          : `Automatic abuse response: ${state.indicators.join(', ')}`,
        eventType: hasLeak ? 'leak_detected' : 'abuse_detected',
        severity: 'critical',
        message: hasLeak
          ? 'Token activity indicates a leak. Access was automatically reduced to read-only scopes.'
          : 'Abnormal token activity was detected. Access was automatically restricted.',
        leak: hasLeak,
        path,
        ip,
        userAgent,
      })
      await persistEntry()
      return
    }
  }

  const riskChanged = state.riskScore !== previousRisk || state.status !== previousStatus
  const due =
    entry.lastPersistAt === 0 ||
    riskChanged ||
    nowMs - entry.lastPersistAt >= TELEMETRY_PERSIST_INTERVAL_MS
  if (due) await persistEntry()
}

async function managedWorkspaceIds(userId: string): Promise<Set<string>> {
  const ids = new Set<string>()
  try {
    const owned = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(or(eq(workspaces.ownerId, userId), eq(workspaces.creatorId, userId)))
    for (const row of owned) ids.add(row.id)
    const members = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.userId, userId),
          inArray(workspaceMembers.role, ['owner', 'admin', 'manager']),
        ),
      )
    for (const row of members) ids.add(row.workspaceId)
  } catch {
    // Workspace tables may not exist on minimal self-host boots.
  }
  return ids
}

async function loadOwnerToken(
  actorId: string,
  tokenId: string,
): Promise<{ token: TokenView; ownerId: string; grantResourceId: string | null }> {
  await ensureSecuritySchema()
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.id, tokenId)).limit(1)
  const row = rows.at(0)
  if (!row) throw new AccessError(404, 'Token not found')
  const token = await getTokenViewById(tokenId)
  if (!token) throw new AccessError(404, 'Token not found')
  const grant = await getTokenGrantByTokenId(tokenId)
  const ownerId = row.referenceId
  if (ownerId === actorId) return { token, ownerId, grantResourceId: grant?.resourceId ?? null }
  const managed = await managedWorkspaceIds(actorId)
  const meta = parseRecord(row.metadata)
  const metaWorkspace = typeof meta.workspaceId === 'string' ? meta.workspaceId : ''
  const grantTargets = grant
    ? grant.resources.length
      ? grant.resources
      : [{ resourceType: grant.resourceType, resourceId: grant.resourceId }]
    : []
  const workspaceManaged =
    (metaWorkspace && managed.has(metaWorkspace)) ||
    grantTargets.some(
      (target) =>
        (target.resourceType === 'workspace' || target.resourceType === 'project') &&
        managed.has(target.resourceId),
    )
  if (!workspaceManaged) throw new AccessError(404, 'Token not found')
  return { token, ownerId, grantResourceId: grant?.resourceId ?? null }
}

async function listManagedTokenItems(userId: string): Promise<SecurityTokenItem[]> {
  await ensureSecuritySchema()
  const own = await listTokensForUser(userId)
  const managed = await managedWorkspaceIds(userId)
  const byId = new Map<string, { token: TokenView; ownerId: string }>()
  for (const token of own) byId.set(token.id, { token, ownerId: userId })

  if (managed.size > 0) {
    const managedIds = [...managed]
    const workspaceGrantTokenIds = new Set<string>()
    try {
      const grants = await db
        .select({ tokenId: tokenGrants.tokenId })
        .from(tokenGrants)
        .where(
          or(
            and(
              eq(tokenGrants.resourceType, 'workspace'),
              inArray(tokenGrants.resourceId, managedIds),
            ),
            sql`${tokenGrants.resources} LIKE ${'%"resourceType":"workspace"%'}`,
          ),
        )
      for (const grantRow of grants) {
        const grant = await getTokenGrantByTokenId(grantRow.tokenId)
        const targets = grant?.resources.length
          ? grant.resources
          : grant
            ? [{ resourceType: grant.resourceType, resourceId: grant.resourceId }]
            : []
        if (
          targets.some(
            (target) =>
              (target.resourceType === 'workspace' || target.resourceType === 'project') &&
              managed.has(target.resourceId),
          )
        ) {
          workspaceGrantTokenIds.add(grantRow.tokenId)
        }
      }
    } catch {
      // Ignore if grants table is absent.
    }
    const rows = await db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt)).limit(500)
    for (const row of rows) {
      if (byId.has(row.id)) continue
      if (row.referenceId === userId) continue
      const meta = parseRecord(row.metadata)
      const metaWorkspace = typeof meta.workspaceId === 'string' ? meta.workspaceId : ''
      if (!managed.has(metaWorkspace) && !workspaceGrantTokenIds.has(row.id)) continue
      const token = await getTokenViewById(row.id)
      if (token) byId.set(token.id, { token, ownerId: row.referenceId })
    }
  }

  if (byId.size === 0) return []
  const tokenIds = [...byId.keys()]
  const stateRows = await db
    .select()
    .from(tokenSecurityStates)
    .where(inArray(tokenSecurityStates.tokenId, tokenIds))
  const stateMap = new Map<string, TokenSecurityState>()
  for (const row of stateRows) stateMap.set(row.tokenId, mapStateRow(row))
  const now = new Date().toISOString()
  return [...byId.values()].map(({ token, ownerId }) => ({
    token,
    ownerId,
    state:
      stateMap.get(token.id) ??
      defaultState(token.id, ownerId, token.createdAt ?? now),
  }))
}

const SECURITY_ENDPOINTS: SecurityEndpoint[] = [
  {
    method: 'GET',
    path: '/api/v1/security',
    scope: 'security:read',
    description: 'Overview, token risk states, and incident trail',
  },
  {
    method: 'POST',
    path: '/api/v1/security/scan',
    scope: 'security:write',
    description: 'Re-scan activity and auto-restrict leaked or abusive keys',
  },
  {
    method: 'POST',
    path: '/api/v1/security/tokens/:id/report-leak',
    scope: 'security:write',
    description: 'Report a leaked key; scopes are reduced immediately',
  },
  {
    method: 'POST',
    path: '/api/v1/security/tokens/:id/restrict',
    scope: 'security:write',
    description: 'Restrict a key to read-only (or supplied) scopes',
  },
  {
    method: 'POST',
    path: '/api/v1/security/tokens/:id/revoke',
    scope: 'security:write',
    description: 'Instantly revoke a key remotely',
  },
  {
    method: 'DELETE',
    path: '/api/v1/security/tokens/:id',
    scope: 'security:write',
    description: 'Instantly revoke a key remotely (DELETE alias)',
  },
]

const SECURITY_PROTECTIONS = [
  'Live request telemetry watches IP spread, bursts, and sensitive endpoint probing',
  'Leaked keys are auto-restricted to read-only scopes on detection',
  'Scoped keys drop to viewer on every assigned object when restricted',
  'Remote revoke endpoints kill access instantly without waiting for key expiry',
  'Every leak, restriction, and revocation is written to an incident trail',
]

export async function apiGetSecurityManager(userId: string): Promise<SecurityManagerOverview> {
  await requireTeams(userId)
  const items = await listManagedTokenItems(userId)
  const ownerIds = new Set<string>([userId])
  for (const item of items) ownerIds.add(item.ownerId)
  const ownerList = [...ownerIds]
  const events = (
    await db
      .select()
      .from(tokenSecurityEvents)
      .where(inArray(tokenSecurityEvents.ownerId, ownerList))
      .orderBy(desc(tokenSecurityEvents.createdAt))
      .limit(100)
  ).map(mapEventRow)

  const summary = {
    tokens: items.length,
    healthy: 0,
    watch: 0,
    restricted: 0,
    revoked: 0,
    leaks: 0,
    openIncidents: 0,
  }
  for (const item of items) {
    summary[item.state.status] += 1
    if (
      item.state.leakDetectedAt ||
      item.state.indicators.includes('leak_suspected') ||
      item.state.indicators.includes('leak_reported')
    ) {
      summary.leaks += 1
    }
    if (item.state.status === 'watch' || item.state.status === 'restricted') {
      summary.openIncidents += 1
    }
  }
  return {
    enabled: true,
    generatedAt: new Date().toISOString(),
    summary,
    tokens: items,
    events,
    protections: SECURITY_PROTECTIONS,
    endpoints: SECURITY_ENDPOINTS,
  }
}

export async function apiReportTokenLeak(
  userId: string,
  tokenId: string,
  body: { reason?: unknown; source?: unknown } = {},
) {
  await requireTeams(userId)
  const { token, ownerId } = await loadOwnerToken(userId, tokenId)
  const reason = String(body.reason ?? '').trim().slice(0, 300) || 'Key reported as leaked'
  const source = String(body.source ?? '').trim().slice(0, 120) || 'manual'
  const nowIso = new Date().toISOString()
  const state = (await loadState(tokenId)) ?? defaultState(tokenId, ownerId, nowIso)
  state.indicators = [...new Set([...state.indicators, 'leak_reported'])]
  state.leakDetectedAt = state.leakDetectedAt ?? nowIso
  state.riskScore = 100
  state.riskLevel = 'critical'
  await insertEvent({
    ownerId,
    tokenId: token.id,
    tokenName: token.name,
    tokenPrefix: token.prefix,
    type: 'leak_reported',
    severity: 'critical',
    message: reason,
    metadata: { source },
  })
  const updated = await applyRestriction({
    token,
    ownerId,
    state,
    reason,
    eventType: 'leak_detected',
    severity: 'critical',
    message: 'Leaked key detected. Access was automatically reduced to read-only scopes.',
    leak: true,
  })
  return { ok: true, tokenId: token.id, state: updated }
}

export async function apiRestrictTokenScopes(
  userId: string,
  tokenId: string,
  body: { reason?: unknown; scopes?: unknown } = {},
) {
  await requireTeams(userId)
  const { token, ownerId } = await loadOwnerToken(userId, tokenId)
  const reason = String(body.reason ?? '').trim().slice(0, 300) || 'Restricted by team manager'
  const nowIso = new Date().toISOString()
  const state = (await loadState(tokenId)) ?? defaultState(tokenId, ownerId, nowIso)
  let nextScopes: PatScope[] | undefined
  if (Array.isArray(body.scopes)) {
    const requested = body.scopes.filter((scope): scope is string => typeof scope === 'string')
    const allowed = new Set<string>(token.scopes)
    nextScopes = requested.filter((scope): scope is PatScope => allowed.has(scope))
  }
  const updated = await applyRestriction({
    token,
    ownerId,
    state,
    reason,
    eventType: 'manager_restricted',
    severity: 'warning',
    message: reason,
    nextScopes,
  })
  return { ok: true, tokenId: token.id, state: updated, previousScopes: updated.scopesBeforeRestriction }
}

export async function apiRevokeTokenRemote(
  userId: string,
  tokenId: string,
  body: { reason?: unknown } = {},
) {
  await requireTeams(userId)
  const { token, ownerId } = await loadOwnerToken(userId, tokenId)
  const reason = String(body.reason ?? '').trim().slice(0, 300) || 'Revoked remotely by team manager'
  const nowIso = new Date().toISOString()
  const state = (await loadState(tokenId)) ?? defaultState(tokenId, ownerId, nowIso)
  await revokeTokenForUser(ownerId, tokenId)
  state.status = 'revoked'
  state.revokedAt = nowIso
  state.reason = reason
  state.riskScore = Math.max(state.riskScore, 100)
  state.riskLevel = 'critical'
  await saveState(state)
  await insertEvent({
    ownerId,
    tokenId: token.id,
    tokenName: token.name,
    tokenPrefix: token.prefix,
    type: 'remote_revoked',
    severity: 'critical',
    message: reason,
  })
  return { ok: true, tokenId: token.id, revokedAt: nowIso }
}

export async function apiScanTokenActivity(userId: string): Promise<SecurityManagerOverview> {
  await requireTeams(userId)
  const items = await listManagedTokenItems(userId)
  let restrictedCount = 0
  for (const item of items) {
    if (item.token.status === 'revoked' || item.state.status === 'revoked') continue
    if (item.state.status === 'restricted') continue
    if (item.state.riskScore < 70) continue
    const token = await getTokenViewById(item.token.id)
    if (!token) continue
    const hasLeak = item.state.indicators.some(
      (indicator) => indicator === 'leak_suspected' || indicator === 'leak_reported',
    )
    await applyRestriction({
      token,
      ownerId: item.ownerId,
      state: item.state,
      reason: `Scan response: ${item.state.indicators.join(', ') || 'elevated risk'}`,
      eventType: hasLeak ? 'leak_detected' : 'abuse_detected',
      severity: 'critical',
      message: hasLeak
        ? 'Leaked key detected during scan. Access was automatically reduced.'
        : 'Abusive activity detected during scan. Access was automatically restricted.',
      leak: hasLeak,
    })
    restrictedCount += 1
  }
  await insertEvent({
    ownerId: userId,
    type: 'scan_completed',
    severity: 'info',
    message: `Scan completed. ${items.length} keys reviewed, ${restrictedCount} restricted.`,
    metadata: { scanned: items.length, restricted: restrictedCount },
  })
  return apiGetSecurityManager(userId)
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const __serverFn_getSecurityManager_handler = async (): Promise<SecurityManagerOverview> => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to open Security Manager')
    return apiGetSecurityManager(userId)
  }
export const getSecurityManager = createServerFn({ method: 'GET' }).handler(__serverFn_getSecurityManager_handler)

export const __serverFn_scanTokenActivity_handler = async (): Promise<SecurityManagerOverview> => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to scan keys')
    return apiScanTokenActivity(userId)
  }
export const scanTokenActivity = createServerFn({ method: 'POST' }).handler(__serverFn_scanTokenActivity_handler)

export const __serverFn_reportTokenLeak_validator = (input: { id?: string; reason?: string; source?: string }) => ({
    id: String(input.id ?? '').trim(),
    reason: String(input.reason ?? '').trim().slice(0, 300),
    source: String(input.source ?? '').trim().slice(0, 120),
  })
export const __serverFn_reportTokenLeak_handler = async ({ data }: { data: ReturnType<typeof __serverFn_reportTokenLeak_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to report leaked keys')
    return apiReportTokenLeak(userId, data.id, { reason: data.reason, source: data.source })
  }
export const reportTokenLeak = createServerFn({ method: 'POST' }).validator(__serverFn_reportTokenLeak_validator).handler(__serverFn_reportTokenLeak_handler)

export const __serverFn_restrictTokenScopes_validator = (input: { id?: string; reason?: string; scopes?: string[] }) => ({
    id: String(input.id ?? '').trim(),
    reason: String(input.reason ?? '').trim().slice(0, 300),
    scopes: Array.isArray(input.scopes) ? input.scopes.map((scope) => String(scope)) : undefined,
  })
export const __serverFn_restrictTokenScopes_handler = async ({ data }: { data: ReturnType<typeof __serverFn_restrictTokenScopes_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to restrict keys')
    return apiRestrictTokenScopes(userId, data.id, { reason: data.reason, scopes: data.scopes })
  }
export const restrictTokenScopes = createServerFn({ method: 'POST' }).validator(__serverFn_restrictTokenScopes_validator).handler(__serverFn_restrictTokenScopes_handler)

export const __serverFn_revokeTokenRemotely_validator = (input: { id?: string; reason?: string }) => ({
    id: String(input.id ?? '').trim(),
    reason: String(input.reason ?? '').trim().slice(0, 300),
  })
export const __serverFn_revokeTokenRemotely_handler = async ({ data }: { data: ReturnType<typeof __serverFn_revokeTokenRemotely_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new AccessError(401, 'Sign in to revoke keys')
    return apiRevokeTokenRemote(userId, data.id, { reason: data.reason })
  }
export const revokeTokenRemotely = createServerFn({ method: 'POST' }).validator(__serverFn_revokeTokenRemotely_validator).handler(__serverFn_revokeTokenRemotely_handler)
