// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readCache: vi.fn(),
  writeCache: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))

vi.mock('./store', () => ({
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))
vi.mock('../../server/notifications', () => ({
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
}))

import {
  applyPendingReads,
  clearAllNotificationReads,
  flushPendingNotificationReads,
  getPendingNotificationReads,
  queueAllNotificationsRead,
  queueNotificationRead,
  settleNotificationRead,
} from './notification-reads'

let cacheRows: unknown[] = []

beforeEach(() => {
  vi.clearAllMocks()
  cacheRows = []
  mocks.readCache.mockImplementation(async () => cacheRows)
  mocks.writeCache.mockImplementation(async (_key: string, rows: unknown[]) => {
    cacheRows = rows
  })
  mocks.markNotificationRead.mockResolvedValue(undefined)
  mocks.markAllNotificationsRead.mockResolvedValue(undefined)
})

describe('pending notification reads', () => {
  it('reads the default state and applies pending reads', async () => {
    expect(await getPendingNotificationReads()).toEqual({ ids: [], all: false })

    const items = [
      { id: 'a', isRead: false, title: 'A' },
      { id: 'b', isRead: true, title: 'B' },
    ]
    expect(applyPendingReads(items, { ids: [], all: false })).toBe(items)
    const all = applyPendingReads(items, { ids: [], all: true })
    expect(all.map((item) => item.isRead)).toEqual([true, true])
    expect(all[1]).toBe(items[1])
    const ids = applyPendingReads(items, { ids: ['a', 'b'], all: false })
    expect(ids[0]).not.toBe(items[0])
    expect(ids[0].isRead).toBe(true)
    expect(ids[1]).toBe(items[1])
  })

  it('queues individual reads with deduplication and respects all-read state', async () => {
    await queueNotificationRead('n1')
    await queueNotificationRead('n1')
    await queueNotificationRead('n2')
    expect(cacheRows).toEqual([{ ids: ['n1', 'n2'], all: false }])

    await queueAllNotificationsRead()
    await queueNotificationRead('n3')
    expect(cacheRows).toEqual([{ ids: [], all: true }])
  })

  it('settles individual reads and clears state', async () => {
    await settleNotificationRead('missing')
    expect(cacheRows).toEqual([])
    await queueNotificationRead('n1')
    await queueNotificationRead('n2')
    await settleNotificationRead('n1')
    expect(cacheRows).toEqual([{ ids: ['n2'], all: false }])

    await queueAllNotificationsRead()
    await settleNotificationRead('n2')
    expect(cacheRows).toEqual([{ ids: [], all: true }])

    await clearAllNotificationReads()
    expect(cacheRows).toEqual([{ ids: [], all: false }])
  })

  it('flushes all-read notifications and keeps them queued on failure', async () => {
    await flushPendingNotificationReads()
    expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled()

    await queueAllNotificationsRead()
    mocks.markAllNotificationsRead.mockRejectedValueOnce(new Error('offline'))
    await flushPendingNotificationReads()
    expect(cacheRows).toEqual([{ ids: [], all: true }])

    await flushPendingNotificationReads()
    expect(mocks.markAllNotificationsRead).toHaveBeenCalledTimes(2)
    expect(cacheRows).toEqual([{ ids: [], all: false }])
  })

  it('flushes individual reads and keeps failures queued', async () => {
    await queueNotificationRead('ok')
    await queueNotificationRead('fail')
    await queueNotificationRead('ok-2')
    mocks.markNotificationRead.mockImplementation(async ({ data }: { data: { id: string } }) => {
      if (data.id === 'fail') throw new Error('offline')
    })
    await flushPendingNotificationReads()
    expect(mocks.markNotificationRead).toHaveBeenCalledWith({ data: { id: 'ok' } })
    expect(mocks.markNotificationRead).toHaveBeenCalledWith({ data: { id: 'fail' } })
    expect(cacheRows).toEqual([{ ids: ['fail'], all: false }])

    mocks.markNotificationRead.mockClear()
    mocks.markNotificationRead.mockResolvedValue(undefined)
    await flushPendingNotificationReads()
    expect(cacheRows).toEqual([{ ids: [], all: false }])

    mocks.markNotificationRead.mockRejectedValueOnce(new Error('still offline'))
    await queueNotificationRead('only')
    mocks.markNotificationRead.mockReset()
    mocks.markNotificationRead.mockRejectedValueOnce(new Error('still offline'))
    await flushPendingNotificationReads()
    expect(cacheRows).toEqual([{ ids: ['only'], all: false }])
  })
})
