import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      { __table: name } as Record<string, unknown>,
      {
        get(target, column) {
          if (column === '__table') return name
          if (typeof column === 'symbol') return undefined
          const key = String(column)
          if (!(key in target)) target[key] = { table: name, column: key }
          return target[key]
        },
      },
    )

  const state = {
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown>; cond?: unknown }>,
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
      where(cond?: unknown) {
        chain.__where = cond
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      groupBy() {
        return chain
      },
      set(values: Record<string, unknown>) {
        if (chain.__table !== undefined) {
          state.updates.push({ table: chain.__table, values })
        }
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

  const createSelect = () =>
    makeChain(() =>
      state.selectQueue.length > 0 ? state.selectQueue.shift() : [],
    )
  const createInsert = (table: unknown) => {
    const chain = makeChain(() =>
      state.insertQueue.length > 0 ? state.insertQueue.shift() : undefined,
    )
    chain.__table = table
    return chain
  }
  const createUpdate = (table: unknown) => {
    const chain = makeChain(() =>
      state.updateQueue.length > 0 ? state.updateQueue.shift() : undefined,
    )
    chain.__table = table
    return chain
  }

  return {
    state,
    createSelect,
    createInsert,
    createUpdate,
    ulid: vi.fn(),
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    count: vi.fn(() => ({ op: 'count' })),
    desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      formResponses: table('formResponses'),
      forms: table('forms'),
      workspaceObjects: table('workspaceObjects'),
    },
    getSession: vi.fn(),
    canAccessPersonalWorkspaceEntity: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    myWorkspaceIds: vi.fn(),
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
  count: mocks.count,
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  or: mocks.or,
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
vi.mock('./workspaces', () => ({
  canAccessPersonalWorkspaceEntity: mocks.canAccessPersonalWorkspaceEntity,
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  myWorkspaceIds: mocks.myWorkspaceIds,
}))
vi.mock('./flow-runtime', () => ({ emitFlowEvent: mocks.emitFlowEvent }))
vi.mock('./realtime', () => ({ broadcastRealtimeEvent: mocks.broadcastRealtimeEvent }))

import {
  createForm,
  deleteForm,
  getFormDetail,
  getPublicForm,
  listFormResponses,
  listForms,
  parseFields,
  setFormClosed,
  setFormPublished,
  submitFormResponse,
  updateForm,
} from './forms'

function pushSelect(...results: unknown[]) {
  mocks.state.selectQueue.push(...results)
}

function formRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'f1',
    userId: 'u1',
    title: 'Form',
    description: 'Desc',
    fields: JSON.stringify([
      { id: 'name', label: 'Name', type: 'text', required: true, options: [] },
    ]),
    schemaJson: null,
    isPublished: true,
    isClosed: false,
    isPublic: true,
    status: 'published',
    workspaceId: null,
    isTrash: false,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function editRow(overrides: Record<string, unknown> = {}) {
  return {
    userId: 'u1',
    workspaceId: null,
    title: 'Form',
    isPublished: true,
    isClosed: false,
    isTrash: false,
    deletedAt: null,
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function headersWith(values: Record<string, string>) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(values)) headers.set(key, value)
  return headers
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
  mocks.canWriteToWorkspace.mockResolvedValue(true)
  mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: ['u1'] })
  mocks.myWorkspaceIds.mockResolvedValue([])
  mocks.emitFlowEvent.mockReturnValue(undefined)
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
})

describe('parseFields', () => {
  it('parses direct, schema-wrapped, malformed, and fallback field definitions', () => {
    expect(parseFields(null, null)).toEqual([])
    expect(parseFields('not json', 'not json')).toEqual([])
    expect(parseFields('null', '{}')).toEqual([])
    expect(
      parseFields(
        JSON.stringify([
          {
            id: 123,
            label: 'Question 1',
            type: 'email',
            required: true,
            options: ['a', 2, 'b'],
          },
          null,
          'ignored',
          {},
        ]),
        null,
      ),
    ).toEqual([
      {
        id: '123',
        label: 'Question 1',
        type: 'email',
        required: true,
        options: ['a', 'b'],
      },
      {
        id: '',
        label: 'Question',
        type: 'text',
        required: false,
        options: [],
      },
    ])
    expect(
      parseFields(
        JSON.stringify({ fields: [{ id: 'f1', label: 'Wrapped' }] }),
        JSON.stringify([{ id: 'f2', label: 'Fallback' }]),
      ),
    ).toEqual([
      {
        id: 'f1',
        label: 'Wrapped',
        type: 'text',
        required: false,
        options: [],
      },
    ])
    expect(
      parseFields(
        JSON.stringify({ fields: 'nope' }),
        JSON.stringify([{ id: 'f2', label: 'Fallback' }]),
      ),
    ).toEqual([
      {
        id: 'f2',
        label: 'Fallback',
        type: 'text',
        required: false,
        options: [],
      },
    ])
  })
})

describe('listForms', () => {
  it('returns empty without a session', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listForms()).toEqual([])
  })

  it('lists only readable forms with field and response counts', async () => {
    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['u1', 'u2'],
    })
    pushSelect(
      [
        formRow({
          id: 'f1',
          workspaceId: 'ws1',
          fields: null,
          schemaJson: JSON.stringify([{ id: 'a' }, { id: 'b' }]),
          description: null,
        }),
        formRow({
          id: 'f2',
          workspaceId: 'ws2',
          fields: 'bad',
          schemaJson: JSON.stringify({ fields: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
        }),
        formRow({
          id: 'f3',
          workspaceId: null,
          userId: 'u2',
          fields: JSON.stringify({ fields: 'nope' }),
          schemaJson: JSON.stringify(null),
          isPublished: 0,
          isClosed: 1,
        }),
        formRow({
          id: 'f4',
          workspaceId: null,
          userId: 'u3',
          fields: JSON.stringify([{ id: 'x' }]),
          schemaJson: null,
        }),
      ],
      [
        { formId: 'f1', total: 3 },
        { formId: 'f3', total: '2' },
      ],
    )

    const result = await listForms()
    expect(result.map((form) => form.id)).toEqual(['f1', 'f3'])
    expect(result[0]).toMatchObject({
      description: '',
      fieldCount: 2,
      responseCount: 3,
      isPublished: true,
    })
    expect(result[1]).toMatchObject({
      fieldCount: 0,
      responseCount: 2,
      isPublished: false,
      isClosed: true,
    })
    expect(mocks.and).toHaveBeenCalledWith(
      expect.objectContaining({ op: 'or' }),
      expect.objectContaining({ op: 'eq' }),
    )
  })

  it('counts schema-array fields and falls back past malformed field JSON', async () => {
    pushSelect([
      formRow({
        id: 'schema-1',
        fields: null,
        schemaJson: JSON.stringify({ fields: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
      }),
      formRow({
        id: 'schema-2',
        fields: 'not-json',
        schemaJson: JSON.stringify([{ id: 'a' }]),
      }),
    ])
    const result = await listForms()
    expect(result.map((form) => [form.id, form.fieldCount])).toEqual([
      ['schema-1', 3],
      ['schema-2', 1],
    ])
  })

  it('handles forms with no workspace or shared grants and no rows', async () => {
    mocks.myWorkspaceIds.mockResolvedValue([])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: [] })
    pushSelect([])
    expect(await listForms()).toEqual([])

    mocks.getPersonalWorkspaceGrants.mockResolvedValueOnce({
      readOwnerIds: ['u1'],
    })
    pushSelect([formRow({ id: 'f9', fields: JSON.stringify([]) })])
    const result = await listForms()
    expect(result).toHaveLength(1)
    expect(result[0].responseCount).toBe(0)
    expect(result[0].fieldCount).toBe(0)
  })
})

describe('getFormDetail and listFormResponses', () => {
  it('returns null without auth, missing rows, or unreadable rows', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await getFormDetail({ data: { id: 'f1' } })).toBeNull()

    pushSelect([])
    expect(await getFormDetail({ data: { id: 'f1' } })).toBeNull()

    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    pushSelect([formRow({ id: 'f1', workspaceId: 'ws2' })])
    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    expect(await getFormDetail({ data: { id: 'f1' } })).toBeNull()
  })

  it('returns readable personal, shared personal, and workspace form details', async () => {
    pushSelect([formRow({ id: 'f1', description: null, fields: null })], [{ total: 4 }])
    expect(await getFormDetail({ data: { id: 'f1' } })).toMatchObject({
      id: 'f1',
      description: '',
      responseCount: 4,
      fieldCount: 0,
      fields: [],
    })

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['u1', 'u2'],
    })
    pushSelect([formRow({ id: 'f2', userId: 'u2' })], [{ total: 0 }])
    expect(await getFormDetail({ data: { id: 'f2' } })).toMatchObject({ id: 'f2' })

    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    pushSelect(
      [formRow({ id: 'f3', workspaceId: 'ws1' })],
      [{ total: 1 }],
    )
    expect(await getFormDetail({ data: { id: 'f3' } })).toMatchObject({
      id: 'f3',
      fieldCount: 1,
    })

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({ readOwnerIds: [] })
    pushSelect([formRow({ id: 'f4', userId: 'u2' })])
    expect(await getFormDetail({ data: { id: 'f4' } })).toBeNull()
  })

  it('lists form responses with parsed answer types', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    expect(await listFormResponses({ data: { formId: 'f1' } })).toEqual([])

    pushSelect([])
    expect(await listFormResponses({ data: { formId: 'f1' } })).toEqual([])

    pushSelect([formRow({ id: 'f1', workspaceId: 'ws2' })])
    mocks.myWorkspaceIds.mockResolvedValue([])
    expect(await listFormResponses({ data: { formId: 'f1' } })).toEqual([])

    mocks.myWorkspaceIds.mockResolvedValue(['ws1'])
    pushSelect(
      [{ id: 'f1', userId: 'u1', workspaceId: 'ws1' }],
      [
        {
          id: 'r1',
          dataJson: JSON.stringify({
            a: 'text',
            b: 2,
            c: true,
            d: ['x', 1],
            e: { nested: true },
            f: null,
          }),
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        { id: 'r2', dataJson: null, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'r3', dataJson: 'bad', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'r4', dataJson: '[1]', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'r5', dataJson: 'null', createdAt: '2026-01-01T00:00:00.000Z' },
      ],
    )
    const responses = await listFormResponses({ data: { formId: 'f1' } })
    expect(responses).toEqual([
      {
        id: 'r1',
        createdAt: '2026-01-01T00:00:00.000Z',
        answers: {
          a: 'text',
          b: '2',
          c: 'true',
          d: 'x, 1',
          e: '{"nested":true}',
        },
      },
      { id: 'r2', createdAt: '2026-01-01T00:00:00.000Z', answers: {} },
      { id: 'r3', createdAt: '2026-01-01T00:00:00.000Z', answers: {} },
      { id: 'r4', createdAt: '2026-01-01T00:00:00.000Z', answers: {} },
      { id: 'r5', createdAt: '2026-01-01T00:00:00.000Z', answers: {} },
    ])
  })
})

describe('createForm', () => {
  it('validates input and normalizes fields and options', async () => {
    const result = await createForm({
      data: {
        title: '  Survey  ',
        description: '  Details  ',
        fields: [
          '  Name  ',
          '   ',
          123,
          { title: 'Fallback title' },
          { label: '   ' },
          {
            id: '  custom-id  ',
            label: '  Email  ',
            type: '',
            required: true,
            options: ['  yes  ', '', 'no'],
          },
          { id: '   ', label: 'Blank id', type: 'email', options: 'nope' },
          {},
        ],
      } as any,
    })
    expect(result).toMatchObject({
      id: 'new-id',
      title: 'Survey',
      description: 'Details',
      isPublished: false,
      isClosed: false,
      status: 'draft',
      workspaceId: null,
      fieldCount: 4,
      responseCount: 0,
    })
    const insert = mocks.state.inserts.find((entry) => entry.table === mocks.schema.forms)
    expect(insert?.values).toMatchObject({
      id: 'new-id',
      userId: 'u1',
      title: 'Survey',
      description: 'Details',
      status: 'draft',
      isPublic: false,
      isPublished: false,
      isClosed: false,
      isWorkspace: false,
      workspaceId: null,
    })
    expect(JSON.parse(String(insert?.values.fields))).toEqual([
      { id: 'new-id', label: 'Name', type: 'text', required: false },
      { id: 'new-id', label: 'Fallback title', type: 'text', required: false },
      {
        id: 'custom-id',
        label: 'Email',
        type: 'text',
        required: true,
        options: ['yes', 'no'],
      },
      { id: 'new-id', label: 'Blank id', type: 'email', required: false },
    ])
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'form',
      'created',
      'new-id',
      expect.objectContaining({ id: 'new-id' }),
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'form',
        action: 'create',
        tableId: 'forms',
        payload: expect.objectContaining({ fieldCount: 4 }),
      }),
    )
  })

  it('rejects unauthenticated and invalid creations', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      createForm({ data: { title: 'T', fields: ['Q'] } }),
    ).rejects.toThrow('Sign in to create a form')

    await expect(createForm({ data: { title: '  ', fields: ['Q'] } })).rejects.toThrow(
      'Give the form a title',
    )
    await expect(createForm({ data: { fields: ['Q'] } })).rejects.toThrow(
      'Give the form a title',
    )
    await expect(createForm({ data: { title: 'T', fields: [] } })).rejects.toThrow(
      'Add at least one question',
    )
    await expect(createForm({ data: { title: 'T' } })).rejects.toThrow(
      'Add at least one question',
    )
    await expect(
      createForm({ data: { title: 'T', fields: [], workspaceId: 'ws1' } }),
    ).rejects.toThrow('Add at least one question')

    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(
      createForm({ data: { title: 'T', fields: ['Q'], workspaceId: 'ws1' } }),
    ).rejects.toThrow('You do not have access to that workspace')
  })

  it('reuses an existing owned form and inserts workspace joins when missing', async () => {
    const existing = {
      userId: 'u1',
      workspaceId: 'ws1',
      isPublished: 1,
      isClosed: 1,
      status: 'published',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      isTrash: false,
      deletedAt: null,
      fields: null,
      schemaJson: JSON.stringify([{ id: 'a' }, { id: 'b' }]),
    }
    pushSelect([existing], [])
    const result = await createForm({
      data: {
        id: 'custom-id',
        title: 'Updated',
        description: '',
        fields: [{ label: 'Q', type: 'text' }],
        workspaceId: 'ws1',
      },
    })
    expect(result).toMatchObject({
      id: 'custom-id',
      workspaceId: 'ws1',
      isPublished: true,
      isClosed: true,
      status: 'published',
      fieldCount: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.forms)?.values).toMatchObject({
      title: 'Updated',
      isWorkspace: true,
      workspaceId: 'ws1',
    })
    expect(
      mocks.state.inserts.find((entry) => entry.table === mocks.schema.workspaceObjects)?.values,
    ).toMatchObject({
      workspaceId: 'ws1',
      entityKind: 'form',
      entityId: 'custom-id',
      userId: 'u1',
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'form',
      'updated',
      'custom-id',
      expect.objectContaining({ id: 'custom-id' }),
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update' }),
    )
  })

  it('does not duplicate an existing workspace join', async () => {
    pushSelect([{ id: 'join-1' }])
    await createForm({
      data: {
        title: 'Shared',
        fields: ['Q'],
        workspaceId: 'ws1',
      },
    })
    expect(
      mocks.state.inserts.some((entry) => entry.table === mocks.schema.workspaceObjects),
    ).toBe(false)
  })

  it('rejects existing forms owned by someone else, denied workspaces, and trashed forms', async () => {
    pushSelect([{ userId: 'u2', workspaceId: null, isTrash: false, deletedAt: null, updatedAt: 't' }])
    await expect(
      createForm({ data: { id: 'f1', title: 'T', fields: ['Q'] } }),
    ).rejects.toThrow('Form not found')

    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    pushSelect([{ userId: 'u1', workspaceId: 'ws-denied', isTrash: false, deletedAt: null, updatedAt: 't' }])
    await expect(
      createForm({ data: { id: 'f1', title: 'T', fields: ['Q'] } }),
    ).rejects.toThrow('You do not have access to this form')

    pushSelect([{ userId: 'u1', workspaceId: null, isTrash: true, deletedAt: null, updatedAt: 't' }])
    expect(
      await createForm({ data: { id: 'f1', title: 'T', fields: ['Q'] } }),
    ).toEqual({ id: 'f1', conflict: 'trashed', currentUpdatedAt: 't' })

    pushSelect([{ userId: 'u1', workspaceId: null, isTrash: false, deletedAt: 'deleted', updatedAt: 't2' }])
    expect(
      await createForm({ data: { id: 'f1', title: 'T', fields: ['Q'] } }),
    ).toEqual({ id: 'f1', conflict: 'trashed', currentUpdatedAt: 't2' })
  })
})

describe('deleteForm and setFormPublished', () => {
  it('validates auth, existence, permissions, trashed state, and stale versions', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(deleteForm({ data: { id: 'f1' } })).rejects.toThrow(
      'Sign in to delete a form',
    )

    pushSelect([])
    await expect(deleteForm({ data: { id: 'f1' } })).rejects.toThrow('Form not found')

    pushSelect([editRow()], [])
    await expect(deleteForm({ data: { id: 'f1' } })).rejects.toThrow(
      'You do not have access to this form',
    )

    pushSelect([editRow({ isTrash: true, deletedAt: 'd' })], [editRow()])
    expect(await deleteForm({ data: { id: 'f1' } })).toEqual({
      id: 'f1',
      updatedAt: editRow().updatedAt,
    })

    pushSelect([editRow({ isTrash: false, deletedAt: 'd' })], [editRow()])
    expect(await deleteForm({ data: { id: 'f1' } })).toEqual({
      id: 'f1',
      updatedAt: editRow().updatedAt,
    })

    pushSelect([editRow()], [editRow()])
    expect(
      await deleteForm({ data: { id: 'f1', expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'f1', conflict: 'stale', currentUpdatedAt: editRow().updatedAt })
  })

  it('trashes the form, emits an event, and broadcasts deletion', async () => {
    const row = editRow({ workspaceId: 'ws1', title: 'Trash me' })
    pushSelect([row], [row])
    const result = await deleteForm({ data: { id: 'f1', expectedUpdatedAt: null } })
    expect(result).toEqual({ id: 'f1', updatedAt: expect.any(String) })
    expect(mocks.state.updates.find((entry) => entry.table === mocks.schema.forms)?.values).toMatchObject({
      isTrash: true,
    })
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'form',
      'deleted',
      'f1',
      { id: 'f1', isTrash: true },
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'delete',
        workspaceId: 'ws1',
        payload: expect.objectContaining({ id: 'f1', title: 'Trash me', isTrash: true }),
      }),
    )
  })

  it('publishes and unpublishes with conflicts and broadcasts', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(
      setFormPublished({ data: { id: 'f1', published: true } }),
    ).rejects.toThrow('Sign in to publish a form')

    pushSelect([])
    await expect(
      setFormPublished({ data: { id: 'f1', published: true } }),
    ).rejects.toThrow('Form not found')

    pushSelect([editRow()], [])
    await expect(
      setFormPublished({ data: { id: 'f1', published: true } }),
    ).rejects.toThrow('You do not have access to this form')

    pushSelect([editRow({ isTrash: true, deletedAt: 'd' })], [editRow()])
    expect(await setFormPublished({ data: { id: 'f1', published: true } })).toEqual({
      id: 'f1',
      conflict: 'trashed',
      currentUpdatedAt: editRow().updatedAt,
    })

    pushSelect([editRow({ deletedAt: 'd' })], [editRow()])
    expect(await setFormPublished({ data: { id: 'f1', published: false } })).toEqual({
      id: 'f1',
      conflict: 'trashed',
      currentUpdatedAt: editRow().updatedAt,
    })

    pushSelect([editRow()], [editRow()])
    expect(
      await setFormPublished({
        data: { id: 'f1', published: true, expectedUpdatedAt: 'old' },
      }),
    ).toEqual({ id: 'f1', conflict: 'stale', currentUpdatedAt: editRow().updatedAt })

    pushSelect([editRow({ workspaceId: 'ws1' })], [editRow({ workspaceId: 'ws1' })])
    expect(await setFormPublished({ data: { id: 'f1', published: true } })).toEqual({
      id: 'f1',
      published: true,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({
      isPublished: true,
      isPublic: true,
      status: 'published',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ published: true, status: 'published' }),
      }),
    )

    pushSelect([editRow()], [editRow()])
    expect(await setFormPublished({ data: { id: 'f1', published: false } })).toEqual({
      id: 'f1',
      published: false,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({
      isPublished: false,
      isPublic: false,
      status: 'draft',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ published: false, status: 'draft' }),
      }),
    )
  })
})

describe('updateForm', () => {
  it('validates auth, access, conflicts, and required fields', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(updateForm({ data: { id: 'f1', title: 'T' } })).rejects.toThrow(
      'Sign in to edit a form',
    )

    pushSelect([])
    await expect(updateForm({ data: { id: 'f1', title: 'T' } })).rejects.toThrow(
      'Form not found',
    )

    pushSelect([editRow()], [])
    await expect(updateForm({ data: { id: 'f1', title: 'T' } })).rejects.toThrow(
      'You do not have access to this form',
    )

    pushSelect([editRow({ isTrash: true, deletedAt: 'd' })], [editRow()])
    expect(await updateForm({ data: { id: 'f1', title: 'T' } })).toEqual({
      id: 'f1',
      conflict: 'trashed',
      currentUpdatedAt: editRow().updatedAt,
    })

    pushSelect([editRow({ deletedAt: 'd' })], [editRow()])
    expect(await updateForm({ data: { id: 'f1', title: 'T' } })).toEqual({
      id: 'f1',
      conflict: 'trashed',
      currentUpdatedAt: editRow().updatedAt,
    })

    pushSelect([editRow()], [editRow()])
    expect(
      await updateForm({ data: { id: 'f1', title: 'T', expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'f1', conflict: 'stale', currentUpdatedAt: editRow().updatedAt })

    pushSelect([editRow()], [editRow()])
    await expect(updateForm({ data: { id: 'f1', title: '   ' } })).rejects.toThrow(
      'Give the form a title',
    )

    pushSelect([editRow()], [editRow()])
    await expect(updateForm({ data: { id: 'f1', fields: [] } })).rejects.toThrow(
      'Add at least one question',
    )

    pushSelect([editRow()], [editRow()])
    await expect(
      updateForm({ data: { id: 'f1', fields: 'not-array' as unknown as [] } }),
    ).rejects.toThrow('Add at least one question')
  })

  it('updates title, description, and normalized fields with events', async () => {
    const row = editRow({ workspaceId: 'ws1' })
    pushSelect([row], [row])
    const result = await updateForm({
      data: {
        id: 'f1',
        title: '  New title  ',
        description: '  New desc  ',
        fields: [
          {
            id: 'field-1',
            label: '  Email  ',
            type: 'email',
            required: true,
            options: ['  a  ', '', 'b'],
          },
          { label: '   ', type: 'text' },
          { id: '', label: 'Dropdown', type: 'select', options: 'nope' as unknown as string[] },
          { label: 'Invalid type', type: 'bogus' },
        ],
      },
    })
    expect(result).toEqual({ id: 'f1', updatedAt: expect.any(String) })
    const patch = mocks.state.updates.find((entry) => entry.table === mocks.schema.forms)?.values
    expect(patch).toMatchObject({ title: 'New title', description: 'New desc' })
    expect(JSON.parse(String(patch?.fields))).toEqual([
      {
        id: 'field-1',
        label: 'Email',
        type: 'email',
        required: true,
        options: ['a', 'b'],
      },
      { id: 'new-id', label: 'Dropdown', type: 'select', required: false, options: [] },
      { id: 'new-id', label: 'Invalid type', type: 'text', required: false, options: [] },
    ])
    expect(mocks.emitFlowEvent).toHaveBeenCalledWith(
      'web',
      'u1',
      'form',
      'updated',
      'f1',
      { id: 'f1', title: 'New title' },
      'ws1',
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          id: 'f1',
          title: 'New title',
          description: 'New desc',
          fieldCount: 3,
        }),
      }),
    )
  })

  it('supports partial title and description patches', async () => {
    pushSelect([editRow()], [editRow()])
    await updateForm({ data: { id: 'f1', title: 'Only title' } })
    expect(mocks.state.updates.at(-1)?.values).not.toHaveProperty('description')
    expect(mocks.state.updates.at(-1)?.values).not.toHaveProperty('fields')
    expect(mocks.emitFlowEvent).toHaveBeenLastCalledWith(
      'web',
      'u1',
      'form',
      'updated',
      'f1',
      { id: 'f1', title: 'Only title' },
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: { id: 'f1', title: 'Only title', updatedAt: expect.any(String) },
      }),
    )

    pushSelect([editRow()], [editRow()])
    await updateForm({ data: { id: 'f1', description: 'Only description' } })
    expect(mocks.state.updates.at(-1)?.values).not.toHaveProperty('title')
    expect(mocks.emitFlowEvent).toHaveBeenLastCalledWith(
      'web',
      'u1',
      'form',
      'updated',
      'f1',
      { id: 'f1' },
      null,
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: {
          id: 'f1',
          description: 'Only description',
          updatedAt: expect.any(String),
        },
      }),
    )
  })
})

describe('setFormClosed and getPublicForm', () => {
  it('sets closed and derived status values', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(setFormClosed({ data: { id: 'f1', closed: true } })).rejects.toThrow(
      'Sign in to change this form',
    )

    pushSelect([])
    await expect(setFormClosed({ data: { id: 'f1', closed: true } })).rejects.toThrow(
      'Form not found',
    )

    pushSelect([editRow()], [])
    await expect(setFormClosed({ data: { id: 'f1', closed: true } })).rejects.toThrow(
      'You do not have access to this form',
    )

    pushSelect([editRow({ isTrash: true, deletedAt: 'd' })], [editRow()])
    expect(await setFormClosed({ data: { id: 'f1', closed: true } })).toEqual({
      id: 'f1',
      conflict: 'trashed',
      currentUpdatedAt: editRow().updatedAt,
    })

    pushSelect([editRow({ deletedAt: 'd' })], [editRow()])
    expect(await setFormClosed({ data: { id: 'f1', closed: true } })).toEqual({
      id: 'f1',
      conflict: 'trashed',
      currentUpdatedAt: editRow().updatedAt,
    })

    pushSelect([editRow()], [editRow()])
    expect(
      await setFormClosed({ data: { id: 'f1', closed: true, expectedUpdatedAt: 'old' } }),
    ).toEqual({ id: 'f1', conflict: 'stale', currentUpdatedAt: editRow().updatedAt })

    pushSelect([editRow({ isPublished: false })], [editRow({ isPublished: false })])
    expect(await setFormClosed({ data: { id: 'f1', closed: true } })).toEqual({
      id: 'f1',
      closed: true,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ isClosed: true, status: 'closed' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ closed: true, status: 'closed' }),
      }),
    )

    pushSelect([editRow({ isPublished: true })], [editRow({ isPublished: true })])
    expect(await setFormClosed({ data: { id: 'f1', closed: false } })).toEqual({
      id: 'f1',
      closed: false,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ status: 'published' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ closed: false, status: 'published' }),
      }),
    )

    pushSelect([editRow({ isPublished: false })], [editRow({ isPublished: false })])
    expect(await setFormClosed({ data: { id: 'f1', closed: false } })).toEqual({
      id: 'f1',
      closed: false,
      updatedAt: expect.any(String),
    })
    expect(mocks.state.updates.at(-1)?.values).toMatchObject({ status: 'draft' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ closed: false, status: 'draft' }),
      }),
    )
  })

  it('returns public forms only when published or public', async () => {
    pushSelect([])
    expect(await getPublicForm({ data: { id: 'missing' } })).toBeNull()

    pushSelect([formRow({ isPublic: false, isPublished: false })])
    expect(await getPublicForm({ data: { id: 'f1' } })).toBeNull()

    pushSelect([
      formRow({
        id: 'f2',
        isPublic: false,
        isPublished: true,
        title: '',
        description: null,
        isClosed: 1,
        fields: null,
        schemaJson: null,
      }),
    ])
    expect(await getPublicForm({ data: { id: 'f2' } })).toEqual({
      id: 'f2',
      title: 'Untitled form',
      description: '',
      isClosed: true,
      fields: [],
    })

    pushSelect([
      formRow({
        id: 'f3',
        isPublic: true,
        isPublished: false,
        title: 'Public',
        description: 'Open',
        isClosed: false,
        fields: 'bad',
        schemaJson: JSON.stringify({ fields: [{ id: 'q', label: 'Q', required: true }] }),
      }),
    ])
    expect(await getPublicForm({ data: { id: 'f3' } })).toEqual({
      id: 'f3',
      title: 'Public',
      description: 'Open',
      isClosed: false,
      fields: [{ id: 'q', label: 'Q', type: 'text', required: true, options: [] }],
    })
  })
})

describe('submitFormResponse', () => {
  it('normalizes answers, stores the response, and broadcasts the count', async () => {
    pushSelect(
      [
        formRow({
          id: 'submit-1',
          userId: 'owner-1',
          workspaceId: 'ws1',
          fields: JSON.stringify([{ id: 'name', label: 'Name', required: true }]),
          schemaJson: null,
          isPublic: true,
          isPublished: true,
          isClosed: false,
          isTrash: false,
        }),
      ],
      [{ total: '4' }],
    )
    mocks.getRequestHeaders.mockReturnValue(headersWith({ 'cf-connecting-ip': ' 1.2.3.4 ' }))

    expect(
      await submitFormResponse({
        data: {
          formId: 'submit-1',
          answers: {
            name: ' Alice ',
            empty: '   ',
            num: 42,
            bool: false,
            list: ['a', 'b'],
          },
        } as any,
      }),
    ).toEqual({ ok: true })

    const insert = mocks.state.inserts.find((entry) => entry.table === mocks.schema.formResponses)
    expect(insert?.values).toMatchObject({
      id: 'new-id',
      formId: 'submit-1',
      respondentId: 'u1',
    })
    expect(JSON.parse(String(insert?.values.dataJson))).toEqual({
      name: ' Alice ',
      num: '42',
      bool: 'false',
      list: 'a,b',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith({
      userId: 'owner-1',
      kind: 'form',
      rowId: 'submit-1',
      action: 'update',
      workspaceId: 'ws1',
      tableId: 'forms',
      payload: {
        id: 'submit-1',
        responseCount: 4,
        responseAdded: true,
      },
    })
  })

  it('allows anonymous submissions and accepts public or published forms', async () => {
    mocks.getSession.mockResolvedValue(null)
    pushSelect(
      [
        formRow({
          id: 'submit-2',
          fields: JSON.stringify([]),
          schemaJson: null,
          isPublic: false,
          isPublished: true,
          isClosed: false,
          isTrash: false,
        }),
      ],
      [{ total: 0 }],
    )
    expect(
      await submitFormResponse({ data: { formId: 'submit-2', answers: null as never } }),
    ).toEqual({ ok: true })
    const insert = mocks.state.inserts.find((entry) => entry.table === mocks.schema.formResponses)
    expect(insert?.values.respondentId).toBeNull()
    expect(JSON.parse(String(insert?.values.dataJson))).toEqual({})
  })

  it('rejects missing, trashed, unpublished, closed, and incomplete submissions', async () => {
    pushSelect([])
    await expect(
      submitFormResponse({ data: { formId: 'submit-3', answers: 'bad' as never } }),
    ).rejects.toThrow('Form not found')

    pushSelect([formRow({ id: 'submit-4', isTrash: true })])
    await expect(
      submitFormResponse({ data: { formId: 'submit-4', answers: {} } }),
    ).rejects.toThrow('Form not found')

    pushSelect([formRow({ id: 'submit-5', isPublic: false, isPublished: false })])
    await expect(
      submitFormResponse({ data: { formId: 'submit-5', answers: {} } }),
    ).rejects.toThrow('This form is not open')

    pushSelect([formRow({ id: 'submit-6', isClosed: true })])
    await expect(
      submitFormResponse({ data: { formId: 'submit-6', answers: {} } }),
    ).rejects.toThrow('This form is closed')

    pushSelect([
      formRow({
        id: 'submit-7',
        fields: JSON.stringify([
          { id: 'name', label: 'Name', required: true },
          { id: 'email', label: 'Email', required: true },
          { id: 'note', label: 'Note', required: false },
        ]),
        schemaJson: null,
      }),
    ])
    await expect(
      submitFormResponse({ data: { formId: 'submit-7', answers: { note: 'hi' } } }),
    ).rejects.toThrow('Please answer: Name, Email')
  })

  it('extracts client IP from forwarded headers', async () => {
    const cases: Array<[Headers, string]> = [
      [headersWith({ 'cf-connecting-ip': '1.1.1.1' }), 'ip-cf'],
      [headersWith({ 'x-real-ip': '2.2.2.2' }), 'ip-real'],
      [headersWith({ 'true-client-ip': '3.3.3.3' }), 'ip-true'],
      [
        headersWith({ 'cf-connecting-ip': '   ', 'x-forwarded-for': '9.9.9.9, 8.8.8.8' }),
        'ip-forwarded',
      ],
      [headersWith({ 'x-forwarded-for': ' , , ' }), 'ip-empty-forwarded'],
      [new Headers(), 'ip-unknown'],
    ]
    for (const [headers, formId] of cases) {
      mocks.getRequestHeaders.mockReturnValue(headers)
      pushSelect([])
      await expect(
        submitFormResponse({ data: { formId, answers: {} } }),
      ).rejects.toThrow('Form not found')
    }
  })

  it('throttles repeated submissions and resets after the window', async () => {
    const headers = headersWith({ 'cf-connecting-ip': '4.4.4.4' })
    mocks.getRequestHeaders.mockReturnValue(headers)
    for (let i = 0; i < 20; i += 1) {
      pushSelect([])
      await expect(
        submitFormResponse({ data: { formId: 'throttle-1', answers: {} } }),
      ).rejects.toThrow('Form not found')
    }
    await expect(
      submitFormResponse({ data: { formId: 'throttle-1', answers: {} } }),
    ).rejects.toThrow('Too many responses submitted. Please wait a few minutes and try again.')

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    try {
      pushSelect([])
      await expect(
        submitFormResponse({ data: { formId: 'throttle-window', answers: {} } }),
      ).rejects.toThrow('Form not found')
      nowSpy.mockReturnValue(1_000 + 600_000)
      pushSelect([])
      await expect(
        submitFormResponse({ data: { formId: 'throttle-window', answers: {} } }),
      ).rejects.toThrow('Form not found')
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('clears the throttle map when it grows beyond 5000 entries', async () => {
    mocks.getRequestHeaders.mockReturnValue(new Headers())
    const pending: Array<Promise<unknown>> = []
    for (let i = 0; i < 5001; i += 1) {
      const promise = submitFormResponse({
        data: { formId: `cap-${i}`, answers: {} },
      })
      promise.catch(() => undefined)
      pending.push(promise)
    }
    await Promise.allSettled(pending)
    pushSelect([])
    await expect(
      submitFormResponse({ data: { formId: 'cap-final', answers: {} } }),
    ).rejects.toThrow('Form not found')
  })
})
