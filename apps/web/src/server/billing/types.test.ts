import { describe, expect, it } from 'vitest'
import { PaymentMethod } from './types'

describe('billing types', () => {
  it('exposes payment method enum values', () => {
    expect(PaymentMethod.CRYPTO).toBe('CRYPTO')
    expect(PaymentMethod.CARD).toBe('CARD')
    expect(Object.values(PaymentMethod)).toEqual(['CRYPTO', 'CARD'])
  })
})
