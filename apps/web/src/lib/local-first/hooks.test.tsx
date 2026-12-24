// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type LocalChange = {
  store: string
  id: string
  record?: unknown
  removed?: boolean
}

const mocks = vi.hoisted(() => {
  const listeners: Array<(change: LocalChange) => void> = []
  return {
    CACHE_BY_KIND: { idea: 'ideas-cache', goal: 'goals-cache' } as Record<string, string>,
    STORE_BY_KIND: { idea: 'ideas', goal: 'goals' } as Record<string, string>,
    getLocalRow: vi.fn(),
    getLocalRowSync: vi.fn(),
    isDeletedRow: vi.fn((row: Record<string, unknown>) => Boolean(row?.deleted)),
    listLocalRows: vi.fn(),
    listLocalRowsSync: vi.fn(),
    readCacheEntry: vi.fn(),
    readCacheSync: vi.fn(),
    subscribeLocalChanges: vi.fn(),
    unsubscribe: vi.fn(),
    listeners,
  }
})

vi.mock('./registry', () => ({
  CACHE_BY_KIND: mocks.CACHE_BY_KIND,
  STORE_BY_KIND: mocks.STORE_BY_KIND,
  getLocalRow: mocks.getLocalRow,
  getLocalRowSync: mocks.getLocalRowSync,
  isDeletedRow: mocks.isDeletedRow,
  listLocalRows: mocks.listLocalRows,
  listLocalRowsSync: mocks.listLocalRowsSync,
}))
vi.mock('../offline/store', () => ({
  readCacheEntry: mocks.readCacheEntry,
  readCacheSync: mocks.readCacheSync,
  subscribeLocalChanges: mocks.subscribeLocalChanges,
}))

import { useCachedRows, useLiveObjectRow, useLocalRows } from './hooks'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(rounds = 8) {
  for (let index = 0; index < rounds; index += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function emitChange(change: LocalChange, flushAfter = true) {
  await act(async () => {
    for (const listener of [...mocks.listeners]) listener(change)
  })
  if (flushAfter) await flush()
}

function cache(items: unknown, savedAt = 's') {
  return { items, savedAt }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listeners.length = 0
  mocks.CACHE_BY_KIND.idea = 'ideas-cache'
  mocks.CACHE_BY_KIND.goal = 'goals-cache'
  mocks.STORE_BY_KIND.idea = 'ideas'
  mocks.STORE_BY_KIND.goal = 'goals'
  mocks.isDeletedRow.mockImplementation((row: Record<string, unknown>) => Boolean(row?.deleted))
  mocks.getLocalRow.mockResolvedValue(null)
  mocks.getLocalRowSync.mockReturnValue(null)
  mocks.listLocalRows.mockResolvedValue([])
  mocks.listLocalRowsSync.mockReturnValue([])
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.readCacheSync.mockReturnValue(null)
  mocks.subscribeLocalChanges.mockImplementation((listener: (change: LocalChange) => void) => {
    mocks.listeners.push(listener)
    return () => {
      const index = mocks.listeners.indexOf(listener)
      if (index !== -1) mocks.listeners.splice(index, 1)
      mocks.unsubscribe(listener)
    }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useCachedRows', () => {
  it('reads initial memory rows, handles fallbacks, and rerenders for new cache names', async () => {
    const entries = new Map<string, unknown>([
      ['primary', cache([{ id: 'p1' }])],
      ['fallback', cache([{ id: 'f1' }])],
      ['malformed', cache('not-array')],
      ['empty', cache([])],
    ])
    mocks.readCacheSync.mockImplementation((name: string) => entries.get(name) ?? null)
    mocks.readCacheEntry.mockImplementation(async (name: string) => (entries.get(name) as never) ?? null)

    const { result, rerender, unmount } = renderHook(
      ({ name, fallback }: { name: string; fallback?: string }) => useCachedRows(name, fallback),
      { initialProps: { name: 'primary', fallback: 'fallback' as string | undefined } },
    )
    expect(result.current).toEqual([{ id: 'p1' }])
    await flush()

    // Fallback is only considered when primary is missing.
    mocks.readCacheEntry.mockImplementation(async (name: string) => {
      if (name === 'empty') return null
      return (entries.get(name) as never) ?? null
    })
    mocks.readCacheSync.mockImplementation((name: string) => (name === 'empty' ? null : entries.get(name) ?? null))
    rerender({ name: 'fallback', fallback: undefined })
    await flush()
    expect(result.current).toEqual([{ id: 'f1' }])

    // Missing primary falls back to the fallback cache name.
    rerender({ name: 'missing', fallback: 'fallback' })
    await flush()
    expect(result.current).toEqual([{ id: 'f1' }])

    // Malformed cache items normalize to an empty list.
    entries.set('primary', cache('bad'))
    rerender({ name: 'primary', fallback: undefined })
    await flush()
    expect(result.current).toEqual([])

    // Missing entries with no fallback read empty.
    rerender({ name: 'absent', fallback: undefined })
    await flush()
    expect(result.current).toEqual([])
    unmount()
  })

  it('loads primary and fallback entries with errors and final catch', async () => {
    mocks.readCacheSync.mockReturnValue(null)
    let mode: 'primary' | 'emptyFallback' | 'fallbackOnly' | 'reject' | 'throwSync' = 'primary'
    mocks.readCacheEntry.mockImplementation((name: string) => {
      if (mode === 'primary') return Promise.resolve(cache([{ id: 'loaded' }]) as never)
      if (mode === 'emptyFallback') return Promise.resolve(cache([]) as never)
      if (mode === 'fallbackOnly') {
        if (name === 'fallback') return Promise.resolve(cache([{ id: 'fb' }]) as never)
        return Promise.resolve(cache([]) as never)
      }
      if (mode === 'reject') return Promise.reject(new Error('read failed'))
      if (mode === 'throwSync' && name === 'fallback') throw new Error('sync fallback failure')
      return Promise.resolve(cache([]) as never)
    })

    const { result, unmount } = renderHook(() => useCachedRows('primary', 'fallback'))
    await flush()
    expect(result.current).toEqual([{ id: 'loaded' }])

    mode = 'emptyFallback'
    await emitChange({ store: 'cache', id: 'primary' })
    expect(result.current).toEqual([])

    mode = 'fallbackOnly'
    await emitChange({ store: 'cache', id: 'primary' })
    expect(result.current).toEqual([{ id: 'fb' }])

    mode = 'reject'
    await emitChange({ store: 'cache', id: 'primary' })
    expect(result.current).toEqual([])

    mode = 'throwSync'
    await emitChange({ store: 'cache', id: 'primary' })
    expect(result.current).toEqual([])
    unmount()
  })

  it('covers all applyMemory branches and subscription filters', async () => {
    const syncEntries = new Map<string, unknown>()
    mocks.readCacheSync.mockImplementation((name: string) => syncEntries.get(name) ?? null)
    mocks.readCacheEntry.mockImplementation(async (name: string) => (syncEntries.get(name) as never) ?? null)

    // No fallback: primary nonempty, primary empty, and absent.
    const { result, unmount } = renderHook(() => useCachedRows('p'))
    await flush()
    expect(result.current).toEqual([])

    syncEntries.set('p', cache([{ id: 'one' }]))
    await emitChange({ store: 'cache', id: 'p' })
    expect(result.current).toEqual([{ id: 'one' }])

    syncEntries.set('p', cache([]))
    await emitChange({ store: 'cache', id: 'p' })
    expect(result.current).toEqual([])

    syncEntries.set('p', cache('bad'))
    await emitChange({ store: 'cache', id: 'p' })
    expect(result.current).toEqual([])

    syncEntries.delete('p')
    await emitChange({ store: 'cache', id: 'p' })
    expect(result.current).toEqual([])

    await emitChange({ store: 'cache', id: 'other' })
    await emitChange({ store: 'ideas', id: 'p' })
    await emitChange({ store: 'cache', id: 'p', removed: true })
    unmount()

    // With fallback: primary nonempty, empty fallback nonempty/missing, primary fallback.
    const hook = renderHook(() => useCachedRows('primary', 'fallback'))
    await flush()
    syncEntries.set('primary', cache([{ id: 'p1' }]))
    syncEntries.set('fallback', cache([{ id: 'f1' }]))
    await emitChange({ store: 'cache', id: 'primary' })
    expect(hook.result.current).toEqual([{ id: 'p1' }])

    syncEntries.set('primary', cache([]))
    syncEntries.set('fallback', cache([{ id: 'f1' }]))
    await emitChange({ store: 'cache', id: 'fallback' })
    expect(hook.result.current).toEqual([{ id: 'f1' }])

    syncEntries.set('primary', cache([]))
    syncEntries.delete('fallback')
    await emitChange({ store: 'cache', id: 'primary' })
    expect(hook.result.current).toEqual([])

    syncEntries.delete('primary')
    syncEntries.set('fallback', cache([{ id: 'f2' }]))
    await emitChange({ store: 'cache', id: 'primary' })
    expect(hook.result.current).toEqual([{ id: 'f2' }])

    syncEntries.delete('primary')
    syncEntries.delete('fallback')
    await emitChange({ store: 'cache', id: 'primary' })
    expect(hook.result.current).toEqual([])

    // Primary present but empty and fallback missing still applies primary.
    syncEntries.set('primary', cache([]))
    await emitChange({ store: 'cache', id: 'primary' })
    expect(hook.result.current).toEqual([])

    hook.unmount()
  })

  it('reloads with loaded fallback data and handles absent fallback entries', async () => {
    mocks.readCacheSync.mockReturnValue(null)
    mocks.readCacheEntry.mockImplementation(async (name: string) => {
      if (name === 'primary') return cache([]) as never
      return cache([{ id: 'loaded-fallback' }]) as never
    })
    const { result, unmount } = renderHook(() => useCachedRows('primary', 'fallback'))
    await flush()
    expect(result.current).toEqual([{ id: 'loaded-fallback' }])

    mocks.readCacheEntry.mockImplementation(async (name: string) => {
      if (name === 'primary') return cache([]) as never
      return null
    })
    await emitChange({ store: 'cache', id: 'primary' })
    expect(result.current).toEqual([])
    unmount()

    // Primary missing and fallback missing.
    mocks.readCacheEntry.mockResolvedValue(null)
    const second = renderHook(() => useCachedRows('primary', 'fallback'))
    await flush()
    expect(second.result.current).toEqual([])
    second.unmount()
  })
})

describe('useLocalRows', () => {
  it('initializes synchronously and updates from list reloads', async () => {
    mocks.listLocalRowsSync.mockReturnValue([{ id: 'sync-row' }])
    mocks.listLocalRows.mockResolvedValue([{ id: 'loaded-row' }])
    const { result, unmount } = renderHook(() => useLocalRows('idea'))
    expect(result.current.rows).toEqual([{ id: 'sync-row' }])
    await flush()
    expect(result.current.rows).toEqual([{ id: 'loaded-row' }])
    expect(result.current.ready).toBe(true)
    unmount()

    mocks.listLocalRowsSync.mockReturnValue(null)
    mocks.listLocalRows.mockResolvedValue('not-an-array')
    const nonArray = renderHook(() => useLocalRows('idea'))
    expect(nonArray.result.current.rows).toEqual([])
    await flush()
    expect(nonArray.result.current.rows).toEqual([])
    nonArray.unmount()

    mocks.listLocalRowsSync.mockReturnValue({})
    mocks.listLocalRows.mockRejectedValue(new Error('list failed'))
    const failed = renderHook(() => useLocalRows('idea'))
    await flush()
    expect(failed.result.current.rows).toEqual([])
    expect(failed.result.current.ready).toBe(true)
    failed.unmount()
  })

  it('applies local change events and debounces reloads', async () => {
    vi.useFakeTimers()
    const pending = deferred<unknown>()
    mocks.listLocalRowsSync.mockReturnValue([{ id: 'i1' }, { id: 'i2' }])
    mocks.listLocalRows.mockReturnValueOnce(pending.promise).mockResolvedValue([{ id: 'i3' }])

    const { result, unmount } = renderHook(() => useLocalRows('idea'))
    expect(result.current.ready).toBe(false)
    expect(result.current.rows).toEqual([{ id: 'i1' }, { id: 'i2' }])

    // A valid record inserts a new row and marks ready.
    act(() => {
      for (const listener of [...mocks.listeners]) {
        listener({ store: 'ideas', id: 'i9', record: { id: 'i9' } })
      }
    })
    expect(result.current.rows).toEqual([{ id: 'i9' }, { id: 'i1' }, { id: 'i2' }])
    expect(result.current.ready).toBe(true)

    // Updating an existing row replaces it in place; another change coalesces the timer.
    act(() => {
      for (const listener of [...mocks.listeners]) {
        listener({ store: 'ideas', id: 'i1', record: { id: 'i1', title: 'updated' } })
        listener({ store: 'ideas', id: 'i2', removed: true })
      }
    })
    expect(result.current.rows).toEqual([{ id: 'i9' }, { id: 'i1', title: 'updated' }])

    await act(async () => {
      vi.advanceTimersByTime(16)
      await Promise.resolve()
    })
    await flush()
    expect(result.current.rows).toEqual([{ id: 'i3' }])

    // Unrelated stores and malformed records are ignored for rows but still schedule reload.
    act(() => {
      for (const listener of [...mocks.listeners]) {
        listener({ store: 'goals', id: 'i1', record: { id: 'i1' } })
        listener({ store: 'ideas', id: 'i1', record: null })
        listener({ store: 'ideas', id: 'i1', record: 'bad' })
        listener({ store: 'ideas', id: 'i1', record: {} })
        listener({ store: 'ideas', id: 'missing', removed: true })
      }
    })
    expect(result.current.rows).toEqual([{ id: 'i3' }])
    await act(async () => {
      vi.advanceTimersByTime(16)
      await Promise.resolve()
    })

    // Cleanup while a timer is pending clears it; cleanup without a timer is safe.
    act(() => {
      for (const listener of [...mocks.listeners]) {
        listener({ store: 'ideas', id: 'i3', record: { id: 'i3' } })
      }
    })
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    unmount()
    expect(mocks.listeners).toHaveLength(0)

    const second = renderHook(() => useLocalRows('idea'))
    expect(second.result.current.ready).toBe(false)
    act(() => {
      vi.advanceTimersByTime(16)
    })
    second.unmount()
  })
})

describe('useLiveObjectRow', () => {
  it('reads local rows, detail caches, and main caches in priority order', async () => {
    mocks.getLocalRow.mockReturnValue(new Promise(() => {}))
    mocks.getLocalRowSync.mockReturnValue({ id: 'i1', title: 'local' })
    const local = renderHook(() => useLiveObjectRow('idea', 'i1'))
    expect(local.result.current).toEqual({ id: 'i1', title: 'local' })
    local.unmount()

    mocks.getLocalRowSync.mockReturnValue({ id: 'i1', deleted: true })
    const deleted = renderHook(() => useLiveObjectRow('idea', 'i1'))
    expect(deleted.result.current).toBeNull()
    deleted.unmount()

    mocks.getLocalRowSync.mockReturnValue(null)
    mocks.readCacheSync.mockImplementation((name: string) => {
      if (name === 'detail-cache') return cache([{ id: 'other' }, { id: 'i1', detail: true }])
      if (name === 'ideas-cache') return cache([{ id: 'i1', main: true }])
      return null
    })
    const detail = renderHook(() => useLiveObjectRow('idea', 'i1', 'detail-cache'))
    expect(detail.result.current).toEqual({ id: 'i1', detail: true })
    detail.unmount()

    mocks.getLocalRowSync.mockReturnValue(null)
    mocks.readCacheSync.mockImplementation((name: string) => {
      if (name === 'detail-cache') return cache([{ id: 'other' }])
      if (name === 'ideas-cache') return cache([{ id: 'i1', main: true }])
      return null
    })
    const main = renderHook(() => useLiveObjectRow('idea', 'i1', 'detail-cache'))
    expect(main.result.current).toEqual({ id: 'i1', main: true })
    main.unmount()

    mocks.getLocalRowSync.mockReturnValue(null)
    mocks.readCacheSync.mockImplementation((name: string) =>
      name === 'ideas-cache' ? cache('bad') : null,
    )
    const empty = renderHook(() => useLiveObjectRow('idea', 'i1'))
    expect(empty.result.current).toBeNull()
    await flush()
    empty.unmount()
  })

  it('responds to local and cache changes, including deleted records', async () => {
    mocks.getLocalRow.mockReturnValue(new Promise(() => {}))
    mocks.getLocalRowSync.mockReturnValue(null)
    mocks.readCacheSync.mockImplementation((name: string) =>
      name === 'ideas-cache' ? cache([{ id: 'i1', main: true }]) : null,
    )
    const { result, unmount } = renderHook(() => useLiveObjectRow('idea', 'i1', 'detail-cache'))
    expect(result.current).toEqual({ id: 'i1', main: true })

    await emitChange({ store: 'ideas', id: 'i1', record: { id: 'i1', title: 'pushed' } })
    expect(result.current).toEqual({ id: 'i1', title: 'pushed' })

    await emitChange({ store: 'ideas', id: 'i1', record: { id: 'i1', deleted: true } })
    expect(result.current).toBeNull()

    // Removed direct event re-reads from cache.
    await emitChange({ store: 'ideas', id: 'i1', removed: true })
    expect(result.current).toEqual({ id: 'i1', main: true })

    // Malformed direct records are ignored.
    await emitChange({ store: 'ideas', id: 'i1', record: null })
    await emitChange({ store: 'ideas', id: 'i1', record: 'bad' })
    await emitChange({ store: 'ideas', id: 'i1', record: { title: 'no id' } })
    expect(result.current).toEqual({ id: 'i1', main: true })

    // Matching store with another id falls through and is ignored.
    await emitChange({ store: 'ideas', id: 'other', record: { id: 'other' } })

    // Cache events unrelated to this object are ignored.
    await emitChange({ store: 'cache', id: 'other-cache' })
    await emitChange({ store: 'goals', id: 'i1' })

    // Cache event for the main cache reads local state first.
    mocks.getLocalRowSync.mockReturnValue({ id: 'i1', title: 'local-live' })
    await emitChange({ store: 'cache', id: 'ideas-cache' })
    expect(result.current).toEqual({ id: 'i1', title: 'local-live' })

    mocks.getLocalRowSync.mockReturnValue({ id: 'i1', deleted: true })
    await emitChange({ store: 'cache', id: 'ideas-cache' })
    expect(result.current).toBeNull()

    // Cache event for detail cache with no local row re-reads caches.
    mocks.getLocalRowSync.mockReturnValue(null)
    await emitChange({ store: 'cache', id: 'detail-cache' })
    expect(result.current).toEqual({ id: 'i1', main: true })
    unmount()
  })

  it('loads local rows asynchronously and handles stale cancellations', async () => {
    const first = deferred<unknown>()
    mocks.getLocalRow.mockReturnValueOnce(first.promise)
    mocks.getLocalRowSync.mockReturnValue(null)
    mocks.readCacheSync.mockImplementation((name: string) =>
      name === 'ideas-cache' ? cache([{ id: 'i1', cached: true }]) : null,
    )
    const { result, unmount } = renderHook(() => useLiveObjectRow('idea', 'i1'))
    expect(result.current).toEqual({ id: 'i1', cached: true })
    await act(async () => {
      first.resolve({ id: 'i1', loaded: true })
    })
    await flush()
    expect(result.current).toEqual({ id: 'i1', loaded: true })
    unmount()

    // Deleted local row resolves to null; fallback cache read handles missing cached row.
    const deleted = deferred<unknown>()
    mocks.getLocalRow.mockReturnValueOnce(deleted.promise)
    mocks.getLocalRowSync.mockReturnValue(null)
    mocks.readCacheSync.mockReturnValue(cache([{ id: 'i1', cached: true }]))
    const second = renderHook(() => useLiveObjectRow('idea', 'i1'))
    await act(async () => {
      deleted.resolve({ id: 'i1', deleted: true })
    })
    await flush()
    expect(second.result.current).toBeNull()
    second.unmount()

    // Null local row keeps cached fallback if present.
    mocks.getLocalRow.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(cache([{ id: 'i1', cached: true }]))
    const third = renderHook(() => useLiveObjectRow('idea', 'i1'))
    await flush()
    expect(third.result.current).toEqual({ id: 'i1', cached: true })
    third.unmount()

    // Null local row and no cached fallback.
    mocks.getLocalRow.mockResolvedValueOnce(null)
    mocks.readCacheSync.mockReturnValue(null)
    const fourth = renderHook(() => useLiveObjectRow('idea', 'i1'))
    await flush()
    expect(fourth.result.current).toBeNull()
    fourth.unmount()

    // Rejected local row read falls back to cache.
    mocks.getLocalRow.mockRejectedValueOnce(new Error('read failed'))
    mocks.readCacheSync.mockReturnValue(cache([{ id: 'i1', cached: true }]))
    const fifth = renderHook(() => useLiveObjectRow('idea', 'i1'))
    await flush()
    expect(fifth.result.current).toEqual({ id: 'i1', cached: true })
    fifth.unmount()

    // Unmount before the local read resolves cancels state updates.
    const cancelled = deferred<unknown>()
    mocks.getLocalRow.mockReturnValueOnce(cancelled.promise)
    const sixth = renderHook(() => useLiveObjectRow('idea', 'i1'))
    sixth.unmount()
    await act(async () => {
      cancelled.resolve({ id: 'i1', loaded: true })
    })
    await flush()
  })
})
