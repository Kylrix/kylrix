// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { SessionUser } from '../../server/session'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: (result?: unknown) => void }) => ReactNode
  },
  api: { close: vi.fn() },
  onClose: vi.fn(),
  onOpenWorkspaces: vi.fn(),
  signOutAndReset: vi.fn(),
  getBillingStatus: vi.fn(),
  getMyProfileDetails: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search,
    onClick,
    children,
    ...rest
  }: {
    to: string
    params?: { username?: string }
    search?: Record<string, string>
    onClick?: () => void
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a
      href={to.replace('$username', params?.username ?? '')}
      data-search={search ? JSON.stringify(search) : undefined}
      onClick={onClick}
      {...rest}
    >
      {children}
    </a>
  ),
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: ({
    fallback,
    pro,
  }: {
    fallback: string
    pro?: boolean
  }) => (
    <div data-testid="avatar" data-pro={String(Boolean(pro))}>
      {fallback}
    </div>
  ),
}))

vi.mock('../settings/AccountSwitcher', () => ({
  AccountSwitcher: ({ compact }: { compact?: boolean }) => (
    <div data-testid="account-switcher" data-compact={String(compact)} />
  ),
}))

vi.mock('../../lib/multi-account', () => ({
  signOutAndReset: mocks.signOutAndReset,
}))

vi.mock('../../server/billing', () => ({
  getBillingStatus: mocks.getBillingStatus,
}))

vi.mock('../../server/profiles', () => ({
  getMyProfileDetails: mocks.getMyProfileDetails,
}))

import { ProfilePanel } from './ProfilePanel'

const user = (overrides: Partial<SessionUser> = {}): SessionUser =>
  ({
    id: 'user-1',
    name: 'Alice Example',
    email: 'alice@example.com',
    username: 'alice',
    image: null,
    ...overrides,
  }) as SessionUser

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const renderPanel = (sessionUser: SessionUser | null) => {
  const view = render(
    <ProfilePanel
      open
      onClose={mocks.onClose}
      user={sessionUser}
      onOpenWorkspaces={mocks.onOpenWorkspaces}
    />,
  )
  const panel = mocks.panelConfig!
  const content = render(
    <>
      {panel.render({
        close: (result?: unknown) => {
          mocks.api.close(result)
        },
      })}
    </>,
  )
  return { view, content }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.writeText.mockResolvedValue(undefined)
  mocks.signOutAndReset.mockResolvedValue(undefined)
  mocks.getMyProfileDetails.mockResolvedValue({ displayName: 'Alice' })
  mocks.getBillingStatus.mockResolvedValue({ tier: 'FREE' })
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ProfilePanel', () => {
  it('shows the signed-out prompt', () => {
    renderPanel(null)
    expect(mocks.panelConfig).toMatchObject({
      key: 'profile',
      width: 380,
      presentation: 'top',
      mobileHeight: 58,
    })
    expect(
      screen.getByText('Sign in from the Sync button to load your account.'),
    ).toBeInTheDocument()
    expect(mocks.getMyProfileDetails).not.toHaveBeenCalled()
  })

  it('renders account details, copies handle and referral, and performs actions', async () => {
    vi.useFakeTimers()
    renderPanel(user({ username: '@@alice' }))
    await flush()

    expect(mocks.getMyProfileDetails).toHaveBeenCalledTimes(1)
    expect(mocks.getBillingStatus).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('avatar')).toHaveTextContent('A')
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-pro', 'false')
    expect(screen.getByText('@alice')).toBeInTheDocument()
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('FREE PLAN')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Sync/ })).toHaveAttribute('href', '/pricing')
    expect(screen.getByRole('link', { name: 'View your profile' })).toHaveAttribute(
      'href',
      '/u/alice',
    )
    expect(screen.getByTestId('account-switcher')).toHaveAttribute('data-compact', 'true')

    await act(async () => {
      fireEvent.click(screen.getByTitle('Click to copy handle'))
      await Promise.resolve()
    })
    expect(mocks.writeText).toHaveBeenCalledWith('@alice')
    expect(screen.getByTitle('Click to copy handle').querySelector('svg')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByTitle('Click to copy handle').textContent).toBe('@alice')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy/ }))
      await Promise.resolve()
    })
    expect(mocks.writeText).toHaveBeenLastCalledWith(
      `${window.location.origin}/?ref=u_alice`,
    )
    expect(screen.getByText('Copied')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByText('Copy')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Switch workspace/ }))
    expect(mocks.onOpenWorkspaces).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    fireEvent.click(screen.getByRole('link', { name: 'View your profile' }))
    fireEvent.click(screen.getByRole('link', { name: /Sync/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Close profile' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(4)
    expect(mocks.onClose).toHaveBeenCalledTimes(4)

    fireEvent.click(screen.getByRole('button', { name: /Sign out/ }))
    expect(mocks.api.close).toHaveBeenCalledTimes(5)
    expect(mocks.signOutAndReset).toHaveBeenCalledTimes(1)
  })

  it('handles missing usernames, fallback labels, pro tier, and clipboard failures', async () => {
    mocks.getMyProfileDetails.mockResolvedValue({ displayName: 'Display Label' })
    mocks.getBillingStatus.mockResolvedValue({ tier: 'PRO' })
    mocks.writeText.mockRejectedValue(new Error('blocked'))
    renderPanel(user({ id: 'u-9', username: null, name: 'Fallback Name' }))
    await flush()

    expect(screen.getByText('Display Label')).toBeInTheDocument()
    expect(screen.getByText('PRO PLAN')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Sync/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Claim @name/ })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(screen.queryByRole('link', { name: 'View your profile' })).not.toBeInTheDocument()
    expect(screen.getByText(`${window.location.host}/?ref=id_u-9`)).toBeInTheDocument()
    expect(screen.getByTestId('avatar')).toHaveAttribute('data-pro', 'true')

    await act(async () => {
      fireEvent.click(screen.getByTitle('Click to copy handle'))
      fireEvent.click(screen.getByRole('button', { name: /Copy/ }))
      await Promise.resolve()
    })
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: /Claim @name/ }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
  })

  it('uses user name, account fallback, unknown tier, and rejected profile calls', async () => {
    mocks.getMyProfileDetails.mockRejectedValue(new Error('profile'))
    mocks.getBillingStatus.mockRejectedValue(new Error('billing'))
    const first = renderPanel(user({ username: null, name: 'Only Name', id: 'id-2' }))
    await flush()
    expect(screen.getByText('Only Name')).toBeInTheDocument()
    expect(screen.getByText('FREE PLAN')).toBeInTheDocument()
    expect(screen.getByText(`${window.location.host}/?ref=id_id-2`)).toBeInTheDocument()
    first.content.unmount()
    first.view.unmount()

    mocks.getMyProfileDetails.mockResolvedValue({ displayName: null })
    mocks.getBillingStatus.mockResolvedValue({ tier: 'CUSTOM' })
    const second = renderPanel(user({ username: null, name: '', id: 'id-3' }))
    await flush()
    expect(screen.getByText('Account')).toBeInTheDocument()
    expect(screen.getByText('CUSTOM PLAN')).toBeInTheDocument()
    expect(screen.getByTestId('avatar')).toHaveTextContent('U')
    second.content.unmount()
    second.view.unmount()

    mocks.getMyProfileDetails.mockResolvedValue({ displayName: 'alice' })
    mocks.getBillingStatus.mockResolvedValue({ tier: 'TEAMS' })
    const third = renderPanel(user({ username: 'alice', name: 'Alice Example' }))
    await flush()
    expect(screen.getByText('TEAMS PLAN')).toBeInTheDocument()
    expect(screen.getByText('@alice')).toBeInTheDocument()
    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
    third.content.unmount()
    third.view.unmount()

    mocks.getMyProfileDetails.mockResolvedValue({ displayName: null })
    mocks.getBillingStatus.mockResolvedValue({ tier: 'FREE' })
    renderPanel(user({ username: 'alice', name: '', id: 'id-4' }))
    await flush()
    expect(screen.getByText('@alice')).toBeInTheDocument()
    expect(screen.getByText('FREE PLAN')).toBeInTheDocument()
  })

  it('cancels pending profile updates on unmount', async () => {
    let resolveProfile!: (value: { displayName: string }) => void
    let resolveBilling!: (value: { tier: string }) => void
    mocks.getMyProfileDetails.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveProfile = resolve
        }),
    )
    mocks.getBillingStatus.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBilling = resolve
        }),
    )
    const { view, content } = renderPanel(user())
    content.unmount()
    view.unmount()
    resolveProfile({ displayName: 'Late' })
    resolveBilling({ tier: 'PRO' })
    await flush()
    expect(mocks.getMyProfileDetails).toHaveBeenCalledTimes(1)
  })

  it('keeps a newer copy state when an older timer fires', async () => {
    vi.useFakeTimers()
    renderPanel(user({ username: 'alice' }))
    await flush()
    const handle = screen.getByTitle('Click to copy handle')
    const referral = screen.getByRole('button', { name: /Copy/ })

    await act(async () => {
      fireEvent.click(handle)
      fireEvent.click(referral)
      await Promise.resolve()
    })
    expect(screen.getByText('Copied')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByText('Copy')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(referral)
      fireEvent.click(handle)
      await Promise.resolve()
    })
    expect(screen.getByText('Copy')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByText('Copy')).toBeInTheDocument()
  })
})
