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

vi.mock('./pats', () => ({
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

  it('counts PAT, OAuth and tokenless actors and allows requests under limits', async () => {
    await enforceApiRateLimit(auth)
    expect(state.execute).toHaveBeenCalledWith(expect.objectContaining({ sql: expect.stringContaining('pat_rate_state') }))

    await enforceApiRateLimit({ ...auth, kind: 'oauth', tokenId: 'token-1' } as never)
    expect(state.execute).toHaveBeenCalledWith(expect.objectContaining({ sql: expect.stringContaining('api_user_rate_state') }))

    await enforceApiRateLimit({ ...auth, kind: 'agent', tokenId: undefined } as never)
    expect(state.execute).toHaveBeenCalledWith(expect.objectContaining({ sql: expect.stringContaining('api_user_rate_state') }))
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

  it('retries schema setup after a schema initialization failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.resetModules()
    const { enforceApiRateLimit: freshEnforce } = await import('./rate-limits')
    let failSchema = true
    state.execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
      if (sql.includes('CREATE TABLE') && failSchema) {
        failSchema = false
        throw new Error('schema init failed')
      }
      if (sql.includes('RETURNING')) return { rows: [counterResult] }
      return { rows: [] }
    })
    await freshEnforce(auth)
    expect(warn).toHaveBeenCalledWith(
      '[rate-limit] Failed to enforce API rate limit:',
      'schema init failed',
    )
    await freshEnforce(auth)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('logs non-Error enforcement failures as strings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    state.execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
      if (sql.includes('RETURNING')) throw 'boom'
      return { rows: [] }
    })
    await enforceApiRateLimit(auth)
    expect(warn).toHaveBeenCalledWith('[rate-limit] Failed to enforce API rate limit:', 'boom')
  })

  it('keeps the schema setup promise and retries after setup failures', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.resetModules()
    const { enforceApiRateLimit: freshEnforce } = await import('./rate-limits')
    let failOnce = true
    state.execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : String((query as { sql?: string }).sql ?? '')
      if (sql.includes('RETURNING') && failOnce) {
        failOnce = false
        throw new Error('schema unavailable')
      }
      if (sql.includes('RETURNING')) return { rows: [counterResult] }
      return { rows: [] }
    })
    await freshEnforce(auth)
    expect(warn).toHaveBeenCalledWith(
      '[rate-limit] Failed to enforce API rate limit:',
      'schema unavailable',
    )
    await freshEnforce(auth)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
