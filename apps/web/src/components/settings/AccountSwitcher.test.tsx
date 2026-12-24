// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listDeviceAccounts: vi.fn(),
  readKnownAccounts: vi.fn(),
  setActiveAccountSession: vi.fn(),
  revokeDeviceAccount: vi.fn(),
  forgetKnownAccount: vi.fn(),
  purgeLocalAccountData: vi.fn(),
  openLogin: vi.fn(),
  useShellSession: vi.fn(),
}))

vi.mock('../../lib/multi-account', () => ({
  listDeviceAccounts: mocks.listDeviceAccounts,
  readKnownAccounts: mocks.readKnownAccounts,
  setActiveAccountSession: mocks.setActiveAccountSession,
  revokeDeviceAccount: mocks.revokeDeviceAccount,
  forgetKnownAccount: mocks.forgetKnownAccount,
}))

vi.mock('../../lib/offline/store', () => ({
  purgeLocalAccountData: mocks.purgeLocalAccountData,
}))

vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../shell/ShellSessionProvider', () => ({
  useShellSession: () => mocks.useShellSession(),
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: ({ fallback }: { fallback?: string }) => (
    <span data-testid="avatar">{fallback}</span>
  ),
}))

import { AccountSwitcher } from './AccountSwitcher'

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const session = (
  token: string,
  userId: string,
  user: { id: string; name?: string | null; email?: string | null; image?: string | null },
  sessionId = `session-${token}`,
) => ({
  session: { id: sessionId, token, userId },
  user,
})

const ada = { id: 'u1', name: 'Ada', email: 'ada@example.com', image: 'ada.png' }
const bob = { id: 'u2', name: 'Bob', email: 'bob@example.com', image: null }

let reloadMock = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  mocks.useShellSession.mockReturnValue({ user: null })
  mocks.readKnownAccounts.mockReturnValue([])
  mocks.listDeviceAccounts.mockResolvedValue([])
  mocks.setActiveAccountSession.mockResolvedValue({ ok: true })
  mocks.revokeDeviceAccount.mockResolvedValue({ ok: true })
  mocks.purgeLocalAccountData.mockResolvedValue(undefined)
  reloadMock = vi.fn()
  const realWindow = window
  vi.stubGlobal(
    'window',
    new Proxy(realWindow, {
      get(target, prop, receiver) {
        if (prop === 'location') return { reload: reloadMock }
        const value = Reflect.get(target, prop, receiver)
        return typeof value === 'function' ? value.bind(target) : value
      },
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AccountSwitcher', () => {
  it('shows loading, empty, error fallback, and compact layouts', async () => {
    const pending = deferred<ReturnType<typeof session>[]>()
    mocks.listDeviceAccounts.mockReturnValueOnce(pending.promise)
    const { rerender } = render(<AccountSwitcher />)
    expect(screen.getByText('Checking accounts on this device...')).toBeInTheDocument()
    expect(screen.getByText('0 accounts')).toBeInTheDocument()
    await act(async () => pending.resolve([]))
    expect(await screen.findByText('No saved accounts on this device yet.')).toBeInTheDocument()

    mocks.listDeviceAccounts.mockRejectedValueOnce(new Error('offline'))
    rerender(<AccountSwitcher compact />)
    expect(screen.queryByText('Active accounts on device')).not.toBeInTheDocument()
    expect(screen.queryByText('Checking accounts on this device...')).not.toBeInTheDocument()
  })

  it('renders grouped accounts, toggles other accounts, and activates or removes remembered profiles', async () => {
    mocks.useShellSession.mockReturnValue({ user: ada })
    mocks.listDeviceAccounts.mockResolvedValue([
      session('tok-current', 'u1', { ...ada, email: 'ADA@example.com' }, 's1'),
      session('tok-current-2', 'u1', ada, 's2'),
      session('tok-bob', 'u2', bob),
      session('tok-bob-2', '', { id: '', name: 'Bob Again', email: 'BOB@example.com' }, 's4'),
      session('tok-carol', '', { id: '', name: 'Carol', email: 'carol@example.com' }, 's5'),
    ])
    mocks.readKnownAccounts.mockReturnValue([
      { id: 'u2', email: 'bob@example.com', name: 'Bob Known', image: null },
      { id: 'u4', email: 'dave@example.com', name: null, image: null },
      { id: '', email: 'EVE@Example.com', name: 'Eve', image: null },
      { id: '', email: '', name: null, image: null },
    ])

    render(<AccountSwitcher />)
    const adaCard = () => screen.getByText('Ada').closest('.rounded-2xl')!
    await waitFor(() => expect(adaCard().textContent).toContain('2 device sessions'))
    const header = screen.getByText('Active accounts on device').closest('div')!.parentElement!
    expect(header.textContent).toContain('6 accounts')
    expect(adaCard().textContent).toContain('Current active session')
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('A')).toBeInTheDocument()

    expect(screen.queryByText('Bob')).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /Other accounts/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Hide')).toBeInTheDocument()
    const bobCard = (await screen.findByText('Bob')).closest('.rounded-2xl')!
    expect(bobCard.textContent).toContain('2 device sessions')
    expect(bobCard.textContent).toContain('Ready to switch')
    const carolCard = screen.getByText('Carol').closest('.rounded-2xl')!
    expect(carolCard.textContent).toContain('1 device session')
    const daveCard = screen.getByText('dave@example.com').closest('.rounded-2xl')!
    expect(daveCard.textContent).toContain('Remembered profile')
    expect(daveCard.textContent).toContain('Sign in to switch')
    expect(screen.getByText('EVE@Example.com')).toBeInTheDocument()
    const anonCard = screen.getByText('Kylrix User').closest('.rounded-2xl')!
    expect(anonCard.textContent).toContain('No email')
    expect(anonCard.textContent).toContain('Remembered profile')

    const rememberButtons = screen.getAllByLabelText('Remove remembered account')
    fireEvent.click(rememberButtons[0])
    expect(mocks.forgetKnownAccount).toHaveBeenCalledWith({
      id: 'u4',
      email: 'dave@example.com',
      name: null,
      image: null,
    })

    const activateButtons = screen.getAllByRole('button', { name: 'Activate' })
    fireEvent.click(activateButtons[0])
    expect(mocks.openLogin).toHaveBeenCalledWith({
      email: 'dave@example.com',
      isAddAccount: true,
      mode: 'add-account',
    })
    fireEvent.click(activateButtons[1])
    expect(mocks.openLogin).toHaveBeenLastCalledWith({
      email: 'EVE@Example.com',
      isAddAccount: true,
      mode: 'add-account',
    })

    fireEvent.click(toggle)
    expect(screen.queryByText('Bob')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Add another account/ }))
    expect(mocks.openLogin).toHaveBeenLastCalledWith({
      mode: 'add-account',
      isAddAccount: true,
    })
  })

  it('handles failed session listing, email-only current users, and blank current users', async () => {
    const pending = deferred<never>()
    mocks.listDeviceAccounts.mockReturnValueOnce(pending.promise)
    const first = render(<AccountSwitcher compact />)
    expect(screen.getByText('Checking accounts on this device...')).toBeInTheDocument()
    await act(async () => pending.reject(new Error('offline')))
    expect(screen.getByText('No saved accounts on this device yet.')).toBeInTheDocument()
    first.unmount()

    mocks.useShellSession.mockReturnValue({
      user: { id: '', name: 'EmailOnly', email: 'only@example.com', image: null },
    })
    mocks.listDeviceAccounts.mockResolvedValue([
      session('tok-anon', '', { id: '', name: 'Dev Anon', email: '' }, 's-anon'),
    ])
    const second = render(<AccountSwitcher />)
    expect(await screen.findByText('EmailOnly')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Other accounts/ }))
    expect(await screen.findByText('Dev Anon')).toBeInTheDocument()
    second.unmount()

    mocks.useShellSession.mockReturnValue({
      user: { id: '', name: 'Blank', email: '', image: null },
    })
    mocks.listDeviceAccounts.mockResolvedValue([])
    render(<AccountSwitcher compact />)
    expect(await screen.findByText('No saved accounts on this device yet.')).toBeInTheDocument()
  })

  it('shows other accounts directly without a current user and handles fallback names', async () => {
    mocks.useShellSession.mockReturnValue({ user: null })
    mocks.readKnownAccounts.mockReturnValue([
      { id: 'u9', email: null, name: '', image: null },
    ])
    mocks.listDeviceAccounts.mockResolvedValue([])
    render(<AccountSwitcher />)
    expect(await screen.findByText('Kylrix User')).toBeInTheDocument()
    expect(screen.getByText('No email')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Other accounts/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Activate' }))
    expect(mocks.openLogin).toHaveBeenCalledWith({
      email: undefined,
      isAddAccount: true,
      mode: 'add-account',
    })
  })

  it('switches accounts, guards concurrent switches, and surfaces errors', async () => {
    mocks.useShellSession.mockReturnValue({ user: ada })
    mocks.listDeviceAccounts.mockResolvedValue([
      session('tok-bob', 'u2', bob),
      session('tok-carol', '', { id: '', name: 'Carol', email: 'carol@example.com' }, 's5'),
    ])
    render(<AccountSwitcher />)
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: /Other accounts/ }))
    const switchButtons = await screen.findAllByRole('button', { name: /Switch/ })
    const removeButtons = screen.getAllByLabelText('Remove session from this device')

    const pending = deferred<{ ok: boolean; error?: string }>()
    mocks.setActiveAccountSession.mockReturnValueOnce(pending.promise)
    fireEvent.click(switchButtons[0])
    expect(switchButtons[0]).toBeDisabled()
    expect(switchButtons[0].querySelector('.animate-spin')).not.toBeNull()
    fireEvent.click(switchButtons[1])
    expect(mocks.setActiveAccountSession).toHaveBeenCalledTimes(1)
    await act(async () => pending.resolve({ ok: false, error: 'Switch denied' }))
    expect(await screen.findByText('Switch denied')).toBeInTheDocument()
    expect(switchButtons[0]).not.toBeDisabled()

    mocks.setActiveAccountSession.mockResolvedValueOnce({ ok: false })
    fireEvent.click(switchButtons[0])
    expect(await screen.findByText('Could not switch account.')).toBeInTheDocument()

    mocks.setActiveAccountSession.mockRejectedValueOnce(new Error('network down'))
    fireEvent.click(switchButtons[0])
    expect(await screen.findByText('network down')).toBeInTheDocument()

    mocks.setActiveAccountSession.mockRejectedValueOnce('raw failure')
    fireEvent.click(switchButtons[0])
    expect(await screen.findByText('Could not switch account.')).toBeInTheDocument()

    mocks.setActiveAccountSession.mockResolvedValueOnce({ ok: true })
    mocks.purgeLocalAccountData.mockResolvedValueOnce(undefined)
    fireEvent.click(switchButtons[0])
    await waitFor(() => expect(reloadMock).toHaveBeenCalled())

    mocks.setActiveAccountSession.mockResolvedValueOnce({ ok: true })
    mocks.purgeLocalAccountData.mockRejectedValueOnce(new Error('purge failed'))
    fireEvent.click(switchButtons[0])
    expect(await screen.findByText('purge failed')).toBeInTheDocument()

    const revokePending = deferred<{ ok: boolean; error?: string }>()
    mocks.revokeDeviceAccount.mockReturnValueOnce(revokePending.promise)
    fireEvent.click(removeButtons[0])
    expect(removeButtons[0]).toBeDisabled()
    expect(removeButtons[0].querySelector('.animate-spin')).not.toBeNull()
    fireEvent.click(removeButtons[1])
    expect(mocks.revokeDeviceAccount).toHaveBeenCalledTimes(1)
    await act(async () => revokePending.resolve({ ok: false, error: 'Revoke denied' }))
    expect(await screen.findByText('Revoke denied')).toBeInTheDocument()

    mocks.revokeDeviceAccount.mockResolvedValueOnce({ ok: false })
    fireEvent.click(removeButtons[0])
    expect(await screen.findByText('Could not remove that session.')).toBeInTheDocument()

    mocks.revokeDeviceAccount.mockRejectedValueOnce(new Error('revoke boom'))
    fireEvent.click(removeButtons[0])
    expect(await screen.findByText('revoke boom')).toBeInTheDocument()

    mocks.revokeDeviceAccount.mockRejectedValueOnce('revoke raw')
    fireEvent.click(removeButtons[0])
    expect(await screen.findByText('Could not remove that session.')).toBeInTheDocument()

    const callsBefore = mocks.listDeviceAccounts.mock.calls.length
    mocks.revokeDeviceAccount.mockResolvedValueOnce({ ok: true })
    fireEvent.click(removeButtons[0])
    await waitFor(() =>
      expect(mocks.listDeviceAccounts.mock.calls.length).toBeGreaterThan(callsBefore),
    )
  })
})
