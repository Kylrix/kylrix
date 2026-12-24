// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const RouteComponent = (Route as any).component

const mocks = vi.hoisted(() => ({
  search: {},
  loaderData: {} as {
    user: { id: string } | null
    options: Record<string, unknown>
    coupon: Record<string, unknown> | null
  },
  openLogin: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ kind: 'head', key })),
  getCurrentSession: vi.fn(),
  getBillingOptions: vi.fn(),
  inspectCoupon: vi.fn(),
  startCheckout: vi.fn(),
  location: { assign: vi.fn() },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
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

vi.mock('../server/billing/checkout', () => ({
  getBillingOptions: mocks.getBillingOptions,
  startCheckout: mocks.startCheckout,
}))

vi.mock('../server/billing/coupons', () => ({
  inspectCoupon: mocks.inspectCoupon,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

import { Route } from './billing.checkout'

const plans = [
  { ledgerKey: 'PRO', name: 'Pro', description: 'Pro features', priceUsd: 0 },
  { ledgerKey: 'PRO', name: 'Pro', description: 'Pro features', priceUsd: 12 },
  { ledgerKey: 'TEAMS', name: 'Teams', description: 'Team features', priceUsd: 60 },
]

const methods = [
  { id: 'CARD', label: 'Card', description: 'Pay with card' },
  { id: 'CRYPTO', label: 'Crypto', description: 'Pay with crypto' },
]

const options = (overrides: Record<string, unknown> = {}) => ({
  enabled: true,
  plans,
  methods,
  ...overrides,
})

const coupon = (overrides: Record<string, unknown> = {}) => ({
  ok: true,
  couponId: 'pass123',
  alreadyClaimed: false,
  requiresPayment: false,
  isLifetime: false,
  discountPercent: 20,
  months: 1,
  planId: 'PRO_MONTH',
  ...overrides,
})

const setView = (
  data: Partial<{
    user: { id: string } | null
    options: Record<string, unknown>
    coupon: Record<string, unknown> | null
  }> = {},
) => {
  mocks.loaderData = {
    user: { id: 'u1' },
    options: options(),
    coupon: null,
    ...data,
  }
}

const renderPage = (data?: Parameters<typeof setView>[0], search: Record<string, unknown> = {}) => {
  setView(data)
  mocks.search = search
  return render(<RouteComponent />)
}

const wait = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.search = {}
  mocks.location = { assign: vi.fn() }
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: mocks.location,
  })
  mocks.getCurrentSession.mockResolvedValue({ id: 'u1' })
  mocks.getBillingOptions.mockResolvedValue(options())
  mocks.inspectCoupon.mockResolvedValue(coupon())
  mocks.startCheckout.mockResolvedValue({ ok: true, url: 'https://pay.example/start' })
  setView()
})

describe('checkout loader, search, and head', () => {
  it('builds head, validates search, and derives loader deps', () => {
    expect((Route as any).head()).toEqual({ kind: 'head', key: 'checkout' })
    expect((Route as any).loaderDeps({ search: { couponId: 'pass123' } })).toEqual({
      couponId: 'pass123',
    })
    const validate = (Route as any).validateSearch as (search: Record<string, unknown>) => Record<string, unknown>
    expect(
      validate({
        planId: 'TEAMS',
        months: '12',
        method: 'CARD',
        giftRecipientId: 'u2',
        giftRecipientName: 'Ada',
        giftMessage: 'Enjoy',
        couponId: 'pass123',
        seats: '7',
      }),
    ).toEqual({
      planId: 'TEAMS',
      months: '12',
      method: 'CARD',
      giftRecipientId: 'u2',
      giftRecipientName: 'Ada',
      giftMessage: 'Enjoy',
      couponId: 'pass123',
      seats: '7',
    })
    expect(validate({ paymentMethod: 'CRYPTO' })).toEqual({
      planId: undefined,
      months: undefined,
      method: 'CRYPTO',
      giftRecipientId: undefined,
      giftRecipientName: undefined,
      giftMessage: undefined,
      couponId: undefined,
      seats: undefined,
    })
    expect(validate({ planId: 3, months: 12, method: null, paymentMethod: 1 })).toEqual({
      planId: undefined,
      months: undefined,
      method: undefined,
      giftRecipientId: undefined,
      giftRecipientName: undefined,
      giftMessage: undefined,
      couponId: undefined,
      seats: undefined,
    })
  })

  it('loads user, options, and optional coupon', async () => {
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getBillingOptions.mockResolvedValueOnce(options())
    mocks.inspectCoupon.mockResolvedValueOnce(coupon())
    await expect((Route as any).loader({ deps: { couponId: 'pass123' } })).resolves.toEqual({
      user: { id: 'u1' },
      options: options(),
      coupon: coupon(),
    })
    expect(mocks.inspectCoupon).toHaveBeenCalledWith({ data: { couponId: 'pass123' } })

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getBillingOptions.mockResolvedValueOnce(options())
    mocks.inspectCoupon.mockClear()
    await expect((Route as any).loader({ deps: {} })).resolves.toEqual({
      user: { id: 'u1' },
      options: options(),
      coupon: null,
    })
    expect(mocks.inspectCoupon).not.toHaveBeenCalled()

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.getBillingOptions.mockResolvedValueOnce(options())
    mocks.inspectCoupon.mockClear()
    await expect((Route as any).loader({ deps: { couponId: 'pass123' } })).resolves.toEqual({
      user: null,
      options: options(),
      coupon: null,
    })
    expect(mocks.inspectCoupon).not.toHaveBeenCalled()

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    mocks.getBillingOptions.mockResolvedValueOnce(options())
    mocks.inspectCoupon.mockRejectedValueOnce(new Error('bad coupon'))
    await expect((Route as any).loader({ deps: { couponId: 'bad' } })).resolves.toEqual({
      user: { id: 'u1' },
      options: options(),
      coupon: null,
    })
  })
})

describe('checkout page states', () => {
  it('shows unavailable and signed-out states', () => {
    const disabled = renderPage({ options: options({ enabled: false }) })
    expect(screen.getByText("Checkout isn't available here")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to pricing' })).toHaveAttribute('href', '/pricing')
    disabled.unmount()

    const noPlan = renderPage({ options: options({ plans: [] }) })
    expect(screen.getByText("Checkout isn't available here")).toBeInTheDocument()
    noPlan.unmount()

    const signedOut = renderPage({ user: null })
    expect(screen.getByText('Sign in to continue checkout')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in to continue' })).toBeInTheDocument()
    expect(
      screen.getByText((_, element) => element?.tagName === 'A' && element.textContent === 'Back to pricing'),
    ).toHaveAttribute('href', '/pricing')
    signedOut.unmount()

    renderPage({ coupon: { ok: false, error: 'expired pass' } })
    expect(screen.getByText("This pass can't be applied")).toBeInTheDocument()
    expect(screen.getByText('expired pass')).toBeInTheDocument()
  })

  it('renders pro checkout with billing period and method toggles', () => {
    const view = renderPage()
    expect(screen.getByText('Checkout')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pro plan' })).toBeInTheDocument()
    expect(screen.getByText('Pro features')).toBeInTheDocument()
    expect(screen.getByText('$12/mo')).toBeInTheDocument()
    expect(screen.getByText('Monthly')).toBeInTheDocument()
    expect(screen.getByText('Yearly')).toBeInTheDocument()
    expect(screen.getByText('Cancel any time')).toBeInTheDocument()
    expect(screen.getByText('12 months for 10.5 · save 12.5%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Monthly/ })).toHaveClass('border-[var(--ob-primary)]/60')
    expect(screen.getByRole('button', { name: /Yearly/ })).toHaveClass('bg-[var(--ob-canvas)]')
    expect(screen.getByText('Pro · 1 month')).toBeInTheDocument()
    expect(screen.getByText('$12.00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to secure checkout/ })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: /Yearly/ }))
    expect(screen.getByRole('button', { name: /Yearly/ })).toHaveClass(
      'border-[var(--ob-primary)]/60',
    )
    expect(screen.getByRole('button', { name: /Monthly/ })).toHaveClass(
      'bg-[var(--ob-canvas)]',
    )
    expect(screen.getByText('Pro · 12 months')).toBeInTheDocument()
    expect(screen.getByText('$126.00')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Monthly/ }))
    expect(screen.getByText('Pro · 1 month')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /Card/ })).toHaveClass('border-[var(--ob-primary)]/60')
    fireEvent.click(screen.getByRole('button', { name: /Crypto/ }))
    expect(screen.getByRole('button', { name: /Crypto/ })).toHaveClass(
      'border-[var(--ob-primary)]/60',
    )
    expect(screen.getByRole('button', { name: /Card/ })).toHaveClass('bg-[var(--ob-canvas)]')

    // Yearly search and CRYPTO with no coupon.
    view.unmount()
    const yearly = renderPage({}, { planId: 'pro_year', method: 'CRYPTO' })
    expect(screen.getByText('Pro · 12 months')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Crypto/ })).toHaveClass(
      'border-[var(--ob-primary)]/60',
    )
    const optionsArg = mocks.startCheckout
    expect(optionsArg).not.toHaveBeenCalled()
    yearly.unmount()

    // Requested method unavailable falls back to first method; invalid plan falls back to first paid plan.
    const fallback = renderPage(
      { options: options({ methods: [methods[1]] }) },
      { planId: 'missing_plan', method: 'CARD', months: '24' },
    )
    expect(screen.getByRole('heading', { name: 'Pro plan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Crypto/ })).toHaveClass(
      'border-[var(--ob-primary)]/60',
    )
    expect(screen.getByText('Pro · 12 months')).toBeInTheDocument()
    fallback.unmount()

    // Non-yearly search uses months parsing fallback when omitted.
    const monthly = renderPage({}, { planId: 'PRO_MONTH' })
    expect(screen.getByText('Pro · 1 month')).toBeInTheDocument()
    monthly.unmount()

    const crypto = renderPage({}, { method: 'CRYPTO' })
    expect(screen.getByRole('button', { name: /Crypto/ })).toHaveClass(
      'border-[var(--ob-primary)]/60',
    )
    crypto.unmount()

    // No payment methods: initial method is null and checkout action is disabled.
    renderPage({ options: options({ methods: [] }) })
    expect(screen.getByRole('button', { name: /Continue to secure checkout/ })).toBeDisabled()
  })

  it('renders gift checkout details', () => {
    const named = renderPage(
      {},
      {
        giftRecipientId: 'u2',
        giftRecipientName: 'Ada',
        giftMessage: 'Enjoy!',
      },
    )
    expect(screen.getByText('Gift checkout')).toBeInTheDocument()
    expect(screen.getByText('This is a gift for Ada. Message: “Enjoy!”')).toBeInTheDocument()
    named.unmount()

    const anonymous = renderPage({}, { giftRecipientId: 'u2' })
    expect(screen.getByText('This is a gift for u2.')).toBeInTheDocument()
    anonymous.unmount()
  })

  it('renders teams seats and updates seat counts', () => {
    renderPage({}, { planId: 'TEAMS', seats: '4', method: 'CRYPTO' })
    expect(screen.getByRole('heading', { name: 'Teams plan' })).toBeInTheDocument()
    expect(screen.getByText('from $60/mo')).toBeInTheDocument()
    expect(screen.getByText('5 seats')).toBeInTheDocument()
    expect(screen.getByText('Teams · 1 month · 5 seats')).toBeInTheDocument()
    expect(screen.getByText('$60 / month')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
    expect(screen.getByText('6 seats')).toBeInTheDocument()
    expect(screen.getByText('Teams · 1 month · 6 seats')).toBeInTheDocument()
    expect(screen.getByText('$60 base + 1 extra seat × $10/mo')).toBeInTheDocument()
    expect(screen.getAllByText('$70 / month')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
    expect(screen.getByText('7 seats')).toBeInTheDocument()
    expect(screen.getByText('$60 base + 2 extra seats × $10/mo')).toBeInTheDocument()
    expect(screen.getAllByText('$80 / month')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Remove a seat' }))
    expect(screen.getByText('6 seats')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove a seat' }))
    expect(screen.getByText('5 seats')).toBeInTheDocument()
  })

  it('renders applied discounted and lifetime coupons', () => {
    const withDiscount = renderPage(
      { coupon: coupon({ discountPercent: 50, months: 3, planId: 'PRO_MONTH' }) },
      { method: 'CRYPTO' },
    )
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent?.includes('Duration is fixed by your pass') === true,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('3 months')).toBeInTheDocument()
    expect(screen.getByText('Pass discount (50%)')).toBeInTheDocument()
    expect(screen.getByText('-$18.00')).toBeInTheDocument()
    expect(screen.getByText('$18.00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to secure checkout/ })).toBeInTheDocument()
    withDiscount.unmount()

    const lifetime = renderPage(
      {
        coupon: coupon({
          discountPercent: 100,
          months: 12,
          planId: 'TEAMS_YEAR',
          isLifetime: true,
        }),
      },
      { planId: 'TEAMS_YEAR', seats: '6' },
    )
    expect(screen.getByText('12 months')).toBeInTheDocument()
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent?.includes('(lifetime access)') === true,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Pass discount (100%)')).toBeInTheDocument()
    expect(screen.getByText('$0.00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Claim pass and activate/ })).toBeInTheDocument()
    expect(screen.queryByText('Team seats')).not.toBeInTheDocument()
    expect(screen.getByText('Teams · 12 months · 6 seats')).toBeInTheDocument()
    lifetime.unmount()

    const singleMonth = renderPage(
      { coupon: coupon({ discountPercent: 100, months: 1, planId: 'PRO_MONTH' }) },
      { method: 'CRYPTO' },
    )
    expect(screen.getByText('1 month')).toBeInTheDocument()
    expect(screen.getByText('Claim pass and activate')).toBeInTheDocument()
    singleMonth.unmount()
  })
})

describe('checkout submission', () => {
  it('submits monthly pro checkout and redirects on success', async () => {
    renderPage()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }))
    })
    expect(mocks.startCheckout).toHaveBeenCalledWith({
      data: {
        planId: 'PRO_MONTH',
        method: 'CARD',
        months: 1,
        seats: null,
        countryCode: 'US',
        couponId: null,
        giftRecipientId: null,
        giftRecipientName: null,
        giftMessage: null,
      },
    })
    expect(mocks.location.assign).toHaveBeenCalledWith('https://pay.example/start')
  })

  it('submits yearly teams checkout with gift and coupon fields', async () => {
    renderPage(
      { coupon: coupon({ discountPercent: 0, months: 12, planId: 'TEAMS_YEAR' }) },
      {
        planId: 'TEAMS_YEAR',
        method: 'CARD',
        seats: '6',
        couponId: 'pass123',
        giftRecipientId: 'u2',
        giftRecipientName: 'Ada',
        giftMessage: 'Enjoy',
      },
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }))
    })
    expect(mocks.startCheckout).toHaveBeenCalledWith({
      data: {
        planId: 'TEAMS_YEAR',
        method: 'CARD',
        months: 12,
        seats: 6,
        countryCode: 'US',
        couponId: 'pass123',
        giftRecipientId: 'u2',
        giftRecipientName: 'Ada',
        giftMessage: 'Enjoy',
      },
    })
  })

  it('opens login and shows server errors when checkout cannot start', async () => {
    const view = renderPage()
    mocks.startCheckout.mockResolvedValueOnce({
      ok: false,
      authRequired: true,
      error: 'Please sign in again',
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }))
    })
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Please sign in again')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to secure checkout/ })).toBeEnabled()
    view.unmount()
    mocks.openLogin.mockClear()

    const noAuth = renderPage()
    mocks.startCheckout.mockResolvedValueOnce({
      ok: false,
      authRequired: false,
      error: 'Payments disabled',
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }))
    })
    expect(mocks.openLogin).not.toHaveBeenCalled()
    expect(screen.getByText('Payments disabled')).toBeInTheDocument()
    noAuth.unmount()

    renderPage()
    mocks.startCheckout.mockRejectedValueOnce(new Error('network'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Continue to secure checkout/ }))
    })
    expect(
      screen.getByText('Could not reach the payment provider. Please try again.'),
    ).toBeInTheDocument()
  })

  it('shows pending checkout state and guards concurrent clicks', async () => {
    let resolveCheckout!: (value: Record<string, unknown>) => void
    mocks.startCheckout.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCheckout = resolve
      }),
    )
    renderPage()
    const button = screen.getByRole('button', { name: /Continue to secure checkout/ })
    act(() => {
      button.click()
      button.click()
    })
    expect(mocks.startCheckout).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Opening secure checkout/ })).toBeDisabled()
    await act(async () => {
      resolveCheckout({ ok: true, url: 'https://pay.example/done' })
      await wait()
    })
    expect(mocks.location.assign).toHaveBeenCalledWith('https://pay.example/done')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Continue to secure checkout/ })).toBeEnabled(),
    )
  })

  it('ignores checkout clicks when no method is available', async () => {
    renderPage({ options: options({ methods: [] }) })
    const button = screen.getByRole('button', { name: /Continue to secure checkout/ })
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wait()
    expect(mocks.startCheckout).not.toHaveBeenCalled()
  })
})
