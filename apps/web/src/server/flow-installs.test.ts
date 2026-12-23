import * as nodeCrypto from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.name = 'ApiError'
      this.status = status
    }
  }
  return {
    ApiError,
    ulid: vi.fn(() => 'install-1'),
    and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    or: vi.fn((...parts: unknown[]) => ({ op: 'or', parts })),
    sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      op: 'sql',
      strings: Array.from(strings),
      values,
    })),
    dbQueue: [] as unknown[][],
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    inserts: [] as Array<Record<string, unknown>>,
    updates: [] as Array<{ set: Record<string, unknown>; where: unknown }>,
    schema: {
      flowInstalls: {
        id: { col: 'id' },
        flowId: { col: 'flowId' },
        installerId: { col: 'installerId' },
        scopeKey: { col: 'scopeKey' },
        status: { col: 'status' },
      },
      workflows: {
        id: { col: 'id' },
        workflowId: { col: 'workflowId' },
        isPublic: { col: 'isPublic' },
        ownerId: { col: 'ownerId' },
        installCount: { col: 'installCount' },
        version: { col: 'version' },
        name: { col: 'name' },
        description: { col: 'description' },
        steps: { col: 'steps' },
        triggers: { col: 'triggers' },
      },
    },
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, insert: mocks.insert, update: mocks.update },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./api-v1', () => ({ ApiError: mocks.ApiError }))

const NOW = new Date('2026-03-01T12:00:00.000Z')

let mod: typeof import('./flow-installs')

function selectChain(rows: unknown[]) {
  const resolved = Promise.resolve(rows)
  const thenable = {
    limit: vi.fn(async () => rows),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      resolved.then(resolve, reject),
  }
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => thenable),
    })),
  }
}

function flowRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'flow-1',
    isPublic: true,
    ownerId: 'owner-1',
    installCount: 2,
    version: 3,
    name: 'Flow',
    description: 'Desc',
    steps: '[{"id":"s1"}]',
    triggers: '[{"id":"t1"}]',
    ...overrides,
  }
}

function installRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'install-row-1',
    flowId: 'flow-1',
    installerId: 'user-1',
    scopeKey: 'user',
    scopeType: 'user',
    autoUpdate: 1,
    pinnedVersion: 2,
    installedHash: 'hash',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.dbQueue = []
  mocks.inserts = []
  mocks.updates = []
  mocks.select.mockImplementation(() => selectChain(mocks.dbQueue.shift() ?? []))
  mocks.insert.mockImplementation(() => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      mocks.inserts.push(values)
    }),
  }))
  mocks.update.mockImplementation(() => ({
    set: vi.fn((set: Record<string, unknown>) => ({
      where: vi.fn(async (where: unknown) => {
        mocks.updates.push({ set, where })
      }),
    })),
  }))
  vi.resetModules()
  mod = await import('./flow-installs')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('flow scope helpers', () => {
  it('builds normalized scope keys', () => {
    expect(mod.buildFlowScopeKey({ type: 'user' })).toBe('user')
    expect(mod.buildFlowScopeKey({ type: 'all' })).toBe('all')
    expect(mod.buildFlowScopeKey({ type: 'kind', kind: '  Goal ' })).toBe('kind:goal')
    expect(mod.buildFlowScopeKey({ type: 'object', kind: ' Goal ', id: ' g-1 ' })).toBe(
      'object:goal:g-1',
    )
    expect(mod.buildFlowScopeKey({ type: 'kind', kind: '' })).toBe('kind:')
    expect(mod.buildFlowScopeKey({ type: 'object', kind: '', id: '' })).toBe('object::')
    expect(mod.buildFlowScopeKey({ type: 'unknown' } as never)).toBe('user')
  })

  it('parses all scope key shapes and falls back to user', () => {
    expect(mod.parseFlowScopeKey('all')).toEqual({ type: 'all' })
    expect(mod.parseFlowScopeKey('user')).toEqual({ type: 'user' })
    expect(mod.parseFlowScopeKey('')).toEqual({ type: 'user' })
    expect(mod.parseFlowScopeKey('   ')).toEqual({ type: 'user' })
    expect(mod.parseFlowScopeKey('kind:Goal')).toEqual({ type: 'kind', kind: 'Goal' })
    expect(mod.parseFlowScopeKey('object:goal:g:1')).toEqual({
      type: 'object',
      kind: 'goal',
      id: 'g:1',
    })
    expect(mod.parseFlowScopeKey('object:goal')).toEqual({
      type: 'object',
      kind: 'goal',
      id: '',
    })
    expect(mod.parseFlowScopeKey('weird')).toEqual({ type: 'user' })
    expect(mod.parseFlowScopeKey(null as never)).toEqual({ type: 'user' })
  })

  it('normalizes raw scope inputs', () => {
    expect(mod.normalizeScope(null)).toEqual({ type: 'user' })
    expect(mod.normalizeScope('all')).toEqual({ type: 'user' })
    expect(mod.normalizeScope({ type: 'all' })).toEqual({ type: 'all' })
    expect(mod.normalizeScope({ type: 'kind', kind: 42 })).toEqual({
      type: 'kind',
      kind: '42',
    })
    expect(mod.normalizeScope({ type: 'kind' })).toEqual({ type: 'kind', kind: '' })
    expect(mod.normalizeScope({ type: 'object' })).toEqual({
      type: 'object',
      kind: '',
      id: '',
    })
    expect(mod.normalizeScope({ type: 'object', kind: 'goal', id: 'g-1' })).toEqual({
      type: 'object',
      kind: 'goal',
      id: 'g-1',
    })
    expect(mod.normalizeScope({ type: 'other' })).toEqual({ type: 'user' })
  })
})

describe('hashFlowContent', () => {
  it('hashes normalized content deterministically', () => {
    const expected = nodeCrypto
      .createHash('sha256')
      .update(JSON.stringify([1, '', '', '[]', '[]']))
      .digest('hex')
    expect(mod.hashFlowContent({})).toBe(expected)
    expect(mod.hashFlowContent({ version: null })).toBe(expected)

    const explicit = mod.hashFlowContent({
      version: 2,
      name: 'Flow',
      description: 'Desc',
      steps: '[1]',
      triggers: '[2]',
    })
    const expectedExplicit = nodeCrypto
      .createHash('sha256')
      .update(JSON.stringify([2, 'Flow', 'Desc', '[1]', '[2]']))
      .digest('hex')
    expect(explicit).toBe(expectedExplicit)
    expect(explicit).not.toBe(expected)
  })
})

describe('FlowInstallService.findActive', () => {
  it('returns null when absent and maps active rows', async () => {
    mocks.dbQueue.push([])
    await expect(
      mod.FlowInstallService.findActive('flow-1', 'user-1', 'user'),
    ).resolves.toBeNull()

    mocks.dbQueue.push([
      installRow({
        autoUpdate: 0,
        pinnedVersion: null,
        installedHash: null,
        createdAt: null,
        updatedAt: null,
      }),
    ])
    await expect(
      mod.FlowInstallService.findActive('flow-1', 'user-1', 'user'),
    ).resolves.toEqual({
      id: 'install-row-1',
      flowId: 'flow-1',
      installerId: 'user-1',
      scopeKey: 'user',
      scopeType: 'user',
      status: 'active',
      autoUpdate: false,
      pinnedVersion: 1,
      installedHash: null,
      createdAt: null,
      updatedAt: null,
    })
    expect(mocks.and).toHaveBeenCalled()
  })
})

describe('FlowInstallService.install', () => {
  it('validates flow ids, existence, and visibility', async () => {
    await expect(
      mod.FlowInstallService.install('user-1', '', { type: 'user' }),
    ).rejects.toMatchObject({ status: 400, message: 'flow id required in URL path' })
    await expect(
      mod.FlowInstallService.install('user-1', '  ', { type: 'user' }),
    ).rejects.toMatchObject({ status: 400, message: 'flow id required in URL path' })

    mocks.dbQueue.push([])
    await expect(
      mod.FlowInstallService.install('user-1', 'missing', { type: 'user' }),
    ).rejects.toMatchObject({ status: 404, message: 'Flow not found' })

    mocks.dbQueue.push([flowRow({ isPublic: false, ownerId: 'other' })])
    await expect(
      mod.FlowInstallService.install('user-1', 'flow-1', { type: 'user' }),
    ).rejects.toMatchObject({ status: 403, message: 'This flow is private' })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('returns existing installs without incrementing counts', async () => {
    mocks.dbQueue.push(
      [flowRow({ workflowId: 'wf-1', installCount: 4 })],
      [installRow({ id: 'existing-install' })],
    )
    await expect(
      mod.FlowInstallService.install('user-1', 'flow-1', { type: 'all' }),
    ).resolves.toEqual({
      created: false,
      installId: 'existing-install',
      installCount: 4,
      scopeKey: 'all',
    })
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()

    mocks.dbQueue.push(
      [flowRow({ installCount: null })],
      [installRow({ id: 'existing-without-count' })],
    )
    await expect(
      mod.FlowInstallService.install('user-1', 'flow-1', { type: 'all' }),
    ).resolves.toEqual({
      created: false,
      installId: 'existing-without-count',
      installCount: null,
      scopeKey: 'all',
    })
  })

  it('creates installs, pins reviewed hashes, and increments install counts', async () => {
    mocks.dbQueue.push(
      [flowRow({ id: 'canonical-flow', workflowId: 'alias-flow', installCount: 5 })],
      [],
    )
    const result = await mod.FlowInstallService.install(
      'user-1',
      'alias-flow',
      { type: 'kind', kind: 'Data' },
    )
    const contentHash = mod.hashFlowContent(flowRow({ id: 'canonical-flow', workflowId: 'alias-flow' }))
    expect(result).toEqual({
      created: true,
      installId: 'install-1',
      installCount: 6,
      scopeKey: 'kind:data',
    })
    expect(mocks.inserts).toEqual([
      {
        id: 'install-1',
        flowId: 'canonical-flow',
        installerId: 'user-1',
        scopeKey: 'kind:data',
        scopeType: 'kind',
        status: 'installed',
        pinnedVersion: 3,
        autoUpdate: false,
        installedHash: contentHash,
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        userId: 'user-1',
        installedAt: NOW.toISOString(),
      },
    ])
    expect(mocks.updates).toHaveLength(1)
    expect(mocks.updates[0].set.installCount).toMatchObject({
      op: 'sql',
      values: [mocks.schema.workflows.installCount],
    })

    mocks.inserts = []
    mocks.updates = []
    mocks.dbQueue.push(
      [flowRow({ id: 'own-flow', ownerId: 'user-1', installCount: null, version: null })],
      [],
    )
    const owned = await mod.FlowInstallService.install('user-1', 'own-flow', { type: 'user' })
    expect(owned).toMatchObject({ created: true, installCount: 1, scopeKey: 'user' })
    expect(mocks.inserts[0]).toMatchObject({
      flowId: 'own-flow',
      autoUpdate: true,
      pinnedVersion: 1,
      installedHash: mod.hashFlowContent(
        flowRow({ id: 'own-flow', ownerId: 'user-1', installCount: null, version: null }),
      ),
    })
  })
})

describe('FlowInstallService.listForInstaller', () => {
  it('maps installed rows to views', async () => {
    mocks.dbQueue.push([
      installRow(),
      installRow({
        id: 'install-row-2',
        scopeType: 'object',
        scopeKey: 'object:goal:g-1',
        autoUpdate: false,
        pinnedVersion: 1,
        installedHash: null,
        createdAt: '2026-01-03T00:00:00.000Z',
        updatedAt: '2026-01-04T00:00:00.000Z',
      }),
    ])
    const list = await mod.FlowInstallService.listForInstaller('user-1')
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ autoUpdate: true, status: 'active', pinnedVersion: 2 })
    expect(list[1]).toEqual({
      id: 'install-row-2',
      flowId: 'flow-1',
      installerId: 'user-1',
      scopeKey: 'object:goal:g-1',
      scopeType: 'object',
      status: 'active',
      autoUpdate: false,
      pinnedVersion: 1,
      installedHash: null,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-04T00:00:00.000Z',
    })
  })
})

describe('FlowInstallService.revoke', () => {
  it('revokes installs and returns the associated flow id', async () => {
    mocks.dbQueue.push([{ flowId: 'flow-1' }])
    await expect(mod.FlowInstallService.revoke('install-1', 'user-1')).resolves.toEqual({
      success: true,
      flowId: 'flow-1',
    })
    expect(mocks.updates).toEqual([
      {
        set: { status: 'revoked', updatedAt: NOW.toISOString() },
        where: expect.objectContaining({ op: 'and' }),
      },
    ])

    mocks.dbQueue.push([])
    await expect(mod.FlowInstallService.revoke('missing', 'user-1')).resolves.toEqual({
      success: true,
      flowId: null,
    })
  })
})
