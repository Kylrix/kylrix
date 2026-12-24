import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(() => 'generated-ulid'),
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
const schema = vi.hoisted(() => ({
  flowBindings: {
    id: 'flowBindings.id',
    userId: 'flowBindings.userId',
    flowId: 'flowBindings.flowId',
    scopeType: 'flowBindings.scopeType',
    scopeKey: 'flowBindings.scopeKey',
    enabled: 'flowBindings.enabled',
    surfaces: 'flowBindings.surfaces',
    config: 'flowBindings.config',
    createdAt: 'flowBindings.createdAt',
    updatedAt: 'flowBindings.updatedAt',
  },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
    delete: mocks.delete,
  },
  schema,
}))

import {
  FlowBindingService,
  objectScopeKey,
  resolveFlowBinding,
  workspaceScopeKey,
} from './flow-bindings'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReset()
  mocks.insert.mockReset()
  mocks.update.mockReset()
  mocks.delete.mockReset()
})

describe('flow binding scope keys and resolution', () => {
  it('builds normalized scope keys', () => {
    expect(objectScopeKey(' Note ', ' 123 ')).toBe('object:note:123')
    expect(objectScopeKey('', '')).toBe('object::')
    expect(workspaceScopeKey(' ws-1 ')).toBe('workspace:ws-1')
    expect(workspaceScopeKey('')).toBe('workspace:')
  })

  it('returns defaults with no matching bindings', () => {
    expect(
      resolveFlowBinding(
        [
          {
            flowId: 'other',
            scopeType: 'user',
            scopeKey: 'user',
            enabled: false,
            surfaces: ['mcp'],
            config: { x: 1 },
          },
        ],
        'flow-1',
        { workspaceId: 'ws-1', entityKind: 'note', entityId: 'n1' },
      ),
    ).toEqual({ enabled: true, surfaces: null, config: {}, matchedScope: null })
  })

  it('resolves object > workspace > user precedence with config merging', () => {
    const bindings = [
      {
        flowId: 'flow-1',
        scopeType: 'user',
        scopeKey: 'user',
        enabled: true,
        surfaces: ['web'],
        config: { a: 1, b: 1 },
      },
      {
        flowId: 'flow-1',
        scopeType: 'workspace',
        scopeKey: 'workspace:ws-1',
        enabled: true,
        surfaces: null,
        config: { b: 2 },
      },
      {
        flowId: 'flow-1',
        scopeType: 'object',
        scopeKey: 'object:note:n1',
        enabled: false,
        surfaces: ['api'],
        config: { c: 3 },
      },
      {
        flowId: 'flow-1',
        scopeType: 'workspace',
        scopeKey: 'workspace:ws-other',
        enabled: false,
        surfaces: null,
        config: { wrong: true },
      },
    ]
    const result = resolveFlowBinding(bindings as any, 'flow-1', {
      workspaceId: ' ws-1 ',
      entityKind: 'Note',
      entityId: ' n1 ',
    })
    expect(result).toEqual({
      enabled: false,
      surfaces: ['web'],
      config: { a: 1, b: 2, c: 3 },
      matchedScope: 'object:note:n1',
    })
  })

  it('uses more specific surfaces when lower scopes omit them', () => {
    const result = resolveFlowBinding(
      [
        {
          flowId: 'flow-1',
          scopeType: 'user',
          scopeKey: 'user',
          enabled: true,
          surfaces: null,
          config: null,
        },
        {
          flowId: 'flow-1',
          scopeType: 'workspace',
          scopeKey: 'workspace:ws-1',
          enabled: false,
          surfaces: ['mcp'],
          config: { flag: true },
        },
      ],
      'flow-1',
      { workspaceId: 'ws-1' },
    )
    expect(result).toEqual({
      enabled: false,
      surfaces: ['mcp'],
      config: { flag: true },
      matchedScope: 'workspace:ws-1',
    })

    const objectOnly = resolveFlowBinding(
      [
        {
          flowId: 'flow-1',
          scopeType: 'object',
          scopeKey: 'object:goal:g1',
          enabled: false,
          surfaces: ['api'],
          config: null,
        },
      ],
      'flow-1',
      { entityKind: 'goal', entityId: 'g1' },
    )
    expect(objectOnly).toEqual({
      enabled: false,
      surfaces: ['api'],
      config: {},
      matchedScope: 'object:goal:g1',
    })
  })

  it('ignores incomplete targets', () => {
    expect(
      resolveFlowBinding(
        [
          {
            flowId: 'flow-1',
            scopeType: 'workspace',
            scopeKey: 'workspace:ws-1',
            enabled: false,
            surfaces: null,
            config: null,
          },
          {
            flowId: 'flow-1',
            scopeType: 'object',
            scopeKey: 'object:note:n1',
            enabled: false,
            surfaces: null,
            config: null,
          },
        ],
        'flow-1',
        { workspaceId: '', entityKind: 'note', entityId: '' },
      ),
    ).toEqual({ enabled: true, surfaces: null, config: {}, matchedScope: null })
  })
})

describe('FlowBindingService', () => {
  it('lists and maps rows with tolerant JSON parsing', async () => {
    mocks.select.mockReturnValue({
      from: () => ({
        where: async () => [
          {
            id: 'b1',
            userId: 'u1',
            flowId: 'f1',
            scopeType: 'object',
            scopeKey: 'object:note:n1',
            enabled: 1,
            surfaces: '["web","mcp","bad",1]',
            config: '{"a":1}',
          },
          {
            id: 'b2',
            userId: 'u1',
            flowId: 'f1',
            scopeType: 'user',
            scopeKey: 'user',
            enabled: 0,
            surfaces: '[]',
            config: '[1,2]',
          },
          {
            id: 'b3',
            userId: 'u1',
            flowId: 'f1',
            scopeType: 'workspace',
            scopeKey: 'workspace:ws',
            enabled: null,
            surfaces: 'not-json',
            config: 'not-json',
          },
          {
            id: 'b4',
            userId: 'u1',
            flowId: 'f1',
            scopeType: 'user',
            scopeKey: 'user',
            enabled: true,
            surfaces: '{"web":true}',
            config: null,
          },
        ],
      }),
    })
    await expect(FlowBindingService.listForUser('u1')).resolves.toEqual([
      {
        id: 'b1',
        userId: 'u1',
        flowId: 'f1',
        scopeType: 'object',
        scopeKey: 'object:note:n1',
        enabled: true,
        surfaces: ['web', 'mcp'],
        config: { a: 1 },
      },
      {
        id: 'b2',
        userId: 'u1',
        flowId: 'f1',
        scopeType: 'user',
        scopeKey: 'user',
        enabled: false,
        surfaces: null,
        config: null,
      },
      {
        id: 'b3',
        userId: 'u1',
        flowId: 'f1',
        scopeType: 'workspace',
        scopeKey: 'workspace:ws',
        enabled: false,
        surfaces: null,
        config: null,
      },
      {
        id: 'b4',
        userId: 'u1',
        flowId: 'f1',
        scopeType: 'user',
        scopeKey: 'user',
        enabled: true,
        surfaces: null,
        config: null,
      },
    ])
  })

  it('inserts new bindings with defaults', async () => {
    mocks.select.mockReturnValue({
      from: () => ({
        where: () => ({ limit: async () => [] }),
      }),
    })
    const values = vi.fn(async () => undefined)
    mocks.insert.mockReturnValue({ values })

    await expect(
      FlowBindingService.upsert({
        userId: 'u1',
        flowId: 'f1',
        scopeType: 'user',
        scopeKey: 'user',
      }),
    ).resolves.toEqual({
      id: 'generated-ulid',
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: true,
      surfaces: null,
      config: null,
    })
    expect(values).toHaveBeenCalledWith({
      id: 'generated-ulid',
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: true,
      surfaces: null,
      config: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    })

    await FlowBindingService.upsert({
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'workspace',
      scopeKey: 'workspace:ws',
      enabled: false,
      surfaces: ['web'],
      config: { a: 1 },
    })
    expect(values).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: false,
        surfaces: '["web"]',
        config: '{"a":1}',
      }),
    )

    await FlowBindingService.upsert({
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'workspace',
      scopeKey: 'workspace:ws',
      surfaces: null,
      config: {},
    })
    expect(values).toHaveBeenLastCalledWith(
      expect.objectContaining({ surfaces: null, config: '{}' }),
    )
  })

  it('updates existing bindings and preserves omitted fields', async () => {
    const existing = {
      id: 'b1',
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: false,
      surfaces: '["web"]',
      config: '{"a":1}',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    mocks.select.mockReturnValue({
      from: () => ({
        where: () => ({ limit: async () => [existing] }),
      }),
    })
    const where = vi.fn(async () => undefined)
    const set = vi.fn(() => ({ where }))
    mocks.update.mockReturnValue({ set })

    await expect(
      FlowBindingService.upsert({
        userId: 'u1',
        flowId: 'f1',
        scopeType: 'user',
        scopeKey: 'user',
      }),
    ).resolves.toEqual({
      id: 'b1',
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: false,
      surfaces: ['web'],
      config: { a: 1 },
    })
    expect(set).toHaveBeenCalledWith({ updatedAt: expect.any(String) })
    expect(where).toHaveBeenCalledWith({ op: 'eq', left: 'flowBindings.id', right: 'b1' })

    await FlowBindingService.upsert({
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'user',
      scopeKey: 'user',
      enabled: true,
      surfaces: ['mcp'],
      config: null,
    })
    expect(set).toHaveBeenLastCalledWith({
      updatedAt: expect.any(String),
      enabled: true,
      surfaces: '["mcp"]',
      config: null,
    })

    await FlowBindingService.upsert({
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'user',
      scopeKey: 'user',
      surfaces: null,
      config: { b: 2 },
    })
    expect(set).toHaveBeenLastCalledWith({
      updatedAt: expect.any(String),
      surfaces: null,
      config: '{"b":2}',
    })
  })

  it('removes bindings by composite scope', async () => {
    const where = vi.fn(async () => undefined)
    mocks.delete.mockReturnValue({ where })
    await FlowBindingService.remove({
      userId: 'u1',
      flowId: 'f1',
      scopeType: 'object',
      scopeKey: 'object:note:n1',
    })
    expect(where).toHaveBeenCalledWith(
      expect.objectContaining({
        op: 'and',
        parts: expect.arrayContaining([
          { op: 'eq', left: 'flowBindings.userId', right: 'u1' },
          { op: 'eq', left: 'flowBindings.flowId', right: 'f1' },
          { op: 'eq', left: 'flowBindings.scopeType', right: 'object' },
          { op: 'eq', left: 'flowBindings.scopeKey', right: 'object:note:n1' },
        ]),
      }),
    )
    expect(FlowBindingService.resolve).toBe(resolveFlowBinding)
  })
})
