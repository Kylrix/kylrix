import { ulid } from '@kylrix/protocol'
import type { EventItem } from '../../server/events'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

export type LocalEvent = EventItem & {
  localOnly: true
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  shareChanged?: boolean
  reminderChanged?: boolean
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalEvent>('events')

export async function listLocalEvents(): Promise<LocalEvent[]> {
  const rows = await store.list()
  return rows.sort((a, b) => (a.startTime < b.startTime ? -1 : 1))
}

export async function getLocalEvent(id: string): Promise<LocalEvent | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalEvent(event: LocalEvent): Promise<void> {
  await store.save(event)
}

export async function deleteLocalEvent(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalEvent(id: string): Promise<void> {
  const row = await getLocalEvent(id)
  if (!row?.pendingDelete) return
  await store.save({ ...row, pendingDelete: undefined })
}

export function buildLocalEvent(input: {
  id?: string
  title: string
  description?: string
  location?: string
  meetingUrl?: string
  startTime: string
  endTime: string
  isAllDay?: boolean
  isPublic?: boolean
  isGuest?: boolean
  workspaceId?: string | null
}): LocalEvent {
  return {
    id: input.id?.trim() || ulid(),
    title: input.title.trim().slice(0, 206),
    description: String(input.description ?? '').slice(0, 20_000),
    startTime: input.startTime,
    endTime: input.endTime,
    location: input.location?.trim() || null,
    meetingUrl: input.meetingUrl?.trim() || null,
    isAllDay: input.isAllDay ?? false,
    isPublic: input.isPublic ?? input.isGuest ?? false,
    isGuest: input.isGuest ?? input.isPublic ?? false,
    isPublished: false,
    workspaceId: input.workspaceId ?? null,
    status: null,
    reminderEnabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: 'create',
  }
}

export function buildPendingEventUpdate(
  event: EventItem & { localOnly?: boolean; pendingAction?: 'create' | 'update' },
  patch: Partial<
    Pick<
      EventItem,
      | 'title'
      | 'description'
      | 'startTime'
      | 'endTime'
      | 'location'
      | 'meetingUrl'
      | 'isAllDay'
      | 'isPublic'
      | 'isGuest'
      | 'reminderEnabled'
    >
  >,
  shareChanged = false,
): LocalEvent {
  const reminderChanged =
    patch.reminderEnabled !== undefined
      ? patch.reminderEnabled !== event.reminderEnabled
      : Boolean((event as LocalEvent).reminderChanged)
  const shared = patch.isPublic !== undefined ? patch.isPublic : patch.isGuest
  const nextPatch = shared !== undefined ? { ...patch, isPublic: shared, isGuest: shared } : patch
  const next: LocalEvent = {
    ...event,
    ...nextPatch,
    ...capturePendingPatch(event, nextPatch),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: event.localOnly && event.pendingAction === 'create' ? 'create' : 'update',
    shareChanged: shareChanged || Boolean((event as LocalEvent).shareChanged),
    reminderChanged: reminderChanged || Boolean((event as LocalEvent).reminderChanged),
  }
  recordObjectHistory('event', event.id, event, next)
  return next
}

export function buildPendingEventDelete(event: EventItem): LocalEvent {
  return {
    ...event,
    pendingBaseUpdatedAt: pendingBaseOf(event),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}
