import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      {},
      { get: (_target, column) => ({ col: `${name}.${String(column)}` }) },
    )
  const state = {
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deletes: [] as unknown[],
  }
  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)
  const makeChain = (getEntry: () => unknown) => {
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      returning: () => chain,
      set: () => chain,
      values: (values: Record<string, unknown>) => {
        state.inserts.push({ table: chain.table, values })
        return chain
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        resolveEntry(getEntry()).then(resolve, reject),
      catch: (onRejected: (reason: unknown) => unknown) =>
        resolveEntry(getEntry()).catch(onRejected),
    }
    return chain
  }
  return {
    state,
    ulid: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    asc: vi.fn((left: unknown) => ({ op: 'asc', left })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    lt: vi.fn((left: unknown, right: unknown) => ({ op: 'lt', left, right })),
    lte: vi.fn((left: unknown, right: unknown) => ({ op: 'lte', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    sql: vi.fn((...args: unknown[]) => ({ op: 'sql', args })),
    schema: {
      notifications: table('notifications'),
      scheduledJobs: table('scheduledJobs'),
      user: table('user'),
    },
    select: vi.fn(() => makeChain(() => state.selectQueue.shift() ?? [])),
    insert: vi.fn((table: unknown) => {
      const chain = makeChain(() => state.insertQueue.shift())
      Object.assign(chain, { table })
      return chain
    }),
    update: vi.fn((table: unknown) => {
      const chain = makeChain(() => state.updateQueue.shift())
      chain.set = (values: Record<string, unknown>) => {
        state.updates.push({ table, values })
        return chain
      }
      return chain
    }),
    del: vi.fn((table: unknown) => {
      const chain = makeChain(() => state.deleteQueue.shift())
      chain.where = (condition: unknown) => {
        state.deletes.push(condition)
        return chain
      }
      Object.assign(chain, { table })
      return chain
    }),
    runAgentTask: vi.fn(),
    runServerFlow: vi.fn(),
    dispatchTelegramNotification: vi.fn(),
    appUrl: vi.fn((path: string) => `https://app.test${path}`),
    sendLoopsEmail: vi.fn(),
    isUserLocked: vi.fn(),
    assertProFeature: vi.fn(),
    resolveUserPlanContext: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  asc: mocks.asc,
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  lt: mocks.lt,
  lte: mocks.lte,
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
    delete: mocks.del,
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./flow-runtime', () => ({ runServerFlow: mocks.runServerFlow }))
vi.mock('./agent-runner', () => ({ runAgentTask: mocks.runAgentTask }))
vi.mock('./telegram', () => ({
  dispatchTelegramNotification: mocks.dispatchTelegramNotification,
}))
vi.mock('./email', () => ({ appUrl: mocks.appUrl, sendLoopsEmail: mocks.sendLoopsEmail }))
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))
vi.mock('./billing/entitlements', () => ({
  assertProFeature: mocks.assertProFeature,
  resolveUserPlanContext: mocks.resolveUserPlanContext,
}))

import {
  cancelScheduledJob,
  createScheduledJob,
  getScheduledJob,
  listScheduledJobs,
  rescheduleJob,
  runDueScheduledJobs,
} from './scheduler'

const jobRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'j1',
  userId: 'u1',
  toolId: 'notify.user',
  params: JSON.stringify({ title: 'Title', body: 'Body text' }),
  status: 'running',
  nextRunAt: 0,
  intervalSeconds: null,
  attempts: 1,
  maxAttempts: 3,
  leaseUntil: null,
  lastError: null,
  result: null,
  createdAt: 1,
  updatedAt: 1,
  completedAt: null,
  ...overrides,
})

const runJob = async (
  jobOverrides: Record<string, unknown>,
  options: {
    middleSelects?: unknown[][]
    stale?: unknown[]
    updateResponses?: unknown[]
    insertReject?: boolean
    deleteReject?: boolean
  } = {},
) => {
  const job = jobRow(jobOverrides)
  mocks.state.selectQueue = [
    [{ id: job.id }],
    ...(options.middleSelects ?? []),
    options.stale ?? [],
  ]
  mocks.state.updateQueue = [[job], undefined, ...(options.updateResponses ?? [])]
  if (options.insertReject) mocks.state.insertQueue.push({ __reject: new Error('insert failed') })
  if (options.deleteReject) mocks.state.deleteQueue.push({ __reject: new Error('delete failed') })
  const result = await runDueScheduledJobs({ limit: 5, budgetMs: 5000 })
  return { result, job }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.deletes.length = 0
  mocks.ulid.mockReturnValue('new-id')
  mocks.resolveUserPlanContext.mockResolvedValue({ plan: 'pro' })
  mocks.assertProFeature.mockReturnValue(undefined)
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.runAgentTask.mockResolvedValue({
    success: true,
    output: 'done',
    summary: 'summary',
    provider: 'workers',
  })
  mocks.runServerFlow.mockResolvedValue({ ran: true })
  mocks.dispatchTelegramNotification.mockResolvedValue(true)
  mocks.sendLoopsEmail.mockResolvedValue({ success: true })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('createScheduledJob', () => {
  it('validates user, tool, params, and schedule times', async () => {
    await expect(
      createScheduledJob({ userId: ' ', toolId: 'notify.user', runAt: Date.now() }),
    ).rejects.toThrow('Unauthorized')
    await expect(
      createScheduledJob({ userId: '', toolId: 'notify.user', runAt: Date.now() }),
    ).rejects.toThrow('Unauthorized')
    await expect(
      createScheduledJob({ userId: 'u1', toolId: '', runAt: Date.now() }),
    ).rejects.toThrow('toolId is required.')
    await expect(
      createScheduledJob({ userId: 'u1', toolId: 'scheduler.run', runAt: Date.now() }),
    ).rejects.toThrow('Scheduler tools cannot schedule themselves.')
    await expect(
      createScheduledJob({ userId: 'u1', toolId: 'unknown', runAt: Date.now() }),
    ).rejects.toThrow('Unknown tool: unknown')

    await expect(
      createScheduledJob({
        userId: 'u1',
        toolId: 'notify.user',
        params: { n: 1n as unknown as string },
        runAt: Date.now(),
      }),
    ).rejects.toThrow('Job params must be JSON serializable.')

    await expect(
      createScheduledJob({
        userId: 'u1',
        toolId: 'notify.user',
        params: { body: 'x'.repeat(16_385) },
        runAt: Date.now(),
      }),
    ).rejects.toThrow('Job params are too large.')

    await expect(
      createScheduledJob({ userId: 'u1', toolId: 'notify.user', runAt: 'not-a-date' }),
    ).rejects.toThrow('Invalid runAt date.')
    await expect(
      createScheduledJob({ userId: 'u1', toolId: 'notify.user', runAt: Date.now() - 120_000 }),
    ).rejects.toThrow('runAt must not be in the past.')
    await expect(
      createScheduledJob({
        userId: 'u1',
        toolId: 'notify.user',
        runAt: Date.now() + 400 * 24 * 60 * 60 * 1000,
      }),
    ).rejects.toThrow('runAt is too far in the future (max 1 year).')
  })

  it('creates jobs with normalized intervals and attempt bounds', async () => {
    const now = Date.now()
    const cases: Array<{ input: Record<string, unknown>; interval: number | null; maxAttempts: number }> = [
      { input: { runAt: now + 60_000, intervalSeconds: undefined, maxAttempts: undefined }, interval: null, maxAttempts: 5 },
      { input: { runAt: new Date(now + 60_000), intervalSeconds: 'nan', maxAttempts: 0 }, interval: null, maxAttempts: 5 },
      { input: { runAt: new Date(now + 60_000).toISOString(), intervalSeconds: -10, maxAttempts: -2 }, interval: null, maxAttempts: 1 },
      { input: { runAt: now + 60_000, intervalSeconds: 5, maxAttempts: 99, params: 'bad' }, interval: 60, maxAttempts: 10 },
      { input: { runAt: now + 60_000, intervalSeconds: 999_999_999 }, interval: 366 * 24 * 60 * 60, maxAttempts: 5 },
      { input: { runAt: now + 60_000, intervalSeconds: 3600 }, interval: 3600, maxAttempts: 5 },
    ]
    for (const testCase of cases) {
      mocks.state.inserts.length = 0
      const job = await createScheduledJob({
        userId: 'u1',
        toolId: 'notify.user',
        params: (testCase.input.params ?? { body: 'hi' }) as Record<string, unknown>,
        runAt: testCase.input.runAt as string | number | Date,
        intervalSeconds: testCase.input.intervalSeconds as number | null | undefined,
        maxAttempts: testCase.input.maxAttempts as number | undefined,
      })
      expect(job.intervalSeconds).toBe(testCase.interval)
      expect(job.maxAttempts).toBe(testCase.maxAttempts)
      expect(mocks.state.inserts[0].values).toMatchObject({
        intervalSeconds: testCase.interval,
        maxAttempts: testCase.maxAttempts,
      })
    }
  })

  it('enforces pro features for agent and flow jobs', async () => {
    await createScheduledJob({
      userId: 'u1',
      toolId: 'agent.run',
      params: { prompt: 'hi' },
      runAt: Date.now() + 60_000,
    })
    expect(mocks.assertProFeature).toHaveBeenCalledWith(expect.anything(), 'Scheduled AI tasks')

    await createScheduledJob({
      userId: 'u1',
      toolId: 'flow.run',
      params: { flowId: 'f1' },
      runAt: Date.now() + 60_000,
    })
    expect(mocks.assertProFeature).toHaveBeenCalledWith(expect.anything(), 'Scheduled flows')
  })

  it('retries transient insert failures before succeeding', async () => {
    mocks.state.insertQueue.push(
      { __reject: new Error('first') },
      { __reject: new Error('second') },
    )
    const job = await createScheduledJob({
      userId: 'u1',
      toolId: 'notify.user',
      params: { body: 'hi' },
      runAt: Date.now() + 60_000,
    })
    expect(job.id).toBe('new-id')
    expect(mocks.state.inserts).toHaveLength(3)
  }, 10_000)
})

describe('job queries and mutations', () => {
  it('lists and maps jobs with clamped limits and parse fallbacks', async () => {
    mocks.state.selectQueue = [
      [
        jobRow({
          id: 'j1',
          params: JSON.stringify({ body: 'x' }),
          intervalSeconds: 60,
          leaseUntil: 10,
          lastError: 'oops',
          result: '{"ok":true}',
          completedAt: 20,
        }),
        jobRow({
          id: 'j2',
          params: '[]',
          result: null,
        }),
        jobRow({
          id: 'j3',
          params: '',
          result: 'not-json',
        }),
      ],
    ]
    const jobs = await listScheduledJobs('u1', 500)
    expect(jobs[0]).toMatchObject({
      id: 'j1',
      params: { body: 'x' },
      intervalSeconds: 60,
      leaseUntil: 10,
      lastError: 'oops',
      result: { ok: true },
      completedAt: 20,
    })
    expect(jobs[1]).toMatchObject({ id: 'j2', params: {}, result: null, intervalSeconds: null })
    expect(jobs[2]).toMatchObject({ id: 'j3', params: {}, result: 'not-json' })

    mocks.state.selectQueue = [[jobRow({ params: '{"a":1}' }), jobRow({ params: 'not-json' })]]
    await listScheduledJobs('u1', -5)
  })

  it('throws after exhausting list retries', async () => {
    mocks.state.selectQueue.push(
      { __reject: new Error('a') },
      { __reject: new Error('b') },
      { __reject: new Error('c') },
    )
    await expect(listScheduledJobs('u1')).rejects.toThrow('c')
  }, 10_000)

  it('gets a single job or null', async () => {
    mocks.state.selectQueue = [[jobRow({ id: 'j9' })]]
    expect(await getScheduledJob('u1', 'j9')).toMatchObject({ id: 'j9' })

    mocks.state.selectQueue = [[]]
    expect(await getScheduledJob('u1', 'missing')).toBeNull()
  })

  it('cancels and reschedules jobs based on updated rows', async () => {
    mocks.state.updateQueue = [[{ id: 'j1' }]]
    expect(await cancelScheduledJob('u1', 'j1')).toBe(true)
    mocks.state.updateQueue = [[]]
    expect(await cancelScheduledJob('u1', 'j1')).toBe(false)

    mocks.state.updateQueue = [[{ id: 'j1' }]]
    expect(await rescheduleJob('u1', 'j1', Date.now() + 60_000)).toBe(true)
    mocks.state.updateQueue = [[]]
    expect(await rescheduleJob('u1', 'j1', Date.now() + 60_000)).toBe(false)
    await expect(rescheduleJob('u1', 'j1', 'nope')).rejects.toThrow('Invalid runAt date.')
  })
})

describe('runDueScheduledJobs execution', () => {
  it('returns early when there are no candidates', async () => {
    mocks.state.selectQueue = [[]]
    expect(await runDueScheduledJobs()).toEqual({
      leased: 0,
      executed: 0,
      failed: 0,
      released: 0,
    })
  })

  it('executes notify.user jobs and schedules interval follow-ups', async () => {
    const { result } = await runJob({
      toolId: 'notify.user',
      params: JSON.stringify({ body: 'Hello', ctaUrl: '/x' }),
      intervalSeconds: 60,
    })
    expect(result).toEqual({ leased: 1, executed: 1, failed: 0, released: 0 })
    const notification = mocks.state.inserts.find((entry) => entry.values.type)
    expect(notification?.values).toMatchObject({
      originatorId: 'u1',
      targetPointer: '/x',
      type: 'scheduled',
      metadata: JSON.stringify({ title: 'Kylrix update', body: 'Hello' }),
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'u1',
      '<b>Kylrix update</b>\nHello',
      expect.objectContaining({ title: 'Kylrix update', ctaText: 'Open' }),
    )
    expect(mocks.state.updates.at(-1)!.values).toMatchObject({
      status: 'pending',
      result: '{"delivered":true}',
      attempts: 0,
    })
  })

  it('uses message fallbacks and swallows delivery failures', async () => {
    await runJob({
      toolId: 'notify.user',
      params: JSON.stringify({ title: 'T', message: 'from message' }),
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledTimes(1)

    mocks.dispatchTelegramNotification.mockRejectedValueOnce(new Error('offline'))
    await runJob({
      toolId: 'notify.user',
      params: JSON.stringify({ title: 'T', message: 'from message', type: 'alert' }),
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.state.inserts.at(-1)!.values).toMatchObject({ type: 'alert' })
  })

  it('fails jobs for locked accounts and unknown tools', async () => {
    mocks.isUserLocked.mockResolvedValueOnce(true)
    const locked = await runJob({ toolId: 'notify.user' })
    expect(locked.result).toMatchObject({ failed: 1, executed: 0 })
    expect(mocks.state.updates.at(-1)!.values).toMatchObject({
      status: 'pending',
      lastError: 'Account is locked',
    })

    mocks.isUserLocked.mockResolvedValueOnce(true)
    const lockedFinal = await runJob({ toolId: 'notify.user', attempts: 3, maxAttempts: 3 })
    expect(lockedFinal.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values).toMatchObject({ status: 'failed' })

    const unknown = await runJob({ toolId: 'mystery' })
    expect(unknown.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toContain('Unknown tool: mystery')
  })

  it('handles non-Error rejections and backoff calculations', async () => {
    mocks.isUserLocked.mockResolvedValueOnce(false)
    mocks.runAgentTask.mockRejectedValueOnce('string failure')
    mocks.assertProFeature.mockImplementation(() => undefined)
    const { result } = await runJob({ toolId: 'agent.run', params: JSON.stringify({ prompt: 'hi' }) })
    expect(result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values).toMatchObject({
      status: 'pending',
      lastError: 'string failure',
    })
  })

  it('releases unprocessed jobs when the budget is exhausted', async () => {
    const base = 1_700_000_000_000
    let call = 0
    vi.spyOn(Date, 'now').mockImplementation(() => {
      call += 1
      return call === 3 ? base + 10_000 : base
    })
    const job = jobRow({ id: 'j2' })
    mocks.state.selectQueue = [[{ id: 'j2' }], []]
    mocks.state.updateQueue = [[job], [{ id: 'j2' }]]
    const result = await runDueScheduledJobs({ limit: 5, budgetMs: 1000 })
    expect(result).toEqual({ leased: 1, executed: 0, failed: 0, released: 1 })
  })

  it('cleans up stale jobs and tolerates cleanup failures', async () => {
    const cleaned = await runJob(
      { toolId: 'notify.user' },
      { stale: [{ id: 'old1' }] },
    )
    expect(cleaned.result).toMatchObject({ executed: 1 })
    expect(mocks.state.deletes).toHaveLength(1)

    mocks.state.selectQueue = []
    mocks.state.updateQueue = []
    const failing = await runJob(
      { toolId: 'notify.user' },
      { deleteReject: true },
    )
    expect(failing.result).toMatchObject({ executed: 1 })
    void failing
  })

  it('trims large, circular, and oversized agent results', async () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    mocks.runAgentTask.mockResolvedValueOnce({
      success: true,
      output: circular,
      summary: 's',
      provider: 'p',
      createdItems: { ideaId: 'i1' },
    })
    const withIdea = await runJob({ toolId: 'agent.run', params: JSON.stringify({ prompt: 'go' }) })
    expect(withIdea.result).toMatchObject({ executed: 1 })
    expect(mocks.state.updates.at(-1)!.values.result).toBeTruthy()

    mocks.runAgentTask.mockResolvedValueOnce({
      success: true,
      output: 'x'.repeat(20_000),
      summary: 's',
      provider: 'p',
    })
    const huge = await runJob({ toolId: 'agent.run', params: JSON.stringify({ prompt: 'go' }) })
    expect(huge.result).toMatchObject({ executed: 1 })
    expect(String(mocks.state.updates.at(-1)!.values.result).length).toBeLessThanOrEqual(8192)
  })
})

describe('executeScheduledJob tool paths', () => {
  it('validates and runs agent.run jobs', async () => {
    const missing = await runJob({ toolId: 'agent.run', params: '{}' })
    expect(missing.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('agent.run requires a prompt.')

    mocks.runAgentTask.mockResolvedValueOnce({
      success: false,
      error: '',
    })
    const failed = await runJob({
      toolId: 'agent.run',
      params: JSON.stringify({ prompt: 'hi' }),
    })
    expect(failed.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('Agent task failed.')

    mocks.runAgentTask.mockResolvedValueOnce({
      success: false,
      error: 'provider failed',
    })
    await runJob({ toolId: 'agent.run', params: JSON.stringify({ prompt: 'hi' }) })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('provider failed')

    mocks.runAgentTask.mockResolvedValueOnce({
      success: true,
      output: 'out',
      summary: 'sum',
      provider: 'p',
    })
    const explicit = await runJob({
      toolId: 'agent.run',
      params: JSON.stringify({
        prompt: 'hi',
        workspaceId: 'ws1',
        workspaceName: 'WS',
        context: 'ctx',
        model: 'm1',
        createIdeaOnComplete: true,
      }),
    })
    expect(explicit.result).toMatchObject({ executed: 1 })
    expect(mocks.runAgentTask).toHaveBeenLastCalledWith({
      userId: 'u1',
      prompt: 'hi',
      workspaceId: 'ws1',
      workspaceName: 'WS',
      context: 'ctx',
      model: 'm1',
      createIdeaOnComplete: true,
    })

    mocks.runAgentTask.mockResolvedValueOnce({
      success: true,
      output: 'out',
      summary: 'sum',
      provider: 'p',
    })
    await runJob({ toolId: 'agent.run', params: JSON.stringify({ prompt: 'hi' }) })
    expect(mocks.runAgentTask).toHaveBeenLastCalledWith({
      userId: 'u1',
      prompt: 'hi',
      workspaceId: null,
      workspaceName: null,
      context: undefined,
      model: undefined,
      createIdeaOnComplete: false,
    })
  })

  it('validates and runs notify.email jobs', async () => {
    const missing = await runJob({ toolId: 'notify.email', params: '{}' })
    expect(missing.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe(
      'notify.email requires a body.',
    )

    const noRecipient = await runJob(
      { toolId: 'notify.email', params: JSON.stringify({ body: 'hi' }) },
      { middleSelects: [[]] },
    )
    expect(noRecipient.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe(
      'No email address on file for this account.',
    )

    await runJob(
      { toolId: 'notify.email', params: JSON.stringify({ body: 'line one\n\nline  two', message: 'm' }) },
      { middleSelects: [[{ email: 'user@example.com', name: 'User' }]] },
    )
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Your Kylrix reminder',
        paragraphs: ['line one', 'line two'],
        recipientName: 'User',
        ctaText: 'Open Kylrix',
        ctaUrl: 'https://app.test/app',
      }),
    )

    await runJob(
      {
        toolId: 'notify.email',
        params: JSON.stringify({
          subject: 'S',
          body: 'B',
          ctaText: 'Go',
          ctaUrl: '/go',
          from: 'noreply@example.com',
        }),
      },
      { middleSelects: [[{ email: 'user@example.com', name: null }]] },
    )
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        recipientName: 'user',
        ctaText: 'Go',
        ctaUrl: '/go',
        from: 'noreply@example.com',
      }),
    )

    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: 'bounce' })
    await runJob(
      { toolId: 'notify.email', params: JSON.stringify({ body: 'B' }) },
      { middleSelects: [[{ email: 'user@example.com', name: 'User' }]] },
    )
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('bounce')

    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: '' })
    await runJob(
      { toolId: 'notify.email', params: JSON.stringify({ body: 'B' }) },
      { middleSelects: [[{ email: 'user@example.com', name: 'User' }]] },
    )
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('Email delivery failed.')
  })

  it('validates and runs notify.user jobs', async () => {
    const missing = await runJob({ toolId: 'notify.user', params: '{}' })
    expect(missing.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe(
      'notify.user requires a body.',
    )

    const ok = await runJob({
      toolId: 'notify.user',
      params: JSON.stringify({ title: 'X', message: 'via message', ctaUrl: '/app' }),
    })
    expect(ok.result).toMatchObject({ executed: 1 })
  })

  it('validates and runs notify.telegram jobs', async () => {
    const missing = await runJob({ toolId: 'notify.telegram', params: '{}' })
    expect(missing.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe(
      'notify.telegram requires text.',
    )

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    const failed = await runJob({
      toolId: 'notify.telegram',
      params: JSON.stringify({ body: 'hello' }),
    })
    expect(failed.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe(
      'Telegram is not connected or delivery failed.',
    )

    const ok = await runJob({
      toolId: 'notify.telegram',
      params: JSON.stringify({ message: 'hello' }),
    })
    expect(ok.result).toMatchObject({ executed: 1 })
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith('u1', 'hello')
  })

  it('validates and runs flow.run jobs', async () => {
    const missing = await runJob({ toolId: 'flow.run', params: '{}' })
    expect(missing.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('flow.run requires a flowId.')

    mocks.runServerFlow.mockResolvedValueOnce({ ran: false, reason: 'not enabled' })
    const blocked = await runJob({
      toolId: 'flow.run',
      params: JSON.stringify({ flowId: 'f1' }),
    })
    expect(blocked.result).toMatchObject({ failed: 1 })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('not enabled')

    mocks.runServerFlow.mockResolvedValueOnce({ ran: false, reason: '' })
    await runJob({ toolId: 'flow.run', params: JSON.stringify({ flowId: 'f1' }) })
    expect(mocks.state.updates.at(-1)!.values.lastError).toBe('Flow f1 did not run.')

    const ok = await runJob({
      toolId: 'flow.run',
      params: JSON.stringify({ flowId: 'f1', workspaceId: 'ws1' }),
    })
    expect(ok.result).toMatchObject({ executed: 1 })
    expect(mocks.runServerFlow).toHaveBeenLastCalledWith({
      userId: 'u1',
      surface: 'api',
      flowId: 'f1',
      trigger: 'schedule',
      workspaceId: 'ws1',
    })
  })
})
