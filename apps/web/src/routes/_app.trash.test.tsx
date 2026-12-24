// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    items: [] as any[],
    offline: false,
    fromServer: false,
  },
  shellUser: { id: 'u1' } as { id: string } | null,
  mek: null as Uint8Array | null,
  ensureVaultReadyForUse: vi.fn(),
  requireVaultUnlocked: vi.fn(),
  resolveScopeKey: vi.fn(),
  routerInvalidate: vi.fn(),
  onlineTick: 0,
  collectionRows: null as any[] | null,
  collectionOffline: null as boolean | null,
  collectionOptions: null as any,
  setRows: vi.fn(),
  refresh: vi.fn(),
  subscribeCallback: null as ((change: any) => void) | null,
  unsubscribe: vi.fn(),
  flushPendingTrashRestores: vi.fn(),
  queueTrashRestore: vi.fn(),
  settleTrashRestore: vi.fn(),
  flushPendingNow: vi.fn(),
  deleteLocalEvent: vi.fn(),
  listLocalEvents: vi.fn(),
  restoreLocalEvent: vi.fn(),
  deleteLocalForm: vi.fn(),
  listLocalForms: vi.fn(),
  restoreLocalForm: vi.fn(),
  deleteLocalGoal: vi.fn(),
  listLocalGoals: vi.fn(),
  restoreLocalGoal: vi.fn(),
  deleteLocalIdea: vi.fn(),
  listLocalIdeas: vi.fn(),
  restoreLocalIdea: vi.fn(),
  deleteLocalFlow: vi.fn(),
  listLocalFlows: vi.fn(),
  restoreLocalFlow: vi.fn(),
  deleteLocalAgentSession: vi.fn(),
  listLocalAgentSessions: vi.fn(),
  restoreLocalAgentSession: vi.fn(),
  deleteLocalTotpItem: vi.fn(),
  listLocalTotpItems: vi.fn(),
  restoreLocalTotpItem: vi.fn(),
  deleteLocalVaultItem: vi.fn(),
  listLocalVaultItems: vi.fn(),
  saveLocalVaultItem: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  removeTrashCacheItem: vi.fn(),
  unsealVaultRow: vi.fn(),
  unsealFields: vi.fn(),
  parseMetadataObject: vi.fn((value: string | null) => (value ? JSON.parse(value) : {})),
  readWrappedDek: vi.fn(() => 'dek'),
  parseWorkspaceObjectKeyMeta: vi.fn((_meta: string | null) => null as any),
  workspaceObjectAadsForMeta: vi.fn(() => ({ dataAad: 'data-aad', dekAad: 'dek-aad' })),
  getCurrentSession: vi.fn(),
  getShellState: vi.fn(),
  listTrash: vi.fn(),
  purgeTrashItem: vi.fn(),
  formatRelativeTime: vi.fn((value: string) => `rel:${value}`),
  staticPageHead: vi.fn((name: string) => ({ head: name })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
  }),
  useRouter: () => ({ invalidate: mocks.routerInvalidate }),
}))

vi.mock('../lib/site-meta', () => ({ staticPageHead: mocks.staticPageHead }))

vi.mock('../components/shell/PageHeader', () => ({
  PageHeader: ({ title, description }: { title: string; description: string }) => (
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
  EmptyState: ({ title, description, action }: any) => (
    <div data-testid="empty-state">
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  ),
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/vault/VaultSession', () => ({
  useVaultSession: () => ({
    mek: mocks.mek,
    ensureVaultReadyForUse: mocks.ensureVaultReadyForUse,
    requireVaultUnlocked: mocks.requireVaultUnlocked,
    resolveScopeKey: mocks.resolveScopeKey,
  }),
}))

vi.mock('../lib/format', () => ({ formatRelativeTime: mocks.formatRelativeTime }))

vi.mock('../lib/offline/trash-restore-queue', () => ({
  flushPendingTrashRestores: mocks.flushPendingTrashRestores,
  queueTrashRestore: mocks.queueTrashRestore,
  settleTrashRestore: mocks.settleTrashRestore,
}))

vi.mock('../lib/offline/event-store', () => ({
  deleteLocalEvent: mocks.deleteLocalEvent,
  listLocalEvents: mocks.listLocalEvents,
  restoreLocalEvent: mocks.restoreLocalEvent,
}))
vi.mock('../lib/offline/form-store', () => ({
  deleteLocalForm: mocks.deleteLocalForm,
  listLocalForms: mocks.listLocalForms,
  restoreLocalForm: mocks.restoreLocalForm,
}))
vi.mock('../lib/offline/goal-store', () => ({
  deleteLocalGoal: mocks.deleteLocalGoal,
  listLocalGoals: mocks.listLocalGoals,
  restoreLocalGoal: mocks.restoreLocalGoal,
}))
vi.mock('../lib/offline/idea-store', () => ({
  deleteLocalIdea: mocks.deleteLocalIdea,
  listLocalIdeas: mocks.listLocalIdeas,
  restoreLocalIdea: mocks.restoreLocalIdea,
}))
vi.mock('../lib/offline/flow-store', () => ({
  deleteLocalFlow: mocks.deleteLocalFlow,
  listLocalFlows: mocks.listLocalFlows,
  restoreLocalFlow: mocks.restoreLocalFlow,
}))
vi.mock('../lib/offline/agent-store', () => ({
  deleteLocalAgentSession: mocks.deleteLocalAgentSession,
  listLocalAgentSessions: mocks.listLocalAgentSessions,
  restoreLocalAgentSession: mocks.restoreLocalAgentSession,
}))
vi.mock('../lib/offline/totp-store', () => ({
  deleteLocalTotpItem: mocks.deleteLocalTotpItem,
  listLocalTotpItems: mocks.listLocalTotpItems,
  restoreLocalTotpItem: mocks.restoreLocalTotpItem,
}))
vi.mock('../lib/offline/vault-store', () => ({
  deleteLocalVaultItem: mocks.deleteLocalVaultItem,
  listLocalVaultItems: mocks.listLocalVaultItems,
  saveLocalVaultItem: mocks.saveLocalVaultItem,
}))

vi.mock('../lib/offline/store', () => ({
  subscribeLocalChanges: (callback: (change: any) => void) => {
    mocks.subscribeCallback = callback
    return mocks.unsubscribe
  },
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/trash-cache', () => ({
  removeTrashCacheItem: mocks.removeTrashCacheItem,
}))

vi.mock('../lib/vault-crypto', () => ({
  TOTP_FIELDS: ['issuer', 'accountName', 'url', 'secretKey'],
  unsealFields: mocks.unsealFields,
  unsealVaultRow: mocks.unsealVaultRow,
}))

vi.mock('../lib/vault-share', () => ({
  parseMetadataObject: mocks.parseMetadataObject,
  readWrappedDek: mocks.readWrappedDek,
}))

vi.mock('../lib/workspace-keys', () => ({
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  workspaceObjectAadsForMeta: mocks.workspaceObjectAadsForMeta,
}))

vi.mock('../lib/offline/online', () => ({
  useOnlineTick: () => mocks.onlineTick,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../lib/local-first/collection', () => ({
  useLocalFirstCollection: (options: any) => {
    mocks.collectionOptions = options
    return {
      rows: mocks.collectionRows ?? options.initialRows,
      setRows: mocks.setRows,
      offline: mocks.collectionOffline ?? options.initialOffline,
      refresh: mocks.refresh,
    }
  },
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: () => ({ user: mocks.shellUser }),
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../server/trash', () => ({
  listTrash: mocks.listTrash,
  purgeTrashItem: mocks.purgeTrashItem,
}))

vi.mock('../lib/local-first/sync', () => ({
  flushPendingNow: mocks.flushPendingNow,
}))

import { Route } from './_app.trash'

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const waitLocalReload = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60))
  })
  await flush()
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const makeItem = (overrides: Record<string, any> = {}) => ({
  kind: 'idea',
  id: 'i1',
  title: 'Trashed idea',
  deletedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const resetDefaults = () => {
  mocks.loaderData = {
    signedIn: true,
    items: [],
    offline: false,
    fromServer: false,
  }
  mocks.shellUser = { id: 'u1' }
  mocks.mek = null
  mocks.onlineTick = 0
  mocks.collectionRows = null
  mocks.collectionOffline = null
  mocks.collectionOptions = null
  mocks.subscribeCallback = null

  mocks.ensureVaultReadyForUse.mockReset().mockResolvedValue(undefined)
  mocks.requireVaultUnlocked.mockReset().mockImplementation((_message: string, cb: () => void) => cb())
  mocks.resolveScopeKey.mockReset().mockResolvedValue({ key: new Uint8Array([1, 2, 3]) })
  mocks.routerInvalidate.mockReset().mockResolvedValue(undefined)
  mocks.setRows.mockReset().mockImplementation((rows: any[]) => {
    mocks.collectionRows = rows
  })
  mocks.refresh.mockReset()
  mocks.unsubscribe.mockReset()
  mocks.flushPendingTrashRestores.mockReset().mockResolvedValue(0)
  mocks.queueTrashRestore.mockReset().mockResolvedValue(undefined)
  mocks.settleTrashRestore.mockReset().mockResolvedValue(undefined)
  mocks.flushPendingNow.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalEvent.mockReset().mockResolvedValue(undefined)
  mocks.listLocalEvents.mockReset().mockResolvedValue([])
  mocks.restoreLocalEvent.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalForm.mockReset().mockResolvedValue(undefined)
  mocks.listLocalForms.mockReset().mockResolvedValue([])
  mocks.restoreLocalForm.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalGoal.mockReset().mockResolvedValue(undefined)
  mocks.listLocalGoals.mockReset().mockResolvedValue([])
  mocks.restoreLocalGoal.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalIdea.mockReset().mockResolvedValue(undefined)
  mocks.listLocalIdeas.mockReset().mockResolvedValue([])
  mocks.restoreLocalIdea.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalFlow.mockReset().mockResolvedValue(undefined)
  mocks.listLocalFlows.mockReset().mockResolvedValue([])
  mocks.restoreLocalFlow.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.listLocalAgentSessions.mockReset().mockResolvedValue([])
  mocks.restoreLocalAgentSession.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalTotpItem.mockReset().mockResolvedValue(undefined)
  mocks.listLocalTotpItems.mockReset().mockResolvedValue([])
  mocks.restoreLocalTotpItem.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalVaultItem.mockReset().mockResolvedValue(undefined)
  mocks.listLocalVaultItems.mockReset().mockResolvedValue([])
  mocks.saveLocalVaultItem.mockReset().mockResolvedValue(undefined)
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.removeTrashCacheItem.mockReset().mockResolvedValue(undefined)
  mocks.unsealVaultRow.mockReset().mockResolvedValue({})
  mocks.unsealFields.mockReset().mockResolvedValue({})
  mocks.parseMetadataObject.mockReset().mockImplementation((value: string | null) => (value ? JSON.parse(value) : {}))
  mocks.readWrappedDek.mockReset().mockReturnValue('dek')
  mocks.parseWorkspaceObjectKeyMeta.mockReset().mockReturnValue(null)
  mocks.workspaceObjectAadsForMeta.mockReset().mockReturnValue({ dataAad: 'data-aad', dekAad: 'dek-aad' })
  mocks.getCurrentSession.mockReset().mockResolvedValue({ id: 'u1' })
  mocks.getShellState.mockReset().mockReturnValue({ user: { id: 'u1' } })
  mocks.listTrash.mockReset().mockResolvedValue([])
  mocks.purgeTrashItem.mockReset().mockResolvedValue(undefined)
  mocks.formatRelativeTime.mockReset().mockImplementation((value: string) => `rel:${value}`)
  mocks.staticPageHead.mockReset().mockImplementation((name: string) => ({ head: name }))
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
})

describe('trash loader and head', () => {
  it('loads browser shell data, server trash data, and falls back offline', async () => {
    expect((Route as any).head()).toEqual({ head: 'trash' })
    expect(await (Route as any).loader()).toEqual({
      signedIn: true,
      items: [],
      offline: false,
      fromServer: false,
    })
    mocks.getShellState.mockReturnValueOnce(null)
    expect(await (Route as any).loader()).toMatchObject({ signedIn: false })

    vi.stubGlobal('window', undefined)
    try {
      const items = [makeItem()]
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
      mocks.listTrash.mockResolvedValueOnce(items)
      expect(await (Route as any).loader()).toEqual({
        signedIn: true,
        items,
        offline: false,
        fromServer: true,
      })
      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      expect(await (Route as any).loader()).toEqual({
        signedIn: false,
        items: [],
        offline: true,
        fromServer: false,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('trash page rendering and local trash listing', () => {
  it('renders remote items, filters by category, counts kinds, and handles empty states', async () => {
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({ kind: 'idea', id: 'i1', title: 'Idea one', deletedAt: '2026-01-01' }),
        makeItem({ kind: 'goal', id: 'g1', title: 'Goal one', deletedAt: '2026-01-02' }),
        makeItem({ kind: 'event', id: 'e1', title: 'Event one', deletedAt: '2026-01-03' }),
        makeItem({ kind: 'flow', id: 'f1', title: 'Flow one', deletedAt: '2026-01-04' }),
        makeItem({ kind: 'vault', id: 'v1', title: 'Vault one', deletedAt: '2026-01-05' }),
        makeItem({ kind: 'totp', id: 't1', title: 'Code one', deletedAt: '2026-01-06' }),
        makeItem({ kind: 'agent', id: 'a1', title: 'Agent one', deletedAt: '2026-01-07' }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Trash' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /All/ })).toHaveTextContent('7')
    expect(screen.getByRole('tab', { name: /Ideas/ })).toHaveTextContent('1')
    expect(screen.getByRole('tab', { name: /Forms/ })).toHaveTextContent('0')
    expect(screen.getByText('Idea one')).toBeInTheDocument()
    expect(screen.getByText(/Idea · deleted rel:2026-01-01/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Restore' })).toHaveLength(7)

    fireEvent.click(screen.getByRole('tab', { name: /Ideas/ }))
    expect(screen.getByText('Idea one')).toBeInTheDocument()
    expect(screen.queryByText('Goal one')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Forms/ }))
    expect(screen.getByRole('heading', { name: 'No forms in trash' })).toBeInTheDocument()
    expect(screen.getByText('Items of this type you delete will appear here.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /All/ }))
    expect(screen.getByText('Goal one')).toBeInTheDocument()
    view.unmount()

    mocks.loaderData = { ...mocks.loaderData, items: [] }
    const signedInEmpty = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Trash is empty' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
    signedInEmpty.unmount()

    mocks.shellUser = null
    mocks.loaderData = { ...mocks.loaderData, signedIn: false }
    const signedOutEmpty = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('heading', { name: 'Nothing waiting in trash' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    signedOutEmpty.unmount()
  })

  it('disables restore or purge actions when signed out without local ownership', async () => {
    mocks.shellUser = null
    mocks.loaderData = {
      signedIn: false,
      items: [makeItem({ id: 'locked', title: 'Locked item' })],
      offline: false,
      fromServer: false,
    }
    const view = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Restore' })).toHaveAttribute(
      'title',
      'Sign in to restore this item',
    )
    expect(screen.getByRole('button', { name: 'Delete forever' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete forever' })).toHaveAttribute(
      'title',
      'Sign in and reconnect to delete this for good',
    )
    view.unmount()

    mocks.loaderData = {
      ...mocks.loaderData,
      items: [makeItem({ id: 'local-item', local: true })],
    }
    const localView = render(<RouteComponent />)
    await flush()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Delete forever' })).toBeDisabled()
    localView.unmount()
  })

  it('merges local pending deletes with remote rows and fallbacks', async () => {
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({ kind: 'idea', id: 'shared', title: 'Remote idea', deletedAt: '2026-01-01' }),
        makeItem({ kind: 'event', id: 'remote', title: 'Remote event', deletedAt: '2026-01-09' }),
      ],
      offline: false,
      fromServer: true,
    }
    mocks.listLocalIdeas.mockResolvedValue([
      { id: 'shared', title: 'Local override', updatedAt: '2026-02-01', pendingDelete: true },
      { id: 'kept', title: 'Kept idea', pendingDelete: false },
    ])
    mocks.listLocalGoals.mockResolvedValue([
      { id: 'goal1', title: '', updatedAt: '2026-01-02', pendingDelete: true },
      { id: 'goal2', title: 'Kept goal', pendingDelete: false },
    ])
    mocks.listLocalEvents.mockResolvedValue([
      { id: 'event1', title: '', updatedAt: '2026-01-03', pendingDelete: true },
      { id: 'event2', title: 'Kept event', pendingDelete: false },
    ])
    mocks.listLocalForms.mockResolvedValue([
      { id: 'form1', title: '', updatedAt: '2026-01-04', pendingDelete: true },
      { id: 'form2', title: 'Kept form', pendingDelete: false },
    ])
    mocks.listLocalFlows.mockResolvedValue([
      {
        id: 'flow1',
        name: '',
        updatedAt: undefined,
        pendingDelete: true,
        pendingAction: 'create',
      },
      { id: 'flow2', name: 'Named flow', updatedAt: '2026-01-05', pendingDelete: true },
      { id: 'flow3', name: 'Kept flow', pendingDelete: false },
    ])
    mocks.listLocalAgentSessions.mockResolvedValue([
      { id: 'agent1', title: 'Named agent', updatedAt: undefined, pendingDelete: true },
      { id: 'agent2', title: '', updatedAt: '2026-01-06', pendingDelete: true },
      { id: 'agent3', title: 'Kept agent', pendingDelete: false },
    ])
    mocks.listLocalVaultItems.mockResolvedValue([
      {
        id: 'vault1',
        type: 'password',
        name: 'Saved login',
        updatedAt: '2026-01-07',
        pendingKind: 'delete',
      },
      { id: 'vault2', type: '', itemType: 'note', name: '', updatedAt: '2026-01-08', pendingKind: 'delete' },
      { id: 'vault3', name: 'Other', updatedAt: '2026-01-08', pendingKind: 'delete' },
      { id: 'vault4', name: 'Kept', pendingKind: 'update' },
    ])
    mocks.listLocalTotpItems.mockResolvedValue([
      { id: 'totp1', account: '', updatedAt: '2026-01-09', pendingKind: 'delete' },
      { id: 'totp2', account: 'Person', updatedAt: '2026-01-10', pendingKind: 'delete' },
      { id: 'totp3', account: 'Kept', pendingKind: 'update' },
    ])
    const view = render(<RouteComponent />)
    await flush()
    await waitLocalReload()
    expect(screen.queryByText('Remote idea')).not.toBeInTheDocument()
    expect(screen.getByText('Local override')).toBeInTheDocument()
    for (const label of [
      'Remote event',
      'Untitled goal',
      'Untitled event',
      'Untitled form',
      'Untitled flow',
      'Named flow',
      'Named agent',
      'Untitled session',
      'Encrypted password',
      'Encrypted note',
      'Encrypted item',
      'Untitled authenticator',
      'Person',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(mocks.formatRelativeTime).toHaveBeenCalledWith('')
    expect(view.getByText('Named flow').closest('li')).toHaveTextContent('Flow · deleted rel:2026-01-05')
    view.unmount()
  })
})


describe('trash local subscriptions and pending restore flushing', () => {
  it('debounces local store changes, ignores unrelated stores, and unsubscribes on unmount', async () => {
    const view = render(<RouteComponent />)
    await flush()
    await waitLocalReload()
    expect(mocks.subscribeCallback).not.toBeNull()
    expect(mocks.listLocalIdeas).toHaveBeenCalledTimes(1)
    mocks.listLocalIdeas.mockClear()

    act(() => mocks.subscribeCallback?.({ store: 'notes' }))
    await waitLocalReload()
    expect(mocks.listLocalIdeas).not.toHaveBeenCalled()

    act(() => {
      mocks.subscribeCallback?.({ store: 'ideas' })
      mocks.subscribeCallback?.({ store: 'goals' })
    })
    await waitLocalReload()
    expect(mocks.listLocalIdeas).toHaveBeenCalledTimes(1)

    mocks.listLocalIdeas.mockClear()
    act(() => mocks.subscribeCallback?.({ store: 'ideas' }))
    view.unmount()
    expect(mocks.unsubscribe).toHaveBeenCalled()
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(mocks.listLocalIdeas).not.toHaveBeenCalled()
  })

  it('skips late local trash updates after unmount', async () => {
    const pending = deferred<any[]>()
    mocks.listLocalIdeas.mockReturnValue(pending.promise)
    const view = render(<RouteComponent />)
    await flush()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    view.unmount()
    pending.resolve([{ id: 'late', title: 'Late', updatedAt: '2026-01-01', pendingDelete: true }])
    await flush()
  })

  it('flushes pending trash restores only while mounted, signed in, and online', async () => {
    const first = render(<RouteComponent />)
    await flush()
    expect(mocks.flushPendingTrashRestores).toHaveBeenCalledTimes(1)
    expect(mocks.flushPendingNow).not.toHaveBeenCalled()
    first.unmount()

    mocks.flushPendingTrashRestores.mockResolvedValueOnce(2)
    const second = render(<RouteComponent />)
    await flush()
    expect(mocks.flushPendingNow).toHaveBeenCalledTimes(1)
    expect(mocks.refresh).toHaveBeenCalledWith(true)
    second.unmount()

    const pendingRestores = deferred<number>()
    mocks.flushPendingTrashRestores.mockReturnValueOnce(pendingRestores.promise)
    const third = render(<RouteComponent />)
    await flush()
    third.unmount()
    pendingRestores.resolve(2)
    await flush()
    expect(mocks.flushPendingNow).toHaveBeenCalledTimes(1)

    const unmountedPending = deferred<number>()
    mocks.flushPendingTrashRestores.mockReturnValueOnce(unmountedPending.promise)
    const fourth = render(<RouteComponent />)
    await flush()
    fourth.unmount()
    unmountedPending.resolve(0)
    await flush()

    const pendingFlush = deferred<void>()
    mocks.flushPendingTrashRestores.mockResolvedValueOnce(1)
    mocks.flushPendingNow.mockReturnValueOnce(pendingFlush.promise)
    const fifth = render(<RouteComponent />)
    await flush()
    fifth.unmount()
    pendingFlush.resolve()
    await flush()
    expect(mocks.refresh).toHaveBeenCalledTimes(1)

    mocks.loaderData = { ...mocks.loaderData, offline: true }
    mocks.collectionOffline = true
    const offline = render(<RouteComponent />)
    await flush()
    offline.unmount()
    mocks.shellUser = null
    mocks.loaderData = { ...mocks.loaderData, signedIn: false, offline: false }
    mocks.collectionOffline = null
    const signedOut = render(<RouteComponent />)
    await flush()
    signedOut.unmount()
    expect(mocks.flushPendingTrashRestores).toHaveBeenCalledTimes(5)
  })
})

describe('trash restore actions', () => {
  const allKinds = [
    { kind: 'idea', id: 'idea1', title: 'Restore idea' },
    { kind: 'goal', id: 'goal1', title: 'Restore goal' },
    { kind: 'event', id: 'event1', title: 'Restore event' },
    { kind: 'form', id: 'form1', title: 'Restore form' },
    { kind: 'flow', id: 'flow1', title: 'Restore flow' },
    { kind: 'agent', id: 'agent1', title: 'Restore agent' },
    { kind: 'vault', id: 'vault1', title: 'Encrypted item' },
    { kind: 'totp', id: 'totp1', title: 'Restore code' },
  ]

  it('restores unsynced local creates across all kinds and re-queues upserts', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    mocks.loaderData = {
      signedIn: true,
      items: allKinds.map((item, index) =>
        makeItem({
          ...item,
          deletedAt: `2026-01-0${index + 1}`,
          pendingAction: 'create',
        }),
      ),
      offline: false,
      fromServer: true,
    }
    const restoredKinds = allKinds.filter((item) => item.kind !== 'vault')
    const view = render(<RouteComponent />)
    await flush()
    try {
      for (const item of restoredKinds) {
        const row = screen.getByText(item.title).closest('li')!
        fireEvent.click(within(row).getByRole('button', { name: 'Restore' }))
        await flush()
      }
      for (const item of restoredKinds) {
        expect(mocks.cancelPending).toHaveBeenCalledWith(item.kind, item.id)
        expect(mocks.enqueuePending).toHaveBeenCalledWith(item.kind, item.id, 'upsert')
        expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith(item.kind, item.id)
      }
      expect(mocks.restoreLocalIdea).toHaveBeenCalledWith('idea1')
      expect(mocks.restoreLocalGoal).toHaveBeenCalledWith('goal1')
      expect(mocks.restoreLocalEvent).toHaveBeenCalledWith('event1')
      expect(mocks.restoreLocalForm).toHaveBeenCalledWith('form1')
      expect(mocks.restoreLocalFlow).toHaveBeenCalledWith('flow1')
      expect(mocks.restoreLocalAgentSession).toHaveBeenCalledWith('agent1')
      expect(mocks.restoreLocalTotpItem).toHaveBeenCalledWith('totp1')
      expect(mocks.flushPendingNow).toHaveBeenCalledTimes(7)
      expect(mocks.refresh).toHaveBeenCalledWith(true)
      expect(mocks.routerInvalidate).toHaveBeenCalledTimes(7)
      const types = dispatchSpy.mock.calls.map(([event]) => (event as Event).type)
      expect(types).toContain('kylrix:totp-changed')
      expect(types).toContain('kylrix:trash-changed')
      expect(screen.queryByText('Restore idea')).not.toBeInTheDocument()
    } finally {
      dispatchSpy.mockRestore()
    }
    view.unmount()

    // unsynced vault create restore clears pending delete and saves locally
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'vault1',
          title: 'Restore vault',
          pendingAction: 'create',
        }),
      ],
      offline: false,
      fromServer: true,
    }
    mocks.listLocalVaultItems.mockResolvedValue([
      { id: 'vault1', name: 'Vault', pendingKind: 'delete' },
    ])
    const vaultView = render(<RouteComponent />)
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await flush()
    expect(mocks.cancelPending).toHaveBeenCalledWith('vault', 'vault1')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'vault1', 'upsert')
    expect(mocks.saveLocalVaultItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'vault1', pendingKind: undefined }),
    )
    expect(mocks.flushPendingNow).toHaveBeenCalledTimes(8)
    expect(mocks.routerInvalidate).toHaveBeenCalledTimes(8)
    vaultView.unmount()
  })

  it('leaves vault rows untouched when local restore cannot find a deleted row', async () => {
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({ kind: 'vault', id: 'missing', title: 'Missing vault', pendingAction: 'create' }),
        makeItem({ kind: 'vault', id: 'not-deleted', title: 'Not deleted vault', pendingAction: 'create' }),
      ],
      offline: false,
      fromServer: true,
    }
    mocks.listLocalVaultItems.mockResolvedValue([
      { id: 'not-deleted', name: 'Row', pendingKind: 'update' },
    ])
    const view = render(<RouteComponent />)
    await flush()
    for (const title of ['Missing vault', 'Not deleted vault']) {
      const row = screen.getByText(title).closest('li')!
      fireEvent.click(within(row).getByRole('button', { name: 'Restore' }))
      await flush()
    }
    expect(mocks.saveLocalVaultItem).not.toHaveBeenCalled()
    view.unmount()
  })

  it('computes expected timestamps for remote restore and closes expanded previews', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.unsealVaultRow.mockResolvedValue({ name: 'Secret name' })
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'idea',
          id: 'local-restore',
          title: 'Local restore',
          local: true,
          deletedAt: '2026-01-01',
        }),
        makeItem({
          kind: 'goal',
          id: 'payload-restore',
          title: 'Payload restore',
          deletedAt: '2026-01-02',
          payload: { updatedAt: '2026-01-05' },
        }),
        makeItem({
          kind: 'event',
          id: 'fallback-restore',
          title: 'Fallback restore',
          deletedAt: '2026-01-03',
          payload: { updatedAt: 123 },
        }),
        makeItem({ kind: 'vault', id: 'vault-preview', title: 'Vault preview', deletedAt: '2026-01-04' }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const vaultRow = screen.getByText('Vault preview').closest('li')!
    fireEvent.click(within(vaultRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(mocks.requireVaultUnlocked).toHaveBeenCalledWith(
      'Unlock your vault to view trashed vault items and smart codes',
      expect.any(Function),
    )
    expect(screen.getByText('Secret name')).toBeInTheDocument()

    const localRow = screen.getByText('Local restore').closest('li')!
    fireEvent.click(within(localRow).getByRole('button', { name: 'Restore' }))
    await flush()
    const payloadRow = screen.getByText('Payload restore').closest('li')!
    fireEvent.click(within(payloadRow).getByRole('button', { name: 'Restore' }))
    await flush()
    const fallbackRow = screen.getByText('Fallback restore').closest('li')!
    fireEvent.click(within(fallbackRow).getByRole('button', { name: 'Restore' }))
    await flush()
    fireEvent.click(within(vaultRow).getByRole('button', { name: 'Restore' }))
    await flush()
    expect(mocks.queueTrashRestore).toHaveBeenCalledWith('idea', 'local-restore', null)
    expect(mocks.queueTrashRestore).toHaveBeenCalledWith('goal', 'payload-restore', '2026-01-05')
    expect(mocks.queueTrashRestore).toHaveBeenCalledWith('event', 'fallback-restore', '2026-01-03')
    expect(mocks.queueTrashRestore).toHaveBeenCalledWith('vault', 'vault-preview', '2026-01-04')
    expect(screen.queryByText('Secret name')).not.toBeInTheDocument()
    view.unmount()
  })

  it('ignores concurrent restores, reports failures, and skips flushing when offline', async () => {
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({ kind: 'idea', id: 'a', title: 'First item', deletedAt: '2026-01-02' }),
        makeItem({ kind: 'goal', id: 'b', title: 'Second item', deletedAt: '2026-01-01' }),
      ],
      offline: false,
      fromServer: true,
    }
    const pendingRestore = deferred<void>()
    mocks.queueTrashRestore.mockReturnValueOnce(pendingRestore.promise)
    const view = render(<RouteComponent />)
    await flush()
    const firstRow = screen.getByText('First item').closest('li')!
    const secondRow = screen.getByText('Second item').closest('li')!
    fireEvent.click(within(firstRow).getByRole('button', { name: 'Restore' }))
    await flush()
    fireEvent.click(within(secondRow).getByRole('button', { name: 'Restore' }))
    await flush()
    expect(mocks.queueTrashRestore).toHaveBeenCalledTimes(1)
    pendingRestore.resolve()
    await flush()
    expect(screen.getByText('Second item')).toBeInTheDocument()
    view.unmount()

    mocks.queueTrashRestore.mockReset().mockRejectedValueOnce(new Error('Restore failed'))
    mocks.collectionRows = null
    mocks.loaderData = {
      ...mocks.loaderData,
      items: [
        makeItem({ kind: 'idea', id: 'err1', title: 'Error item', deletedAt: '2026-01-02' }),
        makeItem({ kind: 'idea', id: 'err2', title: 'Other error', deletedAt: '2026-01-01' }),
      ],
    }
    const errorView = render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(screen.getByText('Error item').closest('li')!).getByRole('button', { name: 'Restore' }),
    )
    await flush()
    expect(screen.getByText('Restore failed')).toBeInTheDocument()
    mocks.queueTrashRestore.mockRejectedValueOnce('bad restore')
    fireEvent.click(
      within(screen.getByText('Other error').closest('li')!).getByRole('button', { name: 'Restore' }),
    )
    await flush()
    expect(screen.getByText('Could not restore this item')).toBeInTheDocument()
    errorView.unmount()

    mocks.collectionOffline = true
    mocks.collectionRows = null
    mocks.queueTrashRestore.mockReset().mockResolvedValue(undefined)
    mocks.flushPendingNow.mockClear()
    mocks.loaderData = {
      ...mocks.loaderData,
      offline: false,
      items: [makeItem({ kind: 'idea', id: 'offline', title: 'Offline restore' })],
    }
    const offlineView = render(<RouteComponent />)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await flush()
    expect(mocks.flushPendingNow).not.toHaveBeenCalled()
    offlineView.unmount()
  })
})

describe('trash purge actions', () => {
  const allKinds = [
    { kind: 'idea', id: 'idea1', title: 'Purge idea' },
    { kind: 'goal', id: 'goal1', title: 'Purge goal' },
    { kind: 'event', id: 'event1', title: 'Purge event' },
    { kind: 'form', id: 'form1', title: 'Purge form' },
    { kind: 'flow', id: 'flow1', title: 'Purge flow' },
    { kind: 'agent', id: 'agent1', title: 'Purge agent' },
    { kind: 'vault', id: 'vault1', title: 'Purge vault' },
    { kind: 'totp', id: 'totp1', title: 'Purge code' },
  ]

  it('purges unsynced local creates across all kinds without server calls', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    mocks.loaderData = {
      signedIn: true,
      items: allKinds.map((item, index) =>
        makeItem({ ...item, deletedAt: `2026-01-0${index + 1}`, pendingAction: 'create' }),
      ),
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    try {
      for (const item of allKinds) {
        const row = screen.getByText(item.title).closest('li')!
        fireEvent.click(within(row).getByRole('button', { name: 'Delete forever' }))
        expect(within(row).getByText(/This cannot be undone/)).toBeInTheDocument()
        fireEvent.click(within(row).getByRole('button', { name: 'Delete forever' }))
        await flush()
      }
      expect(mocks.purgeTrashItem).not.toHaveBeenCalled()
      expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('idea1')
      expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('goal1')
      expect(mocks.deleteLocalEvent).toHaveBeenCalledWith('event1')
      expect(mocks.deleteLocalForm).toHaveBeenCalledWith('form1')
      expect(mocks.deleteLocalFlow).toHaveBeenCalledWith('flow1')
      expect(mocks.deleteLocalAgentSession).toHaveBeenCalledWith('agent1')
      expect(mocks.deleteLocalVaultItem).toHaveBeenCalledWith('vault1')
      expect(mocks.deleteLocalTotpItem).toHaveBeenCalledWith('totp1')
      expect(mocks.removeTrashCacheItem).toHaveBeenCalledTimes(8)
      expect(mocks.routerInvalidate).toHaveBeenCalledTimes(8)
      const types = dispatchSpy.mock.calls.map(([event]) => (event as Event).type)
      expect(types).toContain('kylrix:vault-changed')
      expect(types).toContain('kylrix:totp-changed')
      expect(types).toContain('kylrix:trash-changed')
    } finally {
      dispatchSpy.mockRestore()
    }
    view.unmount()
  })

  it('purges server-backed items, handles failures with local fallback queues, and reports errors', async () => {
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({ kind: 'idea', id: 'srv', title: 'Server item', deletedAt: '2026-01-03' }),
        makeItem({ kind: 'goal', id: 'srv-fail', title: 'Server fail', deletedAt: '2026-01-02' }),
        makeItem({
          kind: 'event',
          id: 'local-fail',
          title: 'Local fail',
          local: true,
          deletedAt: '2026-01-01',
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const serverRow = screen.getByText('Server item').closest('li')!
    fireEvent.click(within(serverRow).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(serverRow).getByRole('button', { name: 'Delete forever' }))
    await flush()
    expect(mocks.cancelPending).toHaveBeenCalledWith('idea', 'srv')
    expect(mocks.settleTrashRestore).toHaveBeenCalledWith('idea', 'srv')
    expect(mocks.purgeTrashItem).toHaveBeenCalledWith({ data: { kind: 'idea', id: 'srv' } })
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('srv')
    expect(mocks.routerInvalidate).toHaveBeenCalled()

    mocks.purgeTrashItem.mockRejectedValueOnce(new Error('Purge failed'))
    const failRow = screen.getByText('Server fail').closest('li')!
    fireEvent.click(within(failRow).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(failRow).getByRole('button', { name: 'Delete forever' }))
    await flush()
    expect(mocks.enqueuePending).not.toHaveBeenCalledWith('goal', 'srv-fail', 'delete')
    expect(screen.getByText('Purge failed')).toBeInTheDocument()

    mocks.purgeTrashItem.mockRejectedValueOnce('bad purge')
    mocks.enqueuePending.mockRejectedValueOnce(new Error('queue failed'))
    const localFailRow = screen.getByText('Local fail').closest('li')!
    fireEvent.click(within(localFailRow).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(localFailRow).getByRole('button', { name: 'Delete forever' }))
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('event', 'local-fail', 'delete')
    expect(screen.getByText('Could not delete this item')).toBeInTheDocument()
    view.unmount()
  })

  it('guards purge while another restore runs and allows offline local create purge', async () => {
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({ kind: 'idea', id: 'busy', title: 'Busy restore', deletedAt: '2026-01-02' }),
        makeItem({ kind: 'goal', id: 'blocked', title: 'Blocked purge', deletedAt: '2026-01-01' }),
      ],
      offline: false,
      fromServer: true,
    }
    const pendingRestore = deferred<void>()
    mocks.queueTrashRestore.mockReturnValueOnce(pendingRestore.promise)
    const view = render(<RouteComponent />)
    await flush()
    const busyRow = screen.getByText('Busy restore').closest('li')!
    const blockedRow = screen.getByText('Blocked purge').closest('li')!
    fireEvent.click(within(busyRow).getByRole('button', { name: 'Restore' }))
    await flush()
    fireEvent.click(within(blockedRow).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(blockedRow).getByRole('button', { name: 'Delete forever' }))
    await flush()
    expect(mocks.purgeTrashItem).not.toHaveBeenCalled()
    expect(mocks.deleteLocalGoal).not.toHaveBeenCalled()
    pendingRestore.resolve()
    await flush()
    view.unmount()

    mocks.collectionRows = null
    mocks.collectionOffline = null
    mocks.loaderData = {
      signedIn: false,
      items: [
        makeItem({
          kind: 'idea',
          id: 'create-offline',
          title: 'Offline create purge',
          pendingAction: 'create',
        }),
      ],
      offline: true,
      fromServer: false,
    }
    mocks.shellUser = null
    const offlineView = render(<RouteComponent />)
    await flush()
    const offlineRow = screen.getByText('Offline create purge').closest('li')!
    fireEvent.click(within(offlineRow).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(offlineRow).getByRole('button', { name: 'Delete forever' }))
    await flush()
    expect(mocks.deleteLocalIdea).toHaveBeenCalledWith('create-offline')
    expect(mocks.purgeTrashItem).not.toHaveBeenCalled()
    offlineView.unmount()
  })
})

describe('trash secret previews', () => {
  it('shows locked and loading vault previews, hides them, handles cancellation, and renders null results', async () => {
    mocks.mek = null
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'vault-locked',
          title: 'Locked vault item',
          payload: { name: 'Locked', metadata: 'meta' },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const locked = render(<RouteComponent />)
    await flush()
    const lockedRow = screen.getByText('Locked vault item').closest('li')!
    fireEvent.click(within(lockedRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(lockedRow).getByText('Decrypting on this device…')).toBeInTheDocument()
    fireEvent.click(within(lockedRow).getByRole('button', { name: 'Hide' }))
    await flush()
    expect(within(lockedRow).queryByText('Decrypting on this device…')).not.toBeInTheDocument()
    expect(within(lockedRow).getByRole('button', { name: 'View' })).toBeInTheDocument()
    locked.unmount()

    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.collectionRows = null
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'vault-loading',
          title: 'Loading vault item',
          payload: { name: 'Loading' },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const pending = deferred<any>()
    mocks.unsealVaultRow.mockReturnValueOnce(pending.promise)
    const loading = render(<RouteComponent />)
    await flush()
    const loadingRow = screen.getByText('Loading vault item').closest('li')!
    fireEvent.click(within(loadingRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(loadingRow).getByText('Decrypting on this device…')).toBeInTheDocument()
    loading.unmount()
    pending.resolve({ name: 'Late', password: 'late' })
    await flush()
  })

  it('decrypts vault previews with metadata, masks secrets, reveals fields, and handles empty field sets', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.parseWorkspaceObjectKeyMeta.mockImplementation((meta: string | null) =>
      meta === 'meta' ? { workspaceId: 'w1', workspaceKeyId: 'k1', epoch: 2 } : null,
    )
    mocks.unsealVaultRow.mockImplementation(async (row: any) => {
      if (row.name === 'Named vault') {
        return {
          name: 'Named vault',
          username: 123,
          password: 'pw',
          url: '   ',
          notes: 'note',
          cardNumber: null,
          customFields: 'cf',
        }
      }
      if (row.name === 'Titled vault') return {}
      if (row.name === '') return { name: 'Empty name' }
      return { name: 'Fallback name' }
    })
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'v-workspace',
          title: 'Workspace item',
          deletedAt: '2026-01-03',
          payload: {
            name: 'Named vault',
            metadata: 'meta',
            pendingMetadata: 7,
            password: 'raw-password',
          },
        }),
        makeItem({
          kind: 'vault',
          id: 'v-title',
          title: 'Titled item',
          deletedAt: '2026-01-02',
          payload: { title: 'Titled vault', metadata: 123, pendingMetadata: 'pending-meta' },
        }),
        makeItem({
          kind: 'vault',
          id: 'v-empty',
          title: 'Empty item',
          deletedAt: '2026-01-01',
          payload: {},
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const workspaceRow = screen.getByText('Workspace item').closest('li')!
    fireEvent.click(within(workspaceRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(workspaceRow).getByText('Named vault')).toBeInTheDocument()
    expect(within(workspaceRow).getByText('••••••••')).toBeInTheDocument()
    expect(within(workspaceRow).queryByText('pw')).not.toBeInTheDocument()
    fireEvent.click(within(workspaceRow).getByRole('button', { name: 'Reveal secrets' }))
    expect(within(workspaceRow).getByText('pw')).toBeInTheDocument()
    expect(within(workspaceRow).getByRole('button', { name: 'Hide secrets' })).toBeInTheDocument()
    fireEvent.click(within(workspaceRow).getByRole('button', { name: 'Hide secrets' }))
    expect(within(workspaceRow).getByText('••••••••')).toBeInTheDocument()
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('meta')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w1', { keyId: 'k1', epoch: 2 })
    expect(mocks.workspaceObjectAadsForMeta).toHaveBeenCalledWith(
      { workspaceId: 'w1', workspaceKeyId: 'k1', epoch: 2 },
      'v-workspace',
    )
    const namedCall = mocks.unsealVaultRow.mock.calls.find(([row]) => row.name === 'Named vault')!
    expect(namedCall[0]).toEqual(
      expect.objectContaining({
        name: 'Named vault',
        dek: 'dek',
        metadata: 'meta',
        pendingMetadata: null,
      }),
    )
    expect(namedCall.slice(1)).toEqual([
      new Uint8Array([1, 2, 3]),
      'data-aad',
      'dek-aad',
    ])

    const titledRow = screen.getByText('Titled item').closest('li')!
    fireEvent.click(within(titledRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(titledRow).getByText('No fields stored on this item.')).toBeInTheDocument()
    const titledCall = mocks.unsealVaultRow.mock.calls.find(([row]) => row.name === 'Titled vault')!
    expect(titledCall[0]).toEqual(
      expect.objectContaining({
        name: 'Titled vault',
        metadata: null,
        pendingMetadata: 'pending-meta',
      }),
    )
    expect(titledCall.slice(1)).toEqual([new Uint8Array([1, 2, 3]), undefined, undefined])

    const emptyRow = screen.getByText('Empty item').closest('li')!
    fireEvent.click(within(emptyRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(emptyRow).getByText('Empty name')).toBeInTheDocument()
    const emptyCall = mocks.unsealVaultRow.mock.calls.find(([row]) => row.name === '')!
    expect(emptyCall[0]).toEqual(
      expect.objectContaining({
        name: '',
        metadata: null,
        pendingMetadata: null,
      }),
    )
    expect(emptyCall.slice(1)).toEqual([new Uint8Array([1, 2, 3]), undefined, undefined])
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith(null)
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    view.unmount()
  })

  it('returns null preview when unsealing a vault item yields no fields object', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.unsealVaultRow.mockResolvedValueOnce(null)
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'vault-null',
          title: 'Null vault item',
          payload: { name: 'Null' },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const row = screen.getByText('Null vault item').closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(row).queryByText(/Decrypted on this device/)).not.toBeInTheDocument()
    expect(within(row).queryByText(/Decrypting/)).not.toBeInTheDocument()
    expect(within(row).queryByText(/No fields/)).not.toBeInTheDocument()
    view.unmount()
  })

  it('renders vault and totp decrypt errors for Error and non-Error rejections', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.unsealVaultRow.mockImplementation(async (row: any) => {
      if (row.name === 'Broken vault') throw new Error('Vault decrypt failed')
      return {}
    })
    mocks.unsealFields.mockImplementation(async (row: any) => {
      if (row.id === 'totp-error') throw 'bad totp'
      return {}
    })
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'vault-error',
          title: 'Vault error item',
          deletedAt: '2026-01-02',
          payload: { name: 'Broken vault' },
        }),
        makeItem({
          kind: 'totp',
          id: 'totp-error',
          title: 'Totp error item',
          deletedAt: '2026-01-01',
          payload: { encryptedSecret: 'enc', metadata: 123 },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const vaultRow = screen.getByText('Vault error item').closest('li')!
    fireEvent.click(within(vaultRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(vaultRow).getByText('Vault decrypt failed')).toBeInTheDocument()

    const totpRow = screen.getByText('Totp error item').closest('li')!
    fireEvent.click(within(totpRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(totpRow).getByText('Could not decrypt this item')).toBeInTheDocument()
    expect(mocks.parseMetadataObject).toHaveBeenCalledWith(null)
    view.unmount()
  })

  it('decrypts totp previews with metadata fallbacks, workspace keys, masking, and defaults', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.parseWorkspaceObjectKeyMeta.mockImplementation((meta: string | null) =>
      meta === 'pending-meta'
        ? { workspaceId: 'w2', workspaceKeyId: 'k2', epoch: 3 }
        : null,
    )
    mocks.unsealFields.mockImplementation(async (row: any) => {
      if (row.id === 't-full') {
        return {
          issuer: 'Issuer Value',
          accountName: 'Account Value',
          secretKey: 'secret',
          url: 'https://url',
        }
      }
      if (row.id === 't-fallback') {
        return { issuer: null, accountName: '', secretKey: null, url: null }
      }
      return {}
    })
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'totp',
          id: 't-full',
          title: 'Full code',
          deletedAt: '2026-01-03',
          payload: {
            issuer: 'Direct Issuer',
            accountName: 42,
            url: 'https://direct',
            encryptedSecret: 'enc-secret',
            metadata: JSON.stringify({
              accountName: 'Meta Account',
              digits: 8,
              period: 45,
              algorithm: 'SHA256',
            }),
            pendingMetadata: 7,
          },
        }),
        makeItem({
          kind: 'totp',
          id: 't-fallback',
          title: 'Fallback code',
          deletedAt: '2026-01-02',
          payload: {
            issuer: 1,
            accountName: null,
            url: undefined,
            encryptedSecret: 5,
            metadata: JSON.stringify({
              issuer: 9,
              digits: '0',
              period: 0,
              algorithm: 123,
            }),
            pendingMetadata: 'pending-meta',
          },
        }),
        makeItem({
          kind: 'totp',
          id: 't-null',
          title: 'Null code',
          deletedAt: '2026-01-01',
          payload: { metadata: 99, pendingMetadata: null },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const fullRow = screen.getByText('Full code').closest('li')!
    fireEvent.click(within(fullRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(fullRow).getByText('Issuer Value')).toBeInTheDocument()
    expect(within(fullRow).getByText('Account Value')).toBeInTheDocument()
    expect(within(fullRow).getByText('https://url')).toBeInTheDocument()
    expect(within(fullRow).getByText('SHA256 · 8 digits · 45s')).toBeInTheDocument()
    expect(within(fullRow).getByText('••••••••••••')).toBeInTheDocument()
    expect(within(fullRow).queryByText('secret')).not.toBeInTheDocument()
    fireEvent.click(within(fullRow).getByRole('button', { name: 'Reveal secret' }))
    expect(within(fullRow).getByText('secret')).toBeInTheDocument()
    expect(within(fullRow).getByRole('button', { name: 'Hide secret' })).toBeInTheDocument()
    fireEvent.click(within(fullRow).getByRole('button', { name: 'Hide secret' }))
    expect(within(fullRow).getByText('••••••••••••')).toBeInTheDocument()

    const fullCall = mocks.unsealFields.mock.calls.find(([row]) => row.id === 't-full')!
    expect(fullCall[0]).toEqual({
      id: 't-full',
      issuer: 'Direct Issuer',
      accountName: 'Meta Account',
      url: 'https://direct',
      secretKey: 'enc-secret',
      encryptedSecret: 'enc-secret',
      dek: 'dek',
      metadata: expect.any(String),
      pendingMetadata: null,
    })
    expect(fullCall.slice(1)).toEqual([
      ['issuer', 'accountName', 'url', 'secretKey'],
      new Uint8Array([1, 2, 3]),
      undefined,
      undefined,
    ])
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)

    const fallbackRow = screen.getByText('Fallback code').closest('li')!
    fireEvent.click(within(fallbackRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(fallbackRow).getByText('SHA1 · 6 digits · 30s')).toBeInTheDocument()
    expect(within(fallbackRow).getAllByText('—')).toHaveLength(3)
    expect(within(fallbackRow).queryByText('URL')).not.toBeInTheDocument()
    expect(within(fallbackRow).queryByText('secret')).not.toBeInTheDocument()
    fireEvent.click(within(fallbackRow).getByRole('button', { name: 'Reveal secret' }))
    expect(within(fallbackRow).getAllByText('—')).toHaveLength(3)
    const fallbackCall = mocks.unsealFields.mock.calls.find(([row]) => row.id === 't-fallback')!
    expect(fallbackCall[0]).toEqual({
      id: 't-fallback',
      issuer: null,
      accountName: null,
      url: null,
      secretKey: '',
      encryptedSecret: '',
      dek: 'dek',
      metadata: expect.any(String),
      pendingMetadata: 'pending-meta',
    })
    expect(fallbackCall.slice(1)).toEqual([
      ['issuer', 'accountName', 'url', 'secretKey'],
      new Uint8Array([1, 2, 3]),
      'data-aad',
      'dek-aad',
    ])
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('pending-meta')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w2', { keyId: 'k2', epoch: 3 })
    expect(mocks.workspaceObjectAadsForMeta).toHaveBeenCalledWith(
      { workspaceId: 'w2', workspaceKeyId: 'k2', epoch: 3 },
      't-fallback',
    )

    const nullRow = screen.getByText('Null code').closest('li')!
    fireEvent.click(within(nullRow).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(nullRow).getByText('SHA1 · 6 digits · 30s')).toBeInTheDocument()
    expect(within(nullRow).getAllByText('—')).toHaveLength(3)
    expect(mocks.parseMetadataObject).toHaveBeenCalledWith(null)
    const nullCall = mocks.unsealFields.mock.calls.find(([row]) => row.id === 't-null')!
    expect(nullCall[0]).toEqual(
      expect.objectContaining({
        id: 't-null',
        issuer: null,
        accountName: null,
        url: null,
        secretKey: '',
        encryptedSecret: '',
        metadata: null,
        pendingMetadata: null,
      }),
    )
    view.unmount()
  })

  it('skips totp preview updates after unmount', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    const pending = deferred<Record<string, string | null>>()
    mocks.unsealFields.mockReturnValueOnce(pending.promise)
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'totp',
          id: 't-cancel',
          title: 'Cancel code',
          payload: { issuer: 'Issuer', metadata: '{}' },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const row = screen.getByText('Cancel code').closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(row).getByText('Decrypting on this device…')).toBeInTheDocument()
    view.unmount()
    pending.resolve({ issuer: 'Late', accountName: 'Late', secretKey: 'late', url: null })
    await flush()

    mocks.collectionRows = null
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'totp',
          id: 't-cancel-error',
          title: 'Cancel error code',
          payload: { issuer: 'Issuer', metadata: '{}' },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const pendingError = deferred<Record<string, string | null>>()
    mocks.unsealFields.mockReturnValueOnce(pendingError.promise)
    const errorView = render(<RouteComponent />)
    await flush()
    const errorRow = screen.getByText('Cancel error code').closest('li')!
    fireEvent.click(within(errorRow).getByRole('button', { name: 'View' }))
    await flush()
    errorView.unmount()
    pendingError.reject(new Error('late failure'))
    await flush()
  })
})

describe('trash collection and local retention behavior', () => {
  it('invokes collection fetchRemote and ignores vault readiness failures', async () => {
    mocks.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('vault init failed'))
    const items = [makeItem({ id: 'remote', title: 'Remote item' })]
    mocks.listTrash.mockResolvedValueOnce(items)
    const view = render(<RouteComponent />)
    await flush()
    expect(mocks.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)
    expect(mocks.collectionOptions.fetchRemote).toEqual(expect.any(Function))
    await expect(mocks.collectionOptions.fetchRemote()).resolves.toEqual(items)
    expect(mocks.listTrash).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('falls back to untitled idea labels and filters local rows after restore and purge', async () => {
    let localIdeas = [
      { id: 'empty-idea', title: '', updatedAt: '2026-01-01', pendingDelete: true },
      { id: 'local-restore', title: 'Local restore', updatedAt: '2026-01-02', pendingDelete: true },
      { id: 'local-other', title: 'Local other', updatedAt: '2026-01-03', pendingDelete: true },
    ]
    let localGoals = [
      { id: 'goal-local', title: 'Local goal', updatedAt: '2026-01-04', pendingDelete: true },
    ]
    mocks.listLocalIdeas.mockImplementation(async () => localIdeas)
    mocks.listLocalGoals.mockImplementation(async () => localGoals)
    mocks.restoreLocalIdea.mockImplementation(async (id: string) => {
      localIdeas = localIdeas.map((row) =>
        row.id === id ? { ...row, pendingDelete: false } : row,
      )
    })
    mocks.deleteLocalGoal.mockImplementation(async (id: string) => {
      localGoals = localGoals.filter((row) => row.id !== id)
    })
    mocks.loaderData = {
      signedIn: true,
      items: [],
      offline: false,
      fromServer: false,
    }
    const view = render(<RouteComponent />)
    await flush()
    await waitLocalReload()
    expect(screen.getByText('Untitled idea')).toBeInTheDocument()
    expect(screen.getByText('Local restore')).toBeInTheDocument()
    expect(screen.getByText('Local other')).toBeInTheDocument()
    expect(screen.getByText('Local goal')).toBeInTheDocument()

    const restoreRow = screen.getByText('Local restore').closest('li')!
    fireEvent.click(within(restoreRow).getByRole('button', { name: 'Restore' }))
    await flush()
    await flush()
    expect(mocks.restoreLocalIdea).toHaveBeenCalledWith('local-restore')
    expect(screen.queryByText('Local restore')).not.toBeInTheDocument()
    expect(screen.getByText('Local other')).toBeInTheDocument()
    expect(screen.getByText('Untitled idea')).toBeInTheDocument()

    const goalRow = screen.getByText('Local goal').closest('li')!
    fireEvent.click(within(goalRow).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(goalRow).getByRole('button', { name: 'Delete forever' }))
    await flush()
    await flush()
    expect(mocks.deleteLocalGoal).toHaveBeenCalledWith('goal-local')
    expect(screen.queryByText('Local goal')).not.toBeInTheDocument()
    expect(screen.getByText('Local other')).toBeInTheDocument()
    view.unmount()
  })

  it('cancels purge confirmation and closes an expanded preview when purging', async () => {
    mocks.mek = new Uint8Array([1, 2, 3])
    mocks.unsealVaultRow.mockResolvedValue({ name: 'Visible secret' })
    mocks.loaderData = {
      signedIn: true,
      items: [
        makeItem({
          kind: 'vault',
          id: 'vault-purge',
          title: 'Vault purge',
          deletedAt: '2026-01-01',
          payload: { name: 'Vault purge' },
        }),
      ],
      offline: false,
      fromServer: true,
    }
    const view = render(<RouteComponent />)
    await flush()
    const row = screen.getByText('Vault purge').closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: 'View' }))
    await flush()
    expect(within(row).getByText('Visible secret')).toBeInTheDocument()

    fireEvent.click(within(row).getByRole('button', { name: 'Delete forever' }))
    expect(within(row).getByText(/This cannot be undone/)).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: 'Cancel' }))
    expect(within(row).queryByText(/This cannot be undone/)).not.toBeInTheDocument()
    expect(within(row).getByText('Visible secret')).toBeInTheDocument()

    fireEvent.click(within(row).getByRole('button', { name: 'Delete forever' }))
    fireEvent.click(within(row).getByRole('button', { name: 'Delete forever' }))
    await flush()
    expect(mocks.purgeTrashItem).toHaveBeenCalledWith({ data: { kind: 'vault', id: 'vault-purge' } })
    expect(screen.queryByText('Vault purge')).not.toBeInTheDocument()
    expect(screen.queryByText('Visible secret')).not.toBeInTheDocument()
    view.unmount()
  })
})
