import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  selfHosted: false,
  context: {
    tier: 'FREE',
    emailVerified: true,
  },
  execute: vi.fn(),
}))

vi.mock('./db/client', () => ({
  db: { $client: { execute: state.execute } },
}))

vi.mock('./billing/entitlements', () => ({
  selfHostedUnlockEnabled: () => state.selfHosted,
  resolveUserPlanContext: vi.fn(async () => ({
    tier: state.context.tier,
    emailVerified: state.context.emailVerified,
  })),
}))

vi.mock('./pats.server', () => ({
  TokenRateLimitError: class TokenRateLimitError extends Error {
    status = 429
    code: string
    retryAfter: number | null
    constructor(message: string, code = 'RATE_LIMITED', retryAfter: number | null = null) {
      super(message)
      this.code = code
      this.retryAfter = retryAfter
    }
  },
}))

import {
  enforceApiRateLimit,
  rateLimitsForTier,
  TIER_RATE_LIMITS,
  UNVERIFIED_RATE_LIMITS,
} from './rate-limits'

const auth = {
  userId: 'user-1',
  kind: 'pat' as const,
  tokenId: 'token-1',
  scopes: [],
  token: { id: 'token-1' },
} as unknown as Parameters<typeof enforceApiRateLimit>[0]

let counterResult = { minute_count: 1, hour_count: 1 }

beforeEach(() => {
  state.selfHosted = false
  state.context = { tier: 'FREE', emailVerified: true }
  counterResult = { minute_count: 1, hour_count: 1 }
  state.execute.mockReset()
  state.execute.mockImplementation(async (query: unknown) => {
    const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
    if (sql.includes('RETURNING')) {
      return { rows: [counterResult] }
    }
    return { rows: [] }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('rateLimitsForTier', () => {
  it('returns canonical windows and falls back to free', () => {
    expect(rateLimitsForTier('FREE')).toEqual({ perMinute: 30, perDay: 500 })
    expect(rateLimitsForTier('PRO')).toEqual({ perMinute: 600, perDay: 50_000 })
    expect(rateLimitsForTier('TEAMS')).toEqual({ perMinute: 3_000, perDay: 500_000 })
    expect(rateLimitsForTier('UNKNOWN' as never)).toEqual(TIER_RATE_LIMITS.FREE)
    expect(UNVERIFIED_RATE_LIMITS).toEqual({ perMinute: 8, perDay: 125 })
  })
})

describe('enforceApiRateLimit', () => {
  it('skips enforcement on self-hosted deployments', async () => {
    state.selfHosted = true
    await enforceApiRateLimit(auth)
    expect(state.execute).not.toHaveBeenCalled()
  })

  it('counts PAT, OAuth and tokenless actors in one per-user bucket', async () => {
    await enforceApiRateLimit(auth)
    await enforceApiRateLimit({ ...auth, tokenId: 'token-2' } as never)
    await enforceApiRateLimit({ ...auth, kind: 'oauth', tokenId: 'oauth-client' } as never)
    await enforceApiRateLimit({ ...auth, kind: 'agent', tokenId: undefined } as never)
    const counterWrites = state.execute.mock.calls
      .map(([query]) => String((query as { sql?: string } | null)?.sql ?? query))
      .filter((sql) => sql.includes('RETURNING'))
    expect(counterWrites).toHaveLength(4)
    expect(counterWrites.every((sql) => sql.includes('api_user_rate_state'))).toBe(true)
    expect(counterWrites.some((sql) => sql.includes('pat_rate_state'))).toBe(false)
  })

  it('enforces per-minute and per-day limits for verified actors', async () => {
    counterResult = { minute_count: 31, hour_count: 31 }
    await expect(enforceApiRateLimit(auth)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
    })
    counterResult = { minute_count: 1, hour_count: 501 }
    await expect(enforceApiRateLimit(auth)).rejects.toMatchObject({
      code: 'USAGE_EXCEEDED',
      status: 429,
    })
  })

  it('enforces stricter unverified limits with verification copy', async () => {
    state.context = { tier: 'PRO', emailVerified: false }
    counterResult = { minute_count: 9, hour_count: 9 }
    await expect(enforceApiRateLimit(auth)).rejects.toThrow(/Verify an email/)
    counterResult = { minute_count: 1, hour_count: 126 }
    await expect(enforceApiRateLimit(auth)).rejects.toThrow(/per day/)
  })

  it('handles missing counter rows with defaults', async () => {
    state.execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
      if (sql.includes('RETURNING')) return { rows: [] }
      return { rows: [] }
    })
    await enforceApiRateLimit(auth)
    await enforceApiRateLimit({ ...auth, kind: 'oauth' } as never)
  })

  it('recovers from one transient storage failure without bypassing limits', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    let failOnce = true
    state.execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
      if (sql.includes('RETURNING') && failOnce) {
        failOnce = false
        throw new Error('transient storage error')
      }
      if (sql.includes('RETURNING')) return { rows: [counterResult] }
      return { rows: [] }
    })
    await enforceApiRateLimit(auth)
    expect(errorLog).not.toHaveBeenCalled()
  })

  it('fails closed with 503 when rate-limit storage keeps failing', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    state.execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
      if (sql.includes('RETURNING')) throw 'boom'
      return { rows: [] }
    })
    await expect(enforceApiRateLimit(auth)).rejects.toMatchObject({
      code: 'RATE_LIMIT_UNAVAILABLE',
      status: 503,
    })
    expect(errorLog).toHaveBeenCalledWith('[rate-limit] Failed to enforce API rate limit:', 'boom')
  })
})
