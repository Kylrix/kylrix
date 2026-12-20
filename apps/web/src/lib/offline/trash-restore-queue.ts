import type { TrashItem } from '../../server/trash'
import { readCache, writeCache } from './store'
import { enqueuePending, getPending } from '../local-first/queue'
import { removeTrashCacheItem } from '../local-first/trash-cache'

const KEY = 'trash-restores'

type PendingRestore = { kind: TrashItem['kind']; trashId: string }

async function readPending(): Promise<PendingRestore[]> {
  return readCache<PendingRestore>(KEY)
}

export async function listPendingTrashRestores(): Promise<PendingRestore[]> {
  return readPending()
}

export async function queueTrashRestore(
  kind: TrashItem['kind'],
  id: string,
  expectedUpdatedAt?: string | null,
): Promise<void> {
  await enqueuePending(
    kind,
    id,
    'restore',
    expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt },
  )
  await settleTrashRestore(kind, id)
}

export async function settleTrashRestore(kind: TrashItem['kind'], id: string): Promise<void> {
  const rows = await readPending()
  const remaining = rows.filter((row) => !(row.kind === kind && row.trashId === id))
  if (remaining.length !== rows.length) await writeCache(KEY, remaining)
}

export async function flushPendingTrashRestores(): Promise<number> {
  const rows = await readPending()
  if (rows.length === 0) return 0
  let migrated = 0
  for (const row of rows) {
    try {
      const pending = await getPending(row.kind, row.trashId)
      if (!pending || pending.action !== 'restore') {
        await enqueuePending(row.kind, row.trashId, 'restore')
      }
      await settleTrashRestore(row.kind, row.trashId)
      await removeTrashCacheItem(row.kind, row.trashId)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kylrix:trash-changed'))
      }
      migrated += 1
    } catch {
      // stays queued until the next reconnect
    }
  }
  return migrated
}
