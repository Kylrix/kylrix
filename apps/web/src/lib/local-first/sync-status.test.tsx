// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listPending: vi.fn(),
  subscribeLocalChanges: vi.fn(),
  changeCallback: null as null | ((change: { store: string }) => void),
  unsubscribeChanges: vi.fn(),
}))

vi.mock('./queue', () => ({
  listPending: mocks.listPending,
  pendingKey: (kind: string, id: string) => `${kind}:${id}`,
}))
vi.mock('../offline/store', () => ({
  subscribeLocalChanges: mocks.subscribeLocalChanges,
}))

type Module = typeof import('./sync-status')

async function loadModule(): Promise<Module> {
  vi.resetModules()
  return import('./sync-status')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.changeCallback = null
  mocks.subscribeLocalChanges.mockImplementation((callback: (change: { store: string }) => void) => {
    mocks.changeCallback = callback
    return mocks.unsubscribeChanges
  })
  mocks.listPending.mockResolvedValue([])
})

describe('useSyncPending', () => {
  it('tracks pending keys from list, queue events, and sync events', async () => {
    mocks.listPending.mockResolvedValue([{ key: 'idea:i1' }])
    const { useSyncPending } = await loadModule()
    const { result, unmount } = renderHook(() => useSyncPending('idea', 'i1'))

    await waitFor(() => expect(result.current).toBe(true))
    expect(mocks.subscribeLocalChanges).toHaveBeenCalledTimes(1)
    expect(mocks.listPending).toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-queued', { detail: { entry: { key: 'goal:g1' } } }),
      )
    })
    expect(result.current).toBe(true)

    const goalHook = renderHook(() => useSyncPending('goal', 'g1'))
    expect(goalHook.result.current).toBe(true)

    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-queued', { detail: { entry: { key: 'goal:g1' } } }),
      )
      window.dispatchEvent(new CustomEvent('kylrix-local-queued', { detail: null }))
      window.dispatchEvent(new CustomEvent('kylrix-local-queued'))
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'i1' } }),
      )
    })
    expect(result.current).toBe(false)

    act(() => {
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea', id: 'missing' } }),
      )
      window.dispatchEvent(
        new CustomEvent('kylrix-local-synced', { detail: { kind: 'idea' } }),
      )
      window.dispatchEvent(new CustomEvent('kylrix-local-synced', { detail: null }))
      window.dispatchEvent(new CustomEvent('kylrix-local-synced'))
    })

    goalHook.unmount()
    unmount()
    expect(mocks.unsubscribeChanges).toHaveBeenCalledTimes(1)
  })

  it('refreshes pending keys on pending-store changes and ignores unrelated stores', async () => {
    mocks.listPending
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ key: 'event:e1' }])
      .mockResolvedValueOnce([{ key: 'event:e1' }])
    const { useSyncPending } = await loadModule()
    const { result } = renderHook(() => useSyncPending('event', 'e1'))
    await waitFor(() => expect(mocks.listPending).toHaveBeenCalledTimes(1))
    expect(result.current).toBe(false)

    act(() => {
      mocks.changeCallback?.({ store: 'ideas' })
    })
    expect(mocks.listPending).toHaveBeenCalledTimes(1)

    act(() => {
      mocks.changeCallback?.({ store: 'pending' })
    })
    await waitFor(() => expect(result.current).toBe(true))
    expect(mocks.listPending).toHaveBeenCalledTimes(2)

    act(() => {
      mocks.changeCallback?.({ store: 'pending' })
    })
    await waitFor(() => expect(mocks.listPending).toHaveBeenCalledTimes(3))
    expect(result.current).toBe(true)
  })

  it('replaces same-sized pending sets, coalesces refreshes, and clears pending timers on stop', async () => {
    mocks.listPending
      .mockResolvedValueOnce([{ key: 'idea:i1' }])
      .mockResolvedValueOnce([{ key: 'goal:g1' }])
      .mockResolvedValueOnce([])
    const { useSyncPending } = await loadModule()
    const { result, unmount } = renderHook(() => useSyncPending('idea', 'i1'))
    await waitFor(() => expect(result.current).toBe(true))
    const goalHook = renderHook(() => useSyncPending('goal', 'g1'))
    expect(goalHook.result.current).toBe(false)

    act(() => {
      mocks.changeCallback?.({ store: 'pending' })
      mocks.changeCallback?.({ store: 'pending' })
    })
    await waitFor(() => expect(goalHook.result.current).toBe(true))
    expect(result.current).toBe(false)
    expect(mocks.listPending).toHaveBeenCalledTimes(2)

    act(() => {
      mocks.changeCallback?.({ store: 'pending' })
    })
    goalHook.unmount()
    unmount()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(mocks.listPending).toHaveBeenCalledTimes(2)
    expect(mocks.unsubscribeChanges).toHaveBeenCalledTimes(1)
  })

  it('skips scheduling when window is unavailable', async () => {
    const { useSyncPending } = await loadModule()
    const { unmount } = renderHook(() => useSyncPending('idea', 'i1'))
    await waitFor(() => expect(mocks.listPending).toHaveBeenCalledTimes(1))
    vi.stubGlobal('window', undefined)
    try {
      act(() => {
        mocks.changeCallback?.({ store: 'pending' })
      })
    } finally {
      vi.unstubAllGlobals()
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(mocks.listPending).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('serves a false snapshot during server rendering', async () => {
    const { useSyncPending } = await loadModule()
    const { createElement } = await import('react')
    const { renderToString } = await import('react-dom/server')
    function Probe() {
      const pending = useSyncPending('idea', 'i1')
      return createElement('span', null, pending ? 'pending' : 'idle')
    }
    expect(renderToString(createElement(Probe))).toContain('idle')
  })

  it('returns false for missing identity, handles empty event details, and tolerates list errors', async () => {
    mocks.listPending.mockRejectedValueOnce(new Error('storage unavailable'))
    const { useSyncPending } = await loadModule()
    const empty = renderHook(() => useSyncPending(null, 'id'))
    expect(empty.result.current).toBe(false)
    const noId = renderHook(() => useSyncPending('idea', null))
    expect(noId.result.current).toBe(false)
    const hook = renderHook(() => useSyncPending('idea', 'i1'))
    await waitFor(() => expect(mocks.listPending).toHaveBeenCalled())
    expect(hook.result.current).toBe(false)

    act(() => {
      window.dispatchEvent(new CustomEvent('kylrix-local-queued', { detail: { entry: {} } }))
    })
    expect(hook.result.current).toBe(false)
    empty.unmount()
    noId.unmount()
    hook.unmount()
  })
})
