import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { ideas, workspaceObjects } from './db/schema'
import { canWriteToWorkspace, myWorkspaceIds } from './workspaces'

export type Idea = {
  id: string
  title: string
  content: string
  summary: string | null
  tags: string[]
  isPinned: boolean
  isLocked: boolean
  isEncrypted: boolean
  isPublic: boolean
  workspaceId: string | null
  createdAt: string
  updatedAt: string
}

const LIST_LIMIT = 200

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : []
  } catch {
    return []
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listIdeas = createServerFn({ method: 'GET' }).handler(async (): Promise<Idea[]> => {
  const userId = await currentUserId()
  if (!userId) return []

  const wsIds = await myWorkspaceIds(userId)
  const scope =
    wsIds.length > 0
      ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds))
      : eq(ideas.userId, userId)

  const rows = await db
    .select({
      id: ideas.id,
      title: ideas.title,
      content: ideas.content,
      summary: ideas.summary,
      tags: ideas.tags,
      isPinned: ideas.isPinned,
      isLocked: ideas.isLocked,
      isEncrypted: ideas.isEncrypted,
      isPublished: ideas.isPublished,
      workspaceId: ideas.workspaceId,
      createdAt: ideas.createdAt,
      updatedAt: ideas.updatedAt,
    })
    .from(ideas)
    .where(and(scope, eq(ideas.isTrashed, false)))
    .orderBy(desc(ideas.isPinned), desc(ideas.updatedAt))
    .limit(LIST_LIMIT)

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    summary: row.summary,
    tags: parseTags(row.tags),
    isPinned: Boolean(row.isPinned),
    isLocked: Boolean(row.isLocked),
    isEncrypted: Boolean(row.isEncrypted),
    isPublic: Boolean(row.isPublished),
    workspaceId: row.workspaceId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
})

export const createIdea = createServerFn({ method: 'POST' })
  .validator((input: { title?: string; content?: string; workspaceId?: string | null }) => ({
    title: String(input.title ?? '').trim().slice(0, 206),
    content: String(input.content ?? '').slice(0, 200_000),
    workspaceId: input.workspaceId ? String(input.workspaceId) : null,
  }))
  .handler(async ({ data }): Promise<Idea> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create an idea')
    if (!data.title && !data.content.trim()) throw new Error('Add a title or some content first')

    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }

    const now = new Date().toISOString()
    const title = data.title || data.content.trim().split('\n')[0].slice(0, 206)
    const id = crypto.randomUUID()

    await db.insert(ideas).values({
      id,
      userId,
      title,
      content: data.content,
      isWorkspace: Boolean(data.workspaceId),
      workspaceId: data.workspaceId,
      createdAt: now,
      updatedAt: now,
    })

    if (data.workspaceId) {
      await db.insert(workspaceObjects).values({
        id: crypto.randomUUID(),
        workspaceId: data.workspaceId,
        entityKind: 'note',
        entityId: id,
        userId,
        createdAt: now,
      })
    }

    return {
      id,
      title,
      content: data.content,
      summary: null,
      tags: [],
      isPinned: false,
      isLocked: false,
      isEncrypted: false,
      isPublic: false,
      workspaceId: data.workspaceId,
      createdAt: now,
      updatedAt: now,
    }
  })

export const getIdea = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<Idea | null> => {
    const userId = await currentUserId()
    if (!userId) return null

    const wsIds = await myWorkspaceIds(userId)
    const scope =
      wsIds.length > 0
        ? or(eq(ideas.userId, userId), inArray(ideas.workspaceId, wsIds))
        : eq(ideas.userId, userId)

    const rows = await db
      .select({
        id: ideas.id,
        title: ideas.title,
        content: ideas.content,
        summary: ideas.summary,
        tags: ideas.tags,
        isPinned: ideas.isPinned,
        isLocked: ideas.isLocked,
        isEncrypted: ideas.isEncrypted,
        workspaceId: ideas.workspaceId,
        createdAt: ideas.createdAt,
        updatedAt: ideas.updatedAt,
      })
      .from(ideas)
      .where(and(eq(ideas.id, data.id), scope, eq(ideas.isTrashed, false)))
      .limit(1)

    const row = rows.at(0)
    if (!row) return null

    return {
      id: row.id,
      title: row.title,
      content: row.content,
      summary: row.summary,
      tags: parseTags(row.tags),
      isPinned: Boolean(row.isPinned),
      isLocked: Boolean(row.isLocked),
      isEncrypted: Boolean(row.isEncrypted),
      workspaceId: row.workspaceId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  })

export const updateIdea = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id: string
      title?: string
      content?: string
      isPinned?: boolean
      isPublic?: boolean
      tags?: string[]
    }) => ({
      id: String(input.id),
      title: input.title === undefined ? undefined : String(input.title).trim().slice(0, 206),
      content: input.content === undefined ? undefined : String(input.content).slice(0, 200_000),
      isPinned: input.isPinned,
      isPublic: input.isPublic,
      tags: Array.isArray(input.tags)
        ? input.tags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 30)
        : undefined,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update an idea')

    const rows = await db
      .select({ isEncrypted: ideas.isEncrypted, isLocked: ideas.isLocked, workspaceId: ideas.workspaceId })
      .from(ideas)
      .where(eq(ideas.id, data.id))
      .limit(1)
    const existing = rows.at(0)
    if (!existing) throw new Error('Idea not found')
    if (existing.workspaceId && !(await canWriteToWorkspace(userId, existing.workspaceId))) {
      throw new Error('You do not have access to this idea')
    }

    const patch: Partial<typeof ideas.$inferInsert> = { updatedAt: new Date().toISOString() }
    if (data.isPinned !== undefined) patch.isPinned = data.isPinned
    if (data.tags !== undefined) patch.tags = JSON.stringify(data.tags)
    if (data.isPublic !== undefined) {
      patch.isPublic = data.isPublic
      patch.isPublished = data.isPublic
    }

    const contentLocked = Boolean(existing.isEncrypted) || Boolean(existing.isLocked)
    if (!contentLocked) {
      if (data.title !== undefined) patch.title = data.title
      if (data.content !== undefined) patch.content = data.content
    }

    await db
      .update(ideas)
      .set(patch)
      .where(eq(ideas.id, data.id))

    return { id: data.id }
  })

export const deleteIdea = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete an idea')
    if (!data.id) throw new Error('Missing idea id')

    const rows = await db
      .select({ workspaceId: ideas.workspaceId })
      .from(ideas)
      .where(eq(ideas.id, data.id))
      .limit(1)
    const existing = rows.at(0)
    if (!existing) throw new Error('Idea not found')
    if (existing.workspaceId && !(await canWriteToWorkspace(userId, existing.workspaceId))) {
      throw new Error('You do not have access to this idea')
    }

    await db
      .update(ideas)
      .set({ isTrashed: true, updatedAt: new Date().toISOString() })
      .where(eq(ideas.id, data.id))

    return { id: data.id }
  })
