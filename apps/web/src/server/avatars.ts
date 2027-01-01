import { eq, inArray } from 'drizzle-orm'
import type { AvatarStyle } from '../lib/avatar-style'
import { initialsAvatarDataUri, sanitizeAvatarStyle } from '../lib/avatar-style'
import { db } from './db/client'
import { account, profiles, user } from './db/schema'

type AvatarAccountRow = {
  userId: string
  providerId: string
  accountId: string
  accessToken: string | null
  idToken: string | null
  accessTokenExpiresAt: Date | null
  fallbackImage: string | null
}

const PROVIDER_AVATAR_TIMEOUT_MS = 2_500
const QUERY_CHUNK_SIZE = 200
const PROVIDER_AVATAR_CACHE_TTL_MS = 10 * 60 * 1000
const githubAvatarCache = new Map<string, { url: string | null; expiresAt: number }>()
const googleAvatarCache = new Map<string, { url: string | null; expiresAt: number }>()

function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.toString()
  } catch {
    return null
  }
}

function isAvatarHost(url: string, hostSuffix: string): boolean {
  const { hostname } = new URL(url)
  return hostname === hostSuffix || hostname.endsWith(`.${hostSuffix}`)
}

function decodeJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length < 2) return null
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  try {
    const json = decodeURIComponent(
      Array.from(atob(padded))
        .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join(''),
    )
    const parsed: unknown = JSON.parse(json)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function githubFallbackAvatar(fallbackImage: string | null): string | null {
  const url = sanitizeAvatarUrl(fallbackImage)
  if (!url) return null
  return isAvatarHost(url, 'githubusercontent.com') ? url : null
}

function googleFallbackAvatar(fallbackImage: string | null): string | null {
  const url = sanitizeAvatarUrl(fallbackImage)
  if (!url) return null
  return isAvatarHost(url, 'googleusercontent.com') ? url : null
}

function cachedLookup(
  cache: Map<string, { url: string | null; expiresAt: number }>,
  key: string,
): { hit: boolean; url: string | null } {
  const entry = cache.get(key)
  if (!entry) return { hit: false, url: null }
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key)
    return { hit: false, url: null }
  }
  return { hit: true, url: entry.url }
}

function cacheStore(
  cache: Map<string, { url: string | null; expiresAt: number }>,
  key: string,
  url: string | null,
): void {
  cache.set(key, { url, expiresAt: Date.now() + PROVIDER_AVATAR_CACHE_TTL_MS })
}

async function fetchGitHubAccountAvatar(row: AvatarAccountRow): Promise<string | null> {
  const accountId = row.accountId.trim()
  if (/^\d+$/.test(accountId)) {
    return `https://avatars.githubusercontent.com/u/${accountId}?v=4`
  }

  const fallback = githubFallbackAvatar(row.fallbackImage)
  if (!accountId) return fallback

  const cacheKey = `${row.userId}:${accountId}`
  const cached = cachedLookup(githubAvatarCache, cacheKey)
  if (cached.hit) return cached.url ?? fallback

  try {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(accountId)}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Kylrix-Avatar-Resolver',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_AVATAR_TIMEOUT_MS),
    })
    if (response.ok) {
      const payload = (await response.json()) as { avatar_url?: unknown }
      const avatar = sanitizeAvatarUrl(payload.avatar_url)
      if (avatar) {
        cacheStore(githubAvatarCache, cacheKey, avatar)
        return avatar
      }
    }
  } catch {
    /* fall back to the stored provider image */
  }

  cacheStore(githubAvatarCache, cacheKey, null)
  return fallback
}

async function fetchGoogleAccountAvatar(row: AvatarAccountRow): Promise<string | null> {
  const payload = decodeJwtPayload(row.idToken)
  const fromToken = sanitizeAvatarUrl(payload?.picture)
  if (fromToken) return fromToken

  const fallback = googleFallbackAvatar(row.fallbackImage)
  const accessToken = row.accessToken?.trim()
  if (!accessToken) return fallback

  const expiresAt = row.accessTokenExpiresAt?.getTime() ?? null
  if (expiresAt !== null && expiresAt <= Date.now()) return fallback

  const cacheKey = `${row.userId}:${row.accountId}`
  const cached = cachedLookup(googleAvatarCache, cacheKey)
  if (cached.hit) return cached.url ?? fallback

  try {
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_AVATAR_TIMEOUT_MS),
    })
    if (response.ok) {
      const info = (await response.json()) as { picture?: unknown }
      const avatar = sanitizeAvatarUrl(info.picture)
      if (avatar) {
        cacheStore(googleAvatarCache, cacheKey, avatar)
        return avatar
      }
    }
  } catch {
    /* fall back to the stored provider image */
  }

  cacheStore(googleAvatarCache, cacheKey, null)
  return fallback
}

async function resolveAvatarForAccounts(rows: AvatarAccountRow[]): Promise<string | null> {
  for (const row of rows) {
    if (row.providerId.toLowerCase() !== 'github') continue
    const avatar = await fetchGitHubAccountAvatar(row)
    if (avatar) return avatar
  }
  for (const row of rows) {
    if (row.providerId.toLowerCase() !== 'google') continue
    const avatar = await fetchGoogleAccountAvatar(row)
    if (avatar) return avatar
  }
  return null
}

type AvatarIdentityRow = {
  id: string
  name: string
  username: string | null
  displayName: string | null
  profileUsername: string | null
  metadata: string | null
}

export function avatarStyleFromMetadata(raw: string | null): AvatarStyle | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return sanitizeAvatarStyle((value as Record<string, unknown>).avatarStyle)
    }
  } catch {
    // ignore malformed metadata
  }
  return null
}

export async function resolveProviderAvatars(
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string | null>> {
  const unique = Array.from(
    new Set(
      userIds.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0,
      ),
    ),
  )
  const resolved = new Map<string, string | null>()
  if (unique.length === 0) return resolved

  const rowsByUser = new Map<string, AvatarAccountRow[]>()
  for (let index = 0; index < unique.length; index += QUERY_CHUNK_SIZE) {
    const chunk = unique.slice(index, index + QUERY_CHUNK_SIZE)
    try {
      const rows = await db
        .select({
          userId: account.userId,
          providerId: account.providerId,
          accountId: account.accountId,
          accessToken: account.accessToken,
          idToken: account.idToken,
          accessTokenExpiresAt: account.accessTokenExpiresAt,
          fallbackImage: user.image,
        })
        .from(account)
        .innerJoin(user, eq(user.id, account.userId))
        .where(inArray(account.userId, chunk))

      for (const row of rows) {
        if (
          row.providerId.toLowerCase() !== 'github' &&
          row.providerId.toLowerCase() !== 'google'
        ) {
          continue
        }
        const list = rowsByUser.get(row.userId) ?? []
        list.push({
          userId: row.userId,
          providerId: row.providerId,
          accountId: row.accountId,
          accessToken: row.accessToken,
          idToken: row.idToken,
          accessTokenExpiresAt: row.accessTokenExpiresAt,
          fallbackImage: row.fallbackImage,
        })
        rowsByUser.set(row.userId, list)
      }
    } catch (error) {
      console.warn(
        '[avatars] Failed to load connected accounts:',
        error instanceof Error ? error.message : error,
      )
    }
  }

  await Promise.all(
    unique.map(async (userId) => {
      resolved.set(userId, await resolveAvatarForAccounts(rowsByUser.get(userId) ?? []))
    }),
  )
  return resolved
}

export async function resolveUserAvatars(
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string | null>> {
  const unique = Array.from(
    new Set(
      userIds.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0,
      ),
    ),
  )
  const resolved = new Map<string, string | null>()
  if (unique.length === 0) return resolved

  const providerAvatars = await resolveProviderAvatars(unique)
  const identities = new Map<string, AvatarIdentityRow>()
  for (let index = 0; index < unique.length; index += QUERY_CHUNK_SIZE) {
    const chunk = unique.slice(index, index + QUERY_CHUNK_SIZE)
    try {
      const rows = await db
        .select({
          id: user.id,
          name: user.name,
          username: user.username,
          displayName: profiles.displayName,
          profileUsername: profiles.username,
          metadata: profiles.metadata,
        })
        .from(user)
        .leftJoin(profiles, eq(profiles.userId, user.id))
        .where(inArray(user.id, chunk))
      for (const row of rows) identities.set(row.id, row)
    } catch (error) {
      console.warn(
        '[avatars] Failed to load avatar preferences:',
        error instanceof Error ? error.message : error,
      )
    }
  }

  for (const userId of unique) {
    const identity = identities.get(userId)
    const style = avatarStyleFromMetadata(identity?.metadata ?? null) ?? 'provider'
    if (style === 'initials') {
      resolved.set(
        userId,
        initialsAvatarDataUri(
          identity?.displayName || identity?.name,
          identity?.profileUsername || identity?.username,
        ),
      )
    } else if (style === 'identicon') {
      resolved.set(userId, null)
    } else {
      resolved.set(userId, providerAvatars.get(userId) ?? null)
    }
  }
  return resolved
}

export async function resolveUserAvatar(userId: string | null | undefined): Promise<string | null> {
  if (!userId || !userId.trim()) return null
  const resolved = await resolveUserAvatars([userId])
  return resolved.get(userId) as string | null
}

export async function resolveProviderAvatar(
  userId: string | null | undefined,
): Promise<string | null> {
  if (!userId || !userId.trim()) return null
  const resolved = await resolveProviderAvatars([userId])
  return resolved.get(userId) ?? null
}

export async function syncUserImageForUser(userId: string): Promise<string | null> {
  if (!userId) return null
  const avatar = await resolveUserAvatar(userId)
  try {
    const current = (
      await db
        .select({ image: user.image })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
    ).at(0)
    if (current && (current.image ?? null) !== avatar) {
      await db.update(user).set({ image: avatar }).where(eq(user.id, userId))
    }
  } catch (error) {
    console.warn(
      '[avatars] Failed to sync account image:',
      error instanceof Error ? error.message : error,
    )
  }
  return avatar
}
