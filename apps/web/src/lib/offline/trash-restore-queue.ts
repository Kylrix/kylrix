import type { TrashItem } from '../../server/trash'
import { restoreTrashItem } from '../../server/trash'
import { readCache, writeCache } from './store'
import { removeTrashCacheItem } from '../local-first/trash-cache'

const KEY = 'trash-restores'

type PendingRestore = { kind: TrashItem['kind']; trashId: string }

async function readPending(): Promise<PendingRestore[]> {
  return readCache<PendingRestore>(KEY)
}

export async function listPendingTrashRestores(): Promise<PendingRestore[]> {
  return readPending()
}

export async function queueTrashRestore(kind: TrashItem['kind'], id: string): Promise<void> {
  const rows = await readPending()
  if (rows.some((row) => row.kind === kind && row.trashId === id)) return
  await writeCache(KEY, [...rows, { kind, trashId: id }])
}

export async function settleTrashRestore(kind: TrashItem['kind'], id: string): Promise<void> {
  const rows = await readPending()
  const remaining = rows.filter((row) => !(row.kind === kind && row.trashId === id))
  if (remaining.length !== rows.length) await writeCache(KEY, remaining)
}

export async function flushPendingTrashRestores(): Promise<number> {
  const rows = await readPending()
  if (rows.length === 0) return 0
  let restored = 0
  for (const row of rows) {
    try {
      await restoreTrashItem({ data: { kind: row.kind, id: row.trashId } })
      await settleTrashRestore(row.kind, row.trashId)
      await removeTrashCacheItem(row.kind, row.trashId)
      if (row.kind === 'vault' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      }
      if (row.kind === 'totp' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kylrix:trash-changed'))
      }
      restored += 1
    } catch {
      // stays queued until the next reconnect
    }
  }
  return restored
}
