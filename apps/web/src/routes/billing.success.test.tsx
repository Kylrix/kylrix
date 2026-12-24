// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false, status: null as Record<string, unknown> | null },
  search: { sponsor: false },
  getBillingStatus: vi.fn(),
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/brand/Logo', () => ({
  Logo: ({ size }: { size: number }) => <span data-testid="logo" data-size={size} />,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ label, className }: { label?: string; className?: string }) => (
    <button type="button" className={className}>
      {label ?? 'Sign in'}
    </button>
  ),
}))

vi.mock('../server/billing', () => ({
  getBillingStatus: mocks.getBillingStatus,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './billing.success'

const status = (overrides: Record<string, unknown> = {}) => ({
  tier: 'pro',
  active: true,
  expiresAt: '2025-01-15T00:00:00.000Z',
  ...overrides,
})

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.loaderData = { signedIn: false, status: null }
  mocks.search = { sponsor: false }
  mocks.getBillingStatus.mockResolvedValue(null)
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('billing success route', () => {
  it('builds head, validates sponsor search, and loads billing status', async () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'subscription' })
    expect((Route as any).validateSearch({ sponsor: '1' })).toEqual({ sponsor: true })
    expect((Route as any).validateSearch({ sponsor: '0' })).toEqual({ sponsor: false })
    expect((Route as any).validateSearch({})).toEqual({ sponsor: false })

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: false, status: null })
    expect(mocks.getBillingStatus).not.toHaveBeenCalled()

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getBillingStatus.mockResolvedValueOnce(status())
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: true, status: status() })

    mocks.getBillingStatus.mockRejectedValueOnce(new Error('down'))
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: true, status: null })
  })

  it('renders sponsor, sign-in, active, and confirming states', () => {
    mocks.search = { sponsor: true }
    const sponsorRender = render(<RouteComponent />)
    expect(screen.getByText('Thank you for sponsoring')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to sponsors' })).toHaveAttribute(
      'href',
      '/sponsor',
    )
    expect(screen.getAllByRole('link', { name: 'Open workspace' })[1]).toHaveAttribute(
      'href',
      '/app',
    )
    sponsorRender.unmount()

    mocks.search = { sponsor: false }
    mocks.loaderData = { signedIn: false, status: null }
    render(<RouteComponent />)
    expect(screen.getByText('Sign in to confirm')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('renders active status with and without expiry and confirming state', () => {
    mocks.loaderData = { signedIn: true, status: status() }
    const active = render(<RouteComponent />)
    expect(screen.getByText("You're on pro")).toBeInTheDocument()
    expect(screen.getByText(/Current period ends/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Launch workspace' })).toHaveAttribute('href', '/app')
    active.unmount()

    mocks.loaderData = { signedIn: true, status: status({ expiresAt: null }) }
    const noExpiry = render(<RouteComponent />)
    expect(screen.queryByText(/Current period ends/)).not.toBeInTheDocument()
    noExpiry.unmount()

    mocks.loaderData = { signedIn: true, status: status({ active: false }) }
    render(<RouteComponent />)
    expect(screen.getByText('Confirming your payment')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Return to workspace' })).toHaveAttribute('href', '/app')
    expect(screen.getByRole('link', { name: 'View pricing' })).toHaveAttribute('href', '/pricing')
  })

  it('polls for payment confirmation and updates status', async () => {
    vi.useFakeTimers()
    mocks.loaderData = { signedIn: true, status: status({ active: false }) }
    mocks.getBillingStatus.mockResolvedValueOnce(status({ tier: 'teams' }))
    render(<RouteComponent />)
    expect(screen.getByText('Confirming your payment')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(5000)
      await flush()
    })
    expect(mocks.getBillingStatus).toHaveBeenCalledTimes(1)
    expect(screen.getByText("You're on teams")).toBeInTheDocument()

    // Polling stops once active.
    await act(async () => {
      vi.advanceTimersByTime(10000)
      await flush()
    })
    expect(mocks.getBillingStatus).toHaveBeenCalledTimes(1)
  })

  it('handles polling failures, empty results, max polls, and cancellation on unmount', async () => {
    vi.useFakeTimers()
    mocks.loaderData = { signedIn: true, status: null }
    mocks.getBillingStatus
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(null)
    const view = render(<RouteComponent />)

    await act(async () => {
      vi.advanceTimersByTime(5000)
      await flush()
    })
    await act(async () => {
      vi.advanceTimersByTime(5000)
      await flush()
    })
    expect(mocks.getBillingStatus).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Confirming your payment')).toBeInTheDocument()

    // Unmounting cancels an in-flight poll before it can update state.
    let resolvePending!: (value: unknown) => void
    mocks.getBillingStatus.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePending = resolve
      }),
    )
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    view.unmount()
    await act(async () => {
      resolvePending(status())
      await flush()
    })

    // After MAX_POLLS the interval clears without further fetches.
    mocks.getBillingStatus.mockReset()
    mocks.getBillingStatus.mockResolvedValue(null)
    render(<RouteComponent />)
    await act(async () => {
      vi.advanceTimersByTime(5000 * 30)
      await flush()
    })
    expect(mocks.getBillingStatus).toHaveBeenCalledTimes(24)
  })

  it('does not poll for sponsors, signed-out users, or active plans', async () => {
    vi.useFakeTimers()
    mocks.search = { sponsor: true }
    mocks.loaderData = { signedIn: true, status: null }
    const sponsor = render(<RouteComponent />)
    await act(async () => {
      vi.advanceTimersByTime(15000)
      await flush()
    })
    expect(mocks.getBillingStatus).not.toHaveBeenCalled()
    sponsor.unmount()

    mocks.search = { sponsor: false }
    mocks.loaderData = { signedIn: false, status: null }
    const signedOut = render(<RouteComponent />)
    await act(async () => {
      vi.advanceTimersByTime(15000)
      await flush()
    })
    expect(mocks.getBillingStatus).not.toHaveBeenCalled()
    signedOut.unmount()

    mocks.loaderData = { signedIn: true, status: status() }
    render(<RouteComponent />)
    await act(async () => {
      vi.advanceTimersByTime(15000)
      await flush()
    })
    expect(mocks.getBillingStatus).not.toHaveBeenCalled()
  })

  it('refreshes manually, disables while checking, and handles failures', async () => {
    mocks.loaderData = { signedIn: true, status: status({ active: false }) }
    let resolveCheck!: (value: unknown) => void
    mocks.getBillingStatus.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCheck = resolve
      }),
    )
    render(<RouteComponent />)
    const button = screen.getByRole('button', { name: 'Check again' })
    fireEvent.click(button)
    expect(button).toBeDisabled()

    await act(async () => {
      resolveCheck(status())
      await flush()
    })
    expect(screen.getByText("You're on pro")).toBeInTheDocument()

    // Confirming stays interactive when a refresh returns no status or fails.
    mocks.loaderData = { signedIn: true, status: status({ active: false }) }
    mocks.getBillingStatus.mockResolvedValueOnce(null)
    const noUpdate = render(<RouteComponent />)
    const check = noUpdate.getAllByRole('button', { name: 'Check again' })[0]
    await act(async () => {
      fireEvent.click(check)
      await flush()
    })
    expect(check).not.toBeDisabled()

    mocks.getBillingStatus.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      fireEvent.click(check)
      await flush()
    })
    expect(check).not.toBeDisabled()
  })
})
