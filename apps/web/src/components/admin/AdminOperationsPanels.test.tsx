// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminCouponRow } from '../../server/admin'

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

import { AdminCouponsPanel } from './AdminOperationsPanels'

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
