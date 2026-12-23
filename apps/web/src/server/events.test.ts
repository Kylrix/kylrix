import { beforeEach, describe, expect, it, vi } from 'vitest'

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
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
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
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    asc: vi.fn((left: unknown) => ({ op: 'asc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      events: table('events'),
      workspaceObjects: table('workspaceObjects'),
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
    getSession: vi.fn(),
    canAccessPersonalWorkspaceEntity: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    myWorkspaceIds: vi.fn(),
    isReminderEnabled: vi.fn(),
    syncEventReminder: vi.fn(),
    setEventReminderEnabled: vi.fn(),
    emitFlowEvent: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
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
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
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
  asc: mocks.asc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  or: mocks.or,
}))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, insert: mocks.insert, update: mocks.update },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./workspaces', () => ({
  canAccessPersonalWorkspaceEntity: mocks.canAccessPersonalWorkspaceEntity,
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  myWorkspaceIds: mocks.myWorkspaceIds,
}))
vi.mock('./reminders', () => ({
  isReminderEnabled: mocks.isReminderEnabled,
  syncEventReminder: mocks.syncEventReminder,
  setEventReminderEnabled: mocks.setEventReminderEnabled,
}))
vi.mock('./flow-runtime', () => ({ emitFlowEvent: mocks.emitFlowEvent }))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))

import {
  createEvent,
  deleteEvent,
  getEvent,
  getPublicEvent,
  listEvents,
  setEventPublic,
  setEventReminderEnabled,
  updateEvent,
} from './events'

const eventRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'e1',
  creatorId: 'u1',
  title: 'Meeting',
  description: 'Desc',
  startTime: '2026-01-01T10:00:00.000Z',
  endTime: '2026-01-01T11:00:00.000Z',
  location: null,
  meetingUrl: null,
  isAllDay: false,
  isPublic: false,
  workspaceId: null,
  status: null,
  metadata: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  isTrash: false,
  isDeleted: false,
  deletedAt: null,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.ulid.mockReturnValue('new-id')
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
  mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
  mocks.myWorkspaceIds.mockResolvedValue([])
  mocks.isReminderEnabled.mockReturnValue(true)
  mocks.syncEventReminder.mockResolvedValue(undefined)
  mocks.setEventReminderEnabled.mockResolvedValue(undefined)
  mocks.emitFlowEvent.mockReturnValue(undefined)
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
})

describe('listEvents', () => {
  it('returns empty without auth', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listEvents()).toEqual([])
  })

  it('lists readable workspace and shared personal events', async () => {
    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['u1', 'u2'],
    })
    mocks.state.selectQueue = [
      [
        eventRow({ id: 'e1', workspaceId: 'ws1' }),
        eventRow({ id: 'e2', workspaceId: 'ws2' }),
        eventRow({ id: 'e3', creatorId: 'u2', description: null }),
        eventRow({ id: 'e4', creatorId: 'u1' }),
        eventRow({ id: 'e5', creatorId: 'u3' }),
      ],
    ]
    mocks.isReminderEnabled.mockReturnValueOnce(false)

    const events = await listEvents()
    expect(events).toEqual([
      expect.objectContaining({ id: 'e1', workspaceId: 'ws1', reminderEnabled: false }),
      expect.objectContaining({ id: 'e3', description: '', reminderEnabled: true }),
      expect.objectContaining({ id: 'e4' }),
    ])
  })

  it('lists personal events when there are no workspace grants', async () => {
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: [] })
    mocks.state.selectQueue = [[eventRow({ id: 'e1' })]]
    expect(await listEvents()).toHaveLength(1)
  })
})

describe('createEvent', () => {
  it('validates auth, title, start time, and workspace access', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(
      createEvent({ data: { title: 'A', startTime: '2026-01-01T10:00:00Z' } }),
    ).rejects.toThrow('Sign in to create an event')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    await expect(createEvent({ data: {} })).rejects.toThrow('Give the event a title')
    await expect(createEvent({ data: { title: 'A', startTime: 'nope' } })).rejects.toThrow(
      'Pick a valid start time',
    )

    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(
      createEvent({ data: { title: 'A', startTime: '2026-01-01T10:00:00Z', workspaceId: 'ws1' } }),
    ).rejects.toThrow('You do not have access to that workspace')
  })

  it('creates a personal event with validator defaults and without a workspace join', async () => {
    const result = await createEvent({
      data: {
        title: '  Meeting  ',
        startTime: '2026-01-01T10:00:00Z',
        meetingUrl: 'example.com/room',
        location: 'Office',
      },
    })
    expect(result).toMatchObject({
      id: 'new-id',
      title: 'Meeting',
      endTime: '2026-01-01T10:00:00Z',
      isAllDay: false,
      isPublic: false,
      reminderEnabled: true,
    })
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.inserts[0].values).toMatchObject({
      meetingUrl: 'https://example.com/room',
      isWorkspace: false,
      workspaceId: null,
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'event',
      'created',
      'new-id',
      expect.any(Object),
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'create', workspaceId: null }),
    )
  })

  it('creates a workspace event and adds the join row only when missing', async () => {
    mocks.state.selectQueue = [[], []]
    const created = await createEvent({
      data: {
        id: 'e1',
        title: 'Workspace event',
        startTime: '2026-01-01T10:00:00Z',
        workspaceId: 'ws1',
      },
    })
    expect(created).toMatchObject({ id: 'e1', workspaceId: 'ws1' })
    expect(mocks.state.inserts.map((entry) => entry.values.entityKind)).toEqual([
      undefined,
      'event',
    ])

    mocks.state.selectQueue = [[], [{ id: 'join1' }]]
    mocks.state.inserts.length = 0
    await createEvent({
      data: {
        id: 'e2',
        title: 'Existing join',
        startTime: '2026-01-01T10:00:00Z',
        workspaceId: 'ws1',
      },
    })
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.inserts[0].values.entityKind).toBeUndefined()
  })

  it('updates an existing event for its owner', async () => {
    mocks.state.selectQueue = [
      [
        {
          creatorId: 'u1',
          workspaceId: 'ws1',
          isPublic: true,
          createdAt: '2025-01-01T00:00:00Z',
          updatedAt: '2025-01-02T00:00:00Z',
          isTrash: false,
          isDeleted: false,
          deletedAt: null,
        },
      ],
      [{ id: 'join1' }],
    ]
    const result = await createEvent({
      data: {
        id: 'e1',
        title: 'Updated',
        startTime: '2026-01-01T10:00:00Z',
        workspaceId: 'ws1',
      },
    })
    expect(result).toMatchObject({
      id: 'e1',
      isPublic: true,
      createdAt: '2025-01-01T00:00:00Z',
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      title: 'Updated',
      isWorkspace: true,
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'event',
      'updated',
      'e1',
      expect.any(Object),
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update' }),
    )
  })

  it('rejects foreign, unreadable, trashed, or deleted existing events', async () => {
    mocks.state.selectQueue = [
      [
        {
          creatorId: 'u2',
          workspaceId: null,
          isPublic: false,
          createdAt: 'c',
          updatedAt: 'u',
          isTrash: false,
          isDeleted: false,
          deletedAt: null,
        },
      ],
    ]
    await expect(
      createEvent({
        data: { id: 'e1', title: 'A', startTime: '2026-01-01T10:00:00Z' },
      }),
    ).rejects.toThrow('Event not found')

    for (const flag of ['isTrash', 'isDeleted', 'deletedAt']) {
      mocks.state.selectQueue = [
        [
          {
            creatorId: 'u1',
            workspaceId: 'ws1',
            isPublic: false,
            createdAt: 'c',
            updatedAt: 'u',
            isTrash: flag === 'isTrash',
            isDeleted: flag === 'isDeleted',
            deletedAt: flag === 'deletedAt' ? '2026-01-01' : null,
          },
        ],
      ]
      const result = await createEvent({
        data: {
          id: 'e1',
          title: 'A',
          startTime: '2026-01-01T10:00:00Z',
          workspaceId: 'ws1',
        },
      })
      expect(result).toMatchObject({ conflict: 'trashed', currentUpdatedAt: 'u' })
    }

    mocks.canWriteToWorkspace.mockResolvedValue(false)
    mocks.state.selectQueue = [
      [
        {
          creatorId: 'u1',
          workspaceId: 'ws1',
          isPublic: false,
          createdAt: 'c',
          updatedAt: 'u',
          isTrash: false,
          isDeleted: false,
          deletedAt: null,
        },
      ],
    ]
    await expect(
      createEvent({
        data: {
          id: 'e1',
          title: 'A',
          startTime: '2026-01-01T10:00:00Z',
        },
      }),
    ).rejects.toThrow('You do not have access to this event')
  })

  it('sanitizes meeting URLs and falls back end time to start time', async () => {
    const cases: Array<[unknown, string | null]> = [
      ['', null],
      ['ftp://example.com', null],
      ['//example.com', null],
      ['http://[', null],
      ['https://example.com/room', 'https://example.com/room'],
    ]
    for (const [meetingUrl, expected] of cases) {
      mocks.state.inserts.length = 0
      const result = await createEvent({
        data: { title: 'A', startTime: '2026-01-01T10:00:00Z', meetingUrl: meetingUrl as string },
      })
      expect(result).toMatchObject({ meetingUrl: expected })
    }
  })
})

describe('deleteEvent', () => {
  it('validates auth, existence, access, trash, and stale guards', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(deleteEvent({ data: { id: 'e1' } })).rejects.toThrow(
      'Sign in to delete an event',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(deleteEvent({ data: { id: 'e1' } })).rejects.toThrow('Event not found')

    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws1' })], []]
    await expect(deleteEvent({ data: { id: 'e1' } })).rejects.toThrow(
      'You do not have access to this event',
    )

    mocks.state.selectQueue = [[eventRow()], [eventRow()]]
    const trashed = await deleteEvent({ data: { id: 'e1' } })
    void trashed
    mocks.state.selectQueue = [
      [eventRow({ isTrash: true, updatedAt: 't1' })],
      [eventRow({ updatedAt: 't1' })],
    ]
    expect(await deleteEvent({ data: { id: 'e1' } })).toEqual({ id: 'e1', updatedAt: 't1' })

    mocks.state.selectQueue = [[eventRow({ updatedAt: 't1' })], [eventRow({ updatedAt: 't1' })]]
    expect(
      await deleteEvent({ data: { id: 'e1', expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'e1', conflict: 'stale', currentUpdatedAt: 't1' })
  })

  it('soft-deletes and broadcasts a deletable event', async () => {
    mocks.state.selectQueue = [
      [eventRow({ workspaceId: 'ws1', updatedAt: 't1' })],
      [eventRow({ workspaceId: 'ws1', updatedAt: 't1' })],
    ]
    const result = await deleteEvent({ data: { id: 'e1', expectedUpdatedAt: 't1' } })
    expect(result).toEqual({ id: 'e1', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      isTrash: true,
      isDeleted: true,
    })
    expect(mocks.syncEventReminder).toHaveBeenCalledWith('u1', 'e1')
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'event',
      'deleted',
      'e1',
      { id: 'e1', isDeleted: true, isTrash: true },
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete', workspaceId: 'ws1' }),
    )
  })
})

describe('getEvent', () => {
  it('returns null without auth or when inaccessible', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await getEvent({ data: { id: 'e1' } })).toBeNull()

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    expect(await getEvent({ data: { id: 'e1' } })).toBeNull()

    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws2' })]]
    expect(await getEvent({ data: { id: 'e1' } })).toBeNull()

    mocks.myWorkspaceIds.mockResolvedValue([])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1', 'u2'] })
    mocks.state.selectQueue = [[eventRow({ creatorId: 'u3' })]]
    expect(await getEvent({ data: { id: 'e1' } })).toBeNull()
  })

  it('returns a readable event with description fallback', async () => {
    mocks.state.selectQueue = [[eventRow({ description: null })]]
    expect(await getEvent({ data: { id: 'e1' } })).toMatchObject({
      id: 'e1',
      description: '',
      reminderEnabled: true,
    })

    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws1' })]]
    expect(await getEvent({ data: { id: 'e1' } })).toMatchObject({ workspaceId: 'ws1' })
  })
})

describe('updateEvent', () => {
  it('validates auth, existence, access, trash, and stale guards', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(updateEvent({ data: { id: 'e1' } })).rejects.toThrow(
      'Sign in to update an event',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(updateEvent({ data: { id: 'e1' } })).rejects.toThrow('Event not found')

    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws1' })], []]
    await expect(updateEvent({ data: { id: 'e1' } })).rejects.toThrow(
      'You do not have access to this event',
    )

    mocks.state.selectQueue = [
      [eventRow({ isDeleted: true, updatedAt: 't1' })],
      [eventRow({ updatedAt: 't1' })],
    ]
    expect(await updateEvent({ data: { id: 'e1' } })).toEqual({
      id: 'e1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[eventRow({ updatedAt: 't1' })], [eventRow({ updatedAt: 't1' })]]
    expect(await updateEvent({ data: { id: 'e1', expectedUpdatedAt: 'old' } })).toEqual({
      id: 'e1',
      conflict: 'stale',
      currentUpdatedAt: 't1',
    })
  })

  it('rejects invalid updated start times', async () => {
    mocks.state.selectQueue = [[eventRow()], [eventRow()]]
    await expect(
      updateEvent({ data: { id: 'e1', startTime: 'not-a-date' } }),
    ).rejects.toThrow('Pick a valid start time')
  })

  it('patches provided fields and clears optional ones', async () => {
    mocks.state.selectQueue = [
      [eventRow({ workspaceId: 'ws1', updatedAt: 't1' })],
      [eventRow({ workspaceId: 'ws1', updatedAt: 't1' })],
    ]
    const result = await updateEvent({
      data: {
        id: 'e1',
        title: 'New title',
        description: 'New desc',
        startTime: '2026-02-01T10:00:00Z',
        endTime: '2026-02-01T11:00:00Z',
        location: 'Room 1',
        meetingUrl: 'https://meet.example.com/x',
        isAllDay: true,
        expectedUpdatedAt: 't1',
      },
    })
    expect(result).toEqual({ id: 'e1', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      title: 'New title',
      description: 'New desc',
      startTime: '2026-02-01T10:00:00Z',
      endTime: '2026-02-01T11:00:00Z',
      location: 'Room 1',
      meetingUrl: 'https://meet.example.com/x',
      isAllDay: true,
    })
    expect(mocks.syncEventReminder).toHaveBeenCalledWith('u1', 'e1')
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'event',
      'updated',
      'e1',
      expect.any(Object),
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update' }),
    )
  })

  it('keeps title and optional fields untouched when omitted or blank', async () => {
    mocks.state.selectQueue = [[eventRow()], [eventRow()]]
    await updateEvent({
      data: {
        id: 'e1',
        title: '   ',
      },
    })
    const values = mocks.state.updates[0].values
    expect(values).not.toHaveProperty('title')
    expect(values).not.toHaveProperty('location')
    expect(values).not.toHaveProperty('meetingUrl')
  })

  it('clears optional location and meeting URL', async () => {
    mocks.state.selectQueue = [[eventRow()], [eventRow()]]
    await updateEvent({
      data: { id: 'e1', location: '', meetingUrl: '' },
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      location: null,
      meetingUrl: null,
    })
  })
})

describe('setEventPublic', () => {
  it('validates guards and updates visibility', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(setEventPublic({ data: { id: 'e1', isPublic: true } })).rejects.toThrow(
      'Sign in to share an event',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(setEventPublic({ data: { id: 'e1', isPublic: true } })).rejects.toThrow(
      'Event not found',
    )

    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws1' })], []]
    await expect(setEventPublic({ data: { id: 'e1', isPublic: true } })).rejects.toThrow(
      'You do not have access to this event',
    )

    mocks.state.selectQueue = [
      [eventRow({ deletedAt: '2026-01-01', updatedAt: 't1' })],
      [eventRow({ updatedAt: 't1' })],
    ]
    expect(await setEventPublic({ data: { id: 'e1', isPublic: true } })).toEqual({
      id: 'e1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[eventRow({ updatedAt: 't1' })], [eventRow({ updatedAt: 't1' })]]
    expect(
      await setEventPublic({ data: { id: 'e1', isPublic: false, expectedUpdatedAt: 'x' } }),
    ).toEqual({ id: 'e1', conflict: 'stale', currentUpdatedAt: 't1' })

    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws1', updatedAt: 't1' })], [eventRow()]]
    expect(
      await setEventPublic({ data: { id: 'e1', isPublic: true, expectedUpdatedAt: 't1' } }),
    ).toEqual({ id: 'e1', isPublic: true, updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({ isPublic: true })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1' }),
    )
  })
})

describe('getPublicEvent', () => {
  it('returns null for missing or private events and maps public events', async () => {
    mocks.state.selectQueue = [[]]
    expect(await getPublicEvent({ data: { id: 'e1' } })).toBeNull()

    mocks.state.selectQueue = [[eventRow({ isPublic: false })]]
    expect(await getPublicEvent({ data: { id: 'e1' } })).toBeNull()

    mocks.state.selectQueue = [
      [eventRow({ isPublic: true, description: null, isAllDay: true, meetingUrl: 'https://m' })],
    ]
    expect(await getPublicEvent({ data: { id: 'e1' } })).toEqual({
      id: 'e1',
      title: 'Meeting',
      description: '',
      startTime: '2026-01-01T10:00:00.000Z',
      endTime: '2026-01-01T11:00:00.000Z',
      location: null,
      meetingUrl: 'https://m',
      isAllDay: true,
    })
  })
})

describe('setEventReminderEnabled', () => {
  it('validates guards and toggles reminders', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(
      setEventReminderEnabled({ data: { id: 'e1', enabled: true } }),
    ).rejects.toThrow('Sign in to change this event reminder')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(
      setEventReminderEnabled({ data: { id: 'e1', enabled: true } }),
    ).rejects.toThrow('Event not found')

    mocks.state.selectQueue = [[eventRow({ workspaceId: 'ws1' })], []]
    await expect(
      setEventReminderEnabled({ data: { id: 'e1', enabled: true } }),
    ).rejects.toThrow('You do not have access to this event')

    mocks.state.selectQueue = [
      [eventRow({ isTrash: true, updatedAt: 't1' })],
      [eventRow({ updatedAt: 't1' })],
    ]
    expect(await setEventReminderEnabled({ data: { id: 'e1', enabled: true } })).toEqual({
      id: 'e1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[eventRow({ updatedAt: 't1' })], [eventRow({ updatedAt: 't1' })]]
    expect(
      await setEventReminderEnabled({
        data: { id: 'e1', enabled: true, expectedUpdatedAt: 'x' },
      }),
    ).toEqual({ id: 'e1', conflict: 'stale', currentUpdatedAt: 't1' })

    mocks.state.selectQueue = [
      [eventRow({ workspaceId: 'ws1', updatedAt: 't1' })],
      [eventRow({ workspaceId: 'ws1', updatedAt: 't1' })],
    ]
    const result = await setEventReminderEnabled({
      data: { id: 'e1', enabled: true, expectedUpdatedAt: 't1' },
    })
    expect(result).toEqual({
      id: 'e1',
      reminderEnabled: true,
      updatedAt: expect.any(String),
    })
    expect(mocks.setEventReminderEnabled).toHaveBeenCalledWith('u1', 'e1', true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1' }),
    )

    mocks.state.selectQueue = [[eventRow({ updatedAt: 't1' })], [eventRow({ updatedAt: 't1' })]]
    const disabled = await setEventReminderEnabled({
      data: { id: 'e1', enabled: false, expectedUpdatedAt: 't1' },
    })
    expect(disabled).toMatchObject({ reminderEnabled: false })
  })
})
