import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const col = (name: string) => ({ col: name })
  const schema = {
    comments: {
      id: col('comments.id'),
      content: col('comments.content'),
      createdAt: col('comments.createdAt'),
      userId: col('comments.userId'),
      resourceId: col('comments.resourceId'),
      noteId: col('comments.noteId'),
      targetId: col('comments.targetId'),
      resourceType: col('comments.resourceType'),
      targetType: col('comments.targetType'),
      isTrash: col('comments.isTrash'),
    },
    agenticSessions: {
      id: col('agenticSessions.id'),
      userId: col('agenticSessions.userId'),
      sessionTitle: col('agenticSessions.sessionTitle'),
      isPublic: col('agenticSessions.isPublic'),
      isGuest: col('agenticSessions.isGuest'),
    },
    events: {
      id: col('events.id'),
      creatorId: col('events.creatorId'),
      title: col('events.title'),
      isPublic: col('events.isPublic'),
      isDeleted: col('events.isDeleted'),
      isTrash: col('events.isTrash'),
    },
    forms: {
      id: col('forms.id'),
      userId: col('forms.userId'),
      title: col('forms.title'),
      isPublic: col('forms.isPublic'),
      isPublished: col('forms.isPublished'),
      isTrash: col('forms.isTrash'),
    },
    goals: {
      id: col('goals.id'),
      userId: col('goals.userId'),
      title: col('goals.title'),
      metadata: col('goals.metadata'),
      isTrashed: col('goals.isTrashed'),
    },
    ideas: {
      id: col('ideas.id'),
      userId: col('ideas.userId'),
      title: col('ideas.title'),
      isPublished: col('ideas.isPublished'),
      isPublic: col('ideas.isPublic'),
      isTrashed: col('ideas.isTrashed'),
    },
    profiles: {
      userId: col('profiles.userId'),
      username: col('profiles.username'),
    },
    totpSecrets: {
      id: col('totpSecrets.id'),
      userId: col('totpSecrets.userId'),
      account: col('totpSecrets.account'),
      metadata: col('totpSecrets.metadata'),
    },
    user: {
      id: col('user.id'),
      name: col('user.name'),
      username: col('user.username'),
    },
    vaultItems: {
      id: col('vaultItems.id'),
      userId: col('vaultItems.userId'),
      title: col('vaultItems.title'),
      metadata: col('vaultItems.metadata'),
      isTrashed: col('vaultItems.isTrashed'),
    },
    workflows: {
      id: col('workflows.id'),
      ownerId: col('workflows.ownerId'),
      name: col('workflows.name'),
      isPublic: col('workflows.isPublic'),
    },
  }
  return {
    schema,
    ulid: vi.fn(() => 'comment-1'),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    isNull: vi.fn((column: unknown) => ({ op: 'isNull', column })),
    asc: vi.fn((column: unknown) => ({ op: 'asc', column })),
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
    select: vi.fn(),
    selectQueue: [] as unknown[],
    selectCalls: [] as Array<{ fields: unknown; table: unknown; joins: unknown[] }>,
    insert: vi.fn(),
    insertCalls: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    createNotification: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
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
  isNull: mocks.isNull,
  or: mocks.or,
}))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, insert: mocks.insert },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./notifications-send', () => ({
  createNotification: mocks.createNotification,
}))

import {
  addNoteComment,
  addObjectComment,
  listNoteComments,
  listObjectComments,
} from './comments'

const callServerFn = async (fn: unknown, data?: unknown) => {
  const wrapped = fn as (options?: { data?: unknown }) => Promise<unknown>
  return data === undefined ? wrapped() : wrapped({ data })
}

const queue = (...rows: unknown[][]) => {
  mocks.selectQueue.push(...rows)
}

const commentRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'c1',
  content: 'hello',
  createdAt: '2026-01-01',
  authorName: 'Ada',
  authorHandle: 'ada',
  accountHandle: 'ada-account',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-05-01T02:03:04.000Z'))
  mocks.selectQueue = []
  mocks.selectCalls = []
  mocks.insertCalls = []
  mocks.ulid.mockReturnValue('comment-1')
  mocks.getSession.mockResolvedValue(null)
  mocks.createNotification.mockResolvedValue(undefined)
  mocks.select.mockImplementation((fields: unknown) => {
    const call = { fields, table: null as unknown, joins: [] as unknown[] }
    mocks.selectCalls.push(call)
    const next = mocks.selectQueue.shift() ?? []
    const rows = Array.isArray(next) ? next : [next]
    const chain: Record<string, unknown> = {
      from: vi.fn((table: unknown) => {
        call.table = table
        return chain
      }),
      leftJoin: vi.fn((table: unknown) => {
        call.joins.push(table)
        return chain
      }),
      where: vi.fn(() => chain),
      orderBy: vi.fn(() => chain),
      limit: vi.fn(async () => rows),
    }
    return chain
  })
  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      mocks.insertCalls.push({ table, values })
    }),
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('listNoteComments', () => {
  it('returns no comments when the note is missing or inaccessible', async () => {
    queue([])
    await expect(callServerFn(listNoteComments, { noteId: 'n1' })).resolves.toEqual([])

    // private note, signed out
    queue([{ ownerId: 'u1', isPublished: false, isPublic: false }])
    await expect(callServerFn(listNoteComments, { noteId: 'n1' })).resolves.toEqual([])

    // private note, signed in as another user
    mocks.getSession.mockResolvedValue({ user: { id: 'u2', name: 'Two' } })
    queue([{ ownerId: 'u1', isPublished: false, isPublic: false }])
    await expect(callServerFn(listNoteComments, { noteId: 42 })).resolves.toEqual([])
  })

  it('reads public, published, and owner-visible notes and maps comment fallbacks', async () => {
    queue(
      [{ ownerId: 'u1', isPublished: true, isPublic: false }],
      [
        commentRow(),
        commentRow({ authorName: null, authorHandle: null, accountHandle: 'acct' }),
        commentRow({ authorName: null, authorHandle: null, accountHandle: null, content: null, createdAt: null }),
      ],
    )
    await expect(callServerFn(listNoteComments, { noteId: 'n1' })).resolves.toEqual([
      {
        id: 'c1',
        author: 'Ada',
        authorUsername: 'ada',
        content: 'hello',
        createdAt: '2026-01-01',
      },
      {
        id: 'c1',
        author: 'Someone',
        authorUsername: 'acct',
        content: 'hello',
        createdAt: '2026-01-01',
      },
      {
        id: 'c1',
        author: 'Someone',
        authorUsername: null,
        content: '',
        createdAt: '',
      },
    ])
    expect(mocks.selectCalls[1]!.joins).toHaveLength(2)

    queue(
      [{ ownerId: 'u1', isPublished: false, isPublic: true }],
      [commentRow()],
    )
    await expect(callServerFn(listNoteComments, { noteId: 'n2' })).resolves.toHaveLength(1)

    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'One' } })
    queue(
      [{ ownerId: 'u1', isPublished: false, isPublic: false }],
      [commentRow()],
    )
    await expect(callServerFn(listNoteComments, { noteId: 'n3' })).resolves.toHaveLength(1)
  })
})

describe('addNoteComment', () => {
  it('validates sign-in, content, and access', async () => {
    await expect(callServerFn(addNoteComment, { noteId: 'n1', content: 'hi' })).rejects.toThrow(
      'Sign in to comment',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    await expect(callServerFn(addNoteComment, { noteId: 'n1' })).rejects.toThrow(
      'Write a comment first',
    )
    await expect(
      callServerFn(addNoteComment, { noteId: 'n1', content: '   ' }),
    ).rejects.toThrow('Write a comment first')

    queue([])
    await expect(
      callServerFn(addNoteComment, { noteId: 'n1', content: 'hi' }),
    ).rejects.toThrow('This note is not open for comments')
  })

  it('inserts the note comment and notifies the owner', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    queue(
      [{ ownerId: 'u1', isPublished: true, isPublic: false }],
      [{ userId: 'u1', title: 'Note title' }],
    )
    const result = await callServerFn(addNoteComment, { noteId: 'n1', content: '  hi  ' })
    expect(result).toEqual({ id: 'comment-1', createdAt: '2026-05-01T02:03:04.000Z' })
    expect(mocks.insertCalls[0]).toEqual({
      table: mocks.schema.comments,
      values: {
        id: 'comment-1',
        targetId: 'n1',
        targetType: 'note',
        noteId: 'n1',
        resourceId: 'n1',
        resourceType: 'note',
        userId: 'u1',
        content: 'hi',
        isPublic: true,
        isGuest: false,
        isTrash: false,
        createdAt: '2026-05-01T02:03:04.000Z',
        updatedAt: '2026-05-01T02:03:04.000Z',
      },
    })
    expect(mocks.createNotification).toHaveBeenCalledWith({
      userId: 'u1',
      originatorId: 'u1',
      title: 'New comment from Ada',
      body: 'Note title: hi',
      type: 'note',
      pointer: 'note:n1',
    })
  })

  it('truncates long comments and ignores notification failures', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    mocks.createNotification.mockRejectedValue(new Error('notify failed'))
    queue(
      [{ ownerId: 'u1', isPublished: false, isPublic: false }],
      [{ userId: 'u1', title: 'Note' }],
    )
    await expect(
      callServerFn(addNoteComment, { noteId: 'n1', content: 'a'.repeat(10050) }),
    ).resolves.toEqual({ id: 'comment-1', createdAt: '2026-05-01T02:03:04.000Z' })
    expect(mocks.insertCalls[0]!.values.content).toHaveLength(10000)
  })
})

describe('listObjectComments', () => {
  const targetMatrix: Array<{
    targetType: string
    resolvedType: string
    row: Record<string, unknown>
    sharedRows: Record<string, unknown>[]
    missingRows?: Record<string, unknown>[][]
    privateOwnerRows?: Record<string, unknown>[][]
  }> = [
    {
      targetType: 'vault',
      resolvedType: 'vault',
      row: { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
      sharedRows: [
        { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
        { ownerId: 'u1', metadata: JSON.stringify({ isGuest: true }) },
      ],
      missingRows: [[]],
      privateOwnerRows: [
        { ownerId: 'u1', metadata: null },
        { ownerId: 'u1', metadata: 'not-json' },
        { ownerId: 'u1', metadata: JSON.stringify(null) },
        { ownerId: 'u1', metadata: JSON.stringify({ isPublic: false }) },
      ],
    },
    {
      targetType: 'totp',
      resolvedType: 'totp',
      row: { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
      sharedRows: [
        { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
        { ownerId: 'u1', metadata: JSON.stringify({ isGuest: true }) },
      ],
      missingRows: [[]],
      privateOwnerRows: [
        { ownerId: 'u1', metadata: null },
        { ownerId: 'u1', metadata: 'bad' },
        { ownerId: 'u1', metadata: JSON.stringify('str') },
      ],
    },
    {
      targetType: 'form',
      resolvedType: 'form',
      row: { ownerId: 'u1', isPublic: false, isPublished: true },
      sharedRows: [
        { ownerId: 'u1', isPublic: true, isPublished: false },
        { ownerId: 'u1', isPublic: false, isPublished: true },
      ],
      missingRows: [[]],
      privateOwnerRows: [{ ownerId: 'u1', isPublic: false, isPublished: false }],
    },
    {
      targetType: 'agent_session',
      resolvedType: 'agent_session',
      row: { ownerId: 'u1', isPublic: false, isGuest: true },
      sharedRows: [
        { ownerId: 'u1', isPublic: true, isGuest: false },
        { ownerId: 'u1', isPublic: false, isGuest: true },
      ],
      missingRows: [[]],
      privateOwnerRows: [{ ownerId: 'u1', isPublic: false, isGuest: false }],
    },
    {
      targetType: 'flow',
      resolvedType: 'flow',
      row: { ownerId: 'u1', isPublic: true },
      sharedRows: [{ ownerId: 'u1', isPublic: true }],
      missingRows: [[]],
      privateOwnerRows: [{ ownerId: 'u1', isPublic: false }],
    },
    {
      targetType: 'event',
      resolvedType: 'event',
      row: { ownerId: 'u1', isPublic: true },
      sharedRows: [{ ownerId: 'u1', isPublic: true }],
      missingRows: [[]],
      privateOwnerRows: [{ ownerId: 'u1', isPublic: false }],
    },
    {
      targetType: 'goal',
      resolvedType: 'goal',
      row: { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
      sharedRows: [{ ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) }],
      missingRows: [[]],
      privateOwnerRows: [
        { ownerId: 'u1', metadata: null },
        { ownerId: 'u1', metadata: 'bad-json' },
        { ownerId: 'u1', metadata: JSON.stringify(null) },
        { ownerId: 'u1', metadata: JSON.stringify('string') },
        { ownerId: 'u1', metadata: JSON.stringify({ isPublic: false }) },
      ],
    },
    {
      targetType: 'unknown',
      resolvedType: 'goal',
      row: { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
      sharedRows: [{ ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) }],
    },
  ]

  it('handles every target type access rule and comment mapping', async () => {
    for (const entry of targetMatrix) {
      mocks.getSession.mockResolvedValue(null)
      queue(entry.row, [commentRow()])
      const comments = (await callServerFn(listObjectComments, {
        targetType: entry.targetType,
        targetId: 't1',
      })) as unknown[]
      expect(comments).toHaveLength(1)
      expect(mocks.selectCalls.at(-2)!.table).toBeDefined()

      mocks.getSession.mockResolvedValue(null)
      for (const missing of entry.missingRows ?? []) {
        queue(missing)
        await expect(
          callServerFn(listObjectComments, { targetType: entry.targetType, targetId: 't1' }),
        ).resolves.toEqual([])
      }

      for (const shared of entry.sharedRows) {
        mocks.getSession.mockResolvedValue(null)
        queue(shared, [])
        await expect(
          callServerFn(listObjectComments, { targetType: entry.targetType, targetId: 't1' }),
        ).resolves.toEqual([])
      }

      // signed out cannot read private rows
      mocks.getSession.mockResolvedValue(null)
      queue({ ...entry.row, isPublic: false, isGuest: false, isPublished: false, metadata: null })
      await expect(
        callServerFn(listObjectComments, { targetType: entry.targetType, targetId: 't1' }),
      ).resolves.toEqual([])

      // wrong signed-in user
      mocks.getSession.mockResolvedValue({ user: { id: 'u2', name: 'Other' } })
      queue({ ...entry.row, isPublic: false, isGuest: false, isPublished: false, metadata: null })
      await expect(
        callServerFn(listObjectComments, { targetType: entry.targetType, targetId: 't1' }),
      ).resolves.toEqual([])

      // owner can read private rows
      mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Owner' } })
      queue({ ...entry.row, isPublic: false, isGuest: false, isPublished: false, metadata: null }, [])
      await expect(
        callServerFn(listObjectComments, { targetType: entry.targetType, targetId: 't1' }),
      ).resolves.toEqual([])

      for (const privateRow of entry.privateOwnerRows ?? []) {
        mocks.getSession.mockResolvedValue({ user: { id: 'u2', name: 'Other' } })
        queue(privateRow)
        await expect(
          callServerFn(listObjectComments, { targetType: entry.targetType, targetId: 't1' }),
        ).resolves.toEqual([])
      }
    }
  })

  it('maps comment fallbacks for object comments', async () => {
    queue(
      { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
      [commentRow({ authorHandle: null, accountHandle: null, authorName: null, content: null, createdAt: null })],
    )
    await expect(
      callServerFn(listObjectComments, { targetType: 'goal', targetId: 'g1' }),
    ).resolves.toEqual([
      { id: 'c1', author: 'Someone', authorUsername: null, content: '', createdAt: '' },
    ])
  })
})

describe('addObjectComment', () => {
  it('validates sign-in, content, and access', async () => {
    await expect(
      callServerFn(addObjectComment, { targetType: 'goal', targetId: 'g1', content: 'hi' }),
    ).rejects.toThrow('Sign in to comment')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    await expect(
      callServerFn(addObjectComment, { targetType: 'goal', targetId: 'g1' }),
    ).rejects.toThrow('Write a comment first')
    await expect(
      callServerFn(addObjectComment, {
        targetType: 'goal',
        targetId: 'g1',
        content: '   ',
      }),
    ).rejects.toThrow('Write a comment first')

    queue([])
    await expect(
      callServerFn(addObjectComment, { targetType: 'goal', targetId: 'g1', content: 'hi' }),
    ).rejects.toThrow('This item is not open for comments')
  })

  it('inserts comments and notifies owners for every target type', async () => {
    const tableByType: Record<string, unknown> = {
      note: mocks.schema.ideas,
      goal: mocks.schema.goals,
      event: mocks.schema.events,
      form: mocks.schema.forms,
      flow: mocks.schema.workflows,
      agent_session: mocks.schema.agenticSessions,
      vault: mocks.schema.vaultItems,
      totp: mocks.schema.totpSecrets,
    }
    const cases: Array<{
      targetType: string
      resolvedType: string
      readRow: Record<string, unknown>
      ownerRow: Record<string, unknown> | null
    }> = [
      {
        targetType: 'goal',
        resolvedType: 'goal',
        readRow: { ownerId: 'u1', metadata: null },
        ownerRow: { userId: 'u1', title: 'Goal title' },
      },
      {
        targetType: 'event',
        resolvedType: 'event',
        readRow: { ownerId: 'u1', isPublic: true },
        ownerRow: { userId: 'u1', title: 'Event title' },
      },
      {
        targetType: 'form',
        resolvedType: 'form',
        readRow: { ownerId: 'u1', isPublic: true, isPublished: false },
        ownerRow: { userId: 'u1', title: 'Form title' },
      },
      {
        targetType: 'flow',
        resolvedType: 'flow',
        readRow: { ownerId: 'u1', isPublic: true },
        ownerRow: { userId: 'u1', title: 'Flow title' },
      },
      {
        targetType: 'agent_session',
        resolvedType: 'agent_session',
        readRow: { ownerId: 'u1', isPublic: true, isGuest: false },
        ownerRow: { userId: 'u1', title: 'Session title' },
      },
      {
        targetType: 'vault',
        resolvedType: 'vault',
        readRow: { ownerId: 'u1', metadata: JSON.stringify({ isPublic: true }) },
        ownerRow: { userId: 'u1', title: 'Vault title' },
      },
      {
        targetType: 'totp',
        resolvedType: 'totp',
        readRow: { ownerId: 'u1', metadata: JSON.stringify({ isGuest: true }) },
        ownerRow: { userId: 'u1', title: 'TOTP title' },
      },
    ]

    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    for (const entry of cases) {
      mocks.insertCalls.length = 0
      mocks.createNotification.mockClear()
      mocks.selectCalls.length = 0
      queue(entry.readRow, entry.ownerRow ? [entry.ownerRow] : [])
      const result = await callServerFn(addObjectComment, {
        targetType: entry.targetType,
        targetId: 't1',
        content: 'hello',
      })
      expect(result).toEqual({ id: 'comment-1', createdAt: '2026-05-01T02:03:04.000Z' })
      expect(mocks.insertCalls[0]!.values).toMatchObject({
        targetType: entry.resolvedType,
        resourceType: entry.resolvedType,
        content: 'hello',
      })
      expect(mocks.selectCalls[1]!.table).toBe(tableByType[entry.resolvedType])
      expect(mocks.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: entry.resolvedType,
          pointer: `${entry.resolvedType}:t1`,
          body: `${entry.ownerRow!.title}: hello`,
        }),
      )
    }
  })

  it('skips notifications without an owner and tolerates notification failures', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    queue({ ownerId: 'u1', metadata: null }, [])
    await callServerFn(addObjectComment, { targetType: 'goal', targetId: 'g1', content: 'x' })
    expect(mocks.createNotification).not.toHaveBeenCalled()

    queue({ ownerId: 'u1', metadata: null }, [{ userId: null, title: 'T' }])
    await callServerFn(addObjectComment, { targetType: 'goal', targetId: 'g1', content: 'x' })
    expect(mocks.createNotification).not.toHaveBeenCalled()

    queue({ ownerId: 'u1', metadata: null }, [{ userId: 'u1', title: null }])
    mocks.createNotification.mockRejectedValueOnce(new Error('fail'))
    await callServerFn(addObjectComment, { targetType: 'goal', targetId: 'g1', content: 'x' })
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Shared chat: x' }),
    )
  })

  it('truncates long object comments and maps unknown target types to goals', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Ada' } })
    queue({ ownerId: 'u1', metadata: null }, [{ userId: 'u1', title: 'T' }])
    await callServerFn(addObjectComment, {
      targetType: 'anything',
      targetId: 'x1',
      content: 'b'.repeat(10050),
    })
    expect(mocks.insertCalls[0]!.values).toMatchObject({
      targetType: 'goal',
      resourceType: 'goal',
      content: 'b'.repeat(10000),
    })
  })
})
