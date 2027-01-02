import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { goals, workspaceObjects } from './db/schema'
import {
  canAccessPersonalWorkspaceEntity,
  canUseWorkspaceKeychain,
  canWriteToWorkspace,
  getPersonalWorkspaceGrants,
  getWorkspaceCapabilities,
} from './workspaces.server'
import { ensureGoalEncryptionSchema } from './db/migrate-workspaces'
import { emitFlowEvent } from './flow-runtime'
import { ensureFeedSchema } from './db/migrate-feed'
import { syncPublishedObjectToFeed } from './feed.server'
import { broadcastRealtimeEvent } from './realtime'
import { userHasResourceAccess } from './access.server'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import type { SyncMutationResult } from './sync-guard'
import {
  isReminderEnabled,
  setGoalReminderEnabled as applyGoalReminderToggle,
  syncGoalReminder,
} from './reminders'

export type GoalStatus = 'todo' | 'in_progress' | 'done' | 'blocked'

export type Goal = {
  id: string
  userId?: string
  title: string
  description: string
  status: GoalStatus
  priority: string
  dueDate: string | null
  completedAt: string | null
  workspaceId: string | null
  tags: string[]
  isPublic: boolean
  isGuest: boolean
  isPublished: boolean
  isEncrypted: boolean
  reminderEnabled: boolean
  createdAt: string
  updatedAt: string
}

const LIST_LIMIT = 300
const STATUSES: GoalStatus[] = ['todo', 'in_progress', 'done', 'blocked']

function parseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : []
  } catch {
    return []
  }
}

function parseIsPublic(raw: string | null): boolean {
  if (!raw) return false
  try {
    const value: unknown = JSON.parse(raw)
    return Boolean(value && typeof value === 'object' && (value as { isPublic?: unknown }).isPublic === true)
  } catch {
    return false
  }
}

function parseGoalMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const value: unknown = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>) }
      : {}
  } catch {
    return {}
  }
}

function normalizeStatus(value: string): GoalStatus {
  return STATUSES.includes(value as GoalStatus) ? (value as GoalStatus) : 'todo'
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const __serverFn_listGoals_handler = async (): Promise<Goal[]> => {
  const userId = await currentUserId()
  if (!userId) return []

  await ensureGoalEncryptionSchema()
  await ensureFeedSchema()
  const capabilities = await getWorkspaceCapabilities(userId)
  const personal = await getPersonalWorkspaceGrants(userId)
  const personalReadOwnerIds = personal.readOwnerIds.filter((id) => id !== userId)
  const wsIds = capabilities.readIds
  const keychainIds = new Set(capabilities.keychainIds)
  const scopeParts = [eq(goals.userId, userId)]
  if (wsIds.length > 0) scopeParts.push(inArray(goals.workspaceId, wsIds))
  if (personalReadOwnerIds.length > 0) {
    scopeParts.push(and(isNull(goals.workspaceId), inArray(goals.userId, personalReadOwnerIds))!)
  }
  const scope = scopeParts.length > 1 ? or(...scopeParts) : scopeParts[0]

  const rows = await db
    .select({
      id: goals.id,
      userId: goals.userId,
      title: goals.title,
      description: goals.description,
      status: goals.status,
      priority: goals.priority,
      dueDate: goals.dueDate,
      completedAt: goals.completedAt,
      workspaceId: goals.workspaceId,
      tags: goals.tags,
      metadata: goals.metadata,
      isEncrypted: goals.isEncrypted,
      isPublished: goals.isPublished,
      isGuest: goals.isGuest,
      createdAt: goals.createdAt,
      updatedAt: goals.updatedAt,
    })
    .from(goals)
    .where(and(scope, eq(goals.isTrashed, false)))
    .orderBy(desc(goals.updatedAt))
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
      description: row.description ?? '',
      status: normalizeStatus(row.status),
      priority: row.priority ?? 'medium',
      dueDate: row.dueDate,
      completedAt: row.completedAt,
      workspaceId: row.workspaceId,
      tags: parseTags(row.tags),
      isPublic: parseIsPublic(row.metadata),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      isEncrypted: Boolean(row.isEncrypted),
      reminderEnabled: isReminderEnabled(row.metadata),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
}
export const listGoals = createServerFn({ method: 'GET' }).handler(__serverFn_listGoals_handler)

export const __serverFn_createGoal_validator = (input: {
      id?: string
      title?: string
      description?: string
      status?: string
      priority?: string
      dueDate?: string | null
      tags?: string[]
      workspaceId?: string | null
      isPublic?: boolean
      reminderEnabled?: boolean
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      title: String(input.title ?? '').trim().slice(0, 206),
      description: String(input.description ?? '').slice(0, 20_000),
      status: normalizeStatus(String(input.status ?? 'todo')),
      priority: ['low', 'medium', 'high'].includes(String(input.priority))
        ? String(input.priority)
        : 'medium',
      dueDate: input.dueDate ? String(input.dueDate) : null,
      tags: Array.isArray(input.tags)
        ? input.tags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 30)
        : [],
      workspaceId: input.workspaceId ? String(input.workspaceId) : null,
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      reminderEnabled:
        input.reminderEnabled === undefined ? undefined : Boolean(input.reminderEnabled),
    })
export const __serverFn_createGoal_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createGoal_validator> }): Promise<Goal | SyncMutationResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a goal')
    if (!data.title) throw new Error('Give the goal a title')
    await ensureGoalEncryptionSchema()

    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }

    const now = new Date().toISOString()
    const existingRows = data.id
      ? await db
          .select({
            userId: goals.userId,
            workspaceId: goals.workspaceId,
            completedAt: goals.completedAt,
            createdAt: goals.createdAt,
            updatedAt: goals.updatedAt,
            isTrashed: goals.isTrashed,
            deletedAt: goals.deletedAt,
            isEncrypted: goals.isEncrypted,
            isGuest: goals.isGuest,
            isPublished: goals.isPublished,
            metadata: goals.metadata,
          })
          .from(goals)
          .where(eq(goals.id, data.id))
          .limit(1)
      : []
    const existing = existingRows.at(0)
    if (existing && existing.userId !== userId) {
      if (!(await userHasResourceAccess(userId, 'goal', data.id!, 'write'))) {
        throw new Error('Goal not found')
      }
    }
    if (
      existing?.workspaceId &&
      !(await canWriteToWorkspace(userId, existing.workspaceId))
    ) {
      throw new Error('You do not have access to this goal')
    }
    if (existing && (existing.isTrashed || existing.deletedAt)) {
      return conflictResult(
        data.id!,
        'trashed',
        existing.updatedAt,
      )
    }

    const id = data.id ?? ulid()
    const completedAt = data.status === 'done' ? (existing?.completedAt ?? now) : null
    const tags = JSON.stringify(data.tags)
    const nextIsPublic = data.isPublic ?? parseIsPublic(existing?.metadata ?? null)
    const nextIsGuest = data.isPublic !== undefined ? data.isPublic : Boolean(existing?.isGuest)
    const nextReminderEnabled =
      data.reminderEnabled ?? isReminderEnabled(existing?.metadata ?? null)
    const metadata = parseGoalMetadata(existing?.metadata ?? null)
    let metadataTouched = false
    if (data.isPublic !== undefined) {
      metadata.isPublic = nextIsPublic
      metadataTouched = true
    }
    if (data.reminderEnabled !== undefined) {
      if (nextReminderEnabled) delete metadata.scheduled
      else metadata.scheduled = false
      metadataTouched = true
    }

    if (existing) {
      await db
        .update(goals)
        .set({
          title: data.title,
          description: data.description,
          status: data.status,
          priority: data.priority,
          dueDate: data.dueDate,
          completedAt,
          tags,
          ...(metadataTouched ? { metadata: JSON.stringify(metadata), isGuest: nextIsGuest } : {}),
          isWorkspace: Boolean(data.workspaceId),
          workspaceId: data.workspaceId,
          updatedAt: now,
        })
        .where(eq(goals.id, id))
    } else {
      await db.insert(goals).values({
        id,
        userId,
        title: data.title,
        description: data.description,
        status: data.status,
        priority: data.priority,
        dueDate: data.dueDate,
        completedAt,
        tags,
        ...(metadataTouched
          ? { metadata: JSON.stringify(metadata), isGuest: nextIsGuest }
          : {}),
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
            eq(workspaceObjects.entityKind, 'goal'),
            eq(workspaceObjects.entityId, id),
          ),
        )
        .limit(1)
      if (!joins.at(0)) {
        await db.insert(workspaceObjects).values({
          id: ulid(),
          workspaceId: data.workspaceId,
          entityKind: 'goal',
          entityId: id,
          userId,
          createdAt: now,
        })
      }
    }

    await syncGoalReminder(userId, id)

    emitFlowEvent(
      'web',
      userId,
      'goal',
      existing ? 'updated' : 'created',
      id,
      { id, title: data.title, status: data.status, workspaceId: data.workspaceId },
      data.workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'goal',
      rowId: id,
      action: existing ? 'update' : 'create',
      workspaceId: data.workspaceId,
      tableId: 'goals',
      payload: {
        id,
        title: data.title,
        description: data.description,
        status: data.status,
        priority: data.priority,
        dueDate: data.dueDate,
        completedAt,
        tags: data.tags,
        isPublic: nextIsPublic,
        isGuest: nextIsGuest,
        workspaceId: data.workspaceId,
        updatedAt: now,
      },
    })

    return {
      id,
      title: data.title,
      description: data.description,
      status: data.status,
      priority: data.priority,
      dueDate: data.dueDate,
      completedAt,
      workspaceId: data.workspaceId,
      tags: data.tags,
      isPublic: nextIsPublic,
      isGuest: nextIsGuest,
      isPublished: Boolean(existing?.isPublished),
      isEncrypted: Boolean(existing?.isEncrypted),
      reminderEnabled: nextReminderEnabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
  }
export const createGoal = createServerFn({ method: 'POST' }).validator(__serverFn_createGoal_validator).handler(__serverFn_createGoal_handler)

async function canMutateGoal(
  userId: string,
  row: { id: string; userId: string; workspaceId: string | null; isEncrypted: boolean | null },
): Promise<boolean> {
  if (row.workspaceId) {
    if (!(await canWriteToWorkspace(userId, row.workspaceId))) return false
    return !row.isEncrypted || canUseWorkspaceKeychain(userId, row.workspaceId)
  }
  if (row.userId === userId) return true
  if (
    await canAccessPersonalWorkspaceEntity(userId, row.userId, 'write', Boolean(row.isEncrypted))
  ) {
    return true
  }
  if (row.isEncrypted) return false
  return userHasResourceAccess(userId, 'goal', row.id, 'write')
}

export const __serverFn_updateGoalStatus_validator = (input: { id: string; status: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    status: normalizeStatus(String(input.status)),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_updateGoalStatus_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateGoalStatus_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a goal')
    await ensureGoalEncryptionSchema()

    const rows = await db
      .select({
        id: goals.id,
        userId: goals.userId,
        workspaceId: goals.workspaceId,
        isEncrypted: goals.isEncrypted,
        isTrashed: goals.isTrashed,
        deletedAt: goals.deletedAt,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(eq(goals.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Goal not found')
    if (!(await canMutateGoal(userId, rows[0]))) {
      throw new Error('You do not have access to this goal')
    }
    if (rows[0].isTrashed || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(goals)
      .set({
        status: data.status,
        completedAt: data.status === 'done' ? now : null,
        updatedAt: now,
      })
      .where(eq(goals.id, data.id))

    await syncGoalReminder(userId, data.id)

    emitFlowEvent(
      'web',
      userId,
      'goal',
      'updated',
      data.id,
      { id: data.id, status: data.status },
      rows[0].workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'goal',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'goals',
      payload: {
        id: data.id,
        status: data.status,
        completedAt: data.status === 'done' ? now : null,
        updatedAt: now,
      },
    })

    return { id: data.id, status: data.status, updatedAt: now }
  }
export const updateGoalStatus = createServerFn({ method: 'POST' }).validator(__serverFn_updateGoalStatus_validator).handler(__serverFn_updateGoalStatus_handler)

export const __serverFn_deleteGoal_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteGoal_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteGoal_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a goal')
    await ensureGoalEncryptionSchema()

    const rows = await db
      .select({
        id: goals.id,
        userId: goals.userId,
        workspaceId: goals.workspaceId,
        isEncrypted: goals.isEncrypted,
        title: goals.title,
        isTrashed: goals.isTrashed,
        deletedAt: goals.deletedAt,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(eq(goals.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Goal not found')
    if (!(await canMutateGoal(userId, rows[0]))) {
      throw new Error('You do not have access to this goal')
    }
    if (rows[0].isTrashed || rows[0].deletedAt) {
      return { id: data.id, updatedAt: rows[0].updatedAt }
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(goals)
      .set({ isTrashed: true, deletedAt: now, updatedAt: now })
      .where(eq(goals.id, data.id))

    await syncGoalReminder(userId, data.id)

    emitFlowEvent(
      'web',
      userId,
      'goal',
      'deleted',
      data.id,
      { id: data.id, isTrashed: true },
      rows[0].workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'goal',
      rowId: data.id,
      action: 'delete',
      workspaceId: rows[0].workspaceId,
      tableId: 'goals',
      payload: {
        id: data.id,
        title: rows[0].title,
        isTrashed: true,
        updatedAt: now,
        deletedAt: now,
      },
    })
    await ensureFeedSchema()
    await syncPublishedObjectToFeed({
      ownerId: rows[0].userId,
      sourceKind: 'goal',
      sourceId: data.id,
      published: false,
    }).catch(() => undefined)

    return { id: data.id, updatedAt: now }
  }
export const deleteGoal = createServerFn({ method: 'POST' }).validator(__serverFn_deleteGoal_validator).handler(__serverFn_deleteGoal_handler)

export const __serverFn_getGoal_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getGoal_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getGoal_validator> }): Promise<Goal | null> => {
    const userId = await currentUserId()
    if (!userId) return null

    await ensureGoalEncryptionSchema()
    await ensureFeedSchema()
    const capabilities = await getWorkspaceCapabilities(userId)
    const personal = await getPersonalWorkspaceGrants(userId)
    const personalReadOwnerIds = personal.readOwnerIds.filter((id) => id !== userId)
    const wsIds = capabilities.readIds
    const keychainIds = new Set(capabilities.keychainIds)
    const scopeParts = [eq(goals.userId, userId)]
    if (wsIds.length > 0) scopeParts.push(inArray(goals.workspaceId, wsIds))
    if (personalReadOwnerIds.length > 0) {
      scopeParts.push(and(isNull(goals.workspaceId), inArray(goals.userId, personalReadOwnerIds))!)
    }
    const scope = scopeParts.length > 1 ? or(...scopeParts) : scopeParts[0]

    const rows = await db
      .select({
        id: goals.id,
        userId: goals.userId,
        title: goals.title,
        description: goals.description,
        status: goals.status,
        priority: goals.priority,
        dueDate: goals.dueDate,
        completedAt: goals.completedAt,
        workspaceId: goals.workspaceId,
        tags: goals.tags,
        metadata: goals.metadata,
        isEncrypted: goals.isEncrypted,
        isPublished: goals.isPublished,
        isGuest: goals.isGuest,
        createdAt: goals.createdAt,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(and(eq(goals.id, data.id), scope, eq(goals.isTrashed, false)))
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
      if (!(await userHasResourceAccess(userId, 'goal', data.id))) return null
      const sharedRows = await db
        .select({
          id: goals.id,
          userId: goals.userId,
          title: goals.title,
          description: goals.description,
          status: goals.status,
          priority: goals.priority,
          dueDate: goals.dueDate,
          completedAt: goals.completedAt,
          workspaceId: goals.workspaceId,
          tags: goals.tags,
          metadata: goals.metadata,
          isEncrypted: goals.isEncrypted,
          isPublished: goals.isPublished,
          isGuest: goals.isGuest,
          createdAt: goals.createdAt,
          updatedAt: goals.updatedAt,
        })
        .from(goals)
        .where(and(eq(goals.id, data.id), eq(goals.isTrashed, false)))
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
      description: row.description ?? '',
      status: normalizeStatus(row.status),
      priority: row.priority ?? 'medium',
      dueDate: row.dueDate,
      completedAt: row.completedAt,
      workspaceId: row.workspaceId,
      tags: parseTags(row.tags),
      isPublic: parseIsPublic(row.metadata),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      isEncrypted: Boolean(row.isEncrypted),
      reminderEnabled: isReminderEnabled(row.metadata),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
export const getGoal = createServerFn({ method: 'GET' }).validator(__serverFn_getGoal_validator).handler(__serverFn_getGoal_handler)

export const __serverFn_updateGoal_validator = (input: {
      id: string
      title?: string
      description?: string
      priority?: string
      dueDate?: string | null
      status?: string
      tags?: string[]
      isPublic?: boolean
      reminderEnabled?: boolean
      expectedUpdatedAt?: string | null
    }) => ({
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
      title: input.title === undefined ? undefined : String(input.title).trim().slice(0, 206),
      description: input.description === undefined ? undefined : String(input.description).slice(0, 20_000),
      priority:
        input.priority === undefined
          ? undefined
          : ['low', 'medium', 'high'].includes(String(input.priority))
            ? String(input.priority)
            : 'medium',
      dueDate: input.dueDate === undefined ? undefined : input.dueDate ? String(input.dueDate) : null,
      status: input.status === undefined ? undefined : normalizeStatus(String(input.status)),
      tags: Array.isArray(input.tags)
        ? input.tags
            .filter((tag): tag is string => typeof tag === 'string')
            .map((tag) => tag.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 30)
        : undefined,
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      reminderEnabled:
        input.reminderEnabled === undefined ? undefined : Boolean(input.reminderEnabled),
    })
export const __serverFn_updateGoal_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateGoal_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a goal')
    await ensureGoalEncryptionSchema()

    const rows = await db
      .select({
        id: goals.id,
        userId: goals.userId,
        workspaceId: goals.workspaceId,
        isEncrypted: goals.isEncrypted,
        metadata: goals.metadata,
        isPublished: goals.isPublished,
        isTrashed: goals.isTrashed,
        deletedAt: goals.deletedAt,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(eq(goals.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Goal not found')
    if (!(await canMutateGoal(userId, rows[0]))) {
      throw new Error('You do not have access to this goal')
    }
    if (rows[0].isTrashed || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    const patch: Partial<typeof goals.$inferInsert> = { updatedAt: now }
    if (data.title !== undefined && data.title) patch.title = data.title
    if (data.description !== undefined) patch.description = data.description
    if (data.priority !== undefined) patch.priority = data.priority
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate
    if (data.tags !== undefined) patch.tags = JSON.stringify(data.tags)
    if (data.status !== undefined) {
      patch.status = data.status
      patch.completedAt = data.status === 'done' ? now : null
    }
    const metadata = parseGoalMetadata(rows[0].metadata)
    let metadataTouched = false
    if (data.isPublic !== undefined) {
      metadata.isPublic = data.isPublic
      patch.isGuest = data.isPublic
      metadataTouched = true
    }
    if (data.reminderEnabled !== undefined) {
      if (data.reminderEnabled) delete metadata.scheduled
      else metadata.scheduled = false
      metadataTouched = true
    }
    if (metadataTouched) patch.metadata = JSON.stringify(metadata)

    await db
      .update(goals)
      .set(patch)
      .where(eq(goals.id, data.id))

    await syncGoalReminder(userId, data.id)

    emitFlowEvent('web', userId, 'goal', 'updated', data.id, { id: data.id, ...patch }, rows[0].workspaceId)

    await broadcastRealtimeEvent({
      userId,
      kind: 'goal',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'goals',
      payload: {
        id: data.id,
        ...patch,
        ...(data.isPublic !== undefined ? { isPublic: data.isPublic, isPublished: Boolean(rows[0].isPublished) } : {}),
        ...(data.reminderEnabled !== undefined ? { reminderEnabled: data.reminderEnabled } : {}),
      },
    })

    return { id: data.id, updatedAt: now }
  }
export const updateGoal = createServerFn({ method: 'POST' }).validator(__serverFn_updateGoal_validator).handler(__serverFn_updateGoal_handler)

export const __serverFn_setGoalPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: Boolean(input.isPublic),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setGoalPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setGoalPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a goal')
    await ensureGoalEncryptionSchema()

    const rows = await db
      .select({
        id: goals.id,
        metadata: goals.metadata,
        userId: goals.userId,
        workspaceId: goals.workspaceId,
        isEncrypted: goals.isEncrypted,
        isPublished: goals.isPublished,
        isGuest: goals.isGuest,
        isTrashed: goals.isTrashed,
        deletedAt: goals.deletedAt,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(eq(goals.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Goal not found')
    if (!(await canMutateGoal(userId, rows[0]))) {
      throw new Error('You do not have access to this goal')
    }
    if (rows[0].isTrashed || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    let metadata: Record<string, unknown> = {}
    try {
      const parsed: unknown = JSON.parse(rows[0].metadata ?? '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        metadata = parsed as Record<string, unknown>
      }
    } catch {
      metadata = {}
    }
    metadata.isPublic = data.isPublic

    const now = new Date().toISOString()
    await db
      .update(goals)
      .set({ metadata: JSON.stringify(metadata), isGuest: data.isPublic, updatedAt: now })
      .where(eq(goals.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'goal',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'goals',
      payload: {
        id: data.id,
        isPublic: data.isPublic,
        isGuest: data.isPublic,
        isPublished: Boolean(rows[0].isPublished),
        metadata: JSON.stringify(metadata),
        updatedAt: now,
      },
    })

    return {
      id: data.id,
      isPublic: data.isPublic,
      isGuest: data.isPublic,
      isPublished: Boolean(rows[0].isPublished),
      updatedAt: now,
    }
  }
export const setGoalPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setGoalPublic_validator).handler(__serverFn_setGoalPublic_handler)

export type PublicGoal = {
  id: string
  title: string
  description: string
  status: GoalStatus
  priority: string
  dueDate: string | null
  tags: string[]
}

export const __serverFn_getPublicGoal_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function getPublicGoalById(id: string): Promise<PublicGoal | null> {
    const rows = await db
      .select({
        id: goals.id,
        title: goals.title,
        description: goals.description,
        status: goals.status,
        priority: goals.priority,
        dueDate: goals.dueDate,
        tags: goals.tags,
        metadata: goals.metadata,
        isPublished: goals.isPublished,
        isGuest: goals.isGuest,
      })
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.isTrashed, false)))
      .limit(1)

    const row = rows.at(0)
    if (!row || (!parseIsPublic(row.metadata) && !row.isGuest && !row.isPublished)) return null
    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      status: normalizeStatus(row.status),
      priority: row.priority ?? 'medium',
      dueDate: row.dueDate,
      tags: parseTags(row.tags),
    }
}
export const __serverFn_getPublicGoal_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicGoal_validator> }): Promise<PublicGoal | null> =>
  getPublicGoalById(data.id)
export const getPublicGoal = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicGoal_validator).handler(__serverFn_getPublicGoal_handler)

export const __serverFn_setGoalReminderEnabled_validator = (input: { id: string; enabled: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    enabled: input.enabled === true,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setGoalReminderEnabled_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setGoalReminderEnabled_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to change this goal reminder')
    await ensureGoalEncryptionSchema()

    const rows = await db
      .select({
        id: goals.id,
        userId: goals.userId,
        workspaceId: goals.workspaceId,
        isEncrypted: goals.isEncrypted,
        isTrashed: goals.isTrashed,
        deletedAt: goals.deletedAt,
        updatedAt: goals.updatedAt,
      })
      .from(goals)
      .where(eq(goals.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Goal not found')
    if (!(await canMutateGoal(userId, rows[0]))) {
      throw new Error('You do not have access to this goal')
    }
    if (rows[0].isTrashed || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    await applyGoalReminderToggle(userId, data.id, data.enabled)
    const now = new Date().toISOString()
    await db.update(goals).set({ updatedAt: now }).where(eq(goals.id, data.id))
    await broadcastRealtimeEvent({
      userId,
      kind: 'goal',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'goals',
      payload: { id: data.id, reminderEnabled: data.enabled, updatedAt: now },
    })
    return { id: data.id, reminderEnabled: data.enabled, updatedAt: now }
  }
export const setGoalReminderEnabled = createServerFn({ method: 'POST' }).validator(__serverFn_setGoalReminderEnabled_validator).handler(__serverFn_setGoalReminderEnabled_handler)
