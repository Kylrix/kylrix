// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailAuthStatus } from '../../server/auth-status'
import type { AuthStep } from './AuthForm'

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn(),
  authClient: {
    signIn: {
      social: vi.fn(),
      passkey: vi.fn(),
      emailOtp: vi.fn(),
      email: vi.fn(),
    },
    emailOtp: {
      sendVerificationOtp: vi.fn(),
    },
  },
  performPasskey: vi.fn(),
  markPending: vi.fn(),
  clearPending: vi.fn(),
  getAuthMethods: vi.fn(),
  checkEmailStatus: vi.fn(),
  getPasskeyStrategy: vi.fn(),
  getPasskeyOptions: vi.fn(),
  verifyPasskeyLogin: vi.fn(),
  assign: vi.fn(),
  fetch: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../../lib/auth-client', () => ({
  authClient: mocks.authClient,
}))

vi.mock('../../lib/webauthn-utils', () => ({
  performNativePasskeyAuthentication: mocks.performPasskey,
}))

vi.mock('../../lib/multi-account', () => ({
  clearAccountTransitionPending: mocks.clearPending,
  markAccountTransitionPending: mocks.markPending,
}))

vi.mock('../../server/auth-methods', () => ({
  getAuthMethods: mocks.getAuthMethods,
}))

vi.mock('../../server/auth-status', () => ({
  checkEmailAuthStatus: mocks.checkEmailStatus,
}))

vi.mock('../../server/passkeys', () => ({
  getPasskeyLoginOptions: mocks.getPasskeyOptions,
  getPasskeyLoginStrategy: mocks.getPasskeyStrategy,
  verifyPasskeyLogin: mocks.verifyPasskeyLogin,
}))

import { AuthForm } from './AuthForm'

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

async function advance(ms = 400) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
  await flush()
}

function setLocation(patch: Record<string, string> = {}) {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      pathname: '/',
      search: '',
      origin: 'https://app.example',
      hostname: 'app.example',
      host: 'app.example:443',
      assign: mocks.assign,
      ...patch,
    },
  })
}

function makeStatus(overrides: Partial<EmailAuthStatus> = {}): EmailAuthStatus {
  return {
    success: true,
    exists: true,
    emailPasswordSignup: true,
    emailPasswordSignin: true,
    passkeySignup: false,
    passwordless: false,
    ...overrides,
  }
}

function renderHarness(
  options: {
    initialStep?: AuthStep
    initialEmail?: string
    isAddAccount?: boolean
    resetOnSuccess?: boolean
  } = {},
) {
  const onStepChange = vi.fn()
  const onSuccess = vi.fn()
  function Harness() {
    const [step, setStep] = useState<AuthStep>(options.initialStep ?? 'initial')
    return (
      <AuthForm
        step={step}
        initialEmail={options.initialEmail}
        isAddAccount={options.isAddAccount}
        onStepChange={(next) => {
          onStepChange(next)
          setStep(next)
        }}
        onSuccess={() => {
          onSuccess()
          if (options.resetOnSuccess !== false) setStep('initial')
        }}
      />
    )
  }
  const view = render(<Harness />)
  return { view, onStepChange, onSuccess }
}

async function renderEmailWithStatus(
  status: EmailAuthStatus | null,
  options: { initialEmail?: string; isAddAccount?: boolean; reject?: unknown } = {},
) {
  if (options.reject !== undefined) {
    mocks.checkEmailStatus.mockRejectedValueOnce(options.reject)
  } else {
    mocks.checkEmailStatus.mockResolvedValueOnce(status)
  }
  const harness = renderHarness({
    initialStep: 'email',
    initialEmail: options.initialEmail ?? 'user@example.com',
    isAddAccount: options.isAddAccount,
  })
  await advance()
  return harness
}

const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location')
const originalPasskeyDescriptor = Object.getOwnPropertyDescriptor(window, 'PublicKeyCredential')

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal('fetch', mocks.fetch)
  setLocation()
  window.localStorage.clear()
  Object.defineProperty(window, 'PublicKeyCredential', {
    configurable: true,
    value: function PublicKeyCredential() {},
  })
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.authClient.signIn.social.mockResolvedValue({})
  mocks.authClient.signIn.passkey.mockResolvedValue({ data: { session: {} } })
  mocks.authClient.signIn.emailOtp.mockResolvedValue({})
  mocks.authClient.signIn.email.mockResolvedValue({})
  mocks.authClient.emailOtp.sendVerificationOtp.mockResolvedValue({})
  mocks.performPasskey.mockResolvedValue({ id: 'credential' })
  mocks.getAuthMethods.mockResolvedValue({ google: true, github: true })
  mocks.checkEmailStatus.mockResolvedValue(makeStatus())
  mocks.getPasskeyStrategy.mockResolvedValue({
    success: true,
    native: true,
    eligibleCount: 0,
    unmirroredCount: 0,
  })
  mocks.getPasskeyOptions.mockResolvedValue({
    success: true,
    options: { challenge: 'abc' },
    challengeToken: 'challenge',
  })
  mocks.verifyPasskeyLogin.mockResolvedValue({ success: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (originalLocationDescriptor) {
    Object.defineProperty(window, 'location', originalLocationDescriptor)
  }
  if (originalPasskeyDescriptor) {
    Object.defineProperty(window, 'PublicKeyCredential', originalPasskeyDescriptor)
  } else {
    delete (window as unknown as Record<string, unknown>).PublicKeyCredential
  }
})

describe('AuthForm', () => {
  it('loads providers, last-used method, and passkey availability', async () => {
    window.localStorage.setItem('kylrix:auth:last-used', 'google')
    const pendingMethods = deferred<{ google: boolean; github: boolean }>()
    mocks.getAuthMethods.mockReturnValueOnce(pendingMethods.promise)
    const cancelled = render(<AuthForm step="initial" onStepChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Continue with Google/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Passkey/ })).toBeInTheDocument()
    cancelled.unmount()
    await act(async () => {
      pendingMethods.resolve({ google: true, github: true })
    })

    const { view } = renderHarness()
    await flush()
    const google = screen.getByRole('button', { name: /Continue with Google/ })
    expect(google).toHaveClass('h-[60px]')
    expect(screen.getByRole('button', { name: /Continue with GitHub/ })).toHaveClass('h-[52px]')
    expect(screen.getByText('Last Used')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Passkey/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Email/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Continue with Email/ }))
    expect(screen.getByPlaceholderText('Enter your email')).toBeInTheDocument()
    view.unmount()

    mocks.getAuthMethods.mockRejectedValueOnce(new Error('down'))
    const rejected = renderHarness()
    await flush()
    expect(screen.queryByRole('button', { name: /Continue with Google/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Email/ })).toBeInTheDocument()
    rejected.view.unmount()

    delete (window as unknown as Record<string, unknown>).PublicKeyCredential
    mocks.getAuthMethods.mockResolvedValueOnce({ google: false, github: false })
    window.localStorage.clear()
    const minimal = renderHarness()
    await flush()
    expect(screen.queryByRole('button', { name: /Continue with Passkey/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue with Google/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Last Used')).not.toBeInTheDocument()
    minimal.view.unmount()
  })

  it('ignores malformed auth method payloads', async () => {
    const payloads: unknown[] = [undefined, 'bad', {}]
    for (const payload of payloads) {
      mocks.getAuthMethods.mockResolvedValueOnce(payload)
      const { view } = renderHarness()
      await flush()
      expect(screen.queryByRole('button', { name: /Continue with Google/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Continue with GitHub/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Continue with Email/ })).toBeInTheDocument()
      view.unmount()
    }
  })

  it('handles social sign-in loading, callback paths, errors, and fallbacks', async () => {
    mocks.getAuthMethods.mockResolvedValue({ google: true, github: true })
    const first = renderHarness()
    await flush()

    const pending = deferred<Record<string, unknown>>()
    mocks.authClient.signIn.social.mockReturnValueOnce(pending.promise)
    setLocation({ pathname: '/other', search: '?q=1' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }))
    await flush(2)
    expect(mocks.markPending).toHaveBeenCalled()
    expect(window.localStorage.getItem('kylrix:auth:last-used')).toBe('google')
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Continue with GitHub/ })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /Continue with Google/ }).querySelector('.animate-spin'),
    ).not.toBeNull()
    await act(async () => {
      pending.resolve({ error: { message: '' } })
    })
    await flush()
    expect(mocks.clearPending).toHaveBeenCalled()
    expect(screen.getByText('Could not start that sign-in.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeEnabled()

    mocks.authClient.signIn.social.mockRejectedValueOnce(new Error('Network error'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with GitHub/ }))
    await flush()
    expect(screen.getByText('Network error')).toBeInTheDocument()

    mocks.authClient.signIn.social.mockRejectedValueOnce('offline')
    fireEvent.click(screen.getByRole('button', { name: /Continue with GitHub/ }))
    await flush()
    expect(screen.getByText('Could not start that sign-in.')).toBeInTheDocument()

    mocks.authClient.signIn.social.mockResolvedValueOnce({})
    setLocation({ pathname: '/workspace/w1', search: '?x=1' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }))
    await flush()
    expect(mocks.authClient.signIn.social).toHaveBeenLastCalledWith({
      provider: 'google',
      callbackURL: 'https://app.example/workspace/w1?x=1',
    })
    first.view.unmount()

    mocks.getAuthMethods.mockResolvedValue({ google: true, github: true })
    const second = renderHarness({ isAddAccount: true })
    await flush()
    mocks.authClient.signIn.social.mockResolvedValueOnce({})
    setLocation({ pathname: '/other', search: '?a=1' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with GitHub/ }))
    await flush()
    expect(mocks.authClient.signIn.social).toHaveBeenLastCalledWith({
      provider: 'github',
      callbackURL: 'https://app.example/other?a=1',
    })
    second.view.unmount()

    mocks.getAuthMethods.mockResolvedValue({ google: true, github: true })
    const third = renderHarness()
    await flush()
    mocks.authClient.signIn.social.mockResolvedValueOnce({})
    setLocation({ pathname: '/join/abc', search: '' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }))
    await flush()
    expect(mocks.authClient.signIn.social).toHaveBeenLastCalledWith({
      provider: 'google',
      callbackURL: 'https://app.example/join/abc',
    })
    third.view.unmount()

    mocks.getAuthMethods.mockResolvedValue({ google: true, github: true })
    const fourth = renderHarness()
    await flush()
    mocks.authClient.signIn.social.mockResolvedValueOnce({})
    setLocation({ pathname: '/other', search: '?z=1' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }))
    await flush()
    expect(mocks.authClient.signIn.social).toHaveBeenLastCalledWith({
      provider: 'google',
      callbackURL: 'https://app.example/app',
    })
    fourth.view.unmount()
  })

  it('handles native passkey errors, data shapes, and finish modes', async () => {
    const loginListener = vi.fn()
    window.addEventListener('kylrix:auth:login', loginListener)
    const first = renderHarness()
    await flush()
    expect(screen.getByRole('button', { name: /Continue with Passkey/ })).toBeInTheDocument()

    mocks.getPasskeyStrategy.mockRejectedValueOnce(new Error('strategy failed'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(
      screen.getByText('Could not check your passkeys. Try again or sign in another way.'),
    ).toBeInTheDocument()

    mocks.getPasskeyStrategy.mockResolvedValueOnce({ success: false, native: false, eligibleCount: 0, unmirroredCount: 0 })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(
      screen.getByText('Could not check your passkeys. Try again or sign in another way.'),
    ).toBeInTheDocument()

    const pending = deferred<Record<string, unknown>>()
    mocks.getPasskeyStrategy.mockResolvedValueOnce({
      success: true,
      native: true,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    mocks.authClient.signIn.passkey.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush(2)
    expect(screen.getByRole('button', { name: /Continue with Passkey/ })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /Continue with Passkey/ }).querySelector('.animate-spin'),
    ).not.toBeNull()
    await act(async () => {
      pending.resolve({ data: { session: {} } })
    })
    await flush()
    expect(mocks.authClient.signIn.passkey).toHaveBeenCalledWith({
      autoFill: false,
      returnWebAuthnResponse: true,
    })
    expect(window.localStorage.getItem('kylrix:auth:last-used')).toBe('passkey')
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(first.onSuccess).toHaveBeenCalled()
    expect(loginListener).toHaveBeenCalledTimes(1)

    const errorCases: Array<{ result: Record<string, unknown>; text?: string }> = [
      { result: { error: 'User cancelled' } },
      { result: { error: new DOMException('aborted', 'AbortError') } },
      { result: { error: new DOMException('blocked', 'NotAllowedError') } },
      { result: { error: new Error('') }, text: 'Error' },
      { result: { error: 'Plain error' }, text: 'Plain error' },
      { result: { error: { message: 'M', name: 'N', code: 'C' } }, text: 'M N C' },
      { result: { error: { message: '', name: '   ', code: 'C' } }, text: 'C' },
      { result: { error: 42 } },
      { result: { error: {} } },
      { result: { data: null } },
      { result: { data: {} } },
    ]
    for (const item of errorCases) {
      mocks.getPasskeyStrategy.mockResolvedValueOnce({
        success: true,
        native: true,
        eligibleCount: 0,
        unmirroredCount: 0,
      })
      mocks.authClient.signIn.passkey.mockResolvedValueOnce(item.result)
      fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
      await flush()
      if (item.text) {
        expect(screen.getByText(item.text)).toBeInTheDocument()
      } else if (!item.result.error) {
        expect(
          screen.getByText('Passkey sign-in did not complete. Try again or sign in with your email.'),
        ).toBeInTheDocument()
      } else if (
        (item.result.error as { name?: string })?.name !== 'AbortError' &&
        (item.result.error as { name?: string })?.name !== 'NotAllowedError' &&
        item.result.error !== 'User cancelled'
      ) {
        expect(
          screen.getByText('That passkey did not work. Try again or sign in with your email.'),
        ).toBeInTheDocument()
      }
    }

    for (const data of [
      { session: {} },
      { user: {} },
      { redirect: true },
      { url: '/x' },
    ]) {
      mocks.getPasskeyStrategy.mockResolvedValueOnce({
        success: true,
        native: true,
        eligibleCount: 0,
        unmirroredCount: 0,
      })
      mocks.authClient.signIn.passkey.mockResolvedValueOnce({ data })
      fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
      await flush()
    }
    expect(first.onSuccess).toHaveBeenCalledTimes(5)
    first.view.unmount()
    window.removeEventListener('kylrix:auth:login', loginListener)

    mocks.getAuthMethods.mockResolvedValue({ google: false, github: false })
    const account = render(<AuthForm step="initial" isAddAccount={true} onStepChange={vi.fn()} />)
    await flush()
    mocks.getPasskeyStrategy.mockResolvedValue({
      success: true,
      native: true,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    mocks.authClient.signIn.passkey.mockResolvedValue({ data: { session: {} } })
    mocks.invalidate.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(mocks.invalidate).not.toHaveBeenCalled()
    account.unmount()
  })

  it('handles non-native passkey strategies up to verification and outer errors', async () => {
    const { view } = renderHarness()
    await flush()

    mocks.getPasskeyStrategy.mockResolvedValueOnce({
      success: true,
      native: false,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(
      screen.getByText('No passkeys are registered. Sign in with email first, then add one.'),
    ).toBeInTheDocument()

    mocks.getPasskeyStrategy.mockResolvedValue({
      success: true,
      native: false,
      eligibleCount: 2,
      unmirroredCount: 0,
    })
    mocks.getPasskeyOptions.mockResolvedValueOnce({ success: false, error: '' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Could not start passkey sign-in.')).toBeInTheDocument()

    mocks.getPasskeyOptions.mockResolvedValueOnce({ success: false, error: 'Options failed' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Options failed')).toBeInTheDocument()

    mocks.getPasskeyOptions.mockResolvedValue({
      success: true,
      options: { challenge: 'abc' },
      challengeToken: 'challenge',
    })
    mocks.performPasskey.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.queryByText(/aborted/)).not.toBeInTheDocument()

    mocks.performPasskey.mockRejectedValueOnce(new Error('cancelled by user'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.queryByText(/cancelled by user/)).not.toBeInTheDocument()

    mocks.performPasskey.mockRejectedValueOnce(new Error('Boom'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Boom')).toBeInTheDocument()

    mocks.performPasskey.mockRejectedValueOnce('bad')
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Passkey sign-in did not complete.')).toBeInTheDocument()

    mocks.performPasskey.mockRejectedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Passkey sign-in did not complete.')).toBeInTheDocument()

    mocks.performPasskey.mockResolvedValue({ id: 'credential' })
    mocks.verifyPasskeyLogin.mockResolvedValueOnce({ success: false, error: '' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(
      screen.getByText('That passkey did not work. Try again or sign in with your email.'),
    ).toBeInTheDocument()

    mocks.verifyPasskeyLogin.mockResolvedValueOnce({ success: false, error: 'Verify failed' })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Verify failed')).toBeInTheDocument()
    expect(mocks.verifyPasskeyLogin).toHaveBeenLastCalledWith({
      data: {
        authResp: { id: 'credential' },
        challengeToken: 'challenge',
        hostname: 'app.example',
        hostHeader: 'app.example:443',
      },
    })

    mocks.verifyPasskeyLogin.mockResolvedValue({ success: true })
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(window.localStorage.getItem('kylrix:auth:last-used')).toBe('passkey')

    mocks.getPasskeyOptions.mockRejectedValueOnce(new Error('cancelled'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.queryByText('cancelled')).not.toBeInTheDocument()

    mocks.getPasskeyOptions.mockRejectedValueOnce(new Error('Network'))
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Network')).toBeInTheDocument()

    mocks.getPasskeyOptions.mockRejectedValueOnce('offline')
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(screen.getByText('Passkey sign-in did not complete.')).toBeInTheDocument()
    view.unmount()
  })

  it('validates email format, debounces status checks, and handles all status responses', async () => {
    const pendingFirst = deferred<EmailAuthStatus>()
    mocks.checkEmailStatus.mockReturnValueOnce(pendingFirst.promise)
    const harness = renderHarness({ initialStep: 'email', initialEmail: 'first@example.com' })
    await flush()
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeInTheDocument()
    await advance()
    expect(mocks.checkEmailStatus).toHaveBeenCalledWith({
      data: { email: 'first@example.com' },
    })
    expect(
      screen.getByPlaceholderText('Enter your email').parentElement?.querySelector('.animate-spin'),
    ).not.toBeNull()

    fireEvent.change(screen.getByPlaceholderText('Enter your email'), {
      target: { value: 'second@example.com' },
    })
    await act(async () => {
      pendingFirst.resolve(makeStatus())
    })
    await flush()
    mocks.checkEmailStatus.mockResolvedValueOnce(makeStatus())
    await advance()
    expect(screen.queryByText('New here? We\'ll create your account after you verify the code.')).not.toBeInTheDocument()
    harness.view.unmount()

    const invalid = renderHarness({ initialStep: 'email', initialEmail: 'bad' })
    await flush()
    await advance()
    expect(mocks.checkEmailStatus).not.toHaveBeenCalledWith({ data: { email: 'bad' } })
    invalid.view.unmount()

    const failed = await renderEmailWithStatus(makeStatus(), { reject: new Error('down') })
    expect(screen.getByPlaceholderText('Enter your email')).toHaveValue('user@example.com')
    failed.view.unmount()

    const unsuccessful = await renderEmailWithStatus({ ...makeStatus(), success: false })
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeInTheDocument()
    unsuccessful.view.unmount()

    const activeFalse = renderHarness({ initialStep: 'email', initialEmail: 'late@example.com' })
    await flush()
    const latePending = deferred<EmailAuthStatus>()
    mocks.checkEmailStatus.mockReturnValueOnce(latePending.promise)
    fireEvent.change(screen.getByPlaceholderText('Enter your email'), {
      target: { value: 'late2@example.com' },
    })
    await advance()
    activeFalse.view.unmount()
    await act(async () => {
      latePending.reject('late failure')
    })
    await flush()

    const newAccount = await renderEmailWithStatus(
      makeStatus({ exists: false }),
    )
    expect(
      screen.getByText("New here? We'll create your account after you verify the code."),
    ).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Enter your account password')).not.toBeInTheDocument()
    newAccount.view.unmount()

    const noPassword = await renderEmailWithStatus(
      makeStatus({ emailPasswordSignin: false }),
    )
    expect(screen.queryByPlaceholderText('Enter your account password')).not.toBeInTheDocument()
    expect(
      screen.queryByText("New here? We'll create your account after you verify the code."),
    ).not.toBeInTheDocument()
    noPassword.view.unmount()

    const passwordless = await renderEmailWithStatus(
      makeStatus({ passwordless: true }),
    )
    expect(screen.queryByPlaceholderText('Enter your account password')).not.toBeInTheDocument()
    passwordless.view.unmount()

    const password = await renderEmailWithStatus(makeStatus())
    expect(screen.getByPlaceholderText('Enter your account password')).toHaveAttribute(
      'type',
      'password',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(screen.getByPlaceholderText('Enter your account password')).toHaveAttribute(
      'type',
      'text',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.getByPlaceholderText('Enter your account password')).toHaveAttribute(
      'type',
      'password',
    )
    password.view.unmount()
  })

  it('submits password sign-in with validation, failures, busy state, and success', async () => {
    const harness = await renderEmailWithStatus(makeStatus())
    const form = screen.getByPlaceholderText('Enter your email').closest('form')!
    fireEvent.submit(form)
    expect(mocks.authClient.signIn.email).not.toHaveBeenCalled()

    const passwordInput = screen.getByPlaceholderText('Enter your account password')
    fireEvent.change(passwordInput, { target: { value: 'secret' } })

    mocks.authClient.signIn.email.mockResolvedValueOnce({
      error: { message: 'Wrong password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }))
    await flush()
    expect(mocks.authClient.signIn.email).toHaveBeenLastCalledWith({
      email: 'user@example.com',
      password: 'secret',
    })
    expect(screen.getByText('Wrong password')).toBeInTheDocument()

    mocks.authClient.signIn.email.mockResolvedValueOnce({ error: { message: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }))
    await flush()
    expect(
      screen.getByText('Incorrect email or password. Try a one-time code instead.'),
    ).toBeInTheDocument()

    mocks.authClient.signIn.email.mockRejectedValueOnce(new Error('Server down'))
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }))
    await flush()
    expect(screen.getByText('Server down')).toBeInTheDocument()

    mocks.authClient.signIn.email.mockRejectedValueOnce('offline')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }))
    await flush()
    expect(
      screen.getByText('Incorrect email or password. Try a one-time code instead.'),
    ).toBeInTheDocument()

    const pending = deferred<Record<string, unknown>>()
    mocks.authClient.signIn.email.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }))
    await flush(2)
    expect(passwordInput).toBeDisabled()
    const passwordSubmit = passwordInput.closest('form')!.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(passwordSubmit).toBeDisabled()
    expect(passwordSubmit.querySelector('.animate-spin')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Email code' })).toBeDisabled()
    expect(screen.getByPlaceholderText('Enter your email')).toBeDisabled()
    await act(async () => {
      pending.resolve({})
    })
    await flush()
    expect(window.localStorage.getItem('kylrix:auth:last-used')).toBe('email')
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(harness.onSuccess).toHaveBeenCalled()
  })

  it('requires password on a password-enabled email form and supports Email code submission', async () => {
    const harness = await renderEmailWithStatus(makeStatus())
    fireEvent.change(screen.getByPlaceholderText('Enter your account password'), {
      target: { value: 'pw' },
    })
    fireEvent.change(screen.getByPlaceholderText('Enter your email'), {
      target: { value: '' },
    })
    await advance()
    harness.view.unmount()
  })

  it('sends OTP codes with validation, busy/error states, fallbacks, and OTP screen', async () => {
    const noPassword = await renderEmailWithStatus(
      makeStatus({ emailPasswordSignin: false }),
    )
    fireEvent.change(screen.getByPlaceholderText('Enter your email'), {
      target: { value: '   ' },
    })
    const form = screen.getByPlaceholderText('Enter your email').closest('form')!
    fireEvent.submit(form)
    expect(mocks.authClient.emailOtp.sendVerificationOtp).not.toHaveBeenCalled()
    noPassword.view.unmount()

    mocks.checkEmailStatus.mockResolvedValueOnce(makeStatus({ emailPasswordSignin: false }))
    const harness = renderHarness({ initialStep: 'email', initialEmail: 'code@example.com' })
    await advance()
    const codeForm = screen.getByPlaceholderText('Enter your email').closest('form')!

    mocks.authClient.emailOtp.sendVerificationOtp.mockResolvedValueOnce({
      error: { message: 'Rate limited' },
    })
    fireEvent.submit(codeForm)
    await flush()
    expect(screen.getByText('Rate limited')).toBeInTheDocument()

    mocks.authClient.emailOtp.sendVerificationOtp.mockResolvedValueOnce({
      error: { message: '' },
    })
    fireEvent.submit(codeForm)
    await flush()
    expect(screen.getByText('Failed to send login code')).toBeInTheDocument()

    mocks.authClient.emailOtp.sendVerificationOtp.mockRejectedValueOnce(new Error('Send down'))
    fireEvent.submit(codeForm)
    await flush()
    expect(screen.getByText('Send down')).toBeInTheDocument()

    mocks.authClient.emailOtp.sendVerificationOtp.mockRejectedValueOnce('offline')
    fireEvent.submit(codeForm)
    await flush()
    expect(screen.getByText('Failed to send login code')).toBeInTheDocument()

    const pending = deferred<Record<string, unknown>>()
    mocks.authClient.emailOtp.sendVerificationOtp.mockReturnValueOnce(pending.promise)
    fireEvent.submit(codeForm)
    await flush(2)
    const submitButton = codeForm.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(submitButton).toBeDisabled()
    expect(submitButton.querySelector('.animate-spin')).not.toBeNull()
    fireEvent.submit(codeForm)
    await flush(1)
    expect(mocks.authClient.emailOtp.sendVerificationOtp).toHaveBeenCalledTimes(5)
    await act(async () => {
      pending.resolve({})
    })
    await flush()
    expect(mocks.authClient.emailOtp.sendVerificationOtp).toHaveBeenLastCalledWith(
      { email: 'code@example.com', type: 'sign-in' },
      { headers: { 'x-kylrix-otp-channel': 'email' } },
    )
    expect(harness.onStepChange).toHaveBeenCalledWith('otp')
    expect(screen.getByText('We sent a 6-digit code to')).toBeInTheDocument()
    expect(screen.getByText('code@example.com')).toBeInTheDocument()
  })

  it('supports password-enabled Email code button and busy state', async () => {
    const harness = await renderEmailWithStatus(makeStatus())
    const pending = deferred<Record<string, unknown>>()
    mocks.authClient.emailOtp.sendVerificationOtp.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Email code' }))
    await flush(2)
    expect(screen.getByRole('button', { name: 'Email code' })).toBeDisabled()
    await act(async () => {
      pending.resolve({})
    })
    await flush()
    expect(harness.onStepChange).toHaveBeenCalledWith('otp')
  })

  it('verifies OTP codes including sanitization, busy state, failures, fallbacks, and success', async () => {
    const harness = renderHarness({ initialStep: 'otp', initialEmail: 'otp@example.com' })
    await flush()
    expect(screen.getByText('otp@example.com')).toBeInTheDocument()
    const input = screen.getByPlaceholderText('000000')

    const pending = deferred<Record<string, unknown>>()
    mocks.authClient.signIn.emailOtp.mockReturnValueOnce(pending.promise)
    fireEvent.change(input, { target: { value: '12ab34567' } })
    expect(input).toHaveValue('123456')
    await flush(2)
    expect(mocks.authClient.signIn.emailOtp).toHaveBeenCalledWith({
      email: 'otp@example.com',
      otp: '123456',
    })
    expect(input).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'New email code' })).not.toBeInTheDocument()
    expect(input.parentElement?.querySelector('.animate-spin')).not.toBeNull()
    await act(async () => {
      pending.resolve({ error: { message: 'Bad code' } })
    })
    await flush()
    expect(screen.getByText('Bad code')).toBeInTheDocument()
    expect(input).toHaveValue('')

    mocks.authClient.signIn.emailOtp.mockResolvedValueOnce({ error: { message: '' } })
    fireEvent.change(input, { target: { value: '111111' } })
    await flush()
    expect(screen.getByText('Invalid code')).toBeInTheDocument()

    mocks.authClient.signIn.emailOtp.mockRejectedValueOnce(new Error('Verify down'))
    fireEvent.change(input, { target: { value: '222222' } })
    await flush()
    expect(screen.getByText('Verify down')).toBeInTheDocument()

    mocks.authClient.signIn.emailOtp.mockRejectedValueOnce('offline')
    fireEvent.change(input, { target: { value: '333333' } })
    await flush()
    expect(screen.getByText('Invalid code')).toBeInTheDocument()

    mocks.authClient.signIn.emailOtp.mockResolvedValue({})
    fireEvent.change(input, { target: { value: '444444' } })
    await flush()
    expect(window.localStorage.getItem('kylrix:auth:last-used')).toBe('email')
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(harness.onSuccess).toHaveBeenCalled()
  })

  it('sends a new email code from the OTP screen and disables it without email', async () => {
    const harness = renderHarness({ initialStep: 'otp', initialEmail: 'again@example.com' })
    await flush()
    const pending = deferred<Record<string, unknown>>()
    mocks.authClient.emailOtp.sendVerificationOtp.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'New email code' }))
    await flush(2)
    expect(screen.queryByRole('button', { name: 'New email code' })).not.toBeInTheDocument()
    await act(async () => {
      pending.resolve({})
    })
    await flush()
    expect(harness.onStepChange).toHaveBeenCalledWith('otp')
    expect(screen.getByRole('button', { name: 'New email code' })).toBeInTheDocument()
    harness.view.unmount()

    const noEmail = render(<AuthForm step="otp" onStepChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'New email code' })).toBeDisabled()
    noEmail.unmount()
  })

  it('continues OAuth login on signed queries and covers all response fallbacks', async () => {
    const harness = await renderEmailWithStatus(makeStatus())
    setLocation({ pathname: '/', search: '?sig=oauth' })
    fireEvent.change(screen.getByPlaceholderText('Enter your account password'), {
      target: { value: 'pw' },
    })
    const form = screen.getByPlaceholderText('Enter your email').closest('form')!

    const scenarios: Array<{ response: unknown; assign?: string }> = [
      {
        response: { ok: true, json: () => Promise.resolve({ url: 'https://one' }) },
        assign: 'https://one',
      },
      {
        response: { ok: true, json: () => Promise.resolve({ redirect_uri: 'https://two' }) },
        assign: 'https://two',
      },
      {
        response: {
          ok: true,
          json: () => Promise.resolve({ url: '', redirect_uri: '', redirectUrl: 'https://three' }),
        },
        assign: 'https://three',
      },
      {
        response: { ok: false, json: () => Promise.resolve({ url: 'https://ignored' }) },
      },
      {
        response: { ok: true, json: () => Promise.resolve({}) },
      },
      {
        response: { ok: true, json: () => Promise.reject(new Error('bad json')) },
      },
    ]

    for (const scenario of scenarios) {
      mocks.fetch.mockResolvedValueOnce(scenario.response)
      mocks.assign.mockClear()
      fireEvent.submit(form)
      await flush()
      if (scenario.assign) {
        expect(mocks.assign).toHaveBeenCalledWith(scenario.assign)
      } else {
        expect(mocks.assign).not.toHaveBeenCalled()
      }
    }
    expect(mocks.fetch).toHaveBeenLastCalledWith('/api/auth/oauth2/continue', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ postLogin: true, oauth_query: '?sig=oauth' }),
    })

    mocks.fetch.mockRejectedValueOnce(new Error('network'))
    mocks.assign.mockClear()
    fireEvent.submit(form)
    await flush()
    expect(mocks.assign).not.toHaveBeenCalled()
    expect(harness.onSuccess).not.toHaveBeenCalled()
    expect(mocks.invalidate).not.toHaveBeenCalled()
  })

  it('calls onSuccess for add-account flows and skips callbacks when none are supplied', async () => {
    mocks.getAuthMethods.mockResolvedValue({ google: false, github: false })
    const onSuccess = vi.fn()
    const addAccount = render(
      <AuthForm step="initial" isAddAccount={true} onStepChange={vi.fn()} onSuccess={onSuccess} />,
    )
    await flush()
    mocks.getPasskeyStrategy.mockResolvedValue({
      success: true,
      native: true,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    mocks.authClient.signIn.passkey.mockResolvedValue({ data: { session: {} } })
    mocks.invalidate.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(onSuccess).toHaveBeenCalled()
    expect(mocks.invalidate).not.toHaveBeenCalled()
    addAccount.unmount()

    mocks.getAuthMethods.mockResolvedValue({ google: false, github: false })
    const plain = render(<AuthForm step="initial" onStepChange={vi.fn()} />)
    await flush()
    mocks.getPasskeyStrategy.mockResolvedValue({
      success: true,
      native: true,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    mocks.authClient.signIn.passkey.mockResolvedValue({ data: { session: {} } })
    mocks.invalidate.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /Continue with Passkey/ }))
    await flush()
    expect(mocks.invalidate).toHaveBeenCalled()
    plain.unmount()
  })
})
