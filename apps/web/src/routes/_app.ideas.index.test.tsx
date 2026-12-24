// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    ideas: [] as Array<Record<string, unknown>>,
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
  listIdeas: vi.fn(),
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
  formatRelativeTime: vi.fn((value: string) => (value ? `rel:${value}` : null)),
  isCiphertext: vi.fn((value: string) => String(value).startsWith('enc:')),
  buildPendingIdeaDelete: vi.fn((idea: Record<string, unknown>) => ({
    ...idea,
    pendingAction: 'delete',
  })),
  buildPendingIdeaUpdate: vi.fn(
    (idea: Record<string, unknown>, patch: Record<string, unknown>) => ({ ...idea, ...patch }),
  ),
  deleteLocalIdea: vi.fn(),
  saveLocalIdea: vi.fn(),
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

vi.mock('../components/ideas/IdeaComposer', () => ({
  IdeaComposer: (props: {
    open: boolean
    onClose: () => void
    workspaceId: string | null
  }) => {
    mocks.composer(props)
    return (
      <div
        data-testid="idea-composer"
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
    title: ReactNode
    subtitle?: ReactNode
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
      <div data-testid="card-title">{title}</div>
      {subtitle ? <div data-testid="card-subtitle">{subtitle}</div> : null}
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
  formatRelativeTime: mocks.formatRelativeTime,
  isCiphertext: mocks.isCiphertext,
}))

vi.mock('../lib/offline/idea-store', () => ({
  buildPendingIdeaDelete: mocks.buildPendingIdeaDelete,
  buildPendingIdeaUpdate: mocks.buildPendingIdeaUpdate,
  deleteLocalIdea: mocks.deleteLocalIdea,
  saveLocalIdea: mocks.saveLocalIdea,
}))

vi.mock('../server/ideas', () => ({
  listIdeas: mocks.listIdeas,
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

import { Route } from './_app.ideas.index'

const ideaRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'i1',
  userId: 'u1',
  workspaceId: 'w1',
  title: 'Idea title',
  content: 'Idea content',
  summary: '',
  tags: [] as string[],
  isPinned: false,
  isPublic: true,
  isLocked: false,
  isEncrypted: false,
  updatedAt: '2025-06-14T00:00:00.000Z',
  ...overrides,
})

const cardFor = (id: string) =>
  document.querySelector(`[data-search-hit="idea:${id}"]`) as HTMLElement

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
  mocks.loaderData = { signedIn: true, ideas: [], offline: false, fromServer: true }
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
  mocks.listIdeas.mockResolvedValue([ideaRow({ id: 'remote' })])
  mocks.itemMatchesWorkspaceScope.mockImplementation(
    (_active: unknown, _stored: unknown, workspaceId?: string | null) => workspaceId !== 'excluded',
  )
  mocks.useLocalFirstCollection.mockImplementation(() => ({ rows: mocks.collectionRows }))
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.getMoveItems.mockReturnValue([])
  mocks.mergeLocalRows.mockImplementation(() => mocks.mergedRows)
  mocks.deleteLocalIdea.mockResolvedValue(undefined)
  mocks.saveLocalIdea.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('ideas index loader and search', () => {
  it('builds head and validates search values', () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'ideas' })
    const validate = (Route as any).validateSearch as (search: Record<string, unknown>) => {
      new?: boolean
    }
    expect(validate({ new: true })).toEqual({ new: true })
    expect(validate({ new: '1' })).toEqual({ new: true })
    expect(validate({ new: 'true' })).toEqual({ new: true })
    expect(validate({ new: '0' })).toEqual({ new: undefined })
    expect(validate({})).toEqual({ new: undefined })
  })

  it('loads shell state in browser and session/ideas on server', async () => {
    mocks.getShellState.mockReturnValueOnce(null)
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: false,
      ideas: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u1' } })
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: true,
      ideas: [],
      offline: false,
      fromServer: false,
    })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.listIdeas.mockResolvedValueOnce([ideaRow({ id: 'remote' })])
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: true,
        ideas: [ideaRow({ id: 'remote' })],
        offline: false,
        fromServer: true,
      })
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listIdeas.mockResolvedValueOnce([])
      await expect((Route as any).loader()).resolves.toMatchObject({ signedIn: false })
      mocks.listIdeas.mockRejectedValueOnce(new Error('offline'))
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: false,
        ideas: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('ideas index page', () => {
  it('renders empty state, composer controls, and workspace options', async () => {
    mocks.storedWorkspaceId = null
    render(<RouteComponent />)
    expect(screen.getByText('No ideas yet')).toBeInTheDocument()
    expect(screen.getByText('Start typing now to capture your first idea.')).toBeInTheDocument()
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-workspace', 'null')

    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      fetchRemote: () => Promise<unknown>
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
      revalidateKey: string
    }
    await expect(options.fetchRemote()).resolves.toEqual([ideaRow({ id: 'remote' })])
    expect(options.revalidateKey).toBe('personal')
    expect(options.hasScopedRows([ideaRow({ workspaceId: 'excluded' })])).toBe(false)
    expect(options.hasScopedRows([ideaRow({ workspaceId: 'w1' })])).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'New Idea' }))
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-open', 'false')
    expect(mocks.navigate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Create your first idea' }))
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-open', 'true')
  })

  it('opens composer from search, filters by tags, and handles empty tag states', () => {
    mocks.search = { new: true }
    mocks.mergedRows = [
      ideaRow({ id: 'one', title: 'One', tags: ['alpha', 'beta'] }),
      ideaRow({ id: 'two', title: 'Two', tags: ['beta'], isPinned: true }),
    ]
    const view = render(<RouteComponent />)
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-open', 'true')
    expect(screen.getByText('Pinned')).toBeInTheDocument()
    expect(screen.getByText('All Ideas (1)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/ideas',
      search: {},
      replace: true,
    })

    const tagButton = screen.getByRole('button', { name: 'alpha' })
    fireEvent.click(tagButton)
    expect(tagButton).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Clear/ })).toBeInTheDocument()
    expect(screen.getByText('One')).toBeInTheDocument()
    expect(screen.queryByText('Two')).not.toBeInTheDocument()

    fireEvent.click(tagButton)
    expect(tagButton).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: /Clear/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'beta' }))
    fireEvent.click(screen.getByRole('button', { name: /Clear/ }))
    expect(screen.queryByRole('button', { name: /Clear/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'beta' }))
    // Removing all scoped ideas while a tag is selected shows the tag-empty state.
    mocks.collectionRows = [ideaRow({ id: 'two' })]
    mocks.mergedRows = []
    view.rerender(<RouteComponent />)
    expect(screen.getByText('Nothing under this tag')).toBeInTheDocument()
    expect(screen.getByText('Try another tag or clear the filter.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create your first idea' })).not.toBeInTheDocument()
  })

  it('caps derived tags at sixteen and reacts to search changes', () => {
    mocks.search = {}
    mocks.activeWorkspace = { id: 'w9' }
    const manyTags = Array.from({ length: 17 }, (_, index) => `t${index + 1}`)
    mocks.mergedRows = [
      ideaRow({ id: 'many', tags: manyTags }),
      ideaRow({ id: 'dupe', tags: ['t1', 'extra'] }),
    ]
    const view = render(<RouteComponent />)
    const options = mocks.useLocalFirstCollection.mock.calls.at(-1)![0] as {
      revalidateKey: string
    }
    expect(options.revalidateKey).toBe('scope:w9')
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-workspace', 'scope:w9')
    expect(screen.getByRole('button', { name: 't16' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 't17' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'extra' })).not.toBeInTheDocument()

    mocks.search = { new: true }
    view.rerender(<RouteComponent />)
    expect(screen.getByTestId('idea-composer')).toHaveAttribute('data-open', 'true')
  })

  it('hides other users encrypted ideas in non-keychain workspaces', () => {
    mocks.activeWorkspace = { id: 'w9', keychainScope: false }
    mocks.mergedRows = [
      ideaRow({ id: 'other-encrypted', title: 'Secret Other', isEncrypted: true, userId: 'u2' }),
      ideaRow({ id: 'own-encrypted', title: 'Secret Own', isEncrypted: true, userId: 'u1' }),
      ideaRow({ id: 'other-plain', title: 'Plain Other', isEncrypted: false, userId: 'u2' }),
    ]
    render(<RouteComponent />)
    expect(cardFor('other-encrypted')).toBeNull()
    expect(cardFor('own-encrypted')).not.toBeNull()
    expect(cardFor('other-plain')).not.toBeNull()
    expect(screen.getByText('Plain Other')).toBeInTheDocument()
  })

  it('renders normal, locked, and encrypted ideas with excerpts and interactions', () => {
    mocks.mergedRows = [
      ideaRow({
        id: 'normal',
        title: 'Normal Idea',
        summary: 'Short summary',
        content: 'ignored content',
        tags: ['tag'],
        isPinned: true,
        isPublic: true,
        updatedAt: '2025-06-14',
      }),
      ideaRow({
        id: 'content',
        title: 'Content Idea',
        summary: '',
        content: '  Multi\n line   content ',
        isPublic: false,
        updatedAt: '',
      }),
      ideaRow({
        id: 'empty',
        title: '',
        summary: '',
        content: '',
        isPublic: false,
      }),
      ideaRow({
        id: 'locked',
        title: 'Locked Title',
        isLocked: true,
        isEncrypted: false,
        content: '',
        isPublic: false,
      }),
      ideaRow({
        id: 'encrypted',
        title: 'Encrypted Title',
        isEncrypted: true,
        content: 'secret',
        isPublic: false,
      }),
      ideaRow({
        id: 'locked-encrypted',
        title: 'Double',
        isLocked: true,
        isEncrypted: true,
        isPublic: false,
      }),
      ideaRow({
        id: 'cipher-title',
        title: 'enc:title',
        isEncrypted: false,
        content: 'plain',
        isPublic: false,
      }),
      ideaRow({
        id: 'cipher-content',
        title: 'Plain',
        isEncrypted: false,
        content: 'enc:content',
        isPublic: false,
      }),
      ideaRow({ id: 'hidden', workspaceId: 'excluded', isPublic: false }),
    ]
    render(<RouteComponent />)

    expect(screen.getAllByTestId('object-card')).toHaveLength(8)
    expect(screen.getByText('Normal Idea')).toBeInTheDocument()
    expect(screen.getByText('Short summary')).toBeInTheDocument()
    expect(screen.getByText('Content Idea')).toBeInTheDocument()
    expect(screen.getByText('Multi line content')).toBeInTheDocument()
    expect(screen.getAllByText('Untitled').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Locked Idea').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Encrypted Idea').length).toBeGreaterThanOrEqual(4)
    expect(screen.getByText('Protected with personal vault key. Click to unlock.')).toBeInTheDocument()
    expect(screen.getAllByText('Encrypted. Unlock to view its contents.').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByText('rel:2025-06-14')).toBeInTheDocument()
    expect(screen.getByText('Pinned')).toBeInTheDocument()
    expect(screen.getByText('All Ideas (7)')).toBeInTheDocument()
    expect(screen.getByText('Manage sharing')).toBeInTheDocument()
    expect(screen.getAllByText('Share idea').length).toBe(7)
    expect(cardFor('normal')).toHaveAttribute('data-title-class', '')
    expect(cardFor('locked')).toHaveAttribute(
      'data-title-class',
      'flex min-w-0 items-center gap-1.5',
    )
    expect(cardFor('empty').querySelector('p')).toBeNull()
    expect(
      JSON.parse(screen.getAllByTestId('card-meta')[0].getAttribute('data-props') ?? '{}'),
    ).toEqual({ tags: ['tag'] })

    fireEvent.click(cardFor('normal'))
    expect(mocks.openDetail).toHaveBeenCalledWith('idea', 'normal')

    fireEvent.contextMenu(cardFor('normal'))
    expect(mocks.openMenu).toHaveBeenCalled()
    fireEvent.click(within(cardFor('normal')).getByRole('button', { name: 'Long press' }))
    expect(mocks.openMenu).toHaveBeenCalledTimes(2)

    fireEvent.click(within(cardFor('normal')).getByRole('button', { name: 'Manage sharing' }))
    expect(mocks.openShare).toHaveBeenCalled()
  })

  it('shares and updates idea publish state for signed-in users', async () => {
    mocks.mergedRows = [
      ideaRow({ id: 'published', title: 'Published', isPublic: true }),
      ideaRow({ id: 'draft', title: 'Draft', isPublic: false }),
      ideaRow({ id: 'untitled', title: '', isPublic: false }),
    ]
    render(<RouteComponent />)

    fireEvent.click(within(cardFor('published')).getByRole('button', { name: 'Manage sharing' }))
    const publishedArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      title: string
      isPublic: boolean
      getShareUrl: () => Promise<string | null>
    }
    expect(publishedArgs.title).toBe('Published')
    expect(publishedArgs.isPublic).toBe(true)
    await expect(publishedArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/idea/published`,
    )

    fireEvent.click(within(cardFor('untitled')).getByRole('button', { name: 'Share idea' }))
    expect(mocks.openShare.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    fireEvent.click(within(cardFor('draft')).getByRole('button', { name: 'Share idea' }))
    const draftArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      getShareUrl: () => Promise<string | null>
      enableShare: () => Promise<string | null>
      disableShare: () => Promise<void>
    }
    await expect(draftArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/idea/draft`,
    )
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draft' }),
      { isPublic: true },
    )
    expect(mocks.saveLocalIdea).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft', isPublic: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'draft', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    await expect(draftArgs.enableShare()).resolves.toContain('/idea/draft')
    await act(async () => {
      await draftArgs.disableShare()
    })
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'draft' }),
      { isPublic: false },
    )
  })

  it('opens login for share and pin actions when signed out', () => {
    mocks.shellUser = null
    mocks.mergedRows = [ideaRow({ id: 'i1', isPublic: false })]
    render(<RouteComponent />)
    fireEvent.click(screen.getByRole('button', { name: 'Share idea' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.openShare).not.toHaveBeenCalled()

    const menu = screen.getByRole('button', { name: 'Long press' })
    fireEvent.click(menu)
    const openMenu = mocks.openMenu.mock.calls.at(-1)![0] as {
      items: Array<{ label: string; onClick: () => void | Promise<void> }>
    }
    menuItem(openMenu, 'Pin to top').onClick()
    expect(mocks.openLogin).toHaveBeenCalledTimes(2)
  })

  it('runs idea context menu actions, pin toggles, and delete paths', async () => {
    mocks.mergedRows = [
      ideaRow({
        id: 'local-new',
        title: 'Local New',
        content: 'Body',
        localOnly: true,
        pendingAction: 'create',
      }),
      ideaRow({
        id: 'encrypted',
        title: 'Secret',
        content: 'Body',
        isEncrypted: true,
        isPinned: true,
        localOnly: true,
        pendingAction: 'update',
      }),
      ideaRow({
        id: 'locked',
        title: 'Locked',
        content: 'Body',
        isLocked: true,
        localOnly: false,
        pendingAction: 'create',
      }),
      ideaRow({
        id: 'cached',
        title: 'Cached',
        localOnly: true,
        cachedOnly: true,
        pendingAction: 'create',
      }),
      ideaRow({
        id: 'server',
        title: 'Server',
        workspaceId: null,
        localOnly: false,
        pendingAction: 'create',
      }),
      ideaRow({ id: 'untitled-menu', title: '' }),
    ]
    render(<RouteComponent />)
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText

    const menu = openMenuFor('local-new')
    expect(menu.title).toBe('Idea: Local New')
    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'idea',
      id: 'local-new',
      title: 'Local New',
      row: mocks.mergedRows[0],
      sourceWorkspaceId: 'w1',
    })
    expect(menu.items.map((item) => item.label)).toEqual([
      'Open Idea',
      'Copy Content',
      'Scoped keys',
      'Pin to top',
      'Manage sharing',
      'Move idea to trash',
    ])

    menuItem(menu, 'Open Idea').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('idea', 'local-new')
    await menuItem(menu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Local New\n\nBody')
    menuItem(menu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('idea', 'local-new', 'Local New')
    menuItem(menu, 'Manage sharing').onClick()
    expect(mocks.openShare).toHaveBeenCalled()

    await act(async () => {
      await menuItem(menu, 'Pin to top').onClick()
    })
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'local-new' }),
      { isPinned: true },
    )
    expect(mocks.saveLocalIdea).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'local-new', isPinned: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'local-new', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()

    const encryptedMenu = openMenuFor('encrypted')
    expect(encryptedMenu.items.map((item) => item.label)).toContain('Unpin')
    await menuItem(encryptedMenu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Secret')
    await act(async () => {
      await menuItem(encryptedMenu, 'Unpin').onClick()
    })
    expect(mocks.buildPendingIdeaUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'encrypted' }),
      { isPinned: false },
    )

    const lockedMenu = openMenuFor('locked')
    await menuItem(lockedMenu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Locked')

    const untitledMenu = openMenuFor('untitled-menu')
    expect(untitledMenu.title).toBe('Idea: Untitled')
    menuItem(untitledMenu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('idea', 'untitled-menu', 'Untitled')
    const untitledDeleteMenu = openMenuFor('untitled-menu')
    await act(async () => {
      await menuItem(untitledDeleteMenu, 'Move idea to trash').onClick()
    })
    expect(mocks.confirmDelete.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    const localMenu = openMenuFor('local-new')
    await act(async () => {
      await menuItem(localMenu, 'Move idea to trash').onClick()
    })
    const localDelete = mocks.confirmDelete.mock.calls.at(-1)![0] as {
      kind: string
      id: string
      title: string
      onConfirm: () => Promise<void>
    }
    expect(localDelete).toMatchObject({ kind: 'idea', id: 'local-new', title: 'Local New' })
    await act(async () => {
      await localDelete.onConfirm()
    })
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('local-new')
    expect(mocks.cancelPending).toHaveBeenCalledWith('idea', 'local-new')

    for (const [id, title] of [
      ['encrypted', 'Secret'],
      ['locked', 'Locked'],
      ['cached', 'Cached'],
      ['server', 'Server'],
    ] as const) {
      mocks.deleteLocalIdea.mockClear()
      mocks.cancelPending.mockClear()
      mocks.saveLocalIdea.mockClear()
      const deleteMenu = openMenuFor(id)
      await act(async () => {
        await menuItem(deleteMenu, 'Move idea to trash').onClick()
      })
      const args = mocks.confirmDelete.mock.calls.at(-1)![0] as {
        onConfirm: () => Promise<void>
      }
      await act(async () => {
        await args.onConfirm()
      })
      expect(mocks.deleteLocalIdea).not.toHaveBeenCalled()
      expect(mocks.cancelPending).not.toHaveBeenCalled()
      expect(mocks.saveLocalIdea).toHaveBeenCalledWith(
        expect.objectContaining({ id, title, pendingAction: 'delete' }),
      )
      expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', id, 'delete')
      expect(mocks.nudgeSync).toHaveBeenCalled()
    }
  })
})
