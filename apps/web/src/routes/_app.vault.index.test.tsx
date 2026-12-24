// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: {
    signedIn: true,
    userId: 'u1' as string | null,
    offline: false,
  },
  shellUser: { id: 'u1' } as { id: string } | null | undefined,
  activeWorkspace: { id: 'w1', keychainScope: true } as Record<string, any> | null,
  defaultWorkspaceName: 'Personal',
  mek: null as Uint8Array | null,
  scopeKey: new Uint8Array([1, 2, 3]),
  cachedRows: [] as any[],
  localRows: [] as any[],
  mergedSecrets: [] as any[],
  mergeArgs: null as any[] | null,
  menuConfigs: [] as any[],
  menuItems: [{ id: 'menu-item' }],
  openShareConfigs: [] as any[],
  unlockRequests: [] as any[],
  lockedRequests: [] as any[],
  scopeChecks: [] as any[],
  clipWrite: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  getVaultSecrets: vi.fn(),
  setVaultSecretPublic: vi.fn(),
  workspaceScopeId: vi.fn((workspace: any) => `scope:${workspace.id}`),
  openDetail: vi.fn(),
  openCollaboratorKeys: vi.fn(),
  openEnvPrune: vi.fn(),
  confirmDelete: vi.fn(),
  openLogin: vi.fn(),
  openMenu: vi.fn(),
  getMoveItems: vi.fn(),
  openShare: vi.fn(),
  setMek: vi.fn(),
  ensureVaultReadyForUse: vi.fn(),
  requireVaultUnlocked: vi.fn(),
  resolveScopeKey: vi.fn(),
  looksEncrypted: vi.fn(),
  unsealVaultRow: vi.fn(),
  parseWorkspaceObjectKeyMeta: vi.fn(),
  workspaceObjectAadsForMeta: vi.fn(),
  customFieldPairs: vi.fn(),
  vaultTypeLabel: vi.fn(),
  buildCredentialShareLink: vi.fn(),
  mergeMetadataJson: vi.fn(),
  readWrappedDek: vi.fn(),
  rotateVaultShareDek: vi.fn(),
  rotateVaultShareDekWithKey: vi.fn(),
  sealedVaultFieldPatch: vi.fn(),
  buildPendingVaultDelete: vi.fn(),
  buildPendingVaultUpdate: vi.fn(),
  deleteLocalVaultItem: vi.fn(),
  saveLocalVaultItem: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  useCachedRows: vi.fn(),
  useLocalRows: vi.fn(),
  mergeLocalRows: vi.fn(),
  nudgeSync: vi.fn(),
  resolveCachedShelfUserId: vi.fn(),
  vaultItemMatchesScope: vi.fn(),
  vaultSecretsCacheKey: vi.fn(),
  vaultSecretsFallbackKey: vi.fn(),
  writeVaultSecretsCache: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/shell/PageHeader', () => ({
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
}))

vi.mock('../components/shell/ShellSessionProvider', () => ({
  useShellSession: () => ({ user: mocks.shellUser }),
}))

vi.mock('../lib/local-first/shell-store', () => ({
  getShellState: mocks.getShellState,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}))

vi.mock('../components/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    active: mocks.activeWorkspace,
    defaultWorkspaceName: mocks.defaultWorkspaceName,
  }),
  workspaceScopeId: mocks.workspaceScopeId,
}))

vi.mock('../components/vault/VaultComposer', () => ({
  VaultComposer: ({
    open,
    onClose,
    onSaved,
  }: {
    open: boolean
    onClose: () => void
    onSaved: () => void
  }) => (
    <div data-testid="vault-composer" data-open={String(open)}>
      <button type="button" onClick={onClose}>
        Close composer
      </button>
      <button type="button" onClick={onSaved}>
        Saved composer
      </button>
    </div>
  ),
}))

vi.mock('../components/vault/VaultSession', () => ({
  useVaultSession: () => ({
    mek: mocks.mek,
    setMek: mocks.setMek,
    ensureVaultReadyForUse: mocks.ensureVaultReadyForUse,
    requireVaultUnlocked: mocks.requireVaultUnlocked,
    resolveScopeKey: mocks.resolveScopeKey,
  }),
}))

vi.mock('../components/sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({
    openDetail: mocks.openDetail,
    openCollaboratorKeys: mocks.openCollaboratorKeys,
    openEnvPrune: mocks.openEnvPrune,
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
  buildObjectMenuItems: (config: any) => {
    mocks.menuConfigs.push(config)
    return mocks.menuItems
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
    className,
    'data-search-hit': dataSearchHit,
    role,
    tabIndex,
  }: any) => (
    <div
      data-testid={dataSearchHit ? `vault-card-${dataSearchHit}` : 'vault-card'}
      role={role}
      tabIndex={tabIndex}
      className={className}
      onClick={onClick}
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu()
      }}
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
    busy,
    isPublic,
    accentColor,
  }: {
    label: string
    onClick: () => void
    busy: boolean
    isPublic: boolean
    accentColor: string
  }) => (
    <button
      type="button"
      onClick={onClick}
      data-busy={String(busy)}
      data-public={String(isPublic)}
      data-accent={accentColor}
    >
      {label}
    </button>
  ),
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../components/common/SyncStatusDot', () => ({
  SyncStatusDot: ({ kind, id }: { kind: string; id: string }) => (
    <span data-testid={`sync-${kind}-${id}`} />
  ),
}))

vi.mock('../lib/vault-crypto', () => ({
  looksEncrypted: mocks.looksEncrypted,
  unsealVaultRow: mocks.unsealVaultRow,
}))

vi.mock('../lib/workspace-keys', () => ({
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  workspaceObjectAadsForMeta: mocks.workspaceObjectAadsForMeta,
}))

vi.mock('../lib/vault-display', () => ({
  customFieldPairs: mocks.customFieldPairs,
  vaultTypeLabel: mocks.vaultTypeLabel,
}))

vi.mock('../lib/vault-share', () => ({
  buildCredentialShareLink: mocks.buildCredentialShareLink,
  mergeMetadataJson: mocks.mergeMetadataJson,
  readWrappedDek: mocks.readWrappedDek,
  rotateVaultShareDek: mocks.rotateVaultShareDek,
  rotateVaultShareDekWithKey: mocks.rotateVaultShareDekWithKey,
  sealedVaultFieldPatch: mocks.sealedVaultFieldPatch,
}))

vi.mock('../lib/offline/vault-store', () => ({
  buildPendingVaultDelete: mocks.buildPendingVaultDelete,
  buildPendingVaultUpdate: mocks.buildPendingVaultUpdate,
  deleteLocalVaultItem: mocks.deleteLocalVaultItem,
  saveLocalVaultItem: mocks.saveLocalVaultItem,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/vault', () => ({
  getVaultSecrets: mocks.getVaultSecrets,
  setVaultSecretPublic: mocks.setVaultSecretPublic,
}))

vi.mock('../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../lib/local-first/hooks', () => ({
  useCachedRows: mocks.useCachedRows,
  useLocalRows: mocks.useLocalRows,
}))

vi.mock('../lib/local-first/merge', () => ({
  mergeLocalRows: mocks.mergeLocalRows,
}))

vi.mock('../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../lib/local-first/vault-cache', () => ({
  resolveCachedShelfUserId: mocks.resolveCachedShelfUserId,
  vaultItemMatchesScope: mocks.vaultItemMatchesScope,
  vaultSecretsCacheKey: mocks.vaultSecretsCacheKey,
  vaultSecretsFallbackKey: mocks.vaultSecretsFallbackKey,
  writeVaultSecretsCache: mocks.writeVaultSecretsCache,
}))

import { Route } from './_app.vault.index'

const vaultRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'v1',
  type: 'login',
  itemType: 'login',
  storageVersion: 2,
  workspaceId: 'w1',
  workspaceIds: [] as string[],
  isWorkspace: false,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
  name: 'GitHub',
  username: 'octocat',
  password: null,
  url: 'https://github.com',
  notes: null,
  customFields: null,
  cardNumber: null,
  cardholderName: null,
  cardExpiry: null,
  cardCVV: null,
  cardPIN: null,
  dek: null,
  metadata: null,
  isPublic: false,
  ...overrides,
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = async () => {
  await act(async () => {
    for (let index = 0; index < 6; index += 1) {
      await Promise.resolve()
    }
  })
}

const setOnLine = (value: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}

const restoreOnLine = (descriptor: PropertyDescriptor | undefined) => {
  if (descriptor) Object.defineProperty(navigator, 'onLine', descriptor)
  else delete (navigator as unknown as Record<string, unknown>).onLine
}

beforeEach(() => {
  for (const value of Object.values(mocks)) {
    if (typeof value === 'function' && 'mockReset' in value) {
      ;(value as ReturnType<typeof vi.fn>).mockReset()
    }
  }
  mocks.loaderData = { signedIn: true, userId: 'u1', offline: false }
  mocks.shellUser = { id: 'u1' }
  mocks.activeWorkspace = { id: 'w1', keychainScope: true }
  mocks.defaultWorkspaceName = 'Personal'
  mocks.mek = null
  mocks.scopeKey = new Uint8Array([1, 2, 3])
  mocks.cachedRows = []
  mocks.localRows = []
  mocks.mergedSecrets = []
  mocks.mergeArgs = null
  mocks.menuConfigs = []
  mocks.menuItems = [{ id: 'menu-item' }]
  mocks.openShareConfigs = []
  mocks.unlockRequests = []
  mocks.lockedRequests = []
  mocks.scopeChecks = []
  mocks.staticPageHead.mockImplementation((key: string) => ({ kind: 'head', key }))
  mocks.getShellState.mockReturnValue(null)
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getVaultSecrets.mockResolvedValue([])
  mocks.setVaultSecretPublic.mockResolvedValue(undefined)
  mocks.workspaceScopeId.mockImplementation((workspace: any) => `scope:${workspace.id}`)
  mocks.openDetail.mockImplementation(() => undefined)
  mocks.openCollaboratorKeys.mockImplementation(() => undefined)
  mocks.openEnvPrune.mockImplementation(() => undefined)
  mocks.confirmDelete.mockImplementation(() => undefined)
  mocks.openLogin.mockImplementation(() => undefined)
  mocks.openMenu.mockImplementation(() => undefined)
  mocks.getMoveItems.mockReturnValue([{ label: 'Move' }])
  mocks.openShare.mockImplementation((config: any) => {
    mocks.openShareConfigs.push(config)
  })
  mocks.setMek.mockImplementation(() => undefined)
  mocks.ensureVaultReadyForUse.mockResolvedValue(undefined)
  mocks.requireVaultUnlocked.mockImplementation((reason: string, run: any, onCancel?: any) => {
    mocks.unlockRequests.push({ reason, run, onCancel })
    void Promise.resolve(run(mocks.mek))
  })
  mocks.resolveScopeKey.mockImplementation(async (workspaceId: string | null) => ({
    key: mocks.scopeKey,
    scheme: 'mek',
    workspaceId,
  }))
  mocks.looksEncrypted.mockImplementation(
    (value: string | null | undefined) => typeof value === 'string' && value.startsWith('enc:'),
  )
  mocks.unsealVaultRow.mockImplementation(async (row: any) => row.__fields ?? {})
  mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
  mocks.workspaceObjectAadsForMeta.mockReturnValue(undefined)
  mocks.customFieldPairs.mockImplementation((raw: string | null | undefined) =>
    typeof raw === 'string' && raw
      ? raw.split(',').map((label) => ({ label, value: label }))
      : [],
  )
  mocks.vaultTypeLabel.mockImplementation(
    (item: any) => item.displayType ?? item.itemType ?? item.type ?? 'Item',
  )
  mocks.buildCredentialShareLink.mockResolvedValue({
    url: 'https://share.example/item',
    wrappedDek: 'wrapped-new',
    metadata: 'prepared-meta',
    fields: { name: 'Sealed' },
  })
  mocks.mergeMetadataJson.mockImplementation((raw: any, patch: any) =>
    JSON.stringify({ raw, patch }),
  )
  mocks.readWrappedDek.mockReturnValue(null)
  mocks.rotateVaultShareDek.mockResolvedValue({
    fields: { name: 'Rotated' },
    wrappedDek: 'rotated-dek',
    metadata: 'rotated-meta',
  })
  mocks.rotateVaultShareDekWithKey.mockResolvedValue({
    fields: { name: 'Rotated Key' },
    wrappedDek: 'rotated-wdek',
  })
  mocks.sealedVaultFieldPatch.mockImplementation((fields: any, name: string) =>
    fields ? { name: fields.name ?? name } : {},
  )
  mocks.buildPendingVaultUpdate.mockImplementation((item: any, patch: any) => ({
    ...item,
    ...patch,
    localOnly: true,
    pendingKind: 'update',
  }))
  mocks.buildPendingVaultDelete.mockImplementation((item: any) => ({
    ...item,
    localOnly: true,
    pendingKind: 'delete',
  }))
  mocks.deleteLocalVaultItem.mockResolvedValue(undefined)
  mocks.saveLocalVaultItem.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.useCachedRows.mockImplementation(() => mocks.cachedRows)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localRows }))
  mocks.mergeLocalRows.mockImplementation((...args: any[]) => {
    mocks.mergeArgs = args
    return mocks.mergedSecrets
  })
  mocks.nudgeSync.mockImplementation(() => undefined)
  mocks.resolveCachedShelfUserId.mockResolvedValue(null)
  mocks.vaultItemMatchesScope.mockImplementation((item: any, scope: any) => {
    mocks.scopeChecks.push([item, scope])
    return true
  })
  mocks.vaultSecretsCacheKey.mockImplementation(
    (userId: string, scope: string | null) => `vault:${userId}:${scope ?? 'all'}`,
  )
  mocks.vaultSecretsFallbackKey.mockImplementation((userId: string) => `vault:${userId}`)
  mocks.writeVaultSecretsCache.mockResolvedValue([])
  if (!navigator.clipboard) {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: mocks.clipWrite },
    })
  } else {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: mocks.clipWrite },
    })
  }
})

describe('vault index loader and head', () => {
  it('builds static head metadata', () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'vault' })
  })

  it('loads shell data in the browser and session data on the server', async () => {
    mocks.getShellState.mockReturnValueOnce(null)
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: false,
      userId: null,
      offline: false,
    })
    mocks.getShellState.mockReturnValueOnce({ user: { id: 'u2' } })
    await expect((Route as any).loader()).resolves.toEqual({
      signedIn: true,
      userId: 'u2',
      offline: false,
    })

    const originalWindow = globalThis.window
    vi.stubGlobal('window', undefined)
    try {
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u3' })
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: true,
        userId: 'u3',
        offline: false,
      })
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: false,
        userId: null,
        offline: false,
      })
      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      await expect((Route as any).loader()).resolves.toEqual({
        signedIn: false,
        userId: null,
        offline: true,
      })
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })
})

describe('vault index session, recovery, and sync', () => {
  it('syncs shell user changes and resets when signed out', async () => {
    render(<RouteComponent />)
    await flush()
    expect(mocks.vaultSecretsCacheKey).toHaveBeenCalledWith('u1', 'scope:w1')
    expect(mocks.vaultSecretsFallbackKey).toHaveBeenCalledWith('u1')
    expect(mocks.useCachedRows).toHaveBeenLastCalledWith('vault:u1:scope:w1', 'vault:u1')
    expect(mocks.useLocalRows).toHaveBeenCalledWith('vault')

    mocks.shellUser = { id: 'u2' }
    const view = render(<RouteComponent />)
    await flush()
    expect(mocks.vaultSecretsCacheKey).toHaveBeenCalledWith('u2', 'scope:w1')
    view.unmount()

    mocks.shellUser = null
    mocks.loaderData = { signedIn: true, userId: 'u1', offline: false }
    render(<RouteComponent />)
    await flush()
    expect(mocks.useCachedRows).toHaveBeenLastCalledWith('__vault_empty__', undefined)
    expect(screen.getByText('Sign in to see your vault')).toBeInTheDocument()
  })

  it('recovers a session from the server and resets offline state', async () => {
    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u9' })
    render(<RouteComponent />)
    await flush()
    expect(mocks.getCurrentSession).toHaveBeenCalled()
    expect(mocks.vaultSecretsCacheKey).toHaveBeenCalledWith('u9', 'scope:w1')
    expect(mocks.getVaultSecrets).toHaveBeenCalled()
    expect(screen.getByText('No vault items yet')).toBeInTheDocument()
  })

  it('recovers a cached identity differently offline and online', async () => {
    const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    try {
      mocks.loaderData = { signedIn: false, userId: null, offline: true }
      mocks.shellUser = null
      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      mocks.resolveCachedShelfUserId.mockResolvedValueOnce('cached-offline')
      setOnLine(false)
      const offlineView = render(<RouteComponent />)
      await flush()
      expect(mocks.vaultSecretsCacheKey).toHaveBeenCalledWith('cached-offline', 'scope:w1')
      expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
      offlineView.unmount()

      mocks.loaderData = { signedIn: false, userId: null, offline: false }
      mocks.shellUser = null
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.resolveCachedShelfUserId.mockResolvedValueOnce('cached-online')
      setOnLine(true)
      render(<RouteComponent />)
      await flush()
      expect(mocks.vaultSecretsCacheKey).toHaveBeenCalledWith('cached-online', 'scope:w1')
      expect(mocks.getVaultSecrets).toHaveBeenCalled()
    } finally {
      restoreOnLine(originalOnline)
    }
  })

  it('stays signed out when no session or cached identity exists', async () => {
    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.resolveCachedShelfUserId.mockResolvedValueOnce(null)
    render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Sign in to see your vault')).toBeInTheDocument()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
  })

  it('cancels recovery after unmount', async () => {
    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    const pending = deferred<any>()
    mocks.getCurrentSession.mockReturnValueOnce(pending.promise)
    mocks.resolveCachedShelfUserId.mockResolvedValueOnce('cached-cancel')
    const view = render(<RouteComponent />)
    view.unmount()
    await act(async () => {
      pending.resolve({ id: 'u-late' })
      await Promise.resolve()
    })
    await flush()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
  })

  it('recovers and refreshes on online events and ignores cancelled online work', async () => {
    render(<RouteComponent />)
    await flush()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(2)
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()

    const pending = deferred<any>()
    mocks.getCurrentSession.mockReturnValueOnce(pending.promise)
    mocks.loaderData = { signedIn: false, userId: null, offline: true }
    mocks.shellUser = null
    const view = render(<RouteComponent />)
    view.unmount()
    await act(async () => {
      window.dispatchEvent(new Event('online'))
      pending.resolve(null)
      await Promise.resolve()
    })
  })

  it('fetches vault rows, ignores non-array responses, and cancels stale fetches', async () => {
    const row = vaultRow()
    mocks.getVaultSecrets.mockResolvedValueOnce([row])
    const first = render(<RouteComponent />)
    await flush()
    expect(mocks.writeVaultSecretsCache).toHaveBeenCalledWith('u1', 'scope:w1', [row])
    expect(mocks.mergeArgs?.[0]).toEqual([row])
    first.unmount()

    mocks.writeVaultSecretsCache.mockClear()
    mocks.getVaultSecrets.mockResolvedValueOnce(undefined)
    const second = render(<RouteComponent />)
    await flush()
    expect(mocks.writeVaultSecretsCache).not.toHaveBeenCalled()
    second.unmount()

    const pending = deferred<any>()
    mocks.getVaultSecrets.mockReturnValueOnce(pending.promise)
    const third = render(<RouteComponent />)
    await flush()
    third.unmount()
    await act(async () => {
      pending.resolve([row])
      await Promise.resolve()
    })
    expect(mocks.writeVaultSecretsCache).not.toHaveBeenCalled()
  })

  it('skips fetching when signed out, missing a user, or offline', async () => {
    mocks.loaderData = { signedIn: true, userId: 'u1', offline: true }
    const offline = render(<RouteComponent />)
    await flush()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
    offline.unmount()

    mocks.loaderData = { signedIn: true, userId: null, offline: false }
    mocks.shellUser = undefined
    const noUser = render(<RouteComponent />)
    await flush()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    noUser.unmount()

    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    mocks.ensureVaultReadyForUse.mockClear()
    const signedOut = render(<RouteComponent />)
    await flush()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
    signedOut.unmount()
  })

  it('handles fetch failures offline, online, cancelled, without navigator, and write failures', async () => {
    const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    const originalNavigator = globalThis.navigator
    try {
      setOnLine(false)
      mocks.getVaultSecrets.mockRejectedValueOnce(new Error('offline'))
      const offline = render(<RouteComponent />)
      await flush()
      offline.unmount()

      setOnLine(true)
      mocks.getVaultSecrets.mockRejectedValueOnce(new Error('online'))
      const online = render(<RouteComponent />)
      await flush()
      online.unmount()

      const cancelled = deferred<any>()
      mocks.getVaultSecrets.mockReturnValueOnce(cancelled.promise)
      const pending = render(<RouteComponent />)
      await flush()
      pending.unmount()
      await act(async () => {
        cancelled.reject(new Error('late'))
        await Promise.resolve()
      })

      const noNavigator = deferred<any>()
      mocks.getVaultSecrets.mockReturnValueOnce(noNavigator.promise)
      const noNavView = render(<RouteComponent />)
      await flush()
      vi.stubGlobal('navigator', undefined)
      await act(async () => {
        noNavigator.reject(new Error('no navigator'))
        await Promise.resolve()
      })
      noNavView.unmount()
      vi.stubGlobal('navigator', originalNavigator)

      mocks.getVaultSecrets.mockResolvedValueOnce([vaultRow()])
      mocks.writeVaultSecretsCache.mockRejectedValueOnce(new Error('cache write'))
      const writeFail = render(<RouteComponent />)
      await flush()
      writeFail.unmount()
    } finally {
      restoreOnLine(originalOnline)
      vi.stubGlobal('navigator', originalNavigator)
    }
  })

  it('handles vault events, composer launching, and vault readiness', async () => {
    const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    const originalNavigator = globalThis.navigator
    try {
      mocks.mergedSecrets = [vaultRow()]
      mocks.getVaultSecrets.mockResolvedValue([vaultRow()])
      render(<RouteComponent />)
      await flush()
      expect(mocks.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)

      expect(screen.getByTestId('vault-composer')).toHaveAttribute('data-open', 'false')
      fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
      expect(screen.getByTestId('vault-composer')).toHaveAttribute('data-open', 'true')
      fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
      expect(screen.getByTestId('vault-composer')).toHaveAttribute('data-open', 'false')
      fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
      fireEvent.click(screen.getByRole('button', { name: 'Saved composer' }))
      expect(screen.getByTestId('vault-composer')).toHaveAttribute('data-open', 'false')
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:vault-add'))
      })
      expect(screen.getByTestId('vault-composer')).toHaveAttribute('data-open', 'true')

      mocks.getVaultSecrets.mockClear()
      setOnLine(true)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      })
      await flush()
      expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)

      setOnLine(false)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      })
      await flush()
      expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)

      vi.stubGlobal('navigator', undefined)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
      })
      await flush()
      expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(2)
      vi.stubGlobal('navigator', originalNavigator)

      mocks.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('unlock fail'))
      const rejected = render(<RouteComponent />)
      await flush()
      rejected.unmount()
    } finally {
      restoreOnLine(originalOnline)
      vi.stubGlobal('navigator', originalNavigator)
    }
  })
})

describe('vault index unsealing and display', () => {
  it('unseals items with workspace metadata and handles failures', async () => {
    mocks.mek = new Uint8Array([7])
    mocks.activeWorkspace = { id: 'w1', keychainScope: true }
    const v1 = vaultRow({
      id: 'v1',
      pendingMetadata: 'meta-1',
      metadata: 'base-meta',
      name: 'enc:original',
      username: 'enc:username',
      url: 'enc:url',
      customFields: 'enc:fields',
      __fields: {
        name: 'Unsealed Name',
        username: 'unsealed-user',
        url: 'https://unsealed.example/path',
        customFields: 'A,B',
      },
    })
    const v2 = vaultRow({
      id: 'v2',
      pendingMetadata: undefined,
      metadata: 'meta-null',
      name: 'Second',
      dek: 'raw-dek',
      __fields: { name: 'ignored' },
    })
    const v3 = vaultRow({
      id: 'v3',
      pendingMetadata: null,
      metadata: 'meta-noworkspace',
      name: 'Third',
      dek: null,
      __fields: { name: 'Third Unsealed' },
    })
    mocks.mergedSecrets = [v1, v2, v3]
    mocks.getVaultSecrets.mockResolvedValue([v1, v2, v3])
    mocks.parseWorkspaceObjectKeyMeta.mockImplementation((raw: string | null | undefined) => {
      if (raw === 'meta-1') return { workspaceId: 'w1', workspaceKeyId: 'k1', epoch: 2 }
      if (raw === 'meta-noworkspace') return { workspaceId: null, workspaceKeyId: 'k0', epoch: 0 }
      return null
    })
    mocks.workspaceObjectAadsForMeta.mockImplementation((meta: any) =>
      meta?.workspaceId === 'w1' ? { dataAad: 'data-ad', dekAad: 'dek-ad' } : undefined,
    )
    mocks.readWrappedDek.mockImplementation((row: any) =>
      row.id === 'v1' ? 'wrapped-v1' : null,
    )
    mocks.unsealVaultRow.mockImplementation(async (row: any) => {
      if (row.id === 'v2') throw new Error('broken seal')
      return row.__fields
    })
    render(<RouteComponent />)
    await flush()

    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('meta-1')
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('meta-null')
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('meta-noworkspace')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w1', { keyId: 'k1', epoch: 2 })
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, { keyId: 'k0', epoch: 0 })
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v1', dek: 'wrapped-v1' }),
      mocks.scopeKey,
      'data-ad',
      'dek-ad',
    )
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v2', dek: 'raw-dek' }),
      mocks.scopeKey,
      undefined,
      undefined,
    )
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v3', dek: null }),
      mocks.scopeKey,
      undefined,
      undefined,
    )
    const card = screen.getByTestId('vault-card-vault:v1')
    expect(within(card).getByText('Unsealed Name')).toBeInTheDocument()
    expect(within(card).getByText('unsealed-user')).toBeInTheDocument()
    expect(card.querySelector('img')).toHaveAttribute(
      'src',
      'https://www.google.com/s2/favicons?domain=unsealed.example&sz=64',
    )
    expect(within(screen.getByTestId('vault-card-vault:v3')).getByText('Third Unsealed')).toBeInTheDocument()
  })

  it('cancels unsealing after unmount and clears when keychain scope is disallowed', async () => {
    mocks.mek = new Uint8Array([8])
    mocks.mergedSecrets = [vaultRow()]
    const pending = deferred<any>()
    mocks.unsealVaultRow.mockReturnValueOnce(pending.promise)
    const view = render(<RouteComponent />)
    await flush()
    view.unmount()
    await act(async () => {
      pending.resolve({ name: 'Late' })
      await Promise.resolve()
    })

    mocks.mek = new Uint8Array([9])
    mocks.activeWorkspace = { id: 'w1', keychainScope: false }
    mocks.mergedSecrets = [vaultRow()]
    mocks.unsealVaultRow.mockClear()
    render(<RouteComponent />)
    await flush()
    expect(mocks.unsealVaultRow).not.toHaveBeenCalled()
    expect(screen.getByText('No items in this workspace')).toBeInTheDocument()
    expect(
      screen.getByText('Switch back to Personal or another workspace to see your other vault items.'),
    ).toBeInTheDocument()
  })

  it('renders card metadata, filters, empty states, and alternate stubs', async () => {
    mocks.mergedSecrets = [
      vaultRow({
        id: 'v1',
        name: 'GitHub',
        username: 'octocat',
        url: 'https://github.com',
        isPublic: true,
        displayType: 'Login',
      }),
      vaultRow({
        id: 'v2',
        name: 'enc:secret',
        username: 'enc:user',
        url: 'enc:url',
        customFields: 'enc:fields',
        displayType: 'Login',
      }),
      vaultRow({
        id: 'v3',
        itemType: 'env',
        type: 'env',
        name: 'enc:env',
        customFields: 'enc:fields',
        displayType: 'Env',
      }),
      vaultRow({
        id: 'v4',
        itemType: 'env',
        type: 'env',
        name: 'Bundle',
        customFields: 'A,B',
        displayType: 'Env',
      }),
      vaultRow({
        id: 'v5',
        itemType: 'env',
        type: 'env',
        name: 'Single',
        customFields: 'A',
        displayType: 'Env',
      }),
      vaultRow({
        id: 'v6',
        name: '',
        username: '',
        url: null,
        customFields: null,
        displayType: 'Secure note',
      }),
      vaultRow({
        id: 'v7',
        itemType: '',
        type: 'login',
        name: 'Bad URL',
        url: 'not a url',
        displayType: 'Login',
      }),
      vaultRow({
        id: 'v8',
        name: 'Empty URL',
        url: '',
        username: null,
        displayType: 'Login',
      }),
      vaultRow({
        id: 'v9',
        itemType: '',
        type: 'env',
        name: 'Typed Env',
        customFields: null,
        displayType: 'Env',
      }),
      vaultRow({
        id: 'v10',
        itemType: 'login',
        type: 'login',
        name: 'Legacy Env',
        customFields: null,
        isEnv: true,
        displayType: 'Login',
      }),
    ]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    render(<RouteComponent />)
    await flush()

    const card1 = screen.getByTestId('vault-card-vault:v1')
    expect(within(card1).getByText('GitHub')).toBeInTheDocument()
    expect(within(card1).getByText('octocat')).toBeInTheDocument()
    expect(card1.querySelector('img')).toHaveAttribute(
      'src',
      'https://www.google.com/s2/favicons?domain=github.com&sz=64',
    )
    expect(within(card1).getByTestId('sync-vault-v1')).toBeInTheDocument()
    expect(within(card1).getByRole('button', { name: 'Manage sharing' })).toHaveAttribute(
      'data-busy',
      'false',
    )
    expect(within(card1).getByRole('button', { name: 'Manage sharing' })).toHaveAttribute(
      'data-accent',
      '#6366F1',
    )

    const card2 = screen.getByTestId('vault-card-vault:v2')
    expect(within(card2).getByText('Encrypted Secret')).toBeInTheDocument()
    expect(within(card2).getByText('••••••••')).toBeInTheDocument()
    expect(card2.querySelector('img')).toBeNull()
    expect(within(card2).getByText('E')).toBeInTheDocument()

    const card3 = screen.getByTestId('vault-card-vault:v3')
    expect(within(card3).getByText('Encrypted Env')).toBeInTheDocument()
    expect(within(card3).getByText('Environment bundle')).toBeInTheDocument()
    expect(within(card3).getByText('Env')).toBeInTheDocument()

    const card4 = screen.getByTestId('vault-card-vault:v4')
    expect(within(card4).getByText('2 variables')).toBeInTheDocument()
    const card5 = screen.getByTestId('vault-card-vault:v5')
    expect(within(card5).getByText('1 variable')).toBeInTheDocument()
    const card6 = screen.getByTestId('vault-card-vault:v6')
    expect(within(card6).getByText('Encrypted Secret')).toBeInTheDocument()
    expect(within(card6).getByText('Secure note')).toBeInTheDocument()
    expect(within(card6).getByText('E')).toBeInTheDocument()
    const card7 = screen.getByTestId('vault-card-vault:v7')
    expect(within(card7).getByText('Bad URL')).toBeInTheDocument()
    expect(card7.querySelector('img')).toBeNull()
    const card8 = screen.getByTestId('vault-card-vault:v8')
    expect(within(card8).getByText('Empty URL')).toBeInTheDocument()
    const card9 = screen.getByTestId('vault-card-vault:v9')
    expect(within(card9).getByText('Typed Env')).toBeInTheDocument()
    expect(within(card9).getByText('Env')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Env/ }))
    expect(screen.queryByTestId('vault-card-vault:v1')).not.toBeInTheDocument()
    expect(screen.getByTestId('vault-card-vault:v4')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Env/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /^Env/ }))
    expect(screen.getByTestId('vault-card-vault:v1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Login/ }))
    expect(screen.queryByTestId('vault-card-vault:v4')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^All/ }))
    expect(screen.getByTestId('vault-card-vault:v4')).toBeInTheDocument()
  })

  it('renders empty states for signed-out caches, missing workspace scopes, and no secrets', async () => {
    mocks.shellUser = null
    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.mergedSecrets = [vaultRow()]
    const signedOut = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Sign in to see your vault')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    signedOut.unmount()

    mocks.loaderData = { signedIn: true, userId: 'u1', offline: false }
    mocks.shellUser = { id: 'u1' }
    mocks.mergedSecrets = []
    mocks.getVaultSecrets.mockResolvedValueOnce([vaultRow()])
    const noMerged = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('No items yet')).toBeInTheDocument()
    expect(
      screen.getByText('Vault items you save in a Kylrix app will appear here, grouped by type.'),
    ).toBeInTheDocument()
    noMerged.unmount()

    mocks.defaultWorkspaceName = 'Home'
    mocks.activeWorkspace = { id: 'w1', keychainScope: true }
    mocks.mergedSecrets = [vaultRow()]
    mocks.vaultItemMatchesScope.mockReturnValueOnce(false)
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const noScoped = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('No items in this workspace')).toBeInTheDocument()
    expect(
      screen.getByText('Switch back to Home or another workspace to see your other vault items.'),
    ).toBeInTheDocument()
    noScoped.unmount()

    mocks.activeWorkspace = null
    mocks.mergedSecrets = []
    const emptySignedIn = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('No vault items yet')).toBeInTheDocument()
    expect(screen.getByText('Add an item to get started.')).toBeInTheDocument()
    expect(mocks.useCachedRows).toHaveBeenLastCalledWith('vault:u1:all', 'vault:u1')
    emptySignedIn.unmount()
  })

  it('opens cards, triggers menus, filters, and handles locks and composer', async () => {
    const item = vaultRow({
      id: 'v1',
      name: 'GitHub',
      isPublic: true,
      workspaceId: 'w1',
    })
    const nullWorkspace = vaultRow({ id: 'vws', name: 'No workspace', workspaceId: null })
    mocks.mergedSecrets = [item, nullWorkspace]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    render(<RouteComponent />)
    await flush()

    const card = screen.getByTestId('vault-card-vault:v1')
    fireEvent.click(card)
    expect(mocks.unlockRequests.at(-1)?.reason).toBe('Unlock your vault to open this item')
    expect(mocks.openDetail).toHaveBeenCalledWith('vault', 'v1')

    fireEvent.keyDown(card, { key: 'Enter' })
    fireEvent.keyDown(card, { key: ' ' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(card, { key: 'a' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)

    const shareButton = within(card).getByRole('button', { name: 'Manage sharing' })
    fireEvent.keyDown(shareButton, { key: 'Enter' })
    expect(mocks.openDetail).toHaveBeenCalledTimes(3)

    fireEvent.contextMenu(card)
    const menu = mocks.openMenu.mock.calls.at(-1)![0]
    expect(menu.title).toBe('Vault: GitHub')
    expect(menu.items).toEqual(mocks.menuItems)
    const menuConfig = mocks.menuConfigs.at(-1)
    expect(menuConfig.kind).toBe('vault')
    expect(menuConfig.isPublic).toBe(true)
    expect(mocks.getMoveItems).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'vault',
        id: 'v1',
        title: 'GitHub',
        row: item,
        sourceWorkspaceId: 'w1',
      }),
    )
    expect(menuConfig.onPruneEnv).toBeUndefined()
    menuConfig.onOpen()
    expect(mocks.openDetail).toHaveBeenLastCalledWith('vault', 'v1')
    menuConfig.onCollaboratorKeys()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('vault', 'v1', 'GitHub')
    menuConfig.onCopyText()
    expect(mocks.clipWrite).toHaveBeenCalledWith('GitHub')
    menuConfig.onToggleShare()
    expect(mocks.openShare).toHaveBeenCalled()
    menuConfig.onDelete()
    expect(mocks.confirmDelete).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'vault', id: 'v1', title: 'GitHub' }),
    )

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:vws'))
    const nullConfig = mocks.menuConfigs.at(-1)
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'vws', sourceWorkspaceId: null }),
    )
    expect(nullConfig.onPruneEnv).toBeUndefined()

  })
})

describe('vault index sharing and removal', () => {
  it('shares public links with prepared metadata, fields, and wrapped keys', async () => {
    const item = vaultRow({
      id: 'v1',
      name: 'GitHub',
      isPublic: true,
      pendingMetadata: 'pending-meta',
      metadata: 'base-meta',
    })
    mocks.mergedSecrets = [item]
    mocks.getVaultSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w1',
      workspaceKeyId: 'k1',
      epoch: 3,
    })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'data-ad', dekAad: 'dek-ad' })
    mocks.readWrappedDek.mockReturnValue('old-wrapped')
    mocks.sealedVaultFieldPatch.mockReturnValue({ name: 'Patched' })
    render(<RouteComponent />)
    await flush()

    const card = screen.getByTestId('vault-card-vault:v1')
    fireEvent.click(within(card).getByRole('button', { name: 'Manage sharing' }))
    const share = mocks.openShareConfigs.at(-1)
    expect(share).toMatchObject({
      resourceType: 'vault item',
      resourceId: 'v1',
      title: 'GitHub',
      isPublic: true,
      accentColor: '#6366F1',
    })
    expect(share.description).toContain('unlock key stays in the link')
    await expect(share.enableShare()).resolves.toBe('https://share.example/item')

    expect(mocks.unlockRequests.at(-1)?.reason).toBe('Unlock your vault to share this item')
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('pending-meta')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w1', { keyId: 'k1', epoch: 3 })
    expect(mocks.buildCredentialShareLink).toHaveBeenCalledWith(
      { id: 'v1', dek: 'old-wrapped', metadata: 'pending-meta' },
      mocks.scopeKey,
      'data-ad',
      'dek-ad',
    )
    expect(mocks.sealedVaultFieldPatch).toHaveBeenCalledWith({ name: 'Sealed' }, 'GitHub')
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('prepared-meta', {
      dek: 'wrapped-new',
      isPublic: true,
      isGuest: true,
      isShared: true,
    })
    expect(mocks.setVaultSecretPublic).toHaveBeenCalledWith({ data: { id: 'v1', isPublic: true } })
    expect(mocks.buildPendingVaultUpdate).toHaveBeenCalledWith(item, {
      name: 'Patched',
      isPublic: true,
      isGuest: true,
      isShared: true,
      dek: 'wrapped-new',
      pendingMetadata: JSON.stringify({
        raw: 'prepared-meta',
        patch: { dek: 'wrapped-new', isPublic: true, isGuest: true, isShared: true },
      }),
      shareChanged: true,
    })
    expect(mocks.saveLocalVaultItem).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()

    mocks.buildCredentialShareLink.mockClear()
    await expect(share.getShareUrl()).resolves.toBe('https://share.example/item')
    expect(mocks.unlockRequests.at(-1)?.reason).toBe('Unlock your vault to open this share link')
    await expect(share.disableShare()).resolves.toBeUndefined()
    expect(mocks.unlockRequests.at(-1)?.reason).toBe('Unlock your vault to manage sharing')
  })

  it('handles public share fallbacks for missing metadata, fields, and wrapped keys', async () => {
    const item = vaultRow({
      id: 'v2',
      name: 'Fallback',
      pendingMetadata: null,
      metadata: 'item-meta',
      itemType: '',
      type: '',
      dek: null,
      isPublic: false,
    })
    mocks.mergedSecrets = [item]
    mocks.getVaultSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.buildCredentialShareLink.mockResolvedValue({
      url: 'https://share.example/fallback',
      wrappedDek: null,
      metadata: null,
      fields: null,
    })
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v2')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const share = mocks.openShareConfigs.at(-1)
    expect(share.isPublic).toBe(false)
    await expect(share.enableShare()).resolves.toBe('https://share.example/fallback')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    expect(mocks.sealedVaultFieldPatch).not.toHaveBeenCalled()
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, 'item-meta', {
      itemType: 'login',
    })
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(
      2,
      JSON.stringify({ raw: 'item-meta', patch: { itemType: 'login' } }),
      { isPublic: true, isGuest: true, isShared: true },
    )
    expect(mocks.buildPendingVaultUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v2' }),
      expect.objectContaining({ dek: null, pendingMetadata: expect.any(String), shareChanged: true }),
    )
  })

  it('uses item type fallbacks and falls back metadata with wrapped key present', async () => {
    const item = vaultRow({
      id: 'v3',
      name: 'Typed',
      pendingMetadata: undefined,
      metadata: 'item-meta',
      itemType: '',
      type: 'api_key',
      dek: 'item-dek',
    })
    mocks.mergedSecrets = [item]
    mocks.getVaultSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: null })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: null, dekAad: undefined })
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.buildCredentialShareLink.mockResolvedValue({
      url: 'https://share.example/typed',
      wrappedDek: null,
      metadata: null,
      fields: null,
    })
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v3')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const share = mocks.openShareConfigs.at(-1)
    await expect(share.enableShare()).resolves.toBe('https://share.example/typed')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, {
      keyId: undefined,
      epoch: undefined,
    })
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, 'item-meta', {
      itemType: 'api_key',
      dek: 'item-dek',
    })
  })

  it('handles wdek_v1 rotations, missing keys, and disabling shares', async () => {
    const item = vaultRow({
      id: 'v4',
      name: 'Wdek',
      metadata: 'wdek-meta',
      dek: 'old-dek',
    })
    const typedItem = vaultRow({
      id: 'v4b',
      name: 'Wdek Typed',
      metadata: 'wdek-meta',
      itemType: '',
      type: 'api_key',
      dek: null,
    })
    const blankItem = vaultRow({
      id: 'v4c',
      name: 'Wdek Blank',
      metadata: 'wdek-meta',
      itemType: '',
      type: '',
      dek: null,
    })
    mocks.mergedSecrets = [item, typedItem, blankItem]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: 'w1' })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'aad', dekAad: 'dek-aad' })
    mocks.resolveScopeKey.mockResolvedValue({
      key: mocks.scopeKey,
      scheme: 'wdek_v1',
      workspaceId: 'w1',
    })
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.rotateVaultShareDekWithKey
      .mockResolvedValueOnce({
        fields: { name: 'Rotated Key' },
        wrappedDek: 'rotated-wdek',
      })
      .mockResolvedValueOnce({
        fields: null,
        wrappedDek: null,
      })
      .mockResolvedValueOnce({
        fields: { name: 'Blank Key' },
        wrappedDek: null,
      })
      .mockResolvedValueOnce(null)
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v4')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const share = mocks.openShareConfigs.at(-1)
    await expect(share.disableShare()).resolves.toBeUndefined()
    expect(mocks.rotateVaultShareDekWithKey).toHaveBeenCalledWith(
      undefined,
      mocks.scopeKey,
      'aad',
      'dek-aad',
    )
    expect(mocks.setVaultSecretPublic).toHaveBeenCalledWith({ data: { id: 'v4', isPublic: false } })
    expect(mocks.buildPendingVaultUpdate).toHaveBeenCalledWith(
      item,
      expect.objectContaining({
        isPublic: false,
        isGuest: false,
        isShared: false,
        dek: 'rotated-wdek',
        shareChanged: true,
      }),
    )

    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v4b')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const typedShare = mocks.openShareConfigs.at(-1)
    await expect(typedShare.disableShare()).resolves.toBeUndefined()
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('wdek-meta', {
      itemType: 'api_key',
      isPublic: false,
      isGuest: false,
      isShared: false,
    })

    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v4c')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const blankShare = mocks.openShareConfigs.at(-1)
    await expect(blankShare.disableShare()).resolves.toBeUndefined()
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('wdek-meta', {
      itemType: 'login',
      isPublic: false,
      isGuest: false,
      isShared: false,
    })

    await expect(blankShare.disableShare()).rejects.toThrow('Unlock your vault to manage sharing')
  })

  it('handles legacy and mek rotations including null metadata and keys', async () => {
    const item = vaultRow({
      id: 'v5',
      name: 'Legacy',
      metadata: 'legacy-meta',
      dek: 'old-dek',
    })
    const bareItem = vaultRow({
      id: 'v5n',
      name: 'Bare Legacy',
      metadata: 'legacy-meta',
      dek: null,
    })
    mocks.mergedSecrets = [item, bareItem]
    mocks.getVaultSecrets.mockResolvedValue([item, bareItem])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    mocks.resolveScopeKey.mockResolvedValue({
      key: mocks.scopeKey,
      scheme: 'legacy',
      workspaceId: null,
    })
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.rotateVaultShareDek
      .mockResolvedValueOnce({
        fields: { name: 'Legacy Rotated' },
        wrappedDek: null,
        metadata: null,
      })
      .mockResolvedValueOnce({
        fields: { name: 'No Dek' },
        wrappedDek: null,
        metadata: 'rotated-meta',
      })
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v5')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const share = mocks.openShareConfigs.at(-1)
    await expect(share.disableShare()).resolves.toBeUndefined()
    expect(mocks.rotateVaultShareDek).toHaveBeenCalledWith(
      { id: 'v5', dek: 'old-dek', metadata: 'legacy-meta' },
      mocks.scopeKey,
    )
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('legacy-meta', {
      dek: 'old-dek',
      isPublic: false,
      isGuest: false,
      isShared: false,
    })

    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v5n')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const bareShare = mocks.openShareConfigs.at(-1)
    await expect(bareShare.disableShare()).resolves.toBeUndefined()
    expect(mocks.mergeMetadataJson).toHaveBeenLastCalledWith('rotated-meta', {
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
  })

  it('rejects locked, thrown, and non-error share failures', async () => {
    const item = vaultRow({ id: 'v6', name: 'Errors' })
    mocks.mergedSecrets = [item]
    mocks.getVaultSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v6')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const share = mocks.openShareConfigs.at(-1)

    mocks.requireVaultUnlocked.mockImplementationOnce((reason: string, _run: any, onCancel?: any) => {
      mocks.lockedRequests.push({ reason, onCancel })
      onCancel?.()
    })
    await expect(share.enableShare()).rejects.toThrow(
      'Vault access is needed to manage sharing',
    )
    expect(mocks.lockedRequests.at(-1)?.reason).toBe('Unlock your vault to share this item')

    mocks.requireVaultUnlocked.mockImplementationOnce((reason: string, _run: any, onCancel?: any) => {
      mocks.lockedRequests.push({ reason, onCancel })
      onCancel?.()
    })
    fireEvent.click(screen.getByTestId('vault-card-vault:v6'))
    expect(mocks.lockedRequests).toHaveLength(2)
    expect(mocks.openDetail).not.toHaveBeenCalled()

    mocks.resolveScopeKey.mockRejectedValueOnce(new Error('scope error'))
    await expect(share.enableShare()).rejects.toThrow('scope error')

    mocks.resolveScopeKey.mockRejectedValueOnce('bad scope')
    await expect(share.enableShare()).rejects.toThrow('Could not update sharing')

    mocks.buildCredentialShareLink.mockRejectedValueOnce(new Error('build error'))
    await expect(share.enableShare()).rejects.toThrow('build error')

    mocks.buildCredentialShareLink.mockRejectedValueOnce('bad build')
    await expect(share.enableShare()).rejects.toThrow('Could not update sharing')
  })

  it('skips network updates for local creates and handles busy shares', async () => {
    const item1 = vaultRow({
      id: 'v7',
      name: 'Local Create',
      localOnly: true,
      pendingKind: 'create',
    })
    const item2 = vaultRow({ id: 'v8', name: 'Second' })
    mocks.mergedSecrets = [item1, item2]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    const pendingSave = deferred<void>()
    mocks.saveLocalVaultItem.mockImplementationOnce(() => pendingSave.promise)
    render(<RouteComponent />)
    await flush()

    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v7')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const firstShare = mocks.openShareConfigs.at(-1)
    const firstPromise = firstShare.enableShare()
    await flush()
    expect(mocks.setVaultSecretPublic).not.toHaveBeenCalled()
    expect(
      within(screen.getByTestId('vault-card-vault:v7')).getByRole('button', {
        name: 'Share vault item',
      }),
    ).toHaveAttribute('data-busy', 'true')

    fireEvent.click(
      within(screen.getByTestId('vault-card-vault:v8')).getByRole('button', {
        name: 'Share vault item',
      }),
    )
    const secondShare = mocks.openShareConfigs.at(-1)
    await expect(secondShare.enableShare()).resolves.toBeNull()
    expect(mocks.buildCredentialShareLink).toHaveBeenCalledTimes(1)

    pendingSave.resolve()
    await expect(firstPromise).resolves.toBe('https://share.example/item')
    await flush()
    expect(
      within(screen.getByTestId('vault-card-vault:v7')).getByRole('button', {
        name: 'Share vault item',
      }),
    ).toHaveAttribute('data-busy', 'false')
  })

  it('removes local creates and synced items through the delete confirmation', async () => {
    const localCreate = vaultRow({
      id: 'v9',
      name: 'Local Create',
      localOnly: true,
      pendingKind: 'create',
    })
    const synced = vaultRow({ id: 'v10', name: 'Synced' })
    mocks.mergedSecrets = [localCreate, synced]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    mocks.confirmDelete.mockImplementation((config: any) => {
      ;(mocks.confirmDelete as any).lastConfig = config
    })
    render(<RouteComponent />)
    await flush()

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:v9'))
    const localConfig = mocks.menuConfigs.at(-1)
    localConfig.onDelete()
    await act(async () => {
      await (mocks.confirmDelete as any).lastConfig.onConfirm()
    })
    expect(mocks.deleteLocalVaultItem).toHaveBeenCalledWith('v9')
    expect(mocks.cancelPending).toHaveBeenCalledWith('vault', 'v9')

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:v10'))
    const syncConfig = mocks.menuConfigs.at(-1)
    syncConfig.onDelete()
    await act(async () => {
      await (mocks.confirmDelete as any).lastConfig.onConfirm()
    })
    expect(mocks.buildPendingVaultDelete).toHaveBeenCalledWith(synced)
    expect(mocks.saveLocalVaultItem).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v10', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
  })

  it('opens the login drawer from stale signed-out menus and shows env menus', async () => {
    const envItem = vaultRow({
      id: 'v11',
      name: 'Env Item',
      itemType: 'env',
      type: 'env',
      customFields: 'A',
      isPublic: false,
    })
    const legacyEnv = vaultRow({
      id: 'v12',
      name: 'Legacy Env',
      itemType: 'login',
      type: 'login',
      isEnv: true,
    })
    mocks.mergedSecrets = [envItem, legacyEnv]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    render(<RouteComponent />)
    await flush()

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:v11'))
    const envConfig = mocks.menuConfigs.at(-1)
    expect(envConfig.onPruneEnv).toBeTypeOf('function')
    envConfig.onPruneEnv()
    expect(mocks.openEnvPrune).toHaveBeenCalledWith('v11', 'Env Item')

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:v12'))
    const legacyConfig = mocks.menuConfigs.at(-1)
    expect(legacyConfig.onPruneEnv).toBeTypeOf('function')
    legacyConfig.onPruneEnv()
    expect(mocks.openEnvPrune).toHaveBeenCalledWith('v12', 'Legacy Env')

    envConfig.onToggleShare()
    expect(mocks.openShare).toHaveBeenCalled()
  })

  it('shows env menu options for type-fallback and empty-type items', async () => {
    const typedEnv = vaultRow({
      id: 'v13',
      name: 'Typed Fallback Env',
      itemType: '',
      type: 'env',
      displayType: 'Env',
    })
    const blankType = vaultRow({
      id: 'v14',
      name: 'Blank Type',
      itemType: '',
      type: '',
      displayType: 'Custom',
    })
    mocks.mergedSecrets = [typedEnv, blankType]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    render(<RouteComponent />)
    await flush()

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:v13'))
    const typedEnvConfig = mocks.menuConfigs.at(-1)
    expect(typedEnvConfig.onPruneEnv).toBeTypeOf('function')
    typedEnvConfig.onPruneEnv()
    expect(mocks.openEnvPrune).toHaveBeenCalledWith('v13', 'Typed Fallback Env')

    fireEvent.contextMenu(screen.getByTestId('vault-card-vault:v14'))
    const blankConfig = mocks.menuConfigs.at(-1)
    expect(blankConfig.onPruneEnv).toBeUndefined()
  })

  it('shows the unlocked lock button and locks the vault', async () => {
    mocks.mek = new Uint8Array([4])
    mocks.mergedSecrets = [vaultRow()]
    mocks.getVaultSecrets.mockResolvedValue(mocks.mergedSecrets)
    render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Decrypted on this device. Lock when you are done.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Lock vault' }))
    expect(mocks.setMek).toHaveBeenCalledWith(null)
    expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
  })
})
