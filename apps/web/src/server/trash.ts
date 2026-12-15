import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { events, forms, goals, ideas, vaultItems } from './db/schema'
import { canWriteToWorkspace, myWorkspaceIds } from './workspaces'
import { broadcastRealtimeEvent } from './realtime'

export type TrashKind = 'idea' | 'goal' | 'event' | 'form' | 'vault'

export type TrashItem = {
  kind: TrashKind
  id: string
  title: string
  deletedAt: string
}

const TRASH_KINDS: TrashKind[] = ['idea', 'goal', 'event', 'form', 'vault']

export function isTrashKind(value: unknown): value is TrashKind {
  return typeof value === 'string' && (TRASH_KINDS as string[]).includes(value)
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

async function canManageEntity(
  userId: string,
  ownerId: string,
  workspaceId: string | null,
): Promise<boolean> {
  if (ownerId === userId) return true
  if (!workspaceId) return false
  return canWriteToWorkspace(userId, workspaceId)
}

export async function listTrashForUser(userId: string, limit = 200): Promise<TrashItem[]> {
  const perKind = Math.min(200, Math.max(1, limit))
  const wsIds = await myWorkspaceIds(userId)
  const items: TrashItem[] = []

  const push = (item: TrashItem) => items.push(item)

  try {
    const scope =
      wsIds.length > 0
        ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds))
        : eq(ideas.userId, userId)
    const rows = await db
      .select({ id: ideas.id, title: ideas.title, updatedAt: ideas.updatedAt })
      .from(ideas)
      .where(and(scope, eq(ideas.isTrashed, true)))
      .orderBy(desc(ideas.updatedAt))
      .limit(perKind)
    for (const row of rows) {
      push({
        kind: 'idea',
        id: row.id,
        title: row.title || 'Untitled idea',
        deletedAt: row.updatedAt,
      })
    }
  } catch {
    // Skip a kind whose table/column is unavailable instead of failing the whole list.
  }

  try {
    const scope =
      wsIds.length > 0
        ? or(eq(goals.userId, userId), inArray(goals.workspaceId, wsIds))
        : eq(goals.userId, userId)
    const rows = await db
      .select({ id: goals.id, title: goals.title, updatedAt: goals.updatedAt })
      .from(goals)
      .where(and(scope, eq(goals.isTrashed, true)))
      .orderBy(desc(goals.updatedAt))
      .limit(perKind)
    for (const row of rows) {
      push({
        kind: 'goal',
        id: row.id,
        title: row.title || 'Untitled goal',
        deletedAt: row.updatedAt,
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const scope =
      wsIds.length > 0
        ? or(eq(events.creatorId, userId), inArray(events.workspaceId, wsIds))
        : eq(events.creatorId, userId)
    const rows = await db
      .select({ id: events.id, title: events.title, updatedAt: events.updatedAt })
      .from(events)
      .where(and(scope, or(eq(events.isTrash, true), eq(events.isDeleted, true))))
      .orderBy(desc(events.updatedAt))
      .limit(perKind)
    for (const row of rows) {
      push({
        kind: 'event',
        id: row.id,
        title: row.title || 'Untitled event',
        deletedAt: row.updatedAt,
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const scope =
      wsIds.length > 0
        ? or(eq(forms.userId, userId), inArray(forms.workspaceId, wsIds))
        : eq(forms.userId, userId)
    const rows = await db
      .select({ id: forms.id, title: forms.title, updatedAt: forms.updatedAt })
      .from(forms)
      .where(and(scope, eq(forms.isTrash, true)))
      .orderBy(desc(forms.updatedAt))
      .limit(perKind)
    for (const row of rows) {
      push({
        kind: 'form',
        id: row.id,
        title: row.title || 'Untitled form',
        deletedAt: row.updatedAt,
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  try {
    const scope =
      wsIds.length > 0
        ? or(eq(vaultItems.userId, userId), inArray(vaultItems.workspaceId, wsIds))
        : eq(vaultItems.userId, userId)
    const rows = await db
      .select({
        id: vaultItems.id,
        type: vaultItems.type,
        updatedAt: vaultItems.updatedAt,
      })
      .from(vaultItems)
      .where(and(scope, eq(vaultItems.isTrashed, true)))
      .orderBy(desc(vaultItems.updatedAt))
      .limit(perKind)
    for (const row of rows) {
      push({
        kind: 'vault',
        id: row.id,
        title: `Encrypted ${row.type || 'item'}`,
        deletedAt: row.updatedAt,
      })
    }
  } catch {
    // Skip unavailable kind.
  }

  return items
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
    .slice(0, perKind)
}

export const listTrash = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TrashItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return listTrashForUser(userId)
  },
)

async function broadcastTrashRestore(
  userId: string,
  kind: TrashKind,
  id: string,
  workspaceId: string | null,
) {
  const tableId =
    kind === 'idea' ? 'ideas' : kind === 'goal' ? 'goals' : kind === 'event' ? 'events' : kind === 'form' ? 'forms' : 'vault_items'
  await broadcastRealtimeEvent({
    userId,
    kind,
    rowId: id,
    action: 'update',
    workspaceId,
    tableId,
    payload: {
      id,
      restored: true,
      isTrashed: false,
      isTrash: false,
      isDeleted: false,
      updatedAt: new Date().toISOString(),
    },
  })
}

async function broadcastTrashPurge(
  userId: string,
  kind: TrashKind,
  id: string,
  workspaceId: string | null,
) {
  const tableId =
    kind === 'idea' ? 'ideas' : kind === 'goal' ? 'goals' : kind === 'event' ? 'events' : kind === 'form' ? 'forms' : 'vault_items'
  await broadcastRealtimeEvent({
    userId,
    kind,
    rowId: id,
    action: 'delete',
    workspaceId,
    tableId,
    payload: { id, purged: true, deleted: true },
  })
}

export async function restoreTrashItemForUser(userId: string, kind: TrashKind, id: string) {
  const now = new Date().toISOString()
  let workspaceId: string | null = null

  switch (kind) {
    case 'idea': {
      const rows = await db
        .select({ userId: ideas.userId, workspaceId: ideas.workspaceId })
        .from(ideas)
        .where(eq(ideas.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.update(ideas).set({ isTrashed: false, updatedAt: now }).where(eq(ideas.id, id))
      break
    }
    case 'goal': {
      const rows = await db
        .select({ userId: goals.userId, workspaceId: goals.workspaceId })
        .from(goals)
        .where(eq(goals.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.update(goals).set({ isTrashed: false, updatedAt: now }).where(eq(goals.id, id))
      break
    }
    case 'event': {
      const rows = await db
        .select({ creatorId: events.creatorId, workspaceId: events.workspaceId })
        .from(events)
        .where(eq(events.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.creatorId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db
        .update(events)
        .set({ isTrash: false, isDeleted: false, updatedAt: now })
        .where(eq(events.id, id))
      break
    }
    case 'form': {
      const rows = await db
        .select({ userId: forms.userId, workspaceId: forms.workspaceId })
        .from(forms)
        .where(eq(forms.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.update(forms).set({ isTrash: false, updatedAt: now }).where(eq(forms.id, id))
      break
    }
    case 'vault': {
      const rows = await db
        .select({ userId: vaultItems.userId, workspaceId: vaultItems.workspaceId })
        .from(vaultItems)
        .where(eq(vaultItems.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.update(vaultItems).set({ isTrashed: false, updatedAt: now }).where(eq(vaultItems.id, id))
      break
    }
  }

  await broadcastTrashRestore(userId, kind, id, workspaceId)
  return { kind, id, restored: true }
}

export const restoreTrashItem = createServerFn({ method: 'POST' })
  .validator((input: { kind: string; id: string }) => {
    if (!isTrashKind(input.kind)) throw new Error('Unknown trash item kind')
    return { kind: input.kind, id: String(input.id) }
  })
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to restore items')
    return restoreTrashItemForUser(userId, data.kind, data.id)
  })

export async function purgeTrashItemForUser(userId: string, kind: TrashKind, id: string) {
  let workspaceId: string | null = null

  switch (kind) {
    case 'idea': {
      const rows = await db
        .select({ userId: ideas.userId, workspaceId: ideas.workspaceId })
        .from(ideas)
        .where(eq(ideas.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(ideas).where(eq(ideas.id, id))
      break
    }
    case 'goal': {
      const rows = await db
        .select({ userId: goals.userId, workspaceId: goals.workspaceId })
        .from(goals)
        .where(eq(goals.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(goals).where(eq(goals.id, id))
      break
    }
    case 'event': {
      const rows = await db
        .select({ creatorId: events.creatorId, workspaceId: events.workspaceId })
        .from(events)
        .where(eq(events.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.creatorId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(events).where(eq(events.id, id))
      break
    }
    case 'form': {
      const rows = await db
        .select({ userId: forms.userId, workspaceId: forms.workspaceId })
        .from(forms)
        .where(eq(forms.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(forms).where(eq(forms.id, id))
      break
    }
    case 'vault': {
      const rows = await db
        .select({ userId: vaultItems.userId, workspaceId: vaultItems.workspaceId })
        .from(vaultItems)
        .where(eq(vaultItems.id, id))
        .limit(1)
      const row = rows.at(0)
      if (!row) throw new Error('Item not found')
      if (!(await canManageEntity(userId, row.userId, row.workspaceId))) {
        throw new Error('You do not have access to this item')
      }
      workspaceId = row.workspaceId
      await db.delete(vaultItems).where(eq(vaultItems.id, id))
      break
    }
  }

  await broadcastTrashPurge(userId, kind, id, workspaceId)
  return { kind, id, purged: true }
}

export const purgeTrashItem = createServerFn({ method: 'POST' })
  .validator((input: { kind: string; id: string }) => {
    if (!isTrashKind(input.kind)) throw new Error('Unknown trash item kind')
    return { kind: input.kind, id: String(input.id) }
  })
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete items')
    return purgeTrashItemForUser(userId, data.kind, data.id)
  })
