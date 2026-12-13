import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { comments, ideas, user } from './db/schema'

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
