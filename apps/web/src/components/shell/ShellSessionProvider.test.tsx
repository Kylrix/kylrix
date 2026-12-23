// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getShellState: vi.fn(),
  refreshShell: vi.fn(),
  seedShell: vi.fn(),
  subscribeShell: vi.fn(),
  updateCachedProfileAvatar: vi.fn(),
  readCacheEntry: vi.fn(),
  writeCache: vi.fn(),
  rememberKnownAccount: vi.fn(),
}))

vi.mock('../../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
  refreshShell: mocks.refreshShell,
  seedShell: mocks.seedShell,
  subscribeShell: mocks.subscribeShell,
}))

vi.mock('../../lib/local-first/profile-cache', () => ({
  updateCachedProfileAvatar: mocks.updateCachedProfileAvatar,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheEntry: mocks.readCacheEntry,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/multi-account', () => ({
  rememberKnownAccount: mocks.rememberKnownAccount,
}))

import { ShellSessionProvider, useShellSession } from './ShellSessionProvider'

const makeState = (overrides: Record<string, unknown> = {}) => ({
  user: {
    id: 'u1',
    email: 'ada@example.com',
    name: 'Ada',
    username: 'ada',
    image: 'https://img/ada.png',
  },
  workspaces: [{ id: 'w1', name: 'Work' }],
  notifications: [{ id: 'n1' }],
  ...overrides,
})

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.refreshShell.mockResolvedValue(undefined)
  mocks.subscribeShell.mockImplementation(() => () => undefined)
  mocks.updateCachedProfileAvatar.mockResolvedValue(undefined)
  mocks.readCacheEntry.mockResolvedValue(null)
  mocks.writeCache.mockResolvedValue(undefined)
})

describe('ShellSessionProvider', () => {
  it('seeds initial shell state, provides context, and remembers the signed-in account', async () => {
    mocks.getShellState.mockReturnValue(null)
    const initial = makeState()

    render(
      <ShellSessionProvider initial={initial as never}>
        <Probe />
      </ShellSessionProvider>,
    )

    expect(mocks.seedShell).toHaveBeenCalledWith(initial)
    expect(screen.getByTestId('probe')).toHaveTextContent('Ada|1|1')
    expect(mocks.rememberKnownAccount).toHaveBeenCalledWith({
      id: 'u1',
      email: 'ada@example.com',
      name: 'Ada',
      image: 'https://img/ada.png',
    })
    await act(flush)
    expect(mocks.refreshShell).toHaveBeenCalledWith({ throttleMs: 5_000 })
  })

  it('does not reseed when shell state exists and skips account updates when signed out', async () => {
    const existing = makeState({ user: null })
    mocks.getShellState.mockReturnValue(existing)

    const { rerender } = render(
      <ShellSessionProvider initial={existing as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    expect(mocks.seedShell).not.toHaveBeenCalled()
    expect(screen.getByTestId('probe')).toHaveTextContent('null|1|1')
    expect(mocks.rememberKnownAccount).not.toHaveBeenCalled()
    expect(mocks.updateCachedProfileAvatar).not.toHaveBeenCalled()
    await act(flush)
    rerender(
      <ShellSessionProvider initial={existing as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    expect(mocks.refreshShell).toHaveBeenCalled()
  })

  it('wires online, auth, and visibility refresh listeners and cleans them up', async () => {
    const state = makeState()
    mocks.getShellState.mockReturnValue(state)
    const { unmount } = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    mocks.refreshShell.mockClear()

    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('kylrix:auth:login'))
    window.dispatchEvent(new Event('kylrix:auth:logout'))
    expect(mocks.refreshShell).toHaveBeenCalledTimes(3)
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })

    mocks.refreshShell.mockClear()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(mocks.refreshShell).not.toHaveBeenCalled()

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(mocks.refreshShell).toHaveBeenCalledWith({ throttleMs: 15_000 })

    mocks.refreshShell.mockClear()
    unmount()
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('kylrix:auth:login'))
    window.dispatchEvent(new Event('kylrix:auth:logout'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(mocks.refreshShell).not.toHaveBeenCalled()
  })

  it('updates the cached search user avatar when it changed', async () => {
    const state = makeState()
    mocks.getShellState.mockReturnValue(state)
    mocks.readCacheEntry.mockResolvedValue({
      items: [
        { id: 'u2', image: 'other' },
        { id: 'u1', image: 'old' },
      ],
    })
    render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    expect(mocks.updateCachedProfileAvatar).toHaveBeenCalledWith('u1', 'https://img/ada.png', {
      username: 'ada',
    })
    expect(mocks.writeCache).toHaveBeenCalledWith('search_users', [
      { id: 'u2', image: 'other' },
      { id: 'u1', image: 'https://img/ada.png' },
    ])
  })

  it('skips cache writes when rows are empty, unchanged, non-array, or reading fails', async () => {
    const state = makeState({ user: { ...makeState().user, image: null } })
    mocks.getShellState.mockReturnValue(state)
    mocks.readCacheEntry.mockResolvedValueOnce(null)
    const { unmount } = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    expect(mocks.writeCache).not.toHaveBeenCalled()
    unmount()

    mocks.readCacheEntry.mockResolvedValueOnce({ items: [] })
    const second = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    expect(mocks.writeCache).not.toHaveBeenCalled()
    second.unmount()

    mocks.readCacheEntry.mockResolvedValueOnce({
      items: [{ id: 'u1', image: null }],
    })
    const third = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    expect(mocks.writeCache).not.toHaveBeenCalled()
    third.unmount()

    mocks.readCacheEntry.mockRejectedValueOnce(new Error('cache broken'))
    const fourth = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    expect(mocks.writeCache).not.toHaveBeenCalled()
    fourth.unmount()
  })

  it('stops updating the cache after unmount or avatar sync failure', async () => {
    const state = makeState()
    mocks.getShellState.mockReturnValue(state)
    let resolveRead!: (value: unknown) => void
    mocks.readCacheEntry.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRead = resolve
      }),
    )
    const first = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    first.unmount()
    await act(async () => {
      resolveRead({
        items: [{ id: 'u1', image: 'old' }],
      })
      await Promise.resolve()
    })
    expect(mocks.writeCache).not.toHaveBeenCalled()

    mocks.updateCachedProfileAvatar.mockRejectedValueOnce(new Error('avatar failed'))
    mocks.readCacheEntry.mockResolvedValueOnce({ items: [{ id: 'u2', image: 'other' }] })
    const second = render(
      <ShellSessionProvider initial={state as never}>
        <Probe />
      </ShellSessionProvider>,
    )
    await act(flush)
    expect(mocks.writeCache).not.toHaveBeenCalled()
    second.unmount()
  })
})

describe('useShellSession', () => {
  it('returns shell store state outside a provider and an empty state when absent', () => {
    const state = makeState()
    mocks.getShellState.mockReturnValue(state)
    render(<Probe />)
    expect(screen.getByTestId('probe')).toHaveTextContent('Ada|1|1')

    mocks.getShellState.mockReturnValue(null)
    render(<Probe />)
    const probes = screen.getAllByTestId('probe')
    expect(probes[1]).toHaveTextContent('null|0|0')
  })
})

function Probe() {
  const state = useShellSession()
  return (
    <div data-testid="probe">
      {`${state.user?.name ?? 'null'}|${state.workspaces.length}|${state.notifications.length}`}
    </div>
  )
}

