// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  searchUsers: vi.fn(),
  readCacheSync: vi.fn(),
  subscribeLocalChanges: vi.fn(),
  changeCallback: null as null | (() => void),
  unsubscribe: vi.fn(),
}))

vi.mock('../../server/user-search', () => ({
  searchUsers: mocks.searchUsers,
}))
vi.mock('../offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  subscribeLocalChanges: mocks.subscribeLocalChanges,
}))

import { useLiveUserSearch } from './user-search'

function setCache(items: unknown[] | unknown) {
  mocks.readCacheSync.mockReturnValue({ name: 'search_users', items, savedAt: '2026-01-01' })
}

const cachedRows = [
  { id: 'u1', name: 'Alice Smith', username: '@Alice', image: 'a.png', updatedAt: '2026-01-01', isSelf: false },
  { id: 'u2', name: 'Bob Alice', username: 'bob', image: null, updatedAt: null, isSelf: true },
  { id: 'u3', name: '', username: 'alicefan', email: 'hidden@example.test' },
  { id: 'u4', name: 'Alicia', username: 'alicia' },
  { id: 'bad-null' },
  null,
  'nope',
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.changeCallback = null
  mocks.readCacheSync.mockReturnValue(null)
  mocks.subscribeLocalChanges.mockImplementation((callback: () => void) => {
    mocks.changeCallback = callback
    return mocks.unsubscribe
  })
  mocks.searchUsers.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useLiveUserSearch', () => {
  it('returns cached ranked matches with normalized query and limit', async () => {
    vi.useFakeTimers()
    setCache(cachedRows)
    mocks.searchUsers.mockReturnValue(new Promise(() => undefined))
    const { result } = renderHook(() => useLiveUserSearch('  @@alice ', { limit: 2 }))

    expect(result.current.query).toBe('alice')
    expect(result.current.minLength).toBe(2)
    expect(result.current.results.map((row) => row.id)).toEqual(['u1', 'u3'])
    expect(result.current.results[0]).toEqual({
      id: 'u1',
      name: 'Alice Smith',
      username: 'Alice',
      image: 'a.png',
      updatedAt: '2026-01-01',
      isSelf: false,
    })
    expect(result.current.results[1]).toEqual({
      id: 'u3',
      name: '@alicefan',
      username: 'alicefan',
      image: null,
      updatedAt: '',
      isSelf: false,
    })
    expect(result.current.loading).toBe(true)

    act(() => {
      vi.advanceTimersByTime(179)
    })
    expect(mocks.searchUsers).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(mocks.searchUsers).toHaveBeenCalledWith({ data: { query: '@@alice', limit: 2 } })
  })

  it('debounces remote results and handles errors and stale responses', async () => {
    vi.useFakeTimers()
    let resolveFirst!: (value: unknown[]) => void
    let rejectSecond!: (reason: unknown) => void
    mocks.searchUsers
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectSecond = reject
          }),
      )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const { result, rerender } = renderHook(({ query }) => useLiveUserSearch(query), {
      initialProps: { query: 'al' },
    })
    expect(result.current.loading).toBe(true)

    act(() => {
      vi.advanceTimersByTime(180)
    })
    expect(mocks.searchUsers).toHaveBeenCalledWith({ data: { query: 'al', limit: 8 } })

    rerender({ query: 'ali' })
    act(() => {
      vi.advanceTimersByTime(180)
    })
    expect(mocks.searchUsers).toHaveBeenCalledTimes(2)

    await act(async () => {
      resolveFirst([
        { id: 'remote-old', name: 'Old', username: 'old', image: null, updatedAt: '', isSelf: false },
      ])
      await Promise.resolve()
    })
    expect(result.current.results).toEqual([])
    expect(result.current.loading).toBe(true)

    await act(async () => {
      rejectSecond(new Error('network down'))
      await Promise.resolve()
    })
    expect(console.error).toHaveBeenCalledWith('Live account search failed', expect.any(Error))
    expect(result.current.results).toEqual([])
    expect(result.current.error).toBe('Live account search is unavailable right now.')
    expect(result.current.loading).toBe(false)
  })

  it('uses remote results for the current needle and falls back to cache otherwise', async () => {
    vi.useFakeTimers()
    setCache(cachedRows)
    mocks.searchUsers.mockResolvedValue([
      { id: 'remote', name: 'Remote User', username: 'remote', image: null, updatedAt: '', isSelf: false },
    ])
    const { result, rerender } = renderHook(({ query }) => useLiveUserSearch(query), {
      initialProps: { query: 'ali' },
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(180)
    })
    expect(mocks.searchUsers).toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
    expect(result.current.results.map((row) => row.id)).toEqual(['remote'])
    expect(result.current.error).toBeNull()

    rerender({ query: 'alic' })
    expect(result.current.results.map((row) => row.id)).toEqual(['u1', 'u4', 'u3', 'u2'])
    expect(result.current.loading).toBe(true)
  })

  it('normalizes malformed remote search payloads', async () => {
    vi.useFakeTimers()
    mocks.searchUsers.mockResolvedValueOnce(undefined)
    const { result } = renderHook(() => useLiveUserSearch('ali'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180)
    })
    expect(result.current.results).toEqual([])
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('resubscribes cached results on local changes and disables short or hidden searches', async () => {
    vi.useFakeTimers()
    setCache([{ id: 'u1', name: 'One', username: 'one' }])
    const { result, unmount } = renderHook(() => useLiveUserSearch('one'))
    expect(result.current.results.map((row) => row.id)).toEqual(['u1'])
    expect(mocks.subscribeLocalChanges).toHaveBeenCalledTimes(1)

    setCache([
      { id: 'u1', name: 'One', username: 'one' },
      { id: 'u2', name: 'One Two', username: 'one2' },
    ])
    act(() => {
      mocks.changeCallback?.()
    })
    expect(result.current.results.map((row) => row.id)).toEqual(['u1', 'u2'])
    unmount()
    expect(mocks.unsubscribe).toHaveBeenCalled()

    const short = renderHook(() => useLiveUserSearch('a', { minLength: 3 }))
    expect(short.result.current).toMatchObject({
      results: [],
      loading: false,
      error: null,
      query: 'a',
      minLength: 3,
    })
    expect(mocks.searchUsers).not.toHaveBeenCalled()

    const disabled = renderHook(() => useLiveUserSearch('alice', { enabled: false }))
    expect(disabled.result.current).toMatchObject({
      results: [],
      loading: false,
      error: null,
      query: 'alice',
    })
    expect(mocks.searchUsers).not.toHaveBeenCalled()

    const clamped = renderHook(() => useLiveUserSearch('alice', { limit: 99, minLength: 0 }))
    expect(clamped.result.current.minLength).toBe(1)
    act(() => {
      vi.advanceTimersByTime(180)
    })
    expect(mocks.searchUsers).toHaveBeenCalledWith({ data: { query: 'alice', limit: 20 } })
  })

  it('scores substring usernames, missing names and deterministic sort ties', () => {
    vi.useFakeTimers()
    setCache([
      { id: 'u10', name: 'Same', username: 'xalice' },
      { id: 'uB', name: 'Tie', username: 'xalice' },
      { id: 'uA', name: 'Tie', username: 'xalice' },
      { id: 'uD', username: 'xalice' },
      { id: 'uC', username: 'xalice' },
      { id: 'u12', username: 'alice' },
    ])
    const { result } = renderHook(() => useLiveUserSearch('alice', { limit: 20 }))
    expect(result.current.results.map((row) => row.id)).toEqual([
      'u12',
      'uC',
      'uD',
      'u10',
      'uA',
      'uB',
    ])
    expect(result.current.results[0]).toMatchObject({ name: '@alice', username: 'alice' })
    expect(result.current.results.find((row) => row.id === 'u10')).toMatchObject({
      name: 'Same',
      username: 'xalice',
    })
  })

  it('ignores stale rejected searches', async () => {
    vi.useFakeTimers()
    let rejectFirst!: (error: unknown) => void
    let resolveSecond!: (value: unknown[]) => void
    mocks.searchUsers
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          }),
      )
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result, rerender } = renderHook(({ query }) => useLiveUserSearch(query), {
      initialProps: { query: 'al' },
    })
    act(() => {
      vi.advanceTimersByTime(180)
    })
    rerender({ query: 'ali' })
    act(() => {
      vi.advanceTimersByTime(180)
    })
    await act(async () => {
      rejectFirst(new Error('stale'))
      await Promise.resolve()
    })
    expect(errorSpy).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(true)
    await act(async () => {
      resolveSecond([])
      await Promise.resolve()
    })
    expect(result.current.loading).toBe(false)
    errorSpy.mockRestore()
  })

  it('ignores malformed cache shapes', async () => {
    vi.useFakeTimers()
    setCache('not-an-array')
    const { result } = renderHook(() => useLiveUserSearch('ali'))
    expect(result.current.results).toEqual([])
    setCache([{ id: '', name: 'Empty id' }, { id: 'u1', name: 'Valid', username: 42 }])
    const valid = renderHook(() => useLiveUserSearch('valid'))
    expect(valid.result.current.results).toEqual([
      {
        id: 'u1',
        name: 'Valid',
        username: null,
        image: null,
        updatedAt: '',
        isSelf: false,
      },
    ])
  })
})
