import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, inArray, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { workspaceMembers, workspaces } from './db/schema'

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
