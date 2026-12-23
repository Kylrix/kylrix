import { afterEach, describe, expect, it } from 'vitest'
import { resolveBillingNotifyUrl, resolveBillingSuccessUrl } from './urls'

const keys = [
  'BILLING_CALLBACK_BASE_URL',
  'BLOCKBEE_BILLING_BASE_URL',
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'APP_URL',
  'BILLING_NOTIFY_URL',
  'BLOCKBEE_NOTIFY_URL',
  'BILLING_SUCCESS_URL',
  'BLOCKBEE_REDIRECT_URL',
]

const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))

afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
})

function clear() {
  for (const key of keys) delete process.env[key]
}

describe('billing URLs', () => {
  it('falls back to canonical origin for localhost or missing app urls', () => {
    clear()
    expect(resolveBillingNotifyUrl()).toBe('https://kylrix.tech/billing/notify')
    expect(resolveBillingSuccessUrl()).toBe('https://kylrix.tech/billing/success')
    process.env.BETTER_AUTH_URL = 'http://localhost:3005/'
    expect(resolveBillingNotifyUrl()).toBe('https://kylrix.tech/billing/notify')
    process.env.APP_URL = 'http://127.0.0.1:3005'
    expect(resolveBillingSuccessUrl()).toBe('https://kylrix.tech/billing/success')
  })

  it('uses non-local app urls and appends /billing', () => {
    clear()
    process.env.NEXT_PUBLIC_APP_URL = 'https://example.test/'
    expect(resolveBillingNotifyUrl()).toBe('https://example.test/billing/notify')
    delete process.env.NEXT_PUBLIC_APP_URL
    process.env.APP_URL = 'https://other.test'
    expect(resolveBillingSuccessUrl()).toBe('https://other.test/billing/success')
    process.env.APP_URL = 'https://other.test/billing'
    expect(resolveBillingNotifyUrl()).toBe('https://other.test/billing/notify')
  })

  it('honors explicit billing base urls', () => {
    clear()
    process.env.BLOCKBEE_BILLING_BASE_URL = 'https://pay.test'
    expect(resolveBillingNotifyUrl()).toBe('https://pay.test/billing/notify')
    process.env.BILLING_CALLBACK_BASE_URL = 'https://pay.test/billing/'
    expect(resolveBillingSuccessUrl()).toBe('https://pay.test/billing/success')
  })

  it('honors explicit notify and success overrides', () => {
    clear()
    process.env.BLOCKBEE_NOTIFY_URL = 'https://hooks.test/ipn/'
    expect(resolveBillingNotifyUrl()).toBe('https://hooks.test/ipn')
    process.env.BILLING_NOTIFY_URL = 'https://hooks.test/override'
    expect(resolveBillingNotifyUrl()).toBe('https://hooks.test/override')
    process.env.BLOCKBEE_REDIRECT_URL = 'https://hooks.test/back/'
    expect(resolveBillingSuccessUrl()).toBe('https://hooks.test/back')
    process.env.BILLING_SUCCESS_URL = 'https://hooks.test/override-back'
    expect(resolveBillingSuccessUrl()).toBe('https://hooks.test/override-back')
  })
})
