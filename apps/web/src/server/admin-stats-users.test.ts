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

import { getAdminGate, getAdminStats, getSealKeyStatus, listAdminUsers } from './admin'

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


function setHeaders(values: Record<string, string> = {}) {
  state.headers = new Headers(values)
}

function pushSelect(...items: unknown[]) {
  state.selectQueue.push(...items)
}

function sessionUser(overrides: Record<string, unknown> = {}) {
  state.session = {
    user: {
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@example.com',
      emailVerified: true,
      ...overrides,
    },
  }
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

describe('admin gate and session helpers', () => {
  it('returns unauthenticated when session lookup throws or has no user id', async () => {
    mocks.auth.api.getSession.mockRejectedValueOnce(new Error('boom'))
    await expect(getAdminGate()).resolves.toEqual({ state: 'unauthenticated' })

    state.session = { user: { id: '', email: 'admin@example.com', name: 'A', emailVerified: true } }
    await expect(getAdminGate()).resolves.toEqual({ state: 'unauthenticated' })
  })

  it('falls back to email then Admin for display name and coerces verification flag', async () => {
    state.isAdminImpl = () => true
    state.session = { user: { id: 'admin-1', name: '', email: 'admin@example.com', emailVerified: 1 } }
    await expect(getAdminGate()).resolves.toEqual({
      state: 'admin',
      admin: { id: 'admin-1', name: 'admin@example.com', email: 'admin@example.com', emailVerified: true },
    })

    state.session = { user: { id: 'admin-1', name: '', email: '', emailVerified: false } }
    await expect(getAdminGate()).resolves.toEqual({
      state: 'admin',
      admin: { id: 'admin-1', name: 'Admin', email: '', emailVerified: false },
    })
  })

  it('records denied access for allowlisted unverified and non-allowlisted users', async () => {
    sessionUser({ emailVerified: false })
    await expect(getAdminGate()).resolves.toEqual({ state: 'forbidden' })
    expect(state.audits.at(-1)).toMatchObject({
      action: 'admin.access.denied',
      status: 'denied',
      metadata: { reason: 'admin_email_not_verified' },
    })

    sessionUser({ email: 'other@example.com' })
    await expect(getAdminGate()).resolves.toEqual({ state: 'forbidden' })
    expect(state.audits.at(-1).metadata).toEqual({ reason: 'email_not_in_admins_allowlist' })
  })

  it('records access for admins', async () => {
    await expect(getAdminGate()).resolves.toMatchObject({ state: 'admin' })
    expect(state.audits.at(-1)).toMatchObject({
      action: 'admin.access',
      metadata: { surface: '/admin' },
    })
  })

  it('enforces same-origin checks, session presence, and admin role in requireAdmin', async () => {
    setHeaders({ origin: 'https://evil.test', host: 'kylrix.test' })
    await expect(getAdminStats()).rejects.toThrow('Forbidden: cross-origin admin request')

    setHeaders({ origin: 'null' })
    await expect(getAdminStats()).rejects.toThrow('Forbidden: invalid admin request origin')

    setHeaders({ origin: 'not a url' })
    await expect(getAdminStats()).rejects.toThrow('Forbidden: invalid admin request origin')

    setHeaders({ 'sec-fetch-site': 'cross-site' })
    await expect(getAdminStats()).rejects.toThrow('Forbidden: cross-site admin request')

    setHeaders({ origin: 'http://kylrix.test', 'x-forwarded-host': 'KYLRIX.TEST , proxy' })
    state.session = null
    await expect(getAdminStats()).rejects.toThrow('Unauthorized')

    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    sessionUser({ emailVerified: false })
    await expect(getAdminStats()).rejects.toThrow('Forbidden: admin privileges required')
    expect(state.audits.at(-1).metadata).toEqual({ reason: 'admin_email_not_verified' })

    sessionUser({ email: 'other@example.com' })
    await expect(getAdminStats()).rejects.toThrow('Forbidden: admin privileges required')
    expect(state.audits.at(-1).metadata).toEqual({ reason: 'email_not_in_admins_allowlist' })

    setHeaders({})
    sessionUser()
    state.executeImpl = () => ({ rows: [] })
    await expect(getAdminStats()).resolves.toMatchObject({ totalUsers: 0 })
  })

  it('accepts matching origins with host fallback and ignores missing hosts', async () => {
    setHeaders({ origin: 'https://KYLRIX.TEST', host: 'kylrix.test' })
    state.executeImpl = () => ({ rows: [] })
    await expect(getAdminStats()).resolves.toMatchObject({ totalUsers: 0 })

    setHeaders({ origin: 'https://kylrix.test' })
    await expect(getAdminStats()).resolves.toMatchObject({ totalUsers: 0 })
  })
})

describe('collectAdminStats and scalar/query helpers', () => {
  it('collects rich statistics rows and analytics', async () => {
    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    pushSelect([
      { userId: 'u1', plan: 'pro', tier: null, status: 'active', metadata: null },
      { userId: 'u1', plan: 'PRO', tier: null, status: 'active', metadata: '{}' },
      { userId: 'u2', plan: '', tier: 'teams', status: 'active', metadata: 'contributorGrant' },
      { userId: 'u3', plan: 'ORG', tier: null, status: 'active', metadata: '{}' },
      { userId: 'u4', plan: 'LIFETIME', tier: null, status: 'active', metadata: '{}' },
      { userId: 'u5', plan: 'FREE', tier: null, status: 'active', metadata: '{}' },
      { userId: 'u6', plan: '', tier: '', status: 'active', metadata: {} },
    ])
    state.executeImpl = defaultStatsExecute
    const stats = await getAdminStats()
    expect(stats.proUsers).toBe(1)
    expect(stats.paidUsers).toBe(3)
    expect(stats.teamsUsers).toBe(1)
    expect(stats.lastWebhookAt).toBe('2026-01-02T03:04:05.000Z')
    expect(stats.recentUsers).toHaveLength(2)
    expect(stats.recentUsers[0]).toMatchObject({ id: 'u1', name: 'Ada', email: 'ada@example.com' })
    expect(stats.recentTransactions).toHaveLength(2)
    expect(stats.recentTransactions[0]).toMatchObject({
      id: 'tx1',
      amountUsd: 12,
      status: 'completed',
    })
    expect(stats.recentTransactions[1]).toMatchObject({
      id: '',
      status: 'unknown',
      amountUsd: 0,
    })
    expect(stats.analytics).toHaveLength(14)
    expect(stats.generatedAt).toBeTruthy()
  })

  it('handles empty query results and missing latest webhook', async () => {
    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    pushSelect([])
    state.executeImpl = () => ({ rows: [] })
    const stats = await getAdminStats()
    expect(stats.totalUsers).toBe(0)
    expect(stats.recentUsers).toEqual([])
    expect(stats.recentTransactions).toEqual([])
    expect(stats.lastWebhookAt).toBeNull()
    expect(stats.analytics).toHaveLength(14)
  })

  it('handles scalar rows with zero and non-numeric values', async () => {
    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    pushSelect([])
    state.executeImpl = (sql) => {
      if (sql.includes('FROM user ORDER BY created_s')) return { rows: [] }
      if (sql.includes("MAX(created_at) AS latest")) return { rows: [{ latest: null }] }
      if (sql.includes('date(created_s')) return { rows: [{ day: '2026-01-01', count: NaN, revenue: NaN }] }
      if (sql.includes('FROM billing_transactions t')) return { rows: [] }
      if (sql.includes('FROM ideas')) return { rows: [{ v: 0 }] }
      if (sql.includes('FROM goals')) return { rows: [{ v: 'not-a-number' }] }
      if (sql.includes('FROM events')) return { rows: [] }
      if (sql.includes('SUM(')) return { rows: [{ v: Infinity }] }
      return { rows: [{ v: 1 }] }
    }
    const stats = await getAdminStats()
    expect(stats.ideas).toBe(0)
    expect(stats.goals).toBe(0)
    expect(stats.recentTransactions).toEqual([])
    expect(stats.revenueUsd).toBe(0)
    expect(stats.lastWebhookAt).toBeNull()
  })

  it('returns empty arrays when database execute throws', async () => {
    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    pushSelect(new Error('select failed'))
    state.executeImpl = () => {
      throw new Error('execute failed')
    }
    await expect(getAdminStats()).rejects.toThrow('select failed')

    pushSelect([])
    const stats = await getAdminStats()
    expect(stats.totalUsers).toBe(0)
    expect(stats.recentUsers).toEqual([])
  })

  it('covers recent date parsing formats', async () => {
    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    const dates = [
      null,
      '',
      '1700000000',
      '1700000000000',
      '2025-01-02T03:04:05.000Z',
      ' 1700000000 ',
      ' 1700000000000 ',
      '10000000000000000',
      'not-a-date',
    ]
    pushSelect([
      { userId: 'u1', plan: 'PRO', tier: null, status: 'active', metadata: '{}' },
    ])
    state.executeImpl = (sql) => {
      if (sql.includes('SELECT id, name, email,') && sql.includes('FROM user')) {
        return { rows: dates.map((date, index) => ({ id: `u${index}`, name: 'N', email: 'e', created_s: date })) }
      }
      if (sql.includes('FROM billing_transactions t LEFT JOIN')) {
        return {
          rows: dates.map((date, index) => ({
            id: `tx${index}`,
            payment_id: 'p',
            plan: 'PRO',
            amount: index === 0 ? '12.345' : undefined,
            amount_usd: index === 0 ? undefined : '$5.5',
            status: 'completed',
            provider: 'bachs',
            created_at: date,
            user_email: 'e',
          })),
        }
      }
      return { rows: [{ v: 1 }] }
    }
    const stats = await getAdminStats()
    expect(stats.recentUsers).toHaveLength(dates.length)
    expect(stats.recentTransactions[0].amountUsd).toBe(12.35)
  })

  it('falls back gracefully for invalid numeric-looking dates that are still valid ms', async () => {
    setHeaders({ origin: 'http://kylrix.test', host: 'kylrix.test' })
    pushSelect([])
    state.executeImpl = (sql) => {
      if (sql.includes('SELECT id, name, email,') && sql.includes('FROM user')) {
        return { rows: [{ id: 'u', name: 'n', email: 'e', created_s: 999999999999999 }] }
      }
      return { rows: [] }
    }
    const stats = await getAdminStats()
    expect(stats.recentUsers[0].date).toBeTruthy()
  })
})

describe('admin users list', () => {
  it('validates and lists users with search, verification filter, and admin labels', async () => {
    const result = await listAdminUsers({
      data: {
        search: ' ADA ',
        verifiedOnly: true,
        limit: 500,
      },
    })
    expect(result.users).toEqual([])
    expect(result.total).toBe(0)
    expect(result.rawTotal).toBe(0)
    expect(result.hasMore).toBe(false)
    // Query used search + verified filter args and clamp limit.
    const selectSql = state.executeCalls.map((call) => call.sql).join('\n')
    expect(selectSql).toContain('LOWER(COALESCE(id')
    expect(selectSql).toContain('email_verified')
    expect(selectSql).toContain('LIMIT 200')
    expect(state.executeCalls[0].args).toEqual([
      '%ada%',
      '%ada%',
      '%ada%',
      '%ada%',
    ])

    resetState()
    state.executeImpl = (sql) => {
      if (sql.startsWith('SELECT COUNT(*) AS total')) return { rows: [{ total: 3 }] }
      if (sql.startsWith('SELECT id, name, email, username')) {
        return {
          rows: [
            {
              id: 'u1',
              name: '',
              email: 'admin@example.com',
              username: 'ada',
              email_verified: 1,
              created_s: '1700000000',
            },
            {
              id: '',
              name: 'Bob',
              email: 'bob@example.com',
              username: '',
              email_verified: 'true',
              created_s: '2025-01-01T00:00:00.000Z',
            },
            {
              id: 'u3',
              name: 'Cara',
              email: 'cara@example.com',
              username: null,
              email_verified: 0,
              created_s: null,
            },
          ],
        }
      }
      return { rows: [] }
    }
    const expectedAdmin = (input: any) => input.email === 'admin@example.com'
    state.isAdminImpl = expectedAdmin
    const listed = await listAdminUsers({
      data: { search: '', verifiedOnly: false, limit: -5 },
    })
    expect(listed.rawTotal).toBe(3)
    expect(listed.total).toBe(3)
    expect(listed.hasMore).toBe(false)
    expect(listed.users[0]).toMatchObject({
      id: 'u1',
      name: 'Anonymous',
      username: 'ada',
      role: 'admin',
      emailVerification: true,
      labels: ['admin'],
    })
    expect(listed.users[1]).toMatchObject({
      username: null,
      role: 'user',
      emailVerification: true,
      labels: [],
    })
    expect(listed.users[2]).toMatchObject({
      emailVerification: false,
      labels: [],
    })
    expect(state.audits.at(-1).action).toBe('admin.users.view')
    expect(state.audits.at(-1).metadata).toMatchObject({
      search: null,
      verifiedOnly: false,
      limit: 1,
      returned: 3,
    })
  })

  it('handles non-object input defaults and empty result with hasMore', async () => {
    state.executeImpl = (sql) => {
      if (sql.startsWith('SELECT COUNT(*) AS total')) return { rows: [{ total: 10 }] }
      if (sql.startsWith('SELECT id, name, email, username')) return { rows: [{ id: 'x' }] }
      return { rows: [] }
    }
    const listed = await listAdminUsers({ data: 'bad' })
    expect(listed.hasMore).toBe(true)
    expect(listed.users).toHaveLength(1)
    expect(state.audits.at(-1).metadata).toMatchObject({ search: null, verifiedOnly: false, limit: 100 })
  })

  it('returns empty result when audit recording throws', async () => {
    state.executeImpl = (sql) => {
      if (sql.startsWith('SELECT COUNT(*) AS total')) return { rows: [{ total: 1 }] }
      if (sql.startsWith('SELECT id, name, email, username')) return { rows: [{ id: 'u' }] }
      return { rows: [] }
    }
    state.recordAuditError = new Error('audit down')
    await expect(listAdminUsers({ data: { search: 'x' } })).resolves.toEqual({
      users: [],
      total: 0,
      rawTotal: 0,
      hasMore: false,
    })
  })

  it('rejects non-admin callers', async () => {
    sessionUser({ email: 'other@example.com' })
    await expect(listAdminUsers({ data: {} })).rejects.toThrow('Forbidden: admin privileges required')
  })
})

describe('seal key status', () => {
  it('returns active seal details and falls back on query failures', async () => {
    state.executeImpl = (sql) => {
      if (sql.includes("FROM seal_roots WHERE status = 'active'")) {
        return {
          rows: [
            {
              version: '3',
              status: '',
              origin: 'env',
              rotated_at: '2026-01-01',
            },
          ],
        }
      }
      if (sql.includes('FROM seal_roots WHERE status !=')) return { rows: [{ v: 2 }] }
      if (sql.includes('FROM user_seal_keys')) return { rows: [{ v: 4 }] }
      return { rows: [{ v: 5 }] }
    }
    const status = await getSealKeyStatus()
    expect(status).toEqual({
      version: 3,
      status: 'active',
      origin: 'env',
      rotatedAt: '2026-01-01',
      supersededRoots: 2,
      managedUsers: 5,
      sealKeyUsers: 4,
    })
    expect(state.audits.at(-1).action).toBe('admin.seal.view')

    resetState()
    state.executeImpl = (sql) => {
      if (sql.includes('FROM seal_roots WHERE status')) throw new Error('no table')
      return { rows: [{ v: 1 }] }
    }
    const fallback = await getSealKeyStatus()
    expect(fallback).toMatchObject({
      version: null,
      status: null,
      origin: null,
      rotatedAt: null,
    })

    resetState()
    state.executeImpl = (sql) => {
      if (sql.includes('FROM seal_roots WHERE status')) {
        return { rows: [{ version: 'bad', status: 'active', origin: null, rotated_at: null }] }
      }
      return { rows: [{ v: 1 }] }
    }
    const invalidVersion = await getSealKeyStatus()
    expect(invalidVersion).toMatchObject({ version: null, status: 'active', origin: null, rotatedAt: null })
  })
})
