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
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: { ideas: table('ideas'), workspaceObjects: table('workspaceObjects') },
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
    getWorkspaceCapabilities: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    canUseWorkspaceKeychain: vi.fn(),
    canAccessPersonalWorkspaceEntity: vi.fn(),
    emitFlowEvent: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    conflictResult: vi.fn(),
    isStaleExpected: vi.fn(),
    parseExpectedUpdatedAt: vi.fn(),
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
vi.mock('./db/client', () => ({ db: { select: mocks.select, insert: mocks.insert, update: mocks.update } }))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./workspaces', () => ({
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  canUseWorkspaceKeychain: mocks.canUseWorkspaceKeychain,
  canAccessPersonalWorkspaceEntity: mocks.canAccessPersonalWorkspaceEntity,
}))
vi.mock('./flow-runtime', () => ({ emitFlowEvent: mocks.emitFlowEvent }))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))
vi.mock('./sync-guard', () => ({
  conflictResult: mocks.conflictResult,
  isStaleExpected: mocks.isStaleExpected,
  parseExpectedUpdatedAt: mocks.parseExpectedUpdatedAt,
}))

import { createIdea, deleteIdea, getIdea, listIdeas, updateIdea } from './ideas'

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'idea1',
  userId: 'u1',
  title: 'Title',
  content: 'Content',
  summary: null,
  tags: '["a",1,"b"]',
  isPinned: 0,
  isLocked: 0,
  isEncrypted: 0,
  isPublished: 0,
  workspaceId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
})

const existingRow = (overrides: Record<string, unknown> = {}) => ({
  userId: 'u1',
  isEncrypted: false,
  isLocked: false,
  workspaceId: null,
  isTrashed: false,
  deletedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
  title: 'Old',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.ulid.mockReturnValue('newid')
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.and.mockImplementation((...items: unknown[]) => ({ op: 'and', items }))
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
  mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [], keychainIds: [] })
  mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: [] })
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.canUseWorkspaceKeychain.mockResolvedValue(true)
  mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
  mocks.conflictResult.mockImplementation((id: string, reason: string, updatedAt: string) => ({
    __conflict: true,
    id,
    reason,
    updatedAt,
  }))
  mocks.isStaleExpected.mockReturnValue(false)
  mocks.parseExpectedUpdatedAt.mockImplementation((value: unknown) => value ?? null)
})

describe('listIdeas', () => {
  it('returns empty list without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listIdeas({})).toEqual([])
  })

  it('filters personal and workspace rows and parses tags', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws1', 'ws0'],
      keychainIds: ['ws1', 'owner2'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['u1', 'owner2', 'owner3'],
    })
    mocks.state.selectQueue = [[
      row({ id: 'own', userId: 'u1', tags: null }),
      row({ id: 'ownInvalid', userId: 'u1', tags: '{bad' }),
      row({ id: 'ownNonArray', userId: 'u1', tags: '{"a":1}' }),
      row({ id: 'ownTags', userId: 'u1', tags: '[1,"x","y"]', isPinned: 1, isPublished: 1 }),
      row({ id: 'wsBad', workspaceId: 'ws2' }),
      row({ id: 'wsEncLocked', workspaceId: 'ws0', isEncrypted: 1 }),
      row({ id: 'wsEncOk', workspaceId: 'ws1', isEncrypted: 1 }),
      row({ id: 'wsPlain', workspaceId: 'ws1' }),
      row({ id: 'otherNotOwner', userId: 'owner4' }),
      row({ id: 'otherEncLocked', userId: 'owner3', isEncrypted: 1 }),
      row({ id: 'otherPlain', userId: 'owner3' }),
      row({ id: 'otherEncOk', userId: 'owner2', isEncrypted: 1 }),
    ]]
    const result = await listIdeas({})
    expect(result.map((idea) => idea.id)).toEqual([
      'own',
      'ownInvalid',
      'ownNonArray',
      'ownTags',
      'wsEncOk',
      'wsPlain',
      'otherPlain',
      'otherEncOk',
    ])
    expect(result[0].tags).toEqual([])
    expect(result[1].tags).toEqual([])
    expect(result[2].tags).toEqual([])
    expect(result[3]).toMatchObject({
      tags: ['x', 'y'],
      isPinned: true,
      isPublic: true,
      isLocked: false,
      isEncrypted: false,
    })
    expect(mocks.or).toHaveBeenCalled()
    expect(mocks.inArray).toHaveBeenCalledWith(expect.anything(), ['ws1', 'ws0'])
    expect(mocks.desc).toHaveBeenCalledTimes(2)
  })

  it('copies encrypted rows when the keychain is accessible', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws1'],
      keychainIds: ['ws1', 'owner2'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner2'],
      // own id also included in personal scope branch
    })
    mocks.state.selectQueue = [[row({ workspaceId: 'ws1', isEncrypted: 1 })]]
    const result = await listIdeas({})
    expect(result).toHaveLength(1)
    expect(result[0].isEncrypted).toBe(true)
  })

  it('handles missing personal and workspace scopes without optional clauses', async () => {
    mocks.state.selectQueue = [[row()]]
    const result = await listIdeas({})
    expect(result).toHaveLength(1)
    expect(mocks.or).not.toHaveBeenCalled()
  })

  it('skips personal scope when the only read owner is the current user', async () => {
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
    mocks.state.selectQueue = [[]]
    await listIdeas({})
    expect(mocks.or).not.toHaveBeenCalled()
  })

  it('handles a null personalScope expression', async () => {
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['owner2'] })
    const original = mocks.and.getMockImplementation()!
    let andCalls = 0
    mocks.and.mockImplementation((...items: unknown[]) => {
      andCalls += 1
      return andCalls === 1 ? null : original(...items)
    })
    mocks.state.selectQueue = [[]]
    await listIdeas({})
    expect(mocks.or).not.toHaveBeenCalled()
    mocks.and.mockImplementation(original)
  })
})

describe('getIdea', () => {
  it('returns null without a session or row', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await getIdea({ data: { id: 'idea1' } })).toBeNull()

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'], keychainIds: [] })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['owner2'] })
    mocks.state.selectQueue = [[]]
    expect(await getIdea({ data: { id: 'idea1' } })).toBeNull()
  })

  it('enforces workspace and personal access rules', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws1'],
      keychainIds: ['ws1', 'owner2'],
    })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['owner2', 'owner3'],
    })

    mocks.state.selectQueue = [[row({ workspaceId: 'ws2' })]]
    expect(await getIdea({ data: { id: 'x' } })).toBeNull()

    mocks.state.selectQueue = [[row({ workspaceId: 'ws1', isEncrypted: 1 })]]
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws1'],
      keychainIds: [],
    })
    expect(await getIdea({ data: { id: 'x' } })).toBeNull()

    mocks.state.selectQueue = [[row({ userId: 'owner4' })]]
    expect(await getIdea({ data: { id: 'x' } })).toBeNull()

    mocks.getWorkspaceCapabilities.mockResolvedValue({
      readIds: ['ws1'],
      keychainIds: ['ws1', 'owner2'],
    })
    mocks.state.selectQueue = [[row({ userId: 'owner3', isEncrypted: 1 })]]
    expect(await getIdea({ data: { id: 'x' } })).toBeNull()

    mocks.state.selectQueue = [[row({ userId: 'owner2', isEncrypted: 1 })]]
    const ok = await getIdea({ data: { id: 'x' } })
    expect(ok).toMatchObject({ id: 'idea1', isEncrypted: true, tags: ['a', 'b'] })

    mocks.state.selectQueue = [[row({ workspaceId: 'ws1', isEncrypted: 1 })]]
    expect(await getIdea({ data: { id: 'x' } })).toMatchObject({ id: 'idea1' })
  })

  it('handles null personal scope expression and own personal rows', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [], keychainIds: [] })
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
    mocks.state.selectQueue = [[row()]]
    expect(await getIdea({ data: { id: 'x' } })).toMatchObject({ id: 'idea1' })
    expect(mocks.or).not.toHaveBeenCalled()

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['owner2'] })
    const original = mocks.and.getMockImplementation()!
    let andCalls = 0
    mocks.and.mockImplementation((...items: unknown[]) => {
      andCalls += 1
      return andCalls === 1 ? null : original(...items)
    })
    mocks.state.selectQueue = [[row()]]
    expect(await getIdea({ data: { id: 'x' } })).toMatchObject({ id: 'idea1' })
    mocks.and.mockImplementation(original)

    // A workspace row can also return through personal scope logic when null.
    mocks.and.mockImplementation((...items: unknown[]) => {
      andCalls += 1
      return andCalls === 1 ? null : original(...items)
    })
    mocks.state.selectQueue = [[row({ workspaceId: 'ws1' })]]
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [], keychainIds: [] })
    expect(await getIdea({ data: { id: 'x' } })).toBeNull()
  })
})

describe('createIdea', () => {
  it('validates auth and payloads', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(createIdea({ data: { title: 'x' } })).rejects.toThrow('Sign in to create an idea')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    await expect(createIdea({ data: { title: '  ', content: '  ' } })).rejects.toThrow(
      'Add a title or some content first',
    )

    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(
      createIdea({ data: { title: 'x', workspaceId: 'ws1' } }),
    ).rejects.toThrow('You do not have access to that workspace')
  })

  it('creates a personal idea using title derived from content and normalizes tags', async () => {
    mocks.state.insertQueue = [undefined]
    const result = await createIdea({
      data: {
        content: 'First line title\nsecond line',
        tags: [' a ', 3, 'b', '', 'x'.repeat(50)],
        isPinned: true,
      },
    })
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'newid',
      userId: 'u1',
      title: 'First line title',
      content: 'First line title\nsecond line',
      isPinned: true,
      isPublic: false,
      isWorkspace: false,
      workspaceId: null,
    })
    expect(JSON.parse(String(mocks.state.inserts[0].values.tags))).toEqual([
      'a',
      'b',
      'x'.repeat(40),
    ])
    expect(result).toMatchObject({
      id: 'newid',
      title: 'First line title',
      tags: ['a', 'b', 'x'.repeat(40)],
      summary: null,
      isLocked: false,
      isEncrypted: false,
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'note',
      'created',
      'newid',
      expect.any(Object),
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'create', rowId: 'newid' }),
    )
  })

  it('normalizes non-array tags and uses explicit title/id/workspace', async () => {
    mocks.state.selectQueue = [[], [{ id: 'join1' }]]
    mocks.state.insertQueue = [undefined]
    const result = await createIdea({
      data: {
        id: 'custom',
        title: '  Title  ',
        content: 'Body',
        tags: 'bad' as unknown as string[],
        isPublic: true,
        workspaceId: 'ws1',
      },
    })
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'custom',
      title: 'Title',
      tags: '[]',
      isPublic: true,
      isPublished: true,
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(result).toMatchObject({ id: 'custom', isPublic: true, workspaceId: 'ws1' })
    expect(mocks.state.inserts).toHaveLength(1)
  })

  it('creates the workspace join when missing', async () => {
    mocks.state.selectQueue = [[]]
    mocks.state.insertQueue = [undefined, undefined]
    await createIdea({ data: { title: 'x', workspaceId: 'ws1' } })
    expect(mocks.state.inserts).toHaveLength(2)
    expect(mocks.state.inserts[1]).toMatchObject({
      values: {
        id: 'newid',
        workspaceId: 'ws1',
        entityKind: 'note',
        entityId: 'newid',
        userId: 'u1',
      },
    })
  })

  it('handles existing idea access and conflict rules', async () => {
    // existing owned by another user
    mocks.state.selectQueue = [[existingRow({ userId: 'u2' })]]
    await expect(createIdea({ data: { id: 'idea1', title: 'x' } })).rejects.toThrow(
      'Idea not found',
    )

    // workspace access denied
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1' })]]
    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(createIdea({ data: { id: 'idea1', title: 'x' } })).rejects.toThrow(
      'You do not have access to this idea',
    )
    mocks.canWriteToWorkspace.mockResolvedValue(true)

    // trashed conflict
    mocks.state.selectQueue = [[existingRow({ isTrashed: true })]]
    expect(await createIdea({ data: { id: 'idea1', title: 'x' } })).toEqual({
      __conflict: true,
      id: 'idea1',
      reason: 'trashed',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    // deletedAt conflict
    mocks.state.selectQueue = [[existingRow({ deletedAt: '2026-01-01T00:00:00.000Z' })]]
    expect(await createIdea({ data: { id: 'idea1', title: 'x' } })).toMatchObject({
      reason: 'trashed',
    })

    // successful update of existing idea
    mocks.state.selectQueue = [[existingRow()]]
    mocks.state.updateQueue = [undefined]
    const updated = await createIdea({
      data: { id: 'idea1', title: 'Updated', content: 'new', workspaceId: null },
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      title: 'Updated',
      content: 'new',
      isWorkspace: false,
      workspaceId: null,
    })
    expect(updated).toMatchObject({
      id: 'idea1',
      title: 'Updated',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'note',
      'updated',
      'idea1',
      expect.any(Object),
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update' }),
    )
  })

  it('updates an existing workspace idea with an existing join', async () => {
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1' })], [{ id: 'join1' }]]
    mocks.state.updateQueue = [undefined]
    const updated = await createIdea({
      data: { id: 'idea1', title: 'Updated', tags: ['tag'], workspaceId: 'ws1' },
    })
    expect(updated).toMatchObject({ id: 'idea1', workspaceId: 'ws1', tags: ['tag'] })
    expect(mocks.state.inserts).toHaveLength(0)
  })

  it('updates an existing trashed workspace idea after access check', async () => {
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1', isTrashed: true })]]
    expect(await createIdea({ data: { id: 'idea1', title: 'x', workspaceId: null } })).toMatchObject({
      reason: 'trashed',
    })
  })
})

describe('updateIdea', () => {
  it('validates auth and existing rows', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(updateIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'Sign in to update an idea',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[]]
    await expect(updateIdea({ data: { id: 'idea1' } })).rejects.toThrow('Idea not found')
  })

  it('enforces workspace and personal write access', async () => {
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1' })]]
    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(updateIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'You do not have access to this idea',
    )

    mocks.canWriteToWorkspace.mockResolvedValue(true)
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1', isEncrypted: true })]]
    mocks.canUseWorkspaceKeychain.mockResolvedValue(false)
    await expect(updateIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'You do not have access to this idea',
    )

    mocks.canUseWorkspaceKeychain.mockResolvedValue(true)
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1', isEncrypted: true })]]
    mocks.state.updateQueue = [undefined]
    expect(await updateIdea({ data: { id: 'idea1' } })).toMatchObject({ id: 'idea1' })

    // personal row owned by someone else
    mocks.state.selectQueue = [[existingRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
    mocks.state.updateQueue = [undefined]
    expect(await updateIdea({ data: { id: 'idea1' } })).toMatchObject({ id: 'idea1' })

    mocks.state.selectQueue = [[existingRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(updateIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'You do not have access to this idea',
    )
  })

  it('returns conflicts for trashed, deleted, and stale rows', async () => {
    mocks.state.selectQueue = [[existingRow({ isTrashed: true })]]
    expect(await updateIdea({ data: { id: 'idea1', expectedUpdatedAt: null } })).toMatchObject({
      reason: 'trashed',
    })

    mocks.state.selectQueue = [[existingRow({ deletedAt: 'x' })]]
    expect(await updateIdea({ data: { id: 'idea1' } })).toMatchObject({ reason: 'trashed' })

    mocks.state.selectQueue = [[existingRow()]]
    mocks.isStaleExpected.mockReturnValue(true)
    expect(await updateIdea({ data: { id: 'idea1', expectedUpdatedAt: 'old' } })).toMatchObject({
      reason: 'stale',
    })
    expect(mocks.isStaleExpected).toHaveBeenCalledWith('old', '2026-01-01T00:00:00.000Z')
  })

  it('applies patches to unlocked content and publishes', async () => {
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1' })]]
    mocks.state.updateQueue = [undefined]
    await updateIdea({
      data: {
        id: 'idea1',
        title: '  New title  ',
        content: 'New content',
        isPinned: true,
        isPublic: true,
        tags: [' t ', ''],
      },
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      title: 'New title',
      content: 'New content',
      isPinned: true,
      isPublic: true,
      isPublished: true,
      tags: '["t"]',
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'note',
      'updated',
      'idea1',
      expect.objectContaining({ id: 'idea1', title: 'New title' }),
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'idea', action: 'update', workspaceId: 'ws1' }),
    )
  })

  it('skips content patch for encrypted or locked rows and handles partial input', async () => {
    for (const locked of [{ isEncrypted: true }, { isLocked: true }]) {
      mocks.state.selectQueue = [[existingRow(locked)]]
      mocks.state.updateQueue = [undefined]
      await updateIdea({
        data: {
          id: 'idea1',
          title: 'Ignored',
          content: 'Ignored',
          isPinned: false,
          isPublic: false,
          tags: 'not-array' as unknown as string[],
        },
      })
      expect(mocks.state.updates.at(-1)!.values).not.toHaveProperty('title')
      expect(mocks.state.updates.at(-1)!.values).not.toHaveProperty('content')
      expect(mocks.state.updates.at(-1)!.values).toMatchObject({
        isPinned: false,
        isPublic: false,
        isPublished: false,
      })
      expect(mocks.state.updates.at(-1)!.values).not.toHaveProperty('tags')
    }

    mocks.state.selectQueue = [[existingRow()]]
    mocks.state.updateQueue = [undefined]
    await updateIdea({ data: { id: 'idea1' } })
    expect(mocks.state.updates.at(-1)!.values).not.toHaveProperty('isPinned')
    expect(mocks.state.updates.at(-1)!.values).not.toHaveProperty('tags')
    expect(mocks.state.updates.at(-1)!.values).not.toHaveProperty('isPublic')
  })

  it('parses expectedUpdatedAt validator through sync guard', async () => {
    mocks.state.selectQueue = [[existingRow()]]
    mocks.state.updateQueue = [undefined]
    await updateIdea({ data: { id: 'idea1', expectedUpdatedAt: ' 2026 ' } })
    expect(mocks.parseExpectedUpdatedAt).toHaveBeenCalledWith(' 2026 ')
    expect(mocks.isStaleExpected).toHaveBeenCalledWith(' 2026 ', '2026-01-01T00:00:00.000Z')
  })
})

describe('deleteIdea', () => {
  it('validates auth, id, and existing rows', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(deleteIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'Sign in to delete an idea',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    await expect(deleteIdea({ data: { id: '' } })).rejects.toThrow('Missing idea id')

    mocks.state.selectQueue = [[]]
    await expect(deleteIdea({ data: { id: 'idea1' } })).rejects.toThrow('Idea not found')
  })

  it('enforces workspace and personal write access', async () => {
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1' })]]
    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(deleteIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'You do not have access to this idea',
    )

    mocks.canWriteToWorkspace.mockResolvedValue(true)
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1', isEncrypted: true })]]
    mocks.canUseWorkspaceKeychain.mockResolvedValue(false)
    await expect(deleteIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'You do not have access to this idea',
    )

    mocks.canUseWorkspaceKeychain.mockResolvedValue(true)
    mocks.state.selectQueue = [[existingRow({ workspaceId: 'ws1', isEncrypted: true })]]
    mocks.state.updateQueue = [undefined]
    expect(await deleteIdea({ data: { id: 'idea1' } })).toMatchObject({ id: 'idea1' })

    mocks.state.selectQueue = [[existingRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(false)
    await expect(deleteIdea({ data: { id: 'idea1' } })).rejects.toThrow(
      'You do not have access to this idea',
    )

    mocks.state.selectQueue = [[existingRow({ userId: 'u2' })]]
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
    mocks.state.updateQueue = [undefined]
    expect(await deleteIdea({ data: { id: 'idea1', expectedUpdatedAt: null } })).toMatchObject({
      id: 'idea1',
    })
  })

  it('returns unchanged and conflict responses for trashed and stale rows', async () => {
    mocks.state.selectQueue = [[existingRow({ isTrashed: true })]]
    expect(await deleteIdea({ data: { id: 'idea1' } })).toEqual({
      id: 'idea1',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    mocks.state.selectQueue = [[existingRow({ deletedAt: 'x' })]]
    expect(await deleteIdea({ data: { id: 'idea1' } })).toEqual({
      id: 'idea1',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    mocks.state.selectQueue = [[existingRow()]]
    mocks.isStaleExpected.mockReturnValue(true)
    expect(await deleteIdea({ data: { id: 'idea1', expectedUpdatedAt: 'old' } })).toMatchObject({
      reason: 'stale',
    })
  })

  it('trashes a personal idea and emits events', async () => {
    mocks.state.selectQueue = [[existingRow()]]
    mocks.state.updateQueue = [undefined]
    const result = await deleteIdea({ data: { id: 'idea1', expectedUpdatedAt: 'ok' } })
    expect(result).toMatchObject({ id: 'idea1' })
    expect(mocks.state.updates[0].values).toMatchObject({
      isTrashed: true,
      deletedAt: expect.any(String),
      updatedAt: expect.any(String),
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'note',
      'deleted',
      'idea1',
      { id: 'idea1', isTrashed: true },
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'idea', action: 'delete', rowId: 'idea1' }),
    )
  })
})
