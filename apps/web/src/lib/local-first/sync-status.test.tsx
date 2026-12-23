// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'

const mocks = vi.hoisted(() => ({
  listPending: vi.fn(),
  pendingKey: vi.fn((kind: string, id: string) => `${kind}:${id}`),
  subscribeLocalChanges: vi.fn(),
  changeListener: null as null | ((change: { store: string }) => void),
  unsubscribeChanges: vi.fn(),
}))

vi.mock('./queue', () => ({
  listPending: mocks.listPending,
  pendingKey: mocks.pendingKey,
}))

vi.mock('../offline/store', () => ({
  subscribeLocalChanges: mocks.subscribeLocalChanges,
}))

async function loadModule() {
  vi.resetModules()
  return import('./sync-status')
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.changeListener = null
  mocks.listPending.mockResolvedValue([])
  mocks.subscribeLocalChanges.mockImplementation((listener: (change: { store: string }) => void) => {
    mocks.changeListener = listener
    return mocks.unsubscribeChanges
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sync status', () => {
  it('tracks pending keys across refresh, queued, and synced events', async () => {
    mocks.listPending.mockResolvedValueOnce([{ key: 'idea:1' }])
    const { useSyncPending } = await loadModule()
    const { result, unmount } = renderHook(() => [
      useSyncPending('idea', '1'),
      useSyncPending('idea', '2'),
      useSyncPending(null, '1'),
      useSyncPending('idea', null),
    ])
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current).toEqual([true, false, false, false])

    act(() => {
      window.dispatchEvent(new CustomEvent('kylrix-local-queued', { detail: null }))
      window.dispatchEvent(new CustomEvent('kylrix-local-queued', { detail: { entry: {} } }))
      window.dispatchEvent(
        new CustomEvent('kylrix-local-queued', { detail: { entry: { key: 'idea:1' } } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-queued', { detail: { entry: { key: 'idea:2' } } }),
      )
    })
    expect(result.current).toEqual([true, true, false, false])

    act(() => {
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: null }))
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'missing' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: '1' } }),
      )
    })
    expect(result.current).toEqual([false, true, false, false])
    unmount()
  })

  it('refreshes from store changes, compares key sets, and handles refresh failures', async () => {
    vi.useFakeTimers()
    mocks.listPending
      .mockResolvedValueOnce([
        { key: 'idea:1' },
        { key: 'idea:2' },
      ])
      .mockResolvedValueOnce([
        { key: 'idea:1' },
        { key: 'idea:2' },
      ])
      .mockResolvedValueOnce([
        { key: 'idea:1' },
        { key: 'idea:3' },
      ])
      .mockRejectedValueOnce(new Error('db unavailable'))
    const { useSyncPending } = await loadModule()
    const { result, unmount } = renderHook(() => [
      useSyncPending('idea', '1'),
      useSyncPending('idea', '2'),
      useSyncPending('idea', '3'),
    ])
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current).toEqual([true, true, false])

    act(() => {
      mocks.changeListener?.({ store: 'other' })
    })
    expect(vi.getTimerCount()).toBe(0)

    act(() => {
      mocks.changeListener?.({ store: 'pending' })
      mocks.changeListener?.({ store: 'pending' })
    })
    expect(vi.getTimerCount()).toBe(1)
    await act(async () => {
      vi.advanceTimersByTime(0)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current).toEqual([true, true, false])

    act(() => {
      mocks.changeListener?.({ store: 'pending' })
    })
    await act(async () => {
      vi.advanceTimersByTime(0)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current).toEqual([true, false, true])

    act(() => {
      mocks.changeListener?.({ store: 'pending' })
    })
    await act(async () => {
      vi.advanceTimersByTime(0)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current).toEqual([false, false, false])
    unmount()
  })

  it('keeps watching until the last subscriber leaves and clears pending timers', async () => {
    vi.useFakeTimers()
    const { useSyncPending } = await loadModule()
    const first = renderHook(() => useSyncPending('idea', '1'))
    await act(async () => {
      await Promise.resolve()
    })
    const second = renderHook(() => useSyncPending('idea', '2'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(mocks.subscribeLocalChanges).toHaveBeenCalledTimes(1)

    first.unmount()
    expect(mocks.unsubscribeChanges).not.toHaveBeenCalled()

    act(() => {
      mocks.changeListener?.({ store: 'pending' })
    })
    expect(vi.getTimerCount()).toBe(1)
    second.unmount()
    expect(mocks.unsubscribeChanges).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)

    // Unmounting with no scheduled timer covers the no-timer cleanup branch.
    const third = renderHook(() => useSyncPending('idea', '3'))
    await act(async () => {
      await Promise.resolve()
    })
    third.unmount()
  })

  it('uses the server snapshot during server rendering', async () => {
    const { useSyncPending } = await loadModule()
    function Probe() {
      return <span>{String(useSyncPending('idea', '1'))}</span>
    }
    expect(renderToString(<Probe />)).toContain('false')
  })

  it('ignores change notifications when window is unavailable', async () => {
    mocks.listPending.mockResolvedValue([])
    const { useSyncPending } = await loadModule()
    const { unmount } = renderHook(() => useSyncPending('idea', '1'))
    await act(async () => {
      await Promise.resolve()
    })
    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.changeListener?.({ store: 'pending' })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
    unmount()
  })
})
