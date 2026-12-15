import type { RemoteRealtimeDetail } from '../realtime'
import { readCache, readCacheEntry, writeCache } from '../offline/store'
import { CACHE_BY_KIND } from './registry'

const KINDS = new Set(['idea', 'goal', 'event', 'form', 'flow', 'agent'])

const DETAIL_CACHE: Partial<Record<string, (id: string) => string>> = {
  form: (id) => `form:${id}`,
  flow: (id) => `flow:${id}`,
  agent: (id) => `agent:session:${id}`,
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function defaultsFor(kind: string, id: string, now: string): Record<string, unknown> {
  switch (kind) {
    case 'idea':
      return {
        id,
        title: '',
        content: '',
        summary: null,
        tags: [],
        isPinned: false,
        isLocked: false,
        isEncrypted: false,
        isPublic: false,
        workspaceId: null,
        createdAt: now,
        updatedAt: now,
      }
    case 'goal':
      return {
        id,
        title: '',
        description: '',
        status: 'todo',
        priority: 'medium',
        dueDate: null,
        completedAt: null,
        tags: [],
        isPublic: false,
        reminderEnabled: true,
        workspaceId: null,
        createdAt: now,
        updatedAt: now,
      }
    case 'event':
      return {
        id,
        title: '',
        description: '',
        startTime: now,
        endTime: now,
        location: null,
        meetingUrl: null,
        isAllDay: false,
        isPublic: false,
        reminderEnabled: true,
        workspaceId: null,
        createdAt: now,
        updatedAt: now,
      }
    case 'form':
      return {
        id,
        title: '',
        description: '',
        isPublished: false,
        isClosed: false,
        status: 'draft',
        fieldCount: 0,
        responseCount: 0,
        workspaceId: null,
        createdAt: now,
        updatedAt: now,
      }
    case 'flow':
      return {
        id,
        workflowId: `remote-${id}`,
        name: '',
        description: '',
        kind: 'custom',
        isPublic: false,
        reviewStatus: null,
        stepCount: 0,
        triggerCount: 0,
        installCount: 0,
        version: 1,
        updatedAt: now,
      }
    case 'agent':
      return {
        id,
        title: '',
        harness: 'kylrix',
        status: 'active',
        isPinned: false,
        isPublic: false,
        workspaceId: null,
        createdAt: now,
        updatedAt: now,
      }
    default:
      return { id, updatedAt: now }
  }
}

function sortRows(kind: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (kind === 'event') {
    return rows.sort((a, b) =>
      String(a.startTime ?? '') < String(b.startTime ?? '') ? -1 : 1,
    )
  }
  return rows.sort((a, b) =>
    String(b.updatedAt ?? b.createdAt ?? '') < String(a.updatedAt ?? a.createdAt ?? '')
      ? -1
      : 1,
  )
}

function isTrashedPayload(payload: Record<string, unknown> | null): boolean {
  if (!payload) return false
  return payload.isTrashed === true || payload.isTrash === true || payload.isDeleted === true
}

function isOk(row: Record<string, unknown>): boolean {
  return typeof row.id === 'string' && row.id.length > 0
}

export async function applyRemoteObjectChange(detail: RemoteRealtimeDetail): Promise<void> {
  const kind = detail.kind
  const id = detail.id
  if (!KINDS.has(kind) || !id) return
  const cacheName = CACHE_BY_KIND[kind as keyof typeof CACHE_BY_KIND]
  if (!cacheName) return
  const payload = detail.payload ? asRecord(detail.payload) : null
  const now = new Date().toISOString()

  if (detail.action === 'delete' || isTrashedPayload(payload)) {
    const existing = await readCache<Record<string, unknown>>(cacheName).catch(() => [])
    const next = existing.filter((row) => row.id !== id)
    if (next.length !== existing.length) await writeCache(cacheName, next)
    const detailKey = DETAIL_CACHE[kind]?.(id)
    if (detailKey) {
      const detailEntry = await readCacheEntry<Record<string, unknown>>(detailKey).catch(() => null)
      if (detailEntry) await writeCache(detailKey, [])
    }
    return
  }

  const existing = await readCache<Record<string, unknown>>(cacheName).catch(() => [])
  const current = existing.find((row) => row.id === id) ?? null
  const base = current ?? defaultsFor(kind, id, now)
  const merged: Record<string, unknown> = {
    ...base,
    ...(payload ?? {}),
    id,
    updatedAt:
      typeof payload?.updatedAt === 'string' && payload.updatedAt
        ? payload.updatedAt
        : typeof base.updatedAt === 'string' && base.updatedAt
          ? base.updatedAt
          : now,
  }
  const next = sortRows(
    kind,
    existing.filter((row) => row.id !== id).concat(merged).filter(isOk),
  )
  await writeCache(cacheName, next)

  const detailKey = DETAIL_CACHE[kind]?.(id)
  if (detailKey) {
    const detailEntry = await readCacheEntry<Record<string, unknown>>(detailKey).catch(() => null)
    if (detailEntry) {
      const detailCurrent = detailEntry.items.find((row) => row.id === id) ?? null
      const detailMerged: Record<string, unknown> = {
        ...(detailCurrent ?? {}),
        ...merged,
      }
      await writeCache(detailKey, [detailMerged])
    }
  }
}
