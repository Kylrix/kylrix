import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { apiKeys, tokenGrants, workspaceMembers, workspaceObjects, workspaces } from './db/schema'
import { PAT_SCOPES } from './scopes'
import type { PatScope } from './scopes'
import {
  AET_MAX_ENVELOPE_CHARS,
  toBearerCredential,
  validateAetEnvelope,
  ZeroExposureError,
} from './zero-exposure'
import type { AetEnvelope } from './zero-exposure'

export { PAT_SCOPES }
export type { PatScope }

export const PAT_CATEGORIES = [
  'user_pat',
  'agent_provisioning_key',
  'agentic_pat',
  'workspace_pat',
  'punch_token',
  'agent_enclave_token',
  'collaborator_token',
] as const

export type PatCategory = (typeof PAT_CATEGORIES)[number]

const CATEGORY_PREFIX: Record<PatCategory, string> = {
  user_pat: 'kyl_pat_',
  agent_provisioning_key: 'kyl_apk_',
  agentic_pat: 'kyl_apat_',
  workspace_pat: 'kyl_wpat_',
  punch_token: 'kyl_punch_',
  agent_enclave_token: 'kyl_aet_',
  collaborator_token: 'kyl_ct_',
}

export function isPatCategory(value: unknown): value is PatCategory {
  return typeof value === 'string' && (PAT_CATEGORIES as readonly string[]).includes(value)
}

function asPatCategory(value: unknown): PatCategory {
  return isPatCategory(value) ? value : 'user_pat'
}

function parseMeta(raw: unknown): Record<string, unknown> {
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
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...(raw as Record<string, unknown>) }
  return {}
}

function safeParseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function normalizeScopes(raw: unknown): PatScope[] {
  let value: unknown[] = []
  if (Array.isArray(raw)) value = raw
  else if (typeof raw === 'string') {
    const parsed = safeParseJson(raw)
    value = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'string'
        ? parsed.split(',')
        : raw.split(',')
  }
  if (
    value.some((scope) => {
      const v = String(scope).trim().toLowerCase()
      return v === '*' || v === 'all' || v === 'full'
    })
  ) {
    return [...PAT_SCOPES]
  }
  const seen = new Set<PatScope>()
  for (const scope of value) {
    if (typeof scope === 'string' && (PAT_SCOPES as readonly string[]).includes(scope)) {
      seen.add(scope as PatScope)
    }
  }
  return [...seen]
}

export function scopesToPermissions(scopes: readonly PatScope[]): Record<string, string[]> {
  const permissions: Record<string, string[]> = {}
  for (const scope of scopes) {
    const [resource, ...rest] = scope.split(':')
    const field = rest.join(':')
    if (!resource || !field) continue
    const fields = permissions[resource] ?? []
    if (!fields.includes(field)) fields.push(field)
    permissions[resource] = fields
  }
  return permissions
}

function permissionsToScopes(raw: unknown): PatScope[] {
  if (typeof raw === 'string') return permissionsToScopes(safeParseJson(raw))
  if (Array.isArray(raw)) return normalizeScopes(raw)
  if (raw && typeof raw === 'object') {
    const scopes: string[] = []
    for (const [resource, fields] of Object.entries(raw as Record<string, unknown>)) {
      if (!Array.isArray(fields)) continue
      for (const field of fields) {
        if (typeof field === 'string') scopes.push(`${resource}:${field}`)
      }
    }
    return normalizeScopes(scopes)
  }
  return []
}

function toIsoDate(value: unknown): string | null {
  if (value == null) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = Math.abs(value) < 1e12 ? value * 1000 : value
    const parsed = new Date(ms)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  if (typeof value === 'string' && value.trim()) {
    if (/^-?\d+(?:\.\d+)?$/.test(value.trim())) return toIsoDate(Number(value))
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  return null
}

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length))
}

export type TokenGrantPermission = 'viewer' | 'editor' | 'admin'

export type TokenGrantResource = {
  resourceType: string
  resourceId: string
}

export type TokenGrantView = {
  id: string
  tokenId: string
  resourceType: string
  resourceId: string
  resources: TokenGrantResource[]
  permission: TokenGrantPermission
  createdAt: string
  expiresAt: string | null
  revokedAt: string | null
}

export type FirstPartyClientStamp = {
  kind: 'cli'
  clientType: string
  clientName: string
  pairingId: string
}

export type TokenView = {
  id: string
  name: string
  prefix: string
  category: PatCategory
  agentId: string | null
  workspaceId: string | null
  scopes: PatScope[]
  status: 'active' | 'revoked'
  expiresAt: string | null
  lastUsedAt: string | null
  createdAt: string | null
  grant: TokenGrantView | null
  firstPartyClient: FirstPartyClientStamp | null
}

export type CreatedToken = {
  token: string
  view: TokenView
}

export type TokenGrantBinding = {
  resourceType: string
  resourceId: string
  permission: TokenGrantPermission
  resources?: TokenGrantResource[]
}

let tokenSchemaReady: Promise<void> | null = null
let rateLimitCleanupReady: Promise<void> | null = null

async function tokenSchemaAlreadyPresent(): Promise<boolean> {
  const rows = await db.all<{ name: string }>(sql`
    SELECT name FROM sqlite_master
    WHERE type IN ('table', 'index')
      AND name IN (
        'api_keys', 'token_grants',
        'api_keys_reference_idx', 'api_keys_key_idx', 'api_keys_config_idx',
        'token_grants_owner_idx', 'token_grants_resource_idx'
      )
  `)
  const names = new Set(rows.map((row) => row.name))
  return [
    'api_keys',
    'token_grants',
    'api_keys_reference_idx',
    'api_keys_key_idx',
    'api_keys_config_idx',
    'token_grants_owner_idx',
    'token_grants_resource_idx',
  ].every((name) => names.has(name))
}

export function ensureTokenSchema(): Promise<void> {
  tokenSchemaReady ??= (async () => {
    if (!(await tokenSchemaAlreadyPresent())) {
      await db.run(sql`CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        config_id TEXT NOT NULL DEFAULT 'default',
        name TEXT,
        start TEXT,
        prefix TEXT,
        key TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        refill_interval INTEGER,
        refill_amount INTEGER,
        last_refill_at INTEGER,
        enabled INTEGER DEFAULT 1,
        rate_limit_enabled INTEGER DEFAULT 1,
        rate_limit_time_window INTEGER,
        rate_limit_max INTEGER,
        request_count INTEGER DEFAULT 0,
        remaining INTEGER,
        last_request INTEGER,
        expires_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        permissions TEXT,
        metadata TEXT
      )`)
      await db.run(sql`CREATE INDEX IF NOT EXISTS api_keys_reference_idx ON api_keys(reference_id)`)
      await db.run(sql`CREATE INDEX IF NOT EXISTS api_keys_key_idx ON api_keys(key)`)
      await db.run(sql`CREATE INDEX IF NOT EXISTS api_keys_config_idx ON api_keys(config_id)`)
      await db.run(sql`CREATE TABLE IF NOT EXISTS token_grants (
        id TEXT PRIMARY KEY,
        token_id TEXT NOT NULL UNIQUE REFERENCES api_keys(id) ON DELETE CASCADE,
        owner_id TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        resources TEXT,
        permission TEXT NOT NULL DEFAULT 'viewer',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        revoked_at TEXT
      )`)
      await db.run(sql`CREATE INDEX IF NOT EXISTS token_grants_owner_idx ON token_grants(owner_id)`)
      await db.run(
        sql`CREATE INDEX IF NOT EXISTS token_grants_resource_idx ON token_grants(resource_type, resource_id)`,
      )
    }
    const grantColumns = await db.all<{ name: string }>(sql`PRAGMA table_info(token_grants)`)
    if (!grantColumns.some((column) => column.name === 'resources')) {
      await db.run(sql`ALTER TABLE token_grants ADD COLUMN resources TEXT`)
    }
  })().catch((error) => {
    tokenSchemaReady = null
    throw error
  })
  if (!rateLimitCleanupReady) {
    rateLimitCleanupReady = tokenSchemaReady
      .then(async () => {
        try {
          await db.run(sql`UPDATE api_keys SET rate_limit_enabled = 0 WHERE rate_limit_enabled = 1`)
        } catch {
          // Non-fatal: per-token plugin limiter is disabled globally in auth config.
        }
      })
      .catch((error) => {
        rateLimitCleanupReady = null
        throw error
      })
  }
  return rateLimitCleanupReady
}

export const PAT_SCOPE_META: Record<PatScope, { label: string; danger?: boolean }> = {
  'profile:read': { label: 'Read profile' },
  'notes:read': { label: 'Read ideas' },
  'notes:write': { label: 'Write ideas' },
  'goals:read': { label: 'Read goals' },
  'goals:write': { label: 'Write goals' },
  'forms:read': { label: 'Read forms' },
  'forms:write': { label: 'Write forms' },
  'events:read': { label: 'Read events' },
  'events:write': { label: 'Write events' },
  'flows:read': { label: 'Read flows' },
  'flows:write': { label: 'Write flows' },
  'flows:install': { label: 'Install flows' },
  'vault:read': { label: 'Read vault metadata', danger: true },
  'vault:write': { label: 'Write vault', danger: true },
  'objects:read': { label: 'Read object links' },
  'objects:write': { label: 'Write object links' },
  'tools:execute': { label: 'Run tools', danger: true },
  'pats:read': { label: 'List access tokens' },
  'pats:write': { label: 'Create or revoke access tokens', danger: true },
  'workspaces:read': { label: 'Read workspaces' },
  'workspaces:write': { label: 'Write workspaces' },
  'collaborators:read': { label: 'Read collaborators, invites, and scoped keys' },
  'collaborators:write': { label: 'Invite, remove collaborators, and manage scoped keys', danger: true },
  'security:read': { label: 'Read Security Manager status and incidents' },
  'security:write': { label: 'Restrict, report, or remotely revoke keys', danger: true },
  'chats:read': { label: 'Read chats' },
  'chats:write': { label: 'Write chats', danger: true },
  'agents:read': { label: 'Read agent sessions' },
  'agents:write': { label: 'Write agent sessions' },
  'agents:harness': { label: 'Mirror CLI harness sessions', danger: true },
  'agents:provision': { label: 'Provision autonomous agents (zero user data access)' },
  'moments:read': { label: 'Read moments' },
  'moments:write': { label: 'Write moments' },
  'tags:read': { label: 'Read tags' },
  'tags:write': { label: 'Write tags' },
  'trash:read': { label: 'Read trashed items' },
  'trash:write': { label: 'Restore or purge trashed items', danger: true },
  'billing:read': { label: 'Read subscription, tier, and billing ledger' },
  'billing:write': { label: 'Create checkouts, redeem coupons, and upgrade plans', danger: true },
}

export function scopeCatalog() {
  return PAT_SCOPES.map((id) => ({
    id,
    label: PAT_SCOPE_META[id].label,
    danger: Boolean(PAT_SCOPE_META[id].danger),
  }))
}

function parseGrantResources(
  value: unknown,
  fallbackType: string,
  fallbackId: string,
): TokenGrantResource[] {
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) {
        const resources: TokenGrantResource[] = []
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue
          const record = item as Record<string, unknown>
          const resourceType = String(record.resourceType ?? '').trim()
          const resourceId = String(record.resourceId ?? '').trim()
          if (!resourceType || !resourceId) continue
          if (
            resources.some(
              (existing) =>
                existing.resourceType === resourceType && existing.resourceId === resourceId,
            )
          ) {
            continue
          }
          resources.push({ resourceType, resourceId })
        }
        if (resources.length > 0) return resources
      }
    } catch {
      // Fall back to the legacy single-object columns.
    }
  }
  return [{ resourceType: fallbackType, resourceId: fallbackId }]
}

function mapGrant(row: typeof tokenGrants.$inferSelect | undefined | null): TokenGrantView | null {
  if (!row) return null
  return {
    id: row.id,
    tokenId: row.tokenId,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    resources: parseGrantResources(row.resources, row.resourceType, row.resourceId),
    permission:
      row.permission === 'admin' ? 'admin' : row.permission === 'editor' ? 'editor' : 'viewer',
    createdAt: row.createdAt,
    expiresAt: row.expiresAt ?? null,
    revokedAt: row.revokedAt ?? null,
  }
}

export function isGrantActive(grant: TokenGrantView | null | undefined): boolean {
  if (!grant) return false
  if (grant.revokedAt) return false
  if (grant.expiresAt && Date.parse(grant.expiresAt) <= Date.now()) return false
  return true
}

function toView(
  row: {
    id: string
    name?: string | null
    prefix?: string | null
    start?: string | null
    permissions?: unknown
    metadata?: unknown
    enabled?: boolean | null
    expiresAt?: unknown
    lastRequest?: unknown
    createdAt?: unknown
  },
  grant?: TokenGrantView | null,
): TokenView {
  const meta = parseMeta(row.metadata)
  return {
    id: row.id,
    name: row.name ?? '',
    prefix: row.prefix ?? row.start ?? '',
    category: asPatCategory(meta.category),
    agentId: typeof meta.agentId === 'string' && meta.agentId ? meta.agentId : null,
    workspaceId: typeof meta.workspaceId === 'string' && meta.workspaceId ? meta.workspaceId : null,
    scopes: permissionsToScopes(row.permissions),
    status: row.enabled === false ? 'revoked' : 'active',
    expiresAt: toIsoDate(row.expiresAt),
    lastUsedAt: toIsoDate(row.lastRequest),
    createdAt: toIsoDate(row.createdAt),
    grant: grant ?? null,
    firstPartyClient: parseFirstPartyClient(meta.firstPartyClient),
  }
}

export type FirstPartyCliSession = {
  id: string
  name: string
  clientType: string
  pairingId: string | null
  createdAt: string | null
  lastUsedAt: string | null
  expiresAt: string | null
}

export async function listFirstPartyClientsForUser(
  userId: string,
): Promise<FirstPartyCliSession[]> {
  await ensureTokenSchema()
  const rows = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      metadata: apiKeys.metadata,
      enabled: apiKeys.enabled,
      expiresAt: apiKeys.expiresAt,
      lastRequest: apiKeys.lastRequest,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.referenceId, userId))
    .orderBy(desc(apiKeys.createdAt))
    .limit(100)

  const sessions: FirstPartyCliSession[] = []
  for (const row of rows) {
    if (row.enabled === false) continue
    const expiresAt = toIsoDate(row.expiresAt)
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) continue
    const meta = parseMeta(row.metadata)
    const stamp = parseFirstPartyClient(meta.firstPartyClient)
    const rawName = String(row.name ?? '').trim()
    const legacyGrant = !stamp && /\s\(Punch Grant\)$/.test(rawName)
    if (!stamp && !legacyGrant) continue
    const displayName = stamp?.clientName || rawName.replace(/\s\(Punch Grant\)$/, '') || 'Kylrix CLI'
    sessions.push({
      id: row.id,
      name: displayName,
      clientType: stamp?.clientType || 'cli',
      pairingId: stamp?.pairingId ?? null,
      createdAt: toIsoDate(row.createdAt),
      lastUsedAt: toIsoDate(row.lastRequest),
      expiresAt,
    })
  }
  return sessions
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export async function getTokenGrantByTokenId(tokenId: string): Promise<TokenGrantView | null> {
  await ensureTokenSchema()
  const rows = await db
    .select()
    .from(tokenGrants)
    .where(eq(tokenGrants.tokenId, tokenId))
    .limit(1)
  return mapGrant(rows.at(0))
}

async function grantsByTokenIds(ids: string[]): Promise<Map<string, TokenGrantView>> {
  if (ids.length === 0) return new Map()
  const rows = await db.select().from(tokenGrants).where(inArray(tokenGrants.tokenId, ids))
  const map = new Map<string, TokenGrantView>()
  for (const row of rows) {
    const grant = mapGrant(row)
    if (grant) map.set(row.tokenId, grant)
  }
  return map
}

export async function listTokensForUser(userId: string): Promise<TokenView[]> {
  await ensureTokenSchema()
  const rows = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.referenceId, userId))
    .orderBy(desc(apiKeys.createdAt))
    .limit(100)
  const grants = await grantsByTokenIds(rows.map((row) => row.id))
  return rows.map((row) => toView(row, grants.get(row.id) ?? null))
}

export async function getOwnedToken(userId: string, tokenId: string): Promise<TokenView | null> {
  await ensureTokenSchema()
  const rows = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.id, tokenId), eq(apiKeys.referenceId, userId)))
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  const grant = await getTokenGrantByTokenId(row.id)
  return toView(row, grant)
}

export async function getTokenViewById(tokenId: string): Promise<TokenView | null> {
  await ensureTokenSchema()
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.id, tokenId)).limit(1)
  const row = rows.at(0)
  if (!row) return null
  const grant = await getTokenGrantByTokenId(row.id)
  return toView(row, grant)
}

const TOKEN_REFRESH_HINT = 'New scopes apply on the next request with this same token (no re-mint).'

function tokenError(message: string, status: number, code?: string) {
  const err = new Error(message) as Error & { status: number; code?: string }
  err.status = status
  if (code) err.code = code
  return err
}

function pluginError(error: unknown, fallback: string, status = 400) {
  const record = error as { message?: unknown; statusCode?: unknown; status?: unknown; body?: { message?: unknown } } | null
  const message =
    typeof record?.body?.message === 'string'
      ? record.body.message
      : typeof record?.message === 'string' && record.message
        ? record.message
        : fallback
  const code =
    typeof record?.statusCode === 'number'
      ? record.statusCode
      : typeof record?.status === 'number'
        ? record.status
        : status
  return tokenError(message, code)
}

export async function updateTokenScopesForUser(
  userId: string,
  tokenId: string,
  rawScopes: unknown,
  mode: 'grant' | 'replace' = 'replace',
): Promise<{ pat: TokenView; scopes: PatScope[]; hint: string }> {
  await ensureTokenSchema()
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.id, tokenId)).limit(1)
  const row = rows.at(0)
  if (!row) throw tokenError('Token not found', 404)
  if (row.referenceId !== userId) throw tokenError('Forbidden', 403)
  if (!row.enabled) throw tokenError('Token is revoked', 400)
  const meta = parseMeta(row.metadata)
  if (meta.category === 'collaborator_token' || (await getTokenGrantByTokenId(tokenId))) {
    throw tokenError('Scoped keys keep the permissions of their object scope', 403)
  }

  const incoming = normalizeScopes(rawScopes)
  if (incoming.length === 0) throw tokenError('Select at least one permission', 400)

  const current = permissionsToScopes(row.permissions)
  const next = mode === 'grant' ? normalizeScopes([...current, ...incoming]) : incoming
  const held = new Set<string>(current)
  if (next.some((scope) => !held.has(scope))) {
    throw tokenError('A token cannot grant permissions it does not already hold', 403)
  }
  try {
    await auth.api.updateApiKey({
      body: {
        keyId: tokenId,
        userId,
        permissions: scopesToPermissions(next),
      },
    })
  } catch (error) {
    throw pluginError(error, 'Could not update token permissions')
  }
  const pat = await getOwnedToken(userId, tokenId)
  if (!pat) throw tokenError('Token not found', 404)
  return { pat, scopes: pat.scopes, hint: TOKEN_REFRESH_HINT }
}

export async function updateCollaboratorGrantForUser(
  userId: string,
  tokenId: string,
  permission: TokenGrantPermission,
  scopes: readonly PatScope[],
): Promise<TokenView> {
  await ensureTokenSchema()
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.id, tokenId)).limit(1)
  const row = rows.at(0)
  if (!row) throw tokenError('Token not found', 404)
  if (row.referenceId !== userId) throw tokenError('Forbidden', 403)
  if (!row.enabled) throw tokenError('Token is revoked', 400)
  const meta = parseMeta(row.metadata)
  const grant = await getTokenGrantByTokenId(tokenId)
  if (meta.category !== 'collaborator_token' || !grant) {
    throw tokenError('Scoped key not found', 404)
  }
  if (!isGrantActive(grant)) {
    throw tokenError('This scoped key is no longer active', 400)
  }
  if (scopes.length === 0) throw tokenError('Access must be read, write, or admin', 400)
  try {
    await auth.api.updateApiKey({
      body: {
        keyId: tokenId,
        userId,
        permissions: scopesToPermissions(scopes),
      },
    })
  } catch (error) {
    throw pluginError(error, 'Could not update scoped key access')
  }
  await db
    .update(tokenGrants)
    .set({ permission })
    .where(eq(tokenGrants.tokenId, tokenId))
  const updated = await getOwnedToken(userId, tokenId)
  if (!updated) throw tokenError('Token not found', 404)
  return updated
}

export const listTokens = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TokenView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return listTokensForUser(userId)
  },
)

export type CreateTokenInput = {
  name?: unknown
  scopes?: unknown
  expiresInDays?: unknown
  expiresAt?: unknown
  keyCategory?: unknown
  agentId?: unknown
  aetEnvelope?: unknown
  workspaceId?: unknown
  firstPartyClient?: unknown
}

function parseFirstPartyClient(value: unknown): FirstPartyClientStamp | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record.kind !== 'cli') return null
  const clientName = String(record.clientName ?? '').trim().slice(0, 120)
  const clientType = String(record.clientType ?? '').trim().toLowerCase().slice(0, 40)
  const pairingId = String(record.pairingId ?? '').trim().slice(0, 160)
  if (!clientType || !pairingId) return null
  return {
    kind: 'cli',
    clientType,
    clientName: clientName || 'Kylrix CLI',
    pairingId,
  }
}

type PluginKeyResult = {
  id: string
  referenceId?: string | null
  name?: string | null
  prefix?: string | null
  start?: string | null
  key?: string
  permissions?: unknown
  metadata?: unknown
  enabled?: boolean
  expiresAt?: unknown
  lastRequest?: unknown
  createdAt?: unknown
}

export async function mintScopedTokenForUser(
  userId: string,
  input: CreateTokenInput,
  grantBinding?: TokenGrantBinding | null,
): Promise<CreatedToken> {
  await ensureTokenSchema()
  const name = String(input.name ?? '').trim().slice(0, 160)
  if (!name) throw tokenError('Give the token a name', 400)
  const category: PatCategory = isPatCategory(input.keyCategory) ? input.keyCategory : 'user_pat'
  if (category === 'collaborator_token' && !grantBinding) {
    throw tokenError('A scoped key needs at least one object', 400)
  }
  if (category !== 'collaborator_token' && grantBinding) {
    throw tokenError('Only scoped keys can carry object scopes', 400)
  }
  const grantResources: TokenGrantResource[] = grantBinding
    ? (() => {
        const raw =
          Array.isArray(grantBinding.resources) && grantBinding.resources.length > 0
            ? grantBinding.resources
            : [{ resourceType: grantBinding.resourceType, resourceId: grantBinding.resourceId }]
        const list: TokenGrantResource[] = []
        for (const item of raw) {
          const resourceType = String(item.resourceType).trim()
          const resourceId = String(item.resourceId).trim()
          if (!resourceType || !resourceId) continue
          if (
            list.some(
              (existing) =>
                existing.resourceType === resourceType && existing.resourceId === resourceId,
            )
          ) {
            continue
          }
          list.push({ resourceType, resourceId })
        }
        return list
      })()
    : []
  if (category === 'collaborator_token' && grantResources.length === 0) {
    throw tokenError('A scoped key needs at least one object', 400)
  }
  const scopes = normalizeScopes(input.scopes)
  if (scopes.length === 0) throw tokenError('Select at least one permission', 400)

  let aet: AetEnvelope | null = null
  if (category === 'agent_enclave_token') {
    if (input.aetEnvelope == null) throw tokenError('An agent key needs its unlock envelope', 400)
    const serialized = JSON.stringify(input.aetEnvelope)
    if (serialized.length > AET_MAX_ENVELOPE_CHARS) {
      throw tokenError('Agent key envelope is too large', 400)
    }
    aet = validateAetEnvelope(input.aetEnvelope)
  } else if (input.aetEnvelope !== undefined) {
    throw tokenError('An unlock envelope is only valid for agent keys', 400)
  }

  const agentId =
    typeof input.agentId === 'string' && input.agentId.trim() ? input.agentId.trim() : null
  const workspaceId =
    typeof input.workspaceId === 'string' && input.workspaceId.trim()
      ? input.workspaceId.trim()
      : null
  if (workspaceId) {
    const ownedRows = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.id, workspaceId),
          or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)),
        ),
      )
      .limit(1)
    if (!ownedRows.at(0)) {
      const memberRows = await db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
        )
        .limit(1)
      if (!memberRows.at(0)) throw tokenError('You do not have access to this workspace', 403)
    }
  }

  const expiresInDays = Number(input.expiresInDays) || 0
  const explicitExpiry = input.expiresAt != null ? new Date(String(input.expiresAt)) : null
  const now = new Date()
  if (explicitExpiry && Number.isNaN(explicitExpiry.getTime())) {
    throw tokenError('Expiry date is invalid', 400)
  }
  const expiresAt =
    explicitExpiry ??
    (expiresInDays > 0 ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000) : null)
  if (expiresAt && expiresAt.getTime() <= now.getTime()) {
    throw tokenError('Expiry must be in the future', 400)
  }
  if (expiresAt) {
    const days = (expiresAt.getTime() - now.getTime()) / 86_400_000
    if (days > 3650) throw tokenError('Expiry is too far in the future', 400)
  }
  const expiresIn = expiresAt ? Math.max(1, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)) : undefined

  const shortPrefix =
    category === 'agent_enclave_token'
      ? [...randomBytes(4)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      : base64url(randomBytes(6)).slice(0, 8)
  const prefix = `${CATEGORY_PREFIX[category]}${shortPrefix}_`

  const metadata: Record<string, unknown> = { category }
  if (agentId) metadata.agentId = agentId
  if (workspaceId) metadata.workspaceId = workspaceId
  if (aet) metadata.aet = aet
  const firstPartyClient = parseFirstPartyClient(input.firstPartyClient)
  if (firstPartyClient) metadata.firstPartyClient = firstPartyClient

  let created: PluginKeyResult
  try {
    created = await auth.api.createApiKey({
      body: {
        name,
        prefix,
        userId,
        permissions: scopesToPermissions(scopes),
        metadata,
        rateLimitEnabled: false,
        ...(expiresIn ? { expiresIn } : {}),
      },
    })
  } catch (error) {
    throw pluginError(error, 'Could not create token')
  }
  if (typeof created.id !== 'string' || typeof created.key !== 'string') {
    throw tokenError('Could not create token', 500)
  }

  let grant: TokenGrantView | null = null
  if (grantBinding) {
    const grantId = ulid()
    const primary = grantResources[0]
    const grantRow = {
      id: grantId,
      tokenId: created.id,
      ownerId: userId,
      resourceType: primary.resourceType,
      resourceId: primary.resourceId,
      resources: JSON.stringify(grantResources),
      permission: grantBinding.permission,
      createdBy: userId,
      createdAt: now.toISOString(),
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      revokedAt: null,
    }
    try {
      await db.insert(tokenGrants).values(grantRow)
    } catch (error) {
      await auth.api
        .updateApiKey({ body: { keyId: created.id, userId, enabled: false } })
        .catch(() => undefined)
      throw error
    }
    grant = mapGrant(grantRow)
  }

  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: ulid(),
      workspaceId,
      entityKind: 'pat',
      entityId: created.id,
      userId,
      createdAt: now.toISOString(),
    })
  }

  return {
    token: created.key,
    view: toView(created, grant),
  }
}

export async function createTokenForUser(
  userId: string,
  input: CreateTokenInput,
): Promise<CreatedToken> {
  if (input.keyCategory === 'collaborator_token') {
    throw tokenError('Scoped keys are created for specific objects', 400)
  }
  return mintScopedTokenForUser(userId, input, null)
}

export const createToken = createServerFn({ method: 'POST' })
  .validator(
    (input: { name?: string; scopes?: unknown; expiresInDays?: number }) => ({
      name: String(input.name ?? '').trim().slice(0, 160),
      scopes: normalizeScopes(input.scopes),
      expiresInDays: Number(input.expiresInDays) || 0,
    }),
  )
  .handler(async ({ data }): Promise<CreatedToken> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a token')
    return createTokenForUser(userId, data)
  })

export async function revokeTokenForUser(userId: string, id: string) {
  await ensureTokenSchema()
  const rows = await db
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(and(eq(apiKeys.id, id), eq(apiKeys.referenceId, userId)))
    .limit(1)
  if (rows.length === 0) return { ok: true }
  try {
    await auth.api.updateApiKey({ body: { keyId: id, userId, enabled: false } })
  } catch (error) {
    throw pluginError(error, 'Could not revoke token')
  }
  await db
    .update(tokenGrants)
    .set({ revokedAt: new Date().toISOString() })
    .where(and(eq(tokenGrants.tokenId, id), isNull(tokenGrants.revokedAt)))
  return { ok: true }
}

export async function revokeWorkspaceAccessTokensForUser(
  userId: string,
  workspaceId: string,
  objectIds: readonly string[] = [],
): Promise<void> {
  if (!userId || !workspaceId) return
  try {
    await ensureTokenSchema()
  } catch {
    return
  }
  const resourceIds = new Set([workspaceId, ...objectIds.filter(Boolean)])
  const rows = await db
    .select({ id: apiKeys.id, metadata: apiKeys.metadata })
    .from(apiKeys)
    .where(and(eq(apiKeys.referenceId, userId), eq(apiKeys.enabled, true)))
    .limit(1000)
  const tokenIds = rows.map((row) => row.id)
  const tokenSet = new Set(tokenIds)
  const grantRows =
    tokenIds.length > 0
      ? await db
          .select({
            tokenId: tokenGrants.tokenId,
            resourceId: tokenGrants.resourceId,
            resources: tokenGrants.resources,
          })
          .from(tokenGrants)
          .where(and(inArray(tokenGrants.tokenId, tokenIds), isNull(tokenGrants.revokedAt)))
          .limit(2000)
      : []
  const revokeIds = new Set<string>()
  for (const row of rows) {
    const meta = parseMeta(row.metadata)
    if (meta.workspaceId === workspaceId) revokeIds.add(row.id)
  }
  for (const grant of grantRows) {
    if (resourceIds.has(grant.resourceId)) {
      revokeIds.add(grant.tokenId)
      continue
    }
    if (grant.resources) {
      try {
        const parsed: unknown = JSON.parse(grant.resources)
        if (
          Array.isArray(parsed) &&
          parsed.some((entry) => {
            if (!entry || typeof entry !== 'object') return false
            const id = (entry as { resourceId?: unknown }).resourceId
            return typeof id === 'string' && resourceIds.has(id)
          })
        ) {
          revokeIds.add(grant.tokenId)
        }
      } catch {
        /* ignore malformed grant resources */
      }
    }
  }
  for (const tokenId of revokeIds) {
    if (!tokenSet.has(tokenId)) continue
    try {
      await auth.api.updateApiKey({ body: { keyId: tokenId, userId, enabled: false } })
    } catch {
      /* best effort */
    }
  }
  if (revokeIds.size > 0) {
    try {
      await db
        .update(tokenGrants)
        .set({ revokedAt: new Date().toISOString() })
        .where(
          and(
            inArray(tokenGrants.tokenId, Array.from(revokeIds)),
            isNull(tokenGrants.revokedAt),
          ),
        )
    } catch {
      /* best effort */
    }
  }
}

export const revokeToken = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to revoke tokens')
    return revokeTokenForUser(userId, data.id)
  })

export type BearerAuth = {
  userId: string
  scopes: PatScope[]
  tokenId: string
  category?: PatCategory | null
  agentId?: string | null
  workspaceId?: string | null
  kind?: 'pat' | 'oauth' | null
  grant?: TokenGrantView | null
}

export class TokenRateLimitError extends Error {
  status: number
  code: string
  retryAfter: number | null
  constructor(message: string, code = 'RATE_LIMITED', retryAfter: number | null = null) {
    super(message)
    this.status = 429
    this.code = code
    this.retryAfter = retryAfter
  }
}

type PluginVerifyResult = {
  valid?: boolean
  error?: { message?: string; code?: string; details?: { tryAgainIn?: unknown } } | null
  key?: PluginKeyResult | null
}

function rateLimitRetryAfter(raw: unknown): number | null {
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.max(1, Math.ceil(value / 1000))
}

export async function verifyBearer(rawToken: string): Promise<BearerAuth | null> {
  await ensureTokenSchema()
  const token = toBearerCredential(rawToken)
  if (!token) return null

  let result: PluginVerifyResult
  try {
    result = (await auth.api.verifyApiKey({ body: { key: token } })) as PluginVerifyResult
  } catch (error) {
    const record = error as {
      statusCode?: unknown
      status?: unknown
      code?: unknown
      message?: unknown
      body?: {
        code?: unknown
        message?: unknown
        tryAgainIn?: unknown
        details?: { tryAgainIn?: unknown }
      }
    } | null
    const code =
      typeof record?.body?.code === 'string'
        ? record.body.code
        : typeof record?.code === 'string'
          ? record.code
          : ''
    if (code === 'RATE_LIMITED' || code === 'USAGE_EXCEEDED') {
      throw new TokenRateLimitError(
        typeof record?.body?.message === 'string'
          ? record.body.message
          : 'Too many requests. Try again shortly.',
        code,
        rateLimitRetryAfter(record?.body?.tryAgainIn ?? record?.body?.details?.tryAgainIn),
      )
    }
    return null
  }
  if (!result.valid || !result.key) {
    const code = result.error?.code ?? ''
    if (code === 'RATE_LIMITED' || code === 'USAGE_EXCEEDED') {
      throw new TokenRateLimitError(
        result.error?.message || 'Too many requests. Try again shortly.',
        code,
        rateLimitRetryAfter(result.error?.details?.tryAgainIn),
      )
    }
    return null
  }

  const row = result.key
  if (!row.referenceId || row.enabled === false) return null
  const expiresAt = toIsoDate(row.expiresAt)
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) return null
  const meta = parseMeta(row.metadata)
  const category = asPatCategory(meta.category)
  let grant: TokenGrantView | null = null
  if (category === 'collaborator_token') {
    grant = await getTokenGrantByTokenId(row.id)
    if (!isGrantActive(grant)) return null
  }

  return {
    userId: row.referenceId ?? '',
    scopes: permissionsToScopes(row.permissions),
    tokenId: row.id,
    category,
    agentId: typeof meta.agentId === 'string' && meta.agentId ? meta.agentId : null,
    workspaceId: typeof meta.workspaceId === 'string' && meta.workspaceId ? meta.workspaceId : null,
    kind: 'pat',
    grant,
  }
}

export type EnclaveEnvelopeView = {
  envelope: unknown
  scopes: PatScope[]
  expiresAt: string | null
}

/** Serves the stored unlock envelope to the authenticating agent key only. */
export async function getEnclaveEnvelopeForPat(
  userId: string,
  patId: string,
): Promise<EnclaveEnvelopeView> {
  await ensureTokenSchema()
  const rows = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.id, patId), eq(apiKeys.referenceId, userId)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw tokenError('Token not found', 404)
  const meta = parseMeta(row.metadata)
  if (asPatCategory(meta.category) !== 'agent_enclave_token') {
    throw tokenError('This endpoint requires an agent key', 403)
  }
  const envelope = meta.aet
  if (!envelope || typeof envelope !== 'object') {
    throw tokenError('Agent key envelope is missing', 404)
  }
  return {
    envelope,
    scopes: permissionsToScopes(row.permissions),
    expiresAt: toIsoDate(row.expiresAt),
  }
}

export { ZeroExposureError }
