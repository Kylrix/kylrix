// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { user: null, workspaces: [], notifications: [] } as {
    user: unknown
    workspaces: unknown[]
    notifications: unknown[]
  },
  session: {
    user: null as null | { id: string; locked?: boolean },
    workspaces: [] as unknown[],
    notifications: [] as unknown[],
  },
  useWorkspace: vi.fn(),
  useVaultSession: vi.fn(),
  hydrateOfflineMemory: vi.fn(),
  readCache: vi.fn(),
  readCacheSync: vi.fn(),
  getShellState: vi.fn(),
  refreshShell: vi.fn(),
  seedShell: vi.fn(),
  syncPreferencesFromServer: vi.fn(),
  getCurrentSession: vi.fn(),
  listNotifications: vi.fn(),
  listWorkspaces: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
}))

vi.mock('../components/shell/AppShell', () => ({
  AppShell: ({ user, notifications }: { user: unknown; notifications: unknown[] }) => (
    <div data-testid="app-shell" data-user={JSON.stringify(user)} data-notifications={notifications.length} />
  ),
}))

vi.mock('../components/auth/LockedAccountScreen', () => ({
  LockedAccountScreen: ({ user }: { user: { id: string } }) => (
    <div data-testid="locked-account">{user.id}</div>
  ),
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  ShellSessionProvider: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useShellSession: () => mocks.session,
}))

vi.mock('../components/workspace/WorkspaceProvider', () => ({
  WorkspaceProvider: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useWorkspace: () => mocks.useWorkspace(),
}))

vi.mock('../components/vault/VaultSession', () => ({
  useVaultSession: () => mocks.useVaultSession(),
}))

vi.mock('../lib/offline/store', () => ({
  hydrateOfflineMemory: mocks.hydrateOfflineMemory,
  readCache: mocks.readCache,
  readCacheSync: mocks.readCacheSync,
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
  refreshShell: mocks.refreshShell,
  seedShell: mocks.seedShell,
}))

vi.mock('../server/notifications', () => ({
  listNotifications: mocks.listNotifications,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/workspaces', () => ({
  listWorkspaces: mocks.listWorkspaces,
}))

vi.mock('../lib/preference-sync', () => ({
  syncPreferencesFromServer: mocks.syncPreferencesFromServer,
}))

import { Route } from './_app'

const loader = (Route as any).loader as () => Promise<{
  user: null | { id: string; locked?: boolean }
  workspaces: unknown[]
  notifications: unknown[]
}>

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { user: null, workspaces: [], notifications: [] }
  mocks.session = { user: null, workspaces: [], notifications: [] }
  mocks.hydrateOfflineMemory.mockResolvedValue(undefined)
  mocks.readCacheSync.mockReturnValue(undefined)
  mocks.getShellState.mockReturnValue(null)
  mocks.refreshShell.mockResolvedValue(undefined)
  mocks.syncPreferencesFromServer.mockResolvedValue(undefined)
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.listNotifications.mockResolvedValue([])
  mocks.listWorkspaces.mockResolvedValue([])
  mocks.useWorkspace.mockReturnValue({ workspaces: [] })
  mocks.useVaultSession.mockReturnValue({
    mek: null,
    ensureVaultReadyForUse: vi.fn().mockResolvedValue(undefined),
    ensureIdentityKey: vi.fn().mockResolvedValue(undefined),
    ensureWorkspaceKey: vi.fn().mockResolvedValue(undefined),
  })
})

describe('app layout route loader', () => {
  it('hydrates shell state from caches in the browser', async () => {
    const notifications = [{ id: 'n1' }]
    mocks.getShellState
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({
        user: { id: 'u1', locked: false },
        workspaces: [],
        notifications: [],
      })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'shell'
        ? {
            items: [{ user: { id: 'u1' }, workspaces: [{ id: 'w1' }] }],
            savedAt: '2024-01-01T00:00:00.000Z',
          }
        : { items: notifications },
    )

    await expect(loader()).resolves.toEqual({
      user: { id: 'u1', locked: false },
      workspaces: [],
      notifications: [],
    })
    expect(mocks.seedShell).toHaveBeenCalledWith(
      { user: { id: 'u1' }, workspaces: [{ id: 'w1' }], notifications },
      Date.parse('2024-01-01T00:00:00.000Z'),
    )
    expect(mocks.syncPreferencesFromServer).toHaveBeenCalledWith('u1')
    expect(mocks.refreshShell).toHaveBeenCalledWith({ throttleMs: 15_000 })
  })

  it('handles missing cache data, invalid timestamps, locked sessions, and empty snapshots', async () => {
    mocks.hydrateOfflineMemory.mockRejectedValueOnce(new Error('idb'))
    mocks.getShellState
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ user: { id: 'u-locked', locked: true }, workspaces: [], notifications: [] })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'shell'
        ? {
            items: [{ workspaces: 'bad', user: null }],
            savedAt: 'invalid-date',
          }
        : { items: 'bad' },
    )

    await expect(loader()).resolves.toEqual({
      user: { id: 'u-locked', locked: true },
      workspaces: [],
      notifications: [],
    })
    expect(mocks.seedShell).toHaveBeenCalledWith(
      { user: null, workspaces: [], notifications: [] },
      undefined,
    )
    expect(mocks.syncPreferencesFromServer).not.toHaveBeenCalled()

    mocks.getShellState.mockReset()
    mocks.getShellState.mockReturnValue({ user: null, workspaces: [], notifications: [] })
    mocks.readCacheSync.mockClear()
    await expect(loader()).resolves.toEqual({
      user: null,
      workspaces: [],
      notifications: [],
    })
    expect(mocks.readCacheSync).not.toHaveBeenCalled()
    expect(mocks.seedShell).toHaveBeenCalledTimes(1)

    mocks.getShellState.mockReset()
    mocks.getShellState.mockReturnValue(null)
    mocks.readCacheSync.mockReturnValue(undefined)
    await expect(loader()).resolves.toEqual({
      user: null,
      workspaces: [],
      notifications: [],
    })
    expect(mocks.seedShell).toHaveBeenCalledTimes(1)

    mocks.getShellState.mockReset()
    mocks.getShellState
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ user: { id: 'u2', locked: false }, workspaces: [], notifications: [] })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'shell'
        ? { items: [{ user: { id: 'u2' }, workspaces: [] }] }
        : undefined,
    )
    await loader()
    expect(mocks.seedShell).toHaveBeenLastCalledWith(
      { user: { id: 'u2' }, workspaces: [], notifications: [] },
      undefined,
    )

    mocks.getShellState.mockReset()
    mocks.getShellState
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ user: { id: 'u3', locked: false }, workspaces: [], notifications: [] })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'shell'
        ? { items: [{ user: { id: 'u3' }, workspaces: 'bad' }], savedAt: '2024-01-01T00:00:00.000Z' }
        : { items: [] },
    )
    await loader()
    expect(mocks.seedShell).toHaveBeenLastCalledWith(
      { user: { id: 'u3' }, workspaces: [], notifications: [] },
      Date.parse('2024-01-01T00:00:00.000Z'),
    )

    mocks.getShellState.mockReset()
    mocks.getShellState
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ user: { id: 'u4' }, workspaces: [], notifications: [] })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'shell' ? { items: [{ user: { id: 'u4' }, workspaces: [] }] } : { items: [] },
    )
    await loader()
    expect(mocks.seedShell).toHaveBeenLastCalledWith(
      { user: { id: 'u4' }, workspaces: [], notifications: [] },
      undefined,
    )
  })

  it('loads shell state on the server and falls back to caches', async () => {
    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.listWorkspaces.mockResolvedValueOnce([{ id: 'w1' }])
      mocks.listNotifications.mockResolvedValueOnce([{ id: 'n1' }])
      await expect(loader()).resolves.toEqual({
        user: { id: 'u1' },
        workspaces: [{ id: 'w1' }],
        notifications: [{ id: 'n1' }],
      })

      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'locked', locked: true })
      await expect(loader()).resolves.toEqual({
        user: { id: 'locked', locked: true },
        workspaces: [],
        notifications: [],
      })

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listWorkspaces.mockResolvedValueOnce('not-array')
      mocks.listNotifications.mockResolvedValueOnce(null)
      await expect(loader()).resolves.toEqual({
        user: null,
        workspaces: [],
        notifications: [],
      })

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      mocks.readCache.mockImplementation((key: string) =>
        key === 'shell'
          ? Promise.resolve([{ user: { id: 'cached' }, workspaces: [{ id: 'w2' }] }])
          : Promise.resolve([{ id: 'n2' }]),
      )
      await expect(loader()).resolves.toEqual({
        user: { id: 'cached' },
        workspaces: [{ id: 'w2' }],
        notifications: [{ id: 'n2' }],
      })

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      mocks.readCache.mockImplementation((key: string) =>
        key === 'shell' ? Promise.resolve([{ user: null }]) : Promise.resolve(undefined),
      )
      await expect(loader()).resolves.toEqual({
        user: null,
        workspaces: [],
        notifications: [],
      })

      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      mocks.readCache.mockImplementation((key: string) =>
        key === 'shell' ? Promise.resolve(undefined) : Promise.resolve([{ id: 'n3' }]),
      )
      await expect(loader()).resolves.toEqual({
        user: null,
        workspaces: [],
        notifications: [{ id: 'n3' }],
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('app layout component', () => {
  it('renders locked accounts and workspace shell content', () => {
    const Component = (Route as any).component as () => ReactNode
    mocks.session = {
      user: { id: 'u-locked', locked: true },
      workspaces: [],
      notifications: [],
    }
    const locked = render(<Component />)
    expect(screen.getByTestId('locked-account')).toHaveTextContent('u-locked')
    expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument()
    locked.unmount()

    mocks.session = {
      user: { id: 'u1' },
      workspaces: [{ id: 'w1' }],
      notifications: [{ id: 'n1' }, { id: 'n2' }],
    }
    render(<Component />)
    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-notifications', '2')
  })

  it('bootstraps vault and workspace keys when a MEK is available', async () => {
    const ensureVaultReadyForUse = vi.fn().mockResolvedValue(undefined)
    const ensureIdentityKey = vi.fn().mockRejectedValue(new Error('identity'))
    const ensureWorkspaceKey = vi.fn().mockRejectedValue(new Error('workspace'))
    mocks.session = {
      user: { id: 'u1' },
      workspaces: [],
      notifications: [],
    }
    mocks.useWorkspace.mockReturnValue({
      workspaces: [
        { id: 'w-skip', keychainScope: false },
        { id: 'w-run', keychainScope: true },
        { id: 'w-default' },
      ],
    })
    mocks.useVaultSession.mockReturnValue({
      mek: 'mek-1',
      ensureVaultReadyForUse,
      ensureIdentityKey,
      ensureWorkspaceKey,
    })
    const Component = (Route as any).component as () => ReactNode
    const { rerender } = render(<Component />)

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(ensureVaultReadyForUse).toHaveBeenCalledTimes(1)
    expect(ensureIdentityKey).toHaveBeenCalledTimes(1)
    expect(ensureWorkspaceKey).toHaveBeenCalledTimes(2)
    expect(ensureWorkspaceKey).toHaveBeenCalledWith('w-run')
    expect(ensureWorkspaceKey).toHaveBeenCalledWith('w-default')

    mocks.useVaultSession.mockReturnValue({
      mek: null,
      ensureVaultReadyForUse,
      ensureIdentityKey,
      ensureWorkspaceKey,
    })
    await act(async () => {
      rerender(<Component />)
      await Promise.resolve()
    })
    expect(ensureVaultReadyForUse).toHaveBeenCalledTimes(1)
    expect(ensureIdentityKey).toHaveBeenCalledTimes(1)
    expect(ensureWorkspaceKey).toHaveBeenCalledTimes(2)
  })
})
