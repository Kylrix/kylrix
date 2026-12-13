import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { apikey } from './db/schema'

export const PAT_SCOPES = [
  'profile:read',
  'notes:read',
  'notes:write',
  'goals:read',
  'goals:write',
  'forms:read',
  'forms:write',
  'events:read',
  'events:write',
  'flows:read',
  'flows:write',
  'flows:install',
  'vault:read',
  'vault:write',
  'objects:read',
  'objects:write',
  'tools:execute',
  'pats:read',
  'pats:write',
  'workspaces:read',
  'workspaces:write',
  'collaborators:read',
  'collaborators:write',
  'chats:read',
  'chats:write',
  'agents:read',
  'agents:write',
  'agents:harness',
  'agents:provision',
  'moments:read',
  'moments:write',
  'tags:read',
  'tags:write',
  'trash:read',
  'trash:write',
  'billing:read',
  'billing:write',
] as const

export type PatScope = (typeof PAT_SCOPES)[number]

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
  scopes: PatScope[]
  status: 'active' | 'revoked'
  expiresAt: string | null
  lastUsedAt: string | null
  createdAt: string
}

export type CreatedToken = {
  token: string
  view: TokenView
}

const TOKEN_PREFIX = 'kyl_pat_'
const VERIFY_CACHE_TTL = 60_000

const verifyCache = new Map<string, { userId: string; scopes: PatScope[]; tokenId: string; ts: number }>()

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

function toView(row: {
  id: string
  name: string | null
  prefix: string | null
  start: string | null
  permissions: string | null
  enabled: boolean | null
  expiresAt: Date | null
  lastUsedAt: Date | null
  createdAt: Date
}): TokenView {
  return {
    id: row.id,
    name: row.name ?? '',
    prefix: row.prefix ?? row.start ?? '',
    scopes: parseStoredScopes(row.permissions),
    status: row.enabled ? 'active' : 'revoked',
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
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
}

export async function createTokenForUser(
  userId: string,
  input: CreateTokenInput,
): Promise<CreatedToken> {
  const name = String(input.name ?? '').trim().slice(0, 128)
  if (!name) throw new Error('Give the token a name')
  const scopes = normalizeScopes(input.scopes)
  if (scopes.length === 0) throw new Error('Select at least one permission')
  const expiresInDays = Number(input.expiresInDays) || 0

  const id = `pat_${base64url(randomBytes(12))}`
    const prefix = base64url(randomBytes(6)).slice(0, 8)
    const secret = base64url(randomBytes(24))
    const token = `${TOKEN_PREFIX}${prefix}_${secret}`
    const keyHash = await sha256Hex(token)
    const now = new Date()
  const expiresAt =
    expiresInDays > 0 ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000) : null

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
    category: 'user_pat',
    isWorkspace: false,
  })

  return {
    token,
    view: {
      id,
      name,
      prefix,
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
}

function parseToken(raw: string): { prefix: string; token: string } | null {
  if (!raw.startsWith(TOKEN_PREFIX) && !raw.startsWith('pat_')) return null
  const rest = raw.startsWith(TOKEN_PREFIX) ? raw.slice(TOKEN_PREFIX.length) : raw.slice(4)
  const idx = rest.indexOf('_')
  if (idx < 4) return null
  const prefix = rest.slice(0, idx)
  if (rest.length <= idx + 8) return null
  return { prefix, token: raw }
}

export async function verifyBearer(rawToken: string): Promise<BearerAuth | null> {
  const parsed = parseToken(rawToken)
  if (!parsed) return null
  const hash = await sha256Hex(parsed.token)

  const cached = verifyCache.get(hash)
  if (cached && Date.now() - cached.ts < VERIFY_CACHE_TTL) {
    return { userId: cached.userId, scopes: cached.scopes, tokenId: cached.tokenId }
  }

  const rows = await db
    .select()
    .from(apikey)
    .where(
      and(
        or(eq(apikey.prefix, parsed.prefix), eq(apikey.start, parsed.prefix)),
        eq(apikey.enabled, true),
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

  const result: BearerAuth = {
    userId: row.userId,
    scopes: parseStoredScopes(row.permissions),
    tokenId: row.id,
  }
  verifyCache.set(hash, { ...result, ts: Date.now() })
  return result
}
