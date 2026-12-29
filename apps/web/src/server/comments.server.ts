import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  comments,
  agenticSessions,
  events,
  forms,
  goals,
  ideas,
  profiles,
  totpSecrets,
  user,
  vaultItems,
  workflows,
} from './db/schema'
import { createNotification } from './notifications-send'

export type NoteComment = {
  id: string
  author: string
  authorUsername: string | null
  content: string
  createdAt: string
}

const MAX_COMMENT_LENGTH = 10_000

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

async function currentActor(): Promise<{ id: string; name: string } | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session ? { id: session.user.id, name: session.user.name } : null
}

async function notifyCommentOwner(
  resourceType: 'note' | 'goal' | 'event' | 'form' | 'flow' | 'agent_session' | 'vault' | 'totp',
  resourceId: string,
  actor: { id: string; name: string },
  content: string,
): Promise<void> {
  try {
    const owner =
      resourceType === 'note'
        ? (
            await db
              .select({ userId: ideas.userId, title: ideas.title })
              .from(ideas)
              .where(eq(ideas.id, resourceId))
              .limit(1)
          ).at(0)
        : resourceType === 'goal'
          ? (
              await db
                .select({ userId: goals.userId, title: goals.title })
                .from(goals)
                .where(eq(goals.id, resourceId))
                .limit(1)
            ).at(0)
          : resourceType === 'event'
            ? (
                await db
                  .select({ userId: events.creatorId, title: events.title })
                  .from(events)
                  .where(eq(events.id, resourceId))
                  .limit(1)
              ).at(0)
            : resourceType === 'agent_session'
              ? (
                  await db
                    .select({ userId: agenticSessions.userId, title: agenticSessions.sessionTitle })
                    .from(agenticSessions)
                    .where(eq(agenticSessions.id, resourceId))
                    .limit(1)
                ).at(0)
              : resourceType === 'form'
                ? (
                    await db
                      .select({ userId: forms.userId, title: forms.title })
                      .from(forms)
                      .where(eq(forms.id, resourceId))
                      .limit(1)
                  ).at(0)
                : resourceType === 'vault'
                  ? (
                      await db
                        .select({ userId: vaultItems.userId, title: vaultItems.title })
                        .from(vaultItems)
                        .where(eq(vaultItems.id, resourceId))
                        .limit(1)
                    ).at(0)
                  : resourceType === 'totp'
                    ? (
                        await db
                          .select({ userId: totpSecrets.userId, title: totpSecrets.account })
                          .from(totpSecrets)
                          .where(eq(totpSecrets.id, resourceId))
                          .limit(1)
                      ).at(0)
                    : (
                        await db
                          .select({ userId: workflows.ownerId, title: workflows.name })
                          .from(workflows)
                          .where(eq(workflows.id, resourceId))
                          .limit(1)
                      ).at(0)
    if (!owner?.userId) return
    await createNotification({
      userId: owner.userId,
      originatorId: actor.id,
      title: `New comment from ${actor.name}`,
      body: `${owner.title ?? 'Shared chat'}: ${content.slice(0, 120)}`,
      type: resourceType,
      pointer: `${resourceType}:${resourceId}`,
    })
  } catch {
    // notifications are best-effort
  }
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

export const __serverFn_listNoteComments_validator = (input: { noteId: string }) => ({ noteId: String(input.noteId) })
export async function listNoteCommentsForUser(userId: string | null, noteId: string): Promise<NoteComment[]> {
    if (!(await canReadNote(userId, noteId))) return []

    const rows = await db
      .select({
        id: comments.id,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: user.name,
        authorHandle: profiles.username,
        accountHandle: user.username,
      })
      .from(comments)
      .leftJoin(user, eq(comments.userId, user.id))
      .leftJoin(profiles, eq(profiles.userId, comments.userId))
      .where(
        and(
          or(
            eq(comments.resourceId, noteId),
            eq(comments.noteId, noteId),
            eq(comments.targetId, noteId),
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
      authorUsername: row.authorHandle ?? row.accountHandle ?? null,
      content: row.content ?? '',
      createdAt: row.createdAt ?? '',
    }))
}
export const __serverFn_listNoteComments_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listNoteComments_validator> }): Promise<NoteComment[]> => {
    const userId = await currentUserId()
    return listNoteCommentsForUser(userId, data.noteId)
  }
export const listNoteComments = createServerFn({ method: 'GET' }).validator(__serverFn_listNoteComments_validator).handler(__serverFn_listNoteComments_handler)

export const __serverFn_addNoteComment_validator = (input: { noteId: string; content?: string }) => ({
    noteId: String(input.noteId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, MAX_COMMENT_LENGTH),
  })
export async function addNoteCommentForUser(
  actor: { id: string; name: string },
  noteId: string,
  rawContent: string,
) {
    const content = String(rawContent ?? '').trim().slice(0, MAX_COMMENT_LENGTH)
    if (!content) throw new Error('Write a comment first')
    if (!(await canReadNote(actor.id, noteId))) {
      throw new Error('This note is not open for comments')
    }
    const now = new Date().toISOString()
    const id = ulid()
    await db.insert(comments).values({
      id,
      targetId: noteId,
      targetType: 'note',
      noteId,
      resourceId: noteId,
      resourceType: 'note',
      userId: actor.id,
      content,
      isPublic: true,
      isGuest: false,
      isTrash: false,
      createdAt: now,
      updatedAt: now,
    })
    await notifyCommentOwner('note', noteId, actor, content)
    return { id, createdAt: now }
}
export const __serverFn_addNoteComment_handler = async ({ data }: { data: ReturnType<typeof __serverFn_addNoteComment_validator> }) => {
    const actor = await currentActor()
    if (!actor) throw new Error('Sign in to comment')
    return addNoteCommentForUser(actor, data.noteId, data.content)
  }
export const addNoteComment = createServerFn({ method: 'POST' }).validator(__serverFn_addNoteComment_validator).handler(__serverFn_addNoteComment_handler)

export type CommentTargetType =
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent_session'
  | 'vault'
  | 'totp'

export function parseCommentTargetType(value: string): CommentTargetType {
  if (value === 'event') return 'event'
  if (value === 'form') return 'form'
  if (value === 'flow') return 'flow'
  if (value === 'agent_session') return 'agent_session'
  if (value === 'vault') return 'vault'
  if (value === 'totp') return 'totp'
  return 'goal'
}

function metadataIsShared(metadata: string | null): boolean {
  if (!metadata) return false
  try {
    const parsed: unknown = JSON.parse(metadata)
    if (!parsed || typeof parsed !== 'object') return false
    const record = parsed as { isPublic?: unknown; isGuest?: unknown }
    return record.isPublic === true || record.isGuest === true
  } catch {
    return false
  }
}

async function canReadTarget(
  userId: string | null,
  targetType: CommentTargetType,
  targetId: string,
): Promise<boolean> {
  if (targetType === 'vault') {
    const rows = await db
      .select({ ownerId: vaultItems.userId, metadata: vaultItems.metadata })
      .from(vaultItems)
      .where(and(eq(vaultItems.id, targetId), eq(vaultItems.isTrashed, false)))
      .limit(1)
    const item = rows.at(0)
    if (!item) return false
    if (metadataIsShared(item.metadata)) return true
    return Boolean(userId) && item.ownerId === userId
  }

  if (targetType === 'totp') {
    const rows = await db
      .select({ ownerId: totpSecrets.userId, metadata: totpSecrets.metadata })
      .from(totpSecrets)
      .where(eq(totpSecrets.id, targetId))
      .limit(1)
    const secret = rows.at(0)
    if (!secret) return false
    if (metadataIsShared(secret.metadata)) return true
    return Boolean(userId) && secret.ownerId === userId
  }

  if (targetType === 'form') {
    const rows = await db
      .select({
        ownerId: forms.userId,
        isPublic: forms.isPublic,
      })
      .from(forms)
      .where(and(eq(forms.id, targetId), eq(forms.isTrash, false)))
      .limit(1)
    const form = rows.at(0)
    if (!form) return false
    if (form.isPublic) return true
    return Boolean(userId) && form.ownerId === userId
  }

  if (targetType === 'agent_session') {
    const rows = await db
      .select({
        ownerId: agenticSessions.userId,
        isPublic: agenticSessions.isPublic,
        isGuest: agenticSessions.isGuest,
      })
      .from(agenticSessions)
      .where(eq(agenticSessions.id, targetId))
      .limit(1)
    const session = rows.at(0)
    if (!session) return false
    if (session.isPublic || session.isGuest) return true
    return Boolean(userId) && session.ownerId === userId
  }

  if (targetType === 'flow') {
    const rows = await db
      .select({ ownerId: workflows.ownerId, isPublic: workflows.isPublic })
      .from(workflows)
      .where(eq(workflows.id, targetId))
      .limit(1)
    const flow = rows.at(0)
    if (!flow) return false
    if (flow.isPublic) return true
    return Boolean(userId) && flow.ownerId === userId
  }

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

export const __serverFn_listObjectComments_validator = (input: { targetType: string; targetId: string }) => ({
    targetType: parseCommentTargetType(input.targetType),
    targetId: String(input.targetId),
  })
export async function listObjectCommentsForUser(
  userId: string | null,
  targetType: string,
  targetId: string,
): Promise<NoteComment[]> {
    const type = parseCommentTargetType(targetType)
    if (!(await canReadTarget(userId, type, targetId))) return []
    const rows = await db
      .select({
        id: comments.id,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: user.name,
        authorHandle: profiles.username,
        accountHandle: user.username,
      })
      .from(comments)
      .leftJoin(user, eq(comments.userId, user.id))
      .leftJoin(profiles, eq(profiles.userId, comments.userId))
      .where(
        and(
          eq(comments.resourceId, targetId),
          eq(comments.resourceType, type),
          or(isNull(comments.isTrash), eq(comments.isTrash, false)),
        ),
      )
      .orderBy(asc(comments.createdAt))
      .limit(500)

    return rows.map((row) => ({
      id: row.id,
      author: row.authorName ?? 'Someone',
      authorUsername: row.authorHandle ?? row.accountHandle ?? null,
      content: row.content ?? '',
      createdAt: row.createdAt ?? '',
    }))
}
export const __serverFn_listObjectComments_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listObjectComments_validator> }): Promise<NoteComment[]> => {
    const userId = await currentUserId()
    return listObjectCommentsForUser(userId, data.targetType, data.targetId)
  }
export const listObjectComments = createServerFn({ method: 'GET' }).validator(__serverFn_listObjectComments_validator).handler(__serverFn_listObjectComments_handler)

export const __serverFn_addObjectComment_validator = (input: { targetType: string; targetId: string; content?: string }) => ({
    targetType: parseCommentTargetType(input.targetType),
    targetId: String(input.targetId),
    content: String(input.content ?? '')
      .trim()
      .slice(0, MAX_COMMENT_LENGTH),
  })
export async function addObjectCommentForUser(
  actor: { id: string; name: string },
  targetTypeRaw: string,
  targetId: string,
  rawContent: string,
) {
    const targetType = parseCommentTargetType(targetTypeRaw)
    const content = String(rawContent ?? '').trim().slice(0, MAX_COMMENT_LENGTH)
    if (!content) throw new Error('Write a comment first')
    if (!(await canReadTarget(actor.id, targetType, targetId))) {
      throw new Error('This item is not open for comments')
    }
    const now = new Date().toISOString()
    const id = ulid()
    await db.insert(comments).values({
      id,
      targetId,
      targetType,
      resourceId: targetId,
      resourceType: targetType,
      userId: actor.id,
      content,
      isPublic: true,
      isGuest: false,
      isTrash: false,
      createdAt: now,
      updatedAt: now,
    })
    await notifyCommentOwner(targetType, targetId, actor, content)
    return { id, createdAt: now }
}
export const __serverFn_addObjectComment_handler = async ({ data }: { data: ReturnType<typeof __serverFn_addObjectComment_validator> }) => {
    const actor = await currentActor()
    if (!actor) throw new Error('Sign in to comment')
    return addObjectCommentForUser(actor, data.targetType, data.targetId, data.content)
  }
export const addObjectComment = createServerFn({ method: 'POST' }).validator(__serverFn_addObjectComment_validator).handler(__serverFn_addObjectComment_handler)
