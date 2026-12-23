// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    forms: [] as Array<Record<string, unknown>>,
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
  listForms: vi.fn(),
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
  formatDateLabel: vi.fn((value: string) => `date:${value}`),
  isCiphertext: vi.fn((value: string) => value.startsWith('enc:')),
  buildPendingFormDelete: vi.fn((form: Record<string, unknown>) => ({
    ...form,
    pendingAction: 'delete',
  })),
  deleteLocalForm: vi.fn(),
  saveLocalForm: vi.fn(),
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

vi.mock('../components/forms/FormComposer', () => ({
  FormComposer: (props: {
    open: boolean
    onClose: () => void
    workspaceId: string | null
  }) => {
    mocks.composer(props)
    return (
      <div
        data-testid="form-composer"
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
      data-testid="form-card"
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
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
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

vi.mock('../lib/format', () => ({
  formatDateLabel: mocks.formatDateLabel,
  isCiphertext: mocks.isCiphertext,
}))

vi.mock('../lib/offline/form-store', () => ({
  buildPendingFormDelete: mocks.buildPendingFormDelete,
  deleteLocalForm: mocks.deleteLocalForm,
  saveLocalForm: mocks.saveLocalForm,
}))

vi.mock('../server/forms', () => ({
  listForms: mocks.listForms,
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

import { Route } from './_app.forms.index'

const formRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'f1',
  userId: 'u1',
  workspaceId: 'w1',
  title: 'Alpha',
  description: 'Form description',
  isClosed: false,
  isPublished: true,
  status: undefined,
  fieldCount: 1,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
  ...overrides,
})

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

const cardFor = (id: string) =>
  document.querySelector(`[data-search-hit="form:${id}"]`) as HTMLElement

const openMenuFor = (id: string) => {
  fireEvent.contextMenu(cardFor(id))
  const menu = mocks.openMenu.mock.calls.at(-1)?.[0] as {
    title: string
    items: Array<{ label: string; onClick: () => void | Promise<void> }>
  }
  return menu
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
  mocks.loaderData = { signedIn: true, forms: [], offline: false, fromServer: true }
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
  mocks.listForms.mockResolvedValue([formRow({ id: 'remote' })])
  mocks.itemMatchesWorkspaceScope.mockImplementation(
    (_active: unknown, _stored: unknown, workspaceId?: string | null) => workspaceId !== 'excluded',
  )
  mocks.useLocalFirstCollection.mockImplementation(() => ({ rows: mocks.collectionRows }))
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.getMoveItems.mockReturnValue([])
  mocks.mergeLocalRows.mockImplementation(() => mocks.mergedRows)
  mocks.deleteLocalForm.mockResolvedValue(undefined)
  mocks.saveLocalForm.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('forms index loader and search', () => {
  it('builds head and validates search values', () => {
    expect(Route.head()).toEqual({ kind: 'head', key: 'forms' })
    const validate = Route.validateSearch as (search: Record<string, unknown>) => {
      new?: boolean
    }
    expect(validate({ new: true })).toEqual({ new: true })
    expect(validate({ new: '1' })).toEqual({ new: true })
    expect(validate({ new: 'true' })).toEqual({ new: true })
    expect(validate({ new: '0' })).toEqual({ new: undefined })
    expect(validate({})).toEqual({ new: undefined })
  })

  it('loads shell state in browser and session/forms on server', async () => {
    mocks.getShellState.mockReturnValueOnce(null)
    await expect(Route.loader()).resolves.toEqual({
      signedIn: false,
      forms: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u1' } })
    await expect(Route.loader()).resolves.toEqual({
      signedIn: true,
      forms: [],
      offline: false,
      fromServer: false,
    })
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.listForms.mockResolvedValueOnce([formRow({ id: 'remote' })])
      await expect(Route.loader()).resolves.toEqual({
        signedIn: true,
        forms: [formRow({ id: 'remote' })],
        offline: false,
        fromServer: true,
      })

      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.listForms.mockResolvedValueOnce([])
      await expect(Route.loader()).resolves.toMatchObject({ signedIn: false })

      mocks.listForms.mockRejectedValueOnce(new Error('offline'))
      await expect(Route.loader()).resolves.toEqual({
        signedIn: false,
        forms: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('forms index page', () => {
  it('renders empty states, composer controls, and workspace collection options', async () => {
    mocks.search = { new: false }
    mocks.storedWorkspaceId = null
    render(<Route.component />)
    expect(screen.getByText('No forms yet')).toBeInTheDocument()
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'false')
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-workspace', 'null')

    const options = mocks.useLocalFirstCollection.mock.calls[0][0] as {
      fetchRemote: () => Promise<unknown>
      hasScopedRows: (rows: Array<Record<string, unknown>>) => boolean
      revalidateKey: string
    }
    await expect(options.fetchRemote()).resolves.toEqual([formRow({ id: 'remote' })])
    expect(options.revalidateKey).toBe('personal')
    expect(options.hasScopedRows([formRow({ workspaceId: 'excluded' })])).toBe(false)
    expect(options.hasScopedRows([formRow({ workspaceId: 'w1' })])).toBe(true)
    expect(mocks.getMoveItems).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Create Form' }))
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'false')
    expect(mocks.navigate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Create your first form' }))
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'true')
  })

  it('opens composer from search and navigates on close when search new is set', () => {
    mocks.search = { new: true }
    mocks.collectionRows = [formRow()]
    const view = render(<Route.component />)
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/forms',
      search: {},
      replace: true,
    })
    view.unmount()

    mocks.search = {}
    const rerendered = render(<Route.component />)
    expect(rerendered.getByTestId('form-composer')).toHaveAttribute('data-open', 'false')
  })

  it('reacts to search new changes and uses active workspace scope', () => {
    mocks.search = {}
    mocks.activeWorkspace = { id: 'w9' }
    mocks.collectionRows = [formRow()]
    const view = render(<Route.component />)
    const options = mocks.useLocalFirstCollection.mock.calls.at(-1)![0] as {
      revalidateKey: string
    }
    expect(options.revalidateKey).toBe('scope:w9')
    expect(mocks.workspaceScopeId).toHaveBeenCalledWith({ id: 'w9' })
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-workspace', 'scope:w9')
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'false')

    mocks.search = { new: true }
    view.rerender(<Route.component />)
    expect(screen.getByTestId('form-composer')).toHaveAttribute('data-open', 'true')
  })

  it('renders cards with status, encryption, metadata, and card interactions', () => {
    mocks.mergedRows = [
      formRow({ id: 'f1', title: 'Alpha', isPublished: true, fieldCount: 1 }),
      formRow({
        id: 'enc',
        title: 'enc:secret',
        description: '',
        isPublished: false,
        status: 'draft',
        fieldCount: 2,
        updatedAt: '',
      }),
      formRow({
        id: 'closed',
        title: '',
        description: '',
        isPublished: true,
        isClosed: true,
        fieldCount: 0,
        updatedAt: '2025-02-01',
      }),
      formRow({ id: 'hidden', workspaceId: 'excluded' }),
    ]
    render(<Route.component />)

    expect(screen.getAllByTestId('form-card')).toHaveLength(3)
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Encrypted form')).toBeInTheDocument()
    expect(screen.getByText('Encrypted form.')).toBeInTheDocument()
    expect(screen.getByText('Untitled Form')).toBeInTheDocument()
    expect(screen.getByText('No description provided.')).toBeInTheDocument()
    expect(screen.getByText('published')).toBeInTheDocument()
    expect(screen.getByText('draft')).toBeInTheDocument()
    expect(screen.getByText('closed')).toBeInTheDocument()
    expect(screen.getByText('1 field')).toBeInTheDocument()
    expect(screen.getAllByText('2 fields').length).toBeGreaterThan(0)
    expect(screen.getByText('0 fields')).toBeInTheDocument()
    expect(mocks.formatDateLabel).toHaveBeenCalledWith('2025-01-01T00:00:00.000Z')
    expect(screen.getAllByRole('button', { name: 'Manage sharing' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Share form' })).toBeInTheDocument()

    const card = cardFor('f1')
    fireEvent.click(card)
    expect(mocks.openDetail).toHaveBeenCalledWith('form', 'f1')

    fireEvent.keyDown(card, { key: 'a' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(card, { key: 'Enter' })
    fireEvent.keyDown(card, { key: ' ' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)

    // Bubbled keydown from an inner element is ignored.
    fireEvent.keyDown(within(cardFor('f1')).getByText('Edit'), { key: 'Enter' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)

    fireEvent.click(within(cardFor('f1')).getByRole('button', { name: 'Edit' }))
    expect(mocks.openDetail).toHaveBeenCalledTimes(4)

    fireEvent.click(within(cardFor('f1')).getByText('published'))
    expect(mocks.openDetail).toHaveBeenCalledTimes(4)
    fireEvent.click(within(cardFor('f1')).getByRole('button', { name: 'Manage sharing' }))
    expect(mocks.openDetail).toHaveBeenCalledTimes(4)
    expect(mocks.openShare).toHaveBeenCalled()
  })

  it('shares and updates form publish state for signed-in users', async () => {
    mocks.mergedRows = [
      formRow({ id: 'published', title: 'Published', isPublished: true, pendingAction: 'create' }),
      formRow({ id: 'draft', title: 'Draft', isPublished: false, pendingAction: 'update' }),
      formRow({ id: 'untitled', title: '', isPublished: false, pendingAction: 'create' }),
      formRow({
        id: 'with-fields',
        title: 'With fields',
        isPublished: false,
        pendingAction: 'create',
        fields: [{ id: 'field1' }],
      }),
    ]
    render(<Route.component />)
    expect(screen.getAllByRole('button', { name: 'Manage sharing' }).length).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Manage sharing' }))
    const publishedArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      title: string
      isPublic: boolean
      getShareUrl: () => Promise<string | null>
    }
    expect(publishedArgs.title).toBe('Published')
    expect(publishedArgs.isPublic).toBe(true)
    await expect(publishedArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/form/published`,
    )

    fireEvent.click(within(cardFor('untitled')).getByRole('button', { name: 'Share form' }))
    expect(mocks.openShare.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    // Draft without fields gets fields [] and update pending action.
    fireEvent.click(within(cardFor('draft')).getByRole('button', { name: 'Share form' }))
    const draftArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      getShareUrl: () => Promise<string | null>
      enableShare: () => Promise<string | null>
      disableShare: () => Promise<void>
    }
    await expect(draftArgs.getShareUrl()).resolves.toBe(
      `${window.location.origin}/form/draft`,
    )
    expect(mocks.saveLocalForm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'draft',
        fields: [],
        isPublished: true,
        status: 'published',
        pendingAction: 'update',
      }),
    )
    await expect(draftArgs.enableShare()).resolves.toContain('/form/draft')
    await act(async () => {
      await draftArgs.disableShare()
    })
    expect(mocks.saveLocalForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ isPublished: false, status: 'draft' }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('form', 'draft', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()

    // Create-pending form with existing fields preserves fields and create action.
    fireEvent.click(within(cardFor('with-fields')).getByRole('button', { name: 'Share form' }))
    const withFieldsArgs = mocks.openShare.mock.calls.at(-1)![0] as {
      enableShare: () => Promise<string | null>
    }
    await withFieldsArgs.enableShare()
    expect(mocks.saveLocalForm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fields: [{ id: 'field1' }],
        pendingAction: 'create',
      }),
    )
  })

  it('opens login when signed out instead of sharing', () => {
    mocks.shellUser = null
    mocks.mergedRows = [formRow({ id: 'f1', isPublished: false })]
    render(<Route.component />)
    fireEvent.click(screen.getByRole('button', { name: 'Share form' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.openShare).not.toHaveBeenCalled()
  })

  it('runs form context menu actions and delete paths', async () => {
    mocks.mergedRows = [
      formRow({
        id: 'local-new',
        title: 'Local New',
        description: 'Details',
        localOnly: true,
        pendingAction: 'create',
      }),
      formRow({
        id: 'local-update',
        title: 'Local Update',
        description: '',
        localOnly: true,
        pendingAction: 'update',
      }),
      formRow({
        id: 'cached',
        title: 'Cached',
        localOnly: true,
        cachedOnly: true,
        pendingAction: 'create',
      }),
      formRow({
        id: 'server',
        title: 'Server',
        workspaceId: null,
        localOnly: false,
        pendingAction: 'create',
      }),
      formRow({ id: 'untitled-menu', title: '' }),
    ]
    render(<Route.component />)
    const writeText = (navigator.clipboard as unknown as { writeText: ReturnType<typeof vi.fn> })
      .writeText

    const menu = openMenuFor('local-new')
    expect(menu.title).toBe('Form: Local New')
    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'form',
      id: 'local-new',
      title: 'Local New',
      row: mocks.mergedRows[0],
      sourceWorkspaceId: 'w1',
    })
    expect(menu.items.map((item) => item.label)).toEqual([
      'Open Form',
      'Copy Content',
      'Scoped keys',
      'Manage sharing',
      'Move form to trash',
    ])

    menuItem(menu, 'Open Form').onClick()
    expect(mocks.openDetail).toHaveBeenCalledWith('form', 'local-new')
    await menuItem(menu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Local New\n\nDetails')
    menuItem(menu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('form', 'local-new', 'Local New')
    menuItem(menu, 'Manage sharing').onClick()
    expect(mocks.openShare).toHaveBeenCalled()

    // Copy without description falls back to title.
    const noDescMenu = openMenuFor('local-update')
    await menuItem(noDescMenu, 'Copy Content').onClick()
    expect(writeText).toHaveBeenLastCalledWith('Local Update')

    // Empty title uses Untitled for menu and scoped keys.
    const untitledMenu = openMenuFor('untitled-menu')
    expect(untitledMenu.title).toBe('Form: Untitled')
    menuItem(untitledMenu, 'Scoped keys').onClick()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('form', 'untitled-menu', 'Untitled')
    const untitledDeleteMenu = openMenuFor('untitled-menu')
    await act(async () => {
      await menuItem(untitledDeleteMenu, 'Move form to trash').onClick()
    })
    expect(mocks.confirmDelete.mock.calls.at(-1)![0]).toMatchObject({ title: 'Untitled' })

    // Delete local create-pending form removes local row and cancels pending.
    const localMenu = openMenuFor('local-new')
    await act(async () => {
      await menuItem(localMenu, 'Move form to trash').onClick()
    })
    const localDelete = mocks.confirmDelete.mock.calls.at(-1)![0] as {
      kind: string
      id: string
      title: string
      onConfirm: () => Promise<void>
    }
    expect(localDelete).toMatchObject({ kind: 'form', id: 'local-new', title: 'Local New' })
    await act(async () => {
      await localDelete.onConfirm()
    })
    expect(mocks.deleteLocalForm).toHaveBeenCalledWith('local-new')
    expect(mocks.cancelPending).toHaveBeenCalledWith('form', 'local-new')

    // Other delete variants persist a pending delete and enqueue sync.
    for (const [id, title] of [
      ['local-update', 'Local Update'],
      ['cached', 'Cached'],
      ['server', 'Server'],
    ] as const) {
      mocks.deleteLocalForm.mockClear()
      mocks.cancelPending.mockClear()
      mocks.saveLocalForm.mockClear()
      const deleteMenu = openMenuFor(id)
      await act(async () => {
        await menuItem(deleteMenu, 'Move form to trash').onClick()
      })
      const args = mocks.confirmDelete.mock.calls.at(-1)![0] as {
        onConfirm: () => Promise<void>
      }
      await act(async () => {
        await args.onConfirm()
      })
      expect(mocks.deleteLocalForm).not.toHaveBeenCalled()
      expect(mocks.cancelPending).not.toHaveBeenCalled()
      expect(mocks.saveLocalForm).toHaveBeenCalledWith(
        expect.objectContaining({ id, title, pendingAction: 'delete' }),
      )
      expect(mocks.enqueuePending).toHaveBeenCalledWith('form', id, 'delete')
      expect(mocks.nudgeSync).toHaveBeenCalled()
    }
  })
})
