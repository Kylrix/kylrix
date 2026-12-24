// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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
  findCachedTotpSecret: vi.fn(),
  listLocalTotpItems: vi.fn(),
  saveLocalTotpItem: vi.fn(),
  deleteLocalTotpItem: vi.fn(),
  buildPendingTotpUpdate: vi.fn(),
  buildPendingTotpDelete: vi.fn(),
  cancelPending: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  getTotpSecrets: vi.fn(),
  setTotpSecretPublic: vi.fn(),
  formatDateLabel: vi.fn(),
  generateTotp: vi.fn(),
  secondsRemaining: vi.fn(),
  looksEncrypted: vi.fn(),
  sealFields: vi.fn(),
  unsealFields: vi.fn(),
  parseWorkspaceObjectKeyMeta: vi.fn(),
  workspaceKeyMetadataPatch: vi.fn(),
  workspaceObjectAadsForKey: vi.fn(),
  workspaceObjectAadsForMeta: vi.fn(),
  parseMetadataObject: vi.fn(),
  buildTotpShareLink: vi.fn(),
  buildTotpTempShareUrl: vi.fn(),
  mergeMetadataJson: vi.fn(),
  readWrappedDek: vi.fn(),
  rotateTotpShareDek: vi.fn(),
  rotateTotpShareDekWithKey: vi.fn(),
  sealedTotpFieldPatch: vi.fn(),
  writeText: vi.fn(),
  setTimeoutCallbacks: [] as Array<() => void>,
  intervalCallbacks: [] as Array<() => void>,
  clearInterval: vi.fn(),
  frameProps: null as any,
  overflowProps: null as any,
  metadataProps: null as any,
  titleFieldProps: null as any,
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
    <button
      type="button"
      data-disabled={String(Boolean(props.disabled))}
      onClick={props.onClick}
    >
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

vi.mock('./VaultSession', () => ({
  useVaultSession: () => ({
    mek: mocks.mek,
    ensureVaultReadyForUse: mocks.ensureVaultReadyForUse,
    requestSudo: mocks.requestSudo,
    resolveScopeKey: mocks.resolveScopeKey,
  }),
}))

vi.mock('../share/ShareSidebarProvider', () => ({
  useShareSidebar: () => ({ openShare: mocks.openShare }),
}))

vi.mock('../../lib/offline/store', () => ({
  listCacheSync: mocks.listCacheSync,
}))

vi.mock('../../lib/local-first/vault-cache', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
  findCachedTotpSecret: mocks.findCachedTotpSecret,
}))

vi.mock('../../lib/offline/totp-store', () => ({
  buildPendingTotpDelete: mocks.buildPendingTotpDelete,
  buildPendingTotpUpdate: mocks.buildPendingTotpUpdate,
  deleteLocalTotpItem: mocks.deleteLocalTotpItem,
  listLocalTotpItems: mocks.listLocalTotpItems,
  saveLocalTotpItem: mocks.saveLocalTotpItem,
}))

vi.mock('../../lib/format', () => ({
  formatDateLabel: mocks.formatDateLabel,
}))

vi.mock('../../lib/totp', () => ({
  generateTotp: mocks.generateTotp,
  secondsRemaining: mocks.secondsRemaining,
}))

vi.mock('../../lib/vault-crypto', () => ({
  looksEncrypted: mocks.looksEncrypted,
  sealFields: mocks.sealFields,
  TOTP_FIELDS: ['issuer', 'accountName', 'secretKey', 'url'],
  unsealFields: mocks.unsealFields,
}))

vi.mock('../../lib/workspace-keys', () => ({
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch: mocks.workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey: mocks.workspaceObjectAadsForKey,
  workspaceObjectAadsForMeta: mocks.workspaceObjectAadsForMeta,
}))

vi.mock('../../lib/vault-share', () => ({
  buildTotpShareLink: mocks.buildTotpShareLink,
  buildTotpTempShareUrl: mocks.buildTotpTempShareUrl,
  mergeMetadataJson: mocks.mergeMetadataJson,
  parseMetadataObject: mocks.parseMetadataObject,
  readWrappedDek: mocks.readWrappedDek,
  rotateTotpShareDek: mocks.rotateTotpShareDek,
  rotateTotpShareDekWithKey: mocks.rotateTotpShareDekWithKey,
  sealedTotpFieldPatch: mocks.sealedTotpFieldPatch,
}))

vi.mock('../../server/vault', () => ({
  getTotpSecrets: mocks.getTotpSecrets,
  setTotpSecretPublic: mocks.setTotpSecretPublic,
}))

vi.mock('../../lib/local-first/queue', () => ({
  cancelPending: mocks.cancelPending,
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { TotpDetailSidebar } from './TotpDetailSidebar'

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
  id: 't1',
  issuer: null,
  accountName: null,
  encryptedSecret: 'enc:secret',
  dek: 'row-dek',
  metadata: '{}',
  pendingMetadata: null,
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
  isPublic: false,
  workspaceId: 'w1',
  workspaceIds: ['w1'],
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
  mocks.setTimeoutCallbacks = []
  mocks.intervalCallbacks = []

  mocks.apiClose.mockReset()
  mocks.ensureVaultReadyForUse.mockReset().mockResolvedValue(true)
  mocks.requestSudo.mockReset()
  mocks.resolveScopeKey.mockReset().mockResolvedValue({ key: 'scope-key', scheme: 'managed' })
  mocks.openShare.mockReset()
  mocks.listCacheSync.mockReset().mockReturnValue([])
  mocks.findCachedTotpSecret.mockReset().mockResolvedValue(null)
  mocks.listLocalTotpItems.mockReset().mockResolvedValue([])
  mocks.saveLocalTotpItem.mockReset().mockResolvedValue(undefined)
  mocks.deleteLocalTotpItem.mockReset().mockResolvedValue(undefined)
  mocks.buildPendingTotpUpdate.mockReset().mockImplementation((row: any, patch: any) => ({
    ...row,
    ...patch,
    id: row.id,
    pendingKind: row.pendingKind === 'create' ? 'create' : 'update',
  }))
  mocks.buildPendingTotpDelete.mockReset().mockImplementation((row: any) => ({
    ...row,
    pendingKind: 'delete',
  }))
  mocks.cancelPending.mockReset().mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset().mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.getTotpSecrets.mockReset().mockResolvedValue([])
  mocks.setTotpSecretPublic.mockReset().mockResolvedValue(undefined)
  mocks.formatDateLabel.mockReset().mockImplementation((value: string) => `date:${value}`)
  mocks.generateTotp.mockReset().mockReturnValue('123456')
  mocks.secondsRemaining.mockReset().mockReturnValue(17)
  mocks.looksEncrypted.mockReset().mockImplementation(
    (value: string | null | undefined) => typeof value === 'string' && value.startsWith('enc:'),
  )
  mocks.sealFields.mockReset().mockResolvedValue({
    encryptedFields: {
      issuer: 'enc:issuer',
      accountName: 'enc:account',
      secretKey: 'enc:secret',
      url: 'enc:url',
    },
    wrappedDek: 'wrapped-dek',
  })
  mocks.unsealFields.mockReset().mockResolvedValue({
    issuer: 'Issuer',
    accountName: 'acct@example.com',
    secretKey: 'BASE32SECRET',
    url: 'https://example.com',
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
  mocks.parseMetadataObject.mockReset().mockReturnValue({})
  mocks.buildTotpShareLink.mockReset().mockResolvedValue({
    fields: { encryptedSecret: 'share-enc', dek: 'share-dek' },
    wrappedDek: 'share-wrapped',
    metadata: '{"share":true}',
    url: 'https://share.example/url',
  })
  mocks.buildTotpTempShareUrl.mockReset().mockResolvedValue('https://temp.example/url')
  mocks.mergeMetadataJson.mockReset().mockImplementation((base: any, patch: any) => {
    return JSON.stringify({ ...safeParse(base), ...patch })
  })
  mocks.readWrappedDek.mockReset().mockReturnValue(null)
  mocks.rotateTotpShareDek.mockReset().mockResolvedValue({
    fields: { encryptedSecret: 'rot-enc', dek: 'rot-dek' },
    wrappedDek: 'rot-wrapped',
    metadata: '{"rotated":true}',
  })
  mocks.rotateTotpShareDekWithKey.mockReset().mockResolvedValue({
    fields: { encryptedSecret: 'wdek-enc', dek: 'wdek-dek' },
    wrappedDek: 'wdek-wrapped',
  })
  mocks.sealedTotpFieldPatch.mockReset().mockImplementation((fields: any) => ({
    encryptedSecret: fields?.encryptedSecret ?? 'sealed-enc',
    dek: fields?.dek ?? 'sealed-dek',
  }))
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  mocks.clearInterval.mockReset()

  vi.stubGlobal('navigator', {
    onLine: true,
    clipboard: { writeText: mocks.writeText },
  })
  vi.spyOn(window, 'setInterval').mockImplementation(((cb: () => void) => {
    mocks.intervalCallbacks.push(cb)
    return 99 as any
  }) as any)
  vi.spyOn(window, 'clearInterval').mockImplementation(mocks.clearInterval as any)
}

beforeEach(() => {
  vi.clearAllMocks()
  resetDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const renderSidebar = (id = 't1') => {
  const api = { close: () => mocks.apiClose() } as unknown as SidebarLayerApi
  const view = render(<TotpDetailSidebar api={api} id={id} />)
  return { api, view }
}

const renderWithRow = async (overrides: Record<string, any> = {}) => {
  const row = makeRow(overrides)
  mocks.listLocalTotpItems.mockResolvedValue([row])
  const rendered = renderSidebar()
  await flush()
  return { ...rendered, row }
}

const inputByLabel = (label: string) => {
  const node = screen.getByText(label).closest('label') as HTMLElement
  return node.querySelector('input,select') as HTMLInputElement
}

const selectByLabel = (label: string) => {
  const node = screen.getByText(label).closest('label') as HTMLElement
  return node.querySelector('select') as HTMLSelectElement
}

describe('TotpDetailSidebar vault gate and loading states', () => {
  it('requests sudo when the vault is not ready and closes on cancel', async () => {
    mocks.mek = null
    mocks.ensureVaultReadyForUse.mockResolvedValue(false)
    const { view } = renderSidebar()
    expect(screen.getByText('Decrypting authenticator…')).toBeInTheDocument()
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('Decrypting on this device')
    await flush()
    expect(mocks.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)
    expect(mocks.requestSudo).toHaveBeenCalledWith({
      reason: 'Unlock your vault to view this authenticator',
      onCancel: expect.any(Function),
    })
    mocks.requestSudo.mock.calls[0][0].onCancel()
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('skips sudo when the vault activates, handles rejections, and ignores cancelled activation', async () => {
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

  it('shows loading while local data resolves and a not-found state when missing', async () => {
    const local = deferred<any[]>()
    mocks.listLocalTotpItems.mockReturnValue(local.promise)
    const { view } = renderSidebar()
    expect(screen.getByText('Decrypting authenticator…')).toBeInTheDocument()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Smart Code')
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    local.resolve([])
    await flush()
    expect(screen.getByText('This authenticator could not be found.')).toBeInTheDocument()
    view.unmount()
  })

  it('stops loading for a pending local delete without fetching remote rows', async () => {
    const row = makeRow({ pendingKind: 'delete' })
    mocks.listLocalTotpItems.mockResolvedValue([row])
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByText('This authenticator could not be found.')).toBeInTheDocument()
    expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
    expect(mocks.findCachedTotpSecret).not.toHaveBeenCalled()
    view.unmount()
  })

  it('uses a local-only row without remote fetch or cached lookup', async () => {
    const row = makeRow({ localOnly: true, issuer: 'enc:local' })
    mocks.listLocalTotpItems.mockResolvedValue([row])
    const { view } = renderSidebar()
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    expect(mocks.findCachedTotpSecret).not.toHaveBeenCalled()
    expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
    view.unmount()
  })

  it('falls back to cached rows, skips fresh cache, and uses stale cache to revalidate', async () => {
    const cachedRow = makeRow({ id: 'cached', pendingMetadata: '{"workspaceId":"w9"}' })
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w9',
      workspaceKeyId: 'wk9',
      epoch: 2,
    })
    mocks.findCachedTotpSecret.mockResolvedValueOnce({
      row: cachedRow,
      savedAt: new Date().toISOString(),
    })
    const fresh = renderSidebar('t1')
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    expect(mocks.getTotpSecrets).not.toHaveBeenCalled()
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cached' }),
      ['issuer', 'accountName', 'secretKey', 'url'],
      'scope-key',
      'meta-data',
      'meta-dek',
    )
    fresh.view.unmount()

    mocks.findCachedTotpSecret.mockResolvedValueOnce({
      row: cachedRow,
      savedAt: '2000-01-01T00:00:00.000Z',
    })
    const remote = makeRow({ id: 'cached', issuer: 'Remote issuer' })
    mocks.getTotpSecrets.mockResolvedValueOnce([makeRow({ id: 'other' }), remote])
    const stale = renderSidebar('t1')
    await flush()
    expect(mocks.getTotpSecrets).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    stale.view.unmount()
  })

  it('treats invalid cached timestamps as stale and handles cached rows removed remotely', async () => {
    const cachedRow = makeRow({ id: 't1', issuer: 'Cached issuer' })
    mocks.findCachedTotpSecret.mockResolvedValueOnce({
      row: cachedRow,
      savedAt: 'not-a-date',
    })
    mocks.getTotpSecrets.mockResolvedValueOnce([])
    const { view } = renderSidebar('t1')
    await flush()
    expect(mocks.getTotpSecrets).toHaveBeenCalled()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    view.unmount()
  })

  it('uses remote rows returned for non-local items and preserves local rows when remote is missing', async () => {
    const local = makeRow({ issuer: 'Local issuer' })
    mocks.listLocalTotpItems.mockResolvedValueOnce([local])
    const remote = makeRow({ id: 't1', issuer: 'Remote issuer', metadata: '{"remote":true}' })
    mocks.getTotpSecrets.mockResolvedValueOnce([remote])
    const first = renderSidebar('t1')
    await flush()
    expect(mocks.unsealFields).toHaveBeenLastCalledWith(
      expect.objectContaining({ metadata: '{"remote":true}' }),
      expect.anything(),
      'scope-key',
      undefined,
      undefined,
    )
    first.view.unmount()

    mocks.listLocalTotpItems.mockResolvedValueOnce([local])
    mocks.getTotpSecrets.mockResolvedValueOnce([makeRow({ id: 'other' })])
    const second = renderSidebar('t1')
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    second.view.unmount()
  })

  it('handles local list failures and remote fetch failures', async () => {
    mocks.listLocalTotpItems.mockRejectedValueOnce(new Error('local fail'))
    mocks.findCachedTotpSecret.mockResolvedValueOnce(null)
    mocks.getTotpSecrets.mockRejectedValueOnce(new Error('remote fail'))
    const first = renderSidebar('t1')
    await flush()
    expect(screen.getByText('This authenticator could not be found.')).toBeInTheDocument()
    first.view.unmount()

    mocks.listLocalTotpItems.mockRejectedValueOnce(new Error('local fail'))
    mocks.findCachedTotpSecret.mockResolvedValueOnce(null)
    const remote = makeRow({ issuer: 'After failure' })
    mocks.getTotpSecrets.mockResolvedValueOnce([remote])
    const second = renderSidebar('t1')
    await flush()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    second.view.unmount()
  })

  it('cancels loading across local, cached, remote, and remote catch phases', async () => {
    const localPending = deferred<any[]>()
    mocks.listLocalTotpItems.mockReturnValueOnce(localPending.promise)
    const first = renderSidebar()
    await flush(2)
    first.view.unmount()
    localPending.resolve([])
    await flush()
    expect(mocks.findCachedTotpSecret).not.toHaveBeenCalled()

    const cachedPending = deferred<any>()
    mocks.findCachedTotpSecret.mockReturnValueOnce(cachedPending.promise)
    const second = renderSidebar()
    await flush()
    second.view.unmount()
    cachedPending.resolve(null)
    await flush()
    expect(mocks.getTotpSecrets).not.toHaveBeenCalled()

    const remotePending = deferred<any[]>()
    mocks.findCachedTotpSecret.mockResolvedValueOnce(null)
    mocks.getTotpSecrets.mockReturnValueOnce(remotePending.promise)
    const third = renderSidebar()
    await flush()
    third.view.unmount()
    remotePending.resolve([])
    await flush()

    const remoteReject = deferred<any[]>()
    mocks.findCachedTotpSecret.mockResolvedValueOnce(null)
    mocks.getTotpSecrets.mockReturnValueOnce(remoteReject.promise)
    const fourth = renderSidebar()
    await flush()
    fourth.view.unmount()
    remoteReject.reject(new Error('late fail'))
    await flush()
  })
})

describe('TotpDetailSidebar decryption and display', () => {
  it('unseals rows with workspace metadata and decrypts pendingMetadata first', async () => {
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w2',
      workspaceKeyId: 'wk1',
      epoch: 3,
    })
    const { view } = await renderWithRow({
      pendingMetadata: '{"pending":true}',
    })
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w2', { keyId: 'wk1', epoch: 3 })
    expect(mocks.workspaceObjectAadsForMeta).toHaveBeenCalledWith(
      { workspaceId: 'w2', workspaceKeyId: 'wk1', epoch: 3 },
      't1',
    )
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      {
        id: 't1',
        issuer: null,
        accountName: null,
        encryptedSecret: 'enc:secret',
        dek: 'row-dek',
        metadata: '{}',
        pendingMetadata: '{"pending":true}',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        isPublic: false,
        workspaceId: 'w1',
        workspaceIds: ['w1'],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
        secretKey: 'enc:secret',
      },
      ['issuer', 'accountName', 'secretKey', 'url'],
      'scope-key',
      'meta-data',
      'meta-dek',
    )
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    expect(screen.getByTestId('sync-dot')).toHaveTextContent('totp:t1')
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('acct@example.com')
    expect(mocks.metadataProps).toMatchObject({
      id: 't1',
      workspaceId: 'w1',
      workspaceIds: ['w1'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
    view.unmount()
  })

  it('handles unwrapped row DEKs and decryption failures', async () => {
    mocks.readWrappedDek.mockReturnValueOnce('wrapped-row-dek')
    const first = await renderWithRow()
    expect(mocks.unsealFields).toHaveBeenCalledWith(
      expect.objectContaining({ dek: 'wrapped-row-dek' }),
      expect.anything(),
      'scope-key',
      undefined,
      undefined,
    )
    first.view.unmount()

    mocks.unsealFields.mockRejectedValueOnce(new Error('decrypt failed'))
    const second = await renderWithRow()
    expect(screen.getByText('This authenticator key could not be read on this device.')).toBeInTheDocument()
    second.view.unmount()
  })

  it('ignores decryption and failure resolutions after unmount', async () => {
    const pendingSuccess = deferred<any>()
    mocks.unsealFields.mockReturnValueOnce(pendingSuccess.promise)
    const success = await renderWithRow()
    success.view.unmount()
    pendingSuccess.resolve({ issuer: 'Late', secretKey: 'BASE32' })
    await flush()

    const pendingFailure = deferred<any>()
    mocks.unsealFields.mockReturnValueOnce(pendingFailure.promise)
    const failure = await renderWithRow()
    failure.view.unmount()
    pendingFailure.reject(new Error('late'))
    await flush()
  })

  it('renders row fallbacks, encrypted text masking, and missing detail placeholders', async () => {
    mocks.unsealFields.mockResolvedValue({
      issuer: '',
      accountName: '',
      secretKey: '',
      url: '',
    })
    const { view } = await renderWithRow({
      issuer: 'enc:hidden',
      accountName: 'enc:hidden',
      encryptedSecret: 'enc:secret',
      workspaceId: null,
    })
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Authenticator')
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent(
      'Added date:2026-01-01T00:00:00.000Z',
    )
    expect(screen.getAllByText('—', { selector: 'dd' })).toHaveLength(2)
    expect(screen.getByText('6 digits · 30s · SHA1')).toBeInTheDocument()
    expect(screen.getByText('This authenticator key could not be read on this device.')).toBeInTheDocument()
    expect(mocks.overflowProps).toMatchObject({
      kind: 'totp',
      id: 't1',
      title: 'Authenticator',
      workspaceId: null,
      disabled: false,
    })
    view.unmount()
  })

  it('uses readable row issuer/account fallbacks and renders details and sensitive link', async () => {
    mocks.unsealFields.mockResolvedValue({
      issuer: '',
      accountName: '',
      secretKey: 'BASE32SECRET',
      url: 'https://details.example',
    })
    const { view } = await renderWithRow({
      issuer: 'Row issuer',
      accountName: 'Row account',
    })
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Row issuer')
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('Row account')
    expect(screen.getByText('Service')).toBeInTheDocument()
    expect(screen.getByText('Account')).toBeInTheDocument()
    expect(screen.getByText('Link')).toBeInTheDocument()
    expect(screen.getByText('https://details.example')).toBeInTheDocument()
    expect(screen.getByText('123 456')).toBeInTheDocument()
    expect(screen.getByText('17s')).toBeInTheDocument()
    expect(mocks.generateTotp).toHaveBeenCalledWith('BASE32SECRET', {
      step: 30,
      digits: 6,
      algorithm: 'SHA1',
      timestamp: expect.any(Number),
    })
    expect(mocks.secondsRemaining).toHaveBeenCalledWith(30, expect.any(Number))
    expect(mocks.intervalCallbacks).toHaveLength(1)
    const remainingCalls = mocks.secondsRemaining.mock.calls.length
    act(() => {
      mocks.intervalCallbacks[0]()
    })
    expect(mocks.secondsRemaining.mock.calls.length).toBeGreaterThan(remainingCalls)
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalled()
    view.unmount()
    expect(mocks.clearInterval).toHaveBeenCalledWith(99)
  })
})

describe('TotpDetailSidebar editing and save', () => {
  it('opens the edit form with decrypted values and supports cancel and back', async () => {
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Edit Smart Code')
    expect(screen.getByTestId('frame-subtitle')).toHaveTextContent('acct@example.com')
    expect(mocks.titleFieldProps).toMatchObject({
      value: 'Issuer',
      placeholder: 'Service name',
      label: 'Issuer',
      maxLength: 120,
    })
    expect(inputByLabel('Account name')).toHaveValue('acct@example.com')
    expect(inputByLabel('Secure key')).toHaveValue('BASE32SECRET')
    expect(inputByLabel('Link')).toHaveValue('https://example.com')
    expect(selectByLabel('Algorithm')).toHaveValue('SHA1')
    expect(inputByLabel('Digits')).toHaveValue(6)
    expect(inputByLabel('Period (s)')).toHaveValue(30)

    mocks.titleFieldProps.onChange('Changed issuer')
    fireEvent.change(inputByLabel('Account name'), { target: { value: 'new@example.com' } })
    fireEvent.change(inputByLabel('Secure key'), { target: { value: 'NEWSECRET' } })
    fireEvent.change(inputByLabel('Link'), { target: { value: 'https://new.example' } })
    fireEvent.change(selectByLabel('Algorithm'), { target: { value: 'SHA256' } })
    fireEvent.change(inputByLabel('Digits'), { target: { value: '8' } })
    fireEvent.change(inputByLabel('Period (s)'), { target: { value: '60' } })
    expect(screen.getByLabelText('Issuer')).toHaveValue('Changed issuer')
    expect(inputByLabel('Account name')).toHaveValue('new@example.com')
    expect(inputByLabel('Secure key')).toHaveValue('NEWSECRET')
    expect(inputByLabel('Link')).toHaveValue('https://new.example')
    expect(selectByLabel('Algorithm')).toHaveValue('SHA256')
    expect(inputByLabel('Digits')).toHaveValue(8)
    expect(inputByLabel('Period (s)')).toHaveValue(60)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    mocks.offsetWidth = 0

    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('frame-back'))
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Issuer')
    view.unmount()
  })

  it('derives edit defaults from metadata or hard-coded fallbacks when row and field values are missing', async () => {
    mocks.unsealFields.mockResolvedValue({
      issuer: '',
      accountName: '',
      secretKey: '',
      url: '',
    })
    mocks.parseMetadataObject.mockReturnValue({
      algorithm: 'SHA512',
      digits: '8',
      period: '45',
    })
    const first = await renderWithRow({
      algorithm: '',
      digits: 0,
      period: 0,
      pendingMetadata: '{"algorithm":"SHA512"}',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    expect(selectByLabel('Algorithm')).toHaveValue('SHA512')
    expect(inputByLabel('Digits')).toHaveValue(8)
    expect(inputByLabel('Period (s)')).toHaveValue(45)
    expect(screen.getByLabelText('Issuer')).toHaveValue('')
    expect(inputByLabel('Account name')).toHaveValue('')
    expect(inputByLabel('Secure key')).toHaveValue('')
    expect(inputByLabel('Link')).toHaveValue('')
    first.view.unmount()

    mocks.parseMetadataObject.mockReturnValue({ algorithm: '' })
    mocks.unsealFields.mockRejectedValueOnce(new Error('decrypt failed'))
    const second = await renderWithRow({
      algorithm: '',
      digits: 0,
      period: 0,
      metadata: '{}',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    expect(selectByLabel('Algorithm')).toHaveValue('SHA1')
    expect(inputByLabel('Digits')).toHaveValue(6)
    expect(inputByLabel('Period (s)')).toHaveValue(30)
    second.view.unmount()
  })

  it('validates required fields, digits, period, and algorithm before saving', async () => {
    mocks.unsealFields.mockResolvedValue({
      issuer: '',
      accountName: '',
      secretKey: '',
      url: '',
    })
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))

    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Issuer, account name, and secure key are required')).toBeInTheDocument()
    expect(mocks.buildPendingTotpUpdate).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Issuer'), { target: { value: 'Service' } })
    fireEvent.change(inputByLabel('Account name'), { target: { value: 'acct' } })
    fireEvent.change(inputByLabel('Secure key'), { target: { value: 'secret' } })

    fireEvent.change(inputByLabel('Digits'), { target: { value: '3' } })
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Digits must be between 4 and 10')).toBeInTheDocument()

    fireEvent.change(inputByLabel('Digits'), { target: { value: '11' } })
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Digits must be between 4 and 10')).toBeInTheDocument()

    fireEvent.change(inputByLabel('Digits'), { target: { value: '6' } })
    fireEvent.change(inputByLabel('Period (s)'), { target: { value: '9' } })
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Period must be between 10 and 180 seconds')).toBeInTheDocument()

    fireEvent.change(inputByLabel('Period (s)'), { target: { value: '181' } })
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Period must be between 10 and 180 seconds')).toBeInTheDocument()

    fireEvent.change(inputByLabel('Period (s)'), { target: { value: '30' } })
    fireEvent.change(selectByLabel('Algorithm'), { target: { value: 'MD5' } })
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Unsupported algorithm')).toBeInTheDocument()
    expect(mocks.buildPendingTotpUpdate).not.toHaveBeenCalled()
    view.unmount()
  })

  it('saves edited authenticators, normalizes secrets, writes metadata, and dispatches change events', async () => {
    const changed = vi.fn()
    window.addEventListener('kylrix:totp-changed', changed)
    const { view, row } = await renderWithRow()
    mocks.resolveScopeKey.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    fireEvent.change(screen.getByLabelText('Issuer'), { target: { value: '  Edited Service  ' } })
    fireEvent.change(inputByLabel('Account name'), { target: { value: ' edited@example.com ' } })
    fireEvent.change(inputByLabel('Secure key'), { target: { value: ' ab cd ef ' } })
    fireEvent.change(inputByLabel('Link'), { target: { value: 'https://edited.example' } })
    fireEvent.change(selectByLabel('Algorithm'), { target: { value: 'SHA256' } })
    fireEvent.change(inputByLabel('Digits'), { target: { value: '8' } })
    fireEvent.change(inputByLabel('Period (s)'), { target: { value: '60' } })
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()

    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('w1')
    expect(mocks.workspaceObjectAadsForKey).toHaveBeenCalledWith(
      { key: 'scope-key', scheme: 'managed' },
      't1',
      2,
    )
    expect(mocks.sealFields).toHaveBeenCalledWith(
      {
        issuer: '  Edited Service  ',
        accountName: ' edited@example.com ',
        secretKey: 'abcdef',
        url: 'https://edited.example',
      },
      ['issuer', 'accountName', 'secretKey', 'url'],
      'scope-key',
      undefined,
      'key-data',
      'key-dek',
    )
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{}', {
      issuer: 'enc:issuer',
      accountName: 'enc:account',
      url: 'enc:url',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
      dek: 'wrapped-dek',
      workspaceKey: 'meta-key',
    })
    expect(mocks.buildPendingTotpUpdate).toHaveBeenCalledWith(row, {
      accountName: 'enc:account',
      issuer: 'enc:issuer',
      url: 'enc:url',
      encryptedSecret: 'enc:secret',
      dek: 'wrapped-dek',
      pendingAccount: 'Edited Service',
      pendingMetadata: expect.any(String),
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    })
    expect(mocks.saveLocalTotpItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1', pendingKind: 'update' }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 't1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(changed).toHaveBeenCalledTimes(1)
    window.removeEventListener('kylrix:totp-changed', changed)
    view.unmount()
  })

  it('supports form submission and drops optional encrypted fields when seal output omits them', async () => {
    mocks.sealFields.mockResolvedValue({
      encryptedFields: {},
      wrappedDek: 'wrapped-empty',
    })
    const { view, row } = await renderWithRow({ workspaceId: null, encryptedSecret: 'old-enc' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    fireEvent.change(screen.getByLabelText('Issuer'), { target: { value: 'Service' } })
    fireEvent.change(inputByLabel('Account name'), { target: { value: 'acct' } })
    fireEvent.change(inputByLabel('Secure key'), { target: { value: 'secret' } })
    fireEvent.change(inputByLabel('Link'), { target: { value: '' } })
    fireEvent.submit(screen.getByLabelText('Issuer').closest('form')!)
    await flush()

    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    expect(mocks.buildPendingTotpUpdate).toHaveBeenCalledWith(row, {
      accountName: null,
      issuer: null,
      url: null,
      encryptedSecret: 'old-enc',
      dek: 'wrapped-empty',
      pendingAccount: 'Service',
      pendingMetadata: expect.any(String),
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    })
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{}', {
      issuer: null,
      accountName: null,
      url: null,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      dek: 'wrapped-empty',
      workspaceKey: 'meta-key',
    })
    view.unmount()
  })

  it('uses metadata workspace scope and handles save errors and concurrent saves', async () => {
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'meta-workspace',
      workspaceKeyId: 'wk',
      epoch: 2,
    })
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Edit authenticator' }))
    mocks.saveLocalTotpItem.mockRejectedValueOnce(new Error('save boom'))
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('save boom')).toBeInTheDocument()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Edit Smart Code')

    mocks.saveLocalTotpItem.mockRejectedValueOnce('plain failure')
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush()
    expect(screen.getByText('Could not save changes')).toBeInTheDocument()

    const pending = deferred<void>()
    mocks.saveLocalTotpItem.mockReturnValueOnce(pending.promise)
    mocks.buildPendingTotpUpdate.mockClear()
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush(2)
    fireEvent.click(screen.getByTestId('done-Save Changes'))
    await flush(2)
    expect(mocks.buildPendingTotpUpdate).toHaveBeenCalledTimes(1)
    pending.resolve()
    await flush()
    view.unmount()
  })
})

describe('TotpDetailSidebar copy, share, temp links, and delete', () => {
  it('hydrates the initial cached row from list caches and closes the not-found frame', async () => {
    mocks.listCacheSync.mockReturnValue([
      { items: [makeRow({ id: 'other', issuer: 'Other' })] },
      { items: [makeRow({ id: 't1', issuer: 'Cached title' })] },
    ])
    const local = deferred<any[]>()
    mocks.listLocalTotpItems.mockReturnValue(local.promise)
    const { view } = renderSidebar()
    expect(screen.getByTestId('frame-title')).toHaveTextContent('Cached title')
    expect(screen.queryByText('Decrypting authenticator…')).not.toBeInTheDocument()
    view.unmount()
    local.resolve([])
    await flush()

    mocks.listCacheSync.mockReturnValue([])
    mocks.listLocalTotpItems.mockResolvedValue([])
    mocks.getTotpSecrets.mockResolvedValue([])
    const missing = renderSidebar()
    await flush()
    fireEvent.click(screen.getByTestId('frame-close'))
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    missing.view.unmount()
  })

  it('copies the live code with clipboard success, timeout reset, and failure handling', async () => {
    const timeoutSpy = vi.spyOn(window, 'setTimeout').mockImplementation(((handler: () => void) => {
      mocks.setTimeoutCallbacks.push(handler)
      return 1 as any
    }) as any)
    const { view } = await renderWithRow()
    const copyButton = () => screen.getByLabelText('Copy code')
    fireEvent.click(copyButton())
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('123456')
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1500)
    expect(copyButton().querySelector('.lucide-check')).not.toBeNull()
    act(() => {
      mocks.setTimeoutCallbacks[0]()
    })
    expect(copyButton().querySelector('.lucide-copy')).not.toBeNull()

    mocks.writeText.mockRejectedValueOnce(new Error('clipboard denied'))
    fireEvent.click(copyButton())
    await flush()
    expect(mocks.writeText).toHaveBeenCalledTimes(2)
    expect(copyButton().querySelector('.lucide-copy')).not.toBeNull()
    view.unmount()
  })

  it('opens the public share panel with link creation and skips server calls for local creates', async () => {
    const changed = vi.fn()
    window.addEventListener('kylrix:totp-changed', changed)
    const { view, row } = await renderWithRow({
      localOnly: true,
      pendingKind: 'create',
      isPublic: false,
      pendingMetadata: '{"pending":true}',
    })
    mocks.resolveScopeKey.mockClear()
    mocks.mergeMetadataJson.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    expect(mocks.openShare).toHaveBeenCalledTimes(1)
    const config = mocks.openShare.mock.calls[0][0]
    expect(config).toMatchObject({
      resourceType: 'smart code',
      resourceId: 't1',
      title: 'Issuer',
      isPublic: false,
      accentColor: '#10B981',
    })
    expect(config.description).toContain('never touches the server')

    const link = await config.getShareUrl()
    expect(link).toBe('https://share.example/url')
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null, undefined)
    expect(mocks.buildTotpShareLink).toHaveBeenCalledWith(
      { id: 't1', dek: 'row-dek', metadata: '{"pending":true}' },
      'scope-key',
      null,
      null,
    )
    expect(mocks.sealedTotpFieldPatch).toHaveBeenCalledWith({
      encryptedSecret: 'share-enc',
      dek: 'share-dek',
    })
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, '{"share":true}', {
      dek: 'share-wrapped',
      isPublic: true,
      isGuest: true,
      isShared: true,
    })
    expect(mocks.setTotpSecretPublic).not.toHaveBeenCalled()
    expect(mocks.buildPendingTotpUpdate).toHaveBeenCalledWith(row, {
      encryptedSecret: 'share-enc',
      dek: 'share-wrapped',
      isPublic: true,
      isGuest: true,
      isShared: true,
      pendingMetadata: expect.any(String),
      shareChanged: true,
    })
    expect(mocks.saveLocalTotpItem).toHaveBeenCalled()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 't1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(changed).toHaveBeenCalled()
    window.removeEventListener('kylrix:totp-changed', changed)
    view.unmount()
  })

  it('handles prepared share fallbacks with workspace metadata and missing prepared fields', async () => {
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w2',
      workspaceKeyId: 'wk2',
      epoch: 5,
    })
    mocks.buildTotpShareLink.mockResolvedValueOnce({
      fields: undefined,
      wrappedDek: undefined,
      metadata: undefined,
      url: 'https://only-url.example',
    })
    const { view } = await renderWithRow({
      dek: null,
      workspaceId: null,
      pendingMetadata: '{"workspace":"meta"}',
    })
    mocks.resolveScopeKey.mockClear()
    mocks.mergeMetadataJson.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    const link = await config.enableShare()
    expect(link).toBe('https://only-url.example')
    expect(mocks.resolveScopeKey).toHaveBeenLastCalledWith('w2', { keyId: 'wk2', epoch: 5 })
    expect(mocks.workspaceObjectAadsForMeta).toHaveBeenCalledWith(
      { workspaceId: 'w2', workspaceKeyId: 'wk2', epoch: 5 },
      't1',
    )
    expect(mocks.buildTotpShareLink).toHaveBeenCalledWith(
      { id: 't1', dek: null, metadata: '{"workspace":"meta"}' },
      'scope-key',
      'meta-data',
      'meta-dek',
    )
    expect(mocks.sealedTotpFieldPatch).not.toHaveBeenCalled()
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, '{"workspace":"meta"}', {})
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(2, expect.any(String), {
      isPublic: true,
      isGuest: true,
      isShared: true,
    })
    expect(mocks.setTotpSecretPublic).toHaveBeenCalledWith({
      data: { id: 't1', isPublic: true },
    })
    view.unmount()
  })

  it('merges a prepared wrapped DEK when prepared metadata is absent', async () => {
    mocks.buildTotpShareLink.mockResolvedValueOnce({
      fields: undefined,
      wrappedDek: 'prepared-dek',
      metadata: undefined,
      url: 'https://prepared-dek.example',
    })
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await config.enableShare()
    expect(mocks.mergeMetadataJson).toHaveBeenNthCalledWith(1, '{}', {
      dek: 'prepared-dek',
    })
    view.unmount()
  })

  it('throws when share creation is blocked by an in-flight share update', async () => {
    const pending = deferred<any>()
    mocks.buildTotpShareLink.mockReturnValueOnce(pending.promise)
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const firstConfig = mocks.openShare.mock.calls[0][0]
    const firstPromise = firstConfig.enableShare()
    await flush(2)

    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const secondConfig = mocks.openShare.mock.calls[1][0]
    await expect(secondConfig.getShareUrl()).rejects.toThrow(
      'Unlock your vault to open the share link',
    )
    await expect(secondConfig.enableShare()).rejects.toThrow('Could not create a share link')

    pending.resolve({
      fields: { encryptedSecret: 'late-enc', dek: 'late-dek' },
      wrappedDek: 'late-wrapped',
      metadata: '{"late":true}',
      url: 'https://late.example',
    })
    await expect(firstPromise).resolves.toBe('https://late.example')
    await flush()
    view.unmount()
  })

  it('disables sharing through the managed DEK rotation path', async () => {
    const { view, row } = await renderWithRow({ localOnly: true, pendingKind: 'update' })
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await config.disableShare()

    expect(mocks.rotateTotpShareDek).toHaveBeenCalledWith(
      { id: 't1', dek: 'row-dek', metadata: '{}' },
      'scope-key',
    )
    expect(mocks.sealedTotpFieldPatch).toHaveBeenCalledWith({
      encryptedSecret: 'rot-enc',
      dek: 'rot-dek',
    })
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{"rotated":true}', {
      dek: 'rot-wrapped',
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    expect(mocks.setTotpSecretPublic).toHaveBeenCalledWith({
      data: { id: 't1', isPublic: false },
    })
    expect(mocks.buildPendingTotpUpdate).toHaveBeenCalledWith(row, {
      encryptedSecret: 'rot-enc',
      dek: 'rot-wrapped',
      isPublic: false,
      isGuest: false,
      isShared: false,
      pendingMetadata: expect.any(String),
      shareChanged: true,
    })
    view.unmount()
  })

  it('falls back to base metadata and wrapped DEK during managed share disable', async () => {
    mocks.rotateTotpShareDek.mockResolvedValueOnce({
      fields: { encryptedSecret: 'rot-only' },
      wrappedDek: null,
      metadata: null,
    })
    const { view } = await renderWithRow({ dek: null, localOnly: false })
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await config.disableShare()
    expect(mocks.rotateTotpShareDek).toHaveBeenCalledWith(
      { id: 't1', dek: null, metadata: '{}' },
      'scope-key',
    )
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{}', {
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    view.unmount()
  })

  it('disables sharing with workspace DEK rotation and propagates rotation errors', async () => {
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w4',
      workspaceKeyId: 'wk4',
      epoch: 2,
    })
    mocks.resolveScopeKey.mockResolvedValue({ key: 'wdek-key', scheme: 'wdek_v1' })
    mocks.rotateTotpShareDekWithKey.mockResolvedValueOnce({
      fields: { encryptedSecret: 'wdek-enc', dek: 'wdek-dek' },
      wrappedDek: 'wdek-wrapped',
    })
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await config.disableShare()
    expect(mocks.rotateTotpShareDekWithKey).toHaveBeenCalledWith(
      {
        issuer: 'Issuer',
        accountName: 'acct@example.com',
        secretKey: 'BASE32SECRET',
        url: 'https://example.com',
      },
      'wdek-key',
      'meta-data',
      'meta-dek',
    )
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{}', {
      dek: 'wdek-wrapped',
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    view.unmount()
  })

  it('handles workspace DEK disable without metadata AADs or a rotated wrapped DEK', async () => {
    mocks.resolveScopeKey.mockResolvedValue({ key: 'wdek-key', scheme: 'wdek_v1' })
    mocks.rotateTotpShareDekWithKey.mockResolvedValueOnce({
      fields: { encryptedSecret: 'wdek-only' },
      wrappedDek: null,
    })
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await config.disableShare()
    expect(mocks.rotateTotpShareDekWithKey).toHaveBeenCalledWith(
      {
        issuer: 'Issuer',
        accountName: 'acct@example.com',
        secretKey: 'BASE32SECRET',
        url: 'https://example.com',
      },
      'wdek-key',
      null,
      null,
    )
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{}', {
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    view.unmount()
  })

  it('throws when workspace share rotation returns null and exposes the error', async () => {
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'w4',
      workspaceKeyId: 'wk4',
      epoch: 2,
    })
    mocks.resolveScopeKey.mockResolvedValue({ key: 'wdek-key', scheme: 'wdek_v1' })
    mocks.rotateTotpShareDekWithKey.mockResolvedValueOnce(null)
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await expect(config.disableShare()).rejects.toThrow('Unlock your vault to manage sharing')
    await flush()
    expect(screen.getByText('Unlock your vault to manage sharing')).toBeInTheDocument()
    view.unmount()
  })

  it('wraps non-error share failures with a fallback message', async () => {
    mocks.setTotpSecretPublic.mockRejectedValueOnce('string failure')
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Share authenticator' }))
    const config = mocks.openShare.mock.calls[0][0]
    await expect(config.disableShare()).rejects.toThrow('Could not update sharing')
    await flush()
    expect(screen.getByText('Could not update sharing')).toBeInTheDocument()
    view.unmount()
  })

  it('creates and copies temporary links, resets the copied state, and handles errors', async () => {
    const timeoutSpy = vi.spyOn(window, 'setTimeout').mockImplementation(((handler: () => void) => {
      mocks.setTimeoutCallbacks.push(handler)
      return 1 as any
    }) as any)
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Temp link' }))
    await flush()
    expect(mocks.buildTotpTempShareUrl).toHaveBeenCalledWith({
      id: 't1',
      secretKey: 'BASE32SECRET',
      digits: 6,
      period: 30,
      algorithm: 'SHA1',
    })
    expect(mocks.writeText).toHaveBeenCalledWith('https://temp.example/url')
    expect(screen.getByText('Link copied')).toBeInTheDocument()
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1600)
    act(() => {
      mocks.setTimeoutCallbacks[0]()
    })
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument()

    mocks.buildTotpTempShareUrl.mockRejectedValueOnce(new Error('temp failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Temp link' }))
    await flush()
    expect(screen.getByText('temp failed')).toBeInTheDocument()

    mocks.buildTotpTempShareUrl.mockRejectedValueOnce('plain temp failure')
    fireEvent.click(screen.getByRole('button', { name: 'Temp link' }))
    await flush()
    expect(screen.getByText('Could not create temporary link')).toBeInTheDocument()
    view.unmount()
  })

  it('requires a decrypted secret for temporary links and ignores concurrent link creation', async () => {
    mocks.unsealFields.mockResolvedValueOnce({
      issuer: 'Issuer',
      accountName: 'acct',
      secretKey: '',
      url: '',
    })
    const first = await renderWithRow()
    fireEvent.click(screen.getByRole('button', { name: 'Temp link' }))
    await flush()
    expect(screen.getByText('Unlock your vault to create a temporary link')).toBeInTheDocument()
    expect(mocks.buildTotpTempShareUrl).not.toHaveBeenCalled()
    first.view.unmount()

    const pending = deferred<string>()
    mocks.buildTotpTempShareUrl.mockReturnValueOnce(pending.promise)
    mocks.buildTotpTempShareUrl.mockClear()
    const second = await renderWithRow()
    mocks.buildTotpTempShareUrl.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Temp link' }))
    await flush(2)
    fireEvent.click(screen.getByRole('button', { name: 'Temp link' }))
    await flush(2)
    expect(mocks.buildTotpTempShareUrl).toHaveBeenCalledTimes(1)
    pending.resolve('https://temp-pending.example')
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('https://temp-pending.example')
    second.view.unmount()
  })

  it('deletes unsynced local creates without queueing server deletes', async () => {
    const changed = vi.fn()
    window.addEventListener('kylrix:totp-changed', changed)
    const { view } = await renderWithRow({ localOnly: true, pendingKind: 'create' })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(mocks.deleteLocalTotpItem).toHaveBeenCalledWith('t1')
    expect(mocks.cancelPending).toHaveBeenCalledWith('totp', 't1')
    expect(mocks.buildPendingTotpDelete).not.toHaveBeenCalled()
    expect(mocks.saveLocalTotpItem).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    window.removeEventListener('kylrix:totp-changed', changed)
    view.unmount()
  })

  it('queues tombstones for synced and local-updated rows and guards concurrent deletes', async () => {
    const changed = vi.fn()
    window.addEventListener('kylrix:totp-changed', changed)
    const pending = deferred<void>()
    mocks.saveLocalTotpItem.mockReturnValueOnce(pending.promise)
    const { view, row } = await renderWithRow({ localOnly: true, pendingKind: 'update' })
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush(2)
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush(2)
    expect(mocks.buildPendingTotpDelete).toHaveBeenCalledTimes(1)
    expect(mocks.buildPendingTotpDelete).toHaveBeenCalledWith(row)
    expect(mocks.saveLocalTotpItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1', pendingKind: 'delete' }),
    )
    pending.resolve()
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 't1', 'delete')
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(mocks.apiClose).toHaveBeenCalledTimes(1)
    window.removeEventListener('kylrix:totp-changed', changed)
    view.unmount()
  })

  it('reports delete failures for Error and non-Error rejections without closing', async () => {
    mocks.saveLocalTotpItem.mockRejectedValueOnce(new Error('delete boom'))
    const { view } = await renderWithRow()
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(screen.getByText('delete boom')).toBeInTheDocument()
    expect(mocks.apiClose).not.toHaveBeenCalled()

    mocks.saveLocalTotpItem.mockRejectedValueOnce('plain delete failure')
    fireEvent.click(screen.getByTestId('overflow-button'))
    await flush()
    expect(screen.getByText('Could not delete authenticator')).toBeInTheDocument()
    expect(mocks.apiClose).not.toHaveBeenCalled()
    view.unmount()
  })

  it('renders public sharing state and shares a public panel', async () => {
    const { view } = await renderWithRow({ isPublic: true })
    const button = screen.getByRole('button', { name: 'Manage sharing' })
    expect(button).toHaveAttribute('data-active', 'true')
    fireEvent.click(button)
    expect(mocks.openShare.mock.calls[0][0]).toMatchObject({
      isPublic: true,
      title: 'Issuer',
    })
    view.unmount()
  })
})
