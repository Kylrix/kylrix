import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      { __table: name } as Record<string, unknown>,
      {
        get(target, column) {
          if (column === '__table') return name
          if (typeof column === 'symbol') return undefined
          const key = String(column)
          if (!(key in target)) target[key] = { table: name, column: key }
          return target[key]
        },
      },
    )

  const queues = {
    select: [] as unknown[],
    insert: [] as unknown[],
  }
  const records = {
    inserts: [] as Array<{ table: string; values: unknown }>,
    updates: [] as Array<{ table: string; values?: unknown; cond?: unknown }>,
  }
  const isReject = (value: unknown): value is { __reject: unknown } =>
    Boolean(value && typeof value === 'object' && '__reject' in value)
  const resolveEntry = (entry: unknown) =>
    isReject(entry) ? Promise.reject(entry.__reject) : Promise.resolve(entry)
  const nextEntry = (kind: keyof typeof queues) => {
    if (queues[kind].length > 0) return queues[kind].shift()
    return undefined
  }

  function tableName(value: unknown): string {
    return String((value as { __table?: string } | undefined)?.__table ?? '')
  }

  function selectChain() {
    const chain: Record<string, any> = {
      _table: '',
      from(value: unknown) {
        chain._table = tableName(value)
        return chain
      },
      where() {
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      then(
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        return resolveEntry(nextEntry('select')).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(nextEntry('select')).catch(onRejected)
      },
    }
    return chain
  }

  function insertChain(table = '') {
    const record: { table: string; values: unknown } = { table, values: undefined }
    const chain: Record<string, any> = {
      values(values: unknown) {
        record.values = values
        records.inserts.push(record)
        return chain
      },
      onConflictDoNothing() {
        return chain
      },
      onConflictDoUpdate() {
        return chain
      },
      then(
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        return resolveEntry(nextEntry('insert')).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(nextEntry('insert')).catch(onRejected)
      },
    }
    return chain
  }

  function updateChain() {
    const record: { table: string; values?: unknown; cond?: unknown } = { table: '' }
    const resolved = Promise.resolve(undefined)
    const chain: Record<string, any> = {
      set(values: unknown) {
        record.values = values
        return chain
      },
      where(cond: unknown) {
        record.cond = cond
        return chain
      },
      then(
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        return resolved.then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolved.catch(onRejected)
      },
    }
    return { chain, record }
  }

  let ulidCounter = 0
  const schema = {
    conversationMembers: table('conversationMembers'),
    conversations: table('conversations'),
    events: table('events'),
    flowRuns: table('flowRuns'),
    forms: table('forms'),
    goals: table('goals'),
    ideas: table('ideas'),
    notifications: table('notifications'),
    user: table('user'),
    workflows: table('workflows'),
    workspaceMembers: table('workspaceMembers'),
  }

  const mocks = {
    queues,
    records,
    schema,
    ulid: vi.fn(() => `ulid-${++ulidCounter}`),
    resetUlid() {
      ulidCounter = 0
    },
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
    desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
    db: {
      select: vi.fn(() => selectChain()),
      insert: vi.fn((value: unknown) => insertChain(tableName(value))),
      update: vi.fn((value: unknown) => {
        const { chain, record } = updateChain()
        record.table = tableName(value)
        records.updates.push(record)
        return chain
      }),
    },
    listForInstaller: vi.fn(),
    listForUser: vi.fn(),
    resolveFlowBinding: vi.fn(),
    hashFlowContent: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    isUserLocked: vi.fn(),
    resolveUserPlanContext: vi.fn(),
    assertProFeature: vi.fn(),
    sendChatMessageCore: vi.fn(),
    dispatchTelegramNotification: vi.fn(),
  }
  return mocks
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  inArray: mocks.inArray,
  desc: mocks.desc,
}))
vi.mock('./db/client', () => ({ db: mocks.db }))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./flow-bindings', () => ({
  FlowBindingService: { listForUser: mocks.listForUser },
  resolveFlowBinding: mocks.resolveFlowBinding,
}))
vi.mock('./flow-installs', () => ({
  FlowInstallService: { listForInstaller: mocks.listForInstaller },
  hashFlowContent: mocks.hashFlowContent,
}))
vi.mock('./workspaces', () => ({ canWriteToWorkspace: mocks.canWriteToWorkspace }))
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))
vi.mock('./billing/entitlements', () => ({
  assertProFeature: mocks.assertProFeature,
  resolveUserPlanContext: mocks.resolveUserPlanContext,
}))
vi.mock('./chats', () => ({ sendChatMessageCore: mocks.sendChatMessageCore }))
vi.mock('./telegram', () => ({
  dispatchTelegramNotification: mocks.dispatchTelegramNotification,
}))

let mod: typeof import('./flow-runtime')
let originalAppUrl: string | undefined

function pushSelect(...results: unknown[][]) {
  for (const result of results) mocks.queues.select.push(result)
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function workflowRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'flow-1',
    workflowId: 'wf-1',
    name: 'Flow',
    version: 1,
    isTrash: false,
    metadata: JSON.stringify({
      manifest: {
        kind: 'automation',
        surfaces: ['web', 'mcp', 'api'],
        triggers: [{ type: 'manual' }],
        steps: [{ actionId: 'ui.toast' }],
      },
    }),
    steps: '[]',
    triggers: '[]',
    ...overrides,
  }
}

function installRow(overrides: Record<string, unknown> = {}) {
  return {
    flowId: 'flow-1',
    autoUpdate: true,
    pinnedVersion: 1,
    installedHash: null,
    ...overrides,
  }
}

function manifestSteps(steps: unknown[], extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    manifest: {
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [{ type: 'manual' }],
      steps,
      ...extra,
    },
  })
}

function defaultBinding() {
  return { enabled: true, surfaces: null, config: {}, matchedScope: null }
}

async function configureSingleFlow(
  row: Record<string, unknown>,
  selectResults: unknown[][] = [],
  binding: Record<string, unknown> = defaultBinding(),
) {
  mocks.listForInstaller.mockResolvedValue([installRow()])
  mocks.resolveFlowBinding.mockReturnValue(binding)
  pushSelect([row], [], ...selectResults)
  return row
}

async function runSteps(
  steps: unknown[],
  options: {
    row?: Record<string, unknown>
    input?: Record<string, unknown>
    binding?: Record<string, unknown>
    selectResults?: unknown[][]
  } = {},
) {
  const row = workflowRow({
    metadata: manifestSteps(steps),
    ...options.row,
  })
  await configureSingleFlow(row, options.selectResults, options.binding ?? defaultBinding())
  return mod.runServerFlow({
    userId: 'u1',
    surface: 'web',
    flowId: 'flow-1',
    ...options.input,
  })
}

function lastInsert(table: string) {
  return [...mocks.records.inserts].reverse().find((entry) => entry.table === table)
}

function resetRunMocks() {
  vi.clearAllMocks()
  for (const queue of Object.values(mocks.queues)) queue.length = 0
  mocks.records.inserts.length = 0
  mocks.records.updates.length = 0
  mocks.resetUlid()

  mocks.listForInstaller.mockResolvedValue([])
  mocks.listForUser.mockResolvedValue([])
  mocks.resolveFlowBinding.mockImplementation(() => defaultBinding())
  mocks.hashFlowContent.mockImplementation(
    (row: { id?: string; version?: number | null }) =>
      `hash-${row.id ?? ''}-${row.version ?? 1}`,
  )
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.resolveUserPlanContext.mockResolvedValue({
    proAccess: true,
    selfHosted: false,
  })
  mocks.assertProFeature.mockImplementation(
    (plan: { proAccess?: boolean; selfHosted?: boolean }, feature: string) => {
      if (!plan.proAccess && !plan.selfHosted) {
        throw new Error(`${feature} require Pro`)
      }
    },
  )
  mocks.sendChatMessageCore.mockResolvedValue({ id: 'msg-1' })
  mocks.dispatchTelegramNotification.mockResolvedValue(undefined)
}

beforeEach(async () => {
  resetRunMocks()
  originalAppUrl = process.env.PUBLIC_APP_URL
  vi.resetModules()
  mod = await import('./flow-runtime')
})

afterEach(() => {
  if (originalAppUrl === undefined) delete process.env.PUBLIC_APP_URL
  else process.env.PUBLIC_APP_URL = originalAppUrl
})

describe('normalizeFlowManifest', () => {
  it('normalizes malformed inputs and surfaces defaults', () => {
    expect(mod.normalizeFlowManifest(null, null)).toEqual({
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [],
      steps: [],
    })
    expect(mod.normalizeFlowManifest('bad', {})).toEqual({
      kind: 'automation',
      surfaces: ['web', 'mcp', 'api'],
      triggers: [],
      steps: [],
    })
    expect(
      mod.normalizeFlowManifest(
        {
          kind: 'custom',
          surfaces: ['web', 'invalid', 'api'],
          triggers: [null, 'x', { type: 'manual' }, { type: 123 }],
          steps: [null, { foo: 1 }, { actionId: 'a' }, { flowId: 'f' }],
        },
        [],
      ),
    ).toEqual({
      kind: 'custom',
      surfaces: ['web', 'api'],
      triggers: [{ type: 'manual' }],
      steps: [
        {
          actionId: 'a',
          flowId: undefined,
          params: undefined,
          condition: undefined,
          continueOnError: false,
        },
        {
          actionId: undefined,
          flowId: 'f',
          params: undefined,
          condition: undefined,
          continueOnError: false,
        },
      ],
    })
  })

  it('coerces trigger fields, step params, fallback steps, and invalid surfaces', () => {
    const normalized = mod.normalizeFlowManifest(
      {
        surfaces: ['bad'],
        triggers: [
          {
            type: 'object.created',
            entityKinds: ['idea', 2],
            tags: ['x', 3],
            condition: 9,
          },
          {
            type: 'object.updated',
            entityKinds: 'not-array',
            tags: null,
            condition: 'object.ok === true',
          },
        ],
        steps: [
          {
            actionId: 'objects.idea.create',
            params: ['array'],
            condition: 12,
            continueOnError: true,
          },
          {
            flowId: 'nested',
            params: { title: 'x' },
            condition: 'true',
          },
        ],
      },
      { actions: [] },
    )
    expect(normalized.surfaces).toEqual(['web', 'mcp', 'api'])
    expect(normalized.triggers).toEqual([
      {
        type: 'object.created',
        entityKinds: ['idea', '2'],
        tags: ['x', '3'],
        condition: undefined,
      },
      {
        type: 'object.updated',
        entityKinds: undefined,
        tags: undefined,
        condition: 'object.ok === true',
      },
    ])
    expect(normalized.steps).toEqual([
      {
        actionId: 'objects.idea.create',
        flowId: undefined,
        params: {},
        condition: undefined,
        continueOnError: true,
      },
      {
        actionId: undefined,
        flowId: 'nested',
        params: { title: 'x' },
        condition: 'true',
        continueOnError: false,
      },
    ])

    const fallback = mod.normalizeFlowManifest({ steps: [] }, [
      { actionId: 'ui.toast', continueOnError: true },
    ])
    expect(fallback.steps).toEqual([
      {
        actionId: 'ui.toast',
        flowId: undefined,
        params: undefined,
        condition: undefined,
        continueOnError: true,
      },
    ])
  })
})

describe('evaluateFlowCondition', () => {
  it('handles empty, unsafe, and malformed expressions', () => {
    expect(mod.evaluateFlowCondition(null, {})).toBe(true)
    expect(mod.evaluateFlowCondition('   ', {})).toBe(true)
    expect(mod.evaluateFlowCondition('a'.repeat(241), {})).toBe(false)
    expect(mod.evaluateFlowCondition('process.exit()', {})).toBe(false)
    expect(mod.evaluateFlowCondition('a;b', {})).toBe(false)
    expect(mod.evaluateFlowCondition('value@host', {})).toBe(false)
  })

  it('evaluates boolean logic, comparisons, literals, and paths', () => {
    const scope = {
      object: { a: 2, label: 'ok', nested: { value: 7 }, noop: null },
      actor: { id: 'u1' },
      workspace: { id: 'w1' },
      config: { enabled: true },
      event: { type: 'idea.created' },
      inbox: { count: 3 },
      flow: { id: 'f1' },
      steps: [1, 2],
    }
    expect(mod.evaluateFlowCondition('true || false', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('true && false', scope)).toBe(false)
    expect(mod.evaluateFlowCondition('((object.a >= 2)) && !false', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.a === 2', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.a !== 2', scope)).toBe(false)
    expect(mod.evaluateFlowCondition('object.a == 2', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.a != 2', scope)).toBe(false)
    expect(mod.evaluateFlowCondition('object.a <= 2', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.a > 1', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.a < 2', scope)).toBe(false)
    expect(mod.evaluateFlowCondition("object.label === 'ok'", scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.label === "ok"', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.label', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.missing', scope)).toBeFalsy()
    expect(mod.evaluateFlowCondition('object.nested.value === 7', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.noop.deep', scope)).toBeFalsy()
    expect(mod.evaluateFlowCondition('object.a.deep', scope)).toBeFalsy()
    expect(mod.evaluateFlowCondition('unknown.root', scope)).toBeFalsy()
    expect(mod.evaluateFlowCondition('null', scope)).toBe(false)
    expect(mod.evaluateFlowCondition('undefined', scope)).toBe(false)
    expect(mod.evaluateFlowCondition('1.5', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('-2', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('object.label === "ok" && actor.id', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('(true || (false && false))', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('(true) || (false)', scope)).toBe(true)
    expect(mod.evaluateFlowCondition('!(false || false)', scope)).toBe(true)
    const throwingScope = {}
    Object.defineProperty(throwingScope, 'object', {
      get() {
        throw new Error('scope failed')
      },
    })
    expect(mod.evaluateFlowCondition('object.value', throwingScope)).toBe(false)
  })
})

describe('interpolateFlowParams and trigger matching', () => {
  it('interpolates strings, objects, arrays, primitives, and circular objects', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    const scope = {
      object: {
        name: 'Idea',
        missing: undefined,
        empty: null,
        zero: 0,
        enabled: false,
        nested: { a: 1 },
        circular,
      },
    }
    expect(
      mod.interpolateFlowParams(
        'Hi {{ object.name }} {{ object.missing }} {{ object.empty }} {{ object.zero }} {{ object.enabled }} {{object.nested}} {{ object.circular }}',
        scope,
      ),
    ).toBe('Hi Idea   0 false {"a":1} ')
    expect(
      mod.interpolateFlowParams(
        [{ title: '{{ object.name }}' }, 'static', 5, null, true],
        scope,
      ),
    ).toEqual([{ title: 'Idea' }, 'static', 5, null, true])
    expect(mod.interpolateFlowParams(3, scope)).toBe(3)
    expect(mod.interpolateFlowParams('plain', scope)).toBe('plain')
  })

  it('matches trigger types, entity kinds, and tags', () => {
    expect(mod.matchesFlowTriggers([], { type: 'idea.created' })).toBe(false)
    expect(mod.matchesFlowTriggers([{ type: 'manual' }], { type: 'manual' })).toBe(false)
    expect(
      mod.matchesFlowTriggers([{ type: 'idea.created' }], { type: 'idea.created' }),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers([{ type: 'object.idea.created' }], { type: 'idea.created' }),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers([{ type: 'object.updated' }], { type: 'idea.updated' }),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers([{ type: 'object.created' }], { type: 'idea.created' }),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers([{ type: 'object.deleted' }], { type: 'idea.deleted' }),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers([{ type: 'idea.created' }], { type: 'idea.updated' }),
    ).toBe(false)

    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', entityKinds: ['idea'] }],
        { type: 'idea.created', kind: 'idea' },
      ),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', entityKinds: ['idea'] }],
        { type: 'idea.created', kind: 'goal' },
      ),
    ).toBe(false)
    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', entityKinds: ['idea'] }],
        { type: 'idea.created' },
      ),
    ).toBe(true)

    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', tags: ['beta'] }],
        { type: 'idea.created', row: { tags: ['alpha', 'beta'] } },
      ),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', tags: ['beta'] }],
        { type: 'idea.created', row: { tags: 'alpha, beta , ' } },
      ),
    ).toBe(true)
    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', tags: ['beta'] }],
        { type: 'idea.created', row: { tags: ['alpha'] } },
      ),
    ).toBe(false)
    expect(
      mod.matchesFlowTriggers(
        [{ type: 'idea.created', tags: ['beta'] }],
        { type: 'idea.created', row: {} },
      ),
    ).toBe(false)
  })
})

describe('runServerFlow, manifest parsing, and dispatch', () => {
  it('validates inputs, account state, plan, workspace access, and missing installs', async () => {
    expect(
      await mod.runServerFlow({ userId: '', surface: 'web', flowId: 'flow-1' }),
    ).toEqual({ ran: false, reason: 'userId and flowId required' })
    expect(
      await mod.runServerFlow({ userId: 'u1', surface: 'web', flowId: '' }),
    ).toEqual({ ran: false, reason: 'userId and flowId required' })

    mocks.isUserLocked.mockResolvedValueOnce(true)
    expect(
      await mod.runServerFlow({ userId: 'u1', surface: 'web', flowId: 'flow-1' }),
    ).toEqual({ ran: false, reason: 'Account is locked' })

    mocks.resolveUserPlanContext.mockResolvedValueOnce({
      proAccess: false,
      selfHosted: false,
    })
    await expect(
      mod.runServerFlow({ userId: 'u1', surface: 'web', flowId: 'flow-1' }),
    ).rejects.toThrow('Background flows require Pro')

    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    expect(
      await mod.runServerFlow({
        userId: 'u1',
        surface: 'web',
        flowId: 'flow-1',
        workspaceId: 'w1',
      }),
    ).toEqual({ ran: false, reason: 'Workspace not found' })

    expect(
      await mod.runServerFlow({ userId: 'u1', surface: 'web', flowId: 'flow-1' }),
    ).toEqual({
      ran: false,
      reason: 'Flow not installed, disabled, or not allowed on this surface',
    })

    mocks.resolveUserPlanContext.mockResolvedValueOnce({
      proAccess: false,
      selfHosted: true,
    })
    expect(
      await mod.runServerFlow({ userId: 'u1', surface: 'web', flowId: 'flow-1' }),
    ).toEqual({
      ran: false,
      reason: 'Flow not installed, disabled, or not allowed on this surface',
    })
  })

  it('runs a manual flow and records run metadata', async () => {
    const result = await runSteps([{ actionId: 'ui.navigate', params: {} }], {
      input: {
        trigger: 'manual-custom',
        workspaceId: 'w1',
        kind: 'idea',
        id: 'i1',
        row: { title: 'Hello' },
      },
    })
    expect(result).toEqual({ ran: true })
    expect(mocks.canWriteToWorkspace).toHaveBeenCalledWith('u1', 'w1')
    const run = lastInsert('flowRuns')?.values as Record<string, unknown>
    expect(run).toMatchObject({
      userId: 'u1',
      flowId: 'flow-1',
      trigger: 'manual-custom',
      surface: 'web',
      status: 'ok',
      entityKind: 'idea',
      entityId: 'i1',
      workspaceId: 'w1',
    })
    expect(JSON.parse(String(run.output))).toEqual({
      runId: expect.any(String),
    })
  })

  it('filters active flows by version, hash, bindings, and surfaces', async () => {
    const rows = [
      workflowRow({ id: 'flow-1', workflowId: 'wf-1' }),
      workflowRow({ id: 'flow-2', workflowId: 'wf-2', version: 2 }),
      workflowRow({ id: 'flow-3', workflowId: 'wf-3', version: 1 }),
      workflowRow({ id: 'flow-4', workflowId: 'wf-4', version: 1 }),
      workflowRow({ id: 'flow-5', workflowId: 'wf-5', version: 1 }),
      workflowRow({ id: 'flow-6', workflowId: 'wf-6', version: 1 }),
      workflowRow({
        id: 'flow-7',
        workflowId: 'wf-7',
        version: 1,
        metadata: JSON.stringify({
          manifest: {
            kind: 'automation',
            surfaces: ['api'],
            triggers: [{ type: 'manual' }],
            steps: [{ actionId: 'ui.toast' }],
          },
        }),
      }),
    ]
    const installs = [
      installRow({ flowId: 'missing' }),
      installRow({ flowId: 'flow-1', autoUpdate: true }),
      installRow({ flowId: 'flow-1', autoUpdate: true }),
      installRow({
        flowId: 'flow-2',
        autoUpdate: false,
        pinnedVersion: 2,
        installedHash: 'wrong',
      }),
      installRow({
        flowId: 'flow-3',
        autoUpdate: false,
        pinnedVersion: 9,
        installedHash: null,
      }),
      installRow({
        flowId: 'flow-4',
        autoUpdate: false,
        pinnedVersion: 1,
        installedHash: null,
      }),
      installRow({
        flowId: 'flow-5',
        autoUpdate: false,
        pinnedVersion: 1,
        installedHash: 'hash-flow-5-1',
      }),
      installRow({
        flowId: 'flow-6',
        autoUpdate: false,
        pinnedVersion: 1,
        installedHash: null,
      }),
      installRow({
        flowId: 'flow-7',
        autoUpdate: false,
        pinnedVersion: 1,
        installedHash: null,
      }),
    ]
    mocks.listForInstaller.mockResolvedValue(installs)
    mocks.resolveFlowBinding.mockImplementation((_bindings: unknown, flowId: string) => {
      if (flowId === 'flow-4') return { ...defaultBinding(), enabled: false }
      if (flowId === 'flow-5') {
        return { ...defaultBinding(), surfaces: ['api'] }
      }
      if (flowId === 'flow-6') {
        return { ...defaultBinding(), surfaces: [], config: { key: 'value' } }
      }
      return defaultBinding()
    })
    pushSelect(rows, [])

    const result = await mod.runServerFlow({
      userId: 'u1',
      surface: 'web',
      flowId: 'flow-6',
    })
    expect(result).toEqual({ ran: true })
    expect(
      mocks.listForInstaller.mock.calls.length +
        mocks.db.select.mock.calls.length,
    ).toBeGreaterThan(0)
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      flowId: 'flow-6',
      status: 'ok',
    })
  })

  it('skips blank installed definitions and allows workflow-id aliases', async () => {
    mocks.listForInstaller.mockResolvedValueOnce([
      installRow({ flowId: '   ' }),
    ])
    expect(
      await mod.runServerFlow({ userId: 'u1', surface: 'web', flowId: 'flow-1' }),
    ).toMatchObject({ ran: false })
    expect(mocks.db.select).not.toHaveBeenCalled()

    resetRunMocks()
    const aliasInstall = installRow({ flowId: 'wf-alias' })
    mocks.listForInstaller.mockResolvedValue([aliasInstall])
    mocks.resolveFlowBinding.mockReturnValue(defaultBinding())
    pushSelect([workflowRow({ id: 'flow-alias', workflowId: 'wf-alias' })], [])
    mocks.listForUser.mockResolvedValue([])
    expect(
      await mod.runServerFlow({
        userId: 'u1',
        surface: 'web',
        flowId: 'flow-alias',
      }),
    ).toEqual({ ran: true })
  })

  it('parses legacy, metadata, and fallback manifest row shapes', async () => {
    const cases: Array<{
      row: Record<string, unknown>
      steps?: unknown[]
    }> = [
      {
        row: { metadata: JSON.stringify({ manifest: { steps: [{ actionId: 'ui.toast' }] } }) },
      },
      {
        row: {
          metadata: 'not json',
          steps: JSON.stringify([{ actionId: 'ui.toast' }]),
          triggers: JSON.stringify([{ type: 'manual' }]),
        },
      },
      {
        row: {
          metadata: JSON.stringify({
            steps: [{ actionId: 'ui.toast' }],
            surfaces: ['web'],
            triggers: [{ type: 'manual' }],
          }),
          steps: 'not json',
        },
      },
      {
        row: {
          metadata: JSON.stringify({}),
          steps: JSON.stringify([{ actionId: 'ui.toast' }]),
          triggers: '[]',
        },
      },
      {
        row: {
          metadata: '',
          steps: '[]',
          triggers: JSON.stringify([{ type: 'manual' }]),
        },
      },
      {
        row: {
          version: null,
          metadata: JSON.stringify({}),
          steps: JSON.stringify([{ actionId: 'ui.toast' }]),
          triggers: '[]',
        },
      },
    ]
    for (const testCase of cases) {
      resetRunMocks()
      const result = await runSteps([{ actionId: 'ui.toast' }], {
        row: testCase.row,
      })
      expect(result).toEqual({ ran: true })
      expect(lastInsert('flowRuns')?.values).toMatchObject({ status: 'ok' })
    }
  })

  it('handles depth limits, locked accounts during execution, and step edge cases', async () => {
    resetRunMocks()
    mocks.isUserLocked
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    const lockedMidway = await runSteps([{ actionId: 'ui.toast' }])
    expect(lockedMidway).toEqual({ ran: true })
    expect(lastInsert('flowRuns')).toBeUndefined()

    resetRunMocks()
    const recursion = await runSteps(
      [
        { actionId: 'flow.run', params: { flowId: 'flow-1' } },
        { actionId: '' },
        { actionId: 'unknown.action' },
        { actionId: 'ui.toast', condition: 'false' },
        { actionId: 'ui.toast', condition: 'true' },
      ],
    )
    expect(recursion).toEqual({ ran: true })
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'ok',
      error: 'Action not available on web: unknown.action',
    })

    resetRunMocks()
    const skipped = await runSteps([
      { flowId: '' },
      { actionId: 'unknown.action' },
      { flowId: 'missing-nested' },
      { actionId: 'flow.run', params: {} },
    ])
    expect(skipped).toEqual({ ran: true })
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'skipped',
      error: 'Action not available on web: flow.run',
    })

    resetRunMocks()
    const errorSkipped = await runSteps([
      { actionId: 'inbox.send', params: {}, continueOnError: true },
      { actionId: 'unknown.action' },
    ])
    expect(errorSkipped).toEqual({ ran: true })
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'Action not available on web: unknown.action',
    })
  })

  it('handles errors with and without continueOnError and ignores run-log failures', async () => {
    resetRunMocks()
    mocks.queues.insert.push({ __reject: new Error('log failed') })
    const stopped = await runSteps([
      { actionId: 'inbox.send', params: {} },
      { actionId: 'objects.idea.update', params: {} },
    ])
    expect(stopped).toEqual({ ran: true })
    expect(lastInsert('notifications')).toBeUndefined()
    const stoppedRun = lastInsert('flowRuns')?.values as Record<string, unknown>
    expect(stoppedRun).toMatchObject({
      status: 'error',
      error: 'inbox.send: recipientId and content required',
      output: null,
    })

    resetRunMocks()
    mocks.queues.insert.push(
      { __reject: 'string failure' },
      undefined,
    )
    const continued = await runSteps([
      { actionId: 'notify.user', params: { title: 'Hi' } },
      { actionId: 'ui.toast', continueOnError: true },
    ])
    expect(continued).toEqual({ ran: true })
    const run = lastInsert('flowRuns')?.values as Record<string, unknown>
    expect(run).toMatchObject({
      status: 'error',
      error: 'string failure',
      output: null,
    })
  })

  it('dispatches matching active flows and swallows failures', async () => {
    mocks.resolveUserPlanContext.mockResolvedValue({
      proAccess: false,
      selfHosted: true,
    })
    const row = workflowRow({
      metadata: manifestSteps([{ actionId: 'ui.toast' }], {
        triggers: [{ type: 'idea.created' }],
      }),
    })
    mocks.listForInstaller.mockResolvedValue([installRow()])
    mocks.resolveFlowBinding.mockReturnValue(defaultBinding())
    pushSelect([row], [])

    await mod.dispatchServerFlowEvent({
      userId: 'u1',
      surface: 'web',
      type: 'idea.created',
      kind: 'idea',
      id: 'i1',
      row: { title: 'x' },
      workspaceId: 'w1',
    })
    await flush()
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      flowId: 'flow-1',
      status: 'ok',
      entityKind: 'idea',
      entityId: 'i1',
      workspaceId: 'w1',
    })

    resetRunMocks()
    const skippedRow = workflowRow({
      metadata: manifestSteps([{ actionId: 'ui.toast' }], {
        triggers: [{ type: 'idea.deleted' }],
      }),
    })
    mocks.listForInstaller.mockResolvedValue([installRow()])
    pushSelect([skippedRow], [])
    await mod.dispatchServerFlowEvent({
      userId: 'u1',
      surface: 'web',
      type: 'idea.created',
      kind: 'idea',
      id: 'i1',
    })
    await flush()
    expect(lastInsert('flowRuns')).toBeUndefined()

    resetRunMocks()
    await mod.dispatchServerFlowEvent({
      userId: '',
      surface: 'web',
      type: 'idea.created',
    })
    expect(mocks.resolveUserPlanContext).not.toHaveBeenCalled()

    mocks.isUserLocked.mockResolvedValueOnce(true)
    await mod.dispatchServerFlowEvent({
      userId: 'u1',
      surface: 'web',
      type: 'idea.created',
    })
    expect(mocks.resolveUserPlanContext).not.toHaveBeenCalled()

    mocks.isUserLocked.mockResolvedValueOnce(false)
    mocks.resolveUserPlanContext.mockResolvedValueOnce({
      proAccess: false,
      selfHosted: false,
    })
    await mod.dispatchServerFlowEvent({
      userId: 'u1',
      surface: 'web',
      type: 'idea.created',
    })
    expect(mocks.listForInstaller).not.toHaveBeenCalled()

    mocks.isUserLocked.mockResolvedValueOnce(false)
    mocks.resolveUserPlanContext.mockResolvedValueOnce({
      proAccess: true,
      selfHosted: false,
    })
    mocks.listForInstaller.mockResolvedValueOnce([])
    await mod.dispatchServerFlowEvent({
      userId: 'u1',
      surface: 'web',
      type: 'idea.created',
    })

    mocks.isUserLocked.mockRejectedValueOnce(new Error('lock check failed'))
    await expect(
      mod.dispatchServerFlowEvent({
        userId: 'u1',
        surface: 'web',
        type: 'idea.created',
      }),
    ).resolves.toBeUndefined()
  })

  it('swallows executeFlow rejections in fire-and-forget dispatch', async () => {
    const row = workflowRow({
      metadata: manifestSteps([{ actionId: 'ui.toast' }], {
        triggers: [{ type: 'idea.created' }],
      }),
    })
    mocks.listForInstaller.mockResolvedValue([installRow()])
    mocks.resolveFlowBinding.mockReturnValue(defaultBinding())
    mocks.isUserLocked
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('second lock check failed'))
    pushSelect([row], [])
    await expect(
      mod.dispatchServerFlowEvent({
        userId: 'u1',
        surface: 'web',
        type: 'idea.created',
      }),
    ).resolves.toBeUndefined()
    await flush()
    expect(lastInsert('flowRuns')).toBeUndefined()
  })

  it('emits flow events with explicit and omitted workspaces', async () => {
    mocks.isUserLocked.mockResolvedValue(true)
    mod.emitFlowEvent('web', 'u1', 'idea', 'created', 'i1', null, 'w1')
    mod.emitFlowEvent('api', 'u1', 'goal', 'updated', 'g1', { id: 'g1' })
    await flush()
    expect(mocks.isUserLocked).toHaveBeenCalledTimes(2)
  })
})

describe('flow runtime server actions', () => {
  it('sends inbox messages through existing and new direct conversations', async () => {
    const errors = [
      [{ actionId: 'inbox.send', params: { recipientId: 'u2' } }, ['inbox.send: recipientId and content required']],
      [{ actionId: 'inbox.send', params: { content: 'hi' } }, ['inbox.send: recipientId and content required']],
      [
        { actionId: 'inbox.send', params: { recipientId: 'u1', content: 'hi' } },
        ['inbox.send: recipientId and content required'],
      ],
      [
        { actionId: 'inbox.send', params: { recipientId: 'u2', content: 'hi' } },
        ['inbox.send: recipient not found'],
      ],
    ]
    for (const [step, expected] of errors) {
      resetRunMocks()
      const selectResults =
        step === errors[3][0] ? [[]] : []
      const result = await runSteps([step], { selectResults })
      expect(result).toEqual({ ran: true })
      expect(lastInsert('flowRuns')?.values).toMatchObject({
        status: 'error',
        error: (expected as any)[0],
      })
    }

    resetRunMocks()
    await runSteps(
      [{ actionId: 'inbox.send', params: { to: 'u2', message: 'hello', channelId: 12 } }],
      {
        selectResults: [
          [{ id: 'u2' }],
          [
            { conversationId: 'c1', userId: 'u1' },
            { conversationId: 'c1', userId: 'u2' },
          ],
          [{ id: 'c1' }],
        ],
      },
    )
    expect(mocks.sendChatMessageCore).toHaveBeenCalledWith(
      'u1',
      'c1',
      'hello',
      'Flow',
      '12',
    )

    resetRunMocks()
    const noWorkspace = await runSteps(
      [{ actionId: 'inbox.notify', params: { userId: 'u2', content: 'hello' } }],
      {
        selectResults: [[{ id: 'u2' }], []],
      },
    )
    expect(noWorkspace).toEqual({ ran: true })
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'inbox.send: start a direct conversation before messaging this person',
    })

    resetRunMocks()
    await runSteps(
      [{ actionId: 'inbox.send', params: { recipientId: 'u2', content: 'hello' } }],
      {
        selectResults: [
          [{ id: 'u2' }],
          [
            { conversationId: 'c1', userId: 'u1' },
            { conversationId: 'c1', userId: 'u2' },
          ],
          [],
        ],
      },
    )
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'inbox.send: start a direct conversation before messaging this person',
    })

    resetRunMocks()
    await runSteps(
      [{ actionId: 'inbox.send', params: { recipientId: 'u2', content: 'hello' } }],
      {
        input: { workspaceId: 'w1' },
        selectResults: [[{ id: 'u2' }], [], []],
      },
    )
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'inbox.send: recipient is not a member of the triggering workspace',
    })

    resetRunMocks()
    await runSteps(
      [{ actionId: 'inbox.send', params: { recipientId: 'u2', content: 'hello' } }],
      {
        input: { workspaceId: 'w1' },
        selectResults: [
          [{ id: 'u2' }],
          [],
          [{ userId: 'u2' }],
        ],
      },
    )
    expect(lastInsert('flowRuns')?.values).toMatchObject({ status: 'ok' })
    const conversationInsert = lastInsert('conversations')?.values as Record<string, unknown>
    expect(conversationInsert).toMatchObject({
      creatorId: 'u1',
      type: 'direct',
      participantCount: 2,
      isDeleted: false,
    })
    const memberInsert = lastInsert('conversationMembers')?.values as Array<Record<string, unknown>>
    expect(memberInsert).toHaveLength(2)
    expect(memberInsert.map((member) => [member.userId, member.role])).toEqual([
      ['u1', 'owner'],
      ['u2', 'member'],
    ])
    expect(mocks.sendChatMessageCore).toHaveBeenLastCalledWith(
      'u1',
      expect.any(String),
      'hello',
      'Flow',
      null,
    )
  })

  it('sends notifications with sanitized URLs, defaults, and escaped HTML', async () => {
    const result = await runSteps([
      {
        actionId: 'notify.user',
        params: {
          title: 123,
          body: `a&<>"'`,
          type: 456,
          ctaUrl: '/app/idea/1',
        },
      },
      {
        actionId: 'workspace.notify',
        params: {
          title: 'Second',
          message: 'Body text',
          ctaUrl: 'javascript:alert(1)',
        },
      },
      {
        actionId: 'notify.user',
        params: { ctaUrl: '//evil.example' },
      },
      {
        actionId: 'notify.user',
        params: { ctaUrl: 'example.com/path with space' },
      },
      {
        actionId: 'notify.user',
        params: { ctaUrl: 'http://[bad' },
      },
      {
        actionId: 'notify.user',
        params: { ctaUrl: 42 },
      },
      {
        actionId: 'notify.user',
        params: { ctaUrl: 'https://example.com/ok' },
      },
    ])
    expect(result).toEqual({ ran: true })
    await flush()
    const notifications = mocks.records.inserts
      .filter((entry) => entry.table === 'notifications')
      .map((entry) => entry.values as Record<string, unknown>)
    expect(notifications).toHaveLength(7)
    expect(notifications[0]).toMatchObject({
      targetPointer: '/app/idea/1',
      type: '456',
      metadata: JSON.stringify({ title: '123', body: 'a&<>"\'' }),
    })
    expect(notifications[1]).toMatchObject({
      targetPointer: null,
      type: 'flow',
      metadata: JSON.stringify({ title: 'Second', body: 'Body text' }),
    })
    expect(notifications[2].metadata).toBe(
      JSON.stringify({ title: 'Kylrix update', body: '' }),
    )
    expect(notifications[2].targetPointer).toBeNull()
    expect(notifications[3].targetPointer).toBe('https://example.com/path%20with%20space')
    expect(notifications[4].targetPointer).toBeNull()
    expect(notifications[5].targetPointer).toBeNull()
    expect(notifications[6].targetPointer).toBe('https://example.com/ok')
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'u1',
      `<b>123</b>\n${'a&amp;&lt;&gt;&quot;&#39;'}`,
    )

    resetRunMocks()
    mocks.dispatchTelegramNotification.mockRejectedValueOnce(new Error('down'))
    await runSteps([
      { actionId: 'notify.user', params: { title: 'T', body: 'B' } },
    ])
    await flush()
    resetRunMocks()
    await runSteps([
      { actionId: 'notify.user', params: { body: 'B' } },
    ])
    await flush()
  })

  it('builds latest digests from ideas, goals, and URL configuration', async () => {
    process.env.PUBLIC_APP_URL = 'https://app.test///'
    await runSteps(
      [
        { actionId: 'data.latest_digest' },
        {
          actionId: 'notify.user',
          params: {
            title: '{{steps.0.title}}',
            body: '{{steps.0.body}}',
            ctaUrl: '{{steps.0.ctaUrl}}',
          },
        },
      ],
      {
        selectResults: [
          [
            { id: 'i0', title: 'Trashed', isTrashed: true },
            { id: 'i1', title: 'Idea', isTrashed: false },
          ],
          [
            { id: 'g0', title: 'Trashed goal', status: 'todo', isTrashed: true },
            { id: 'g1', title: 'Goal', status: 'done', isTrashed: false },
          ],
        ],
      },
    )
    let notification = lastInsert('notifications')?.values as Record<string, unknown>
    expect(notification.targetPointer).toBe('https://app.test/idea/i1')
    expect(JSON.parse(String(notification.metadata))).toEqual({
      title: 'Your latest idea and goal',
      body: 'Latest idea: Idea\nLatest goal: Goal (done)',
    })

    resetRunMocks()
    delete process.env.PUBLIC_APP_URL
    await runSteps(
      [
        { actionId: 'data.latest_digest' },
        {
          actionId: 'notify.user',
          params: {
            body: '{{steps.0.body}}',
            ctaUrl: '{{steps.0.ctaUrl}}',
          },
        },
      ],
      {
        selectResults: [
          [{ id: 'i1', title: '', isTrashed: false }],
          [{ id: 'g2', title: 'Goal', status: '', isTrashed: false }],
        ],
      },
    )
    notification = lastInsert('notifications')?.values as Record<string, unknown>
    expect(notification.targetPointer).toBe('https://kylrix.tech/idea/i1')
    expect(JSON.parse(String(notification.metadata))).toEqual({
      title: 'Kylrix update',
      body: 'No ideas saved yet.\nLatest goal: Goal',
    })

    resetRunMocks()
    await runSteps(
      [
        { actionId: 'data.latest_digest' },
        {
          actionId: 'notify.user',
          params: {
            body: '{{steps.0.body}}',
            ctaUrl: '{{steps.0.ctaUrl}}',
          },
        },
      ],
      {
        selectResults: [
          [],
          [{ id: 'g2', title: '', isTrashed: false }],
        ],
      },
    )
    notification = lastInsert('notifications')?.values as Record<string, unknown>
    expect(notification.targetPointer).toBe('https://kylrix.tech/goal/g2')
    expect(JSON.parse(String(notification.metadata))).toEqual({
      title: 'Kylrix update',
      body: 'No ideas saved yet.\nNo goals saved yet.',
    })

    resetRunMocks()
    await runSteps(
      [
        { actionId: 'data.latest_digest' },
        {
          actionId: 'notify.user',
          params: {
            body: '{{steps.0.body}}',
            ctaUrl: '{{steps.0.ctaUrl}}',
          },
        },
      ],
      { selectResults: [[{ id: '', title: '', isTrashed: false }], []] },
    )
    notification = lastInsert('notifications')?.values as Record<string, unknown>
    expect(notification.targetPointer).toBe('https://kylrix.tech/app')
  })

  it('creates and updates ideas in flows', async () => {
    await runSteps(
      [
        {
          actionId: 'objects.idea.create',
          params: {
            id: 'custom-id',
            title: 'Idea',
            content: 'Content',
            category: 'cat',
            tags: ['a'],
            format: 'md',
            metadata: { source: 'flow' },
          },
        },
      ],
      { input: { workspaceId: 'w1' } },
    )
    expect(lastInsert('ideas')?.values).toMatchObject({
      id: 'custom-id',
      title: 'Idea',
      content: 'Content',
      isWorkspace: true,
      workspaceId: 'w1',
      category: 'cat',
      tags: JSON.stringify(['a']),
      format: 'md',
      metadata: JSON.stringify({ source: 'flow' }),
    })

    resetRunMocks()
    await runSteps([{ actionId: 'objects.idea.create', params: {} }])
    expect(lastInsert('ideas')?.values).toMatchObject({
      title: 'Untitled idea',
      content: '',
      isWorkspace: false,
      workspaceId: null,
      category: null,
      tags: null,
      format: null,
      metadata: null,
    })

    resetRunMocks()
    await runSteps(
      [
        {
          actionId: 'objects.idea.update',
          params: {
            id: 'i2',
            title: 'Edited',
            content: 'Body',
            summary: 'Sum',
            category: 'updated',
            format: 'txt',
            tags: 'raw-tags',
            metadata: ['m'],
            isPinned: true,
          },
        },
      ],
    )
    expect(mocks.records.updates.at(-1)).toMatchObject({
      table: 'ideas',
      values: {
        title: 'Edited',
        content: 'Body',
        summary: 'Sum',
        category: 'updated',
        format: 'txt',
        tags: 'raw-tags',
        metadata: '["m"]',
        isPinned: true,
      },
    })

    resetRunMocks()
    await runSteps(
      [{ actionId: 'objects.idea.update', params: {} }],
      { input: { kind: 'idea', id: 'scope-id' } },
    )
    expect(mocks.records.updates.at(-1)).toMatchObject({
      table: 'ideas',
      values: { updatedAt: expect.any(String) },
    })

    resetRunMocks()
    await runSteps([{ actionId: 'objects.idea.update', params: {} }])
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'objects.idea.update: id required',
    })
  })

  it('creates and updates goals in flows', async () => {
    await runSteps(
      [
        {
          actionId: 'objects.goal.create',
          params: {
            id: 'g-custom',
            title: 'Goal',
            description: 'Desc',
            status: 'done',
            priority: 'high',
            dueDate: '2026-01-01',
            tags: ['x'],
            metadata: { a: 1 },
          },
        },
      ],
      { input: { workspaceId: 'w1' } },
    )
    expect(lastInsert('goals')?.values).toMatchObject({
      id: 'g-custom',
      title: 'Goal',
      description: 'Desc',
      status: 'done',
      priority: 'high',
      dueDate: '2026-01-01',
      isWorkspace: true,
      workspaceId: 'w1',
      projectId: 'w1',
      tags: JSON.stringify(['x']),
      metadata: JSON.stringify({ a: 1 }),
    })

    resetRunMocks()
    await runSteps([{ actionId: 'objects.goal.create', params: {} }])
    expect(lastInsert('goals')?.values).toMatchObject({
      title: 'Untitled goal',
      description: '',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
      tags: null,
      metadata: null,
    })

    resetRunMocks()
    await runSteps([
      {
        actionId: 'objects.goal.update',
        params: {
          id: 'g2',
          title: 'Edited',
          description: 'Body',
          status: 'blocked',
          priority: 'low',
          dueDate: '2026-02-02',
          tags: ['y'],
          metadata: { b: 2 },
        },
      },
    ])
    expect(mocks.records.updates.at(-1)).toMatchObject({
      table: 'goals',
      values: {
        title: 'Edited',
        description: 'Body',
        status: 'blocked',
        priority: 'low',
        dueDate: '2026-02-02',
        tags: JSON.stringify(['y']),
        metadata: JSON.stringify({ b: 2 }),
      },
    })

    resetRunMocks()
    await runSteps(
      [{ actionId: 'objects.goal.update', params: {} }],
      { input: { kind: 'goal', id: 'scope-goal' } },
    )
    expect(mocks.records.updates.at(-1)).toMatchObject({
      table: 'goals',
      values: { updatedAt: expect.any(String) },
    })

    resetRunMocks()
    await runSteps([{ actionId: 'objects.goal.update', params: {} }])
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'objects.goal.update: id required',
    })
  })

  it('creates forms and events in flows', async () => {
    await runSteps(
      [
        {
          actionId: 'objects.form.create',
          params: {
            id: 'f-custom',
            title: 'Form',
            description: 'Desc',
            fields: [{ id: 'name' }],
            schema: { version: 1 },
            status: 'published',
          },
        },
      ],
      { input: { workspaceId: 'w1' } },
    )
    expect(lastInsert('forms')?.values).toMatchObject({
      id: 'f-custom',
      title: 'Form',
      description: 'Desc',
      fields: JSON.stringify([{ id: 'name' }]),
      schemaJson: JSON.stringify({ version: 1 }),
      status: 'published',
      isWorkspace: true,
      workspaceId: 'w1',
    })

    resetRunMocks()
    await runSteps([
      {
        actionId: 'objects.form.create',
        params: { schemaJson: { fallback: true } },
      },
    ])
    expect(lastInsert('forms')?.values).toMatchObject({
      title: 'Untitled form',
      description: '',
      fields: null,
      schemaJson: JSON.stringify({ fallback: true }),
      status: 'draft',
      isWorkspace: false,
      workspaceId: null,
    })

    resetRunMocks()
    await runSteps(
      [
        {
          actionId: 'objects.event.create',
          params: {
            id: 'e-custom',
            title: 'Event',
            description: 'Desc',
            startTime: '2026-01-01T10:00:00Z',
            endTime: '2026-01-01T11:00:00Z',
            location: 'Office',
            isAllDay: true,
            meetingUrl: 'https://meet.example/room',
          },
        },
      ],
      { input: { workspaceId: 'w1' } },
    )
    expect(lastInsert('events')?.values).toMatchObject({
      id: 'e-custom',
      creatorId: 'u1',
      title: 'Event',
      description: 'Desc',
      startTime: '2026-01-01T10:00:00Z',
      endTime: '2026-01-01T11:00:00Z',
      location: 'Office',
      isAllDay: true,
      meetingUrl: 'https://meet.example/room',
      isWorkspace: true,
      workspaceId: 'w1',
    })

    resetRunMocks()
    await runSteps([
      {
        actionId: 'objects.event.create',
        params: {
          start: '2026-01-01T10:00:00Z',
          end: '2026-01-01T11:00:00Z',
          meetingUrl: 'not a url',
        },
      },
    ])
    expect(lastInsert('events')?.values).toMatchObject({
      title: 'Untitled event',
      description: '',
      location: null,
      isAllDay: false,
      meetingUrl: null,
      isWorkspace: false,
      workspaceId: null,
    })

    resetRunMocks()
    await runSteps([
      {
        actionId: 'objects.event.create',
        params: { start: '2026-01-01T10:00:00Z', end: '' },
      },
    ])
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'objects.event.create: startTime and endTime required',
    })

    resetRunMocks()
    await runSteps([{ actionId: 'objects.event.create', params: {} }])
    expect(lastInsert('flowRuns')?.values).toMatchObject({
      status: 'error',
      error: 'objects.event.create: startTime and endTime required',
    })
  })

  it('handles non-destructive UI actions', async () => {
    const result = await runSteps([
      { actionId: 'ui.toast' },
      { actionId: 'ui.notify' },
      { actionId: 'ui.navigate' },
    ])
    expect(result).toEqual({ ran: true })
    expect(lastInsert('flowRuns')?.values).toMatchObject({ status: 'ok' })
  })
})
