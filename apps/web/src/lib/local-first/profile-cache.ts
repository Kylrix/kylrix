import type { ContributorOverview } from '../../server/contributors'
import type { ProfileDetails, PublicProfile } from '../../server/profiles'
import { updateProfileDetails } from '../../server/profiles'
import type { AvatarStyle } from '../avatar-style'
import { sanitizeAvatarStyle } from '../avatar-style'
import type { ProfileBannerStyle } from '../profile-banner'
import { sanitizeProfileBanner } from '../profile-banner'
import {
  listCacheSync,
  readCacheEntry,
  readCacheSync,
  writeCache,
} from '../offline/store'

export type LocalProfilePatch = {
  displayName?: string
  bio?: string
  website?: string
  banner?: ProfileBannerStyle | null
  avatarStyle?: AvatarStyle | null
}

type CachedOwnProfile = ProfileDetails & {
  userId: string
  username: string | null
  updatedAt: string
}

type PendingProfilePatch = {
  id: string
  patch: LocalProfilePatch
  at: number
}

const RETRY_BASE_MS = 500
const RETRY_MAX_MS = 10_000

const knownPendingUsers = new Set<string>()
const retryTimers = new Map<string, number>()
const retryAttempts = new Map<string, number>()
const inFlightFlushes = new Map<string, Promise<void>>()
let cleanupSyncListeners: (() => void) | null = null

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase()
}

export function profilePublicCacheKey(username: string): string {
  return `profile:public:${normalizeHandle(username)}`
}

export function profileOwnCacheKey(userId: string): string {
  return `profile:own:${userId}`
}

export function profilePendingCacheKey(userId: string): string {
  return `profile:pending:${userId}`
}

export function profileContributorCacheKey(username: string): string {
  return `profile:contributor:${normalizeHandle(username)}`
}

export function profileOwnContributorCacheKey(userId: string): string {
  return `profile:contributor:own:${userId}`
}

function applyPatchToDetails(base: ProfileDetails, patch: LocalProfilePatch): ProfileDetails {
  return {
    ...base,
    displayName:
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 120) || null
        : base.displayName,
    bio: patch.bio !== undefined ? patch.bio.trim().slice(0, 500) || null : base.bio,
    website:
      patch.website !== undefined ? patch.website.trim().slice(0, 300) || null : base.website,
    banner: patch.banner !== undefined ? sanitizeProfileBanner(patch.banner) : base.banner,
    avatarStyle:
      patch.avatarStyle !== undefined
        ? sanitizeAvatarStyle(patch.avatarStyle)
        : base.avatarStyle,
  }
}

export function applyProfilePatchToDetails(
  base: ProfileDetails,
  patch: LocalProfilePatch,
): ProfileDetails {
  return applyPatchToDetails(base, patch)
}

export function applyProfilePatchToPublic(
  profile: PublicProfile,
  patch: LocalProfilePatch,
): PublicProfile {
  return {
    ...profile,
    displayName:
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 120) || profile.username
        : profile.displayName,
    bio: patch.bio !== undefined ? patch.bio.trim().slice(0, 500) || null : profile.bio,
    website:
      patch.website !== undefined ? patch.website.trim().slice(0, 300) || null : profile.website,
    banner: patch.banner !== undefined ? sanitizeProfileBanner(patch.banner) : profile.banner,
  }
}

function readPendingSync(userId: string): PendingProfilePatch | null {
  const entry = readCacheSync<PendingProfilePatch>(profilePendingCacheKey(userId))
  return entry?.items[0] ?? null
}

async function readPending(userId: string): Promise<PendingProfilePatch | null> {
  const entry = await readCacheEntry<PendingProfilePatch>(profilePendingCacheKey(userId))
  return entry?.items[0] ?? null
}

export function readCachedPublicProfileSync(username: string): PublicProfile | null {
  const entry = readCacheSync<PublicProfile>(profilePublicCacheKey(username))
  const profile = entry?.items[0] ?? null
  if (!profile) return null
  const pending = readPendingSync(profile.userId)
  return pending ? applyProfilePatchToPublic(profile, pending.patch) : profile
}

export function readCachedOwnProfileSync(userId: string): ProfileDetails | null {
  const entry = readCacheSync<CachedOwnProfile>(profileOwnCacheKey(userId))
  const cached = entry?.items[0] ?? null
  if (!cached) return null
  const pending = readPendingSync(userId)
  const details: ProfileDetails = {
    displayName: cached.displayName,
    bio: cached.bio,
    website: cached.website,
    banner: cached.banner,
    avatarStyle: cached.avatarStyle,
    providerAvatarUrl: cached.providerAvatarUrl,
  }
  return pending ? applyPatchToDetails(details, pending.patch) : details
}

export function readCachedContributorSync(username: string): ContributorOverview | null {
  const entry = readCacheSync<ContributorOverview>(profileContributorCacheKey(username))
  return entry?.items[0] ?? null
}

export async function writeCachedPublicProfile(profile: PublicProfile): Promise<PublicProfile> {
  const pending = await readPending(profile.userId)
  const effective = pending ? applyProfilePatchToPublic(profile, pending.patch) : profile
  await writeCache(profilePublicCacheKey(effective.username), [effective])
  return effective
}

export async function writeCachedOwnProfile(
  userId: string,
  details: ProfileDetails,
  options: { username?: string | null } = {},
): Promise<ProfileDetails> {
  const pending = await readPending(userId)
  const effective = pending ? applyPatchToDetails(details, pending.patch) : details
  const existing = (await readCacheEntry<CachedOwnProfile>(profileOwnCacheKey(userId)))?.items[0]
  const username = options.username ?? existing?.username ?? null
  await writeCache<CachedOwnProfile>(profileOwnCacheKey(userId), [
    {
      userId,
      username,
      ...effective,
      updatedAt: new Date().toISOString(),
    },
  ])
  return effective
}

export async function updateCachedProfileAvatar(
  userId: string,
  image: string | null,
  options: { username?: string | null } = {},
): Promise<void> {
  if (!userId) return
  const handle = options.username ? normalizeHandle(options.username) : ''
  let primaryKey: string | null = null
  if (handle) {
    primaryKey = profilePublicCacheKey(handle)
    const current = (await readCacheEntry<PublicProfile>(primaryKey))?.items[0]
    if (current && current.userId === userId && (current.avatarUrl ?? null) !== image) {
      await writeCache(primaryKey, [{ ...current, avatarUrl: image }])
    }
  }
  for (const entry of listCacheSync<PublicProfile>()) {
    if (!entry.name.startsWith('profile:public:') || entry.name === primaryKey) continue
    const current = entry.items.at(0)
    if (!current || current.userId !== userId || (current.avatarUrl ?? null) === image) continue
    await writeCache(entry.name, [{ ...current, avatarUrl: image }])
  }
}

export async function writeCachedContributor(
  username: string,
  contributor: ContributorOverview,
): Promise<void> {
  await writeCache(profileContributorCacheKey(username), [contributor])
}

export async function writeCachedOwnContributor(
  userId: string,
  contributor: ContributorOverview,
  options: { username?: string | null } = {},
): Promise<void> {
  if (!userId) return
  await writeCache(profileOwnContributorCacheKey(userId), [contributor])
  if (options.username) await writeCachedContributor(options.username, contributor)
}

export async function saveProfilePatchLocally(
  userId: string,
  patch: LocalProfilePatch,
  options: { username?: string | null } = {},
): Promise<ProfileDetails | null> {
  if (!userId) return null
  const now = Date.now()
  const existingPending = await readPending(userId)
  const mergedPatch: LocalProfilePatch = { ...(existingPending?.patch ?? {}), ...patch }
  const pending: PendingProfilePatch = {
    id: userId,
    patch: mergedPatch,
    at: Math.max(now, (existingPending?.at ?? 0) + 1),
  }

  const existingOwn = (await readCacheEntry<CachedOwnProfile>(profileOwnCacheKey(userId)))?.items[0]
  const baseOwn: ProfileDetails = existingOwn ?? {
    displayName: null,
    bio: null,
    website: null,
    banner: null,
  }
  const nextOwn = applyPatchToDetails(baseOwn, patch)
  const username = options.username ?? existingOwn?.username ?? null

  await writeCache<CachedOwnProfile>(profileOwnCacheKey(userId), [
    {
      userId,
      username,
      ...nextOwn,
      updatedAt: new Date(now).toISOString(),
    },
  ])

  const updatedPublicKeys = new Set<string>()
  if (username) {
    const publicKey = profilePublicCacheKey(username)
    const publicEntry = await readCacheEntry<PublicProfile>(publicKey)
    const currentPublic = publicEntry?.items[0]
    if (currentPublic && currentPublic.userId === userId) {
      await writeCache(publicKey, [applyProfilePatchToPublic(currentPublic, patch)])
      updatedPublicKeys.add(publicKey)
    }
  }
  for (const entry of listCacheSync<PublicProfile>()) {
    if (!entry.name.startsWith('profile:public:') || updatedPublicKeys.has(entry.name)) continue
    const current = entry.items.at(0)
    if (!current || current.userId !== userId) continue
    await writeCache(entry.name, [applyProfilePatchToPublic(current, patch)])
  }

  await writeCache(profilePendingCacheKey(userId), [pending])
  return nextOwn
}

export function installProfileSyncListeners(): void {
  if (typeof window === 'undefined' || cleanupSyncListeners) return
  const flushKnown = () => {
    for (const userId of Array.from(knownPendingUsers)) {
      void flushPendingProfilePatch(userId)
    }
  }
  const onVisibility = () => {
    if (document.visibilityState === 'visible') flushKnown()
  }
  window.addEventListener('online', flushKnown)
  document.addEventListener('visibilitychange', onVisibility)
  /* v8 ignore start -- HMR dispose cleanup only runs during Vite module reload */
  cleanupSyncListeners = () => {
    window.removeEventListener('online', flushKnown)
    document.removeEventListener('visibilitychange', onVisibility)
    cleanupSyncListeners = null
  }
  /* v8 ignore stop */
}

/* v8 ignore start -- Vite HMR dispose hook */
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cleanupSyncListeners?.()
  })
}
/* v8 ignore stop */

function clearRetry(userId: string): void {
  if (typeof window === 'undefined') return
  const timer = retryTimers.get(userId)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    retryTimers.delete(userId)
  }
}

function scheduleRetry(userId: string): void {
  if (typeof window === 'undefined') return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if (retryTimers.has(userId)) return
  const attempt = retryAttempts.get(userId) ?? 0
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(attempt, 4))
  retryAttempts.set(userId, attempt + 1)
  retryTimers.set(
    userId,
    window.setTimeout(() => {
      retryTimers.delete(userId)
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      void flushPendingProfilePatch(userId)
    }, delay),
  )
}

export function hasPendingProfilePatchSync(userId: string): boolean {
  const pending = readPendingSync(userId)
  return Boolean(pending && Object.keys(pending.patch).length > 0)
}

export function flushPendingProfilePatch(userId: string): Promise<void> {
  if (typeof window === 'undefined' || !userId) return Promise.resolve()
  installProfileSyncListeners()
  const existing = inFlightFlushes.get(userId)
  if (existing) return existing
  knownPendingUsers.add(userId)
  const run = (async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      const pending = await readPending(userId)
      if (!pending || Object.keys(pending.patch).length === 0) {
        knownPendingUsers.delete(userId)
        clearRetry(userId)
        return
      }
      try {
        await updateProfileDetails({ data: pending.patch })
      } catch {
        scheduleRetry(userId)
        return
      }
      const latest = await readPending(userId)
      if (latest && latest.at > pending.at) continue
      await writeCache(profilePendingCacheKey(userId), [])
      knownPendingUsers.delete(userId)
      clearRetry(userId)
      retryAttempts.delete(userId)
      window.dispatchEvent(
        new CustomEvent('kylrix-profile-synced', { detail: { userId } }),
      )
      return
    }
  })()
  inFlightFlushes.set(userId, run)
  return run.finally(() => {
    inFlightFlushes.delete(userId)
  })
}
