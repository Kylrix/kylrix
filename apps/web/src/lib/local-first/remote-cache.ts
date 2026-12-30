import type { RemoteRealtimeDetail } from '../realtime'
import { invalidateCacheFreshness, readCache, readCacheEntry, writeCache } from '../offline/store'
import { CACHE_BY_KIND, getLocalRow, isDeletedRow, isPendingRow, saveLocalRow } from './registry'
import type { ObjectKind } from './queue'
import type { LocalRow } from './registry'
import { rowVersion } from './merge'

const KINDS = new Set(['idea', 'goal', 'event', 'form', 'flow', 'agent', 'feed'])

const DETAIL_CACHE: Partial<Record<string, (id: string) => string>> = {
  form: (id) => `form:${id}`,
  flow: (id) => `flow:${id}`,
  agent: (id) => `agent:session:${id}`,
  feed: (id) => `feed:${id}`,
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
        isGuest: false,
        isPublished: false,
        isArticle: false,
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
        isGuest: false,
        isPublished: false,
        isEncrypted: false,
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
        isGuest: false,
        isPublished: false,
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
        isPublic: false,
        isGuest: false,
        isPublished: false,
        isClosed: false,
        isPoll: false,
        pollPublicVotes: false,
        pollPublicIdentity: false,
        allowResponseEdit: true,
        allowMultipleSubmissions: false,
        closesAt: null,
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
        isGuest: false,
        isPublished: false,
        reviewStatus: null,
        stepCount: 0,
        triggerCount: 0,
        installCount: 0,
        version: 1,
        updatedAt: now,
      }
    case 'feed':
      return {
        id,
        userId: '',
        actorKind: 'user',
        actorId: null,
        actorName: null,
        actorHandle: null,
        actorAvatarUrl: null,
        title: '',
        body: '',
        summary: null,
        category: 'update',
        sourceKind: 'feed',
        sourceId: null,
        href: null,
        coverColor: null,
        format: 'markdown',
        metadata: null,
        status: 'published',
        isPublished: true,
        isPinned: false,
        isFeatured: false,
        isDeleted: false,
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
        objects: [],
      }
    case 'agent':
      return {
        id,
        title: '',
        harness: 'kylrix',
        status: 'active',
        isPinned: false,
        isPublic: false,
        isPublished: false,
        workspaceId: null,
        createdAt: now,
        updatedAt: now,
      }
    /* v8 ignore start -- unsupported kinds are rejected before defaultsFor runs */
    default:
      return { id, updatedAt: now }
    /* v8 ignore stop */
  }
}

function sortRows(kind: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (kind === 'event') {
    return rows.sort((a, b) => {
      const start = String(a.startTime ?? '').localeCompare(String(b.startTime ?? ''))
      return start !== 0 ? start : String(a.id).localeCompare(String(b.id))
    })
  }
  return rows.sort((a, b) => {
    const updated = String(b.updatedAt ?? b.createdAt ?? '').localeCompare(
      String(a.updatedAt ?? a.createdAt ?? ''),
    )
    return updated !== 0 ? updated : String(a.id).localeCompare(String(b.id))
  })
}

function isTrashedPayload(payload: Record<string, unknown> | null): boolean {
  if (!payload) return false
  return payload.isTrashed === true || payload.isTrash === true || payload.isDeleted === true
}

function isOk(row: Record<string, unknown>): boolean {
  return typeof row.id === 'string' && row.id.length > 0
}

function sameFieldValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a == null || b == null) return false
  if (typeof a !== 'object' || typeof b !== 'object') return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

async function mergeRemoteIntoPendingLocal(
  kind: ObjectKind,
  id: string,
  payload: Record<string, unknown>,
  remoteUpdatedAt: string,
  current: Record<string, unknown> | null,
): Promise<void> {
  const local = await getLocalRow(kind, id).catch(() => null)
  if (!local || !isPendingRow(local) || isDeletedRow(local)) return
  const localRecord = local as Record<string, unknown>
  if (localRecord.pendingAction === 'create' || localRecord.pendingKind === 'create') return
  const rawPatch = localRecord.pendingPatch
  const patch =
    rawPatch && typeof rawPatch === 'object' && !Array.isArray(rawPatch)
      ? (rawPatch as Record<string, unknown>)
      : null
  const mergedLocal: Record<string, unknown> = { ...localRecord, ...payload, id }
  const remainingPatch: Record<string, unknown> = {}
  if (patch) {
    for (const key of Object.keys(patch)) {
      const localValue = Object.prototype.hasOwnProperty.call(localRecord, key)
        ? localRecord[key]
        : patch[key]
      // A patch field that matches the previous server row was never actually
      // changed; let the fresh server value win instead of resurrecting it.
      if (current && Object.prototype.hasOwnProperty.call(current, key)) {
        if (sameFieldValue(localValue, current[key])) continue
      }
      mergedLocal[key] = localValue
      remainingPatch[key] = patch[key]
    }
    mergedLocal.pendingPatch = remainingPatch
  }
  const remoteStamp = remoteUpdatedAt
  if (remoteStamp) {
    mergedLocal.pendingBaseUpdatedAt = remoteStamp
    mergedLocal.updatedAt = remoteStamp
  }
  await saveLocalRow(kind, mergedLocal as LocalRow)
}

export async function applyRemoteObjectChange(detail: RemoteRealtimeDetail): Promise<void> {
  const kind = detail.kind as ObjectKind
  const id = detail.id
  if (!KINDS.has(kind) || !id) return
  const cacheName = CACHE_BY_KIND[kind]
  if (!cacheName) return
  const payloadRecord = detail.payload ? asRecord(detail.payload) : null
  const payload = payloadRecord ? { ...payloadRecord } : null
  if (payload) delete payload.responseAdded
  if (kind === 'feed' && payload?.interactionEvent === true) return
  const now = new Date().toISOString()

  if (detail.action === 'delete' || isTrashedPayload(payload)) {
    const existing = await readCache<Record<string, unknown>>(cacheName).catch(() => [])
    const current = existing.find((row) => row.id === id) ?? null
    const deleteVersion =
      (typeof payload?.updatedAt === 'string' && payload.updatedAt) ||
      (typeof payload?.deletedAt === 'string' && payload.deletedAt) ||
      ''
    if (current && deleteVersion && rowVersion(current as LocalRow) > deleteVersion) return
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
  if (payload?.restored === true && !current) {
    await invalidateCacheFreshness(cacheName).catch(() => undefined)
    return
  }
  const base = current ?? defaultsFor(kind, id, now)
  const payloadUpdatedAt =
    typeof payload?.updatedAt === 'string' && payload.updatedAt ? payload.updatedAt : ''
  if (current && payloadUpdatedAt && rowVersion(current as LocalRow) > payloadUpdatedAt) return
  const formCreate =
    kind === 'form' &&
    payload &&
    typeof payload.title === 'string' &&
    typeof payload.createdAt === 'string'
  const detailKey = DETAIL_CACHE[kind]?.(id)
  if (kind === 'form' && !current && !formCreate) {
    if (detailKey) {
      const detailEntry = await readCacheEntry<Record<string, unknown>>(detailKey).catch(() => null)
      const detailCurrent = detailEntry?.items.find((row) => row.id === id) ?? null
      if (detailCurrent) {
        await writeCache(detailKey, [
          {
            ...detailCurrent,
            ...(payload ?? {}),
            id,
            updatedAt:
              payloadUpdatedAt ||
              (typeof detailCurrent.updatedAt === 'string' && detailCurrent.updatedAt
                ? detailCurrent.updatedAt
                : now),
          },
        ])
      }
    }
    await invalidateCacheFreshness(cacheName).catch(() => undefined)
    return
  }
  if (payload) await mergeRemoteIntoPendingLocal(kind, id, payload, payloadUpdatedAt, current)
  const merged: Record<string, unknown> = {
    ...base,
    ...(payload ?? {}),
    id,
    updatedAt:
      payloadUpdatedAt ||
      (typeof base.updatedAt === 'string' && base.updatedAt ? base.updatedAt : now),
  }
  const next = sortRows(
    kind,
    existing.filter((row) => row.id !== id).concat(merged).filter(isOk),
  )
  await writeCache(cacheName, next)

  if (detailKey) {
    const detailEntry = await readCacheEntry<Record<string, unknown>>(detailKey).catch(() => null)
    if (detailEntry) {
      const detailCurrent = detailEntry.items.find((row) => row.id === id) ?? null
      if (detailCurrent) {
        const detailMerged: Record<string, unknown> = {
          ...detailCurrent,
          ...(payload ?? {}),
          id,
          updatedAt: merged.updatedAt,
        }
        await writeCache(detailKey, [detailMerged])
      }
    }
  }
}
