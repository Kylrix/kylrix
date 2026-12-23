// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  api: { close: vi.fn() },
  ulid: vi.fn(() => 'item-1'),
  sealFields: vi.fn(),
  TOTP_FIELDS: ['issuer', 'accountName', 'secretKey', 'url'],
  workspaceKeyMetadataPatch: vi.fn(),
  workspaceObjectAadsForKey: vi.fn(),
  buildLocalTotpItem: vi.fn(),
  saveLocalTotpItem: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  activeWorkspace: null as null | { id: string; isPersonal?: boolean; role?: string },
  workspaceScopeId: vi.fn(),
  mek: null as null | Uint8Array,
  ensureVaultReadyForUse: vi.fn(),
  requireVaultUnlocked: vi.fn(),
  resolveScopeKey: vi.fn(),
  onSaved: vi.fn(),
  unlockMessages: [] as string[],
  skipUnlockRun: false,
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../../lib/vault-crypto', () => ({
  sealFields: mocks.sealFields,
  TOTP_FIELDS: mocks.TOTP_FIELDS,
}))

vi.mock('../../lib/workspace-keys', () => ({
  workspaceKeyMetadataPatch: mocks.workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey: mocks.workspaceObjectAadsForKey,
}))

vi.mock('../../lib/offline/totp-store', () => ({
  buildLocalTotpItem: mocks.buildLocalTotpItem,
  saveLocalTotpItem: mocks.saveLocalTotpItem,
}))

vi.mock('../../lib/local-first/queue', () => ({
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({ active: mocks.activeWorkspace }),
  workspaceScopeId: mocks.workspaceScopeId,
}))

vi.mock('./VaultSession', () => ({
  useVaultSession: () => ({
    mek: mocks.mek,
    ensureVaultReadyForUse: mocks.ensureVaultReadyForUse,
    requireVaultUnlocked: mocks.requireVaultUnlocked,
    resolveScopeKey: mocks.resolveScopeKey,
  }),
}))

import { TotpComposer } from './TotpComposer'

const resolvedKey = {
  scheme: 'wdek_v1',
  workspaceId: null,
  keyId: 'key-1',
  epoch: 1,
  key: new Uint8Array([1, 2, 3]),
}

const flush = async (ticks = 6) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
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

const renderComposer = (props: { onSaved?: (() => void) | undefined } = {}) => {
  const onClose = vi.fn()
  const outer = render(
    <TotpComposer
      open
      onClose={onClose}
      onSaved={'onSaved' in props ? props.onSaved : mocks.onSaved}
    />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(mocks.api)}</>)
  return {
    outer,
    content,
    panel,
    onClose,
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

const numberInputs = () =>
  Array.from(
    document.querySelectorAll<HTMLInputElement>('input[type="number"]'),
  ) as HTMLInputElement[]

const digitsInput = () => numberInputs()[0]!
const periodInput = () => numberInputs()[1]!
const algorithmSelect = () =>
  document.querySelector<HTMLSelectElement>('select') as HTMLSelectElement

const fillBasics = (account = 'GitHub Account', secret = ' JBSW Y3DP ') => {
  fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
    target: { value: account },
  })
  fireEvent.change(screen.getByPlaceholderText('Paste the setup key'), {
    target: { value: secret },
  })
}

const submitForm = () => {
  fireEvent.submit(document.querySelector('form')!)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.ulid.mockReset()
  mocks.ulid.mockReturnValue('item-1')
  mocks.sealFields.mockReset()
  mocks.sealFields.mockResolvedValue({
    encryptedFields: {
      issuer: 'enc-issuer',
      accountName: 'enc-account',
      secretKey: 'enc-secret',
      url: 'enc-url',
    },
    wrappedDek: 'wrapped-dek',
  })
  mocks.workspaceKeyMetadataPatch.mockReset()
  mocks.workspaceKeyMetadataPatch.mockReturnValue({
    keyScheme: 'wdek_v1',
    keyId: 'key-1',
    keyEpoch: 1,
    keyAadVersion: 2,
  })
  mocks.workspaceObjectAadsForKey.mockReset()
  mocks.workspaceObjectAadsForKey.mockReturnValue(undefined)
  mocks.buildLocalTotpItem.mockReset()
  mocks.buildLocalTotpItem.mockImplementation((input: Record<string, unknown>) => ({
    ...input,
    localOnly: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }))
  mocks.saveLocalTotpItem.mockReset()
  mocks.saveLocalTotpItem.mockResolvedValue(undefined)
  mocks.enqueuePending.mockReset()
  mocks.enqueuePending.mockResolvedValue(undefined)
  mocks.nudgeSync.mockReset()
  mocks.activeWorkspace = null
  mocks.workspaceScopeId.mockReset()
  mocks.workspaceScopeId.mockImplementation(
    (workspace: { id?: string } | null) => workspace?.id ?? null,
  )
  mocks.mek = new Uint8Array([9])
  mocks.ensureVaultReadyForUse.mockReset()
  mocks.ensureVaultReadyForUse.mockResolvedValue(null)
  mocks.requireVaultUnlocked.mockReset()
  mocks.requireVaultUnlocked.mockImplementation(
    (reason: string, run: (bytes: Uint8Array) => unknown, onCancel?: () => void) => {
      mocks.unlockMessages.push(reason)
      if (!mocks.skipUnlockRun) void run(new Uint8Array([1]))
      else onCancel?.()
    },
  )
  mocks.unlockMessages = []
  mocks.skipUnlockRun = false
  mocks.resolveScopeKey.mockReset()
  mocks.resolveScopeKey.mockResolvedValue(resolvedKey)
  mocks.onSaved.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TotpComposer', () => {
  it('configures the panel, validates required fields, clears state, and toggles advanced settings', async () => {
    mocks.mek = null
    mocks.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('vault unavailable'))
    const view = renderComposer()
    expect(view.panel).toMatchObject({
      key: 'totp-composer',
      width: 560,
      presentation: 'bottom',
      mobileHeight: 92,
      onClose: view.onClose,
    })
    await flush()
    expect(mocks.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)

    expect(screen.queryByPlaceholderText('e.g. GitHub, Google')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Smart Code' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled()

    submitForm()
    expect(screen.getByText('Add the service name')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'GitHub Account' },
    })
    const serviceInput = screen.getByPlaceholderText('e.g. GitHub, Google')
    expect(serviceInput).toHaveValue('GitHub Account')
    fireEvent.change(serviceInput, { target: { value: 'Manual Service' } })
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: '' },
    })
    expect(serviceInput).toHaveValue('Manual Service')
    submitForm()
    expect(screen.getByText('Add the account name')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'acct@example.com' },
    })
    submitForm()
    expect(screen.getByText('Paste the setup key')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: 'https://example.com' },
    })
    const advancedButton = screen.getByRole('button', { name: /Advanced settings/ })
    expect(screen.getByText('Show')).toBeInTheDocument()
    fireEvent.click(advancedButton)
    expect(screen.getByText('Hide')).toBeInTheDocument()
    expect(screen.getByText('Algorithm')).toBeInTheDocument()
    expect(digitsInput()).toHaveValue(6)
    expect(periodInput()).toHaveValue(30)
    fireEvent.click(advancedButton)
    expect(screen.getByText('Show')).toBeInTheDocument()
    expect(screen.queryByText('Algorithm')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByPlaceholderText('you@example.com')).toHaveValue('')
    expect(screen.getByPlaceholderText('Paste the setup key')).toHaveValue('')
    expect(screen.getByPlaceholderText('https://example.com')).toHaveValue('')
    expect(screen.queryByPlaceholderText('e.g. GitHub, Google')).not.toBeInTheDocument()
    expect(screen.queryByText('Add the service name')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('validates digits, period, and algorithm ranges', async () => {
    renderComposer()
    expect(mocks.ensureVaultReadyForUse).not.toHaveBeenCalled()
    fillBasics()
    fireEvent.click(screen.getByRole('button', { name: /Advanced settings/ }))

    fireEvent.change(digitsInput(), { target: { value: '3' } })
    submitForm()
    expect(screen.getByText('Digits must be between 4 and 10')).toBeInTheDocument()

    fireEvent.change(digitsInput(), { target: { value: '11' } })
    submitForm()
    expect(screen.getByText('Digits must be between 4 and 10')).toBeInTheDocument()

    fireEvent.change(digitsInput(), { target: { value: '1e309' } })
    submitForm()
    expect(screen.getByText('Digits must be between 4 and 10')).toBeInTheDocument()

    fireEvent.change(digitsInput(), { target: { value: '6' } })
    fireEvent.change(periodInput(), { target: { value: '1e309' } })
    submitForm()
    expect(screen.getByText('Period must be between 10 and 180 seconds')).toBeInTheDocument()

    fireEvent.change(periodInput(), { target: { value: '5' } })
    submitForm()
    expect(screen.getByText('Period must be between 10 and 180 seconds')).toBeInTheDocument()

    fireEvent.change(periodInput(), { target: { value: '181' } })
    submitForm()
    expect(screen.getByText('Period must be between 10 and 180 seconds')).toBeInTheDocument()

    fireEvent.change(periodInput(), { target: { value: '30' } })
    fireEvent.change(algorithmSelect(), { target: { value: 'MD5' } })
    submitForm()
    expect(screen.getByText('Unsupported algorithm')).toBeInTheDocument()

    expect(mocks.requireVaultUnlocked).not.toHaveBeenCalled()
    expect(mocks.api.close).not.toHaveBeenCalled()
  })

  it('saves an authenticator with workspace aads, guard rails, and success side effects', async () => {
    mocks.activeWorkspace = { id: 'ws-1', isPersonal: false, role: 'member' }
    mocks.workspaceObjectAadsForKey.mockReturnValue({ dataAad: 'data-aad', dekAad: 'dek-aad' })
    const pendingSeal = createDeferred<{
      encryptedFields: Record<string, string>
      wrappedDek: string
    }>()
    mocks.sealFields.mockReturnValueOnce(pendingSeal.promise)
    const eventListener = vi.fn()
    window.addEventListener('kylrix:totp-changed', eventListener)
    const view = renderComposer()

    fillBasics('  Acme  ', ' JBSW Y3DP ')
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: 'https://acme.example' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Advanced settings/ }))
    fireEvent.change(algorithmSelect(), { target: { value: 'SHA256' } })
    fireEvent.change(digitsInput(), { target: { value: '8' } })
    fireEvent.change(periodInput(), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Smart Code' }))
    await flush()

    expect(mocks.requireVaultUnlocked).toHaveBeenCalledWith(
      'Unlock your vault to add a Smart Code',
      expect.any(Function),
    )
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    submitForm()
    expect(mocks.requireVaultUnlocked).toHaveBeenCalledTimes(1)
    expect(mocks.ulid).toHaveBeenCalledTimes(1)
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith('ws-1')
    expect(mocks.workspaceObjectAadsForKey).toHaveBeenCalledWith(resolvedKey, 'item-1', 2)
    expect(mocks.sealFields).toHaveBeenCalledWith(
      {
        issuer: 'Acme',
        accountName: '  Acme  ',
        secretKey: 'JBSWY3DP',
        url: 'https://acme.example',
      },
      mocks.TOTP_FIELDS,
      resolvedKey.key,
      undefined,
      'data-aad',
      'dek-aad',
    )

    await act(async () => {
      pendingSeal.resolve({
        encryptedFields: {
          issuer: 'enc-issuer',
          accountName: 'enc-account',
          secretKey: 'enc-secret',
          url: 'enc-url',
        },
        wrappedDek: 'wrapped-dek',
      })
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    const metadata = JSON.parse(mocks.buildLocalTotpItem.mock.calls[0]![0].metadata)
    expect(metadata).toEqual({
      issuer: 'enc-issuer',
      accountName: 'enc-account',
      url: 'enc-url',
      algorithm: 'SHA256',
      digits: 8,
      period: 45,
      dek: 'wrapped-dek',
      isPublic: false,
      isGuest: false,
      isShared: false,
      keyScheme: 'wdek_v1',
      keyId: 'key-1',
      keyEpoch: 1,
      keyAadVersion: 2,
    })
    expect(mocks.workspaceKeyMetadataPatch).toHaveBeenCalledWith(resolvedKey)
    const builtCall = mocks.buildLocalTotpItem.mock.calls[0]![0]
    expect(builtCall).toMatchObject({
      id: 'item-1',
      issuer: 'enc-issuer',
      accountName: 'enc-account',
      encryptedSecret: 'enc-secret',
      dek: 'wrapped-dek',
      pendingAccount: 'Acme',
      url: 'enc-url',
      algorithm: 'SHA256',
      digits: 8,
      period: 45,
      workspaceId: 'ws-1',
    })
    expect(mocks.saveLocalTotpItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'item-1', localOnly: true }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 'item-1', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(1)
    expect(eventListener).toHaveBeenCalledTimes(1)
    expect(mocks.onSaved).toHaveBeenCalledTimes(1)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Add Smart Code' })).toBeEnabled()
    window.removeEventListener('kylrix:totp-changed', eventListener)
    view.unmount()
  })

  it('handles personal scope, missing aads, missing encrypted fields, and omitted callbacks', async () => {
    mocks.activeWorkspace = null
    mocks.workspaceObjectAadsForKey.mockReturnValue(undefined)
    mocks.sealFields.mockResolvedValueOnce({ encryptedFields: {}, wrappedDek: null })
    const view = renderComposer({ onSaved: undefined })
    fillBasics('GitHub', 'ABC')
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: '' },
    })
    submitForm()
    await flush(8)

    expect(mocks.workspaceScopeId).toHaveBeenCalledWith(null)
    expect(mocks.resolveScopeKey).toHaveBeenCalledWith(null)
    expect(mocks.sealFields).toHaveBeenCalledWith(
      { issuer: 'GitHub', accountName: 'GitHub', secretKey: 'ABC', url: '' },
      mocks.TOTP_FIELDS,
      resolvedKey.key,
      undefined,
      undefined,
      undefined,
    )
    const metadata = JSON.parse(mocks.buildLocalTotpItem.mock.calls[0]![0].metadata)
    expect(metadata).toMatchObject({
      issuer: null,
      accountName: null,
      url: null,
      dek: null,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    })
    expect(mocks.buildLocalTotpItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'item-1',
        issuer: null,
        accountName: null,
        encryptedSecret: '',
        dek: null,
        pendingAccount: 'GitHub',
        url: null,
        workspaceId: null,
      }),
    )
    expect(mocks.onSaved).not.toHaveBeenCalled()
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('surfaces save failures for Error and non-Error values', async () => {
    const first = renderComposer()
    fillBasics('GitHub', 'ABC')
    mocks.sealFields.mockRejectedValueOnce(new Error('seal failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Add Smart Code' }))
    await flush(8)
    expect(screen.getByText('seal failed')).toBeInTheDocument()
    expect(mocks.api.close).not.toHaveBeenCalled()
    expect(mocks.nudgeSync).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Add Smart Code' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByText('seal failed')).not.toBeInTheDocument()
    first.unmount()

    const second = renderComposer()
    fillBasics('GitHub', 'ABC')
    mocks.saveLocalTotpItem.mockRejectedValueOnce('disk full')
    fireEvent.click(screen.getByRole('button', { name: 'Add Smart Code' }))
    await flush(8)
    expect(screen.getByText('Could not save the authenticator')).toBeInTheDocument()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.api.close).not.toHaveBeenCalled()
    second.unmount()
  })
})
