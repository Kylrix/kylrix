import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { comments, events, goals, ideas, user } from './db/schema'

export type NoteComment = {
  id: string
  author: string
  content: string
  createdAt: string
}

const MAX_COMMENT_LENGTH = 10_000

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

async function canReadNote(userId: string | null, noteId: string): Promise<boolean> {
  const rows = await db
    .select({ ownerId: ideas.userId, isPublished: ideas.isPublished, isPublic: ideas.isPublic })
    .from(ideas)
    .where(and(eq(ideas.id, noteId), eq(ideas.isTrashed, false)))
    .limit(1)
  const note = rows.at(0)
  if (!note) return false
  if (note.isPublished || note.isPublic) return true
  return Boolean(userId) && note.ownerId === userId
}

export const listNoteComments = createServerFn({ method: 'GET' })
  .validator((input: { noteId: string }) => ({ noteId: String(input.noteId) }))
  .handler(async ({ data }): Promise<NoteComment[]> => {
    const userId = await currentUserId()
    if (!(await canReadNote(userId, data.noteId))) return []

    const rows = await db
      .select({
        id: comments.id,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: user.name,
      })
      .from(comments)
      .leftJoin(user, eq(comments.userId, user.id))
      .where(
        and(
          or(
            eq(comments.resourceId, data.noteId),
            eq(comments.noteId, data.noteId),
            eq(comments.targetId, data.noteId),
          ),
          or(
            isNull(comments.resourceType),
            eq(comments.resourceType, 'note'),
            eq(comments.resourceType, 'idea'),
            isNull(comments.targetType),
            eq(comments.targetType, 'note'),
            eq(comments.targetType, 'idea'),
          ),
          or(isNull(comments.isTrash), eq(comments.isTrash, false)),
        ),
      )
      .orderBy(asc(comments.createdAt))
      .limit(500)

    return rows.map((row) => ({
      id: row.id,
      author: row.authorName ?? 'Someone',
      content: row.content ?? '',
      createdAt: row.createdAt ?? '',
    }))
  })

export const addNoteComment = createServerFn({ method: 'POST' })
  .validator((input: { noteId: string; content?: string }) => ({
    noteId: String(input.noteId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, MAX_COMMENT_LENGTH),
  }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to comment')
    if (!data.content) throw new Error('Write a comment first')
    if (!(await canReadNote(userId, data.noteId))) {
      throw new Error('This note is not open for comments')
    }

    const now = new Date().toISOString()
    const id = crypto.randomUUID()

    await db.insert(comments).values({
      id,
      targetId: data.noteId,
      targetType: 'note',
      noteId: data.noteId,
      resourceId: data.noteId,
      resourceType: 'note',
      userId,
      content: data.content,
      isPublic: true,
      isGuest: false,
      isTrash: false,
      createdAt: now,
      updatedAt: now,
    })

    return { id, createdAt: now }
  })

export type CommentTargetType = 'goal' | 'event'

async function canReadTarget(
  userId: string | null,
  targetType: CommentTargetType,
  targetId: string,
): Promise<boolean> {
  if (targetType === 'event') {
    const rows = await db
      .select({ ownerId: events.creatorId, isPublic: events.isPublic })
      .from(events)
      .where(and(eq(events.id, targetId), eq(events.isDeleted, false), eq(events.isTrash, false)))
      .limit(1)
    const event = rows.at(0)
    if (!event) return false
    if (event.isPublic) return true
    return Boolean(userId) && event.ownerId === userId
  }

  const rows = await db
    .select({ ownerId: goals.userId, metadata: goals.metadata })
    .from(goals)
    .where(and(eq(goals.id, targetId), eq(goals.isTrashed, false)))
    .limit(1)
  const goal = rows.at(0)
  if (!goal) return false
  if (userId && goal.ownerId === userId) return true
  if (!goal.metadata) return false
  try {
    const parsed: unknown = JSON.parse(goal.metadata)
    return Boolean(parsed && typeof parsed === 'object' && (parsed as { isPublic?: unknown }).isPublic === true)
  } catch {
    return false
  }
}

export const listObjectComments = createServerFn({ method: 'GET' })
  .validator((input: { targetType: string; targetId: string }) => ({
    targetType: input.targetType === 'event' ? ('event' as const) : ('goal' as const),
    targetId: String(input.targetId),
  }))
  .handler(async ({ data }): Promise<NoteComment[]> => {
    const userId = await currentUserId()
    if (!(await canReadTarget(userId, data.targetType, data.targetId))) return []

    const rows = await db
      .select({
        id: comments.id,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: user.name,
      })
      .from(comments)
      .leftJoin(user, eq(comments.userId, user.id))
      .where(
        and(
          eq(comments.resourceId, data.targetId),
          eq(comments.resourceType, data.targetType),
          or(isNull(comments.isTrash), eq(comments.isTrash, false)),
        ),
      )
      .orderBy(asc(comments.createdAt))
      .limit(500)

    return rows.map((row) => ({
      id: row.id,
      author: row.authorName ?? 'Someone',
      content: row.content ?? '',
      createdAt: row.createdAt ?? '',
    }))
  })

export const addObjectComment = createServerFn({ method: 'POST' })
  .validator((input: { targetType: string; targetId: string; content?: string }) => ({
    targetType: input.targetType === 'event' ? ('event' as const) : ('goal' as const),
    targetId: String(input.targetId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, MAX_COMMENT_LENGTH),
  }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to comment')
    if (!data.content) throw new Error('Write a comment first')
    if (!(await canReadTarget(userId, data.targetType, data.targetId))) {
      throw new Error('This item is not open for comments')
    }

    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    await db.insert(comments).values({
      id,
      targetId: data.targetId,
      targetType: data.targetType,
      resourceId: data.targetId,
      resourceType: data.targetType,
      userId,
      content: data.content,
      isPublic: true,
      isGuest: false,
      isTrash: false,
      createdAt: now,
      updatedAt: now,
    })

    return { id, createdAt: now }
  })
