import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  select: vi.fn(),
  update: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  lt: vi.fn((left: unknown, right: unknown) => ({ op: 'lt', left, right })),
  or: vi.fn((...parts: unknown[]) => ({ op: 'or', parts })),
}))
vi.mock('../db/client', () => ({
  db: { insert: mocks.insert, select: mocks.select, update: mocks.update },
  schema: {
    billingTransactions: {
      id: { name: 'id' },
      paymentId: { name: 'paymentId' },
      status: { name: 'status' },
      updatedAt: { name: 'updatedAt' },
      metadata: { name: 'metadata' },
    },
  },
}))

import {
  acquireCheckoutIpnLock,
  getPendingCheckout,
  markPendingCheckoutConsumed,
  registerPendingCheckout,
  releaseCheckoutIpnLock,
} from './pending'

const meta = {
  paymentId: 'pay-1',
  providerAdapterId: 'bachs',
  payerUserId: 'user-1',
  planId: 'PRO',
  months: 1,
  seats: 5,
  countryCode: 'US',
  expectedAmountUsd: 12.5,
  couponId: 'coupon-1',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('registerPendingCheckout', () => {
  it('inserts a pending transaction with serialized metadata', async () => {
    const onConflictDoNothing = vi.fn(async () => undefined)
    const values = vi.fn(() => ({ onConflictDoNothing }))
    mocks.insert.mockReturnValue({ values })
    await registerPendingCheckout(meta)
    expect(mocks.insert).toHaveBeenCalled()
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'bbp_pay-1',
        paymentId: 'pay-1',
        userId: 'user-1',
        plan: 'PRO',
        amountUsd: '$12.50',
        status: 'pending',
        provider: 'bachs',
        couponId: 'coupon-1',
        metadata: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      }),
    )
    const payload = (values.mock.calls as any)[0][0] as { metadata: string }
    expect(JSON.parse(payload.metadata)).toEqual({ ...meta, createdAt: expect.any(String) })
    expect(onConflictDoNothing).toHaveBeenCalled()
  })

  it('logs insert failures without throwing', async () => {
    const error = new Error('insert failed')
    mocks.insert.mockReturnValue({
      values: vi.fn(() => ({
        onConflictDoNothing: vi.fn(async () => {
          throw error
        }),
      })),
    })
    await expect(registerPendingCheckout({ ...meta, couponId: undefined })).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith('[Billing] Failed to register pending checkout', error)
  })
})

describe('getPendingCheckout', () => {
  function mockSelectRows(rows: unknown[]) {
    mocks.select.mockReturnValue({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => rows),
        })),
      })),
    })
  }

  it('returns parsed metadata', async () => {
    mockSelectRows([{ metadata: JSON.stringify(meta) }])
    await expect(getPendingCheckout('pay-1')).resolves.toEqual({ meta })
  })

  it('returns null for missing rows, missing metadata, malformed json, or db errors', async () => {
    mockSelectRows([])
    await expect(getPendingCheckout('pay-1')).resolves.toBeNull()
    mockSelectRows([{}])
    await expect(getPendingCheckout('pay-1')).resolves.toBeNull()
    mockSelectRows([{ metadata: '{bad' }])
    await expect(getPendingCheckout('pay-1')).resolves.toBeNull()
    mocks.select.mockImplementation(() => {
      throw new Error('db down')
    })
    await expect(getPendingCheckout('pay-1')).resolves.toBeNull()
  })
})

describe('markPendingCheckoutConsumed', () => {
  it('marks the transaction completed', async () => {
    const where = vi.fn(async () => undefined)
    const set = vi.fn(() => ({ where }))
    mocks.update.mockReturnValue({ set })
    await markPendingCheckoutConsumed('pay-1')
    expect(set).toHaveBeenCalledWith({ status: 'completed', updatedAt: expect.any(String) })
    expect(where).toHaveBeenCalledWith(expect.objectContaining({ op: 'eq' }))
  })

  it('logs failures without throwing', async () => {
    const error = new Error('update failed')
    mocks.update.mockReturnValue({
      set: vi.fn(() => ({
        where: vi.fn(async () => {
          throw error
        }),
      })),
    })
    await expect(markPendingCheckoutConsumed('pay-1')).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith('[Billing] Failed to mark checkout consumed', error)
  })
})

describe('acquireCheckoutIpnLock', () => {
  it('returns owner when the lock update claims a row', async () => {
    const returning = vi.fn(async () => [{ id: 'bbp_pay-1' }])
    const where = vi.fn(() => ({ returning }))
    const set = vi.fn(() => ({ where }))
    mocks.update.mockReturnValue({ set })
    await expect(acquireCheckoutIpnLock('pay-1')).resolves.toBe('owner')
    expect(set).toHaveBeenCalledWith({ status: 'processing', updatedAt: expect.any(String) })
    expect(where).toHaveBeenCalledWith(expect.objectContaining({ op: 'and' }))
  })

  it('returns skip when no row can be claimed', async () => {
    mocks.update.mockReturnValue({
      set: vi.fn(() => ({
        where: vi.fn(() => ({ returning: vi.fn(async () => []) })),
      })),
    })
    await expect(acquireCheckoutIpnLock('pay-1')).resolves.toBe('skip')
  })

  it('returns retry when the database fails', async () => {
    mocks.update.mockImplementation(() => {
      throw new Error('db down')
    })
    await expect(acquireCheckoutIpnLock('pay-1')).resolves.toBe('retry')
  })
})

describe('releaseCheckoutIpnLock', () => {
  it('resets a processing lock to pending', async () => {
    const where = vi.fn(async () => undefined)
    const set = vi.fn(() => ({ where }))
    mocks.update.mockReturnValue({ set })
    await releaseCheckoutIpnLock('pay-1')
    expect(set).toHaveBeenCalledWith({ status: 'pending', updatedAt: expect.any(String) })
    expect(where).toHaveBeenCalledWith(expect.objectContaining({ op: 'and' }))
  })

  it('logs failures without throwing', async () => {
    const error = new Error('release failed')
    mocks.update.mockReturnValue({
      set: vi.fn(() => ({
        where: vi.fn(async () => {
          throw error
        }),
      })),
    })
    await expect(releaseCheckoutIpnLock('pay-1')).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith('[Billing] Failed to release checkout lock', error)
  })
})
