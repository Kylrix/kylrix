// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { AuthorizeGateMethod, AuthorizeGateStatus } from '../../server/authorize-gate'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: () => ReactNode
  },
  getStatus: vi.fn(),
  getPasskeyOptions: vi.fn(),
  requestCode: vi.fn(),
  verifyCode: vi.fn(),
  verifyMasterpass: vi.fn(),
  verifyPasskey: vi.fn(),
  verifyTwoFactor: vi.fn(),
  isWebAuthnSupported: vi.fn(),
  performNativePasskeyAuthentication: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
    void open
  },
}))

vi.mock('../../server/authorize-gate', () => ({
  getAuthorizeGateStatus: mocks.getStatus,
  getAuthorizeGatePasskeyOptions: mocks.getPasskeyOptions,
  requestAuthorizeGateCode: mocks.requestCode,
  verifyAuthorizeGateCode: mocks.verifyCode,
  verifyAuthorizeGateMasterpass: mocks.verifyMasterpass,
  verifyAuthorizeGatePasskey: mocks.verifyPasskey,
  verifyAuthorizeGateTwoFactor: mocks.verifyTwoFactor,
}))

vi.mock('../../lib/webauthn-utils', () => ({
  isWebAuthnSupported: mocks.isWebAuthnSupported,
  performNativePasskeyAuthentication: mocks.performNativePasskeyAuthentication,
}))

import { AuthorizeGate } from './AuthorizeGate'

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

async function flush(times = 12) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function makeStatus(overrides: Partial<AuthorizeGateStatus> = {}): AuthorizeGateStatus {
  return {
    authenticated: true,
    fresh: false,
    verifiedAt: null,
    expiresAt: null,
    method: null,
    windowSeconds: 7200,
    factors: {
      passkey: true,
      masterpass: true,
      twoFactor: true,
      telegramCode: true,
      emailCode: true,
    },
    email: 'user@example.com',
    attemptsRemaining: 5,
    retryAfterSeconds: 0,
    lockedUntil: null,
    ...overrides,
    ...(overrides.factors
      ? {
          factors: {
            passkey: true,
            masterpass: true,
            twoFactor: true,
            telegramCode: true,
            emailCode: true,
            ...overrides.factors,
          },
        }
      : {}),
  }
}

function renderDrawer(options: { clientName?: string | null; strict?: boolean } = {}) {
  const onClose = vi.fn()
  const onVerified = vi.fn()
  render(
    <AuthorizeGate
      open
      clientName={options.clientName}
      onClose={onClose}
      onVerified={onVerified}
    />,
  )
  const panel = mocks.panelConfig!
  const tree = <>{panel.render()}</>
  const view = render(options.strict ? <StrictMode>{tree}</StrictMode> : tree)
  return { onClose, onVerified, panel, view }
}

const methodButton = (name: string) => screen.getByRole('button', { name })

async function choose(method: string) {
  fireEvent.click(methodButton(method))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.isWebAuthnSupported.mockReturnValue(true)
  mocks.getStatus.mockResolvedValue(makeStatus())
  mocks.getPasskeyOptions.mockResolvedValue({
    success: true,
    options: { challenge: 'abc' },
    challengeToken: 'challenge',
  })
  mocks.requestCode.mockResolvedValue({ ok: true, channel: 'telegram' })
  mocks.verifyCode.mockResolvedValue({ ok: true })
  mocks.verifyMasterpass.mockResolvedValue({ ok: true })
  mocks.verifyPasskey.mockResolvedValue({ ok: true })
  mocks.verifyTwoFactor.mockResolvedValue({ ok: true })
  mocks.performNativePasskeyAuthentication.mockResolvedValue({ id: 'credential' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AuthorizeGate', () => {
  it('registers the sidebar panel and renders loading, sign-in, no-factor, and retry states', async () => {
    const pending = deferred<AuthorizeGateStatus>()
    mocks.getStatus.mockReturnValueOnce(pending.promise)
    const { panel } = renderDrawer({ clientName: 'Example App' })
    expect(panel).toMatchObject({
      key: 'authorize-gate',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
    })
    expect(screen.getByRole('heading', { name: 'Confirm authorization' })).toBeInTheDocument()
    expect(screen.getByText('Confirm it is you to authorize Example App')).toBeInTheDocument()
    expect(screen.getByText('Checking available verification methods…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(panel.onClose).toHaveBeenCalled()
    await act(async () => {
      pending.resolve(makeStatus())
    })
    await flush()

    // Generic client subtitle when no name is given.
    const unauthenticated = makeStatus({ authenticated: false })
    mocks.getStatus.mockResolvedValueOnce(unauthenticated)
    const generic = renderDrawer()
    await flush()
    expect(generic.view.container.textContent).toContain(
      'Confirm it is you to authorize this client',
    )
    expect(screen.getByText('Sign in on this browser to confirm authorization.')).toBeInTheDocument()
    generic.view.unmount()

    // Error with Error message can be retried into a no-factors state.
    mocks.getStatus.mockRejectedValueOnce(new Error('Status unavailable'))
    const retryView = renderDrawer()
    await flush()
    expect(screen.getByText('Status unavailable')).toBeInTheDocument()
    mocks.getStatus.mockResolvedValueOnce(
      makeStatus({
        factors: {
          passkey: false,
          masterpass: false,
          twoFactor: false,
          telegramCode: false,
          emailCode: false,
        },
      }),
    )
    fireEvent.click(methodButton('Try again'))
    await flush()
    expect(
      screen.getByText(/No verification method is available on this account/),
    ).toBeInTheDocument()
    retryView.view.unmount()

    // Non-Error load rejection falls back to the default message.
    mocks.getStatus.mockRejectedValueOnce('bad')
    const fallbackView = renderDrawer()
    await flush()
    expect(screen.getByText('Could not load verification options.')).toBeInTheDocument()
    fallbackView.view.unmount()
  })

  it('calls onVerified once for a fresh existing session, including StrictMode double effects', async () => {
    mocks.getStatus.mockResolvedValue(makeStatus({ fresh: true }))
    const { onVerified } = renderDrawer({ strict: true })
    await flush()
    expect(onVerified).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
  })

  it('covers each verification method panel and footer mode', async () => {
    const { view } = renderDrawer()
    await flush()
    // All factors available, default method is passkey.
    for (const label of [
      'Passkey',
      'Master password',
      'Authenticator app',
      'Telegram code',
      'Email code',
    ]) {
      expect(methodButton(label)).toBeInTheDocument()
    }
    expect(screen.getByText(/Use the passkey saved on this device/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Verify with passkey/ })).toBeInTheDocument()

    await choose('Master password')
    expect(screen.getByPlaceholderText('Enter your master password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirm with master password/ })).toBeInTheDocument()

    await choose('Authenticator app')
    expect(screen.getByPlaceholderText('000000')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirm authorization/ })).toBeInTheDocument()
    fireEvent.click(methodButton('Use a backup code instead'))
    expect(screen.getByText('Backup code')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Enter a backup code')).toBeInTheDocument()
    fireEvent.click(methodButton('Use an authenticator code instead'))
    expect(screen.getByText('Authenticator code')).toBeInTheDocument()

    await choose('Telegram code')
    expect(screen.getByText(/send a 6-digit code to your connected Telegram chats/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send code to Telegram/ })).toBeInTheDocument()

    await choose('Email code')
    expect(screen.getByText(/user@example\.com/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send code by email/ })).toBeInTheDocument()
    view.unmount()

    // No email address uses fallback copy, and only one available method hides method pills.
    mocks.getStatus.mockResolvedValueOnce(
      makeStatus({
        email: null,
        factors: {
          passkey: false,
          masterpass: false,
          twoFactor: false,
          telegramCode: false,
          emailCode: true,
        },
      }),
    )
    const emailOnly = renderDrawer()
    await flush()
    expect(screen.queryByRole('button', { name: 'Email code' })).not.toBeInTheDocument()
    expect(screen.getByText(/the email on your account/)).toBeInTheDocument()
    emailOnly.view.unmount()

    // WebAuthn unavailable hides passkey; single method appears directly.
    mocks.isWebAuthnSupported.mockReturnValue(false)
    mocks.getStatus.mockResolvedValueOnce(
      makeStatus({
        factors: {
          passkey: true,
          masterpass: true,
          twoFactor: false,
          telegramCode: false,
          emailCode: false,
        },
      }),
    )
    const webAuthnOff = renderDrawer()
    await flush()
    expect(screen.queryByRole('button', { name: 'Passkey' })).not.toBeInTheDocument()
    expect(screen.getByText('Master password')).toBeInTheDocument()
    webAuthnOff.view.unmount()
  })

  it('verifies passkey flows including cancellation, failures, and thrown errors', async () => {
    const { onVerified, view } = renderDrawer()
    await flush()
    const verifyButton = () => screen.getByRole('button', { name: /Verify with passkey/ })

    // Native prompt throws AbortError -> silently ignored.
    mocks.performNativePasskeyAuthentication.mockRejectedValueOnce(
      new DOMException('aborted', 'AbortError'),
    )
    fireEvent.click(verifyButton())
    await flush()
    expect(mocks.verifyPasskey).not.toHaveBeenCalled()
    expect(screen.queryByText('Passkey verification did not complete.')).not.toBeInTheDocument()

    mocks.performNativePasskeyAuthentication.mockRejectedValueOnce(
      new DOMException('not allowed', 'NotAllowedError'),
    )
    fireEvent.click(verifyButton())
    await flush()
    expect(mocks.verifyPasskey).not.toHaveBeenCalled()

    // Cancelled Error message is also ignored.
    mocks.performNativePasskeyAuthentication.mockRejectedValueOnce(
      new Error('Authentication was not completed'),
    )
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.queryByText(/not completed/)).not.toBeInTheDocument()

    // Other Error shows its message.
    mocks.performNativePasskeyAuthentication.mockRejectedValueOnce(new Error('Prompt broke'))
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.getByText('Prompt broke')).toBeInTheDocument()

    // Non-Error uses fallback message.
    mocks.performNativePasskeyAuthentication.mockRejectedValueOnce('weird')
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.getByText('Passkey verification did not complete.')).toBeInTheDocument()

    // Options failure goes through handleFailureResult.
    mocks.getPasskeyOptions.mockResolvedValueOnce({
      success: false,
      error: 'No passkey',
      attemptsRemaining: 1,
    })
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.getByText('No passkey 1 attempt remaining.')).toBeInTheDocument()

    // Verification failure.
    mocks.getPasskeyOptions.mockResolvedValueOnce({
      success: true,
      options: {},
      challengeToken: 't',
    })
    mocks.verifyPasskey.mockResolvedValueOnce({ ok: false, error: 'Bad assertion', attemptsRemaining: 2 })
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.getByText('Bad assertion 2 attempts remaining.')).toBeInTheDocument()

    // Outer thrown Error message and non-Error fallback.
    mocks.getPasskeyOptions.mockRejectedValueOnce(new Error('Options failed'))
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.getByText('Options failed')).toBeInTheDocument()
    mocks.getPasskeyOptions.mockRejectedValueOnce('non-error')
    fireEvent.click(verifyButton())
    await flush()
    expect(screen.getByText('Could not verify your passkey.')).toBeInTheDocument()

    // Success.
    mocks.getPasskeyOptions.mockResolvedValueOnce({
      success: true,
      options: {},
      challengeToken: 't',
    })
    fireEvent.click(verifyButton())
    await flush()
    expect(onVerified).toHaveBeenCalled()
    view.unmount()
  })

  it('verifies master password validation, failure, catch, and success', async () => {
    const { onVerified, view } = renderDrawer()
    await flush()
    await choose('Master password')
    const input = () => screen.getByPlaceholderText('Enter your master password')
    const submit = () => screen.getByRole('button', { name: /Confirm with master password/ })

    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Enter your master password.')).toBeInTheDocument()

    // Failure with default message and no attempts suffix.
    mocks.verifyMasterpass.mockResolvedValueOnce({
      ok: false,
      attemptsRemaining: 0,
    })
    fireEvent.change(input(), { target: { value: 'secret' } })
    fireEvent.keyDown(input(), { key: 'a' })
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Verification failed. Try again.')).toBeInTheDocument()

    // Catch with Error message and non-Error fallback.
    mocks.verifyMasterpass.mockRejectedValueOnce(new Error('Network down'))
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Network down')).toBeInTheDocument()
    mocks.verifyMasterpass.mockRejectedValueOnce('bad')
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Could not verify your master password.')).toBeInTheDocument()

    // Enter key while busy exercises busy guard; success clears input.
    const pending = deferred<{ ok: boolean }>()
    mocks.verifyMasterpass.mockReturnValueOnce(pending.promise)
    fireEvent.click(submit())
    await flush(2)
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirm with master password/ })).toBeDisabled()
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(mocks.verifyMasterpass).toHaveBeenCalledTimes(4)
    await act(async () => {
      pending.resolve({ ok: true })
    })
    await flush()
    expect(onVerified).toHaveBeenCalled()
    expect(input()).toHaveValue('')
    view.unmount()
  })

  it('verifies two-factor validation, backup toggle, failure, catch, and success', async () => {
    const { onVerified, view } = renderDrawer()
    await flush()
    await choose('Authenticator app')
    const input = () => screen.getByPlaceholderText(/000000|Enter a backup code/)
    const submit = () => screen.getByRole('button', { name: /Confirm authorization/ })

    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Enter your 6-digit code.')).toBeInTheDocument()
    fireEvent.click(methodButton('Use a backup code instead'))
    expect(screen.getByText('Backup code')).toBeInTheDocument()
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Enter a backup code.')).toBeInTheDocument()
    fireEvent.click(methodButton('Use an authenticator code instead'))

    // Failure result.
    mocks.verifyTwoFactor.mockResolvedValueOnce({ ok: false, error: 'Wrong code' })
    fireEvent.change(input(), { target: { value: ' 123456 ' } })
    fireEvent.keyDown(input(), { key: 'a' })
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Wrong code')).toBeInTheDocument()

    // Catch Error + non-Error fallback.
    mocks.verifyTwoFactor.mockRejectedValueOnce(new Error('Timeout'))
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Timeout')).toBeInTheDocument()
    mocks.verifyTwoFactor.mockRejectedValueOnce(null)
    fireEvent.click(submit())
    await flush()
    expect(screen.getByText('Could not verify that code.')).toBeInTheDocument()

    // Busy Enter guard and success.
    const pending = deferred<{ ok: boolean }>()
    mocks.verifyTwoFactor.mockReturnValueOnce(pending.promise)
    fireEvent.click(submit())
    await flush(2)
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(mocks.verifyTwoFactor).toHaveBeenCalledTimes(4)
    await act(async () => {
      pending.resolve({ ok: true })
    })
    await flush()
    expect(onVerified).toHaveBeenCalled()
    view.unmount()
  })

  it('sends and verifies telegram and email codes including resend and failure states', async () => {
    const { onVerified, view } = renderDrawer()
    await flush()
    await choose('Telegram code')
    const send = () => screen.getByRole('button', { name: /Send code|Resend/ })

    // Pending send shows busy and keeps code input hidden.
    const pendingSend = deferred<{ ok: boolean; channel: 'telegram'; retryAfterSeconds?: number }>()
    mocks.requestCode.mockReturnValueOnce(pendingSend.promise)
    fireEvent.click(send())
    await flush(2)
    expect(screen.getByRole('button', { name: /Send code to Telegram/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await act(async () => {
      pendingSend.resolve({ ok: true, channel: 'telegram', retryAfterSeconds: 2 })
    })
    await flush()
    expect(screen.getByText('We sent a code to your Telegram.')).toBeInTheDocument()
    expect(screen.getByText('Resend in 2s')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend in 2s' })).toBeDisabled()
    // Selecting another method hides the sent state and shows footer resend cooldown.
    await choose('Email code')
    expect(screen.getByRole('button', { name: 'Resend in 2s' })).toBeDisabled()
    view.unmount()
  })

  it('verifies telegram and email codes, resends, and handles send failure and catch fallbacks', async () => {
    const { onVerified, view } = renderDrawer()
    await flush()
    await choose('Telegram code')
    fireEvent.click(methodButton('Send code to Telegram'))
    await flush()
    expect(screen.getByText('6-digit code')).toBeInTheDocument()
    const codeInput = () => screen.getByPlaceholderText('000000')

    // Blank code validation.
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(screen.getByText('Enter the code we sent you.')).toBeInTheDocument()

    // Busy Enter guard and successful verification.
    const pendingVerify = deferred<{ ok: boolean }>()
    mocks.verifyCode.mockReturnValueOnce(pendingVerify.promise)
    fireEvent.change(codeInput(), { target: { value: '123456' } })
    fireEvent.keyDown(codeInput(), { key: 'a' })
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))
    await flush(2)
    fireEvent.keyDown(codeInput(), { key: 'Enter' })
    await act(async () => {
      pendingVerify.resolve({ ok: true })
    })
    await flush()
    expect(onVerified).toHaveBeenCalled()
    view.unmount()

    // Resend success then send failure result, then thrown Error and non-Error fallbacks.
    const resendView = renderDrawer()
    await flush()
    await choose('Telegram code')
    fireEvent.click(methodButton('Send code to Telegram'))
    await flush()
    mocks.requestCode.mockResolvedValueOnce({ ok: true, channel: 'telegram' })
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }))
    await flush()
    mocks.requestCode.mockResolvedValueOnce({ ok: false, error: 'Rate limited', attemptsRemaining: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }))
    await flush()
    expect(screen.getByText('Rate limited 1 attempt remaining.')).toBeInTheDocument()
    // Switch method resets sent code; send again hits thrown errors.
    await choose('Email code')
    mocks.requestCode.mockRejectedValueOnce(new Error('Mail down'))
    fireEvent.click(methodButton('Send code by email'))
    await flush()
    expect(screen.getByText('Mail down')).toBeInTheDocument()
    mocks.requestCode.mockRejectedValueOnce('bad')
    fireEvent.click(methodButton('Send code by email'))
    await flush()
    expect(screen.getByText('Could not send a verification code.')).toBeInTheDocument()

    // Email send success, resend, and code verification failure + catch paths.
    mocks.requestCode.mockResolvedValueOnce({
      ok: true,
      channel: 'email',
      retryAfterSeconds: 1,
    })
    fireEvent.click(methodButton('Send code by email'))
    await flush()
    expect(screen.getByText('We sent a code to user@example.com.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend in 1s' })).toBeDisabled()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1050))
    })
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled()
    mocks.requestCode.mockResolvedValueOnce({ ok: true, channel: 'email' })
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }))
    await flush()
    mocks.verifyCode.mockResolvedValueOnce({ ok: false, error: 'Expired' })
    fireEvent.change(codeInput(), { target: { value: '654321' } })
    fireEvent.keyDown(codeInput(), { key: 'a' })
    fireEvent.keyDown(codeInput(), { key: 'Enter' })
    await flush()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    mocks.verifyCode.mockRejectedValueOnce(new Error('Verify down'))
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(screen.getByText('Verify down')).toBeInTheDocument()
    mocks.verifyCode.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(screen.getByText('Could not verify that code.')).toBeInTheDocument()
    resendView.view.unmount()

    // Email notice falls back when account has no email.
    mocks.getStatus.mockResolvedValueOnce(
      makeStatus({
        email: null,
        factors: {
          passkey: false,
          masterpass: false,
          twoFactor: false,
          telegramCode: false,
          emailCode: true,
        },
      }),
    )
    mocks.requestCode.mockResolvedValueOnce({ ok: true, channel: 'email' })
    const noEmailView = renderDrawer()
    await flush()
    fireEvent.click(methodButton('Send code by email'))
    await flush()
    expect(screen.getByText('We sent a code to your email.')).toBeInTheDocument()
    noEmailView.view.unmount()
  })

  it('shows cooldown notices and counts down both retry waits', async () => {
    vi.useFakeTimers()
    mocks.getStatus.mockResolvedValueOnce(makeStatus({ retryAfterSeconds: 2 }))
    const { view } = renderDrawer()
    await flush()
    expect(screen.getByText('Too many attempts. You can try again in 2 seconds.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Verify with passkey/ })).toBeDisabled()
    await choose('Telegram code')
    expect(screen.getByRole('button', { name: 'Try again in 2s' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again in 2s' }))
    await flush()
    expect(mocks.requestCode).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('Too many attempts. You can try again in 1 seconds.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again in 1s' })).toBeDisabled()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.queryByText(/Too many attempts/)).not.toBeInTheDocument()
    // resendWait counts down via interval too.
    mocks.requestCode.mockResolvedValueOnce({ ok: true, channel: 'telegram', retryAfterSeconds: 1 })
    fireEvent.click(methodButton('Send code to Telegram'))
    await flush()
    expect(screen.getByRole('button', { name: 'Resend in 1s' })).toBeDisabled()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled()

    // Failure result with retryAfterSeconds also starts the cooldown timer.
    await choose('Master password')
    mocks.verifyMasterpass.mockResolvedValueOnce({
      ok: false,
      error: 'Blocked',
      retryAfterSeconds: 1,
      attemptsRemaining: 1,
    })
    fireEvent.change(screen.getByPlaceholderText('Enter your master password'), {
      target: { value: 'pw' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirm with master password/ }))
    await flush()
    expect(screen.getByText('Blocked 1 attempt remaining.')).toBeInTheDocument()
    expect(screen.getByText('Too many attempts. You can try again in 1 seconds.')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.queryByText(/Too many attempts/)).not.toBeInTheDocument()
    view.unmount()
  })
})
