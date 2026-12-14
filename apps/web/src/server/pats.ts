import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { apikey, workspaceObjects } from './db/schema'
import { PAT_SCOPES } from './scopes'
import type { PatScope } from './scopes'
import {
  AET_BEARER_REGEX,
  AET_MAX_ENVELOPE_CHARS,
  toBearerCredential,
  validateAetEnvelope,
  ZeroKnowledgeError,
} from './zero-knowledge'
import type { AetEnvelope } from './zero-knowledge'

export { PAT_SCOPES }
export type { PatScope }

export const PAT_CATEGORIES = [
  'user_pat',
  'agent_provisioning_key',
  'agentic_pat',
  'workspace_pat',
  'punch_token',
  'agent_enclave_token',
] as const

export type PatCategory = (typeof PAT_CATEGORIES)[number]

const CATEGORY_PREFIX: Record<PatCategory, string> = {
  user_pat: 'kyl_pat_',
  agent_provisioning_key: 'kyl_apk_',
  agentic_pat: 'kyl_apat_',
  workspace_pat: 'kyl_wpat_',
  punch_token: 'kyl_punch_',
  agent_enclave_token: 'kyl_aet_',
}

export function isPatCategory(value: unknown): value is PatCategory {
  return typeof value === 'string' && (PAT_CATEGORIES as readonly string[]).includes(value)
}

function asPatCategory(value: string | null): PatCategory {
  return isPatCategory(value) ? value : 'user_pat'
}

function formatPatToken(category: PatCategory, prefix: string, secret: string): string {
  return `${CATEGORY_PREFIX[category]}${prefix}_${secret}`
}

function parseMeta(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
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
  'collaborators:read': { label: 'Read collaborators and invites' },
  'collaborators:write': { label: 'Invite and remove collaborators', danger: true },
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

export type TokenView = {
  id: string
  name: string
  prefix: string
  category: PatCategory
  agentId: string | null
  scopes: PatScope[]
  status: 'active' | 'revoked'
  expiresAt: string | null
  lastUsedAt: string | null
  createdAt: string | null
}

export type CreatedToken = {
  token: string
  view: TokenView
}

const VERIFY_CACHE_TTL = 60_000

const verifyCache = new Map<
  string,
  {
    userId: string
    scopes: PatScope[]
    tokenId: string
    category: PatCategory | null
    agentId: string | null
    workspaceId: string | null
    ts: number
  }
>()

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export function normalizeScopes(raw: unknown): PatScope[] {
  const value = Array.isArray(raw) ? raw : typeof raw === 'string' ? safeParseArray(raw) : []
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

function safeParseArray(raw: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed
    if (typeof parsed === 'string') return parsed.split(',')
    return []
  } catch {
    return raw.split(',')
  }
}

function parseStoredScopes(raw: string | null): PatScope[] {
  return normalizeScopes(raw)
}

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length))
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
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

function toView(row: {
  id: string
  name: string | null
  prefix: string | null
  start: string | null
  permissions: string | null
  metadata: string | null
  category: string | null
  enabled: boolean | null
  expiresAt: Date | null
  lastUsedAt: Date | null
  createdAt: Date
}): TokenView {
  const meta = parseMeta(row.metadata)
  return {
    id: row.id,
    name: row.name ?? '',
    prefix: row.prefix ?? row.start ?? '',
    category: asPatCategory(row.category),
    agentId: typeof meta?.agentId === 'string' && meta.agentId ? meta.agentId : null,
    scopes: parseStoredScopes(row.permissions),
    status: row.enabled ? 'active' : 'revoked',
    expiresAt: toIsoDate(row.expiresAt),
    lastUsedAt: toIsoDate(row.lastUsedAt),
    createdAt: toIsoDate(row.createdAt),
  }
}

export async function listTokensForUser(userId: string): Promise<TokenView[]> {
  const rows = await db
    .select()
    .from(apikey)
    .where(eq(apikey.userId, userId))
    .orderBy(desc(apikey.createdAt))
    .limit(100)
  return rows.map((row) => toView(row))
}

export async function getOwnedToken(userId: string, tokenId: string): Promise<TokenView | null> {
  const rows = await db
    .select()
    .from(apikey)
    .where(and(eq(apikey.id, tokenId), eq(apikey.userId, userId)))
    .limit(1)
  const row = rows.at(0)
  return row ? toView(row) : null
}

const TOKEN_REFRESH_HINT = 'New scopes apply on the next request with this same token (no re-mint).'

function invalidateVerifyCacheForToken(tokenId: string) {
  for (const [hash, entry] of verifyCache) {
    if (entry.tokenId === tokenId) verifyCache.delete(hash)
  }
}

function tokenError(message: string, status: number) {
  const err = new Error(message) as Error & { status: number }
  err.status = status
  return err
}

export async function updateTokenScopesForUser(
  userId: string,
  tokenId: string,
  rawScopes: unknown,
  mode: 'grant' | 'replace' = 'replace',
): Promise<{ pat: TokenView; scopes: PatScope[]; hint: string }> {
  const rows = await db
    .select()
    .from(apikey)
    .where(eq(apikey.id, tokenId))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw tokenError('Token not found', 404)
  if (row.userId !== userId) throw tokenError('Forbidden', 403)
  if (!row.enabled) throw tokenError('Token is revoked', 400)

  const incoming = normalizeScopes(rawScopes)
  if (incoming.length === 0) throw tokenError('Select at least one permission', 400)

  const current = parseStoredScopes(row.permissions)
  const next = mode === 'grant' ? normalizeScopes([...current, ...incoming]) : incoming
  const now = new Date()

  await db
    .update(apikey)
    .set({ permissions: JSON.stringify(next), updatedAt: now })
    .where(eq(apikey.id, tokenId))
  invalidateVerifyCacheForToken(tokenId)

  const pat: TokenView = {
    ...toView(row),
    scopes: next,
  }
  return { pat, scopes: next, hint: TOKEN_REFRESH_HINT }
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
}

export async function createTokenForUser(
  userId: string,
  input: CreateTokenInput,
): Promise<CreatedToken> {
  const name = String(input.name ?? '').trim().slice(0, 128)
  if (!name) throw new Error('Give the token a name')
  const category: PatCategory = isPatCategory(input.keyCategory) ? input.keyCategory : 'user_pat'
  const scopes = normalizeScopes(input.scopes)
  if (scopes.length === 0) throw new Error('Select at least one permission')

  let aet: AetEnvelope | null = null
  if (category === 'agent_enclave_token') {
    if (input.aetEnvelope == null) throw new Error('An agent key needs its unlock envelope')
    const serialized = JSON.stringify(input.aetEnvelope)
    if (serialized.length > AET_MAX_ENVELOPE_CHARS) throw new Error('Agent key envelope is too large')
    aet = validateAetEnvelope(input.aetEnvelope)
  } else if (input.aetEnvelope !== undefined) {
    throw new Error('An unlock envelope is only valid for agent keys')
  }

  const agentId =
    typeof input.agentId === 'string' && input.agentId.trim() ? input.agentId.trim() : null
  const workspaceId =
    typeof input.workspaceId === 'string' && input.workspaceId.trim() ? input.workspaceId.trim() : null

  const expiresInDays = Number(input.expiresInDays) || 0
  const explicitExpiry = input.expiresAt != null ? new Date(String(input.expiresAt)) : null
  const now = new Date()

  const id = `pat_${base64url(randomBytes(12))}`
  const prefix =
    category === 'agent_enclave_token'
      ? [...randomBytes(4)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      : base64url(randomBytes(6)).slice(0, 8)
  const secret = base64url(randomBytes(24))
  const token = formatPatToken(category, prefix, secret)
  const keyHash = await sha256Hex(token)

  const expiresAt =
    explicitExpiry && !Number.isNaN(explicitExpiry.getTime())
      ? explicitExpiry
      : expiresInDays > 0
        ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000)
        : null

  const metaPayload: Record<string, unknown> = {}
  if (agentId) metaPayload.agentId = agentId
  if (aet) metaPayload.aet = aet
  const metadata = Object.keys(metaPayload).length > 0 ? JSON.stringify(metaPayload) : null

  await db.insert(apikey).values({
    id,
    name,
    start: prefix,
    prefix,
    key: keyHash,
    userId,
    enabled: true,
    expiresAt,
    createdAt: now,
    updatedAt: now,
    permissions: JSON.stringify(scopes),
    metadata,
    category,
    workspaceId,
    isWorkspace: Boolean(workspaceId),
  })

  if (workspaceId) {
    await db.insert(workspaceObjects).values({
      id: crypto.randomUUID(),
      workspaceId,
      entityKind: 'pat',
      entityId: id,
      userId,
      createdAt: now.toISOString(),
    })
  }

  return {
    token,
    view: {
      id,
      name,
      prefix,
      category,
      agentId,
      scopes,
      status: 'active',
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      lastUsedAt: null,
      createdAt: now.toISOString(),
    },
  }
}

export const createToken = createServerFn({ method: 'POST' })
  .validator(
    (input: { name?: string; scopes?: unknown; expiresInDays?: number }) => ({
      name: String(input.name ?? '').trim().slice(0, 128),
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
  await db
    .update(apikey)
    .set({ enabled: false, updatedAt: new Date() })
    .where(and(eq(apikey.id, id), eq(apikey.userId, userId)))
  return { ok: true }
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
}

type ParsedToken = { prefix: string; token: string; category: PatCategory }

function parseToken(raw: string): ParsedToken | null {
  const bearer = toBearerCredential(raw)
  if (!bearer) return null

  if (bearer.startsWith(CATEGORY_PREFIX.agent_enclave_token)) {
    const match = AET_BEARER_REGEX.exec(bearer)
    if (!match) return null
    return { prefix: match[1], token: bearer, category: 'agent_enclave_token' }
  }
  if (bearer.includes('.')) return null

  let category: PatCategory = 'user_pat'
  let rest: string
  const prefixed = (Object.entries(CATEGORY_PREFIX) as [PatCategory, string][]).find(
    ([kind, prefix]) => kind !== 'agent_enclave_token' && bearer.startsWith(prefix),
  )
  if (prefixed) {
    category = prefixed[0]
    rest = bearer.slice(prefixed[1].length)
  } else if (bearer.startsWith('pat_')) {
    rest = bearer.slice(4)
  } else {
    return null
  }

  const idx = rest.indexOf('_')
  if (idx < 4) return null
  if (rest.length <= idx + 8) return null
  return { prefix: rest.slice(0, idx), token: bearer, category }
}

export async function verifyBearer(rawToken: string): Promise<BearerAuth | null> {
  const parsed = parseToken(rawToken)
  if (!parsed) return null
  const hash = await sha256Hex(parsed.token)

  const cached = verifyCache.get(hash)
  if (cached && Date.now() - cached.ts < VERIFY_CACHE_TTL) {
    return {
      userId: cached.userId,
      scopes: cached.scopes,
      tokenId: cached.tokenId,
      category: cached.category,
      agentId: cached.agentId,
      workspaceId: cached.workspaceId,
      kind: 'pat',
    }
  }

  const rows = await db
    .select()
    .from(apikey)
    .where(
      and(
        or(eq(apikey.prefix, parsed.prefix), eq(apikey.start, parsed.prefix)),
        eq(apikey.enabled, true),
        eq(apikey.category, parsed.category),
      ),
    )
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  if (!constantTimeEqual(hash, row.key)) return null
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null

  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 5 * 60 * 1000) {
    void db
      .update(apikey)
      .set({ lastUsedAt: new Date() })
      .where(eq(apikey.id, row.id))
      .catch(() => null)
  }

  const meta = parseMeta(row.metadata)
  const result: BearerAuth = {
    userId: row.userId,
    scopes: parseStoredScopes(row.permissions),
    tokenId: row.id,
    category: asPatCategory(row.category),
    agentId: typeof meta?.agentId === 'string' && meta.agentId ? meta.agentId : null,
    workspaceId: row.workspaceId ?? null,
    kind: 'pat',
  }
  verifyCache.set(hash, {
    userId: result.userId,
    scopes: result.scopes,
    tokenId: result.tokenId,
    category: result.category ?? null,
    agentId: result.agentId ?? null,
    workspaceId: result.workspaceId ?? null,
    ts: Date.now(),
  })
  return result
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
  const rows = await db
    .select()
    .from(apikey)
    .where(and(eq(apikey.id, patId), eq(apikey.userId, userId)))
    .limit(1)
  const row = rows.at(0)
  if (!row) throw tokenError('Token not found', 404)
  if (asPatCategory(row.category) !== 'agent_enclave_token') {
    throw tokenError('This endpoint requires an agent key', 403)
  }
  const envelope = parseMeta(row.metadata)?.aet
  if (!envelope || typeof envelope !== 'object') {
    throw tokenError('Agent key envelope is missing', 404)
  }
  return {
    envelope,
    scopes: parseStoredScopes(row.permissions),
    expiresAt: toIsoDate(row.expiresAt),
  }
}

export { ZeroKnowledgeError }
