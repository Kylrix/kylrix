// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  api: { close: vi.fn() } as any,
  session: {
    mek: null as Uint8Array | null,
    ensureVaultReadyForUse: vi.fn(),
    requestSudo: vi.fn(),
    resolveScopeKey: vi.fn(),
  },
  findCachedVaultSecret: vi.fn(),
  listLocalVaultItems: vi.fn(),
  saveLocalVaultItem: vi.fn(),
  buildPendingVaultUpdate: vi.fn(),
  sealFields: vi.fn(),
  unsealVaultRow: vi.fn(),
  mergeMetadataJson: vi.fn(),
  readWrappedDek: vi.fn(),
  parseWorkspaceObjectKeyMeta: vi.fn(),
  workspaceKeyMetadataPatch: vi.fn(),
  workspaceObjectAadsForKey: vi.fn(),
  workspaceObjectAadsForMeta: vi.fn(),
  getVaultSecrets: vi.fn(),
  recordVaultPruneAudit: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
}))

vi.mock('./VaultSession', () => ({
  useVaultSession: () => mocks.session,
}))

vi.mock('../../lib/local-first/vault-cache', () => ({
  LOCAL_FIRST_TTL_MS: 60_000,
  findCachedVaultSecret: mocks.findCachedVaultSecret,
}))

vi.mock('../../lib/offline/vault-store', () => ({
  listLocalVaultItems: mocks.listLocalVaultItems,
  saveLocalVaultItem: mocks.saveLocalVaultItem,
  buildPendingVaultUpdate: mocks.buildPendingVaultUpdate,
}))

vi.mock('../../lib/vault-crypto', () => ({
  sealFields: mocks.sealFields,
  unsealVaultRow: mocks.unsealVaultRow,
  VAULT_ENCRYPTED_FIELDS: ['name', 'username', 'password', 'url', 'notes', 'customFields'],
}))

vi.mock('../../lib/vault-share', () => ({
  mergeMetadataJson: mocks.mergeMetadataJson,
  readWrappedDek: mocks.readWrappedDek,
}))

vi.mock('../../lib/workspace-keys', () => ({
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  workspaceKeyMetadataPatch: mocks.workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey: mocks.workspaceObjectAadsForKey,
  workspaceObjectAadsForMeta: mocks.workspaceObjectAadsForMeta,
}))

vi.mock('../../server/vault', () => ({
  getVaultSecrets: mocks.getVaultSecrets,
}))

vi.mock('../../server/access', () => ({
  recordVaultPruneAudit: mocks.recordVaultPruneAudit,
}))

vi.mock('../../lib/local-first/queue', () => ({
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { VaultEnvPruneSidebar } from './VaultEnvPruneSidebar'

const resolvedKey = {
  scheme: 'wdek_v1',
  workspaceId: 'ws-1',
  keyId: 'key-1',
  epoch: 2,
  key: new Uint8Array([1, 2, 3]),
}

const makeRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'v1',
  type: 'env',
  itemType: 'env',
  storageVersion: 2,
  workspaceId: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  name: 'App env',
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
  dek: 'dek-row',
  metadata: null,
  ...overrides,
})

const makeFields = (overrides: Record<string, string | null> = {}) => ({
  name: 'Env',
  username: null,
  password: null,
  url: null,
  notes: null,
  customFields: '[{"id":"keep-id","label":"KEEP","value":"1"},{"label":"DROP","value":"2"}]',
  cardNumber: null,
  cardholderName: null,
  cardExpiry: null,
  cardCVV: null,
  cardPIN: null,
  ...overrides,
})

const flush = async (ticks = 10) => {
  await act(async () => {
    for (let i = 0; i < ticks; i += 1) await Promise.resolve()
  })
}

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderSidebar = (props: { id?: string; title?: string } = {}) =>
  render(
    <VaultEnvPruneSidebar
      api={mocks.api}
      id={props.id ?? 'v1'}
      title={props.title}
    />,
  )

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mek = new Uint8Array([9])
  mocks.session.ensureVaultReadyForUse.mockResolvedValue(true)
  mocks.session.resolveScopeKey.mockResolvedValue(resolvedKey)
  mocks.listLocalVaultItems.mockResolvedValue([])
  mocks.findCachedVaultSecret.mockResolvedValue(null)
  mocks.getVaultSecrets.mockResolvedValue([])
  mocks.unsealVaultRow.mockResolvedValue(makeFields())
  mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
  mocks.readWrappedDek.mockReturnValue(null)
  mocks.workspaceKeyMetadataPatch.mockReturnValue({ keyScheme: 'wdek_v1' })
  mocks.workspaceObjectAadsForMeta.mockReturnValue(undefined)
  mocks.workspaceObjectAadsForKey.mockReturnValue(undefined)
  mocks.sealFields.mockImplementation(async (input: Record<string, string | null>) => ({
    encryptedFields: Object.fromEntries(
      Object.entries(input).map(([key, value]) => [key, value ? `enc:${value}` : null]),
    ),
    wrappedDek: 'wrapped-dek',
  }))
  mocks.mergeMetadataJson.mockImplementation((raw: string | null, patch: Record<string, unknown>) =>
    JSON.stringify({ ...(raw ? JSON.parse(raw) : {}), ...patch }),
  )
  mocks.buildPendingVaultUpdate.mockImplementation((row: Record<string, unknown>, patch: Record<string, unknown>) => ({
    ...row,
    ...patch,
    pendingKind: 'update',
  }))
  mocks.saveLocalVaultItem.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.recordVaultPruneAudit.mockResolvedValue({ ok: true })
})

describe('VaultEnvPruneSidebar unlock and loading', () => {
  it('requests sudo when vault is locked, handles ensure failures, and cancels on close', async () => {
    mocks.session.mek = null
    mocks.session.ensureVaultReadyForUse.mockResolvedValue(false)
    mocks.listLocalVaultItems.mockResolvedValue([makeRow({ pendingKind: 'delete' })])
    const view = renderSidebar({ title: 'Ignored' })
    await flush()
    expect(screen.getByText('Decrypting on this device')).toBeInTheDocument()
    expect(screen.getByText('Decrypting item…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(mocks.session.requestSudo).toHaveBeenCalledWith({
      reason: 'Unlock your vault to prune variables on this device',
      onCancel: expect.any(Function),
    })
    mocks.session.requestSudo.mock.calls[0][0].onCancel()
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    view.unmount()

    mocks.session.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('nope'))
    const second = renderSidebar()
    await flush()
    expect(mocks.session.requestSudo).toHaveBeenCalledTimes(2)
    second.unmount()

    mocks.session.ensureVaultReadyForUse.mockResolvedValue(true)
    const third = renderSidebar()
    await flush()
    expect(mocks.session.requestSudo).toHaveBeenCalledTimes(2)
    third.unmount()
  })

  it('ignores unlock resolution after unmount', async () => {
    mocks.session.mek = null
    const pending = createDeferred<boolean>()
    mocks.session.ensureVaultReadyForUse.mockReturnValueOnce(pending.promise)
    const view = renderSidebar()
    view.unmount()
    await act(async () => {
      pending.resolve(false)
      await Promise.resolve()
    })
    expect(mocks.session.requestSudo).not.toHaveBeenCalled()
  })

  it('shows not found for local tombstones and handles local list errors', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ pendingKind: 'delete' })])
    const tombstone = renderSidebar()
    await flush()
    expect(screen.getByText('This item could not be found.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    tombstone.unmount()

    mocks.listLocalVaultItems.mockRejectedValueOnce(new Error('db down'))
    mocks.getVaultSecrets.mockResolvedValueOnce([])
    const errored = renderSidebar()
    await flush()
    expect(screen.getByText('This item could not be found.')).toBeInTheDocument()
    errored.unmount()
  })

  it('uses local-only rows and skips remote reads, including decrypted local rows', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ localOnly: true })])
    const view = renderSidebar()
    await flush()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect(mocks.findCachedVaultSecret).not.toHaveBeenCalled()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    view.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow()])
    mocks.getVaultSecrets.mockResolvedValueOnce([makeRow({ name: 'Remote' })])
    const nonLocal = renderSidebar()
    await flush()
    expect(mocks.findCachedVaultSecret).not.toHaveBeenCalled()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    nonLocal.unmount()
  })

  it('handles cached rows that are fresh, stale, invalid, or fall back to remote', async () => {
    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: makeRow({ name: 'Cached' }),
      savedAt: new Date().toISOString(),
    })
    const fresh = renderSidebar()
    await flush()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect(mocks.getVaultSecrets).not.toHaveBeenCalled()
    fresh.unmount()

    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: makeRow({ name: 'Stale' }),
      savedAt: '2020-01-01T00:00:00Z',
    })
    mocks.getVaultSecrets.mockResolvedValueOnce([makeRow({ id: 'other' })])
    const staleMissingRemote = renderSidebar()
    await flush()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)
    staleMissingRemote.unmount()

    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: null,
      savedAt: 'not-a-date',
    })
    mocks.getVaultSecrets.mockRejectedValueOnce(new Error('offline'))
    const invalid = renderSidebar()
    await flush()
    expect(screen.getByText('This item could not be found.')).toBeInTheDocument()
    invalid.unmount()

    mocks.findCachedVaultSecret.mockResolvedValueOnce({
      row: makeRow({ name: 'Stale' }),
      savedAt: '2020-01-01T00:00:00Z',
    })
    mocks.getVaultSecrets.mockResolvedValueOnce([makeRow({ name: 'Remote' })])
    const stale = renderSidebar()
    await flush()
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    stale.unmount()
  })

  it('ignores loading work after unmount at every async boundary', async () => {
    const localPending = createDeferred<unknown[]>()
    mocks.listLocalVaultItems.mockReturnValueOnce(localPending.promise)
    const first = renderSidebar()
    first.unmount()
    await act(async () => {
      localPending.reject(new Error('cancel'))
      await Promise.resolve()
    })

    const cachePending = createDeferred<unknown>()
    mocks.findCachedVaultSecret.mockReturnValueOnce(cachePending.promise)
    const second = renderSidebar()
    await flush(4)
    second.unmount()
    await act(async () => {
      cachePending.resolve(null)
      await Promise.resolve()
    })

    const remotePending = createDeferred<unknown[]>()
    mocks.getVaultSecrets.mockReturnValueOnce(remotePending.promise)
    const third = renderSidebar()
    await flush(4)
    third.unmount()
    await act(async () => {
      remotePending.resolve([])
      await Promise.resolve()
    })

    const remoteError = createDeferred<unknown[]>()
    mocks.getVaultSecrets.mockReturnValueOnce(remoteError.promise)
    const fourth = renderSidebar()
    await flush(4)
    fourth.unmount()
    await act(async () => {
      remoteError.reject(new Error('cancel error'))
      await Promise.resolve()
    })
  })
})

describe('VaultEnvPruneSidebar decryption', () => {
  it('decrypts with workspace metadata and uses wrapped dek fallback chain', async () => {
    mocks.session.mek = new Uint8Array([9])
    mocks.listLocalVaultItems.mockResolvedValueOnce([
      makeRow({ pendingMetadata: '{"pending":true}', metadata: '{"base":true}' }),
    ])
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'ws-1',
      workspaceKeyId: 'key-1',
      epoch: 2,
      version: 2,
    })
    mocks.workspaceObjectAadsForMeta.mockReturnValue({ dataAad: 'meta-data', dekAad: 'meta-dek' })
    mocks.readWrappedDek.mockReturnValueOnce('wrapped-read')
    const view = renderSidebar()
    await flush()
    expect(mocks.parseWorkspaceObjectKeyMeta).toHaveBeenCalledWith('{"pending":true}')
    expect(mocks.session.resolveScopeKey).toHaveBeenCalledWith('ws-1', { keyId: 'key-1', epoch: 2 })
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ dek: 'wrapped-read' }),
      resolvedKey.key,
      'meta-data',
      'meta-dek',
    )
    view.unmount()
  })

  it('falls back to row.dek and null dek without metadata', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ dek: 'row-dek' })])
    const first = renderSidebar()
    await flush()
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ dek: 'row-dek' }),
      resolvedKey.key,
      undefined,
      undefined,
    )
    first.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ dek: null })])
    const second = renderSidebar()
    await flush()
    expect(mocks.unsealVaultRow).toHaveBeenCalledWith(
      expect.objectContaining({ dek: null }),
      resolvedKey.key,
      undefined,
      undefined,
    )
    second.unmount()
  })

  it('shows decrypting while incomplete and decrypt failure on errors', async () => {
    mocks.getVaultSecrets.mockResolvedValue([makeRow()])
    const unsealPending = createDeferred<Record<string, string | null>>()
    mocks.unsealVaultRow.mockReturnValueOnce(unsealPending.promise)
    const pendingView = renderSidebar()
    await flush()
    expect(screen.getByText('Decrypting item…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledWith()
    await act(async () => {
      unsealPending.resolve(makeFields())
      await Promise.resolve()
    })
    await flush()
    expect(screen.queryByText('Decrypting item…')).not.toBeInTheDocument()
    pendingView.unmount()

    mocks.unsealVaultRow.mockRejectedValueOnce(new Error('bad key'))
    const failed = renderSidebar()
    await flush()
    expect(screen.getByText('Could not decrypt this item on this device. Try opening it again.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledWith()
    failed.unmount()

    mocks.session.resolveScopeKey.mockRejectedValueOnce(new Error('scope fail'))
    const scopeFailed = renderSidebar()
    await flush()
    expect(screen.getByText('Could not decrypt this item on this device. Try opening it again.')).toBeInTheDocument()
    scopeFailed.unmount()

    const resolveCancel = createDeferred<Record<string, string | null>>()
    mocks.unsealVaultRow.mockReturnValueOnce(resolveCancel.promise)
    const cancelled = renderSidebar()
    await flush(3)
    cancelled.unmount()
    await act(async () => {
      resolveCancel.resolve(makeFields())
      await Promise.resolve()
    })

    const rejectCancel = createDeferred<Record<string, string | null>>()
    mocks.unsealVaultRow.mockReturnValueOnce(rejectCancel.promise)
    const cancelledReject = renderSidebar()
    await flush(3)
    cancelledReject.unmount()
    await act(async () => {
      rejectCancel.reject(new Error('late fail'))
      await Promise.resolve()
    })
  })
})

describe('VaultEnvPruneSidebar prune flow', () => {
  it('renders title fallbacks, empty pairs, invalid mould, everything-kept, and close/cancel', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([
      makeRow({ name: 'Row name', itemType: '', type: 'login' }),
    ])
    mocks.unsealVaultRow.mockResolvedValueOnce(
      makeFields({ name: '', customFields: null, notes: null, password: null }),
    )
    const empty = renderSidebar({ title: 'Sidebar title' })
    await flush()
    expect(screen.getByText('Sidebar title')).toBeInTheDocument()
    expect(screen.getByText('No environment variables were found in this secret.')).toBeInTheDocument()
    const textarea = screen.getByRole('textbox')
    fireEvent.change(textarea, { target: { value: '!!!' } })
    expect(screen.getByText('No valid variable names found in your mould yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Prune variables' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    empty.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ name: 'Row name' })])
    mocks.unsealVaultRow.mockResolvedValueOnce(
      makeFields({ name: '', customFields: '[{"label":"KEEP","value":"1"}]' }),
    )
    const allKept = renderSidebar()
    await flush()
    const titleEl = screen.getByText('Row name', { selector: 'div' })
    expect(titleEl).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'KEEP\nMISSING' } })
    expect(screen.getByText('Remove 0')).toBeInTheDocument()
    expect(screen.getByText('None')).toBeInTheDocument()
    expect(screen.getByText('Nothing to prune — every variable is already in your mould.')).toBeInTheDocument()
    allKept.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ name: '' })])
    mocks.unsealVaultRow.mockResolvedValueOnce(makeFields({ name: '', customFields: null, password: 'pw' }))
    const fallbackTitle = renderSidebar()
    await flush()
    expect(screen.getByText('Env variables')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'UNRELATED' } })
    expect(screen.getByText('Keep 0')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(10)
    expect(mocks.sealFields).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: '' }),
      expect.any(Array),
      expect.anything(),
      undefined,
      undefined,
      undefined,
    )
    fallbackTitle.unmount()
  })

  it('prunes custom fields, shows busy state, updates local queue, dispatches event, and audits', async () => {
    const events: string[] = []
    const listener = () => events.push('changed')
    window.addEventListener('kylrix:vault-changed', listener)
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({
      workspaceId: 'ws-meta',
      workspaceKeyId: 'key-meta',
      epoch: 3,
      version: 2,
    })
    mocks.listLocalVaultItems.mockResolvedValueOnce([
      makeRow({ name: 'Row name', itemType: '', type: 'login', metadata: '{"old":1}', workspaceId: 'ws-row' }),
    ])
    mocks.unsealVaultRow.mockResolvedValueOnce(
      makeFields({
        name: '',
        username: 'user',
        password: 'secret',
        url: 'https://x',
        notes: 'COMMENT\nKEEP=1\nDROP=2',
        customFields: '[{"id":"keep-id","label":"KEEP","value":"1"},{"label":"DROP","value":"2"}]',
        cardNumber: '4242',
        cardholderName: 'Holder',
        cardExpiry: '12/30',
        cardCVV: '123',
        cardPIN: '0000',
      }),
    )
    mocks.workspaceObjectAadsForKey.mockReturnValue({ dataAad: 'key-data', dekAad: 'key-dek' })
    mocks.readWrappedDek.mockReturnValueOnce(null)
    const pendingSave = createDeferred<void>()
    mocks.enqueuePending.mockReturnValueOnce(pendingSave.promise)

    const view = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'KEEP=' } })
    expect(screen.getByText('Keep 1')).toBeInTheDocument()
    expect(screen.getByText('Remove 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(4)
    expect(screen.getByRole('button', { name: 'Pruning…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await act(async () => {
      pendingSave.resolve()
      await Promise.resolve()
    })
    await flush(12)

    expect(mocks.sealFields).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Row name',
        username: 'user',
        password: 'secret',
        url: 'https://x',
        notes: 'COMMENT\nKEEP=1',
        customFields: '[{"id":"keep-id","label":"KEEP","value":"1"}]',
        cardNumber: '4242',
        cardholderName: 'Holder',
        cardExpiry: '12/30',
        cardCVV: '123',
        cardPIN: '0000',
      }),
      expect.any(Array),
      resolvedKey.key,
      undefined,
      'key-data',
      'key-dek',
    )
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{"old":1}', {
      itemType: 'login',
      isEnv: true,
      dek: 'wrapped-dek',
      keyScheme: 'wdek_v1',
    })
    expect(mocks.saveLocalVaultItem).toHaveBeenCalledWith(
      expect.objectContaining({ pendingMetadata: expect.stringContaining('"isEnv":true') }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Pruned 1 variable. 1 kept.')).toBeInTheDocument()
    expect(events).toEqual(['changed'])
    expect(mocks.recordVaultPruneAudit).toHaveBeenCalledWith({
      data: {
        id: 'v1',
        name: 'Row name',
        keptCount: 1,
        removedCount: 1,
        removed: ['DROP'],
        dryRun: false,
      },
    })
    window.removeEventListener('kylrix:vault-changed', listener)
    view.unmount()
  })

  it('prunes notes-backed secrets, password fallback, and all-removed custom json', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([
      makeRow({ name: 'Row', metadata: null }),
    ])
    mocks.unsealVaultRow.mockResolvedValueOnce(
      makeFields({
        name: 'Notes env',
        customFields: null,
        notes: 'KEEP=1\nDROP=2\nDROP2=3',
        password: 'pw',
      }),
    )
    const notesView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'KEEP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(12)
    expect(mocks.sealFields).toHaveBeenCalledWith(
      expect.objectContaining({
        notes: 'KEEP=1',
        password: 'pw',
        customFields: '[{"id":"cf-0","label":"KEEP","value":"1"}]',
      }),
      expect.any(Array),
      expect.anything(),
      undefined,
      undefined,
      undefined,
    )
    expect(screen.getByText('Pruned 2 variables. 1 kept.')).toBeInTheDocument()
    notesView.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ name: 'Row' })])
    mocks.unsealVaultRow.mockResolvedValueOnce(
      makeFields({ name: 'Password env', customFields: null, notes: null, password: 'pw' }),
    )
    const passwordView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'OTHER' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(12)
    expect(mocks.sealFields).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Password env',
        password: '',
        notes: '',
        customFields: '',
      }),
      expect.any(Array),
      expect.anything(),
      undefined,
      undefined,
      undefined,
    )
    expect(screen.getByText('Pruned 1 variable. 0 kept.')).toBeInTheDocument()
    passwordView.unmount()
  })

  it('clears previous notices and errors when editing the mould', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow()])
    mocks.unsealVaultRow.mockResolvedValueOnce(makeFields())
    mocks.session.resolveScopeKey
      .mockResolvedValueOnce(resolvedKey)
      .mockRejectedValueOnce(new Error('cannot resolve'))
    const view = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'KEEP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(6)
    expect(screen.getByText('cannot resolve')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'KEEP\nDROP' } })
    expect(screen.queryByText('cannot resolve')).not.toBeInTheDocument()
    view.unmount()
  })

  it('handles prune failures, audit rejections, metadata and field fallbacks', async () => {
    mocks.listLocalVaultItems.mockResolvedValueOnce([
      makeRow({ pendingMetadata: '{"p":1}', metadata: '{"m":1}', itemType: '', type: '' }),
    ])
    mocks.unsealVaultRow.mockResolvedValueOnce(makeFields({ name: 'App' }))
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue({ workspaceId: null, workspaceKeyId: 'k', epoch: 1, version: 1 })
    mocks.session.resolveScopeKey.mockResolvedValue({ ...resolvedKey, workspaceId: null })
    mocks.saveLocalVaultItem.mockRejectedValueOnce(new Error('save blew up'))
    const errorView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'KEEP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(8)
    expect(screen.getByText('save blew up')).toBeInTheDocument()
    expect(mocks.mergeMetadataJson).toHaveBeenCalledWith('{"p":1}', {
      itemType: 'env',
      isEnv: true,
      dek: 'wrapped-dek',
      keyScheme: 'wdek_v1',
    })
    expect(mocks.session.resolveScopeKey).toHaveBeenCalledWith(null)
    errorView.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([
      makeRow({ pendingMetadata: null, metadata: null, workspaceId: 'ws-row', itemType: 'env' }),
    ])
    mocks.unsealVaultRow.mockResolvedValueOnce(
      makeFields({ name: null, customFields: '[{"label":"KEEP","value":"1"}]' }),
    )
    mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
    mocks.session.resolveScopeKey.mockResolvedValue({ ...resolvedKey, workspaceId: 'ws-row' })
    mocks.sealFields.mockResolvedValueOnce({
      encryptedFields: { name: null },
      wrappedDek: 'wrapped-dek',
    })
    mocks.recordVaultPruneAudit.mockRejectedValueOnce(new Error('audit down'))
    const fallbackView = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'UNRELATED' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(12)
    expect(mocks.session.resolveScopeKey).toHaveBeenCalledWith('ws-row')
    expect(mocks.sealFields).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'App env' }),
      expect.any(Array),
      expect.anything(),
      undefined,
      undefined,
      undefined,
    )
    expect(screen.getByText('Pruned 1 variable. 0 kept.')).toBeInTheDocument()
    fallbackView.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ name: 'Row' })])
    mocks.unsealVaultRow.mockResolvedValueOnce(makeFields({ name: null, customFields: null, password: null }))
    mocks.saveLocalVaultItem.mockRejectedValueOnce('string failure')
    const stringError = renderSidebar()
    await flush()
    expect(screen.getByText('No environment variables were found in this secret.')).toBeInTheDocument()
    // No variables means no prune button can trigger; use a custom Fields row for the non-Error path instead.
    stringError.unmount()

    mocks.listLocalVaultItems.mockResolvedValueOnce([makeRow({ name: 'Row' })])
    mocks.unsealVaultRow.mockResolvedValueOnce(makeFields({ name: '', customFields: '[{"label":"KEEP","value":"1"}]' }))
    mocks.saveLocalVaultItem.mockRejectedValueOnce('string failure')
    const nonError = renderSidebar()
    await flush()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'OTHER' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prune variables' }))
    await flush(10)
    expect(screen.getByText('Could not prune variables')).toBeInTheDocument()
    nonError.unmount()
  })
})
