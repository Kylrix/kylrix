import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, inArray } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'
import { queryAuditLogs } from './audit'
import type { AuditLogEntry } from './audit'
import { listTokensForUser, revokeTokenForUser } from './pats'
import type { TokenView } from './pats'

export type McpClientKind = 'oauth' | 'token'

export type McpClient = {
  id: string
  kind: McpClientKind
  name: string
  detail: string | null
  category: string | null
  lastClient: string | null
  scopes: string[]
  connectedAt: string | null
  lastActiveAt: string | null
}

type Activity = {
  lastActiveAt: string | null
  lastClient: string | null
}

type AccessRow = {
  clientId: string
  scopes: unknown
  resources: unknown
  createdAt: Date | null
  expiresAt: Date | null
  revoked: Date | null
}

type ConsentRow = {
  clientId: string
  resources: unknown
  scopes: unknown
  createdAt: Date | string | number | null
}

type ClientRow = {
  clientId: string
  name: string | null
  uri: string | null
}

type ClientResourceRow = {
  clientId: string
  resourceId: string
}

function toIso(value: Date | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null
  }
  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isFinite(date.getTime()) ? date.toISOString() : null
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : value
}

function epoch(value: Date | string | number | null | undefined): number {
  const iso = toIso(value)
  if (!iso) return 0
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) ? parsed : 0
}

function minIso(
  a: Date | string | number | null | undefined,
  b: Date | string | number | null | undefined,
): string | null {
  const left = toIso(a)
  const right = toIso(b)
  if (!left) return right
  if (!right) return left
  return epoch(left) <= epoch(right) ? left : right
}

function parseJsonRecord(raw: unknown): Record<string, unknown> {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {}
    } catch {
      return {}
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>
  return {}
}

function stringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((value): value is string => typeof value === 'string')
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter((value): value is string => typeof value === 'string')
      }
    } catch {
      // Some rows store plain comma-separated scopes.
    }
    return raw
      .split(/[,\s]+/)
      .map((value) => value.trim())
      .filter(Boolean)
  }
  return []
}

function resourceList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((value): value is string => typeof value === 'string')
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter((value): value is string => typeof value === 'string')
      }
    } catch {
      // A single resource URL is not valid JSON.
    }
    return [raw]
  }
  return []
}

function isMcpResource(value: string): boolean {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) return false
  return /\/mcp$/i.test(trimmed)
}

function hasMcpResource(raw: unknown): boolean {
  return resourceList(raw).some(isMcpResource)
}

function clientFromUserAgent(userAgent: string | null | undefined): string | null {
  const value = userAgent?.trim() ?? ''
  if (!value) return null
  const product = value.split(/\s+/)[0]?.split('/')[0]?.trim()
  return (product || value).slice(0, 80) || null
}

function mergeScopes(target: Set<string>, raw: unknown) {
  for (const scope of stringList(raw)) target.add(scope)
}

function updateActivity(
  activityByKey: Map<string, Activity>,
  keys: string[],
  lastActiveAt: string | null,
  lastClient: string | null,
) {
  for (const key of keys) {
    if (!key) continue
    const previous = activityByKey.get(key)
    const previousAt = previous?.lastActiveAt ? epoch(previous.lastActiveAt) : 0
    const nextAt = lastActiveAt ? epoch(lastActiveAt) : 0
    if (!previous || nextAt >= previousAt) {
      activityByKey.set(key, {
        lastActiveAt: lastActiveAt ?? previous?.lastActiveAt ?? null,
        lastClient: lastClient ?? previous?.lastClient ?? null,
      })
    } else if (!previous.lastClient && lastClient) {
      activityByKey.set(key, { ...previous, lastClient })
    }
  }
}

function collectActivity(entries: AuditLogEntry[]): Map<string, Activity> {
  const activityByKey = new Map<string, Activity>()
  for (const entry of entries) {
    const meta = parseJsonRecord(entry.metadata)
    const clientName =
      typeof meta.clientName === 'string' && meta.clientName.trim()
        ? meta.clientName.trim().slice(0, 120)
        : clientFromUserAgent(entry.userAgent)
    const credentialId =
      typeof meta.credentialId === 'string' && meta.credentialId.trim()
        ? meta.credentialId.trim()
        : null
    const keys = [credentialId, entry.actorId].filter(
      (value): value is string => Boolean(value),
    )
    if (keys.length === 0) continue
    updateActivity(activityByKey, keys, entry.createdAt, clientName)
  }
  return activityByKey
}

function isActiveCredential(
  revoked: Date | null,
  expiresAt: Date | null,
  now: number,
): boolean {
  if (revoked) return false
  if (expiresAt && expiresAt.getTime() <= now) return false
  return true
}

async function loadOAuthMcpClients(
  userId: string,
  activityByKey: Map<string, Activity>,
): Promise<McpClient[]> {
  const now = Date.now()
  const [accessRows, refreshRows, consentRows, clientResourceRows] = await Promise.all([
    db
      .select({
        clientId: schema.oauthAccessToken.clientId,
        scopes: schema.oauthAccessToken.scopes,
        resources: schema.oauthAccessToken.resources,
        createdAt: schema.oauthAccessToken.createdAt,
        expiresAt: schema.oauthAccessToken.expiresAt,
        revoked: schema.oauthAccessToken.revoked,
      })
      .from(schema.oauthAccessToken)
      .where(eq(schema.oauthAccessToken.userId, userId))
      .limit(200)
      .catch((): AccessRow[] => []),
    db
      .select({
        clientId: schema.oauthRefreshToken.clientId,
        scopes: schema.oauthRefreshToken.scopes,
        resources: schema.oauthRefreshToken.resources,
        createdAt: schema.oauthRefreshToken.createdAt,
        expiresAt: schema.oauthRefreshToken.expiresAt,
        revoked: schema.oauthRefreshToken.revoked,
      })
      .from(schema.oauthRefreshToken)
      .where(eq(schema.oauthRefreshToken.userId, userId))
      .limit(200)
      .catch((): AccessRow[] => []),
    db
      .select({
        clientId: schema.oauthConsent.clientId,
        resources: schema.oauthConsent.resources,
        scopes: schema.oauthConsent.scopes,
        createdAt: schema.oauthConsent.createdAt,
      })
      .from(schema.oauthConsent)
      .where(eq(schema.oauthConsent.userId, userId))
      .limit(200)
      .catch((): ConsentRow[] => []),
    db
      .select({
        clientId: schema.oauthClientResource.clientId,
        resourceId: schema.oauthClientResource.resourceId,
      })
      .from(schema.oauthClientResource)
      .limit(1000)
      .catch((): ClientResourceRow[] => []),
  ])

  const consentByClient = new Map<string, ConsentRow>()
  for (const row of consentRows) {
    const existing = consentByClient.get(row.clientId)
    if (!existing) {
      consentByClient.set(row.clientId, row)
    } else {
      consentByClient.set(row.clientId, {
        ...existing,
        resources: [...resourceList(existing.resources), ...resourceList(row.resources)],
        scopes: existing.scopes ?? row.scopes,
        createdAt: minIso(existing.createdAt, row.createdAt),
      })
    }
  }

  const mcpRegisteredClients = new Set<string>()
  for (const row of clientResourceRows) {
    if (isMcpResource(row.resourceId)) mcpRegisteredClients.add(row.clientId)
  }

  type OAuthAccum = {
    scopes: Set<string>
    hasMcpResource: boolean
    connectedAt: string | null
  }
  const activeOAuth = new Map<string, OAuthAccum>()
  const touch = (clientId: string, row: AccessRow) => {
    if (!clientId) return
    const current = activeOAuth.get(clientId) ?? {
      scopes: new Set<string>(),
      hasMcpResource: false,
      connectedAt: null,
    }
    mergeScopes(current.scopes, row.scopes)
    if (hasMcpResource(row.resources)) current.hasMcpResource = true
    current.connectedAt = minIso(current.connectedAt, row.createdAt)
    activeOAuth.set(clientId, current)
  }

  for (const row of accessRows) {
    if (!isActiveCredential(row.revoked, row.expiresAt, now)) continue
    touch(row.clientId, row)
  }
  for (const row of refreshRows) {
    if (!isActiveCredential(row.revoked, row.expiresAt, now)) continue
    touch(row.clientId, row)
  }

  if (activeOAuth.size === 0) return []

  const clientIds = [...activeOAuth.keys()]
  const clientRows = await db
    .select({
      clientId: schema.oauthClient.clientId,
      name: schema.oauthClient.name,
      uri: schema.oauthClient.uri,
    })
    .from(schema.oauthClient)
    .where(inArray(schema.oauthClient.clientId, clientIds))
    .limit(200)
    .catch((): ClientRow[] => [])
  const clientById = new Map(clientRows.map((row) => [row.clientId, row]))

  const clients: McpClient[] = []
  for (const [clientId, accum] of activeOAuth) {
    const consent = consentByClient.get(clientId)
    const activity = activityByKey.get(`oauth:${clientId}`)
    const usesMcp =
      accum.hasMcpResource ||
      hasMcpResource(consent?.resources) ||
      mcpRegisteredClients.has(clientId) ||
      Boolean(activity)
    if (!usesMcp) continue

    mergeScopes(accum.scopes, consent?.scopes)
    const client = clientById.get(clientId)
    const lastClient = activity?.lastClient ?? null
    clients.push({
      id: clientId,
      kind: 'oauth',
      name: client?.name?.trim() || lastClient || 'MCP client',
      detail: clientId,
      category: null,
      lastClient,
      scopes: [...accum.scopes],
      connectedAt: minIso(accum.connectedAt, consent?.createdAt),
      lastActiveAt: activity?.lastActiveAt ?? null,
    })
  }
  return clients
}

function buildTokenMcpClients(
  tokens: TokenView[],
  activityByKey: Map<string, Activity>,
): McpClient[] {
  const now = Date.now()
  const mcpAgentCategories = new Set([
    'agentic_pat',
    'agent_provisioning_key',
    'agent_enclave_token',
    'workspace_pat',
  ])
  const clients: McpClient[] = []
  for (const token of tokens) {
    if (token.status !== 'active') continue
    if (token.expiresAt && Date.parse(token.expiresAt) <= now) continue
    const activity =
      (token.agentId ? activityByKey.get(token.agentId) : undefined) ??
      activityByKey.get(token.id)
    const looksLikeAgent =
      Boolean(token.agentId) || mcpAgentCategories.has(token.category)
    if (!activity && !looksLikeAgent) continue
    clients.push({
      id: token.id,
      kind: 'token',
      name: token.name?.trim() || 'Agent key',
      detail: token.prefix || null,
      category: token.category,
      lastClient: activity?.lastClient ?? null,
      scopes: token.scopes,
      connectedAt: token.createdAt,
      lastActiveAt: activity?.lastActiveAt ?? token.lastUsedAt,
    })
  }
  return clients
}

export async function listMcpClientsForUser(userId: string): Promise<McpClient[]> {
  if (!userId) return []
  const [audit, tokens] = await Promise.all([
    queryAuditLogs({
      visibility: { accountUserId: userId, workspaceIds: [] },
      source: 'mcp',
      limit: 200,
    }).catch(() => ({
      entries: [] as AuditLogEntry[],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })),
    listTokensForUser(userId).catch((): TokenView[] => []),
  ])
  const activityByKey = collectActivity(audit.entries)
  const oauthClients = await loadOAuthMcpClients(userId, activityByKey).catch(
    (): McpClient[] => [],
  )
  const clients = [...oauthClients, ...buildTokenMcpClients(tokens, activityByKey)]
  clients.sort((a, b) => {
    const left = epoch(a.lastActiveAt ?? a.connectedAt)
    const right = epoch(b.lastActiveAt ?? b.connectedAt)
    return right - left
  })
  return clients.slice(0, 60)
}

export const listMcpClients = createServerFn({ method: 'GET' }).handler(
  async (): Promise<McpClient[]> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return []
    try {
      return await listMcpClientsForUser(userId)
    } catch (error) {
      console.error('[mcp-clients] Failed to load MCP clients', error)
      return []
    }
  },
)

export const revokeMcpClient = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const record =
      input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    return {
      kind: record.kind === 'token' ? ('token' as const) : ('oauth' as const),
      id: String(record.id ?? '').trim(),
    }
  })
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return { ok: false, error: 'Sign in first.' }
    if (!data.id) return { ok: false, error: 'Missing MCP client.' }

    if (data.kind === 'token') {
      await revokeTokenForUser(userId, data.id)
      return { ok: true }
    }

    const [consents, accessTokens, refreshTokens] = await Promise.all([
      db
        .select({ id: schema.oauthConsent.id })
        .from(schema.oauthConsent)
        .where(
          and(
            eq(schema.oauthConsent.userId, userId),
            eq(schema.oauthConsent.clientId, data.id),
          ),
        )
        .limit(100)
        .catch(() => []),
      db
        .select({ id: schema.oauthAccessToken.id })
        .from(schema.oauthAccessToken)
        .where(
          and(
            eq(schema.oauthAccessToken.userId, userId),
            eq(schema.oauthAccessToken.clientId, data.id),
          ),
        )
        .limit(100)
        .catch(() => []),
      db
        .select({ id: schema.oauthRefreshToken.id })
        .from(schema.oauthRefreshToken)
        .where(
          and(
            eq(schema.oauthRefreshToken.userId, userId),
            eq(schema.oauthRefreshToken.clientId, data.id),
          ),
        )
        .limit(100)
        .catch(() => []),
    ])
    if (consents.length + accessTokens.length + refreshTokens.length === 0) {
      return { ok: false, error: 'MCP client not found.' }
    }

    const revokedAt = new Date()
    await Promise.all([
      db
        .delete(schema.oauthConsent)
        .where(
          and(
            eq(schema.oauthConsent.userId, userId),
            eq(schema.oauthConsent.clientId, data.id),
          ),
        )
        .catch(() => undefined),
      db
        .update(schema.oauthAccessToken)
        .set({ revoked: revokedAt })
        .where(
          and(
            eq(schema.oauthAccessToken.userId, userId),
            eq(schema.oauthAccessToken.clientId, data.id),
          ),
        )
        .catch(() => undefined),
      db
        .update(schema.oauthRefreshToken)
        .set({ revoked: revokedAt })
        .where(
          and(
            eq(schema.oauthRefreshToken.userId, userId),
            eq(schema.oauthRefreshToken.clientId, data.id),
          ),
        )
        .catch(() => undefined),
    ])
    return { ok: true }
  })
