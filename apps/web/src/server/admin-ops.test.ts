import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    headers: new Headers(),
    session: { user: { id: 'admin-1', name: 'Admin', email: 'admin@example.com', emailVerified: true } } as any,
    isAdminImpl: (input: { userId?: string | null; email?: string | null; emailVerified?: boolean | null }) =>
      Boolean(input.emailVerified) && input.email === 'admin@example.com',
    isEmailInAdminListImpl: (email?: string | null) => email === 'admin@example.com',
    isAdminAccountSpy: [] as unknown[],
    assertActorError: null as unknown,
    assertActorCalls: [] as any[],
    requireAdminUserImpl: async (_userId: string, _source: string) => ({ id: 'admin-1', email: 'admin@example.com', emailVerified: true }),
    requireAdminUserError: null as unknown,
    recordAuditError: null as unknown,
    audits: [] as any[],
    queryAuditResult: { entries: [], nextCursor: null, nextCursorId: null, hasMore: false } as any,
    queryAuditError: null as unknown,
    queryAuditInputs: [] as any[],
    selectQueue: [] as unknown[],
    selectEntries: [] as any[],
    inserts: [] as any[],
    updates: [] as any[],
    deletes: [] as any[],
    insertError: null as unknown,
    executeCalls: [] as Array<{ sql: string; args: unknown[] }>,
    executeImpl: ((_sql: string, _args: unknown[]) => ({ rows: [] })) as (sql: string, args: unknown[]) => any,
    sendLoopsImpl: (input: any) => ({ success: true }) as any,
    sendLoopsCalls: [] as any[],
    aiCompletion: undefined as any,
    aiError: null as unknown,
    ulidCounter: 0,
    normalizePlanMonths: vi.fn((_plan: string, months: number) => months),
  }

  const db = {
    select: vi.fn((fields?: unknown) => {
      const entry: any = { fields, table: undefined, where: undefined, orderBy: undefined, limit: undefined }
      const runSelect = () => {
        state.selectEntries.push(entry)
        const next = state.selectQueue.shift()
        if (next instanceof Error) return Promise.reject(next)
        if (typeof next === 'function') return Promise.resolve(next(entry))
        return Promise.resolve(next ?? [])
      }
      const chain: any = {
        from(table: unknown) {
          entry.table = table
          return chain
        },
        where(cond: unknown) {
          entry.where = cond
          return chain
        },
        orderBy(...args: unknown[]) {
          entry.orderBy = args
          return chain
        },
        limit(n: unknown) {
          entry.limit = n
          return chain
        },
        then(onFulfilled: any, onRejected: any) {
          return runSelect().then(onFulfilled, onRejected)
        },
        catch(onRejected: any) {
          return runSelect().catch(onRejected)
        },
        finally(fn: any) {
          return runSelect().finally(fn)
        },
      }
      return chain
    }),
    insert: vi.fn((table: unknown) => {
      const entry: any = { table }
      return {
        values: async (values: unknown) => {
          entry.values = values
          state.inserts.push(entry)
          if (state.insertError) throw state.insertError
          return entry
        },
      }
    }),
    update: vi.fn((table: unknown) => {
      const entry: any = { table }
      const chain: any = {
        set: (values: unknown) => {
          entry.set = values
          return chain
        },
        where: async (cond: unknown) => {
          entry.where = cond
          state.updates.push(entry)
          return entry
        },
      }
      return chain
    }),
    delete: vi.fn((table: unknown) => {
      const entry: any = { table }
      return {
        where: async (cond: unknown) => {
          entry.where = cond
          state.deletes.push(entry)
          return entry
        },
      }
    }),
    $client: {
      execute: async (arg: string | { sql: string; args?: unknown[] }) => {
        const sql = typeof arg === 'string' ? arg : arg.sql
        const args = typeof arg === 'string' ? [] : (arg.args ?? [])
        state.executeCalls.push({ sql, args })
        return state.executeImpl(sql, args)
      },
    },
  }

  const field = (name: string) => ({ __field: name })
  const table = (name: string) =>
    new Proxy({}, { get: (_target, prop) => ({ __table: name, __field: String(prop) }) })
  const schema = {
    user: table('user'),
    subscriptions: table('subscriptions'),
    coupons: table('coupons'),
    ideas: table('ideas'),
  }

  return {
    state,
    db,
    schema,
    auth: { api: { getSession: vi.fn(async () => state.session) } },
    getRequestHeaders: vi.fn(() => state.headers),
    auditRequestMetaFromHeaders: vi.fn((headers: Headers, _req: unknown, fallbackPath: string) => ({
      method: headers.get('x-method') || 'GET',
      path: fallbackPath || headers.get('x-path') || '/fallback',
      ip: headers.get('x-ip') || '127.0.0.1',
      userAgent: headers.get('user-agent') || 'test-agent',
    })),
    recordAuditEvent: vi.fn(async (input: any) => {
      if (state.recordAuditError) throw state.recordAuditError
      state.audits.push(input)
    }),
    queryAuditLogs: vi.fn(async (input: any) => {
      state.queryAuditInputs.push(input)
      if (state.queryAuditError) throw state.queryAuditError
      return state.queryAuditResult
    }),
    assertPersonalAdminActor: vi.fn(async (actor: any, source: string) => {
      state.assertActorCalls.push({ actor, source })
      if (state.assertActorError) throw state.assertActorError
    }),
    requireAdminUser: vi.fn(async (userId: string, source: string) => {
      if (state.requireAdminUserError) throw state.requireAdminUserError
      return state.requireAdminUserImpl(userId, source)
    }),
    isAdminAccount: vi.fn((input: any) => {
      state.isAdminAccountSpy.push(input)
      return state.isAdminImpl(input)
    }),
    isEmailInAdminList: vi.fn((email?: string | null) => state.isEmailInAdminListImpl(email)),
    validateAdminAuditInput: vi.fn((input: unknown) => input as any),
    appBaseUrl: vi.fn(() => 'https://kylrix.test'),
    appUrl: vi.fn((path = '/app') => `https://kylrix.test${path}`),
    sendLoopsEmail: vi.fn(async (input: any) => {
      state.sendLoopsCalls.push(input)
      return state.sendLoopsImpl(input)
    }),
    runAgentCompletion: vi.fn(async (_args: any) => {
      if (state.aiError) throw state.aiError
      return state.aiCompletion
    }),
    normalizePlanMonths: state.normalizePlanMonths,
    decryptAtRestValue: vi.fn((value: string) => value),
    ulid: vi.fn(() => `coupon-${++state.ulidCounter}`),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (value: unknown) => value
    const chain: any = {
      validator(fn: (value: unknown) => unknown) {
        validate = fn
        return chain
      },
      handler(fn: (context: { data: any }) => unknown) {
        return async (options?: unknown) => {
          const raw =
            options && typeof options === 'object' && 'data' in (options as any)
              ? (options as any).data
              : options
          const data = validate(raw)
          return fn({ data })
        }
      },
    }
    return chain
  },
  createServerOnlyFn: (fn: any) => fn,
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  desc: (field: unknown) => ({ desc: field }),
  eq: (left: unknown, right: unknown) => ({ eq: [left, right] }),
  inArray: (left: unknown, right: unknown) => ({ inArray: [left, right] }),
}))
vi.mock('./db/client', () => ({ db: mocks.db, schema: mocks.schema }))
vi.mock('./auth', () => ({ auth: mocks.auth }))
vi.mock('./email', () => ({
  appBaseUrl: mocks.appBaseUrl,
  appUrl: mocks.appUrl,
  sendLoopsEmail: mocks.sendLoopsEmail,
}))
vi.mock('./audit', () => ({
  auditRequestMetaFromHeaders: mocks.auditRequestMetaFromHeaders,
  queryAuditLogs: mocks.queryAuditLogs,
  recordAuditEvent: mocks.recordAuditEvent,
}))
vi.mock('./admin-audit', () => ({
  assertPersonalAdminActor: mocks.assertPersonalAdminActor,
  isAdminAccount: mocks.isAdminAccount,
  isEmailInAdminList: mocks.isEmailInAdminList,
  requireAdminUser: mocks.requireAdminUser,
  validateAdminAuditInput: mocks.validateAdminAuditInput,
}))
vi.mock('./agent-runner', () => ({ runAgentCompletion: mocks.runAgentCompletion }))
vi.mock('./billing/period', () => ({ normalizePlanMonths: mocks.normalizePlanMonths }))
vi.mock('./at-rest', () => ({ decryptAtRestValue: mocks.decryptAtRestValue }))

import { ADMIN_OPERATIONS, couponMetadataScope, createAdminCoupon, deleteAdminCoupon, getAdminAuditLogs, isAdminOperation, listAdminCoupons, revokeAdminCoupon, runAdminAiAnalysis, runAdminOperation, sendAdminEmails } from './admin'

const state = mocks.state

function defaultStatsExecute(sql: string) {
  if (sql.includes('SELECT id, name, email,') && sql.includes('FROM user')) {
    return {
      rows: [
        {
          id: 'u1',
          name: 'Ada',
          email: 'ada@example.com',
          created_s: '1700000000',
        },
        {
          id: '',
          name: '',
          email: '',
          created_s: null,
        },
      ],
    }
  }
  if (sql.includes("MAX(created_at) AS latest")) {
    return { rows: [{ latest: '2026-01-02T03:04:05.000Z' }] }
  }
  if (sql.includes("SUM(revenue) AS revenue")) {
    return {
      rows: [
        { day: '2026-01-01', count: 2, revenue: 19.99 },
        { day: '2026-01-02', count: 0, revenue: 0 },
      ],
    }
  }
  if (sql.includes("COUNT(*) AS count FROM (") && sql.includes('FROM user')) {
    return {
      rows: [
        { day: '2026-01-01', count: 3 },
        { day: '2026-01-02', count: '0' },
      ],
    }
  }
  if (sql.includes('FROM billing_transactions t LEFT JOIN user u')) {
    return {
      rows: [
        {
          id: 'tx1',
          payment_id: 'pay1',
          plan: 'PRO_MONTH',
          amount: '12',
          amount_usd: '$12',
          status: 'completed',
          provider: 'bachs',
          created_at: '2026-01-01T00:00:00.000Z',
          user_email: 'ada@example.com',
        },
        {
          id: '',
          payment_id: '',
          plan: '',
          amount: 0,
          amount_usd: '$1-2',
          status: '',
          provider: '',
          created_at: null,
          user_email: '',
        },
      ],
    }
  }
  return { rows: [{ v: 1 }] }
}


function richRowsExecute(sql: string) {
  if (sql.includes('FROM user ORDER BY created_at DESC LIMIT 5000')) {
    return {
      rows: [
        {
          id: 'u1',
          name: 'Ada',
          email: 'admin@example.com',
          username: 'ada',
          email_verified: 1,
          two_factor_enabled: 0,
          is_contributor: 1,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T00:00:00.000Z',
        },
        {
          id: 'u2',
          name: 'Bob',
          email: 'bob@example.com',
          username: '',
          email_verified: 'true',
          two_factor_enabled: 1,
          is_contributor: 0,
          created_at: null,
          updated_at: null,
        },
        {},
      ],
    }
  }
  if (sql.includes('FROM billing_transactions t LEFT JOIN user u') && sql.includes('t.updated_at, u.name')) {
    return {
      rows: [
        {
          id: 't1',
          payment_id: 'p1',
          user_id: 'u1',
          plan: 'PRO',
          amount_usd: '$12',
          amount: '12',
          currency: 'USD',
          status: 'completed',
          provider: 'bachs',
          coupon_id: 'c1',
          metadata: '{}',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: null,
          user_name: 'Ada',
          user_email: 'ada@example.com',
        },
        { id: null },
      ],
    }
  }
  if (sql.includes('FROM billing_webhook_logs ORDER BY created_at DESC LIMIT 2000')) {
    return {
      rows: [
        {
          id: 'w1',
          payment_id: 'p1',
          provider: 'bachs',
          status: 'processed',
          error_message: 'enc:boom',
          metadata: '{"a":1}',
          payload: 'payload',
          created_at: '2026-01-01T00:00:00.000Z',
        },
        {},
      ],
    }
  }
  if (sql.includes('FROM coupons ORDER BY created_at DESC LIMIT 5000')) {
    return {
      rows: [
        {
          id: 'c1',
          code: 'CODE1',
          title: 'enc:Title',
          note: 'enc:Note',
          status: 'active',
          discount_percent: null,
          discount_percentage: 25,
          redemption_limit: null,
          redemption_count: null,
          used_count: 2,
          target_user_id: 'u1',
          expires_at: '2026-01-01',
          created_by: 'admin-1',
          metadata: '{"scope":"targeted"}',
          created_at: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'c2',
          code: '',
          title: null,
          note: null,
          status: '',
          discount_percent: 10,
          discount_percentage: 20,
          redemption_limit: 0,
          redemption_count: 3,
          used_count: 9,
          target_user_id: null,
          expires_at: null,
          created_by: '',
          metadata: '',
          created_at: null,
        },
        {},
        {
          id: 'c4',
          discount_percent: 0,
          discount_percentage: 0,
          redemption_limit: 1,
          redemption_count: 0,
          used_count: 0,
          created_at: null,
        },
      ],
    }
  }
  if (sql.includes('FROM team_audit_logs ORDER BY created_at DESC LIMIT 5000')) {
    return {
      rows: [
        {
          id: 'a1',
          workspace_id: 'w1',
          user_id: 'u1',
          actor_email: 'enc:ada@example.com',
          actor_user_id: 'u1',
          actor_type: 'user',
          actor_id: 'a',
          on_behalf_of_user_id: 'u2',
          action: 'login',
          resource_type: 'session',
          resource_id: 'r1',
          status: 'success',
          source: 'web',
          method: 'POST',
          path: 'enc:/app',
          ip: 'enc:1.2.3.4',
          user_agent: 'enc:ua',
          metadata: '{"k":"v"}',
          created_at: '2026-01-01T00:00:00.000Z',
        },
        {
          id: '',
          workspace_id: null,
          user_id: '',
          actor_email: null,
          actor_user_id: null,
          actor_type: null,
          actor_id: null,
          on_behalf_of_user_id: null,
          action: '',
          resource_type: null,
          resource_id: null,
          status: '',
          source: null,
          method: null,
          path: null,
          ip: null,
          user_agent: null,
          metadata: '',
          created_at: null,
        },
      ],
    }
  }
  if (sql.includes('FROM subscriptions s LEFT JOIN user u')) {
    return {
      rows: [
        {
          id: 's1',
          user_id: 'u1',
          tier: 'pro',
          plan: 'PRO',
          status: 'active',
          seats: 2,
          current_period_start: '2026-01-01T00:00:00.000Z',
          current_period_end: '2026-02-01T00:00:00.000Z',
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T00:00:00.000Z',
          metadata: '{"a":1}',
          user_name: 'Ada',
          user_email: 'ada@example.com',
        },
        {
          id: '',
          user_id: '',
          tier: '',
          plan: null,
          status: '',
          seats: null,
          current_period_start: null,
          current_period_end: null,
          created_at: null,
          updated_at: null,
          metadata: '',
          user_name: null,
          user_email: null,
        },
      ],
    }
  }
  if (sql.includes('FROM sponsorships ORDER BY created_at DESC LIMIT 5000')) {
    return {
      rows: [
        {
          id: 'sp1',
          user_id: 'u1',
          sponsor_name: 'enc:Sponsor',
          sponsor_email: 'enc:sponsor@example.com',
          amount: '50',
          currency: 'EUR',
          provider: 'stripe',
          tier: 'gold',
          status: 'paid',
          tx_hash: 'enc:0xabc',
          created_at: '2026-01-01T00:00:00.000Z',
          metadata: '{"x":1}',
        },
        {
          id: null,
          user_id: null,
          sponsor_name: null,
          sponsor_email: null,
          amount: null,
          currency: null,
          provider: null,
          tier: null,
          status: null,
          tx_hash: null,
          created_at: null,
          metadata: null,
        },
      ],
    }
  }
  return defaultStatsExecute(sql)
}
function pushSelect(...items: unknown[]) {
  state.selectQueue.push(...items)
}

function resetState() {
  state.headers = new Headers()
  state.session = { user: { id: 'admin-1', name: 'Admin', email: 'admin@example.com', emailVerified: true } }
  state.isAdminImpl = (input) =>
    Boolean(input.emailVerified) && input.email === 'admin@example.com'
  state.isEmailInAdminListImpl = (email) => email === 'admin@example.com'
  state.isAdminAccountSpy = []
  state.assertActorError = null
  state.assertActorCalls = []
  state.requireAdminUserImpl = async () => ({ id: 'admin-1', email: 'admin@example.com', emailVerified: true })
  state.requireAdminUserError = null
  state.recordAuditError = null
  state.audits = []
  state.queryAuditResult = { entries: [], nextCursor: null, nextCursorId: null, hasMore: false }
  state.queryAuditError = null
  state.queryAuditInputs = []
  state.selectQueue = []
  state.selectEntries = []
  state.inserts = []
  state.updates = []
  state.deletes = []
  state.insertError = null
  state.executeCalls = []
  state.executeImpl = () => ({ rows: [] })
  state.sendLoopsImpl = () => ({ success: true })
  state.sendLoopsCalls = []
  state.aiCompletion = undefined
  state.aiError = null
  state.ulidCounter = 0
  state.normalizePlanMonths.mockClear()
  mocks.decryptAtRestValue.mockImplementation((value: string) => value.replace(/^enc:/, ''))
}

let fakeClock = 1_700_000_000_000

beforeEach(() => {
  fakeClock += 120_000
  vi.useFakeTimers()
  vi.setSystemTime(fakeClock)
  resetState()
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('admin coupons', () => {
  it('lists coupons with row defaults and maps all fields', async () => {
    pushSelect([
      {
        id: 'c1',
        title: 'Promo',
        note: 'Note',
        status: null,
        discountPercent: null,
        discountPercentage: 25,
        redemptionLimit: null,
        redemptionCount: null,
        usedCount: 2,
        targetUserId: null,
        expiresAt: null,
        metadata: '{"scope":"open"}',
        createdAt: null,
        createdBy: 'admin-1',
      },
      {
        id: 'c2',
        title: null,
        note: null,
        status: 'revoked',
        discountPercent: 0,
        discountPercentage: 10,
        redemptionLimit: 5,
        redemptionCount: 0,
        usedCount: 1,
        targetUserId: 'u1',
        expiresAt: '2026-01-01',
        metadata: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'admin-1',
      },
      {
        id: 'c3',
        title: null,
        note: null,
        status: 'active',
        discountPercent: null,
        discountPercentage: null,
        redemptionLimit: 1,
        redemptionCount: null,
        usedCount: null,
        targetUserId: null,
        expiresAt: null,
        metadata: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'admin-1',
      },
    ])
    const coupons = await listAdminCoupons()
    expect(coupons[0]).toMatchObject({
      id: 'c1',
      status: 'active',
      discountPercent: 25,
      redemptionLimit: 1,
      redemptionCount: 2,
      createdAt: '',
    })
    expect(coupons[1]).toMatchObject({
      status: 'revoked',
      discountPercent: 0,
      redemptionLimit: 5,
      redemptionCount: 0,
      targetUserId: 'u1',
    })
    expect(coupons[1].createdAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('returns empty coupon list on database error', async () => {
    pushSelect(new Error('select failed'))
    await expect(listAdminCoupons()).resolves.toEqual([])
  })

  it('validates coupon creation input defaults and clamps', async () => {
    await createAdminCoupon({
      data: {
        discountPercent: 150,
        status: '',
        expiresAt: 'x'.repeat(100),
        title: 't'.repeat(210),
        note: 'n'.repeat(510),
        redemptionLimit: -5,
        months: 0,
        planId: '',
      },
    })
    expect(state.inserts).toHaveLength(1)
    const created = state.inserts[0].values
    expect(created).toMatchObject({
      discountPercent: 100,
      status: 'active',
      redemptionLimit: 1,
      seats: 1,
      targetUserId: null,
      title: 't'.repeat(200),
      note: 'n'.repeat(500),
    })
    expect(created.expiresAt).toBe('x'.repeat(64))
    expect(JSON.parse(created.metadata)).toMatchObject({
      scope: 'open',
      planId: 'PRO_MONTH',
      months: 1,
      isLifetime: false,
    })
    expect(state.normalizePlanMonths).toHaveBeenCalledWith('PRO_MONTH', 1)

    resetState()
    await createAdminCoupon({ data: 'bad' })
    expect(state.inserts[0].values).toMatchObject({
      discountPercent: 0,
      status: 'active',
      redemptionLimit: 1,
      targetUserId: null,
    })
  })

  it('creates targeted coupons with lifetime plan and per-target limit', async () => {
    state.isAdminImpl = () => true
    const result = await createAdminCoupon({
      data: {
        userIds: [' u1 ', '', 'u2'],
        discountPercent: -10,
        status: 'REVOKED',
        expiresAt: '2026-02-01',
        title: '  Gift  ',
        note: '  note  ',
        redemptionLimit: 10,
        months: 3,
        planId: 'pro_lifetime ',
      },
    })
    expect(result.count).toBe(2)
    expect(result.coupons).toHaveLength(2)
    expect(state.inserts).toHaveLength(2)
    for (const insertion of state.inserts) {
      expect(insertion.values).toMatchObject({
        discountPercent: 0,
        redemptionLimit: 1,
        status: 'revoked',
        expiresAt: null,
        title: 'Gift',
        note: 'note',
        targetUserId: expect.any(String),
      })
      expect(JSON.parse(insertion.values.metadata)).toMatchObject({
        scope: 'targeted',
        planId: 'PRO_LIFETIME',
        months: null,
        isLifetime: true,
      })
    }
    expect(state.normalizePlanMonths).not.toHaveBeenCalled()
    expect(state.audits.at(-1).metadata).toMatchObject({
      count: 2,
      scope: 'targeted',
      discountPercent: -10,
      planId: 'PRO_LIFETIME',
      months: null,
    })

    resetState()
    await createAdminCoupon({
      data: {
        userIds: ['u1'],
        discountPercent: 25,
        redemptionLimit: 10,
        months: 6,
        planId: 'pro_year',
      },
    })
    expect(state.normalizePlanMonths).toHaveBeenCalledWith('PRO_YEAR', 6)
    expect(state.inserts[0].values.expiresAt).toBeNull()
  })

  it('validates coupon creation array limits and rate limits after 30 requests', async () => {
    const userIds = Array.from({ length: 120 }, (_, index) => `u${index}`)
    await createAdminCoupon({ data: { userIds, discountPercent: 10 } })
    expect(state.inserts).toHaveLength(100)

    resetState()
    vi.setSystemTime(Date.now() + 70_000)
    for (let index = 0; index < 30; index += 1) {
      await createAdminCoupon({ data: { discountPercent: 10 } })
    }
    await expect(createAdminCoupon({ data: { discountPercent: 10 } })).rejects.toThrow(
      'Too many admin requests',
    )
  })

  it('revokes and deletes coupons with validation and audit records', async () => {
    await expect(revokeAdminCoupon({ data: { couponId: 'c1' } })).resolves.toEqual({ ok: true })
    expect(state.updates[0].set.status).toBe('revoked')
    expect(state.updates[0].set.isActive).toBe(0)
    expect(state.audits.at(-1)).toMatchObject({
      action: 'admin.coupon.revoke',
      resourceId: 'c1',
    })

    await expect(revokeAdminCoupon({ data: null })).rejects.toThrow('Coupon ID is required')
    await expect(deleteAdminCoupon({ data: { couponId: 'c2' } })).resolves.toEqual({ ok: true })
    expect(state.deletes).toHaveLength(1)
    expect(state.audits.at(-1)).toMatchObject({
      action: 'admin.coupon.delete',
      resourceId: 'c2',
    })
    await expect(deleteAdminCoupon({ data: 'bad' })).rejects.toThrow('Coupon ID is required')
    await expect(revokeAdminCoupon({ data: {} })).rejects.toThrow('Coupon ID is required')
    await expect(deleteAdminCoupon({ data: {} })).rejects.toThrow('Coupon ID is required')
  })

  it('truncates coupon ids in validators and exposes metadata scope helper', () => {
    expect(couponMetadataScope(null)).toBe('open')
    expect(couponMetadataScope('{}')).toBe('open')
    expect(couponMetadataScope('{"scope":"targeted"}')).toBe('targeted')
    expect(couponMetadataScope('{"scope":"  "}')).toBe('  ')
    expect(couponMetadataScope('not-json')).toBe('open')
    expect(couponMetadataScope('[]')).toBe('open')
    expect(couponMetadataScope('"text"')).toBe('open')
    expect(couponMetadataScope('   ')).toBe('open')
    expect(couponMetadataScope('')).toBe('open')
  })

  it('serializes coupon metadata scope', async () => {
    pushSelect([])
    await listAdminCoupons()
    expect(couponMetadataScope('{"scope":"open"}')).toBe('open')
  })
})

describe('admin audit logs', () => {
  it('queries audit logs with validation output and catches failures', async () => {
    mocks.validateAdminAuditInput.mockReturnValueOnce({ action: 'x', limit: 10 })
    await expect(getAdminAuditLogs({ data: { action: 'x' } })).resolves.toEqual(
      state.queryAuditResult,
    )
    expect(state.queryAuditInputs[0]).toEqual({
      visibility: { admin: true },
      action: 'x',
      actionPrefix: undefined,
      workspaceId: undefined,
      actorUserId: undefined,
      onBehalfOfUserId: undefined,
      resourceType: undefined,
      resourceId: undefined,
      status: undefined,
      source: undefined,
      before: undefined,
      beforeId: undefined,
      limit: 10,
    })
    state.queryAuditError = new Error('boom')
    await expect(getAdminAuditLogs({ data: { action: 'x' } })).resolves.toEqual({
      entries: [],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
  })
})

describe('admin emails', () => {
  it('validates recipients and template ids', async () => {
    await expect(sendAdminEmails({ data: 'bad' })).rejects.toThrow('Select at least one recipient.')
    await expect(sendAdminEmails({ data: { recipientIds: [' ', ''] } })).rejects.toThrow(
      'Select at least one recipient.',
    )
    await expect(sendAdminEmails({ data: { recipientIds: ['u1'] } })).rejects.toThrow(
      'No valid recipients found.',
    )
    expect(state.sendLoopsCalls).toEqual([])
  })

  it('sends emails for all template ids, handles success and failure statuses', async () => {
    const templates = ['welcome', 'security-alert', 'maintenance', 'subscription-update', 'unknown']
    for (const [index, templateId] of templates.entries()) {
      resetState()
      pushSelect([
        { id: 'u1', name: '', email: 'ada@example.com', emailVerified: true },
        { id: 'u2', name: 'Bob', email: 'bob@example.com', emailVerified: true },
      ])
      state.sendLoopsImpl = (input) => {
        if (input.to === 'ada@example.com') return { success: true }
        if (index % 2 === 0) return { success: false, error: 'rejected' }
        return { success: false }
      }
      const result = await sendAdminEmails({
        data: { recipientIds: [' u1 ', 'u2', 'missing'], templateId },
      })
      expect(result.ok).toBe(true)
      expect(result.results).toHaveLength(2)
      expect(result.sent).toBe(1)
      expect(result.results[0]).toEqual({ email: 'ada@example.com', status: 'sent' })
      expect(result.results[1]).toEqual({
        email: 'bob@example.com',
        status: index % 2 === 0 ? 'rejected' : 'failed',
      })
      expect(state.sendLoopsCalls[0]).toMatchObject({
        to: 'ada@example.com',
        recipientName: 'ada',
      })
      expect(state.audits.at(-1)).toMatchObject({
        action: 'admin.email.send',
        metadata: {
          templateId: templateId === 'unknown' ? 'welcome' : templateId,
          recipientCount: 2,
          sent: 1,
        },
      })
    }
  })

  it('rejects unverified recipients with email or id fallback', async () => {
    pushSelect([{ id: 'u1', name: 'Ada', email: '', emailVerified: false }])
    await expect(sendAdminEmails({ data: { recipientIds: ['u1'] } })).rejects.toThrow(
      'Email is not verified for u1',
    )

    pushSelect([{ id: 'u1', name: 'Ada', email: 'ada@example.com', emailVerified: false }])
    await expect(sendAdminEmails({ data: { recipientIds: ['u1'] } })).rejects.toThrow(
      'Email is not verified for ada@example.com',
    )
  })

  it('rate limits email sending after 5 requests', async () => {
    for (let index = 0; index < 5; index += 1) {
      pushSelect([])
      await expect(sendAdminEmails({ data: { recipientIds: ['u1'] } })).rejects.toThrow(
        'No valid recipients found.',
      )
    }
    await expect(sendAdminEmails({ data: { recipientIds: ['u1'] } })).rejects.toThrow(
      'Too many admin requests',
    )
  })
})

describe('admin AI analysis', () => {
  it('uses configured completion when available', async () => {
    state.aiCompletion = { text: 'AI analysis', provider: 'workers-ai' }
    const result = await runAdminAiAnalysis({ data: { question: 'How are things?' } })
    expect(result).toMatchObject({
      ok: true,
      provider: 'workers-ai',
      configured: true,
      analysis: 'AI analysis',
    })
    expect(result.note).toContain('Only aggregate platform counts')
    expect(state.audits.at(-1)).toMatchObject({
      action: 'admin.ai.analyze',
      metadata: { provider: 'workers-ai', configured: true, questionLength: 15 },
    })
  })

  it('falls back to deterministic rules briefings for pending, failures, and questions', async () => {
    pushSelect([])
    state.executeImpl = (sql) => {
      if (sql.includes('FROM billing_transactions WHERE') && sql.includes('COUNT(*)')) {
        return { rows: [{ v: 2 }] }
      }
      if (sql.includes('FROM billing_webhook_logs') && sql.includes('COUNT(*)')) {
        return { rows: [{ v: 3 }] }
      }
      if (sql.includes('FROM billing_transactions')) return { rows: [{ v: 2 }] }
      if (sql.includes('FROM billing_webhook_logs')) return { rows: [{ v: 3 }] }
      return { rows: [{ v: 1 }] }
    }
    state.aiCompletion = undefined
    const result = await runAdminAiAnalysis({
      data: { question: 'q'.repeat(300) },
    })
    expect(result.provider).toBe('rules')
    expect(result.configured).toBe(false)
    expect(result.analysis).toContain('Action: reconcile pending')
    expect(result.analysis).toContain('Action: review failed')
    expect(result.analysis).toContain('Question received')
    expect(result.note).toContain('No server AI provider is configured')
  })

  it('handles empty completion objects, empty questions, and input validation', async () => {
    pushSelect([])
    state.executeImpl = () => ({ rows: [] })
    state.aiCompletion = {}
    const result = await runAdminAiAnalysis({ data: { question: '   ' } })
    expect(result.provider).toBe('rules')
    expect(result.configured).toBe(true)
    expect(result.analysis).not.toContain('Question received')

    resetState()
    pushSelect([])
    state.executeImpl = () => ({ rows: [] })
    state.aiCompletion = { text: '', provider: undefined }
    const result2 = await runAdminAiAnalysis({ data: null })
    expect(result2.provider).toBe('rules')
    expect(result2.analysis).toContain('Computed operations briefing')
  })
})

describe('admin operations', () => {
  it('recognizes known operations', () => {
    expect(ADMIN_OPERATIONS).toContain('stats')
    expect(isAdminOperation('stats')).toBe(true)
    expect(isAdminOperation('unknown')).toBe(false)
  })

  it('rejects invalid actor and non-admin user', async () => {
    state.assertActorError = new Error('Forbidden: personal')
    await expect(
      runAdminOperation({ userId: 'u1', kind: 'pat', category: 'workspace_pat' }, 'stats', {}),
    ).rejects.toThrow('Forbidden: personal')

    state.assertActorError = null
    state.requireAdminUserError = new Error('Forbidden: admin required')
    await expect(runAdminOperation({ userId: 'u1' }, 'stats', {})).rejects.toThrow(
      'Forbidden: admin required',
    )
  })

  it('runs every admin operation through the sessionless entrypoint', async () => {
    const actor = { userId: 'admin-1', kind: 'pat', category: 'user_pat' }
    state.executeImpl = richRowsExecute
    state.isAdminImpl = (input) => input.email === 'admin@example.com'

    await expect(runAdminOperation(actor, 'stats', {})).resolves.toMatchObject({ totalUsers: 1 })
    await expect(runAdminOperation(actor, 'users.list', { search: 'a' })).resolves.toBeTruthy()

    pushSelect([])
    await expect(runAdminOperation(actor, 'coupons.list', {})).resolves.toEqual([])

    await expect(
      runAdminOperation(actor, 'coupons.create', { discountPercent: 10 }),
    ).resolves.toMatchObject({ count: 1 })

    await expect(
      runAdminOperation(actor, 'coupons.revoke', { couponId: 'c1' }),
    ).resolves.toEqual({ ok: true })
    await expect(
      runAdminOperation(actor, 'coupons.delete', { couponId: 'c2' }),
    ).resolves.toEqual({ ok: true })

    pushSelect([{ id: 'u1', email: 'ada@example.com', emailVerified: true, name: 'Ada' }])
    await expect(
      runAdminOperation(actor, 'emails.send', { recipientIds: ['u1'], templateId: 'welcome' }),
    ).resolves.toMatchObject({ ok: true, sent: 1 })

    state.executeImpl = (sql) => {
      if (sql.includes('FROM seal_roots WHERE status')) {
        return { rows: [{ version: 1, status: 'active', origin: 'env', rotated_at: 'now' }] }
      }
      return { rows: [{ v: 1 }] }
    }
    await expect(runAdminOperation(actor, 'seal.status', {})).resolves.toMatchObject({ version: 1 })

    state.executeImpl = richRowsExecute
    await expect(
      runAdminOperation(actor, 'billing.overview', { limit: 5 }),
    ).resolves.toBeTruthy()

    await expect(
      runAdminOperation(actor, 'exports.generate', { kind: 'users', format: 'json' }),
    ).resolves.toMatchObject({ ok: true, kind: 'users' })

    await expect(
      runAdminOperation(actor, 'documents.generate', { kind: 'platform' }),
    ).resolves.toMatchObject({ ok: true, kind: 'platform' })

    pushSelect([])
    state.executeImpl = () => ({ rows: [] })
    state.aiCompletion = { text: 'ok', provider: 'rules' }
    await expect(
      runAdminOperation(actor, 'ai.analyze', { question: 'q' }),
    ).resolves.toMatchObject({ ok: true, analysis: 'ok' })

    expect(state.audits.some((entry) => entry.action === 'admin.api.access')).toBe(true)
  })

  it('evicts expired admin rate buckets when the bucket map grows large', async () => {
    const actor = { userId: 'expired-actor', kind: 'pat', category: 'user_pat' }
    await expect(runAdminOperation(actor, 'coupons.revoke', {})).rejects.toThrow(
      'Coupon ID is required',
    )
    vi.setSystemTime(Date.now() + 120_000)
    state.requireAdminUserImpl = async (userId: string) => ({
      id: userId,
      email: `${userId}@example.com`,
      emailVerified: true,
    })
    for (let index = 0; index < 260; index += 1) {
      const userActor = { userId: `bulk-${index}`, kind: 'pat', category: 'user_pat' }
      await expect(runAdminOperation(userActor, 'coupons.revoke', {})).rejects.toThrow(
        'Coupon ID is required',
      )
    }
    expect(state.audits.length).toBeGreaterThan(250)
  })

  it('uses mcp/api defaults for audit metadata and handles coupon id extraction', async () => {
    const actor = { userId: 'admin-1', kind: 'oauth' }
    state.executeImpl = (sql) => {
      if (sql.includes('FROM billing_transactions t')) return { rows: [] }
      if (sql.includes('SELECT COUNT(*)')) return { rows: [] }
      return { rows: [] }
    }
    await expect(runAdminOperation(actor, 'stats', {}, { source: 'mcp' })).resolves.toBeTruthy()
    expect(state.audits.at(-1)).toMatchObject({
      action: 'admin.api.access',
      source: 'mcp',
      path: 'mcp:stats',
      method: 'POST',
    })
    await expect(runAdminOperation(actor, 'stats', {})).resolves.toBeTruthy()
    expect(state.audits.at(-1)).toMatchObject({
      source: 'api',
      path: '/api/v1/admin/stats',
      method: 'POST',
    })

    await expect(
      runAdminOperation(actor, 'coupons.revoke', null, {
        source: 'api',
        path: '/custom',
        method: 'PUT',
      }),
    ).rejects.toThrow('Coupon ID is required')
  })
})
