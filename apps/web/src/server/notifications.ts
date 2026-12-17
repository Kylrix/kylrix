import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, count, desc, eq, sql } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { notifications } from './db/schema'

export type Notification = {
  id: string
  title: string
  body: string
  type: string
  pointer: string | null
  isRead: boolean
  createdAt: string
}

const LIST_LIMIT = 200

function targetsUser(userId: string) {
  return sql`instr(${notifications.targets}, ${JSON.stringify(userId)}) > 0`
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function parseMeta(raw: string | null): { title: string; body: string } {
  if (!raw) return { title: '', body: '' }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { title: '', body: '' }
    const record = parsed as { title?: unknown; body?: unknown }
    return {
      title: typeof record.title === 'string' ? record.title : '',
      body: typeof record.body === 'string' ? record.body : '',
    }
  } catch {
    return { title: '', body: '' }
  }
}

export const listNotifications = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Notification[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select({
        id: notifications.id,
        type: notifications.type,
        metadata: notifications.metadata,
        isRead: notifications.isRead,
        targetPointer: notifications.targetPointer,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(targetsUser(userId))
      .orderBy(desc(notifications.createdAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => {
      const meta = parseMeta(row.metadata)
      return {
        id: row.id,
        title: meta.title || 'Notification',
        body: meta.body,
        type: row.type ?? 'direct',
        pointer: row.targetPointer,
        isRead: Boolean(row.isRead),
        createdAt: row.createdAt ?? '',
      }
    })
  },
)

export const countUnreadNotifications = createServerFn({ method: 'GET' }).handler(
  async (): Promise<number> => {
    const userId = await currentUserId()
    if (!userId) return 0

    const rows = await db
      .select({ total: count() })
      .from(notifications)
      .where(and(targetsUser(userId), eq(notifications.isRead, false)))

    return Number(rows.at(0)?.total ?? 0)
  },
)

export const markNotificationRead = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update notifications')

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, data.id), targetsUser(userId)))

    return { id: data.id }
  })

export const markAllNotificationsRead = createServerFn({ method: 'POST' }).handler(async () => {
  const userId = await currentUserId()
  if (!userId) throw new Error('Sign in to update notifications')

  await db
    .update(notifications)
    .set({ isRead: true })
    .where(targetsUser(userId))

  return { ok: true }
})
