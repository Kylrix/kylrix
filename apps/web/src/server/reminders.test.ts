import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const schema = {
    goals: {
      id: { col: 'goals.id' },
      title: { col: 'goals.title' },
      status: { col: 'goals.status' },
      dueDate: { col: 'goals.dueDate' },
      isTrashed: { col: 'goals.isTrashed' },
      metadata: { col: 'goals.metadata' },
    },
    events: {
      id: { col: 'events.id' },
      title: { col: 'events.title' },
      startTime: { col: 'events.startTime' },
      status: { col: 'events.status' },
      isTrash: { col: 'events.isTrash' },
      isDeleted: { col: 'events.isDeleted' },
      metadata: { col: 'events.metadata' },
    },
  }
  return {
    schema,
    selectQueue: [] as unknown[],
    select: vi.fn(),
    updates: [] as Array<{ table: unknown; values: Record<string, unknown>; condition: unknown }>,
    update: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    cancelScheduledJob: vi.fn(),
    createScheduledJob: vi.fn(),
    selectConditions: [] as unknown[],
  }
})

vi.mock('drizzle-orm', () => ({ eq: mocks.eq }))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, update: mocks.update },
  schema: mocks.schema,
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./scheduler', () => ({
  cancelScheduledJob: mocks.cancelScheduledJob,
  createScheduledJob: mocks.createScheduledJob,
}))

import {
  isReminderEnabled,
  setEventReminderEnabled,
  setGoalReminderEnabled,
  syncEventReminder,
  syncGoalReminder,
} from './reminders'

const selectChain = (rows: unknown[]) => {
  const promise = Promise.resolve(rows)
  const chain = {
    from: vi.fn(() => chain),
    where: vi.fn((condition: unknown) => {
      mocks.selectConditions.push(condition)
      return chain
    }),
    limit: vi.fn(async () => rows),
    then: promise.then.bind(promise),
  }
  return chain
}

const goal = (overrides: Record<string, unknown> = {}) => ({
  title: 'Ship release',
  status: 'todo',
  dueDate: '2026-01-01T12:00:00.000Z',
  isTrashed: false,
  metadata: null,
  ...overrides,
})

const event = (overrides: Record<string, unknown> = {}) => ({
  title: 'Team sync',
  startTime: '2026-01-01T12:00:00.000Z',
  status: 'scheduled',
  isTrash: false,
  isDeleted: false,
  metadata: null,
  ...overrides,
})

const metaOf = (call: { values: Record<string, unknown> }) =>
  JSON.parse(String(call.values.metadata)) as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'))
  mocks.selectQueue = []
  mocks.updates = []
  mocks.selectConditions = []
  mocks.select.mockImplementation(() => {
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    const chain = selectChain(next as unknown[])
    return { from: chain.from }
  })
  mocks.update.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async (condition: unknown) => {
        mocks.updates.push({ table, values, condition })
      }),
    })),
  }))
  mocks.createScheduledJob.mockResolvedValue({ id: 'job-new' })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('isReminderEnabled', () => {
  it('defaults to enabled and parses metadata safely', () => {
    expect(isReminderEnabled(null)).toBe(true)
    expect(isReminderEnabled('not json')).toBe(true)
    expect(isReminderEnabled('[]')).toBe(true)
    expect(isReminderEnabled('"text"')).toBe(true)
    expect(isReminderEnabled('{}')).toBe(true)
    expect(isReminderEnabled('{"scheduled":false}')).toBe(false)
    expect(isReminderEnabled('{"scheduled":true}')).toBe(true)
  })
})

describe('syncGoalReminder', () => {
  it('ignores missing and already-clean inactive goals', async () => {
    mocks.selectQueue = [[], []]
    await syncGoalReminder('user-1', 'g-1')
    await syncGoalReminder('user-1', 'g-2')
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue = [[goal({ dueDate: null, metadata: '{"keep":true}' })]]
    await syncGoalReminder('user-1', 'g-3')
    expect(mocks.updates).toHaveLength(0)
    expect(mocks.createScheduledJob).not.toHaveBeenCalled()
  })

  it('cancels and cleans inactive or opted-out goals', async () => {
    mocks.selectQueue = [
      [
        goal({
          status: 'done',
          metadata: JSON.stringify({
            reminderJobId: 'job-old',
            reminderDueMs: 123,
            reminderTitle: 'Old',
            reminderRunAt: 1,
            reminderSource: 'auto',
            scheduled: false,
            keep: 'yes',
          }),
        }),
      ],
    ]
    await syncGoalReminder('user-1', 'g-1')
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-old')
    expect(metaOf(mocks.updates[0]!)).toEqual({ keep: 'yes', scheduled: false })

    mocks.updates = []
    mocks.selectQueue = [
      [
        goal({
          isTrashed: true,
          metadata: JSON.stringify({
            reminderJobId: 'job-2',
            reminderTitle: 'Stale',
            reminderSource: 'auto',
          }),
        }),
      ],
    ]
    await syncGoalReminder('user-1', 'g-2')
    expect(mocks.cancelScheduledJob).toHaveBeenLastCalledWith('user-1', 'job-2')
    expect(metaOf(mocks.updates[0]!)).toEqual({})
  })

  it('creates, skips unchanged, and refreshes changed active goal reminders', async () => {
    mocks.selectQueue = [[goal()]]
    await syncGoalReminder('user-1', 'g-1')
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
    expect(mocks.createScheduledJob).toHaveBeenCalledWith({
      userId: 'user-1',
      toolId: 'notify.user',
      params: {
        title: 'Goal due soon',
        body: 'Ship release is due 2026-01-01T12:00:00.000Z',
        type: 'reminder',
        ctaUrl: '/goal/g-1',
        ctaText: 'Open goal',
      },
      runAt: Date.parse('2026-01-01T11:50:00.000Z'),
    })
    expect(metaOf(mocks.updates[0]!)).toEqual({
      scheduled: true,
      reminderJobId: 'job-new',
      reminderDueMs: Date.parse('2026-01-01T12:00:00.000Z'),
      reminderTitle: 'Ship release',
      reminderRunAt: Date.parse('2026-01-01T11:50:00.000Z'),
      reminderSource: 'auto',
    })

    mocks.updates = []
    mocks.createScheduledJob.mockClear()
    mocks.selectQueue = [
      [
        goal({
          metadata: JSON.stringify({
            reminderJobId: 'job-current',
            reminderDueMs: Date.parse('2026-01-01T12:00:00.000Z'),
            reminderTitle: 'Ship release',
          }),
        }),
      ],
    ]
    await syncGoalReminder('user-1', 'g-1')
    expect(mocks.createScheduledJob).not.toHaveBeenCalled()
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue = [
      [
        goal({
          dueDate: '2026-01-01T10:00:30.000Z',
          metadata: JSON.stringify({
            reminderJobId: 'job-stale',
            reminderDueMs: 1,
            reminderTitle: 'Other',
          }),
        }),
      ],
    ]
    await syncGoalReminder('user-1', 'g-near')
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-stale')
    expect(mocks.createScheduledJob).toHaveBeenCalledWith(
      expect.objectContaining({
        runAt: Date.parse('2026-01-01T10:01:00.000Z'),
      }),
    )
  })

  it('logs and skips failures', async () => {
    mocks.selectQueue = [new Error('db down')]
    await expect(syncGoalReminder('user-1', 'g-1')).resolves.toBeUndefined()
    expect(console.warn).toHaveBeenCalledWith(
      '[reminders] goal reminder sync skipped:',
      expect.any(Error),
    )
  })
})

describe('syncEventReminder', () => {
  it('ignores missing events and clean inactive events', async () => {
    mocks.selectQueue = [[], [event({ metadata: '{"keep":true}', startTime: 'bad' })]]
    await syncEventReminder('user-1', 'e-1')
    await syncEventReminder('user-1', 'e-2')
    expect(mocks.updates).toHaveLength(0)
  })

  it('cancels and cleans inactive or opted-out events across statuses', async () => {
    mocks.selectQueue = [
      [
        event({
          status: 'Done',
          metadata: JSON.stringify({
            reminderJobId: 'job-event',
            reminderDueMs: 1,
            reminderTitle: 'Old',
            reminderRunAt: 2,
            reminderSource: 'auto',
            scheduled: false,
          }),
        }),
      ],
    ]
    await syncEventReminder('user-1', 'e-1')
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-event')
    expect(metaOf(mocks.updates[0]!)).toEqual({ scheduled: false })

    mocks.updates = []
    mocks.selectQueue = [
      [
        event({
          isTrash: true,
          metadata: null,
        }),
      ],
      [
        event({
          status: null,
          isDeleted: true,
          metadata: JSON.stringify({ reminderJobId: 'deleted-job' }),
        }),
      ],
      [event({ status: null, startTime: '2025-12-31T00:00:00.000Z' })],
    ]
    await syncEventReminder('user-1', 'e-2')
    expect(mocks.updates).toHaveLength(0)
    await syncEventReminder('user-1', 'e-3')
    expect(mocks.cancelScheduledJob).toHaveBeenLastCalledWith('user-1', 'deleted-job')
    expect(metaOf(mocks.updates[0]!)).toEqual({})
    await syncEventReminder('user-1', 'e-4')
    expect(mocks.updates).toHaveLength(1)
  })

  it('creates, skips unchanged, and refreshes active event reminders', async () => {
    mocks.selectQueue = [[event()]]
    await syncEventReminder('user-1', 'e-1')
    expect(mocks.createScheduledJob).toHaveBeenCalledWith({
      userId: 'user-1',
      toolId: 'notify.user',
      params: {
        title: 'Event starting soon',
        body: 'Team sync starts 2026-01-01T12:00:00.000Z',
        type: 'reminder',
        ctaUrl: '/event/e-1',
        ctaText: 'Open event',
      },
      runAt: Date.parse('2026-01-01T11:50:00.000Z'),
    })
    expect(metaOf(mocks.updates[0]!)).toEqual({
      scheduled: true,
      reminderJobId: 'job-new',
      reminderDueMs: Date.parse('2026-01-01T12:00:00.000Z'),
      reminderTitle: 'Team sync',
      reminderRunAt: Date.parse('2026-01-01T11:50:00.000Z'),
      reminderSource: 'auto',
    })

    mocks.updates = []
    mocks.createScheduledJob.mockClear()
    mocks.selectQueue = [
      [
        event({
          metadata: JSON.stringify({
            reminderJobId: 'job-current',
            reminderDueMs: Date.parse('2026-01-01T12:00:00.000Z'),
            reminderTitle: 'Team sync',
          }),
        }),
      ],
    ]
    await syncEventReminder('user-1', 'e-1')
    expect(mocks.createScheduledJob).not.toHaveBeenCalled()
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue = [
      [
        event({
          startTime: '2026-01-01T10:00:30.000Z',
          metadata: JSON.stringify({
            reminderJobId: 'job-old',
            reminderDueMs: 1,
            reminderTitle: 'Other',
          }),
        }),
      ],
    ]
    await syncEventReminder('user-1', 'e-near')
    expect(mocks.cancelScheduledJob).toHaveBeenLastCalledWith('user-1', 'job-old')
    expect(mocks.createScheduledJob).toHaveBeenCalledWith(
      expect.objectContaining({
        runAt: Date.parse('2026-01-01T10:01:00.000Z'),
      }),
    )
  })

  it('logs and skips failures', async () => {
    mocks.selectQueue = [new Error('db down')]
    await expect(syncEventReminder('user-1', 'e-1')).resolves.toBeUndefined()
    expect(console.warn).toHaveBeenCalledWith(
      '[reminders] event reminder sync skipped:',
      expect.any(Error),
    )
  })
})

describe('reminder toggles', () => {
  it('handles missing goals and disables or enables goal reminders', async () => {
    mocks.selectQueue = [[]]
    await setGoalReminderEnabled('user-1', 'missing', true)
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue = [
      [
        {
          metadata: JSON.stringify({
            scheduled: true,
            reminderJobId: 'job-1',
            reminderTitle: 'Old',
            keep: 'yes',
          }),
        },
      ],
    ]
    await setGoalReminderEnabled('user-1', 'g-1', false)
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-1')
    expect(metaOf(mocks.updates[0]!)).toEqual({ keep: 'yes', scheduled: false })

    mocks.updates = []
    mocks.cancelScheduledJob.mockClear()
    mocks.selectQueue = [
      [
        {
          metadata: JSON.stringify({
            scheduled: false,
            reminderJobId: 'job-2',
            reminderDueMs: 1,
          }),
        },
      ],
      [],
    ]
    await setGoalReminderEnabled('user-1', 'g-2', true)
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-2')
    expect(metaOf(mocks.updates[0]!)).toEqual({})
    expect(mocks.selectQueue).toHaveLength(0)
    expect(mocks.updates).toHaveLength(1)

    mocks.updates = []
    mocks.cancelScheduledJob.mockClear()
    mocks.selectQueue = [[{ metadata: JSON.stringify({ reminderJobId: 123, keep: true }) }]]
    await setGoalReminderEnabled('user-1', 'g-3', false)
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
    expect(metaOf(mocks.updates[0]!)).toEqual({ keep: true, scheduled: false })
  })

  it('handles missing events and disables or enables event reminders', async () => {
    mocks.selectQueue = [[]]
    await setEventReminderEnabled('user-1', 'missing', true)
    expect(mocks.updates).toHaveLength(0)

    mocks.selectQueue = [
      [
        {
          metadata: JSON.stringify({
            scheduled: true,
            reminderJobId: 'job-1',
            reminderSource: 'auto',
            keep: 'yes',
          }),
        },
      ],
    ]
    await setEventReminderEnabled('user-1', 'e-1', false)
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-1')
    expect(metaOf(mocks.updates[0]!)).toEqual({ keep: 'yes', scheduled: false })

    mocks.updates = []
    mocks.cancelScheduledJob.mockClear()
    mocks.selectQueue = [
      [
        {
          metadata: JSON.stringify({
            scheduled: false,
            reminderJobId: 'job-2',
            reminderDueMs: 1,
          }),
        },
      ],
      [],
    ]
    await setEventReminderEnabled('user-1', 'e-2', true)
    expect(mocks.cancelScheduledJob).toHaveBeenCalledWith('user-1', 'job-2')
    expect(metaOf(mocks.updates[0]!)).toEqual({})
    expect(mocks.selectQueue).toHaveLength(0)
    expect(mocks.updates).toHaveLength(1)

    mocks.updates = []
    mocks.cancelScheduledJob.mockClear()
    mocks.selectQueue = [[{ metadata: JSON.stringify({ reminderJobId: 456, keep: true }) }]]
    await setEventReminderEnabled('user-1', 'e-3', false)
    expect(mocks.cancelScheduledJob).not.toHaveBeenCalled()
    expect(metaOf(mocks.updates[0]!)).toEqual({ keep: true, scheduled: false })
  })
})
