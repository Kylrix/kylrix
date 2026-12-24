// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: {
    mek: null as Uint8Array | null,
    ensureVaultReadyForUse: vi.fn(),
    unlockWithPassword: vi.fn(),
    unlockWithPasskey: vi.fn(),
    usePasskeysByDefault: false,
    setupVault: vi.fn(),
    changeMasterPassword: vi.fn(),
    refreshKeychain: vi.fn(),
    refreshStatus: vi.fn(),
  },
  passkeyMatchesHostname: vi.fn(),
  isWebAuthnSupported: vi.fn(),
}))

vi.mock('./VaultSession', () => ({
  VAULT_MIN_PASSWORD_LENGTH: 8,
  useVaultSession: () => mocks.session,
}))

vi.mock('../../lib/passkey-webauthn-options', () => ({
  passkeyMatchesHostname: mocks.passkeyMatchesHostname,
}))

vi.mock('../../lib/webauthn-utils', () => ({
  isWebAuthnSupported: mocks.isWebAuthnSupported,
}))

import { SudoVaultPanel } from './SudoVaultPanel'

const passwordRow = { type: 'password' }
const passkeyRow = (overrides: Record<string, unknown> = {}) => ({
  type: 'passkey',
  prf: true,
  credentialId: 'cred-1',
  rpId: 'localhost',
  ...overrides,
})

const flush = async (ticks = 8) => {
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

const renderPanel = (props: {
  intent?: 'setup' | 'change-masterpass' | 'unlock'
  reason?: string
  onCancel?: () => void
  onSuccess?: () => void
} = {}) => {
  const onCancel = props.onCancel ?? vi.fn()
  const onSuccess = props.onSuccess ?? vi.fn()
  const view = render(
    <SudoVaultPanel
      intent={props.intent}
      reason={props.reason}
      onCancel={onCancel}
      onSuccess={onSuccess}
    />,
  )
  return { ...view, onCancel, onSuccess }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mek = null
  mocks.session.usePasskeysByDefault = false
  mocks.session.refreshKeychain.mockResolvedValue([])
  mocks.session.refreshStatus.mockResolvedValue({ personalKeychain: false })
  mocks.session.ensureVaultReadyForUse.mockResolvedValue(false)
  mocks.session.unlockWithPassword.mockResolvedValue(undefined)
  mocks.session.unlockWithPasskey.mockResolvedValue(true)
  mocks.session.setupVault.mockResolvedValue(undefined)
  mocks.session.changeMasterPassword.mockResolvedValue(undefined)
  mocks.passkeyMatchesHostname.mockReturnValue(true)
  mocks.isWebAuthnSupported.mockReturnValue(true)
})

describe('SudoVaultPanel inspection', () => {
  it('shows checking state, guards submit, renders reason, and closes', async () => {
    const rowsPending = createDeferred<unknown[]>()
    mocks.session.refreshKeychain.mockReturnValueOnce(rowsPending.promise)
    const view = renderPanel({ reason: 'Verify before viewing' })
    expect(screen.getByText('Checking your vault…')).toBeInTheDocument()
    expect(screen.getByText('Verify before viewing')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create vault' })).not.toBeInTheDocument()
    const form = view.container.querySelector('form')!
    fireEvent.submit(form)
    expect(mocks.session.ensureVaultReadyForUse).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(view.onCancel).toHaveBeenCalledTimes(1)
    await act(async () => {
      rowsPending.resolve([])
      await Promise.resolve()
    })
    await flush()
    expect(screen.getByText('Set up your vault')).toBeInTheDocument()
    view.unmount()
  })

  it('ignores inspection results after unmount at each async boundary', async () => {
    const rowsPending = createDeferred<unknown[]>()
    mocks.session.refreshKeychain.mockReturnValueOnce(rowsPending.promise)
    const first = renderPanel()
    first.unmount()
    await act(async () => {
      rowsPending.resolve([])
      await Promise.resolve()
    })

    const outerError = createDeferred<unknown[]>()
    mocks.session.refreshKeychain.mockReturnValueOnce(outerError.promise)
    const second = renderPanel()
    second.unmount()
    await act(async () => {
      outerError.reject(new Error('late inspection'))
      await Promise.resolve()
    })

    const ensureResolve = createDeferred<boolean>()
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    mocks.session.ensureVaultReadyForUse.mockReturnValueOnce(ensureResolve.promise)
    const third = renderPanel()
    await flush(4)
    third.unmount()
    await act(async () => {
      ensureResolve.resolve(true)
      await Promise.resolve()
    })
    expect(third.onSuccess).not.toHaveBeenCalled()

    const ensureReject = createDeferred<boolean>()
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    mocks.session.ensureVaultReadyForUse.mockReturnValueOnce(ensureReject.promise)
    const fourth = renderPanel()
    await flush(4)
    fourth.unmount()
    await act(async () => {
      ensureReject.reject(new Error('late ensure'))
      await Promise.resolve()
    })
    expect(fourth.onSuccess).not.toHaveBeenCalled()
  })

  it('falls back to unlock error when inspection fails, and blocks empty password submit', async () => {
    mocks.session.refreshKeychain.mockRejectedValueOnce(new Error('status failed'))
    const view = renderPanel()
    await flush()
    expect(screen.getByText('Could not check your vault status. Try again.')).toBeInTheDocument()
    expect(screen.getByText('Unlock your vault')).toBeInTheDocument()
    expect(screen.getByText('Confirm it is you to view encrypted items')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Enter master password')).not.toBeInTheDocument()
    fireEvent.submit(view.container.querySelector('form')!)
    expect(mocks.session.unlockWithPassword).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(view.onCancel).toHaveBeenCalledWith()
    view.unmount()
  })

  it('filters keychain rows, supports password unlock, show/hide, busy, and errors', async () => {
    mocks.session.refreshKeychain.mockResolvedValueOnce([
      passwordRow,
      passkeyRow(),
      passkeyRow({ prf: false }),
      passkeyRow({ credentialId: '' }),
      passkeyRow({ rpId: 'blocked.local' }),
      { type: 'other' },
    ])
    mocks.passkeyMatchesHostname.mockImplementation((rpId: string) => rpId !== 'blocked.local')
    const view = renderPanel({ reason: 'Unlock to continue' })
    await flush()
    expect(screen.getByPlaceholderText('Enter master password')).toBeInTheDocument()
    expect(screen.getByText('Your password is only used on this device to unlock your vault key. It is never sent to the server.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use passkey' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByPlaceholderText('Enter master password')).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(screen.getByPlaceholderText('Enter master password')).toHaveAttribute('type', 'password')

    fireEvent.submit(view.container.querySelector('form')!)
    expect(mocks.session.unlockWithPassword).not.toHaveBeenCalled()

    const unlockPending = createDeferred<void>()
    mocks.session.unlockWithPassword.mockReturnValueOnce(unlockPending.promise)
    fireEvent.change(screen.getByPlaceholderText('Enter master password'), { target: { value: 'secret' } })
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await flush(3)
    expect(screen.getByRole('button', { name: 'Unlocking…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    fireEvent.submit(view.container.querySelector('form')!)
    expect(mocks.session.unlockWithPassword).toHaveBeenCalledTimes(1)
    await act(async () => {
      unlockPending.resolve()
      await Promise.resolve()
    })
    await flush()
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()

    mocks.session.unlockWithPassword.mockRejectedValueOnce(new Error('Wrong password'))
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    const errorView = renderPanel()
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Enter master password'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await flush()
    expect(screen.getByText('Wrong password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeEnabled()
    mocks.session.unlockWithPassword.mockRejectedValueOnce('string issue')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await flush()
    expect(screen.getByText('Could not unlock the vault')).toBeInTheDocument()
    errorView.unmount()
  })

  it('auto-uses ready managed vault and skips setup', async () => {
    mocks.session.ensureVaultReadyForUse.mockResolvedValueOnce(true)
    const view = renderPanel()
    await flush()
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('shows blocked state for legacy passkey accounts and guards submit', async () => {
    mocks.session.refreshStatus.mockResolvedValueOnce({ personalKeychain: true })
    const view = renderPanel()
    await flush()
    expect(screen.getByText('This account has a legacy passkey that cannot safely unlock the vault. Use your master password, or add a new passkey from a device where this vault is already unlocked.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unlock' })).not.toBeInTheDocument()
    mocks.session.ensureVaultReadyForUse.mockClear()
    fireEvent.submit(view.container.querySelector('form')!)
    expect(mocks.session.ensureVaultReadyForUse).not.toHaveBeenCalled()
    view.unmount()
  })

  it('unlocks a password vault with mek already present', async () => {
    mocks.session.mek = new Uint8Array([1])
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    const view = renderPanel()
    await flush()
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('continues to manual unlock when ready check rejects', async () => {
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    mocks.session.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('offline'))
    const view = renderPanel()
    await flush()
    expect(screen.getByPlaceholderText('Enter master password')).toBeInTheDocument()
    expect(screen.getByText('Unlock your vault')).toBeInTheDocument()
    view.unmount()
  })

  it('goes to setup when no password, passkey, or personal keychain exists for both intents', async () => {
    const first = renderPanel()
    await flush()
    expect(screen.getByText('Set up your vault')).toBeInTheDocument()
    first.unmount()

    const second = renderPanel({ intent: 'setup' })
    await flush()
    expect(screen.getByText('Set up your vault')).toBeInTheDocument()
    second.unmount()
  })
})

describe('SudoVaultPanel change and setup flows', () => {
  it('changes password with current password, toggles visibility, validates, shows busy, and succeeds', async () => {
    mocks.session.mek = new Uint8Array([1])
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    const unlockPending = createDeferred<undefined>()
    mocks.session.unlockWithPassword.mockReturnValueOnce(unlockPending.promise)
    const view = renderPanel({ intent: 'change-masterpass' })
    await flush()
    expect(screen.getByText('Change master password')).toBeInTheDocument()
    expect(screen.getByText('Rewrap your existing vault key')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Enter current master password')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('New master password')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Type it again')).toBeInTheDocument()

    const showButtons = screen.getAllByRole('button', { name: 'Show password' })
    fireEvent.click(showButtons[0]!)
    expect(screen.getByPlaceholderText('Enter current master password')).toHaveAttribute('type', 'text')
    expect(screen.getByPlaceholderText('New master password')).toHaveAttribute('type', 'text')
    expect(screen.getByPlaceholderText('Type it again')).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide password' })[0]!)
    expect(screen.getByPlaceholderText('Enter current master password')).toHaveAttribute('type', 'password')

    fireEvent.change(screen.getByPlaceholderText('Enter current master password'), { target: { value: 'old-pass' } })
    fireEvent.change(screen.getByPlaceholderText('New master password'), { target: { value: 'new-pass' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'new-pass' } })
    expect(screen.getByRole('button', { name: 'Save password' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }))
    await flush(3)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await act(async () => {
      unlockPending.resolve(undefined)
      await Promise.resolve()
    })
    await flush()
    expect(mocks.session.unlockWithPassword).toHaveBeenCalledWith('old-pass')
    expect(mocks.session.changeMasterPassword).toHaveBeenCalledWith('new-pass')
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('validates missing current password, short password, and mismatch through form submit', async () => {
    mocks.session.mek = new Uint8Array([1])
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow])
    const view = renderPanel({ intent: 'change-masterpass' })
    await flush()
    fireEvent.change(screen.getByPlaceholderText('New master password'), { target: { value: 'longenough' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'longenough' } })
    fireEvent.submit(view.container.querySelector('form')!)
    expect(screen.getByText('Enter your current master password')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Enter current master password'), { target: { value: 'old' } })
    fireEvent.change(screen.getByPlaceholderText('New master password'), { target: { value: 'short' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'short' } })
    fireEvent.submit(view.container.querySelector('form')!)
    expect(screen.getByText('Use at least 8 characters')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('New master password'), { target: { value: 'longenough' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'different' } })
    fireEvent.submit(view.container.querySelector('form')!)
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument()
    view.unmount()
  })

  it('changes password without requiring current password and handles errors', async () => {
    mocks.session.mek = new Uint8Array([1])
    const view = renderPanel({ intent: 'change-masterpass' })
    await flush()
    expect(screen.queryByPlaceholderText('Enter current master password')).not.toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('New master password'), { target: { value: 'new-password' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'new-password' } })
    mocks.session.changeMasterPassword.mockRejectedValueOnce(new Error('change failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }))
    await flush()
    expect(screen.getByText('change failed')).toBeInTheDocument()
    expect(mocks.session.unlockWithPassword).not.toHaveBeenCalled()
    mocks.session.changeMasterPassword.mockRejectedValueOnce('string failure')
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }))
    await flush()
    expect(screen.getByText('Could not update your vault')).toBeInTheDocument()
    view.unmount()
  })

  it('uses changeAfterUnlock even if intent changes before password unlock', async () => {
    mocks.session.usePasskeysByDefault = true
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow, passkeyRow()])
    const view = renderPanel({ intent: 'change-masterpass' })
    await flush()
    expect(screen.getByPlaceholderText('Enter master password')).toBeInTheDocument()

    view.rerender(
      <SudoVaultPanel
        intent={undefined}
        onCancel={view.onCancel}
        onSuccess={view.onSuccess}
      />,
    )
    fireEvent.change(screen.getByPlaceholderText('Enter master password'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await flush()
    expect(screen.getByText('Change master password')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Enter current master password')).not.toBeInTheDocument()
    view.unmount()
  })

  it('sets up a vault, validates, shows busy, and handles errors', async () => {
    const setupPending = createDeferred<undefined>()
    mocks.session.setupVault.mockReturnValueOnce(setupPending.promise)
    const view = renderPanel({ intent: 'setup' })
    await flush()
    expect(screen.getByText('Protect your saved items on this device')).toBeInTheDocument()
    expect(screen.getByText('Your items stay encrypted on your device. You can change this password later without touching your saved items.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create vault' })).toBeDisabled()

    fireEvent.change(screen.getByPlaceholderText('Enter master password'), { target: { value: 'short' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'short' } })
    fireEvent.submit(view.container.querySelector('form')!)
    expect(screen.getByText('Use at least 8 characters')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Enter master password'), { target: { value: 'longpassword' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'mismatch' } })
    fireEvent.submit(view.container.querySelector('form')!)
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'longpassword' } })
    expect(screen.getByRole('button', { name: 'Create vault' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Create vault' }))
    await flush(3)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    fireEvent.submit(view.container.querySelector('form')!)
    expect(mocks.session.setupVault).toHaveBeenCalledTimes(1)
    await act(async () => {
      setupPending.resolve(undefined)
      await Promise.resolve()
    })
    await flush()
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()

    mocks.session.setupVault.mockRejectedValueOnce(new Error('setup failed'))
    const errorView = renderPanel({ intent: 'setup' })
    await flush()
    fireEvent.change(screen.getByPlaceholderText('Enter master password'), { target: { value: 'longpassword' } })
    fireEvent.change(screen.getByPlaceholderText('Type it again'), { target: { value: 'longpassword' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create vault' }))
    await flush()
    expect(screen.getByText('setup failed')).toBeInTheDocument()
    mocks.session.setupVault.mockRejectedValueOnce('setup string')
    fireEvent.click(screen.getByRole('button', { name: 'Create vault' }))
    await flush()
    expect(screen.getByText('Could not update your vault')).toBeInTheDocument()
    errorView.unmount()
  })
})

describe('SudoVaultPanel passkey flows', () => {
  it('auto-starts passkey unlock with password fallback and handles overlapping controllers', async () => {
    mocks.session.usePasskeysByDefault = true
    mocks.session.refreshKeychain.mockResolvedValueOnce([passwordRow, passkeyRow()])
    const first = createDeferred<boolean>()
    const second = createDeferred<boolean>()
    mocks.session.unlockWithPasskey
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const view = renderPanel()
    await flush()
    expect(screen.getByText('Use your face, fingerprint, or security key')).toBeInTheDocument()
    expect(screen.getByText('Confirm it is you with your face, fingerprint, or security key.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Waiting for your device…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
    const signals = mocks.session.unlockWithPasskey.mock.calls.map((call) => call[0] as AbortSignal)
    expect(signals[0]!.aborted).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Use password' }))
    expect(signals[0]!.aborted).toBe(true)
    expect(screen.getByPlaceholderText('Enter master password')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Use passkey' }))
    await flush(3)
    const secondSignal = mocks.session.unlockWithPasskey.mock.calls[1]![0] as AbortSignal
    expect(secondSignal.aborted).toBe(false)

    await act(async () => {
      first.resolve(true)
      await Promise.resolve()
    })
    await flush(3)
    expect(screen.getByRole('button', { name: 'Waiting for your device…' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(secondSignal.aborted).toBe(true)
    await act(async () => {
      second.resolve(true)
      await Promise.resolve()
    })
    await flush(3)
    fireEvent.click(screen.getByRole('button', { name: 'Use password' }))
    expect(screen.getByPlaceholderText('Enter master password')).toBeInTheDocument()
    expect(view.onSuccess).not.toHaveBeenCalled()
    view.unmount()
  })

  it('handles passkey fallback, errors, abort, and completing after abort with no controller', async () => {
    mocks.session.refreshKeychain.mockResolvedValueOnce([passkeyRow()])
    const view = renderPanel()
    await flush()
    expect(screen.getByText('Use a passkey saved on this account to unlock your vault.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock with passkey' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Use password' })).not.toBeInTheDocument()

    mocks.session.unlockWithPasskey.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: 'Unlock with passkey' }))
    await flush()
    expect(screen.getByText('Use a passkey saved on this account to unlock your vault.')).toBeInTheDocument()
    expect(view.onSuccess).not.toHaveBeenCalled()

    mocks.session.unlockWithPasskey.mockRejectedValueOnce(new Error('Passkey failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock with passkey' }))
    await flush()
    expect(screen.getByText('Passkey failed')).toBeInTheDocument()

    mocks.session.unlockWithPasskey.mockRejectedValueOnce('string passkey')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock with passkey' }))
    await flush()
    expect(screen.getByText('Could not unlock with your passkey')).toBeInTheDocument()

    const pending = createDeferred<boolean>()
    mocks.session.unlockWithPasskey.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Unlock with passkey' }))
    await flush(3)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(view.onCancel).toHaveBeenCalledTimes(1)
    await act(async () => {
      pending.resolve(false)
      await Promise.resolve()
    })
    await flush(3)
    expect(screen.getByRole('button', { name: 'Waiting for your device…' })).toBeInTheDocument()
    view.unmount()

    const abortPending = createDeferred<boolean>()
    mocks.session.unlockWithPasskey.mockReturnValueOnce(abortPending.promise)
    mocks.session.refreshKeychain.mockResolvedValueOnce([passkeyRow()])
    const abortView = renderPanel()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock with passkey' }))
    await flush(3)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await act(async () => {
      abortPending.reject(new Error('aborted rejection'))
      await Promise.resolve()
    })
    await flush()
    abortView.unmount()
  })

  it('switches to change mode after passkey unlock for change intent and overlapping submits', async () => {
    mocks.session.usePasskeysByDefault = true
    mocks.session.refreshKeychain.mockResolvedValueOnce([passkeyRow()])
    const first = createDeferred<boolean>()
    const second = createDeferred<boolean>()
    mocks.session.unlockWithPasskey
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const view = renderPanel({ intent: 'change-masterpass' })
    await flush()
    expect(screen.getByRole('button', { name: 'Unlock with passkey' })).toBeInTheDocument()
    expect(mocks.session.unlockWithPasskey).not.toHaveBeenCalled()

    const form = view.container.querySelector('form')!
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    await flush(3)
    expect(mocks.session.unlockWithPasskey).toHaveBeenCalledTimes(2)
    const firstSignal = mocks.session.unlockWithPasskey.mock.calls[0]![0] as AbortSignal
    expect(firstSignal.aborted).toBe(true)
    await act(async () => {
      first.resolve(true)
      second.resolve(true)
      await Promise.resolve()
    })
    await flush(8)
    expect(screen.getByText('Change master password')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Enter current master password')).not.toBeInTheDocument()
    view.unmount()
  })

  it('auto-starts passkey unlock for passkey-only accounts by default', async () => {
    mocks.session.usePasskeysByDefault = true
    mocks.session.refreshKeychain.mockResolvedValueOnce([passkeyRow()])
    const view = renderPanel()
    await flush()
    expect(mocks.session.unlockWithPasskey).toHaveBeenCalledTimes(1)
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('completes normal passkey unlock from the primary button', async () => {
    mocks.session.refreshKeychain.mockResolvedValueOnce([passkeyRow()])
    const view = renderPanel()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock with passkey' }))
    await flush()
    expect(view.onSuccess).toHaveBeenCalledTimes(1)
    view.unmount()
  })
})
