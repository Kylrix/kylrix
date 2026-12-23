// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    goals: [] as Array<Record<string, unknown>>,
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
  listGoals: vi.fn(),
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
  formatDateLabel: vi.fn((value: string | null) => (value ? `date:${value}` : '')),
  formatRelativeTime: vi.fn((value: string) => (value ? `rel:${value}` : null)),
  priorityColor: vi.fn((priority: string) => `priority:${priority}`),
  buildPendingGoalDelete: vi.fn((goal: Record<string, unknown>) => ({
    ...goal,
    pendingAction: 'delete',
  })),
  buildPendingGoalUpdate: vi.fn(
    (goal: Record<string, unknown>, patch: Record<string, unknown>, local?: boolean) => ({
      ...goal,
      ...patch,
      pendingLocal: local,
    }),
  ),
  deleteLocalGoal: vi.fn(),
  saveLocalGoal: vi.fn(),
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
  EntitySwitchHeader: ({
    title,
    action,
  }: {
    title: string
    action?: ReactNode
  }) => (
    <div>
      <h1>{title}</h1>
      {action}
    </div>
  ),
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

vi.mock('../components/goals/GoalComposer', () => ({
  GoalComposer: (props: {
    open: boolean
    onClose: () => void
    workspaceId: string | null
  }) => {
    mocks.composer(props)
    return (
      <div
        data-testid="goal-composer"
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

vi.mock('../components/objects/ObjectCard', () => ({
  ObjectCard: ({
    title,
    subtitle,
    onClick,
    onContextMenu,
    onLongPress,
    trailing,
    footer,
    dataSearchHit,
    titleClassName,
  }: {
    title: string
    subtitle?: string
    onClick: () => void
    onContextMenu: (event: React.MouseEvent) => void
    onLongPress?: () => void
    trailing?: ReactNode
    footer?: ReactNode
    dataSearchHit?: string
    titleClassName?: string
  }) => (
    <div
      data-testid="object-card"
      data-search-hit={dataSearchHit}
      data-title-class={titleClassName ?? ''}
      onClick={onClick}
      onContextMenu={(event) => {
        event.preventDefault()
        onContextMenu(event)
      }}
    >
      <h3>{title}</h3>
      {subtitle ? <p>{subtitle}</p> : null}
      <div data-testid="trailing">{trailing}</div>
      {onLongPress ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onLongPress()
          }}
        >
          Long press
        </button>
      ) : null}
      {footer}
    </div>
  ),
}))

vi.mock('../components/objects/ObjectCardMeta', () => ({
  ObjectCardMeta: (props: Record<string, unknown>) => (
    <div data-testid="card-meta" data-props={JSON.stringify(props)} />
  ),
  priorityColor: mocks.priorityColor,
}))

vi.mock('../components/context-menu/ContextMenuProvider', () => ({
  useContextMenu: () => ({ openMenu: mocks.openMenu }),
}))

vi.mock('../components/context-menu/WorkspaceMoveMenu', () => ({
  useWorkspaceMove: () => mocks.getMoveItems,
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

vi.mock('../components/sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({
    openDetail: mocks.openDetail,
    openCollaboratorKeys: mocks.openCollaboratorKeys,
    confirmDelete: mocks.confirmDelete,
  }),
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

vi.mock('../lib/format', () => ({
  formatDateLabel: mocks.formatDateLabel,
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../lib/offline/goal-store', () => ({
  buildPendingGoalDelete: mocks.buildPendingGoalDelete,
  buildPendingGoalUpdate: mocks.buildPendingGoalUpdate,
  deleteLocalGoal: mocks.deleteLocalGoal,
  saveLocalGoal: mocks.saveLocalGoal,
}))

vi.mock('../server/goals', () => ({
  listGoals: mocks.listGoals,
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

import { Route } from './_app.goals.index'

const goalRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'g1',
  userId: 'u1',
  workspaceId: 'w1',
  title: 'Launch',
  description: 'Goal description',
  status: 'todo',
  priority: 'high',
  dueDate: null as string | null,
  tags: ['work'],
  isPublic: true,
  isEncrypted: false,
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
  document.querySelector(`[data-search-hit="goal:${id}"]`) as HTMLElement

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
  mocks.loaderData = { signedIn: true, goals: [], offline: false, fromServer: true }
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
  mocks.listGoals.mockResolvedValue([goalRow({ id: 'remote' })])
  mocks.itemMatchesWorkspaceScope.mockImplementation(
    (_active: unknown, _stored: unknown, workspaceId?: string | null) => workspaceId !== 'excluded',
  )
  mocks.useLocalFirstCollection.mockImplementation(() => ({ rows: mocks.collectionRows }))
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.getMoveItems.mockReturnValue([])
  mocks.mergeLocalRows.mockImplementation(() => mocks.mergedRows)
  mocks.deleteLocalGoal.mockResolvedValue(undefined)
  mocks.saveLocalGoal.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('goals index loader and search', () => {
  it('builds head and validates search values', () => {
    expect(Route.head()).toEqual({ kind: 'head', key: 'goals' })
    const validate = Route.validateSearch as (search: Record<string, unknown>) => {
      new?: boolean
    }
    expect(validate({ new: true })).toEqual({ new: true })
    expect(validate({ new: '1' })).toEqual({ new: true })
    expect(validate({ new: 'true' })).toEqual({ new: true })
    expect(validate({ new: '0' })).toEqual({ new: undefined })
    expect(validate({})).toEqual({ new: undefined })
  })

  it('loads shell state in browser and session/goals on server', async () => {
    mocks.getShellState.mockReturnValueOnce(null)
    await expect(Route.loader()).resolves.toEqual({
      signedIn: false,
      goals: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u1' } })
    await expect(Route.loader()).resolves.toEqual({
      signedIn: true,
      goals: [],
      offline: false,
      fromServer: false,
    })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.listGoals.mockResolvedValueOnce([goalRow({ id: 'remote' })])
      await expect(Route.loader()).resolves.toEqual({
        signedIn: true,
        goals: [goalRow({ id: 'remote' })],
        offline: false,
        fromServer: true,
      })
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listGoals.mockResolvedValueOnce([])
      await expect(Route.loader()).resolves.toMatchObject({ signedIn: false })
      mocks.listGoals.mockRejectedValueOnce(new Error('offline'))
      await expect(Route.loader()).resolves.toEqual({
        signedIn: false,
        goals: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('goals index page', () => {
  it('renders all-filter empty states, composer controls, and workspace options', async () => {
    mocks.storedWorkspaceId = null
    render(<Route.component />)
    expect(screen.getByText('No goals yet')).toBeInTheDocument()
    expect(screen.getByText('Start with one goal and track your progress.')).toBeInTheDocument()
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-workspace', 'null')

    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      fetchRemote: () => Promise<unknown>
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
      revalidateKey: string
    }
    await expect(options.fetchRemote()).resolves.toEqual([goalRow({ id: 'remote' })])
    expect(options.revalidateKey).toBe('personal')
    expect(options.hasScopedRows([goalRow({ workspaceId: 'excluded' })])).toBe(false)
    expect(options.hasScopedRows([goalRow({ workspaceId: 'w1' })])).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'New Goal' }))
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-open', 'false')
    expect(mocks.navigate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Create your first goal' }))
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-open', 'true')
    expect(screen.getByRole('button', { name: /All/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens composer from search and navigates when closing it', () => {
    mocks.search = { new: true }
    mocks.collectionRows = [goalRow()]
    render(<Route.component />)
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/goals',
      search: {},
      replace: true,
    })

    // Filtering to an empty state has no create action and different copy.
    fireEvent.click(screen.getByRole('button', { name: /Blocked/ }))
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument()
    expect(
      screen.getByText('Try another filter or add a goal in this state.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create your first goal' })).not.toBeInTheDocument()
  })

  it('reacts to search changes and filters visible goals', () => {
    mocks.search = {}
    mocks.activeWorkspace = { id: 'w9' }
    mocks.mergedRows = [
      goalRow({ id: 'todo', title: 'Todo Goal', status: 'todo' }),
      goalRow({ id: 'done', title: 'Done Goal', status: 'done', updatedAt: '2025-06-15' }),
      goalRow({ id: 'progress', title: 'Progress Goal', status: 'in_progress' }),
    ]
    const view = render(<Route.component />)
    const options = mocks.useLocalFirstCollection.mock.calls.at(-1)![0] as {
      revalidateKey: string
    }
    expect(options.revalidateKey).toBe('scope:w9')
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-workspace', 'scope:w9')

    const countFor = (name: RegExp) =>
      screen.getByRole('button', { name }).textContent?.replace(name, '').trim()

    expect(countFor(/All/)).toBe('3')
    expect(countFor(/To do/)).toBe('1')
    expect(countFor(/Done/)).toBe('1')
    expect(countFor(/In progress/)).toBe('1')
    expect(countFor(/Blocked/)).toBe('0')

    fireEvent.click(screen.getByRole('button', { name: /To do/ }))
    expect(screen.getByText('Todo Goal')).toBeInTheDocument()
    expect(screen.queryByText('Done Goal')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /To do/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /All/ })).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: /All/ }))
    expect(screen.getByText('Done Goal')).toBeInTheDocument()

    mocks.search = { new: true }
    view.rerender(<Route.component />)
    expect(screen.getByTestId('goal-composer')).toHaveAttribute('data-open', 'true')
  })

  it('hides other users encrypted goals in non-keychain workspaces', () => {
    mocks.activeWorkspace = { id: 'w9', keychainScope: false }
    mocks.mergedRows = [
      goalRow({ id: 'other-encrypted', title: 'Secret Other', isEncrypted: true, userId: 'u2' }),
      goalRow({ id: 'own-encrypted', title: 'Secret Own', isEncrypted: true, userId: 'u1' }),
      goalRow({ id: 'other-plain', title: 'Plain Other', isEncrypted: false, userId: 'u2' }),
    ]
    render(<Route.component />)
    expect(screen.queryByText('Secret Other')).not.toBeInTheDocument()
    expect(screen.getByText('Secret Own')).toBeInTheDocument()
    expect(screen.getByText('Plain Other')).toBeInTheDocument()
    expect(mocks.itemMatchesWorkspaceScope).toHaveBeenCalledWith(
      { id: 'w9', keychainScope: false },
      'personal',
      'w1',
      'u2',
    )
  })

  it('renders goal cards with metadata, status styling, and interactions', () => {
    mocks.mergedRows = [
      goalRow({
        id: 'todo',
        title: 'Todo Goal',
        description: '  Line one\n\n Line   two  ',
        status: 'todo',
        priority: 'high',
        dueDate: '2025-07-01',
        tags: ['alpha'],
        isPublic: true,
        updatedAt: '2025-06-14',
      }),
      goalRow({
        id: 'done',
        title: '',
        description: '',
        status: 'done',
        priority: 'low',
        dueDate: null,
        isPublic: false,
        updatedAt: '',
      }),
      goalRow({ id: 'hidden', workspaceId: 'excluded' }),
    ]
    render(<Route.component />)

    expect(screen.getAllByTestId('object-card')).toHaveLength(2)
    expect(screen.getByText('Todo Goal')).toBeInTheDocument()
    expect(screen.getByText('Line one Line two')).toBeInTheDocument()
    expect(screen.getByText('Untitled goal')).toBeInTheDocument()
    expect(screen.getByText('Manage sharing')).toBeInTheDocument()
    expect(screen.getByText('Share goal')).toBeInTheDocument()
    expect(screen.getByText('rel:2025-06-14')).toBeInTheDocument()
    expect(mocks.priorityColor).toHaveBeenCalledWith('high')
    expect(mocks.priorityColor).toHaveBeenCalledWith('low')
    expect(mocks.formatDateLabel).toHaveBeenCalledWith('2025-07-01')
    expect(mocks.formatDateLabel).toHaveBeenCalledWith(null)
    expect(cardFor('done')).toHaveAttribute(
      'data-title-class',
      expect.stringContaining('line-through'),
    )
    const metaProps = JSON.parse(
      screen.getAllByTestId('card-meta')[0].getAttribute('data-props') ?? '{}',
    )
    expect(metaProps).toEqual({ tags: ['alpha'], priority: 'high', dueLabel: 'date:2025-07-01' })
    const emptyMetaProps = JSON.parse(
      screen.getAllByTestId('card-meta')[1].getAttribute('data-props') ?? '{}',
    )
    expect(emptyMetaProps).toEqual({ tags: ['work'], priority: 'low', dueLabel: null })

    fireEvent.click(cardFor('todo'))
    expect(mocks.openDetail).toHaveBeenCalledWith('goal', 'todo')

    fireEvent.click(within(cardFor('todo')).getByRole('button', { name: 'Long press' }))
    expect(mocks.openMenu).toHaveBeenCalled()
  })

  it('shares and updates goal publish state for signed-in users', async () => {
    mocks.mergedRows = [
      goalRow({ id: 'published', title: 'Published', isPublic: true }),
      goalRow({ id: 'draft', title: 'Draft', isPublic: false }),
      goalRow({ id: 'untitled', title: '', isPublic: false }),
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
      `${window.location.origin}/goal/published`,
    )

    fireEvent.click(within(cardFor('untitled')).getByRole('button', { name: 'Share goal' }))
    expect(mocks.openShare.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    fireEvent.click(within(cardFor('draft')).getByRole('button', { name: 'Share goal' }))
    const draftArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      getShareUrl: () => Promise<string | null>
      enableShare: () => Promise<string | null>
      disableShare: () => Promise<void>
    }
    await expect(draftArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/goal/draft`,
    )
    expect(mocks.buildPendingGoalUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draft' }),
      { isPublic: true },
      true,
    )
    expect(mocks.saveLocalGoal).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft', isPublic: true, pendingLocal: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'draft', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    await expect(draftArgs.enableShare()).resolves.toContain('/goal/draft')
    await act(async () => {
      await draftArgs.disableShare()
    })
    expect(mocks.buildPendingGoalUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft' }),
      { isPublic: false },
      true,
    )
  })

  it('opens login when signed out instead of sharing', () => {
    mocks.shellUser = null
    mocks.mergedRows = [goalRow({ id: 'g1', isPublic: false })]
    render(<Route.component />)
    fireEvent.click(screen.getByRole('button', { name: 'Share goal' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.openShare).not.toHaveBeenCalled()
  })

  it('runs goal context menu actions and delete paths', async () => {
    mocks.mergedRows = [
      goalRow({
        id: 'local-new',
        title: 'Local New',
        description: 'Details',
        localOnly: true,
        pendingAction: 'create',
      }),
      goalRow({
        id: 'local-update',
        title: 'Local Update',
        description: '',
        localOnly: true,
        pendingAction: 'update',
      }),
      goalRow({
        id: 'cached',
        title: 'Cached',
        localOnly: true,
        cachedOnly: true,
        pendingAction: 'create',
      }),
      goalRow({
        id: 'server',
        title: 'Server',
        workspaceId: null,
        localOnly: false,
        pendingAction: 'create',
      }),
      goalRow({ id: 'untitled-menu', title: '' }),
    ]
    render(<Route.component />)
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText

    const menu = openMenuFor('local-new')
    expect(menu.title).toBe('Goal: Local New')
    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'goal',
      id: 'local-new',
      title: 'Local New',
      row: mocks.mergedRows[0],
      sourceWorkspaceId: 'w1',
    })
    expect(menu.items.map((item) => item.label)).toEqual([
      'Open Goal',
      'Copy Content',
      'Scoped keys',
      'Manage sharing',
      'Move goal to trash',
    ])

    menuItem(menu, 'Open Goal').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('goal', 'local-new')
    await menuItem(menu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Local New\n\nDetails')
    menuItem(menu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('goal', 'local-new', 'Local New')
    menuItem(menu, 'Manage sharing').onClick()
    expect(mocks.openShare).toHaveBeenCalled()

    const noDescMenu = openMenuFor('local-update')
    await menuItem(noDescMenu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Local Update')

    const untitledMenu = openMenuFor('untitled-menu')
    expect(untitledMenu.title).toBe('Goal: Untitled')
    menuItem(untitledMenu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('goal', 'untitled-menu', 'Untitled')
    const untitledDeleteMenu = openMenuFor('untitled-menu')
    await act(async () => {
      await menuItem(untitledDeleteMenu, 'Move goal to trash').onClick()
    })
    expect(mocks.confirmDelete.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    const localMenu = openMenuFor('local-new')
    await act(async () => {
      await menuItem(localMenu, 'Move goal to trash').onClick()
    })
    const localDelete = mocks.confirmDelete.mock.calls.at(-1)![0] as {
      kind: string
      id: string
      title: string
      onConfirm: () => Promise<void>
    }
    expect(localDelete).toMatchObject({ kind: 'goal', id: 'local-new', title: 'Local New' })
    await act(async () => {
      await localDelete.onConfirm()
    })
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('local-new')
    expect(mocks.cancelPending).toHaveBeenCalledWith('goal', 'local-new')

    for (const [id, title] of [
      ['local-update', 'Local Update'],
      ['cached', 'Cached'],
      ['server', 'Server'],
    ] as const) {
      mocks.deleteLocalGoal.mockClear()
      mocks.cancelPending.mockClear()
      mocks.saveLocalGoal.mockClear()
      const deleteMenu = openMenuFor(id)
      await act(async () => {
        await menuItem(deleteMenu, 'Move goal to trash').onClick()
      })
      const args = mocks.confirmDelete.mock.calls.at(-1)![0] as {
        onConfirm: () => Promise<void>
      }
      await act(async () => {
        await args.onConfirm()
      })
      expect(mocks.deleteLocalGoal).not.toHaveBeenCalled()
      expect(mocks.cancelPending).not.toHaveBeenCalled()
      expect(mocks.saveLocalGoal).toHaveBeenCalledWith(
        expect.objectContaining({ id, title, pendingAction: 'delete' }),
      )
      expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', id, 'delete')
      expect(mocks.nudgeSync).toHaveBeenCalled()
    }
  })
})
