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
  'events:read',
  'events:write',
  'forms:read',
  'forms:write',
  'flows:read',
  'flows:write',
  'workspaces:read',
  'workspaces:write',
  'tags:read',
  'tags:write',
  'collaborators:read',
  'collaborators:write',
  'trash:read',
  'trash:write',
  'objects:read',
  'vault:read',
  'vault:write',
  'agents:read',
  'agents:write',
  'chats:read',
  'chats:write',
] as const

export type PatScope = (typeof PAT_SCOPES)[number]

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

function normalizeScopes(raw: unknown): PatScope[] {
  const value = Array.isArray(raw) ? raw : typeof raw === 'string' ? safeParseArray(raw) : []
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
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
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
