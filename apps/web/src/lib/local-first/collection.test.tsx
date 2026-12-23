// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Entry<T = Record<string, unknown>> = { items: T[]; savedAt?: string | null }
type LocalChange = { store: string; id?: string }

const state = vi.hoisted(() => ({
  entries: new Map<string, Entry>(),
  sync: new Map<string, Entry>(),
  writeCalls: [] as Array<{ key: string; items: unknown[] }>,
  failWrite: false,
  listeners: [] as Array<(change: LocalChange) => void>,
  unsubscribe: vi.fn(),
  entryReadCounts: new Map<string, number>(),
  entryReadHook: null as
    | null
    | ((key: string, call: number) => Entry | null | undefined),
}))

vi.mock('../offline/store', () => ({
  readCacheEntry: async (key: string) => {
    const call = (state.entryReadCounts.get(key) ?? 0) + 1
    state.entryReadCounts.set(key, call)
    const hooked = state.entryReadHook?.(key, call)
    if (hooked !== undefined) return hooked
    return state.entries.get(key) ?? null
  },
  readCacheSync: (key: string) => state.sync.get(key) ?? null,
  subscribeLocalChanges: (listener: (change: LocalChange) => void) => {
    state.listeners.push(listener)
    return () => {
      state.listeners = state.listeners.filter((item) => item !== listener)
      state.unsubscribe()
    }
  },
  writeCache: async (key: string, items: unknown[]) => {
    if (state.failWrite) throw new Error('write failed')
    const entry = { items, savedAt: new Date().toISOString() }
    state.entries.set(key, entry)
    state.sync.set(key, entry)
    state.writeCalls.push({ key, items })
  },
}))

vi.mock('./registry', () => ({
  isDeletedRow: (row: Record<string, unknown>) =>
    Boolean(row?.pendingDelete || row?.pendingKind === 'delete'),
  isPendingRow: (row: Record<string, unknown>) =>
    Boolean(
      row?.pendingAction ||
        row?.pendingDelete ||
        row?.pendingKind ||
        row?.pendingSend ||
        row?.pendingMove,
    ),
}))

import { readFreshCollection, useLocalFirstCollection } from './collection'

function putCache(
  key: string,
  items: unknown[],
  savedAt: string | null = new Date().toISOString(),
) {
  const entry = { items, savedAt }
  state.entries.set(key, entry)
  state.sync.set(key, entry)
}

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

async function emitChange(change: LocalChange) {
  await act(async () => {
    for (const listener of [...state.listeners]) listener(change)
  })
  await flush()
}

async function emitWindow(name: string, detail?: unknown) {
  await act(async () => {
    window.dispatchEvent(new CustomEvent(name, { detail }))
  })
  await flush()
}

beforeEach(() => {
  state.entries.clear()
  state.sync.clear()
  state.writeCalls = []
  state.failWrite = false
  state.listeners = []
  state.unsubscribe.mockClear()
  state.entryReadCounts.clear()
  state.entryReadHook = null
})

describe('readFreshCollection', () => {
  it('reads fresh and stale entries with fallback', async () => {
    putCache('ideas', [{ id: 'i1' }])
    await expect(readFreshCollection('ideas')).resolves.toMatchObject({
      items: [{ id: 'i1' }],
      fresh: true,
    })

    putCache('goals', [{ id: 'g1' }], new Date(Date.now() - 11 * 60_000).toISOString())
    await expect(readFreshCollection('goals')).resolves.toMatchObject({
      items: [{ id: 'g1' }],
      fresh: false,
    })

    putCache('goals', [{ id: 'fallback' }])
    await expect(readFreshCollection('missing', 'goals')).resolves.toMatchObject({
      items: [{ id: 'fallback' }],
      fresh: true,
    })

    await expect(readFreshCollection('absent', 'also-absent')).resolves.toEqual({
      items: [],
      fresh: false,
      savedAt: null,
    })
    await expect(readFreshCollection('only-missing')).resolves.toEqual({
      items: [],
      fresh: false,
      savedAt: null,
    })

    putCache('bad-date', [{ id: 'b' }], 'not-a-date')
    await expect(readFreshCollection('bad-date')).resolves.toMatchObject({ fresh: false })
    putCache('no-date', [{ id: 'n' }], null)
    await expect(readFreshCollection('no-date')).resolves.toMatchObject({ fresh: false })
  })

  it('swallows cache read errors', async () => {
    state.entryReadHook = () => {
      throw new Error('broken')
    }
    await expect(readFreshCollection('ideas', 'goals')).resolves.toEqual({
      items: [],
      fresh: false,
      savedAt: null,
    })
  })
})

describe('useLocalFirstCollection local state', () => {
  it('initializes from server rows, memory, or empty rows', async () => {
    const initial = [{ id: 'server' }]
    let view = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        initialRows: initial,
        initialFromServer: true,
      }),
    )
    expect(view.result.current.rows).toEqual(initial)
    expect(view.result.current.loaded).toBe(true)
    await flush()
    view.unmount()

    putCache('ideas', [{ id: 'memory' }])
    view = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        initialRows: [{ id: 'ignored' }],
      }),
    )
    expect(view.result.current.rows).toEqual([{ id: 'memory' }])
    expect(view.result.current.loaded).toBe(true)
    await flush()
    view.unmount()

    state.entries.clear()
    state.sync.clear()
    view = renderHook(() => useLocalFirstCollection({ cacheName: 'goals' }))
    expect(view.result.current.rows).toEqual([])
    expect(view.result.current.loaded).toBe(false)
    await flush()
    view.unmount()
  })

  it('uses fallback memory and async cache entries', async () => {
    state.entries.set('goals', { items: [{ id: 'g1' }] })
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'events', fallbackName: 'goals' }),
    )
    expect(result.current.rows).toEqual([])
    await flush()
    expect(result.current.rows).toEqual([{ id: 'g1' }])
    expect(result.current.loaded).toBe(true)
    unmount()
  })

  it('ignores empty scoped cache entries when fallback has rows', async () => {
    state.entries.set('events', { items: [], savedAt: null })
    putCache('goals', [{ id: 'g1' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'events', fallbackName: 'goals' }),
    )
    expect(result.current.rows).toEqual([{ id: 'g1' }])
    await flush()
    expect(result.current.rows).toEqual([{ id: 'g1' }])
    unmount()
  })

  it('seeds initial server rows and persists them once', async () => {
    const initial = [{ id: 'server-1' }]
    const { result, rerender, unmount } = renderHook(
      ({ rows }) =>
        useLocalFirstCollection({
          cacheName: 'ideas',
          initialRows: rows,
          initialFromServer: true,
        }),
      { initialProps: { rows: initial } },
    )
    await flush()
    expect(result.current.rows).toEqual(initial)
    expect(state.writeCalls).toEqual([{ key: 'ideas', items: initial }])

    rerender({ rows: [{ id: 'server-2' }] })
    await flush()
    expect(state.writeCalls).toHaveLength(1)
    unmount()
  })

  it('does not overwrite cached rows with empty server rows', async () => {
    putCache('ideas', [{ id: 'cached' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        initialRows: [],
        initialFromServer: true,
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'cached' }])
    expect(state.writeCalls).toHaveLength(0)
    unmount()
  })

  it('swallows initial seed persistence failures', async () => {
    state.failWrite = true
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        initialRows: [{ id: 'server' }],
        initialFromServer: true,
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'server' }])
    unmount()
  })

  it('publishes explicit row updates through setRows', async () => {
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas' }),
    )
    await flush()
    act(() => result.current.setRows([{ id: 'manual' }]))
    expect(result.current.rows).toEqual([{ id: 'manual' }])
    unmount()
  })

  it('handles cache notifications and skips unrelated changes', async () => {
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas' }),
    )
    await flush()

    putCache('ideas', [{ id: 'notified' }])
    await emitChange({ store: 'idea' })
    expect(result.current.rows).toEqual([])

    await emitChange({ store: 'cache', id: 'other' })
    expect(result.current.rows).toEqual([])

    await emitChange({ store: 'cache', id: 'ideas' })
    expect(result.current.rows).toEqual([{ id: 'notified' }])

    state.entries.set('ideas', { items: [] })
    await emitChange({ store: 'cache', id: 'ideas' })
    expect(result.current.rows).toEqual([])
    unmount()
    expect(state.unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('applies fallback notifications and ignores empty reads', async () => {
    state.entries.set('goals', { items: [{ id: 'g1' }] })
    state.entries.set('events', { items: [] })
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'events', fallbackName: 'goals' }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'g1' }])

    state.entries.delete('events')
    state.entries.set('goals', { items: [] })
    await emitChange({ store: 'cache', id: 'goals' })
    expect(result.current.rows).toEqual([{ id: 'g1' }])

    putCache('goals', [{ id: 'g2' }])
    await emitChange({ store: 'cache', id: 'goals' })
    expect(result.current.rows).toEqual([{ id: 'g2' }])
    unmount()
  })

  it('reloads when the cache name changes', async () => {
    putCache('goals', [{ id: 'g1' }])
    const { result, rerender, unmount } = renderHook(
      ({ cacheName, initialRows }: { cacheName: string; initialRows?: unknown[] }) =>
        useLocalFirstCollection({
          cacheName,
          initialRows,
          initialFromServer: Boolean(initialRows),
          initialOffline: cacheName === 'ideas',
        }),
      { initialProps: { cacheName: 'ideas' as string, initialRows: undefined as unknown[] | undefined } },
    )
    await flush()
    expect(result.current.rows).toEqual([])

    rerender({ cacheName: 'goals', initialRows: undefined })
    expect(result.current.rows).toEqual([{ id: 'g1' }])
    expect(result.current.loaded).toBe(true)
    expect(result.current.offline).toBe(false)

    rerender({ cacheName: 'forms', initialRows: [{ id: 'f1' }] })
    expect(result.current.rows).toEqual([{ id: 'f1' }])
    expect(result.current.loaded).toBe(true)
    unmount()
  })

  it('clears stale errors when switching cache names', async () => {
    putCache('goals', [{ id: 'g1' }])
    const fetchRemote = vi.fn(async () => {
      throw new Error('boom')
    })
    const { result, rerender, unmount } = renderHook(
      ({ cacheName }: { cacheName: string }) =>
        useLocalFirstCollection({ cacheName, fetchRemote, enabled: cacheName === 'ideas' }),
      { initialProps: { cacheName: 'ideas' } },
    )
    await flush()
    expect(result.current.error?.message).toBe('boom')
    expect(result.current.offline).toBe(true)

    rerender({ cacheName: 'goals' })
    expect(result.current.error).toBeNull()
    expect(result.current.offline).toBe(false)
    expect(result.current.rows).toEqual([{ id: 'g1' }])
    unmount()
  })
  it('notifies identical cached row references without resubscribing state', async () => {
    putCache('ideas', [{ id: 'same' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas' }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'same' }])
    await emitChange({ store: 'cache', id: 'ideas' })
    expect(result.current.rows).toEqual([{ id: 'same' }])
    unmount()
  })

  it('handles cache-name switches with fallback memory and empty targets', async () => {
    putCache('goals', [{ id: 'g1' }])
    const { result, rerender, unmount } = renderHook(
      ({ cacheName, fallbackName }: { cacheName: string; fallbackName?: string }) =>
        useLocalFirstCollection({ cacheName, fallbackName }),
      { initialProps: { cacheName: 'ideas' as string, fallbackName: 'goals' as string | undefined } },
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'g1' }])

    rerender({ cacheName: 'events', fallbackName: 'goals' })
    expect(result.current.rows).toEqual([{ id: 'g1' }])
    expect(result.current.loaded).toBe(true)

    rerender({ cacheName: 'forms', fallbackName: undefined })
    expect(result.current.rows).toEqual([])
    expect(result.current.loaded).toBe(false)
    unmount()
  })

  it('uses fallback cache rows while seeding server rows', async () => {
    putCache('goals', [{ id: 'fallback' }])
    state.sync.delete('ideas')
    const initialRows = [{ id: 'server' }]
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        fallbackName: 'goals',
        initialRows,
        initialFromServer: true,
      }),
    )
    await flush()
    expect(result.current.rows).toEqual(initialRows)
    unmount()
  })

  it('tolerates cache read failures during local reads and refreshes', async () => {
    const cache = 'read-error-cache'
    state.entryReadHook = (key) => {
      if (key === cache || key === 'goals') throw new Error('read failed')
      return undefined
    }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: cache, fallbackName: 'goals' }),
    )
    await flush()
    expect(result.current.rows).toEqual([])
    unmount()

    const refreshCache = 'refresh-read-error-cache'
    let refreshCall = 0
    state.entryReadCounts.clear()
    state.entryReadHook = (key) => {
      if (key !== refreshCache) return undefined
      refreshCall += 1
      if (refreshCall === 2 || refreshCall === 3 || refreshCall === 4 || refreshCall === 5) {
        throw new Error('read failed')
      }
      return undefined
    }
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const view = renderHook(() =>
      useLocalFirstCollection({ cacheName: refreshCache, fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    expect(view.result.current.loaded).toBe(true)
    view.unmount()
  })

  it('tolerates cache read failures in the failure fallback path', async () => {
    const cache = 'fallback-read-error-cache'
    let calls = 0
    state.entryReadHook = (key) => {
      if (key !== cache) return undefined
      calls += 1
      if (calls === 4) throw new Error('read failed')
      return undefined
    }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => {
          throw new Error('offline')
        },
      }),
    )
    await flush()
    expect(result.current.offline).toBe(true)
    expect(result.current.error?.message).toBe('offline')
    unmount()
  })

  it('ignores cache reads that resolve after unmount', async () => {
    const cache = 'deferred-read-cache'
    const pending = deferred<Entry | null>()
    state.entryReadHook = (key, call) => {
      if (key === cache && call === 2) return pending.promise as never
      return undefined
    }
    const { unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => [{ id: 'remote' }],
      }),
    )
    await flush()
    unmount()
    await act(async () => {
      pending.resolve({ items: [], savedAt: null })
    })
    await flush()
  })

  it('ignores later cache reads that resolve after unmount', async () => {
    const cache = 'deferred-latest-cache'
    const pending = deferred<Entry | null>()
    state.entryReadHook = (key, call) => {
      if (key === cache && call === 5) return pending.promise as never
      return undefined
    }
    const { unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => [{ id: 'remote' }],
      }),
    )
    await flush()
    unmount()
    await act(async () => {
      pending.resolve({ items: [{ id: 'late' }], savedAt: null })
    })
    await flush()
  })

  it('ignores post-fetch cache reads that resolve after unmount', async () => {
    const cache = 'deferred-existing-cache'
    const pending = deferred<Entry | null>()
    state.entryReadHook = (key, call) => {
      if (key === cache && call === 4) return pending.promise as never
      return undefined
    }
    const { unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => [{ id: 'remote' }],
      }),
    )
    await flush()
    unmount()
    await act(async () => {
      pending.resolve({ items: [], savedAt: null })
    })
    await flush()
  })
})

describe('useLocalFirstCollection remote and restored events', () => {
  it('refreshes matching remote events and reads memory rows', async () => {
    const fetchRemote = vi
      .fn<() => Promise<unknown[]>>()
      .mockResolvedValueOnce([{ id: 'remote', updatedAt: '2026-01-01' }])
      .mockResolvedValue([{ id: 'memory' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    expect(result.current.rows).toEqual([{ id: 'remote', updatedAt: '2026-01-01' }])

    putCache('ideas', [{ id: 'memory' }])
    await emitWindow('kylrix-remote-change', null)
    await emitWindow('kylrix-remote-change', { kind: 'goal' })
    expect(result.current.rows).toEqual([{ id: 'remote', updatedAt: '2026-01-01' }])
    expect(fetchRemote).toHaveBeenCalledTimes(1)

    await emitWindow('kylrix-remote-change', { kind: 'idea' })
    expect(result.current.rows).toEqual([{ id: 'memory' }])
    expect(fetchRemote).toHaveBeenCalledTimes(2)

    await emitWindow('kylrix-remote-change', { kind: 'idea', payload: { restored: true } })
    expect(fetchRemote).toHaveBeenCalledTimes(3)
    unmount()
  })

  it('refreshes remote events when no memory rows are cached', async () => {
    putCache('ideas', [{ id: 'initial' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    renderHook(() => useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }))
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    state.sync.delete('ideas')
    await emitWindow('kylrix-remote-change', { kind: 'idea' })
    expect(fetchRemote).toHaveBeenCalledTimes(2)
  })

  it('refreshes when remote or local restore events match', async () => {
    putCache('ideas', [{ id: 'fresh' }])
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(0)
    expect(result.current.rows).toEqual([{ id: 'fresh' }])

    await emitWindow('kylrix-local-restored', { kind: 'goal' })
    await emitWindow('kylrix-local-restored', {})
    expect(fetchRemote).toHaveBeenCalledTimes(0)

    await emitWindow('kylrix-local-restored', { kind: 'idea' })
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('accepts any remote kind for search caches', async () => {
    putCache('search_ideas', [{ id: 's1' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const fetchRemote = vi.fn(async () => [{ id: 's1' }])
    renderHook(() => useLocalFirstCollection({ cacheName: 'search_ideas', fetchRemote }))
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    await emitWindow('kylrix-local-restored', { kind: 'anything' })
    expect(fetchRemote).toHaveBeenCalledTimes(2)
  })

  it('does not listen on unknown caches', async () => {
    const fetchRemote = vi.fn(async () => [])
    renderHook(() => useLocalFirstCollection({ cacheName: 'unknown-cache', fetchRemote }))
    await flush()
    expect(state.listeners).toHaveLength(1)
    await emitWindow('kylrix-remote-change', { kind: 'idea' })
    await emitWindow('kylrix-local-restored', { kind: 'idea' })
    expect(fetchRemote).toHaveBeenCalledTimes(1)
  })
})

describe('useLocalFirstCollection fetching', () => {
  it('skips fetching when disabled or no fetcher is provided', async () => {
    const fetchRemote = vi.fn(async () => [])
    const view1 = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote, enabled: false }),
    )
    const view2 = renderHook(() => useLocalFirstCollection({ cacheName: 'goals' }))
    await flush()
    expect(fetchRemote).not.toHaveBeenCalled()
    view1.unmount()
    view2.unmount()
  })

  it('uses seeded fresh server rows without fetching', async () => {
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        initialRows: [{ id: 'server' }],
        initialFromServer: true,
        fetchRemote,
        hasScopedRows: (rows) => rows.length > 0,
      }),
    )
    await flush()
    expect(fetchRemote).not.toHaveBeenCalled()
    expect(result.current.rows).toEqual([{ id: 'server' }])
    expect(result.current.loaded).toBe(true)
    expect(result.current.offline).toBe(false)
    unmount()
  })

  it('fetches when seeded rows fail the scope check', async () => {
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const initialRows = [{ id: 'server' }]
    const { unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'scope-check',
        initialRows,
        initialFromServer: true,
        fetchRemote,
        hasScopedRows: () => false,
      }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('uses fresh scoped cache entries without fetching', async () => {
    putCache('ideas', [{ id: 'cached' }])
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        fetchRemote,
        hasScopedRows: () => true,
      }),
    )
    await flush()
    expect(fetchRemote).not.toHaveBeenCalled()
    expect(result.current.rows).toEqual([{ id: 'cached' }])
    expect(result.current.offline).toBe(false)
    unmount()
  })

  it('fetches when cached rows are stale or out of scope', async () => {
    putCache('ideas', [{ id: 'cached' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    expect(result.current.rows).toEqual([{ id: 'remote' }])
    unmount()

    putCache('goals', [{ id: 'cached' }])
    const scopedFetch = vi.fn(async () => [{ id: 'remote' }])
    renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'goals',
        fetchRemote: scopedFetch,
        hasScopedRows: () => false,
      }),
    )
    await flush()
    expect(scopedFetch).toHaveBeenCalledTimes(1)
  })

  it('refreshes remote events with absent or fallback memory', async () => {
    const cache = 'remote-memory-cache'
    putCache('goals', [{ id: 'fallback' }])
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: cache, fallbackName: 'goals', fetchRemote }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'remote' }]) // no kind mapping -> event ignored

    await emitWindow('kylrix-remote-change', { kind: 'idea' })
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    unmount()

    state.caches?.clear?.()
    const mapped = 'ideas'
    const fetchMapped = vi.fn(async () => [{ id: 'remote-mapped' }])
    const view = renderHook(() =>
      useLocalFirstCollection({ cacheName: mapped, fallbackName: 'goals', fetchRemote: fetchMapped }),
    )
    await flush()
    state.sync.delete(mapped)
    const fallbackEntry = { items: [{ id: 'fallback' }], savedAt: new Date().toISOString() }
    state.sync.set('goals', fallbackEntry)
    await emitWindow('kylrix-remote-change', { kind: 'idea' })
    expect(view.result.current.rows).toEqual([{ id: 'remote-mapped' }])
    expect(fetchMapped).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('removes rows deleted by the latest cache during reconciliation', async () => {
    putCache('ideas', [{ id: 'remote', title: 'R' }], new Date(Date.now() - 60 * 60_000).toISOString())
    state.entryReadHook = (key, call) => {
      if (key !== 'ideas' || call !== 5) return undefined
      return {
        items: [{ id: 'remote', pendingDelete: true }],
        savedAt: null,
      }
    }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        fetchRemote: async () => [{ id: 'remote', title: 'R', updatedAt: '2026-01-01T00:00:00.000Z' }],
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([])
    unmount()
  })

  it('revalidates after seeded rows are removed from props', async () => {
    const initialRows = [{ id: 'server' }]
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { rerender, unmount } = renderHook(
      ({ rows }: { rows?: unknown[] }) =>
        useLocalFirstCollection({
          cacheName: 'seeded-reset-cache',
          initialRows: rows as never,
          initialFromServer: true,
          fetchRemote,
        }),
      { initialProps: { rows: initialRows as unknown[] | undefined } },
    )
    await flush()
    expect(fetchRemote).not.toHaveBeenCalled()
    const stale = { items: initialRows, savedAt: new Date(Date.now() - 60 * 60_000).toISOString() }
    state.entries.set('seeded-reset-cache', stale)
    state.sync.set('seeded-reset-cache', stale)
    rerender({ rows: undefined })
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('falls back to the remote row when a malformed cached id cannot be merged', async () => {
    const cache = 'malformed-cache'
    putCache(cache, [{ id: 42, title: 'bad' }], new Date(Date.now() - 60 * 60_000).toISOString())
    state.entryReadHook = (key, call) => {
      if (key === cache && call === 5) return null
      return undefined
    }
    const remoteRow = { id: 42, title: 'remote' }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => [remoteRow],
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([remoteRow])
    unmount()
  })

  it('handles offline failures without any cached sync fallback', async () => {
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'no-cache-failure',
        fetchRemote: async () => {
          throw new Error('offline')
        },
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([])
    expect(result.current.offline).toBe(true)
    unmount()
  })

  it('preserves non-empty local rows when the server returns an empty page', async () => {
    putCache('ideas', [{ id: 'local' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const onFetched = vi.fn()
    const fetchRemote = vi.fn(async () => [])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote, onFetched }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'local' }])
    expect(onFetched).toHaveBeenCalledWith([{ id: 'local' }])
    expect(state.writeCalls.at(-1)).toEqual({ key: 'ideas', items: [{ id: 'local' }] })
    unmount()
  })

  it('merges remote rows with cached and pending local rows', async () => {
    const now = new Date().toISOString()
    putCache(
      'ideas',
      [
        { id: 'both', title: 'local', updatedAt: '2026-01-01T00:00:00.000Z' },
        { id: 'both-pending', title: 'local-pending', updatedAt: '2026-01-01T00:00:00.000Z', pendingAction: 'update' },
        { id: 'hidden-local', title: 'hidden', pendingDelete: true },
        { id: 'trashed-local', title: 'trash', isTrashed: true },
        { id: 'local-only-pending', title: 'p', pendingAction: 'update' },
        { id: 'local-only-recent', title: 'recent', updatedAt: now },
        { id: 'local-only-old', title: 'old', updatedAt: '2020-01-01T00:00:00.000Z' },
        { id: 'local-only-invalid', title: 'invalid', updatedAt: 'not-a-date' },
        { title: 'no-id' },
      ],
      new Date(Date.now() - 60 * 60_000).toISOString(),
    )
    const fetchRemote = vi.fn(async () => [
      { id: 'both', title: 'remote', updatedAt: '2026-02-01T00:00:00.000Z' },
      { id: 'both-pending', title: 'remote', updatedAt: '2026-02-01T00:00:00.000Z' },
      { id: 'hidden-local', title: 'remote' },
      { id: 'remote-trashed', title: 'x', isTrashed: true },
      { id: 'remote-deleted', title: 'x', pendingDelete: true },
      { id: 'new', title: 'new', updatedAt: '2026-01-01T00:00:00.000Z' },
      { title: 'remote-no-id' },
    ])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    expect(result.current.rows).toEqual(
      expect.arrayContaining([
        { id: 'both', title: 'remote', updatedAt: '2026-02-01T00:00:00.000Z' },
        { id: 'both-pending', title: 'local-pending', updatedAt: '2026-01-01T00:00:00.000Z', pendingAction: 'update' },
        { id: 'local-only-pending', title: 'p', pendingAction: 'update' },
        { id: 'local-only-recent', title: 'recent', updatedAt: now },
        { id: 'new', title: 'new', updatedAt: '2026-01-01T00:00:00.000Z' },
        { title: 'remote-no-id' },
      ]),
    )
    expect(result.current.rows).toHaveLength(6)
    unmount()
  })

  it('keeps rows that appeared during the fetch', async () => {
    putCache('ideas', [{ id: 'old' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const fetchRemote = vi.fn(async () => {
      state.entries.set('ideas', {
        items: [{ id: 'old' }, { id: 'during', title: 'new during fetch' }],
        savedAt: new Date().toISOString(),
      })
      return []
    })
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    expect(result.current.rows.some((row) => (row as { id?: string }).id === 'during')).toBe(true)
    unmount()
  })

  it('reconciles local rows from the latest cache entry', async () => {
    putCache(
      'ideas',
      [{ id: 'remote', title: 'R' }, { id: 'deleted-later', title: 'D' }],
      new Date(Date.now() - 60 * 60_000).toISOString(),
    )
    state.entryReadHook = (key, call) => {
      if (key !== 'ideas' || call !== 5) return undefined
      return {
        items: [
          { title: 'missing' } as never,
          { id: 'deleted-later', pendingDelete: true },
          { id: 'remote', title: 'Local newer', updatedAt: '2099-01-01T00:00:00.000Z' },
          { id: 'trashed-local', isTrashed: true },
          { id: 'appeared', title: 'Appeared', updatedAt: '2099-01-01T00:00:00.000Z' },
        ],
        savedAt: null,
      }
    }
    const fetchRemote = vi.fn(async () => [
      { id: 'remote', title: 'Remote', updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    expect(result.current.rows).toEqual([
      { id: 'remote', title: 'Local newer', updatedAt: '2099-01-01T00:00:00.000Z' },
      { id: 'appeared', title: 'Appeared', updatedAt: '2099-01-01T00:00:00.000Z' },
    ])
    unmount()
  })

  it('keeps deleted trashed cache rows visible when reconciling trash', async () => {
    putCache('trash', [{ id: 'x' }], new Date(Date.now() - 60 * 60_000).toISOString())
    state.entryReadHook = (key, call) => {
      if (key !== 'trash' || call !== 5) return undefined
      return {
        items: [
          { id: 'gone', pendingDelete: true },
          { id: 'kept', title: 'Kept', isTrashed: true },
        ],
        savedAt: null,
      }
    }
    const fetchRemote = vi.fn(async () => [
      { id: 'remote', title: 'Remote', updatedAt: '2026-01-01T00:00:00.000Z' },
    ])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'trash', fetchRemote }),
    )
    await flush()
    expect(result.current.rows).toEqual(
      expect.arrayContaining([
        { id: 'remote', title: 'Remote', updatedAt: '2026-01-01T00:00:00.000Z' },
        { id: 'kept', title: 'Kept', isTrashed: true },
      ]),
    )
    expect(result.current.rows.some((row) => (row as { id?: string }).id === 'gone')).toBe(false)
    unmount()
  })

  it('writes fetched rows through a custom writeRemote', async () => {
    const writeRemote = vi.fn(async () => undefined)
    const fetchRemote = vi.fn(async () => [{ id: 'r1' }])
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote, writeRemote }),
    )
    await flush()
    expect(writeRemote).toHaveBeenCalledWith([{ id: 'r1' }])
    expect(result.current.rows).toEqual([{ id: 'r1' }])
    unmount()
  })

  it('falls back to cached rows and marks offline when fetching fails', async () => {
    putCache('ideas', [{ id: 'fallback' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        fetchRemote: async () => {
          throw new Error('offline')
        },
      }),
    )
    await flush()
    expect(result.current.offline).toBe(true)
    expect(result.current.error?.message).toBe('offline')
    expect(result.current.loaded).toBe(true)
    expect(result.current.rows).toEqual([{ id: 'fallback' }])
    unmount()
  })

  it('uses sync cache fallbacks and wraps non-error failures', async () => {
    const cache = 'sync-fallback-cache'
    putCache(cache, [{ id: 'sync-fallback' }], new Date(Date.now() - 60 * 60_000).toISOString())
    state.entryReadHook = (key, call) => {
      if (key === cache && call >= 4) return null
      return undefined
    }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => {
          throw 'string failure'
        },
      }),
    )
    await flush()
    expect(result.current.error?.message).toBe('Could not refresh')
    expect(result.current.rows).toEqual([{ id: 'sync-fallback' }])
    unmount()
  })

  it('applies fallback rows when a failed refresh finds them before local state', async () => {
    const cache = 'late-fallback-cache'
    state.entryReadHook = (key, call) => {
      if (key !== cache) return undefined
      if (call === 1 || call === 2 || call === 3) return null
      if (call === 4) return { items: [{ id: 'late-fallback' }], savedAt: null }
      return undefined
    }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: cache,
        fetchRemote: async () => {
          throw new Error('offline')
        },
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'late-fallback' }])
    expect(result.current.offline).toBe(true)
    unmount()
  })

  it('uses fallback cache rows when primary cache is empty', async () => {
    putCache('goals', [{ id: 'goal-fallback' }])
    state.entries.set('ideas', { items: [], savedAt: new Date(Date.now() - 60 * 60_000).toISOString() })
    state.sync.delete('ideas')
    state.entryReadHook = (key, call) => {
      if (key === 'ideas' && call === 4) return null
      return undefined
    }
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'ideas',
        fallbackName: 'goals',
        fetchRemote: async () => {
          throw new Error('offline')
        },
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'goal-fallback' }])
    unmount()
  })

  it('uses fallback sync cache rows when a failed refresh has no primary entry', async () => {
    state.sync.set('goals', { items: [{ id: 'goal-sync' }], savedAt: new Date().toISOString() })
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'sync-fallback-path',
        fallbackName: 'goals',
        fetchRemote: async () => {
          throw new Error('offline')
        },
      }),
    )
    await flush()
    expect(result.current.rows).toEqual([{ id: 'goal-sync' }])
    expect(result.current.offline).toBe(true)
    unmount()
  })

  it('backs off after a recent failure and resets on online', async () => {
    const cache = 'backoff-cache'
    putCache(cache, [{ id: 'cached' }], new Date(Date.now() - 60 * 60_000).toISOString())
    let calls = 0
    const fetchRemote = vi.fn(async () => {
      calls += 1
      if (calls === 1) throw new Error('offline')
      return [{ id: 'remote' }]
    })
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: cache, fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    expect(result.current.offline).toBe(true)

    act(() => result.current.refresh(false))
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    expect(result.current.rows).toEqual([{ id: 'cached' }])
    expect(result.current.offline).toBe(true)

    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(2)
    expect(result.current.rows).toEqual([{ id: 'remote' }])
    expect(result.current.offline).toBe(false)
    unmount()
  })

  it('refreshes on visible visibility changes only', async () => {
    const cache = 'visibility-cache'
    putCache(cache, [{ id: 'cached' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    let visible = 'hidden'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visible,
    })
    const { unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: cache, fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)

    putCache(cache, [{ id: 'cached' }], new Date(Date.now() - 60 * 60_000).toISOString())
    visible = 'visible'
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(2)

    unmount()
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(2)
  })

  it('refetches when the revalidate key changes', async () => {
    putCache('ideas', [{ id: 'cached' }])
    const fetchRemote = vi.fn(async () => [{ id: 'remote' }])
    const { rerender, unmount } = renderHook(
      ({ revalidateKey }: { revalidateKey: string }) =>
        useLocalFirstCollection({ cacheName: 'ideas', fetchRemote, revalidateKey }),
      { initialProps: { revalidateKey: 'a' } },
    )
    await flush()
    expect(fetchRemote).not.toHaveBeenCalled()
    rerender({ revalidateKey: 'b' })
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('ignores stale fetch results after unmount and concurrent refreshes', async () => {
    const cache = 'concurrent-cache'
    putCache(cache, [{ id: 'cached' }], new Date(Date.now() - 60 * 60_000).toISOString())
    const first = deferred<unknown[]>()
    const second = deferred<unknown[]>()
    const fetchRemote = vi
      .fn<() => Promise<unknown[]>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const { result, unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: cache, fetchRemote }),
    )
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(1)

    act(() => result.current.refresh(true))
    await flush()
    expect(fetchRemote).toHaveBeenCalledTimes(2)

    await act(async () => {
      first.resolve([{ id: 'first' }])
      await Promise.resolve()
    })
    await flush()
    expect(result.current.rows).toEqual([{ id: 'cached' }])

    await act(async () => {
      second.resolve([{ id: 'second' }])
    })
    await flush()
    expect(result.current.rows).toEqual([{ id: 'second' }])

    const pending = deferred<unknown[]>()
    const third = vi.fn(() => pending.promise)
    const next = renderHook(() =>
      useLocalFirstCollection({
        cacheName: 'goals',
        fetchRemote: third,
      }),
    )
    await flush()
    next.unmount()
    await act(async () => {
      pending.resolve([{ id: 'after-unmount' }])
    })
    await flush()
  })

  it('ignores failures that arrive after unmount', async () => {
    const pending = deferred<unknown[]>()
    const fetchRemote = vi.fn(() => pending.promise)
    const { unmount } = renderHook(() =>
      useLocalFirstCollection({ cacheName: 'ideas', fetchRemote }),
    )
    await flush()
    unmount()
    await act(async () => {
      pending.reject(new Error('late'))
    })
    await flush()
  })
})
