import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({
  clientOptions: [] as Array<Record<string, unknown>>,
  environmentFromEnv: vi.fn((value: string | undefined) =>
    value?.trim() === 'sandbox' ? 'sandbox' : 'production',
  ),
}))

vi.mock('@kelviq/node-sdk', () => ({
  Kelviq: class {
    constructor(options: Record<string, unknown>) {
      sdk.clientOptions.push(options)
    }
  },
  environmentFromEnv: sdk.environmentFromEnv,
}))

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const saved = {
  KELVIQ_SERVER_API_KEY: process.env.KELVIQ_SERVER_API_KEY,
  KELVIQ_ENV: process.env.KELVIQ_ENV,
}

function response(body: unknown, status = 200) {
  const text =
    typeof body === 'string' ? body : body === undefined ? '' : JSON.stringify(body)
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
  }
}

function discountQuery(url: string) {
  return url.includes('/discount/?search=')
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockReset()
  vi.resetModules()
  sdk.clientOptions.length = 0
  delete process.env.KELVIQ_SERVER_API_KEY
  delete process.env.KELVIQ_ENV
})

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

async function load() {
  return import('./kelviq')
}

describe('Kelviq configuration and exports', () => {
  it('requires and caches a client for the configured API key', async () => {
    process.env.KELVIQ_SERVER_API_KEY = ' key '
    process.env.KELVIQ_ENV = 'sandbox'
    const mod = await load()
    expect(mod.isKelviqConfigured()).toBe(true)
    const first = mod.getKelviqClient()
    const second = mod.getKelviqClient()
    expect(second).toBe(first)
    expect(sdk.clientOptions).toEqual([{ accessToken: 'key', environment: 'sandbox' }])
    expect(sdk.environmentFromEnv).toHaveBeenCalledWith('sandbox')
  })

  it('throws without a server API key', async () => {
    const mod = await load()
    expect(mod.isKelviqConfigured()).toBe(false)
    expect(() => mod.getKelviqClient()).toThrow('KELVIQ_SERVER_API_KEY is not configured')
    await expect(
      mod.ensureKelviqDiscountCode({
        couponId: 'save-10',
        planIdentifier: 'pro',
        discountPercent: 10,
        redemptionLimit: 1,
        redemptionCount: 0,
      }),
    ).rejects.toThrow('KELVIQ_SERVER_API_KEY is not configured')
  })

  it('maps plan identifiers and charge periods', async () => {
    const mod = await load()
    expect(mod.resolveKelviqPlan('TEAMS_MONTH', 1)).toEqual({
      planIdentifier: 'teams',
      chargePeriod: 'MONTHLY',
      tier: 'TEAMS',
      months: 1,
    })
    expect(mod.resolveKelviqPlan('team', 12)).toEqual({
      planIdentifier: 'teams',
      chargePeriod: 'YEARLY',
      tier: 'TEAMS',
      months: 12,
    })
    expect(mod.resolveKelviqPlan('PRO_YEAR', 12)).toEqual({
      planIdentifier: 'pro',
      chargePeriod: 'YEARLY',
      tier: 'PRO',
      months: 12,
    })
    expect(mod.resolveKelviqPlan('PRO_YEAR', 0)).toMatchObject({
      chargePeriod: 'YEARLY',
      months: 12,
    })
    expect(mod.resolveKelviqPlan('PRO_YEAR', Number.NaN)).toMatchObject({
      chargePeriod: 'YEARLY',
    })
    expect(mod.resolveKelviqPlan('pro', 6)).toMatchObject({
      chargePeriod: 'MONTHLY',
      months: 1,
    })
    expect(mod.resolveKelviqPlan('FREE')).toBeNull()
    expect(mod.resolveKelviqPlan('')).toBeNull()
    expect(mod.resolveKelviqPlan('PRO_MONTH', 0)).toMatchObject({
      chargePeriod: 'MONTHLY',
      months: 1,
    })
    expect(mod.resolveKelviqPlan('PRO_MONTH', Number.NaN)).toMatchObject({
      chargePeriod: 'MONTHLY',
      months: 1,
    })

    expect(mod.tierFromKelviqPlanIdentifier('Teams Yearly')).toBe('TEAMS')
    expect(mod.tierFromKelviqPlanIdentifier('team')).toBe('TEAMS')
    expect(mod.tierFromKelviqPlanIdentifier('PRO')).toBe('PRO')
    expect(mod.tierFromKelviqPlanIdentifier('enterprise')).toBeNull()
    expect(mod.tierFromKelviqPlanIdentifier(null)).toBeNull()
    expect(mod.appPlanIdForKelviq('PRO', 'MONTHLY')).toBe('PRO_MONTH')
    expect(mod.appPlanIdForKelviq('TEAMS', 'YEARLY')).toBe('TEAMS_YEAR')
  })
})

describe('ensureKelviqDiscountCode', () => {
  const baseInput = {
    couponId: 'save-10',
    couponTitle: 'Save 10',
    planIdentifier: 'pro',
    discountPercent: 10,
    redemptionLimit: 5,
    redemptionCount: 2,
    expiresAt: null,
  }

  it('validates percentage and coupon id before making requests', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    for (const discountPercent of [0, 100, 10.5, Number.NaN, -5]) {
      await expect(
        mod.ensureKelviqDiscountCode({ ...baseInput, discountPercent }),
      ).rejects.toThrow('Kelviq discounts support whole percentages between 1 and 99.')
    }
    await expect(
      mod.ensureKelviqDiscountCode({ ...baseInput, couponId: '!!!' }),
    ).rejects.toThrow('Coupon id cannot be represented as a Kelviq discount code.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reuses matching discounts and reactivates inactive ones', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    fetchMock.mockResolvedValueOnce(
      response({
        results: [
          {},
          { code: 'SAVE10', discountType: 'PERCENTAGE', percentageOff: 10, isActive: true },
        ],
      }),
    )
    await expect(mod.ensureKelviqDiscountCode(baseInput)).resolves.toBe('SAVE10')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.kelviq.com/api/v1/discount/?search=SAVE10&page_size=100',
    )

    fetchMock.mockResolvedValueOnce(
      response([
        { id: 'disc-1', code: 'save10', discountType: 'PERCENTAGE', percentageOff: 10, isActive: false },
      ]),
    )
    fetchMock.mockResolvedValueOnce(response({ ok: true }))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).resolves.toBe('SAVE10')
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.kelviq.com/api/v1/discount/disc-1/',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ isActive: true }),
      }),
    )

    fetchMock.mockResolvedValueOnce(
      response([{ code: 'SAVE10', discountType: 'FIXED', percentageOff: 10 }]),
    )
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      'Kelviq discount code conflict for coupon save-10.',
    )

    fetchMock.mockResolvedValueOnce(
      response([{ code: 'SAVE10', discountType: 'PERCENTAGE', percentageOff: 20 }]),
    )
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      'Kelviq discount code conflict for coupon save-10.',
    )
  })

  it('creates plan-restricted discount codes with computed payloads', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    process.env.KELVIQ_ENV = 'sandbox'
    fetchMock
      .mockResolvedValueOnce(response({ results: [] }))
      .mockResolvedValueOnce(response({ product: { id: ' prod_123 ' } }))
      .mockResolvedValueOnce(response({ id: 'disc-new' }))

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    await expect(
      mod.ensureKelviqDiscountCode({
        ...baseInput,
        couponTitle: '  ',
        expiresAt,
        redemptionLimit: 0,
        redemptionCount: -3,
      }),
    ).resolves.toBe('SAVE10')

    expect(fetchMock.mock.calls[1][0]).toBe('https://sandboxapi.kelviq.com/api/v1/catalog/plans/pro/')
    const postCall = fetchMock.mock.calls[2]
    expect(postCall[0]).toBe('https://sandboxapi.kelviq.com/api/v1/discount/')
    expect(postCall[1].method).toBe('POST')
    expect(JSON.parse(postCall[1].body)).toEqual({
      discountType: 'PERCENTAGE',
      name: 'Kylrix coupon save-10',
      code: 'SAVE10',
      percentageOff: 10,
      duration: 'ONCE',
      maxRedemptions: 1,
      appliesTo: [{ product: 'prod_123', plans: ['pro'] }],
      isActive: true,
      redeemBy: expiresAt,
    })
  })

  it('omits past or invalid expiry and caps extra redemption counts', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ product: { id: 'prod' } }))
      .mockResolvedValueOnce(response({}))
    await mod.ensureKelviqDiscountCode({
      ...baseInput,
      couponTitle: 't'.repeat(200),
      expiresAt: 'not-a-date',
      redemptionLimit: 3,
      redemptionCount: 9,
    })
    const postBody = JSON.parse(fetchMock.mock.calls[2][1].body)
    expect(postBody).not.toHaveProperty('redeemBy')
    expect(postBody.name).toBe('t'.repeat(120))
    expect(postBody.maxRedemptions).toBe(1)

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({}))
    await mod.ensureKelviqDiscountCode({
      ...baseInput,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      redemptionLimit: 0,
      redemptionCount: 2,
    })
    const secondBody = JSON.parse(fetchMock.mock.calls[4][1].body)
    expect(secondBody).not.toHaveProperty('redeemBy')
    expect(secondBody.maxRedemptions).toBe(1)

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({}))
    await mod.ensureKelviqDiscountCode({
      ...baseInput,
      redemptionLimit: 10,
      redemptionCount: 1,
    })
    expect(JSON.parse(fetchMock.mock.calls[6][1].body).maxRedemptions).toBe(9)

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({}))
    await mod.ensureKelviqDiscountCode({
      ...baseInput,
      redemptionLimit: 10,
      redemptionCount: 0,
    })
    expect(JSON.parse(fetchMock.mock.calls[8][1].body).maxRedemptions).toBe(10)
  })

  it('caches product ids per plan and rejects plans without products', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ product: { id: 'prod' } }))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({}))
    await mod.ensureKelviqDiscountCode({ ...baseInput, couponId: 'one' })
    await mod.ensureKelviqDiscountCode({ ...baseInput, couponId: 'two' })
    const planCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/catalog/plans/'),
    )
    expect(planCalls).toHaveLength(1)

    vi.resetModules()
    const fresh = await load()
    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ product: {} }))
    await expect(
      fresh.ensureKelviqDiscountCode({ ...baseInput, couponId: 'three' }),
    ).rejects.toThrow('Kelviq plan "pro" has no product id')

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ product: null }))
    await expect(
      fresh.ensureKelviqDiscountCode({ ...baseInput, couponId: 'four' }),
    ).rejects.toThrow('Kelviq plan "pro" has no product id')
  })

  it('handles create races and plan lookup failures', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ product: { id: 'prod' } }))
      .mockResolvedValueOnce(response({ detail: 'conflict' }, 409))
      .mockResolvedValueOnce(
        response([{ code: 'SAVE10', discountType: 'PERCENTAGE', percentageOff: 10 }]),
      )
    await expect(mod.ensureKelviqDiscountCode(baseInput)).resolves.toBe('SAVE10')

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ detail: 'conflict' }, 409))
      .mockRejectedValueOnce(new Error('recovery failed'))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      'Kelviq API POST /discount/ failed (409): conflict',
    )

    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ detail: 'conflict' }, 409))
      .mockResolvedValueOnce(response([{ code: 'OTHER', discountType: 'PERCENTAGE', percentageOff: 10 }]))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      'Kelviq API POST /discount/ failed (409): conflict',
    )
  })

  it('reports API errors from JSON fields, plain text, and fallback bodies', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    for (const [payload, expected] of [
      [{ detail: ' Detail ' }, 'Detail'],
      [{ message: ' Message ' }, 'Message'],
      [{ error: ' Error ' }, 'Error'],
      [{ other: 'value' }, ''],
      ['Plain failure', 'Plain failure'],
      [{ detail: '' }, ''],
    ] as const) {
      fetchMock.mockResolvedValueOnce(
        response(typeof payload === 'string' ? payload : JSON.stringify(payload), 422),
      )
      await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
        `Kelviq API GET /discount/?search=SAVE10&page_size=100 failed (422)${expected ? `: ${expected}` : ''}`,
      )
    }

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'x'.repeat(400),
    })
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      `Kelviq API GET /discount/?search=SAVE10&page_size=100 failed (500): ${'x'.repeat(300)}`,
    )

    fetchMock.mockResolvedValueOnce(response('not-json', 400))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      'failed (400): not-json',
    )

    fetchMock.mockResolvedValueOnce(response('', 503))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow(
      'Kelviq API GET /discount/?search=SAVE10&page_size=100 failed (503)',
    )

    fetchMock.mockRejectedValueOnce(new Error('network down'))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).rejects.toThrow('network down')
  })

  it('hashes long coupon ids into deterministic 32-character discount codes', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    const longId = 'a'.repeat(40)
    fetchMock
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({ product: { id: 'prod' } }))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response({}))
    const first = await mod.ensureKelviqDiscountCode({ ...baseInput, couponId: longId })
    const second = await mod.ensureKelviqDiscountCode({ ...baseInput, couponId: longId })
    expect(first).toBe(second)
    expect(first).toHaveLength(32)
    expect(first.startsWith('A'.repeat(24))).toBe(true)
    expect(first.slice(24)).toMatch(/^[0-9A-F]{8}$/)
    expect(fetchMock.mock.calls[0][0]).toContain(`search=${first}`)
  })

  it('treats object responses without a results array as no matches', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    fetchMock
      .mockResolvedValueOnce(response({ notResults: true }))
      .mockResolvedValueOnce(response({ product: { id: 'prod' } }))
      .mockResolvedValueOnce(response({}))
    await expect(mod.ensureKelviqDiscountCode(baseInput)).resolves.toBe('SAVE10')
  })

  it('uses default lookup paging with encoded coupon codes', async () => {
    const mod = await load()
    process.env.KELVIQ_SERVER_API_KEY = 'key'
    fetchMock.mockResolvedValueOnce(response('"plain"')).mockResolvedValueOnce(response({ detail: 'bad' }, 500))
    await expect(
      mod.ensureKelviqDiscountCode({ ...baseInput, couponId: 'abc-123' }),
    ).rejects.toThrow('Kelviq API GET /catalog/plans/pro/ failed (500): bad')
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.kelviq.com/api/v1/discount/?search=ABC123&page_size=100',
    )
    expect(discountQuery(String(fetchMock.mock.calls[0][0]))).toBe(true)
  })
})
