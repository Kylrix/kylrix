import { generateKeyPairSync, sign } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBlockBeeCheckoutState,
  shouldVerifyBlockBeeWebhookSignature,
  verifyBlockBeeWebhookPostSignature,
} from './blockbee-verify'

const keys = ['BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM', 'NODE_ENV', 'BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS', 'BLOCKBEE_API', 'BLOCKBEE_API_BASE']
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))

afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
  vi.restoreAllMocks()
})

describe('verifyBlockBeeWebhookPostSignature', () => {
  it('verifies a valid RSA-SHA256 signature and rejects tampering', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    process.env.BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    const body = JSON.stringify({ payment_id: 'p1', is_paid: true })
    const sig = sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64')
    expect(verifyBlockBeeWebhookPostSignature(body, sig)).toBe(true)
    expect(verifyBlockBeeWebhookPostSignature(body, Buffer.alloc(256).toString('base64'))).toBe(false)
    expect(verifyBlockBeeWebhookPostSignature(`${body} `, sig)).toBe(false)
  })

  it('falls back to the default public key when no key is configured', () => {
    delete process.env.BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM
    expect(verifyBlockBeeWebhookPostSignature('body', 'YWJj')).toBe(false)
  })

  it('rejects missing inputs and malformed signatures', () => {
    expect(verifyBlockBeeWebhookPostSignature('', 'sig')).toBe(false)
    expect(verifyBlockBeeWebhookPostSignature('body', '')).toBe(false)
    expect(verifyBlockBeeWebhookPostSignature('body', null)).toBe(false)
    process.env.BLOCKBEE_WEBHOOK_PUBLIC_KEY_PEM = 'not-a-key'
    expect(verifyBlockBeeWebhookPostSignature('body', 'YWJj')).toBe(false)
  })
})

describe('shouldVerifyBlockBeeWebhookSignature', () => {
  it('always verifies in production and respects the local override', () => {
    delete process.env.NODE_ENV
    delete process.env.BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS
    expect(shouldVerifyBlockBeeWebhookSignature()).toBe(true)
    process.env.BLOCKBEE_ALLOW_UNSIGNED_WEBHOOKS = 'true'
    expect(shouldVerifyBlockBeeWebhookSignature()).toBe(false)
    process.env.NODE_ENV = 'production'
    expect(shouldVerifyBlockBeeWebhookSignature()).toBe(true)
  })
})

describe('fetchBlockBeeCheckoutState', () => {
  it('returns unknown without credentials or payment id', async () => {
    delete process.env.BLOCKBEE_API
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unknown')
    process.env.BLOCKBEE_API = 'key'
    expect(await fetchBlockBeeCheckoutState('')).toBe('unknown')
  })

  it('parses paid, unpaid, pending and unknown responses', async () => {
    process.env.BLOCKBEE_API = 'key'
    process.env.BLOCKBEE_API_BASE = 'https://blockbee.test/'
    const mockFetch = vi.fn()
    vi.stubGlobal('fetch', mockFetch)

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', is_paid: true }), { status: 200 }))
    expect(await fetchBlockBeeCheckoutState('p 1')).toBe('paid')

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', is_paid: 1 }), { status: 200 }))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('paid')

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', is_expired: 'true' }), { status: 200 }))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unpaid')

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', is_pending: true, is_expired: true }), { status: 200 }))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unknown')

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'error' }), { status: 200 }))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unknown')

    mockFetch.mockResolvedValueOnce(new Response('null', { status: 200 }))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unknown')

    mockFetch.mockResolvedValueOnce(new Response('{}', { status: 500 }))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unknown')

    mockFetch.mockRejectedValueOnce(new Error('network'))
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('unknown')

    expect(mockFetch.mock.calls[0]?.[0]).toContain('https://blockbee.test/checkout/logs/?apikey=key&token=p%201')
  })

  it('uses the default BlockBee API base when unset', async () => {
    process.env.BLOCKBEE_API = 'key'
    delete process.env.BLOCKBEE_API_BASE
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'success', is_paid: true }), { status: 200 }),
    )
    vi.stubGlobal('fetch', mockFetch)
    expect(await fetchBlockBeeCheckoutState('p1')).toBe('paid')
    expect(mockFetch.mock.calls[0]?.[0]).toBe(
      'https://api.blockbee.io/checkout/logs/?apikey=key&token=p1',
    )
  })
})
