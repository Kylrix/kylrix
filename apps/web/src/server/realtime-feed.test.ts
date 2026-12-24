import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createServerFn: vi.fn(),
  getRequestHeaders: vi.fn(() => ({})),
  getSession: vi.fn(),
  isUserLocked: vi.fn(),
  ensureRealtimeEventsSchema: vi.fn(),
  realtimeRoomFor: vi.fn((userId: string) => `room:${userId}`),
  realtimeSigningKey: vi.fn((userId: string) => `key:${userId}`),
  dbQueue: [] as unknown[][],
  whereConditions: [] as unknown[],
  select: vi.fn(),
  schema: {
    realtimeEvents: {
      seq: { col: 'seq' },
      userId: { col: 'userId' },
      workspaceId: { col: 'workspaceId' },
    },
    workspaceMembers: { workspaceId: { col: 'workspaceId' }, userId: { col: 'userId' } },
    workspaces: {
      id: { col: 'id' },
      creatorId: { col: 'creatorId' },
      ownerId: { col: 'ownerId' },
    },
  },
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (ctx: { data: unknown }) => unknown) => (options?: { data?: unknown }) =>
        handler({
          data: validate(options && 'data' in options ? options.data : undefined),
        }),
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  asc: vi.fn((left: unknown) => ({ op: 'asc', left })),
  desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  gt: vi.fn((left: unknown, right: unknown) => ({ op: 'gt', left, right })),
  inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
  lte: vi.fn((left: unknown, right: unknown) => ({ op: 'lte', left, right })),
  or: vi.fn((...parts: unknown[]) => ({ op: 'or', parts })),
}))
vi.mock('./auth', () => ({
  rawAuth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./account-lock-store', () => ({
  isUserLocked: mocks.isUserLocked,
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
}))
vi.mock('./db/migrate-realtime', () => ({
  ensureRealtimeEventsSchema: mocks.ensureRealtimeEventsSchema,
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./realtime-secret', () => ({
  realtimeRoomFor: mocks.realtimeRoomFor,
  realtimeSigningKey: mocks.realtimeSigningKey,
}))

import { getRealtimeAuth, pollRealtimeEvents } from './realtime-feed'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.dbQueue = []
  mocks.whereConditions = []
  mocks.getSession.mockResolvedValue(null)
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.ensureRealtimeEventsSchema.mockResolvedValue(undefined)
  mocks.select.mockImplementation(() => {
    const rows = mocks.dbQueue.shift() ?? []
    const chain: Record<string, unknown> = {}
    chain.from = vi.fn(() => chain)
    chain.where = vi.fn((condition: unknown) => {
      mocks.whereConditions.push(condition)
      return chain
    })
    chain.orderBy = vi.fn(() => chain)
    chain.limit = vi.fn(async () => rows)
    return chain
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getRealtimeAuth', () => {
  it('returns null without a session or for locked users', async () => {
    await expect(getRealtimeAuth()).resolves.toBeNull()
    expect(mocks.isUserLocked).not.toHaveBeenCalled()

    mocks.getSession.mockResolvedValueOnce({ user: { id: 'user-1' } })
    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(getRealtimeAuth()).resolves.toBeNull()
    expect(mocks.isUserLocked).toHaveBeenCalledWith('user-1')
  })

  it('returns room and signing key for active sessions', async () => {
    mocks.getSession.mockResolvedValueOnce({ user: { id: 'user-1' } })
    await expect(getRealtimeAuth()).resolves.toEqual({
      room: 'room:user-1',
      signingKey: 'key:user-1',
    })
  })
})

describe('pollRealtimeEvents', () => {
  it('returns empty results without a session or for locked users', async () => {
    await expect(pollRealtimeEvents({ data: {} })).resolves.toEqual({ cursor: null, events: [] })
    expect(mocks.ensureRealtimeEventsSchema).not.toHaveBeenCalled()

    mocks.getSession.mockResolvedValueOnce({ user: { id: 'user-1' } })
    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(pollRealtimeEvents({ data: {} })).resolves.toEqual({ cursor: null, events: [] })
  })

  it('establishes a cursor on first poll and ignores stale cursors', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.dbQueue.push([{ seq: 10 }])
    await expect(pollRealtimeEvents({ data: {} })).resolves.toEqual({ cursor: 10, events: [] })
    expect(mocks.whereConditions).toEqual([])

    mocks.dbQueue.push([{ seq: 5 }])
    await expect(pollRealtimeEvents({ data: { cursor: 5.9 } })).resolves.toEqual({
      cursor: 5,
      events: [],
    })

    mocks.dbQueue.push([{ seq: 7 }])
    await expect(pollRealtimeEvents({ data: { cursor: '3' as any } })).resolves.toEqual({
      cursor: 7,
      events: [],
    })

    mocks.dbQueue.push([])
    await expect(pollRealtimeEvents({ data: {} })).resolves.toEqual({
      cursor: 0,
      events: [],
    })
  })

  it('maps events, parses payloads, and falls back for missing fields', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.dbQueue.push(
      [{ seq: 20 }],
      [{ workspaceId: 'ws-member' }, { workspaceId: null }],
      [{ id: 'ws-owned' }, { id: null }],
      [
        {
          seq: 5,
          userId: 'user-1',
          workspaceId: null,
          payload: '{"workspaceId":"ws-payload"}',
          action: 'delete',
          kind: 'ideas',
          rowId: 'r1',
          tableId: 'ideas',
          createdAt: 111,
        },
        {
          seq: 6,
          userId: 'user-1',
          workspaceId: 'ws-member',
          payload: 'not-json',
          action: 'create',
          kind: 'goals',
          rowId: 'r2',
          tableId: null,
          createdAt: 222,
        },
        {
          seq: 7,
          userId: 'user-1',
          workspaceId: null,
          payload: '{"projectId":"proj-1"}',
          action: 'other',
          kind: 'notes',
          rowId: 'r3',
          tableId: 'notes',
          createdAt: 333,
        },
        {
          seq: 8,
          userId: 'user-1',
          workspaceId: null,
          payload: '[1,2]',
          action: null,
          kind: 'tasks',
          rowId: 'r4',
          tableId: null,
          createdAt: 444,
        },
      ],
    )
    const result = await pollRealtimeEvents({ data: { cursor: 4 } })
    expect(result).toEqual({
      cursor: 20,
      events: [
        {
          type: 'delete',
          action: 'delete',
          channel: 'ideas',
          kind: 'ideas',
          id: 'r1',
          rowId: 'r1',
          workspaceId: 'ws-payload',
          projectId: 'ws-payload',
          tableId: 'ideas',
          timestamp: 111,
          payload: { workspaceId: 'ws-payload' },
          data: { workspaceId: 'ws-payload' },
        },
        {
          type: 'mutation',
          action: 'create',
          channel: 'goals',
          kind: 'goals',
          id: 'r2',
          rowId: 'r2',
          workspaceId: 'ws-member',
          projectId: 'ws-member',
          tableId: 'goals',
          timestamp: 222,
          payload: null,
          data: null,
        },
        {
          type: 'mutation',
          action: 'update',
          channel: 'notes',
          kind: 'notes',
          id: 'r3',
          rowId: 'r3',
          workspaceId: 'proj-1',
          projectId: 'proj-1',
          tableId: 'notes',
          timestamp: 333,
          payload: { projectId: 'proj-1' },
          data: { projectId: 'proj-1' },
        },
        {
          type: 'mutation',
          action: 'update',
          channel: 'tasks',
          kind: 'tasks',
          id: 'r4',
          rowId: 'r4',
          workspaceId: null,
          projectId: null,
          tableId: 'tasks',
          timestamp: 444,
          payload: null,
          data: null,
        },
      ],
    })
    expect(mocks.whereConditions).toHaveLength(3)
  })

  it('falls back to the user scope when there are no workspace memberships', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.dbQueue.push(
      [{ seq: 3 }],
      [],
      [],
      [
        {
          seq: 2,
          userId: 'user-1',
          workspaceId: null,
          payload: null,
          action: 'update',
          kind: 'ideas',
          rowId: 'r1',
          tableId: 'ideas',
          createdAt: 10,
        },
      ],
    )
    const result = await pollRealtimeEvents({ data: { cursor: 1 } })
    expect(result.cursor).toBe(3)
    expect(result.events).toHaveLength(1)
    expect(mocks.whereConditions[2]).toMatchObject({ op: 'and' })
  })

  it('returns an intermediate cursor when a page is full', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    const base = {
      userId: 'user-1',
      workspaceId: null,
      payload: null,
      action: 'create',
      kind: 'ideas',
      rowId: 'r',
      tableId: 'ideas',
      createdAt: 1,
    }
    const rows = Array.from({ length: 250 }, (_, index) => ({ ...base, seq: index + 1 }))
    mocks.dbQueue.push([{ seq: 400 }], [], [], rows)
    const result = await pollRealtimeEvents({ data: { cursor: 1 } })
    expect(result.events).toHaveLength(250)
    expect(result.cursor).toBe(250)

    mocks.dbQueue.push([{ seq: 400 }], [], [], rows.map((row, index) => ({
      ...row,
      seq: index === 249 ? 400 : index + 1,
    })))
    const complete = await pollRealtimeEvents({ data: { cursor: 1 } })
    expect(complete.cursor).toBe(400)
  })
})
