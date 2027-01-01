import { ulid } from '@kylrix/protocol'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import type { AvatarStyle } from '../lib/avatar-style'
import { sanitizeAvatarStyle } from '../lib/avatar-style'
import { auth } from './auth'
import { avatarStyleFromMetadata, resolveProviderAvatar, resolveUserAvatar, syncUserImageForUser } from './avatars'
import { db } from './db/client'
import { profiles, user } from './db/schema'
import { listPublishedFeedForUser } from './feed.server'
import type { ProfileBannerStyle } from '../lib/profile-banner'
import { sanitizeProfileBanner } from '../lib/profile-banner'
import type { SessionUser } from './session'
import { ensureUsernameForUser } from './usernames'
import type { ProfileDetails, PublicProfile } from './profiles'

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

function parseMetadataRecord(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return { ...(value as Record<string, unknown>) }
    }
  } catch {
    // ignore malformed metadata
  }
  return {}
}

function bannerFromMetadata(raw: string | null): ProfileBannerStyle | null {
  return sanitizeProfileBanner(parseMetadataRecord(raw).banner)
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
  if (existing) {
    const account = (
      await db
        .select({ username: user.username })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
    ).at(0)
    const accountUsername =
      account?.username?.trim() || (await ensureUsernameForUser({ id: userId })) || ''
    const next = sanitizeHandle(accountUsername)
    if (next && next !== existing.username && !(await handleTaken(next, userId))) {
      await db
        .update(profiles)
        .set({ username: next, updatedAt: new Date().toISOString() })
        .where(eq(profiles.userId, userId))
      return next
    }
    return existing.username
  }

  const account = (
    await db
      .select({
        name: user.name,
        username: user.username,
        email: user.email,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (!account) return null

  const accountUsername =
    account.username?.trim() ||
    (await ensureUsernameForUser({ id: userId, email: account.email, name: account.name })) ||
    ''
  const base =
    sanitizeHandle(accountUsername || account.email.split('@')[0] || '') ||
    `u${userId.replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase()}`
  const candidate = (await handleTaken(base, userId))
    ? `${base.slice(0, 24)}_${userId.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase()}`
    : base

  const now = new Date().toISOString()
  const avatar = await resolveUserAvatar(userId)
  await db
    .insert(profiles)
    .values({
      id: ulid(),
      userId,
      username: candidate,
      displayName: accountUsername || account.name,
      avatar,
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
        website: profiles.website,
        socialLinks: profiles.socialLinks,
        metadata: profiles.metadata,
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
      avatarUrl: await resolveUserAvatar(row.userId),
      website: row.website ? sanitizeProfileWebsite(row.website) : null,
      socialLinks: parseSocialLinks(row.socialLinks),
      banner: bannerFromMetadata(row.metadata),
      joinedAt: row.createdAt,
      isSelf: Boolean(viewerId && viewerId === row.userId),
      published: await listPublishedFeedForUser(row.userId).catch(() => []),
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
    avatarUrl: await resolveUserAvatar(account.id),
    website: null,
    socialLinks: null,
    banner: null,
    joinedAt: new Date(account.createdAt).toISOString(),
    isSelf: Boolean(viewerId && viewerId === account.id),
    published: await listPublishedFeedForUser(account.id).catch(() => []),
  }
}

function sanitizeProfileWebsite(raw: string): string | null {
  const trimmed = raw.trim().slice(0, 300)
  if (!trimmed) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith('//')) return null
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    return parsed.toString().slice(0, 300)
  } catch {
    return null
  }
}

export async function updateProfileForUser(
  userId: string,
  patch: {
    displayName?: string
    bio?: string
    website?: string
    banner?: ProfileBannerStyle | null
    avatarStyle?: AvatarStyle | null
  },
): Promise<void> {
  await ensureProfileForUser(userId)
  const now = new Date().toISOString()
  const next: Record<string, unknown> = { updatedAt: now }
  if (patch.displayName !== undefined) {
    next.displayName = patch.displayName.trim().slice(0, 120) || null
  }
  if (patch.bio !== undefined) next.bio = patch.bio.trim().slice(0, 500) || null
  if (patch.website !== undefined) next.website = sanitizeProfileWebsite(patch.website)
  if (patch.banner !== undefined || patch.avatarStyle !== undefined) {
    const existing = (
      await db
        .select({ metadata: profiles.metadata })
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1)
    ).at(0)
    const metadata = parseMetadataRecord(existing?.metadata ?? null)
    if (patch.banner !== undefined) {
      const banner = sanitizeProfileBanner(patch.banner)
      if (banner) metadata.banner = banner
      else delete metadata.banner
    }
    if (patch.avatarStyle !== undefined) {
      const style = sanitizeAvatarStyle(patch.avatarStyle)
      if (style && style !== 'provider') metadata.avatarStyle = style
      else delete metadata.avatarStyle
    }
    next.metadata = Object.keys(metadata).length > 0 ? JSON.stringify(metadata) : null
  }
  await db.update(profiles).set(next).where(eq(profiles.userId, userId))
  if (patch.avatarStyle !== undefined) await syncUserImageForUser(userId)
}

async function loadProfileDetails(userId: string): Promise<ProfileDetails | null> {
  const row = (
    await db
      .select({
        displayName: profiles.displayName,
        bio: profiles.bio,
        website: profiles.website,
        metadata: profiles.metadata,
      })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1)
  ).at(0)
  if (!row) return null
  return {
    displayName: row.displayName,
    bio: row.bio,
    website: row.website ? sanitizeProfileWebsite(row.website) : null,
    banner: bannerFromMetadata(row.metadata),
    avatarStyle: avatarStyleFromMetadata(row.metadata),
    providerAvatarUrl: await resolveProviderAvatar(userId),
  }
}

export type PublicProfilePageData = {
  signedIn: boolean
  profile: PublicProfile | null
  viewer: SessionUser | null
  ownProfile: ProfileDetails | null
}

export async function getMyProfileDetailsForUser(userId: string): Promise<ProfileDetails | null> {
  await ensureProfileForUser(userId)
  return loadProfileDetails(userId)
}

export async function getMyProfileDetailsForRequest(): Promise<ProfileDetails | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session) return null
  await ensureProfileForUser(session.user.id)
  return loadProfileDetails(session.user.id)
}

export async function getPublicProfilePageForRequest(
  rawUsername: string,
): Promise<PublicProfilePageData> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (session) await ensureProfileForUser(session.user.id)
  const profile = await getPublicProfile(rawUsername, session?.user.id ?? null)
  let viewerUsername: string | null = null
  if (session) {
    viewerUsername =
      'username' in session.user &&
      typeof session.user.username === 'string' &&
      session.user.username.trim()
        ? session.user.username.trim()
        : null
    if (!viewerUsername) {
      viewerUsername = await ensureUsernameForUser({
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
      }).catch(() => null)
    }
  }
  const viewer: SessionUser | null = session
    ? {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        username: viewerUsername,
        image: await resolveUserAvatar(session.user.id),
        emailVerified: Boolean(session.user.emailVerified),
      }
    : null
  const ownProfile =
    viewer && profile?.isSelf ? await loadProfileDetails(viewer.id) : null
  return { signedIn: Boolean(session), profile, viewer, ownProfile }
}

export async function updateProfileDetailsForRequest(data: {
  displayName?: string
  bio?: string
  website?: string
  banner?: ProfileBannerStyle | null
  avatarStyle?: AvatarStyle | null
}): Promise<{ ok: true }> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session) throw new Error('Sign in to edit your profile')
  await updateProfileForUser(session.user.id, data)
  return { ok: true }
}
