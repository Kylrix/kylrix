import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { auth } from './auth'
import { resolveUserAvatar, resolveUserAvatars } from './avatars'
import { db } from './db/client'
import {
  collaborators,
  profiles,
  user,
  workspaceMembers,
  workspaceObjects,
  workspaceScopedInvites,
  workspaces,
} from './db/schema'
import { ensureWorkspaceInviteSchema } from './db/migrate-workspaces'
import { createNotification, notifyWorkspaceCollaborator } from './notifications-send'
import { assertCanCreateWorkspace, assertWorkspaceMemberCapacity } from './billing/entitlements'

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
}

export type WorkspaceAccess = {
  workspaceId: string
  userId: string
  role: string
  scope: WorkspaceAccessScope
  keychainScope: boolean
  isOwner: boolean
}

function normalizeAccessScope(role: string, raw: string | null | undefined): WorkspaceAccessScope {
  if (role === 'owner' || role === 'admin') return 'admin'
  if (raw === 'read' || raw === 'write' || raw === 'admin') return raw
  return 'write'
}

function normalizeKeychainScope(role: string, raw: unknown): boolean {
  if (role === 'owner') return true
  if (raw === null || raw === undefined) return true
  return Boolean(raw)
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function mintInviteCode(): string {
  return ulid()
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

export async function ensurePersonalWorkspace(userId: string): Promise<void> {
  if (!userId || typeof window !== 'undefined') return
  await ensureWorkspaceInviteSchema()
  const existing = (
    await db
      .select({ id: workspaces.id, inviteCode: workspaces.inviteCode })
      .from(workspaces)
      .where(eq(workspaces.id, userId))
      .limit(1)
  ).at(0)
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
    await db.insert(workspaceMembers).values({
      id: ulid(),
      workspaceId: userId,
      userId,
      role: 'owner',
      accessScope: 'admin',
      keychainScope: true,
      createdAt: now,
    })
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

export async function getUserWorkspaceAccess(userId: string): Promise<WorkspaceAccess[]> {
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

export async function getWorkspaceAccess(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  await ensureWorkspaceInviteSchema()
  if (workspaceId === userId) await ensurePersonalWorkspace(userId)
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

export async function getPersonalWorkspaceGrants(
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

export async function canAccessPersonalWorkspaceEntity(
  userId: string,
  ownerId: string,
  mode: 'read' | 'write',
  encrypted = false,
): Promise<boolean> {
  if (!userId || !ownerId) return false
  if (userId === ownerId) return true
  const access = await getWorkspaceAccess(userId, ownerId)
  if (!access) return false
  if (mode === 'write' && access.scope !== 'write' && access.scope !== 'admin') return false
  if (encrypted && !access.keychainScope) return false
  return true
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

export const listWorkspaces = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Workspace[]> => {
    const userId = await currentUserId()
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
        }
      }),
    ].sort((a, b) => a.name.localeCompare(b.name))
  },
)

export const createWorkspace = createServerFn({ method: 'POST' })
  .validator((input: { name?: string; description?: string }) => ({
    name: String(input.name ?? '').trim().slice(0, 120),
    description: String(input.description ?? '').trim().slice(0, 500),
  }))
  .handler(async ({ data }): Promise<{ id: string; name: string }> => {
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

    return { id, name: data.name }
  })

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

export const listWorkspaceMembers = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) }))
  .handler(async ({ data }): Promise<WorkspaceMemberView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canReadWorkspace(userId, data.workspaceId))) return []

    const rows = await db
      .select({
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
        accessScope: workspaceMembers.accessScope,
        keychainScope: workspaceMembers.keychainScope,
        name: user.name,
        email: user.email,
        username: user.username,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, data.workspaceId))
      .orderBy(asc(workspaceMembers.createdAt))

    const avatars = await resolveUserAvatars(rows.map((row) => row.userId))
    return rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      username: row.username ?? null,
      image: avatars.get(row.userId) ?? null,
      role: row.role,
      scope: normalizeAccessScope(row.role, row.accessScope),
      keychainScope: normalizeKeychainScope(row.role, row.keychainScope),
      isYou: row.userId === userId,
    }))
  })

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

export const addWorkspaceMember = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId: string; identifier: string }) => ({
    workspaceId: String(input.workspaceId),
    identifier: String(input.identifier).trim().slice(0, 320),
  }))
  .handler(async ({ data }): Promise<WorkspaceMemberView> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage members')
    if (!data.identifier) throw new Error('Enter an email or username')
    await ensureWorkspaceInviteSchema()
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can add members')
    }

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

    await db.insert(workspaceMembers).values({
      id: ulid(),
      workspaceId: data.workspaceId,
      userId: found.id,
      role: 'member',
      accessScope: 'write',
      keychainScope: true,
      createdAt: new Date().toISOString(),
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
        keychainScope: true,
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
      keychainScope: true,
      isYou: false,
    }
  })

export const removeWorkspaceMember = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId: string; userId: string }) => ({
    workspaceId: String(input.workspaceId),
    userId: String(input.userId),
  }))
  .handler(async ({ data }) => {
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

    await db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, data.workspaceId),
          eq(workspaceMembers.userId, data.userId),
        ),
      )

    return { ok: true }
  })

export type WorkspaceInvite = {
  workspaceId: string
  name: string
  code: string
  scope: WorkspaceAccessScope
  keychainScope: boolean
}

export const getWorkspaceInvite = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) }))
  .handler(async ({ data }): Promise<WorkspaceInvite> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to view an invite link')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can share an invite link')
    }
    const row = (
      await db
        .select({
          name: workspaces.name,
          code: workspaces.inviteCode,
          scope: workspaces.inviteAccessScope,
          keychainScope: workspaces.inviteKeychainScope,
        })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!row) throw new Error('Workspace not found')
    let code = row.code
    if (!code) {
      code = mintInviteCode()
      await db
        .update(workspaces)
        .set({ inviteCode: code, updatedAt: new Date().toISOString() })
        .where(eq(workspaces.id, data.workspaceId))
    }
    return {
      workspaceId: data.workspaceId,
      name: row.name,
      code,
      scope: normalizeAccessScope('member', row.scope),
      keychainScope: Boolean(row.keychainScope),
    }
  })

export type WorkspaceScopedInviteView = {
  id: string
  workspaceId: string
  code: string
  label: string | null
  scope: WorkspaceAccessScope
  keychainScope: boolean
  createdAt: string
  createdByYou: boolean
}

export const listWorkspaceScopedInvites = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) }))
  .handler(async ({ data }): Promise<WorkspaceScopedInviteView[]> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage scoped invites')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can manage scoped invites')
    }
    const rows = await db
      .select({
        id: workspaceScopedInvites.id,
        workspaceId: workspaceScopedInvites.workspaceId,
        code: workspaceScopedInvites.code,
        label: workspaceScopedInvites.label,
        accessScope: workspaceScopedInvites.accessScope,
        keychainScope: workspaceScopedInvites.keychainScope,
        createdBy: workspaceScopedInvites.createdBy,
        createdAt: workspaceScopedInvites.createdAt,
      })
      .from(workspaceScopedInvites)
      .where(
        and(
          eq(workspaceScopedInvites.workspaceId, data.workspaceId),
          isNull(workspaceScopedInvites.revokedAt),
        ),
      )
      .orderBy(desc(workspaceScopedInvites.createdAt))
      .limit(100)

    return rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspaceId,
      code: row.code,
      label: row.label ?? null,
      scope: normalizeAccessScope('member', row.accessScope),
      keychainScope: Boolean(row.keychainScope),
      createdAt: row.createdAt,
      createdByYou: row.createdBy === userId,
    }))
  })

export const createWorkspaceScopedInvite = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      workspaceId: string
      scope?: string
      keychainScope?: boolean
      label?: string
    }) => ({
      workspaceId: String(input.workspaceId),
      scope:
        input.scope === 'write' || input.scope === 'admin' || input.scope === 'read'
          ? input.scope
          : 'read',
      keychainScope: Boolean(input.keychainScope),
      label: input.label === undefined ? null : String(input.label).trim().slice(0, 80) || null,
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceScopedInviteView> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a scoped invite')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can create scoped invites')
    }

    const now = new Date().toISOString()
    const id = ulid()
    let code = mintInviteCode()
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const collision = await db
        .select({ id: workspaceScopedInvites.id })
        .from(workspaceScopedInvites)
        .where(eq(workspaceScopedInvites.code, code))
        .limit(1)
      const workspaceCollision = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.inviteCode, code))
        .limit(1)
      if (collision.length === 0 && workspaceCollision.length === 0) break
      code = mintInviteCode()
    }

    await db.insert(workspaceScopedInvites).values({
      id,
      workspaceId: data.workspaceId,
      code,
      label: data.label,
      accessScope: data.scope,
      keychainScope: data.keychainScope,
      createdBy: userId,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    })

    return {
      id,
      workspaceId: data.workspaceId,
      code,
      label: data.label,
      scope: data.scope,
      keychainScope: data.keychainScope,
      createdAt: now,
      createdByYou: true,
    }
  })

export const updateWorkspaceScopedInvite = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      workspaceId: string
      id: string
      scope?: string
      keychainScope?: boolean
      label?: string | null
    }) => ({
      workspaceId: String(input.workspaceId),
      id: String(input.id),
      scope:
        input.scope === 'write' || input.scope === 'admin' || input.scope === 'read'
          ? input.scope
          : undefined,
      keychainScope:
        typeof input.keychainScope === 'boolean' ? input.keychainScope : undefined,
      label:
        input.label === undefined
          ? undefined
          : String(input.label ?? '').trim().slice(0, 80) || null,
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceScopedInviteView> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a scoped invite')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can update scoped invites')
    }
    const now = new Date().toISOString()
    const updated = await db
      .update(workspaceScopedInvites)
      .set({
        ...(data.scope !== undefined ? { accessScope: data.scope } : {}),
        ...(data.keychainScope !== undefined ? { keychainScope: data.keychainScope } : {}),
        ...(data.label !== undefined ? { label: data.label } : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(workspaceScopedInvites.id, data.id),
          eq(workspaceScopedInvites.workspaceId, data.workspaceId),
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
        createdAt: workspaceScopedInvites.createdAt,
      })
    const row = updated.at(0)
    if (!row) throw new Error('Invite not found or already revoked')
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      code: row.code,
      label: row.label ?? null,
      scope: normalizeAccessScope('member', row.accessScope),
      keychainScope: Boolean(row.keychainScope),
      createdAt: row.createdAt,
      createdByYou: row.createdBy === userId,
    }
  })

export const updateWorkspaceDefaultInvite = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      workspaceId: string
      scope?: string
      keychainScope?: boolean
    }) => ({
      workspaceId: String(input.workspaceId),
      scope:
        input.scope === 'write' || input.scope === 'admin' || input.scope === 'read'
          ? input.scope
          : undefined,
      keychainScope:
        typeof input.keychainScope === 'boolean' ? input.keychainScope : undefined,
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceInvite> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update the invite link')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can update the invite link')
    }
    const row = (
      await db
        .select({
          name: workspaces.name,
          code: workspaces.inviteCode,
          scope: workspaces.inviteAccessScope,
          keychainScope: workspaces.inviteKeychainScope,
        })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!row) throw new Error('Workspace not found')
    const code = row.code || mintInviteCode()
    const scope = data.scope ?? normalizeAccessScope('member', row.scope)
    const keychainScope = data.keychainScope ?? Boolean(row.keychainScope)
    await db
      .update(workspaces)
      .set({
        inviteCode: code,
        inviteAccessScope: scope,
        inviteKeychainScope: keychainScope,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(workspaces.id, data.workspaceId))
    return {
      workspaceId: data.workspaceId,
      name: row.name,
      code,
      scope,
      keychainScope,
    }
  })

export const revokeWorkspaceScopedInvite = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId: string; id: string }) => ({
    workspaceId: String(input.workspaceId),
    id: String(input.id),
  }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to revoke a scoped invite')
    await ensureWorkspaceInviteSchema()
    if (data.workspaceId === userId) await ensurePersonalWorkspace(userId)
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace admins can revoke scoped invites')
    }
    await db
      .update(workspaceScopedInvites)
      .set({ revokedAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(workspaceScopedInvites.id, data.id),
          eq(workspaceScopedInvites.workspaceId, data.workspaceId),
          isNull(workspaceScopedInvites.revokedAt),
        ),
      )
    return { id: data.id }
  })

type ResolvedWorkspaceInvite = {
  workspaceId: string
  name: string
  description: string
  creatorId: string
  ownerId: string | null
  scope: WorkspaceAccessScope
  keychainScope: boolean
  scoped: boolean
  label: string | null
}

async function resolveWorkspaceInvite(code: string): Promise<ResolvedWorkspaceInvite | null> {
  await ensureWorkspaceInviteSchema()
  const scoped = (
    await db
      .select({
        workspaceId: workspaces.id,
        name: workspaces.name,
        description: workspaces.description,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
        accessScope: workspaceScopedInvites.accessScope,
        keychainScope: workspaceScopedInvites.keychainScope,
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
    return {
      workspaceId: scoped.workspaceId,
      name: scoped.name,
      description: scoped.description ?? '',
      creatorId: scoped.creatorId,
      ownerId: scoped.ownerId,
      scope: normalizeAccessScope('member', scoped.accessScope),
      keychainScope: Boolean(scoped.keychainScope),
      scoped: true,
      label: scoped.label ?? null,
    }
  }
  const row = (
    await db
      .select({
        workspaceId: workspaces.id,
        name: workspaces.name,
        description: workspaces.description,
        creatorId: workspaces.creatorId,
        ownerId: workspaces.ownerId,
        accessScope: workspaces.inviteAccessScope,
        keychainScope: workspaces.inviteKeychainScope,
      })
      .from(workspaces)
      .where(eq(workspaces.inviteCode, code))
      .limit(1)
  ).at(0)
  if (!row) return null
  return {
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description ?? '',
    creatorId: row.creatorId,
    ownerId: row.ownerId,
    scope: normalizeAccessScope('member', row.accessScope),
    keychainScope: Boolean(row.keychainScope),
    scoped: false,
    label: null,
  }
}

export type WorkspaceJoinPreview = {
  workspaceId: string
  name: string
  description: string
  signedIn: boolean
  alreadyMember: boolean
  scope: WorkspaceAccessScope
  keychainScope: boolean
  scoped: boolean
  label: string | null
}

export const getWorkspaceJoinPreview = createServerFn({ method: 'GET' })
  .validator((input: { code: string }) => ({ code: String(input.code).trim() }))
  .handler(async ({ data }): Promise<WorkspaceJoinPreview | null> => {
    if (!data.code) return null
    const invite = await resolveWorkspaceInvite(data.code)
    if (!invite) return null
    const userId = await currentUserId()
    const access = userId ? await getWorkspaceAccess(userId, invite.workspaceId) : null
    return {
      workspaceId: invite.workspaceId,
      name: invite.name,
      description: invite.description,
      signedIn: Boolean(userId),
      alreadyMember: Boolean(access),
      scope: invite.scope,
      keychainScope: invite.keychainScope,
      scoped: invite.scoped,
      label: invite.label,
    }
  })

export const joinWorkspaceByCode = createServerFn({ method: 'POST' })
  .validator((input: { code: string }) => ({ code: String(input.code).trim() }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to join this workspace')
    if (!data.code) throw new Error('This invite link is not valid')
    const invite = await resolveWorkspaceInvite(data.code)
    if (!invite) throw new Error('This invite link is no longer valid')
    const existing = await getWorkspaceAccess(userId, invite.workspaceId)
    if (existing) {
      return {
        workspaceId: invite.workspaceId,
        name: invite.name,
        joined: false,
        alreadyMember: true,
        scope: existing.scope,
        keychainScope: existing.keychainScope,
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
      scope: invite.scope,
      keychainScope: invite.keychainScope,
    }
  })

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

export const updateWorkspace = createServerFn({ method: 'POST' })
  .validator((input: { id: string; name?: string; description?: string }) => ({
    id: String(input.id),
    name: typeof input.name === 'string' ? input.name.trim().slice(0, 120) : undefined,
    description:
      typeof input.description === 'string' ? input.description.trim().slice(0, 500) : undefined,
  }))
  .handler(async ({ data }) => {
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
    return { id: data.id }
  })

export const deleteWorkspace = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a workspace')
    if (data.id === userId) throw new Error('Your personal workspace cannot be deleted')
    if (!(await isWorkspaceOwner(userId, data.id))) {
      throw new Error('Only the workspace owner can delete it')
    }
    await ensureWorkspaceInviteSchema()
    await db.delete(workspaceScopedInvites).where(eq(workspaceScopedInvites.workspaceId, data.id))
    await db.delete(workspaceObjects).where(eq(workspaceObjects.workspaceId, data.id))
    await db.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, data.id))
    await db.delete(collaborators).where(eq(collaborators.resourceId, data.id))
    await db.delete(workspaces).where(eq(workspaces.id, data.id))
    return { id: data.id }
  })

export const leaveWorkspace = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to leave a workspace')
    if (await isWorkspaceOwner(userId, data.id)) {
      throw new Error('Owners must delete the workspace instead of leaving it')
    }
    await ensureWorkspaceInviteSchema()
    await db
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, data.id), eq(workspaceMembers.userId, userId)),
      )
    return { id: data.id }
  })
