// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: (result?: unknown) => void }) => ReactNode
  },
  api: { close: vi.fn() },
  onClose: vi.fn(),
  getDiscordStatus: vi.fn(),
  disconnectDiscordConnection: vi.fn(),
  statusCacheKey: vi.fn(() => 'discord-status'),
  readCacheSync: vi.fn(),
  writeCache: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    onClick,
    className,
    children,
  }: {
    to: string
    onClick?: () => void
    className?: string
    children: ReactNode
  }) => (
    <a href={to} onClick={onClick} className={className}>
      {children}
    </a>
  ),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../../server/discord-status', () => ({
  getDiscordStatus: mocks.getDiscordStatus,
  disconnectDiscordConnection: mocks.disconnectDiscordConnection,
}))

vi.mock('../../lib/local-first/connection-cache', () => ({
  discordStatusCacheKey: mocks.statusCacheKey,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

import { DiscordManageSidebar } from './DiscordManageSidebar'

type Connection = {
  id: string
  discordName: string | null
  activeWorkspaceId: string | null
  activeWorkspaceName: string | null
  createdAt: string | null
  updatedAt: string | null
  source: 'discord' | 'legacy'
}

type Status = {
  signedIn: boolean
  configured: boolean
  applicationId: string | null
  connected: boolean
  discordName: string | null
  activeWorkspaceName: string | null
  connectedAt: string | null
  connectionCount: number
  connections: Connection[]
}

const connection = (overrides: Partial<Connection> = {}): Connection => ({
  id: 'c-1',
  discordName: 'Alice',
  activeWorkspaceId: 'ws-1',
  activeWorkspaceName: 'Work',
  createdAt: '2026-01-01T11:59:30.000Z',
  updatedAt: null,
  source: 'discord',
  ...overrides,
})

const status = (overrides: Partial<Status> = {}): Status => ({
  signedIn: true,
  configured: true,
  applicationId: 'app 1&x',
  connected: false,
  discordName: null,
  activeWorkspaceName: null,
  connectedAt: null,
  connectionCount: 0,
  connections: [],
  ...overrides,
})

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderPanel = (onStatusChange?: (status: Status) => void) => {
  const outer = render(
    <DiscordManageSidebar open onClose={mocks.onClose} onStatusChange={onStatusChange} />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(mocks.api)}</>)
  return {
    panel,
    outer,
    content,
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'))
  mocks.panelConfig = null
  mocks.readCacheSync.mockReset()
  mocks.readCacheSync.mockReturnValue(null)
  mocks.writeCache.mockReset()
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.getDiscordStatus.mockReset()
  mocks.getDiscordStatus.mockResolvedValue(status())
  mocks.disconnectDiscordConnection.mockReset()
  mocks.disconnectDiscordConnection.mockResolvedValue({ ok: true })
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  mocks.writeText.mockReset()
  mocks.writeText.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('DiscordManageSidebar', () => {
  it('loads from cache or network, shows states, subscribes status changes, and closes', async () => {
    const boot = createDeferred<Status>()
    mocks.getDiscordStatus.mockReturnValueOnce(boot.promise)
    const onStatusChange = vi.fn()
    const view = renderPanel(onStatusChange)

    expect(mocks.panelConfig).toMatchObject({
      key: 'discord-manage',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 60,
      onClose: mocks.onClose,
    })
    expect(screen.getByText('Manage Discord')).toBeInTheDocument()
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.getByText('Loading Discord…')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Refresh Discord connections' }),
    ).not.toBeInTheDocument()

    const signedOut = status({ signedIn: false, configured: false, applicationId: null })
    await act(async () => {
      boot.resolve(signedOut)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getAllByText('Manage Discord')).toHaveLength(2)
    expect(screen.getByText('Sign in to connect and manage Discord.')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Refresh Discord connections' }),
    ).toBeInTheDocument()
    expect(onStatusChange).toHaveBeenCalledWith(signedOut)
    expect(mocks.writeCache).toHaveBeenCalledWith('discord-status', [signedOut])

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    view.unmount()

    mocks.readCacheSync.mockReturnValue({ items: [status({ configured: false })] })
    mocks.getDiscordStatus.mockResolvedValueOnce(status({ configured: false }))
    const notConfigured = renderPanel()
    expect(screen.getByText('Discord is not enabled here')).toBeInTheDocument()
    expect(screen.getByText('Manage connections & clients')).toBeInTheDocument()
    expect(screen.queryByText('No Discord clients connected')).not.toBeInTheDocument()
    await flush()
    notConfigured.unmount()

    const emptyCached = status({ applicationId: null })
    mocks.readCacheSync.mockReturnValue({ items: [emptyCached] })
    mocks.getDiscordStatus.mockResolvedValueOnce(emptyCached)
    const empty = renderPanel()
    expect(screen.getByText('No Discord clients connected')).toBeInTheDocument()
    expect(screen.getByText('Connect Discord')).toBeInTheDocument()
    expect(
      screen.getByText('The Discord application ID is not configured on this deployment yet.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Add to Discord/ })).not.toBeInTheDocument()
    expect(screen.getAllByText('/pair').length).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getByRole('link', { name: 'Open pairing screen' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    await flush()
    empty.unmount()
  })

  it('renders connection variants, install link, and copy interactions', async () => {
    const connections = [
      connection(),
      connection({
        id: 'c-2',
        discordName: null,
        activeWorkspaceId: null,
        activeWorkspaceName: null,
        createdAt: null,
        updatedAt: '2026-01-01T11:00:00.000Z',
        source: 'legacy',
      }),
      connection({
        id: 'c-3',
        discordName: null,
        activeWorkspaceId: null,
        activeWorkspaceName: null,
        createdAt: null,
        updatedAt: null,
        source: 'discord',
      }),
      connection({
        id: 'c-4',
        discordName: '   ',
        activeWorkspaceId: null,
        activeWorkspaceName: null,
        createdAt: null,
        updatedAt: null,
        source: 'discord',
      }),
    ]
    const cached = status({ connections, connectionCount: connections.length })
    mocks.readCacheSync.mockReturnValue({ items: [cached] })
    mocks.getDiscordStatus.mockResolvedValueOnce(cached)
    const view = renderPanel()

    expect(screen.getByText('4 connected clients')).toBeInTheDocument()
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Work')).toBeInTheDocument()
    expect(screen.getByText('Connected just now')).toBeInTheDocument()
    expect(screen.getByText('ID c-1')).toBeInTheDocument()
    expect(screen.getByText('Legacy Discord link')).toBeInTheDocument()
    expect(screen.getByText('Legacy account link')).toBeInTheDocument()
    expect(screen.getByText('Legacy')).toBeInTheDocument()
    expect(screen.getByText('Discord client')).toBeInTheDocument()
    expect(screen.getAllByText('D').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Add another Discord client')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Add to Discord/ })).toHaveAttribute(
      'href',
      'https://discord.com/oauth2/authorize?client_id=app%201%26x&scope=bot+applications.commands&permissions=277025778752&integration_type=0',
    )

    fireEvent.click(screen.getByRole('button', { name: /\/pair/ }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('/pair')
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(1)
    expect(view.content.container.querySelectorAll('.lucide-copy')).toHaveLength(5)

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    fireEvent.click(screen.getByRole('button', { name: /\/ideas/ }))
    await flush()
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(1)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(1)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(0)
    expect(view.content.container.querySelectorAll('.lucide-copy')).toHaveLength(6)

    mocks.writeText.mockRejectedValueOnce('denied')
    fireEvent.click(screen.getByRole('button', { name: /\/goal/ }))
    await flush()
    expect(screen.getAllByText('/goal').length).toBeGreaterThanOrEqual(1)
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(0)
    view.unmount()
  })

  it('handles singular, loading failures, cached boot failures, and unmount cancellation', async () => {
    const single = status({ connections: [connection()], connectionCount: 1 })
    mocks.readCacheSync.mockReturnValue({ items: [single] })
    mocks.getDiscordStatus.mockRejectedValueOnce(new Error('boot fail'))
    const cached = renderPanel()
    expect(screen.getByText('1 connected client')).toBeInTheDocument()
    await flush()
    expect(screen.getByText('1 connected client')).toBeInTheDocument()
    expect(
      screen.queryByText('Could not load Discord connections. Try again.'),
    ).not.toBeInTheDocument()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    cached.unmount()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.getDiscordStatus.mockRejectedValueOnce(new Error('load fail'))
    const failed = renderPanel()
    await flush()
    expect(
      screen.getByText('Could not load Discord connections. Try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Loading Discord…')).not.toBeInTheDocument()
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    failed.unmount()

    const cancellingResolve = createDeferred<Status>()
    mocks.getDiscordStatus.mockReturnValueOnce(cancellingResolve.promise)
    const cancelled = renderPanel()
    cancelled.unmount()
    await act(async () => {
      cancellingResolve.resolve(status())
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.writeCache).not.toHaveBeenCalled()

    const cancellingReject = createDeferred<Status>()
    mocks.getDiscordStatus.mockReturnValueOnce(cancellingReject.promise)
    const cancelledError = renderPanel()
    cancelledError.unmount()
    await act(async () => {
      cancellingReject.reject(new Error('late error'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('refreshes manually, clears errors on success, and tolerates cache write failures', async () => {
    const initial = status({ connections: [connection({ discordName: 'Initial' })], connectionCount: 1 })
    const pendingRefresh = createDeferred<Status>()
    mocks.getDiscordStatus
      .mockResolvedValueOnce(initial)
      .mockReturnValueOnce(pendingRefresh.promise)
      .mockResolvedValueOnce(
        status({ connections: [connection({ id: 'c-2', discordName: 'Updated' })], connectionCount: 1 }),
      )
    mocks.writeCache.mockRejectedValueOnce(new Error('cache offline'))
    const view = renderPanel()
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Initial')).toBeInTheDocument()

    const refresh = screen.getByRole('button', { name: 'Refresh Discord connections' })
    fireEvent.click(refresh)
    expect(refresh).toBeDisabled()
    expect(view.content.container.querySelector('.lucide-refresh-cw')).toHaveClass('animate-spin')
    await act(async () => {
      pendingRefresh.reject(new Error('refresh failed'))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(
      screen.getByText('Could not refresh Discord connections. Try again.'),
    ).toBeInTheDocument()
    expect(refresh).toBeEnabled()

    fireEvent.click(refresh)
    await flush()
    expect(
      screen.queryByText('Could not refresh Discord connections. Try again.'),
    ).not.toBeInTheDocument()
    expect(screen.getByText('Updated')).toBeInTheDocument()
    expect(refresh).toBeEnabled()
    view.unmount()
  })

  it('disconnects clients, updates status, handles failures, and ignores post-refresh errors', async () => {
    const c1 = connection({ id: 'c-1', discordName: 'Alice' })
    const c2 = connection({
      id: 'c-2',
      discordName: null,
      activeWorkspaceId: null,
      activeWorkspaceName: null,
      createdAt: null,
      updatedAt: '2026-01-01T10:00:00.000Z',
      source: 'legacy',
    })
    const initial = status({ connections: [c1, c2], connectionCount: 2 })
    const pendingDisconnect = createDeferred<{ ok: true }>()
    mocks.getDiscordStatus
      .mockResolvedValueOnce(initial)
      .mockRejectedValueOnce(new Error('background refresh failed'))
    mocks.disconnectDiscordConnection.mockReturnValueOnce(pendingDisconnect.promise)
    const onStatusChange = vi.fn()
    const view = renderPanel(onStatusChange)
    await flush()

    const firstButton = screen.getAllByRole('button', { name: 'Disconnect client' })[0]!
    fireEvent.click(firstButton)
    expect(screen.getByRole('button', { name: /Disconnecting/ })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Disconnect client' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Refresh Discord connections' }),
    ).toBeDisabled()
    expect(view.content.container.querySelectorAll('.lucide-loader-2').length).toBeGreaterThan(0)

    await act(async () => {
      pendingDisconnect.resolve({ ok: true })
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    await flush()
    expect(mocks.disconnectDiscordConnection).toHaveBeenCalledWith({
      data: { id: 'c-1' },
    })
    expect(onStatusChange).toHaveBeenCalledWith(
      expect.objectContaining({
        connections: [c2],
        connectionCount: 1,
        connected: true,
        discordName: null,
        activeWorkspaceName: null,
        connectedAt: c2.updatedAt,
      }),
    )
    expect(
      screen.queryByText('Could not refresh Discord connections. Try again.'),
    ).not.toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect client' }))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    await flush()
    expect(screen.queryByText('Legacy Discord link')).not.toBeInTheDocument()
    expect(onStatusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        connections: [],
        connectionCount: 0,
        connected: false,
        discordName: null,
        activeWorkspaceName: null,
        connectedAt: null,
      }),
    )
    expect(mocks.disconnectDiscordConnection).toHaveBeenLastCalledWith({
      data: { id: 'c-2' },
    })
    expect(screen.getByText('No Discord clients connected')).toBeInTheDocument()
    view.unmount()

    const failingStatus = status({
      connections: [connection({ id: 'c-3' })],
      connectionCount: 1,
    })
    mocks.readCacheSync.mockReturnValue({ items: [failingStatus] })
    mocks.getDiscordStatus.mockResolvedValueOnce(failingStatus)
    mocks.disconnectDiscordConnection.mockResolvedValueOnce({
      ok: false,
      error: 'Connection not found',
    })
    const failing = renderPanel()
    await flush()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect client' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Connection not found')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect client' })).toBeEnabled()
    failing.unmount()

    mocks.readCacheSync.mockReturnValue({ items: [failingStatus] })
    mocks.getDiscordStatus.mockResolvedValueOnce(failingStatus)
    mocks.disconnectDiscordConnection.mockRejectedValueOnce(new Error('network'))
    const rejected = renderPanel()
    await flush()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect client' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(
      screen.getByText('Could not disconnect this Discord client. Try again.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect client' })).toBeEnabled()
    rejected.unmount()
  })

  it('renders empty cached lists and omits the status callback safely', async () => {
    mocks.readCacheSync.mockReturnValue({ items: [] })
    const view = renderPanel()
    expect(screen.getByText('Loading Discord…')).toBeInTheDocument()
    await flush()
    expect(screen.getByText('No Discord clients connected')).toBeInTheDocument()
    view.unmount()
  })
})
