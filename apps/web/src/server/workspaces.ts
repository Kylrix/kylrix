import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq, inArray, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { collaborators, user, workspaceMembers, workspaceObjects, workspaces } from './db/schema'
import { createNotification } from './notifications'

export type Workspace = {
  id: string
  name: string
  description: string
  isAgentic: boolean
  role: 'owner' | 'member'
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listWorkspaces = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Workspace[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const memberships = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId))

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
            })
            .from(workspaces)
            .where(inArray(workspaces.id, sharedIds))
        : []

    return [
      ...owned.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        isAgentic: Boolean(row.isAgentic),
        role: 'owner' as const,
      })),
      ...shared.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        isAgentic: Boolean(row.isAgentic),
        role: 'member' as const,
      })),
    ].sort((a, b) => a.name.localeCompare(b.name))
  },
)

export async function myWorkspaceIds(userId: string): Promise<string[]> {
  const memberships = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId))
  const owned = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))
  return [...new Set([...memberships.map((row) => row.workspaceId), ...owned.map((row) => row.id)])]
}

export async function canWriteToWorkspace(userId: string, workspaceId: string): Promise<boolean> {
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
  if (owned.length > 0) return true

  const member = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1)
  return member.length > 0
}

export const createWorkspace = createServerFn({ method: 'POST' })
  .validator((input: { name?: string; description?: string }) => ({
    name: String(input.name ?? '').trim().slice(0, 120),
    description: String(input.description ?? '').trim().slice(0, 500),
  }))
  .handler(async ({ data }): Promise<{ id: string; name: string }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a workspace')
    if (!data.name) throw new Error('Give the workspace a name')

    const now = new Date().toISOString()
    const id = crypto.randomUUID()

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

    try {
      const workspaceRows = await db
        .select({ name: workspaces.name })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
      await createNotification({
        userId: found.id,
        originatorId: userId,
        title: 'Added to a workspace',
        body: `You now have access to ${workspaceRows.at(0)?.name ?? 'a workspace'}.`,
        type: 'workspace',
        pointer: `workspace:${data.workspaceId}`,
      })
    } catch {
      // notifications are best-effort
    }

    await db.insert(workspaceMembers).values({
      id: crypto.randomUUID(),
      workspaceId: id,
      userId,
      role: 'owner',
      createdAt: now,
    })

    return { id, name: data.name }
  })

export type WorkspaceMemberView = {
  userId: string
  name: string
  email: string
  username: string | null
  role: string
  isYou: boolean
}

export async function canManageWorkspace(userId: string, workspaceId: string): Promise<boolean> {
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
  if (owned.length > 0) return true

  const admin = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        inArray(workspaceMembers.role, ['owner', 'admin']),
      ),
    )
    .limit(1)
  return admin.length > 0
}

export const listWorkspaceMembers = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) }))
  .handler(async ({ data }): Promise<WorkspaceMemberView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    if (!(await canWriteToWorkspace(userId, data.workspaceId))) return []

    const rows = await db
      .select({
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
        name: user.name,
        email: user.email,
        username: user.username,
      })
      .from(workspaceMembers)
      .innerJoin(user, eq(user.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, data.workspaceId))
      .orderBy(asc(workspaceMembers.createdAt))

    return rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      username: row.username ?? null,
      role: row.role,
      isYou: row.userId === userId,
    }))
  })

export const addWorkspaceMember = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId: string; identifier: string }) => ({
    workspaceId: String(input.workspaceId),
    identifier: String(input.identifier).trim().slice(0, 320),
  }))
  .handler(async ({ data }): Promise<WorkspaceMemberView> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage members')
    if (!data.identifier) throw new Error('Enter an email or username')
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace owners can add members')
    }

    const identifier = data.identifier
    const candidates = await db
      .select({ id: user.id, name: user.name, email: user.email, username: user.username })
      .from(user)
      .where(
        or(
          eq(user.email, identifier),
          eq(user.username, identifier),
          eq(user.username, identifier.toLowerCase()),
        ),
      )
      .limit(1)
    const found = candidates.at(0)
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

    try {
      const workspaceRows = await db
        .select({ name: workspaces.name })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
      await createNotification({
        userId: found.id,
        originatorId: userId,
        title: 'Added to a workspace',
        body: `You now have access to ${workspaceRows.at(0)?.name ?? 'a workspace'}.`,
        type: 'workspace',
        pointer: `workspace:${data.workspaceId}`,
      })
    } catch {
      // notifications are best-effort
    }

    await db.insert(workspaceMembers).values({
      id: crypto.randomUUID(),
      workspaceId: data.workspaceId,
      userId: found.id,
      role: 'member',
      createdAt: new Date().toISOString(),
    })

    return {
      userId: found.id,
      name: found.name,
      email: found.email,
      username: found.username ?? null,
      role: 'member',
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
      throw new Error('Only workspace owners can remove members')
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

function mintInviteCode(): string {
  return crypto.randomUUID().replace(/-/g, '')
}

export type WorkspaceInvite = { workspaceId: string; name: string; code: string }

export const getWorkspaceInvite = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId: string }) => ({ workspaceId: String(input.workspaceId) }))
  .handler(async ({ data }): Promise<WorkspaceInvite> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to view an invite link')
    if (!(await canManageWorkspace(userId, data.workspaceId))) {
      throw new Error('Only workspace owners can share an invite link')
    }
    const row = (
      await db
        .select({ name: workspaces.name, code: workspaces.inviteCode })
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
    return { workspaceId: data.workspaceId, name: row.name, code }
  })

export type WorkspaceJoinPreview = {
  workspaceId: string
  name: string
  description: string
  signedIn: boolean
  alreadyMember: boolean
}

export const getWorkspaceJoinPreview = createServerFn({ method: 'GET' })
  .validator((input: { code: string }) => ({ code: String(input.code).trim() }))
  .handler(async ({ data }): Promise<WorkspaceJoinPreview | null> => {
    if (!data.code) return null
    const row = (
      await db
        .select({
          id: workspaces.id,
          name: workspaces.name,
          description: workspaces.description,
        })
        .from(workspaces)
        .where(eq(workspaces.inviteCode, data.code))
        .limit(1)
    ).at(0)
    if (!row) return null
    const userId = await currentUserId()
    const alreadyMember = userId ? await canWriteToWorkspace(userId, row.id) : false
    return {
      workspaceId: row.id,
      name: row.name,
      description: row.description ?? '',
      signedIn: Boolean(userId),
      alreadyMember,
    }
  })

export const joinWorkspaceByCode = createServerFn({ method: 'POST' })
  .validator((input: { code: string }) => ({ code: String(input.code).trim() }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to join this workspace')
    if (!data.code) throw new Error('This invite link is not valid')
    const workspace = (
      await db
        .select({
          id: workspaces.id,
          name: workspaces.name,
          creatorId: workspaces.creatorId,
          ownerId: workspaces.ownerId,
        })
        .from(workspaces)
        .where(eq(workspaces.inviteCode, data.code))
        .limit(1)
    ).at(0)
    if (!workspace) throw new Error('This invite link is no longer valid')
    if (await canWriteToWorkspace(userId, workspace.id)) {
      return { workspaceId: workspace.id, name: workspace.name, joined: false, alreadyMember: true }
    }

    const now = new Date().toISOString()
    await db.insert(workspaceMembers).values({
      id: crypto.randomUUID(),
      workspaceId: workspace.id,
      userId,
      role: 'member',
      createdAt: now,
    })

    try {
      const ownerId = workspace.ownerId ?? workspace.creatorId
      if (ownerId && ownerId !== userId) {
        await createNotification({
          userId: ownerId,
          originatorId: userId,
          title: 'Someone joined your workspace',
          body: `A new member joined ${workspace.name}.`,
          type: 'workspace',
          pointer: `workspace:${workspace.id}`,
        })
      }
    } catch {
      // notifications are best-effort
    }

    return { workspaceId: workspace.id, name: workspace.name, joined: true, alreadyMember: false }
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
    if (!(await isWorkspaceOwner(userId, data.id))) {
      throw new Error('Only the workspace owner can delete it')
    }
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
    await db
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, data.id), eq(workspaceMembers.userId, userId)),
      )
    return { id: data.id }
  })
