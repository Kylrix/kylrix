// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminCouponRow, AdminUserRow, SealKeyStatus } from '../../server/admin'

const mocks = vi.hoisted(() => ({
  listAdminCoupons: vi.fn(),
  createAdminCoupon: vi.fn(),
  revokeAdminCoupon: vi.fn(),
  deleteAdminCoupon: vi.fn(),
  listAdminUsers: vi.fn(),
  sendAdminEmails: vi.fn(),
  getSealKeyStatus: vi.fn(),
  useSidebarChoice: vi.fn(() => vi.fn()),
}))

vi.mock('../../server/admin', () => ({
  listAdminCoupons: mocks.listAdminCoupons,
  createAdminCoupon: mocks.createAdminCoupon,
  revokeAdminCoupon: mocks.revokeAdminCoupon,
  deleteAdminCoupon: mocks.deleteAdminCoupon,
  listAdminUsers: mocks.listAdminUsers,
  sendAdminEmails: mocks.sendAdminEmails,
  getSealKeyStatus: mocks.getSealKeyStatus,
}))

vi.mock('../settings/SidebarChoiceField', async () => {
  const actual = await vi.importActual<typeof import('../settings/SidebarChoiceField')>(
    '../settings/SidebarChoiceField',
  )
  return { ...actual, useSidebarChoice: mocks.useSidebarChoice }
})

import { AdminCouponsPanel, AdminEmailPanel, AdminSealPanel } from './AdminOperationsPanels'

function coupon(overrides: Partial<AdminCouponRow> = {}): AdminCouponRow {
  return {
    id: 'COUPON-1234567890-abcdef',
    title: 'Launch pass',
    note: 'For early testers',
    status: 'active',
    discountPercent: 50,
    redemptionLimit: 10,
    redemptionCount: 2,
    targetUserId: null,
    expiresAt: null,
    metadata: JSON.stringify({ planId: 'PRO_MONTH', months: 1, scope: 'open' }),
    createdAt: '2026-01-02T03:04:05.000Z',
    createdBy: 'admin-1',
    ...overrides,
  }
}

describe('AdminCouponsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listAdminCoupons.mockResolvedValue([coupon()])
    mocks.useSidebarChoice.mockReturnValue(vi.fn())
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
  })

  it('renders coupon cards without a nested reference error', async () => {
    render(<AdminCouponsPanel />)
    expect(await screen.findByText('Launch pass')).toBeInTheDocument()
    const copyUri = screen.getByTitle('Copy full coupon URI')
    expect(copyUri.className).toContain('bg-[var(--ob-surface)]')
    expect(screen.getByTitle('Copy coupon code').className).toContain('bg-[var(--ob-surface)]')
    expect(screen.getByText('50% off')).toBeInTheDocument()
  })

  it('copies the absolute coupon URI', async () => {
    render(<AdminCouponsPanel />)
    await screen.findByText('Launch pass')
    fireEvent.click(screen.getByTitle('Copy full coupon URI'))
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        `${window.location.origin}/billing/coupon/COUPON-1234567890-abcdef`,
      )
    })
    expect(screen.getByText('Copied')).toBeInTheDocument()
  })

  it('creates a coupon and reloads the list', async () => {
    const created = coupon({
      id: 'NEW-COUPON',
      title: 'New coupon',
      metadata: JSON.stringify({ planId: 'PRO_MONTH', months: 1 }),
    })
    mocks.listAdminCoupons.mockResolvedValueOnce([coupon()]).mockResolvedValue([created, coupon()])
    mocks.createAdminCoupon.mockResolvedValue({ coupons: [created] })
    render(<AdminCouponsPanel />)
    await screen.findByText('Launch pass')
    fireEvent.click(screen.getByRole('button', { name: /create coupon/i }))
    await waitFor(() => {
      expect(mocks.createAdminCoupon).toHaveBeenCalledWith({
        data: {
          discountPercent: 100,
          planId: 'PRO_MONTH',
          months: 1,
          title: undefined,
          note: undefined,
          redemptionLimit: 1,
        },
      })
    })
    expect(await screen.findByText('New coupon')).toBeInTheDocument()
    expect(screen.getByText('Coupon created')).toBeInTheDocument()
  })

  it('filters coupons and clears the filters', async () => {
    mocks.listAdminCoupons.mockResolvedValue([
      coupon(),
      coupon({ id: 'REVOKED-ID', title: 'Old pass', status: 'revoked' }),
    ])
    render(<AdminCouponsPanel />)
    await screen.findByText('Launch pass')
    fireEvent.change(screen.getByPlaceholderText('Search coupons'), {
      target: { value: 'missing' },
    })
    expect(screen.getByText('No coupons match your filters')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByText('Launch pass')).toBeInTheDocument()
  })

  it('validates create input', async () => {
    render(<AdminCouponsPanel />)
    await screen.findByText('Launch pass')
    fireEvent.change(screen.getByDisplayValue('100'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: /create coupon/i }))
    expect(await screen.findByText('Discount must be between 0 and 100.')).toBeInTheDocument()
    expect(mocks.createAdminCoupon).not.toHaveBeenCalled()
  })
})


const user = (overrides: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: 'user-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  username: null,
  status: 'active',
  role: 'user',
  joinDate: '2026-01-01T00:00:00.000Z',
  emailVerification: true,
  labels: [],
  ...overrides,
})

const sealStatus = (overrides: Partial<SealKeyStatus> = {}): SealKeyStatus => ({
  version: 3,
  status: 'active',
  origin: 'env',
  rotatedAt: '2026-02-03T04:05:06.000Z',
  supersededRoots: 2,
  managedUsers: 7,
  sealKeyUsers: 4,
  ...overrides,
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('AdminEmailPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listAdminUsers.mockResolvedValue({ users: [], total: 0, rawTotal: 0, hasMore: false })
    mocks.sendAdminEmails.mockResolvedValue({ results: [] })
    mocks.useSidebarChoice.mockReturnValue(vi.fn())
  })

  it('loads recipients, searches on Enter and Find, and selects a template', async () => {
    const pending = deferred<{ users: AdminUserRow[]; total: number; rawTotal: number; hasMore: boolean }>()
    mocks.listAdminUsers.mockReturnValueOnce(pending.promise)
    const openChoice = vi.fn()
    mocks.useSidebarChoice.mockReturnValue(openChoice)
    render(<AdminEmailPanel />)

    expect(screen.getByText('No verified users found.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Find' })).toBeDisabled()
    await act(async () => {
      pending.resolve({
        users: [user(), user({ id: 'user-2', name: 'Grace Hopper', email: 'grace@example.com' })],
        total: 2,
        rawTotal: 2,
        hasMore: false,
      })
    })
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('grace@example.com')).toBeInTheDocument()

    const search = screen.getByPlaceholderText('Search verified users')
    fireEvent.change(search, { target: { value: 'ada' } })
    fireEvent.keyDown(search, { key: 'a' })
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => {
      expect(mocks.listAdminUsers).toHaveBeenLastCalledWith({
        data: { search: 'ada', verifiedOnly: true, limit: 50 },
      })
    })

    mocks.listAdminUsers.mockResolvedValue({
      users: [user(), user({ id: 'user-2', name: 'Grace Hopper', email: 'grace@example.com' })],
      total: 2,
      rawTotal: 2,
      hasMore: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(mocks.listAdminUsers).toHaveBeenCalledTimes(3))
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: 'Send to ada@example.com' }))
    expect(screen.getByRole('switch', { name: 'Send to ada@example.com' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Send to ada@example.com' }))
    expect(screen.getByRole('switch', { name: 'Send to ada@example.com' })).toHaveAttribute(
      'aria-checked',
      'false',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Account Notice' }))
    expect(openChoice).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Email template',
        value: 'welcome',
        options: expect.arrayContaining([
          expect.objectContaining({ value: 'security-alert', label: 'Security Alert' }),
        ]),
      }),
    )
    const choice = openChoice.mock.calls.at(-1)![0]
    act(() => choice.onSelect('security-alert'))
    expect(screen.getByRole('button', { name: 'Security Alert' })).toBeInTheDocument()
    act(() => choice.onSelect('missing-template'))
    expect(screen.getByRole('button', { name: 'Welcome' })).toBeInTheDocument()
  })

  it('handles search failures and send guards, results, and failures', async () => {
    mocks.listAdminUsers.mockRejectedValueOnce(new Error('Forbidden'))
    render(<AdminEmailPanel />)
    expect(await screen.findByText('Admin access required.')).toBeInTheDocument()

    mocks.listAdminUsers.mockResolvedValue({
      users: [user(), user({ id: 'user-2', name: 'Grace', email: 'grace@example.com' })],
      total: 2,
      rawTotal: 2,
      hasMore: false,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Find' }))
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /Send to 0 recipients/ })).toBeDisabled()

    fireEvent.click(screen.getByRole('switch', { name: 'Send to ada@example.com' }))
    expect(screen.getByRole('button', { name: /Send to 1 recipient$/ })).toBeEnabled()

    const pending = deferred<{ results: Array<{ email: string; status: string }> }>()
    mocks.sendAdminEmails.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: /Send to 1 recipient$/ }))
    expect(screen.getByRole('button', { name: /Send to 1 recipient$/ })).toBeDisabled()
    expect(mocks.sendAdminEmails).toHaveBeenCalledTimes(1)

    await act(async () => {
      pending.resolve({
        results: [
          { email: 'ada@example.com', status: 'sent' },
          { email: 'grace@example.com', status: 'failed' },
        ],
      })
    })
    expect(await screen.findByText('Processed 2 emails')).toBeInTheDocument()
    expect(screen.getByText('sent')).toBeInTheDocument()
    expect(screen.getByText('failed')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: 'Send to grace@example.com' }))
    mocks.sendAdminEmails.mockResolvedValueOnce({
      results: [{ email: 'ada@example.com', status: 'sent' }],
    })
    fireEvent.click(screen.getByRole('button', { name: /Send to 2 recipients/ }))
    expect(await screen.findByText('Processed 1 email')).toBeInTheDocument()

    mocks.sendAdminEmails.mockRejectedValueOnce(new Error('Rate limited'))
    fireEvent.click(screen.getByRole('button', { name: /Send to 2 recipients/ }))
    expect(await screen.findByText('Rate limited')).toBeInTheDocument()
  })
})

describe('AdminSealPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows loading, empty values, populated values, and refreshes', async () => {
    const pending = deferred<SealKeyStatus>()
    mocks.getSealKeyStatus.mockReturnValueOnce(pending.promise)
    render(<AdminSealPanel />)

    expect(screen.getByText('Checking seal key state…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled()
    await act(async () => {
      pending.resolve(
        sealStatus({
          version: null,
          status: null,
          origin: null,
          rotatedAt: null,
          supersededRoots: 0,
          managedUsers: 0,
          sealKeyUsers: 0,
        }),
      )
    })
    expect(await screen.findByText('Not initialized')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2)

    mocks.getSealKeyStatus.mockResolvedValueOnce(sealStatus())
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(mocks.getSealKeyStatus).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('active · env')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()

    mocks.getSealKeyStatus.mockRejectedValueOnce(new Error('Unauthorized'))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText('Sign in as an admin to continue.')).toBeInTheDocument()
  })

  it('renders the unavailable state after a failed initial load', async () => {
    mocks.getSealKeyStatus.mockRejectedValueOnce(new Error('Backend down'))
    render(<AdminSealPanel />)
    expect(await screen.findByText('Backend down')).toBeInTheDocument()
    expect(screen.getByText('No seal key state available.')).toBeInTheDocument()
  })
})

describe('AdminCouponsPanel coverage edges', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listAdminCoupons.mockResolvedValue([])
    mocks.useSidebarChoice.mockReturnValue(vi.fn())
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
  })

  it('shows the loading and empty states and handles load failures', async () => {
    const pending = deferred<AdminCouponRow[]>()
    mocks.listAdminCoupons.mockReturnValueOnce(pending.promise)
    render(<AdminCouponsPanel />)
    expect(screen.getByText('Loading coupons…')).toBeInTheDocument()
    await act(async () => pending.resolve([]))
    expect(await screen.findByText('No coupons yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()

    mocks.listAdminCoupons.mockRejectedValueOnce(new Error('Forbidden'))
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(await screen.findByText('Admin access required.')).toBeInTheDocument()
  })

  it('renders metadata, status, and card variants across many coupons', async () => {
    const coupons: AdminCouponRow[] = [
      coupon({
        id: 'open-note-null',
        title: '   ',
        note: '   ',
        metadata: null,
      }),
      coupon({
        id: 'invalid-json',
        title: null,
        metadata: '{bad',
        status: '',
      }),
      coupon({
        id: 'all-null',
        title: null,
        note: null,
        metadata: null,
      }),
      coupon({
        id: 'targeted-blank',
        title: '  ',
        metadata: null,
        targetUserId: 'target-blank-user',
      }),
      coupon({
        id: 'array-json',
        title: 'Array meta',
        metadata: '[]',
        targetUserId: 'user-target-123456',
        expiresAt: '2999-01-01T00:00:00.000Z',
      }),
      coupon({
        id: 'null-json',
        title: 'Null meta',
        metadata: 'null',
      }),
      coupon({
        id: 'primitive-json',
        title: 'Primitive meta',
        metadata: '"quoted"',
        expiresAt: 'not-a-date',
      }),
      coupon({
        id: 'gift-year',
        title: 'Gift year',
        metadata: JSON.stringify({ gift: { planId: 'TEAMS_YEAR', months: 5 } }),
      }),
      coupon({
        id: 'gift-array',
        title: 'Gift array',
        metadata: JSON.stringify({ gift: [], planId: null, months: null }),
      }),
      coupon({
        id: 'gift-primitive',
        title: 'Gift primitive',
        metadata: JSON.stringify({ gift: 'nope', months: 3 }),
      }),
      coupon({
        id: 'lifetime-flag',
        title: 'Lifetime flag',
        metadata: JSON.stringify({ isLifetime: true, months: 4 }),
      }),
      coupon({
        id: 'lifetime-plan',
        title: 'Lifetime plan',
        metadata: JSON.stringify({ planId: 'LIFETIME' }),
      }),
      coupon({
        id: 'custom-plan',
        title: 'Custom plan',
        metadata: JSON.stringify({ planId: 'custom_plan', months: 2.9 }),
      }),
      coupon({
        id: 'targeted-meta',
        title: 'Targeted meta',
        metadata: JSON.stringify({ scope: 'targeted', planId: 'PRO_YEAR', months: 3 }),
        note: '  note  ',
      }),
      coupon({
        id: 'invalid-months',
        title: 'Invalid months',
        metadata: JSON.stringify({ months: 0 }),
      }),
      coupon({
        id: 'nan-months',
        title: 'NaN months',
        metadata: JSON.stringify({ months: 'abc' }),
      }),
      coupon({
        id: 'future-expiry',
        title: 'Future expiry',
        expiresAt: '2999-01-01T00:00:00.000Z',
      }),
      coupon({
        id: 'past-expiry',
        title: 'Past expiry',
        status: 'ACTIVE',
        expiresAt: '2000-01-01T00:00:00.000Z',
      }),
      coupon({
        id: 'revoked-coupon',
        title: 'Revoked coupon',
        status: 'Revoked',
        metadata: JSON.stringify({ planId: 'PRO_YEAR', months: 1 }),
      }),
      coupon({
        id: 'depleted-coupon',
        title: 'Depleted coupon',
        status: 'depleted',
        metadata: JSON.stringify({ gift: { months: 7 } }),
      }),
      coupon({
        id: 'expired-coupon',
        title: 'Expired coupon',
        status: 'expired',
      }),
      coupon({
        id: 'pending-coupon',
        title: 'Pending coupon',
        status: 'pending',
        redemptionLimit: 0,
        redemptionCount: 0,
      }),
    ]
    mocks.listAdminCoupons.mockResolvedValue(coupons)
    render(<AdminCouponsPanel />)
    expect((await screen.findAllByText('Open coupon')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Targeted coupon/).length).toBeGreaterThan(1)
    expect(screen.getAllByText(/Lifetime/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/CUSTOM PLAN · 2 months/)).toBeInTheDocument()
    expect(screen.getByText(/Teams yearly · 12 months/)).toBeInTheDocument()
    expect(screen.getAllByText(/Pro yearly · 12 months/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Revoked').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('depleted').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('expired').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('pending').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/Reserved for user-target-/)).toBeInTheDocument()
    expect(screen.getAllByText(/Expires/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('note')).toBeInTheDocument()
    expect(screen.getAllByText('Targeted coupon').length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: /Depleted/ }))
    expect(screen.getByText('Depleted coupon')).toBeInTheDocument()
    expect(screen.queryByText('Open coupon')).not.toBeInTheDocument()
    expect(screen.getByText(/of 22/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^All/ }))
    expect(screen.getAllByText('Open coupon').length).toBeGreaterThan(0)

    const search = screen.getByPlaceholderText('Search coupons')
    fireEvent.change(search, { target: { value: 'all-null' } })
    expect(screen.getByText(/Code: all-null/)).toBeInTheDocument()
  })

  it('handles coupon plan choices, previews, and create validation', async () => {
    const openChoice = vi.fn()
    mocks.useSidebarChoice.mockReturnValue(openChoice)
    render(<AdminCouponsPanel />)
    await screen.findByText('No coupons yet')

    const planButton = screen.getByRole('button', { name: /Pro monthly/ })
    fireEvent.click(planButton)
    const choice = openChoice.mock.calls.at(-1)![0]
    act(() => choice.onSelect('LIFETIME'))
    expect(screen.getByText('Lifetime access has no duration.')).toBeInTheDocument()
    expect(screen.getAllByText(/Lifetime/).length).toBeGreaterThan(0)
    act(() => choice.onSelect('TEAMS_YEAR'))
    expect(screen.getByText('Yearly plans include 12 months.')).toBeInTheDocument()
    expect(screen.getByDisplayValue('12')).toBeInTheDocument()
    expect(screen.getAllByText(/12 months/).length).toBeGreaterThan(0)
    act(() => choice.onSelect('TEAMS_MONTH'))
    expect(screen.getAllByText(/Teams monthly/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Create coupon/i })).toBeEnabled()
    act(() => choice.onSelect('UNKNOWN'))
    expect(screen.getAllByText(/Pro monthly/).length).toBeGreaterThan(0)

    const spins = screen.getAllByRole('spinbutton')
    fireEvent.change(spins[0], { target: { value: '-1' } })
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    expect(await screen.findByText('Discount must be between 0 and 100.')).toBeInTheDocument()

    fireEvent.change(spins[0], { target: { value: '100' } })
    fireEvent.change(spins[2], { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    expect(await screen.findByText('Redemption limit must be at least 1.')).toBeInTheDocument()

    fireEvent.change(spins[2], { target: { value: '5' } })
    const monthlyChoice = openChoice.mock.calls.at(-1)![0]
    act(() => monthlyChoice.onSelect('PRO_MONTH'))
    const monthlySpins = screen.getAllByRole('spinbutton')
    fireEvent.change(monthlySpins[1], { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    expect(await screen.findByText('Months must be at least 1.')).toBeInTheDocument()
    expect(screen.getAllByText(/5 uses/).length).toBeGreaterThan(0)

  })

  it('creates coupons with lifetime and yearly plans, fills optional fields, and handles empty responses and failures', async () => {
    const openChoice = vi.fn()
    mocks.useSidebarChoice.mockReturnValue(openChoice)
    mocks.createAdminCoupon.mockResolvedValueOnce({ coupons: [] })
    render(<AdminCouponsPanel />)
    await screen.findByText('No coupons yet')

    fireEvent.click(screen.getByRole('button', { name: /Pro monthly/ }))
    const choice = openChoice.mock.calls.at(-1)![0]
    act(() => choice.onSelect('LIFETIME'))
    fireEvent.change(screen.getByPlaceholderText('e.g. Launch week pass'), {
      target: { value: '  Lifetime pass  ' },
    })
    fireEvent.change(screen.getByPlaceholderText('Optional context for this coupon'), {
      target: { value: '  For friends  ' },
    })
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '25.9' } })
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    await waitFor(() =>
      expect(mocks.createAdminCoupon).toHaveBeenCalledWith({
        data: {
          discountPercent: 25,
          planId: 'LIFETIME',
          months: 1,
          title: 'Lifetime pass',
          note: 'For friends',
          redemptionLimit: 1,
        },
      }),
    )
    expect(screen.queryByText('Coupon created')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Lifetime/ }))
    const yearlyChoice = openChoice.mock.calls.at(-1)![0]
    act(() => yearlyChoice.onSelect('TEAMS_YEAR'))
    mocks.createAdminCoupon.mockResolvedValueOnce({ coupons: [coupon({ id: 'year-pass', title: 'Year pass' })] })
    mocks.listAdminCoupons.mockResolvedValue([coupon({ id: 'year-pass', title: 'Year pass' })])
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    await waitFor(() =>
      expect(mocks.createAdminCoupon).toHaveBeenLastCalledWith({
        data: expect.objectContaining({ planId: 'TEAMS_YEAR', months: 12, title: undefined, note: undefined }),
      }),
    )
    expect(await screen.findByText('Coupon created')).toBeInTheDocument()
    const copyButtons = screen.getAllByTitle('Copy full coupon URI')
    const mdCopy = copyButtons.find((button) => button.className.includes('px-3 py-2'))
    expect(mdCopy).toBeTruthy()
    fireEvent.click(mdCopy!)
    await flush()

    mocks.createAdminCoupon.mockRejectedValueOnce(new Error('Create failed'))
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    expect(await screen.findByText('Create failed')).toBeInTheDocument()
  })

  it('guards concurrent creates and covers revoke and delete confirms, cancellations, errors, and busy states', async () => {
    mocks.listAdminCoupons.mockResolvedValue([coupon({ id: 'cp-1', title: 'Active pass' })])
    render(<AdminCouponsPanel />)
    await screen.findByText('Active pass')

    const pendingCreate = deferred<{ coupons: AdminCouponRow[] }>()
    mocks.createAdminCoupon.mockReturnValueOnce(pendingCreate.promise)
    fireEvent.click(screen.getByRole('button', { name: /Create coupon/i }))
    expect(mocks.createAdminCoupon).toHaveBeenCalledTimes(1)
    await act(async () => pendingCreate.resolve({ coupons: [] }))

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    expect(screen.getByText('Revoke?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Revoke?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Delete?')).not.toBeInTheDocument()

    const pendingRevoke = deferred<void>()
    mocks.revokeAdminCoupon.mockReturnValueOnce(pendingRevoke.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    await waitFor(() => expect(mocks.revokeAdminCoupon).toHaveBeenCalled())
    await act(async () => pendingRevoke.resolve())
    await waitFor(() =>
      expect(mocks.revokeAdminCoupon).toHaveBeenCalledWith({ data: { couponId: 'cp-1' } }),
    )

    mocks.revokeAdminCoupon.mockRejectedValueOnce(new Error('Revoke failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    expect(await screen.findByText('Revoke failed')).toBeInTheDocument()

    const pendingDelete = deferred<void>()
    mocks.deleteAdminCoupon.mockReturnValueOnce(pendingDelete.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(mocks.deleteAdminCoupon).toHaveBeenCalled())
    await act(async () => pendingDelete.resolve())
    await waitFor(() =>
      expect(mocks.deleteAdminCoupon).toHaveBeenCalledWith({ data: { couponId: 'cp-1' } }),
    )

    mocks.deleteAdminCoupon.mockRejectedValueOnce(new Error('Delete failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Delete failed')).toBeInTheDocument()
  })

  it('resets copied state after the timeout, clears prior timers, handles clipboard failure, and cleans up', async () => {
    mocks.listAdminCoupons.mockResolvedValue([coupon({ id: 'cp-copy', title: 'Copy pass' })])
    const { unmount } = render(<AdminCouponsPanel />)
    await screen.findByText('Copy pass')

    vi.useFakeTimers()
    try {
      const clipboard = navigator.clipboard.writeText as ReturnType<typeof vi.fn>
      fireEvent.click(screen.getByTitle('Copy full coupon URI'))
      await flush()
      expect(screen.getByText('Copied')).toBeInTheDocument()
      fireEvent.click(screen.getByTitle('Copy coupon code'))
      await flush()
      expect(clipboard).toHaveBeenLastCalledWith('cp-copy')
      expect(screen.getAllByText('Copied').length).toBe(2)
      act(() => {
        vi.advanceTimersByTime(1400)
      })
      expect(screen.queryByText('Copied')).not.toBeInTheDocument()

      clipboard.mockRejectedValueOnce(new Error('denied'))
      fireEvent.click(screen.getByTitle('Copy coupon code'))
      await flush()
      expect(screen.queryByText('Copied')).not.toBeInTheDocument()

      fireEvent.click(screen.getByTitle('Copy coupon code'))
      await flush()
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

})
