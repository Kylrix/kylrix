import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  schema: {
    realtimeEvents: { createdAt: { col: 'createdAt' } },
    workspaceMembers: { userId: { col: 'userId' }, workspaceId: { col: 'workspaceId' } },
    workspaces: {
      id: { col: 'id' },
      creatorId: { col: 'creatorId' },
      ownerId: { col: 'ownerId' },
    },
  },
  configuredRealtimeHost: vi.fn(() => 'realtime.example'),
  dbQueue: [] as unknown[][],
  select: vi.fn(),
  insert: vi.fn(),
  delete: vi.fn(),
  inserts: [] as Array<{ table: unknown; values: unknown }>,
  deletes: [] as Array<{ table: unknown; where: unknown }>,
  selectError: null as Error | null,
  insertError: null as unknown,
  deleteError: null as unknown,
  ensureRealtimeEventsSchema: vi.fn(),
  realtimeRoomFor: vi.fn((userId: string) => `room:${userId}`),
  signRealtimeEvent: vi.fn((userId: string, fields: Record<string, unknown>) => ({
    userId,
    fields,
  })),
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  lt: vi.fn((left: unknown, right: unknown) => ({ op: 'lt', left, right })),
}))
vi.mock('../lib/deployment-mode', () => ({
  configuredRealtimeHost: mocks.configuredRealtimeHost,
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/migrate-realtime', () => ({
  ensureRealtimeEventsSchema: mocks.ensureRealtimeEventsSchema,
}))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    delete: mocks.delete,
  },
}))
vi.mock('./realtime-secret', () => ({
  realtimeRoomFor: mocks.realtimeRoomFor,
  signRealtimeEvent: mocks.signRealtimeEvent,
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

const fetchMock = vi.fn()
let realtime: typeof import('./realtime')

function jsonBody(callIndex: number) {
  const [, init] = fetchMock.mock.calls[callIndex]
  return JSON.parse(String(init.body))
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', fetchMock)
  mocks.dbQueue = []
  mocks.inserts = []
  mocks.deletes = []
  mocks.selectError = null
  mocks.insertError = null
  mocks.deleteError = null
  mocks.configuredRealtimeHost.mockReturnValue('realtime.example')
  mocks.ensureRealtimeEventsSchema.mockResolvedValue(undefined)
  mocks.select.mockImplementation(() => {
    const rows = mocks.dbQueue.shift() ?? []
    return {
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => {
            if (mocks.selectError) throw mocks.selectError
            return rows
          }),
        })),
      })),
    }
  })
  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn(async (values: unknown) => {
      mocks.inserts.push({ table, values })
      if (mocks.insertError !== null) throw mocks.insertError
    }),
  }))
  mocks.delete.mockImplementation((table: unknown) => ({
    where: vi.fn(async (where: unknown) => {
      mocks.deletes.push({ table, where })
      if (mocks.deleteError !== null) throw mocks.deleteError
    }),
  }))
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.resetModules()
  realtime = await import('./realtime')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('broadcastRealtimeEvent', () => {
  it('persists an event, prunes best-effort, and broadcasts to the acting user', async () => {
    mocks.deleteError = new Error('prune failed')
    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
      payload: { title: 'Hello' },
      tableId: 'ideas',
    })

    expect(mocks.ensureRealtimeEventsSchema).toHaveBeenCalledTimes(1)
    expect(mocks.inserts).toHaveLength(1)
    expect(mocks.inserts[0].table).toBe(mocks.schema.realtimeEvents)
    expect(mocks.inserts[0].values).toEqual([
      {
        userId: 'user-1',
        kind: 'ideas',
        rowId: 'row-1',
        action: 'update',
        workspaceId: null,
        tableId: 'ideas',
        payload: JSON.stringify({
          title: 'Hello',
          $id: 'row-1',
          id: 'row-1',
          kind: 'ideas',
        }),
        createdAt: NOW.getTime(),
      },
    ])
    expect(mocks.deletes).toHaveLength(1)
    expect(mocks.deletes[0].where).toMatchObject({ op: 'lt' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://realtime.example/room/room%3Auser-1',
    )
    const init = fetchMock.mock.calls[0][1]
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: expect.any(AbortSignal),
    })
    const body = jsonBody(0)
    expect(body).toEqual({
      type: 'mutation',
      action: 'update',
      channel: 'ideas',
      kind: 'ideas',
      id: 'row-1',
      rowId: 'row-1',
      userId: 'user-1',
      projectId: null,
      workspaceId: null,
      events: ['ideas.update', 'ideas:row-1:update'],
      channels: ['ideas', 'ideas:row-1'],
      timestamp: NOW.getTime(),
      payload: {
        title: 'Hello',
        $id: 'row-1',
        id: 'row-1',
        kind: 'ideas',
      },
      data: {
        title: 'Hello',
        $id: 'row-1',
        id: 'row-1',
        kind: 'ideas',
      },
      sigVersion: 1,
      sig: {
        userId: 'user-1',
        fields: {
          kind: 'ideas',
          action: 'update',
          id: 'row-1',
          timestamp: NOW.getTime(),
          userId: 'user-1',
          workspaceId: null,
          payload: {
            title: 'Hello',
            $id: 'row-1',
            id: 'row-1',
            kind: 'ideas',
          },
        },
      },
    })

    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-2',
      action: 'delete',
      tableId: 'ideas',
    })
    expect(mocks.deletes).toHaveLength(1)
    expect(jsonBody(1).type).toBe('delete')
  })

  it('routes workspace events to members, owners, explicit recipients, and uses http for localhost', async () => {
    mocks.configuredRealtimeHost.mockReturnValue('localhost:8787')
    mocks.dbQueue.push(
      [{ userId: 'member-1' }, { userId: 'member-2' }],
      [{ creatorId: 'creator-1', ownerId: 'owner-1' }],
    )
    await realtime.broadcastRealtimeEvent({
      userId: 'actor',
      recipientIds: ['member-1', '', 'extra'],
      workspaceId: 'ws-1',
      kind: 'goals',
      rowId: 'goal-1',
      action: 'create',
      payload: { title: 'Goal' },
      tableId: 'goals',
    })

    expect(mocks.inserts[0].values).toEqual([
      {
        userId: 'member-1',
        kind: 'goals',
        rowId: 'goal-1',
        action: 'create',
        workspaceId: null,
        tableId: 'goals',
        payload: JSON.stringify({
          title: 'Goal',
          $id: 'goal-1',
          id: 'goal-1',
          kind: 'goals',
          workspaceId: 'ws-1',
          projectId: 'ws-1',
        }),
        createdAt: NOW.getTime(),
      },
      {
        userId: 'extra',
        kind: 'goals',
        rowId: 'goal-1',
        action: 'create',
        workspaceId: null,
        tableId: 'goals',
        payload: JSON.stringify({
          title: 'Goal',
          $id: 'goal-1',
          id: 'goal-1',
          kind: 'goals',
          workspaceId: 'ws-1',
          projectId: 'ws-1',
        }),
        createdAt: NOW.getTime(),
      },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(6)
    const rooms = fetchMock.mock.calls.map(([url]) => {
      const parsed = new URL(String(url))
      return { protocol: parsed.protocol, room: decodeURIComponent(parsed.pathname.split('/').pop()!) }
    })
    expect(rooms.every((entry) => entry.protocol === 'http:')).toBe(true)
    expect(rooms.map((entry) => entry.room).sort()).toEqual([
      'room:actor',
      'room:creator-1',
      'room:extra',
      'room:member-1',
      'room:member-2',
      'room:owner-1',
    ])
    expect(jsonBody(0)).toMatchObject({
      projectId: 'ws-1',
      workspaceId: 'ws-1',
      events: ['goals.create', 'goals:goal-1:create'],
      channels: ['goals', 'goals:goal-1'],
    })
    expect(mocks.signRealtimeEvent).toHaveBeenCalledTimes(6)
  })

  it('falls back to the acting room when workspace recipient lookup fails', async () => {
    mocks.selectError = new Error('db down')
    await realtime.broadcastRealtimeEvent({
      userId: 'actor',
      workspaceId: 'ws-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain('/room/room%3Aactor')
  })

  it('persists direct rows for explicit recipients without workspace routing', async () => {
    await realtime.broadcastRealtimeEvent({
      recipientIds: ['user-a', 'user-b', 'user-a', ''],
      kind: 'ideas',
      rowId: 'row-1',
      action: 'delete',
      payload: { id: 'client-id' },
    })
    expect(mocks.inserts[0].values).toEqual([
      {
        userId: 'user-a',
        kind: 'ideas',
        rowId: 'row-1',
        action: 'delete',
        workspaceId: null,
        tableId: 'ideas',
        payload: JSON.stringify({
          id: 'row-1',
          $id: 'row-1',
          kind: 'ideas',
        }),
        createdAt: NOW.getTime(),
      },
      {
        userId: 'user-b',
        kind: 'ideas',
        rowId: 'row-1',
        action: 'delete',
        workspaceId: null,
        tableId: 'ideas',
        payload: JSON.stringify({
          id: 'row-1',
          $id: 'row-1',
          kind: 'ideas',
        }),
        createdAt: NOW.getTime(),
      },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const body = jsonBody(0)
    expect(body.userId).toBeNull()
    expect(body.sig.userId).toBe('user-a')
  })

  it('broadcasts to the global room without signing when there are no recipients', async () => {
    await realtime.broadcastRealtimeEvent({
      kind: 'ideas',
      rowId: 'row-1',
      action: 'delete',
      tableId: 'ideas',
    })
    expect(mocks.inserts).toHaveLength(0)
    expect(mocks.ensureRealtimeEventsSchema).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://realtime.example/room/global')
    const body = jsonBody(0)
    expect(body.type).toBe('delete')
    expect(body.action).toBe('delete')
    expect(body.sig).toBeUndefined()
    expect(body.sigVersion).toBeUndefined()
  })

  it('redacts sensitive durable payloads and skips network when realtime is disabled', async () => {
    mocks.configuredRealtimeHost.mockReturnValue('')
    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'VAULT_ITEM',
      rowId: 'item-1',
      workspaceId: 'ws-1',
      action: 'update',
      payload: { title: 'Secret title', password: 'hidden', isTrashed: false },
    })
    expect(mocks.inserts[0].values).toEqual([
      expect.objectContaining({
        payload: JSON.stringify({
          id: 'item-1',
          $id: 'item-1',
          kind: 'VAULT_ITEM',
          workspaceId: 'ws-1',
          projectId: 'ws-1',
          isTrashed: false,
        }),
      }),
    ])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('skips fetch when fetch is unavailable', async () => {
    vi.stubGlobal('fetch', undefined)
    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
    })
    expect(mocks.inserts).toHaveLength(1)
  })

  it('resolves dead legacy realtime hosts to the default host', async () => {
    mocks.configuredRealtimeHost.mockReturnValue('kylrix-party.kylrix.workers.dev')
    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
    })
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://realtime.kylrix.space/room/room%3Auser-1',
    )
  })

  it('enters a cooldown after failed broadcasts and retries later', async () => {
    fetchMock.mockResolvedValue({ ok: false })
    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-2',
      action: 'update',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(30_001)
    fetchMock.mockResolvedValue({ ok: true })
    await realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-3',
      action: 'update',
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('aborts broadcasts that exceed the request timeout', async () => {
    let resolveFetch: (value: { ok: boolean }) => void = () => undefined
    let signal: AbortSignal | undefined
    fetchMock.mockImplementationOnce((_url: unknown, init: { signal?: AbortSignal }) => {
      signal = init.signal
      return new Promise<{ ok: boolean }>((resolve) => {
        resolveFetch = resolve
      })
    })
    const pending = realtime.broadcastRealtimeEvent({
      userId: 'user-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(signal).toBeDefined()
    await vi.advanceTimersByTimeAsync(1_500)
    expect(signal?.aborted).toBe(true)
    resolveFetch({ ok: true })
    await pending
  })

  it('routes independently to workspace creator and owner ids', async () => {
    const rooms = () =>
      fetchMock.mock.calls
        .map(([url]) =>
          decodeURIComponent(new URL(String(url)).pathname.split('/').pop()!),
        )
        .sort()

    mocks.dbQueue.push([], [{ ownerId: 'owner-only' }])
    await realtime.broadcastRealtimeEvent({
      userId: 'actor',
      workspaceId: 'ws-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
    })
    expect(rooms()).toEqual(['room:actor', 'room:owner-only'])

    fetchMock.mockClear()
    mocks.dbQueue.push([], [{ creatorId: 'creator-only' }])
    await realtime.broadcastRealtimeEvent({
      userId: 'actor',
      workspaceId: 'ws-1',
      kind: 'ideas',
      rowId: 'row-2',
      action: 'update',
    })
    expect(rooms()).toEqual(['room:actor', 'room:creator-only'])
  })

  it('persists workspace events without an acting user', async () => {
    mocks.dbQueue.push([], [])
    await realtime.broadcastRealtimeEvent({
      workspaceId: 'ws-1',
      kind: 'ideas',
      rowId: 'row-1',
      action: 'update',
      payload: { title: 'Scoped' },
    })
    expect(mocks.inserts[0].values).toEqual([
      expect.objectContaining({
        userId: null,
        workspaceId: 'ws-1',
      }),
    ])
    expect(fetchMock.mock.calls[0][0]).toBe('https://realtime.example/room/global')
  })

  it('logs persist errors and swallows serialization failures', async () => {
    mocks.insertError = 'insert exploded'
    await expect(
      realtime.broadcastRealtimeEvent({
        userId: 'user-1',
        kind: 'ideas',
        rowId: 'row-1',
        action: 'update',
      }),
    ).resolves.toBeUndefined()
    expect(console.warn).toHaveBeenCalledWith(
      '[realtime] Failed to persist event:',
      'insert exploded',
    )

    mocks.insertError = null
    const circular: Record<string, unknown> = {}
    circular.self = circular
    await expect(
      realtime.broadcastRealtimeEvent({
        userId: 'user-1',
        kind: 'ideas',
        rowId: 'row-2',
        action: 'update',
        payload: circular,
      }),
    ).resolves.toBeUndefined()
    expect(console.warn).toHaveBeenCalledWith(
      '[realtime] Failed to persist event:',
      expect.any(String),
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
