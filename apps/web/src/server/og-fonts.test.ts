import { describe, expect, it } from 'vitest'
import { CLASH_DISPLAY_600_B64, SATOSHI_500_B64, SATOSHI_700_B64 } from './og-fonts'

describe('og fonts', () => {
  it('exports embedded base64 font payloads', () => {
    expect(CLASH_DISPLAY_600_B64.length).toBeGreaterThan(0)
    expect(SATOSHI_500_B64.length).toBeGreaterThan(0)
    expect(SATOSHI_700_B64.length).toBeGreaterThan(0)
    expect(CLASH_DISPLAY_600_B64).toMatch(/^[A-Za-z0-9+/=]+$/)
    expect(SATOSHI_500_B64).toMatch(/^[A-Za-z0-9+/=]+$/)
    expect(SATOSHI_700_B64).toMatch(/^[A-Za-z0-9+/=]+$/)
  })
})
