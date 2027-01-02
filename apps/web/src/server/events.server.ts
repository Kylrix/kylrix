import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { events, workspaceObjects } from './db/schema'
import {
  canAccessPersonalWorkspaceEntity,
  canWriteToWorkspace,
  getPersonalWorkspaceGrants,
  myWorkspaceIds,
} from './workspaces.server'
import { isReminderEnabled, syncEventReminder, setEventReminderEnabled as applyEventReminderToggle } from './reminders'
import { emitFlowEvent } from './flow-runtime'
import { ensureFeedSchema } from './db/migrate-feed'
import { broadcastRealtimeEvent } from './realtime'
import { userHasResourceAccess } from './access.server'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import type { SyncMutationResult } from './sync-guard'

function parseEventMetadata(raw: string | null | undefined): Record<string, unknown> {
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

export type EventItem = {
  id: string
  creatorId?: string
  title: string
  description: string
  startTime: string
  endTime: string
  location: string | null
  meetingUrl: string | null
  isAllDay: boolean
  isPublic: boolean
  isGuest: boolean
  isPublished: boolean
  workspaceId: string | null
  status: string | null
  reminderEnabled: boolean
  createdAt: string
  updatedAt: string
}

const LIST_LIMIT = 300

function sanitizeMeetingUrl(raw: string | null | undefined): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim().slice(0, 500) : ''
  if (!trimmed) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith('//')) return null
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    return parsed.toString().slice(0, 500)
  } catch {
    return null
  }
}

async function canEditEvent(userId: string, eventId: string): Promise<boolean> {
  const rows = await db
    .select({ creatorId: events.creatorId, workspaceId: events.workspaceId })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1)
  const event = rows.at(0)
  if (!event) return false
  if (event.workspaceId) return canWriteToWorkspace(userId, event.workspaceId)
  if (await canAccessPersonalWorkspaceEntity(userId, event.creatorId, 'write')) return true
  return userHasResourceAccess(userId, 'event', eventId, 'write')
}

async function eventReadScope(userId: string) {
  const [wsIds, personal] = await Promise.all([
    myWorkspaceIds(userId),
    getPersonalWorkspaceGrants(userId),
  ])
  const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
  const parts = [eq(events.creatorId, userId)]
  if (wsIds.length > 0) parts.push(inArray(events.workspaceId, wsIds))
  if (personalOwners.length > 0) {
    parts.push(and(isNull(events.workspaceId), inArray(events.creatorId, personalOwners))!)
  }
  return parts.length > 1 ? or(...parts) : parts[0]
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const __serverFn_listEvents_handler = async (): Promise<EventItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    await ensureFeedSchema()

    const [scope, wsIds, personal] = await Promise.all([
      eventReadScope(userId),
      myWorkspaceIds(userId),
      getPersonalWorkspaceGrants(userId),
    ])
    const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)
    const readableWorkspaces = new Set(wsIds)

    const rows = await db
      .select({
        id: events.id,
        creatorId: events.creatorId,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        endTime: events.endTime,
        location: events.location,
        meetingUrl: events.meetingUrl,
        isAllDay: events.isAllDay,
        isPublic: events.isPublic,
        isGuest: events.isGuest,
        isPublished: events.isPublished,
        workspaceId: events.workspaceId,
        status: events.status,
        metadata: events.metadata,
        createdAt: events.createdAt,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(and(scope, eq(events.isDeleted, false), eq(events.isTrash, false)))
      .orderBy(asc(events.startTime))
      .limit(LIST_LIMIT)

    return rows
      .filter((row) => {
        if (row.workspaceId) return readableWorkspaces.has(row.workspaceId)
        return row.creatorId === userId || personalOwners.includes(row.creatorId)
      })
      .map((row) => ({
      id: row.id,
      creatorId: row.creatorId,
      title: row.title,
      description: row.description ?? '',
      startTime: row.startTime,
      endTime: row.endTime,
      location: row.location,
      meetingUrl: row.meetingUrl,
      isAllDay: Boolean(row.isAllDay),
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      workspaceId: row.workspaceId,
      status: row.status,
      reminderEnabled: isReminderEnabled(row.metadata),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
  }
export const listEvents = createServerFn({ method: 'GET' }).handler(__serverFn_listEvents_handler)

export const __serverFn_createEvent_validator = (input: {
      id?: string
      title?: string
      description?: string
      startTime?: string
      endTime?: string
      location?: string
      meetingUrl?: string
      isAllDay?: boolean
      workspaceId?: string | null
      isPublic?: boolean
      reminderEnabled?: boolean
    }) => {
      const startTime = String(input.startTime ?? '')
      const endTime = String(input.endTime ?? '') || startTime
      return {
        id: input.id ? String(input.id).slice(0, 64) : undefined,
        title: String(input.title ?? '').trim().slice(0, 206),
        description: String(input.description ?? '').slice(0, 20_000),
        startTime,
        endTime,
        location: input.location ? String(input.location).slice(0, 300) : null,
        meetingUrl: sanitizeMeetingUrl(input.meetingUrl),
        isAllDay: Boolean(input.isAllDay),
        workspaceId: input.workspaceId ? String(input.workspaceId) : null,
        isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
        reminderEnabled:
          input.reminderEnabled === undefined ? undefined : Boolean(input.reminderEnabled),
      }
    }
export const __serverFn_createEvent_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createEvent_validator> }): Promise<EventItem | SyncMutationResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create an event')
    if (!data.title) throw new Error('Give the event a title')
    if (!data.startTime || Number.isNaN(new Date(data.startTime).getTime())) {
      throw new Error('Pick a valid start time')
    }

    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }

    const now = new Date().toISOString()
    const existingRows = data.id
      ? await db
          .select({
            creatorId: events.creatorId,
            workspaceId: events.workspaceId,
            isPublic: events.isPublic,
            isGuest: events.isGuest,
            isPublished: events.isPublished,
            metadata: events.metadata,
            createdAt: events.createdAt,
            updatedAt: events.updatedAt,
            isTrash: events.isTrash,
            isDeleted: events.isDeleted,
            deletedAt: events.deletedAt,
          })
          .from(events)
          .where(eq(events.id, data.id))
          .limit(1)
      : []
    const existing = existingRows.at(0)
    if (existing && existing.creatorId !== userId) {
      if (!(await userHasResourceAccess(userId, 'event', data.id!, 'write'))) {
        throw new Error('Event not found')
      }
    }
    if (
      existing?.workspaceId &&
      !(await canWriteToWorkspace(userId, existing.workspaceId))
    ) {
      throw new Error('You do not have access to this event')
    }
    if (existing && (existing.isTrash || existing.isDeleted || existing.deletedAt)) {
      return conflictResult(
        data.id!,
        'trashed',
        existing.updatedAt,
      )
    }

    const id = data.id ?? ulid()
    const nextIsPublic = data.isPublic ?? Boolean(existing?.isPublic)
    const nextIsGuest = data.isPublic !== undefined ? data.isPublic : Boolean(existing?.isGuest)
    const nextReminderEnabled =
      data.reminderEnabled ?? isReminderEnabled(existing?.metadata ?? null)
    const metadata = parseEventMetadata(existing?.metadata)
    let metadataTouched = false
    if (data.reminderEnabled !== undefined) {
      if (nextReminderEnabled) delete metadata.scheduled
      else metadata.scheduled = false
      metadataTouched = true
    }

    if (existing) {
      await db
        .update(events)
        .set({
          title: data.title,
          description: data.description,
          startTime: data.startTime,
          endTime: data.endTime,
          location: data.location,
          meetingUrl: data.meetingUrl,
          isAllDay: data.isAllDay,
          ...(data.isPublic !== undefined ? { isPublic: nextIsPublic, isGuest: nextIsGuest } : {}),
          ...(metadataTouched ? { metadata: JSON.stringify(metadata) } : {}),
          isWorkspace: Boolean(data.workspaceId),
          workspaceId: data.workspaceId,
          updatedAt: now,
        })
        .where(eq(events.id, id))
    } else {
      await db.insert(events).values({
        id,
        creatorId: userId,
        title: data.title,
        description: data.description,
        startTime: data.startTime,
        endTime: data.endTime,
        location: data.location,
        meetingUrl: data.meetingUrl,
        isAllDay: data.isAllDay,
        isPublic: nextIsPublic,
        isGuest: nextIsGuest,
        ...(metadataTouched ? { metadata: JSON.stringify(metadata) } : {}),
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
            eq(workspaceObjects.entityKind, 'event'),
            eq(workspaceObjects.entityId, id),
          ),
        )
        .limit(1)
      if (!joins.at(0)) {
        await db.insert(workspaceObjects).values({
          id: ulid(),
          workspaceId: data.workspaceId,
          entityKind: 'event',
          entityId: id,
          userId,
          createdAt: now,
        })
      }
    }

    await syncEventReminder(userId, id)

    emitFlowEvent(
      'web',
      userId,
      'event',
      existing ? 'updated' : 'created',
      id,
      { id, title: data.title, startTime: data.startTime, workspaceId: data.workspaceId },
      data.workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'event',
      rowId: id,
      action: existing ? 'update' : 'create',
      workspaceId: data.workspaceId,
      tableId: 'events',
      payload: {
        id,
        title: data.title,
        description: data.description,
        startTime: data.startTime,
        endTime: data.endTime,
        location: data.location,
        meetingUrl: data.meetingUrl,
        isAllDay: data.isAllDay,
        isPublic: nextIsPublic,
        isGuest: nextIsGuest,
        workspaceId: data.workspaceId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      },
    })

    return {
      id,
      title: data.title,
      description: data.description,
      startTime: data.startTime,
      endTime: data.endTime,
      location: data.location,
      meetingUrl: data.meetingUrl,
      isAllDay: data.isAllDay,
      isPublic: nextIsPublic,
      isGuest: nextIsGuest,
      isPublished: Boolean(existing?.isPublished),
      workspaceId: data.workspaceId,
      status: null,
      reminderEnabled: nextReminderEnabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
  }
export const createEvent = createServerFn({ method: 'POST' }).validator(__serverFn_createEvent_validator).handler(__serverFn_createEvent_handler)

export const __serverFn_deleteEvent_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteEvent_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteEvent_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete an event')

    const rows = await db
      .select({
        creatorId: events.creatorId,
        workspaceId: events.workspaceId,
        title: events.title,
        isTrash: events.isTrash,
        isDeleted: events.isDeleted,
        deletedAt: events.deletedAt,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(eq(events.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Event not found')
    if (!(await canEditEvent(userId, data.id))) {
      throw new Error('You do not have access to this event')
    }
    if (rows[0].isTrash || rows[0].isDeleted || rows[0].deletedAt) {
      return { id: data.id, updatedAt: rows[0].updatedAt }
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(events)
      .set({ isTrash: true, isDeleted: true, deletedAt: now, updatedAt: now })
      .where(eq(events.id, data.id))

    await syncEventReminder(userId, data.id)

    emitFlowEvent(
      'web',
      userId,
      'event',
      'deleted',
      data.id,
      { id: data.id, isDeleted: true, isTrash: true },
      rows[0].workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'event',
      rowId: data.id,
      action: 'delete',
      workspaceId: rows[0].workspaceId,
      tableId: 'events',
      payload: {
        id: data.id,
        title: rows[0].title,
        isTrash: true,
        isDeleted: true,
        updatedAt: now,
        deletedAt: now,
      },
    })

    return { id: data.id, updatedAt: now }
  }
export const deleteEvent = createServerFn({ method: 'POST' }).validator(__serverFn_deleteEvent_validator).handler(__serverFn_deleteEvent_handler)

export const __serverFn_getEvent_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getEvent_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getEvent_validator> }): Promise<EventItem | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    await ensureFeedSchema()

    const [scope, wsIds, personal] = await Promise.all([
      eventReadScope(userId),
      myWorkspaceIds(userId),
      getPersonalWorkspaceGrants(userId),
    ])
    const personalOwners = personal.readOwnerIds.filter((id) => id !== userId)

    const rows = await db
      .select({
        id: events.id,
        creatorId: events.creatorId,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        endTime: events.endTime,
        location: events.location,
        meetingUrl: events.meetingUrl,
        isAllDay: events.isAllDay,
        isPublic: events.isPublic,
        isGuest: events.isGuest,
        isPublished: events.isPublished,
        workspaceId: events.workspaceId,
        status: events.status,
        metadata: events.metadata,
        createdAt: events.createdAt,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(
        and(
          eq(events.id, data.id),
          scope,
          eq(events.isDeleted, false),
          eq(events.isTrash, false),
        ),
      )
      .limit(1)

    let row = rows.at(0)
    if (row) {
      if (row.workspaceId) {
        if (!wsIds.includes(row.workspaceId)) return null
      } else if (row.creatorId !== userId && !personalOwners.includes(row.creatorId)) {
        return null
      }
    } else {
      if (!(await userHasResourceAccess(userId, 'event', data.id))) return null
      const sharedRows = await db
        .select({
          id: events.id,
          creatorId: events.creatorId,
          title: events.title,
          description: events.description,
          startTime: events.startTime,
          endTime: events.endTime,
          location: events.location,
          meetingUrl: events.meetingUrl,
          isAllDay: events.isAllDay,
          isPublic: events.isPublic,
          isGuest: events.isGuest,
          isPublished: events.isPublished,
          workspaceId: events.workspaceId,
          status: events.status,
          metadata: events.metadata,
          createdAt: events.createdAt,
          updatedAt: events.updatedAt,
        })
        .from(events)
        .where(
          and(
            eq(events.id, data.id),
            eq(events.isDeleted, false),
            eq(events.isTrash, false),
          ),
        )
        .limit(1)
      row = sharedRows.at(0)
      if (!row) return null
    }

    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      startTime: row.startTime,
      endTime: row.endTime,
      location: row.location,
      meetingUrl: row.meetingUrl,
      isAllDay: Boolean(row.isAllDay),
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      workspaceId: row.workspaceId,
      status: row.status,
      reminderEnabled: isReminderEnabled(row.metadata),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
export const getEvent = createServerFn({ method: 'GET' }).validator(__serverFn_getEvent_validator).handler(__serverFn_getEvent_handler)

export const __serverFn_updateEvent_validator = (input: {
      id: string
      title?: string
      description?: string
      startTime?: string
      endTime?: string
      location?: string | null
      meetingUrl?: string | null
      isAllDay?: boolean
      isPublic?: boolean
      reminderEnabled?: boolean
      expectedUpdatedAt?: string | null
    }) => ({
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
      title: input.title === undefined ? undefined : String(input.title).trim().slice(0, 206),
      description: input.description === undefined ? undefined : String(input.description).slice(0, 20_000),
      startTime: input.startTime === undefined ? undefined : String(input.startTime),
      endTime: input.endTime === undefined ? undefined : String(input.endTime),
      location: input.location === undefined ? undefined : input.location ? String(input.location).slice(0, 300) : null,
      meetingUrl:
        input.meetingUrl === undefined ? undefined : sanitizeMeetingUrl(input.meetingUrl),
      isAllDay: input.isAllDay,
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      reminderEnabled:
        input.reminderEnabled === undefined ? undefined : Boolean(input.reminderEnabled),
    })
export const __serverFn_updateEvent_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateEvent_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update an event')

    const rows = await db
      .select({
        creatorId: events.creatorId,
        workspaceId: events.workspaceId,
        metadata: events.metadata,
        isPublished: events.isPublished,
        isTrash: events.isTrash,
        isDeleted: events.isDeleted,
        deletedAt: events.deletedAt,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(eq(events.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Event not found')
    if (!(await canEditEvent(userId, data.id))) {
      throw new Error('You do not have access to this event')
    }
    if (rows[0].isTrash || rows[0].isDeleted || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    const patch: Partial<typeof events.$inferInsert> = { updatedAt: now }
    if (data.title !== undefined && data.title) patch.title = data.title
    if (data.description !== undefined) patch.description = data.description
    if (data.startTime !== undefined) {
      if (Number.isNaN(new Date(data.startTime).getTime())) throw new Error('Pick a valid start time')
      patch.startTime = data.startTime
    }
    if (data.endTime !== undefined) patch.endTime = data.endTime
    if (data.location !== undefined) patch.location = data.location
    if (data.meetingUrl !== undefined) patch.meetingUrl = data.meetingUrl
    if (data.isAllDay !== undefined) patch.isAllDay = data.isAllDay
    if (data.isPublic !== undefined) {
      patch.isPublic = data.isPublic
      patch.isGuest = data.isPublic
    }
    if (data.reminderEnabled !== undefined) {
      const metadata = parseEventMetadata(rows[0].metadata)
      if (data.reminderEnabled) delete metadata.scheduled
      else metadata.scheduled = false
      patch.metadata = JSON.stringify(metadata)
    }

    await db
      .update(events)
      .set(patch)
      .where(eq(events.id, data.id))

    await syncEventReminder(userId, data.id)

    emitFlowEvent(
      'web',
      userId,
      'event',
      'updated',
      data.id,
      { id: data.id, ...patch },
      rows[0].workspaceId,
    )

    await broadcastRealtimeEvent({
      userId,
      kind: 'event',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'events',
      payload: {
        id: data.id,
        ...patch,
        ...(data.isPublic !== undefined ? { isPublished: Boolean(rows[0].isPublished) } : {}),
        ...(data.reminderEnabled !== undefined ? { reminderEnabled: data.reminderEnabled } : {}),
      },
    })

    return { id: data.id, updatedAt: now }
  }
export const updateEvent = createServerFn({ method: 'POST' }).validator(__serverFn_updateEvent_validator).handler(__serverFn_updateEvent_handler)

export const __serverFn_setEventPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: Boolean(input.isPublic),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setEventPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setEventPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share an event')

    const rows = await db
      .select({
        creatorId: events.creatorId,
        workspaceId: events.workspaceId,
        isTrash: events.isTrash,
        isDeleted: events.isDeleted,
        deletedAt: events.deletedAt,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(eq(events.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Event not found')
    if (!(await canEditEvent(userId, data.id))) {
      throw new Error('You do not have access to this event')
    }
    if (rows[0].isTrash || rows[0].isDeleted || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(events)
      .set({ isPublic: data.isPublic, isGuest: data.isPublic, updatedAt: now })
      .where(eq(events.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'event',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'events',
      payload: { id: data.id, isPublic: data.isPublic, isGuest: data.isPublic, updatedAt: now },
    })

    return { id: data.id, isPublic: data.isPublic, isGuest: data.isPublic, updatedAt: now }
  }
export const setEventPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setEventPublic_validator).handler(__serverFn_setEventPublic_handler)

export type PublicEvent = {
  id: string
  title: string
  description: string
  startTime: string
  endTime: string
  location: string | null
  meetingUrl: string | null
  isAllDay: boolean
}

export const __serverFn_getPublicEvent_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function getPublicEventById(id: string): Promise<PublicEvent | null> {
    const rows = await db
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        endTime: events.endTime,
        location: events.location,
        meetingUrl: events.meetingUrl,
        isAllDay: events.isAllDay,
        isPublic: events.isPublic,
        isGuest: events.isGuest,
        isPublished: events.isPublished,
      })
      .from(events)
      .where(
        and(eq(events.id, id), eq(events.isDeleted, false), eq(events.isTrash, false)),
      )
      .limit(1)

    const row = rows.at(0)
    if (!row || (!row.isPublic && !row.isGuest && !row.isPublished)) return null
    return {
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      startTime: row.startTime,
      endTime: row.endTime,
      location: row.location,
      meetingUrl: row.meetingUrl,
      isAllDay: Boolean(row.isAllDay),
    }
}
export const __serverFn_getPublicEvent_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicEvent_validator> }): Promise<PublicEvent | null> =>
  getPublicEventById(data.id)
export const getPublicEvent = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicEvent_validator).handler(__serverFn_getPublicEvent_handler)

export const __serverFn_setEventReminderEnabled_validator = (input: { id: string; enabled: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    enabled: input.enabled === true,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setEventReminderEnabled_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setEventReminderEnabled_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to change this event reminder')

    const rows = await db
      .select({
        creatorId: events.creatorId,
        workspaceId: events.workspaceId,
        isTrash: events.isTrash,
        isDeleted: events.isDeleted,
        deletedAt: events.deletedAt,
        updatedAt: events.updatedAt,
      })
      .from(events)
      .where(eq(events.id, data.id))
      .limit(1)
    if (rows.length === 0) throw new Error('Event not found')
    if (!(await canEditEvent(userId, data.id))) {
      throw new Error('You do not have access to this event')
    }
    if (rows[0].isTrash || rows[0].isDeleted || rows[0].deletedAt) {
      return conflictResult(data.id, 'trashed', rows[0].updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, rows[0].updatedAt)) {
      return conflictResult(data.id, 'stale', rows[0].updatedAt)
    }

    await applyEventReminderToggle(userId, data.id, data.enabled)
    const now = new Date().toISOString()
    await db.update(events).set({ updatedAt: now }).where(eq(events.id, data.id))
    await broadcastRealtimeEvent({
      userId,
      kind: 'event',
      rowId: data.id,
      action: 'update',
      workspaceId: rows[0].workspaceId,
      tableId: 'events',
      payload: { id: data.id, reminderEnabled: data.enabled, updatedAt: now },
    })
    return { id: data.id, reminderEnabled: data.enabled, updatedAt: now }
  }
export const setEventReminderEnabled = createServerFn({ method: 'POST' }).validator(__serverFn_setEventReminderEnabled_validator).handler(__serverFn_setEventReminderEnabled_handler)
