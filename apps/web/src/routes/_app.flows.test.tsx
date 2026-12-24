// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    flows: [] as Array<Record<string, unknown>>,
    installedIds: [] as string[],
    discover: [] as Array<Record<string, unknown>>,
    offline: false,
    fromServer: true,
  },
  search: {} as { new?: boolean },
  shellUser: { id: 'u1' } as { id: string } | null,
  activeWorkspace: null as Record<string, unknown> | null,
  storedWorkspaceId: 'personal' as string | null,
  flowsRows: [] as Array<Record<string, unknown>>,
  installedRows: [] as string[],
  discoverRows: [] as Array<Record<string, unknown>>,
  localRows: [] as Array<Record<string, unknown>>,
  cachedRows: [] as Array<Record<string, unknown>>,
  mergedRows: [] as Array<Record<string, unknown>>,
  offline: false,
  installedRefresh: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  listFlows: vi.fn(),
  listInstalledFlowIds: vi.fn(),
  listSharedFlows: vi.fn(),
  installSharedFlow: vi.fn(),
  uninstallSharedFlow: vi.fn(),
  useLocalFirstCollection: vi.fn(),
  useCachedRows: vi.fn(),
  useLocalRows: vi.fn(),
  useShellSession: vi.fn(),
  getStoredActiveWorkspaceId: vi.fn(),
  workspaceScopeId: vi.fn((workspace: Record<string, unknown>) => `scope:${String(workspace.id)}`),
  itemMatchesWorkspaceScope: vi.fn(),
  useWorkspace: vi.fn(),
  openDetail: vi.fn(),
  openCollaboratorKeys: vi.fn(),
  confirmDelete: vi.fn(),
  openLogin: vi.fn(),
  openShare: vi.fn(),
  openMenu: vi.fn(),
  getMoveItems: vi.fn(),
  formatRelativeTime: vi.fn((value?: string) => (value ? `rel:${value}` : null)),
  deleteLocalFlow: vi.fn(),
  saveLocalFlow: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  mergeLocalRows: vi.fn(),
  navigate: vi.fn(),
  buildObjectMenuItems: vi.fn(),
  composer: vi.fn(),
  gallery: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
  }),
  useNavigate: () => mocks.navigate,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/shell/PageHeader', () => ({
  PageHeader: ({
    title,
    description,
    action,
  }: {
    title: string
    description: string
    action?: ReactNode
  }) => (
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
      {action}
    </div>
  ),
  EmptyState: ({
    icon,
    title,
    description,
    action,
  }: {
    icon?: ReactNode
    title: string
    description: string
    action?: ReactNode
  }) => (
    <div data-testid="empty-state">
      {icon}
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  ),
}))

vi.mock('../components/flows/FlowComposer', () => ({
  FlowComposer: (props: {
    open: boolean
    onClose: () => void
    templateId: string | null
  }) => {
    mocks.composer(props)
    return (
      <div
        data-testid="flow-composer"
        data-open={String(props.open)}
        data-template={String(props.templateId)}
      >
        <button type="button" onClick={props.onClose}>
          Close composer
        </button>
      </div>
    )
  },
}))

vi.mock('../components/flows/FlowBuilder', () => ({
  FlowTemplateGallery: (props: {
    onUse: (template: { id: string }) => void
    limit: number
    title: string
    description: string
  }) => {
    mocks.gallery(props)
    return (
      <div data-testid="template-gallery" data-title={props.title}>
        <h2>{props.title}</h2>
        <p>{props.description}</p>
        <button type="button" onClick={() => props.onUse({ id: 'template-1' })}>
          Use template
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

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../components/context-menu/ContextMenuProvider', () => ({
  useContextMenu: () => ({ openMenu: mocks.openMenu }),
}))

vi.mock('../components/context-menu/ObjectMenu', () => ({
  buildObjectMenuItems: (options: Record<string, unknown>) => {
    mocks.buildObjectMenuItems(options)
    return [
      { label: 'Open flow', onClick: options.onOpen },
      { label: 'Copy flow', onClick: options.onCopyText },
      { label: 'Scoped keys', onClick: options.onCollaboratorKeys },
      { label: 'Toggle share', onClick: options.onToggleShare },
      { label: 'Delete flow', onClick: options.onDelete },
    ]
  },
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
    'data-search-hit': dataSearchHit,
  }: {
    children: ReactNode
    onMenu: () => void
    onClick: () => void
    onKeyDown: (event: React.KeyboardEvent) => void
    'data-search-hit'?: string
  }) => (
    <div
      data-testid="flow-card"
      data-search-hit={dataSearchHit}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu()
      }}
    >
      {children}
    </div>
  ),
}))

vi.mock('../components/share/ShareStatusButton', () => ({
  ShareStatusButton: ({
    isPublic,
    onClick,
    label,
  }: {
    isPublic: boolean
    accentColor: string
    onClick: () => void
    label: string
  }) => (
    <button type="button" data-public={String(isPublic)} onClick={onClick}>
      {label}
    </button>
  ),
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../components/common/SyncStatusDot', () => ({
  SyncStatusDot: ({ kind, id }: { kind: string; id: string }) => (
    <span data-testid="sync-dot" data-kind={kind} data-id={id} />
  ),
}))

vi.mock('../lib/format', () => ({
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../lib/offline/flow-store', () => ({
  deleteLocalFlow: mocks.deleteLocalFlow,
  saveLocalFlow: mocks.saveLocalFlow,
}))

vi.mock('../server/flows', () => ({
  installSharedFlow: mocks.installSharedFlow,
  listFlows: mocks.listFlows,
  listInstalledFlowIds: mocks.listInstalledFlowIds,
  listSharedFlows: mocks.listSharedFlows,
  uninstallSharedFlow: mocks.uninstallSharedFlow,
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

vi.mock('../components/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => mocks.useWorkspace(),
  getStoredActiveWorkspaceId: () => {
    mocks.getStoredActiveWorkspaceId()
    return mocks.storedWorkspaceId
  },
  itemMatchesWorkspaceScope: mocks.itemMatchesWorkspaceScope,
  workspaceScopeId: mocks.workspaceScopeId,
}))

import { Route } from './_app.flows'

const flowRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'f1',
  ownerId: 'u1',
  workspaceId: null as string | null,
  name: 'Flow name',
  description: 'Runs the thing',
  kind: 'automation',
  isPublic: false,
  stepCount: 2,
  triggerCount: 2,
  installCount: 2,
  updatedAt: '2025-06-14T00:00:00.000Z',
  ...overrides,
})

const cardFor = (id: string) =>
  document.querySelector(`[data-search-hit="flow:${id}"]`) as HTMLElement

const openMenuFor = (id: string) => {
  fireEvent.contextMenu(cardFor(id))
  return mocks.openMenu.mock.calls.at(-1)![0] as {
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

const wait = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.loaderData = {
    signedIn: true,
    flows: [],
    installedIds: [],
    discover: [],
    offline: false,
    fromServer: true,
  }
  mocks.search = {}
  mocks.shellUser = { id: 'u1' }
  mocks.activeWorkspace = null
  mocks.storedWorkspaceId = 'personal'
  mocks.flowsRows = []
  mocks.installedRows = []
  mocks.discoverRows = []
  mocks.localRows = []
  mocks.cachedRows = []
  mocks.mergedRows = []
  mocks.offline = false
  mocks.getShellState.mockReturnValue(null)
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.listFlows.mockResolvedValue([flowRow({ id: 'remote' })])
  mocks.listInstalledFlowIds.mockResolvedValue(['installed'])
  mocks.listSharedFlows.mockResolvedValue([flowRow({ id: 'shared' })])
  mocks.installSharedFlow.mockResolvedValue({ ok: true })
  mocks.uninstallSharedFlow.mockResolvedValue({ ok: true })
  mocks.useWorkspace.mockImplementation(() => ({ active: mocks.activeWorkspace }))
  mocks.useLocalFirstCollection.mockImplementation((options: Record<string, unknown>) => {
    if (options.cacheName === 'flows') {
      return { rows: mocks.flowsRows, offline: mocks.offline }
    }
    if (options.cacheName === 'flow-installed-ids') {
      return { rows: mocks.installedRows, refresh: mocks.installedRefresh }
    }
    if (options.cacheName === 'discover-flows') {
      return { rows: mocks.discoverRows }
    }
    throw new Error(`Unexpected cache ${String(options.cacheName)}`)
  })
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.getMoveItems.mockReturnValue([])
  mocks.mergeLocalRows.mockImplementation(() => mocks.mergedRows)
  mocks.itemMatchesWorkspaceScope.mockImplementation(
    (_active: unknown, _stored: unknown, workspaceId?: string | null) =>
      workspaceId !== 'excluded',
  )
  mocks.deleteLocalFlow.mockResolvedValue(undefined)
  mocks.saveLocalFlow.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.navigate.mockResolvedValue(undefined)
  mocks.formatRelativeTime.mockImplementation((value?: string) =>
    value ? `rel:${value}` : null,
  )
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('flows loader and search', () => {
  it('builds head, validates search, and loads browser or server data', async () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'flows' })
    const validate = (Route as any).validateSearch as (search: Record<string, unknown>) => {
      new?: boolean
    }
    expect(validate({ new: true })).toEqual({ new: true })
    expect(validate({ new: '1' })).toEqual({ new: true })
    expect(validate({ new: 'true' })).toEqual({ new: true })
    expect(validate({ new: 'false' })).toEqual({ new: undefined })
    expect(validate({})).toEqual({ new: undefined })

    mocks.getShellState.mockReturnValueOnce(null)
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: false,
      flows: [],
      installedIds: [],
      discover: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u1' } })
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: true,
      flows: [],
      installedIds: [],
      discover: [],
      offline: false,
      fromServer: false,
    })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.listFlows.mockResolvedValueOnce([flowRow({ id: 'remote' })])
      mocks.listInstalledFlowIds.mockResolvedValueOnce(['remote'])
      mocks.listSharedFlows.mockResolvedValueOnce([flowRow({ id: 'shared' })])
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: true,
        flows: [flowRow({ id: 'remote' })],
        installedIds: ['remote'],
        discover: [flowRow({ id: 'shared' })],
        offline: false,
        fromServer: true,
      })
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listFlows.mockResolvedValueOnce([])
      mocks.listInstalledFlowIds.mockResolvedValueOnce([])
      mocks.listSharedFlows.mockResolvedValueOnce([])
      await expect((Route as any).loader()).resolves.toMatchObject({ signedIn: false })
      mocks.listFlows.mockRejectedValueOnce(new Error('offline'))
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: false,
        flows: [],
        installedIds: [],
        discover: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('flows page', () => {
  it('wires collections, workspace scoping, and sorting', async () => {
    mocks.activeWorkspace = { id: 'w1', name: 'Workspace One' }
    mocks.storedWorkspaceId = 'stored'
    mocks.flowsRows = [flowRow({ id: 'a', workspaceId: 'w1' })]
    mocks.installedRows = ['newer']
    mocks.discoverRows = [flowRow({ id: 'shared' })]
    mocks.mergedRows = [
      flowRow({ id: 'older', name: 'Older', workspaceId: 'w1', updatedAt: '2025-01-01' }),
      flowRow({ id: 'newer', name: 'Newer', workspaceId: 'w1', updatedAt: '2025-06-01' }),
      flowRow({ id: 'excluded', workspaceId: 'excluded' }),
    ]
    const view = render(<RouteComponent />)
    const calls = mocks.useLocalFirstCollection.mock.calls
    const flowsOptions = calls.find(([options]) => options.cacheName === 'flows')![0] as {
      fetchRemote: () => Promise<unknown>
      revalidateKey: string
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
    }
    await expect(flowsOptions.fetchRemote()).resolves.toEqual([
      flowRow({ id: 'remote' }),
    ])
    expect(flowsOptions.revalidateKey).toBe('scope:w1')
    expect(flowsOptions.hasScopedRows([flowRow({ workspaceId: 'w1' })])).toBe(true)
    expect(flowsOptions.hasScopedRows([flowRow({ workspaceId: 'excluded' })])).toBe(false)
    const installedOptions = calls.find(
      ([options]) => options.cacheName === 'flow-installed-ids',
    )![0] as { fetchRemote: () => Promise<unknown> }
    await expect(installedOptions.fetchRemote()).resolves.toEqual(['installed'])
    const discoverOptions = calls.find(
      ([options]) => options.cacheName === 'discover-flows',
    )![0] as { fetchRemote: () => Promise<unknown> }
    await expect(discoverOptions.fetchRemote()).resolves.toEqual([
      flowRow({ id: 'shared' }),
    ])
    expect(screen.getByText('Newer')).toBeInTheDocument()
    expect(screen.getByText('Older')).toBeInTheDocument()
    expect(screen.queryByText('Excluded')).not.toBeInTheDocument()
    expect(screen.getByText('Installed')).toBeInTheDocument()

    // Missing updatedAt values exercise sorting fallbacks.
    mocks.flowsRows = [flowRow({ id: 'a', workspaceId: 'w1' })]
    mocks.mergedRows = [
      flowRow({ id: 'missing-a', name: 'Missing A', workspaceId: 'w1', updatedAt: undefined }),
      flowRow({ id: 'missing-b', name: 'Missing B', workspaceId: 'w1', updatedAt: undefined }),
    ]
    view.rerender(<RouteComponent />)
    expect(screen.getByText('Missing A')).toBeInTheDocument()
  })

  it('handles empty state, templates, composer search flow, and blank creation', () => {
    const empty = render(<RouteComponent />)
    expect(screen.getByText('No flows yet')).toBeInTheDocument()
    expect(screen.getByText('Start from a template')).toBeInTheDocument()
    expect(
      screen.getByText('Pick a ready-made recipe, or build one with the AI assist.'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-template', 'null')

    fireEvent.click(screen.getByRole('button', { name: 'Create your first flow' }))
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'false')
    expect(mocks.navigate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Use template' }))
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('flow-composer')).toHaveAttribute(
      'data-template',
      'template-1',
    )
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'New flow' }))
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-template', 'null')
    empty.unmount()

    mocks.search = { new: true }
    const searched = render(<RouteComponent />)
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/flows',
      search: {},
      replace: true,
    })
    searched.unmount()

    mocks.search = {}
    const fromSearch = render(<RouteComponent />)
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'false')
    mocks.search = { new: true }
    fromSearch.rerender(<RouteComponent />)
    expect(screen.getByTestId('flow-composer')).toHaveAttribute('data-open', 'true')
  })

  it('renders flow cards with all state variants and interactions', () => {
    mocks.installedRows = ['installed']
    mocks.mergedRows = [
      flowRow({
        id: 'public',
        name: 'Public Flow',
        description: 'Visible desc',
        kind: 'automation',
        isPublic: true,
        stepCount: 1,
        triggerCount: 1,
        updatedAt: '2025-06-14',
      }),
      flowRow({
        id: 'private',
        name: '',
        description: '',
        kind: '',
        isPublic: false,
        stepCount: 3,
        triggerCount: 3,
        updatedAt: '',
      }),
      flowRow({ id: 'installed', name: 'Installed Flow' }),
      flowRow({ id: 'excluded', name: 'Excluded', workspaceId: 'excluded' }),
    ]
    render(<RouteComponent />)
    expect(screen.getByText('Public Flow')).toBeInTheDocument()
    expect(screen.getByText('Visible desc')).toBeInTheDocument()
    expect(screen.getByText('1 step')).toBeInTheDocument()
    expect(screen.getByText('1 trigger')).toBeInTheDocument()
    expect(screen.getByText('Untitled flow')).toBeInTheDocument()
    expect(screen.getByText('3 steps')).toBeInTheDocument()
    expect(screen.getByText('3 triggers')).toBeInTheDocument()
    expect(screen.getAllByText('automation').length).toBeGreaterThanOrEqual(4)
    expect(screen.getByText('Public')).toBeInTheDocument()
    expect(screen.getAllByText('Private').length).toBe(2)
    expect(screen.getByText('Manage sharing')).toHaveAttribute('data-public', 'true')
    expect(screen.getAllByText('Share flow').length).toBe(2)
    expect(screen.getByText('rel:2025-06-14')).toBeInTheDocument()
    expect(screen.getByText('Installed')).toBeInTheDocument()
    expect(screen.getByText('Need another flow?')).toBeInTheDocument()
    expect(screen.getByText('Copy a recipe and tweak it in seconds.')).toBeInTheDocument()

    fireEvent.click(cardFor('public'))
    expect(mocks.openDetail).toHaveBeenCalledWith('flow', 'public')
    fireEvent.keyDown(cardFor('public'), { key: 'Enter' })
    fireEvent.keyDown(cardFor('public'), { key: ' ' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(cardFor('public'), { key: 'a' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)
    fireEvent.contextMenu(cardFor('public'))
    expect(mocks.openMenu).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
    expect(mocks.openShare).toHaveBeenCalled()
  })

  it('hides template gallery at four flows and handles signed-out share', () => {
    mocks.shellUser = null
    mocks.mergedRows = [
      flowRow({ id: 'f1', name: 'One', isPublic: false }),
      flowRow({ id: 'f2', name: 'Two' }),
      flowRow({ id: 'f3', name: 'Three' }),
      flowRow({ id: 'f4', name: 'Four' }),
    ]
    render(<RouteComponent />)
    expect(screen.queryByTestId('template-gallery')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Share flow' })[0])
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.openShare).not.toHaveBeenCalled()
  })

  it('shares flows with published and draft state updates', async () => {
    mocks.mergedRows = [
      flowRow({
        id: 'published',
        name: 'Published',
        isPublic: true,
        pendingAction: 'create',
        detailSteps: [1],
        detailTriggers: [2],
      }),
      flowRow({
        id: 'draft',
        name: '',
        isPublic: false,
        pendingAction: 'update',
        detailSteps: [3],
        detailTriggers: [4],
      }),
      flowRow({
        id: 'pending-create',
        name: 'Pending Create',
        isPublic: false,
        pendingAction: 'create',
        detailSteps: [5],
        detailTriggers: [6],
      }),
    ]
    render(<RouteComponent />)

    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
    const published = mocks.openShare.mock.calls.at(-1)![0] as {
      title: string
      getShareUrl: () => Promise<string | null>
    }
    expect(published.title).toBe('Published')
    await expect(published.getShareUrl()).resolves.toBe(
      `${window.location.origin}/flow/published`,
    )

    fireEvent.click(cardFor('draft').querySelector('button[data-public]')!)
    const draft = mocks.openShare.mock.calls.at(-1)![0] as {
      title: string
      getShareUrl: () => Promise<string | null>
      enableShare: () => Promise<string | null>
      disableShare: () => Promise<void>
    }
    expect(draft.title).toBe('Untitled')
    await expect(draft.getShareUrl()).resolves.toBe(
      `${window.location.origin}/flow/draft`,
    )
    expect(mocks.saveLocalFlow).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'draft',
        isPublic: true,
        localOnly: true,
        pendingAction: 'update',
        detailSteps: [3],
        detailTriggers: [4],
      }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', 'draft', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    await expect(draft.enableShare()).resolves.toContain('/flow/draft')
    await act(async () => {
      await draft.disableShare()
    })
    expect(mocks.saveLocalFlow).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft', isPublic: false }),
    )

    // Pending create flows preserve pendingAction create.
    fireEvent.click(cardFor('pending-create').querySelector('button')!)
    const pendingCreate = mocks.openShare.mock.calls.at(-1)![0] as {
      getShareUrl: () => Promise<string | null>
    }
    await pendingCreate.getShareUrl()
    expect(mocks.saveLocalFlow).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'pending-create', pendingAction: 'create' }),
    )
  })

  it('runs flow menu actions and delete branches', async () => {
    mocks.activeWorkspace = { id: 'w1' }
    mocks.mergedRows = [
      flowRow({
        id: 'normal',
        name: 'Normal',
        description: 'Description text',
        workspaceId: 'w1',
        isPublic: true,
      }),
      flowRow({
        id: 'local-new',
        name: 'Local New',
        description: '',
        workspaceId: null,
        localOnly: true,
        pendingAction: 'create',
      }),
      flowRow({
        id: 'cached',
        name: 'Cached',
        workspaceId: 'w1',
        localOnly: true,
        cachedOnly: true,
        pendingAction: 'create',
      }),
      flowRow({
        id: 'not-local',
        name: 'Not Local',
        workspaceId: 'w1',
        localOnly: false,
        pendingAction: 'create',
      }),
      flowRow({
        id: 'update',
        name: 'Update',
        workspaceId: 'w1',
        localOnly: true,
        pendingAction: 'update',
      }),
      flowRow({
        id: 'untitled',
        name: '',
        description: '',
        workspaceId: null,
        isPublic: false,
        detailSteps: ['s'],
        detailTriggers: ['t'],
      }),
    ]
    render(<RouteComponent />)
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText

    const menu = openMenuFor('normal')
    expect(menu.title).toBe('Flow: Normal')
    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'flow',
      id: 'normal',
      title: 'Normal',
      row: expect.objectContaining({ id: 'normal' }),
      sourceWorkspaceId: 'w1',
    })
    expect(mocks.buildObjectMenuItems).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'flow', title: 'Normal', isPublic: true }),
    )
    menuItem(menu, 'Open flow').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('flow', 'normal')
    await menuItem(menu, 'Copy flow').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Normal\n\nDescription text')
    menuItem(menu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('flow', 'normal', 'Normal')
    menuItem(menu, 'Toggle share').onClick()
    expect(mocks.openShare).toHaveBeenCalled()

    const untitledMenu = openMenuFor('untitled')
    expect(untitledMenu.title).toBe('Flow: Untitled')
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'Untitled',
        sourceWorkspaceId: null,
      }),
    )
    await menuItem(untitledMenu, 'Copy flow').onClick()
    expect(writeText).toHaveBeenLastCalledWith('')
    menuItem(untitledMenu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('flow', 'untitled', 'Untitled')
    const untitledDelete = openMenuFor('untitled')
    await act(async () => {
      await menuItem(untitledDelete, 'Delete flow').onClick()
    })
    expect(mocks.confirmDelete.mock.calls.at(-1)![0]).toMatchObject({
      kind: 'flow',
      id: 'untitled',
      title: 'Untitled',
    })

    // Local-only create deletes locally and cancels queued work.
    const localMenu = openMenuFor('local-new')
    await act(async () => {
      await menuItem(localMenu, 'Delete flow').onClick()
    })
    const confirmLocal = mocks.confirmDelete.mock.calls.at(-1)![0] as {
      onConfirm: () => Promise<void>
    }
    await act(async () => {
      await confirmLocal.onConfirm()
    })
    expect(mocks.deleteLocalFlow).toHaveBeenCalledWith('local-new')
    expect(mocks.cancelPending).toHaveBeenCalledWith('flow', 'local-new')
    expect(mocks.saveLocalFlow).not.toHaveBeenCalled()

    for (const id of ['cached', 'not-local', 'update']) {
      mocks.deleteLocalFlow.mockClear()
      mocks.cancelPending.mockClear()
      mocks.saveLocalFlow.mockClear()
      mocks.enqueuePending.mockClear()
      mocks.nudgeSync.mockClear()
      const deleteMenu = openMenuFor(id)
      await act(async () => {
        await menuItem(deleteMenu, 'Delete flow').onClick()
      })
      const confirm = mocks.confirmDelete.mock.calls.at(-1)![0] as {
        onConfirm: () => Promise<void>
      }
      await act(async () => {
        await confirm.onConfirm()
      })
      expect(mocks.deleteLocalFlow).not.toHaveBeenCalled()
      expect(mocks.cancelPending).not.toHaveBeenCalled()
      expect(mocks.saveLocalFlow).toHaveBeenCalledWith(
        expect.objectContaining({
          id,
          pendingDelete: true,
          localOnly: true,
        }),
      )
      expect(mocks.enqueuePending).toHaveBeenCalledWith('flow', id, 'delete')
      expect(mocks.nudgeSync).toHaveBeenCalled()
    }
  })

  it('renders discover flows and toggles install/uninstall with busy guard', async () => {
    mocks.discoverRows = [
      flowRow({
        id: 'not-installed',
        name: 'Not Installed',
        description: 'Install me',
        kind: '',
        installCount: 1,
      }),
      flowRow({
        id: 'installed',
        name: '',
        description: '',
        kind: 'automation',
        installCount: 3,
      }),
      flowRow({
        id: 'installing',
        name: 'Installing',
        installCount: 2,
      }),
    ]
    mocks.installedRows = ['installed']
    const view = render(<RouteComponent />)
    expect(screen.getByText('Discover')).toBeInTheDocument()
    expect(
      screen.getByText('Public flows shared by others. Install one to let it run here.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Not Installed')).toBeInTheDocument()
    expect(screen.getByText('Install me')).toBeInTheDocument()
    expect(screen.getByText('1 install')).toBeInTheDocument()
    expect(screen.getAllByText('Untitled flow').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('3 installs').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Installed').length).toBeGreaterThanOrEqual(1)

    const buttons = screen.getAllByRole('button', { name: /Install|Remove/ })
    const installNotInstalled = buttons[0]
    const removeInstalled = buttons[1]
    const installBusy = buttons[2]

    let resolveInstall!: (value: unknown) => void
    mocks.installSharedFlow.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveInstall = resolve
      }),
    )
    await act(async () => {
      fireEvent.click(installNotInstalled)
    })
    expect(mocks.installSharedFlow).toHaveBeenCalledWith({ data: { id: 'not-installed' } })
    expect(installNotInstalled).toBeDisabled()

    // Another card's action while busy hits the guard.
    await act(async () => {
      fireEvent.click(installBusy)
    })
    expect(mocks.installSharedFlow).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveInstall({ ok: true })
      await wait()
    })
    expect(mocks.installedRefresh).toHaveBeenCalledWith(true)

    await act(async () => {
      fireEvent.click(removeInstalled)
    })
    expect(mocks.uninstallSharedFlow).toHaveBeenCalledWith({ data: { id: 'installed' } })
    expect(mocks.installedRefresh).toHaveBeenCalledTimes(2)

    mocks.installSharedFlow.mockRejectedValueOnce(new Error('failed'))
    await act(async () => {
      fireEvent.click(installNotInstalled)
    })
    expect(installNotInstalled).toBeEnabled()
    expect(mocks.installedRefresh).toHaveBeenCalledTimes(2)

    view.unmount()
  })

  it('hides discover for signed-out or offline or empty sources', () => {
    mocks.discoverRows = [flowRow({ id: 'shared', name: 'Shared' })]
    mocks.shellUser = null
    const signedOut = render(<RouteComponent />)
    expect(screen.queryByText('Discover')).not.toBeInTheDocument()
    signedOut.unmount()

    mocks.shellUser = { id: 'u1' }
    mocks.offline = true
    const offline = render(<RouteComponent />)
    expect(screen.queryByText('Discover')).not.toBeInTheDocument()
    offline.unmount()

    mocks.offline = false
    mocks.discoverRows = []
    render(<RouteComponent />)
    expect(screen.queryByText('Discover')).not.toBeInTheDocument()
  })

  it('falls back personal revalidation key when no workspace is stored', () => {
    mocks.activeWorkspace = null
    mocks.storedWorkspaceId = null
    render(<RouteComponent />)
    const flowsOptions = mocks.useLocalFirstCollection.mock.calls.find(
      ([options]) => options.cacheName === 'flows',
    )![0] as { revalidateKey: string }
    expect(flowsOptions.revalidateKey).toBe('personal')
  })
})
