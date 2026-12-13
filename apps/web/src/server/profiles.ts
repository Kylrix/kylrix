import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { profiles, user } from './db/schema'

export type PublicProfile = {
  userId: string
  username: string
  displayName: string
  bio: string | null
  avatarUrl: string | null
  website: string | null
  socialLinks: Record<string, string> | null
  joinedAt: string | null
  isSelf: boolean
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase()
}

function sanitizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 32)
}

function parseSocialLinks(raw: string | null): Record<string, string> | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const links: Record<string, string> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (typeof entry === 'string' && entry.trim()) links[key] = entry.trim()
    }
    return Object.keys(links).length > 0 ? links : null
  } catch {
    return null
  }
}

async function handleTaken(handle: string, exceptUserId: string): Promise<boolean> {
  const profileHit = (
    await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(eq(profiles.username, handle))
      .limit(1)
  ).at(0)
  if (profileHit && profileHit.userId !== exceptUserId) return true
  const accountHit = (
    await db.select({ id: user.id }).from(user).where(eq(user.username, handle)).limit(1)
  ).at(0)
  return Boolean(accountHit && accountHit.id !== exceptUserId)
}

// Mirrors the account handle into a profile row. Suffixes are a last resort:
// only appended when another account genuinely owns the base handle.
export async function ensureProfileForUser(userId: string): Promise<string | null> {
  const existing = (
    await db
      .select({ username: profiles.username })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1)
  ).at(0)
  if (existing) return existing.username

  const account = (
    await db
      .select({
        name: user.name,
        username: user.username,
        email: user.email,
        image: user.image,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (!account) return null

  const base =
    sanitizeHandle(account.username || account.email.split('@')[0] || '') ||
    `u${userId.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase()}`
  const candidate = (await handleTaken(base, userId))
    ? `${base.slice(0, 24)}_${userId.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase()}`
    : base

  const now = new Date().toISOString()
  await db
    .insert(profiles)
    .values({
      id: crypto.randomUUID(),
      userId,
      username: candidate,
      displayName: account.username || account.name,
      avatar: account.image,
      status: 'active',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()

  const created = (
    await db
      .select({ username: profiles.username })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1)
  ).at(0)
  return created?.username ?? null
}

export async function getPublicProfile(
  rawUsername: string,
  viewerId?: string | null,
): Promise<PublicProfile | null> {
  const username = normalizeUsername(rawUsername)
  if (!username) return null

  const row = (
    await db
      .select({
        userId: profiles.userId,
        username: profiles.username,
        displayName: profiles.displayName,
        bio: profiles.bio,
        avatar: profiles.avatar,
        avatarUrl: profiles.avatarUrl,
        website: profiles.website,
        socialLinks: profiles.socialLinks,
        createdAt: profiles.createdAt,
        accountName: user.name,
        accountUsername: user.username,
      })
      .from(profiles)
      .innerJoin(user, eq(user.id, profiles.userId))
      .where(eq(profiles.username, username))
      .limit(1)
  ).at(0)

  if (row) {
    return {
      userId: row.userId,
      username: row.username,
      displayName: row.displayName || row.accountUsername || row.accountName || row.username,
      bio: row.bio,
      avatarUrl: row.avatarUrl || row.avatar,
      website: row.website,
      socialLinks: parseSocialLinks(row.socialLinks),
      joinedAt: row.createdAt,
      isSelf: Boolean(viewerId && viewerId === row.userId),
    }
  }

  // Profile rows predate nothing for some accounts; fall back to the account handle
  // so an existing user is never a dead link.
  const account = (
    await db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(eq(user.username, rawUsername.trim().replace(/^@/, '')))
      .limit(1)
  ).at(0) ?? (
    await db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(eq(user.username, username))
      .limit(1)
  ).at(0)

  if (!account || !account.username) return null
  return {
    userId: account.id,
    username: account.username,
    displayName: account.name || account.username,
    bio: null,
    avatarUrl: account.image ?? null,
    website: null,
    socialLinks: null,
    joinedAt: new Date(account.createdAt).toISOString(),
    isSelf: Boolean(viewerId && viewerId === account.id),
  }
}
