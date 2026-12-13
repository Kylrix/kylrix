import { markAllNotificationsRead, markNotificationRead } from '../../server/notifications'
import { readCache, writeCache } from './store'

const KEY = 'notification-reads'

type PendingReads = { ids: string[]; all: boolean }

const EMPTY: PendingReads = { ids: [], all: false }

async function readPending(): Promise<PendingReads> {
  const rows = await readCache<PendingReads>(KEY)
  return rows[0] ?? EMPTY
}

async function writePending(state: PendingReads): Promise<void> {
  await writeCache(KEY, [state])
}

export async function getPendingNotificationReads(): Promise<PendingReads> {
  return readPending()
}

export function applyPendingReads<T extends { id: string; isRead: boolean }>(
  items: T[],
  pending: PendingReads,
): T[] {
  if (pending.all) return items.map((item) => {
    return item.isRead ? item : { ...item, isRead: true }
  })
  if (pending.ids.length === 0) return items
  const pendingIds = new Set(pending.ids)
  return items.map((item) => {
    return pendingIds.has(item.id) && !item.isRead ? { ...item, isRead: true } : item
  })
}

export async function queueNotificationRead(id: string): Promise<void> {
  const pending = await readPending()
  if (pending.all || pending.ids.includes(id)) return
  await writePending({ ids: [...pending.ids, id], all: false })
}

export async function queueAllNotificationsRead(): Promise<void> {
  await writePending({ ids: [], all: true })
}

export async function settleNotificationRead(id: string): Promise<void> {
  const pending = await readPending()
  if (pending.all || !pending.ids.includes(id)) return
  await writePending({ ids: pending.ids.filter((row) => row !== id), all: false })
}

export async function clearAllNotificationReads(): Promise<void> {
  await writePending(EMPTY)
}

export async function flushPendingNotificationReads(): Promise<void> {
  const pending = await readPending()
  if (pending.all) {
    try {
      await markAllNotificationsRead()
      await writePending(EMPTY)
    } catch {
      // stays queued until the next reconnect
    }
    return
  }
  if (pending.ids.length === 0) return
  const remaining: string[] = []
  for (const id of pending.ids) {
    try {
      await markNotificationRead({ data: { id } })
    } catch {
      remaining.push(id)
    }
  }
  if (remaining.length !== pending.ids.length) {
    await writePending({ ids: remaining, all: false })
  }
}
