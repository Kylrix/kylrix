// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import type { AccountLockdownStatus } from '../../server/account-lockdown'
import type { SessionUser } from '../../server/session'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: SidebarLayerApi) => ReactNode
  },
  api: { close: vi.fn(), back: vi.fn(), send: vi.fn(), subscribe: vi.fn() } as SidebarLayerApi,
  getStatus: vi.fn(),
  getPasskeyOptions: vi.fn(),
  requestEmailCode: vi.fn(),
  verifyEmailCode: vi.fn(),
  verifyMasterpass: vi.fn(),
  verifyPasskey: vi.fn(),
  verifyTwoFactor: vi.fn(),
  performPasskey: vi.fn(),
  signOutAndReset: vi.fn(),
  refreshShell: vi.fn(),
  assign: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
    void open
  },
}))

vi.mock('../../server/account-lockdown', () => ({
  getAccountLockdownStatus: mocks.getStatus,
  getLockdownPasskeyOptions: mocks.getPasskeyOptions,
  requestLockdownEmailCode: mocks.requestEmailCode,
  verifyLockdownEmailCode: mocks.verifyEmailCode,
  verifyLockdownMasterpass: mocks.verifyMasterpass,
  verifyLockdownPasskey: mocks.verifyPasskey,
  verifyLockdownTwoFactor: mocks.verifyTwoFactor,
}))

vi.mock('../../lib/webauthn-utils', () => ({
  performNativePasskeyAuthentication: mocks.performPasskey,
}))

vi.mock('../../lib/multi-account', () => ({
  signOutAndReset: mocks.signOutAndReset,
}))

vi.mock('../../lib/local-first/shell-store', () => ({
  refreshShell: mocks.refreshShell,
}))

import { LockedAccountScreen } from './LockedAccountScreen'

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

function makeStatus(
  overrides: Partial<AccountLockdownStatus> & {
    factors?: Partial<AccountLockdownStatus['factors']>
  } = {},
): AccountLockdownStatus {
  const baseFactors = {
    twoFactor: true,
    passkey: true,
    masterpass: true,
    emailCode: true,
  }
  return {
    authenticated: true,
    locked: true,
    lockedAt: null,
    factors: { ...baseFactors, ...overrides.factors },
    preferredMethod: 'two_factor',
    email: 'user@example.com',
    telegramAvailable: true,
    attemptsRemaining: 5,
    retryAfterSeconds: 0,
    lockedUntil: null,
    ...overrides,
    ...(overrides.factors ? { factors: { ...baseFactors, ...overrides.factors } } : {}),
  }
}

function makeUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'user-1',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    ...overrides,
  } as SessionUser
}

async function renderDrawer(
  status: AccountLockdownStatus,
  options: { user?: SessionUser; pendingStatus?: Deferred<AccountLockdownStatus> } = {},
) {
  if (options.pendingStatus) {
    mocks.getStatus.mockReturnValueOnce(options.pendingStatus.promise)
  } else {
    mocks.getStatus.mockResolvedValueOnce(status)
  }
  const page = render(<LockedAccountScreen user={options.user ?? makeUser()} />)
  await flush()
  const panel = mocks.panelConfig!
  const drawer = render(<>{panel.render(mocks.api)}</>)
  return {
    page,
    drawer,
    panel,
    ui: within(drawer.container),
    pageUi: within(page.container),
  }
}

const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location')

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  mocks.panelConfig = null
  mocks.getStatus.mockResolvedValue(makeStatus())
  mocks.getPasskeyOptions.mockResolvedValue({
    success: true,
    options: { challenge: 'abc' },
    challengeToken: 'token',
  })
  mocks.requestEmailCode.mockResolvedValue({ ok: true, channel: 'email' })
  mocks.verifyEmailCode.mockResolvedValue({ ok: true })
  mocks.verifyMasterpass.mockResolvedValue({ ok: true })
  mocks.verifyPasskey.mockResolvedValue({ ok: true })
  mocks.verifyTwoFactor.mockResolvedValue({ ok: true })
  mocks.performPasskey.mockResolvedValue({ id: 'cred' })
  mocks.signOutAndReset.mockResolvedValue(undefined)
  mocks.refreshShell.mockResolvedValue(undefined)
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { assign: mocks.assign },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  if (originalLocationDescriptor) {
    Object.defineProperty(window, 'location', originalLocationDescriptor)
  }
})

describe('LockedAccountScreen', () => {
  it('registers the panel and covers loading, status, sign out, and unlock entry states', async () => {
    const pending = deferred<AccountLockdownStatus>()
    mocks.signOutAndReset.mockReturnValueOnce(deferred<void>().promise)
    mocks.getStatus.mockReturnValueOnce(pending.promise)
    const page = render(<LockedAccountScreen user={makeUser()} />)
    const panel = mocks.panelConfig!
    expect(panel).toMatchObject({
      key: 'account-unlock',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 76,
    })
    expect(screen.getByText('Checking verification options…')).toBeInTheDocument()
    const pageUi = within(page.container)
    expect(pageUi.getByRole('button', { name: 'Unlock account' })).toBeDisabled()

    // Drawer render returns null before status is loaded.
    const emptyDrawer = render(<>{panel.render(mocks.api)}</>)
    expect(emptyDrawer.container).toBeEmptyDOMElement()
    emptyDrawer.unmount()

    fireEvent.click(pageUi.getByRole('button', { name: 'Sign out' }))
    await flush(2)
    expect(mocks.signOutAndReset).toHaveBeenCalledTimes(1)
    expect(pageUi.getByRole('button', { name: 'Sign out' })).toBeDisabled()

    await act(async () => {
      pending.resolve(
        makeStatus({
          lockedAt: '2026-01-02T03:04:05.000Z',
          retryAfterSeconds: 4,
          preferredMethod: 'passkey',
        }),
      )
    })
    await flush()
    expect(pageUi.getByText('Ada Lovelace, activity on your account is paused and all other devices and connected keys have been signed out.')).toBeInTheDocument()
    expect(pageUi.getByText('Passkey')).toBeInTheDocument()
    expect(pageUi.getByText(/Locked since/)).toBeInTheDocument()
    expect(pageUi.getByText('Too many attempts. Try again in 4 seconds.')).toBeInTheDocument()

    const unlock = pageUi.getByRole('button', { name: 'Unlock account' })
    expect(unlock).toBeEnabled()
    fireEvent.click(unlock)
    panel.onClose()
  })

  it('renders name fallback, preferred-method fallback, no-factor state, and load failures', async () => {
    mocks.getStatus.mockResolvedValueOnce(
      makeStatus({
        preferredMethod: null,
        factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: false },
        email: null,
        telegramAvailable: false,
      }),
    )
    const noFactors = render(
      <LockedAccountScreen user={makeUser({ name: '', email: 'fallback@example.com' })} />,
    )
    await flush()
    const noFactorsUi = within(noFactors.container)
    expect(
      noFactorsUi.getByText(
        'fallback@example.com, activity on your account is paused and all other devices and connected keys have been signed out.',
      ),
    ).toBeInTheDocument()
    expect(noFactorsUi.getByText('your verification method')).toBeInTheDocument()
    expect(noFactorsUi.queryByText(/Locked since/)).not.toBeInTheDocument()
    expect(noFactorsUi.queryByText(/Too many attempts/)).not.toBeInTheDocument()
    expect(
      noFactorsUi.getByText(/No verification method is available on this account/),
    ).toBeInTheDocument()
    expect(noFactorsUi.getByRole('link', { name: 'feedback form' })).toHaveAttribute(
      'href',
      'https://kylrix.tech/form/6aae3dab003a7247b90a',
    )
    expect(noFactorsUi.getByRole('button', { name: 'Unlock account' })).toBeDisabled()
    noFactors.unmount()

    mocks.getStatus.mockRejectedValueOnce(new Error('Boom'))
    const errorView = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    expect(within(errorView.container).getByText('Boom')).toBeInTheDocument()
    errorView.unmount()

    mocks.getStatus.mockRejectedValueOnce(new Error(''))
    const emptyError = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    expect(
      within(emptyError.container).getByText('Could not load lockdown details.'),
    ).toBeInTheDocument()
    emptyError.unmount()

    mocks.getStatus.mockRejectedValueOnce('offline')
    const fallback = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    expect(
      within(fallback.container).getByText('Could not load lockdown details.'),
    ).toBeInTheDocument()
    fallback.unmount()

    mocks.getStatus.mockResolvedValueOnce(null as unknown as AccountLockdownStatus)
    const nullStatus = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    expect(within(nullStatus.container).queryByText('Boom')).not.toBeInTheDocument()
    expect(within(nullStatus.container).getByRole('button', { name: 'Unlock account' })).toBeDisabled()
    nullStatus.unmount()
  })

  it('switches methods, toggles two-factor modes, and verifies an authenticator code', async () => {
    const { ui, pageUi } = await renderDrawer(makeStatus({ preferredMethod: 'two_factor' }))
    expect(ui.getByRole('button', { name: 'Authenticator app' })).toHaveClass('border-[#818CF8]/50')
    fireEvent.click(ui.getByRole('button', { name: 'Passkey' }))
    expect(ui.getByText(/Verify with the passkey saved on this device/)).toBeInTheDocument()
    fireEvent.click(ui.getByRole('button', { name: 'Master password' }))
    expect(ui.getByPlaceholderText('Enter your master password')).toBeInTheDocument()
    fireEvent.click(ui.getByRole('button', { name: 'Email code' }))
    expect(ui.getByText('Send code to')).toBeInTheDocument()
    fireEvent.click(ui.getByRole('button', { name: 'Authenticator app' }))

    const input = ui.getByPlaceholderText('000000')
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Enter your 6-digit code.')).toBeInTheDocument()

    fireEvent.click(ui.getByRole('button', { name: 'Use a backup code instead' }))
    expect(ui.getByPlaceholderText('Enter a backup code')).toHaveAttribute('inputmode', 'text')
    expect(ui.getByRole('button', { name: 'Use an authenticator code instead' })).toBeInTheDocument()
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Enter a backup code.')).toBeInTheDocument()
    fireEvent.click(ui.getByRole('button', { name: 'Use an authenticator code instead' }))
    expect(ui.getByPlaceholderText('000000')).toHaveAttribute('inputmode', 'numeric')

    fireEvent.change(ui.getByPlaceholderText('000000'), { target: { value: ' 123456 ' } })
    fireEvent.keyDown(ui.getByPlaceholderText('000000'), { key: 'a' })
    expect(mocks.verifyTwoFactor).not.toHaveBeenCalled()

    const pendingVerify = deferred<Record<string, unknown>>()
    mocks.verifyTwoFactor.mockReturnValueOnce(pendingVerify.promise)
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush(2)
    expect(mocks.verifyTwoFactor).toHaveBeenCalledWith({
      data: { code: '123456', mode: 'totp' },
    })
    expect(ui.getByRole('button', { name: 'Unlock account' })).toBeDisabled()
    expect(ui.getByRole('button', { name: 'Passkey' })).toBeDisabled()
    fireEvent.keyDown(ui.getByPlaceholderText('000000'), { key: 'Enter' })
    await flush(1)
    expect(mocks.verifyTwoFactor).toHaveBeenCalledTimes(1)

    await act(async () => {
      pendingVerify.resolve({ ok: true })
    })
    await flush()
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    expect(mocks.assign).toHaveBeenCalledWith('/app')

    // Main page unlock action was also exercised.
    fireEvent.click(pageUi.getByRole('button', { name: 'Unlock account' }))
  })

  it('handles two-factor failures, retries, cooldowns, and verification errors', async () => {
    const { ui } = await renderDrawer(
      makeStatus({
        factors: { twoFactor: true, passkey: false, masterpass: false, emailCode: false },
        preferredMethod: 'two_factor',
      }),
    )
    const input = ui.getByPlaceholderText('000000')

    mocks.verifyTwoFactor.mockResolvedValueOnce({
      ok: false,
      error: 'Nope',
      retryAfterSeconds: 2,
      attemptsRemaining: 1,
    })
    fireEvent.change(input, { target: { value: '111111' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush()
    expect(ui.getByText('Nope 1 attempt remaining.')).toBeInTheDocument()
    expect(ui.getByText('Too many attempts. You can try again in 2 seconds.')).toBeInTheDocument()
    expect(ui.getByRole('button', { name: 'Unlock account' })).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(ui.getByText('Too many attempts. You can try again in 1 seconds.')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(ui.queryByText(/Too many attempts/)).not.toBeInTheDocument()
    expect(ui.getByRole('button', { name: 'Unlock account' })).toBeEnabled()

    mocks.verifyTwoFactor.mockResolvedValueOnce({
      ok: false,
      attemptsRemaining: 2,
    })
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Verification failed. Try again. 2 attempts remaining.')).toBeInTheDocument()

    mocks.verifyTwoFactor.mockResolvedValueOnce({ ok: false, attemptsRemaining: 0 })
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Verification failed. Try again.')).toBeInTheDocument()

    mocks.verifyTwoFactor.mockRejectedValueOnce(new Error('Network down'))
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Network down')).toBeInTheDocument()

    mocks.verifyTwoFactor.mockRejectedValueOnce(new Error(''))
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Could not verify that code.')).toBeInTheDocument()

    mocks.verifyTwoFactor.mockRejectedValueOnce('offline')
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Could not verify that code.')).toBeInTheDocument()
  })

  it('handles passkey failures, cancellations, prompt detection, and controller results', async () => {
    const status = makeStatus({
      factors: { twoFactor: false, passkey: true, masterpass: false, emailCode: false },
      preferredMethod: 'passkey',
    })
    const { ui } = await renderDrawer(status)

    mocks.getPasskeyOptions.mockResolvedValueOnce({
      success: false,
      error: 'Locked',
      attemptsRemaining: 2,
    })
    fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
    await flush()
    expect(ui.getByText('Locked 2 attempts remaining.')).toBeInTheDocument()

    const pendingOptions = deferred<Record<string, unknown>>()
    mocks.getPasskeyOptions.mockReturnValueOnce(pendingOptions.promise)
    fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
    await flush(2)
    expect(ui.getByRole('button', { name: 'Verify with passkey' })).toBeDisabled()
    await act(async () => {
      pendingOptions.resolve({
        success: true,
        options: { challenge: 'abc' },
        challengeToken: 'token',
      })
    })
    await flush()
    expect(mocks.performPasskey).toHaveBeenCalledWith({ challenge: 'abc' })
    expect(mocks.assign).toHaveBeenCalledWith('/app')

    const pushCancelled = async (error: unknown) => {
      mocks.getPasskeyOptions.mockResolvedValueOnce({
        success: true,
        options: { challenge: 'abc' },
        challengeToken: 'token',
      })
      mocks.performPasskey.mockRejectedValueOnce(error)
      fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
      await flush()
    }

    mocks.verifyPasskey.mockClear()
    await pushCancelled(new DOMException('aborted', 'AbortError'))
    expect(ui.queryByText(/aborted/)).not.toBeInTheDocument()
    await pushCancelled(new DOMException('blocked', 'NotAllowedError'))
    expect(ui.queryByText(/blocked/)).not.toBeInTheDocument()
    await pushCancelled({ name: '', message: 'User dismissed' })
    expect(ui.queryByText(/dismissed/)).not.toBeInTheDocument()
    expect(mocks.verifyPasskey).not.toHaveBeenCalled()

    await pushCancelled(new DOMException('timeout', 'TimeoutError'))
    expect(ui.getByText('Passkey verification did not complete.')).toBeInTheDocument()
    await pushCancelled(new Error('Unknown issue'))
    expect(ui.getByText('Unknown issue')).toBeInTheDocument()
    await pushCancelled('bad')
    expect(ui.getByText('Passkey verification did not complete.')).toBeInTheDocument()
    await pushCancelled(null)
    expect(ui.getByText('Passkey verification did not complete.')).toBeInTheDocument()

    mocks.getPasskeyOptions.mockRejectedValueOnce(new Error('Options down'))
    fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
    await flush()
    expect(ui.getByText('Options down')).toBeInTheDocument()
    mocks.getPasskeyOptions.mockRejectedValueOnce('oops')
    fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
    await flush()
    expect(ui.getByText('Could not verify your passkey.')).toBeInTheDocument()

    mocks.getPasskeyOptions.mockResolvedValueOnce({
      success: true,
      options: { challenge: 'abc' },
      challengeToken: 'token',
    })
    mocks.verifyPasskey.mockResolvedValueOnce({ ok: false, attemptsRemaining: 0 })
    fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
    await flush()
    expect(ui.getByText('Verification failed. Try again.')).toBeInTheDocument()

    mocks.getPasskeyOptions.mockResolvedValueOnce({
      success: true,
      options: { challenge: 'abc' },
      challengeToken: 'token',
    })
    mocks.verifyPasskey.mockRejectedValueOnce(new Error('Verify down'))
    fireEvent.click(ui.getByRole('button', { name: 'Verify with passkey' }))
    await flush()
    expect(ui.getByText('Verify down')).toBeInTheDocument()
  })

  it('verifies master password with validation, Enter handling, failure, and fallbacks', async () => {
    mocks.refreshShell.mockRejectedValueOnce(new Error('refresh failed'))
    const { ui } = await renderDrawer(
      makeStatus({
        factors: { twoFactor: false, passkey: false, masterpass: true, emailCode: false },
        preferredMethod: 'masterpass',
      }),
    )
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Enter your master password.')).toBeInTheDocument()

    const input = ui.getByPlaceholderText('Enter your master password')
    fireEvent.change(input, { target: { value: 'pw' } })
    fireEvent.keyDown(input, { key: 'a' })
    expect(mocks.verifyMasterpass).not.toHaveBeenCalled()

    const pendingVerify = deferred<Record<string, unknown>>()
    mocks.verifyMasterpass.mockReturnValueOnce(pendingVerify.promise)
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush(2)
    expect(mocks.verifyMasterpass).toHaveBeenCalledWith({ data: { password: 'pw' } })
    expect(ui.getByRole('button', { name: 'Unlock account' })).toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush(1)
    expect(mocks.verifyMasterpass).toHaveBeenCalledTimes(1)
    await act(async () => {
      pendingVerify.resolve({ ok: true })
    })
    await flush()
    expect(input).toHaveValue('')
    expect(mocks.assign).toHaveBeenCalledWith('/app')

    fireEvent.change(input, { target: { value: 'wrong' } })
    mocks.verifyMasterpass.mockResolvedValueOnce({
      ok: false,
      error: 'Wrong password',
      attemptsRemaining: 1,
    })
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Wrong password 1 attempt remaining.')).toBeInTheDocument()

    mocks.verifyMasterpass.mockRejectedValueOnce(new Error('Server error'))
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Server error')).toBeInTheDocument()

    mocks.verifyMasterpass.mockRejectedValueOnce('broken')
    fireEvent.click(ui.getByRole('button', { name: 'Unlock account' }))
    await flush()
    expect(ui.getByText('Could not verify your master password.')).toBeInTheDocument()
  })

  it('sends email/telegram codes, switches channels, counts down resends, and verifies codes', async () => {
    const status = makeStatus({
      factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: true },
      preferredMethod: 'email_code',
      email: 'user@example.com',
      telegramAvailable: true,
    })
    const { ui } = await renderDrawer(status)
    expect(ui.getByText('We will send the code to your connected Telegram chats.')).toBeInTheDocument()

    fireEvent.click(ui.getByRole('button', { name: 'Email' }))
    expect(ui.getByText('We will send the code to user@example.com.')).toBeInTheDocument()
    fireEvent.click(ui.getByRole('button', { name: 'Telegram' }))
    expect(ui.getByText('We will send the code to your connected Telegram chats.')).toBeInTheDocument()

    const pendingSend = deferred<Record<string, unknown>>()
    mocks.requestEmailCode.mockReturnValueOnce(pendingSend.promise)
    fireEvent.click(ui.getByRole('button', { name: 'Send code' }))
    await flush(2)
    expect(mocks.requestEmailCode).toHaveBeenCalledWith({ data: { channel: 'telegram' } })
    expect(ui.getByRole('button', { name: 'Send code' })).toBeDisabled()
    await act(async () => {
      pendingSend.resolve({ ok: true, channel: 'telegram', retryAfterSeconds: 2 })
    })
    await flush()
    expect(ui.getByText('We sent a code to your Telegram.')).toBeInTheDocument()

    fireEvent.click(ui.getByRole('button', { name: 'Send to email instead' }))
    expect(ui.getByText('We will send the code to user@example.com.')).toBeInTheDocument()
    expect(ui.getByRole('button', { name: 'Resend in 2s' })).toBeDisabled()
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(ui.getByRole('button', { name: 'Send code' })).toBeEnabled()

    mocks.requestEmailCode.mockResolvedValueOnce({ ok: true, channel: 'email' })
    fireEvent.click(ui.getByRole('button', { name: 'Send code' }))
    await flush()
    expect(ui.getByText('We sent a code to user@example.com.')).toBeInTheDocument()

    fireEvent.click(ui.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(ui.getByText('Enter the code we sent you.')).toBeInTheDocument()

    const input = ui.getByPlaceholderText('000000')
    fireEvent.change(input, { target: { value: '123456' } })
    fireEvent.keyDown(input, { key: 'a' })
    const pendingVerify = deferred<Record<string, unknown>>()
    mocks.verifyEmailCode.mockReturnValueOnce(pendingVerify.promise)
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush(2)
    expect(mocks.verifyEmailCode).toHaveBeenCalledWith({ data: { code: '123456' } })
    expect(ui.getByRole('button', { name: 'Verify code' })).toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush(1)
    expect(mocks.verifyEmailCode).toHaveBeenCalledTimes(1)
    await act(async () => {
      pendingVerify.resolve({ ok: true })
    })
    await flush()
    expect(mocks.assign).toHaveBeenCalledWith('/app')

    mocks.verifyEmailCode.mockResolvedValueOnce({
      ok: false,
      error: 'Invalid',
      retryAfterSeconds: 1,
      attemptsRemaining: 2,
    })
    fireEvent.click(ui.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(ui.getByText('Invalid 2 attempts remaining.')).toBeInTheDocument()
    expect(ui.getByRole('button', { name: 'Verify code' })).toBeDisabled()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(ui.getByRole('button', { name: 'Verify code' })).toBeEnabled()

    mocks.verifyEmailCode.mockRejectedValueOnce(new Error('Email verify failed'))
    fireEvent.click(ui.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(ui.getByText('Email verify failed')).toBeInTheDocument()
    mocks.verifyEmailCode.mockRejectedValueOnce('nope')
    fireEvent.click(ui.getByRole('button', { name: 'Verify code' }))
    await flush()
    expect(ui.getByText('Could not verify that code.')).toBeInTheDocument()

    fireEvent.click(ui.getByRole('button', { name: 'Send to Telegram instead' }))
    expect(ui.getByText('We will send the code to your connected Telegram chats.')).toBeInTheDocument()
    mocks.requestEmailCode.mockResolvedValueOnce({
      ok: false,
      error: 'Slow down',
      retryAfterSeconds: 1,
      attemptsRemaining: 1,
    })
    fireEvent.click(ui.getByRole('button', { name: 'Send code' }))
    await flush()
    expect(ui.getByText('Slow down 1 attempt remaining.')).toBeInTheDocument()
    expect(ui.getByRole('button', { name: 'Try again in 1s' })).toBeDisabled()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(ui.getByRole('button', { name: 'Send code' })).toBeEnabled()

    mocks.requestEmailCode.mockRejectedValueOnce(new Error('Send failed'))
    fireEvent.click(ui.getByRole('button', { name: 'Send code' }))
    await flush()
    expect(ui.getByText('Send failed')).toBeInTheDocument()
    mocks.requestEmailCode.mockRejectedValueOnce('offline')
    fireEvent.click(ui.getByRole('button', { name: 'Send code' }))
    await flush()
    expect(ui.getByText('Could not send a verification code.')).toBeInTheDocument()
  })

  it('handles missing email fallbacks, telegram fallback switching, and unavailable telegram', async () => {
    mocks.requestEmailCode.mockResolvedValueOnce({ ok: true, channel: 'email' })
    const first = await renderDrawer(
      makeStatus({
        factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: true },
        preferredMethod: 'email_code',
        email: null,
        telegramAvailable: true,
      }),
    )
    fireEvent.click(first.ui.getByRole('button', { name: 'Email' }))
    expect(first.ui.getByText('We will send the code to the email on your account.')).toBeInTheDocument()
    fireEvent.click(first.ui.getByRole('button', { name: 'Send code' }))
    await flush()
    expect(first.ui.getByText('We sent a code to your email.')).toBeInTheDocument()
    expect(first.ui.getByRole('button', { name: 'Send to Telegram instead' })).toBeInTheDocument()
    fireEvent.click(first.ui.getByRole('button', { name: 'Send to Telegram instead' }))
    expect(first.ui.getByText('We will send the code to your connected Telegram chats.')).toBeInTheDocument()
    first.drawer.unmount()
    first.page.unmount()

    mocks.requestEmailCode.mockResolvedValueOnce({ ok: true, channel: 'email' })
    const second = await renderDrawer(
      makeStatus({
        factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: true },
        preferredMethod: 'email_code',
        email: 'user@example.com',
        telegramAvailable: false,
      }),
    )
    expect(second.ui.getByRole('button', { name: 'Telegram' })).toBeDisabled()
    fireEvent.click(second.ui.getByRole('button', { name: 'Email' }))
    expect(second.ui.getByText('We will send the code to user@example.com.')).toBeInTheDocument()
    fireEvent.click(second.ui.getByRole('button', { name: 'Send code' }))
    await flush()
    expect(second.ui.getByText('We sent a code to user@example.com.')).toBeInTheDocument()
    expect(second.ui.getByRole('button', { name: 'Send another code' })).toBeInTheDocument()
    fireEvent.click(second.ui.getByRole('button', { name: 'Send another code' }))
    expect(second.ui.getByText('We will send the code to user@example.com.')).toBeInTheDocument()
  })

  it('covers preferred-method fallbacks, single-method tabs, empty methods, and cancel', async () => {
    mocks.getStatus
      .mockResolvedValueOnce(
        makeStatus({
          factors: { twoFactor: true, passkey: false, masterpass: false, emailCode: false },
          preferredMethod: 'passkey' as never,
        }),
      )
      .mockResolvedValueOnce(
        makeStatus({
          factors: { twoFactor: false, passkey: true, masterpass: true, emailCode: false },
          preferredMethod: null,
        }),
      )
      .mockResolvedValueOnce(
        makeStatus({
          factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: false },
          preferredMethod: null,
          telegramAvailable: false,
          email: null,
        }),
      )

    const page = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    const panel = mocks.panelConfig!
    const firstDrawer = render(<>{panel.render(mocks.api)}</>)
    const firstUi = within(firstDrawer.container)
    expect(firstUi.queryByRole('button', { name: 'Passkey' })).not.toBeInTheDocument()
    expect(firstUi.getByPlaceholderText('000000')).toBeInTheDocument()
    fireEvent.click(firstUi.getByRole('button', { name: 'Cancel' }))
    firstDrawer.unmount()
    page.unmount()

    const secondPage = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    const secondPanel = mocks.panelConfig!
    const secondDrawer = render(<>{secondPanel.render(mocks.api)}</>)
    const secondUi = within(secondDrawer.container)
    expect(secondUi.getByRole('button', { name: 'Passkey' })).toHaveClass('border-[#818CF8]/50')
    expect(secondUi.getByRole('button', { name: 'Master password' })).toBeInTheDocument()
    secondDrawer.unmount()
    secondPage.unmount()

    const thirdPage = render(<LockedAccountScreen user={makeUser()} />)
    await flush()
    const thirdPanel = mocks.panelConfig!
    const thirdDrawer = render(<>{thirdPanel.render(mocks.api)}</>)
    const thirdUi = within(thirdDrawer.container)
    expect(
      thirdUi.getByText('No verification method is available on this account.'),
    ).toBeInTheDocument()
    expect(thirdUi.queryByRole('button', { name: 'Send code' })).not.toBeInTheDocument()
    thirdDrawer.unmount()
    thirdPage.unmount()
  })
})
