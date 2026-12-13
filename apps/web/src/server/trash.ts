import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { events, forms, goals, ideas, vaultItems } from './db/schema'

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

export async function listTrashForUser(userId: string, limit = 200): Promise<TrashItem[]> {
  const perKind = Math.min(200, Math.max(1, limit))
  const items: TrashItem[] = []

  const ideaRows = await db
    .select({ id: ideas.id, title: ideas.title, updatedAt: ideas.updatedAt })
    .from(ideas)
    .where(and(eq(ideas.userId, userId), eq(ideas.isTrashed, true)))
    .orderBy(desc(ideas.updatedAt))
    .limit(perKind)
  for (const row of ideaRows) {
    items.push({
      kind: 'idea',
      id: row.id,
      title: row.title || 'Untitled idea',
      deletedAt: row.updatedAt,
    })
  }

  const goalRows = await db
    .select({ id: goals.id, title: goals.title, updatedAt: goals.updatedAt })
    .from(goals)
    .where(and(eq(goals.userId, userId), eq(goals.isTrashed, true)))
    .orderBy(desc(goals.updatedAt))
    .limit(perKind)
  for (const row of goalRows) {
    items.push({
      kind: 'goal',
      id: row.id,
      title: row.title || 'Untitled goal',
      deletedAt: row.updatedAt,
    })
  }

  const eventRows = await db
    .select({ id: events.id, title: events.title, updatedAt: events.updatedAt })
    .from(events)
    .where(and(eq(events.creatorId, userId), or(eq(events.isTrash, true), eq(events.isDeleted, true))))
    .orderBy(desc(events.updatedAt))
    .limit(perKind)
  for (const row of eventRows) {
    items.push({
      kind: 'event',
      id: row.id,
      title: row.title || 'Untitled event',
      deletedAt: row.updatedAt,
    })
  }

  const formRows = await db
    .select({ id: forms.id, title: forms.title, updatedAt: forms.updatedAt })
    .from(forms)
    .where(and(eq(forms.userId, userId), eq(forms.isTrash, true)))
    .orderBy(desc(forms.updatedAt))
    .limit(perKind)
  for (const row of formRows) {
    items.push({
      kind: 'form',
      id: row.id,
      title: row.title || 'Untitled form',
      deletedAt: row.updatedAt,
    })
  }

  const vaultRows = await db
    .select({
      id: vaultItems.id,
      title: vaultItems.title,
      type: vaultItems.type,
      updatedAt: vaultItems.updatedAt,
    })
    .from(vaultItems)
    .where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, true)))
    .orderBy(desc(vaultItems.updatedAt))
    .limit(perKind)
  for (const row of vaultRows) {
    items.push({
      kind: 'vault',
      id: row.id,
      title: `Encrypted ${row.type || 'item'}`,
      deletedAt: row.updatedAt,
    })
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

export async function restoreTrashItemForUser(userId: string, kind: TrashKind, id: string) {
  const now = new Date().toISOString()

  switch (kind) {
    case 'idea':
      await db
        .update(ideas)
        .set({ isTrashed: false, updatedAt: now })
        .where(and(eq(ideas.id, id), eq(ideas.userId, userId)))
      break
    case 'goal':
      await db
        .update(goals)
        .set({ isTrashed: false, updatedAt: now })
        .where(and(eq(goals.id, id), eq(goals.userId, userId)))
      break
    case 'event':
      await db
        .update(events)
        .set({ isTrash: false, isDeleted: false, updatedAt: now })
        .where(and(eq(events.id, id), eq(events.creatorId, userId)))
      break
    case 'form':
      await db
        .update(forms)
        .set({ isTrash: false, updatedAt: now })
        .where(and(eq(forms.id, id), eq(forms.userId, userId)))
      break
    case 'vault':
      await db
        .update(vaultItems)
        .set({ isTrashed: false, updatedAt: now })
        .where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)))
      break
  }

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
  switch (kind) {
    case 'idea':
      await db.delete(ideas).where(and(eq(ideas.id, id), eq(ideas.userId, userId)))
      break
    case 'goal':
      await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, userId)))
      break
    case 'event':
      await db.delete(events).where(and(eq(events.id, id), eq(events.creatorId, userId)))
      break
    case 'form':
      await db.delete(forms).where(and(eq(forms.id, id), eq(forms.userId, userId)))
      break
    case 'vault':
      await db.delete(vaultItems).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)))
      break
  }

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
