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
  cachedItems: [] as any[],
  localItems: [] as any[],
  mergedItems: [] as any[],
  mergeArgs: null as any[] | null,
  menuConfigs: [] as any[],
  menuItems: [{ id: 'menu-item' }],
  openShareConfigs: [] as any[],
  unlockRequests: [] as any[],
  lockedRequests: [] as any[],
  scopeChecks: [] as any[],
  remaining: 20,
  totpCode: '123456' as string,
  consumeClickResult: false,
  longPressCallback: null as (() => void) | null | undefined,
  intervalCallback: null as null | (() => void),
  sidebarConfig: null as any,
  sidebarElement: null as any,
  clipboardWrite: vi.fn(),
  setIntervalSpy: vi.fn(),
  clearIntervalSpy: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  getShellState: vi.fn(),
  getCurrentSession: vi.fn(),
  getTotpSecrets: vi.fn(),
  setTotpSecretPublic: vi.fn(),
  workspaceScopeId: vi.fn((workspace: any) => `scope:${workspace.id}`),
  sidebarOpen: vi.fn(),
  openShare: vi.fn(),
  openCollaboratorKeys: vi.fn(),
  confirmDelete: vi.fn(),
  openMenu: vi.fn(),
  getMoveItems: vi.fn(),
  consumeClick: vi.fn(),
  setMek: vi.fn(),
  ensureVaultReadyForUse: vi.fn(),
  requireVaultUnlocked: vi.fn(),
  resolveScopeKey: vi.fn(),
  looksEncrypted: vi.fn(),
  unsealFields: vi.fn(),
  parseWorkspaceObjectKeyMeta: vi.fn(),
  workspaceObjectAadsForMeta: vi.fn(),
  buildTotpShareLink: vi.fn(),
  buildTotpTempShareUrl: vi.fn(),
  mergeMetadataJson: vi.fn(),
  readWrappedDek: vi.fn(),
  sealedTotpFieldPatch: vi.fn(),
  generateTotp: vi.fn(),
  secondsRemaining: vi.fn(),
  buildPendingTotpDelete: vi.fn(),
  buildPendingTotpUpdate: vi.fn(),
  deleteLocalTotpItem: vi.fn(),
  saveLocalTotpItem: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  useCachedRows: vi.fn(),
  useLocalRows: vi.fn(),
  mergeLocalRows: vi.fn(),
  nudgeSync: vi.fn(),
  resolveCachedShelfUserId: vi.fn(),
  vaultItemMatchesScope: vi.fn(),
  vaultTotpCacheKey: vi.fn(),
  vaultTotpFallbackKey: vi.fn(),
  writeVaultTotpCache: vi.fn(),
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

vi.mock('../components/vault/TotpComposer', () => ({
  TotpComposer: ({
    open,
    onClose,
    onSaved,
  }: {
    open: boolean
    onClose: () => void
    onSaved: () => void
  }) => (
    <div data-testid="totp-composer" data-open={String(open)}>
      <button type="button" onClick={onClose}>
        Close composer
      </button>
      <button type="button" onClick={onSaved}>
        Saved composer
      </button>
    </div>
  ),
}))

vi.mock('../components/vault/TotpDetailSidebar', () => ({
  TotpDetailSidebar: ({ api, id }: { api: unknown; id: string }) => (
    <div data-testid="totp-detail" data-id={id} data-api={String(Boolean(api))} />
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

vi.mock('../components/sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({ open: mocks.sidebarOpen }),
}))

vi.mock('../components/sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({
    openCollaboratorKeys: mocks.openCollaboratorKeys,
    confirmDelete: mocks.confirmDelete,
  }),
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

vi.mock('../components/context-menu/useLongPress', () => ({
  useLongPress: (onLongPress?: () => void) => {
    mocks.longPressCallback = onLongPress
    return {
      longPressHandlers: {},
      consumeClick: mocks.consumeClick,
    }
  },
}))

vi.mock('../components/share/ShareStatusButton', () => ({
  ShareStatusButton: ({
    label,
    onClick,
    busy,
    copied,
    isPublic,
    accentColor,
  }: {
    label: string
    onClick: () => void
    busy: boolean
    copied: boolean
    isPublic: boolean
    accentColor: string
  }) => (
    <button
      type="button"
      onClick={onClick}
      data-busy={String(busy)}
      data-copied={String(copied)}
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
  unsealFields: mocks.unsealFields,
  TOTP_FIELDS: ['issuer', 'accountName', 'secretKey', 'url'],
}))

vi.mock('../lib/workspace-keys', () => ({
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  workspaceObjectAadsForMeta: mocks.workspaceObjectAadsForMeta,
}))

vi.mock('../lib/vault-share', () => ({
  buildTotpShareLink: mocks.buildTotpShareLink,
  buildTotpTempShareUrl: mocks.buildTotpTempShareUrl,
  mergeMetadataJson: mocks.mergeMetadataJson,
  readWrappedDek: mocks.readWrappedDek,
  sealedTotpFieldPatch: mocks.sealedTotpFieldPatch,
}))

vi.mock('../lib/totp', () => ({
  generateTotp: mocks.generateTotp,
  secondsRemaining: mocks.secondsRemaining,
}))

vi.mock('../lib/offline/totp-store', () => ({
  buildPendingTotpDelete: mocks.buildPendingTotpDelete,
  buildPendingTotpUpdate: mocks.buildPendingTotpUpdate,
  deleteLocalTotpItem: mocks.deleteLocalTotpItem,
  saveLocalTotpItem: mocks.saveLocalTotpItem,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../server/vault', () => ({
  getTotpSecrets: mocks.getTotpSecrets,
  setTotpSecretPublic: mocks.setTotpSecretPublic,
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
  vaultTotpCacheKey: mocks.vaultTotpCacheKey,
  vaultTotpFallbackKey: mocks.vaultTotpFallbackKey,
  writeVaultTotpCache: mocks.writeVaultTotpCache,
}))

import { Route } from './_app.codes'

const totpRow = (overrides: Record<string, unknown> = {}) => ({
  id: 't1',
  account: 'github',
  encryptedSecret: 'enc:secret',
  accountName: 'octocat',
  issuer: 'GitHub',
  url: 'https://github.com',
  dek: null,
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
  workspaceId: 'w1',
  workspaceIds: [] as string[],
  isWorkspace: false,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-02T00:00:00.000Z',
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

const cardFor = (id: string) =>
  document.querySelector(`[data-search-hit="totp:${id}"]`) as HTMLElement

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
  mocks.cachedItems = []
  mocks.localItems = []
  mocks.mergedItems = []
  mocks.mergeArgs = null
  mocks.menuConfigs = []
  mocks.menuItems = [{ id: 'menu-item' }]
  mocks.openShareConfigs = []
  mocks.unlockRequests = []
  mocks.lockedRequests = []
  mocks.scopeChecks = []
  mocks.remaining = 20
  mocks.totpCode = '123456'
  mocks.consumeClickResult = false
  mocks.longPressCallback = null
  mocks.intervalCallback = null
  mocks.sidebarConfig = null
  mocks.sidebarElement = null
  mocks.staticPageHead.mockImplementation((key: string) => ({ kind: 'head', key }))
  mocks.getShellState.mockReturnValue(null)
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.getTotpSecrets.mockResolvedValue([])
  mocks.setTotpSecretPublic.mockResolvedValue(undefined)
  mocks.workspaceScopeId.mockImplementation((workspace: any) => `scope:${workspace.id}`)
  mocks.sidebarOpen.mockImplementation((config: any) => {
    mocks.sidebarConfig = config
    mocks.sidebarElement = config.render({ close: () => undefined })
  })
  mocks.openShare.mockImplementation((config: any) => {
    mocks.openShareConfigs.push(config)
  })
  mocks.openCollaboratorKeys.mockImplementation(() => undefined)
  mocks.confirmDelete.mockImplementation(() => undefined)
  mocks.openMenu.mockImplementation(() => undefined)
  mocks.getMoveItems.mockReturnValue([{ label: 'Move' }])
  mocks.consumeClick.mockImplementation(() => mocks.consumeClickResult)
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
  mocks.unsealFields.mockImplementation(async (row: any) => row.__fields ?? {})
  mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
  mocks.workspaceObjectAadsForMeta.mockReturnValue(undefined)
  mocks.buildTotpShareLink.mockResolvedValue({
    url: 'https://share.example/code',
    wrappedDek: 'wrapped-new',
    metadata: 'prepared-meta',
    fields: { issuer: 'Sealed' },
  })
  mocks.buildTotpTempShareUrl.mockResolvedValue('https://share.example/temp')
  mocks.mergeMetadataJson.mockImplementation((raw: any, patch: any) =>
    JSON.stringify({ raw, patch }),
  )
  mocks.readWrappedDek.mockReturnValue(null)
  mocks.sealedTotpFieldPatch.mockImplementation((fields: any) =>
    fields ? { issuer: fields.issuer ?? null, encryptedSecret: fields.secretKey } : {},
  )
  mocks.generateTotp.mockImplementation(() => mocks.totpCode)
  mocks.secondsRemaining.mockImplementation(() => mocks.remaining)
  mocks.buildPendingTotpDelete.mockImplementation((item: any) => ({
    ...item,
    localOnly: true,
    pendingKind: 'delete',
  }))
  mocks.buildPendingTotpUpdate.mockImplementation((item: any, patch: any) => ({
    ...item,
    ...patch,
    localOnly: true,
    pendingKind: 'update',
  }))
  mocks.deleteLocalTotpItem.mockResolvedValue(undefined)
  mocks.saveLocalTotpItem.mockResolvedValue(undefined)
  mocks.cancelPending.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.useCachedRows.mockImplementation(() => mocks.cachedItems)
  mocks.useLocalRows.mockImplementation(() => ({ rows: mocks.localItems }))
  mocks.mergeLocalRows.mockImplementation((...args: any[]) => {
    mocks.mergeArgs = args
    return mocks.mergedItems
  })
  mocks.nudgeSync.mockImplementation(() => undefined)
  mocks.resolveCachedShelfUserId.mockResolvedValue(null)
  mocks.vaultItemMatchesScope.mockImplementation((item: any, scope: any) => {
    mocks.scopeChecks.push([item, scope])
    return true
  })
  mocks.vaultTotpCacheKey.mockImplementation(
    (userId: string, scope: string | null) => `totp:${userId}:${scope ?? 'all'}`,
  )
  mocks.vaultTotpFallbackKey.mockImplementation((userId: string) => `totp:${userId}`)
  mocks.writeVaultTotpCache.mockResolvedValue([])
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.clipboardWrite },
  })
})

describe('auth codes loader and session', () => {
  it('builds static head metadata and loads browser and server data', async () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'codes' })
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

  it('syncs shell user changes and resets when signed out', async () => {
    render(<RouteComponent />)
    await flush()
    expect(mocks.vaultTotpCacheKey).toHaveBeenCalledWith('u1', 'scope:w1')
    expect(mocks.vaultTotpFallbackKey).toHaveBeenCalledWith('u1')
    expect(mocks.useCachedRows).toHaveBeenLastCalledWith('totp:u1:scope:w1', 'totp:u1')
    expect(mocks.useLocalRows).toHaveBeenCalledWith('totp')

    mocks.shellUser = { id: 'u2' }
    const second = render(<RouteComponent />)
    await flush()
    expect(mocks.vaultTotpCacheKey).toHaveBeenCalledWith('u2', 'scope:w1')
    second.unmount()

    mocks.shellUser = null
    render(<RouteComponent />)
    await flush()
    expect(mocks.useCachedRows).toHaveBeenLastCalledWith('__totp_empty__', undefined)
    expect(screen.getByText('Sign in to see your authenticators')).toBeInTheDocument()
  })

  it('recovers server and cached sessions across online and offline modes', async () => {
    const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    try {
      mocks.loaderData = { signedIn: false, userId: null, offline: false }
      mocks.shellUser = null
      mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u9' })
      const server = render(<RouteComponent />)
      await flush()
      expect(mocks.vaultTotpCacheKey).toHaveBeenCalledWith('u9', 'scope:w1')
      expect(mocks.getTotpSecrets).toHaveBeenCalled()
      server.unmount()

      mocks.loaderData = { signedIn: false, userId: null, offline: true }
      mocks.shellUser = null
      mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
      mocks.resolveCachedShelfUserId.mockResolvedValueOnce('cached-offline')
      mocks.getTotpSecrets.mockClear()
      setOnLine(false)
      const offline = render(<RouteComponent />)
      await flush()
      expect(mocks.vaultTotpCacheKey).toHaveBeenCalledWith('cached-offline', 'scope:w1')
      expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
      offline.unmount()

      mocks.loaderData = { signedIn: false, userId: null, offline: false }
      mocks.shellUser = null
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.resolveCachedShelfUserId.mockResolvedValueOnce('cached-online')
      setOnLine(true)
      const online = render(<RouteComponent />)
      await flush()
      expect(mocks.getTotpSecrets).toHaveBeenCalled()
      online.unmount()

      mocks.loaderData = { signedIn: false, userId: null, offline: false }
      mocks.shellUser = null
      mocks.getCurrentSession.mockResolvedValueOnce(null)
      mocks.resolveCachedShelfUserId.mockResolvedValueOnce(null)
      render(<RouteComponent />)
      await flush()
      expect(screen.getByText('Sign in to see your authenticators')).toBeInTheDocument()
    } finally {
      restoreOnLine(originalOnline)
    }
  })

  it('cancels recovery and handles online refreshes', async () => {
    const pending = deferred<any>()
    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    mocks.getCurrentSession.mockReturnValueOnce(pending.promise)
    mocks.resolveCachedShelfUserId.mockResolvedValueOnce('cached-cancel')
    const view = render(<RouteComponent />)
    view.unmount()
    await act(async () => {
      pending.resolve({ id: 'late' })
      await Promise.resolve()
    })
    await flush()
    expect(mocks.getTotpSecrets).not.toHaveBeenCalled()

    mocks.loaderData = { signedIn: true, userId: 'u1', offline: false }
    mocks.shellUser = { id: 'u1' }
    render(<RouteComponent />)
    await flush()
    expect(mocks.getTotpSecrets).toHaveBeenCalledTimes(1)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(mocks.getTotpSecrets).toHaveBeenCalledTimes(2)

    const pending2 = deferred<any>()
    mocks.getCurrentSession.mockReturnValueOnce(pending2.promise)
    mocks.loaderData = { signedIn: false, userId: null, offline: true }
    mocks.shellUser = null
    const second = render(<RouteComponent />)
    second.unmount()
    await act(async () => {
      window.dispatchEvent(new Event('online'))
      pending2.resolve(null)
      await Promise.resolve()
    })
  })

  it('fetches rows, guards invalid/offline/cancelled reads, and handles failures', async () => {
    const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    const originalNavigator = globalThis.navigator
    try {
      const row = totpRow()
      mocks.getTotpSecrets.mockResolvedValueOnce([row])
      const first = render(<RouteComponent />)
      await flush()
      expect(mocks.writeVaultTotpCache).toHaveBeenCalledWith('u1', 'scope:w1', [row])
      expect(mocks.mergeArgs?.[0]).toEqual([row])
      first.unmount()

      mocks.writeVaultTotpCache.mockClear()
      mocks.getTotpSecrets.mockResolvedValueOnce(undefined)
      const nonArray = render(<RouteComponent />)
      await flush()
      expect(mocks.writeVaultTotpCache).not.toHaveBeenCalled()
      nonArray.unmount()

      const cancelled = deferred<any>()
      mocks.getTotpSecrets.mockReturnValueOnce(cancelled.promise)
      const cancelView = render(<RouteComponent />)
      await flush()
      cancelView.unmount()
      await act(async () => {
        cancelled.resolve([row])
        await Promise.resolve()
      })

      mocks.getTotpSecrets.mockClear()
      mocks.ensureVaultReadyForUse.mockClear()
      mocks.loaderData = { signedIn: true, userId: 'u1', offline: true }
      const offline = render(<RouteComponent />)
      await flush()
      expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
      expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
      offline.unmount()

      mocks.loaderData = { signedIn: true, userId: null, offline: false }
      mocks.shellUser = undefined
      const noUser = render(<RouteComponent />)
      await flush()
      expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
      noUser.unmount()

      mocks.loaderData = { signedIn: false, userId: null, offline: false }
      mocks.shellUser = null
      mocks.ensureVaultReadyForUse.mockClear()
      mocks.getTotpSecrets.mockClear()
      const signedOut = render(<RouteComponent />)
      await flush()
      expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
      expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
      signedOut.unmount()

      setOnLine(false)
      mocks.loaderData = { signedIn: true, userId: 'u1', offline: false }
      mocks.shellUser = { id: 'u1' }
      mocks.getTotpSecrets.mockRejectedValueOnce(new Error('offline'))
      const offlineError = render(<RouteComponent />)
      await flush()
      offlineError.unmount()

      setOnLine(true)
      mocks.getTotpSecrets.mockRejectedValueOnce(new Error('online'))
      const onlineError = render(<RouteComponent />)
      await flush()
      onlineError.unmount()

      const failPending = deferred<any>()
      mocks.getTotpSecrets.mockReturnValueOnce(failPending.promise)
      const failView = render(<RouteComponent />)
      await flush()
      failView.unmount()
      await act(async () => {
        failPending.reject(new Error('late'))
        await Promise.resolve()
      })

      const noNavPending = deferred<any>()
      mocks.getTotpSecrets.mockReturnValueOnce(noNavPending.promise)
      const noNav = render(<RouteComponent />)
      await flush()
      vi.stubGlobal('navigator', undefined)
      await act(async () => {
        noNavPending.reject(new Error('no navigator'))
        await Promise.resolve()
      })
      noNav.unmount()
      vi.stubGlobal('navigator', originalNavigator)

      mocks.getTotpSecrets.mockResolvedValueOnce([row])
      mocks.writeVaultTotpCache.mockRejectedValueOnce(new Error('cache'))
      const writeFail = render(<RouteComponent />)
      await flush()
      writeFail.unmount()
    } finally {
      restoreOnLine(originalOnline)
      vi.stubGlobal('navigator', originalNavigator)
    }
  })

  it('handles changed/add events, vault readiness failures, and lock lifecycle', async () => {
    const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine')
    const originalNavigator = globalThis.navigator
    const originalSetInterval = window.setInterval
    const originalClearInterval = window.clearInterval
    try {
      mocks.mergedItems = [totpRow()]
      mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
      mocks.setIntervalSpy.mockImplementation((callback: any) => {
        mocks.intervalCallback = callback
        return 77 as any
      })
      window.setInterval = mocks.setIntervalSpy as any
      window.clearInterval = mocks.clearIntervalSpy as any
      const view = render(<RouteComponent />)
      await flush()
      expect(mocks.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)

      expect(screen.getByTestId('totp-composer')).toHaveAttribute('data-open', 'false')
      fireEvent.click(screen.getByRole('button', { name: 'Add Smart Code' }))
      expect(screen.getByTestId('totp-composer')).toHaveAttribute('data-open', 'true')
      fireEvent.click(screen.getByRole('button', { name: 'Close composer' }))
      expect(screen.getByTestId('totp-composer')).toHaveAttribute('data-open', 'false')
      fireEvent.click(screen.getByRole('button', { name: 'Add Smart Code' }))
      fireEvent.click(screen.getByRole('button', { name: 'Saved composer' }))
      expect(screen.getByTestId('totp-composer')).toHaveAttribute('data-open', 'false')
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:totp-add'))
      })
      expect(screen.getByTestId('totp-composer')).toHaveAttribute('data-open', 'true')

      mocks.getTotpSecrets.mockClear()
      setOnLine(true)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
      })
      await flush()
      expect(mocks.getTotpSecrets).toHaveBeenCalledTimes(1)

      setOnLine(false)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
      })
      await flush()
      expect(mocks.getTotpSecrets).toHaveBeenCalledTimes(1)

      vi.stubGlobal('navigator', undefined)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
      })
      await flush()
      expect(mocks.getTotpSecrets).toHaveBeenCalledTimes(2)
      vi.stubGlobal('navigator', originalNavigator)

      mocks.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('fail'))
      const rejected = render(<RouteComponent />)
      await flush()
      rejected.unmount()
      view.unmount()

      mocks.mek = new Uint8Array([5])
      mocks.remaining = 4
      mocks.ensureVaultReadyForUse.mockClear()
      const unlocked = render(<RouteComponent />)
      await flush()
      expect(screen.getByText('Codes are generated on this device. Lock when you are done.')).toBeInTheDocument()
      expect(mocks.setIntervalSpy).toHaveBeenCalled()
      await act(async () => {
        mocks.intervalCallback?.()
      })
      fireEvent.click(screen.getByRole('button', { name: 'Lock' }))
      expect(mocks.setMek).toHaveBeenCalledWith(null)
      expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
      unlocked.unmount()
      expect(mocks.clearIntervalSpy).toHaveBeenCalledWith(77)
    } finally {
      window.setInterval = originalSetInterval
      window.clearInterval = originalClearInterval
      restoreOnLine(originalOnline)
      vi.stubGlobal('navigator', originalNavigator)
    }
  })
})

describe('auth codes unsealing and empty states', () => {
  it('unseals scoped items with workspace metadata and handles failures/cancellation', async () => {
    mocks.mek = new Uint8Array([7])
    const t1 = totpRow({
      id: 't1',
      pendingMetadata: 'meta-1',
      metadata: 'base-meta',
      encryptedSecret: 'enc:secret',
      __fields: { issuer: 'Unsealed Issuer', secretKey: 'JBSWY3DPEHPK3PXP' },
    })
    const t2 = totpRow({
      id: 't2',
      pendingMetadata: undefined,
      metadata: 'meta-null',
      dek: 'raw-dek',
    })
    const t3 = totpRow({
      id: 't3',
      pendingMetadata: null,
      metadata: 'meta-noworkspace',
      dek: null,
      __fields: { issuer: 'Third' },
    })
    mocks.mergedItems = [t1, t2, t3]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    mocks.parseWorkspaceObjectKeyMeta.mockImplementation((raw: string | null | undefined) => {
      if (raw === 'meta-1') return { workspaceId: 'w1', workspaceKeyId: 'k1', epoch: 2 }
      if (raw === 'meta-noworkspace') return { workspaceId: null, workspaceKeyId: 'k0', epoch: 0 }
      return null
    })
    mocks.workspaceObjectAadsForMeta.mockImplementation((meta: any) =>
      meta?.workspaceId === 'w1' ? { dataAad: 'data-ad', dekAad: 'dek-ad' } : undefined,
    )
    mocks.readWrappedDek.mockImplementation((row: any) =>
      row.id === 't1' ? 'wrapped-t1' : null,
    )
    mocks.unsealFields.mockImplementation(async (row: any) => {
      if (row.id === 't2') throw new Error('broken seal')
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
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1', secretKey: 'enc:secret', dek: 'wrapped-t1' }),
      ['issuer', 'accountName', 'secretKey', 'url'],
      mocks.scopeKey,
      'data-ad',
      'dek-ad',
    )
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't2', dek: 'raw-dek' }),
      expect.any(Array),
      mocks.scopeKey,
      undefined,
      undefined,
    )
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't3', dek: null }),
      expect.any(Array),
      mocks.scopeKey,
      undefined,
      undefined,
    )
    expect(screen.getByText('Unsealed Issuer')).toBeInTheDocument()
    expect(mocks.generateTotp).toHaveBeenCalledWith('JBSWY3DPEHPK3PXP', {
      step: 30,
      digits: 6,
      algorithm: 'SHA1',
      timestamp: expect.any(Number),
    })

    mocks.mek = new Uint8Array([8])
    const pending = deferred<any>()
    mocks.unsealFields.mockReturnValueOnce(pending.promise)
    const second = render(<RouteComponent />)
    await flush()
    second.unmount()
    await act(async () => {
      pending.resolve({ issuer: 'Late' })
      await Promise.resolve()
    })

    mocks.mek = new Uint8Array([9])
    mocks.activeWorkspace = { id: 'w1', keychainScope: false }
    mocks.unsealFields.mockClear()
    mocks.mergedItems = [totpRow()]
    render(<RouteComponent />)
    await flush()
    expect(mocks.unsealFields).not.toHaveBeenCalled()
    expect(screen.getByText('No auth codes in this workspace')).toBeInTheDocument()
  })

  it('renders unsealed fields and toggles favicon fallback', async () => {
    mocks.mek = new Uint8Array([3])
    mocks.mergedItems = [
      totpRow({
        id: 't1',
        issue: 'Issuer',
        __fields: {
          issuer: 'Field Issuer',
          accountName: 'field@example.com',
          url: 'https://field.example/path',
          secretKey: 'JBSWY3DPEHPK3PXP',
        },
      }),
    ]
    mocks.unsealFields.mockImplementation(async (row: any) => row.__fields)
    render(<RouteComponent />)
    await flush()
    const card = cardFor('t1')
    expect(within(card).getByText('Field Issuer')).toBeInTheDocument()
    expect(within(card).getByText('field@example.com')).toBeInTheDocument()
    const image = card.querySelector('img')!
    expect(image).toHaveAttribute(
      'src',
      'https://www.google.com/s2/favicons?domain=field.example&sz=64',
    )
    fireEvent.error(image)
    expect(card.querySelector('img')).toBeNull()
    expect(within(card).getByText('F')).toBeInTheDocument()
  })

  it('renders signed-out, missing workspace, and empty states', async () => {
    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    const signedOutEmpty = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Sign in to see your authenticators')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    signedOutEmpty.unmount()

    mocks.loaderData = { signedIn: false, userId: null, offline: false }
    mocks.shellUser = null
    mocks.mergedItems = [totpRow({ id: 'ts' })]
    const signedOutWithItems = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('Sign in to see your authenticators')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    signedOutWithItems.unmount()

    mocks.loaderData = { signedIn: true, userId: 'u1', offline: false }
    mocks.shellUser = { id: 'u1' }
    mocks.mergedItems = []
    mocks.getTotpSecrets.mockResolvedValueOnce([totpRow()])
    const emptySignedIn = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('No authenticators yet')).toBeInTheDocument()
    expect(screen.getByText('Add an authenticator to generate codes.')).toBeInTheDocument()
    emptySignedIn.unmount()

    mocks.mergedItems = [totpRow()]
    mocks.activeWorkspace = { id: 'w1', keychainScope: true }
    mocks.vaultItemMatchesScope.mockReturnValueOnce(false)
    const noScoped = render(<RouteComponent />)
    await flush()
    expect(screen.getByText('No auth codes in this workspace')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Switch back to Personal or another workspace to see your other auth codes.',
      ),
    ).toBeInTheDocument()
    noScoped.unmount()

    mocks.activeWorkspace = null
    mocks.mergedItems = [totpRow()]
    render(<RouteComponent />)
    await flush()
    expect(mocks.useCachedRows).toHaveBeenLastCalledWith('totp:u1:all', 'totp:u1')
  })
})

describe('auth code cards', () => {
  it('renders title/account/favicon/code variants and handles key and pointer actions', async () => {
    mocks.mek = new Uint8Array([4])
    mocks.remaining = 4
    mocks.mergedItems = [
      totpRow({
        id: 't1',
        encryptedSecret: 'enc:secret',
        issuer: 'GitHub',
        accountName: 'octocat',
        url: 'https://github.com',
        isPublic: true,
        __fields: { secretKey: 'SECRET1' },
      }),
      totpRow({
        id: 't2',
        encryptedSecret: 'enc:secret',
        issuer: 'enc:issuer',
        accountName: 'enc:account',
        url: 'enc:url',
        __fields: {
          issuer: 'enc:issuer',
          accountName: 'enc:account',
          url: 'enc:url',
          secretKey: 'enc:secret',
        },
      }),
      totpRow({
        id: 't3',
        encryptedSecret: 'enc:secret',
        issuer: null,
        accountName: null,
        url: 'not a url',
      }),
      totpRow({
        id: 't4',
        encryptedSecret: 'plain-secret',
        issuer: '  spaced',
        accountName: '',
        url: null,
        __fields: { secretKey: 'plain-secret' },
      }),
    ]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    render(<RouteComponent />)
    await flush()

    const card1 = cardFor('t1')
    expect(within(card1).getByText('GitHub')).toBeInTheDocument()
    expect(within(card1).getByText('octocat')).toBeInTheDocument()
    expect(card1.querySelector('img')).toHaveAttribute(
      'src',
      'https://www.google.com/s2/favicons?domain=github.com&sz=64',
    )
    expect(within(card1).getByText('123 456')).toBeInTheDocument()
    expect(within(card1).getByText('4s')).toBeInTheDocument()
    expect(within(card1).getByRole('button', { name: 'Manage sharing' })).toHaveAttribute(
      'data-accent',
      '#10B981',
    )

    const card2 = cardFor('t2')
    expect(within(card2).getByText('Encrypted Code')).toBeInTheDocument()
    expect(within(card2).getByText('••••••••')).toBeInTheDocument()
    expect(within(card2).getByText('?')).toBeInTheDocument()
    expect(within(card2).getByText('••• •••')).toBeInTheDocument()
    expect(card2.querySelector('img')).toBeNull()

    const card3 = cardFor('t3')
    expect(within(card3).getByText('Smart Code')).toBeInTheDocument()
    expect(within(card3).getByText('No account info')).toBeInTheDocument()
    expect(within(card3).getByText('?')).toBeInTheDocument()
    expect(within(card3).queryByText('123 456')).not.toBeInTheDocument()

    const card4 = cardFor('t4')
    expect(within(card4).getByText(/spaced/)).toBeInTheDocument()
    expect(within(card4).getByText('S')).toBeInTheDocument()

    expect(mocks.generateTotp).toHaveBeenCalledTimes(2)
    expect(mocks.generateTotp).toHaveBeenCalledWith('SECRET1', expect.any(Object))
    expect(mocks.generateTotp).toHaveBeenCalledWith('plain-secret', expect.any(Object))

    const clickHandler = card1
    mocks.consumeClickResult = true
    fireEvent.click(clickHandler)
    expect(mocks.unlockRequests).toHaveLength(0)
    mocks.consumeClickResult = false
    fireEvent.click(card1)
    expect(mocks.unlockRequests.at(-1)?.reason).toBe('Unlock your vault to open this code')
    expect(mocks.sidebarOpen).toHaveBeenCalled()
    expect(mocks.sidebarConfig.key).toBe('totp-detail-t1')
    expect(mocks.sidebarConfig.width).toBe(480)
    expect(mocks.sidebarElement.type).toBeTruthy()

    fireEvent.keyDown(card1, { key: 'Enter' })
    fireEvent.keyDown(card1, { key: ' ' })
    fireEvent.keyDown(card1, { key: 'a' })
    const copyButton = within(card1).getByRole('button', { name: 'Copy code' })
    fireEvent.keyDown(copyButton, { key: 'Enter' })
    expect(mocks.sidebarOpen).toHaveBeenCalledTimes(3)

    const second = render(<RouteComponent />)
    await flush()
    expect(second).toBeTruthy()
    mocks.remaining = 20
  })

  it('copies codes and temporary links with clipboard and error handling', async () => {
    const timeouts: Array<() => void> = []
    const setTimeoutSpy = vi.spyOn(window, 'setTimeout').mockImplementation(((cb: any) => {
      timeouts.push(cb)
      return 1 as any
    }) as any)
    try {
      mocks.mek = new Uint8Array([1])
      mocks.mergedItems = [
        totpRow({
          id: 't1',
          encryptedSecret: 'plain-secret',
          __fields: { secretKey: 'plain-secret' },
        }),
      ]
      mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
      mocks.unsealFields.mockImplementation(async (row: any) => row.__fields)
      render(<RouteComponent />)
      await flush()

      const card = cardFor('t1')
      fireEvent.click(within(card).getByRole('button', { name: 'Copy code' }))
      await flush()
      expect(mocks.clipboardWrite).toHaveBeenCalledWith('123456')

      mocks.clipboardWrite.mockRejectedValueOnce(new Error('clipboard'))
      fireEvent.click(within(card).getByRole('button', { name: 'Copy code' }))
      await flush()

      mocks.clipboardWrite.mockResolvedValue(undefined)
      fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
      await flush()
      expect(mocks.clipboardWrite).toHaveBeenLastCalledWith('https://share.example/temp')
      expect(within(card).getByRole('button', { name: 'Share authenticator' })).toHaveAttribute(
        'data-copied',
        'true',
      )

      mocks.buildTotpTempShareUrl.mockRejectedValueOnce(new Error('temporary failure'))
      fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
      await flush()
      expect(within(card).getByText('temporary failure')).toBeInTheDocument()

      mocks.buildTotpTempShareUrl.mockRejectedValueOnce('nope')
      fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
      await flush()
      expect(within(card).getByText('Could not create the link')).toBeInTheDocument()

      mocks.unsealFields.mockResolvedValueOnce({ secretKey: 'SECRET' })
      mocks.requireVaultUnlocked.mockImplementationOnce((_reason: string, _run: any, onCancel?: any) => {
        onCancel?.()
      })
      fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
      await flush()

      mocks.requireVaultUnlocked.mockImplementationOnce(() => {
        throw 'hook failed'
      })
      fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
      await flush()
      expect(within(card).getByText('Could not copy temporary link')).toBeInTheDocument()

      await act(async () => {
        for (const callback of timeouts) callback()
      })
    } finally {
      setTimeoutSpy.mockRestore()
    }
  })

  it('ignores temporary link requests while one is busy', async () => {
    mocks.mek = new Uint8Array([1])
    mocks.mergedItems = [
      totpRow({
        id: 'tb',
        encryptedSecret: 'plain-secret',
        __fields: { secretKey: 'plain-secret' },
      }),
    ]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    mocks.unsealFields.mockImplementation(async (row: any) => row.__fields)
    const pending = deferred<string>()
    mocks.buildTotpTempShareUrl.mockReturnValueOnce(pending.promise)
    render(<RouteComponent />)
    await flush()
    const card = cardFor('tb')
    const button = within(card).getByRole('button', { name: 'Copy 90 second link' })
    fireEvent.click(button)
    await flush()
    expect(button).toBeDisabled()
    button.removeAttribute('disabled')
    fireEvent.click(button)
    await flush()
    expect(mocks.buildTotpTempShareUrl).toHaveBeenCalledTimes(1)
    await act(async () => {
      pending.resolve('https://share.example/temp-busy')
      await Promise.resolve()
    })
    await flush()
    expect(mocks.clipboardWrite).toHaveBeenCalledWith('https://share.example/temp-busy')
  })

  it('builds context menus for readable and unreadable cards and runs menu actions', async () => {
    mocks.mek = new Uint8Array([2])
    mocks.mergedItems = [
      totpRow({
        id: 't1',
        encryptedSecret: 'plain-secret',
        issuer: 'GitHub',
        isPublic: true,
        workspaceId: 'w1',
        __fields: { secretKey: 'plain-secret' },
      }),
      totpRow({
        id: 't2',
        encryptedSecret: 'enc:secret',
        issuer: 'Locked',
        workspaceId: null,
        __fields: { secretKey: 'enc:secret' },
      }),
    ]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    render(<RouteComponent />)
    await flush()

    const card1 = cardFor('t1')
    fireEvent.contextMenu(card1)
    const menu1 = mocks.openMenu.mock.calls.at(-1)![0]
    expect(menu1.title).toBe('Smart code: GitHub')
    expect(menu1.items).toEqual(mocks.menuItems)
    const config1 = mocks.menuConfigs.at(-1)
    expect(config1.kind).toBe('totp')
    expect(config1.isPublic).toBe(true)
    expect(mocks.getMoveItems).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'totp', id: 't1', sourceWorkspaceId: 'w1' }),
    )
    expect(config1.onCopyText).toBeTypeOf('function')
    config1.onCopyText()
    expect(mocks.clipboardWrite).toHaveBeenCalledWith('123456')
    config1.onOpen()
    expect(mocks.sidebarOpen).toHaveBeenCalled()
    config1.onCollaboratorKeys()
    expect(mocks.openCollaboratorKeys).toHaveBeenCalledWith('totp', 't1', 'GitHub')
    config1.onToggleShare()
    expect(mocks.openShare).toHaveBeenCalled()
    expect(config1.onDelete).toBeTypeOf('function')

    const card2 = cardFor('t2')
    fireEvent.contextMenu(card2)
    const config2 = mocks.menuConfigs.at(-1)
    expect(config2.title).toBe('Locked')
    expect(config2.onCopyText).toBeUndefined()
    expect(config2.isPublic).toBe(false)
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 't2', sourceWorkspaceId: null }),
    )
    expect(mocks.longPressCallback).toBeTypeOf('function')
    mocks.longPressCallback?.()
    expect(mocks.openMenu).toHaveBeenCalledTimes(3)

    fireEvent.click(within(card1).getByText('123 456'))
    expect(mocks.sidebarOpen).toHaveBeenCalled()
  })

  it('covers totpTitle candidate priority and fallback', async () => {
    mocks.mergedItems = [
      totpRow({ id: 't1', issuer: 'enc:issuer', accountName: 'account', account: 'acct' }),
      totpRow({ id: 't2', issuer: null, accountName: 'enc:account', account: 'acct' }),
      totpRow({
        id: 't3',
        issuer: null,
        accountName: '',
        account: 'enc:account',
      }),
    ]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    render(<RouteComponent />)
    await flush()
    fireEvent.contextMenu(cardFor('t1'))
    mocks.menuConfigs.at(-1).onCollaboratorKeys()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('totp', 't1', 'account')
    fireEvent.contextMenu(cardFor('t2'))
    mocks.menuConfigs.at(-1).onCollaboratorKeys()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('totp', 't2', 'acct')
    fireEvent.contextMenu(cardFor('t3'))
    mocks.menuConfigs.at(-1).onCollaboratorKeys()
    expect(mocks.openCollaboratorKeys).toHaveBeenLastCalledWith('totp', 't3', 'Smart code')
  })
})

describe('auth code sharing and removal', () => {
  it('shares public codes with prepared metadata, fields, and fallback metadata', async () => {
    const item = totpRow({
      id: 't1',
      encryptedSecret: 'plain-secret',
      pendingMetadata: 'pending-meta',
      metadata: 'base-meta',
      isPublic: true,
      localOnly: true,
      pendingKind: 'create',
    })
    mocks.mergedItems = [item]
    mocks.getTotpSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w1',
      workspaceKeyId: 'k1',
      epoch: 3,
    })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'data-ad', dekAad: 'dek-ad' })
    mocks.readWrappedDek.mockReturnValue('old-wrapped')
    mocks.sealedTotpFieldPatch.mockReturnValue({ issuer: 'Patched' })
    render(<RouteComponent />)
    await flush()

    const card = cardFor('t1')
    fireEvent.click(within(card).getByRole('button', { name: 'Manage sharing' }))
    const share = mocks.openShareConfigs.at(-1)
    expect(share).toMatchObject({
      resourceType: 'smart code',
      resourceId: 't1',
      title: 'GitHub',
      isPublic: true,
      accentColor: '#10B981',
    })
    expect(share.description).toContain('unlock key stays in the link')
    await expect(share.enableShare()).resolves.toBe('https://share.example/code')

    expect(mocks.unlockRequests.at(-1)?.reason).toBe(
      'Unlock your vault to share this authenticator',
    )
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('pending-meta')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w1', { keyId: 'k1', epoch: 3 })
    expect(mocks.buildTotpShareLink).toHaveBeenCalledWith(
      { id: 't1', dek: 'old-wrapped', metadata: 'pending-meta' },
      mocks.scopeKey,
      'data-ad',
      'dek-ad',
    )
    expect(mocks.sealedTotpFieldPatch).toHaveBeenCalledWith({ issuer: 'Sealed' })
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('prepared-meta', {
      dek: 'wrapped-new',
      isPublic: true,
      isGuest: true,
      isShared: true,
    })
    expect(mocks.setTotpSecretPublic).not.toHaveBeenCalled()
    expect(mocks.buildPendingTotpUpdate).toHaveBeenCalledWith(item, {
      issuer: 'Patched',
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
    expect(mocks.saveLocalTotpItem).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 't1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()

    mocks.buildTotpShareLink.mockClear()
    await expect(share.getShareUrl()).resolves.toBe('https://share.example/code')
    expect(mocks.unlockRequests.at(-1)?.reason).toBe(
      'Unlock your vault to open this share link',
    )
    await expect(share.disableShare()).resolves.toBeUndefined()
    expect(mocks.unlockRequests.at(-1)?.reason).toBe('Unlock your vault to manage sharing')
    expect(mocks.mergeMetadataJson).toHaveBeenLastCalledWith('pending-meta', {
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
  })

  it('uses public share fallbacks, remote updates, and non-create local updates', async () => {
    const item = totpRow({
      id: 't2',
      issuer: 'Fallback',
      pendingMetadata: null,
      metadata: 'item-meta',
      encryptedSecret: 'enc:secret',
      isPublic: false,
      localOnly: true,
      pendingKind: 'update',
    })
    mocks.mergedItems = [item]
    mocks.getTotpSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.buildTotpShareLink.mockResolvedValue({
      url: 'https://share.example/fallback',
      wrappedDek: null,
      metadata: null,
      fields: null,
    })
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(cardFor('t2')).getByRole('button', { name: 'Share authenticator' }),
    )
    const share = mocks.openShareConfigs.at(-1)
    expect(share.isPublic).toBe(false)
    await expect(share.enableShare()).resolves.toBe('https://share.example/fallback')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    expect(mocks.sealedTotpFieldPatch).not.toHaveBeenCalled()
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, 'item-meta', {})
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(
      2,
      JSON.stringify({ raw: 'item-meta', patch: {} }),
      { isPublic: true, isGuest: true, isShared: true },
    )
    expect(mocks.setTotpSecretPublic).toHaveBeenCalledWith({ data: { id: 't2', isPublic: true } })
  })

  it('falls back metadata with wrapped key present and handles meta workspace/aads edge cases', async () => {
    const item = totpRow({
      id: 't3',
      issuer: 'Typed',
      pendingMetadata: undefined,
      metadata: 'item-meta',
      dek: 'item-dek',
    })
    mocks.mergedItems = [item]
    mocks.getTotpSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: null })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'aad', dekAad: undefined })
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.buildTotpShareLink.mockResolvedValue({
      url: 'https://share.example/typed',
      wrappedDek: null,
      metadata: null,
      fields: null,
    })
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(cardFor('t3')).getByRole('button', { name: 'Share authenticator' }),
    )
    const share = mocks.openShareConfigs.at(-1)
    await expect(share.enableShare()).resolves.toBe('https://share.example/typed')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, {
      keyId: undefined,
      epoch: undefined,
    })
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, 'item-meta', {
      dek: 'item-dek',
    })
  })

  it('rejects locked, scope-error, build-error, and non-error share failures', async () => {
    const item = totpRow({ id: 't4', issuer: 'Errors' })
    mocks.mergedItems = [item]
    mocks.getTotpSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    render(<RouteComponent />)
    await flush()
    fireEvent.click(
      within(cardFor('t4')).getByRole('button', { name: 'Share authenticator' }),
    )
    const share = mocks.openShareConfigs.at(-1)

    mocks.requireVaultUnlocked.mockImplementationOnce((_reason: string, _run: any, onCancel?: any) => {
      onCancel?.()
    })
    await expect(share.enableShare()).rejects.toThrow(
      'Vault access is needed to manage sharing',
    )

    mocks.resolveScopeKey.mockRejectedValueOnce(new Error('scope error'))
    await expect(share.enableShare()).rejects.toThrow('scope error')

    mocks.resolveScopeKey.mockRejectedValueOnce('bad scope')
    await expect(share.enableShare()).rejects.toThrow('Could not update sharing')

    mocks.buildTotpShareLink.mockRejectedValueOnce(new Error('build error'))
    await expect(share.enableShare()).rejects.toThrow('build error')

    mocks.buildTotpShareLink.mockRejectedValueOnce('bad build')
    await expect(share.enableShare()).rejects.toThrow('Could not update sharing')
  })

  it('copies temporary links by unlocking fields or secret, and handles unlock failures', async () => {
    const item = totpRow({
      id: 't5',
      issuer: 'Temp',
      encryptedSecret: 'enc:secret',
      pendings: undefined,
      metadata: 'meta',
      dek: 'raw-dek',
    })
    mocks.mergedItems = [item]
    mocks.getTotpSecrets.mockResolvedValue([item])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: 'w1' })
    mocks.resolveScopeKey.mockResolvedValue({
      key: mocks.scopeKey,
      scheme: 'mek',
      workspaceId: 'w1',
    })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'aad', dekAad: 'dek' })
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.unsealFields.mockResolvedValueOnce({ secretKey: 'FRESH' })
    render(<RouteComponent />)
    await flush()

    const card = cardFor('t5')
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(mocks.buildTotpTempShareUrl).toHaveBeenCalledWith({
      id: 't5',
      secretKey: 'FRESH',
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
    })
    expect(mocks.clipboardWrite).toHaveBeenCalledWith('https://share.example/temp')

    mocks.unsealFields.mockResolvedValueOnce({ secretKey: null })
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(within(card).getByText('Could not unlock this code')).toBeInTheDocument()

    mocks.unsealFields.mockRejectedValueOnce('bad unlock')
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(within(card).getByText('Could not create the link')).toBeInTheDocument()

    mocks.unsealFields.mockRejectedValueOnce(new Error('unseal error'))
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(within(card).getByText('unseal error')).toBeInTheDocument()

    mocks.unsealFields.mockResolvedValue({ secretKey: 'FRESH' })
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValueOnce(null)
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(mocks.resolveScopeKey).toHaveBeenLastCalledWith(null, undefined)

    mocks.parseWorkspaceObjectKeyMeta.mockReturnValueOnce({ workspaceId: null })
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(mocks.resolveScopeKey).toHaveBeenLastCalledWith(null, {
      keyId: undefined,
      epoch: undefined,
    })
  })

  it('uses unlocked fields secret and window-level failures in temp links', async () => {
    mocks.mek = new Uint8Array([2])
    const item = totpRow({
      id: 't6',
      issuer: 'Unsealed Temp',
      encryptedSecret: 'enc:secret',
      __fields: { issuer: 'Unsealed Temp', secretKey: 'UNSEALED' },
    })
    mocks.mergedItems = [item]
    mocks.getTotpSecrets.mockResolvedValue([item])
    mocks.unsealFields.mockImplementation(async (row: any) => row.__fields)
    render(<RouteComponent />)
    await flush()
    const card = cardFor('t6')
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(mocks.buildTotpTempShareUrl).toHaveBeenCalledWith(
      expect.objectContaining({ secretKey: 'UNSEALED' }),
    )

    mocks.clipboardWrite.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(within(card).getByRole('button', { name: 'Copy 90 second link' }))
    await flush()
    expect(within(card).getByText('denied')).toBeInTheDocument()
  })

  it('removes local creates and synced items via confirmation', async () => {
    const localCreate = totpRow({
      id: 't7',
      issuer: 'Local',
      localOnly: true,
      pendingKind: 'create',
    })
    const synced = totpRow({ id: 't8', issuer: 'Synced' })
    mocks.mergedItems = [localCreate, synced]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    mocks.confirmDelete.mockImplementation((config: any) => {
      ;(mocks.confirmDelete as any).lastConfig = config
    })
    render(<RouteComponent />)
    await flush()

    fireEvent.contextMenu(cardFor('t7'))
    ;(mocks.menuConfigs.at(-1).onDelete as any)()
    await act(async () => {
      await (mocks.confirmDelete as any).lastConfig.onConfirm()
    })
    expect(mocks.deleteLocalTotpItem).toHaveBeenCalledWith('t7')
    expect(mocks.cancelPending).toHaveBeenCalledWith('totp', 't7')

    fireEvent.contextMenu(cardFor('t8'))
    ;(mocks.menuConfigs.at(-1).onDelete as any)()
    await act(async () => {
      await (mocks.confirmDelete as any).lastConfig.onConfirm()
    })
    expect(mocks.buildPendingTotpDelete).toHaveBeenCalledWith(synced)
    expect(mocks.saveLocalTotpItem).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 't8', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
  })

  it('ignores delete confirmations for rows that are no longer present', async () => {
    mocks.mergedItems = [totpRow({ id: 't9', issuer: 'Gone' })]
    mocks.getTotpSecrets.mockResolvedValue(mocks.mergedItems)
    mocks.confirmDelete.mockImplementation((config: any) => {
      ;(mocks.confirmDelete as any).lastConfig = config
    })
    render(<RouteComponent />)
    await flush()
    fireEvent.contextMenu(cardFor('t9'))
    ;(mocks.menuConfigs.at(-1).onDelete as any)()
    mocks.mergedItems.splice(0, 1)
    await act(async () => {
      await (mocks.confirmDelete as any).lastConfig.onConfirm()
    })
    expect(mocks.deleteLocalTotpItem).not.toHaveBeenCalled()
    expect(mocks.buildPendingTotpDelete).not.toHaveBeenCalled()
  })
})
