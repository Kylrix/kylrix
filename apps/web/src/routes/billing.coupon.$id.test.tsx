// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  params: { id: 'pass123' },
  loaderData: { user: { id: 'u1' } as { id: string } | null, coupon: null as Record<string, unknown> | null },
  navigate: vi.fn(),
  openLogin: vi.fn(),
  staticPageHead: vi.fn((key: string, path?: string) => ({ key, path })),
  inspectCoupon: vi.fn(),
  claimCoupon: vi.fn(),
  getCurrentSession: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useParams: () => mocks.params,
    useLoaderData: () => mocks.loaderData,
  }),
  Link: ({
    to,
    children,
    ...rest
  }: {
    to: string
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate,
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../components/brand/Logo', () => ({
  Logo: () => <div data-testid="logo" />,
}))

vi.mock('../components/auth/SignInButton', () => ({
  SignInButton: ({ label }: { label?: string }) => (
    <button type="button">{label ?? 'Sign in'}</button>
  ),
}))

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../server/billing/coupons', () => ({
  claimCoupon: mocks.claimCoupon,
  inspectCoupon: mocks.inspectCoupon,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './billing.coupon.$id'

const offer = (overrides: Record<string, unknown> = {}) => ({
  ok: true,
  couponId: 'pass123',
  alreadyClaimed: false,
  isLifetime: false,
  discountPercent: 20,
  months: 1,
  planId: 'PRO_MONTH',
  ...overrides,
})

const errorCoupon = (error: string) => ({ ok: false, error })

const renderWithCoupon = (coupon: Record<string, unknown> | null) => {
  mocks.loaderData = { user: { id: 'u1' }, coupon }
  return render(<RouteComponent />)
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.params = { id: 'pass123' }
  mocks.loaderData = { user: { id: 'u1' }, coupon: null }
  mocks.navigate.mockResolvedValue(undefined)
  mocks.inspectCoupon.mockResolvedValue(offer())
  mocks.claimCoupon.mockResolvedValue({
    ok: true,
    requiresPayment: false,
    planId: 'PRO_MONTH',
    months: 1,
    couponId: 'pass123',
  })
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
})

describe('coupon loader and head', () => {
  it('loads user and inspects coupon only when signed in', async () => {
    expect((Route as any).head({ params: { id: 'abc' } })).toEqual({
      key: 'coupon',
      path: '/billing/coupon/abc',
    })

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    await expect((Route as any).loader({ params: { id: 'abc' } })).resolves.toEqual({
      user: null,
      coupon: null,
    })
    expect(mocks.inspectCoupon).not.toHaveBeenCalled()

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.inspectCoupon.mockResolvedValueOnce(offer())
    await expect((Route as any).loader({ params: { id: 'abc' } })).resolves.toEqual({
      user: { id: 'u1' },
      coupon: offer(),
    })
    expect(mocks.inspectCoupon).toHaveBeenCalledWith({ data: { couponId: 'abc' } })

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.inspectCoupon.mockRejectedValueOnce(new Error('not found'))
    await expect((Route as any).loader({ params: { id: 'abc' } })).resolves.toEqual({
      user: { id: 'u1' },
      coupon: null,
    })
  })
})

describe('coupon page states', () => {
  it('shows signed-out state and opens the login drawer', () => {
    mocks.loaderData = { user: null, coupon: null }
    render(<RouteComponent />)
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Sign in to claim')).toBeInTheDocument()
    expect(screen.getByText('pass123')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in to redeem' })).toBeInTheDocument()
  })

  it('does not open the login drawer for signed-in users', () => {
    renderWithCoupon(offer())
    expect(mocks.openLogin).not.toHaveBeenCalled()
  })

  it('shows already applied state', () => {
    renderWithCoupon(offer({ alreadyClaimed: true }))
    expect(screen.getByText('Already applied')).toBeInTheDocument()
    expect(screen.getByText('Pass active')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View subscription/ })).toHaveAttribute(
      'href',
      '/billing/success',
    )
  })

  it('shows error state, friendly messages, and another code entry', () => {
    const cases: Array<[string, string]> = [
      ['not found', 'This pass code could not be found. Check the link or try another code.'],
      ['no pass code', 'This pass code could not be found. Check the link or try another code.'],
      ['no longer valid', 'This pass has expired or is no longer active.'],
      ['expired', 'This pass has expired or is no longer active.'],
      ['depleted', 'This pass has expired or is no longer active.'],
      ['revoked', 'This pass has expired or is no longer active.'],
      ['limit reached', 'This pass has already reached its maximum redemptions.'],
      ['reserved', 'This pass is reserved for a specific account.'],
      ['another account', 'This pass is reserved for a specific account.'],
      ['authentication', 'Please sign in to claim this pass.'],
      ['unknown', 'This pass is currently unavailable. Verify the link or try another code.'],
    ]
    for (const [error, expected] of cases) {
      const view = renderWithCoupon(errorCoupon(error))
      expect(screen.getByText('Pass unavailable')).toBeInTheDocument()
      expect(screen.getByText(expected)).toBeInTheDocument()
      view.unmount()
    }

    renderWithCoupon(null)
    expect(screen.getByText('This pass is no longer active.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled()
    const input = screen.getByPlaceholderText('Enter code') as HTMLInputElement
    expect(input).toHaveValue('pass123')

    fireEvent.change(input, { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mocks.navigate).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '  next-code  ' } })
    fireEvent.keyDown(input, { key: 'a' })
    expect(mocks.navigate).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/coupon/$id',
      params: { id: 'next-code' },
    })
    mocks.navigate.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/coupon/$id',
      params: { id: 'next-code' },
    })
  })

  it('renders lifetime, free, and discounted ready offers', () => {
    const lifetime = renderWithCoupon(
      offer({
        isLifetime: true,
        discountPercent: 100,
        months: 12,
        planId: 'TEAMS_YEAR',
      }),
    )
    expect(screen.getByText('Lifetime access')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lifetime access pass' })).toBeInTheDocument()
    expect(screen.getByText('Claim permanent access with no renewals.')).toBeInTheDocument()
    expect(screen.getByText('Permanent')).toBeInTheDocument()
    expect(screen.getByText('TEAMS YEAR')).toBeInTheDocument()
    expect(screen.getByText('100% free')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Redeem pass/ })).toBeInTheDocument()
    lifetime.unmount()

    const freeMonths = renderWithCoupon(
      offer({
        isLifetime: false,
        discountPercent: 100,
        months: 2,
        planId: 'PRO_MONTH',
      }),
    )
    expect(screen.getByText('Valid pass')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Free access pass' })).toBeInTheDocument()
    expect(screen.getByText('Claim 2 months of paid access for free.')).toBeInTheDocument()
    expect(screen.getByText('2 months')).toBeInTheDocument()
    expect(screen.getByText('PRO MONTH')).toBeInTheDocument()
    freeMonths.unmount()

    const freeMonth = renderWithCoupon(
      offer({
        isLifetime: false,
        discountPercent: 100,
        months: 1,
        planId: 'PRO_MONTH',
      }),
    )
    expect(screen.getByText('Claim 1 month of paid access for free.')).toBeInTheDocument()
    expect(screen.getByText('1 month')).toBeInTheDocument()
    freeMonth.unmount()

    renderWithCoupon(
      offer({
        isLifetime: false,
        discountPercent: 25,
        months: 1,
        planId: 'PRO_MONTH',
      }),
    )
    expect(screen.getByRole('heading', { name: '25% off' })).toBeInTheDocument()
    expect(screen.getByText('Apply 25% off your pro plan.')).toBeInTheDocument()
    expect(screen.getAllByText('25% off')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /Apply to checkout/ })).toBeInTheDocument()
    expect(screen.getByText('Cancel and return to settings').closest('a')).toHaveAttribute(
      'href',
      '/settings',
    )
  })
})

describe('coupon claiming', () => {
  it('navigates to checkout when payment is required', async () => {
    mocks.claimCoupon.mockResolvedValueOnce({
      ok: true,
      requiresPayment: true,
      planId: 'TEAMS_MONTH',
      months: 12,
      couponId: 'pass123',
    })
    renderWithCoupon(offer({ discountPercent: 50, months: 12, planId: 'TEAMS_MONTH' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Apply to checkout/ }))
    })
    expect(mocks.claimCoupon).toHaveBeenCalledWith({ data: { couponId: 'pass123' } })
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/checkout',
      search: { planId: 'TEAMS_MONTH', months: '12', couponId: 'pass123' },
    })
    expect(screen.getByRole('button', { name: /Apply to checkout/ })).not.toBeDisabled()
  })

  it('navigates to success when payment is not required', async () => {
    renderWithCoupon(offer({ discountPercent: 100, months: 3 }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Redeem pass/ }))
    })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/billing/success' })
  })

  it('shows claim errors and network failures', async () => {
    const view = renderWithCoupon(offer())
    mocks.claimCoupon.mockResolvedValueOnce({ ok: false, error: 'limit reached' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Apply to checkout/ }))
    })
    expect(screen.getByText('Pass unavailable')).toBeInTheDocument()
    expect(
      screen.getByText('This pass has already reached its maximum redemptions.'),
    ).toBeInTheDocument()
    view.unmount()

    renderWithCoupon(offer())
    mocks.claimCoupon.mockRejectedValueOnce(new Error('network'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Apply to checkout/ }))
    })
    expect(
      screen.getByText('We could not reach the billing service. Please try again.'),
    ).toBeInTheDocument()
  })

  it('ignores concurrent claim attempts while a claim is pending', async () => {
    let resolveClaim!: (value: Record<string, unknown>) => void
    mocks.claimCoupon.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveClaim = resolve
      }),
    )
    renderWithCoupon(offer())
    const button = screen.getByRole('button', { name: /Apply to checkout/ })
    act(() => {
      button.click()
      button.click()
    })
    expect(mocks.claimCoupon).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Applying pass/ })).toBeDisabled()
    await act(async () => {
      resolveClaim({
        ok: true,
        requiresPayment: false,
        planId: 'PRO_MONTH',
        months: 1,
        couponId: 'pass123',
      })
      await Promise.resolve()
    })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/billing/success' })
  })
})
