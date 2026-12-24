import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workspaceKeyEnvelopeAad } from '../lib/workspace-keys'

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
    inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
    deletes: [] as Array<{ table: string }>,
    returning: {} as Record<string, unknown[][]>,
    rejectInsertTables: new Set<string>(),
    insertError: 'insert failed',
    failInsertOnceTables: new Set<string>(),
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
      limit() {
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return Promise.resolve(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return Promise.resolve(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createInsert = (tableRef: any) => {
    const tableName = tableRef?.__table ?? 'unknown'
    return {
      values(values: Record<string, unknown>) {
        if (state.rejectInsertTables.has(tableName)) {
          return Promise.reject(new Error(`${state.insertError}:${tableName}`))
        }
        state.inserts.push({ table: tableName, values })
        return Promise.resolve()
      },
    }
  }

  const createUpdate = (tableRef: any) => {
    const tableName = tableRef?.__table ?? 'unknown'
    const record = { table: tableName, values: {} as Record<string, unknown> }
    const chain: Record<string, any> = {
      set(values: Record<string, unknown>) {
        record.values = values
        state.updates.push(record)
        return chain
      },
      where() {
        return chain
      },
      returning() {
        const queue = state.returning[tableName]
        const rows = queue && queue.length > 0 ? queue.shift() : []
        return Promise.resolve(rows)
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve(undefined).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return Promise.resolve(undefined).catch(onRejected)
      },
    }
    return chain
  }

  const createDelete = (tableRef: any) => {
    const tableName = tableRef?.__table ?? 'unknown'
    return {
      where() {
        state.deletes.push({ table: tableName })
        return Promise.resolve()
      },
    }
  }

  let ulidCounter = 0

  return {
    state,
    createSelect,
    createInsert,
    createUpdate,
    createDelete,
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((left: unknown) => ({ op: 'desc', left })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    ulid: vi.fn(() => `gen-${++ulidCounter}`),
    schema: {
      keychain: table('keychain'),
      totpSecrets: table('totpSecrets'),
      userIdentityKeys: table('userIdentityKeys'),
      vaultItems: table('vaultItems'),
      workspaceKeyEnvelopes: table('workspaceKeyEnvelopes'),
      workspaceKeys: table('workspaceKeys'),
      workspaceMembers: table('workspaceMembers'),
      workspaceObjects: table('workspaceObjects'),
      workspaces: table('workspaces'),
    },
    getSession: vi.fn(),
    ensureWorkspaceInviteSchema: vi.fn(),
    getWorkspaceAccess: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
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
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  or: mocks.or,
}))
vi.mock('./auth', () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
    },
  },
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((tableRef: unknown) => mocks.createInsert(tableRef)),
    update: vi.fn((tableRef: unknown) => mocks.createUpdate(tableRef)),
    delete: vi.fn((tableRef: unknown) => mocks.createDelete(tableRef)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/migrate-workspaces', () => ({
  ensureWorkspaceInviteSchema: mocks.ensureWorkspaceInviteSchema,
}))
vi.mock('./workspaces', () => ({
  getWorkspaceAccess: mocks.getWorkspaceAccess,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))

import { bootstrapWorkspaceKey, getWorkspaceKeyFanout } from './workspace-keys'

function queue(tableName: string, ...batches: unknown[][]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

function resetState() {
  mocks.state.tables = {}
  mocks.state.inserts = []
  mocks.state.updates = []
  mocks.state.deletes = []
  mocks.state.returning = {}
  mocks.state.rejectInsertTables = new Set()
  mocks.state.failInsertOnceTables = new Set()
  mocks.state.insertError = 'insert failed'
}

beforeEach(() => {
  vi.clearAllMocks()
  resetState()
  mocks.getRequestHeaders.mockReset()
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockReset()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.ensureWorkspaceInviteSchema.mockReset()
  mocks.ensureWorkspaceInviteSchema.mockResolvedValue(undefined)
  mocks.getWorkspaceAccess.mockReset()
  mocks.getWorkspaceAccess.mockResolvedValue({
    scope: 'admin',
    isOwner: true,
    keychainScope: 'write',
  })
  mocks.broadcastRealtimeEvent.mockReset()
  mocks.broadcastRealtimeEvent.mockResolvedValue(undefined)
  mocks.ulid.mockClear()
})


function envelopeFor(
  overrides: Record<string, unknown> = {},
  ids: {
    workspaceId?: string
    workspaceKeyId?: string
    epoch?: number
    recipientUserId?: string
    recipientKeyId?: string
  } = {},
) {
  const aad = workspaceKeyEnvelopeAad({
    workspaceId: ids.workspaceId ?? 'ws-1',
    workspaceKeyId: ids.workspaceKeyId ?? 'wsk-00000001',
    epoch: ids.epoch ?? 1,
    recipientUserId: ids.recipientUserId ?? 'user-1',
    recipientKeyId: ids.recipientKeyId ?? 'identity-1',
  })
  return JSON.stringify({
    v: 1,
    aad,
    epk: { kty: 'OKP', crv: 'X25519', x: 'epk-x' },
    salt: 'salt',
    iv: 'iv',
    ct: 'ct',
    ...overrides,
  })
}

function queueBootstrapSuccess(options: {
  scheme?: string | null
  existing?: Array<Record<string, unknown>>
  identity?: Array<Record<string, unknown>>
  activeEnvelope?: Array<Record<string, unknown>>
  raced?: Array<Record<string, unknown>>
} = {}) {
  queue('workspaces', [{ keyScheme: options.scheme ?? 'legacy' }])
  queue('workspaceKeys', options.existing ?? [])
  if (options.activeEnvelope) queue('workspaceKeyEnvelopes', ...options.activeEnvelope)
  if (options.raced) queue('workspaceKeys', options.raced)
  if (options.identity !== undefined) queue('userIdentityKeys', options.identity)
  else queue('userIdentityKeys', [{ keyId: 'identity-1' }])
}

describe('bootstrapWorkspaceKey', () => {
  const baseBootstrap = () => ({
    workspaceId: 'ws-1',
    id: 'wsk-00000001',
    epoch: 1,
    recipientKeyId: 'identity-1',
    wrappedWdek: envelopeFor(),
  })

  it('requires sign-in and validates inputs', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'Sign in to initialize workspace keys',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(bootstrapWorkspaceKey({ data: {} })).rejects.toThrow(
      'Workspace key details are invalid',
    )
    await expect(bootstrapWorkspaceKey({ data: { ...baseBootstrap(), workspaceId: '' } })).rejects.toThrow(
      'Workspace key details are invalid',
    )
    await expect(bootstrapWorkspaceKey({ data: { ...baseBootstrap(), id: '' } })).rejects.toThrow(
      'Workspace key details are invalid',
    )
    await expect(bootstrapWorkspaceKey({ data: { ...baseBootstrap(), id: 'short' } })).rejects.toThrow(
      'Workspace key details are invalid',
    )
    await expect(bootstrapWorkspaceKey({ data: { ...baseBootstrap(), epoch: 1.5 } })).rejects.toThrow(
      'Workspace key epoch is invalid',
    )
    await expect(bootstrapWorkspaceKey({ data: { ...baseBootstrap(), epoch: 0 } })).rejects.toThrow(
      'Workspace key epoch is invalid',
    )
    await expect(
      bootstrapWorkspaceKey({ data: { ...baseBootstrap(), recipientKeyId: '' } }),
    ).rejects.toThrow('Missing workspace key envelope')
    await expect(
      bootstrapWorkspaceKey({ data: { ...baseBootstrap(), wrappedWdek: '' } }),
    ).rejects.toThrow('Missing workspace key envelope')
  })

  it('requires admin keychain access', async () => {
    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'Only workspace admins with keychain access can initialize workspace keys',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'write',
      isOwner: false,
      keychainScope: 'write',
    })
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'Only workspace admins with keychain access can initialize workspace keys',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'admin',
      isOwner: true,
      keychainScope: null,
    })
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'Only workspace admins with keychain access can initialize workspace keys',
    )
  })

  it('rejects missing workspaces, stale epochs, and duplicate ids', async () => {
    queue('workspaces', [])
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'Workspace not found',
    )

    resetState()
    queueBootstrapSuccess({ existing: [] })
    await expect(
      bootstrapWorkspaceKey({ data: { ...baseBootstrap(), epoch: 2 } }),
    ).rejects.toThrow('Workspace key epoch is out of date; reload and try again')

    resetState()
    queueBootstrapSuccess({
      existing: [{ id: 'wsk-00000001', epoch: 1, status: 'rotated' }],
    })
    await expect(
      bootstrapWorkspaceKey({ data: { ...baseBootstrap(), epoch: 2, id: 'wsk-00000001' } }),
    ).rejects.toThrow('Workspace key ID already exists')
  })

  it('requires an active identity key', async () => {
    queueBootstrapSuccess({ identity: [] })
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'Identity key is not active',
    )
  })

  it('rejects malformed or mismatched envelopes', async () => {
    const invalidVariants: Array<Record<string, unknown> | string> = [
      '{bad',
      'null',
      '42',
      '[]',
      { v: 0 },
      { aad: 'wrong-aad' },
      { epk: null },
      { epk: 42 },
      { epk: [] },
      { epk: { kty: 'RSA', crv: 'X25519', x: 'x' } },
      { epk: { kty: 'OKP', crv: 'P-256', x: 'x' } },
      { epk: { kty: 'OKP', crv: 'X25519', x: 7 } },
      { salt: 42 },
      { iv: 42 },
      { ct: 42 },
    ]
    for (const variant of invalidVariants) {
      resetState()
      queueBootstrapSuccess({})
      const wrappedWdek =
        typeof variant === 'string'
          ? variant
          : envelopeFor(variant as Record<string, unknown>)
      await expect(
        bootstrapWorkspaceKey({
          data: { ...baseBootstrap(), wrappedWdek },
        }),
      ).rejects.toThrow()
    }
  })

  it('creates a new key and promotes the scheme', async () => {
    queueBootstrapSuccess({})
    const result = await bootstrapWorkspaceKey({ data: baseBootstrap() })
    expect(result).toEqual({ id: 'wsk-00000001', epoch: 1, created: true })
    expect(mocks.state.inserts.map((entry) => entry.table)).toEqual([
      'workspaceKeys',
      'workspaceKeyEnvelopes',
    ])
    expect(mocks.state.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'workspaces',
          values: { keyScheme: 'wdek_v1' },
        }),
      ]),
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ tableId: 'workspaces' }),
    )
  })

  it('returns existing active key when it already has an envelope', async () => {
    queueBootstrapSuccess({
      scheme: 'pending',
      existing: [{ id: 'active-key', epoch: 4, status: 'active' }],
      activeEnvelope: [[{ id: 'env-1' }]],
    })
    const result = await bootstrapWorkspaceKey({
      data: { ...baseBootstrap(), epoch: 5, id: 'wsk-00000005' },
    })
    expect(result).toEqual({ id: 'active-key', epoch: 4, created: false })
    expect(mocks.state.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table: 'workspaces', values: { keyScheme: 'wdek_v1' } }),
      ]),
    )
  })

  it('keeps wdek_v1 scheme when active key already has an envelope', async () => {
    queueBootstrapSuccess({
      scheme: 'wdek_v1',
      existing: [{ id: 'active-key', epoch: 4, status: 'active' }],
      activeEnvelope: [[{ id: 'env-1' }]],
    })
    const result = await bootstrapWorkspaceKey({
      data: { ...baseBootstrap(), epoch: 5, id: 'wsk-00000005' },
    })
    expect(result).toEqual({ id: 'active-key', epoch: 4, created: false })
    expect(mocks.state.updates).toHaveLength(0)
    expect(mocks.broadcastRealtimeEvent).not.toHaveBeenCalled()
  })

  it('rotates an active key that has no envelope', async () => {
    const activeKeyId = 'wsk-00000003'
    queueBootstrapSuccess({
      scheme: 'pending',
      existing: [{ id: 'old-active', epoch: 2, status: 'active' }],
      activeEnvelope: [[]],
    })
    const result = await bootstrapWorkspaceKey({
      data: {
        ...baseBootstrap(),
        id: activeKeyId,
        epoch: 3,
        wrappedWdek: envelopeFor({}, { workspaceKeyId: activeKeyId, epoch: 3 }),
      },
    })
    expect(result).toEqual({ id: activeKeyId, epoch: 3, created: true })
    expect(mocks.state.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'workspaceKeys',
          values: expect.objectContaining({ status: 'rotated' }),
        }),
      ]),
    )
  })

  it('returns the raced active key on insert conflict or rethrows when none exists', async () => {
    mocks.state.rejectInsertTables.add('workspaceKeys')
    queueBootstrapSuccess({
      scheme: 'wdek_v1',
      raced: [{ id: 'raced-key', epoch: 1 }],
    })
    const raced = await bootstrapWorkspaceKey({ data: baseBootstrap() })
    expect(raced).toEqual({ id: 'raced-key', epoch: 1, created: false })

    resetState()
    mocks.state.rejectInsertTables.add('workspaceKeys')
    queueBootstrapSuccess({ scheme: 'wdek_v1', raced: [] })
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'insert failed:workspaceKeys',
    )
  })

  it('deletes created key when envelope insertion fails', async () => {
    mocks.state.rejectInsertTables.add('workspaceKeyEnvelopes')
    queueBootstrapSuccess({ scheme: 'wdek_v1' })
    await expect(bootstrapWorkspaceKey({ data: baseBootstrap() })).rejects.toThrow(
      'insert failed:workspaceKeyEnvelopes',
    )
    expect(mocks.state.deletes).toEqual([{ table: 'workspaceKeys' }])
  })
})

describe('getWorkspaceKeyFanout', () => {
  it('requires sign-in and keychain access', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(getWorkspaceKeyFanout({ data: {} })).rejects.toThrow(
      'Sign in to distribute workspace keys',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'You do not have keychain access to this workspace',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'write',
      isOwner: false,
      keychainScope: null,
    })
    await expect(getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'You do not have keychain access to this workspace',
    )
  })

  it('requires initialized active keys', async () => {
    queue('workspaces', [])
    await expect(getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'Workspace keys are not initialized',
    )
    resetState()
    queue('workspaces', [{ keyScheme: 'legacy', ownerId: 'owner-1', creatorId: 'creator-1' }])
    await expect(getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'Workspace keys are not initialized',
    )
    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1', ownerId: 'owner-1', creatorId: 'creator-1' }])
    queue('workspaceKeys', [])
    await expect(getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'Workspace key is not active',
    )
  })

  it('builds recipients from permitted members and latest identities', async () => {
    queue('workspaces', [
      { keyScheme: 'wdek_v1', ownerId: 'owner-1', creatorId: 'creator-1' },
    ])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('workspaceMembers', [
      { userId: 'member-1', role: 'member', keychainScope: 'read' },
      { userId: 'member-2', role: 'member', keychainScope: null },
      { userId: 'member-3', role: 'member', keychainScope: 'read' },
      { userId: 'owner-1', role: 'owner', keychainScope: null },
      { userId: 'creator-1', role: 'member', keychainScope: null },
    ])
    queue('userIdentityKeys', [
      {
        userId: 'member-1',
        keyId: 'id-m1',
        publicKey: '{"kty":"OKP"}',
        algorithm: 'X25519',
        createdAt: 't2',
      },
      {
        userId: 'member-1',
        keyId: 'id-m1-old',
        publicKey: '{"kty":"OKP"}',
        algorithm: 'X25519',
        createdAt: 't1',
      },
      {
        userId: 'owner-1',
        keyId: 'id-owner',
        publicKey: '{}',
        algorithm: 'X25519',
        createdAt: 't1',
      },
    ])
    queue('workspaceKeyEnvelopes', [
      { recipientUserId: 'owner-1', recipientKeyId: 'id-owner' },
    ])
    const result = await getWorkspaceKeyFanout({ data: { workspaceId: ' ws-1 ' } })
    expect(result).toEqual({
      activeKey: { id: 'k2', epoch: 2 },
      recipients: [
        {
          userId: 'member-1',
          keyId: 'id-m1',
          publicKey: { kty: 'OKP' },
          algorithm: 'X25519',
        },
      ],
    })
  })

  it('returns no recipients when everyone is disallowed or lacks identities', async () => {
    queue('workspaces', [
      { keyScheme: 'wdek_v1', ownerId: null, creatorId: 'creator-1' },
    ])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('workspaceMembers', [
      { userId: 'member-2', role: 'member', keychainScope: null },
    ])
    queue('userIdentityKeys', [
      {
        userId: 'creator-1',
        keyId: 'id-creator',
        publicKey: '{}',
        algorithm: 'X25519',
        createdAt: 't1',
      },
    ])
    queue('workspaceKeyEnvelopes', [])
    const result = await getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })
    expect(result.recipients).toEqual([
      {
        userId: 'creator-1',
        keyId: 'id-creator',
        publicKey: {},
        algorithm: 'X25519',
      },
    ])

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1', ownerId: null, creatorId: null }])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('workspaceMembers', [
      { userId: 'member-2', role: 'member', keychainScope: null },
    ])
    const empty = await getWorkspaceKeyFanout({ data: { workspaceId: 'ws-1' } })
    expect(empty).toEqual({ activeKey: { id: 'k2', epoch: 2 }, recipients: [] })
  })
})
