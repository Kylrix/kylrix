import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { ideas, workspaceObjects } from './db/schema'
import {
  canAccessPersonalWorkspaceEntity,
  canUseWorkspaceKeychain,
  canWriteToWorkspace,
  getPersonalWorkspaceGrants,
  getWorkspaceCapabilities,
} from './workspaces.server'
import { emitFlowEvent } from './flow-runtime'
import { ensureFeedSchema } from './db/migrate-feed'
import { syncPublishedObjectToFeed } from './feed.server'
import { broadcastRealtimeEvent } from './realtime'
import { userHasResourceAccess } from './access.server'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import type { SyncMutationResult } from './sync-guard'

export type Idea = {
  id: string
  userId?: string
  title: string
  content: string
  summary: string | null
  tags: string[]
  isPinned: boolean
  isLocked: boolean
  isEncrypted: boolean
  isPublic: boolean
  isGuest: boolean
  isPublished: boolean
  isArticle: boolean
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

async function canModifyIdea(
  userId: string,
  existing: { id: string; userId: string; isEncrypted: boolean | null; workspaceId: string | null },
): Promise<boolean> {
  if (existing.workspaceId) {
    return (
      (await canWriteToWorkspace(userId, existing.workspaceId)) &&
      (!existing.isEncrypted || (await canUseWorkspaceKeychain(userId, existing.workspaceId)))
    )
  }
  if (existing.userId === userId) return true
  if (
    await canAccessPersonalWorkspaceEntity(
      userId,
      existing.userId,
      'write',
      Boolean(existing.isEncrypted),
    )
  ) {
    return true
  }
  if (existing.isEncrypted) return false
  return userHasResourceAccess(userId, 'note', existing.id, 'write')
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const __serverFn_listIdeas_handler = async (): Promise<Idea[]> => {
  const userId = await currentUserId()
  if (!userId) return []
  await ensureFeedSchema()

  const capabilities = await getWorkspaceCapabilities(userId)
  const personal = await getPersonalWorkspaceGrants(userId)
  const personalReadOwnerIds = personal.readOwnerIds.filter((id) => id !== userId)
  const wsIds = capabilities.readIds
  const keychainIds = new Set(capabilities.keychainIds)
  const scopeParts = [eq(ideas.userId, userId)]
  if (wsIds.length > 0) scopeParts.push(inArray(ideas.workspaceId, wsIds))
  if (personalReadOwnerIds.length > 0) {
    const personalScope = and(isNull(ideas.workspaceId), inArray(ideas.userId, personalReadOwnerIds))
    if (personalScope) scopeParts.push(personalScope)
  }
  const scope = scopeParts.length > 1 ? or(...scopeParts) : scopeParts[0]

  const rows = await db
    .select({
      id: ideas.id,
      userId: ideas.userId,
      title: ideas.title,
      content: ideas.content,
      summary: ideas.summary,
      tags: ideas.tags,
      isPinned: ideas.isPinned,
      isLocked: ideas.isLocked,
      isEncrypted: ideas.isEncrypted,
      isPublished: ideas.isPublished,
      isPublic: ideas.isPublic,
      isGuest: ideas.isGuest,
      isArticle: ideas.isArticle,
      workspaceId: ideas.workspaceId,
      createdAt: ideas.createdAt,
      updatedAt: ideas.updatedAt,
    })
    .from(ideas)
    .where(and(scope, eq(ideas.isTrashed, false)))
    .orderBy(desc(ideas.isPinned), desc(ideas.updatedAt))
    .limit(LIST_LIMIT)

  return rows
    .filter((row) => {
      if (row.workspaceId) {
        if (!wsIds.includes(row.workspaceId)) return false
        if (row.isEncrypted && !keychainIds.has(row.workspaceId)) return false
        return true
      }
      if (row.userId === userId) return true
      if (!personalReadOwnerIds.includes(row.userId)) return false
      return !row.isEncrypted || keychainIds.has(row.userId)
    })
    .map((row) => ({
      id: row.id,
      userId: row.userId,
      title: row.title,
      content: row.content,
      summary: row.summary,
      tags: parseTags(row.tags),
      isPinned: Boolean(row.isPinned),
      isLocked: Boolean(row.isLocked),
      isEncrypted: Boolean(row.isEncrypted),
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      isArticle: Boolean(row.isArticle),
      workspaceId: row.workspaceId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
}
export const listIdeas = createServerFn({ method: 'GET' }).handler(__serverFn_listIdeas_handler)

export const __serverFn_createIdea_validator = (input: {
      id?: string
      title?: string
      content?: string
      tags?: string[]
      isPinned?: boolean
      isPublic?: boolean
      isGuest?: boolean
      isPublished?: boolean
      isArticle?: boolean
      workspaceId?: string | null
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      title: String(input.title ?? '').trim().slice(0, 206),
      content: String(input.content ?? '').slice(0, 200_000),
      tags: Array.isArray(input.tags)
        ? input.tags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 30)
        : [],
      isPinned: Boolean(input.isPinned),
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      isGuest: input.isGuest === undefined ? undefined : Boolean(input.isGuest),
      isPublished: input.isPublished === undefined ? undefined : Boolean(input.isPublished),
      isArticle: Boolean(input.isArticle),
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
    })
export const __serverFn_createIdea_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createIdea_validator> }): Promise<Idea | SyncMutationResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create an idea')
    if (!data.title && !data.content.trim()) throw new Error('Add a title or some content first')
    await ensureFeedSchema()

    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }

    const now = new Date().toISOString()
    const title = data.title || data.content.trim().split('\n')[0].slice(0, 206)
    const tags = JSON.stringify(data.tags)
    const isPublic =
      data.isPublic !== undefined
        ? Boolean(data.isPublic)
        : data.isGuest !== undefined
          ? Boolean(data.isGuest)
          : false
    const isGuest = isPublic
    const isPublished = Boolean(data.isPublished)

    const existingRows = data.id
      ? await db
          .select({
            userId: ideas.userId,
            workspaceId: ideas.workspaceId,
            createdAt: ideas.createdAt,
            updatedAt: ideas.updatedAt,
            isTrashed: ideas.isTrashed,
            deletedAt: ideas.deletedAt,
          })
          .from(ideas)
          .where(eq(ideas.id, data.id))
          .limit(1)
      : []
    const existing = existingRows.at(0)

    if (existing && existing.userId !== userId) {
      if (!(await userHasResourceAccess(userId, 'note', data.id!, 'write'))) {
        throw new Error('Idea not found')
      }
    }
    if (
      existing?.workspaceId &&
      !(await canWriteToWorkspace(userId, existing.workspaceId))
    ) {
      throw new Error('You do not have access to this idea')
    }
    if (existing && (existing.isTrashed || existing.deletedAt)) {
      return conflictResult(
        data.id!,
        'trashed',
        existing.updatedAt,
      )
    }

    const id = data.id ?? ulid()

    if (existing) {
      await db
        .update(ideas)
        .set({
          title,
          content: data.content,
          tags,
          isPinned: data.isPinned,
          isPublic,
          isGuest,
          isPublished,
          isArticle: data.isArticle,
          isWorkspace: Boolean(data.workspaceId),
          workspaceId: data.workspaceId,
          updatedAt: now,
        })
        .where(eq(ideas.id, id))
    } else {
      await db.insert(ideas).values({
        id,
        userId,
        title,
        content: data.content,
        tags,
        isPinned: data.isPinned,
        isPublic,
        isGuest,
        isPublished,
        isArticle: data.isArticle,
        isWorkspace: Boolean(data.workspaceId),
        workspaceId: data.workspaceId,
        createdAt: now,
        updatedAt: now,
      })
    }

    if (data.workspaceId) {
      const joins = await db
        .select({ id: workspaceObjects.id })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.workspaceId, data.workspaceId),
            eq(workspaceObjects.entityKind, 'note'),
            eq(workspaceObjects.entityId, id),
          ),
        )
        .limit(1)
      if (!joins.at(0)) {
        await db.insert(workspaceObjects).values({
          id: ulid(),
          workspaceId: data.workspaceId,
          entityKind: 'note',
          entityId: id,
          userId,
          createdAt: now,
        })
      }
    }

    if (isPublished) {
      await syncPublishedObjectToFeed({
        ownerId: userId,
        sourceKind: 'idea',
        sourceId: id,
        published: true,
      })
    }
    const idea = {
      id,
      title,
      content: data.content,
      summary: null,
      tags: data.tags,
      isPinned: data.isPinned,
      isLocked: false,
      isEncrypted: false,
      isPublic,
      isGuest,
      isPublished,
      isArticle: data.isArticle,
      workspaceId: data.workspaceId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    emitFlowEvent('web', userId, 'note', existing ? 'updated' : 'created', id, idea, data.workspaceId)
    await broadcastRealtimeEvent({
      userId,
      kind: 'idea',
      rowId: id,
      action: existing ? 'update' : 'create',
      workspaceId: data.workspaceId,
      tableId: 'ideas',
      payload: {
        id,
        title,
        content: data.content,
        tags: data.tags,
        isPinned: data.isPinned,
        isPublic,
        isGuest,
        isPublished,
        workspaceId: data.workspaceId,
        createdAt: idea.createdAt,
        updatedAt: now,
      },
    })
    return idea
  }
export const createIdea = createServerFn({ method: 'POST' }).validator(__serverFn_createIdea_validator).handler(__serverFn_createIdea_handler)

export const __serverFn_getIdea_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getIdea_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getIdea_validator> }): Promise<Idea | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    await ensureFeedSchema()

    const capabilities = await getWorkspaceCapabilities(userId)
    const personal = await getPersonalWorkspaceGrants(userId)
    const personalReadOwnerIds = personal.readOwnerIds.filter((id) => id !== userId)
    const wsIds = capabilities.readIds
    const keychainIds = new Set(capabilities.keychainIds)
    const scopeParts = [eq(ideas.userId, userId)]
    if (wsIds.length > 0) scopeParts.push(inArray(ideas.workspaceId, wsIds))
    if (personalReadOwnerIds.length > 0) {
      const personalScope = and(isNull(ideas.workspaceId), inArray(ideas.userId, personalReadOwnerIds))
      if (personalScope) scopeParts.push(personalScope)
    }
    const scope = scopeParts.length > 1 ? or(...scopeParts) : scopeParts[0]

    const rows = await db
      .select({
        id: ideas.id,
        userId: ideas.userId,
        title: ideas.title,
        content: ideas.content,
        summary: ideas.summary,
        tags: ideas.tags,
        isPinned: ideas.isPinned,
        isPublished: ideas.isPublished,
        isPublic: ideas.isPublic,
        isGuest: ideas.isGuest,
        isArticle: ideas.isArticle,
        isLocked: ideas.isLocked,
        isEncrypted: ideas.isEncrypted,
        workspaceId: ideas.workspaceId,
        createdAt: ideas.createdAt,
        updatedAt: ideas.updatedAt,
      })
      .from(ideas)
      .where(and(eq(ideas.id, data.id), scope, eq(ideas.isTrashed, false)))
      .limit(1)

    let row = rows.at(0)
    if (row) {
      if (row.workspaceId) {
        if (!wsIds.includes(row.workspaceId)) return null
        if (row.isEncrypted && !keychainIds.has(row.workspaceId)) return null
      } else if (row.userId !== userId) {
        if (!personalReadOwnerIds.includes(row.userId)) return null
        if (row.isEncrypted && !keychainIds.has(row.userId)) return null
      }
    } else {
      if (!(await userHasResourceAccess(userId, 'note', data.id))) return null
      const sharedRows = await db
        .select({
          id: ideas.id,
          userId: ideas.userId,
          title: ideas.title,
          content: ideas.content,
          summary: ideas.summary,
          tags: ideas.tags,
          isPinned: ideas.isPinned,
          isPublished: ideas.isPublished,
          isPublic: ideas.isPublic,
          isGuest: ideas.isGuest,
          isArticle: ideas.isArticle,
          isLocked: ideas.isLocked,
          isEncrypted: ideas.isEncrypted,
          workspaceId: ideas.workspaceId,
          createdAt: ideas.createdAt,
          updatedAt: ideas.updatedAt,
        })
        .from(ideas)
        .where(and(eq(ideas.id, data.id), eq(ideas.isTrashed, false)))
        .limit(1)
      row = sharedRows.at(0)
      if (!row) return null
      if (
        row.isEncrypted &&
        !(await canUseWorkspaceKeychain(userId, row.workspaceId ?? row.userId))
      ) {
        return null
      }
    }

    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      content: row.content,
      summary: row.summary,
      tags: parseTags(row.tags),
      isPinned: Boolean(row.isPinned),
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      isArticle: Boolean(row.isArticle),
      isLocked: Boolean(row.isLocked),
      isEncrypted: Boolean(row.isEncrypted),
      workspaceId: row.workspaceId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
export const getIdea = createServerFn({ method: 'GET' }).validator(__serverFn_getIdea_validator).handler(__serverFn_getIdea_handler)

export const __serverFn_updateIdea_validator = (input: {
      id: string
      title?: string
      content?: string
      isPinned?: boolean
      isPublic?: boolean
      isGuest?: boolean
      isPublished?: boolean
      isArticle?: boolean
      tags?: string[]
      expectedUpdatedAt?: string | null
    }) => ({
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
      title: input.title === undefined ? undefined : String(input.title).trim().slice(0, 206),
      content: input.content === undefined ? undefined : String(input.content).slice(0, 200_000),
      isPinned: input.isPinned,
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      isGuest: input.isGuest === undefined ? undefined : Boolean(input.isGuest),
      isPublished: input.isPublished === undefined ? undefined : Boolean(input.isPublished),
      isArticle: input.isArticle === undefined ? undefined : Boolean(input.isArticle),
      tags: Array.isArray(input.tags)
        ? input.tags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 30)
        : undefined,
    })
export const __serverFn_updateIdea_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateIdea_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update an idea')
    await ensureFeedSchema()

    const rows = await db
      .select({
        id: ideas.id,
        userId: ideas.userId,
        isEncrypted: ideas.isEncrypted,
        isLocked: ideas.isLocked,
        isPublished: ideas.isPublished,
        isPublic: ideas.isPublic,
        isGuest: ideas.isGuest,
        workspaceId: ideas.workspaceId,
        isTrashed: ideas.isTrashed,
        deletedAt: ideas.deletedAt,
        updatedAt: ideas.updatedAt,
      })
      .from(ideas)
      .where(eq(ideas.id, data.id))
      .limit(1)
    const existing = rows.at(0)
    if (!existing) throw new Error('Idea not found')
    if (!(await canModifyIdea(userId, existing))) {
      throw new Error('You do not have access to this idea')
    }
    if (existing.isTrashed || existing.deletedAt) {
      return conflictResult(data.id, 'trashed', existing.updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, existing.updatedAt)) {
      return conflictResult(data.id, 'stale', existing.updatedAt)
    }

    const now = new Date().toISOString()
    const patch: Partial<typeof ideas.$inferInsert> = { updatedAt: now }
    if (data.isPinned !== undefined) patch.isPinned = data.isPinned
    if (data.tags !== undefined) patch.tags = JSON.stringify(data.tags)
    if (data.isPublic !== undefined || data.isGuest !== undefined) {
      const shared =
        data.isPublic !== undefined
          ? Boolean(data.isPublic)
          : Boolean(data.isGuest)
      patch.isPublic = shared
      patch.isGuest = shared
    }
    if (data.isPublished !== undefined) patch.isPublished = data.isPublished
    if (data.isArticle !== undefined) patch.isArticle = data.isArticle

    const contentLocked = Boolean(existing.isEncrypted) || Boolean(existing.isLocked)
    if (!contentLocked) {
      if (data.title !== undefined) patch.title = data.title
      if (data.content !== undefined) patch.content = data.content
    }

    await db
      .update(ideas)
      .set(patch)
      .where(eq(ideas.id, data.id))

    emitFlowEvent(
      'web',
      userId,
      'note',
      'updated',
      data.id,
      { id: data.id, ...patch },
      existing.workspaceId,
    )
    await broadcastRealtimeEvent({
      userId,
      kind: 'idea',
      rowId: data.id,
      action: 'update',
      workspaceId: existing.workspaceId,
      tableId: 'ideas',
      payload: { id: data.id, ...patch },
    })
    if (
      !existing.isEncrypted &&
      (data.isPublished !== undefined ||
        (Boolean(existing.isPublished) &&
          (data.title !== undefined || data.content !== undefined)))
    ) {
      await syncPublishedObjectToFeed({
        ownerId: existing.userId,
        sourceKind: 'idea',
        sourceId: data.id,
        published: data.isPublished ?? Boolean(existing.isPublished),
      })
    }
    return { id: data.id, updatedAt: now }
  }
export const updateIdea = createServerFn({ method: 'POST' }).validator(__serverFn_updateIdea_validator).handler(__serverFn_updateIdea_handler)

export const __serverFn_deleteIdea_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteIdea_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteIdea_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete an idea')
    if (!data.id) throw new Error('Missing idea id')

    const rows = await db
      .select({
        id: ideas.id,
        userId: ideas.userId,
        workspaceId: ideas.workspaceId,
        title: ideas.title,
        isEncrypted: ideas.isEncrypted,
        isTrashed: ideas.isTrashed,
        deletedAt: ideas.deletedAt,
        updatedAt: ideas.updatedAt,
      })
      .from(ideas)
      .where(eq(ideas.id, data.id))
      .limit(1)
    const existing = rows.at(0)
    if (!existing) throw new Error('Idea not found')
    if (!(await canModifyIdea(userId, existing))) {
      throw new Error('You do not have access to this idea')
    }
    if (existing.isTrashed || existing.deletedAt) {
      return { id: data.id, updatedAt: existing.updatedAt }
    }
    if (isStaleExpected(data.expectedUpdatedAt, existing.updatedAt)) {
      return conflictResult(data.id, 'stale', existing.updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(ideas)
      .set({ isTrashed: true, deletedAt: now, updatedAt: now })
      .where(eq(ideas.id, data.id))

    emitFlowEvent(
      'web',
      userId,
      'note',
      'deleted',
      data.id,
      { id: data.id, isTrashed: true },
      existing.workspaceId,
    )
    await broadcastRealtimeEvent({
      userId,
      kind: 'idea',
      rowId: data.id,
      action: 'delete',
      workspaceId: existing.workspaceId,
      tableId: 'ideas',
      payload: {
        id: data.id,
        title: existing.title,
        isTrashed: true,
        updatedAt: now,
        deletedAt: now,
      },
    })
    await syncPublishedObjectToFeed({
      ownerId: existing.userId,
      sourceKind: 'idea',
      sourceId: data.id,
      published: false,
    }).catch(() => undefined)
    return { id: data.id, updatedAt: now }
  }
export const deleteIdea = createServerFn({ method: 'POST' }).validator(__serverFn_deleteIdea_validator).handler(__serverFn_deleteIdea_handler)
