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
    tables: {} as Record<string, unknown[]>,
    updates: [] as Array<{ table: string; set: Record<string, unknown>; where: unknown }>,
    deletes: [] as Array<{ table: string; where: unknown }>,
    deleteQueue: [] as Array<Error | undefined>,
    limitValues: [] as number[],
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    if (
      Array.isArray(entry) &&
      entry.length === 1 &&
      entry[0] &&
      typeof entry[0] === 'object' &&
      '__reject' in entry[0]
    ) {
      return Promise.reject((entry[0] as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry)
  }

  const createSelect = () => {
    const tableName = { value: 'unknown' }
    const chain: Record<string, any> = {
      from(tableRef: any) {
        tableName.value = tableRef?.__table ?? 'unknown'
        return chain
      },
      where() {
        return chain
      },
      orderBy() {
        return chain
      },
      limit(value: number) {
        state.limitValues.push(value)
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createUpdate = (tableRef: any) => {
    const op = { table: tableRef?.__table ?? 'unknown', set: {}, where: null as unknown }
    const chain = {
      set(values: Record<string, unknown>) {
        op.set = values
        return chain
      },
      where(where: unknown) {
        op.where = where
        state.updates.push(op)
        return Promise.resolve()
      },
    }
    return chain
  }

  const createDelete = (tableRef: any) => {
    const op = { table: tableRef?.__table ?? 'unknown', where: null as unknown }
    return {
      where(where: unknown) {
        op.where = where
        state.deletes.push(op)
        const failure = state.deleteQueue.shift()
        return failure ? Promise.reject(failure) : Promise.resolve()
      },
    }
  }

  const reject = (error: unknown) => ({ __reject: error })

  return {
    state,
    createSelect,
    createUpdate,
    createDelete,
    reject,
    getRequestHeaders: vi.fn(() => new Headers()),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((value: unknown) => ({ op: 'desc', value })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNotNull: vi.fn((value: unknown) => ({ op: 'isNotNull', value })),
    isNull: vi.fn((value: unknown) => ({ op: 'isNull', value })),
    lt: vi.fn((left: unknown, right: unknown) => ({ op: 'lt', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      agenticSessionCheckpoints: table('agenticSessionCheckpoints'),
      agenticSessionMessages: table('agenticSessionMessages'),
      agenticSessions: table('agenticSessions'),
      events: table('events'),
      formResponses: table('formResponses'),
      forms: table('forms'),
      goals: table('goals'),
      ideas: table('ideas'),
      totpSecrets: table('totpSecrets'),
      vaultItems: table('vaultItems'),
      workflows: table('workflows'),
      workspaceObjects: table('workspaceObjects'),
    },
    authApi: { getSession: vi.fn() },
    ensureTrashSchema: vi.fn(),
    ensureGoalEncryptionSchema: vi.fn(),
    canAccessPersonalWorkspaceEntity: vi.fn(),
    canUseWorkspaceKeychain: vi.fn(),
    canWriteToWorkspace: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    getWorkspaceCapabilities: vi.fn(),
    flowWorkspaceIdFromMetadata: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
  }
})

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const base = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return base
      },
      handler: (handler: (context: { data: any }) => unknown) => {
        return (options?: unknown) =>
          handler({
            data: validate(options && typeof options === 'object' && 'data' in options ? (options as { data: unknown }).data : options),
          })
      },
    }
    return base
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
  isNotNull: mocks.isNotNull,
  isNull: mocks.isNull,
  lt: mocks.lt,
  or: mocks.or,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.authApi.getSession } },
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    update: vi.fn((tableRef: unknown) => mocks.createUpdate(tableRef)),
    delete: vi.fn((tableRef: unknown) => mocks.createDelete(tableRef)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/migrate-trash', () => ({
  ensureTrashSchema: mocks.ensureTrashSchema,
}))
vi.mock('./db/migrate-workspaces', () => ({
  ensureGoalEncryptionSchema: mocks.ensureGoalEncryptionSchema,
}))
vi.mock('./workspaces', () => ({
  canAccessPersonalWorkspaceEntity: mocks.canAccessPersonalWorkspaceEntity,
  canUseWorkspaceKeychain: mocks.canUseWorkspaceKeychain,
  canWriteToWorkspace: mocks.canWriteToWorkspace,
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
}))
vi.mock('./flows', () => ({
  flowWorkspaceIdFromMetadata: mocks.flowWorkspaceIdFromMetadata,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))

import {
  TRASH_RETENTION_DAYS,
  isTrashKind,
  listTrash,
  listTrashForUser,
  purgeExpiredTrash,
  purgeTrashItem,
  purgeTrashItemForUser,
  restoreTrashItem,
  restoreTrashItemForUser,
} from './trash'

function queue(tableName: string, ...batches: unknown[]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

const TIMESTAMP = '2026-01-02T00:00:00.000Z'

function ideaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'i1',
    userId: 'user-1',
    workspaceId: null,
    title: 'Idea',
    isEncrypted: false,
    updatedAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrashed: true,
    ...overrides,
  }
}

function goalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    userId: 'user-1',
    workspaceId: null,
    title: 'Goal',
    isEncrypted: false,
    updatedAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrashed: true,
    ...overrides,
  }
}

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'e1',
    creatorId: 'user-1',
    workspaceId: null,
    title: 'Event',
    updatedAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrash: true,
    isDeleted: false,
    ...overrides,
  }
}

function formRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'f1',
    userId: 'user-1',
    workspaceId: null,
    title: 'Form',
    updatedAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrash: true,
    ...overrides,
  }
}

function flowRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fl1',
    ownerId: 'user-1',
    name: 'Flow',
    metadata: null,
    updatedAt: TIMESTAMP,
    createdAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrash: true,
    ...overrides,
  }
}

function vaultRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    userId: 'user-1',
    workspaceId: null,
    title: 'Secret',
    type: 'login',
    encryptedData: 'cipher',
    iv: 'iv',
    metadata: '{}',
    username: 'u',
    password: 'p',
    url: 'https://example.com',
    notes: 'n',
    customFields: '[]',
    cardNumber: null,
    cardholderName: null,
    cardExpiry: null,
    cardCVV: null,
    cardPIN: null,
    storageVersion: 1,
    isWorkspace: false,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrashed: true,
    ...overrides,
  }
}

function totpRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    userId: 'user-1',
    account: 'Acct',
    encryptedSecret: 'cipher',
    metadata: null,
    createdAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrashed: true,
    ...overrides,
  }
}

function agentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    userId: 'user-1',
    workspaceId: null,
    projectId: null,
    sessionTitle: 'Session',
    updatedAt: TIMESTAMP,
    createdAt: TIMESTAMP,
    deletedAt: '2026-01-03T00:00:00.000Z',
    isTrash: true,
    ...overrides,
  }
}

function setCapabilities(
  readIds: string[],
  keychainIds: string[],
  readOwnerIds = ['user-1'],
  keychainOwnerIds = ['user-1'],
) {
  mocks.getWorkspaceCapabilities.mockResolvedValue({
    readIds,
    writeIds: readIds,
    adminIds: readIds,
    keychainIds,
  })
  mocks.getPersonalWorkspaceGrants.mockResolvedValue({
    readOwnerIds,
    writeOwnerIds: readOwnerIds,
    keychainOwnerIds,
  })
}

async function signInAs(userId = 'user-1') {
  mocks.authApi.getSession.mockResolvedValue({ user: { id: userId } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.tables = {}
  mocks.state.updates = []
  mocks.state.deletes = []
  mocks.state.deleteQueue = []
  mocks.state.limitValues = []
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.ensureTrashSchema.mockReset().mockResolvedValue(undefined)
  mocks.ensureGoalEncryptionSchema.mockReset().mockResolvedValue(undefined)
  mocks.canAccessPersonalWorkspaceEntity.mockReset().mockImplementation(async (userId: string, ownerId: string) => userId === ownerId)
  mocks.canUseWorkspaceKeychain.mockReset().mockResolvedValue(true)
  mocks.canWriteToWorkspace.mockReset().mockResolvedValue(true)
  mocks.getPersonalWorkspaceGrants.mockReset().mockResolvedValue({
    readOwnerIds: ['user-1'],
    writeOwnerIds: ['user-1'],
    keychainOwnerIds: ['user-1'],
  })
  mocks.getWorkspaceCapabilities.mockReset().mockResolvedValue({
    readIds: ['ws-1'],
    writeIds: ['ws-1'],
    adminIds: ['ws-1'],
    keychainIds: ['ws-1'],
  })
  mocks.flowWorkspaceIdFromMetadata.mockReset().mockImplementation((raw: string | null) => {
    if (!raw) return null
    try {
      const meta = JSON.parse(raw) as Record<string, unknown>
      const direct = meta.workspaceId ?? meta.projectId
      return typeof direct === 'string' && direct.trim() ? direct.trim() : null
    } catch {
      return null
    }
  })
  mocks.broadcastRealtimeEvent.mockReset().mockResolvedValue(undefined)
})

describe('trash helpers', () => {
  it('recognizes trash kinds', () => {
    expect(TRASH_RETENTION_DAYS).toBe(30)
    expect(isTrashKind('idea')).toBe(true)
    expect(isTrashKind('goal')).toBe(true)
    expect(isTrashKind('event')).toBe(true)
    expect(isTrashKind('form')).toBe(true)
    expect(isTrashKind('flow')).toBe(true)
    expect(isTrashKind('vault')).toBe(true)
    expect(isTrashKind('totp')).toBe(true)
    expect(isTrashKind('agent')).toBe(true)
    expect(isTrashKind('unknown')).toBe(false)
    expect(isTrashKind(5)).toBe(false)
    expect(isTrashKind(null)).toBe(false)
  })
})

describe('listTrashForUser', () => {
  it('lists every trash kind and filters access', async () => {
    setCapabilities(
      ['ws-1', 'ws-only', 'ws-2'],
      ['ws-1', 'owner-2'],
      ['user-1', 'owner-2', 'owner-3', 'owner-4'],
      ['user-1', 'owner-2', 'owner-4'],
    )
    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('schema'))

    queue('ideas', [
      ideaRow({ id: 'i-ws', workspaceId: 'ws-1', isEncrypted: true, deletedAt: '2026-01-05T00:00:00.000Z' }),
      ideaRow({ id: 'i-ws-bad', workspaceId: 'ws-x' }),
      ideaRow({ id: 'i-ws-nokey', workspaceId: 'ws-only', isEncrypted: true }),
      ideaRow({ id: 'i-ws-plain', workspaceId: 'ws-only' }),
      ideaRow({ id: 'i-own', updatedAt: null, deletedAt: null, title: '' }),
      ideaRow({ id: 'i-own-enc', isEncrypted: true, deletedAt: '' }),
      ideaRow({ id: 'i-shared', userId: 'owner-2', isEncrypted: true }),
      ideaRow({ id: 'i-shared-nokey', userId: 'owner-3', isEncrypted: true }),
      ideaRow({ id: 'i-shared-plain', userId: 'owner-3' }),
      ideaRow({ id: 'i-unknown', userId: 'owner-x' }),
    ])
    queue('goals', [
      goalRow({ id: 'g-ws', workspaceId: 'ws-1', isEncrypted: true }),
      goalRow({ id: 'g-ws-bad', workspaceId: 'ws-x' }),
      goalRow({ id: 'g-ws-nokey', workspaceId: 'ws-only', isEncrypted: true }),
      goalRow({ id: 'g-own', title: '', updatedAt: null, deletedAt: null }),
      goalRow({ id: 'g-shared', userId: 'owner-2', isEncrypted: true }),
      goalRow({ id: 'g-shared-bad', userId: 'owner-2', isEncrypted: true, workspaceId: null }),
      goalRow({ id: 'g-shared-nokey', userId: 'owner-3', isEncrypted: true }),
      goalRow({ id: 'g-shared-plain', userId: 'owner-3' }),
      goalRow({ id: 'g-unknown', userId: 'owner-x' }),
    ])
    queue('events', [
      eventRow({ id: 'e-ws', workspaceId: 'ws-1' }),
      eventRow({ id: 'e-ws-bad', workspaceId: 'ws-x' }),
      eventRow({ id: 'e-own', title: '', deletedAt: null, updatedAt: null }),
    ])
    queue('forms', [
      formRow({ id: 'f-ws', workspaceId: 'ws-1' }),
      formRow({ id: 'f-ws-bad', workspaceId: 'ws-x' }),
      formRow({ id: 'f-own', title: '', deletedAt: null, updatedAt: null }),
    ])
    queue('workflows', [
      flowRow({
        id: 'fl-meta',
        metadata: JSON.stringify({ workspaceId: ' ws-1 ' }),
        updatedAt: null,
        createdAt: TIMESTAMP,
      }),
      flowRow({ id: 'fl-link', metadata: null, name: '', deletedAt: null, updatedAt: null, createdAt: TIMESTAMP }),
      flowRow({ id: 'fl-meta-bad', metadata: JSON.stringify({ projectId: 'ws-x' }) }),
      flowRow({ id: 'fl-link-bad' }),
      flowRow({ id: 'fl-empty', name: '', deletedAt: null, updatedAt: null, createdAt: null }),
    ])
    queue('workspaceObjects', [
      { entityId: 'fl-link', workspaceId: 'ws-bad' },
      { entityId: 'fl-link', workspaceId: 'ws-1' },
      { entityId: 'fl-link-bad', workspaceId: 'ws-bad' },
    ])
    queue('vaultItems', [
      vaultRow({ id: 'v-ws', workspaceId: 'ws-1', title: '' }),
      vaultRow({ id: 'v-ws-bad', workspaceId: 'ws-x' }),
      vaultRow({ id: 'v-ws-nokey', workspaceId: 'ws-only' }),
      vaultRow({ id: 'v-own', title: '', type: '' }),
      vaultRow({ id: 'v-shared', userId: 'owner-2', isEncrypted: true }),
      vaultRow({ id: 'v-shared-bad', userId: 'owner-4', isEncrypted: true }),
      vaultRow({ id: 'v-shared-plain', userId: 'owner-3', isEncrypted: true }),
    ])
    queue('totpSecrets', [
      totpRow({ id: 't-linked-ok', account: '', metadata: JSON.stringify({ updatedAt: 'meta-v' }) }),
      totpRow({ id: 't-linked-bad', metadata: '{bad' }),
      totpRow({ id: 't-own-meta-bad', metadata: JSON.stringify({ workspaceId: 'ws-bad' }), createdAt: null }),
      totpRow({ id: 't-own-meta-good', metadata: JSON.stringify({ workspaceId: 'ws-1', updatedAt: 5 }) }),
      totpRow({ id: 't-own-meta-array', metadata: JSON.stringify([1]) }),
      totpRow({ id: 't-own-meta-prim', metadata: JSON.stringify('str') }),
      totpRow({ id: 't-other-nolinks', userId: 'owner-2', metadata: JSON.stringify({ workspaceId: 'ws-bad' }) }),
    ])
    queue('workspaceObjects', [
      { entityId: 't-linked-ok' },
      { entityId: 't-linked-ok' },
    ])
    queue('workspaceObjects', [
      { entityId: 't-linked-ok', workspaceId: 'ws-1' },
      { entityId: 't-linked-ok', workspaceId: 'ws-1' },
      { entityId: 't-linked-bad', workspaceId: 'ws-bad' },
    ])
    queue('totpSecrets', [
      totpRow({ id: 'c-linked', userId: 'owner-2', account: '' }),
      totpRow({ id: 't-other-nolinks', userId: 'owner-2' }),
      totpRow({ id: 'c-push', userId: 'owner-4', account: 'Pushed' }),
    ])
    queue('workspaceObjects', [
      { entityId: 'c-linked' },
      { entityId: 't-other-nolinks' },
    ])
    queue('agenticSessions', [
      agentRow({ id: 'a-ws', workspaceId: 'ws-1', projectId: 'ws-x', sessionTitle: '' }),
      agentRow({ id: 'a-proj', projectId: 'ws-1' }),
      agentRow({ id: 'a-proj-bad', projectId: 'ws-bad' }),
      agentRow({ id: 'a-link-bad', workspaceId: 'ws-1' }),
      agentRow({ id: 'a-link-allow', sessionTitle: '', updatedAt: null, createdAt: TIMESTAMP }),
      agentRow({ id: 'a-empty', sessionTitle: '', deletedAt: null, updatedAt: null, createdAt: null }),
    ])
    queue('workspaceObjects', [
      { entityId: 'a-ws', workspaceId: 'ws-1' },
      { entityId: 'a-ws', workspaceId: 'ws-1' },
      { entityId: 'a-link-bad', workspaceId: 'ws-bad' },
      { entityId: 'a-link-allow', workspaceId: 'ws-bad' },
      { entityId: 'a-link-allow', workspaceId: 'ws-1' },
    ])

    const items = await listTrashForUser('user-1')
    const ids = items.map((item) => item.id)
    expect(ids).toContain('i-ws')
    expect(ids).toContain('i-ws-plain')
    expect(ids).toContain('i-own')
    expect(ids).toContain('i-own-enc')
    expect(ids).toContain('i-shared')
    expect(ids).toContain('i-shared-plain')
    expect(ids).not.toContain('i-ws-bad')
    expect(ids).not.toContain('i-ws-nokey')
    expect(ids).not.toContain('i-shared-nokey')
    expect(ids).not.toContain('i-unknown')

    expect(ids).toContain('g-ws')
    expect(ids).toContain('g-own')
    expect(ids).toContain('g-shared')
    expect(ids).toContain('g-shared-plain')
    expect(ids).not.toContain('g-ws-bad')
    expect(ids).not.toContain('g-ws-nokey')
    expect(ids).not.toContain('g-shared-nokey')
    expect(ids).not.toContain('g-unknown')

    expect(ids).toContain('e-ws')
    expect(ids).toContain('e-own')
    expect(ids).not.toContain('e-ws-bad')
    expect(ids).toContain('f-ws')
    expect(ids).toContain('f-own')
    expect(ids).not.toContain('f-ws-bad')

    expect(ids).toContain('fl-meta')
    expect(ids).toContain('fl-link')
    expect(ids).toContain('fl-empty')
    expect(ids).not.toContain('fl-meta-bad')
    expect(ids).not.toContain('fl-link-bad')

    expect(ids).toContain('v-ws')
    expect(ids).toContain('v-own')
    expect(ids).toContain('v-shared')
    expect(ids).not.toContain('v-ws-bad')
    expect(ids).not.toContain('v-ws-nokey')
    expect(ids).not.toContain('v-shared-bad')
    expect(ids).not.toContain('v-shared-plain')

    expect(ids).toContain('t-linked-ok')
    expect(ids).toContain('t-own-meta-good')
    expect(ids).toContain('t-own-meta-array')
    expect(ids).toContain('t-own-meta-prim')
    expect(ids).toContain('t-other-nolinks')
    expect(ids).toContain('c-push')
    expect(ids).not.toContain('t-linked-bad')
    expect(ids).not.toContain('t-own-meta-bad')
    expect(ids).not.toContain('c-linked')

    expect(ids).toContain('a-ws')
    expect(ids).toContain('a-proj')
    expect(ids).toContain('a-link-allow')
    expect(ids).toContain('a-empty')
    expect(ids).not.toContain('a-proj-bad')
    expect(ids).not.toContain('a-link-bad')

    const deletedAtOrder = items.map((item) => item.deletedAt)
    expect(deletedAtOrder).toEqual([...deletedAtOrder].sort((a, b) => b.localeCompare(a)))
    const vaultItem = items.find((item) => item.id === 'v-ws')
    expect(vaultItem?.payload).toMatchObject({ id: 'v-ws', isTrashed: true })
  })

  it('handles empty scopes, empty result queues, and limit clamps', async () => {
    setCapabilities([], [], ['user-1'], ['user-1'])
    queue('ideas', [])
    queue('goals', [])
    queue('events', [])
    queue('forms', [])
    queue('workflows', [])
    queue('vaultItems', [])
    queue('totpSecrets', [])
    queue('agenticSessions', [])
    expect(await listTrashForUser('user-1', 0)).toEqual([])
    expect(mocks.state.limitValues.every((value) => value === 1)).toBe(true)

    mocks.state.limitValues = []
    expect(await listTrashForUser('user-1', 999)).toEqual([])
    expect(mocks.state.limitValues.every((value) => value === 200)).toBe(true)
  })

  it('skips failing kinds and handles personal scope guards', async () => {
    setCapabilities(['ws-1'], ['ws-1'], ['user-1', 'owner-2'], ['user-1'])
    for (const table of [
      'ideas',
      'goals',
      'events',
      'forms',
      'workflows',
      'vaultItems',
      'totpSecrets',
      'agenticSessions',
    ]) {
      queue(table, [mocks.reject(new Error(`${table} down`))])
    }
    expect(await listTrashForUser('user-1')).toEqual([])
  })

  it('trims list limit extremes and handles null personal scope', async () => {
    setCapabilities([], [], ['user-1', 'owner-2'], ['user-1'])
    ;(mocks.and as any).mockReturnValueOnce(undefined)
    for (const table of ['ideas', 'goals', 'events', 'forms', 'workflows', 'vaultItems', 'totpSecrets', 'agenticSessions']) {
      queue(table, [])
    }
    expect(await listTrashForUser('user-1')).toEqual([])
  })

  it('handles null personal scope guards for every scoped kind', async () => {
    setCapabilities([], [], ['user-1', 'owner-2'], ['user-1', 'owner-2'])
    let calls = 0
    ;(mocks.and as any).mockImplementation((...items: unknown[]) => {
      calls += 1
      return calls === 3 || calls === 5 || calls === 7 || calls === 10 ? undefined : { op: 'and', items }
    })
    expect(await listTrashForUser('user-1')).toEqual([])
    mocks.and.mockImplementation((...items: unknown[]) => ({ op: 'and', items }))
  })

  it('lists through the server function for signed in and signed out users', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    expect(await (listTrash as any)()).toEqual([])

    await signInAs()
    queue('ideas', [ideaRow()])
    const items = await (listTrash as any)({})
    expect(items.map((item: { id: string }) => item.id)).toContain('i1')
  })

  it('covers empty workflow and totp link batches', async () => {
    setCapabilities(['ws-1'], ['ws-1'], ['user-1'], ['user-1'])
    for (const table of ['ideas', 'goals', 'events', 'forms', 'vaultItems', 'agenticSessions']) {
      queue(table, [])
    }
    queue('workflows', [])
    queue('totpSecrets', [])
    expect(await listTrashForUser('user-1')).toEqual([])

    setCapabilities(['ws-1'], ['ws-1'], ['user-1'], ['user-1', 'owner-2'])
    expect(await listTrashForUser('user-1')).toEqual([])
  })
})

describe('restoreTrashItemForUser', () => {
  it('restores ideas with access, stale, and active branches', async () => {
    queue('ideas', [])
    await expect(restoreTrashItemForUser('user-1', 'idea', 'missing')).rejects.toThrow('Item not found')

    queue('ideas', [ideaRow({ userId: 'other' })])
    await expect(restoreTrashItemForUser('user-1', 'idea', 'i1')).rejects.toThrow('You do not have access')

    queue('ideas', [ideaRow({ isTrashed: false, updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'idea', 'i1')).toEqual({
      kind: 'idea',
      id: 'i1',
      restored: true,
      updatedAt: 'v2',
    })

    queue('ideas', [ideaRow({ updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'idea', 'i1', 'v1')).toMatchObject({
      kind: 'idea',
      id: 'i1',
      restored: true,
      conflict: 'stale',
      currentUpdatedAt: 'v2',
    })

    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('schema'))
    queue('ideas', [ideaRow({ workspaceId: 'ws-1', isEncrypted: true })])
    mocks.canUseWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'idea', 'i1')).rejects.toThrow('You do not have access')

    queue('ideas', [ideaRow({ workspaceId: 'ws-1', deletedAt: null })])
    mocks.state.updates = []
    const result = await restoreTrashItemForUser('user-1', 'idea', 'i1', null)
    expect(result.restored).toBe(true)
    expect(mocks.state.updates[0]).toMatchObject({
      table: 'ideas',
      set: { isTrashed: false, deletedAt: null },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'idea', tableId: 'ideas', action: 'update', workspaceId: 'ws-1' }),
    )
  })

  it('restores goals including encrypted workspace access and stale conflicts', async () => {
    queue('goals', [])
    await expect(restoreTrashItemForUser('user-1', 'goal', 'missing')).rejects.toThrow('Item not found')

    queue('goals', [goalRow({ workspaceId: 'ws-1', isEncrypted: true })])
    mocks.canUseWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'goal', 'g1')).rejects.toThrow('You do not have access')

    queue('goals', [goalRow({ workspaceId: 'ws-1', isEncrypted: true })])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'goal', 'g1')).rejects.toThrow('You do not have access')

    queue('goals', [goalRow({ isTrashed: false, updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'goal', 'g1')).toMatchObject({ restored: true, updatedAt: 'v2' })

    queue('goals', [goalRow({ updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'goal', 'g1', 'v1')).toMatchObject({ conflict: 'stale' })

    queue('goals', [goalRow({ workspaceId: 'ws-1', isEncrypted: true })])
    mocks.state.updates = []
    const result = await restoreTrashItemForUser('user-1', 'goal', 'g1')
    expect(result.restored).toBe(true)
    expect(mocks.state.updates[0]).toMatchObject({ table: 'goals', set: { isTrashed: false } })
  })

  it('restores events across trash flags and access failures', async () => {
    queue('events', [])
    await expect(restoreTrashItemForUser('user-1', 'event', 'missing')).rejects.toThrow('Item not found')

    queue('events', [eventRow({ creatorId: 'other' })])
    await expect(restoreTrashItemForUser('user-1', 'event', 'e1')).rejects.toThrow('You do not have access')

    queue('events', [eventRow({ isTrash: false, isDeleted: false, updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'event', 'e1')).toMatchObject({ restored: true, updatedAt: 'v2' })

    queue('events', [eventRow({ isTrash: false, isDeleted: true, updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'event', 'e1', 'v1')).toMatchObject({ conflict: 'stale' })

    queue('events', [eventRow()])
    const restored = await restoreTrashItemForUser('user-1', 'event', 'e1')
    expect(restored.restored).toBe(true)
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: 'events',
      set: { isTrash: false, isDeleted: false, deletedAt: null },
    })
  })

  it('restores forms across active, stale, denied, and success paths', async () => {
    queue('forms', [])
    await expect(restoreTrashItemForUser('user-1', 'form', 'missing')).rejects.toThrow('Item not found')

    queue('forms', [formRow({ userId: 'other' })])
    await expect(restoreTrashItemForUser('user-1', 'form', 'f1')).rejects.toThrow('You do not have access')

    queue('forms', [formRow({ isTrash: false, updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'form', 'f1')).toMatchObject({ restored: true, updatedAt: 'v2' })

    queue('forms', [formRow({ updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'form', 'f1', 'v1')).toMatchObject({ conflict: 'stale' })

    queue('forms', [formRow({ workspaceId: 'ws-1' })])
    expect((await restoreTrashItemForUser('user-1', 'form', 'f1')).restored).toBe(true)
    expect(mocks.state.updates.at(-1)).toMatchObject({ table: 'forms', set: { isTrash: false } })
  })

  it('restores flows with workspace links, fallback timestamps, and stale conflicts', async () => {
    queue('workflows', [])
    await expect(restoreTrashItemForUser('user-1', 'flow', 'missing')).rejects.toThrow('Item not found')

    queue('workflows', [flowRow({ ownerId: null, metadata: null })])
    queue('workspaceObjects', [])
    await expect(restoreTrashItemForUser('user-1', 'flow', 'fl1')).rejects.toThrow('You do not have access')

    queue('workflows', [flowRow({ ownerId: null, metadata: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }, { workspaceId: '' }, { workspaceId: 'ws-1' }])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'flow', 'fl1')).rejects.toThrow('You do not have access')

    queue('workflows', [flowRow({ isTrash: false, updatedAt: null, createdAt: 'created' })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'flow', 'fl1')).toMatchObject({ updatedAt: 'created' })

    queue('workflows', [flowRow({ isTrash: false, updatedAt: null, createdAt: null })])
    queue('workspaceObjects', [])
    const activeNoDates = await restoreTrashItemForUser('user-1', 'flow', 'fl1')
    expect(activeNoDates.updatedAt).toBeTruthy()

    queue('workflows', [flowRow({ updatedAt: 'v2', createdAt: 'v2' })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'flow', 'fl1', 'v1')).toMatchObject({ conflict: 'stale' })

    queue('workflows', [flowRow({ updatedAt: null, createdAt: 'created' })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'flow', 'fl1', 'v1')).toMatchObject({
      conflict: 'stale',
      currentUpdatedAt: 'created',
    })

    queue('workflows', [flowRow({ metadata: JSON.stringify({ projectId: ' ws-meta ' }), updatedAt: 'v2', createdAt: 'v2' })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    expect(await restoreTrashItemForUser('user-1', 'flow', 'fl1', 'v1')).toMatchObject({
      conflict: 'stale',
      currentUpdatedAt: 'v2',
    })

    queue('workflows', [flowRow({ metadata: JSON.stringify({ workspaceId: 'ws-meta' }) })])
    queue('workspaceObjects', [])
    mocks.state.updates = []
    expect((await restoreTrashItemForUser('user-1', 'flow', 'fl1')).restored).toBe(true)
    expect(mocks.state.updates.at(-1)).toMatchObject({ table: 'workflows', set: { isTrash: false } })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'flow', workspaceId: 'ws-meta' }),
    )

    queue('workflows', [flowRow({ metadata: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    expect((await restoreTrashItemForUser('user-1', 'flow', 'fl1')).restored).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'flow', workspaceId: 'ws-1' }),
    )

    queue('workflows', [flowRow({ metadata: null })])
    queue('workspaceObjects', [])
    expect((await restoreTrashItemForUser('user-1', 'flow', 'fl1')).restored).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'flow', workspaceId: null }),
    )
  })

  it('restores vault items with keychain checks and stale conflicts', async () => {
    queue('vaultItems', [])
    await expect(restoreTrashItemForUser('user-1', 'vault', 'missing')).rejects.toThrow('Item not found')

    queue('vaultItems', [vaultRow({ workspaceId: 'ws-1' })])
    mocks.canUseWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'vault', 'v1')).rejects.toThrow('You do not have access')

    queue('vaultItems', [vaultRow({ userId: 'other' })])
    await expect(restoreTrashItemForUser('user-1', 'vault', 'v1')).rejects.toThrow('You do not have access')

    queue('vaultItems', [vaultRow({ isTrashed: false, updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'vault', 'v1')).toMatchObject({ restored: true, updatedAt: 'v2' })

    queue('vaultItems', [vaultRow({ updatedAt: 'v2' })])
    expect(await restoreTrashItemForUser('user-1', 'vault', 'v1', 'v1')).toMatchObject({ conflict: 'stale' })

    queue('vaultItems', [vaultRow({ workspaceId: 'ws-1' })])
    expect((await restoreTrashItemForUser('user-1', 'vault', 'v1')).restored).toBe(true)
    expect(mocks.state.updates.at(-1)).toMatchObject({ table: 'vaultItems', set: { isTrashed: false } })
  })

  it('restores totp entries with link and metadata variants', async () => {
    queue('totpSecrets', [])
    await expect(restoreTrashItemForUser('user-1', 'totp', 'missing')).rejects.toThrow('Item not found')

    queue('totpSecrets', [{ userId: 'other' }])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'totp', 't1')).rejects.toThrow('You do not have access')

    queue('totpSecrets', [{ userId: 'user-1' }])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }, { workspaceId: 'ws-2' }])
    mocks.canUseWorkspaceKeychain.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'totp', 't1')).rejects.toThrow('You do not have access')

    queue('totpSecrets', [totpRow({ metadata: JSON.stringify({ updatedAt: 'v2' }), isTrashed: false })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'totp', 't1')).toMatchObject({ updatedAt: 'v2' })

    queue('totpSecrets', [totpRow({ metadata: JSON.stringify({ updatedAt: 'v2' }), createdAt: 'c1' })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'totp', 't1', 'v1')).toMatchObject({
      conflict: 'stale',
      currentUpdatedAt: 'v2',
    })

    queue('totpSecrets', [totpRow({ metadata: null, createdAt: 'c1', isTrashed: false })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'totp', 't1')).toMatchObject({ updatedAt: 'c1' })

    queue('totpSecrets', [totpRow({ metadata: null, createdAt: null, isTrashed: false })])
    queue('workspaceObjects', [])
    expect((await restoreTrashItemForUser('user-1', 'totp', 't1')).updatedAt).toBeTruthy()

    queue('totpSecrets', [totpRow({ metadata: JSON.stringify({ workspaceId: 'ws-1', updatedAt: 5 }) })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    const restored = await restoreTrashItemForUser('user-1', 'totp', 't1', null)
    expect(restored.restored).toBe(true)
    const update = mocks.state.updates.at(-1)
    expect(update?.table).toBe('totpSecrets')
    expect(update?.set).toMatchObject({ isTrashed: false, deletedAt: null })
    expect(JSON.parse(String(update?.set.metadata))).toMatchObject({ workspaceId: 'ws-1' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'totp', tableId: 'totp_secrets', workspaceId: null }),
    )

    queue('totpSecrets', [totpRow({ metadata: '{bad' })])
    queue('workspaceObjects', [])
    expect((await restoreTrashItemForUser('user-1', 'totp', 't1')).restored).toBe(true)
  })

  it('restores agent sessions with workspace links and timestamp fallbacks', async () => {
    queue('agenticSessions', [])
    await expect(restoreTrashItemForUser('user-1', 'agent', 'missing')).rejects.toThrow('Item not found')

    queue('agenticSessions', [agentRow({ userId: 'other', workspaceId: 'ws-1' })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(restoreTrashItemForUser('user-1', 'agent', 'a1')).rejects.toThrow('You do not have access')

    queue('agenticSessions', [agentRow({ isTrash: false, updatedAt: 'v2' })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'agent', 'a1')).toMatchObject({ updatedAt: 'v2' })

    queue('agenticSessions', [agentRow({ updatedAt: 'v2' })])
    queue('workspaceObjects', [])
    expect(await restoreTrashItemForUser('user-1', 'agent', 'a1', 'v1')).toMatchObject({ conflict: 'stale' })

    queue('agenticSessions', [agentRow({ workspaceId: 'ws-1', projectId: 'ws-2' })])
    queue('workspaceObjects', [])
    expect((await restoreTrashItemForUser('user-1', 'agent', 'a1')).restored).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: 'ws-1' }),
    )

    queue('agenticSessions', [agentRow({ workspaceId: null, projectId: 'ws-2' })])
    queue('workspaceObjects', [])
    expect((await restoreTrashItemForUser('user-1', 'agent', 'a1')).restored).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: 'ws-2' }),
    )

    queue('agenticSessions', [agentRow({ workspaceId: null, projectId: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-3' }])
    expect((await restoreTrashItemForUser('user-1', 'agent', 'a1')).restored).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: 'ws-3' }),
    )

    queue('agenticSessions', [agentRow({ workspaceId: null, projectId: null })])
    queue('workspaceObjects', [])
    expect((await restoreTrashItemForUser('user-1', 'agent', 'a1')).restored).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: null }),
    )
  })

  it('validates and runs the restore server function', async () => {
    expect(() =>
      (restoreTrashItem as any)({ data: { kind: 'unknown', id: 'x' } }),
    ).toThrow('Unknown trash item kind')

    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (restoreTrashItem as any)({ data: { kind: 'idea', id: 5 } }),
    ).rejects.toThrow('Sign in to restore items')

    await signInAs()
    queue('ideas', [ideaRow({ updatedAt: 'v2' })])
    const restored = await (restoreTrashItem as any)({
      data: { kind: 'idea', id: 5, expectedUpdatedAt: '   ' },
    })
    expect(restored).toMatchObject({ kind: 'idea', restored: true })
  })
})

describe('purgeTrashItemForUser', () => {
  const simpleKinds = [
    ['idea', 'ideas', ideaRow],
    ['goal', 'goals', goalRow],
    ['event', 'events', eventRow],
    ['form', 'forms', formRow],
    ['vault', 'vaultItems', vaultRow],
  ] as const

  it('purges simple kinds with missing, denied, and success paths', async () => {
    for (const [kind, table, makeRow] of simpleKinds) {
      queue(table, [])
      await expect(purgeTrashItemForUser('user-1', kind, 'missing')).rejects.toThrow('Item not found')

      const row = makeRow()
      const ownerKey = kind === 'event' ? 'creatorId' : 'userId'
      queue(table, [{ ...row, [ownerKey]: 'other' }])
      await expect(purgeTrashItemForUser('user-1', kind, 'id')).rejects.toThrow(
        'You do not have access',
      )

      mocks.state.deletes = []
      queue(table, [row])
      const result = await purgeTrashItemForUser('user-1', kind, String(row.id))
      expect(result).toEqual({ kind, id: String(row.id), purged: true })
      expect(mocks.state.deletes.some((op) => op.table === table)).toBe(true)
    }
  })

  it('cleans related rows for forms and agents and swallows cleanup errors', async () => {
    queue('forms', [formRow()])
    mocks.state.deletes = []
    await purgeTrashItemForUser('user-1', 'form', 'f1')
    expect(mocks.state.deletes.map((op) => op.table)).toEqual(['forms', 'workspaceObjects', 'formResponses'])

    queue('agenticSessions', [agentRow()])
    queue('workspaceObjects', [])
    mocks.state.deletes = []
    await purgeTrashItemForUser('user-1', 'agent', 'a1')
    expect(mocks.state.deletes.map((op) => op.table)).toEqual([
      'agenticSessions',
      'workspaceObjects',
      'agenticSessionMessages',
      'agenticSessionCheckpoints',
    ])

    queue('forms', [formRow()])
    mocks.state.deletes = []
    mocks.state.deleteQueue.push(undefined, undefined, new Error('responses fail'))
    await expect(purgeTrashItemForUser('user-1', 'form', 'f1')).resolves.toMatchObject({ purged: true })

    queue('agenticSessions', [agentRow()])
    queue('workspaceObjects', [])
    mocks.state.deletes = []
    mocks.state.deleteQueue.push(undefined, undefined, new Error('messages fail'))
    await expect(purgeTrashItemForUser('user-1', 'agent', 'a1')).resolves.toMatchObject({ purged: true })

    queue('ideas', [ideaRow()])
    mocks.state.deletes = []
    mocks.state.deleteQueue.push(undefined, new Error('links fail'))
    await expect(purgeTrashItemForUser('user-1', 'idea', 'i1')).resolves.toMatchObject({ purged: true })

    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('schema'))
    queue('ideas', [ideaRow()])
    await expect(purgeTrashItemForUser('user-1', 'idea', 'i1')).resolves.toMatchObject({ purged: true })
  })

  it('purges flows across workspace fallback branches', async () => {
    queue('workflows', [])
    await expect(purgeTrashItemForUser('user-1', 'flow', 'missing')).rejects.toThrow('Item not found')

    queue('workflows', [flowRow({ ownerId: null, metadata: null })])
    queue('workspaceObjects', [])
    await expect(purgeTrashItemForUser('user-1', 'flow', 'fl1')).rejects.toThrow('You do not have access')

    queue('workflows', [flowRow({ metadata: JSON.stringify({ workspaceId: 'ws-meta' }) })])
    queue('workspaceObjects', [])
    mocks.state.deletes = []
    await purgeTrashItemForUser('user-1', 'flow', 'fl1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'flow', workspaceId: 'ws-meta', action: 'delete' }),
    )

    queue('workflows', [flowRow({ metadata: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-link' }, { workspaceId: 'ws-1' }])
    await purgeTrashItemForUser('user-1', 'flow', 'fl1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'flow', workspaceId: 'ws-link' }),
    )

    queue('workflows', [flowRow({ metadata: null })])
    queue('workspaceObjects', [])
    await purgeTrashItemForUser('user-1', 'flow', 'fl1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'flow', workspaceId: null }),
    )
  })

  it('purges vault items and totp entries', async () => {
    queue('vaultItems', [])
    await expect(purgeTrashItemForUser('user-1', 'vault', 'missing')).rejects.toThrow('Item not found')
    queue('vaultItems', [vaultRow({ userId: 'other' })])
    await expect(purgeTrashItemForUser('user-1', 'vault', 'v1')).rejects.toThrow('You do not have access')
    queue('vaultItems', [vaultRow()])
    expect(await purgeTrashItemForUser('user-1', 'vault', 'v1')).toEqual({ kind: 'vault', id: 'v1', purged: true })

    queue('totpSecrets', [])
    await expect(purgeTrashItemForUser('user-1', 'totp', 'missing')).rejects.toThrow('Item not found')
    queue('totpSecrets', [totpRow({ userId: 'other' })])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(purgeTrashItemForUser('user-1', 'totp', 't1')).rejects.toThrow('You do not have access')
    queue('totpSecrets', [totpRow()])
    queue('workspaceObjects', [])
    expect(await purgeTrashItemForUser('user-1', 'totp', 't1')).toEqual({ kind: 'totp', id: 't1', purged: true })
  })

  it('purges agent sessions across workspace fallback branches', async () => {
    queue('agenticSessions', [])
    await expect(purgeTrashItemForUser('user-1', 'agent', 'missing')).rejects.toThrow('Item not found')

    queue('agenticSessions', [agentRow({ userId: 'other', workspaceId: 'ws-1' })])
    queue('workspaceObjects', [])
    mocks.canWriteToWorkspace.mockResolvedValueOnce(false)
    await expect(purgeTrashItemForUser('user-1', 'agent', 'a1')).rejects.toThrow('You do not have access')

    queue('agenticSessions', [agentRow({ workspaceId: 'ws-1', projectId: 'ws-2' })])
    queue('workspaceObjects', [])
    await purgeTrashItemForUser('user-1', 'agent', 'a1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: 'ws-1' }),
    )

    queue('agenticSessions', [agentRow({ workspaceId: null, projectId: 'ws-2' })])
    queue('workspaceObjects', [])
    await purgeTrashItemForUser('user-1', 'agent', 'a1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: 'ws-2' }),
    )

    queue('agenticSessions', [agentRow({ workspaceId: null, projectId: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-3' }])
    await purgeTrashItemForUser('user-1', 'agent', 'a1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: 'ws-3' }),
    )

    queue('agenticSessions', [agentRow({ workspaceId: null, projectId: null })])
    queue('workspaceObjects', [])
    await purgeTrashItemForUser('user-1', 'agent', 'a1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'agent', workspaceId: null }),
    )
  })

  it('validates and runs the purge server function', async () => {
    expect(() =>
      (purgeTrashItem as any)({ data: { kind: 'nope', id: 'x' } }),
    ).toThrow('Unknown trash item kind')

    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (purgeTrashItem as any)({ data: { kind: 'idea', id: 1 } }),
    ).rejects.toThrow('Sign in to delete items')

    await signInAs()
    queue('ideas', [ideaRow()])
    expect(await (purgeTrashItem as any)({ data: { kind: 'idea', id: 1 } })).toEqual({
      kind: 'idea',
      id: '1',
      purged: true,
    })
  })
})

describe('purgeExpiredTrash', () => {
  it('purges expired rows for every kind and reports totals', async () => {
    queue('ideas', [{ id: 'i1', userId: 'user-1', workspaceId: null }])
    queue('goals', [{ id: 'g1', userId: 'user-1', workspaceId: 'ws-1' }])
    queue('events', [{ id: 'e1', userId: 'user-1', workspaceId: null }])
    queue('forms', [{ id: 'f1', userId: 'user-1', workspaceId: null }])
    queue('workflows', [{ id: 'fl1', userId: null }])
    queue('vaultItems', [{ id: 'v1', userId: 'user-1', workspaceId: null }])
    queue('totpSecrets', [{ id: 't1', userId: 'user-1' }])
    queue('agenticSessions', [{ id: 'a1', userId: 'user-1', workspaceId: null }])

    const result = await purgeExpiredTrash({ limit: 10, budgetMs: 5000, now: 1_700_000_000_000 })
    expect(result).toEqual({
      idea: 1,
      goal: 1,
      event: 1,
      form: 1,
      flow: 1,
      vault: 1,
      totp: 1,
      agent: 1,
      total: 8,
      done: true,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'flow', userId: '', workspaceId: null, action: 'delete' }),
    )
    expect(mocks.state.deletes.some((op) => op.table === 'formResponses')).toBe(true)
    expect(mocks.state.deletes.some((op) => op.table === 'agenticSessionMessages')).toBe(true)
  })

  it('clamps options and handles default options', async () => {
    mocks.ensureTrashSchema.mockRejectedValueOnce(new Error('schema'))
    const defaults = await purgeExpiredTrash()
    expect(defaults.total).toBe(0)
    expect(defaults.done).toBe(true)
    expect(mocks.state.limitValues.every((value) => value === 100)).toBe(true)

    mocks.state.limitValues = []
    await purgeExpiredTrash({ limit: 0, budgetMs: 0, now: 10 })
    expect(mocks.state.limitValues.every((value) => value === 1)).toBe(true)

    mocks.state.limitValues = []
    await purgeExpiredTrash({ limit: 999, budgetMs: 999_999 })
    expect(mocks.state.limitValues.every((value) => value === 500)).toBe(true)
  })

  it('marks incomplete runs when the time budget is exhausted', async () => {
    queue('ideas', [
      { id: 'i1', userId: 'user-1', workspaceId: null },
      { id: 'i2', userId: 'user-1', workspaceId: null },
    ])
    const nowSpy = vi.spyOn(Date, 'now')
    nowSpy.mockReturnValueOnce(0).mockReturnValueOnce(2_000)
    const result = await purgeExpiredTrash({ budgetMs: 1_000, now: 5 })
    nowSpy.mockRestore()
    expect(result.done).toBe(false)
    expect(result.total).toBe(0)
    expect(mocks.state.deletes).toEqual([])
  })

  it('marks incomplete runs on row failures and query failures', async () => {
    queue('ideas', [
      { id: 'i1', userId: 'user-1', workspaceId: null },
      { id: 'i2', userId: 'user-1', workspaceId: null },
    ])
    mocks.state.deleteQueue.push(new Error('delete failed'))
    const partial = await purgeExpiredTrash({ now: 5 })
    expect(partial.idea).toBe(1)
    expect(partial.total).toBe(1)
    expect(partial.done).toBe(false)

    for (const table of [
      'ideas',
      'goals',
      'events',
      'forms',
      'workflows',
      'vaultItems',
      'totpSecrets',
      'agenticSessions',
    ]) {
      queue(table, [mocks.reject(new Error(`${table} down`))])
    }
    const failed = await purgeExpiredTrash({ now: 5 })
    expect(failed.total).toBe(0)
    expect(failed.done).toBe(false)
  })
})
