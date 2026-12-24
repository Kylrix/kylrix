import crypto from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const keys = [
  'BACHS_API',
  'BACHS_API_KEY',
  'BACHS_SECRET_KEY',
  'BACHS_API_BASE',
  'BACHS_ENVIRONMENT',
  'BACHS_WEBHOOK_SECRET',
  'BACHS_ALLOW_UNSIGNED_WEBHOOKS',
  'NODE_ENV',
] as const
const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]))

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

import { BachsBillingAdapter, isBachsConfigured, resolveBachsApiBase, resolveBachsApiKey, verifyBachsWebhookSignature } from './bachs'

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockReset()
  for (const key of keys) delete process.env[key]
  process.env.NODE_ENV = 'test'
})

afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
  vi.useRealTimers()
})

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function signedHeader(body: string, timestamp: number, secret: string) {
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex')
  return signature
}

describe('Bachs configuration', () => {
  it('resolves api keys with precedence and trimming', () => {
    expect(resolveBachsApiKey()).toBe('')
    expect(isBachsConfigured()).toBe(false)
    process.env.BACHS_SECRET_KEY = ' secret '
    expect(resolveBachsApiKey()).toBe('secret')
    process.env.BACHS_API_KEY = ' key '
    expect(resolveBachsApiKey()).toBe('key')
    process.env.BACHS_API = ' primary '
    expect(resolveBachsApiKey()).toBe('primary')
    expect(isBachsConfigured()).toBe(true)
  })

  it('resolves API bases from override, environment, and key prefixes', () => {
    expect(resolveBachsApiBase('sk_live_123')).toBe('https://api.bachs.io')
    expect(resolveBachsApiBase('sk_sandbox_123')).toBe('https://sandbox-api.bachs.io')
    process.env.BACHS_ENVIRONMENT = ' Sandbox '
    expect(resolveBachsApiBase('sk_live_123')).toBe('https://sandbox-api.bachs.io')
    process.env.BACHS_API_BASE = ' https://proxy.example/ '
    expect(resolveBachsApiBase('sk_live_123')).toBe('https://proxy.example')
  })
})

describe('BachsBillingAdapter', () => {
  it('creates checkout sessions with full metadata and returns session details', async () => {
    process.env.BACHS_API = 'sk_test_key'
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ checkout_id: 'chk-1', checkout_url: 'https://pay.example/chk-1' }),
    )
    const adapter = new BachsBillingAdapter()
    expect(adapter.isConfigured()).toBe(true)
    const session = await adapter.createCheckoutSession({
      amountUsd: 12.5,
      planId: 'PRO_MONTH',
      userId: 'u1',
      months: 1,
      seats: 3,
      countryCode: 'US',
      redirectUrl: 'https://kylrix.example/return',
      notifyUrl: 'https://kylrix.example/notify',
      email: 'user@example.test',
      options: { couponId: 'SAVE10' },
      giftDetails: { recipientUserId: 'u2', recipientName: 'Gift User', giftMessage: 'Hi!' },
    })
    expect(session).toEqual({
      id: 'chk-1',
      url: 'https://pay.example/chk-1',
      provider: 'CARD',
      adapterId: 'bachs',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.bachs.io/v1/checkout-sessions',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer sk_test_key',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          pricing: { currency: 'USD', amount: '12.50', price_type: 'fixed' },
          payment_method_types: ['USD_CARD'],
          success_url: 'https://kylrix.example/return',
          cancel_url: 'https://kylrix.example/return',
          metadata: {
            planId: 'PRO_MONTH',
            userId: 'u1',
            months: '1',
            seats: '3',
            countryCode: 'US',
            couponId: 'SAVE10',
            giftRecipientId: 'u2',
            giftRecipientName: 'Gift User',
            giftMessage: 'Hi!',
          },
          customer: { email: 'user@example.test' },
        }),
      }),
    )
  })

  it('supports alternate id/url fields and omits empty optional fields', async () => {
    process.env.BACHS_API = 'sk_sandbox_key'
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'chk-2', url: 'https://pay.example/2' }))
    const adapter = new BachsBillingAdapter()
    await expect(
      adapter.createCheckoutSession({
        amountUsd: 60,
        planId: 'TEAMS_MONTH',
        userId: 'u1',
        months: 1,
        countryCode: 'GB',
        redirectUrl: 'https://kylrix.example/return',
        notifyUrl: 'https://kylrix.example/notify',
      }),
    ).resolves.toMatchObject({ id: 'chk-2', url: 'https://pay.example/2' })
    const call = fetchMock.mock.calls[0][1]
    expect(call.body).not.toContain('"customer"')
    expect(JSON.parse(call.body).metadata).toEqual({
      planId: 'TEAMS_MONTH',
      userId: 'u1',
      months: '1',
      seats: '',
      countryCode: 'GB',
      couponId: '',
      giftRecipientId: '',
      giftRecipientName: '',
      giftMessage: '',
    })
  })

  it('throws for missing configuration, API errors, and incomplete responses', async () => {
    const adapter = new BachsBillingAdapter()
    await expect(adapter.createCheckoutSession({ amountUsd: 1, planId: 'P', userId: 'u', months: 1, countryCode: 'US', redirectUrl: 'https://x' } as never)).rejects.toThrow(
      'BACHS_API is not configured',
    )

    process.env.BACHS_API = 'key'
    for (const [body, expected] of [
      [{ detail: ' Detail error ' }, 'Bachs API error (400): Detail error'],
      [{ message: 'Message error' }, 'Bachs API error (400): Message error'],
      [{ error_code: 'bad_thing' }, 'Bachs API error (400): bad_thing'],
      [{ other: true }, 'Bachs API error (400): {"other":true}'],
    ] as const) {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => body,
      })
      await expect(adapter.createCheckoutSession({ amountUsd: 1, planId: 'P', userId: 'u', months: 1, countryCode: 'US', redirectUrl: 'https://x' } as never)).rejects.toThrow(expected)
    }

    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => null })
    await expect(adapter.createCheckoutSession({ amountUsd: 1, planId: 'P', userId: 'u', months: 1, countryCode: 'US', redirectUrl: 'https://x' } as never)).rejects.toThrow(
      'Bachs API error (400): {}',
    )

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json')
      },
    })
    await expect(adapter.createCheckoutSession({ amountUsd: 1, planId: 'P', userId: 'u', months: 1, countryCode: 'US', redirectUrl: 'https://x' } as never)).rejects.toThrow(
      'Bachs API error (500): {}',
    )

    fetchMock.mockResolvedValueOnce(jsonResponse({ checkout_id: 'only-id' }))
    await expect(adapter.createCheckoutSession({ amountUsd: 1, planId: 'P', userId: 'u', months: 1, countryCode: 'US', redirectUrl: 'https://x' } as never)).rejects.toThrow(
      'Bachs returned an incomplete checkout session',
    )
    fetchMock.mockResolvedValueOnce(jsonResponse({ checkout_url: 'only-url' }))
    await expect(adapter.createCheckoutSession({ amountUsd: 1, planId: 'P', userId: 'u', months: 1, countryCode: 'US', redirectUrl: 'https://x' } as never)).rejects.toThrow(
      'Bachs returned an incomplete checkout session',
    )
  })

  it('verifies transactions from status and payment status', async () => {
    const adapter = new BachsBillingAdapter()
    await expect(adapter.verifyTransaction('tx-1')).resolves.toBe(false)

    process.env.BACHS_API = 'key'
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'COMPLETED' }))
    await expect(adapter.verifyTransaction('tx/1')).resolves.toBe(true)
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.bachs.io/v1/checkout-sessions/tx%2F1',
      expect.objectContaining({ headers: { Authorization: 'Bearer key', Accept: 'application/json' } }),
    )

    fetchMock.mockResolvedValueOnce(jsonResponse({ payment_status: 'PAID' }))
    await expect(adapter.verifyTransaction('tx-2')).resolves.toBe(true)

    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'pending', payment_status: 'unpaid' }))
    await expect(adapter.verifyTransaction('tx-3')).resolves.toBe(false)

    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
    await expect(adapter.verifyTransaction('tx-4')).resolves.toBe(false)

    fetchMock.mockRejectedValueOnce(new Error('network down'))
    await expect(adapter.verifyTransaction('tx-5')).resolves.toBe(false)

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new Error('bad json') } })
    await expect(adapter.verifyTransaction('tx-6')).resolves.toBe(false)
  })
})

describe('verifyBachsWebhookSignature', () => {
  const body = '{"type":"checkout.completed"}'

  it('allows unsigned development webhooks only in explicit dev mode', () => {
    expect(verifyBachsWebhookSignature(body, {})).toBe(false)
    process.env.NODE_ENV = 'development'
    expect(verifyBachsWebhookSignature(body, {})).toBe(false)
    process.env.BACHS_ALLOW_UNSIGNED_WEBHOOKS = 'true'
    expect(verifyBachsWebhookSignature(body, {})).toBe(true)
    process.env.NODE_ENV = 'production'
    expect(verifyBachsWebhookSignature(body, {})).toBe(false)
  })

  it('verifies v2 signatures with multiple candidates and header formats', () => {
    process.env.BACHS_WEBHOOK_SECRET = 'whsec'
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    const timestamp = Math.floor(Date.now() / 1000)
    const signature = signedHeader(body, timestamp, 'whsec')

    const headers = new Headers({
      'x-bachs-signature-v2': `t=${timestamp},v1=deadbeef,v1=${signature}`,
    })
    expect(verifyBachsWebhookSignature(body, headers)).toBe(true)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature-v2': `t=${timestamp},v1=${signature}`,
      }),
    ).toBe(true)
    expect(verifyBachsWebhookSignature(body, headers, 'other-secret')).toBe(false)
    expect(verifyBachsWebhookSignature(`${body} `, headers)).toBe(false)
  })

  it('rejects stale, malformed, and missing signatures', () => {
    process.env.BACHS_WEBHOOK_SECRET = 'whsec'
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    const timestamp = Math.floor(Date.now() / 1000)
    const signature = signedHeader(body, timestamp, 'whsec')

    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature-v2': `t=${timestamp - 301},v1=${signature}`,
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature-v2': `garbage,t=abc,v1=${signature}`,
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature-v2': `t=${timestamp}`,
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature-v2': `v1=${signature}`,
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature-v2': `t=${timestamp},v1=short`,
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(
        body,
        { 'x-bachs-signature-v2': `t=${timestamp},v1=${signature}` },
        'whsec',
        0,
      ),
    ).toBe(true)
  })

  it('verifies legacy timestamp and signature headers', () => {
    process.env.BACHS_WEBHOOK_SECRET = 'whsec'
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    const timestamp = Math.floor(Date.now() / 1000)
    const signature = signedHeader(body, timestamp, 'whsec')

    expect(
      verifyBachsWebhookSignature(body, new Headers({
        'x-bachs-timestamp': String(timestamp),
        'x-bachs-signature': signature,
      })),
    ).toBe(true)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-timestamp': String(timestamp),
        'x-bachs-signature': signature,
      }),
    ).toBe(true)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-timestamp': String(timestamp),
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-signature': signature,
      }),
    ).toBe(false)
    expect(
      verifyBachsWebhookSignature(body, {
        'x-bachs-timestamp': 'not-a-number',
        'x-bachs-signature': signature,
      }),
    ).toBe(false)
  })
})
