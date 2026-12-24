import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy({ __table: name } as Record<string, unknown>, {
      get(target, column) {
        if (column === '__table') return name
        if (typeof column === 'symbol') return undefined
        const key = String(column)
        if (!(key in target)) target[key] = { table: name, column: key }
        return target[key]
      },
    })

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

  function makeChain(getEntry: () => unknown) {
    const chain: Record<string, any> = {
      from() {
        return chain
      },
      where() {
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      onConflictDoNothing() {
        return chain
      },
      set(values: Record<string, unknown>) {
        state.updates.push({ table: chain.__table, values })
        return chain
      },
      values(values: Record<string, unknown>) {
        state.inserts.push({ table: chain.__table, values })
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).catch(onRejected)
      },
    }
    return chain
  }

  return {
    state,
    createSelect: () =>
      makeChain(() => (state.selectQueue.length > 0 ? state.selectQueue.shift() : [])),
    createInsert: (table: unknown) => {
      const chain = makeChain(() =>
        state.insertQueue.length > 0 ? state.insertQueue.shift() : undefined,
      )
      chain.__table = table
      return chain
    },
    createUpdate: (table: unknown) => {
      const chain = makeChain(() =>
        state.updateQueue.length > 0 ? state.updateQueue.shift() : undefined,
      )
      chain.__table = table
      return chain
    },
    ulid: vi.fn(),
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    asc: vi.fn((left: unknown) => ({ op: 'asc', left })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    schema: {
      agenticSessionMessages: table('agenticSessionMessages'),
      agenticSessions: table('agenticSessions'),
      workspaceObjects: table('workspaceObjects'),
    },
    getSession: vi.fn(),
    buildHandoffMarkdown: vi.fn(),
    createCheckpoint: vi.fn(),
    listRecentCheckpoints: vi.fn(),
    loadOwnedSession: vi.fn(),
    normalizeCheckpointKind: vi.fn(),
    summarizeSessionCheckpoints: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    getWorkspaceCapabilities: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    conflictResult: vi.fn(),
    isStaleExpected: vi.fn(),
    parseExpectedUpdatedAt: vi.fn(),
    sanitizeToolCalls: vi.fn(),
    runWorkspaceAgent: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder: Record<string, any> = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: any }) => unknown) => {
        return (options?: unknown) =>
          handler({
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as { data: unknown }).data
                : options,
            ),
          })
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
}))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((table: unknown) => mocks.createInsert(table)),
    update: vi.fn((table: unknown) => mocks.createUpdate(table)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./agent-checkpoints', () => ({
  buildHandoffMarkdown: mocks.buildHandoffMarkdown,
  createCheckpoint: mocks.createCheckpoint,
  listRecentCheckpoints: mocks.listRecentCheckpoints,
  loadOwnedSession: mocks.loadOwnedSession,
  normalizeCheckpointKind: mocks.normalizeCheckpointKind,
  summarizeSessionCheckpoints: mocks.summarizeSessionCheckpoints,
}))
vi.mock('./workspaces', () => ({
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
}))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))
vi.mock('./sync-guard', () => ({
  conflictResult: mocks.conflictResult,
  isStaleExpected: mocks.isStaleExpected,
  parseExpectedUpdatedAt: mocks.parseExpectedUpdatedAt,
}))
vi.mock('./agent-tool-types', () => ({ sanitizeToolCalls: mocks.sanitizeToolCalls }))
vi.mock('./agent-runner', () => ({ runWorkspaceAgent: mocks.runWorkspaceAgent }))

import {
  addAgentCheckpoint,
  appendAgentAssistantMessage,
  appendAgentMessage,
  createAgentSession,
  deleteAgentSession,
  getAgentSession,
  getAgentSessionHandoff,
  getPublicAgentMessage,
  getPublicAgentSession,
  listAgentMessages,
  listAgentSessions,
  postAgentMessage,
  runAgentTurn,
  setAgentMessagePublic,
  setAgentSessionPublic,
  updateAgentSession,
} from './agents'

function pushSelect(...results: unknown[]) {
  mocks.state.selectQueue.push(...results)
}

function callFn(fn: (options: { data: any }) => unknown, data?: unknown) {
  return fn({ data })
}

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    chatHistory: '[]',
    workspaceId: null,
    projectId: null,
    isTrash: false,
    deletedAt: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function messageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'm1',
    role: 'user',
    content: 'Hello',
    source: 'kylrix-web',
    author: 'Alice',
    metadata: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function sessionListRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    sessionTitle: 'Session',
    harness: 'kylrix',
    status: 'active',
    isPinned: false,
    isPublic: false,
    workspaceId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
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
  mocks.buildHandoffMarkdown.mockReturnValue('# handoff')
  mocks.createCheckpoint.mockResolvedValue({ checkpoint: { id: 'cp-1', seq: 3 } })
  mocks.listRecentCheckpoints.mockResolvedValue([])
  mocks.loadOwnedSession.mockResolvedValue(null)
  mocks.normalizeCheckpointKind.mockImplementation((kind: unknown) =>
    kind === 'decision' || kind === 'handoff' || kind === 'note' ? kind : 'note',
  )
  mocks.summarizeSessionCheckpoints.mockResolvedValue({ brief: null })
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
  mocks.conflictResult.mockImplementation((id: string, reason: string, current?: string | null) => ({
    id,
    conflict: reason,
    currentUpdatedAt: current ?? null,
  }))
  mocks.isStaleExpected.mockImplementation(
    (expected: string | null, current: string | null) =>
      expected !== null && expected !== current,
  )
  mocks.parseExpectedUpdatedAt.mockImplementation((value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null,
  )
  mocks.sanitizeToolCalls.mockImplementation((value: unknown) =>
    Array.isArray(value) ? value : [],
  )
  mocks.runWorkspaceAgent.mockResolvedValue({
    reply: 'Agent reply',
    toolCalls: [],
    provider: 'test',
    steps: 1,
  })
})

describe('listAgentSessions', () => {
  it('returns empty without a session', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(listAgentSessions)).resolves.toEqual([])
  })

  it('filters by readable workspaces and maps fallbacks', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValueOnce({ readIds: ['ws1'] })
    pushSelect([
      sessionListRow({ id: 's1', workspaceId: null, sessionTitle: null }),
      sessionListRow({ id: 's2', workspaceId: 'ws1', isPinned: 1, isPublic: 1 }),
      sessionListRow({ id: 's3', workspaceId: 'ws2' }),
    ])
    const result = await callFn(listAgentSessions)
    expect(result).toEqual([
      {
        id: 's1',
        title: '',
        harness: 'kylrix',
        status: 'active',
        isPinned: false,
        isPublic: false,
        workspaceId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 's2',
        title: 'Session',
        harness: 'kylrix',
        status: 'active',
        isPinned: true,
        isPublic: true,
        workspaceId: 'ws1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    ])
  })
})

describe('listAgentMessages', () => {
  it('returns empty for unauthenticated or missing sessions', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])

    pushSelect([])
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])
  })

  it('maps message rows with metadata, tool calls, and public flags', async () => {
    pushSelect([sessionRow()], [], [
      messageRow({
        id: 'm1',
        content: 'First',
        metadata: JSON.stringify({
          isPublic: true,
          toolCalls: [{ id: 't1' }],
          extra: 'yes',
        }),
      }),
      messageRow({
        id: 'm2',
        content: 'Second',
        metadata: JSON.stringify({ isGuest: true }),
      }),
      messageRow({ id: 'm3', content: 'Third', metadata: 'bad-json' }),
      messageRow({ id: 'm4', content: 'Fourth', metadata: '5' }),
    ])
    const result = await callFn(listAgentMessages, { sessionId: 's1' })
    expect(result).toEqual([
      {
        id: 'm1',
        role: 'user',
        content: 'First',
        source: 'kylrix-web',
        author: 'Alice',
        createdAt: '2026-01-01T00:00:00.000Z',
        isPublic: true,
        metadata: { isPublic: true, toolCalls: [{ id: 't1' }], extra: 'yes' },
        toolCalls: [{ id: 't1' }],
      },
      {
        id: 'm2',
        role: 'user',
        content: 'Second',
        source: 'kylrix-web',
        author: 'Alice',
        createdAt: '2026-01-01T00:00:00.000Z',
        isPublic: true,
        metadata: { isGuest: true },
      },
      {
        id: 'm3',
        role: 'user',
        content: 'Third',
        source: 'kylrix-web',
        author: 'Alice',
        createdAt: '2026-01-01T00:00:00.000Z',
        isPublic: false,
        metadata: null,
      },
      {
        id: 'm4',
        role: 'user',
        content: 'Fourth',
        source: 'kylrix-web',
        author: 'Alice',
        createdAt: '2026-01-01T00:00:00.000Z',
        isPublic: false,
        metadata: null,
      },
    ])
  })

  it('falls back to chat history with role and timestamp defaults', async () => {
    pushSelect(
      [
        sessionRow({
          chatHistory: JSON.stringify([
          { role: 'user', content: 'Hi', at: '2026-01-01T01:00:00.000Z' },
          { content: 'No role' },
          { role: 'assistant', content: 5, at: 'ignored' },
        ]),
        }),
      ],
      [],
      [],
    )
    const result = await callFn(listAgentMessages, { sessionId: 's1' })
    expect(result).toEqual([
      {
        id: 'history-0',
        role: 'user',
        content: 'Hi',
        source: null,
        author: null,
        createdAt: '2026-01-01T01:00:00.000Z',
      },
      {
        id: 'history-1',
        role: 'user',
        content: 'No role',
        source: null,
        author: null,
        createdAt: null,
      },
    ])

    pushSelect([sessionRow({ chatHistory: 'bad-json' })], [], [])
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])

    pushSelect([sessionRow({ chatHistory: JSON.stringify({ nope: true }) })], [], [])
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])

    pushSelect([sessionRow({ chatHistory: null })], [], [])
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])
  })

  it('checks workspace capabilities and join rows on session lookup', async () => {
    pushSelect([sessionRow({ workspaceId: 'ws2' })])
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])

    pushSelect(
      [sessionRow({ workspaceId: null, projectId: 'ws1' })],
      [{ workspaceId: 'ws2' }],
    )
    mocks.getWorkspaceCapabilities
      .mockResolvedValueOnce({ readIds: ['ws1'] })
      .mockResolvedValueOnce({ readIds: ['ws1'] })
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])

    pushSelect([sessionRow({ workspaceId: null, projectId: null })], [{ workspaceId: 'ws1' }], [])
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
    await expect(callFn(listAgentMessages, { sessionId: 's1' })).resolves.toEqual([])
  })
})

describe('appendAgentMessage helpers', () => {
  it('appends user messages with defaults and existing session titles', async () => {
    pushSelect([sessionRow()], [], [{ sessionTitle: 'Existing' }])
    const result = await appendAgentMessage('u1', 's1', 'Hello')
    expect(result).toEqual({ id: 'new-id', createdAt: expect.any(String) })
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'new-id',
      sessionId: 's1',
      userId: 'u1',
      role: 'user',
      content: 'Hello',
      source: 'kylrix-web',
      metadata: null,
    })
    const update = mocks.state.updates[0].values
    expect(update).not.toHaveProperty('sessionTitle')
    expect(JSON.parse(String(update.chatHistory))).toEqual([
      { role: 'user', content: 'Hello', at: expect.any(String) },
    ])
  })

  it('appends assistant messages with metadata, owner override, and title seeding', async () => {
    pushSelect([sessionRow({ chatHistory: 'bad-json' })], [], [])
    await appendAgentAssistantMessage('u1', 's1', 'Reply', 'custom', { foo: 'bar' }, 'owner-2')
    expect(mocks.state.inserts[0].values).toMatchObject({
      role: 'assistant',
      content: 'Reply',
      source: 'custom',
      userId: 'u1',
      metadata: JSON.stringify({ foo: 'bar' }),
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      sessionTitle: 'Reply',
    })

    pushSelect([sessionRow()], [], [{ sessionTitle: 'Existing' }])
    await appendAgentAssistantMessage('u1', 's1', 'No metadata', 'custom', {})
    expect(mocks.state.inserts[1].values.metadata).toBeNull()

    pushSelect([sessionRow()], [], [{ sessionTitle: '' }])
    await appendAgentAssistantMessage('u1', 's1', 'Default source')
    expect(mocks.state.inserts[2].values.source).toBe('kylrix-sidekick')
    expect(mocks.state.inserts[2].values.metadata).toBeNull()
  })

  it('throws when the session is missing', async () => {
    pushSelect([])
    await expect(appendAgentMessage('u1', 'missing', 'Hello')).rejects.toThrow(
      'Session not found',
    )
  })
})

describe('postAgentMessage', () => {
  it('validates auth and content', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(postAgentMessage, { sessionId: 's1', content: 'Hi' })).rejects.toThrow(
      'Sign in to post a message',
    )
    await expect(callFn(postAgentMessage, { sessionId: 's1', content: '  ' })).rejects.toThrow(
      'Write a message first',
    )
    await expect(callFn(postAgentMessage, { sessionId: 's1' })).rejects.toThrow(
      'Write a message first',
    )
  })

  it('trims and appends the message', async () => {
    pushSelect([sessionRow()], [], [{ sessionTitle: 'Existing' }])
    await expect(
      callFn(postAgentMessage, { sessionId: 's1', content: '  Hello  ' }),
    ).resolves.toMatchObject({ id: 'new-id' })
    expect(mocks.state.inserts[0].values).toMatchObject({ content: 'Hello', role: 'user' })
  })
})

describe('runAgentTurn', () => {
  it('validates auth, content, and session ownership', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(runAgentTurn, { sessionId: 's1', content: 'Hi' })).rejects.toThrow(
      'Sign in to run Sidekick',
    )
    await expect(callFn(runAgentTurn, { sessionId: 's1', content: '' })).rejects.toThrow(
      'Write a message first',
    )
    await expect(callFn(runAgentTurn, { sessionId: 's1' })).rejects.toThrow(
      'Write a message first',
    )
    pushSelect([])
    await expect(callFn(runAgentTurn, { sessionId: 's1', content: 'Hi' })).rejects.toThrow(
      'Session not found',
    )
  })

  it('uses prior rows, explicit project workspace, and tool calls', async () => {
    const session = sessionRow({ workspaceId: null, projectId: 'wsP', chatHistory: '[]' })
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['wsP'] })
    mocks.runWorkspaceAgent.mockResolvedValueOnce({
      reply: 'Agent reply',
      toolCalls: [{ id: 'call1' }],
      provider: 'test',
      steps: 2,
    })
    pushSelect(
      [session],
      [],
      [
        { role: 'user', content: 'prev' },
        { role: 'assistant', content: 'resp' },
      ],
      [session],
      [],
      [{ sessionTitle: 'Title' }],
      [session],
      [],
      [{ sessionTitle: 'Title' }],
    )
    const result = await callFn(runAgentTurn, { sessionId: 's1', content: 'Next' })
    expect(result).toMatchObject({
      sessionId: 's1',
      reply: {
        id: 'new-id',
        role: 'assistant',
        content: 'Agent reply',
        source: 'kylrix-sidekick',
        author: null,
        metadata: {
          toolCalls: [{ id: 'call1' }],
          provider: 'test',
          steps: 2,
        },
        toolCalls: [{ id: 'call1' }],
      },
      toolCalls: [{ id: 'call1' }],
      provider: 'test',
    })
    expect(mocks.runWorkspaceAgent).toHaveBeenCalledWith({
      userId: 'u1',
      sessionId: 's1',
      workspaceId: 'wsP',
      prompt: 'Next',
      history: [
        { role: 'user', content: 'prev' },
        { role: 'assistant', content: 'resp' },
      ],
    })
  })

  it('uses chat history fallback, workspaceId, and empty tool calls', async () => {
    const session = sessionRow({
      workspaceId: 'ws1',
      chatHistory: JSON.stringify([
        { content: 'hist' },
        { role: 'assistant', content: 'reply' },
      ]),
    })
    pushSelect(
      [session],
      [],
      [],
      [session],
      [],
      [],
      [session],
      [],
      [],
    )
    const result: any = await callFn(runAgentTurn, { sessionId: 's1', content: 'Next' })
    expect(result.reply).not.toHaveProperty('toolCalls')
    expect(result.reply.metadata).toEqual({ provider: 'test', steps: 1 })
    expect(mocks.runWorkspaceAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        history: [
          { role: 'user', content: 'hist' },
          { role: 'assistant', content: 'reply' },
        ],
      }),
    )
  })

  it('uses null workspace when session has neither workspace field', async () => {
    const session = sessionRow({ workspaceId: null, projectId: null, chatHistory: '[]' })
    pushSelect([session], [], [], [session], [], [], [session], [], [])
    await callFn(runAgentTurn, { sessionId: 's1', content: 'Next' })
    expect(mocks.runWorkspaceAgent).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: null }),
    )
  })
})

describe('getAgentSession', () => {
  it('returns null when unauthenticated or missing', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(getAgentSession, { id: 's1' })).resolves.toBeNull()

    pushSelect([])
    await expect(callFn(getAgentSession, { id: 's1' })).resolves.toBeNull()
  })

  it('maps session fields', async () => {
    pushSelect([sessionListRow({ id: 's1', isPinned: 1, isPublic: 1, workspaceId: 'ws1' })])
    await expect(callFn(getAgentSession, { id: 's1' })).resolves.toEqual({
      id: 's1',
      title: 'Session',
      harness: 'kylrix',
      status: 'active',
      isPinned: true,
      isPublic: true,
      workspaceId: 'ws1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })

    pushSelect([sessionListRow({ id: 's2', sessionTitle: null })])
    await expect(callFn(getAgentSession, { id: 's2' })).resolves.toMatchObject({
      id: 's2',
      title: '',
    })
  })
})

describe('createAgentSession', () => {
  it('rejects unauthenticated users and inaccessible workspaces', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(createAgentSession, {})).rejects.toThrow(
      'Sign in to start a session',
    )
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(
      callFn(createAgentSession, { workspaceId: 'ws1' }),
    ).rejects.toThrow('You do not have access to that workspace')
  })

  it('rejects session ids owned by another account', async () => {
    pushSelect([{ userId: 'u2', isTrash: false, deletedAt: null, updatedAt: 'u' }])
    await expect(
      callFn(createAgentSession, { id: 'taken' }),
    ).rejects.toThrow('That session id already belongs to another account')
  })

  it('returns trashed conflicts with updatedAt and deletedAt fallbacks', async () => {
    pushSelect([{ userId: 'u1', isTrash: true, deletedAt: 'd', updatedAt: 'u-trash' }])
    await expect(callFn(createAgentSession, { id: 's1' })).resolves.toMatchObject({
      id: 's1',
      conflict: 'trashed',
      currentUpdatedAt: 'u-trash',
    })

    pushSelect([{ userId: 'u1', isTrash: true, deletedAt: 'd-trash', updatedAt: null }])
    await expect(callFn(createAgentSession, { id: 's1' })).resolves.toMatchObject({
      conflict: 'trashed',
      currentUpdatedAt: 'd-trash',
    })
  })

  it('creates a default session and broadcasts it', async () => {
    pushSelect([])
    const result = await callFn(createAgentSession, {})
    expect(result).toEqual({ id: 'new-id', updatedAt: expect.any(String) })
    expect(mocks.state.inserts).toHaveLength(1)
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'new-id',
      userId: 'u1',
      sessionTitle: 'New session',
      isWorkspace: false,
      workspaceId: null,
      projectId: null,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        kind: 'agent',
        rowId: 'new-id',
        action: 'create',
        tableId: 'agentic_sessions',
        payload: expect.objectContaining({
          id: 'new-id',
          title: 'New session',
          workspaceId: null,
        }),
      }),
    )
  })

  it('creates a workspace session with custom id and title', async () => {
    pushSelect([])
    const result: any = await callFn(createAgentSession, {
      id: ' custom-id ',
      title: '  My chat  ',
      workspaceId: ' ws1 ',
    })
    expect(result.id).toBe('custom-id')
    expect(mocks.state.inserts).toHaveLength(2)
    expect(mocks.state.inserts[0].values).toMatchObject({
      id: 'custom-id',
      sessionTitle: 'My chat',
      isWorkspace: true,
      workspaceId: 'ws1',
      projectId: 'ws1',
    })
    expect(mocks.state.inserts[1].values).toMatchObject({
      workspaceId: 'ws1',
      entityKind: 'agent_session',
      entityId: 'custom-id',
      userId: 'u1',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ title: 'My chat', workspaceId: 'ws1' }),
      }),
    )
  })

  it('returns existing update timestamps without broadcasting for owned sessions', async () => {
    pushSelect([{ userId: 'u1', isTrash: false, deletedAt: null, updatedAt: 'existing-updated' }])
    await expect(callFn(createAgentSession, { id: 's1' })).resolves.toEqual({
      id: 's1',
      updatedAt: 'existing-updated',
    })
    expect(mocks.broadcastRealtimeEvent).not.toHaveBeenCalled()

    pushSelect([{ userId: 'u1', isTrash: false, deletedAt: null, updatedAt: null }])
    await expect(callFn(createAgentSession, { id: 's1' })).resolves.toEqual({
      id: 's1',
      updatedAt: expect.any(String),
    })
  })
})

describe('updateAgentSession', () => {
  it('validates auth and missing sessions', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(updateAgentSession, { id: 's1' })).rejects.toThrow(
      'Sign in to update a session',
    )
    pushSelect([])
    await expect(callFn(updateAgentSession, { id: 's1' })).rejects.toThrow(
      'Session not found',
    )
  })

  it('returns trashed and stale conflicts', async () => {
    pushSelect([sessionRow({ isTrash: true, updatedAt: 'u-trash', deletedAt: 'd' })], [])
    await expect(callFn(updateAgentSession, { id: 's1' })).resolves.toMatchObject({
      conflict: 'trashed',
      currentUpdatedAt: 'u-trash',
    })

    pushSelect([sessionRow({ isTrash: true, updatedAt: null, deletedAt: 'd-trash' })], [])
    await expect(callFn(updateAgentSession, { id: 's1' })).resolves.toMatchObject({
      conflict: 'trashed',
      currentUpdatedAt: 'd-trash',
    })

    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    await expect(
      callFn(updateAgentSession, { id: 's1', expectedUpdatedAt: 'old' }),
    ).resolves.toMatchObject({ conflict: 'stale', currentUpdatedAt: 'current' })
  })

  it('updates title and pinned state and broadcasts changes', async () => {
    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    const result = await callFn(updateAgentSession, {
      id: 's1',
      title: '  New title  ',
      isPinned: true,
      expectedUpdatedAt: 'current',
    })
    expect(result).toEqual({ id: 's1', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      sessionTitle: 'New title',
      isPinned: true,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'agent',
        rowId: 's1',
        action: 'update',
        tableId: 'agentic_sessions',
        payload: expect.objectContaining({ id: 's1', title: 'New title', isPinned: true }),
      }),
    )
  })

  it('updates only timestamp for blank optional fields', async () => {
    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    await callFn(updateAgentSession, { id: 's1', title: '   ' })
    expect(mocks.state.updates[0].values).toEqual({ updatedAt: expect.any(String) })
    const broadcast = mocks.broadcastRealtimeEvent.mock.calls.at(-1)?.[0]
    expect(broadcast.payload).toEqual({ id: 's1', updatedAt: expect.any(String) })
  })
})

describe('setAgentSessionPublic', () => {
  it('validates auth, missing sessions, conflicts, and success', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      callFn(setAgentSessionPublic, { id: 's1', isPublic: true }),
    ).rejects.toThrow('Sign in to share a session')

    pushSelect([])
    await expect(
      callFn(setAgentSessionPublic, { id: 's1', isPublic: true }),
    ).rejects.toThrow('Session not found')

    pushSelect([sessionRow({ isTrash: true, updatedAt: 'u-trash' })], [])
    await expect(
      callFn(setAgentSessionPublic, { id: 's1', isPublic: true }),
    ).resolves.toMatchObject({ conflict: 'trashed', currentUpdatedAt: 'u-trash' })

    pushSelect([sessionRow({ isTrash: true, updatedAt: null, deletedAt: 'd-trash' })], [])
    await expect(
      callFn(setAgentSessionPublic, { id: 's1', isPublic: true }),
    ).resolves.toMatchObject({ conflict: 'trashed', currentUpdatedAt: 'd-trash' })

    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    await expect(
      callFn(setAgentSessionPublic, {
        id: 's1',
        isPublic: true,
        expectedUpdatedAt: 'old',
      }),
    ).resolves.toMatchObject({ conflict: 'stale', currentUpdatedAt: 'current' })

    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    const shared = await callFn(setAgentSessionPublic, {
      id: 's1',
      isPublic: true,
      expectedUpdatedAt: 'current',
    })
    expect(shared).toEqual({
      id: 's1',
      isPublic: true,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates[0].values).toMatchObject({
      isPublic: true,
      isGuest: true,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ id: 's1', isPublic: true, isGuest: true }),
      }),
    )

    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    const unshared = await callFn(setAgentSessionPublic, {
      id: 's1',
      isPublic: 'yes',
    })
    expect(unshared).toMatchObject({ isPublic: false })
    expect(mocks.state.updates[1].values).toMatchObject({
      isPublic: false,
      isGuest: false,
    })
  })
})

describe('getPublicAgentSession', () => {
  it('returns null for missing or non-public sessions', async () => {
    pushSelect([])
    await expect(callFn(getPublicAgentSession, { id: 's1' })).resolves.toBeNull()

    pushSelect([
      {
        id: 's1',
        sessionTitle: 'Hidden',
        chatHistory: '[]',
        isPublic: false,
        isGuest: false,
        createdAt: null,
        updatedAt: null,
      },
    ])
    await expect(callFn(getPublicAgentSession, { id: 's1' })).resolves.toBeNull()
  })

  it('maps public messages, filters hidden roles, and derives titles from first user message', async () => {
    pushSelect(
      [
        {
          id: 's1',
          sessionTitle: 'Ignored title',
          chatHistory: '[]',
          isPublic: false,
          isGuest: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
      [
        messageRow({
          id: 'm1',
          role: 'user',
          content: '  User question  ',
          metadata: JSON.stringify({ isPublic: true }),
        }),
        messageRow({ id: 'm2', role: 'assistant', content: 'Answer', metadata: null }),
        messageRow({ id: 'm3', role: 'system', content: 'Hidden', metadata: '{}' }),
      ],
    )
    const result = await callFn(getPublicAgentSession, { id: 's1' })
    expect(result).toEqual({
      id: 's1',
      title: 'User question',
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: '  User question  ',
          source: 'kylrix-web',
          author: 'Alice',
          createdAt: '2026-01-01T00:00:00.000Z',
          isPublic: true,
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Answer',
          source: 'kylrix-web',
          author: 'Alice',
          createdAt: '2026-01-01T00:00:00.000Z',
          isPublic: false,
        },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('falls back to chat history, session title, and default title', async () => {
    pushSelect(
      [
        {
          id: 's1',
          sessionTitle: '  Session title  ',
          chatHistory: JSON.stringify([{ role: 'assistant', content: 'Only assistant' }]),
          isPublic: true,
          isGuest: false,
          createdAt: null,
          updatedAt: null,
        },
      ],
      [],
    )
    const titleFallback = await callFn(getPublicAgentSession, { id: 's1' })
    expect(titleFallback).toEqual({
      id: 's1',
      title: 'Session title',
      messages: [
        {
          id: 'history-0',
          role: 'assistant',
          content: 'Only assistant',
          source: null,
          author: null,
          createdAt: null,
        },
      ],
      createdAt: null,
      updatedAt: null,
    })

    pushSelect(
      [
        {
          id: 's2',
          sessionTitle: null,
          chatHistory: JSON.stringify([
            { content: 'No role', at: '2026-01-01T00:00:00.000Z' },
            { role: 'assistant', content: 5 },
          ]),
          isPublic: true,
          isGuest: false,
          createdAt: null,
          updatedAt: null,
        },
      ],
      [],
    )
    const history: any = await callFn(getPublicAgentSession, { id: 's2' })
    expect(history?.title).toBe('No role')
    expect(history?.messages).toEqual([
      {
        id: 'history-0',
        role: 'user',
        content: 'No role',
        source: null,
        author: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])

    pushSelect(
      [
        {
          id: 's3',
          sessionTitle: null,
          chatHistory: JSON.stringify([{ role: 'system', content: 'Sys' }]),
          isPublic: true,
          isGuest: false,
          createdAt: null,
          updatedAt: null,
        },
      ],
      [],
    )
    const defaultTitle: any = await callFn(getPublicAgentSession, { id: 's3' })
    expect(defaultTitle?.title).toBe('Shared chat with Kylie')
    expect(defaultTitle?.messages).toEqual([])
  })
})

describe('setAgentMessagePublic', () => {
  it('validates auth, sessions, and messages', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      callFn(setAgentMessagePublic, { sessionId: 's1', messageId: 'm1', isPublic: true }),
    ).rejects.toThrow('Sign in to share a message')

    pushSelect([])
    await expect(
      callFn(setAgentMessagePublic, { sessionId: 's1', messageId: 'm1', isPublic: true }),
    ).rejects.toThrow('Session not found')

    pushSelect([sessionRow()], [], [])
    await expect(
      callFn(setAgentMessagePublic, { sessionId: 's1', messageId: 'm1', isPublic: true }),
    ).rejects.toThrow('Message not found')
  })

  it('merges metadata and persists public flags', async () => {
    pushSelect(
      [sessionRow()],
      [],
      [messageRow({ id: 'm1', metadata: JSON.stringify({ keep: true }) })],
    )
    await expect(
      callFn(setAgentMessagePublic, { sessionId: 's1', messageId: 'm1', isPublic: true }),
    ).resolves.toEqual({ messageId: 'm1', isPublic: true })
    expect(JSON.parse(String(mocks.state.updates[0].values.metadata))).toEqual({
      keep: true,
      isPublic: true,
      isGuest: true,
    })

    pushSelect(
      [sessionRow()],
      [],
      [messageRow({ id: 'm2', metadata: 'bad-json' })],
    )
    await expect(
      callFn(setAgentMessagePublic, { sessionId: 's1', messageId: 'm2', isPublic: false }),
    ).resolves.toEqual({ messageId: 'm2', isPublic: false })
    expect(JSON.parse(String(mocks.state.updates[1].values.metadata))).toEqual({
      isPublic: false,
      isGuest: false,
    })
  })
})

describe('getPublicAgentMessage', () => {
  it('returns null for malformed composite ids and missing rows', async () => {
    await expect(callFn(getPublicAgentMessage, { id: 'no-separator' })).resolves.toBeNull()
    await expect(callFn(getPublicAgentMessage, { id: '__message' })).resolves.toBeNull()
    await expect(callFn(getPublicAgentMessage, { id: 'session__' })).resolves.toBeNull()

    pushSelect([])
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toBeNull()

    pushSelect(
      [{ id: 's1', sessionTitle: 'Title', isPublic: true, isGuest: false }],
      [],
    )
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toBeNull()
  })

  it('enforces visibility rules and maps message fields', async () => {
    pushSelect(
      [{ id: 's1', sessionTitle: 'Title', isPublic: false, isGuest: false }],
      [messageRow({ id: 'm1', role: 'user', metadata: null })],
    )
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toBeNull()

    pushSelect(
      [{ id: 's1', sessionTitle: null, isPublic: false, isGuest: false }],
      [
        messageRow({
          id: 'm1',
          role: 'assistant',
          metadata: JSON.stringify({ isPublic: true }),
          author: null,
        }),
      ],
    )
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toEqual({
      sessionId: 's1',
      sessionTitle: '',
      sessionIsPublic: false,
      compositeId: 's1__m1',
      message: {
        id: 'm1',
        role: 'assistant',
        content: 'Hello',
        author: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    })

    pushSelect(
      [{ id: 's1', sessionTitle: 'Title', isPublic: false, isGuest: true }],
      [messageRow({ id: 'm1', role: 'system', metadata: null })],
    )
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toBeNull()

    pushSelect(
      [{ id: 's1', sessionTitle: 'Title', isPublic: true, isGuest: false }],
      [messageRow({ id: 'm1', role: 'user', metadata: null })],
    )
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toEqual({
      sessionId: 's1',
      sessionTitle: 'Title',
      sessionIsPublic: true,
      compositeId: 's1__m1',
      message: {
        id: 'm1',
        role: 'user',
        content: 'Hello',
        author: 'Alice',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    })

    pushSelect(
      [{ id: 's1', sessionTitle: 'Title', isPublic: false, isGuest: false }],
      [
        messageRow({
          id: 'm1',
          role: 'user',
          metadata: JSON.stringify({ isPublic: false, isGuest: true }),
        }),
      ],
    )
    await expect(callFn(getPublicAgentMessage, { id: 's1__m1' })).resolves.toMatchObject({
      message: { role: 'user' },
    })
  })
})

describe('deleteAgentSession', () => {
  it('validates auth and missing sessions', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(deleteAgentSession, { id: 's1' })).rejects.toThrow(
      'Sign in to delete a session',
    )
    pushSelect([])
    await expect(callFn(deleteAgentSession, { id: 's1' })).rejects.toThrow(
      'Session not found',
    )
  })

  it('returns trashed timestamps and stale conflicts', async () => {
    pushSelect([sessionRow({ isTrash: true, updatedAt: 'u-trash' })], [])
    await expect(callFn(deleteAgentSession, { id: 's1' })).resolves.toEqual({
      id: 's1',
      updatedAt: 'u-trash',
    })

    pushSelect([sessionRow({ isTrash: true, updatedAt: null, deletedAt: 'd-trash' })], [])
    await expect(callFn(deleteAgentSession, { id: 's1' })).resolves.toEqual({
      id: 's1',
      updatedAt: 'd-trash',
    })

    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    await expect(
      callFn(deleteAgentSession, { id: 's1', expectedUpdatedAt: 'old' }),
    ).resolves.toMatchObject({ conflict: 'stale', currentUpdatedAt: 'current' })
  })

  it('marks sessions as trash and broadcasts deletion', async () => {
    pushSelect([sessionRow({ updatedAt: 'current' })], [])
    const result = await callFn(deleteAgentSession, {
      id: 's1',
      expectedUpdatedAt: 'current',
    })
    expect(result).toEqual({ id: 's1', updatedAt: expect.any(String) })
    expect(mocks.state.updates[0].values).toMatchObject({
      isTrash: true,
      deletedAt: expect.any(String),
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'agent',
        rowId: 's1',
        action: 'delete',
        tableId: 'agentic_sessions',
      }),
    )
  })
})

describe('getAgentSessionHandoff', () => {
  it('returns null when unauthenticated or session is unavailable', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(getAgentSessionHandoff, { id: 's1' })).resolves.toBeNull()

    mocks.loadOwnedSession.mockResolvedValueOnce(null)
    await expect(callFn(getAgentSessionHandoff, { id: 's1' })).resolves.toBeNull()
  })

  it('builds handoff data from checkpoints', async () => {
    const session = { id: 's1', workspaceId: 'ws1' }
    const brief = { summary: 'Brief' }
    const checkpoints = [{ id: 'cp-1' }]
    mocks.loadOwnedSession.mockResolvedValueOnce(session)
    mocks.summarizeSessionCheckpoints.mockResolvedValueOnce({ brief })
    mocks.listRecentCheckpoints.mockResolvedValueOnce(checkpoints)
    mocks.buildHandoffMarkdown.mockReturnValueOnce('# Handoff')
    await expect(callFn(getAgentSessionHandoff, { id: 's1' })).resolves.toEqual({
      brief,
      checkpoints,
      markdown: '# Handoff',
    })
    expect(mocks.listRecentCheckpoints).toHaveBeenCalledWith('s1', 12)
    expect(mocks.buildHandoffMarkdown).toHaveBeenCalledWith({
      session,
      brief,
      checkpoints,
    })
  })
})

describe('addAgentCheckpoint', () => {
  it('validates auth, summary, and session ownership', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(callFn(addAgentCheckpoint, { id: 's1', summary: 'Did work' })).rejects.toThrow(
      'Sign in to record a checkpoint',
    )
    await expect(callFn(addAgentCheckpoint, { id: 's1', summary: '   ' })).rejects.toThrow(
      'Describe what changed first',
    )
    await expect(callFn(addAgentCheckpoint, { id: 's1' })).rejects.toThrow(
      'Describe what changed first',
    )
    mocks.loadOwnedSession.mockResolvedValueOnce(null)
    await expect(callFn(addAgentCheckpoint, { id: 's1', summary: 'Did work' })).rejects.toThrow(
      'Session not found',
    )
  })

  it('creates checkpoints with and without a next step', async () => {
    mocks.loadOwnedSession.mockResolvedValue({ id: 's1', workspaceId: 'ws1' })
    await expect(
      callFn(addAgentCheckpoint, {
        id: 's1',
        summary: '  Did work  ',
        next: '  Next step  ',
        kind: 'decision',
      }),
    ).resolves.toEqual({ id: 'cp-1', seq: 3 })
    expect(mocks.normalizeCheckpointKind).toHaveBeenCalledWith('decision')
    expect(mocks.createCheckpoint).toHaveBeenCalledWith({
      sessionId: 's1',
      userId: 'u1',
      workspaceId: 'ws1',
      kind: 'decision',
      summary: 'Did work',
      state: { next: 'Next step' },
    })

    await expect(
      callFn(addAgentCheckpoint, { id: 's1', summary: 'Summary only', next: 5, kind: 'bad' }),
    ).resolves.toEqual({ id: 'cp-1', seq: 3 })
    expect(mocks.normalizeCheckpointKind).toHaveBeenCalledWith('bad')
    expect(mocks.createCheckpoint).toHaveBeenLastCalledWith({
      sessionId: 's1',
      userId: 'u1',
      workspaceId: 'ws1',
      kind: 'note',
      summary: 'Summary only',
      state: null,
    })
  })
})
