import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  results: [] as unknown[],
  hints: new Map<string, { planId?: string; months?: number }>(),
}))

function nextResult() {
  return state.results.shift()
}

function queryResult() {
  const result = nextResult()
  if (result instanceof Error) return Promise.reject(result)
  return {
    limit: () => Promise.resolve(result),
    then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  }
}

vi.mock('../db/client', () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => queryResult()),
      })),
    })),
  },
}))

vi.mock('./period', async () => {
  const actual = await vi.importActual<typeof import('./period')>('./period')
  return {
    ...actual,
    loadSubscriptionPlanHints: vi.fn(async () => state.hints),
  }
})

import {
  assertCanCreateWorkspace,
  assertProFeature,
  assertWorkspaceMemberCapacity,
  FREE_AGENT_KEY_LIMIT,
  FREE_WORKSPACE_LIMIT,
  FREE_WORKSPACE_MEMBER_LIMIT,
  invalidateUserPlanContext,
  normalizeBillingTier,
  PlanLimitError,
  PRO_WORKSPACE_MEMBER_LIMIT,
  resolveUserBillingTier,
  resolveUserPlanContext,
  selfHostedUnlockEnabled,
  tierHasTeamsFeatures,
  userHasTeamsAccess,
  workspaceMemberLimit,
} from './entitlements'

const envBefore = { SELFHOSTED: process.env.SELFHOSTED, SELFHOST_MODE: process.env.SELFHOST_MODE }

function clearEnv() {
  delete process.env.SELFHOSTED
  delete process.env.SELFHOST_MODE
}

beforeEach(() => {
  state.results = []
  state.hints = new Map()
  clearEnv()
  invalidateUserPlanContext()
})
afterEach(() => {
  clearEnv()
  if (envBefore.SELFHOSTED !== undefined) process.env.SELFHOSTED = envBefore.SELFHOSTED
  if (envBefore.SELFHOST_MODE !== undefined) process.env.SELFHOST_MODE = envBefore.SELFHOST_MODE
})

describe('plan constants and pure helpers', () => {
  it('exposes canonical limits and tiers', () => {
    expect(FREE_WORKSPACE_LIMIT).toBe(3)
    expect(FREE_WORKSPACE_MEMBER_LIMIT).toBe(2)
    expect(PRO_WORKSPACE_MEMBER_LIMIT).toBe(3)
    expect(FREE_AGENT_KEY_LIMIT).toBe(1)
    expect(normalizeBillingTier(null)).toBe('FREE')
    expect(normalizeBillingTier('basic')).toBe('FREE')
    expect(normalizeBillingTier('starter')).toBe('FREE')
    expect(normalizeBillingTier('pro-month')).toBe('PRO')
    expect(normalizeBillingTier('CONTRIBUTOR')).toBe('CONTRIBUTOR')
    expect(normalizeBillingTier('lifetime')).toBe('LIFETIME')
    expect(normalizeBillingTier('org')).toBe('ORG')
    expect(normalizeBillingTier('ORG_TEAM')).toBe('ORG')
    expect(normalizeBillingTier('team')).toBe('TEAMS')
    expect(normalizeBillingTier('unknown')).toBe('FREE')
  })

  it('detects self-hosted flags', () => {
    expect(selfHostedUnlockEnabled()).toBe(false)
    process.env.SELFHOSTED = ' yes '
    expect(selfHostedUnlockEnabled()).toBe(true)
    delete process.env.SELFHOSTED
    process.env.SELFHOST_MODE = 'on'
    expect(selfHostedUnlockEnabled()).toBe(true)
    process.env.SELFHOST_MODE = 'false'
    expect(selfHostedUnlockEnabled()).toBe(false)
  })

  it('checks teams features and member limits', () => {
    expect(tierHasTeamsFeatures('TEAMS')).toBe(true)
    expect(tierHasTeamsFeatures('ORG')).toBe(true)
    expect(tierHasTeamsFeatures('LIFETIME')).toBe(true)
    expect(tierHasTeamsFeatures('PRO')).toBe(false)
    const context = {
      tier: 'PRO' as const,
      expiresAt: null,
      seats: null,
      proAccess: true,
      teamsAccess: false,
      selfHosted: false,
      emailVerified: true,
    }
    expect(workspaceMemberLimit({ ...context, selfHosted: true })).toBeNull()
    expect(workspaceMemberLimit({ ...context, teamsAccess: true, seats: 10 })).toBe(10)
    expect(workspaceMemberLimit(context)).toBe(PRO_WORKSPACE_MEMBER_LIMIT)
    expect(workspaceMemberLimit({ ...context, proAccess: false })).toBe(FREE_WORKSPACE_MEMBER_LIMIT)
  })

  it('asserts pro features and builds plan limit errors', () => {
    const context = {
      tier: 'FREE' as const,
      expiresAt: null,
      seats: null,
      proAccess: false,
      teamsAccess: false,
      selfHosted: false,
      emailVerified: true,
    }
    expect(() => assertProFeature(context, 'Flows')).toThrow(PlanLimitError)
    try {
      assertProFeature(context, 'Flows')
    } catch (error) {
      expect((error as PlanLimitError).status).toBe(402)
      expect((error as PlanLimitError).code).toBe('pro_plan_required')
      expect((error as Error).message).toContain('Flows is available')
    }
    expect(() => assertProFeature({ ...context, proAccess: true }, 'Flows')).not.toThrow()
    expect(() => assertProFeature({ ...context, selfHosted: true }, 'Flows')).not.toThrow()
    const error = new PlanLimitError('limited')
    expect(error.code).toBe('plan_limit')
    expect(error.name).toBe('PlanLimitError')
  })
})

describe('resolveUserPlanContext', () => {
  it('returns free context without a user id and self-hosted context with the flag', async () => {
    expect(await resolveUserPlanContext('')).toEqual({
      tier: 'FREE',
      expiresAt: null,
      seats: null,
      proAccess: false,
      teamsAccess: false,
      selfHosted: false,
      emailVerified: true,
    })
    process.env.SELFHOSTED = 'true'
    expect(await resolveUserPlanContext('user-1')).toEqual({
      tier: 'TEAMS',
      expiresAt: null,
      seats: null,
      proAccess: true,
      teamsAccess: true,
      selfHosted: true,
      emailVerified: true,
    })
  })

  it('resolves active contributor grants and caches context', async () => {
    const checked = new Date().toISOString()
    state.results.push([{ isContributor: true, lastChecked: checked, emailVerified: true }], [])
    const context = await resolveUserPlanContext('user-contrib')
    expect(context.tier).toBe('CONTRIBUTOR')
    expect(context.proAccess).toBe(true)
    expect(context.teamsAccess).toBe(false)
    expect(context.expiresAt).toBeTruthy()

    const again = await resolveUserPlanContext('user-contrib')
    expect(again).toEqual(context)
    invalidateUserPlanContext('user-contrib')
    invalidateUserPlanContext()
  })

  it('expires stale contributor grants and missing check timestamps stay active', async () => {
    state.results.push(
      [{ isContributor: true, lastChecked: '2020-01-01T00:00:00.000Z', emailVerified: true }],
      [],
    )
    const expired = await resolveUserPlanContext('user-old-contrib')
    expect(expired.tier).toBe('FREE')

    state.results.push([{ isContributor: true, lastChecked: null, emailVerified: false }], [])
    const missingDate = await resolveUserPlanContext('user-no-date')
    expect(missingDate.tier).toBe('CONTRIBUTOR')
    expect(missingDate.emailVerified).toBe(false)
  })

  it('resolves subscriptions by tier, expiry, seats and metadata hints', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    const past = new Date(Date.now() - 86_400_000).toISOString()
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-pro',
          status: 'active',
          tier: 'PRO',
          plan: '',
          metadata: null,
          currentPeriodEnd: future,
          currentPeriodStart: null,
          seats: null,
        },
        {
          id: 'sub-teams',
          status: 'active',
          tier: 'TEAMS',
          plan: '',
          metadata: null,
          currentPeriodEnd: future,
          currentPeriodStart: null,
          seats: 8,
        },
        {
          id: 'sub-expired',
          status: 'active',
          tier: 'PRO',
          plan: '',
          metadata: JSON.stringify({ expiresAt: past }),
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
        {
          id: 'sub-canceled',
          status: 'canceled',
          tier: 'LIFETIME',
          plan: '',
          metadata: null,
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
      ],
    )
    state.hints.set('sub-pro', { planId: 'PRO_MONTH', months: 1 })
    const context = await resolveUserPlanContext('user-teams')
    expect(context.tier).toBe('TEAMS')
    expect(context.teamsAccess).toBe(true)
    expect(context.seats).toBe(8)
  })

  it('handles lifetime, fallback plan fields, legacy teams seats and metadata grants', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-life',
          status: 'active',
          tier: 'FREE',
          plan: 'lifetime',
          metadata: 'not-json',
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
      ],
    )
    expect((await resolveUserPlanContext('user-life')).tier).toBe('LIFETIME')

    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-team-legacy',
          status: 'active',
          tier: '',
          plan: '',
          metadata: JSON.stringify({ plan: 'teams', expiresAt: future }),
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: 1,
        },
        {
          id: 'sub-grant',
          status: 'active',
          tier: 'PRO',
          plan: '',
          metadata: JSON.stringify({ contributorGrant: true, currentPeriodEnd: future }),
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
      ],
    )
    const legacy = await resolveUserPlanContext('user-legacy')
    expect(legacy.tier).toBe('TEAMS')
    expect(legacy.seats).toBeNull()

    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-team-legacy-only',
          status: 'active',
          tier: 'TEAMS',
          plan: '',
          metadata: JSON.stringify({ currentPeriodEnd: future }),
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: 1,
        },
      ],
    )
    const teams = await resolveUserPlanContext('user-team-legacy-only')
    expect(teams.tier).toBe('TEAMS')
    expect(teams.seats).toBeNull()
  })

  it('handles active free subscriptions, malformed metadata, invalid dates, and metadata plan ids', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    const start = new Date(Date.now() - 60_000).toISOString()
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-canceled-first',
          status: 'canceled',
          tier: 'PRO',
          plan: '',
          metadata: null,
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
        {
          id: 'sub-free',
          status: 'active',
          tier: '',
          plan: '',
          metadata: '42',
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
        {
          id: 'sub-invalid-date',
          status: 'active',
          tier: 'PRO',
          plan: '',
          metadata: JSON.stringify({ expiresAt: 'not-a-date' }),
          currentPeriodEnd: 'not-a-date',
          currentPeriodStart: null,
          seats: null,
        },
        {
          id: 'sub-no-expiry',
          status: 'active',
          tier: 'PRO',
          plan: '',
          metadata: null,
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
        {
          id: 'sub-meta-plan',
          status: 'active',
          tier: '',
          plan: '',
          metadata: JSON.stringify({
            planId: 'PRO_YEAR',
            currentPeriodStart: start,
            expiresAt: future,
          }),
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: null,
        },
      ],
    )
    const context = await resolveUserPlanContext('user-mixed')
    expect(context.tier).toBe('PRO')
    expect(context.expiresAt).toBeTruthy()
  })

  it('keeps the latest expiry across same-tier subscriptions', async () => {
    const base = Date.now()
    const t0 = new Date(base + 60_000).toISOString()
    const t1 = new Date(base + 120_000).toISOString()
    const t2 = new Date(base + 180_000).toISOString()
    const sub = (id: string, end: string | null) => ({
      id,
      status: 'active',
      tier: 'PRO',
      plan: '',
      metadata: null,
      currentPeriodEnd: end,
      currentPeriodStart: null,
      seats: null,
    })
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [sub('first', null), sub('second', t0), sub('third', t2), sub('earlier', t1)],
    )
    const context = await resolveUserPlanContext('user-same-tier')
    expect(context.tier).toBe('PRO')
    expect(context.expiresAt).toBe(t2)
  })

  it('treats a teams subscription with missing seats as legacy unlimited seats', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString()
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-team-null',
          status: 'active',
          tier: 'TEAMS',
          plan: '',
          metadata: null,
          currentPeriodEnd: future,
          currentPeriodStart: null,
          seats: null,
        },
      ],
    )
    const context = await resolveUserPlanContext('user-team-null')
    expect(context.tier).toBe('TEAMS')
    expect(context.seats).toBeNull()
  })

  it('prunes expired plan context cache entries past the size cap', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
      const userRow = { isContributor: false, lastChecked: null, emailVerified: true }
      for (let i = 0; i < 5_000; i += 1) {
        state.results.push([userRow], [])
        await resolveUserPlanContext(`fill-user-${i}`)
      }
      vi.advanceTimersByTime(31_000)
      state.results.push([userRow], [])
      await resolveUserPlanContext('fresh-user')
      state.results.push([userRow], [])
      const trigger = await resolveUserPlanContext('trigger-user')
      expect(trigger.tier).toBe('FREE')
    } finally {
      vi.useRealTimers()
    }
  })

  it('falls back to free when billing lookup throws and returns billing tier', async () => {
    state.results.push(new Error('db down'))
    expect((await resolveUserPlanContext('user-error')).tier).toBe('FREE')
    state.results.push([{ isContributor: false, lastChecked: null, emailVerified: false }], [])
    expect(await resolveUserBillingTier('user-error')).toEqual({ tier: 'FREE', expiresAt: null })
  })
})

describe('workspace and seat guards', () => {
  it('enforces workspace creation limits unless pro or self-hosted', async () => {
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [],
      Array.from({ length: 3 }, () => ({ id: 'ws' })),
    )
    await expect(assertCanCreateWorkspace('user-free')).rejects.toMatchObject({
      code: 'workspace_limit_reached',
    })

    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [],
      [{ id: 'ws-1' }],
    )
    await expect(assertCanCreateWorkspace('user-few')).resolves.toBeUndefined()

    state.results.push(
      [{ isContributor: true, lastChecked: null, emailVerified: true }],
      [],
    )
    await expect(assertCanCreateWorkspace('user-pro')).resolves.toBeUndefined()
  })

  it('allows workspace membership below the free capacity limit', async () => {
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [],
      [{ id: 'm1' }],
    )
    await expect(assertWorkspaceMemberCapacity('user-free-ok', 'ws')).resolves.toBeUndefined()
  })

  it('enforces workspace member capacities and explains each upgrade path', async () => {
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [],
      [{ id: 'm1' }, { id: 'm2' }],
    )
    await expect(assertWorkspaceMemberCapacity('user-free', 'ws')).rejects.toThrow(
      /Free workspaces include up to 2 people/,
    )

    state.results.push(
      [{ isContributor: true, lastChecked: null, emailVerified: true }],
      [],
      [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }],
    )
    await expect(assertWorkspaceMemberCapacity('user-pro', 'ws')).rejects.toThrow(
      /Pro workspaces include up to 3 people/,
    )

    const future = new Date(Date.now() + 86_400_000).toISOString()
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [
        {
          id: 'sub-teams',
          status: 'active',
          tier: 'TEAMS',
          plan: '',
          metadata: JSON.stringify({ currentPeriodEnd: future }),
          currentPeriodEnd: null,
          currentPeriodStart: null,
          seats: 5,
        },
      ],
    )
    state.results.push([{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }, { id: 'm4' }, { id: 'm5' }])
    await expect(assertWorkspaceMemberCapacity('user-teams', 'ws')).rejects.toThrow(
      /This Team plan includes 5 seats/,
    )

    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [{
        id: 'sub-grant-only',
        status: 'active',
        tier: 'PRO',
        plan: '',
        metadata: JSON.stringify({ contributorGrant: true, currentPeriodEnd: future }),
        currentPeriodEnd: null,
        currentPeriodStart: null,
        seats: null,
      }],
    )
    expect((await resolveUserPlanContext('user-grant-only')).tier).toBe('CONTRIBUTOR')
  })

  it('skips member capacity checks for unlimited contexts', async () => {
    process.env.SELFHOSTED = 'true'
    await expect(assertWorkspaceMemberCapacity('anyone', 'ws')).resolves.toBeUndefined()
  })

  it('reports teams access safely', async () => {
    expect(await userHasTeamsAccess('')).toBe(false)
    state.results.push(
      [{ isContributor: false, lastChecked: null, emailVerified: true }],
      [],
    )
    expect(await userHasTeamsAccess('user-free')).toBe(false)
  })
})
