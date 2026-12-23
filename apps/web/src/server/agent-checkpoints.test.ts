import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const col = (name: string) => ({ col: name })
  const schema = {
    agenticSessionCheckpoints: {
      id: col('agenticSessionCheckpoints.id'),
      sessionId: col('agenticSessionCheckpoints.sessionId'),
      userId: col('agenticSessionCheckpoints.userId'),
      workspaceId: col('agenticSessionCheckpoints.workspaceId'),
      seq: col('agenticSessionCheckpoints.seq'),
      kind: col('agenticSessionCheckpoints.kind'),
      title: col('agenticSessionCheckpoints.title'),
      summary: col('agenticSessionCheckpoints.summary'),
      state: col('agenticSessionCheckpoints.state'),
      refs: col('agenticSessionCheckpoints.refs'),
      repo: col('agenticSessionCheckpoints.repo'),
      branch: col('agenticSessionCheckpoints.branch'),
      commitRef: col('agenticSessionCheckpoints.commitRef'),
      harness: col('agenticSessionCheckpoints.harness'),
      author: col('agenticSessionCheckpoints.author'),
      dedupeKey: col('agenticSessionCheckpoints.dedupeKey'),
      createdAt: col('agenticSessionCheckpoints.createdAt'),
      updatedAt: col('agenticSessionCheckpoints.updatedAt'),
    },
    agenticSessions: {
      id: col('agenticSessions.id'),
      userId: col('agenticSessions.userId'),
      workspaceId: col('agenticSessions.workspaceId'),
      projectId: col('agenticSessions.projectId'),
      isTrash: col('agenticSessions.isTrash'),
      metadata: col('agenticSessions.metadata'),
      sessionTitle: col('agenticSessions.sessionTitle'),
      updatedAt: col('agenticSessions.updatedAt'),
    },
    workspaceObjects: {
      workspaceId: col('workspaceObjects.workspaceId'),
      entityId: col('workspaceObjects.entityId'),
      entityKind: col('workspaceObjects.entityKind'),
    },
    workspaces: {
      id: col('workspaces.id'),
      name: col('workspaces.name'),
    },
  }

  const state = {
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    selectCalls: [] as unknown[],
  }

  const rejection = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : null

  const toPromise = (entry: unknown, fallback: unknown) => {
    const rejected = rejection(entry)
    if (rejected) return rejected
    return Promise.resolve(entry === undefined ? fallback : entry)
  }

  const makeChain = (entry: unknown, fallback: unknown) => {
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        toPromise(entry, fallback).then(resolve, reject),
      catch: (onRejected: (reason: unknown) => unknown) =>
        toPromise(entry, fallback).catch(onRejected),
    }
    return chain
  }

  const select = vi.fn((fields: unknown) => {
    state.selectCalls.push(fields)
    return makeChain(state.selectQueue.shift(), [])
  })

  const insert = vi.fn((table: unknown) => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      state.inserts.push({ table, values })
      const entry = state.insertQueue.shift()
      if (entry && typeof entry === 'object' && '__reject' in entry) {
        throw (entry as { __reject: unknown }).__reject
      }
      return entry
    }),
  }))

  const update = vi.fn((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => {
      state.updates.push({ table, values })
      const entry = state.updateQueue.shift()
      return makeChain(entry, undefined)
    }),
  }))

  return {
    schema,
    state,
    select,
    insert,
    update,
    ulid: vi.fn(() => 'cp-id'),
    getWorkspaceCapabilities: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    asc: vi.fn((column: unknown) => ({ op: 'asc', column })),
    desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    gt: vi.fn((left: unknown, right: unknown) => ({ op: 'gt', left, right })),
    sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      sql: strings.join(''),
      values,
    })),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  asc: mocks.asc,
  desc: mocks.desc,
  eq: mocks.eq,
  gt: mocks.gt,
  sql: mocks.sql,
}))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./workspaces', () => ({
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
}))

import {
  CHECKPOINT_STATE_MAX,
  CHECKPOINT_SUMMARY_MAX,
  buildHandoffMarkdown,
  createCheckpoint,
  findLatestSessionIdForRepo,
  findLatestSessionIdForWorkspace,
  getSessionBrief,
  listCheckpoints,
  listRecentCheckpoints,
  loadOwnedSession,
  normalizeCheckpointKind,
  shapeCheckpoint,
  summarizeSessionCheckpoints,
  workspaceTitleFor,
} from './agent-checkpoints'

const reject = (error: unknown) => ({ __reject: error })

const checkpointRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'cp1',
  sessionId: 's1',
  userId: 'u1',
  workspaceId: null,
  seq: 1,
  kind: 'progress',
  title: null,
  summary: 'summary',
  state: null,
  refs: null,
  repo: null,
  branch: null,
  commitRef: null,
  harness: null,
  author: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const sessionRow = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  userId: 'u1',
  workspaceId: null,
  projectId: null,
  isTrash: false,
  sessionTitle: 'Session title',
  metadata: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const briefObject = (overrides: Record<string, unknown> = {}) => ({
  version: 2,
  throughSeq: 5,
  updatedAt: '2026-01-01T00:00:00.000Z',
  summary: 'Old summary',
  status: 'active',
  next: 'Do next',
  decisions: ['Decision A'],
  open: ['Open A'],
  blockers: ['Blocker A'],
  files: ['file-a.ts'],
  repo: 'repo-a',
  branch: 'main',
  commit: 'abc123',
  harnesses: ['claude'],
  checkpointCount: 4,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.selectCalls.length = 0
  mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [] })
})

describe('shapeCheckpoint and normalization', () => {
  it('normalizes kinds case-insensitively and defaults unknown values', () => {
    for (const kind of ['progress', 'decision', 'handoff', 'milestone', 'blocker', 'note']) {
      expect(normalizeCheckpointKind(kind.toUpperCase())).toBe(kind)
    }
    expect(normalizeCheckpointKind(null)).toBe('progress')
    expect(normalizeCheckpointKind('unknown')).toBe('progress')
    expect(normalizeCheckpointKind(42)).toBe('progress')
  })

  it('shapes rows, parses state and refs variants, and coerces sequences', () => {
    const parsed = shapeCheckpoint(
      checkpointRow({
        seq: '7',
        kind: 'DECISION',
        title: 'Title',
        state: JSON.stringify({ status: 'active' }),
        refs: JSON.stringify({ goal: 'g1' }),
        repo: 'repo',
        branch: 'branch',
        commitRef: 'abc',
        harness: 'codex',
        author: 'Ada',
      }) as never,
    )
    expect(parsed).toEqual({
      id: 'cp1',
      sessionId: 's1',
      userId: 'u1',
      workspaceId: null,
      seq: 7,
      kind: 'decision',
      title: 'Title',
      summary: 'summary',
      state: { status: 'active' },
      refs: { goal: 'g1' },
      repo: 'repo',
      branch: 'branch',
      commit: 'abc',
      harness: 'codex',
      author: 'Ada',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    expect(
      shapeCheckpoint(
        checkpointRow({
          seq: 'not-a-number',
          state: { status: 'object-state' },
          refs: { ref: 1 },
          kind: 'bogus',
        }) as never,
      ),
    ).toMatchObject({
      seq: 0,
      kind: 'progress',
      state: { status: 'object-state' },
      refs: { ref: 1 },
    })

    expect(shapeCheckpoint(checkpointRow({ seq: 3, state: '', refs: 'not-json' }) as never)).toMatchObject({
      seq: 3,
      state: null,
      refs: null,
    })
    expect(shapeCheckpoint(checkpointRow({ state: '[]', refs: '123' }) as never)).toMatchObject({
      state: null,
      refs: null,
    })
    expect(shapeCheckpoint(checkpointRow({ state: 'null', refs: '{"ok":true}' }) as never)).toMatchObject({
      state: null,
      refs: { ok: true },
    })
  })
})

describe('loadOwnedSession', () => {
  it('returns null when missing and allows sessions without workspace membership', async () => {
    mocks.state.selectQueue = [[], [sessionRow()]]
    expect(await loadOwnedSession('u1', 's1')).toBeNull()

    mocks.state.selectQueue = [[sessionRow()], []]
    const row = await loadOwnedSession('u1', 's1')
    expect(row).toMatchObject({ id: 's1' })
  })

  it('checks workspace capabilities for entity fields and workspace links', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
    mocks.state.selectQueue = [[sessionRow({ workspaceId: 'ws1' })], []]
    expect(await loadOwnedSession('u1', 's1')).toMatchObject({ id: 's1' })

    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: [] })
    mocks.state.selectQueue = [[sessionRow({ projectId: 'ws2' })]]
    expect(await loadOwnedSession('u1', 's1')).toBeNull()

    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws-link'] })
    mocks.state.selectQueue = [
      [sessionRow({ workspaceId: null, projectId: null })],
      [{ workspaceId: 'ws-link' }],
    ]
    expect(await loadOwnedSession('u1', 's1')).toMatchObject({ id: 's1' })
    expect(mocks.getWorkspaceCapabilities).toHaveBeenCalledTimes(3)

    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['other'] })
    mocks.state.selectQueue = [
      [sessionRow({ workspaceId: null, projectId: null })],
      [{ workspaceId: 'ws-unreadable' }],
    ]
    expect(await loadOwnedSession('u1', 's1')).toBeNull()
  })

  it('allows readable links and rejects links that are all unreadable', async () => {
    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
    mocks.state.selectQueue = [
      [sessionRow({ workspaceId: 'ws1' })],
      [{ workspaceId: 'ws1' }, { workspaceId: 'ws2' }],
    ]
    expect(await loadOwnedSession('u1', 's1')).toMatchObject({ id: 's1' })

    mocks.getWorkspaceCapabilities.mockResolvedValue({ readIds: ['ws1'] })
    mocks.state.selectQueue = [
      [sessionRow()],
      [{ workspaceId: 'ws2' }, { workspaceId: 'ws3' }],
    ]
    expect(await loadOwnedSession('u1', 's1')).toBeNull()
  })
})

describe('listCheckpoints and listRecentCheckpoints', () => {
  it('applies default and clamped limits and optional sinceSeq filters', async () => {
    const rows = [checkpointRow({ seq: 2, kind: 'note' })]
    mocks.state.selectQueue = [rows]
    const defaults = await listCheckpoints('s1')
    expect(defaults).toHaveLength(1)
    expect(mocks.gt).not.toHaveBeenCalled()

    mocks.state.selectQueue = [rows]
    await listCheckpoints('s1', { limit: 0, sinceSeq: 0 })
    expect(mocks.gt).not.toHaveBeenCalled()

    mocks.state.selectQueue = [rows, rows]
    await listCheckpoints('s1', { limit: 9999, sinceSeq: 5 })
    await listCheckpoints('s1', { limit: -5, sinceSeq: Number.POSITIVE_INFINITY })
    expect(mocks.gt).toHaveBeenCalledTimes(1)

    mocks.state.selectQueue = [rows, rows, rows]
    await listRecentCheckpoints('s1')
    await listRecentCheckpoints('s1', 0)
    await listRecentCheckpoints('s1', 999)
    expect(mocks.state.selectCalls).toHaveLength(7)
  })

  it('reverses recent checkpoint results', async () => {
    mocks.state.selectQueue = [[checkpointRow({ seq: 4 }), checkpointRow({ seq: 2 })]]
    const rows = await listRecentCheckpoints('s1', 5)
    expect(rows.map((row) => row.seq)).toEqual([2, 4])
  })
})

describe('createCheckpoint', () => {
  it('validates summaries and state/ref sizes before inserting', async () => {
    await expect(
      createCheckpoint({ sessionId: 's1', userId: 'u1', summary: '   ' }),
    ).rejects.toThrow('summary required')
    expect(mocks.state.inserts).toHaveLength(0)

    const huge = 'x'.repeat(CHECKPOINT_STATE_MAX + 1)
    await expect(
      createCheckpoint({
        sessionId: 's1',
        userId: 'u1',
        summary: 'ok',
        state: { status: huge },
      }),
    ).rejects.toThrow('checkpoint state too large')
    await expect(
      createCheckpoint({
        sessionId: 's1',
        userId: 'u1',
        summary: 'ok',
        refs: { big: huge },
      }),
    ).rejects.toThrow('checkpoint refs too large')
  })

  it('truncates fields, allocates the next sequence, and updates the session', async () => {
    const longSummary = 's'.repeat(CHECKPOINT_SUMMARY_MAX + 10)
    mocks.state.selectQueue = [[{ next: '4' }]]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    const result = await createCheckpoint({
      sessionId: 's1',
      userId: 'u1',
      workspaceId: 'ws1',
      kind: 'HANDOFF',
      title: 't'.repeat(250),
      summary: longSummary,
      state: { status: 'active' },
      refs: { idea: 'i1' },
      repo: 'r'.repeat(350),
      branch: 'b'.repeat(250),
      commit: 'c'.repeat(150),
      harness: 'h'.repeat(100),
      author: 'a'.repeat(150),
    })
    expect(result.deduped).toBe(false)
    expect(result.checkpoint).toMatchObject({
      id: 'cp-id',
      seq: 4,
      kind: 'handoff',
      title: 't'.repeat(200),
      summary: longSummary.slice(0, CHECKPOINT_SUMMARY_MAX),
      workspaceId: 'ws1',
      repo: 'r'.repeat(300),
      branch: 'b'.repeat(200),
      commit: 'c'.repeat(100),
      harness: 'h'.repeat(64),
      author: 'a'.repeat(120),
      state: { status: 'active' },
      refs: { idea: 'i1' },
    })
    expect(mocks.state.inserts[0]!.values).toMatchObject({
      kind: 'handoff',
      workspaceId: 'ws1',
    })
    expect(mocks.state.updates).toHaveLength(1)
  })

  it('defaults optional fields and missing sequence rows', async () => {
    mocks.state.selectQueue = [[]]
    mocks.state.insertQueue = [undefined]
    mocks.state.updateQueue = [undefined]
    const result = await createCheckpoint({
      sessionId: 's1',
      userId: 'u1',
      summary: 'plain',
      state: null,
      refs: null,
      title: '',
      repo: '',
      branch: '',
      commit: '',
      harness: '',
      author: '',
    })
    expect(result.checkpoint).toMatchObject({
      seq: 1,
      kind: 'progress',
      title: null,
      workspaceId: null,
      repo: null,
      branch: null,
      commit: null,
      harness: null,
      author: null,
      state: null,
      refs: null,
    })
  })

  it('returns existing deduplicated checkpoints before insert', async () => {
    mocks.state.selectQueue = [[checkpointRow({ id: 'existing', seq: 2 })]]
    const result = await createCheckpoint({
      sessionId: 's1',
      userId: 'u1',
      summary: 'dedupe me',
      dedupeKey: 'k'.repeat(250),
    })
    expect(result).toMatchObject({ deduped: true, checkpoint: { id: 'existing', seq: 2 } })
    expect(mocks.state.inserts).toHaveLength(0)
  })

  it('retries unique conflicts with dedupe keys and returns a matching checkpoint', async () => {
    mocks.state.selectQueue = [[], [{ next: 2 }], [checkpointRow({ id: 'raced', seq: 2 })]]
    mocks.state.insertQueue = [reject(new Error('UNIQUE constraint failed'))]
    const result = await createCheckpoint({
      sessionId: 's1',
      userId: 'u1',
      summary: 'race',
      dedupeKey: 'key',
    })
    expect(result).toMatchObject({ deduped: true, checkpoint: { id: 'raced' } })
  })

  it('retries after a unique conflict when a dedupe key is given but the matching row is gone', async () => {
    mocks.state.selectQueue = [[], [{ next: 1 }], [], [{ next: 2 }]]
    mocks.state.insertQueue = [reject(new Error('UNIQUE constraint failed')), undefined]
    mocks.state.updateQueue = [undefined]
    const result = await createCheckpoint({
      sessionId: 's1',
      userId: 'u1',
      summary: 'race retry',
      dedupeKey: 'key',
    })
    expect(result).toMatchObject({ deduped: false, checkpoint: { seq: 2 } })
    expect(mocks.state.inserts).toHaveLength(2)
  })

  it('retries unique conflicts until an insert succeeds or throws the last error', async () => {
    mocks.state.selectQueue = [[{ next: 1 }], [{ next: 2 }]]
    mocks.state.insertQueue = [reject(new Error('unique constraint failed')), undefined]
    mocks.state.updateQueue = [undefined]
    const recovered = await createCheckpoint({
      sessionId: 's1',
      userId: 'u1',
      summary: 'recover',
    })
    expect(recovered.deduped).toBe(false)
    expect(recovered.checkpoint.seq).toBe(2)

    mocks.state.selectQueue = [[{ next: 1 }], [{ next: 1 }], [{ next: 1 }]]
    mocks.state.insertQueue = [
      reject('unique constraint failed'),
      reject('unique constraint failed'),
      reject('unique constraint failed'),
    ]
    await expect(
      createCheckpoint({ sessionId: 's1', userId: 'u1', summary: 'never' }),
    ).rejects.toBe('unique constraint failed')
  })

  it('rethrows non-unique insert errors immediately', async () => {
    mocks.state.selectQueue = [[{ next: 1 }]]
    mocks.state.insertQueue = [reject(new Error('disk full'))]
    await expect(
      createCheckpoint({ sessionId: 's1', userId: 'u1', summary: 'fail' }),
    ).rejects.toThrow('disk full')
    expect(mocks.state.inserts).toHaveLength(1)
  })
})

describe('session briefs', () => {
  it('reads briefs from metadata shapes and returns null when absent', () => {
    expect(getSessionBrief(sessionRow({ metadata: null }) as never)).toBeNull()
    expect(getSessionBrief(sessionRow({ metadata: 'not-json' }) as never)).toBeNull()
    expect(getSessionBrief(sessionRow({ metadata: '{}' }) as never)).toBeNull()
    expect(
      getSessionBrief(sessionRow({ metadata: { agentBrief: JSON.stringify({ version: 3 }) } }) as never),
    ).toMatchObject({ version: 3, throughSeq: 0, summary: '', status: null })

    expect(
      getSessionBrief(
        sessionRow({
          metadata: JSON.stringify({ agentBrief: briefObject() }),
        }) as never,
      ),
    ).toEqual({
      version: 2,
      throughSeq: 5,
      updatedAt: '2026-01-01T00:00:00.000Z',
      summary: 'Old summary',
      status: 'active',
      next: 'Do next',
      decisions: ['Decision A'],
      open: ['Open A'],
      blockers: ['Blocker A'],
      files: ['file-a.ts'],
      repo: 'repo-a',
      branch: 'main',
      commit: 'abc123',
      harnesses: ['claude'],
      checkpointCount: 4,
    })

    expect(
      getSessionBrief(
        sessionRow({
          metadata: {
            agentBrief: {
              version: 'bad',
              status: '',
              next: '',
              repo: '',
              branch: '',
              commit: '',
              checkpointCount: 'bad',
              decisions: 'not-an-array',
              open: ['  open  ', '', ''],
              blockers: [123, null],
              files: Array.from({ length: 90 }, (_, index) => `file-${index}.ts`),
              harnesses: ['  '],
            },
          },
        }) as never,
      ),
    ).toMatchObject({
      version: 0,
      throughSeq: 0,
      updatedAt: '',
      summary: '',
      status: null,
      next: null,
      repo: null,
      branch: null,
      commit: null,
      checkpointCount: 0,
      decisions: [],
      open: ['open'],
      blockers: ['123'],
      harnesses: [],
    })
  })

  it('returns the previous brief when there are no new checkpoints', async () => {
    const session = sessionRow({ metadata: { agentBrief: briefObject({ throughSeq: 7 }) } })
    mocks.state.selectQueue = [[]]
    expect(await summarizeSessionCheckpoints(session as never)).toEqual({
      brief: expect.objectContaining({ throughSeq: 7, version: 2 }),
      summarized: [],
      created: false,
    })

    mocks.state.selectQueue = [reject(new Error('db down'))]
    expect(await summarizeSessionCheckpoints(sessionRow() as never)).toEqual({
      brief: null,
      summarized: [],
      created: false,
    })
  })

  it('summarizes checkpoints into a rolled-forward brief with files and decisions', async () => {
    const session = sessionRow({
      metadata: {
        keep: true,
        agentBrief: briefObject({
          decisions: ['Decision A'],
          files: ['file-a.ts'],
          harnesses: ['claude'],
          version: 2,
          checkpointCount: 1,
          throughSeq: 1,
        }),
      },
    })
    mocks.state.selectQueue = [
      [
        checkpointRow({
          id: 'cp2',
          seq: 2,
          kind: 'decision',
          title: 'Choose DB',
          summary: 'Use SQLite',
        }),
        checkpointRow({
          id: 'cp3',
          seq: 3,
          kind: 'progress',
          title: 'Build',
          summary: 'Implemented endpoint',
          state: JSON.stringify({
            next: 'Add tests',
            status: 'in_progress',
            files: ['file-b.ts', 'FILE-A.TS'],
            open: ['Open B'],
            blockers: ['Blocker B'],
            decisions: ['Decision C'],
          }),
          repo: 'repo-b',
          branch: 'feature',
          commitRef: 'def456',
          harness: 'codex',
        }),
      ],
    ]
    mocks.state.updateQueue = [undefined]
    const result = await summarizeSessionCheckpoints(session as never)
    expect(result.created).toBe(true)
    expect(result.summarized).toHaveLength(2)
    expect(result.brief).toMatchObject({
      version: 3,
      throughSeq: 3,
      summary: expect.stringContaining('Choose DB: Use SQLite'),
      status: 'in_progress',
      next: 'Add tests',
      decisions: ['Decision A', 'Use SQLite', 'Decision C'],
      open: ['Open B'],
      blockers: ['Blocker B'],
      files: ['file-a.ts', 'file-b.ts'],
      repo: 'repo-b',
      branch: 'feature',
      commit: 'def456',
      harnesses: ['claude', 'codex'],
      checkpointCount: 3,
    })
    expect(result.brief?.summary).toContain('Next: Add tests')
    expect(mocks.state.updates[0]!.values.metadata).toContain('"keep":true')
    expect(mocks.state.updates[0]!.values.metadata).toContain('"agentBriefVersion":3')
  })

  it('handles empty latest state, explicit empty lists, and missing previous brief fields', async () => {
    mocks.state.selectQueue = [
      [
        checkpointRow({
          id: 'cp1',
          seq: 1,
          kind: 'progress',
          summary: 'Only checkpoint',
          state: JSON.stringify({ files: [], open: [], blockers: [], next: '', status: '' }),
          repo: null,
          branch: null,
          commitRef: null,
          harness: null,
        }),
      ],
    ]
    mocks.state.updateQueue = [reject(new Error('update ignored'))]
    const emptyLists = await summarizeSessionCheckpoints(
      sessionRow({ metadata: '{"existing":1}' }) as never,
    )
    expect(emptyLists.brief).toMatchObject({
      version: 1,
      files: [],
      open: [],
      blockers: [],
      next: '',
      status: '',
      repo: null,
      branch: null,
      commit: null,
      harnesses: [],
      checkpointCount: 1,
    })
    expect(emptyLists.brief?.summary).toBe('- Only checkpoint')

    mocks.state.selectQueue = [
      [
        checkpointRow({
          id: 'cp1',
          seq: 1,
          state: JSON.stringify({ files: ['state-file.ts'] }),
          summary: 'First',
        }),
        checkpointRow({
          id: 'cp2',
          seq: 2,
          summary: 'Second',
          state: null,
          repo: 'repo-z',
          branch: 'dev',
          commitRef: 'zzz',
        }),
      ],
    ]
    mocks.state.updateQueue = [undefined]
    const derived = await summarizeSessionCheckpoints(
      sessionRow({
        metadata: {
          agentBrief: briefObject({
            open: ['previous-open'],
            blockers: ['previous-blocker'],
            next: 'previous-next',
            status: 'previous-status',
            repo: 'previous-repo',
            branch: 'previous-branch',
            commit: 'previous-commit',
            files: ['previous-file.ts'],
            decisions: ['previous-decision'],
            harnesses: ['previous-harness'],
            version: 0,
            checkpointCount: 0,
          }),
        },
      }) as never,
    )
    expect(derived.brief).toMatchObject({
      files: ['previous-file.ts', 'state-file.ts'],
      open: ['previous-open'],
      blockers: ['previous-blocker'],
      next: 'previous-next',
      status: 'previous-status',
      repo: 'repo-z',
      branch: 'dev',
      commit: 'zzz',
      decisions: ['previous-decision'],
      harnesses: ['previous-harness'],
      checkpointCount: 2,
    })

    mocks.state.selectQueue = [
      [
        checkpointRow({
          id: 'cp1',
          seq: 1,
          state: JSON.stringify({ files: ['latest-only.ts'] }),
          summary: 'S',
          harness: 'codex',
        }),
      ],
    ]
    mocks.state.updateQueue = [undefined]
    const latestFiles = await summarizeSessionCheckpoints(
      sessionRow({ metadata: '[]' }) as never,
    )
    expect(latestFiles.brief).toMatchObject({
      files: ['latest-only.ts'],
      harnesses: ['codex'],
      open: [],
      blockers: [],
    })
  })
})

describe('session lookup and workspace helpers', () => {
  it('finds latest sessions by repo and workspace', async () => {
    mocks.state.selectQueue = [[{ sessionId: 's-latest' }]]
    expect(await findLatestSessionIdForRepo('u1', 'repo')).toBe('s-latest')
    mocks.state.selectQueue = [[]]
    expect(await findLatestSessionIdForRepo('u1', 'repo')).toBeNull()
    mocks.state.selectQueue = [[{ sessionId: null }]]
    expect(await findLatestSessionIdForRepo('u1', 'repo')).toBeNull()

    mocks.state.selectQueue = [[{ id: 's-ws' }]]
    expect(await findLatestSessionIdForWorkspace('u1', 'ws')).toBe('s-ws')
    mocks.state.selectQueue = [[]]
    expect(await findLatestSessionIdForWorkspace('u1', 'ws')).toBeNull()
  })

  it('resolves workspace titles', async () => {
    expect(await workspaceTitleFor(null)).toBeNull()
    expect(await workspaceTitleFor('')).toBeNull()
    mocks.state.selectQueue = [[{ name: 'Workspace A' }], [], [{ name: null }]]
    expect(await workspaceTitleFor('ws1')).toBe('Workspace A')
    expect(await workspaceTitleFor('ws2')).toBeNull()
    expect(await workspaceTitleFor('ws3')).toBeNull()
  })
})

describe('buildHandoffMarkdown', () => {
  it('renders full briefs, metadata, checkpoints, and fallbacks', () => {
    const markdown = buildHandoffMarkdown({
      session: sessionRow({ id: 's1', sessionTitle: 'My Session', workspaceId: 'ws1' }) as never,
      workspaceTitle: 'Workspace Name',
      brief: {
        version: 2,
        throughSeq: 5,
        updatedAt: '2026-01-01T00:00:00.000Z',
        summary: 'Brief summary',
        status: 'active',
        next: 'Continue task',
        decisions: Array.from({ length: 14 }, (_, index) => `Decision ${index}`),
        open: ['Open item'],
        blockers: ['Blocker item'],
        files: [],
        repo: 'repo',
        branch: 'main',
        commit: 'abc',
        harnesses: [],
        checkpointCount: 2,
      },
      checkpoints: [
        checkpointRow({ seq: 1, kind: 'note', title: 'First', summary: 'Summary one' }),
        checkpointRow({ seq: 2, kind: 'progress', title: null, summary: 'Summary two' }),
      ],
    })
    expect(markdown).toContain('# Session handoff — My Session')
    expect(markdown).toContain('- Workspace: Workspace Name')
    expect(markdown).toContain('- Repo: repo')
    expect(markdown).toContain('- Branch: main')
    expect(markdown).toContain('- Commit: abc')
    expect(markdown).toContain('- Brief: v2, through checkpoint #5')
    expect(markdown).toContain('## Start here\nContinue task')
    expect(markdown).toContain('## Brief\nBrief summary')
    expect(markdown).toContain('## Open threads\n- Open item')
    expect(markdown).toContain('## Blockers\n- Blocker item')
    expect(markdown).toContain('## Decisions (do not re-litigate)')
    expect(markdown).not.toContain('Decision 0')
    expect(markdown).not.toContain('- Decision 1\n')
    expect(markdown).toContain('- #1 [note] First: Summary one')
    expect(markdown).toContain('- #2 [progress]: Summary two')
  })

  it('uses session and checkpoint fallbacks without a brief', () => {
    const markdown = buildHandoffMarkdown({
      session: sessionRow({
        id: 's1',
        sessionTitle: null,
        workspaceId: null,
        projectId: 'proj1',
      }) as never,
      brief: null,
      checkpoints: [
        checkpointRow({
          seq: 9,
          kind: 'blocker',
          title: 'Blocked',
          summary: 'Waiting',
          state: { next: 'Checkpoint next' },
        }),
      ],
    })
    expect(markdown).toContain('# Session handoff — s1')
    expect(markdown).toContain('- Workspace: proj1')
    expect(markdown).toContain('## Start here\nCheckpoint next')
    expect(markdown).not.toContain('## Brief')
    expect(markdown).not.toContain('## Open threads')
    expect(markdown).not.toContain('## Blockers')
    expect(markdown).not.toContain('## Decisions')

    const noData = buildHandoffMarkdown({
      session: sessionRow({ id: 's2', sessionTitle: '', workspaceId: null, projectId: null }) as never,
      brief: null,
      checkpoints: [],
      workspaceTitle: null,
    })
    expect(noData).toContain('# Session handoff — Untitled session')
    expect(noData).toContain('- Workspace: personal')
    expect(noData).toContain(
      '## Start here\nContinue from the latest checkpoint below.',
    )
    expect(noData).not.toContain('## Recent checkpoints')
  })

  it('handles empty session ids and overflowing brief lists', () => {
    const markdown = buildHandoffMarkdown({
      session: sessionRow({ id: '', sessionTitle: null, workspaceId: null, projectId: null }) as never,
      brief: {
        version: 1,
        throughSeq: 0,
        updatedAt: '',
        summary: '',
        status: null,
        next: null,
        decisions: ['D1'],
        open: [],
        blockers: [],
        files: [],
        repo: null,
        branch: null,
        commit: null,
        harnesses: [],
        checkpointCount: 0,
      },
      checkpoints: Array.from({ length: 12 }, (_, index) =>
        checkpointRow({ seq: index + 1, kind: 'progress', summary: `s${index}` }),
      ),
    })
    expect(markdown).toContain('# Session handoff — Untitled session')
    expect(markdown).toContain('- Workspace: personal')
    expect(markdown).toContain('## Start here\nContinue from the latest checkpoint below.')
    expect(markdown).toContain('## Decisions (do not re-litigate)\n- D1')
  })
})
