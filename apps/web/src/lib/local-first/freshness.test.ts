import { describe, expect, it } from 'vitest'
import { LOCAL_FIRST_RETRY_MS, LOCAL_FIRST_TTL_MS } from './freshness'

describe('local-first freshness constants', () => {
  it('uses a 10 minute revalidation window and 30 second retry', () => {
    expect(LOCAL_FIRST_TTL_MS).toBe(10 * 60_000)
    expect(LOCAL_FIRST_RETRY_MS).toBe(30_000)
  })
})
