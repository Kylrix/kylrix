import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { events, workspaceObjects } from './db/schema'
import { canWriteToWorkspace } from './workspaces'

export type EventItem = {
  id: string
  title: string
  description: string
  startTime: string
  endTime: string
  location: string | null
  isAllDay: boolean
  workspaceId: string | null
  status: string | null
  createdAt: string
}

const LIST_LIMIT = 300

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listEvents = createServerFn({ method: 'GET' }).handler(
  async (): Promise<EventItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        startTime: events.startTime,
        endTime: events.endTime,
        location: events.location,
        isAllDay: events.isAllDay,
        workspaceId: events.workspaceId,
        status: events.status,
        createdAt: events.createdAt,
      })
      .from(events)
      .where(and(eq(events.creatorId, userId), eq(events.isDeleted, false), eq(events.isTrash, false)))
      .orderBy(asc(events.startTime))
      .limit(LIST_LIMIT)

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      startTime: row.startTime,
      endTime: row.endTime,
      location: row.location,
      isAllDay: Boolean(row.isAllDay),
      workspaceId: row.workspaceId,
      status: row.status,
      createdAt: row.createdAt,
    }))
  },
)

export const createEvent = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      title?: string
      description?: string
      startTime?: string
      endTime?: string
      location?: string
      isAllDay?: boolean
      workspaceId?: string | null
    }) => {
      const startTime = String(input.startTime ?? '')
      const endTime = String(input.endTime ?? '') || startTime
      return {
        title: String(input.title ?? '').trim().slice(0, 206),
        description: String(input.description ?? '').slice(0, 20_000),
        startTime,
        endTime,
        location: input.location ? String(input.location).slice(0, 300) : null,
        isAllDay: Boolean(input.isAllDay),
        workspaceId: input.workspaceId ? String(input.workspaceId) : null,
      }
    },
  )
  .handler(async ({ data }): Promise<EventItem> => {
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
    const id = crypto.randomUUID()

    await db.insert(events).values({
      id,
      creatorId: userId,
      title: data.title,
      description: data.description,
      startTime: data.startTime,
      endTime: data.endTime,
      location: data.location,
      isAllDay: data.isAllDay,
      isWorkspace: Boolean(data.workspaceId),
      workspaceId: data.workspaceId,
      createdAt: now,
      updatedAt: now,
    })

    if (data.workspaceId) {
      await db.insert(workspaceObjects).values({
        id: crypto.randomUUID(),
        workspaceId: data.workspaceId,
        entityKind: 'event',
        entityId: id,
        userId,
        createdAt: now,
      })
    }

    return {
      id,
      title: data.title,
      description: data.description,
      startTime: data.startTime,
      endTime: data.endTime,
      location: data.location,
      isAllDay: data.isAllDay,
      workspaceId: data.workspaceId,
      status: null,
      createdAt: now,
    }
  })

export const deleteEvent = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete an event')

    await db
      .update(events)
      .set({ isDeleted: true, updatedAt: new Date().toISOString() })
      .where(and(eq(events.id, data.id), eq(events.creatorId, userId)))

    return { id: data.id }
  })
