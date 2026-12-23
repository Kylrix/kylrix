// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { BillingStatus } from '../../server/api-v1'
import type { ContributorOverview } from '../../server/contributors'
import type { MyCoupon } from '../../server/billing/coupons'

const mocks = vi.hoisted(() => ({
  cachedRows: [] as ContributorOverview[],
  cachedKeys: [] as string[],
  profileOwnContributorCacheKey: vi.fn((userId: string) => `contributor:${userId}`),
  writeCachedOwnContributor: vi.fn(),
  listMyCoupons: vi.fn(),
  getMyContributorOverview: vi.fn(),
  formatDateLabel: vi.fn((value: string | null | undefined) => `fmt(${value ?? ''})`),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string
    params?: Record<string, string>
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to.replace('$id', params?.id ?? '')} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../../server/billing/coupons', () => ({
  listMyCoupons: mocks.listMyCoupons,
}))

vi.mock('../../server/contributors', () => ({
  getMyContributorOverview: mocks.getMyContributorOverview,
}))

vi.mock('../../lib/local-first/hooks', () => ({
  useCachedRows: (key: string) => {
    mocks.cachedKeys.push(key)
    return mocks.cachedRows
  },
}))

vi.mock('../../lib/local-first/profile-cache', () => ({
  profileOwnContributorCacheKey: mocks.profileOwnContributorCacheKey,
  writeCachedOwnContributor: mocks.writeCachedOwnContributor,
}))

vi.mock('../../lib/format', () => ({
  formatDateLabel: mocks.formatDateLabel,
}))

vi.mock('../auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button type="button" className={className}>
      Sign in
    </button>
  ),
}))

vi.mock('./GiftProSidebar', () => ({
  GiftProSidebar: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <div data-testid="gift-open">
        <button type="button" onClick={onClose}>
          close-gift
        </button>
      </div>
    ) : null,
}))

import { BillingPanel } from './BillingPanel'

const DAY_MS = 86_400_000

const billing = (overrides: Record<string, unknown> = {}): BillingStatus =>
  ({
    authenticated: true,
    userId: 'user-1',
    active: false,
    isPro: false,
    tier: 'FREE',
    seats: null,
    expiresAt: null,
    source: 'none',
    features: {},
    transactions: [],
    ...overrides,
  }) as unknown as BillingStatus

const contributor = (overrides: Partial<ContributorOverview> = {}): ContributorOverview => ({
  isContributor: true,
  githubUsername: 'octo',
  recentCommits: [],
  graceEndsAt: null,
  checkedAt: null,
  ...overrides,
})

const coupon = (overrides: Partial<MyCoupon> = {}): MyCoupon => ({
  couponId: 'launch',
  title: 'Launch',
  discountPercent: 25,
  months: 1,
  planId: 'PRO_MONTH',
  isLifetime: false,
  createdAt: '2025-02-03T00:00:00.000Z',
  expiresAt: null,
  ...overrides,
})

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.cachedRows = []
  mocks.cachedKeys = []
  mocks.writeCachedOwnContributor.mockResolvedValue(undefined)
  mocks.listMyCoupons.mockResolvedValue([])
  mocks.getMyContributorOverview.mockResolvedValue(null)
})

describe('BillingPanel', () => {
  it('renders offline and signed-out billing states', () => {
    const signedIn = render(<BillingPanel billing={null} signedIn />)
    expect(
      screen.getByText('Billing is unavailable offline. Reconnect to check your plan.'),
    ).toBeInTheDocument()
    expect(mocks.cachedKeys.at(-1)).toBe('profile:contributor:own:anonymous')
    signedIn.unmount()

    render(<BillingPanel billing={null} signedIn={false} />)
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText(/to view your plan and coupons/)).toBeInTheDocument()
  })

  it('renders the free plan, coupons, gifts, and transactions', async () => {
    mocks.listMyCoupons.mockResolvedValue([
      coupon(),
      coupon({
        couponId: 'lifetime',
        title: '',
        discountPercent: 100,
        months: 12,
        isLifetime: true,
        createdAt: null,
      }),
      coupon({ couponId: 'team', title: 'Team', discountPercent: 10, months: 3, createdAt: null }),
    ])
    render(
      <BillingPanel
        signedIn
        billing={billing({
          tier: 'free',
          userId: 'u1',
          expiresAt: '2025-12-31T00:00:00.000Z',
          transactions: [
            {
              id: 'tx1',
              plan: 'PRO_MONTH',
              amountUsd: '$12.00',
              status: 'completed',
              provider: 'crypto',
              createdAt: '2025-03-01T00:00:00.000Z',
            },
            {
              id: 'tx2',
              plan: 'TEAMS_MONTH',
              amountUsd: '$60.00',
              status: 'pending',
              provider: '',
              createdAt: null,
            },
          ],
        })}
      />,
    )
    await flush()

    expect(screen.getByText('FREE PLAN')).toBeInTheDocument()
    expect(screen.getByText('Free forever')).toBeInTheDocument()
    expect(screen.getByText('Active until fmt(2025-12-31T00:00:00.000Z)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Upgrade/ })).toHaveAttribute('href', '/pricing')
    expect(screen.getByText('Free Plan (Active)')).toBeInTheDocument()
    expect(screen.getByText('Choose Pro')).toBeInTheDocument()
    expect(screen.getByText('Choose Teams')).toBeInTheDocument()
    expect(mocks.listMyCoupons).toHaveBeenCalledTimes(1)
    expect(mocks.getMyContributorOverview).not.toHaveBeenCalled()

    expect(screen.getByText('Launch')).toBeInTheDocument()
    expect(screen.getByText('25% Off · 1 Month')).toBeInTheDocument()
    expect(screen.getByText('Issued fmt(2025-02-03T00:00:00.000Z)')).toBeInTheDocument()
    expect(screen.getByText('lifetime')).toBeInTheDocument()
    expect(screen.getByText('100% Off · Lifetime')).toBeInTheDocument()
    expect(screen.getByText('10% Off · 3 Months')).toBeInTheDocument()
    expect(document.querySelector('a[href="/billing/coupon/team"]')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Gift Pro Access/ }))
    expect(screen.getByTestId('gift-open')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'close-gift' }))
    expect(screen.queryByTestId('gift-open')).not.toBeInTheDocument()

    expect(
      screen.getByText('PRO_MONTH · crypto · fmt(2025-03-01T00:00:00.000Z)'),
    ).toBeInTheDocument()
    expect(screen.getByText('TEAMS_MONTH')).toBeInTheDocument()
    expect(screen.getByText('completed')).toBeInTheDocument()
    expect(screen.getByText('pending')).toBeInTheDocument()
    expect(screen.getByText('$12.00')).toBeInTheDocument()
  })

  it('renders paid tiers with the right labels, pricing, and links', async () => {
    const cases: Array<[Record<string, unknown>, string, string, string]> = [
      [{ tier: 'PRO', expiresAt: '2026-01-01T00:00:00.000Z' }, 'PRO PLAN', '$12/mo', 'Active until fmt(2026-01-01T00:00:00.000Z)'],
      [{ tier: 'TEAMS' }, 'TEAMS PLAN', '$60/mo · 5 seats total incl. owner · +$10/mo per extra seat', ''],
      [{ tier: 'ORG' }, 'ORGANIZATION PLAN', 'Custom pricing', ''],
      [{ tier: 'LIFETIME', expiresAt: '2026-01-01T00:00:00.000Z' }, 'LIFETIME PLAN', 'One-time payment', ''],
      [{ tier: 'CUSTOM' }, 'FREE PLAN', 'Free forever', ''],
      [{ tier: 'contributor', userId: '' }, 'CONTRIBUTOR PLAN', 'Free Pro While Active · Merged PR in past 30 days', ''],
    ]
    for (const [overrides, planLabel, priceLine, expiresText] of cases) {
      if (overrides.userId === '') {
        mocks.cachedRows = []
      }
      const mounted = render(
        <BillingPanel signedIn billing={billing({ userId: 'user-1', ...overrides })} />,
      )
      await flush()
      expect(screen.getByText(planLabel)).toBeInTheDocument()
      expect(screen.getByText(priceLine)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'View plans' })).toHaveAttribute('href', '/pricing')
      expect(screen.queryByRole('link', { name: /Upgrade/ })).not.toBeInTheDocument()
      if (expiresText) {
        expect(screen.getByText(expiresText)).toBeInTheDocument()
      } else {
        expect(screen.queryByText(/Active until/)).not.toBeInTheDocument()
      }
      mounted.unmount()
    }
  })

  it('renders contributor commits, github handle, and refresh countdown', async () => {
    const future = new Date(Date.now() + 1.5 * DAY_MS).toISOString()
    const data = contributor({
      githubUsername: 'octo',
      recentCommits: [
        {
          sha: 'abc123',
          message: 'Fix billing tests',
          url: 'https://github.com/Kylrix/kylrix/commit/abc123',
          date: '2025-04-02T00:00:00.000Z',
        },
      ],
      graceEndsAt: future,
    })
    mocks.cachedRows = [data]
    mocks.getMyContributorOverview.mockResolvedValue(data)
    render(<BillingPanel signedIn billing={billing({ tier: 'CONTRIBUTOR', userId: 'u2' })} />)
    await flush()

    expect(screen.getByText('@octo')).toBeInTheDocument()
    expect(screen.getByText('Fix billing tests')).toBeInTheDocument()
    expect(screen.getByText('Kylrix/kylrix · fmt(2025-04-02T00:00:00.000Z)')).toBeInTheDocument()
    expect(screen.getByText('abc123')).toBeInTheDocument()
    expect(screen.getByText('Refreshes in 2d')).toBeInTheDocument()
    expect(mocks.writeCachedOwnContributor).toHaveBeenCalledWith('u2', data)
    expect(mocks.cachedKeys.at(-1)).toBe('contributor:u2')
  })

  it('shows loading commits then empty state and tolerates cache write failures', async () => {
    let resolveOverview!: (value: ContributorOverview) => void
    mocks.getMyContributorOverview.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOverview = resolve
        }),
    )
    const overview = contributor({ githubUsername: 'octo', recentCommits: [] })
    mocks.writeCachedOwnContributor.mockRejectedValueOnce(new Error('cache failed'))
    render(<BillingPanel signedIn billing={billing({ tier: 'CONTRIBUTOR', userId: 'u3' })} />)
    expect(screen.getByText('Loading your latest commits…')).toBeInTheDocument()

    await act(async () => {
      resolveOverview(overview)
      await Promise.resolve()
      await Promise.resolve()
    })
    await flush()
    expect(screen.queryByText('Loading your latest commits…')).not.toBeInTheDocument()
    expect(
      screen.getByText('Connect GitHub under Connected Apps to show your commits on Kylrix/kylrix.'),
    ).toBeInTheDocument()
    expect(mocks.writeCachedOwnContributor).toHaveBeenCalledWith('u3', overview)
  })

  it('renders empty commits with github username, due refresh, and invalid grace dates', async () => {
    mocks.cachedRows = [
      contributor({
        githubUsername: 'octo',
        recentCommits: [],
        graceEndsAt: new Date(Date.now() - DAY_MS).toISOString(),
      }),
    ]
    mocks.getMyContributorOverview.mockResolvedValueOnce(null)
    const first = render(
      <BillingPanel signedIn billing={billing({ tier: 'CONTRIBUTOR', userId: 'u4' })} />,
    )
    await flush()
    expect(screen.getByText('@octo')).toBeInTheDocument()
    expect(screen.getByText('No recent commits on the run branch yet.')).toBeInTheDocument()
    expect(screen.getByText('Refresh due soon')).toBeInTheDocument()
    expect(mocks.writeCachedOwnContributor).not.toHaveBeenCalled()
    first.unmount()

    mocks.cachedRows = [
      contributor({
        githubUsername: null,
        recentCommits: [],
        graceEndsAt: 'not-a-date',
      }),
    ]
    mocks.getMyContributorOverview.mockRejectedValueOnce(new Error('github down'))
    const second = render(
      <BillingPanel signedIn billing={billing({ tier: 'CONTRIBUTOR', userId: 'u5' })} />,
    )
    await flush()
    expect(
      screen.getByText('Connect GitHub under Connected Apps to show your commits on Kylrix/kylrix.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Refreshes|Refresh due/)).not.toBeInTheDocument()
    second.unmount()
  })

  it('cancels contributor updates after unmount', async () => {
    let resolveOverview!: (value: ContributorOverview | null) => void
    mocks.getMyContributorOverview.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOverview = resolve
        }),
    )
    const mounted = render(
      <BillingPanel signedIn billing={billing({ tier: 'CONTRIBUTOR', userId: 'u6' })} />,
    )
    expect(screen.getByText('Loading your latest commits…')).toBeInTheDocument()
    mounted.unmount()
    await act(async () => {
      resolveOverview(contributor())
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.writeCachedOwnContributor).toHaveBeenCalledWith('u6', expect.any(Object))
  })

  it('handles coupon loading, rejection, and cancellation', async () => {
    let resolveCoupons!: (rows: MyCoupon[]) => void
    mocks.listMyCoupons.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCoupons = resolve
        }),
    )
    const loading = render(<BillingPanel signedIn billing={billing({ userId: 'c1' })} />)
    expect(screen.getByText('Checking active coupons…')).toBeInTheDocument()
    resolveCoupons([coupon()])
    await flush()
    expect(screen.getByText('Launch')).toBeInTheDocument()
    loading.unmount()

    mocks.listMyCoupons.mockRejectedValueOnce(new Error('coupons down'))
    const rejected = render(<BillingPanel signedIn billing={billing({ userId: 'c2' })} />)
    await flush()
    expect(screen.getByText('No active coupons on this account.')).toBeInTheDocument()
    rejected.unmount()

    let resolveCancelled!: (rows: MyCoupon[]) => void
    mocks.listMyCoupons.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCancelled = resolve
        }),
    )
    const cancelled = render(<BillingPanel signedIn billing={billing({ userId: 'c3' })} />)
    cancelled.unmount()
    await act(async () => {
      resolveCancelled([coupon()])
      await Promise.resolve()
    })

    let rejectCancelled!: (error: Error) => void
    mocks.listMyCoupons.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectCancelled = reject
        }),
    )
    const cancelledReject = render(<BillingPanel signedIn billing={billing({ userId: 'c4' })} />)
    cancelledReject.unmount()
    await act(async () => {
      rejectCancelled(new Error('late'))
      await Promise.resolve()
    })
  })

  it('skips contributor and coupon fetches without a user id', async () => {
    render(<BillingPanel signedIn billing={billing({ tier: 'CONTRIBUTOR', userId: '' })} />)
    await flush()
    expect(mocks.getMyContributorOverview).not.toHaveBeenCalled()
    expect(mocks.listMyCoupons).not.toHaveBeenCalled()
    expect(mocks.cachedKeys.at(-1)).toBe('profile:contributor:own:anonymous')
    expect(screen.getByText('CONTRIBUTOR PLAN')).toBeInTheDocument()
  })
})
