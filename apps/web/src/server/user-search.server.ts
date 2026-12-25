import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, like, or, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { profiles, user } from './db/schema'

export type UserSearchResult = {
  id: string
  name: string
  username: string | null
  image: string | null
  updatedAt: string
  isSelf: boolean
}

export type DirectoryUserRow = {
  id: string
  name: string
  username: string | null
  displayUsername: string | null
  image: string | null
  profileUsername?: string | null
  profileDisplayName?: string | null
  profileAvatar?: string | null
  updatedAt: Date | string | number | null
}

const DEFAULT_SEARCH_LIMIT = 8
const MAX_SEARCH_LIMIT = 20
const MIN_SEARCH_LENGTH = 2
const DEFAULT_FETCH_LIMIT = 60
const MAX_FETCH_LIMIT = 200

export function toIsoTimestamp(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString()
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = Math.abs(value) < 1e12 ? value * 1000 : value
    const date = new Date(ms)
    return Number.isNaN(date.getTime()) ? '' : date.toISOString()
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return ''
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      const numeric = Number(trimmed)
      if (Number.isFinite(numeric)) {
        const ms = Math.abs(numeric) < 1e12 ? numeric * 1000 : numeric
        const date = new Date(ms)
        return Number.isNaN(date.getTime()) ? '' : date.toISOString()
      }
    }
    const parsed = Date.parse(trimmed)
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : ''
  }
  return ''
}

export function normalizeUserQueryTokens(raw: string): string[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/^@+/, '').trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 6)
}

export async function queryUserDirectory(input: {
  tokens: string[]
  rawQuery?: string
  fetchLimit?: number
}): Promise<DirectoryUserRow[]> {
  const tokens = input.tokens
    .map((token) => token.replace(/^@+/, '').trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 6)
  if (tokens.length === 0) return []

  const tokenConditions = tokens.map((token) => {
    const pattern = `%${token}%`
    return or(
      like(user.username, pattern),
      like(user.displayUsername, pattern),
      like(user.name, pattern),
      like(profiles.username, pattern),
      like(profiles.displayName, pattern),
    )
  })

  const extraConditions: SQL[] = []
  const raw = input.rawQuery?.trim()
  if (raw) {
    const rawLower = raw.toLowerCase()
    extraConditions.push(eq(user.id, raw))
    if (raw.includes('@') && !raw.startsWith('@')) {
      extraConditions.push(eq(user.email, rawLower))
    }
  }

  const tokenClause = and(...tokenConditions)
  const whereClause =
    extraConditions.length > 0 ? or(tokenClause, ...extraConditions) : tokenClause

  const primary = tokens[0]
  const prefix = `${primary}%`
  const requestedLimit = input.fetchLimit ?? DEFAULT_FETCH_LIMIT
  const fetchLimit = Math.max(
    1,
    Math.min(
      MAX_FETCH_LIMIT,
      Number.isFinite(requestedLimit)
        ? Math.floor(requestedLimit)
        : DEFAULT_FETCH_LIMIT,
    ),
  )

  return db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      displayUsername: user.displayUsername,
      image: user.image,
      profileUsername: profiles.username,
      profileDisplayName: profiles.displayName,
      profileAvatar: profiles.avatar,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .leftJoin(profiles, eq(profiles.userId, user.id))
    .where(whereClause)
    .orderBy(
      sql`CASE
        WHEN lower(COALESCE(${user.username}, ${profiles.username})) = ${primary} THEN 0
        WHEN lower(COALESCE(${user.username}, ${profiles.username})) LIKE ${prefix} THEN 1
        WHEN lower(COALESCE(${user.displayUsername}, ${profiles.username})) = ${primary} THEN 2
        WHEN lower(COALESCE(${user.displayUsername}, ${profiles.username})) LIKE ${prefix} THEN 3
        WHEN lower(COALESCE(${profiles.displayName}, ${user.name})) LIKE ${prefix} THEN 4
        ELSE 5
      END`,
      user.name,
    )
    .limit(fetchLimit)
}

function scoreDirectoryUser(row: DirectoryUserRow, raw: string, tokens: string[]): number {
  const rawLower = raw.toLowerCase()
  const handle = rawLower.replace(/^@+/, '')
  const username = (
    row.username ??
    row.profileUsername ??
    row.displayUsername ??
    ''
  ).toLowerCase()
  const name = row.name.toLowerCase()
  let score = 0
  if (row.id.toLowerCase() === rawLower) score += 1200
  if (username && handle) {
    if (username === handle) score += 1000
    else if (username.startsWith(handle)) score += 620
    else if (username.includes(handle)) score += 360
  }
  if (name && rawLower) {
    if (name === rawLower) score += 520
    else if (name.startsWith(rawLower)) score += 340
    else if (name.includes(rawLower)) score += 180
  }
  for (const token of tokens) {
    if (username.includes(token)) score += 20
    if (name.includes(token)) score += 10
  }
  return score
}

export const __serverFn_searchUsers_validator = (input: unknown) => {
    const value =
      typeof input === 'object' && input !== null
        ? (input as Record<string, unknown>)
        : {}
    const query = String(value.query ?? '').trim().slice(0, 80)
    const limitValue = Number(value.limit)
    return {
      query,
      limit: Math.max(
        1,
        Math.min(
          MAX_SEARCH_LIMIT,
          Number.isFinite(limitValue) ? Math.floor(limitValue) : DEFAULT_SEARCH_LIMIT,
        ),
      ),
    }
  }
export const __serverFn_searchUsers_handler = async ({ data }: { data: ReturnType<typeof __serverFn_searchUsers_validator> }): Promise<UserSearchResult[]> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return []

    const raw = data.query.trim()
    const tokens = normalizeUserQueryTokens(raw)
    const probe = raw.replace(/^@+/, '').trim()
    if (!probe || probe.length < MIN_SEARCH_LENGTH || tokens.length === 0) return []

    const rows = await queryUserDirectory({
      tokens,
      rawQuery: raw,
      fetchLimit: Math.min(MAX_FETCH_LIMIT, Math.max(30, data.limit * 4)),
    })
    if (rows.length === 0) return []

    const ranked = rows
      .map((row) => ({ row, score: scoreDirectoryUser(row, raw, tokens) }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          (a.row.username ?? a.row.profileUsername ?? '').localeCompare(
            b.row.username ?? b.row.profileUsername ?? '',
          ) ||
          a.row.name.localeCompare(b.row.name),
      )
      .slice(0, data.limit)
      .map(({ row }) => row)

    return ranked.map((row) => {
      const username = row.username ?? row.profileUsername ?? row.displayUsername ?? null
      return {
        id: row.id,
        name: (row.name || row.profileDisplayName || username || 'Kylrix user').trim(),
        username,
        image: row.image ?? row.profileAvatar ?? null,
        updatedAt: toIsoTimestamp(row.updatedAt),
        isSelf: row.id === session.user.id,
      }
    })
  }
export const searchUsers = createServerFn({ method: 'GET' }).validator(__serverFn_searchUsers_validator).handler(__serverFn_searchUsers_handler)
