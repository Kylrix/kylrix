import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy({ __table: name } as Record<string, unknown>, {
      get(target, column) {
        if (column === '__table') return name
        if (typeof column === 'symbol') return undefined
        const key = String(column)
        if (!(key in target)) target[key] = { table: name, column: key }
        return target[key]
      },
    })

  const state = {
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown>; cond?: unknown }>,
    deletes: [] as Array<{ table: unknown; cond?: unknown }>,
  }
  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)

  function makeChain(getEntry: () => unknown, isDelete = false) {
    const chain: Record<string, any> = {
      from() {
        return chain
      },
      where(cond?: unknown) {
        if (isDelete) state.deletes.push({ table: chain.__table, cond })
        else chain.__where = cond
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      groupBy() {
        return chain
      },
      set(values: Record<string, unknown>) {
        state.updates.push({ table: chain.__table, values })
        return chain
      },
      values(values: Record<string, unknown>) {
        state.inserts.push({ table: chain.__table, values })
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).catch(onRejected)
      },
    }
    return chain
  }

  return {
    state,
    createSelect: () =>
      makeChain(() => (state.selectQueue.length > 0 ? state.selectQueue.shift() : [])),
    createInsert: (table: unknown) => {
      const chain = makeChain(() =>
        state.insertQueue.length > 0 ? state.insertQueue.shift() : undefined,
      )
      chain.__table = table
      return chain
    },
    createUpdate: (table: unknown) => {
      const chain = makeChain(() =>
        state.updateQueue.length > 0 ? state.updateQueue.shift() : undefined,
      )
      chain.__table = table
      return chain
    },
    createDelete: (table: unknown) => {
      const chain = makeChain(
        () => (state.deleteQueue.length > 0 ? state.deleteQueue.shift() : undefined),
        true,
      )
      chain.__table = table
      return chain
    },
    ulid: vi.fn(),
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    ne: vi.fn((left: unknown, right: unknown) => ({ op: 'ne', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      workflows: table('workflows'),
      flowRuns: table('flowRuns'),
      workspaceObjects: table('workspaceObjects'),
    },
    getSession: vi.fn(),
    getFlowAction: vi.fn(),
    getFlowTrigger: vi.fn(),
    sanitizeFlowStep: vi.fn(),
    sanitizeFlowTrigger: vi.fn(),
    listForInstaller: vi.fn(),
    install: vi.fn(),
    revoke: vi.fn(),
    listForUser: vi.fn(),
    upsert: vi.fn(),
    resolveFlowBinding: vi.fn(),
    objectScopeKey: vi.fn((kind: string, id: string) => `${kind}:${id}`),
    runServerFlow: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    assertProFeature: vi.fn(),
    resolveUserPlanContext: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    getWorkspaceCapabilities: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: any }) => unknown) => {
        return (options?: unknown) =>
          handler({
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as { data: unknown }).data
                : options,
            ),
          })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  ne: mocks.ne,
  or: mocks.or,
}))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((table: unknown) => mocks.createInsert(table)),
    update: vi.fn((table: unknown) => mocks.createUpdate(table)),
    delete: vi.fn((table: unknown) => mocks.createDelete(table)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./flow-installs', () => ({
  FlowInstallService: {
    listForInstaller: mocks.listForInstaller,
    install: mocks.install,
    revoke: mocks.revoke,
  },
}))
vi.mock('./flow-bindings', () => ({
  FlowBindingService: {
    listForUser: mocks.listForUser,
    upsert: mocks.upsert,
  },
  resolveFlowBinding: mocks.resolveFlowBinding,
  objectScopeKey: mocks.objectScopeKey,
}))
vi.mock('./flow-runtime', () => ({ runServerFlow: mocks.runServerFlow }))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))
vi.mock('./billing/entitlements', () => ({
  assertProFeature: mocks.assertProFeature,
  resolveUserPlanContext: mocks.resolveUserPlanContext,
}))
vi.mock('./workspaces', () => ({
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
}))
vi.mock('../lib/flows/flow-catalog', () => ({
  getFlowAction: mocks.getFlowAction,
  getFlowTrigger: mocks.getFlowTrigger,
  sanitizeFlowStep: mocks.sanitizeFlowStep,
  sanitizeFlowTrigger: mocks.sanitizeFlowTrigger,
}))

import {
  createFlow,
  deleteFlow,
  flowMetadataWithWorkspace,
  flowWorkspaceIdFromMetadata,
  getFlow,
  getFlowActivation,
  getFlowById,
  getFlowForUser,
  getObjectFlows,
  getPublicFlow,
  installFlow,
  installSharedFlow,
  listFlowRuns,
  listFlows,
  listFlowsForUser,
  listInstalledFlowIds,
  listSharedFlows,
  normalizeInputSteps,
  normalizeInputTriggers,
  parseFlowMetadata,
  runFlowNow,
  setFlowPublic,
  setObjectFlowEnabled,
  toFlowDetail,
  uninstallFlow,
  uninstallSharedFlow,
  updateFlow,
  updateFlowActivation,
  updateFlowById,
  updateFlowForUser,
} from './flows'

function pushSelect(...results: unknown[]) {
  mocks.state.selectQueue.push(...results)
}

function flowRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'flow-1',
    ownerId: 'u1',
    workflowId: 'flow-1',
    name: 'Flow name',
    description: 'Flow description',
    kind: 'automation',
    flowKind: 'automation',
    isPublic: false,
    metadata: null,
    reviewStatus: null,
    steps: '[]',
    triggers: '[]',
    installCount: 0,
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    isTrash: false,
    deletedAt: null,
    ...overrides,
  }
}

function trashRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'flow-1',
    isTrash: false,
    deletedAt: null,
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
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
  mocks.ulid.mockReturnValue('new-flow')
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
  mocks.getFlowAction.mockImplementation((actionId: string | undefined | null) =>
    actionId === 'known.action'
      ? { id: actionId, label: 'Known action', description: 'Action description' }
      : actionId === 'empty.action'
        ? { id: actionId, label: 'Empty action', description: '' }
        : null,
  )
  mocks.getFlowTrigger.mockImplementation((type: string | undefined | null) =>
    type === 'manual'
      ? { id: type, label: 'Manual trigger', description: 'Manual description' }
      : type === 'empty.trigger'
        ? { id: type, label: 'Empty trigger', description: '' }
        : null,
  )
  mocks.sanitizeFlowStep.mockImplementation((raw: unknown) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const record = raw as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of ['actionId', 'flowId', 'title', 'detail', 'condition', 'params', 'continueOnError']) {
      if (record[key] !== undefined) out[key] = record[key]
    }
    return Object.keys(out).length > 0 ? out : null
  })
  mocks.sanitizeFlowTrigger.mockImplementation((raw: unknown) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const record = raw as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of ['type', 'title', 'detail', 'condition', 'entityKinds', 'tags']) {
      if (record[key] !== undefined) out[key] = record[key]
    }
    return Object.keys(out).length > 0 ? out : null
  })
  mocks.listForInstaller.mockResolvedValue([])
  mocks.listForUser.mockResolvedValue([])
  mocks.resolveFlowBinding.mockReturnValue({ enabled: true, surfaces: null })
  mocks.runServerFlow.mockResolvedValue({ ran: true })
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
  mocks.resolveUserPlanContext.mockResolvedValue({ plan: 'pro' })
  mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [] })
  mocks.canWriteToWorkspace.mockResolvedValue(true)
})

describe('metadata helpers', () => {
  it('parses metadata objects and ignores malformed/non-object values', () => {
    expect(parseFlowMetadata(null)).toEqual({})
    expect(parseFlowMetadata(undefined)).toEqual({})
    expect(parseFlowMetadata('')).toEqual({})
    expect(parseFlowMetadata('bad')).toEqual({})
    expect(parseFlowMetadata('[]')).toEqual({})
    expect(parseFlowMetadata('"text"')).toEqual({})
    expect(parseFlowMetadata('null')).toEqual({})
    expect(parseFlowMetadata('{"a":1}')).toEqual({ a: 1 })
  })

  it('extracts workspace ids from metadata workspaceId or projectId', () => {
    expect(flowWorkspaceIdFromMetadata(null)).toBeNull()
    expect(flowWorkspaceIdFromMetadata('{"workspaceId":" ws1 "}')).toBe('ws1')
    expect(flowWorkspaceIdFromMetadata('{"projectId":" ws2 "}')).toBe('ws2')
    expect(flowWorkspaceIdFromMetadata('{"workspaceId":"   "}')).toBeNull()
    expect(flowWorkspaceIdFromMetadata('{"workspaceId":123,"projectId":"ws3"}')).toBeNull()
    expect(flowWorkspaceIdFromMetadata('{"projectId":"ws3"}')).toBe('ws3')
  })

  it('merges workspace metadata and preserves existing keys', () => {
    expect(
      JSON.parse(
        flowMetadataWithWorkspace(
          JSON.stringify({ keep: true, workspaceId: 'old', projectId: 'old' }),
          'ws1',
          'now',
        ),
      ),
    ).toEqual({
      keep: true,
      isWorkspace: true,
      workspaceId: 'ws1',
      projectId: 'ws1',
      updatedAt: 'now',
    })
    expect(JSON.parse(flowMetadataWithWorkspace(null, null, 'now'))).toEqual({
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
      updatedAt: 'now',
    })
  })
})

describe('toFlowDetail and parsing', () => {
  it('parses step and trigger arrays with string, action, flow, legacy, and fallback entries', () => {
    const row = flowRow({
      description: null,
      flowKind: null,
      metadata: JSON.stringify({ workspaceId: 'ws1' }),
      installCount: null,
      version: null,
      steps: JSON.stringify([
        '  Legacy string step  ',
        '   ',
        null,
        [1],
        {},
        { actionId: 'known.action' },
        { title: '  Custom title  ', detail: '  Custom detail  ', actionId: 'known.action' },
        { flowId: 'other-flow' },
        { title: 'Legacy object' },
        { actionId: 'empty.action' },
        { title: '' },
      ]),
      triggers: JSON.stringify([
        '  Legacy trigger  ',
        null,
        { type: 'manual' },
        { title: 'Custom trigger', detail: 'Trigger detail', type: 'manual' },
        { title: 'Legacy trigger object' },
        { type: 'empty.trigger' },
        { title: '' },
        { empty: '' },
      ]),
    })
    const detail = toFlowDetail(row as never, true)
    expect(detail).toMatchObject({
      id: 'flow-1',
      description: '',
      kind: 'automation',
      workspaceId: 'ws1',
      installCount: 0,
      version: 1,
      isOwner: true,
      stepCount: 11,
      triggerCount: 8,
    })
    expect(detail.steps).toEqual([
      { title: 'Legacy string step', detail: '' },
      { actionId: 'known.action', title: 'Known action', detail: 'Action description' },
      {
        title: 'Custom title',
        detail: 'Custom detail',
        actionId: 'known.action',
      },
      { flowId: 'other-flow', title: 'Run flow other-flow', detail: '' },
      { title: 'Legacy object', detail: '' },
      { actionId: 'empty.action', title: 'Empty action', detail: '' },
      { title: 'Step 11', detail: '' },
    ])
    expect(detail.triggers).toEqual([
      { title: 'Legacy trigger', detail: '' },
      { type: 'manual', title: 'Manual trigger', detail: 'Manual description' },
      {
        title: 'Custom trigger',
        detail: 'Trigger detail',
        type: 'manual',
      },
      { title: 'Legacy trigger object', detail: '' },
      { type: 'empty.trigger', title: 'Empty trigger', detail: '' },
      { title: 'Trigger 7', detail: '' },
    ])
  })

  it('returns empty parsed lists for missing, malformed, or non-array JSON', () => {
    const detail = toFlowDetail(
      flowRow({ steps: 'bad', triggers: '{"not":"array"}' }) as never,
      false,
    )
    expect(detail.steps).toEqual([])
    expect(detail.triggers).toEqual([])
    expect(detail.isOwner).toBe(false)

    const empty = toFlowDetail(flowRow({ steps: null, triggers: null }) as never, false)
    expect(empty.steps).toEqual([])
    expect(empty.triggers).toEqual([])
    expect(empty.stepCount).toBe(0)
    expect(empty.triggerCount).toBe(0)
  })

  it('normalizes input step and trigger arrays', () => {
    expect(normalizeInputSteps('nope')).toEqual([])
    expect(normalizeInputTriggers('nope')).toEqual([])
    expect(
      normalizeInputSteps([
        null,
        { actionId: 'known.action' },
        { title: '  Custom  ', detail: '  Detail  ', actionId: 'known.action' },
        { flowId: 'other-flow' },
        { actionId: 'empty.action' },
        { title: 'Legacy' },
        { title: '' },
      ]),
    ).toEqual([
      { actionId: 'known.action', title: 'Known action', detail: 'Action description' },
      { title: 'Custom', detail: 'Detail', actionId: 'known.action' },
      { flowId: 'other-flow', title: 'Run flow other-flow', detail: '' },
      { actionId: 'empty.action', title: 'Empty action', detail: '' },
      { title: 'Legacy', detail: '' },
      { title: 'Step 7', detail: '' },
    ])
    expect(
      normalizeInputTriggers([
        null,
        { type: 'manual' },
        { title: 'Custom', detail: 'Detail', type: 'manual' },
        { type: 'empty.trigger' },
        { title: 'Legacy' },
        { title: '' },
      ]),
    ).toEqual([
      { type: 'manual', title: 'Manual trigger', detail: 'Manual description' },
      { title: 'Custom', detail: 'Detail', type: 'manual' },
      { type: 'empty.trigger', title: 'Empty trigger', detail: '' },
      { title: 'Legacy', detail: '' },
      { title: 'Trigger 6', detail: '' },
    ])
  })
})

describe('listFlows / listFlowsForUser', () => {
  it('handles unauthenticated and empty listings', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listFlows()).toEqual([])

    pushSelect([])
    expect(await listFlows()).toEqual([])

    pushSelect([])
    expect(await listFlowsForUser('u1')).toEqual([])
  })

  it('lists visible flows with linked workspaces, metadata, counts, and limit variants', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
    const rows = [
      flowRow({
        id: 'f-visible',
        ownerId: null,
        metadata: JSON.stringify({ workspaceId: 'ws1' }),
        steps: JSON.stringify([{}]),
        triggers: 'bad',
        installCount: null,
        version: null,
        description: null,
        kind: null,
      }),
      flowRow({
        id: 'f-hidden-meta',
        metadata: JSON.stringify({ workspaceId: 'ws2' }),
      }),
      flowRow({
        id: 'f-linked-visible',
        metadata: JSON.stringify({ keep: true }),
      }),
      flowRow({
        id: 'f-linked-hidden',
        metadata: null,
      }),
      flowRow({
        id: 'f-linked-empty',
        metadata: 'bad',
        steps: '{}',
      }),
    ]
    pushSelect(rows, [
      { entityId: 'f-linked-visible', workspaceId: 'ws1' },
      { entityId: 'f-linked-visible', workspaceId: 'ws2' },
      { entityId: 'f-linked-hidden', workspaceId: 'ws2' },
      { entityId: 'f-linked-empty', workspaceId: 'ws1' },
      { entityId: 'f-linked-empty', workspaceId: 'ws1' },
    ])
    const result = await listFlowsForUser('u1', 500.9)
    expect(result.map((flow) => flow.id)).toEqual([
      'f-visible',
      'f-linked-visible',
      'f-linked-empty',
    ])
    expect(result[0]).toMatchObject({
      ownerId: undefined,
      description: '',
      kind: 'automation',
      workspaceId: 'ws1',
      stepCount: 1,
      triggerCount: 0,
      installCount: 0,
      version: 1,
    })
    expect(result[1]).toMatchObject({ workspaceId: null })
    expect(result[2]).toMatchObject({ workspaceId: null, stepCount: 0, triggerCount: 0 })

    pushSelect(
      [flowRow({ id: 'f-limit', metadata: null })],
      [{ entityId: 'ignored', workspaceId: 'ws1' }],
    )
    const limited = await listFlowsForUser('u1', 0)
    expect(limited).toHaveLength(1)

    pushSelect(
      [flowRow({ id: 'f-limit-2', metadata: null })],
      [],
    )
    await listFlowsForUser('u1', Infinity)
    expect(mocks.state.selectQueue.length).toBe(0)
  })
})

describe('getFlow / getPublicFlow / getFlowById', () => {
  it('loads readable flow details respecting workspace metadata and links', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await getFlow({ data: { id: 'flow-1' } })).toBeNull()
    expect(await getFlowForUser('u1', 'flow-1')).toBeNull()

    pushSelect([])
    expect(await getFlow({ data: { id: 'flow-1' } })).toBeNull()

    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [] })
    pushSelect([flowRow({ metadata: JSON.stringify({ workspaceId: 'ws1' }) })])
    expect(await getFlowForUser('u1', 'flow-1')).toBeNull()

    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
    pushSelect([flowRow({ metadata: null })], [{ workspaceId: 'ws2' }])
    expect(await getFlowForUser('u1', 'flow-1')).toBeNull()

    pushSelect(
      [flowRow({ id: 'flow-2', metadata: JSON.stringify({ workspaceId: 'ws1' }) })],
      [{ workspaceId: 'ws1' }],
    )
    const detail = await getFlow({ data: { id: 'flow-2' } })
    expect(detail).toMatchObject({ id: 'flow-2', isOwner: true, workspaceId: 'ws1' })

    pushSelect([flowRow({ id: 'flow-3' })], [])
    expect(await getFlowForUser('u1', 'flow-3')).toMatchObject({ id: 'flow-3' })
  })

  it('returns public flows and viewer ownership for getFlowById', async () => {
    pushSelect([])
    expect(await getPublicFlow({ data: { id: 'missing' } })).toBeNull()

    pushSelect([
      flowRow({
        id: 'public-flow',
        description: null,
        flowKind: null,
        metadata: JSON.stringify({ workspaceId: 'ws1' }),
        installCount: null,
        version: null,
        steps: 'bad',
        triggers: '[]',
      }),
    ])
    expect(await getPublicFlow({ data: { id: 'public-flow' } })).toMatchObject({
      id: 'public-flow',
      description: '',
      kind: 'automation',
      isPublic: true,
      workspaceId: 'ws1',
      installCount: 0,
      version: 1,
      isOwner: false,
    })

    pushSelect([])
    expect(await getFlowById('missing')).toBeNull()

    pushSelect([flowRow({ id: 'owner-flow', ownerId: 'u1' })])
    expect(await getFlowById('owner-flow', 'u1')).toMatchObject({ isOwner: true })

    pushSelect([flowRow({ id: 'owner-flow', ownerId: 'u1' })])
    expect(await getFlowById('owner-flow', 'u2')).toMatchObject({ isOwner: false })

    pushSelect([flowRow({ id: 'owner-flow', ownerId: 'u1' })])
    expect(await getFlowById('owner-flow', null)).toMatchObject({ isOwner: false })
  })
})

describe('createFlow', () => {
  it('requires auth and checks plan/workspace access', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(createFlow({ data: { name: 'Flow' } })).rejects.toThrow(
      'Sign in to create a flow',
    )

    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(
      createFlow({ data: { name: 'Flow', workspaceId: ' ws1 ' } }),
    ).rejects.toThrow('You do not have access to that workspace')
    expect(mocks.assertProFeature).toHaveBeenCalledWith({ plan: 'pro' }, 'Background flows')
  })

  it('creates a new flow with defaults and generated ids', async () => {
    const result = await createFlow({ data: {} })
    expect(result).toEqual({ id: 'new-flow', updatedAt: expect.any(String) })
    const insert = mocks.state.inserts.find((entry) => entry.table === mocks.schema.workflows)
    expect(insert?.values).toMatchObject({
      id: 'new-flow',
      workflowId: 'new-flow',
      name: 'Untitled flow',
      description: '',
      flowKind: 'automation',
      isPublic: false,
      ownerId: 'u1',
      installCount: 0,
      version: 1,
    })
    expect(JSON.parse(String(insert?.values.steps))).toEqual([])
    expect(JSON.parse(String(insert?.values.triggers))).toEqual([])
    expect(JSON.parse(String(insert?.values.metadata))).toMatchObject({
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'create',
        tableId: 'workflows',
        payload: expect.objectContaining({ id: 'new-flow', workspaceId: null }),
      }),
    )
  })

  it('creates a workspace flow with custom fields, steps, triggers, and normalized inputs', async () => {
    pushSelect([])
    const result = await createFlow({
      data: {
        id: 'custom-flow',
        name: '  Custom  ',
        description: '  Description  ',
        kind: '  agent  ',
        workspaceId: '  ws1  ',
        steps: [
          { actionId: 'known.action' },
          { title: '  Step  ', detail: '  Detail  ', flowId: 'other' },
        ],
        triggers: [
          { type: 'manual' },
          { title: '  Trigger  ', detail: '  Trigger detail  ', type: 'manual' },
        ],
      },
    })
    expect(result).toEqual({ id: 'custom-flow', updatedAt: expect.any(String) })
    const insert = mocks.state.inserts.find((entry) => entry.table === mocks.schema.workflows)
    expect(insert?.values).toMatchObject({
      id: 'custom-flow',
      name: 'Custom',
      description: 'Description',
      flowKind: 'agent',
    })
    expect(JSON.parse(String(insert?.values.steps))).toEqual([
      { actionId: 'known.action', title: 'Known action', detail: 'Action description' },
      { title: 'Step', detail: 'Detail', flowId: 'other' },
    ])
    expect(JSON.parse(String(insert?.values.triggers))).toEqual([
      { type: 'manual', title: 'Manual trigger', detail: 'Manual description' },
      { title: 'Trigger', detail: 'Trigger detail', type: 'manual' },
    ])
    expect(JSON.parse(String(insert?.values.metadata))).toMatchObject({
      isWorkspace: true,
      workspaceId: 'ws1',
      projectId: 'ws1',
    })
    expect(
      mocks.state.inserts.find((entry) => entry.table === mocks.schema.workspaceObjects)?.values,
    ).toMatchObject({
      workspaceId: 'ws1',
      entityKind: 'flow',
      entityId: 'custom-flow',
      userId: 'u1',
    })
  })

  it('normalizes blank kind and non-string/blank workspace ids', async () => {
    await createFlow({ data: { id: 'f-blank-kind', name: 'F', kind: '   ' } })
    let insert = mocks.state.inserts.at(-1)
    expect(insert?.values.flowKind).toBe('automation')

    await createFlow({ data: { id: 'f-null-ws', name: 'F', workspaceId: '   ' } })
    insert = mocks.state.inserts.at(-1)
    expect(JSON.parse(String(insert?.values.metadata)).workspaceId).toBeNull()

    await createFlow({
      data: { id: 'f-number-ws', name: 'F', workspaceId: 123 as unknown as string },
    })
    insert = mocks.state.inserts.at(-1)
    expect(JSON.parse(String(insert?.values.metadata)).workspaceId).toBeNull()
  })

  it('rejects existing flows owned by another user and reports trashed conflicts', async () => {
    pushSelect([flowRow({ ownerId: 'u2' })])
    await expect(createFlow({ data: { id: 'flow-1', name: 'F' } })).rejects.toThrow(
      'Flow not found',
    )

    pushSelect([flowRow({ isTrash: true, updatedAt: 't1', deletedAt: 'd1' })])
    expect(await createFlow({ data: { id: 'flow-1', name: 'F' } })).toEqual({
      id: 'flow-1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    pushSelect([flowRow({ isTrash: true, updatedAt: null, deletedAt: 'd2' })])
    expect(await createFlow({ data: { id: 'flow-1', name: 'F' } })).toEqual({
      id: 'flow-1',
      conflict: 'trashed',
      currentUpdatedAt: 'd2',
    })
  })

  it('checks write access for existing and target workspaces', async () => {
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    pushSelect([
      flowRow({ metadata: JSON.stringify({ workspaceId: 'ws-old' }) }),
    ])
    await expect(
      createFlow({ data: { id: 'flow-1', name: 'F' } }),
    ).rejects.toThrow('Flow not found')

    mocks.canWriteToWorkspace
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    pushSelect([
      flowRow({ metadata: JSON.stringify({ workspaceId: 'ws-old' }) }),
    ])
    await expect(
      createFlow({ data: { id: 'flow-1', name: 'F' } }),
    ).rejects.toThrow('You do not have access to that workspace')
  })

  it('updates an existing flow without changing workspace', async () => {
    const existing = flowRow({
      id: 'flow-update',
      metadata: JSON.stringify({ keep: true }),
      updatedAt: 'u-old',
    })
    pushSelect([existing])
    const result = await createFlow({
      data: {
        id: 'flow-update',
        name: '',
        description: 'New desc',
        kind: 'template',
      },
    })
    expect(result).toEqual({ id: 'flow-update', updatedAt: expect.any(String) })
    const update = mocks.state.updates.find((entry) => entry.table === mocks.schema.workflows)
    expect(update?.values).toMatchObject({
      name: 'Untitled flow',
      description: 'New desc',
      flowKind: 'template',
      metadata: existing.metadata,
    })
    expect(update?.values).not.toHaveProperty('steps')
    expect(update?.values).not.toHaveProperty('triggers')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        workspaceId: null,
        payload: expect.objectContaining({ name: 'Untitled flow' }),
      }),
    )
  })

  it('updates same-workspace flows with steps/triggers and refreshed metadata', async () => {
    const existing = flowRow({
      id: 'flow-same',
      metadata: JSON.stringify({ keep: true, workspaceId: 'ws1', projectId: 'ws1' }),
    })
    pushSelect([existing])
    await createFlow({
      data: {
        id: 'flow-same',
        name: 'Same ws',
        workspaceId: 'ws1',
        steps: [{ actionId: 'known.action' }],
        triggers: [{ type: 'manual' }],
      },
    })
    const update = mocks.state.updates.at(-1)
    expect(JSON.parse(String(update?.values.steps))).toHaveLength(1)
    expect(JSON.parse(String(update?.values.triggers))).toHaveLength(1)
    expect(JSON.parse(String(update?.values.metadata))).toMatchObject({
      keep: true,
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(mocks.state.deletes).toHaveLength(0)
  })

  it('moves flows between workspaces and clears joins when detached', async () => {
    pushSelect(
      [flowRow({ id: 'flow-move', metadata: JSON.stringify({ workspaceId: 'ws-old' }) })],
      [{ id: 'existing-join' }],
    )
    await createFlow({ data: { id: 'flow-move', name: 'Moved', workspaceId: 'ws-new' } })
    expect(mocks.state.deletes).toHaveLength(1)
    expect(mocks.state.deletes[0].table).toBe(mocks.schema.workspaceObjects)
    expect(
      mocks.state.inserts.some((entry) => entry.table === mocks.schema.workspaceObjects),
    ).toBe(false)

    pushSelect([
      flowRow({ id: 'flow-detach', metadata: JSON.stringify({ workspaceId: 'ws-old' }) }),
    ])
    await createFlow({ data: { id: 'flow-detach', name: 'Detached', workspaceId: null } })
    expect(mocks.state.deletes).toHaveLength(2)
    expect(
      mocks.state.inserts.some((entry) => entry.table === mocks.schema.workspaceObjects),
    ).toBe(false)
    expect(
      JSON.parse(String(mocks.state.updates.at(-1)?.values.metadata)).workspaceId,
    ).toBeNull()
  })
})

describe('updateFlowForUser / updateFlowById / updateFlow', () => {
  it('handles missing and trashed flow states', async () => {
    pushSelect([], [trashRow({ isTrash: true, updatedAt: 't1', deletedAt: 'd1' })])
    expect(await updateFlowForUser('u1', 'flow-1', { name: 'N' })).toEqual({
      id: 'flow-1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    pushSelect([], [trashRow({ isTrash: false, deletedAt: 'd2', updatedAt: null })])
    expect(await updateFlowForUser('u1', 'flow-1', { name: 'N' })).toEqual({
      id: 'flow-1',
      conflict: 'trashed',
      currentUpdatedAt: 'd2',
    })

    pushSelect([], [])
    await expect(updateFlowForUser('u1', 'flow-1', { name: 'N' })).rejects.toThrow(
      'Flow not found',
    )

    pushSelect([], [trashRow()])
    await expect(updateFlowForUser('u1', 'flow-1', { name: 'N' })).rejects.toThrow(
      'Flow not found',
    )

    pushSelect([])
    await expect(updateFlowById('flow-1', { name: 'N' })).rejects.toThrow('Flow not found')
  })

  it('applies full and partial patches with stale checks and broadcasts', async () => {
    const row = flowRow({ id: 'flow-1', updatedAt: 'u1', metadata: null })
    pushSelect([row], [])
    expect(
      await updateFlowForUser('u1', 'flow-1', { name: 'N' }, 'old'),
    ).toEqual({ id: 'flow-1', conflict: 'stale', currentUpdatedAt: 'u1' })

    pushSelect([row], [])
    const full = await updateFlowForUser('u1', 'flow-1', {
      name: '  New name  ',
      description: '  New description  ',
      kind: '  agent  ',
      steps: [{ actionId: 'known.action' }],
      triggers: [{ type: 'manual' }],
    })
    expect(full).toEqual({ id: 'flow-1', updatedAt: expect.any(String) })
    const update = mocks.state.updates.at(-1)
    expect(update?.values).toMatchObject({
      name: 'New name',
      description: 'New description',
      flowKind: 'agent',
    })
    expect(JSON.parse(String(update?.values.steps))).toHaveLength(1)
    expect(JSON.parse(String(update?.values.triggers))).toHaveLength(1)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'flow',
        action: 'update',
        payload: expect.objectContaining({
          id: 'flow-1',
          name: '  New name  ',
          description: '  New description  ',
          kind: '  agent  ',
        }),
      }),
    )

    pushSelect([row], [])
    await updateFlowForUser('u1', 'flow-1', { name: '   ', description: '   ', kind: '   ' })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({
      name: 'Untitled flow',
      description: '',
      flowKind: 'automation',
    })
    expect(mocks.state.updates.at(-1)?.values).not.toHaveProperty('steps')
    expect(mocks.state.updates.at(-1)?.values).not.toHaveProperty('triggers')

    pushSelect([row], [])
    await updateFlowForUser('u1', 'flow-1', { description: 'Only desc' })
    expect(mocks.state.updates.at(-1)?.values).toEqual({
      updatedAt: expect.any(String),
      description: 'Only desc',
    })

    pushSelect([row])
    expect(
      await updateFlowById('flow-1', { steps: [], triggers: [] }),
    ).toEqual({ id: 'flow-1', updatedAt: expect.any(String) })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.values.steps))).toEqual([])
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.values.triggers))).toEqual([])
  })

  it('requires auth for updateFlow and forwards fields', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(updateFlow({ data: { id: 'flow-1', name: 'N' } })).rejects.toThrow(
      'Sign in to edit this flow',
    )

    const row = flowRow({ id: 'flow-1', updatedAt: 'u-old' })
    pushSelect([row], [])
    expect(
      await updateFlow({
        data: {
          id: 'flow-1',
          name: 'Edited',
          description: 'Desc',
          steps: [{ actionId: 'known.action' }],
          triggers: [{ type: 'manual' }],
          expectedUpdatedAt: 'u-old',
        },
      }),
    ).toEqual({ id: 'flow-1', updatedAt: expect.any(String) })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ name: 'Edited' })
  })
})

describe('deleteFlow / setFlowPublic', () => {
  it('requires auth and handles missing, trashed, stale, and deleted flows', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(deleteFlow({ data: { id: 'flow-1' } })).rejects.toThrow(
      'Sign in to delete this flow',
    )

    pushSelect([], [trashRow({ isTrash: true, updatedAt: 't1', deletedAt: 'd1' })])
    expect(await deleteFlow({ data: { id: 'flow-1' } })).toEqual({
      id: 'flow-1',
      updatedAt: 't1',
      deleted: true,
    })

    pushSelect([], [trashRow({ deletedAt: 'd2', updatedAt: null })])
    expect(await deleteFlow({ data: { id: 'flow-1' } })).toEqual({
      id: 'flow-1',
      updatedAt: 'd2',
      deleted: true,
    })

    pushSelect([], [])
    await expect(deleteFlow({ data: { id: 'flow-1' } })).rejects.toThrow('Flow not found')

    pushSelect([], [trashRow()])
    await expect(deleteFlow({ data: { id: 'flow-1' } })).rejects.toThrow('Flow not found')

    const row = flowRow({ id: 'flow-1', updatedAt: 'u1' })
    pushSelect([row], [])
    expect(await deleteFlow({ data: { id: 'flow-1', expectedUpdatedAt: 'old' } })).toEqual({
      id: 'flow-1',
      conflict: 'stale',
      currentUpdatedAt: 'u1',
    })

    pushSelect([row], [])
    expect(await deleteFlow({ data: { id: 'flow-1' } })).toEqual({
      id: 'flow-1',
      updatedAt: expect.any(String),
      deleted: true,
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ isTrash: true })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'delete',
        payload: expect.objectContaining({ id: 'flow-1', isTrash: true }),
      }),
    )
  })

  it('publishes and unpublishes flows with conflict handling', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(setFlowPublic({ data: { id: 'flow-1', isPublic: true } })).rejects.toThrow(
      'Sign in to share a flow',
    )

    pushSelect([], [trashRow({ isTrash: true, updatedAt: 't1', deletedAt: 'd1' })])
    expect(await setFlowPublic({ data: { id: 'flow-1', isPublic: true } })).toEqual({
      id: 'flow-1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    pushSelect([], [trashRow({ deletedAt: 'd2', updatedAt: null })])
    expect(await setFlowPublic({ data: { id: 'flow-1', isPublic: true } })).toEqual({
      id: 'flow-1',
      conflict: 'trashed',
      currentUpdatedAt: 'd2',
    })

    pushSelect([], [])
    await expect(setFlowPublic({ data: { id: 'flow-1', isPublic: true } })).rejects.toThrow(
      'Flow not found',
    )

    pushSelect([], [trashRow()])
    await expect(setFlowPublic({ data: { id: 'flow-1', isPublic: true } })).rejects.toThrow(
      'Flow not found',
    )

    const row = flowRow({ id: 'flow-1', updatedAt: 'u1' })
    pushSelect([row], [])
    expect(
      await setFlowPublic({ data: { id: 'flow-1', isPublic: true, expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'flow-1', conflict: 'stale', currentUpdatedAt: 'u1' })

    pushSelect([row], [])
    expect(await setFlowPublic({ data: { id: 'flow-1', isPublic: true } })).toEqual({
      id: 'flow-1',
      isPublic: true,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ isPublic: true })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'update',
        payload: expect.objectContaining({ id: 'flow-1', isPublic: true }),
      }),
    )

    pushSelect([row], [])
    expect(
      await setFlowPublic({ data: { id: 'flow-1', isPublic: 'yes' as unknown as boolean } }),
    ).toEqual({ id: 'flow-1', isPublic: false, updatedAt: expect.any(String) })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ isPublic: false })
  })
})

describe('installed flows and activation', () => {
  it('lists installed flow ids and resolves activation state', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listInstalledFlowIds()).toEqual([])

    mocks.listForInstaller.mockResolvedValue([
      { flowId: 'f1' },
      { flowId: 'f2' },
      { flowId: 'f1' },
    ])
    expect(await listInstalledFlowIds()).toEqual(['f1', 'f2'])

    mocks.getSession.mockResolvedValueOnce(null)
    expect(await getFlowActivation({ data: { id: 'flow-1' } })).toBeNull()

    pushSelect([])
    expect(await getFlowActivation({ data: { id: 'flow-1' } })).toBeNull()

    mocks.listForInstaller.mockResolvedValue([{ flowId: 'flow-1' }])
    mocks.listForUser.mockResolvedValue([{ id: 'binding' }])
    mocks.resolveFlowBinding.mockReturnValueOnce({ enabled: true, surfaces: null })
    pushSelect([flowRow({ id: 'flow-1' })], [])
    expect(await getFlowActivation({ data: { id: 'flow-1' } })).toEqual({
      installed: true,
      enabled: true,
      surfaces: ['web', 'mcp', 'api'],
    })

    mocks.listForInstaller.mockResolvedValue([])
    mocks.resolveFlowBinding.mockReturnValueOnce({ enabled: false, surfaces: ['web'] })
    pushSelect([flowRow({ id: 'flow-1' })], [])
    expect(await getFlowActivation({ data: { id: 'flow-1' } })).toEqual({
      installed: false,
      enabled: false,
      surfaces: ['web'],
    })
  })

  it('installs flows for user or all scopes and returns activation', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(installFlow({ data: { id: 'flow-1' } })).rejects.toThrow(
      'Sign in to install this flow',
    )

    pushSelect([])
    await expect(installFlow({ data: { id: 'flow-1' } })).rejects.toThrow('Flow not found')

    mocks.listForInstaller.mockResolvedValue([{ flowId: 'flow-1' }])
    pushSelect([flowRow({ id: 'flow-1' })], [], [flowRow({ id: 'flow-1' })], [])
    expect(await installFlow({ data: { id: 'flow-1', scope: 'all' } })).toEqual({
      installed: true,
      enabled: true,
      surfaces: ['web', 'mcp', 'api'],
    })
    expect(mocks.install).toHaveBeenCalledWith('u1', 'flow-1', { type: 'all' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { id: 'flow-1', installed: true },
      }),
    )

    pushSelect([flowRow({ id: 'flow-1' })], [], [flowRow({ id: 'flow-1' })], [])
    await installFlow({ data: { id: 'flow-1', scope: 'user' } })
    expect(mocks.install).toHaveBeenLastCalledWith('u1', 'flow-1', { type: 'user' })
  })

  it('uninstalls flows and revokes matching installs', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(uninstallFlow({ data: { id: 'flow-1' } })).rejects.toThrow(
      'Sign in to uninstall this flow',
    )

    pushSelect([])
    await expect(uninstallFlow({ data: { id: 'flow-1' } })).rejects.toThrow('Flow not found')

    mocks.listForInstaller
      .mockResolvedValueOnce([
        { id: 'i1', flowId: 'other' },
        { id: 'i2', flowId: 'flow-1' },
      ])
      .mockResolvedValue([])
    mocks.listForUser.mockResolvedValue([])
    mocks.resolveFlowBinding.mockReturnValue({ enabled: false, surfaces: ['web'] })
    pushSelect([flowRow({ id: 'flow-1' })], [], [flowRow({ id: 'flow-1' })], [])
    expect(await uninstallFlow({ data: { id: 'flow-1' } })).toEqual({
      installed: false,
      enabled: false,
      surfaces: ['web'],
    })
    expect(mocks.revoke).toHaveBeenCalledTimes(1)
    expect(mocks.revoke).toHaveBeenCalledWith('i2', 'u1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { id: 'flow-1', installed: false } }),
    )
  })

  it('updates activation settings, validators, and empty surface errors', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(updateFlowActivation({ data: { id: 'flow-1' } })).rejects.toThrow(
      'Sign in to change this flow',
    )

    pushSelect([])
    await expect(updateFlowActivation({ data: { id: 'flow-1' } })).rejects.toThrow(
      'Flow not found',
    )

    pushSelect([flowRow({ id: 'flow-1' })], [])
    await expect(
      updateFlowActivation({ data: { id: 'flow-1', surfaces: [] } }),
    ).rejects.toThrow('Keep at least one surface enabled')

    mocks.listForInstaller.mockResolvedValue([])
    mocks.resolveFlowBinding.mockReturnValue({ enabled: true, surfaces: null })
    pushSelect([flowRow({ id: 'flow-1' })], [], [flowRow({ id: 'flow-1' })], [])
    await updateFlowActivation({
      data: {
        id: 'flow-1',
        enabled: true,
        surfaces: ['web', 'bogus' as never, 'api'],
      },
    })
    expect(mocks.upsert).toHaveBeenLastCalledWith({
      userId: 'u1',
      flowId: 'flow-1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: true,
      surfaces: ['web', 'api'],
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: { id: 'flow-1', enabled: true, surfaces: ['web', 'api'] },
      }),
    )

    pushSelect([flowRow({ id: 'flow-1' })], [], [flowRow({ id: 'flow-1' })], [])
    await updateFlowActivation({
      data: { id: 'flow-1', enabled: 'yes' as unknown as boolean, surfaces: 'web' as never },
    })
    expect(mocks.upsert).toHaveBeenLastCalledWith({
      userId: 'u1',
      flowId: 'flow-1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: false,
      surfaces: undefined,
    })
  })

  it('runs flows manually and lists run history', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(runFlowNow({ data: { id: 'flow-1' } })).rejects.toThrow(
      'Sign in to run this flow',
    )

    pushSelect([])
    await expect(runFlowNow({ data: { id: 'flow-1' } })).rejects.toThrow('Flow not found')

    pushSelect([flowRow({ id: 'flow-1' })], [])
    mocks.runServerFlow.mockResolvedValueOnce({ ran: true, reason: 'ok' })
    expect(await runFlowNow({ data: { id: 'flow-1' } })).toEqual({ ran: true, reason: 'ok' })
    expect(mocks.runServerFlow).toHaveBeenCalledWith({
      userId: 'u1',
      surface: 'web',
      flowId: 'flow-1',
      trigger: 'manual',
    })

    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listFlowRuns({ data: { id: 'flow-1' } })).toEqual([])

    pushSelect([])
    expect(await listFlowRuns({ data: { id: 'flow-1' } })).toEqual([])

    const runs = [
      {
        id: 'run-1',
        trigger: 'manual',
        surface: 'web',
        status: 'ok',
        error: null,
        durationMs: 10,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    pushSelect([flowRow({ id: 'flow-1' })], [], runs)
    expect(await listFlowRuns({ data: { id: 'flow-1' } })).toEqual(runs)
  })

  it('lists shared flows and installs/uninstalls them', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listSharedFlows()).toEqual([])

    pushSelect([
      flowRow({
        id: 'shared-1',
        description: null,
        kind: null,
        metadata: JSON.stringify({ workspaceId: 'ws1' }),
        installCount: null,
        version: null,
        steps: 'bad',
        triggers: JSON.stringify([{}, {}]),
      }),
      flowRow({ id: 'shared-2', isPublic: true }),
    ])
    const shared = await listSharedFlows()
    expect(shared).toEqual([
      {
        id: 'shared-1',
        workflowId: 'flow-1',
        name: 'Flow name',
        description: '',
        kind: 'automation',
        isPublic: true,
        workspaceId: 'ws1',
        reviewStatus: null,
        stepCount: 0,
        triggerCount: 2,
        installCount: 0,
        version: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
      expect.objectContaining({ id: 'shared-2', isPublic: true }),
    ])

    mocks.getSession.mockResolvedValueOnce(null)
    await expect(installSharedFlow({ data: { id: 'shared-1' } })).rejects.toThrow(
      'Sign in to install this flow',
    )
    expect(await installSharedFlow({ data: { id: 'shared-1' } })).toEqual({ installed: true })
    expect(mocks.install).toHaveBeenLastCalledWith('u1', 'shared-1', { type: 'user' })

    mocks.getSession.mockResolvedValueOnce(null)
    await expect(uninstallSharedFlow({ data: { id: 'shared-1' } })).rejects.toThrow(
      'Sign in to uninstall this flow',
    )
    mocks.listForInstaller.mockResolvedValue([
      { id: 'i1', flowId: 'other' },
      { id: 'i2', flowId: 'shared-1' },
    ])
    expect(await uninstallSharedFlow({ data: { id: 'shared-1' } })).toEqual({
      installed: false,
    })
    expect(mocks.revoke).toHaveBeenLastCalledWith('i2', 'u1')
  })
})

describe('object flow toggles', () => {
  it('returns [] for missing auth/kind/id or no installs', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await getObjectFlows({ data: { kind: ' Note ', id: ' n1 ' } })).toEqual([])

    expect(await getObjectFlows({ data: { kind: ' ', id: 'n1' } })).toEqual([])
    expect(await getObjectFlows({ data: { kind: 'note', id: '   ' } })).toEqual([])

    mocks.listForInstaller.mockResolvedValue([])
    expect(await getObjectFlows({ data: { kind: 'note', id: 'n1' } })).toEqual([])
  })

  it('lists installed flows with per-object binding state', async () => {
    mocks.listForInstaller.mockResolvedValue([
      { flowId: 'f1' },
      { flowId: 'f1' },
      { flowId: 'f2' },
    ])
    mocks.listForUser.mockResolvedValue([{ id: 'b1' }])
    mocks.resolveFlowBinding
      .mockReturnValueOnce({ enabled: true, surfaces: null })
      .mockReturnValueOnce({ enabled: false, surfaces: null })
    pushSelect([
      flowRow({ id: 'f1', name: 'First', kind: null }),
      flowRow({ id: 'f2', name: 'Second', kind: 'agent' }),
    ])
    expect(
      await getObjectFlows({
        data: { kind: '  Note ', id: ' n1 ', workspaceId: ' ws1 ' },
      }),
    ).toEqual([
      { id: 'f1', name: 'First', kind: 'automation', enabled: true },
      { id: 'f2', name: 'Second', kind: 'agent', enabled: false },
    ])
    expect(mocks.resolveFlowBinding).toHaveBeenNthCalledWith(
      1,
      [{ id: 'b1' }],
      'f1',
      { workspaceId: ' ws1 ', entityKind: 'note', entityId: 'n1' },
    )

    pushSelect([flowRow({ id: 'f1', name: 'First' })])
    await getObjectFlows({ data: { kind: 'note', id: 'n1' } })
    expect(mocks.resolveFlowBinding).toHaveBeenLastCalledWith([{ id: 'b1' }], 'f1', {
      workspaceId: null,
      entityKind: 'note',
      entityId: 'n1',
    })
  })

  it('toggles object flows with validation and install checks', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      setObjectFlowEnabled({ data: { kind: 'note', id: 'n1', flowId: 'f1', enabled: true } }),
    ).rejects.toThrow('Sign in to change flows')

    await expect(
      setObjectFlowEnabled({ data: { kind: ' ', id: 'n1', flowId: 'f1', enabled: true } }),
    ).rejects.toThrow('Missing item')
    await expect(
      setObjectFlowEnabled({ data: { kind: 'note', id: ' ', flowId: 'f1', enabled: true } }),
    ).rejects.toThrow('Missing item')
    await expect(
      setObjectFlowEnabled({ data: { kind: 'note', id: 'n1', flowId: '   ', enabled: true } }),
    ).rejects.toThrow('Missing item')

    mocks.listForInstaller.mockResolvedValue([{ flowId: 'other' }])
    await expect(
      setObjectFlowEnabled({ data: { kind: 'note', id: 'n1', flowId: 'f1', enabled: true } }),
    ).rejects.toThrow('Install this flow first')

    mocks.listForInstaller.mockResolvedValue([{ flowId: 'f1' }])
    expect(
      await setObjectFlowEnabled({
        data: {
          kind: '  Note ',
          id: ' n1 ',
          flowId: ' f1 ',
          enabled: true,
          workspaceId: 'ws1',
        },
      }),
    ).toEqual({ enabled: true })
    expect(mocks.upsert).toHaveBeenLastCalledWith({
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'object',
      scopeKey: 'note:n1',
      enabled: true,
    })
    expect(mocks.objectScopeKey).toHaveBeenLastCalledWith('note', 'n1')

    expect(
      await setObjectFlowEnabled({
        data: {
          kind: 'goal',
          id: 'g1',
          flowId: 'f1',
          enabled: 'yes' as unknown as boolean,
        },
      }),
    ).toEqual({ enabled: false })
    expect(mocks.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false, scopeKey: 'goal:g1' }),
    )
  })
})
