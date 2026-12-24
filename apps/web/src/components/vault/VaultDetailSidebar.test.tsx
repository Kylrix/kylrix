// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

const mocks = vi.hoisted(() => ({
  apiClose: vi.fn(),
  mek: new Uint8Array([1]) as Uint8Array | null,
  ensureVaultReadyForUse: vi.fn(),
  requestSudo: vi.fn(),
  resolveScopeKey: vi.fn(),
  openShare: vi.fn(),
  listCacheSync: vi.fn(),
  findCachedVaultSecret: vi.fn(),
  listLocalVaultItems: vi.fn(),
  saveLocalVaultItem: vi.fn(),
  deleteLocalVaultItem: vi.fn(),
  buildPendingVaultUpdate: vi.fn(),
  buildPendingVaultDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  getVaultSecrets: vi.fn(),
  setVaultSecretPublic: vi.fn(),
  customFieldPairs: vi.fn(),
  normalizeCustomFields: vi.fn(),
  vaultTypeLabel: vi.fn(),
  looksEncrypted: vi.fn(),
  sealFields: vi.fn(),
  unsealVaultRow: vi.fn(),
  parseWorkspaceObjectKeyMeta: vi.fn(),
  workspaceKeyMetadataPatch: vi.fn(),
  workspaceObjectAadsForKey: vi.fn(),
  workspaceObjectAadsForMeta: vi.fn(),
  buildCredentialShareLink: vi.fn(),
  mergeMetadataJson: vi.fn(),
  readWrappedDek: vi.fn(),
  rotateVaultShareDek: vi.fn(),
  rotateVaultShareDekWithKey: vi.fn(),
  sealedVaultFieldPatch: vi.fn(),
  writeText: vi.fn(),
  ulid: vi.fn(),
  setTimeoutCallbacks: [] as Array<() => void>,
  frameProps: null as any,
  overflowProps: null as any,
  metadataProps: null as any,
  titleFieldProps: null as any,
  shareConfig: null as any,
}))

vi.mock('@kylrix/protocol', () => ({
  ulid: () => mocks.ulid(),
}))

vi.mock('../context-menu/ObjectOverflowButton', () => ({
  ObjectOverflowButton: (props: any) => {
    mocks.overflowProps = props
    return (
      <button type="button" data-testid="overflow-button" onClick={() => void props.onDelete()}>
        overflow
      </button>
    )
  },
}))

vi.mock('../sidebar/SidebarChrome', () => ({
  SidebarFrame: (props: any) => {
    mocks.frameProps = props
    return (
      <div data-testid="sidebar-frame" data-title={props.title}>
        {props.onBack && (
          <button type="button" data-testid="frame-back" onClick={props.onBack}>
            back
          </button>
        )}
        <button type="button" data-testid="frame-close" onClick={props.onClose}>
          close
        </button>
        <div data-testid="frame-title">{props.title}</div>
        <div data-testid="frame-subtitle">{props.subtitle}</div>
        <div data-testid="frame-title-accessory">{props.titleAccessory}</div>
        <div data-testid="frame-header-actions">{props.headerActions}</div>
        <div data-testid="frame-footer">{props.footer}</div>
        <div data-testid="frame-body">{props.children}</div>
      </div>
    )
  },
  SidebarDoneButton: (props: {
    onClick: () => void
    disabled?: boolean
    busy?: boolean
    label: string
    accent?: string
  }) => (
    <button
      type="button"
      data-testid={`done-${props.label}`}
      data-disabled={String(Boolean(props.disabled))}
      data-busy={String(Boolean(props.busy))}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  ),
  SidebarGhostButton: (props: any) => (
    <button type="button" onClick={props.onClick}>
      {props.children}
    </button>
  ),
  SidebarIconAction: (props: any) => (
    <button
      type="button"
      aria-label={props.label}
      data-active={String(Boolean(props.active))}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  ),
  SidebarLabel: ({ children }: any) => <span>{children}</span>,
  SidebarTitleField: (props: any) => {
    mocks.titleFieldProps = props
    return (
      <label>
        {props.label}
        <input
          aria-label={props.label}
          placeholder={props.placeholder}
          value={props.value}
          maxLength={props.maxLength}
          onChange={(event) => props.onChange(event.target.value)}
        />
      </label>
    )
  },
  SIDEBAR_INPUT: 'sidebar-input',
}))

vi.mock('../common/SyncStatusDot', () => ({
  SyncStatusDot: ({ kind, id }: { kind: string; id: string }) => (
    <span data-testid="sync-dot">
      {kind}:{id}
    </span>
  ),
}))

vi.mock('../common/ObjectMetadataCard', () => ({
  ObjectMetadataCard: (props: any) => {
    mocks.metadataProps = props
    return <div data-testid="metadata-card" />
  },
}))

vi.mock('../markdown/MarkdownEditor', () => ({
  MarkdownEditor: (props: any) => (
    <textarea
      aria-label="Notes editor"
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}))

vi.mock('../markdown/MarkdownContent', () => ({
  MarkdownContent: (props: any) => <div data-testid="markdown-content">{props.content}</div>,
}))

vi.mock('./VaultSession', () => ({
  useVaultSession: () => ({
    mek: mocks.mek,
    ensureVaultReadyForUse: mocks.ensureVaultReadyForUse,
    requestSudo: mocks.requestSudo,
    resolveScopeKey: mocks.resolveScopeKey,
  }),
}))

vi.mock('../share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({
    openShare: (config: any) => {
      mocks.shareConfig = config
      mocks.openShare(config)
    },
  }),
}))

vi.mock('../../lib/offline/store', () => ({
  listCacheSync: mocks.listCacheSync,
}))

vi.mock('../../lib/local-first/vault-cache', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
  findCachedVaultSecret: mocks.findCachedVaultSecret,
}))

vi.mock('../../lib/offline/vault-store', () => ({
  buildPendingVaultDelete: mocks.buildPendingVaultDelete,
  buildPendingVaultUpdate: mocks.buildPendingVaultUpdate,
  deleteLocalVaultItem: mocks.deleteLocalVaultItem,
  listLocalVaultItems: mocks.listLocalVaultItems,
  saveLocalVaultItem: mocks.saveLocalVaultItem,
}))

vi.mock('../../lib/vault-display', () => ({
  customFieldPairs: mocks.customFieldPairs,
  normalizeCustomFields: mocks.normalizeCustomFields,
  vaultTypeLabel: mocks.vaultTypeLabel,
}))

vi.mock('../../lib/vault-crypto', () => ({
  looksEncrypted: mocks.looksEncrypted,
  sealFields: mocks.sealFields,
  unsealVaultRow: mocks.unsealVaultRow,
  VAULT_ENCRYPTED_FIELDS: [
    'name',
    'url',
    'username',
    'password',
    'notes',
    'customFields',
    'cardNumber',
    'cardholderName',
    'cardExpiry',
    'cardCVV',
    'cardPIN',
  ],
}))

vi.mock('../../lib/workspace-keys', () => ({
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch: mocks.workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey: mocks.workspaceObjectAadsForKey,
  workspaceObjectAadsForMeta: mocks.workspaceObjectAadsForMeta,
}))

vi.mock('../../lib/vault-share', () => ({
  buildCredentialShareLink: mocks.buildCredentialShareLink,
  mergeMetadataJson: mocks.mergeMetadataJson,
  readWrappedDek: mocks.readWrappedDek,
  rotateVaultShareDek: mocks.rotateVaultShareDek,
  rotateVaultShareDekWithKey: mocks.rotateVaultShareDekWithKey,
  sealedVaultFieldPatch: mocks.sealedVaultFieldPatch,
}))

vi.mock('../../server/vault', () => ({
  getVaultSecrets: mocks.getVaultSecrets,
  setVaultSecretPublic: mocks.setVaultSecretPublic,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { VaultDetailSidebar } from './VaultDetailSidebar'

const flush = async (times = 12) => {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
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

const makeRow = (overrides: Record<string, any> = {}) => ({
  id: 'v1',
  type: 'login',
  itemType: 'login',
  storageVersion: 2,
  workspaceId: 'w1',
  workspaceIds: ['w1'],
  name: 'My Secret',
  username: null,
  password: null,
  url: null,
  notes: null,
  customFields: null,
  cardNumber: null,
  cardholderName: null,
  cardExpiry: null,
  cardCVV: null,
  cardPIN: null,
  dek: 'row-dek',
  metadata: '{}',
  pendingMetadata: null,
  isPublic: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
})

const safeParse = (value: any) => {
  try {
    return value ? JSON.parse(value) : {}
  } catch {
    return {}
  }
}

const resetDefaults = () => {
  mocks.mek = new Uint8Array([1])
  mocks.frameProps = null
  mocks.overflowProps = null
  mocks.metadataProps = null
  mocks.titleFieldProps = null
  mocks.shareConfig = null
  mocks.setTimeoutCallbacks = []

  mocks.apiClose.mockReset()
  mocks.ensureVaultReadyForUse.mockReset().mockResolvedValue(true)
  mocks.requestSudo.mockReset()
  mocks.resolveScopeKey.mockReset().mockResolvedValue({ key: 'scope-key', scheme: 'managed' })
  mocks.openShare.mockReset()
  mocks.listCacheSync.mockReset().mockReturnValue([])
  mocks.findCachedVaultSecret.mockReset().mockResolvedValue(null)
  mocks.listLocalVaultItems.mockReset().mockResolvedValue([])
  mocks.saveLocalVaultItem.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalVaultItem.mockReset().mockResolvedValue(undefined)
  mocks.buildPendingVaultUpdate.mockReset().mockImplementation((row: any, patch: any) => ({
    ...row,
    ...patch,
    id: row.id,
    pendingKind: row.pendingKind === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingVaultDelete.mockReset().mockImplementation((row: any) => ({
    ...row,
    pendingKind: 'delete',
  }))
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.getVaultSecrets.mockReset().mockResolvedValue([])
  mocks.setVaultSecretPublic.mockReset().mockResolvedValue(undefined)
  mocks.customFieldPairs.mockReset().mockReturnValue([])
  mocks.normalizeCustomFields.mockReset().mockReturnValue([])
  mocks.vaultTypeLabel.mockReset().mockImplementation((row: any) => row.itemType || row.type || 'Secret')
  mocks.looksEncrypted.mockReset().mockImplementation(
    (value: string | null | undefined) => typeof value === 'string' && value.startsWith('enc:'),
  )
  mocks.sealFields.mockReset().mockResolvedValue({
    encryptedFields: {
      name: 'enc:name',
      url: 'enc:url',
      username: 'enc:username',
      password: 'enc:password',
      notes: 'enc:notes',
      customFields: 'enc:custom',
      cardNumber: 'enc:cardNumber',
      cardholderName: 'enc:cardholderName',
      cardExpiry: 'enc:cardExpiry',
      cardCVV: 'enc:cardCVV',
      cardPIN: 'enc:cardPIN',
    },
    wrappedDek: 'wrapped-dek',
  })
  mocks.unsealVaultRow.mockReset().mockResolvedValue({
    name: 'Decoded name',
    username: 'user@example.com',
    password: 'secret',
    url: 'https://example.com',
    notes: 'notes text',
    customFields: null,
    cardNumber: null,
    cardholderName: null,
    cardExpiry: null,
    cardCVV: null,
    cardPIN: null,
  })
  mocks.parseWorkspaceObjectKeyMeta.mockReset().mockReturnValue(null)
  mocks.workspaceKeyMetadataPatch.mockReset().mockReturnValue({ workspaceKey: 'meta-key' })
  mocks.workspaceObjectAadsForKey.mockReset().mockReturnValue({
    dataAad: 'key-data',
    dekAad: 'key-dek',
  })
  mocks.workspaceObjectAadsForMeta.mockReset().mockReturnValue({
    dataAad: 'meta-data',
    dekAad: 'meta-dek',
  })
  mocks.buildCredentialShareLink.mockReset().mockResolvedValue({
    url: 'https://share.example/vault',
    wrappedDek: 'share-wrapped',
    metadata: '{"share":true}',
    fields: { name: 'Shared', password: 'share-password' },
  })
  mocks.mergeMetadataJson.mockReset().mockImplementation((base: any, patch: any) => {
    return JSON.stringify({ ...safeParse(base), ...patch })
  })
  mocks.readWrappedDek.mockReset().mockReturnValue(null)
  mocks.rotateVaultShareDek.mockReset().mockResolvedValue({
    url: '',
    wrappedDek: 'rot-wrapped',
    metadata: '{"rotated":true}',
    fields: { password: 'rot-password' },
  })
  mocks.rotateVaultShareDekWithKey.mockReset().mockResolvedValue({
    wrappedDek: 'wdek-wrapped',
    fields: { password: 'wdek-password' },
  })
  mocks.sealedVaultFieldPatch.mockReset().mockImplementation((fields: any) => ({
    password: fields?.password ?? 'sealed-password',
  }))
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  mocks.ulid.mockReset().mockImplementation(() => 'new-ulid')

  vi.stubGlobal('navigator', {
    onLine: true,
    clipboard: { writeText: mocks.writeText },
  })
  vi.spyOn(window, 'setTimeout').mockImplementation(((cb: () => void) => {
    mocks.setTimeoutCallbacks.push(cb)
    return 77 as any
  }) as any)
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const renderSidebar = (id = 'v1') => {
  const api = { close: () => mocks.apiClose() } as unknown as SidebarLayerApi
  const view = render(<VaultDetailSidebar api={api} id={id} />)
  return { api, view }
}

const renderWithRow = async (overrides: Record<string, any> = {}) => {
  const row = makeRow(overrides)
  mocks.listLocalVaultItems.mockResolvedValue([row])
  const rendered = renderSidebar()
  await flush()
  return { ...rendered, row }
}

const startEdit = () => {
  fireEvent.click(screen.getByLabelText('Edit item'))
}

describe('VaultDetailSidebar vault gate and loading flow', () => {
  it('requests sudo when the vault is not ready and closes on cancel', async () => {
    mocks.mek = null
    mocks.ensureVaultReadyForUse.mockResolvedValue(false)
    const { view } = renderSidebar()
    expect(screen.getByText('Decrypting item…')).toBeInTheDocument()
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('Decrypting on this device')
    await flush()
    expect(mocks.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)
    expect(mocks.requestSudo).toHaveBeenCalledWith({
      reason: 'Unlock your vault to view this item',
      onCancel: expect.any(Function),
    })
    mocks.requestSudo.mock.calls[0][0].onCancel()
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('skips sudo when active, handles rejection, and ignores cancellation', async () => {
    mocks.mek = null
    mocks.ensureVaultReadyForUse.mockResolvedValueOnce(true)
    const first = renderSidebar()
    await flush()
    expect(mocks.requestSudo).not.toHaveBeenCalled()
    first.view.unmount()

    mocks.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('unavailable'))
    const second = renderSidebar()
    await flush()
    expect(mocks.requestSudo).toHaveBeenCalledTimes(1)
    second.view.unmount()

    mocks.requestSudo.mockClear()
    const pending = deferred<boolean>()
    mocks.ensureVaultReadyForUse.mockReturnValueOnce(pending.promise)
    const third = renderSidebar()
    third.view.unmount()
    pending.resolve(false)
    await flush()
    expect(mocks.requestSudo).not.toHaveBeenCalled()
  })

  it('loads from local storage and skips cache/remote when local-only', async () => {
    mocks.findCachedVaultSecret.mockResolvedValue({
      row: makeRow({ id: 'cached' }),
      savedAt: new Date().toISOString(),
    })
    await renderWithRow({ localOnly: true, name: 'Local only' })
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Decoded name')
    expect(mocks.findCachedVaultSecret).not.toHaveBeenCalled()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
  })

  it('shows not-found for a local delete tombstone and handles local read errors', async () => {
    mocks.listLocalVaultItems.mockReturnValueOnce(new Promise(() => {}))
    const loading = renderSidebar()
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    loading.view.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ pendingKind: 'delete' })])
    const first = renderSidebar()
    await flush()
    expect(screen.getByText('This item could not be found.')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(2)
    first.view.unmount()

    mocks.listLocalVaultItems.mockRejectedValueOnce(new Error('bad local'))
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const second = renderSidebar()
    await flush()
    expect(screen.getByText('This item could not be found.')).toBeInTheDocument()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    second.view.unmount()
  })

  it('loads cached rows when fresh and skips remote; supports missing/invalid/old timestamps', async () => {
    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: makeRow({ id: 'cached', name: 'Cached fresh' }),
      savedAt: new Date().toISOString(),
    })
    const fresh = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Decoded name')
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    fresh.view.unmount()

    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: makeRow({ name: 'Cached stale' }),
      savedAt: new Date(Date.now() - 120_000).toISOString(),
    })
    mocks.getVaultSecrets.mockResolvedValueOnce([makeRow({ name: 'Remote', username: 'u' })])
    const stale = renderSidebar()
    await flush()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    expect(mocks.unsealVaultRow).toHaveBeenCalled()
    stale.view.unmount()

    mocks.getVaultSecrets.mockClear()
    mocks.findCachedVaultSecret.mockResolvedValueOnce({ row: makeRow({ name: 'Invalid time' }), savedAt: 'not-a-date' })
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const invalid = renderSidebar()
    await flush()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    invalid.view.unmount()

    mocks.getVaultSecrets.mockClear()
    mocks.findCachedVaultSecret.mockResolvedValueOnce({ row: makeRow({ name: 'No time' }), savedAt: '' })
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const noTime = renderSidebar()
    await flush()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    noTime.view.unmount()
  })

  it('ignores stale local/remote results and handles remote lookup fallbacks', async () => {
    const localDeferred = deferred<any[]>()
    mocks.listLocalVaultItems.mockReturnValueOnce(localDeferred.promise)
    const first = renderSidebar()
    first.view.unmount()
    localDeferred.resolve([makeRow()])
    await flush()
    expect(screen.queryByTestId('sidebar-frame')).not.toBeInTheDocument()

    const cachedDeferred = deferred<any>()
    mocks.findCachedVaultSecret.mockReturnValueOnce(cachedDeferred.promise)
    const second = renderSidebar()
    await flush(1)
    second.view.unmount()
    cachedDeferred.resolve({ row: makeRow(), savedAt: 'x' })
    await flush()

    mocks.findCachedVaultSecret.mockResolvedValueOnce(null)
    const remoteDeferred = deferred<any[]>()
    mocks.getVaultSecrets.mockReturnValueOnce(remoteDeferred.promise)
    const third = renderSidebar()
    third.view.unmount()
    remoteDeferred.resolve([makeRow()])
    await flush()

    // cancellation before setLoading(false) after successful remote read
    mocks.findCachedVaultSecret.mockResolvedValueOnce(null)
    const remoteDeferred2 = deferred<any[]>()
    mocks.getVaultSecrets.mockReturnValueOnce(remoteDeferred2.promise)
    const fourth = renderSidebar()
    await flush()
    fourth.view.unmount()
    remoteDeferred2.resolve([])
    await flush()
  })

  it('cancels after remote retrieval and remote errors, and retains local rows', async () => {
    // remote cancellation branch after await getVaultSecrets
    mocks.findCachedVaultSecret.mockResolvedValueOnce(null)
    const remotePending = deferred<any[]>()
    mocks.getVaultSecrets.mockReturnValueOnce(remotePending.promise)
    const first = renderSidebar()
    await flush()
    first.view.unmount()
    remotePending.resolve([])
    await flush()

    // remote error
    mocks.findCachedVaultSecret.mockResolvedValueOnce(null)
    mocks.getVaultSecrets.mockRejectedValueOnce(new Error('offline'))
    const second = renderSidebar()
    await flush()
    expect(screen.getByText('This item could not be found.')).toBeInTheDocument()
    second.view.unmount()

    // remote error after unmount (catch cancellation)
    mocks.findCachedVaultSecret.mockResolvedValueOnce(null)
    const remoteReject = deferred<any[]>()
    mocks.getVaultSecrets.mockReturnValueOnce(remoteReject.promise)
    const third = renderSidebar()
    await flush()
    third.view.unmount()
    remoteReject.reject(new Error('offline'))
    await flush()

    // local row with remote miss keeps local row (local truthy skips setRow(null))
    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ name: 'Local kept' })])
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const fourth = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Decoded name')
    fourth.view.unmount()

    // cached row with remote miss keeps cached row (cached truthy skips setRow(null))
    mocks.listLocalVaultItems.mockResolvedValueOnce([])
    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: makeRow({ name: 'Cached kept' }),
      savedAt: 'invalid',
    })
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const fifth = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Decoded name')
    fifth.view.unmount()
  })

  it('uses initial cache rows as the starting row', async () => {
    mocks.listCacheSync.mockReturnValue([
      { items: [makeRow({ id: 'other' })] },
      { items: [makeRow({ id: 'v1', name: 'Cached initial' })] },
    ])
    mocks.listLocalVaultItems.mockResolvedValue([])
    mocks.findCachedVaultSecret.mockResolvedValue({
      row: makeRow({ id: 'v1' }),
      savedAt: new Date().toISOString(),
    })
    const { view } = renderSidebar()
    expect(screen.queryByText('Decrypting item…')).not.toBeInTheDocument()
    await flush()
    expect(mocks.listCacheSync).toHaveBeenCalledWith('vault_credentials_')
    view.unmount()
  })
})

describe('VaultDetailSidebar decryption effects', () => {
  it('clears fields while locked and decrypts with meta/workspace aads and dek fallbacks', async () => {
    mocks.mek = null
    mocks.listCacheSync.mockReturnValue([{ items: [makeRow({ name: 'Cached locked' })] }])
    const locked = renderSidebar()
    await flush()
    expect(mocks.unsealVaultRow).not.toHaveBeenCalled()
    locked.view.unmount()

    mocks.mek = new Uint8Array([1])
    mocks.listLocalVaultItems.mockResolvedValue([
      makeRow({
        pendingMetadata: '{"pending":true}',
      }),
    ])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w9',
      workspaceKeyId: 'k1',
      epoch: 3,
    })
    mocks.readWrappedDek.mockReturnValue('wrapped-dek-from-meta')
    const withMeta = renderSidebar()
    await flush()
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('{"pending":true}')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w9', { keyId: 'k1', epoch: 3 })
    expect(mocks.workspaceObjectAadsForMeta).toHaveBeenCalledWith(
      { workspaceId: 'w9', workspaceKeyId: 'k1', epoch: 3 },
      'v1',
    )
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ dek: 'wrapped-dek-from-meta' }),
      'scope-key',
      'meta-data',
      'meta-dek',
    )
    withMeta.view.unmount()

    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceKeyId: 'no-ws' })
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.listLocalVaultItems.mockResolvedValue([makeRow({ dek: 'row-dek' })])
    const noWorkspace = renderSidebar()
    await flush()
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, { keyId: 'no-ws', epoch: undefined })
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ dek: 'row-dek' }),
      'scope-key',
      'meta-data',
      'meta-dek',
    )
    noWorkspace.view.unmount()

    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.listLocalVaultItems.mockResolvedValue([makeRow({ dek: null })])
    const noDek = renderSidebar()
    await flush()
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ dek: null }),
      'scope-key',
      undefined,
      undefined,
    )
    noDek.view.unmount()
  })

  it('handles decryption failure and cancels after resolution/rejection', async () => {
    mocks.unsealVaultRow.mockRejectedValueOnce(new Error('bad decrypt'))
    const failure = await renderWithRow()
    expect(screen.getByText('No readable fields were found for this item.')).toBeInTheDocument()
    failure.view.unmount()

    // cancelled success
    mocks.unsealVaultRow.mockReset().mockReturnValueOnce(new Promise(() => {}))
    const first = await renderWithRow()
    first.view.unmount()

    const resolvePending = deferred<any>()
    mocks.unsealVaultRow.mockReturnValueOnce(resolvePending.promise)
    const second = renderSidebar()
    await flush()
    second.view.unmount()
    resolvePending.resolve({ name: 'late' })
    await flush()

    const rejectPending = deferred<any>()
    mocks.unsealVaultRow.mockReturnValueOnce(rejectPending.promise)
    const third = renderSidebar()
    await flush()
    third.view.unmount()
    rejectPending.reject(new Error('late fail'))
    await flush()
  })
})

describe('VaultDetailSidebar FieldRow and display', () => {
  it('renders all preview fields, toggles secret reveal, and copies with timeout/failure', async () => {
    mocks.unsealVaultRow.mockResolvedValue({
      name: 'All fields',
      username: 'user',
      password: 'verylongpasswordbeyond16',
      url: 'https://example.com',
      notes: '**notes**',
      customFields: 'raw-custom',
      cardNumber: '4242424242424242',
      cardholderName: 'Holder',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '9999',
    })
    mocks.customFieldPairs.mockReturnValue([{ label: 'Token', value: 'abc' }])
    const { view } = await renderWithRow({
      customFields: 'raw-custom',
      itemType: 'card',
      isPublic: true,
      workspaceId: 'w1',
      workspaceIds: ['w1'],
    })
    expect(screen.getByText('All fields')).toBeInTheDocument()
    expect(screen.getByText('user')).toBeInTheDocument()
    expect(screen.getAllByText('••••••••••••••••').length).toBeGreaterThan(0)
    expect(screen.getByText('https://example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Show Card number'))
    expect(screen.getByText('4242424242424242')).toBeInTheDocument()
    expect(screen.getByText('Holder')).toBeInTheDocument()
    expect(screen.getByText('12/30')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Show CVV'))
    expect(screen.getByText('123')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Show PIN'))
    expect(screen.getByText('9999')).toBeInTheDocument()
    expect(screen.getByText('Token')).toBeInTheDocument()
    expect(screen.getByText('abc')).toBeInTheDocument()
    expect(screen.getByTestId('markdown-content')).toHaveTextContent('**notes**')
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('vault:v1')
    expect(mocks.metadataProps).toMatchObject({
      id: 'v1',
      workspaceId: 'w1',
      workspaceIds: ['w1'],
    })
    expect(mocks.overflowProps).toMatchObject({
      kind: 'vault',
      id: 'v1',
      title: 'All fields',
      workspaceId: 'w1',
    })

    // reveal / hide secret
    fireEvent.click(screen.getByLabelText('Show Password'))
    expect(screen.getByText('verylongpasswordbeyond16')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Hide Password'))
    expect(screen.queryByText('verylongpasswordbeyond16')).not.toBeInTheDocument()
    expect(screen.getAllByText('••••••••••••••••').length).toBeGreaterThan(0)

    // copy success and timeout reset
    fireEvent.click(screen.getByLabelText('Copy Username'))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('user')
    expect(screen.getByLabelText('Copy Username').querySelector('.lucide-check')).toBeTruthy()
    expect(mocks.setTimeoutCallbacks.length).toBe(1)
    act(() => {
      mocks.setTimeoutCallbacks[0]()
    })
    expect(screen.getByLabelText('Copy Username').querySelector('.lucide-copy')).toBeTruthy()

    // copy failure swallowed
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByLabelText('Copy Link'))
    await flush()

    // share button active branch and metadata mutations
    expect(mocks.overflowProps.disabled).toBe(false)
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    expect(mocks.openShare).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('frame-close'))
    view.unmount()
  })

  it('renders empty previews, encrypted values, fallback titles, and env names panel', async () => {
    mocks.unsealVaultRow.mockResolvedValue({
      name: null,
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: 'enc:custom',
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    const first = await renderWithRow({ name: 'enc:name', itemType: 'env' })
    expect(screen.getByText('No readable fields were found for this item.')).toBeInTheDocument()
    expect(mocks.frameProps.title).toBe('env')
    first.view.unmount()

    // fields name fallback to row name, custom pairs present, env names copy
    mocks.unsealVaultRow.mockResolvedValue({
      name: 'enc:name',
      username: 'u',
      password: null,
      url: null,
      notes: null,
      customFields: 'raw',
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    mocks.customFieldPairs.mockReturnValue([
      { label: 'API_KEY', value: 'value1' },
      { label: 'SECRET', value: 'value2' },
    ])
    const second = await renderWithRow({ name: 'Row Name', itemType: 'env' })
    expect(second.view.container.textContent).toContain('Row Name')
    expect(screen.getByText('Environment variable names')).toBeInTheDocument()
    expect(screen.getByText('API_KEY, SECRET')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Copy names only'))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('API_KEY=\nSECRET=')
    second.view.unmount()

    // names-only copy failure swallowed
    mocks.writeText.mockRejectedValueOnce(new Error('no clipboard'))
    const third = await renderWithRow({ name: 'Row Name', itemType: 'env' })
    fireEvent.click(screen.getByText('Copy names only'))
    await flush()
    third.view.unmount()
  })

  it('covers no preview fields, env with no pairs, and encrypted title fallbacks', async () => {
    mocks.unsealVaultRow.mockResolvedValue({
      name: null,
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: 'raw',
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    mocks.customFieldPairs.mockReturnValue([])
    const { view } = await renderWithRow({ itemType: 'env', name: 'enc:row' })
    expect(screen.getByText('No readable fields were found for this item.')).toBeInTheDocument()
    expect(screen.queryByText('Environment variable names')).not.toBeInTheDocument()
    expect(mocks.frameProps.title).toBe('env')
    expect(mocks.frameProps.subtitle).toBe('env')
    view.unmount()
  })

  it('detects card and env item variants through type/isEnv and dedicated preview fields', async () => {
    // itemType falsy, type card
    mocks.unsealVaultRow.mockResolvedValue({
      name: null,
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    const first = await renderWithRow({ itemType: '', type: 'card' })
    expect(mocks.vaultTypeLabel).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'card' }))
    startEdit()
    expect(screen.getByText('Card number')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('frame-back'))
    first.view.unmount()

    // itemType/type empty and isEnv flag true, no pairs
    const second = await renderWithRow({ itemType: '', type: '', isEnv: true })
    expect(screen.getByText('No readable fields were found for this item.')).toBeInTheDocument()
    second.view.unmount()

    // card inferred from each preview card field; also cover each hasPreview field branch
    for (const key of ['cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN'] as const) {
      const field = {
        name: 'Card Preview',
        username: null,
        password: null,
        url: null,
        notes: null,
        customFields: null,
        cardNumber: null,
        cardholderName: null,
        cardExpiry: null,
        cardCVV: null,
        cardPIN: null,
        [key]: 'value',
      }
      mocks.unsealVaultRow.mockResolvedValue(field)
      const rendered = await renderWithRow({ itemType: 'note', type: 'note' })
      startEdit()
      expect(screen.getByText('Card number')).toBeInTheDocument()
      fireEvent.click(screen.getByText('Cancel'))
      rendered.view.unmount()
    }
  })

  it('covers each hasPreviewFields operand independently', async () => {
    const base = {
      name: 'Preview',
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    }
    for (const key of ['username', 'password', 'url', 'cardNumber', 'cardholderName', 'notes'] as const) {
      mocks.unsealVaultRow.mockResolvedValue({ ...base, [key]: 'value' })
      const rendered = await renderWithRow({ itemType: 'login' })
      expect(screen.queryByText('No readable fields were found for this item.')).not.toBeInTheDocument()
      rendered.view.unmount()
    }
    // only pairs populate fields
    mocks.unsealVaultRow.mockResolvedValue({ ...base, customFields: 'raw' })
    mocks.customFieldPairs.mockReturnValue([{ label: 'Custom', value: 'value' }])
    const pairs = await renderWithRow({ itemType: 'login', customFields: 'raw' })
    expect(screen.queryByText('No readable fields were found for this item.')).not.toBeInTheDocument()
    pairs.view.unmount()
  })
})

describe('VaultDetailSidebar editing and saving', () => {
  it('opens edit form, changes every field, adds/updates/removes custom fields, and cancels/backs/closes', async () => {
    mocks.normalizeCustomFields.mockImplementation((raw: any) =>
      raw
        ? [
            { id: '', label: 'Existing', value: 'old' },
            { id: 'cf2', label: 'Keep', value: 'val' },
          ]
        : [],
    )
    mocks.unsealVaultRow.mockResolvedValue({
      name: 'Decoded name',
      username: 'user@example.com',
      password: 'secret',
      url: 'https://example.com',
      notes: 'notes text',
      customFields: 'raw',
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    mocks.customFieldPairs.mockReturnValue([{ label: 'Existing', value: 'old' }])
    mocks.ulid.mockReturnValueOnce('gen-missing')
    const { view, row } = await renderWithRow({ itemType: 'card', customFields: 'raw' })
    expect(screen.queryByTestId('done-Save changes')).not.toBeInTheDocument()
    startEdit()
    expect(mocks.frameProps.title).toBe('Edit Decoded name')
    expect(mocks.titleFieldProps.value).toBe('Decoded name')
    expect((screen.getByLabelText('Notes editor') as HTMLTextAreaElement).value).toBe('notes text')
    expect(screen.getByDisplayValue('user@example.com')).toBeInTheDocument()

    // initial custom field with missing id gets generated id
    const labelInputs = screen.getAllByPlaceholderText('Label')
    expect(labelInputs[0]).toHaveValue('Existing')
    expect(screen.getByDisplayValue('Keep')).toBeInTheDocument()

    // update title, simple fields, card fields, notes
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'New Name' } })
    const inputs = view.container.querySelectorAll('form input')
    // username, password, url, cardNumber, cardholder, expiry, cvv, pin
    const values = [
      'new-user',
      'new-pass',
      'https://new.example',
      '5555',
      'New Holder',
      '01/31',
      '456',
      '1111',
    ]
    values.forEach((value, index) => {
      fireEvent.change(inputs[index + 1], { target: { value } })
    })
    fireEvent.change(screen.getByLabelText('Notes editor'), { target: { value: 'new notes' } })

    // custom field updates
    const labels = screen.getAllByPlaceholderText('Label')
    const vals = screen.getAllByPlaceholderText('Value')
    fireEvent.change(labels[0], { target: { value: 'Updated' } })
    fireEvent.change(vals[0], { target: { value: 'Updated value' } })

    // add empty field then remove it
    fireEvent.click(screen.getByText('Add'))
    expect(screen.getAllByPlaceholderText('Label')).toHaveLength(3)
    fireEvent.click(screen.getAllByLabelText('Remove custom field')[2])
    expect(screen.getAllByPlaceholderText('Label')).toHaveLength(2)
    // remove second existing
    fireEvent.click(screen.getAllByLabelText('Remove custom field')[1])
    expect(screen.getAllByPlaceholderText('Label')).toHaveLength(1)

    // cancel via footer and back and close
    fireEvent.click(screen.getByText('Cancel'))
    expect(screen.getByLabelText('Edit item')).toBeInTheDocument()
    startEdit()
    fireEvent.click(screen.getByTestId('frame-back'))
    expect(screen.getByLabelText('Edit item')).toBeInTheDocument()
    startEdit()
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)

    // ensure row used for save
    expect(row.id).toBe('v1')
    view.unmount()
  })

  it('saves edits with encrypted fields, custom fields, metadata, and dispatches event', async () => {
    const events: Event[] = []
    const listener = (event: Event) => events.push(event)
    window.addEventListener('kylrix:vault-changed', listener)
    mocks.resolveScopeKey.mockResolvedValue({ key: 'scope-key', scheme: 'managed', workspaceId: 'w1' })
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: 'w2', workspaceKeyId: 'k', epoch: 1 })
    await renderWithRow({ itemType: '', type: 'login', customFields: 'raw' })

    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Saved Name' } })
    mocks.ulid.mockReturnValueOnce('custom-1').mockReturnValueOnce('custom-2')
    fireEvent.click(screen.getByText('Add'))
    const labels = screen.getAllByPlaceholderText('Label')
    const vals = screen.getAllByPlaceholderText('Value')
    fireEvent.change(labels[0], { target: { value: '  KEY  ' } })
    fireEvent.change(vals[0], { target: { value: ' value ' } })
    fireEvent.click(screen.getByText('Add'))
    // leave second custom field empty -> filtered
    fireEvent.click(screen.getByTestId('done-Save changes'))
    await flush()

    expect(mocks.sealFields).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Saved Name',
        customFields: JSON.stringify([{ id: 'custom-1', label: 'KEY', value: ' value ' }]),
      }),
      expect.any(Array),
      'scope-key',
      undefined,
      'key-data',
      'key-dek',
    )
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w2')
    expect(mocks.buildPendingVaultUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v1' }),
      expect.objectContaining({
        name: 'enc:name',
        username: 'enc:username',
        dek: 'wrapped-dek',
      }),
    )
    const pendingPatch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(JSON.parse(pendingPatch.pendingMetadata)).toMatchObject({
      itemType: 'login',
      dek: 'wrapped-dek',
      workspaceKey: 'meta-key',
    })
    expect(mocks.saveLocalVaultItem).toHaveBeenCalledTimes(1)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(1)
    expect(events).toHaveLength(1)
    expect(screen.queryByLabelText('Item name')).not.toBeInTheDocument()
    window.removeEventListener('kylrix:vault-changed', listener)
  })

  it('handles missing encryptedFields on seal, no custom fields, and submit event', async () => {
    mocks.sealFields.mockResolvedValueOnce({ encryptedFields: {}, wrappedDek: 'only-dek' })
    mocks.normalizeCustomFields.mockReturnValue([])
    const { view } = await renderWithRow({
      itemType: '',
      type: '',
      customFields: null,
      workspaceId: null,
      workspaceIds: [],
    })
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: '  Fallback  ' } })
    const form = view.container.querySelector('form') as HTMLFormElement
    fireEvent.submit(form)
    await flush()
    const sealedInput = mocks.sealFields.mock.calls[0][0]
    expect(sealedInput.customFields).toBe('')
    const patch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(patch).toMatchObject({
      name: 'Fallback',
      username: null,
      password: null,
      url: null,
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
      dek: 'only-dek',
    })
    expect(JSON.parse(patch.pendingMetadata).itemType).toBe('login')
    view.unmount()
  })

  it('blocks save for empty names, concurrent busy state, and locked fields', async () => {
    const { view } = await renderWithRow({ password: 'enc:rowpass' })
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: '' } })
    const done = screen.getByTestId('done-Save changes')
    expect(done).toHaveAttribute('data-disabled', 'true')
    fireEvent.click(done)
    await flush()
    expect(mocks.sealFields).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Name' } })
    fireEvent.click(done)
    await flush()
    expect(mocks.sealFields).toHaveBeenCalledTimes(1)
    view.unmount()

    // locked fields: decryption failed -> fields null
    mocks.sealFields.mockClear()
    mocks.unsealVaultRow.mockRejectedValueOnce(new Error('bad'))
    const locked = await renderWithRow({ password: 'enc:rowpass' })
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Name' } })
    fireEvent.click(screen.getByTestId('done-Save changes'))
    await flush()
    expect(screen.getByText('Unlock your vault to edit this item')).toBeInTheDocument()
    expect(mocks.sealFields).not.toHaveBeenCalled()
    locked.view.unmount()

    // locked fields: decrypted field still equals encrypted raw value
    mocks.unsealVaultRow.mockResolvedValue({
      name: 'Decoded',
      username: 'u',
      password: 'enc:rowpass',
      url: null,
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    const same = await renderWithRow({ password: 'enc:rowpass' })
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Name' } })
    fireEvent.click(screen.getByTestId('done-Save changes'))
    await flush()
    expect(screen.getByText('Unlock your vault to edit this item')).toBeInTheDocument()
    same.view.unmount()
  })

  it('ignores duplicate save while busy', async () => {
    const pendingSave = deferred<void>()
    mocks.saveLocalVaultItem.mockReturnValueOnce(pendingSave.promise)
    const { view } = await renderWithRow()
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Name' } })
    const done = screen.getByTestId('done-Save changes')
    fireEvent.click(done)
    await flush()
    expect(done).toHaveAttribute('data-busy', 'true')
    fireEvent.click(done)
    await flush()
    expect(mocks.sealFields).toHaveBeenCalledTimes(1)
    pendingSave.resolve()
    await flush()
    expect(mocks.buildPendingVaultUpdate).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('reports save errors for Error and non-Error values and resets busy', async () => {
    mocks.sealFields.mockRejectedValueOnce(new Error('seal failed'))
    const first = await renderWithRow()
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Name' } })
    fireEvent.click(screen.getByTestId('done-Save changes'))
    await flush()
    expect(screen.getByText('seal failed')).toBeInTheDocument()
    expect(screen.getByTestId('done-Save changes')).toHaveAttribute('data-busy', 'false')
    first.view.unmount()

    mocks.sealFields.mockRejectedValueOnce('plain failure')
    const second = await renderWithRow()
    startEdit()
    fireEvent.change(screen.getByLabelText('Item name'), { target: { value: 'Name' } })
    fireEvent.click(screen.getByTestId('done-Save changes'))
    await flush()
    expect(screen.getByText('Could not save changes')).toBeInTheDocument()
    second.view.unmount()
  })
})

describe('VaultDetailSidebar sharing flow', () => {
  it('opens share panel with public/private labels and share callbacks', async () => {
    const { view } = await renderWithRow()
    expect(screen.getByLabelText('Share item')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Share item'))
    expect(mocks.shareConfig).toMatchObject({
      resourceType: 'vault item',
      resourceId: 'v1',
      title: 'Decoded name',
      isPublic: false,
      accentColor: '#6366F1',
    })
    await expect(mocks.shareConfig.getShareUrl()).resolves.toBe('https://share.example/vault')
    await expect(mocks.shareConfig.enableShare()).resolves.toBe('https://share.example/vault')
    await expect(mocks.shareConfig.disableShare()).resolves.toBeUndefined()
    expect(mocks.setVaultSecretPublic).toHaveBeenCalledWith({ data: { id: 'v1', isPublic: true } })
    expect(mocks.setVaultSecretPublic).toHaveBeenCalledWith({ data: { id: 'v1', isPublic: false } })
    view.unmount()
  })

  it('publishes an item through public sharing with fields, metadata, and local create skip', async () => {
    const events: Event[] = []
    const listener = (event: Event) => events.push(event)
    window.addEventListener('kylrix:vault-changed', listener)
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: 'w3' })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'd', dekAad: 'k' })
    mocks.readWrappedDek.mockReturnValue('wrapped-orig')
    const { view } = await renderWithRow({ localOnly: true, pendingKind: 'create', isPublic: false })
    fireEvent.click(screen.getByLabelText('Share item'))
    const url = await mocks.shareConfig.enableShare()
    expect(url).toBe('https://share.example/vault')
    expect(mocks.buildCredentialShareLink).toHaveBeenCalledWith(
      { id: 'v1', dek: 'wrapped-orig', metadata: '{}' },
      'scope-key',
      'd',
      'k',
    )
    expect(mocks.sealedVaultFieldPatch).toHaveBeenCalledWith(
      { name: 'Shared', password: 'share-password' },
      'My Secret',
    )
    expect(mocks.setVaultSecretPublic).not.toHaveBeenCalled()
    expect(mocks.buildPendingVaultUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v1' }),
      expect.objectContaining({
        isPublic: true,
        isGuest: true,
        isShared: true,
        dek: 'share-wrapped',
        password: 'share-password',
        shareChanged: true,
      }),
    )
    expect(events).toHaveLength(1)
    window.removeEventListener('kylrix:vault-changed', listener)
    view.unmount()
  })

  it('publishes with fallback metadata and wrapped dek variants', async () => {
    // prepared fields null, wrapped null, metadata null, row dek null
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.buildCredentialShareLink.mockResolvedValueOnce({
      url: 'https://share.example/fallback',
      wrappedDek: null,
      metadata: null,
      fields: null,
    })
    const first = await renderWithRow({ dek: null, itemType: '', type: '' })
    fireEvent.click(screen.getByLabelText('Share item'))
    await expect(mocks.shareConfig.enableShare()).resolves.toBe('https://share.example/fallback')
    expect(mocks.sealedVaultFieldPatch).not.toHaveBeenCalled()
    const firstPatch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(JSON.parse(firstPatch.pendingMetadata)).toMatchObject({
      itemType: 'login',
      isPublic: true,
    })
    expect(JSON.parse(firstPatch.pendingMetadata)).not.toHaveProperty('dek')
    first.view.unmount()

    // prepared wrapped nonnull, metadata null -> includes dek in fallback merge
    mocks.readWrappedDek.mockReturnValue('orig')
    mocks.buildCredentialShareLink.mockResolvedValueOnce({
      url: 'https://share.example/dek',
      wrappedDek: 'new-wrapper',
      metadata: null,
      fields: { name: 'Shared' },
    })
    mocks.setVaultSecretPublic.mockClear()
    mocks.buildPendingVaultUpdate.mockClear()
    const second = await renderWithRow({ itemType: 'login' })
    fireEvent.click(screen.getByLabelText('Share item'))
    await expect(mocks.shareConfig.enableShare()).resolves.toBe('https://share.example/dek')
    const secondPatch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(JSON.parse(secondPatch.pendingMetadata)).toMatchObject({
      itemType: 'login',
      dek: 'new-wrapper',
      isPublic: true,
    })
    second.view.unmount()

    // prepared metadata nonnull, wrapped fallback null -> second merge no dek
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.buildPendingVaultUpdate.mockClear()
    mocks.buildCredentialShareLink.mockResolvedValue({
      url: '',
      wrappedDek: null,
      metadata: '{"prepared":true}',
      fields: null,
    })
    const third = await renderWithRow({ dek: null, itemType: 'login' })
    fireEvent.click(screen.getByLabelText('Share item'))
    await expect(mocks.shareConfig.enableShare()).rejects.toThrow('Could not create a share link')
    await expect(mocks.shareConfig.getShareUrl()).rejects.toThrow('Unlock your vault to open the share link')
    third.view.unmount()
  })

  it('revokes using wdek key rotation and handles missing rotation', async () => {
    mocks.resolveScopeKey.mockResolvedValue({ key: 'wdek-key', scheme: 'wdek_v1' })
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: 'w1' })
    mocks.rotateVaultShareDekWithKey.mockResolvedValueOnce({
      wrappedDek: 'rotated-wrapped',
      fields: { password: 'rotated-password' },
    })
    const first = await renderWithRow({ isPublic: true })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await mocks.shareConfig.disableShare()
    expect(mocks.rotateVaultShareDekWithKey).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'user@example.com' }),
      'wdek-key',
      'meta-data',
      'meta-dek',
    )
    expect(mocks.sealedVaultFieldPatch).toHaveBeenCalledWith(
      { password: 'rotated-password' },
      'My Secret',
    )
    const patch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(patch).toMatchObject({
      isPublic: false,
      dek: 'rotated-wrapped',
      password: 'rotated-password',
    })
    expect(JSON.parse(patch.pendingMetadata)).toMatchObject({
      itemType: 'login',
      dek: 'rotated-wrapped',
      isPublic: false,
    })
    first.view.unmount()

    // rotation null -> error and show message
    mocks.rotateVaultShareDekWithKey.mockResolvedValueOnce(null)
    mocks.buildPendingVaultUpdate.mockClear()
    const second = await renderWithRow({ isPublic: true })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await expect(mocks.shareConfig.disableShare()).rejects.toThrow('Unlock your vault to manage sharing')
    await flush()
    expect(screen.getByText('Unlock your vault to manage sharing')).toBeInTheDocument()
    second.view.unmount()

    // wdek without workspace metadata falls back to null aads and itemType/type
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    mocks.rotateVaultShareDekWithKey.mockResolvedValueOnce({
      wrappedDek: 'wdek-rotated',
      fields: {},
    })
    mocks.buildPendingVaultUpdate.mockClear()
    const third = await renderWithRow({
      isPublic: true,
      itemType: '',
      type: 'login',
      metadata: null,
    })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await mocks.shareConfig.disableShare()
    expect(mocks.rotateVaultShareDekWithKey).toHaveBeenLastCalledWith(
      expect.objectContaining({ username: 'user@example.com' }),
      'wdek-key',
      null,
      null,
    )
    const thirdPatch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(thirdPatch.dek).toBe('wdek-rotated')
    expect(JSON.parse(thirdPatch.pendingMetadata)).toMatchObject({
      itemType: 'login',
      dek: 'wdek-rotated',
      isPublic: false,
    })
    third.view.unmount()

    // wdek with empty itemType/type and falsy wrapped dek
    mocks.rotateVaultShareDekWithKey.mockResolvedValueOnce({
      wrappedDek: null,
      fields: {},
    })
    mocks.buildPendingVaultUpdate.mockClear()
    const fourth = await renderWithRow({
      isPublic: true,
      itemType: '',
      type: '',
      metadata: null,
    })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await mocks.shareConfig.disableShare()
    const fourthPatch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(fourthPatch.dek).toBeNull()
    expect(JSON.parse(fourthPatch.pendingMetadata)).toMatchObject({
      itemType: 'login',
      isPublic: false,
    })
    expect(JSON.parse(fourthPatch.pendingMetadata)).not.toHaveProperty('dek')
    fourth.view.unmount()
  })

  it('revokes using legacy rotation with metadata/dek fallbacks and no meta aads', async () => {
    mocks.readWrappedDek.mockReturnValue('orig-wrapper')
    mocks.rotateVaultShareDek.mockResolvedValueOnce({
      url: '',
      wrappedDek: null,
      metadata: null,
      fields: { password: 'rotated-password' },
    })
    const first = await renderWithRow({ isPublic: true, itemType: '', type: '' })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await mocks.shareConfig.disableShare()
    expect(mocks.rotateVaultShareDek).toHaveBeenCalledWith(
      { id: 'v1', dek: 'orig-wrapper', metadata: '{}' },
      'scope-key',
    )
    const firstPatch = mocks.buildPendingVaultUpdate.mock.calls[0][1]
    expect(firstPatch.dek).toBe('orig-wrapper')
    expect(JSON.parse(firstPatch.pendingMetadata)).toMatchObject({
      dek: 'orig-wrapper',
      isPublic: false,
    })
    first.view.unmount()

    // nonnull rotation values and metadata with no dek wrapper
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.rotateVaultShareDek.mockResolvedValueOnce({
      url: '',
      wrappedDek: 'rot-new',
      metadata: '{"rot":true}',
      fields: { password: 'rotated-password' },
    })
    const second = await renderWithRow({ isPublic: true, dek: null, workspaceId: null, workspaceIds: [] })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await mocks.shareConfig.disableShare()
    const secondPatch = mocks.buildPendingVaultUpdate.mock.calls[1][1]
    expect(secondPatch.dek).toBe('rot-new')
    expect(JSON.parse(secondPatch.pendingMetadata)).toMatchObject({
      rot: true,
      dek: 'rot-new',
      isPublic: false,
    })
    second.view.unmount()

    // metadata non-null, wrapped fallback remains null
    mocks.readWrappedDek.mockReturnValue(null)
    mocks.rotateVaultShareDek.mockResolvedValueOnce({
      url: '',
      wrappedDek: null,
      metadata: '{"rot":true}',
      fields: {},
    })
    const third = await renderWithRow({ isPublic: true, dek: null })
    fireEvent.click(screen.getByLabelText('Manage sharing'))
    await mocks.shareConfig.disableShare()
    const thirdPatch = mocks.buildPendingVaultUpdate.mock.calls[2][1]
    expect(thirdPatch.dek).toBeNull()
    expect(JSON.parse(thirdPatch.pendingMetadata)).toMatchObject({ rot: true, isPublic: false })
    expect(JSON.parse(thirdPatch.pendingMetadata)).not.toHaveProperty('dek')
    third.view.unmount()
  })

  it('blocks concurrent share updates and reports error/non-error failures', async () => {
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: 'w1' })
    const pending = deferred<any>()
    mocks.resolveScopeKey.mockReturnValueOnce(pending.promise)
    const first = await renderWithRow()
    mocks.resolveScopeKey.mockReset().mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByLabelText('Share item'))
    const firstConfig = mocks.shareConfig
    const firstPromise = firstConfig.enableShare()
    await flush()
    fireEvent.click(screen.getByLabelText('Share item'))
    const secondConfig = mocks.shareConfig
    await expect(secondConfig.enableShare()).rejects.toThrow('Could not create a share link')
    await expect(secondConfig.getShareUrl()).rejects.toThrow('Unlock your vault to open the share link')
    pending.resolve({ key: 'scope-key', scheme: 'managed' })
    await expect(firstPromise).resolves.toBe('https://share.example/vault')
    first.view.unmount()
    mocks.resolveScopeKey.mockReset().mockResolvedValue({ key: 'scope-key', scheme: 'managed' })

    // Error catch
    mocks.buildCredentialShareLink.mockRejectedValueOnce(new Error('share failed'))
    const second = await renderWithRow()
    fireEvent.click(screen.getByLabelText('Share item'))
    await expect(mocks.shareConfig.enableShare()).rejects.toThrow('share failed')
    await flush()
    expect(screen.getByText('share failed')).toBeInTheDocument()
    second.view.unmount()

    // non-Error catch
    mocks.buildCredentialShareLink.mockRejectedValueOnce('oops')
    const third = await renderWithRow()
    fireEvent.click(screen.getByLabelText('Share item'))
    await expect(mocks.shareConfig.enableShare()).rejects.toThrow('Could not update sharing')
    await flush()
    expect(screen.getByText('Could not update sharing')).toBeInTheDocument()
    third.view.unmount()
  })
})

describe('VaultDetailSidebar removal and overflow', () => {
  it('deletes local creates without server sync and remote rows with queued delete', async () => {
    const events: Event[] = []
    const listener = (event: Event) => events.push(event)
    window.addEventListener('kylrix:vault-changed', listener)

    const local = await renderWithRow({ localOnly: true, pendingKind: 'create' })
    expect(mocks.overflowProps.onDelete).toBeTypeOf('function')
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalVaultItem).toHaveBeenCalledWith('v1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('vault', 'v1')
    expect(mocks.buildPendingVaultDelete).not.toHaveBeenCalled()
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    local.view.unmount()

    mocks.apiClose.mockClear()
    const remote = await renderWithRow({ localOnly: false })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.buildPendingVaultDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'v1' }))
    expect(mocks.saveLocalVaultItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v1', pendingKind: 'delete' }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(1)
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    expect(events).toHaveLength(2)
    remote.view.unmount()

    window.removeEventListener('kylrix:vault-changed', listener)
  })

  it('ignores concurrent deletes, reports Error and non-Error failures, and resets busy', async () => {
    const pending = deferred<void>()
    mocks.deleteLocalVaultItem.mockReturnValueOnce(pending.promise)
    const first = await renderWithRow({ localOnly: true, pendingKind: 'create' })
    const overflow = screen.getByTestId('overflow-button')
    fireEvent.click(overflow)
    await flush()
    expect(mocks.overflowProps.disabled).toBe(true)
    fireEvent.click(overflow)
    await flush()
    expect(mocks.deleteLocalVaultItem).toHaveBeenCalledTimes(1)
    pending.resolve()
    await flush()
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    first.view.unmount()

    mocks.deleteLocalVaultItem.mockRejectedValueOnce(new Error('delete failed'))
    const second = await renderWithRow({ localOnly: true, pendingKind: 'create' })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(screen.getByText('delete failed')).toBeInTheDocument()
    expect(mocks.overflowProps.disabled).toBe(false)
    second.view.unmount()

    mocks.deleteLocalVaultItem.mockRejectedValueOnce('plain delete fail')
    const third = await renderWithRow({ localOnly: true, pendingKind: 'create' })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(screen.getByText('Could not move item to trash')).toBeInTheDocument()
    third.view.unmount()
  })
})
