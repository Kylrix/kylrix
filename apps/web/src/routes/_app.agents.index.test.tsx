// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    sessions: [] as Array<Record<string, unknown>>,
    offline: false,
    fromServer: true,
  },
  shellUser: { id: 'u1' } as { id: string } | null,
  activeWorkspace: null as Record<string, unknown> | null,
  storedWorkspaceId: 'personal' as string | null,
  collectionRows: [] as Array<Record<string, unknown>>,
  mergedRows: [] as Array<Record<string, unknown>>,
  localRows: [] as Array<Record<string, unknown>>,
  cachedRows: [] as Array<Record<string, unknown>>,
  offline: false,
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  listAgentSessions: vi.fn(),
  useLocalFirstCollection: vi.fn(),
  useCachedRows: vi.fn(),
  useLocalRows: vi.fn(),
  useShellSession: vi.fn(),
  getStoredActiveWorkspaceId: vi.fn(),
  workspaceScopeId: vi.fn((workspace: Record<string, unknown>) => `scope:${String(workspace.id)}`),
  useWorkspace: vi.fn(),
  openDetail: vi.fn(),
  confirmDelete: vi.fn(),
  openMenu: vi.fn(),
  getMoveItems: vi.fn(),
  formatRelativeTime: vi.fn((value?: string) => (value ? `rel:${value}` : 'never')),
  buildPendingAgentDelete: vi.fn((session: Record<string, unknown>) => ({
    ...session,
    pendingAction: 'delete',
  })),
  deleteLocalAgentSession: vi.fn(),
  saveLocalAgentSession: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  mergeLocalRows: vi.fn(),
  buildObjectMenuItems: vi.fn(),
  composer: vi.fn(),
  overflow: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
  }),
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

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/agents/AgentComposer', () => ({
  AgentComposer: (props: {
    open: boolean
    onClose: () => void
    signedIn: boolean
    workspaceId: string | null
    onSelect: (id: string) => void
  }) => {
    mocks.composer(props)
    return (
      <div
        data-testid="agent-composer"
        data-open={String(props.open)}
        data-signed-in={String(props.signedIn)}
        data-workspace={String(props.workspaceId)}
      >
        <button type="button" onClick={props.onClose}>
          Close composer
        </button>
        <button type="button" onClick={() => props.onSelect('new-id')}>
          Select session
        </button>
      </div>
    )
  },
}))

vi.mock('../components/common/SyncStatusDot', () => ({
  SyncStatusDot: ({ kind, id }: { kind: string; id: string }) => (
    <span data-testid="sync-dot" data-kind={kind} data-id={id} />
  ),
}))

vi.mock('../components/context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: {
    kind: string
    id: string
    title: string
    workspaceId: string | null
    row: Record<string, unknown>
    onDelete: () => Promise<void> | void
  }) => {
    mocks.overflow(props)
    return (
      <button
        type="button"
        data-testid={`overflow-${props.id}`}
        onClick={() => void props.onDelete()}
      >
        More
      </button>
    )
  },
}))

vi.mock('../components/context-menu/ContextMenuTarget', () => ({
  ContextMenuTarget: ({
    children,
    onMenu,
    'data-search-hit': dataSearchHit,
  }: {
    children: ReactNode
    onMenu: () => void
    'data-search-hit'?: string
  }) => (
    <div
      data-testid="session-target"
      data-search-hit={dataSearchHit}
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu()
      }}
    >
      {children}
    </div>
  ),
}))

vi.mock('../components/context-menu/ContextMenuProvider', () => ({
  useContextMenu: () => ({ openMenu: mocks.openMenu }),
}))

vi.mock('../components/context-menu/ObjectMenu', () => ({
  buildObjectMenuItems: (options: Record<string, unknown>) => {
    mocks.buildObjectMenuItems(options)
    return [
      { label: 'Open session', onClick: options.onOpen },
      { label: 'Copy title', onClick: options.onCopyText },
      { label: 'Delete session', onClick: options.onDelete },
    ]
  },
}))

vi.mock('../components/context-menu/WorkspaceMoveMenu', () => ({
  useWorkspaceMove: () => mocks.getMoveItems,
}))

vi.mock('../components/sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({
    openDetail: mocks.openDetail,
    confirmDelete: mocks.confirmDelete,
  }),
}))

vi.mock('../components/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => mocks.useWorkspace(),
  getStoredActiveWorkspaceId: () => {
    mocks.getStoredActiveWorkspaceId()
    return mocks.storedWorkspaceId
  },
  workspaceScopeId: mocks.workspaceScopeId,
}))

vi.mock('../lib/format', () => ({
  formatRelativeTime: mocks.formatRelativeTime,
}))

vi.mock('../lib/offline/agent-store', () => ({
  buildPendingAgentDelete: mocks.buildPendingAgentDelete,
  deleteLocalAgentSession: mocks.deleteLocalAgentSession,
  saveLocalAgentSession: mocks.saveLocalAgentSession,
}))

vi.mock('../server/agents', () => ({
  listAgentSessions: mocks.listAgentSessions,
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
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

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './_app.agents.index'

const sessionRow = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  userId: 'u1',
  workspaceId: null as string | null,
  title: 'Session title',
  harness: 'claude-code',
  status: 'active',
  isPinned: false,
  isPublic: false,
  updatedAt: '2025-06-14T00:00:00.000Z',
  ...overrides,
})

const targetFor = (id: string) =>
  document.querySelector(`[data-search-hit="agent_session:${id}"]`) as HTMLElement

const openMenuFor = (id: string) => {
  fireEvent.contextMenu(targetFor(id))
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
  mocks.loaderData = { signedIn: true, sessions: [], offline: false, fromServer: true }
  mocks.shellUser = { id: 'u1' }
  mocks.activeWorkspace = null
  mocks.storedWorkspaceId = 'personal'
  mocks.collectionRows = []
  mocks.mergedRows = []
  mocks.localRows = []
  mocks.cachedRows = []
  mocks.offline = false
  mocks.getShellState.mockReturnValue(null)
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.listAgentSessions.mockResolvedValue([sessionRow({ id: 'remote' })])
  mocks.useWorkspace.mockImplementation(() => ({ active: mocks.activeWorkspace }))
  mocks.useLocalFirstCollection.mockImplementation(() => ({
    rows: mocks.collectionRows,
    offline: mocks.offline,
  }))
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.getMoveItems.mockReturnValue([])
  mocks.mergeLocalRows.mockImplementation(() => mocks.mergedRows)
  mocks.deleteLocalAgentSession.mockResolvedValue(undefined)
  mocks.saveLocalAgentSession.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('agents index loader', () => {
  it('builds head and loads shell or server data', async () => {
    expect(Route.head()).toEqual({ kind: 'head', key: 'agents' })

    mocks.getShellState.mockReturnValueOnce(null)
    await expect(Route.loader()).resolves.toEqual({
      signedIn: false,
      sessions: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u1' } })
    await expect(Route.loader()).resolves.toEqual({
      signedIn: true,
      sessions: [],
      offline: false,
      fromServer: false,
    })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.listAgentSessions.mockResolvedValueOnce([sessionRow({ id: 'remote' })])
      await expect(Route.loader()).resolves.toEqual({
        signedIn: true,
        sessions: [sessionRow({ id: 'remote' })],
        offline: false,
        fromServer: true,
      })
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listAgentSessions.mockResolvedValueOnce([])
      await expect(Route.loader()).resolves.toMatchObject({ signedIn: false })
      mocks.listAgentSessions.mockRejectedValueOnce(new Error('offline'))
      await expect(Route.loader()).resolves.toEqual({
        signedIn: false,
        sessions: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('agents index page', () => {
  it('renders signed-out empty state and offline composer behavior', async () => {
    mocks.shellUser = null
    mocks.loaderData = { signedIn: false, sessions: [], offline: false, fromServer: false }
    const signedOut = render(<Route.component />)
    expect(screen.getByText('No agent sessions yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New session' })).not.toBeInTheDocument()
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-signed-in', 'false')
    signedOut.unmount()

    mocks.offline = true
    render(<Route.component />)
    expect(screen.getByRole('button', { name: 'New session' })).toBeInTheDocument()
  })

  it('builds collection options, scopes tabs, and sorts sessions', async () => {
    mocks.activeWorkspace = { id: 'w1', name: 'Workspace One' }
    mocks.storedWorkspaceId = 'stored'
    mocks.collectionRows = [sessionRow({ id: 'a', workspaceId: 'w1' })]
    mocks.mergedRows = [
      sessionRow({ id: 'older', title: 'Older', workspaceId: 'w1', updatedAt: '2025-01-01' }),
      sessionRow({ id: 'newer', title: 'Newer', workspaceId: 'w1', updatedAt: '2025-06-01' }),
      sessionRow({
        id: 'missing',
        title: 'Missing date',
        workspaceId: 'w1',
        updatedAt: undefined,
      }),
    ]
    const view = render(<Route.component />)

    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      fetchRemote: () => Promise<unknown>
      revalidateKey: string
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
    }
    await expect(options.fetchRemote()).resolves.toEqual([sessionRow({ id: 'remote' })])
    expect(options.revalidateKey).toBe('scope:w1')
    expect(options.hasScopedRows([sessionRow({ workspaceId: 'w1' })])).toBe(true)
    expect(options.hasScopedRows([sessionRow({ workspaceId: 'other' })])).toBe(false)
    expect(screen.getByRole('button', { name: 'Workspace One (3)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'personal (0)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'all (3)' })).toBeInTheDocument()

    mocks.collectionRows = [
      sessionRow({ id: 'missing-a', title: 'Missing date', workspaceId: 'w1', updatedAt: undefined }),
    ]
    mocks.mergedRows = [
      sessionRow({ id: 'missing-a', title: 'Missing date', workspaceId: 'w1', updatedAt: undefined }),
      sessionRow({ id: 'missing-b', workspaceId: 'w1', updatedAt: undefined }),
    ]
    view.rerender(<Route.component />)
    expect(screen.getByText('Missing date')).toBeInTheDocument()
  })

  it('filters scopes, switches tabs, and shows fallback empty states', () => {
    mocks.mergedRows = [
      sessionRow({ id: 'personal', title: 'Personal session', workspaceId: null }),
      sessionRow({ id: 'ws', title: 'Workspace session', workspaceId: 'w1' }),
    ]
    const view = render(<Route.component />)
    expect(screen.getByText('Personal session')).toBeInTheDocument()
    expect(screen.queryByText('Workspace session')).not.toBeInTheDocument()

    // Empty personal scope in an active workspace offers "Show all sessions".
    mocks.activeWorkspace = { id: 'w9', name: 'Other Workspace' }
    view.rerender(<Route.component />)
    expect(screen.getByText('No sessions in this workspace yet')).toBeInTheDocument()
    const showAll = screen.getByRole('button', { name: 'Show all sessions' })
    fireEvent.click(showAll)
    expect(screen.getByText('Personal session')).toBeInTheDocument()
    expect(screen.getByText('Workspace session')).toBeInTheDocument()

    // Personal scope when no workspace is active.
    mocks.activeWorkspace = null
    mocks.collectionRows = [sessionRow({ id: 'ws', title: 'Workspace session', workspaceId: 'w1' })]
    mocks.mergedRows = [sessionRow({ id: 'ws', title: 'Workspace session', workspaceId: 'w1' })]
    view.rerender(<Route.component />)
    fireEvent.click(screen.getByRole('button', { name: /personal \(0\)/ }))
    expect(screen.getByText('No personal sessions yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Show all sessions/ }))
    expect(screen.getByText('Workspace session')).toBeInTheDocument()

    // Workspace scope without an active workspace filters by having a workspace id.
    fireEvent.click(screen.getByRole('button', { name: /workspace \(1\)/ }))
    expect(screen.getByText('Workspace session')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /personal \(0\)/ }))
    expect(screen.getByText('No personal sessions yet')).toBeInTheDocument()
  })

  it('shows all-empty state for each scope when there are no sessions', () => {
    mocks.activeWorkspace = null
    mocks.mergedRows = []
    const view = render(<Route.component />)
    expect(screen.getByText('No personal sessions yet')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'workspace (0)' }))
    expect(screen.getByText('No sessions in this workspace yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show all sessions' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'all (0)' }))
    expect(screen.getByText('No agent sessions yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show all sessions' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'all (0)' })).toHaveClass(
      'bg-[var(--ob-primary)]',
    )
    expect(screen.getByRole('button', { name: 'workspace (0)' })).toHaveClass(
      'bg-[var(--ob-canvas)]',
    )
    view.unmount()
  })

  it('renders session cards, opens details, and runs composer controls', () => {
    mocks.activeWorkspace = { id: 'w1', name: 'Workspace One' }
    mocks.mergedRows = [
      sessionRow({
        id: 'pinned',
        title: 'Pinned session',
        workspaceId: 'w1',
        harness: undefined,
        isPinned: true,
        status: 'running',
      }),
      sessionRow({
        id: 'untitled',
        title: '',
        workspaceId: null,
        harness: 'codex',
        status: '',
      }),
    ]
    const view = render(<Route.component />)
    expect(screen.getByText('Pinned session')).toBeInTheDocument()
    expect(screen.queryByText('Untitled session')).not.toBeInTheDocument()
    expect(screen.getByText('running')).toBeInTheDocument()
    expect(screen.getByText('kylrix · rel:2025-06-14T00:00:00.000Z')).toBeInTheDocument()
    expect(document.querySelector('[data-search-hit="agent_session:pinned"] .lucide-pin')).not.toBeNull()
    expect(screen.getAllByTestId('sync-dot')).toHaveLength(1)

    // Workspace scope contains the pinned session.
    fireEvent.click(screen.getByText('Pinned session'))
    expect(mocks.openDetail).toHaveBeenCalledWith('agent', 'pinned')

    fireEvent.click(screen.getByRole('button', { name: /personal \(1\)/ }))
    expect(screen.getByText('Untitled session')).toBeInTheDocument()
    expect(screen.getByText('codex · rel:2025-06-14T00:00:00.000Z')).toBeInTheDocument()
    expect(document.querySelector('[data-search-hit="agent_session:untitled"] .lucide-pin')).toBeNull()
    expect(screen.getAllByTestId('sync-dot')).toHaveLength(1)
    fireEvent.click(screen.getByText('Untitled session'))
    expect(mocks.openDetail).toHaveBeenCalledWith('agent', 'untitled')
    expect(mocks.overflow).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', id: 'untitled', workspaceId: null }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-workspace', 'null')
    fireEvent.click(screen.getByRole('button', { name: 'Select session' }))
    expect(mocks.openDetail).toHaveBeenLastCalledWith('agent', 'new-id')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-signed-in', 'true')

    fireEvent.click(screen.getByRole('button', { name: /Workspace One \(1\)/ }))
    expect(mocks.overflow).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', id: 'pinned', workspaceId: 'w1' }),
    )
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-workspace', 'w1')

    // Workspace scope without an active workspace still passes null workspaceId.
    mocks.activeWorkspace = null
    mocks.collectionRows = [sessionRow({ id: 'ws', workspaceId: 'w1' })]
    mocks.mergedRows = [sessionRow({ id: 'ws', workspaceId: 'w1' })]
    view.rerender(<Route.component />)
    expect(screen.getByTestId('agent-composer')).toHaveAttribute('data-workspace', 'null')
  })

  it('opens session menu actions and copies title', async () => {
    mocks.activeWorkspace = { id: 'w1', name: 'Workspace One' }
    mocks.mergedRows = [
      sessionRow({ id: 's1', title: 'Named', workspaceId: 'w1', isPinned: true }),
      sessionRow({ id: 's2', title: '', workspaceId: null, isPinned: false }),
    ]
    render(<Route.component />)
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText
    fireEvent.click(screen.getByRole('button', { name: /all \(2\)/ }))

    const menu = openMenuFor('s1')
    expect(menu.title).toBe('Session: Named')
    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'agent',
      id: 's1',
      title: 'Named',
      row: expect.objectContaining({ id: 's1' }),
      sourceWorkspaceId: 'w1',
    })
    expect(mocks.buildObjectMenuItems).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'agent', title: 'Named', isPinned: true }),
    )
    menuItem(menu, 'Open session').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('agent', 's1')
    await menuItem(menu, 'Copy title').onClick()
    expect(writeText).toHaveBeenCalledWith('Named')

    const untitledMenu = openMenuFor('s2')
    expect(untitledMenu.title).toBe('Session: Untitled session')
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceWorkspaceId: null }),
    )
    menuItem(untitledMenu, 'Open session').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('agent', 's2')

    await act(async () => {
      menuItem(untitledMenu, 'Delete session').onClick()
    })
    const deleteArgs = mocks.confirmDelete.mock.calls.at(-1)![0] as {
      kind: string
      id: string
      title: string
      onConfirm: () => Promise<void>
    }
    expect(deleteArgs).toMatchObject({ kind: 'agent', id: 's2', title: 'Untitled session' })
    // Remove via the confirm callback hits the update/delete branch.
    await act(async () => {
      await deleteArgs.onConfirm()
    })
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2', pendingAction: 'delete' }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 's2', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
  })

  it('removes local-create sessions and handles delete/save failures', async () => {
    mocks.mergedRows = [
      sessionRow({
        id: 'local-new',
        title: 'Local New',
        localOnly: true,
        pendingAction: 'create',
      }),
      sessionRow({
        id: 'local-update',
        title: 'Local Update',
        localOnly: true,
        pendingAction: 'update',
      }),
    ]
    mocks.deleteLocalAgentSession.mockRejectedValueOnce(new Error('delete failed'))
    mocks.saveLocalAgentSession.mockRejectedValueOnce(new Error('save failed'))
    render(<Route.component />)

    await act(async () => {
      fireEvent.click(screen.getByTestId('overflow-local-new'))
    })
    expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('local-new')
    expect(mocks.cancelPending).toHaveBeenCalledWith('agent', 'local-new')
    expect(mocks.saveLocalAgentSession).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(screen.getByTestId('overflow-local-update'))
    })
    expect(mocks.buildPendingAgentDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'local-update' }),
    )
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'local-update', pendingAction: 'delete' }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 'local-update', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
  })

  it('covers workspace scope without active workspace in hasScopedRows', () => {
    mocks.activeWorkspace = null
    mocks.storedWorkspaceId = null
    mocks.mergedRows = [sessionRow({ id: 's1' })]
    render(<Route.component />)
    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
      revalidateKey: string
    }
    expect(options.revalidateKey).toBe('personal')
    expect(options.hasScopedRows([sessionRow({ workspaceId: 'w1' })])).toBe(true)
    expect(options.hasScopedRows([sessionRow({ workspaceId: null })])).toBe(false)
  })
})
