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
      ? Promise.reject((entry).__reject)
      : Promise.resolve(entry)
  const makeChain = (getEntry: () => unknown) => {
    const chain: Record<string, any> = {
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
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      goals: table('goals'),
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
    canUseWorkspaceKeychain: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    getWorkspaceCapabilities: vi.fn(),
    ensureGoalEncryptionSchema: vi.fn(),
    isReminderEnabled: vi.fn(),
    syncGoalReminder: vi.fn(),
    setGoalReminderEnabled: vi.fn(),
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
  desc: mocks.desc,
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
  canUseWorkspaceKeychain: mocks.canUseWorkspaceKeychain,
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
}))
vi.mock('./db/migrate-workspaces', () => ({
  ensureGoalEncryptionSchema: mocks.ensureGoalEncryptionSchema,
}))
vi.mock('./reminders', () => ({
  isReminderEnabled: mocks.isReminderEnabled,
  syncGoalReminder: mocks.syncGoalReminder,
  setGoalReminderEnabled: mocks.setGoalReminderEnabled,
}))
vi.mock('./flow-runtime', () => ({ emitFlowEvent: mocks.emitFlowEvent }))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))

import {
  createGoal,
  deleteGoal,
  getGoal,
  getPublicGoal,
  listGoals,
  setGoalPublic,
  setGoalReminderEnabled,
  updateGoal,
  updateGoalStatus,
} from './goals'

const goalRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'g1',
  userId: 'u1',
  title: 'Goal',
  description: 'Desc',
  status: 'todo',
  priority: 'medium',
  dueDate: null,
  completedAt: null,
  workspaceId: null,
  tags: '[]',
  metadata: null,
  isEncrypted: false,
  createdAt: 'c1',
  updatedAt: 't1',
  isTrashed: false,
  deletedAt: null,
  ...overrides,
})

const setCapabilities = (readIds: string[] = [], keychainIds: string[] = []) => {
  mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds, keychainIds })
}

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
  mocks.canUseWorkspaceKeychain.mockResolvedValue(true)
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
  setCapabilities()
  mocks.ensureGoalEncryptionSchema.mockResolvedValue(undefined)
  mocks.isReminderEnabled.mockReturnValue(true)
  mocks.syncGoalReminder.mockResolvedValue(undefined)
  mocks.setGoalReminderEnabled.mockResolvedValue(undefined)
  mocks.emitFlowEvent.mockReturnValue(undefined)
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
})

describe('listGoals', () => {
  it('returns empty without auth', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listGoals()).toEqual([])
    expect(mocks.ensureGoalEncryptionSchema).not.toHaveBeenCalled()
  })

  it('filters and maps personal, shared, and workspace goals', async () => {
    setCapabilities(['ws1', 'ws3'], ['ws1', 'u2'])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1', 'u2'] })
    mocks.state.selectQueue = [
      [
        goalRow({
          id: 'g1',
          workspaceId: 'ws1',
          isEncrypted: true,
          status: 'done',
          priority: null,
          description: null,
          tags: '["a","b",3]',
          metadata: '{"isPublic":true}',
        }),
        goalRow({ id: 'g2', workspaceId: 'ws2' }),
        goalRow({ id: 'g3', workspaceId: 'ws3', isEncrypted: true }),
        goalRow({ id: 'g4', userId: 'u1', tags: null }),
        goalRow({ id: 'g5', userId: 'u2', isEncrypted: true, metadata: 'bad-json', tags: 'not-json' }),
        goalRow({ id: 'g6', userId: 'u2', tags: '{"a":1}', status: 'invalid', metadata: '"str"' }),
        goalRow({ id: 'g7', userId: 'u3' }),
      ],
    ]
    mocks.isReminderEnabled.mockReturnValue(false)

    const goals = await listGoals()
    expect(goals).toEqual([
      expect.objectContaining({
        id: 'g1',
        description: '',
        status: 'done',
        priority: 'medium',
        tags: ['a', 'b'],
        isPublic: true,
        isEncrypted: true,
        reminderEnabled: false,
      }),
      expect.objectContaining({ id: 'g4' }),
      expect.objectContaining({ id: 'g5', tags: [], isPublic: false }),
      expect.objectContaining({ id: 'g6', status: 'todo', isPublic: false }),
    ])
  })

  it('hides encrypted shared goals without a keychain and handles single-scope rows', async () => {
    setCapabilities([], [])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1', 'u2'] })
    mocks.state.selectQueue = [
      [
        goalRow({ id: 'g1', userId: 'u2', isEncrypted: true }),
        goalRow({ id: 'g2', userId: 'u2', isEncrypted: false }),
      ],
    ]
    expect((await listGoals()).map((goal) => goal.id)).toEqual(['g2'])

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
    setCapabilities(['ws1'], [])
    mocks.state.selectQueue = [[goalRow({ id: 'g3', workspaceId: 'ws1' })]]
    expect((await listGoals()).map((goal) => goal.id)).toEqual(['g3'])

    setCapabilities([], [])
    mocks.state.selectQueue = [[goalRow({ id: 'g4' })]]
    expect((await listGoals()).map((goal) => goal.id)).toEqual(['g4'])
  })
})

describe('createGoal', () => {
  it('validates auth, title, and workspace access', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(createGoal({ data: { title: 'A' } })).rejects.toThrow('Sign in to create a goal')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    await expect(createGoal({ data: {} })).rejects.toThrow('Give the goal a title')

    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(
      createGoal({ data: { title: 'A', workspaceId: 'ws1' } }),
    ).rejects.toThrow('You do not have access to that workspace')
  })

  it('creates a goal with sanitized defaults and tags', async () => {
    const result = await createGoal({
      data: {
        title: '  Ship it  ',
        description: 'Body',
        status: 'bogus',
        priority: 'urgent',
        dueDate: '2026-01-01',
        tags: [' one ', 4, '', 'two'] as any,
      },
    })
    expect(result).toMatchObject({
      id: 'new-id',
      title: 'Ship it',
      description: 'Body',
      status: 'todo',
      priority: 'medium',
      dueDate: '2026-01-01',
      tags: ['one', 'two'],
      isPublic: false,
      isEncrypted: false,
      reminderEnabled: true,
    })
    expect(mocks.state.inserts[0].values).toMatchObject({
      tags: '["one","two"]',
      completedAt: null,
      isWorkspace: false,
    })
    expect(mocks.syncGoalReminder).toHaveBeenCalledWith('u1', 'new-id')
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'goal',
      'created',
      'new-id',
      expect.any(Object),
      null,
    )
  })

  it('creates a done workspace goal and adds the join row when missing', async () => {
    const data = { title: 'Done goal', status: 'done', priority: 'high', workspaceId: 'ws1' }
    mocks.state.selectQueue = [[], []]
    const result = await createGoal({ data })
    expect(result).toMatchObject({
      status: 'done',
      priority: 'high',
      completedAt: expect.any(String),
      workspaceId: 'ws1',
    })
    expect(mocks.state.inserts.map((entry) => entry.values.entityKind)).toEqual([
      undefined,
      'goal',
    ])

    mocks.state.selectQueue = [[], [{ id: 'join1' }]]
    mocks.state.inserts.length = 0
    await createGoal({ data: { ...data, id: 'g2' } })
    expect(mocks.state.inserts).toHaveLength(1)
  })

  it('rejects foreign, unreadable, trashed, and deleted existing goals', async () => {
    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    await expect(createGoal({ data: { id: 'g1', title: 'T' } })).rejects.toThrow('Goal not found')

    mocks.canWriteToWorkspace.mockResolvedValue(false)
    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1' })]]
    await expect(createGoal({ data: { id: 'g1', title: 'T' } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    for (const flag of ['isTrashed', 'deletedAt']) {
      mocks.state.selectQueue = [
        [goalRow({ isTrashed: flag === 'isTrashed', deletedAt: flag === 'deletedAt' ? 'd' : null })],
      ]
      const result = await createGoal({ data: { id: 'g1', title: 'T' } })
      expect(result).toMatchObject({ conflict: 'trashed', currentUpdatedAt: 't1' })
    }
  })

  it('updates existing goals, preserving completion timestamps', async () => {
    mocks.state.selectQueue = [
      [goalRow({ completedAt: 'old-done', isEncrypted: true, createdAt: 'c0' })],
    ]
    const done = await createGoal({
      data: { id: 'g1', title: 'Updated', status: 'done' },
    })
    expect(done).toMatchObject({
      id: 'g1',
      completedAt: 'old-done',
      isEncrypted: true,
      createdAt: 'c0',
    })
    expect(mocks.state.updates[0].values).toMatchObject({ status: 'done', completedAt: 'old-done' })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'goal',
      'updated',
      'g1',
      expect.any(Object),
      null,
    )

    mocks.state.selectQueue = [[goalRow({ completedAt: 'old-done' })]]
    await createGoal({ data: { id: 'g1', title: 'Updated', status: 'todo' } })
    expect(mocks.state.updates[1].values).toMatchObject({ completedAt: null })
  })
})

describe('updateGoalStatus', () => {
  it('validates auth, existence, access, trash, and stale guards', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(updateGoalStatus({ data: { id: 'g1', status: 'done' } })).rejects.toThrow(
      'Sign in to update a goal',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(updateGoalStatus({ data: { id: 'g1', status: 'done' } })).rejects.toThrow(
      'Goal not found',
    )

    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1' })]]
    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(updateGoalStatus({ data: { id: 'g1', status: 'done' } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    mocks.canWriteToWorkspace.mockResolvedValue(true)
    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1', isEncrypted: true })]]
    mocks.canUseWorkspaceKeychain.mockResolvedValue(false)
    await expect(updateGoalStatus({ data: { id: 'g1', status: 'done' } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(updateGoalStatus({ data: { id: 'g1', status: 'done' } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    mocks.state.selectQueue = [[goalRow({ isTrashed: true })]]
    expect(await updateGoalStatus({ data: { id: 'g1', status: 'done' } })).toEqual({
      id: 'g1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[goalRow()]]
    expect(
      await updateGoalStatus({ data: { id: 'g1', status: 'done', expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'g1', conflict: 'stale', currentUpdatedAt: 't1' })
  })

  it('updates completion timestamps for done and non-done statuses', async () => {
    mocks.state.selectQueue = [[goalRow()]]
    const done = await updateGoalStatus({ data: { id: 'g1', status: 'done' } })
    expect(done).toEqual({ id: 'g1', status: 'done', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      status: 'done',
      completedAt: expect.any(String),
    })

    mocks.state.selectQueue = [[goalRow()]]
    const reopened = await updateGoalStatus({ data: { id: 'g1', status: 'invalid' } })
    expect(reopened).toMatchObject({ status: 'todo' })
    expect(mocks.state.updates[1].values).toMatchObject({ status: 'todo', completedAt: null })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update' }),
    )
  })
})

describe('deleteGoal', () => {
  it('validates auth, existence, access, trash, and stale guards', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(deleteGoal({ data: { id: 'g1' } })).rejects.toThrow('Sign in to delete a goal')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(deleteGoal({ data: { id: 'g1' } })).rejects.toThrow('Goal not found')

    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(deleteGoal({ data: { id: 'g1' } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    mocks.state.selectQueue = [[goalRow({ deletedAt: 'd' })]]
    expect(await deleteGoal({ data: { id: 'g1' } })).toEqual({ id: 'g1', updatedAt: 't1' })

    mocks.state.selectQueue = [[goalRow()]]
    expect(await deleteGoal({ data: { id: 'g1', expectedUpdatedAt: 'old' } })).toEqual({
      id: 'g1',
      conflict: 'stale',
      currentUpdatedAt: 't1',
    })
  })

  it('soft-deletes and broadcasts a deletable goal', async () => {
    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1', title: 'Doomed' })]]
    const result = await deleteGoal({ data: { id: 'g1', expectedUpdatedAt: 't1' } })
    expect(result).toEqual({ id: 'g1', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({ isTrashed: true })
    expect(mocks.syncGoalReminder).toHaveBeenCalledWith('u1', 'g1')
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'goal',
      'deleted',
      'g1',
      { id: 'g1', isTrashed: true },
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete', workspaceId: 'ws1' }),
    )
  })
})

describe('getGoal', () => {
  it('returns null without auth or for missing rows', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await getGoal({ data: { id: 'g1' } })).toBeNull()

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    expect(await getGoal({ data: { id: 'g1' } })).toBeNull()
  })

  it('enforces workspace and shared-personal access rules', async () => {
    setCapabilities(['ws1'], ['ws1'])
    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws2' })]]
    expect(await getGoal({ data: { id: 'g1' } })).toBeNull()

    setCapabilities(['ws1'], [])
    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1', isEncrypted: true })]]
    expect(await getGoal({ data: { id: 'g1' } })).toBeNull()

    setCapabilities([], [])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    expect(await getGoal({ data: { id: 'g1' } })).toBeNull()

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1', 'u2'] })
    mocks.state.selectQueue = [[goalRow({ userId: 'u2', isEncrypted: true })]]
    expect(await getGoal({ data: { id: 'g1' } })).toBeNull()

    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    expect(await getGoal({ data: { id: 'g1' } })).toMatchObject({ id: 'g1' })
  })

  it('returns a readable goal with parsed metadata and fallbacks', async () => {
    setCapabilities(['ws1'], ['ws1'])
    mocks.state.selectQueue = [
      [
        goalRow({
          workspaceId: 'ws1',
          description: null,
          priority: 'high',
          tags: '["t1","t2"]',
          metadata: '{"isPublic":true}',
          status: 'blocked',
        }),
      ],
    ]
    expect(await getGoal({ data: { id: 'g1' } })).toMatchObject({
      id: 'g1',
      description: '',
      priority: 'high',
      tags: ['t1', 't2'],
      isPublic: true,
      status: 'blocked',
    })

    mocks.state.selectQueue = [
      [goalRow({ workspaceId: 'ws1', priority: null, metadata: null, status: 'weird' })],
    ]
    expect(await getGoal({ data: { id: 'g1' } })).toMatchObject({
      priority: 'medium',
      isPublic: false,
      status: 'todo',
    })

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1', 'u2'] })
    mocks.state.selectQueue = [[goalRow({ id: 'g2' })]]
    expect(await getGoal({ data: { id: 'g2' } })).toMatchObject({ id: 'g2' })
  })
})

describe('updateGoal', () => {
  it('validates auth, existence, access, trash, and stale guards', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(updateGoal({ data: { id: 'g1' } })).rejects.toThrow('Sign in to update a goal')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(updateGoal({ data: { id: 'g1' } })).rejects.toThrow('Goal not found')

    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(updateGoal({ data: { id: 'g1' } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    mocks.state.selectQueue = [[goalRow({ isTrashed: true })]]
    expect(await updateGoal({ data: { id: 'g1' } })).toEqual({
      id: 'g1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[goalRow()]]
    expect(await updateGoal({ data: { id: 'g1', expectedUpdatedAt: 'old' } })).toEqual({
      id: 'g1',
      conflict: 'stale',
      currentUpdatedAt: 't1',
    })
  })

  it('patches provided fields and completion state', async () => {
    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1' })]]
    const result = await updateGoal({
      data: {
        id: 'g1',
        title: '  New title ',
        description: 'Desc',
        priority: 'high',
        dueDate: '2026-03-01',
        tags: [' a ', 'b', 2] as any,
        status: 'done',
        expectedUpdatedAt: 't1',
      },
    })
    expect(result).toEqual({ id: 'g1', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      title: 'New title',
      description: 'Desc',
      priority: 'high',
      dueDate: '2026-03-01',
      tags: '["a","b"]',
      status: 'done',
      completedAt: expect.any(String),
    })
    expect(mocks.syncGoalReminder).toHaveBeenCalledWith('u1', 'g1')
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'goal',
      'updated',
      'g1',
      expect.any(Object),
      'ws1',
    )
  })

  it('normalizes optional fields and skips blank titles', async () => {
    mocks.state.selectQueue = [[goalRow()]]
    await updateGoal({
      data: {
        id: 'g1',
        title: '   ',
        priority: 'bogus',
        dueDate: '',
        tags: 'nope' as unknown as string[],
      },
    })
    const values = mocks.state.updates[0].values
    expect(values).not.toHaveProperty('title')
    expect(values).not.toHaveProperty('tags')
    expect(values).toMatchObject({ priority: 'medium', dueDate: null })

    mocks.state.selectQueue = [[goalRow()]]
    await updateGoal({ data: { id: 'g1', status: 'in_progress' } })
    expect(mocks.state.updates[1].values).toMatchObject({
      status: 'in_progress',
      completedAt: null,
    })

    mocks.state.selectQueue = [[goalRow()]]
    await updateGoal({ data: { id: 'g1' } })
    expect(Object.keys(mocks.state.updates[2].values)).toEqual(['updatedAt'])
  })
})

describe('setGoalPublic', () => {
  it('validates auth, existence, access, trash, and stale guards', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(setGoalPublic({ data: { id: 'g1', isPublic: true } })).rejects.toThrow(
      'Sign in to share a goal',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(setGoalPublic({ data: { id: 'g1', isPublic: true } })).rejects.toThrow(
      'Goal not found',
    )

    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(setGoalPublic({ data: { id: 'g1', isPublic: true } })).rejects.toThrow(
      'You do not have access to this goal',
    )

    mocks.state.selectQueue = [[goalRow({ isTrashed: true })]]
    expect(await setGoalPublic({ data: { id: 'g1', isPublic: true } })).toEqual({
      id: 'g1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[goalRow()]]
    expect(
      await setGoalPublic({ data: { id: 'g1', isPublic: true, expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'g1', conflict: 'stale', currentUpdatedAt: 't1' })
  })

  it('merges public flag into metadata, tolerating invalid metadata', async () => {
    mocks.state.selectQueue = [
      [goalRow({ workspaceId: 'ws1', metadata: '{"isPublic":false,"other":1}' })],
    ]
    const result = await setGoalPublic({
      data: { id: 'g1', isPublic: true, expectedUpdatedAt: 't1' },
    })
    expect(result).toEqual({ id: 'g1', isPublic: true, updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      metadata: '{"isPublic":true,"other":1}',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1' }),
    )

    const cases = [null, 'not-json', '[]', '"str"']
    for (const metadata of cases) {
      mocks.state.selectQueue = [[goalRow({ metadata })]]
      await setGoalPublic({ data: { id: 'g1', isPublic: false } })
      expect(mocks.state.updates.at(-1)!.values).toMatchObject({ metadata: '{"isPublic":false}' })
    }
  })
})

describe('getPublicGoal', () => {
  it('returns null for missing or non-public goals', async () => {
    mocks.state.selectQueue = [[]]
    expect(await getPublicGoal({ data: { id: 'g1' } })).toBeNull()

    for (const metadata of [null, 'not-json', 'false', '[]', '{"isPublic":false}']) {
      mocks.state.selectQueue = [[goalRow({ metadata })]]
      expect(await getPublicGoal({ data: { id: 'g1' } })).toBeNull()
    }
  })

  it('maps public goals with fallbacks', async () => {
    mocks.state.selectQueue = [
      [
        goalRow({
          metadata: '{"isPublic":true}',
          description: null,
          priority: null,
          status: 'unknown',
          tags: '["a","b"]',
        }),
      ],
    ]
    expect(await getPublicGoal({ data: { id: 'g1' } })).toEqual({
      id: 'g1',
      title: 'Goal',
      description: '',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      tags: ['a', 'b'],
    })
  })
})

describe('setGoalReminderEnabled', () => {
  it('validates guards and toggles reminders', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(
      setGoalReminderEnabled({ data: { id: 'g1', enabled: true } }),
    ).rejects.toThrow('Sign in to change this goal reminder')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(
      setGoalReminderEnabled({ data: { id: 'g1', enabled: true } }),
    ).rejects.toThrow('Goal not found')

    mocks.state.selectQueue = [[goalRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(
      setGoalReminderEnabled({ data: { id: 'g1', enabled: true } }),
    ).rejects.toThrow('You do not have access to this goal')

    mocks.state.selectQueue = [[goalRow({ isTrashed: true })]]
    expect(await setGoalReminderEnabled({ data: { id: 'g1', enabled: true } })).toEqual({
      id: 'g1',
      conflict: 'trashed',
      currentUpdatedAt: 't1',
    })

    mocks.state.selectQueue = [[goalRow()]]
    expect(
      await setGoalReminderEnabled({ data: { id: 'g1', enabled: true, expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'g1', conflict: 'stale', currentUpdatedAt: 't1' })

    mocks.state.selectQueue = [[goalRow({ workspaceId: 'ws1' })]]
    const result = await setGoalReminderEnabled({
      data: { id: 'g1', enabled: true, expectedUpdatedAt: 't1' },
    })
    expect(result).toEqual({ id: 'g1', reminderEnabled: true, updatedAt: expect.any(String) })
    expect(mocks.setGoalReminderEnabled).toHaveBeenCalledWith('u1', 'g1', true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1' }),
    )

    mocks.state.selectQueue = [[goalRow()]]
    const disabled = await setGoalReminderEnabled({
      data: { id: 'g1', enabled: false, expectedUpdatedAt: 't1' },
    })
    expect(disabled).toMatchObject({ reminderEnabled: false })
  })
})
