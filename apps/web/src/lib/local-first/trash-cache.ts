import type { TrashItem, TrashKind } from '../../server/trash'
import { readCache, writeCache } from '../offline/store'

const TRASH_CACHE = 'trash'

export const TRASHABLE_KINDS: TrashKind[] = ['idea', 'goal', 'event', 'form', 'vault']

export function isTrashableKind(kind: string): kind is TrashKind {
  return (TRASHABLE_KINDS as string[]).includes(kind)
}

function itemKey(item: { kind: TrashKind; id: string }): string {
  return `${item.kind}:${item.id}`
}

function normalizeTrashRows(rows: Array<TrashItem | null | undefined>): TrashItem[] {
  const byKey = new Map<string, TrashItem>()
  for (const row of rows) {
    if (!row || !row.id || !isTrashableKind(row.kind)) continue
    byKey.set(itemKey(row), {
      kind: row.kind,
      id: row.id,
      title: row.title || fallbackTitle(row.kind, row),
      deletedAt: row.deletedAt || new Date().toISOString(),
    })
  }
  return Array.from(byKey.values()).sort(
    (a, b) => b.deletedAt.localeCompare(a.deletedAt) || a.title.localeCompare(b.title),
  )
}

function fallbackTitle(kind: TrashKind, record: Record<string, unknown>): string {
  const raw = record.title ?? record.name ?? record.account
  if (kind === 'vault') {
    const type = String(record.type ?? record.itemType ?? 'item')
    const explicit = typeof record.title === 'string' ? record.title.trim() : ''
    return explicit || `Encrypted ${type}`
  }
  const title = typeof raw === 'string' ? raw.trim() : ''
  if (title) return title
  switch (kind) {
    case 'idea':
      return 'Untitled idea'
    case 'goal':
      return 'Untitled goal'
    case 'event':
      return 'Untitled event'
    case 'form':
      return 'Untitled form'
    case 'vault':
      return 'Encrypted item'
  }
}

export async function readTrashCache(): Promise<TrashItem[]> {
  return normalizeTrashRows(await readCache<TrashItem>(TRASH_CACHE).catch(() => []))
}

export async function writeTrashCache(rows: TrashItem[]): Promise<void> {
  await writeCache(TRASH_CACHE, normalizeTrashRows(rows))
}

export async function upsertTrashCacheItem(item: TrashItem): Promise<void> {
  if (!isTrashableKind(item.kind) || !item.id) return
  const existing = await readTrashCache()
  await writeTrashCache([...existing.filter((row) => itemKey(row) !== itemKey(item)), item])
}

export async function removeTrashCacheItem(kind: TrashKind, id: string): Promise<void> {
  const existing = await readTrashCache()
  const next = existing.filter((row) => !(row.kind === kind && row.id === id))
  if (next.length === existing.length) return
  await writeTrashCache(next)
}

export function trashItemFromLocalRow(kind: string, row: Record<string, unknown>): TrashItem | null {
  if (!isTrashableKind(kind)) return null
  const id = typeof row.id === 'string' ? row.id : ''
  if (!id) return null
  const deletedAt =
    (typeof row.updatedAt === 'string' && row.updatedAt) ||
    (typeof row.deletedAt === 'string' && row.deletedAt) ||
    new Date().toISOString()
  return {
    kind,
    id,
    title: fallbackTitle(kind, row),
    deletedAt,
  }
}

export async function applyRemoteTrashChange(detail: {
  kind: string
  action: 'create' | 'update' | 'delete'
  id: string | null
  payload: Record<string, unknown> | null
}): Promise<boolean> {
  if (!isTrashableKind(detail.kind) || !detail.id) return false
  const kind = detail.kind
  const payload = detail.payload ?? {}
  const purged = payload.purged === true
  const restored = payload.restored === true
  const trashedFlag =
    payload.isTrashed === true || payload.isTrash === true || payload.isDeleted === true
  const clearFlag =
    payload.isTrashed === false || payload.isTrash === false || payload.isDeleted === false

  if (purged || restored || (detail.action === 'update' && clearFlag && !trashedFlag)) {
    await removeTrashCacheItem(kind, detail.id)
    return true
  }

  if (trashedFlag || detail.action === 'delete') {
    if (detail.action === 'delete' && clearFlag && !trashedFlag) return false
    const deletedAt =
      (typeof payload.deletedAt === 'string' && payload.deletedAt) ||
      (typeof payload.updatedAt === 'string' && payload.updatedAt) ||
      new Date().toISOString()
    await upsertTrashCacheItem({
      kind,
      id: detail.id,
      title: fallbackTitle(kind, payload),
      deletedAt,
    })
    return true
  }
  return false
}
