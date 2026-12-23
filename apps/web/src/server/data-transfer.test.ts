import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const columns = (prefix: string) => ({
    id: { col: `${prefix}.id` },
    userId: { col: `${prefix}.userId` },
  })
  const schema = {
    ideas: { ...columns('ideas'), title: { col: 'ideas.title' }, content: { col: 'ideas.content' } },
    goals: { ...columns('goals'), creatorId: { col: 'goals.creatorId' } },
    events: { id: { col: 'events.id' }, creatorId: { col: 'events.creatorId' } },
    forms: columns('forms'),
    workflows: { id: { col: 'workflows.id' }, ownerId: { col: 'workflows.ownerId' } },
    vaultItems: columns('vaultItems'),
    totpSecrets: columns('totpSecrets'),
  }
  return {
    schema,
    ulid: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
    select: vi.fn(),
    selectQueue: [] as unknown[],
    selectCalls: [] as Array<{ fields: unknown }>,
    insert: vi.fn(),
    insertCalls: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    insertCount: 0,
    failInsertAt: 0,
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
vi.mock('drizzle-orm', () => ({ eq: mocks.eq }))
vi.mock('./auth', () => ({ auth: { api: { getSession: mocks.getSession } } }))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, insert: mocks.insert },
}))
vi.mock('./db/schema', () => mocks.schema)

import {
  exportAccountData,
  exportAccountDataForUser,
  importAccountData,
} from './data-transfer'

const makeSelectChain = (rows: unknown[]) => {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
  }
  return chain
}

const callServerFn = async (fn: unknown, data?: unknown) => {
  const wrapped = fn as (options?: { data?: unknown }) => Promise<unknown>
  return data === undefined ? wrapped() : wrapped({ data })
}

const importPayload = (fn: unknown, payload: unknown) =>
  callServerFn(fn, { payload }) as Promise<Record<string, { imported: number; skipped: number }>>

const tableName = (table: unknown) =>
  Object.entries(mocks.schema).find(([, value]) => value === table)?.[0] ?? 'unknown'

let idCounter = 0
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-03-04T05:06:07.000Z'))
  idCounter = 0
  mocks.ulid.mockImplementation(() => `ulid-${++idCounter}`)
  mocks.selectQueue = []
  mocks.selectCalls = []
  mocks.insertCalls = []
  mocks.insertCount = 0
  mocks.failInsertAt = 0
  mocks.getSession.mockResolvedValue(null)

  mocks.select.mockImplementation((fields?: unknown) => {
    mocks.selectCalls.push({ fields })
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    return makeSelectChain(next as unknown[])
  })

  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      mocks.insertCount += 1
      if (mocks.failInsertAt === mocks.insertCount) throw new Error('insert failed')
      mocks.insertCalls.push({ table, values })
    }),
  }))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('exportAccountData', () => {
  it('requires a signed-in user', async () => {
    await expect(callServerFn(exportAccountData)).rejects.toThrow(
      'Sign in to export your data',
    )
    expect(mocks.getRequestHeaders).toHaveBeenCalled()
  })

  it('exports all account tables in parallel with counts and timestamp', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    const rows = [
      [{ id: 'i1' }],
      [{ id: 'g1' }, { id: 'g2' }],
      [],
      [{ id: 'f1' }],
      [{ id: 'w1' }],
      [{ id: 'v1' }],
      [{ id: 't1' }],
    ]
    mocks.selectQueue.push(...rows)
    const result = await callServerFn(exportAccountData)
    expect(result).toEqual({
      version: 1,
      exportedAt: '2026-03-04T05:06:07.000Z',
      counts: {
        ideas: 1,
        goals: 2,
        events: 0,
        forms: 1,
        workflows: 1,
        vaultItems: 1,
        totpSecrets: 1,
      },
      data: {
        ideas: rows[0],
        goals: rows[1],
        events: rows[2],
        forms: rows[3],
        workflows: rows[4],
        vaultItems: rows[5],
        totpSecrets: rows[6],
      },
    })
    expect(mocks.selectCalls).toHaveLength(7)
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.ideas.userId, 'u1')
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.goals.userId, 'u1')
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.events.creatorId, 'u1')
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.forms.userId, 'u1')
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.workflows.ownerId, 'u1')
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.vaultItems.userId, 'u1')
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.totpSecrets.userId, 'u1')
  })

  it('exports directly for a given user id', async () => {
    mocks.selectQueue.push([], [], [], [], [], [], [])
    const result = await exportAccountDataForUser('u2')
    expect(result.counts).toEqual({
      ideas: 0,
      goals: 0,
      events: 0,
      forms: 0,
      workflows: 0,
      vaultItems: 0,
      totpSecrets: 0,
    })
  })
})

describe('importAccountData', () => {
  it('requires a signed-in user', async () => {
    await expect(importPayload(importAccountData, { version: 1, data: {} })).rejects.toThrow(
      'Sign in to import data',
    )
  })

  it('validates payload shape, version, data section, JSON, and size', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    await expect(importPayload(importAccountData, null)).rejects.toThrow(
      'That file is not valid JSON',
    )
    await expect(importPayload(importAccountData, 'bad')).rejects.toThrow(
      'That file is not valid JSON',
    )
    await expect(importPayload(importAccountData, { version: 2, data: {} })).rejects.toThrow(
      'This export was made by a newer Kylrix version',
    )
    await expect(importPayload(importAccountData, { version: 1 })).rejects.toThrow(
      'This file has no data section',
    )
    await expect(importPayload(importAccountData, { version: 1, data: 'bad' })).rejects.toThrow(
      'This file has no data section',
    )
    const circular: Record<string, unknown> = { version: 1, data: {} }
    circular.self = circular
    await expect(importPayload(importAccountData, circular)).rejects.toThrow(
      'That file is not valid JSON',
    )
    await expect(
      importPayload(importAccountData, {
        version: 1,
        data: {},
        padding: 'x'.repeat(8 * 1024 * 1024),
      }),
    ).rejects.toThrow('Import is too large. Split it into smaller files.')
  })

  it('rejects oversized kind lists, oversized rows, and excessive total rows', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    await expect(
      importPayload(importAccountData, {
        version: 1,
        data: { ideas: Array.from({ length: 5001 }, () => ({})) },
      }),
    ).rejects.toThrow('Import contains too many ideas rows (limit 5000).')

    const oversized = Object.fromEntries(
      Array.from({ length: 201 }, (_, i) => [`k${i}`, i]),
    )
    await expect(
      importPayload(importAccountData, { version: 1, data: { goals: [oversized] } }),
    ).rejects.toThrow('Import contains an oversized goals row.')

    await expect(
      importPayload(importAccountData, {
        version: 1,
        data: {
          ideas: Array.from({ length: 3800 }, () => ({})),
          goals: Array.from({ length: 3800 }, () => ({})),
          forms: Array.from({ length: 3800 }, () => ({})),
        },
      }),
    ).rejects.toThrow('Import contains too many rows (limit 10000).')
  })

  it('imports rows for every kind with defaults, truncation, and date fallbacks', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    const longId = 'i'.repeat(200)
    const result = await importPayload(importAccountData, {
      version: 1,
      data: {
        ideas: [
          {
            id: 'idea-1',
            title: 'Idea',
            content: 'Body',
            summary: 'Summary',
            isLocked: true,
            isPublished: 1,
            isPublic: false,
            isPinned: true,
            isTrashed: false,
            category: 'cat',
            tags: 'a,b',
            format: 'markdown',
            metadata: '{"x":1}',
            isEncrypted: true,
            createdAt: '2026-01-01',
            updatedAt: '',
          },
          {},
          { id: longId },
        ],
        goals: [
          {
            id: 'goal-1',
            title: 'Goal',
            description: 'Desc',
            status: 'in_progress',
            priority: 'high',
            dueDate: '2026-02-02',
            completedAt: '2026-02-03',
            tags: 'g',
            metadata: 'm',
            isTrashed: true,
            createdAt: '2026-01-02',
            updatedAt: '2026-01-03',
          },
          { description: 5, priority: null },
        ],
        events: [
          {
            id: 'event-1',
            title: 'Event',
            description: 'Details',
            startTime: '2026-04-01',
            endTime: '2026-04-02',
            location: 'HQ',
            isAllDay: true,
            isPublic: 1,
            metadata: 'em',
            status: 'confirmed',
            meetingUrl: 'https://meet',
            visibility: 'public',
            recurrenceRule: 'FREQ=DAILY',
            calendarId: 'cal',
            createdAt: '2026-01-04',
            updatedAt: '2026-01-05',
          },
          { description: '' },
        ],
        forms: [
          {
            id: 'form-1',
            title: 'Form',
            description: 'Form desc',
            schemaJson: '{}',
            fields: '[]',
            isPublic: true,
            isPublished: 1,
            isClosed: true,
            status: 'open',
            metadata: 'fm',
            isTrash: true,
            createdAt: '2026-01-06',
            updatedAt: '2026-01-07',
          },
          { description: 9, createdAt: '', updatedAt: '' },
        ],
        workflows: [
          {
            id: 'workflow-1',
            name: 'Flow',
            description: 'Flow desc',
            niche: 'ops',
            steps: '[{"a":1}]',
            triggers: '[]',
            metadata: 'wm',
            flowKind: 'custom',
            reviewStatus: 'pending',
            createdAt: '2026-01-08',
            updatedAt: '2026-01-09',
          },
          { steps: '', description: null },
        ],
        vaultItems: [
          {
            id: 'vault-1',
            title: 'Vault',
            type: 'login',
            storageVersion: 2,
            encryptedData: 'should-drop',
            iv: 'iv',
            metadata: 'vm',
            username: 'user',
            password: 'pass',
            url: 'https://example.com',
            notes: 'notes',
            customFields: '[]',
            cardNumber: '4242',
            cardholderName: 'Name',
            cardExpiry: '01/30',
            cardCVV: '123',
            cardPIN: '999',
            isTrashed: true,
            createdAt: '2026-01-10',
            updatedAt: '2026-01-11',
          },
          { storageVersion: 1, encryptedData: 'cipher' },
          {},
        ],
        totpSecrets: [
          {
            id: 'totp-1',
            account: 'Me',
            encryptedSecret: 'secret',
            metadata: 'tm',
            createdAt: '2026-01-12',
            updatedAt: '2026-01-13',
          },
          { encryptedSecret: '' },
          {},
        ],
      },
    })

    expect(result).toEqual({
      ideas: { imported: 3, skipped: 0 },
      goals: { imported: 2, skipped: 0 },
      events: { imported: 2, skipped: 0 },
      forms: { imported: 2, skipped: 0 },
      workflows: { imported: 2, skipped: 0 },
      vaultItems: { imported: 3, skipped: 0 },
      totpSecrets: { imported: 1, skipped: 2 },
    })

    const inserts = mocks.insertCalls.map((call) => ({
      table: tableName(call.table),
      values: call.values,
    }))
    expect(inserts).toHaveLength(15)
    expect(mocks.selectCalls.length).toBe(8)

    const idea = inserts.find((call) => call.values.id === 'idea-1')!.values
    expect(idea).toMatchObject({
      userId: 'u1',
      title: 'Idea',
      content: 'Body',
      summary: 'Summary',
      isLocked: true,
      isPublished: true,
      isPublic: false,
      isPinned: true,
      isTrashed: false,
      isWorkspace: false,
      workspaceId: null,
      category: 'cat',
      tags: 'a,b',
      format: 'markdown',
      metadata: '{"x":1}',
      isEncrypted: true,
      createdAt: '2026-01-01',
      updatedAt: '2026-03-04T05:06:07.000Z',
    })
    const idea2 = inserts.find(
      (call) => call.table === 'ideas' && call.values.title === '',
    )!.values
    expect(idea2).toMatchObject({
      id: 'ulid-1',
      summary: null,
      createdAt: '2026-03-04T05:06:07.000Z',
      updatedAt: '2026-03-04T05:06:07.000Z',
    })
    const idea3 = inserts.find((call) => call.values.id === longId.slice(0, 128))!.values
    expect(idea3).toBeDefined()

    const goal = inserts.find((call) => call.values.id === 'goal-1')!.values
    expect(goal).toMatchObject({
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-02-02',
      completedAt: '2026-02-03',
      isTrashed: true,
      createdAt: '2026-01-02',
      updatedAt: '2026-01-03',
    })
    const goal2 = inserts.find(
      (call) => call.table === 'goals' && call.values.title === '',
    )!.values
    expect(goal2).toMatchObject({ description: '', status: 'todo', priority: 'medium' })

    const event = inserts.find((call) => call.values.id === 'event-1')!.values
    expect(event).toMatchObject({
      startTime: '2026-04-01',
      endTime: '2026-04-02',
      location: 'HQ',
      isAllDay: true,
      isPublic: true,
      createdAt: '2026-01-04',
    })
    const event2 = inserts.find(
      (call) => call.table === 'events' && call.values.title === '',
    )!.values
    expect(event2).toMatchObject({
      description: null,
      startTime: '2026-03-04T05:06:07.000Z',
      endTime: '2026-03-04T05:06:07.000Z',
    })

    const form = inserts.find((call) => call.values.id === 'form-1')!.values
    expect(form).toMatchObject({ title: 'Form', description: 'Form desc', isClosed: true })
    const form2 = inserts.find(
      (call) => call.table === 'forms' && call.values.title === 'Untitled form',
    )!.values
    expect(form2).toMatchObject({ description: '' })

    const flow = inserts.find((call) => call.values.id === 'workflow-1')!.values
    expect(flow).toMatchObject({
      name: 'Flow',
      workflowId: 'workflow-1',
      niche: 'ops',
      steps: '[{"a":1}]',
      flowKind: 'custom',
      reviewStatus: 'pending',
      ownerId: 'u1',
      version: 1,
    })
    const flow2 = inserts.find(
      (call) => call.table === 'workflows' && call.values.name === 'Untitled flow',
    )!.values
    expect(flow2).toMatchObject({
      description: '',
      niche: 'general',
      steps: '[]',
      triggers: '[]',
      flowKind: 'automation',
      reviewStatus: 'approved',
    })

    const vault = inserts.find((call) => call.values.id === 'vault-1')!.values
    expect(vault).toMatchObject({
      title: 'Vault',
      type: 'login',
      storageVersion: 2,
      encryptedData: '',
      cardNumber: '4242',
      isTrashed: true,
    })
    const vault2 = inserts.find(
      (call) => call.table === 'vaultItems' && call.values.title === 'Untitled',
    )!.values
    expect(vault2).toMatchObject({
      type: 'password',
      encryptedData: 'cipher',
      storageVersion: 1,
    })

    const totp = inserts.find((call) => call.values.id === 'totp-1')!.values
    expect(totp).toMatchObject({
      account: 'Me',
      encryptedSecret: 'secret',
      metadata: 'tm',
      userId: 'u1',
    })
  })

  it('replaces colliding ids and skips failed rows', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    mocks.selectQueue.push([{ id: 'existing' }], [{ id: 'existing' }], [{ id: 'existing' }])
    mocks.failInsertAt = 2
    const result = await importPayload(importAccountData, {
      version: 1,
      data: {
        ideas: [{ id: 'existing', title: 'one' }],
        goals: [{ id: 'existing', title: 'two' }],
        events: [{ id: 'existing', title: 'three' }],
      },
    })
    expect(result.ideas).toEqual({ imported: 1, skipped: 0 })
    expect(result.goals).toEqual({ imported: 0, skipped: 1 })
    expect(result.events).toEqual({ imported: 1, skipped: 0 })
    const ids = mocks.insertCalls.map((call) => call.values.id)
    expect(ids).toContain('ulid-1')
    expect(ids).toContain('ulid-3')
  })

  it('ignores non-array kinds and non-object rows within arrays', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1' } })
    const result = await importPayload(importAccountData, {
      version: 1,
      data: {
        ideas: 'not-array',
        goals: [null, 'text', 5, false],
        events: [{ title: 'ok' }],
      },
    })
    expect(result.ideas).toEqual({ imported: 0, skipped: 0 })
    expect(result.goals).toEqual({ imported: 0, skipped: 0 })
    expect(result.events).toEqual({ imported: 1, skipped: 0 })
  })
})
