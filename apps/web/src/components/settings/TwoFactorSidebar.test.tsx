// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: SidebarLayerApi) => ReactNode
  },
  api: { close: vi.fn(), back: vi.fn(), send: vi.fn(), subscribe: vi.fn() } as unknown as SidebarLayerApi,
  vault: {
    mek: null as Uint8Array | null,
    ensureVaultReadyForUse: vi.fn(),
    requestSudo: vi.fn(),
  },
  listFactors: vi.fn(),
  createTotp: vi.fn(),
  verifyTotp: vi.fn(),
  generateCodes: vi.fn(),
  disableAll: vi.fn(),
  refreshAuthSession: vi.fn(),
  isPasswordRequiredError: vi.fn(),
  loadCodes: vi.fn(),
  persistCodes: vi.fn(),
  qrToDataUrl: vi.fn(),
  qrDefaultPresent: true,
  writeText: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
    void open
  },
}))

vi.mock('../vault/VaultSession', () => ({
  useVaultSession: () => mocks.vault,
}))

vi.mock('../../lib/mfa', () => ({
  createTotpAuthenticator: mocks.createTotp,
  disableAllMfaFactors: mocks.disableAll,
  generateMfaRecoveryCodes: mocks.generateCodes,
  isPasswordRequiredError: mocks.isPasswordRequiredError,
  listCurrentMfaFactors: mocks.listFactors,
  refreshAuthSession: mocks.refreshAuthSession,
  verifyTotpAuthenticator: mocks.verifyTotp,
}))

vi.mock('../../lib/mfa-recovery', () => ({
  loadMfaRecoveryCodes: mocks.loadCodes,
  persistMfaRecoveryCodes: mocks.persistCodes,
}))

vi.mock('qrcode', () => ({
  get default() {
    return mocks.qrDefaultPresent ? { toDataURL: mocks.qrToDataUrl } : undefined
  },
  toDataURL: mocks.qrToDataUrl,
}))

import { TwoFactorSidebar } from './TwoFactorSidebar'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(times = 10) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function renderSidebar() {
  const onClose = vi.fn()
  const onChanged = vi.fn()
  render(<TwoFactorSidebar open onClose={onClose} onChanged={onChanged} />)
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { onClose, onChanged, panel, view }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  mocks.panelConfig = null
  mocks.vault.mek = null
  mocks.vault.ensureVaultReadyForUse.mockResolvedValue(null)
  mocks.vault.requestSudo.mockImplementation(() => undefined)
  mocks.listFactors.mockResolvedValue({ mfaEnabled: false })
  mocks.createTotp.mockResolvedValue({
    secret: 'SECRET123',
    uri: 'otpauth://totp/test',
    backupCodes: ['CODE-1', 'CODE-2'],
  })
  mocks.verifyTotp.mockResolvedValue(undefined)
  mocks.generateCodes.mockResolvedValue(['GEN-1', 'GEN-2'])
  mocks.disableAll.mockResolvedValue(undefined)
  mocks.refreshAuthSession.mockResolvedValue(undefined)
  mocks.isPasswordRequiredError.mockReturnValue(false)
  mocks.loadCodes.mockResolvedValue(null)
  mocks.persistCodes.mockResolvedValue(undefined)
  mocks.qrToDataUrl.mockResolvedValue('data:image/png;base64,qr')
  mocks.qrDefaultPresent = true
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: mocks.writeText },
    configurable: true,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TwoFactorSidebar', () => {
  it('registers panel, loads factor state, handles refresh failures, and closes', async () => {
    mocks.listFactors.mockResolvedValueOnce({ mfaEnabled: false })
    const { panel, onClose, view } = renderSidebar()
    expect(panel).toMatchObject({
      key: 'two-factor',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 60,
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
    expect(screen.getByText('Add a second step at sign in')).toBeInTheDocument()
    expect(screen.getByText('Set up 2FA')).toBeInTheDocument()
    expect(screen.getAllByText('Off').length).toBeGreaterThanOrEqual(2)

    // Header refresh triggers another lookup; failure keeps current state.
    mocks.listFactors.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh 2FA status' }))
    await flush()
    expect(screen.getByText('Set up 2FA')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalled()
    panel.onClose()
    expect(onClose).toHaveBeenCalled()
    view.unmount()

    // Existing 2FA state shows available badges, actions, and disable control.
    mocks.listFactors.mockRejectedValueOnce(new Error('initial fail'))
    const enabledView = renderSidebar()
    await flush()
    expect(screen.getByText('Set up 2FA')).toBeInTheDocument()
    enabledView.view.unmount()

    mocks.listFactors.mockResolvedValueOnce({ mfaEnabled: true })
    const onView = renderSidebar()
    await flush()
    expect(screen.getByText('Protection is on')).toBeInTheDocument()
    expect(screen.getByText('Turn off 2FA')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New codes' })).toBeInTheDocument()
    expect(screen.getAllByText('Available').length).toBeGreaterThanOrEqual(2)
    onView.view.unmount()
  })

  it('sets up TOTP with QR, copies secret and URI, verifies, and shows recovery codes', async () => {
    const { onChanged, view } = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    expect(screen.getByRole('heading', { name: 'Set up authenticator' })).toBeInTheDocument()
    expect(screen.getByText('Scan, then verify')).toBeInTheDocument()
    expect(screen.getByAltText('Authenticator QR code')).toHaveAttribute(
      'src',
      'data:image/png;base64,qr',
    )
    expect(screen.getByText('SECRET123')).toBeInTheDocument()
    expect(screen.getByText('Copy setup link')).toBeInTheDocument()

    // Copy secret, then copy URI before timeout resets previous copied key.
    fireEvent.click(screen.getByRole('button', { name: 'Copy setup key' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('SECRET123')
    expect(screen.getByRole('button', { name: 'Copy setup link' })).toHaveTextContent('Copy setup link')
    await act(async () => {
      vi.advanceTimersByTime(800)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Copy setup link' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('otpauth://totp/test')
    expect(
      screen.getByRole('button', { name: /Setup link/ }),
    ).toHaveTextContent('Setup link copied')
    // Advance first timer (secret) while copied is uri: no reset.
    await act(async () => {
      vi.advanceTimersByTime(800)
    })
    expect(
      screen.getByRole('button', { name: /Setup link/ }),
    ).toHaveTextContent('Setup link copied')
    // Advance second timer (uri): resets to label.
    await act(async () => {
      vi.advanceTimersByTime(800)
    })
    expect(screen.getByRole('button', { name: 'Copy setup link' })).toHaveTextContent('Copy setup link')

    // Clipboard failure is swallowed and leaves copied unchanged.
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy setup key' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Copy setup key' })).toBeInTheDocument()

    // Verify validation and non-digit input filtering.
    const otp = screen.getByPlaceholderText('000000')
    fireEvent.change(otp, { target: { value: '12ab34567' } })
    expect(otp).toHaveValue('123456')
    expect(screen.getByRole('button', { name: 'Verify and turn on 2FA' })).toBeEnabled()

    const pendingVerify = deferred<void>()
    mocks.verifyTotp.mockReturnValueOnce(pendingVerify.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush(2)
    expect(screen.getByRole('button', { name: 'Verifying…' })).toBeDisabled()
    await act(async () => {
      pendingVerify.resolve(undefined)
    })
    await flush()
    expect(onChanged).toHaveBeenCalled()
    expect(screen.queryByText('Two-factor authentication is on.')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recovery codes' })).toBeInTheDocument()
    expect(screen.getByText('Keep a copy somewhere safe')).toBeInTheDocument()
    expect(screen.getByText('CODE-1')).toBeInTheDocument()
    expect(screen.getByText('CODE-2')).toBeInTheDocument()
    expect(
      screen.getByText('No sealed copy was saved inside Kylrix — store these somewhere safe.'),
    ).toBeInTheDocument()

    // Copy all codes and reset timer.
    fireEvent.click(screen.getByRole('button', { name: /Copy all/ }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('CODE-1\nCODE-2')
    expect(screen.getByRole('button', { name: /Copied/ })).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(screen.getByRole('button', { name: /Copy all/ })).toBeInTheDocument()

    // Done returns to manage and refreshes factors.
    mocks.listFactors.mockResolvedValueOnce({ mfaEnabled: true })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await flush()
    expect(screen.getByText('Protection is on')).toBeInTheDocument()
    expect(screen.getByText('Two-factor authentication is on.')).toBeInTheDocument()
    view.unmount()
  })

  it('handles QR fallback, copied secret timer, URI-less setup, and generated code fallbacks', async () => {
    mocks.qrToDataUrl.mockRejectedValueOnce(new Error('no module'))
    mocks.createTotp.mockResolvedValueOnce({
      secret: 'S2',
      uri: '',
      backupCodes: [],
    })
    mocks.vault.mek = new Uint8Array([1, 2, 3])
    mocks.generateCodes.mockResolvedValueOnce(['G1', 'G2'])
    mocks.persistCodes.mockResolvedValueOnce(undefined)
    const { view } = renderSidebar()
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    expect(screen.getByText(/QR code unavailable/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy setup link' })).not.toBeInTheDocument()

    // Secret copy hit timer resets it.
    fireEvent.click(screen.getByRole('button', { name: 'Copy setup key' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('S2')
    expect(
      screen.getByRole('button', { name: 'Copy setup key' }).querySelector('svg.lucide-check'),
    ).not.toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(
      screen.getByRole('button', { name: 'Copy setup key' }).querySelector('svg.lucide-check'),
    ).toBeNull()

    // Verification falls back to generating codes when pending backupCodes is empty.
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByText('G1')).toBeInTheDocument()
    expect(mocks.persistCodes).toHaveBeenCalledWith(['G1', 'G2'], mocks.vault.mek)
    expect(
      screen.getByText('A sealed copy was saved inside your Kylrix vault.'),
    ).toBeInTheDocument()
    view.unmount()
  })

  it('falls back to the module namespace when qrcode has no default export', async () => {
    mocks.qrDefaultPresent = false
    const { view } = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    expect(screen.getByAltText('Authenticator QR code')).toHaveAttribute(
      'src',
      'data:image/png;base64,qr',
    )
    view.unmount()
  })

  it('handles verify failures, invalid codes, and empty generated recovery codes', async () => {
    mocks.createTotp.mockResolvedValueOnce({
      secret: 'S3',
      uri: 'otpauth://x',
      backupCodes: [],
    })
    mocks.generateCodes.mockRejectedValueOnce(new Error('gen fail'))
    const { view } = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    const otp = screen.getByPlaceholderText('000000')
    fireEvent.change(otp, { target: { value: '12' } })
    expect(screen.getByRole('button', { name: 'Verify and turn on 2FA' })).toBeDisabled()

    // Error with message, then non-Error fallback.
    mocks.verifyTotp.mockRejectedValueOnce(new Error('Wrong TOTP'))
    fireEvent.change(otp, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByText('Wrong TOTP')).toBeInTheDocument()
    mocks.verifyTotp.mockRejectedValueOnce('boom')
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByText('That code did not match.')).toBeInTheDocument()

    // Back from totp clears errors and returns to manage.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
    expect(screen.queryByText('That code did not match.')).not.toBeInTheDocument()

    // Re-enter setup and succeed with no backup codes and generating fails -> manage.
    mocks.createTotp.mockResolvedValueOnce({
      secret: 'S3b',
      uri: 'otpauth://x',
      backupCodes: [],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    mocks.verifyTotp.mockResolvedValueOnce(undefined)
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
    view.unmount()
  })

  it('handles password-required elevation, submit, non-Error failures, and disable 2FA', async () => {
    mocks.listFactors.mockResolvedValue({ mfaEnabled: true })
    const { onChanged, view } = renderSidebar()
    await flush()

    mocks.isPasswordRequiredError.mockReturnValue(true)
    mocks.disableAll.mockRejectedValueOnce({ code: 'PASSWORD_REQUIRED' })
    fireEvent.click(screen.getByRole('button', { name: 'Turn off 2FA' }))
    await flush()
    expect(screen.getByText('Enter your account password to continue.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Account password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()

    // Submit with password calls action with override, non-Error failure keeps form open.
    mocks.isPasswordRequiredError.mockReturnValue(false)
    mocks.disableAll.mockRejectedValueOnce('nope')
    fireEvent.change(screen.getByPlaceholderText('Account password'), {
      target: { value: 'secret' },
    })
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
    fireEvent.submit(screen.getByPlaceholderText('Account password').closest('form')!)
    await flush()
    expect(screen.getByText('Something went wrong.')).toBeInTheDocument()
    expect(mocks.disableAll).toHaveBeenLastCalledWith('secret')

    // Password state is cleared on success; clicking action with password leftover uses state.
    mocks.isPasswordRequiredError.mockReturnValue(false)
    mocks.disableAll.mockRejectedValueOnce(new Error('Bad password'))
    fireEvent.click(screen.getByRole('button', { name: 'Turn off 2FA' }))
    await flush()
    expect(screen.getByText('Bad password')).toBeInTheDocument()
    mocks.disableAll.mockResolvedValueOnce(undefined)
    mocks.listFactors.mockResolvedValueOnce({ mfaEnabled: false })
    fireEvent.click(screen.getByRole('button', { name: 'Turn off 2FA' }))
    await flush()
    expect(mocks.disableAll).toHaveBeenLastCalledWith('secret')
    expect(onChanged).toHaveBeenCalled()
    expect(screen.getByText('Two-factor authentication is off.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set up 2FA' })).toBeInTheDocument()
    view.unmount()

    // Show stored recovery codes regenerates with empty array => codes saved false path.
    mocks.listFactors.mockResolvedValue({ mfaEnabled: true })
    mocks.vault.mek = new Uint8Array([9])
    mocks.generateCodes.mockResolvedValueOnce([])
    mocks.isPasswordRequiredError.mockReturnValue(false)
    const regenView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'New codes' }))
    await flush()
    expect(screen.getByRole('heading', { name: 'Recovery codes' })).toBeInTheDocument()
    expect(screen.getByText(/No sealed copy was saved/)).toBeInTheDocument()
    // Copy failure in codes step is swallowed.
    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: /Copy all/ }))
    await flush()
    regenView.view.unmount()
  })

  it('loads stored recovery codes with vault or sudo flow and handles all outcomes', async () => {
    mocks.listFactors.mockResolvedValue({ mfaEnabled: true })

    // Direct mek success path -> codes-view, copy, done.
    mocks.vault.mek = new Uint8Array([1])
    mocks.loadCodes.mockResolvedValueOnce(['STORED-1', 'STORED-2'])
    const direct = renderSidebar()
    await flush()
    expect(screen.getAllByText('Available').length).toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    await flush()
    expect(screen.getByRole('heading', { name: 'Recovery codes' })).toBeInTheDocument()
    expect(screen.getByText('STORED-1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Copy all/ }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('STORED-1\nSTORED-2')
    expect(screen.getByRole('button', { name: /Copied/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await flush()
    expect(screen.getByRole('heading', { name: 'Two-factor authentication' })).toBeInTheDocument()
    expect(screen.getByText('Saved in vault')).toBeInTheDocument()
    direct.view.unmount()

    // Ensure vault resolves a mek when none loaded.
    mocks.vault.mek = null
    const ensuredMek = new Uint8Array([2, 3])
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(ensuredMek)
    mocks.loadCodes.mockResolvedValueOnce(['E1'])
    const ensured = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    await flush()
    expect(screen.getByText('E1')).toBeInTheDocument()
    ensured.view.unmount()

    // Loaded codes missing -> notice and back to manage.
    mocks.vault.mek = new Uint8Array([4])
    mocks.loadCodes.mockResolvedValueOnce([])
    const empty = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    await flush()
    expect(
      screen.getByText('No saved recovery codes yet. Use New codes to generate a fresh set.'),
    ).toBeInTheDocument()
    empty.view.unmount()

    // Load rejects Error and non-Error.
    mocks.loadCodes.mockRejectedValueOnce(new Error('Decrypt failed'))
    const errView = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    await flush()
    expect(screen.getByText('Decrypt failed')).toBeInTheDocument()
    errView.view.unmount()
    mocks.loadCodes.mockRejectedValueOnce('bad payload')
    const nonError = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    await flush()
    expect(screen.getByText('Could not load recovery codes.')).toBeInTheDocument()
    nonError.view.unmount()

    // Sudo flow: ensure fails, requestSudo callback handles missing and successful meks.
    mocks.vault.mek = null
    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('no mek'))
    const sudo = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    await flush()
    expect(mocks.vault.requestSudo).toHaveBeenCalled()
    const sudoArgs = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    expect(sudoArgs.reason).toBe('Unlock your vault to view saved recovery codes')
    // Missing mek after unlock -> error message.
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    await act(async () => {
      sudoArgs.onSuccess()
    })
    await flush()
    expect(
      screen.getByText(
        'Vault access is needed to view saved recovery codes — or generate new ones.',
      ),
    ).toBeInTheDocument()
    // Unlock re-check rejects -> same missing-vault fallback message.
    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('still locked'))
    await act(async () => {
      sudoArgs.onSuccess()
    })
    await flush()
    expect(
      screen.getByText(
        'Vault access is needed to view saved recovery codes — or generate new ones.',
      ),
    ).toBeInTheDocument()
    // Successful unlock loads stored codes.
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(new Uint8Array([7]))
    mocks.loadCodes.mockResolvedValueOnce(['AFTER-SUDO'])
    mocks.writeText.mockClear()
    await act(async () => {
      sudoArgs.onSuccess()
    })
    await flush()
    expect(screen.getByText('AFTER-SUDO')).toBeInTheDocument()
    // Copy in stored view.
    fireEvent.click(screen.getByRole('button', { name: /Copy all/ }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('AFTER-SUDO')
    sudo.view.unmount()
  })

  it('handles recovery code vault persistence fallbacks through ensure and persist errors', async () => {
    mocks.createTotp.mockResolvedValue({
      secret: 'S4',
      uri: 'otpauth://x',
      backupCodes: ['B1'],
    })
    mocks.vault.mek = null
    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('vault fail'))
    const first = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByText(/No sealed copy was saved/)).toBeInTheDocument()
    first.view.unmount()

    // Ensure resolves null.
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    const second = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByText(/No sealed copy was saved/)).toBeInTheDocument()
    second.view.unmount()

    // Ensure resolves mek, persist throws.
    const mek = new Uint8Array([5])
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(mek)
    mocks.persistCodes.mockRejectedValueOnce(new Error('seal fail'))
    const third = renderSidebar()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Set up 2FA' }))
    await flush()
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify and turn on 2FA' }))
    await flush()
    expect(screen.getByText(/No sealed copy was saved/)).toBeInTheDocument()
    third.view.unmount()
  })
})
