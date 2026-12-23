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
    deleteQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deletes: [] as unknown[],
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
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      conversationMembers: table('conversationMembers'),
      conversations: table('conversations'),
      inboxChannels: table('inboxChannels'),
      messages: table('messages'),
      user: table('user'),
      workspaceMembers: table('workspaceMembers'),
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
    del: vi.fn(() => {
      const chain = makeChain(() => state.deleteQueue.shift())
      chain.where = (condition: unknown) => {
        state.deletes.push(condition)
        return chain
      }
      return chain
    }),
    getSession: vi.fn(),
    createNotification: vi.fn(),
    canWriteToWorkspace: vi.fn(),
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
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  or: mocks.or,
}))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
    delete: mocks.del,
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./notifications-send', () => ({ createNotification: mocks.createNotification }))
vi.mock('./workspaces', () => ({ canWriteToWorkspace: mocks.canWriteToWorkspace }))

import {
  createChatChannel,
  createConversation,
  deleteChatChannel,
  getChatInfo,
  listChatChannels,
  listChatMessages,
  listConversations,
  sendChatMessage,
  sendChatMessageCore,
} from './chats'

const reject = (error: unknown) => ({ __reject: error })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.deletes.length = 0
  mocks.ulid.mockReturnValue('id1')
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Alice' } })
  mocks.createNotification.mockResolvedValue(undefined)
  mocks.canWriteToWorkspace.mockResolvedValue(true)
})

describe('listConversations', () => {
  it('returns empty without auth', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listConversations({})).toEqual([])
  })

  it('lists conversations with membership filters and name fallbacks', async () => {
    mocks.state.selectQueue = [
      [{ conversationId: 'c1' }],
      [
        {
          id: 'c1',
          name: 'Named',
          title: 'Title',
          type: 'direct',
          lastMessageText: 'hi',
          lastMessageAt: 't',
          participantCount: 2,
          workspaceId: 'ws1',
        },
        {
          id: 'c2',
          name: '',
          title: 'Legacy title',
          type: 'group',
          lastMessageText: null,
          lastMessageAt: null,
          participantCount: null,
          workspaceId: null,
        },
        {
          id: 'c3',
          name: '',
          title: '',
          type: 'group',
          lastMessageText: null,
          lastMessageAt: null,
          participantCount: null,
          workspaceId: null,
        },
        {
          id: 'c4',
          name: '',
          title: '',
          type: 'direct',
          lastMessageText: null,
          lastMessageAt: null,
          participantCount: null,
          workspaceId: null,
        },
      ],
    ]
    const rows = await listConversations({})
    expect(rows.map((row) => row.name)).toEqual([
      'Named',
      'Legacy title',
      'Group chat',
      'Direct chat',
    ])
    expect(rows[0]).toMatchObject({ lastMessageText: 'hi', participantCount: 2 })
    expect(rows[1]).toMatchObject({ lastMessageText: '', participantCount: 1 })
    expect(mocks.or).toHaveBeenCalled()
    expect(mocks.desc).toHaveBeenCalled()
  })

  it('uses creator-only filter with no memberships', async () => {
    mocks.state.selectQueue = [[], []]
    expect(await listConversations({})).toEqual([])
    expect(mocks.or).not.toHaveBeenCalled()
  })
})

describe('getChatInfo', () => {
  it('handles auth, access, and missing conversations', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await getChatInfo({ data: { conversationId: 'c1' } })).toBeNull()

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[], []]
    expect(await getChatInfo({ data: { conversationId: 'c1' } })).toBeNull()

    // access through membership, but missing row
    mocks.state.selectQueue = [[{ id: 'm1' }], []]
    expect(await getChatInfo({ data: { conversationId: 'c1' } })).toBeNull()
  })

  it('maps names and participant defaults via membership or ownership', async () => {
    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ id: 'c1', name: 'N', title: 'T', type: 'group', participantCount: 3 }],
    ]
    expect(await getChatInfo({ data: { conversationId: 'c1' } })).toEqual({
      id: 'c1',
      name: 'T',
      type: 'group',
      participantCount: 3,
    })

    mocks.state.selectQueue = [
      [],
      [{ id: 'c1' }],
      [{ id: 'c2', name: 'Name', title: '', type: 'direct', participantCount: null }],
    ]
    expect(await getChatInfo({ data: { conversationId: 'c2' } })).toEqual({
      id: 'c2',
      name: 'Name',
      type: 'direct',
      participantCount: 1,
    })

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ id: 'c3', name: '', title: '', type: 'group', participantCount: null }],
    ]
    expect((await getChatInfo({ data: { conversationId: 'c3' } }))?.name).toBe('Group chat')

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ id: 'c4', name: '', title: '', type: 'direct', participantCount: null }],
    ]
    expect((await getChatInfo({ data: { conversationId: 'c4' } }))?.name).toBe('Direct chat')
  })
})

describe('chat channels', () => {
  it('lists channels with access and view defaults', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listChatChannels({ data: { conversationId: 'c1' } })).toEqual([])

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[], []]
    expect(await listChatChannels({ data: { conversationId: 'c1' } })).toEqual([])

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [
        { id: 'ch1', name: 'General', slug: 'general', kind: 'general', position: '3' },
        { id: 'ch2', name: 'Custom', slug: 'custom', kind: '', position: 'bad' },
        { id: 'ch3', name: 'Null', slug: 'null', kind: null, position: null },
      ],
    ]
    expect(await listChatChannels({ data: { conversationId: 'c1' } })).toEqual([
      { id: 'ch1', name: 'General', slug: 'general', kind: 'general', position: 3 },
      { id: 'ch2', name: 'Custom', slug: 'custom', kind: 'custom', position: 0 },
      { id: 'ch3', name: 'Null', slug: 'null', kind: 'custom', position: 0 },
    ])
    expect(mocks.asc).toHaveBeenCalledTimes(2)
  })

  it('creates channels and validates every constraint', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(createChatChannel({ data: { conversationId: 'c1', name: 'x' } })).rejects.toThrow(
      'Sign in to add a channel',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[], []]
    await expect(createChatChannel({ data: { conversationId: 'c1', name: 'x' } })).rejects.toThrow(
      'You do not have access to this chat',
    )

    // conversation missing
    mocks.state.selectQueue = [[{ id: 'm1' }], []]
    await expect(createChatChannel({ data: { conversationId: 'c1', name: 'x' } })).rejects.toThrow(
      'Chat not found',
    )

    // direct conversation
    mocks.state.selectQueue = [[{ id: 'm1' }], [{ type: 'direct' }]]
    await expect(createChatChannel({ data: { conversationId: 'c1', name: 'x' } })).rejects.toThrow(
      'Direct chats do not support channels',
    )

    const validAccess = () => [[{ id: 'm1' }], [{ type: 'group' }]]

    for (const [name, message] of [
      ['   ', 'Channel name is required'],
      ['x'.repeat(41), 'Channel name must be 40 characters or fewer'],
      ['!!!', 'Use letters or numbers for the channel name'],
      [' General ', 'That channel name is reserved'],
      ['New', 'That channel name is reserved'],
      ['all', 'That channel name is reserved'],
    ] as const) {
      mocks.state.selectQueue = validAccess()
      await expect(createChatChannel({ data: { conversationId: 'c1', name } })).rejects.toThrow(
        message,
      )
    }

    mocks.state.selectQueue = [...validAccess(), [{ id: 'x', slug: 'design' }]]
    await expect(
      createChatChannel({ data: { conversationId: 'c1', name: 'Design' } }),
    ).rejects.toThrow('Channel already exists')

    mocks.state.selectQueue = [...validAccess(), [{ id: 'x', slug: 'existing' }]]
    mocks.state.insertQueue = [undefined]
    const channel = await createChatChannel({
      data: { conversationId: 'c1', name: '  My Channel  ' },
    })
    expect(channel).toEqual({
      id: 'id1',
      name: 'My Channel',
      slug: 'my-channel',
      kind: 'custom',
      position: 2,
    })
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'id1',
      conversationId: 'c1',
      name: 'My Channel',
      slug: 'my-channel',
      kind: 'custom',
      createdBy: 'u1',
      position: 2,
    })

    // slugify trims trailing separators and truncates
    mocks.state.selectQueue = [...validAccess(), []]
    mocks.state.insertQueue = [undefined]
    const truncated = await createChatChannel({
      data: { conversationId: 'c1', name: `${'a'.repeat(20)} ${'b'.repeat(19)}` },
    })
    expect(truncated.slug).toHaveLength(32)
    expect(truncated.position).toBe(1)

    // default name from undefined input
    mocks.state.selectQueue = validAccess()
    await expect(createChatChannel({ data: { conversationId: 'c1' } })).rejects.toThrow(
      'Channel name is required',
    )
  })

  it('deletes channels and clears message channel links', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(deleteChatChannel({ data: { conversationId: 'c1', channelId: 'ch1' } })).rejects.toThrow(
      'Sign in to remove a channel',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[], []]
    await expect(deleteChatChannel({ data: { conversationId: 'c1', channelId: 'ch1' } })).rejects.toThrow(
      'You do not have access to this chat',
    )

    mocks.state.selectQueue = [[{ id: 'm1' }], []]
    await expect(deleteChatChannel({ data: { conversationId: 'c1', channelId: 'ch1' } })).rejects.toThrow(
      'Channel not found',
    )

    mocks.state.selectQueue = [[{ id: 'm1' }], [{ id: 'ch1' }]]
    mocks.state.updateQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    expect(await deleteChatChannel({ data: { conversationId: 'c1', channelId: 'ch1' } })).toEqual({
      success: true,
      channelId: 'ch1',
    })
    expect(mocks.state.updates[0].values).toEqual({ channelId: null })
    expect(mocks.state.deletes).toHaveLength(1)
  })
})

describe('listChatMessages', () => {
  it('handles auth and access', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listChatMessages({ data: { conversationId: 'c1' } })).toEqual([])

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[], []]
    expect(await listChatMessages({ data: { conversationId: 'c1' } })).toEqual([])
  })

  it('filters by channel or threads and reverses messages', async () => {
    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [
        { id: 'm2', senderId: 'u2', type: 'text', content: 'second', createdAt: 't2' },
        { id: 'm1', senderId: 'u1', type: 'text', content: null, createdAt: 't1' },
      ],
    ]
    const channelMessages = await listChatMessages({
      data: { conversationId: 'c1', channelId: 'ch1' },
    })
    expect(channelMessages).toEqual([
      { id: 'm1', senderId: 'u1', type: 'text', content: '', createdAt: 't1', mine: true },
      { id: 'm2', senderId: 'u2', type: 'text', content: 'second', createdAt: 't2', mine: false },
    ])
    expect(mocks.eq).toHaveBeenCalledWith(expect.objectContaining({ col: 'messages.channelId' }), 'ch1')

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ id: 'm3', senderId: 'u2', type: 'text', content: 'thread', createdAt: 't' }],
    ]
    await listChatMessages({ data: { conversationId: 'c1', channelId: null } })
    expect(mocks.isNull).toHaveBeenCalledWith(expect.objectContaining({ col: 'messages.channelId' }))
    expect(mocks.desc).toHaveBeenCalled()
  })
})

describe('createConversation', () => {
  const memberRow = (id: string, name = 'Bob', username: string | null = 'bob') => ({
    id,
    name,
    username,
  })

  it('validates auth, workspace access, self-chat, and direct chat limits', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(createConversation({ data: {} })).rejects.toThrow('Sign in to start a chat')

    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.canWriteToWorkspace.mockResolvedValue(false)
    await expect(createConversation({ data: { workspaceId: 'ws1' } })).rejects.toThrow(
      'You do not have access to that workspace',
    )
    mocks.canWriteToWorkspace.mockResolvedValue(true)

    await expect(createConversation({ data: { participantId: 'u1' } })).rejects.toThrow(
      'Pick someone else to chat with',
    )

    await expect(
      createConversation({ data: { type: 'direct', participantIds: ['u2', 'u3'] } }),
    ).rejects.toThrow('A direct chat is between two people')
  })

  it('validates requested participants exist and share a workspace', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [[memberRow('u2')]]
    await expect(
      createConversation({ data: { type: 'group', participantIds: ['u2', 'u3'] } }),
    ).rejects.toThrow('Someone in that list could not be found')

    // no workspace memberships -> not reachable
    mocks.state.selectQueue = [
      [memberRow('u2')],
      [{ workspaceId: null }],
    ]
    await expect(
      createConversation({ data: { type: 'group', participantIds: ['u2'] } }),
    ).rejects.toThrow('You can only message people who share a workspace with you')

    // shared workspace exists but target not in it
    mocks.state.selectQueue = [
      [memberRow('u2'), memberRow('u3')],
      [{ workspaceId: 'ws1' }],
      [{ userId: 'u2' }],
    ]
    await expect(
      createConversation({ data: { type: 'group', participantIds: ['u2', 'u3'] } }),
    ).rejects.toThrow('You can only message people who share a workspace with you')
  })

  const setupGroupSuccess = () => {
    mocks.state.selectQueue = [
      [memberRow('u2', '', null)],
      [{ workspaceId: 'ws1' }],
      [{ userId: 'u2' }],
    ]
    mocks.state.insertQueue = [undefined, undefined, undefined]
  }

  it('creates group conversations and derives names', async () => {
    await createGroupTest('', 'New group', ['u2'])
    await createGroupTest('Custom group', 'Custom group', ['u2'])
    await createGroupTest('', 'New group', [])
  })

  async function createGroupTest(name: string, expectedName: string, participantIds: string[]) {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.inserts.length = 0
    if (participantIds.length === 0) {
      mocks.state.selectQueue = []
      mocks.state.insertQueue = [undefined, undefined]
      const created = await createConversation({ data: { type: 'group', name } })
      expect(created).toEqual({ id: 'id1' })
      expect(mocks.state.inserts[0].values).toMatchObject({
        type: 'group',
        name: expectedName,
        participantCount: 1,
      })
      expect(mocks.state.inserts[1].values).toMatchObject({
        conversationId: 'id1',
        userId: 'u1',
        role: 'owner',
      })
      return
    }
    setupGroupSuccess()
    const created = await createConversation({ data: { type: 'group', name, participantIds } })
    expect(created).toEqual({ id: 'id1' })
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'id1',
      creatorId: 'u1',
      type: 'group',
      name: expectedName,
      participantCount: 2,
    })
    expect(mocks.state.inserts[1].values).toMatchObject({
      conversationId: 'id1',
      userId: 'u1',
      role: 'owner',
    })
    expect(mocks.state.inserts[2].values).toMatchObject({
      conversationId: 'id1',
      userId: 'u2',
      role: 'member',
    })
  }

  it('uses partner name or username for direct conversations', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [
      [memberRow('u2', 'Bob', 'bob')],
      [{ workspaceId: 'ws1' }],
      [{ userId: 'u2' }],
      [{ conversationId: 'c-old' }],
      [],
    ]
    mocks.state.insertQueue = [undefined, undefined, undefined]
    await createConversation({ data: { type: 'direct', participantIds: ['u2'], workspaceId: 'ws1' } })
    // first select: participant; mine memberships: []; shared skipped; partner mine memberships generated extra
    // Assert the insert uses partner name and workspace data
    expect(mocks.state.inserts[0].values).toMatchObject({
      name: 'Bob',
      isWorkspace: true,
      workspaceId: 'ws1',
    })
  })

  it('returns an existing direct conversation when found', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [
      [memberRow('u2', '', 'bobhandle')],
      [{ workspaceId: 'ws1' }],
      [{ userId: 'u2' }],
      [{ conversationId: 'c-mine' }],
      [{ conversationId: 'c-shared' }],
      [{ id: 'c-found' }],
    ]
    expect(
      await createConversation({ data: { type: 'direct', participantIds: ['u2'] } }),
    ).toEqual({ id: 'c-found' })
    expect(mocks.state.inserts).toHaveLength(0)
  })

  it('creates a direct conversation with fallback names when not found', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    // partner with no name but username
    mocks.state.selectQueue = [
      [memberRow('u2', '', 'bobhandle')],
      [{ workspaceId: 'ws1' }],
      [{ userId: 'u2' }],
      [],
    ]
    mocks.state.insertQueue = [undefined, undefined, undefined]
    mocks.state.inserts.length = 0
    await createConversation({ data: { type: 'direct', participantIds: ['u2'] } })
    expect(mocks.state.inserts[0].values).toMatchObject({ name: 'bobhandle' })

    // no partner at all, direct default
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = []
    mocks.state.insertQueue = [undefined, undefined]
    mocks.state.inserts.length = 0
    await createConversation({ data: { type: 'direct' } })
    expect(mocks.state.inserts[0].values).toMatchObject({ name: 'My notes' })

    // shared conversation ids exist but no live direct conversation found -> create new
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.state.selectQueue = [
      [memberRow('u2', '', '')],
      [{ workspaceId: 'ws1' }],
      [{ userId: 'u2' }],
      [{ conversationId: 'c-mine' }],
      [{ conversationId: 'c-shared' }],
      [],
    ]
    mocks.state.insertQueue = [undefined, undefined, undefined]
    mocks.state.inserts.length = 0
    await createConversation({ data: { type: 'direct', participantIds: ['u2'] } })
    // fallback name: partner name empty, username empty, type direct -> My notes
    expect(mocks.state.inserts[0].values.name).toBe('My notes')
  })
})

describe('sendChatMessageCore and sendChatMessage', () => {
  it('requires access and validates optional channel ids', async () => {
    mocks.state.selectQueue = [[], []]
    await expect(sendChatMessageCore('u1', 'c1', 'hi')).rejects.toThrow(
      'You do not have access to this conversation',
    )

    mocks.state.selectQueue = [[{ id: 'm1' }], []]
    await expect(sendChatMessageCore('u1', 'c1', 'hi', 'Alice', 'ch1')).rejects.toThrow(
      'Channel not found',
    )
  })

  it('inserts messages, updates conversation, and notifies other members', async () => {
    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ id: 'ch1' }],
      [{ userId: 'u1' }, { userId: 'u2' }],
      [{ title: 'Project', name: 'Fallback' }],
    ]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    const result = await sendChatMessageCore('u1', 'c1', 'hello there', 'Alice', 'ch1')
    expect(result).toEqual({ id: 'id1', createdAt: expect.any(String) })
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'id1',
      conversationId: 'c1',
      senderId: 'u1',
      type: 'text',
      content: 'hello there',
      channelId: 'ch1',
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      lastMessageId: 'id1',
      lastMessageText: 'hello there',
      lastMessageSenderId: 'u1',
    })
    expect(mocks.createNotification).toHaveBeenCalledTimes(1)
    expect(mocks.createNotification).toHaveBeenCalledWith({
      userId: 'u2',
      originatorId: 'u1',
      title: 'New message from Alice',
      body: 'Project: hello there',
      type: 'chat',
      pointer: 'chat:c1',
    })
  })

  it('uses conversation name or Chat label and truncates previews', async () => {
    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ userId: 'u2' }],
      [{ title: '', name: 'Named chat' }],
    ]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    const long = 'x'.repeat(200)
    await sendChatMessageCore('u1', 'c1', long, 'Alice', null)
    expect(mocks.state.updates[0].values.lastMessageText).toBe('x'.repeat(160))
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ body: `Named chat: ${'x'.repeat(120)}` }),
    )

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ userId: 'u2' }],
      [],
    ]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    await sendChatMessageCore('u1', 'c1', 'hi')
    expect(mocks.createNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: 'Chat: hi' }),
    )
  })

  it('ignores notification failures', async () => {
    mocks.state.selectQueue = [[{ id: 'm1' }], reject(new Error('db down'))]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    await expect(sendChatMessageCore('u1', 'c1', 'hi')).resolves.toMatchObject({ id: 'id1' })

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ userId: 'u2' }],
      [{ title: 'T', name: '' }],
    ]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    mocks.createNotification.mockRejectedValueOnce(new Error('notify fail'))
    await expect(sendChatMessageCore('u1', 'c1', 'hi')).resolves.toMatchObject({ id: 'id1' })
  })

  it('validates sendChatMessage auth/content and trims input', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(sendChatMessage({ data: { conversationId: 'c1', content: 'hi' } })).rejects.toThrow(
      'Sign in to send a message',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'u1', name: 'Alice' } })
    await expect(sendChatMessage({ data: { conversationId: 'c1' } })).rejects.toThrow(
      'Write a message first',
    )
    await expect(sendChatMessage({ data: { conversationId: 'c1', content: '   ' } })).rejects.toThrow(
      'Write a message first',
    )

    mocks.state.selectQueue = [
      [{ id: 'm1' }],
      [{ userId: 'u2' }],
      [{ title: 'T', name: '' }],
    ]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    const sent = await sendChatMessage({
      data: { conversationId: 'c1', content: '  hello  ', channelId: 'ch1' },
    })
    expect(sent).toMatchObject({ id: 'id1' })
    expect(mocks.state.inserts[0].values).toMatchObject({ content: 'hello', channelId: 'ch1' })
  })
})
