import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getCookie, getRequestHeaders, setCookie } from '@tanstack/react-start/server'
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { auth } from './auth'
import { resolveUserAvatar, resolveUserAvatars } from './avatars'
import { db } from './db/client'
import {
  collaborators,
  profiles,
  user,
  workspaceInviteUses,
  workspaceKeyEnvelopes,
  workspaceKeys,
  workspaceMembers,
  workspaceObjects,
  workspaceScopedInvites,
  workspaces,
} from './db/schema'
import { ensureWorkspaceInviteSchema } from './db/migrate-workspaces'
import { createNotification, notifyWorkspaceCollaborator } from './notifications-send'
import { broadcastRealtimeEvent } from './realtime'
import { assertCanCreateWorkspace, assertWorkspaceMemberCapacity } from './billing/entitlements'
import { revokeWorkspaceAccessTokensForUser } from './pats.server'

export type WorkspaceAccessScope = 'read' | 'write' | 'admin'

export type Workspace = {
  id: string
  name: string
  description: string
  isAgentic: boolean
  isPersonal: boolean
  role: 'owner' | 'member'
  scope: WorkspaceAccessScope
  keychainScope: boolean
  keyScheme?: 'legacy' | 'pending' | 'wdek_v1'
}

export type WorkspaceAccess = {
  workspaceId: string
  userId: string
  role: string
  scope: WorkspaceAccessScope
  keychainScope: boolean
  isOwner: boolean
}

function normalizeWorkspaceKeyScheme(raw: unknown): Workspace['keyScheme'] {
  return raw === 'pending' || raw === 'wdek_v1' ? raw : 'legacy'
}

function toWorkspaceAccessScope(value: string | undefined): WorkspaceAccessScope | undefined {
  return value === 'read' || value === 'write' || value === 'admin' ? value : undefined
}

function normalizeAccessScope(role: string, raw: string | null | undefined): WorkspaceAccessScope {
  if (role === 'owner' || role === 'admin') return 'admin'
  if (raw === 'read' || raw === 'write' || raw === 'admin') return raw
  return 'write'
}

function normalizeKeychainScope(role: string, raw: unknown): boolean {
  if (role === 'owner') return true
  // Shared-keychain decryption is opt-in only. Members never inherit access
  // to the owner's account-wide key just by joining.
  return raw === null || raw === undefined ? false : Boolean(raw)
}
export async function assertWorkspaceKeyReadyForKeychain(workspaceId: string): Promise<void> {
  await ensureWorkspaceInviteSchema()
  const workspaceRow = (
    await db
      .select({ keyScheme: workspaces.keyScheme })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1)
  ).at(0)
  if (workspaceRow?.keyScheme !== 'wdek_v1') {
    throw new Error(
      'This workspace has no active workspace key yet. Initialize workspace keys before granting keychain access.',
    )
  }
  const active = (
    await db
      .select({ id: workspaceKeys.id })
      .from(workspaceKeys)
      .where(and(eq(workspaceKeys.workspaceId, workspaceId), eq(workspaceKeys.status, 'active')))
      .limit(1)
  ).at(0)
  if (!active) {
    throw new Error('This workspace has no active workspace key yet.')
  }
}

export const LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE =
  'Collaboration is temporarily disabled for legacy workspaces without a workspace key. Create a new workspace to collaborate with workspace keys.'

export async function assertWorkspaceCollaborationEnabled(workspaceId: string): Promise<void> {
  await ensureWorkspaceInviteSchema()
  const workspaceRow = (
    await db
      .select({ keyScheme: workspaces.keyScheme })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1)
  ).at(0)
  if (!workspaceRow) throw new Error('Workspace not found')
  if (workspaceRow.keyScheme === 'legacy') {
    throw new Error(LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function mintInviteCode(): string {
  return ulid()
}

export type WorkspaceInviteUseView = {
  id: string
  userId: string | null
  name: string
  username: string | null
  email: string | null
  anonymous: boolean
  firstViewedAt: string
  lastViewedAt: string
  joinedAt: string | null
  viewCount: number
}

export type WorkspaceInvite = {
  kind: 'default'
  id: 'default'
  workspaceId: string
  name: string
  code: string
  label: null
  scope: WorkspaceAccessScope
  keychainScope: boolean
  expiresAt: string | null
  expired: boolean
  createdAt: string | null
  createdByYou: boolean
  uses: WorkspaceInviteUseView[]
}

export type WorkspaceScopedInviteView = {
  kind: 'scoped'
  id: string
  workspaceId: string
  code: string
  label: string | null
  scope: WorkspaceAccessScope
  keychainScope: boolean
  expiresAt: string | null
  expired: boolean
  createdAt: string
  createdByYou: boolean
  uses: WorkspaceInviteUseView[]
}

export type WorkspaceInviteLink = WorkspaceInvite | WorkspaceScopedInviteView

export type EnsureWorkspaceInviteResult = {
  invite: WorkspaceInviteLink
  reused: boolean
}

export function isInviteExpired(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false
  const parsed = Date.parse(expiresAt)
  if (!Number.isFinite(parsed)) return true
  return parsed <= Date.now()
}

export function normalizeInviteExpiry(input: {
  expiresAt?: string | null
  expiresInDays?: number | null
}): { value: string | null | undefined; error?: string } {
  if (input.expiresAt !== undefined) {
    if (input.expiresAt === null) return { value: null }
    const raw = String(input.expiresAt).trim()
    if (!raw) return { value: null }
    const parsed = Date.parse(raw)
    if (!Number.isFinite(parsed)) {
      return { value: undefined, error: 'Invite expiry must be a valid date' }
    }
    if (parsed <= Date.now()) {
      return { value: undefined, error: 'Invite expiry must be in the future' }
    }
    return { value: new Date(parsed).toISOString() }
  }
  if (input.expiresInDays !== undefined) {
    if (input.expiresInDays === null) return { value: null }
    const days = Number(input.expiresInDays)
    if (!Number.isFinite(days) || days <= 0) {
      return { value: undefined, error: 'Invite validity must be a positive number of days' }
    }
    const capped = Math.min(days, 36500)
    return { value: new Date(Date.now() + capped * 24 * 60 * 60 * 1000).toISOString() }
  }
  return { value: undefined }
}

const INVITE_USES_LIMIT = 500
const INVITE_VISITOR_COOKIE = 'kylrix_invite_visitor'

function inviteVisitorId(): string {
  const existing = getCookie(INVITE_VISITOR_COOKIE)
  if (existing && /^[A-Za-z0-9]{16,64}$/.test(existing)) return existing
  const created = ulid()
  setCookie(INVITE_VISITOR_COOKIE, created, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
  return created
}

function earlierIso(a: string, b: string): string {
  return a <= b ? a : b
}

async function recordWorkspaceInviteUse(input: {
  workspaceId: string
  inviteId: string | null
  inviteCode: string
  userId: string | null
  joined: boolean
}): Promise<void> {
  await ensureWorkspaceInviteSchema()
  const now = new Date().toISOString()
  const anonKey = `anon:${inviteVisitorId()}`
  if (!input.userId) {
    await db
      .insert(workspaceInviteUses)
      .values({
        id: ulid(),
        workspaceId: input.workspaceId,
        inviteId: input.inviteId,
        inviteCode: input.inviteCode,
        userId: null,
        visitorKey: anonKey,
        firstViewedAt: now,
        lastViewedAt: now,
        joinedAt: null,
        viewCount: 1,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [workspaceInviteUses.inviteCode, workspaceInviteUses.visitorKey],
        set: {
          inviteId: input.inviteId,
          lastViewedAt: now,
          updatedAt: now,
          viewCount: sql`${workspaceInviteUses.viewCount} + 1`,
        },
      })
    return
  }

  const userKey = `user:${input.userId}`
  const identityRows = await db
    .select({
      id: workspaceInviteUses.id,
      visitorKey: workspaceInviteUses.visitorKey,
      firstViewedAt: workspaceInviteUses.firstViewedAt,
      lastViewedAt: workspaceInviteUses.lastViewedAt,
      joinedAt: workspaceInviteUses.joinedAt,
      viewCount: workspaceInviteUses.viewCount,
    })
    .from(workspaceInviteUses)
    .where(
      and(
        eq(workspaceInviteUses.workspaceId, input.workspaceId),
        eq(workspaceInviteUses.inviteCode, input.inviteCode),
        inArray(workspaceInviteUses.visitorKey, [anonKey, userKey]),
      ),
    )
    .limit(2)
  const anonRow = identityRows.find((row) => row.visitorKey === anonKey)
  const userRow = identityRows.find((row) => row.visitorKey === userKey)
  const joinedAt = input.joined ? now : null

  if (anonRow && !userRow) {
    await db
      .update(workspaceInviteUses)
      .set({
        inviteId: input.inviteId,
        userId: input.userId,
        visitorKey: userKey,
        lastViewedAt: now,
        joinedAt: joinedAt ?? anonRow.joinedAt ?? null,
        viewCount: anonRow.viewCount + 1,
        updatedAt: now,
      })
      .where(eq(workspaceInviteUses.id, anonRow.id))
    return
  }

  if (anonRow && userRow) {
    await db
      .update(workspaceInviteUses)
      .set({
        inviteId: input.inviteId,
        firstViewedAt: earlierIso(anonRow.firstViewedAt, userRow.firstViewedAt),
        lastViewedAt: now,
        joinedAt: joinedAt ?? userRow.joinedAt ?? anonRow.joinedAt ?? null,
        viewCount: userRow.viewCount + anonRow.viewCount + 1,
        updatedAt: now,
      })
      .where(eq(workspaceInviteUses.id, userRow.id))
    await db.delete(workspaceInviteUses).where(eq(workspaceInviteUses.id, anonRow.id))
    return
  }

  await db
    .insert(workspaceInviteUses)
    .values({
      id: ulid(),
      workspaceId: input.workspaceId,
      inviteId: input.inviteId,
      inviteCode: input.inviteCode,
      userId: input.userId,
      visitorKey: userKey,
      firstViewedAt: now,
      lastViewedAt: now,
      joinedAt,
      viewCount: 1,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [workspaceInviteUses.inviteCode, workspaceInviteUses.visitorKey],
      set: {
        inviteId: input.inviteId,
        lastViewedAt: now,
        updatedAt: now,
        viewCount: sql`${workspaceInviteUses.viewCount} + 1`,
        ...(input.joined
          ? { joinedAt: sql`COALESCE(${workspaceInviteUses.joinedAt}, ${now})` }
          : {}),
      },
    })
}

export async function loadWorkspaceInviteUses(
  workspaceId: string,
  codes?: string[],
): Promise<Map<string, WorkspaceInviteUseView[]>> {
  await ensureWorkspaceInviteSchema()
  const map = new Map<string, WorkspaceInviteUseView[]>()
  if (codes && codes.length === 0) return map
  const conditions = [eq(workspaceInviteUses.workspaceId, workspaceId)]
  if (codes && codes.length > 0) {
    conditions.push(inArray(workspaceInviteUses.inviteCode, codes.slice(0, 100)))
  }
  const rows = await db
    .select({
      id: workspaceInviteUses.id,
      inviteCode: workspaceInviteUses.inviteCode,
      userId: workspaceInviteUses.userId,
      firstViewedAt: workspaceInviteUses.firstViewedAt,
      lastViewedAt: workspaceInviteUses.lastViewedAt,
      joinedAt: workspaceInviteUses.joinedAt,
      viewCount: workspaceInviteUses.viewCount,
      userName: user.name,
      userUsername: user.username,
      userEmail: user.email,
    })
    .from(workspaceInviteUses)
    .leftJoin(user, eq(user.id, workspaceInviteUses.userId))
    .where(and(...conditions))
    .orderBy(asc(workspaceInviteUses.firstViewedAt), asc(workspaceInviteUses.id))
    .limit(INVITE_USES_LIMIT)
  for (const row of rows) {
    const list = map.get(row.inviteCode) ?? []
    const signedIn = Boolean(row.userId)
    list.push({
      id: row.id,
      userId: row.userId ?? null,
      name: signedIn ? (row.userName ?? 'Kylrix user') : 'Anonymous',
      username: signedIn ? (row.userUsername ?? null) : null,
      email: signedIn ? (row.userEmail ?? null) : null,
      anonymous: !signedIn,
      firstViewedAt: row.firstViewedAt,
      lastViewedAt: row.lastViewedAt,
      joinedAt: row.joinedAt ?? null,
      viewCount: Number(row.viewCount),
    })
    map.set(row.inviteCode, list)
  }
  return map
}

async function personalWorkspaceName(userId: string): Promise<string> {
  const row = (
    await db
      .select({ name: user.name, username: user.username })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  const username =
    typeof row?.username === 'string' ? row.username.replace(/^@+/, '').trim() : ''
  const name = typeof row?.name === 'string' ? row.name.trim() : ''
  const handle = username || name
  return handle ? `${handle}'s workspace` : 'My workspace'
}

const WORKSPACE_ACCESS_CACHE_TTL_MS = 10_000
const WORKSPACE_ACCESS_CACHE_MAX = 5_000
const personalWorkspaceTasks = new Map<string, Promise<void>>()
const workspaceAccessCache = new Map<
  string,
  { value: WorkspaceAccess[]; expiresAt: number }
>()
const workspaceAccessInflight = new Map<string, Promise<WorkspaceAccess[]>>()
const workspaceSingleAccessCache = new Map<
  string,
  { value: WorkspaceAccess | null; expiresAt: number }
>()
const workspaceSingleAccessInflight = new Map<string, Promise<WorkspaceAccess | null>>()
const personalGrantCache = new Map<
  string,
  { value: PersonalWorkspaceGrants; expiresAt: number }
>()
const personalGrantInflight = new Map<string, Promise<PersonalWorkspaceGrants>>()

export function invalidateUserWorkspaceAccess(userId?: string): void {
  if (userId) {
    workspaceAccessCache.delete(userId)
    workspaceAccessInflight.delete(userId)
    personalGrantCache.delete(userId)
    personalGrantInflight.delete(userId)
    const prefix = `${userId}:`
    for (const key of workspaceSingleAccessCache.keys()) {
      if (key.startsWith(prefix)) workspaceSingleAccessCache.delete(key)
    }
    for (const key of workspaceSingleAccessInflight.keys()) {
      if (key.startsWith(prefix)) workspaceSingleAccessInflight.delete(key)
    }
    return
  }
  workspaceAccessCache.clear()
  workspaceAccessInflight.clear()
  workspaceSingleAccessCache.clear()
  workspaceSingleAccessInflight.clear()
  personalGrantCache.clear()
  personalGrantInflight.clear()
}

async function ensurePersonalWorkspaceUncached(userId: string): Promise<void> {
  if (!userId || typeof window !== 'undefined') return
  await ensureWorkspaceInviteSchema()
  const existing = (
    await db
      .select({
        id: workspaces.id,
        inviteCode: workspaces.inviteCode,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
      })
      .from(workspaces)
      .where(eq(workspaces.id, userId))
      .limit(1)
  ).at(0)
  if (existing && existing.creatorId !== userId && existing.ownerId !== userId) {
    // A row keyed by this user's id but owned by someone else is an attempted
    // personal-workspace takeover. Refuse to grant or upgrade membership.
    console.error('[workspaces] personal workspace id collision', { userId })
    throw new Error('Personal workspace is unavailable. Submit a report via Settings → General → Feature Request & Bug Report.')
  }
  const now = new Date().toISOString()
  if (!existing) {
    try {
      await db.insert(workspaces).values({
        id: userId,
        creatorId: userId,
        ownerId: userId,
        name: await personalWorkspaceName(userId),
        description: '',
        slug: null,
        inviteCode: mintInviteCode(),
        keyScheme: 'pending',
        isPublic: false,
        isAgentic: false,
        isLocked: false,
        createdAt: now,
        updatedAt: now,
      })
    } catch {
      // Another request may have materialized the row concurrently.
    }
  } else if (!existing.inviteCode) {
    await db
      .update(workspaces)
      .set({ inviteCode: mintInviteCode(), updatedAt: now })
      .where(eq(workspaces.id, userId))
  }
  const member = (
    await db
      .select({
        id: workspaceMembers.id,
        role: workspaceMembers.role,
        accessScope: workspaceMembers.accessScope,
        keychainScope: workspaceMembers.keychainScope,
      })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, userId), eq(workspaceMembers.userId, userId)),
      )
      .limit(1)
  ).at(0)
  if (!member) {
    await db
      .insert(workspaceMembers)
      .values({
        id: ulid(),
        workspaceId: userId,
        userId,
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        createdAt: now,
      })
      .onConflictDoNothing()
  } else if (
    member.role !== 'owner' ||
    member.accessScope !== 'admin' ||
    !member.keychainScope
  ) {
    await db
      .update(workspaceMembers)
      .set({ role: 'owner', accessScope: 'admin', keychainScope: true })
      .where(eq(workspaceMembers.id, member.id))
  }
}

export async function ensurePersonalWorkspace(userId: string): Promise<void> {
  if (!userId || typeof window !== 'undefined') return
  const existing = personalWorkspaceTasks.get(userId)
  if (existing) return existing
  if (personalWorkspaceTasks.size >= WORKSPACE_ACCESS_CACHE_MAX) {
    const first = personalWorkspaceTasks.keys().next().value
    if (first) personalWorkspaceTasks.delete(first)
  }
  const task = ensurePersonalWorkspaceUncached(userId).catch((error) => {
    personalWorkspaceTasks.delete(userId)
    throw error
  })
  personalWorkspaceTasks.set(userId, task)
  return task
}

async function loadUserWorkspaceAccess(userId: string): Promise<WorkspaceAccess[]> {
  await ensureWorkspaceInviteSchema()
  await ensurePersonalWorkspace(userId)
  const [owned, memberships] = await Promise.all([
    db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId))),
    db
      .select({
        workspaceId: workspaceMembers.workspaceId,
        role: workspaceMembers.role,
        accessScope: workspaceMembers.accessScope,
        keychainScope: workspaceMembers.keychainScope,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, userId)),
  ])
  const ownedIds = new Set(owned.map((row) => row.id))
  const accesses: WorkspaceAccess[] = owned.map((row) => ({
    workspaceId: row.id,
    userId,
    role: 'owner',
    scope: 'admin',
    keychainScope: true,
    isOwner: true,
  }))
  for (const row of memberships) {
    if (ownedIds.has(row.workspaceId)) continue
    accesses.push({
      workspaceId: row.workspaceId,
      userId,
      role: row.role,
      scope: normalizeAccessScope(row.role, row.accessScope),
      keychainScope: normalizeKeychainScope(row.role, row.keychainScope),
      isOwner: false,
    })
  }
  return accesses
}

export async function getUserWorkspaceAccess(userId: string): Promise<WorkspaceAccess[]> {
  if (!userId) return []
  const now = Date.now()
  const cached = workspaceAccessCache.get(userId)
  if (cached && cached.expiresAt > now) return cached.value
  const inflight = workspaceAccessInflight.get(userId)
  if (inflight) return inflight
  const promise = loadUserWorkspaceAccess(userId)
    .then((value) => {
      if (workspaceAccessCache.size >= WORKSPACE_ACCESS_CACHE_MAX) {
        const first = workspaceAccessCache.keys().next().value
        if (first) workspaceAccessCache.delete(first)
      }
      workspaceAccessCache.set(userId, {
        value,
        expiresAt: Date.now() + WORKSPACE_ACCESS_CACHE_TTL_MS,
      })
      return value
    })
    .finally(() => {
      if (workspaceAccessInflight.get(userId) === promise) {
        workspaceAccessInflight.delete(userId)
      }
    })
  workspaceAccessInflight.set(userId, promise)
  return promise
}

async function loadWorkspaceAccess(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  await ensureWorkspaceInviteSchema()
  if (workspaceId === userId) {
    await ensurePersonalWorkspace(userId)
    const personalRow = (
      await db
        .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1)
    ).at(0)
    if (!personalRow) return null
    if (personalRow.creatorId !== userId && personalRow.ownerId !== userId) return null
  }
  const owned = await db
    .select({ role: workspaceMembers.role })
    .from(workspaces)
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaces.id),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .where(
      and(
        eq(workspaces.id, workspaceId),
        or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)),
      ),
    )
    .limit(1)
  if (owned.length > 0) {
    return {
      workspaceId,
      userId,
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
      isOwner: true,
    }
  }
  const member = (
    await db
      .select({
        role: workspaceMembers.role,
        accessScope: workspaceMembers.accessScope,
        keychainScope: workspaceMembers.keychainScope,
      })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
      .limit(1)
  ).at(0)
  if (!member) return null
  return {
    workspaceId,
    userId,
    role: member.role,
    scope: normalizeAccessScope(member.role, member.accessScope),
    keychainScope: normalizeKeychainScope(member.role, member.keychainScope),
    isOwner: false,
  }
}

export async function getWorkspaceAccess(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  if (!userId || !workspaceId) return null
  const key = `${userId}:${workspaceId}`
  const now = Date.now()
  const cached = workspaceSingleAccessCache.get(key)
  if (cached && cached.expiresAt > now) return cached.value
  const inflight = workspaceSingleAccessInflight.get(key)
  if (inflight) return inflight
  const promise = loadWorkspaceAccess(userId, workspaceId)
    .then((value) => {
      if (workspaceSingleAccessCache.size >= WORKSPACE_ACCESS_CACHE_MAX * 4) {
        const first = workspaceSingleAccessCache.keys().next().value
        if (first) workspaceSingleAccessCache.delete(first)
      }
      workspaceSingleAccessCache.set(key, {
        value,
        expiresAt: Date.now() + WORKSPACE_ACCESS_CACHE_TTL_MS,
      })
      return value
    })
    .finally(() => {
      if (workspaceSingleAccessInflight.get(key) === promise) {
        workspaceSingleAccessInflight.delete(key)
      }
    })
  workspaceSingleAccessInflight.set(key, promise)
  return promise
}

export async function getWorkspaceCapabilities(userId: string): Promise<{
  readIds: string[]
  writeIds: string[]
  adminIds: string[]
  keychainIds: string[]
}> {
  const accesses = await getUserWorkspaceAccess(userId)
  return {
    readIds: accesses.map((access) => access.workspaceId),
    writeIds: accesses
      .filter((access) => access.scope === 'write' || access.scope === 'admin')
      .map((access) => access.workspaceId),
    adminIds: accesses.filter((access) => access.scope === 'admin').map((access) => access.workspaceId),
    keychainIds: accesses
      .filter((access) => access.keychainScope)
      .map((access) => access.workspaceId),
  }
}

export async function myWorkspaceIds(userId: string): Promise<string[]> {
  const accesses = await getUserWorkspaceAccess(userId)
  return accesses.map((access) => access.workspaceId)
}

export async function workspaceWritableIds(userId: string): Promise<string[]> {
  const { writeIds } = await getWorkspaceCapabilities(userId)
  return writeIds
}

export async function workspaceKeychainIds(userId: string): Promise<string[]> {
  const { keychainIds } = await getWorkspaceCapabilities(userId)
  return keychainIds
}

export async function canReadWorkspace(userId: string, workspaceId: string): Promise<boolean> {
  return Boolean(await getWorkspaceAccess(userId, workspaceId))
}

export async function canWriteToWorkspace(userId: string, workspaceId: string): Promise<boolean> {
  const access = await getWorkspaceAccess(userId, workspaceId)
  return Boolean(access && (access.scope === 'write' || access.scope === 'admin'))
}

export async function canUseWorkspaceKeychain(userId: string, workspaceId: string): Promise<boolean> {
  const access = await getWorkspaceAccess(userId, workspaceId)
  return Boolean(access?.keychainScope)
}

export async function canWriteWithWorkspaceKeychain(
  userId: string,
  workspaceId: string,
): Promise<boolean> {
  const access = await getWorkspaceAccess(userId, workspaceId)
  return Boolean(
    access && access.keychainScope && (access.scope === 'write' || access.scope === 'admin'),
  )
}

export type PersonalWorkspaceGrants = {
  readOwnerIds: string[]
  writeOwnerIds: string[]
  keychainOwnerIds: string[]
}

async function loadPersonalWorkspaceGrants(
  userId: string,
): Promise<PersonalWorkspaceGrants> {
  const accesses = await getUserWorkspaceAccess(userId)
  if (accesses.length === 0) {
    return { readOwnerIds: [], writeOwnerIds: [], keychainOwnerIds: [] }
  }
  const ids = Array.from(new Set(accesses.map((access) => access.workspaceId)))
  const rows = await db
    .select({ id: workspaces.id, creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(inArray(workspaces.id, ids))
    .limit(500)
  const personalIds = new Set(
    rows.filter((row) => row.id === (row.ownerId ?? row.creatorId)).map((row) => row.id),
  )
  const readOwnerIds = new Set<string>()
  const writeOwnerIds = new Set<string>()
  const keychainOwnerIds = new Set<string>()
  for (const access of accesses) {
    if (!personalIds.has(access.workspaceId)) continue
    readOwnerIds.add(access.workspaceId)
    if (access.scope === 'write' || access.scope === 'admin') {
      writeOwnerIds.add(access.workspaceId)
    }
    if (access.keychainScope) keychainOwnerIds.add(access.workspaceId)
  }
  return {
    readOwnerIds: Array.from(readOwnerIds),
    writeOwnerIds: Array.from(writeOwnerIds),
    keychainOwnerIds: Array.from(keychainOwnerIds),
  }
}

export async function getPersonalWorkspaceGrants(
  userId: string,
): Promise<PersonalWorkspaceGrants> {
  if (!userId) return { readOwnerIds: [], writeOwnerIds: [], keychainOwnerIds: [] }
  const now = Date.now()
  const cached = personalGrantCache.get(userId)
  if (cached && cached.expiresAt > now) return cached.value
  const inflight = personalGrantInflight.get(userId)
  if (inflight) return inflight
  const promise = loadPersonalWorkspaceGrants(userId)
    .then((value) => {
      if (personalGrantCache.size >= WORKSPACE_ACCESS_CACHE_MAX) {
        const first = personalGrantCache.keys().next().value
        if (first) personalGrantCache.delete(first)
      }
      personalGrantCache.set(userId, {
        value,
        expiresAt: Date.now() + WORKSPACE_ACCESS_CACHE_TTL_MS,
      })
      return value
    })
    .finally(() => {
      if (personalGrantInflight.get(userId) === promise) {
        personalGrantInflight.delete(userId)
      }
    })
  personalGrantInflight.set(userId, promise)
  return promise
}

export async function canAccessPersonalWorkspaceEntity(
  userId: string,
  ownerId: string,
  _mode: 'read' | 'write',
  _encrypted = false,
): Promise<boolean> {
  if (!userId || !ownerId) return false
  // Personal-scope objects are keyed by their owner's user id. Cross-user
  // workspace rows must never impersonate that scope id, so only the owner
  // can access personal entities here; shared access is resolved elsewhere.
  return userId === ownerId
}

export async function getWorkspaceOwnerId(workspaceId: string): Promise<string | null> {
  const row = (
    await db
      .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1)
  ).at(0)
  if (!row) return null
  return row.ownerId ?? row.creatorId
}

export async function listWorkspacesForUser(userId: string): Promise<Workspace[]> {
    if (!userId) return []
    await ensureWorkspaceInviteSchema()
    await ensurePersonalWorkspace(userId)

    const memberships = await db
      .select({
        workspaceId: workspaceMembers.workspaceId,
        role: workspaceMembers.role,
        accessScope: workspaceMembers.accessScope,
        keychainScope: workspaceMembers.keychainScope,
      })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))

    const memberById = new Map(memberships.map((row) => [row.workspaceId, row]))
    const memberIds = memberships.map((row) => row.workspaceId)

    const owned = await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        description: workspaces.description,
        isAgentic: workspaces.isAgentic,
        keyScheme: workspaces.keyScheme,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
      })
      .from(workspaces)
      .where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))

    const ownedIds = new Set(owned.map((row) => row.id))
    const sharedIds = memberIds.filter((id) => !ownedIds.has(id))

    const shared =
      sharedIds.length > 0
        ? await db
            .select({
              id: workspaces.id,
              name: workspaces.name,
              description: workspaces.description,
              isAgentic: workspaces.isAgentic,
              keyScheme: workspaces.keyScheme,
              creatorId: workspaces.creatorId,
              ownerId: workspaces.ownerId,
            })
            .from(workspaces)
            .where(inArray(workspaces.id, sharedIds))
        : []

    const isPersonalRow = (row: { id: string; creatorId: string; ownerId: string | null }) =>
      row.id === (row.ownerId ?? row.creatorId)

    return [
      ...owned.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        isAgentic: Boolean(row.isAgentic),
        isPersonal: isPersonalRow(row),
        role: 'owner' as const,
        scope: 'admin' as const,
        keychainScope: true,
        keyScheme: normalizeWorkspaceKeyScheme(row.keyScheme),
      })),
      ...shared.map((row) => {
        const membership = memberById.get(row.id)
        const role = membership?.role ?? 'member'
        return {
          id: row.id,
          name: row.name,
          description: row.description ?? '',
          isAgentic: Boolean(row.isAgentic),
          isPersonal: isPersonalRow(row),
          role: 'member' as const,
          scope: normalizeAccessScope(role, membership?.accessScope),
          keychainScope: normalizeKeychainScope(role, membership?.keychainScope),
          keyScheme: normalizeWorkspaceKeyScheme(row.keyScheme),
        }
      }),
    ].sort((a, b) => a.name.localeCompare(b.name))
  }

export const __serverFn_listWorkspaces_handler = async (): Promise<Workspace[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return listWorkspacesForUser(userId)
  }
export const listWorkspaces = createServerFn({ method: 'GET' }).handler(__serverFn_listWorkspaces_handler)

export async function workspaceRecipientIds(workspaceId: string): Promise<string[]> {
  const ids = new Set<string>()
  try {
    const [members, ownerRows] = await Promise.all([
      db
        .select({ userId: workspaceMembers.userId })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, workspaceId))
        .limit(500),
      db
        .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1),
    ])
    for (const member of members) ids.add(member.userId)
    const owner = ownerRows.at(0)
    if (owner?.creatorId) ids.add(owner.creatorId)
    if (owner?.ownerId) ids.add(owner.ownerId)
  } catch {
    /* best effort */
  }
  return Array.from(ids)
}

export const __serverFn_createWorkspace_validator = (input: { name?: string; description?: string }) => ({
    name: String(input.name ?? '').trim().slice(0, 120),
    description: String(input.description ?? '').trim().slice(0, 500),
  })
export const __serverFn_createWorkspace_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createWorkspace_validator> }): Promise<{ id: string; name: string }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a workspace')
    if (!data.name) throw new Error('Give the workspace a name')
    await assertCanCreateWorkspace(userId)
    await ensureWorkspaceInviteSchema()

    const now = new Date().toISOString()
    const id = ulid()

    await db.insert(workspaces).values({
      id,
      creatorId: userId,
      ownerId: userId,
      name: data.name,
      description: data.description,
      slug: null,
      inviteCode: mintInviteCode(),
      keyScheme: 'pending',
      isPublic: false,
      isAgentic: false,
      isLocked: false,
      createdAt: now,
      updatedAt: now,
    })

    await db.insert(workspaceMembers).values({
      id: ulid(),
      workspaceId: id,
      userId,
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
      createdAt: now,
    })
    invalidateUserWorkspaceAccess(userId)

    await broadcastRealtimeEvent({
      userId,
      kind: 'workspace',
      rowId: id,
      action: 'create',
      workspaceId: id,
      tableId: 'workspaces',
      payload: { id, name: data.name, description: data.description },
    })

    return { id, name: data.name }
  }
export const createWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_createWorkspace_validator).handler(__serverFn_createWorkspace_handler)

export type WorkspaceMemberView = {
  userId: string
  name: string
  email: string
  username: string | null
  image: string | null
  role: string
  scope: WorkspaceAccessScope
  keychainScope: boolean
  isYou: boolean
}

export async function canManageWorkspace(userId: string, workspaceId: string): Promise<boolean> {
  const access = await getWorkspaceAccess(userId, workspaceId)
  return access?.scope === 'admin'
}

export async function setWorkspaceMemberPermissions(input: {
  workspaceId: string
  userId: string
  scope: WorkspaceAccessScope
  keychainScope: boolean
}): Promise<void> {
  await assertWorkspaceCollaborationEnabled(input.workspaceId)
  if (input.keychainScope) await assertWorkspaceKeyReadyForKeychain(input.workspaceId)
  await db
    .update(workspaceMembers)
    .set({
      role: input.scope === 'admin' ? 'admin' : 'member',
      accessScope: input.scope,
      keychainScope: input.keychainScope,
    })
    .where(
      and(
        eq(workspaceMembers.workspaceId, input.workspaceId),
        eq(workspaceMembers.userId, input.userId),
      ),
    )
  invalidateUserWorkspaceAccess(input.userId)
  if (!input.keychainScope) {
    const revoked = await revokeWorkspaceEnvelopesForUser(input.workspaceId, input.userId)
    if (revoked) {
      await retireActiveWorkspaceKeyForRotation(input.workspaceId).catch(() => undefined)
    }
  }
  await broadcastRealtimeEvent({
    kind: 'workspace',
    rowId: input.workspaceId,
    action: 'update',
    workspaceId: input.workspaceId,
    tableId: 'workspaces',
    payload: {
      id: input.workspaceId,
      workspaceId: input.workspaceId,
      memberUserId: input.userId,
      scope: input.scope,
      keychainScope: input.keychainScope,
      permissionsUpdated: true,
    },
  })
}

export const __serverFn_listWorkspaceMembers_validator = (input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) })
export const __serverFn_listWorkspaceMembers_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listWorkspaceMembers_validator> }): Promise<WorkspaceMemberView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    await ensureWorkspaceInviteSchema()
    const personal = data.workspaceId === userId
    if (personal) {
      await ensurePersonalWorkspace(userId)
    } else if (!(await canReadWorkspace(userId, data.workspaceId))) {
      return []
    }

    const rows = await db
      .select({
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
        accessScope: workspaceMembers.accessScope,
        keychainScope: workspaceMembers.keychainScope,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, data.workspaceId))
      .orderBy(asc(workspaceMembers.createdAt))

    const missingAvatarIds = rows.filter((row) => !row.image).map((row) => row.userId)
    const avatars =
      missingAvatarIds.length > 0
        ? await resolveUserAvatars(missingAvatarIds)
        : new Map<string, string | null>()
    return rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      username: row.username ?? null,
      image: row.image ?? avatars.get(row.userId) ?? null,
      role: row.role,
      scope: normalizeAccessScope(row.role, row.accessScope),
      keychainScope: normalizeKeychainScope(row.role, row.keychainScope),
      isYou: row.userId === userId,
    }))
  }
export const listWorkspaceMembers = createServerFn({ method: 'GET' }).validator(__serverFn_listWorkspaceMembers_validator).handler(__serverFn_listWorkspaceMembers_handler)

export type WorkspaceCollaboratorCandidate = {
  id: string
  name: string
  email: string
  username: string | null
  profileUsername: string | null
}

export async function findWorkspaceCollaboratorByIdentifier(
  rawIdentifier: string,
): Promise<WorkspaceCollaboratorCandidate | null> {
  const identifier = rawIdentifier.trim().slice(0, 320)
  if (!identifier) return null
  const lowered = identifier.toLowerCase()
  const handle = identifier.replace(/^@+/, '').trim().toLowerCase()
  if (!handle) return null

  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      profileUsername: profiles.username,
    })
    .from(user)
    .leftJoin(profiles, eq(profiles.userId, user.id))
    .where(
      or(
        eq(user.id, identifier),
        sql`lower(trim(coalesce(${user.email}, ''))) = ${lowered}`,
        sql`lower(trim(coalesce(${user.username}, ''))) = ${handle}`,
        sql`lower(trim(coalesce(${user.displayUsername}, ''))) = ${handle}`,
        sql`lower(trim(coalesce(${profiles.username}, ''))) = ${handle}`,
      ),
    )
    .limit(1)
  const found = rows.at(0)
  if (!found) return null
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    username: found.username ?? found.profileUsername ?? null,
    profileUsername: found.profileUsername ?? null,
  }
}

export const __serverFn_addWorkspaceMember_validator = (input: { workspaceId: string; identifier: string; keychainScope?: boolean }) => ({
    workspaceId: String(input.workspaceId),
    identifier: String(input.identifier).trim().slice(0, 320),
    keychainScope: input.keychainScope === true,
  })
export const __serverFn_addWorkspaceMember_handler = async ({ data }: { data: ReturnType<typeof __serverFn_addWorkspaceMember_validator> }): Promise<WorkspaceMemberView> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage members')
    if (!data.identifier) throw new Error('Enter an email or username')
    await ensureWorkspaceInviteSchema()
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can add members')
    }
    await assertWorkspaceCollaborationEnabled(data.workspaceId)

    const found = await findWorkspaceCollaboratorByIdentifier(data.identifier)
    if (!found) throw new Error('No Kylrix account matches that email or username')
    if (found.id === userId) throw new Error('You are already in this workspace')

    const existing = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, data.workspaceId),
          eq(workspaceMembers.userId, found.id),
        ),
      )
      .limit(1)
    if (existing.length > 0) throw new Error('That person is already a member')

    const workspaceRows = await db
      .select({ name: workspaces.name, creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, data.workspaceId))
      .limit(1)
    const workspaceRow = workspaceRows.at(0)
    await assertWorkspaceMemberCapacity(
      workspaceRow?.ownerId ?? workspaceRow?.creatorId ?? userId,
      data.workspaceId,
    )
    const keychainScope = data.keychainScope === true
    if (keychainScope) await assertWorkspaceKeyReadyForKeychain(data.workspaceId)

    await db.insert(workspaceMembers).values({
      id: ulid(),
      workspaceId: data.workspaceId,
      userId: found.id,
      role: 'member',
      accessScope: 'write',
      keychainScope,
      createdAt: new Date().toISOString(),
    })
    invalidateUserWorkspaceAccess(found.id)

    await broadcastRealtimeEvent({
      userId,
      kind: 'workspace',
      rowId: data.workspaceId,
      action: 'update',
      workspaceId: data.workspaceId,
      tableId: 'workspaces',
      payload: {
        id: data.workspaceId,
        workspaceId: data.workspaceId,
        name: workspaceRow?.name,
        memberUserId: found.id,
        added: true,
        scope: 'write',
        keychainScope,
      },
    })

    try {
      const inviterRows = await db
        .select({ name: user.name, username: user.username })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
      const inviter = inviterRows.at(0)
      await notifyWorkspaceCollaborator({
        recipientId: found.id,
        recipientName: found.name,
        recipientEmail: found.email,
        recipientUsername: found.username ?? found.profileUsername ?? null,
        inviterId: userId,
        inviterName: inviter?.name ?? inviter?.username ?? null,
        workspaceId: data.workspaceId,
        workspaceName: workspaceRow?.name ?? 'a workspace',
        scope: 'write',
        keychainScope,
      })
    } catch {
      // notifications are best-effort and must not undo the membership
    }

    return {
      userId: found.id,
      name: found.name,
      email: found.email,
      username: found.username ?? found.profileUsername ?? null,
      image: await resolveUserAvatar(found.id),
      role: 'member',
      scope: 'write',
      keychainScope,
      isYou: false,
    }
  }
export const addWorkspaceMember = createServerFn({ method: 'POST' }).validator(__serverFn_addWorkspaceMember_validator).handler(__serverFn_addWorkspaceMember_handler)

export const __serverFn_updateWorkspaceMember_validator = (input: { workspaceId: string; userId: string; scope?: string; keychainScope?: boolean }) => ({
      workspaceId: String(input.workspaceId),
      userId: String(input.userId),
      scope: toWorkspaceAccessScope(input.scope) ?? null,
      keychainScope: Boolean(input.keychainScope),
    })
export const __serverFn_updateWorkspaceMember_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateWorkspaceMember_validator> }): Promise<WorkspaceMemberView> => {
    const actorId = await currentUserId()
    if (!actorId) throw new Error('Sign in to manage members')
    if (!data.scope) throw new Error('Choose read, write, or admin access')
    if (!data.userId) throw new Error('Choose a collaborator')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === actorId) await ensurePersonalWorkspace(actorId)
    if (!(await canManageWorkspace(actorId, data.workspaceId))) {
      throw new Error('Only workspace admins can change member permissions')
    }
    await assertWorkspaceCollaborationEnabled(data.workspaceId)

    const workspaceRows = await db
      .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, data.workspaceId))
      .limit(1)
    const workspace = workspaceRows.at(0)
    if (!workspace) throw new Error('Workspace not found')
    if (data.userId === workspace.creatorId || data.userId === workspace.ownerId) {
      throw new Error("The workspace owner's permissions cannot be changed")
    }

    const targetRows = await db
      .select({
        id: workspaceMembers.id,
        name: user.name,
        email: user.email,
        username: user.username,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, data.workspaceId),
          eq(workspaceMembers.userId, data.userId),
        ),
      )
      .limit(1)
    const target = targetRows.at(0)
    if (!target) throw new Error('That person is not a member of this workspace')

    const scope = data.scope
    await setWorkspaceMemberPermissions({
      workspaceId: data.workspaceId,
      userId: data.userId,
      scope,
      keychainScope: data.keychainScope,
    })
    return {
      userId: data.userId,
      name: target.name,
      email: target.email,
      username: target.username ?? null,
      image: await resolveUserAvatar(data.userId),
      role: scope === 'admin' ? 'admin' : 'member',
      scope,
      keychainScope: data.keychainScope,
      isYou: data.userId === actorId,
    }
  }
export const updateWorkspaceMember = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspaceMember_validator).handler(__serverFn_updateWorkspaceMember_handler)


async function workspaceLinkedObjectIds(workspaceId: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ entityId: workspaceObjects.entityId })
      .from(workspaceObjects)
      .where(eq(workspaceObjects.workspaceId, workspaceId))
      .limit(5000)
    return Array.from(new Set(rows.map((row) => row.entityId).filter(Boolean)))
  } catch {
    return []
  }
}

export async function revokeUserWorkspaceAccess(
  workspaceId: string,
  targetUserId: string,
  linkedObjectIds?: readonly string[],
): Promise<void> {
  const objectIds = linkedObjectIds
    ? Array.from(new Set(linkedObjectIds.filter(Boolean)))
    : await workspaceLinkedObjectIds(workspaceId)
  const resourceIds = Array.from(new Set([workspaceId, ...objectIds]))
  try {
    await db
      .delete(collaborators)
      .where(
        and(
          eq(collaborators.userId, targetUserId),
          inArray(collaborators.resourceId, resourceIds),
        ),
      )
  } catch {
    /* tables may not exist on older databases */
  }
  await revokeWorkspaceAccessTokensForUser(targetUserId, workspaceId, objectIds)
}

async function retireActiveWorkspaceKeyForRotation(workspaceId: string): Promise<void> {
  await ensureWorkspaceInviteSchema()
  const now = new Date().toISOString()
  await db
    .update(workspaceKeys)
    .set({ status: 'rotated', rotatedAt: now })
    .where(and(eq(workspaceKeys.workspaceId, workspaceId), eq(workspaceKeys.status, 'active')))
}

async function revokeWorkspaceEnvelopesForUser(
  workspaceId: string,
  targetUserId: string,
): Promise<boolean> {
  try {
    const existing = await db
      .select({ id: workspaceKeyEnvelopes.id })
      .from(workspaceKeyEnvelopes)
      .where(
        and(
          eq(workspaceKeyEnvelopes.workspaceId, workspaceId),
          eq(workspaceKeyEnvelopes.recipientUserId, targetUserId),
          isNull(workspaceKeyEnvelopes.revokedAt),
        ),
      )
      .limit(1)
    if (existing.length === 0) return false
    await db
      .update(workspaceKeyEnvelopes)
      .set({ revokedAt: new Date().toISOString() })
      .where(
        and(
          eq(workspaceKeyEnvelopes.workspaceId, workspaceId),
          eq(workspaceKeyEnvelopes.recipientUserId, targetUserId),
          isNull(workspaceKeyEnvelopes.revokedAt),
        ),
      )
    return true
  } catch {
    return false
  }
}

export async function cleanupWorkspaceRemoval(
  workspaceId: string,
  removedUserIds: readonly string[],
): Promise<void> {
  const linkedIds = await workspaceLinkedObjectIds(workspaceId)
  let revokedAny = false
  for (const targetUserId of Array.from(new Set(removedUserIds)).filter(Boolean)) {
    if (await revokeWorkspaceEnvelopesForUser(workspaceId, targetUserId)) revokedAny = true
    await revokeUserWorkspaceAccess(workspaceId, targetUserId, linkedIds)
    invalidateUserWorkspaceAccess(targetUserId)
  }
  if (revokedAny) {
    await retireActiveWorkspaceKeyForRotation(workspaceId).catch(() => undefined)
  }
}

export async function deleteWorkspaceLinkedCollaborators(workspaceId: string): Promise<void> {
  const linkedIds = await workspaceLinkedObjectIds(workspaceId)
  const resourceIds = Array.from(new Set([workspaceId, ...linkedIds]))
  try {
    await db.delete(collaborators).where(inArray(collaborators.resourceId, resourceIds))
  } catch {
    /* tables may not exist on older databases */
  }
}

export const __serverFn_removeWorkspaceMember_validator = (input: { workspaceId: string; userId: string }) => ({
    workspaceId: String(input.workspaceId),
    userId: String(input.userId),
  })
export const __serverFn_removeWorkspaceMember_handler = async ({ data }: { data: ReturnType<typeof __serverFn_removeWorkspaceMember_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage members')
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can remove members')
    }

    const workspaceRows = await db
      .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, data.workspaceId))
      .limit(1)
    const workspace = workspaceRows.at(0)
    if (!workspace) throw new Error('Workspace not found')
    if (data.userId === workspace.creatorId || data.userId === workspace.ownerId) {
      throw new Error('The workspace owner cannot be removed')
    }
    await ensureWorkspaceInviteSchema()

    const recipients = await workspaceRecipientIds(data.workspaceId)
    if (!recipients.includes(data.userId)) recipients.push(data.userId)
    if (!recipients.includes(userId)) recipients.push(userId)

    await db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, data.workspaceId),
          eq(workspaceMembers.userId, data.userId),
        ),
      )
    await cleanupWorkspaceRemoval(data.workspaceId, [data.userId])

    await broadcastRealtimeEvent({
      userId,
      recipientIds: recipients,
      kind: 'workspace',
      rowId: data.workspaceId,
      action: 'update',
      workspaceId: data.workspaceId,
      tableId: 'workspaces',
      payload: {
        id: data.workspaceId,
        workspaceId: data.workspaceId,
        memberUserId: data.userId,
        removed: true,
      },
    })

    return { ok: true }
  }
export const removeWorkspaceMember = createServerFn({ method: 'POST' }).validator(__serverFn_removeWorkspaceMember_validator).handler(__serverFn_removeWorkspaceMember_handler)

type DefaultInviteRow = {
  name: string
  code: string
  scope: string
  keychainScope: boolean
  expiresAt: string | null
}

type ScopedInviteRow = {
  id: string
  workspaceId: string
  code: string
  label: string | null
  accessScope: string
  keychainScope: boolean
  createdBy: string
  expiresAt: string | null
  createdAt: string
  keyScheme?: string | null
}

async function ensureWorkspaceDefaultInviteRow(workspaceId: string): Promise<DefaultInviteRow> {
  await ensureWorkspaceInviteSchema()
  const row = (
    await db
      .select({
        name: workspaces.name,
        code: workspaces.inviteCode,
        scope: workspaces.inviteAccessScope,
        keychainScope: workspaces.inviteKeychainScope,
        expiresAt: workspaces.inviteExpiresAt,
      })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1)
  ).at(0)
  if (!row) throw new Error('Workspace not found')
  let code = row.code
  if (!code) {
    code = mintInviteCode()
    await db
      .update(workspaces)
      .set({ inviteCode: code, updatedAt: new Date().toISOString() })
      .where(eq(workspaces.id, workspaceId))
  }
  return {
    name: row.name,
    code,
    scope: row.scope,
    keychainScope: Boolean(row.keychainScope),
    expiresAt: row.expiresAt ?? null,
  }
}

function buildDefaultInviteView(
  workspaceId: string,
  row: DefaultInviteRow,
  uses: WorkspaceInviteUseView[],
): WorkspaceInvite {
  const expiresAt = row.expiresAt ?? null
  return {
    kind: 'default',
    id: 'default',
    workspaceId,
    name: row.name,
    code: row.code,
    label: null,
    scope: normalizeAccessScope('member', row.scope),
    keychainScope: Boolean(row.keychainScope),
    expiresAt,
    expired: isInviteExpired(expiresAt),
    createdAt: null,
    createdByYou: false,
    uses,
  }
}

function buildScopedInviteView(
  row: ScopedInviteRow,
  viewerId: string,
  uses: WorkspaceInviteUseView[],
): WorkspaceScopedInviteView {
  const expiresAt = row.expiresAt ?? null
  return {
    kind: 'scoped',
    id: row.id,
    workspaceId: row.workspaceId,
    code: row.code,
    label: row.label ?? null,
    scope: normalizeAccessScope('member', row.accessScope),
    keychainScope: Boolean(row.keychainScope) && row.keyScheme !== 'legacy',
    expiresAt,
    expired: isInviteExpired(expiresAt),
    createdAt: row.createdAt,
    createdByYou: row.createdBy === viewerId,
    uses,
  }
}

async function loadWorkspaceScopedInviteRows(workspaceId: string): Promise<ScopedInviteRow[]> {
  await ensureWorkspaceInviteSchema()
  const rows = await db
    .select({
      id: workspaceScopedInvites.id,
      workspaceId: workspaceScopedInvites.workspaceId,
      code: workspaceScopedInvites.code,
      label: workspaceScopedInvites.label,
      accessScope: workspaceScopedInvites.accessScope,
      keychainScope: workspaceScopedInvites.keychainScope,
      createdBy: workspaceScopedInvites.createdBy,
      expiresAt: workspaceScopedInvites.expiresAt,
      createdAt: workspaceScopedInvites.createdAt,
      keyScheme: workspaces.keyScheme,
    })
    .from(workspaceScopedInvites)
    .innerJoin(workspaces, eq(workspaces.id, workspaceScopedInvites.workspaceId))
    .where(
      and(
        eq(workspaceScopedInvites.workspaceId, workspaceId),
        isNull(workspaceScopedInvites.revokedAt),
      ),
    )
    .orderBy(desc(workspaceScopedInvites.createdAt))
    .limit(100)
  return rows.map((row) => ({ ...row, expiresAt: row.expiresAt ?? null }))
}

export async function listWorkspaceInviteLinks(
  workspaceId: string,
  viewerId: string,
): Promise<{ defaultInvite: WorkspaceInvite; invites: WorkspaceScopedInviteView[] }> {
  await ensureWorkspaceInviteSchema()
  await assertWorkspaceCollaborationEnabled(workspaceId)
  const defaultRow = await ensureWorkspaceDefaultInviteRow(workspaceId)
  const scopedRows = await loadWorkspaceScopedInviteRows(workspaceId)
  const usesByCode = await loadWorkspaceInviteUses(workspaceId, [
    defaultRow.code,
    ...scopedRows.map((row) => row.code),
  ])
  const defaultInvite = buildDefaultInviteView(
    workspaceId,
    defaultRow,
    usesByCode.get(defaultRow.code) ?? [],
  )
  const invites = scopedRows.map((row) =>
    buildScopedInviteView(row, viewerId, usesByCode.get(row.code) ?? []),
  )
  return { defaultInvite, invites }
}

export async function ensureWorkspaceInviteLink(input: {
  workspaceId: string
  userId: string
  scope: WorkspaceAccessScope
  keychainScope: boolean
  label?: string | null
  expiresAt?: string | null
  noReuse?: boolean
}): Promise<EnsureWorkspaceInviteResult> {
  await ensureWorkspaceInviteSchema()
  await assertWorkspaceCollaborationEnabled(input.workspaceId)
  if (input.keychainScope) await assertWorkspaceKeyReadyForKeychain(input.workspaceId)
  const { workspaceId, userId, scope, keychainScope } = input
  const expiresAt = input.expiresAt === undefined ? null : input.expiresAt

  if (!input.noReuse) {
    const defaultRow = await ensureWorkspaceDefaultInviteRow(workspaceId)
    if (
      normalizeAccessScope('member', defaultRow.scope) === scope &&
      Boolean(defaultRow.keychainScope) === keychainScope &&
      !isInviteExpired(defaultRow.expiresAt)
    ) {
      const uses = (await loadWorkspaceInviteUses(workspaceId, [defaultRow.code])).get(
        defaultRow.code,
      )
      return {
        invite: buildDefaultInviteView(workspaceId, defaultRow, uses ?? []),
        reused: true,
      }
    }

    const candidates = await db
      .select({
        id: workspaceScopedInvites.id,
        workspaceId: workspaceScopedInvites.workspaceId,
        code: workspaceScopedInvites.code,
        label: workspaceScopedInvites.label,
        accessScope: workspaceScopedInvites.accessScope,
        keychainScope: workspaceScopedInvites.keychainScope,
        createdBy: workspaceScopedInvites.createdBy,
        expiresAt: workspaceScopedInvites.expiresAt,
        createdAt: workspaceScopedInvites.createdAt,
      })
      .from(workspaceScopedInvites)
      .where(
        and(
          eq(workspaceScopedInvites.workspaceId, workspaceId),
          isNull(workspaceScopedInvites.revokedAt),
        ),
      )
      .orderBy(desc(workspaceScopedInvites.createdAt))
      .limit(100)
    const match = candidates
      .map((row) => ({ ...row, expiresAt: row.expiresAt ?? null }))
      .find(
        (row) =>
          normalizeAccessScope('member', row.accessScope) === scope &&
          Boolean(row.keychainScope) === keychainScope &&
          !isInviteExpired(row.expiresAt),
      )
    if (match) {
      const uses = (await loadWorkspaceInviteUses(workspaceId, [match.code])).get(match.code)
      return {
        invite: buildScopedInviteView(match, userId, uses ?? []),
        reused: true,
      }
    }
  }

  const now = new Date().toISOString()
  const id = ulid()
  let code = mintInviteCode()
  let available = false
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const scopedCollision = await db
      .select({ id: workspaceScopedInvites.id })
      .from(workspaceScopedInvites)
      .where(eq(workspaceScopedInvites.code, code))
      .limit(1)
    const workspaceCollision = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.inviteCode, code))
      .limit(1)
    if (scopedCollision.length === 0 && workspaceCollision.length === 0) {
      available = true
      break
    }
    code = mintInviteCode()
  }
  if (!available) throw new Error('Could not allocate an invite code; try again')

  const label = input.label ?? null
  await db.insert(workspaceScopedInvites).values({
    id,
    workspaceId,
    code,
    label,
    accessScope: scope,
    keychainScope,
    createdBy: userId,
    revokedAt: null,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  })
  return {
    invite: {
      kind: 'scoped',
      id,
      workspaceId,
      code,
      label,
      scope,
      keychainScope,
      expiresAt,
      expired: isInviteExpired(expiresAt),
      createdAt: now,
      createdByYou: true,
      uses: [],
    },
    reused: false,
  }
}

export async function updateWorkspaceInviteLink(input: {
  workspaceId: string
  actorUserId: string
  inviteId: 'default'
  scope?: WorkspaceAccessScope
  keychainScope?: boolean
  label?: string | null
  expiresAt?: string | null
}): Promise<WorkspaceInvite>
export async function updateWorkspaceInviteLink(input: {
  workspaceId: string
  actorUserId: string
  inviteId: string
  scope?: WorkspaceAccessScope
  keychainScope?: boolean
  label?: string | null
  expiresAt?: string | null
}): Promise<WorkspaceInviteLink>
export async function updateWorkspaceInviteLink(input: {
  workspaceId: string
  actorUserId: string
  inviteId: string
  scope?: WorkspaceAccessScope
  keychainScope?: boolean
  label?: string | null
  expiresAt?: string | null
}): Promise<WorkspaceInviteLink> {
  await ensureWorkspaceInviteSchema()
  await assertWorkspaceCollaborationEnabled(input.workspaceId)
  if (input.keychainScope) await assertWorkspaceKeyReadyForKeychain(input.workspaceId)
  const now = new Date().toISOString()
  if (input.inviteId === 'default') {
    const row = await ensureWorkspaceDefaultInviteRow(input.workspaceId)
    const scope = input.scope ?? normalizeAccessScope('member', row.scope)
    const keychainScope = input.keychainScope ?? Boolean(row.keychainScope)
    const expiresAt = input.expiresAt === undefined ? row.expiresAt : input.expiresAt
    await db
      .update(workspaces)
      .set({
        inviteCode: row.code,
        inviteAccessScope: scope,
        inviteKeychainScope: keychainScope,
        inviteExpiresAt: expiresAt,
        updatedAt: now,
      })
      .where(eq(workspaces.id, input.workspaceId))
    const uses = (await loadWorkspaceInviteUses(input.workspaceId, [row.code])).get(row.code)
    return buildDefaultInviteView(
      input.workspaceId,
      { ...row, scope, keychainScope, expiresAt },
      uses ?? [],
    )
  }

  const updated = await db
    .update(workspaceScopedInvites)
    .set({
      ...(input.scope !== undefined ? { accessScope: input.scope } : {}),
      ...(input.keychainScope !== undefined ? { keychainScope: input.keychainScope } : {}),
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
      updatedAt: now,
    })
    .where(
      and(
        eq(workspaceScopedInvites.id, input.inviteId),
        eq(workspaceScopedInvites.workspaceId, input.workspaceId),
        isNull(workspaceScopedInvites.revokedAt),
      ),
    )
    .returning({
      id: workspaceScopedInvites.id,
      workspaceId: workspaceScopedInvites.workspaceId,
      code: workspaceScopedInvites.code,
      label: workspaceScopedInvites.label,
      accessScope: workspaceScopedInvites.accessScope,
      keychainScope: workspaceScopedInvites.keychainScope,
      createdBy: workspaceScopedInvites.createdBy,
      expiresAt: workspaceScopedInvites.expiresAt,
      createdAt: workspaceScopedInvites.createdAt,
    })
  const row = updated.at(0)
  if (!row) throw new Error('Invite not found or already revoked')
  const uses = (await loadWorkspaceInviteUses(input.workspaceId, [row.code])).get(row.code)
  return buildScopedInviteView(
    { ...row, expiresAt: row.expiresAt ?? null },
    input.actorUserId,
    uses ?? [],
  )
}

export async function revokeWorkspaceInviteLink(
  workspaceId: string,
  inviteId: string,
): Promise<{ id: string }> {
  if (inviteId === 'default') {
    throw new Error('The default invite link cannot be revoked; adjust its validity instead')
  }
  await ensureWorkspaceInviteSchema()
  const now = new Date().toISOString()
  await db
    .update(workspaceScopedInvites)
    .set({ revokedAt: now, updatedAt: now })
    .where(
      and(
        eq(workspaceScopedInvites.id, inviteId),
        eq(workspaceScopedInvites.workspaceId, workspaceId),
        isNull(workspaceScopedInvites.revokedAt),
      ),
    )
  return { id: inviteId }
}

export const __serverFn_getWorkspaceInvite_validator = (input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) })
export const __serverFn_getWorkspaceInvite_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getWorkspaceInvite_validator> }): Promise<WorkspaceInvite> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to view an invite link')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can share an invite link')
    }
    const links = await listWorkspaceInviteLinks(data.workspaceId, userId)
    return links.defaultInvite
  }
export const getWorkspaceInvite = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceInvite_validator).handler(__serverFn_getWorkspaceInvite_handler)

export const __serverFn_listWorkspaceScopedInvites_validator = (input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) })
export const __serverFn_listWorkspaceScopedInvites_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listWorkspaceScopedInvites_validator> }): Promise<WorkspaceScopedInviteView[]> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage scoped invites')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can manage scoped invites')
    }
    const links = await listWorkspaceInviteLinks(data.workspaceId, userId)
    return links.invites
  }
export const listWorkspaceScopedInvites = createServerFn({ method: 'GET' }).validator(__serverFn_listWorkspaceScopedInvites_validator).handler(__serverFn_listWorkspaceScopedInvites_handler)

function normalizeExpiryValidatorInput(input: {
  expiresAt?: string | null
  expiresInDays?: number | null
}): { expiresAt: string | null | undefined; expiresInDays: number | null | undefined } {
  return {
    expiresAt:
      input.expiresAt === undefined
        ? undefined
        : input.expiresAt === null
          ? null
          : String(input.expiresAt),
    expiresInDays:
      input.expiresInDays === undefined
        ? undefined
        : input.expiresInDays === null
          ? null
          : Number(input.expiresInDays),
  }
}

export const __serverFn_ensureWorkspaceInviteForPermissions_validator = (input: {
      workspaceId: string
      scope?: string
      keychainScope?: boolean
      label?: string
      expiresAt?: string | null
      expiresInDays?: number | null
      noReuse?: boolean
    }) => ({
      workspaceId: String(input.workspaceId),
      scope: toWorkspaceAccessScope(input.scope) ?? 'read',
      keychainScope: Boolean(input.keychainScope),
      label: input.label === undefined ? null : String(input.label).trim().slice(0, 80) || null,
      ...normalizeExpiryValidatorInput(input),
      noReuse: Boolean(input.noReuse),
    })
export const __serverFn_ensureWorkspaceInviteForPermissions_handler = async ({ data }: { data: ReturnType<typeof __serverFn_ensureWorkspaceInviteForPermissions_validator> }): Promise<EnsureWorkspaceInviteResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage invite links')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can manage invite links')
    }
    await assertWorkspaceCollaborationEnabled(data.workspaceId)
    if (data.keychainScope) await assertWorkspaceKeyReadyForKeychain(data.workspaceId)
    const expiry = normalizeInviteExpiry({
      expiresAt: data.expiresAt,
      expiresInDays: data.expiresInDays,
    })
    if (expiry.error) throw new Error(expiry.error)
    return ensureWorkspaceInviteLink({
      workspaceId: data.workspaceId,
      userId,
      scope: data.scope,
      keychainScope: data.keychainScope,
      label: data.label,
      expiresAt: expiry.value,
      noReuse: data.noReuse,
    })
  }
export const ensureWorkspaceInviteForPermissions = createServerFn({ method: 'POST' }).validator(__serverFn_ensureWorkspaceInviteForPermissions_validator).handler(__serverFn_ensureWorkspaceInviteForPermissions_handler)

export const __serverFn_updateWorkspaceScopedInvite_validator = (input: {
      workspaceId: string
      id: string
      scope?: string
      keychainScope?: boolean
      label?: string | null
      expiresAt?: string | null
      expiresInDays?: number | null
    }) => ({
      workspaceId: String(input.workspaceId),
      id: String(input.id),
      scope: toWorkspaceAccessScope(input.scope),
      keychainScope:
        typeof input.keychainScope === 'boolean' ? input.keychainScope : undefined,
      label:
        input.label === undefined
          ? undefined
          : String(input.label ?? '').trim().slice(0, 80) || null,
      ...normalizeExpiryValidatorInput(input),
    })
export const __serverFn_updateWorkspaceScopedInvite_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateWorkspaceScopedInvite_validator> }): Promise<WorkspaceScopedInviteView> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a scoped invite')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can update scoped invites')
    }
    await assertWorkspaceCollaborationEnabled(data.workspaceId)
    if (data.keychainScope) await assertWorkspaceKeyReadyForKeychain(data.workspaceId)
    const expiry = normalizeInviteExpiry({
      expiresAt: data.expiresAt,
      expiresInDays: data.expiresInDays,
    })
    if (expiry.error) throw new Error(expiry.error)
    const updated = await updateWorkspaceInviteLink({
      workspaceId: data.workspaceId,
      actorUserId: userId,
      inviteId: data.id,
      scope: data.scope,
      keychainScope: data.keychainScope,
      label: data.label,
      expiresAt: expiry.value,
    })
    if (updated.kind !== 'scoped') throw new Error('Invite not found or already revoked')
    return updated
  }
export const updateWorkspaceScopedInvite = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspaceScopedInvite_validator).handler(__serverFn_updateWorkspaceScopedInvite_handler)

export const __serverFn_updateWorkspaceDefaultInvite_validator = (input: {
      workspaceId: string
      scope?: string
      keychainScope?: boolean
      expiresAt?: string | null
      expiresInDays?: number | null
    }) => ({
      workspaceId: String(input.workspaceId),
      scope: toWorkspaceAccessScope(input.scope),
      keychainScope:
        typeof input.keychainScope === 'boolean' ? input.keychainScope : undefined,
      ...normalizeExpiryValidatorInput(input),
    })
export const __serverFn_updateWorkspaceDefaultInvite_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateWorkspaceDefaultInvite_validator> }): Promise<WorkspaceInvite> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update the invite link')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can update the invite link')
    }
    await assertWorkspaceCollaborationEnabled(data.workspaceId)
    if (data.keychainScope) await assertWorkspaceKeyReadyForKeychain(data.workspaceId)
    const expiry = normalizeInviteExpiry({
      expiresAt: data.expiresAt,
      expiresInDays: data.expiresInDays,
    })
    if (expiry.error) throw new Error(expiry.error)
    return updateWorkspaceInviteLink({
      workspaceId: data.workspaceId,
      actorUserId: userId,
      inviteId: 'default',
      scope: data.scope,
      keychainScope: data.keychainScope,
      expiresAt: expiry.value,
    })
  }
export const updateWorkspaceDefaultInvite = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspaceDefaultInvite_validator).handler(__serverFn_updateWorkspaceDefaultInvite_handler)

export const __serverFn_revokeWorkspaceScopedInvite_validator = (input: { workspaceId: string; id: string }) => ({
    workspaceId: String(input.workspaceId),
    id: String(input.id),
  })
export const __serverFn_revokeWorkspaceScopedInvite_handler = async ({ data }: { data: ReturnType<typeof __serverFn_revokeWorkspaceScopedInvite_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to revoke a scoped invite')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can revoke scoped invites')
    }
    return revokeWorkspaceInviteLink(data.workspaceId, data.id)
  }
export const revokeWorkspaceScopedInvite = createServerFn({ method: 'POST' }).validator(__serverFn_revokeWorkspaceScopedInvite_validator).handler(__serverFn_revokeWorkspaceScopedInvite_handler)

type ResolvedWorkspaceInvite = {
  workspaceId: string
  inviteId: string | null
  code: string
  expiresAt: string | null
  name: string
  description: string
  creatorId: string
  ownerId: string | null
  scope: WorkspaceAccessScope
  keychainScope: boolean
  scoped: boolean
  label: string | null
  legacy: boolean
}

async function resolveWorkspaceInvite(code: string): Promise<ResolvedWorkspaceInvite | null> {
  await ensureWorkspaceInviteSchema()
  const scoped = (
    await db
      .select({
        id: workspaceScopedInvites.id,
        code: workspaceScopedInvites.code,
        expiresAt: workspaceScopedInvites.expiresAt,
        workspaceId: workspaces.id,
        name: workspaces.name,
        description: workspaces.description,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
        accessScope: workspaceScopedInvites.accessScope,
        keychainScope: workspaceScopedInvites.keychainScope,
        keyScheme: workspaces.keyScheme,
        label: workspaceScopedInvites.label,
      })
      .from(workspaceScopedInvites)
      .innerJoin(workspaces, eq(workspaces.id, workspaceScopedInvites.workspaceId))
      .where(
        and(eq(workspaceScopedInvites.code, code), isNull(workspaceScopedInvites.revokedAt)),
      )
      .limit(1)
  ).at(0)
  if (scoped) {
    if (isInviteExpired(scoped.expiresAt)) return null
    return {
      workspaceId: scoped.workspaceId,
      inviteId: scoped.id,
      code: scoped.code,
      expiresAt: scoped.expiresAt ?? null,
      name: scoped.name,
      description: scoped.description ?? '',
      creatorId: scoped.creatorId,
      ownerId: scoped.ownerId,
      scope: normalizeAccessScope('member', scoped.accessScope),
      keychainScope: Boolean(scoped.keychainScope) && scoped.keyScheme === 'wdek_v1',
      scoped: true,
      label: scoped.label ?? null,
      legacy: scoped.keyScheme === 'legacy',
    }
  }
  const row = (
    await db
      .select({
        workspaceId: workspaces.id,
        code: workspaces.inviteCode,
        expiresAt: workspaces.inviteExpiresAt,
        name: workspaces.name,
        description: workspaces.description,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
        accessScope: workspaces.inviteAccessScope,
        keychainScope: workspaces.inviteKeychainScope,
        keyScheme: workspaces.keyScheme,
      })
      .from(workspaces)
      .where(eq(workspaces.inviteCode, code))
      .limit(1)
  ).at(0)
  if (!row) return null
  if (isInviteExpired(row.expiresAt)) return null
  return {
    workspaceId: row.workspaceId,
    inviteId: null,
    code: row.code ?? code,
    expiresAt: row.expiresAt ?? null,
    name: row.name,
    description: row.description ?? '',
    creatorId: row.creatorId,
    ownerId: row.ownerId,
    scope: normalizeAccessScope('member', row.accessScope),
    keychainScope: Boolean(row.keychainScope) && row.keyScheme === 'wdek_v1',
    scoped: false,
    label: null,
    legacy: row.keyScheme === 'legacy',
  }
}

export type WorkspaceJoinPreview = {
  workspaceId: string
  name: string
  description: string
  signedIn: boolean
  alreadyMember: boolean
  isOwner: boolean
  currentScope: WorkspaceAccessScope | null
  currentKeychainScope: boolean | null
  permissionsDiffer: boolean
  scope: WorkspaceAccessScope
  keychainScope: boolean
  scoped: boolean
  label: string | null
  collaborationDisabled: boolean
}

export const __serverFn_getWorkspaceJoinPreview_validator = (input: { code: string }) => ({ code: String(input.code).trim() })
export const __serverFn_getWorkspaceJoinPreview_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getWorkspaceJoinPreview_validator> }): Promise<WorkspaceJoinPreview | null> => {
    if (!data.code) return null
    const invite = await resolveWorkspaceInvite(data.code)
    if (!invite) return null
    const userId = await currentUserId()
    await recordWorkspaceInviteUse({
      workspaceId: invite.workspaceId,
      inviteId: invite.inviteId,
      inviteCode: invite.code,
      userId,
      joined: false,
    })
    const access = userId ? await getWorkspaceAccess(userId, invite.workspaceId) : null
    return {
      workspaceId: invite.workspaceId,
      name: invite.name,
      description: invite.description,
      signedIn: Boolean(userId),
      alreadyMember: Boolean(access),
      isOwner: Boolean(access?.isOwner),
      currentScope: access?.scope ?? null,
      currentKeychainScope: access?.keychainScope ?? null,
      permissionsDiffer: Boolean(
        access &&
          !access.isOwner &&
          (access.scope !== invite.scope || access.keychainScope !== invite.keychainScope),
      ),
      scope: invite.scope,
      keychainScope: invite.keychainScope,
      scoped: invite.scoped,
      label: invite.label,
      collaborationDisabled: invite.legacy,
    }
  }
export const getWorkspaceJoinPreview = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceJoinPreview_validator).handler(__serverFn_getWorkspaceJoinPreview_handler)

export const __serverFn_joinWorkspaceByCode_validator = (input: { code: string }) => ({ code: String(input.code).trim() })
export const __serverFn_joinWorkspaceByCode_handler = async ({ data }: { data: ReturnType<typeof __serverFn_joinWorkspaceByCode_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to join this workspace')
    if (!data.code) throw new Error('This invite link is not valid')
    const invite = await resolveWorkspaceInvite(data.code)
    if (!invite) throw new Error('This invite link is no longer valid')
    if (invite.legacy) throw new Error(LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)
    const existing = await getWorkspaceAccess(userId, invite.workspaceId)
    if (existing) {
      if (existing.isOwner) {
        await recordWorkspaceInviteUse({
          workspaceId: invite.workspaceId,
          inviteId: invite.inviteId,
          inviteCode: invite.code,
          userId,
          joined: false,
        })
        return {
          workspaceId: invite.workspaceId,
          name: invite.name,
          joined: false,
          alreadyMember: true,
          permissionsUpdated: false,
          scope: existing.scope,
          keychainScope: existing.keychainScope,
        }
      }

      const permissionsDiffer =
        existing.scope !== invite.scope || existing.keychainScope !== invite.keychainScope
      await setWorkspaceMemberPermissions({
        workspaceId: invite.workspaceId,
        userId,
        scope: invite.scope,
        keychainScope: invite.keychainScope,
      })
      await recordWorkspaceInviteUse({
        workspaceId: invite.workspaceId,
        inviteId: invite.inviteId,
        inviteCode: invite.code,
        userId,
        joined: true,
      })
      return {
        workspaceId: invite.workspaceId,
        name: invite.name,
        joined: false,
        alreadyMember: true,
        permissionsUpdated: permissionsDiffer,
        scope: invite.scope,
        keychainScope: invite.keychainScope,
      }
    }
    await assertWorkspaceMemberCapacity(invite.ownerId ?? invite.creatorId, invite.workspaceId)

    const now = new Date().toISOString()
    await db.insert(workspaceMembers).values({
      id: ulid(),
      workspaceId: invite.workspaceId,
      userId,
      role: invite.scope === 'admin' ? 'admin' : 'member',
      accessScope: invite.scope,
      keychainScope: invite.keychainScope,
      createdAt: now,
    })
    invalidateUserWorkspaceAccess(userId)
    await recordWorkspaceInviteUse({
      workspaceId: invite.workspaceId,
      inviteId: invite.inviteId,
      inviteCode: invite.code,
      userId,
      joined: true,
    })

    await broadcastRealtimeEvent({
      userId,
      kind: 'workspace',
      rowId: invite.workspaceId,
      action: 'update',
      workspaceId: invite.workspaceId,
      tableId: 'workspaces',
      payload: {
        id: invite.workspaceId,
        workspaceId: invite.workspaceId,
        name: invite.name,
        memberUserId: userId,
        joined: true,
        scope: invite.scope,
        keychainScope: invite.keychainScope,
      },
    })

    try {
      const ownerId = invite.ownerId ?? invite.creatorId
      if (ownerId && ownerId !== userId) {
        await createNotification({
          userId: ownerId,
          originatorId: userId,
          title: 'Someone joined your workspace',
          body: `A new member joined ${invite.name}.`,
          type: 'workspace',
          pointer: `/workspace/${invite.workspaceId}`,
        })
      }
    } catch {
      // notifications are best-effort
    }

    return {
      workspaceId: invite.workspaceId,
      name: invite.name,
      joined: true,
      alreadyMember: false,
      permissionsUpdated: false,
      scope: invite.scope,
      keychainScope: invite.keychainScope,
    }
  }
export const joinWorkspaceByCode = createServerFn({ method: 'POST' }).validator(__serverFn_joinWorkspaceByCode_validator).handler(__serverFn_joinWorkspaceByCode_handler)

async function isWorkspaceOwner(userId: string, workspaceId: string): Promise<boolean> {
  const owned = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(
      and(
        eq(workspaces.id, workspaceId),
        or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)),
      ),
    )
    .limit(1)
  return owned.length > 0
}

export const __serverFn_updateWorkspace_validator = (input: { id: string; name?: string; description?: string }) => ({
    id: String(input.id),
    name: typeof input.name === 'string' ? input.name.trim().slice(0, 120) : undefined,
    description:
      typeof input.description === 'string' ? input.description.trim().slice(0, 500) : undefined,
  })
export const __serverFn_updateWorkspace_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateWorkspace_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a workspace')
    if (data.id === userId) await ensurePersonalWorkspace(userId)
    if (!(await isWorkspaceOwner(userId, data.id))) {
      throw new Error('Only the workspace owner can change its details')
    }
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() }
    if (data.name !== undefined) {
      if (!data.name) throw new Error('Give the workspace a name')
      patch.name = data.name
    }
    if (data.description !== undefined) patch.description = data.description
    await db.update(workspaces).set(patch).where(eq(workspaces.id, data.id))
    await broadcastRealtimeEvent({
      userId,
      kind: 'workspace',
      rowId: data.id,
      action: 'update',
      workspaceId: data.id,
      tableId: 'workspaces',
      payload: {
        id: data.id,
        workspaceId: data.id,
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        updatedAt: patch.updatedAt,
      },
    })
    return { id: data.id }
  }
export const updateWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_updateWorkspace_validator).handler(__serverFn_updateWorkspace_handler)

export const __serverFn_deleteWorkspace_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_deleteWorkspace_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteWorkspace_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a workspace')
    if (data.id === userId) throw new Error('Your personal workspace cannot be deleted')
    if (!(await isWorkspaceOwner(userId, data.id))) {
      throw new Error('Only the workspace owner can delete it')
    }
    await ensureWorkspaceInviteSchema()
    const recipients = await workspaceRecipientIds(data.id)
    if (!recipients.includes(userId)) recipients.push(userId)
    await db.delete(workspaceInviteUses).where(eq(workspaceInviteUses.workspaceId, data.id))
    await db.delete(workspaceScopedInvites).where(eq(workspaceScopedInvites.workspaceId, data.id))
    await db.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, data.id))
    await cleanupWorkspaceRemoval(data.id, recipients)
    await deleteWorkspaceLinkedCollaborators(data.id)
    await db.delete(workspaceObjects).where(eq(workspaceObjects.workspaceId, data.id))
    await db.delete(workspaces).where(eq(workspaces.id, data.id))
    await broadcastRealtimeEvent({
      userId,
      recipientIds: recipients,
      kind: 'workspace',
      rowId: data.id,
      action: 'delete',
      workspaceId: data.id,
      tableId: 'workspaces',
      payload: { id: data.id, workspaceId: data.id, deleted: true },
    })
    return { id: data.id }
  }
export const deleteWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_deleteWorkspace_validator).handler(__serverFn_deleteWorkspace_handler)

export const __serverFn_leaveWorkspace_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_leaveWorkspace_handler = async ({ data }: { data: ReturnType<typeof __serverFn_leaveWorkspace_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to leave a workspace')
    if (await isWorkspaceOwner(userId, data.id)) {
      throw new Error('Owners must delete the workspace instead of leaving it')
    }
    await ensureWorkspaceInviteSchema()
    const recipients = await workspaceRecipientIds(data.id)
    if (!recipients.includes(userId)) recipients.push(userId)
    await db
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, data.id), eq(workspaceMembers.userId, userId)),
      )
    await cleanupWorkspaceRemoval(data.id, [userId])
    await broadcastRealtimeEvent({
      userId,
      recipientIds: recipients,
      kind: 'workspace',
      rowId: data.id,
      action: 'update',
      workspaceId: data.id,
      tableId: 'workspaces',
      payload: {
        id: data.id,
        workspaceId: data.id,
        memberUserId: userId,
        removed: true,
        left: true,
      },
    })
    return { id: data.id }
  }
export const leaveWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_leaveWorkspace_validator).handler(__serverFn_leaveWorkspace_handler)
