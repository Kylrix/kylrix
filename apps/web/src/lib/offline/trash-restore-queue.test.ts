// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readCache: vi.fn(),
  writeCache: vi.fn(),
  enqueuePending: vi.fn(),
  getPending: vi.fn(),
  removeTrashCacheItem: vi.fn(),
}))

vi.mock('./store', () => ({
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))
vi.mock('../local-first/queue', () => ({
  enqueuePending: mocks.enqueuePending,
  getPending: mocks.getPending,
}))
vi.mock('../local-first/trash-cache', () => ({
  removeTrashCacheItem: mocks.removeTrashCacheItem,
}))

import {
  flushPendingTrashRestores,
  listPendingTrashRestores,
  queueTrashRestore,
  settleTrashRestore,
} from './trash-restore-queue'

let rows: Array<{ kind: string; trashId: string }> = []

beforeEach(() => {
  vi.clearAllMocks()
  rows = []
  mocks.readCache.mockImplementation(async () => rows)
  mocks.writeCache.mockImplementation(async (_key: string, next: typeof rows) => {
    rows = next
  })
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.removeTrashCacheItem.mockResolvedValue(undefined)
})

describe('trash restore queue', () => {
  it('lists and queues restores while settling cached markers', async () => {
    expect(await listPendingTrashRestores()).toEqual([])
    await queueTrashRestore('idea', 'i1')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'restore', {})
    expect(rows).toEqual([])

    await queueTrashRestore('goal', 'g1', '2026-01-01')
    expect(mocks.enqueuePending).toHaveBeenLastCalledWith('goal', 'g1', 'restore', {
      expectedUpdatedAt: '2026-01-01',
    })
  })

  it('settles matching rows and leaves unrelated entries', async () => {
    rows = [
      { kind: 'idea', trashId: 'i1' },
      { kind: 'goal', trashId: 'g1' },
    ]
    await settleTrashRestore('idea', 'missing')
    expect(rows).toHaveLength(2)
    await settleTrashRestore('idea', 'i1')
    expect(rows).toEqual([{ kind: 'goal', trashId: 'g1' }])
  })

  it('flushes queued restores, re-enqueues missing entries, and emits change events', async () => {
    rows = [
      { kind: 'idea', trashId: 'i1' },
      { kind: 'goal', trashId: 'g1' },
      { kind: 'event', trashId: 'e1' },
    ]
    mocks.getPending
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ action: 'restore' })
      .mockResolvedValueOnce({ action: 'delete' })
    const listener = vi.fn()
    window.addEventListener('kylrix:trash-changed', listener)
    await expect(flushPendingTrashRestores()).resolves.toBe(3)
    window.removeEventListener('kylrix:trash-changed', listener)

    expect(mocks.enqueuePending).toHaveBeenCalledTimes(2)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'restore')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'e1', 'restore')
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('idea', 'i1')
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g1')
    expect(listener).toHaveBeenCalledTimes(3)
    expect(rows).toEqual([])
  })

  it('flushes queued restores without a window object', async () => {
    rows = [{ kind: 'idea', trashId: 'i1' }]
    mocks.getPending.mockResolvedValueOnce({ action: 'restore' })
    vi.stubGlobal('window', undefined)
    try {
      await expect(flushPendingTrashRestores()).resolves.toBe(1)
    } finally {
      vi.unstubAllGlobals()
    }
    expect(rows).toEqual([])
  })

  it('returns zero for an empty queue and leaves failures queued', async () => {
    await expect(flushPendingTrashRestores()).resolves.toBe(0)
    rows = [{ kind: 'idea', trashId: 'fail' }]
    mocks.getPending.mockRejectedValueOnce(new Error('offline'))
    await expect(flushPendingTrashRestores()).resolves.toBe(0)
    expect(rows).toEqual([{ kind: 'idea', trashId: 'fail' }])
    expect(mocks.removeTrashCacheItem).not.toHaveBeenCalled()
  })
})
