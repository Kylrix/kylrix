// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    events: [] as Array<Record<string, unknown>>,
    offline: false,
    fromServer: true,
  },
  search: {} as { new?: boolean },
  shellUser: { id: 'u1' } as { id: string } | null,
  activeWorkspace: null as Record<string, unknown> | null,
  storedWorkspaceId: 'personal' as string | null,
  collectionRows: [] as Array<Record<string, unknown>>,
  mergedRows: [] as Array<Record<string, unknown>>,
  localRows: [] as Array<Record<string, unknown>>,
  cachedRows: [] as Array<Record<string, unknown>>,
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  listEvents: vi.fn(),
  useLocalFirstCollection: vi.fn(),
  useCachedRows: vi.fn(),
  useLocalRows: vi.fn(),
  useShellSession: vi.fn(),
  getStoredActiveWorkspaceId: vi.fn(),
  workspaceScopeId: vi.fn((workspace: Record<string, unknown>) => `scope:${String(workspace.id)}`),
  itemMatchesWorkspaceScope: vi.fn(),
  openLogin: vi.fn(),
  openShare: vi.fn(),
  navigate: vi.fn(),
  openDetail: vi.fn(),
  openCollaboratorKeys: vi.fn(),
  confirmDelete: vi.fn(),
  openMenu: vi.fn(),
  getMoveItems: vi.fn(),
  generateEventPattern: vi.fn((seed: string) => `pattern:${seed}`),
  formatRelativeTime: vi.fn((value: string) => (value ? `rel:${value}` : null)),
  formatTimeLabel: vi.fn((value: string) => `time:${value}`),
  buildPendingEventDelete: vi.fn((event: Record<string, unknown>) => ({
    ...event,
    pendingAction: 'delete',
  })),
  buildPendingEventUpdate: vi.fn(
    (event: Record<string, unknown>, patch: Record<string, unknown>, local?: boolean) => ({
      ...event,
      ...patch,
      pendingLocal: local,
    }),
  ),
  deleteLocalEvent: vi.fn(),
  saveLocalEvent: vi.fn(),
  enqueuePending: vi.fn(),
  cancelPending: vi.fn(),
  nudgeSync: vi.fn(),
  mergeLocalRows: vi.fn(),
  composer: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
  }),
  useRouter: () => ({ navigate: mocks.navigate }),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/shell/EntitySwitchHeader', () => ({
  EntitySwitchHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))

vi.mock('../components/shell/PageHeader', () => ({
  EmptyState: ({
    title,
    description,
    action,
  }: {
    title: string
    description: string
    action?: ReactNode
  }) => (
    <div data-testid="empty-state">
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  ),
}))

vi.mock('../components/events/EventComposer', () => ({
  EventComposer: (props: {
    open: boolean
    onClose: () => void
    workspaceId: string | null
  }) => {
    mocks.composer(props)
    return (
      <div
        data-testid="event-composer"
        data-open={String(props.open)}
        data-workspace={String(props.workspaceId)}
      >
        <button type="button" onClick={props.onClose}>
          Close composer
        </button>
      </div>
    )
  },
}))

vi.mock('../components/sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({
    openDetail: mocks.openDetail,
    openCollaboratorKeys: mocks.openCollaboratorKeys,
    confirmDelete: mocks.confirmDelete,
  }),
}))

vi.mock('../components/context-menu/ContextMenuProvider', () => ({
  useContextMenu: () => ({ openMenu: mocks.openMenu }),
}))

vi.mock('../components/context-menu/WorkspaceMoveMenu', () => ({
  useWorkspaceMove: () => mocks.getMoveItems,
}))

vi.mock('../components/context-menu/ContextMenuTarget', () => ({
  ContextMenuTarget: ({
    children,
    onMenu,
    onClick,
    onKeyDown,
    role,
    tabIndex,
    ...rest
  }: {
    children: ReactNode
    onMenu: () => void
    onClick: () => void
    onKeyDown: (event: React.KeyboardEvent) => void
    role: string
    tabIndex: number
    [key: string]: unknown
  }) => (
    <div
      {...rest}
      role={role}
      tabIndex={tabIndex}
      data-testid="event-card"
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu()
      }}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  ),
}))

vi.mock('../components/share/ShareStatusButton', () => ({
  ShareStatusButton: ({
    label,
    onClick,
  }: {
    label: string
    onClick: () => void
  }) => (
    <button type="button" onClick={onClick}>
      {label}
    </button>
  ),
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../components/common/SyncStatusDot', () => ({
  SyncStatusDot: () => <span data-testid="sync-dot" />,
}))

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../components/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({ active: mocks.activeWorkspace }),
  getStoredActiveWorkspaceId: () => {
    mocks.getStoredActiveWorkspaceId()
    return mocks.storedWorkspaceId
  },
  itemMatchesWorkspaceScope: mocks.itemMatchesWorkspaceScope,
  workspaceScopeId: mocks.workspaceScopeId,
}))

vi.mock('../lib/event-pattern', () => ({
  generateEventPattern: mocks.generateEventPattern,
}))

vi.mock('../lib/format', () => ({
  formatRelativeTime: mocks.formatRelativeTime,
  formatTimeLabel: mocks.formatTimeLabel,
}))

vi.mock('../lib/offline/event-store', () => ({
  buildPendingEventDelete: mocks.buildPendingEventDelete,
  buildPendingEventUpdate: mocks.buildPendingEventUpdate,
  deleteLocalEvent: mocks.deleteLocalEvent,
  saveLocalEvent: mocks.saveLocalEvent,
}))

vi.mock('../server/events', () => ({
  listEvents: mocks.listEvents,
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/hooks', () => ({
  useCachedRows: mocks.useCachedRows,
  useLocalRows: mocks.useLocalRows,
}))

vi.mock('../lib/local-first/collection', () => ({
  useLocalFirstCollection: mocks.useLocalFirstCollection,
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: () => ({ user: mocks.shellUser }),
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../lib/local-first/merge', () => ({
  mergeLocalRows: mocks.mergeLocalRows,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './_app.events.index'

const eventRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'e1',
  creatorId: 'u1',
  workspaceId: 'w1',
  title: 'Launch',
  description: 'Description',
  location: 'Room 1',
  startTime: '2025-06-15T10:00:00.000Z',
  endTime: '2025-06-15T11:00:00.000Z',
  isAllDay: false,
  isPublic: true,
  updatedAt: '2025-06-14T00:00:00.000Z',
  ...overrides,
})

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const cardFor = (id: string) =>
  document.querySelector(`[data-search-hit="event:${id}"]`) as HTMLElement

const openMenuFor = (id: string) => {
  fireEvent.contextMenu(cardFor(id))
  return mocks.openMenu.mock.calls.at(-1)?.[0] as {
    title: string
    items: Array<{ label: string; onClick: () => void | Promise<void> }>
  }
}

const menuItem = (
  menu: { items: Array<{ label: string; onClick: () => void | Promise<void> }> },
  label: string,
) => {
  const item = menu.items.find((entry) => entry.label === label)
  if (!item) throw new Error(`Missing menu item ${label}`)
  return item
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.loaderData = { signedIn: true, events: [], offline: false, fromServer: true }
  mocks.search = {}
  mocks.shellUser = { id: 'u1' }
  mocks.activeWorkspace = null
  mocks.storedWorkspaceId = 'personal'
  mocks.collectionRows = []
  mocks.mergedRows = []
  mocks.localRows = []
  mocks.cachedRows = []
  mocks.getShellState.mockReturnValue(null)
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.listEvents.mockResolvedValue([eventRow({ id: 'remote' })])
  mocks.itemMatchesWorkspaceScope.mockImplementation(
    (_active: unknown, _stored: unknown, workspaceId?: string | null) => workspaceId !== 'excluded',
  )
  mocks.useLocalFirstCollection.mockImplementation(() => ({ rows: mocks.collectionRows }))
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.getMoveItems.mockReturnValue([])
  mocks.mergeLocalRows.mockImplementation(() => mocks.mergedRows)
  mocks.deleteLocalEvent.mockResolvedValue(undefined)
  mocks.saveLocalEvent.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('events index loader and search', () => {
  it('builds head and validates search values', () => {
    expect(Route.head()).toEqual({ kind: 'head', key: 'events' })
    const validate = Route.validateSearch as (search: Record<string, unknown>) => {
      new?: boolean
    }
    expect(validate({ new: true })).toEqual({ new: true })
    expect(validate({ new: '1' })).toEqual({ new: true })
    expect(validate({ new: 'true' })).toEqual({ new: true })
    expect(validate({ new: '0' })).toEqual({ new: undefined })
    expect(validate({})).toEqual({ new: undefined })
  })

  it('loads shell state in browser and session/events on server', async () => {
    mocks.getShellState.mockReturnValueOnce(null)
    await expect(Route.loader()).resolves.toEqual({
      signedIn: false,
      events: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u1' } })
    await expect(Route.loader()).resolves.toEqual({
      signedIn: true,
      events: [],
      offline: false,
      fromServer: false,
    })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.listEvents.mockResolvedValueOnce([eventRow({ id: 'remote' })])
      await expect(Route.loader()).resolves.toEqual({
        signedIn: true,
        events: [eventRow({ id: 'remote' })],
        offline: false,
        fromServer: true,
      })
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listEvents.mockResolvedValueOnce([])
      await expect(Route.loader()).resolves.toMatchObject({ signedIn: false })
      mocks.listEvents.mockRejectedValueOnce(new Error('offline'))
      await expect(Route.loader()).resolves.toEqual({
        signedIn: false,
        events: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('events index page', () => {
  it('renders empty states, composer controls, and workspace collection options', async () => {
    mocks.storedWorkspaceId = null
    render(<Route.component />)
    expect(screen.getByText('No events yet')).toBeInTheDocument()
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-workspace', 'null')

    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      fetchRemote: () => Promise<unknown>
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
      revalidateKey: string
    }
    await expect(options.fetchRemote()).resolves.toEqual([eventRow({ id: 'remote' })])
    expect(options.revalidateKey).toBe('personal')
    expect(options.hasScopedRows([eventRow({ workspaceId: 'excluded' })])).toBe(false)
    expect(options.hasScopedRows([eventRow({ workspaceId: 'w1' })])).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Schedule your first event' }))
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'false')
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('opens composer from search, navigates on close, and reacts to search changes', () => {
    mocks.search = { new: true }
    mocks.collectionRows = [eventRow()]
    const view = render(<Route.component />)
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/events',
      search: {},
      replace: true,
    })
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'false')
    view.unmount()

    mocks.search = {}
    mocks.activeWorkspace = { id: 'w9' }
    const activeView = render(<Route.component />)
    const options = mocks.useLocalFirstCollection.mock.calls.at(-1)![0] as {
      revalidateKey: string
    }
    expect(options.revalidateKey).toBe('scope:w9')
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-workspace', 'scope:w9')
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'false')
    mocks.search = { new: true }
    activeView.rerender(<Route.component />)
    expect(screen.getByTestId('event-composer')).toHaveAttribute('data-open', 'true')
  })

  it('renders event cards with day badges, all-day times, locations, and interactions', () => {
    const now = new Date()
    const at = (dayOffset: number, hour = 10) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hour).toISOString()
    const todayStart = at(0, 10)
    const todayEnd = at(0, 11)
    mocks.mergedRows = [
      eventRow({
        id: 'today',
        title: 'Today Event',
        startTime: todayStart,
        endTime: todayEnd,
        isAllDay: false,
        location: 'Hall',
        updatedAt: '2025-06-14',
        isPublic: true,
      }),
      eventRow({
        id: 'tomorrow',
        title: 'Tomorrow Event',
        startTime: at(1, 10),
        endTime: at(1, 11),
        isAllDay: true,
        location: '',
        updatedAt: '',
        isPublic: false,
      }),
      eventRow({
        id: 'later',
        title: '',
        startTime: at(5, 10),
        endTime: at(5, 11),
        isAllDay: false,
        updatedAt: '2025-06-14',
        isPublic: false,
      }),
      eventRow({
        id: 'invalid',
        title: 'Invalid',
        startTime: 'not-a-date',
        updatedAt: '',
        isPublic: false,
      }),
      eventRow({ id: 'hidden', workspaceId: 'excluded' }),
    ]
    render(<Route.component />)

    expect(screen.getAllByTestId('event-card')).toHaveLength(4)
    expect(screen.getByText('Today Event')).toBeInTheDocument()
    expect(screen.getByText('Tomorrow Event')).toBeInTheDocument()
    expect(screen.getByText('Untitled')).toBeInTheDocument()
    expect(screen.getByText('TODAY')).toBeInTheDocument()
    expect(screen.getByText('TOMORROW')).toBeInTheDocument()
    expect(screen.getByText('All day')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
    expect(screen.getByText('Hall')).toBeInTheDocument()
    expect(screen.getByText(`time:${todayStart} – time:${todayEnd}`)).toBeInTheDocument()
    expect(screen.getAllByText('rel:2025-06-14').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Manage sharing' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Share event' }).length).toBeGreaterThan(0)
    expect(mocks.generateEventPattern).toHaveBeenCalledWith('todayToday Event')
    expect(mocks.generateEventPattern).toHaveBeenCalledWith('later')

    const card = cardFor('today')
    fireEvent.click(card)
    expect(mocks.openDetail).toHaveBeenCalledWith('event', 'today')
    fireEvent.keyDown(card, { key: 'a' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(card, { key: 'Enter' })
    fireEvent.keyDown(card, { key: ' ' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)

    // Clicking the share control stops propagation to the card and opens share.
    fireEvent.click(within(cardFor('today')).getByRole('button', { name: 'Manage sharing' }))
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)
    expect(mocks.openShare).toHaveBeenCalled()
  })

  it('shares and updates event publish state for signed-in users', async () => {
    mocks.mergedRows = [
      eventRow({ id: 'published', title: 'Published', isPublic: true }),
      eventRow({ id: 'draft', title: 'Draft', isPublic: false }),
      eventRow({ id: 'untitled', title: '', isPublic: false }),
    ]
    render(<Route.component />)

    fireEvent.click(within(cardFor('published')).getByRole('button', { name: 'Manage sharing' }))
    const publishedArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      title: string
      isPublic: boolean
      getShareUrl: () => Promise<string | null>
    }
    expect(publishedArgs.title).toBe('Published')
    expect(publishedArgs.isPublic).toBe(true)
    await expect(publishedArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/events/published`,
    )

    fireEvent.click(within(cardFor('untitled')).getByRole('button', { name: 'Share event' }))
    expect(mocks.openShare.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    fireEvent.click(within(cardFor('draft')).getByRole('button', { name: 'Share event' }))
    const draftArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      getShareUrl: () => Promise<string | null>
      enableShare: () => Promise<string | null>
      disableShare: () => Promise<void>
    }
    await expect(draftArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/events/draft`,
    )
    expect(mocks.buildPendingEventUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draft' }),
      { isPublic: true },
      true,
    )
    expect(mocks.saveLocalEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft', isPublic: true, pendingLocal: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'draft', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    await expect(draftArgs.enableShare()).resolves.toContain('/events/draft')
    await act(async () => {
      await draftArgs.disableShare()
    })
    expect(mocks.buildPendingEventUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft' }),
      { isPublic: false },
      true,
    )
  })

  it('opens login when signed out instead of sharing', () => {
    mocks.shellUser = null
    mocks.mergedRows = [eventRow({ id: 'e1', isPublic: false })]
    render(<Route.component />)
    fireEvent.click(screen.getByRole('button', { name: 'Share event' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.openShare).not.toHaveBeenCalled()
  })

  it('runs event context menu actions and delete paths', async () => {
    mocks.mergedRows = [
      eventRow({
        id: 'local-new',
        title: 'Local New',
        description: 'Details',
        location: 'Room',
        startTime: '2025-07-01T10:00:00.000Z',
        localOnly: true,
        pendingAction: 'create',
      }),
      eventRow({
        id: 'local-update',
        title: 'Local Update',
        description: '',
        location: '',
        startTime: '',
        localOnly: true,
        pendingAction: 'update',
      }),
      eventRow({
        id: 'cached',
        title: 'Cached',
        localOnly: true,
        cachedOnly: true,
        pendingAction: 'create',
      }),
      eventRow({
        id: 'server',
        title: 'Server',
        workspaceId: null,
        localOnly: false,
        pendingAction: 'create',
      }),
      eventRow({ id: 'untitled-menu', title: '' }),
    ]
    render(<Route.component />)
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText

    const menu = openMenuFor('local-new')
    expect(menu.title).toBe('Event: Local New')
    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'event',
      id: 'local-new',
      title: 'Local New',
      row: mocks.mergedRows[0],
      sourceWorkspaceId: 'w1',
    })
    expect(menu.items.map((item) => item.label)).toEqual([
      'Open Event',
      'Copy Content',
      'Scoped keys',
      'Manage sharing',
      'Move event to trash',
    ])

    menuItem(menu, 'Open Event').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('event', 'local-new')
    await menuItem(menu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith(
      'Local New\nDetails\nRoom\n2025-07-01T10:00:00.000Z',
    )
    menuItem(menu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('event', 'local-new', 'Local New')
    menuItem(menu, 'Manage sharing').onClick()
    expect(mocks.openShare).toHaveBeenCalled()

    const noDescMenu = openMenuFor('local-update')
    await menuItem(noDescMenu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Local Update')

    const untitledMenu = openMenuFor('untitled-menu')
    expect(untitledMenu.title).toBe('Event: Untitled')
    menuItem(untitledMenu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('event', 'untitled-menu', 'Untitled')
    const untitledDeleteMenu = openMenuFor('untitled-menu')
    await act(async () => {
      await menuItem(untitledDeleteMenu, 'Move event to trash').onClick()
    })
    expect(mocks.confirmDelete.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    const localMenu = openMenuFor('local-new')
    await act(async () => {
      await menuItem(localMenu, 'Move event to trash').onClick()
    })
    const localDelete = mocks.confirmDelete.mock.calls.at(-1)![0] as {
      kind: string
      id: string
      title: string
      onConfirm: () => Promise<void>
    }
    expect(localDelete).toMatchObject({ kind: 'event', id: 'local-new', title: 'Local New' })
    await act(async () => {
      await localDelete.onConfirm()
    })
    expect(mocks.deleteLocalEvent).toHaveBeenCalledWith('local-new')
    expect(mocks.cancelPending).toHaveBeenCalledWith('event', 'local-new')

    for (const [id, title] of [
      ['local-update', 'Local Update'],
      ['cached', 'Cached'],
      ['server', 'Server'],
    ] as const) {
      mocks.deleteLocalEvent.mockClear()
      mocks.cancelPending.mockClear()
      mocks.saveLocalEvent.mockClear()
      const deleteMenu = openMenuFor(id)
      await act(async () => {
        await menuItem(deleteMenu, 'Move event to trash').onClick()
      })
      const args = mocks.confirmDelete.mock.calls.at(-1)![0] as {
        onConfirm: () => Promise<void>
      }
      await act(async () => {
        await args.onConfirm()
      })
      expect(mocks.deleteLocalEvent).not.toHaveBeenCalled()
      expect(mocks.cancelPending).not.toHaveBeenCalled()
      expect(mocks.saveLocalEvent).toHaveBeenCalledWith(
        expect.objectContaining({ id, title, pendingAction: 'delete' }),
      )
      expect(mocks.enqueuePending).toHaveBeenCalledWith('event', id, 'delete')
      expect(mocks.nudgeSync).toHaveBeenCalled()
    }
  })
})
