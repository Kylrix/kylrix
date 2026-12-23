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

import {
  bootstrapWorkspaceKey,
  getMyIdentityKey,
  getWorkspaceKeyFanout,
  getWorkspaceKeyState,
  listWorkspaceObjectRewrapCandidates,
  putWorkspaceKeyEnvelope,
  registerIdentityKey,
  requestWorkspaceKeyGrant,
  rewrapWorkspaceObjectDek,
} from './workspace-keys'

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

const validPublicKey = JSON.stringify({ kty: 'OKP', crv: 'X25519', x: 'pub-x' })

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

describe('getMyIdentityKey', () => {
  it('returns null when signed out', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(getMyIdentityKey()).resolves.toBeNull()
  })

  it('returns null identity when no active row or wrapped key exists', async () => {
    queue('userIdentityKeys', [])
    await expect(getMyIdentityKey()).resolves.toEqual({ userId: 'user-1', identity: null })

    resetState()
    queue('userIdentityKeys', [
      {
        keyId: 'identity-1',
        publicKey: validPublicKey,
        algorithm: 'X25519',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])
    queue('keychain', [])
    await expect(getMyIdentityKey()).resolves.toEqual({ userId: 'user-1', identity: null })
  })

  it('returns the active identity bundle and tolerates malformed public keys', async () => {
    for (const publicKey of [validPublicKey, '{bad', '[]', '42', 'null']) {
      resetState()
      queue('userIdentityKeys', [
        {
          keyId: 'identity-1',
          publicKey,
          algorithm: 'X25519',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ])
      queue('keychain', [{ encryptedPayload: 'wrapped-private' }])
      const result = await getMyIdentityKey()
      expect(result?.identity).toMatchObject({
        keyId: 'identity-1',
        algorithm: 'X25519',
        wrappedPrivateKey: 'wrapped-private',
      })
      expect(typeof result?.identity?.publicKey).toBe('object')
    }
  })
})

describe('registerIdentityKey', () => {
  it('requires sign-in and validates key inputs', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(registerIdentityKey({ data: {} })).rejects.toThrow(
      'Sign in to register an identity key',
    )

    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(registerIdentityKey({ data: {} })).rejects.toThrow('Identity key ID is invalid')
    await expect(
      registerIdentityKey({ data: { keyId: 'short' } }),
    ).rejects.toThrow('Identity key ID is invalid')
    await expect(
      registerIdentityKey({
        data: {
          keyId: 'identity-1',
          algorithm: 'RSA',
          publicKey: validPublicKey,
          wrappedPrivateKey: 'wrapped',
        },
      }),
    ).rejects.toThrow('Unsupported identity key algorithm')
    await expect(
      registerIdentityKey({
        data: { keyId: 'identity-1', algorithm: 'X25519', publicKey: '', wrappedPrivateKey: 'w' },
      }),
    ).rejects.toThrow('Missing identity key material')
    await expect(
      registerIdentityKey({
        data: { keyId: 'identity-1', algorithm: 'X25519', publicKey: 'x', wrappedPrivateKey: '' },
      }),
    ).rejects.toThrow('Missing identity key material')
    await expect(
      registerIdentityKey({
        data: {
          keyId: 'identity-1',
          algorithm: 'X25519',
          publicKey: '{bad',
          wrappedPrivateKey: 'w',
        },
      }),
    ).rejects.toThrow('Identity public key is invalid')

    for (const badKey of [
      { kty: 'RSA', crv: 'X25519', x: 'x' },
      { kty: 'OKP', crv: 'P-256', x: 'x' },
      { kty: 'OKP', crv: 'X25519', x: 1 },
    ]) {
      await expect(
        registerIdentityKey({
          data: {
            keyId: 'identity-1',
            algorithm: 'X25519',
            publicKey: JSON.stringify(badKey),
            wrappedPrivateKey: 'w',
          },
        }),
      ).rejects.toThrow('Identity public key is invalid')
    }
  })

  it('returns existing active identity without rewriting', async () => {
    queue('userIdentityKeys', [{ id: 'row-1', publicKey: validPublicKey }])
    const result = await registerIdentityKey({
      data: {
        keyId: ' identity-1 ',
        publicKey: validPublicKey,
        wrappedPrivateKey: 'wrapped',
      },
    })
    expect(result).toEqual({ ok: true, keyId: 'identity-1' })
    expect(mocks.state.inserts).toHaveLength(0)
    expect(mocks.state.updates).toHaveLength(0)
  })

  it('revokes previous keys and inserts the new identity and keychain row', async () => {
    queue('userIdentityKeys', [])
    const result = await registerIdentityKey({
      data: {
        keyId: ' identity-1 ',
        publicKey: validPublicKey,
        wrappedPrivateKey: 'wrapped',
      },
    })
    expect(result).toEqual({ ok: true, keyId: 'identity-1' })
    expect(mocks.state.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'userIdentityKeys',
          values: expect.objectContaining({ status: 'revoked' }),
        }),
      ]),
    )
    expect(mocks.state.inserts.map((entry) => entry.table)).toEqual([
      'userIdentityKeys',
      'keychain',
    ])
    expect(mocks.state.inserts[1].values).toMatchObject({
      id: 'keychain_user-1_identity_identity-1',
      account: 'identity-1',
      type: 'identity',
      encryptedPayload: 'wrapped',
      nonce: 'identity',
    })
  })
})

describe('getWorkspaceKeyState', () => {
  it('requires sign-in and a workspace', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(getWorkspaceKeyState({ data: {} })).rejects.toThrow(
      'Sign in to access workspace keys',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(getWorkspaceKeyState({ data: {} })).rejects.toThrow('Workspace is required')
  })

  it('requires keychain workspace access', async () => {
    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(getWorkspaceKeyState({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'You do not have keychain access to this workspace',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'admin',
      isOwner: false,
      keychainScope: null,
    })
    await expect(getWorkspaceKeyState({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'You do not have keychain access to this workspace',
    )
  })

  it('returns keys, envelopes, and usable active key state', async () => {
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'admin',
      isOwner: true,
      keychainScope: 'write',
    })
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [
      { id: 'k2', epoch: 2, status: 'active', createdAt: 't2' },
      { id: 'k1', epoch: 1, status: 'rotated', createdAt: 't1' },
    ])
    queue('userIdentityKeys', [{ keyId: 'identity-1' }])
    queue(
      'workspaceKeyEnvelopes',
      [{ workspaceKeyId: 'k2', recipientKeyId: 'identity-1', wrappedWdek: 'wrapped-k2' }],
      [{ id: 'env-active' }],
    )
    const result = await getWorkspaceKeyState({ data: { workspaceId: ' ws-1 ' } })
    expect(result).toEqual({
      workspaceId: 'ws-1',
      scheme: 'wdek_v1',
      isOwner: true,
      canManage: true,
      activeKey: { id: 'k2', epoch: 2 },
      keys: [
        {
          id: 'k2',
          epoch: 2,
          status: 'active',
          createdAt: 't2',
          envelope: { recipientKeyId: 'identity-1', wrappedWdek: 'wrapped-k2' },
        },
        { id: 'k1', epoch: 1, status: 'rotated', createdAt: 't1', envelope: null },
      ],
    })
  })

  it('falls back to legacy schemes and drops active keys without envelopes', async () => {
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'write',
      isOwner: false,
      keychainScope: 'read',
    })
    queue('workspaces', [{ keyScheme: 'other' }])
    queue('workspaceKeys', [{ id: 'k1', epoch: 1, status: 'active', createdAt: 't1' }])
    queue('userIdentityKeys', [])
    queue('workspaceKeyEnvelopes', [])
    const result = await getWorkspaceKeyState({ data: { workspaceId: 'ws-1' } })
    expect(result).toMatchObject({
      scheme: 'legacy',
      isOwner: false,
      canManage: false,
      activeKey: null,
      keys: [{ id: 'k1', envelope: null }],
    })
  })

  it('handles missing workspace rows, pending schemes, and inactive key lists', async () => {
    queue('workspaces', [])
    queue('workspaceKeys', [])
    queue('userIdentityKeys', [])
    const missingWorkspace = await getWorkspaceKeyState({ data: { workspaceId: 'ws-1' } })
    expect(missingWorkspace.scheme).toBe('legacy')
    expect(missingWorkspace.keys).toEqual([])

    resetState()
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeys', [])
    queue('userIdentityKeys', [])
    const pending = await getWorkspaceKeyState({ data: { workspaceId: 'ws-1' } })
    expect(pending.scheme).toBe('pending')
    expect(pending.activeKey).toBeNull()
  })
})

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

describe('requestWorkspaceKeyGrant', () => {
  it('requires sign-in, workspace, and keychain access', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(requestWorkspaceKeyGrant({ data: {} })).rejects.toThrow(
      'Sign in to request workspace key access',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(requestWorkspaceKeyGrant({ data: {} })).rejects.toThrow('Workspace is required')
    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('You do not have keychain access to this workspace')
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'write',
      isOwner: false,
      keychainScope: null,
    })
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('You do not have keychain access to this workspace')
  })

  it('returns not requested for missing/legacy workspaces or inactive keys', async () => {
    queue('workspaces', [])
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).resolves.toEqual({ requested: false })
    resetState()
    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).resolves.toEqual({ requested: false })
    resetState()
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeys', [])
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).resolves.toEqual({ requested: false })
  })

  it('requires an identity key and skips when the member already has an envelope', async () => {
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('userIdentityKeys', [])
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('Register an identity key before requesting workspace key access')

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('userIdentityKeys', [{ keyId: 'identity-1' }])
    queue('workspaceKeyEnvelopes', [{ id: 'own-envelope' }])
    await expect(
      requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } }),
    ).resolves.toEqual({ requested: false })
  })

  it('broadcasts key requests to existing recipients and ignores self/empty ids', async () => {
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('userIdentityKeys', [{ keyId: 'identity-1' }])
    queue(
      'workspaceKeyEnvelopes',
      [],
      [
        { recipientUserId: 'owner-1' },
        { recipientUserId: 'user-1' },
        { recipientUserId: '' },
        { recipientUserId: 'owner-1' },
      ],
    )
    const result = await requestWorkspaceKeyGrant({ data: { workspaceId: ' ws-1 ' } })
    expect(result).toEqual({ requested: true })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith({
      recipientIds: ['owner-1'],
      kind: 'workspace',
      rowId: 'ws-1',
      action: 'update',
      tableId: 'workspaces',
      payload: expect.objectContaining({
        workspaceKeyRequest: true,
        requesterUserId: 'user-1',
        requesterKeyId: 'identity-1',
        workspaceKeyId: 'k2',
        workspaceKeyEpoch: 2,
      }),
    })
  })

  it('returns not requested when no recipients can be notified', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeys', [{ id: 'k2', epoch: 2 }])
    queue('userIdentityKeys', [{ keyId: 'identity-1' }])
    queue('workspaceKeyEnvelopes', [], [{ recipientUserId: 'user-1' }])
    const result = await requestWorkspaceKeyGrant({ data: { workspaceId: 'ws-1' } })
    expect(result).toEqual({ requested: false })
    expect(mocks.broadcastRealtimeEvent).not.toHaveBeenCalled()
  })
})

describe('putWorkspaceKeyEnvelope', () => {
  const basePut = (overrides: Record<string, unknown> = {}) => ({
    workspaceId: 'ws-1',
    workspaceKeyId: 'wsk-1',
    recipientUserId: 'recipient-1',
    recipientKeyId: 'identity-r',
    wrappedWdek: envelopeFor(
      {},
      {
        workspaceId: 'ws-1',
        workspaceKeyId: 'wsk-1',
        epoch: 2,
        recipientUserId: 'recipient-1',
        recipientKeyId: 'identity-r',
      },
    ),
    ...overrides,
  })

  it('validates sign-in, access, active key, recipient, and identity', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(putWorkspaceKeyEnvelope({ data: {} })).rejects.toThrow(
      'Sign in to grant workspace key access',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).rejects.toThrow(
      'You do not have keychain access to this workspace',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'admin',
      isOwner: true,
      keychainScope: 'write',
    })

    queue('workspaceKeys', [])
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).rejects.toThrow(
      'Workspace key is not active',
    )
    resetState()
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'rotated' }])
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).rejects.toThrow(
      'Workspace key is not active',
    )

    resetState()
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
    queue('workspaceMembers', [])
    queue('workspaces', [{ creatorId: 'creator-1', ownerId: 'owner-1' }])
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).rejects.toThrow(
      'Recipient does not have keychain access to this workspace',
    )

    resetState()
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
    queue('workspaceMembers', [])
    queue('workspaces', [{ creatorId: 'creator-1', ownerId: 'owner-1' }])
    queue('userIdentityKeys', [])
    await expect(
      putWorkspaceKeyEnvelope({
        data: basePut({
          recipientUserId: 'owner-1',
          recipientKeyId: 'identity-r',
          wrappedWdek: envelopeFor(
            {},
            {
              workspaceId: 'ws-1',
              workspaceKeyId: 'wsk-1',
              epoch: 2,
              recipientUserId: 'owner-1',
              recipientKeyId: 'identity-r',
            },
          ),
        }),
      }),
    ).rejects.toThrow('Recipient identity key is not active')
  })

  it('validates recipient access combinations', async () => {
    const run = async (
      member: unknown[],
      workspace: unknown[],
      recipient: string,
      ok: boolean,
    ) => {
      resetState()
      queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
      queue('workspaceMembers', member)
      queue('workspaces', workspace)
      queue('userIdentityKeys', [{ keyId: 'identity-r' }])
      queue('workspaceKeyEnvelopes', [{ id: 'existing', revokedAt: null }])
      const call = putWorkspaceKeyEnvelope({
        data: basePut({
          recipientUserId: recipient,
          wrappedWdek: envelopeFor(
            {},
            {
              workspaceId: 'ws-1',
              workspaceKeyId: 'wsk-1',
              epoch: 2,
              recipientUserId: recipient,
              recipientKeyId: 'identity-r',
            },
          ),
        }),
      })
      if (ok) await expect(call).resolves.toEqual({ ok: true })
      else
        await expect(call).rejects.toThrow(
          'Recipient does not have keychain access to this workspace',
        )
    }
    await run([], [{ creatorId: 'creator-1', ownerId: 'owner-1' }], 'creator-1', true)
    await run(
      [{ role: 'owner', keychainScope: null }],
      [{ creatorId: 'creator-1', ownerId: 'owner-1' }],
      'member-owner',
      true,
    )
    await run(
      [{ role: 'member', keychainScope: null }],
      [{ creatorId: 'creator-1', ownerId: 'owner-1' }],
      'member-no-scope',
      false,
    )
  })

  it('rejects invalid envelopes before storing', async () => {
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
    queue('workspaceMembers', [{ role: 'member', keychainScope: 'read' }])
    queue('workspaces', [{ creatorId: 'creator-1', ownerId: 'owner-1' }])
    queue('userIdentityKeys', [{ keyId: 'identity-r' }])
    await expect(
      putWorkspaceKeyEnvelope({ data: basePut({ wrappedWdek: '{bad' }) }),
    ).rejects.toThrow('Workspace key envelope is invalid')
  })

  it('inserts, reactivates, or returns an existing active envelope', async () => {
    // No existing envelope -> insert.
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
    queue('workspaceMembers', [{ role: 'member', keychainScope: 'read' }])
    queue('workspaces', [{ creatorId: 'creator-1', ownerId: 'owner-1' }])
    queue('userIdentityKeys', [{ keyId: 'identity-r' }])
    queue('workspaceKeyEnvelopes', [])
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).resolves.toEqual({ ok: true })
    expect(mocks.state.inserts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'workspaceKeyEnvelopes',
          values: expect.objectContaining({ workspaceKeyId: 'wsk-1', recipientUserId: 'recipient-1' }),
        }),
      ]),
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ recipientIds: ['recipient-1'] }),
    )

    // Revoked existing envelope -> update/revive.
    resetState()
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
    queue('workspaceMembers', [{ role: 'member', keychainScope: 'read' }])
    queue('workspaces', [{ creatorId: 'creator-1', ownerId: 'owner-1' }])
    queue('userIdentityKeys', [{ keyId: 'identity-r' }])
    queue('workspaceKeyEnvelopes', [{ id: 'revoked-env', revokedAt: '2025-01-01' }])
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).resolves.toEqual({ ok: true })
    expect(mocks.state.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'workspaceKeyEnvelopes',
          values: expect.objectContaining({ revokedAt: null }),
        }),
      ]),
    )

    // Active existing envelope -> no-op.
    resetState()
    queue('workspaceKeys', [{ id: 'wsk-1', epoch: 2, status: 'active' }])
    queue('workspaceMembers', [{ role: 'member', keychainScope: 'read' }])
    queue('workspaces', [{ creatorId: 'creator-1', ownerId: 'owner-1' }])
    queue('userIdentityKeys', [{ keyId: 'identity-r' }])
    queue('workspaceKeyEnvelopes', [{ id: 'active-env', revokedAt: null }])
    await expect(putWorkspaceKeyEnvelope({ data: basePut() })).resolves.toEqual({ ok: true })
    expect(mocks.state.inserts).toHaveLength(0)
    expect(mocks.state.updates).toHaveLength(0)
  })
})

describe('listWorkspaceObjectRewrapCandidates', () => {
  const meta = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'k-old',
      keyEpoch: 1,
      keyAadVersion: 2,
      dek: 'wrapped-dek',
      ...overrides,
    })

  it('requires sign-in, workspace, and keychain access', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(listWorkspaceObjectRewrapCandidates({ data: {} })).rejects.toThrow(
      'Sign in to inspect workspace object keys',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(listWorkspaceObjectRewrapCandidates({ data: {} })).rejects.toThrow(
      'Workspace is required',
    )
    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(
      listWorkspaceObjectRewrapCandidates({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('You do not have keychain access to this workspace')
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'write',
      isOwner: false,
      keychainScope: null,
    })
    await expect(
      listWorkspaceObjectRewrapCandidates({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('You do not have keychain access to this workspace')
  })

  it('returns no candidates for legacy schemes or missing active keys', async () => {
    for (const workspaceRows of [[], [{ keyScheme: 'legacy' }], [{ keyScheme: 'pending' }]]) {
      resetState()
      queue('workspaces', workspaceRows)
      await expect(
        listWorkspaceObjectRewrapCandidates({ data: { workspaceId: 'ws-1' } }),
      ).resolves.toEqual({ activeKey: null, candidates: [] })
    }
    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [])
    await expect(
      listWorkspaceObjectRewrapCandidates({ data: { workspaceId: 'ws-1' } }),
    ).resolves.toEqual({ activeKey: null, candidates: [] })
  })

  it('collects eligible vault and totp candidates and skips stale ones', async () => {
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }])
    queue(
      'workspaceObjects',
      [{ entityId: 'v1' }, { entityId: 'v1' }, { entityId: 'v2' }],
      [{ entityId: 't1' }, { entityId: 't1' }, { entityId: 't2' }],
    )
    queue('vaultItems', [
      { id: 'v1', metadata: meta({ dek: '  wrapped-dek  ' }), workspaceId: 'ws-1' },
      { id: 'v2', metadata: null, workspaceId: 'ws-1' },
      { id: 'v3', metadata: '{bad', workspaceId: 'ws-1' },
      { id: 'v4', metadata: JSON.stringify({ keyScheme: 'legacy' }), workspaceId: 'ws-1' },
      {
        id: 'v5',
        metadata: meta({ keyWorkspaceId: 'ws-other' }),
        workspaceId: 'ws-1',
      },
      {
        id: 'v6',
        metadata: meta({ keyId: 'k-active', keyEpoch: 2 }),
        workspaceId: 'ws-1',
      },
      { id: 'v7', metadata: meta({ dek: undefined }), workspaceId: 'ws-1' },
      { id: 'v8', metadata: meta({ dek: '   ' }), workspaceId: 'ws-1' },
      { id: 'v9', metadata: meta({ dek: 42 }), workspaceId: 'ws-1' },
      { id: 'v10', metadata: meta({ dek: 'vault-dek' }), workspaceId: 'ws-other' },
      { id: 'v11', metadata: meta({ dek: 'no-ws-dek' }), workspaceId: null },
    ])
    queue('totpSecrets', [
      {
        id: 't1',
        metadata: JSON.stringify({
          keyScheme: 'wdek_v1',
          keyWorkspaceId: 'ws-1',
          keyId: 'k-old',
          keyEpoch: 1,
          keyAadVersion: 1,
          dek: 'totp-dek',
        }),
      },
      { id: 't2', metadata: meta({ dek: 'totp-dek' }) },
    ])

    const result = await listWorkspaceObjectRewrapCandidates({
      data: { workspaceId: ' ws-1 ' },
    })
    expect(result).toEqual({
      activeKey: { id: 'k-active', epoch: 2 },
      candidates: [
        { kind: 'vault', id: 'v1', workspaceKeyId: 'k-old', epoch: 1, wrappedDek: 'wrapped-dek' },
        { kind: 'vault', id: 'v11', workspaceKeyId: 'k-old', epoch: 1, wrappedDek: 'no-ws-dek' },
        { kind: 'totp', id: 't2', workspaceKeyId: 'k-old', epoch: 1, wrappedDek: 'totp-dek' },
      ],
    })
  })

  it('handles empty links and caps candidates at 200 across vault and totp', async () => {
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }])
    queue('workspaceObjects', [], [])
    queue('vaultItems', [])
    await expect(
      listWorkspaceObjectRewrapCandidates({ data: { workspaceId: 'ws-1' } }),
    ).resolves.toEqual({ activeKey: { id: 'k-active', epoch: 2 }, candidates: [] })

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }])
    queue('workspaceObjects', [], [])
    queue(
      'vaultItems',
      Array.from({ length: 201 }, (_, index) => ({
        id: `v-${index}`,
        metadata: meta(),
        workspaceId: 'ws-1',
      })),
    )
    const vaultCapped = await listWorkspaceObjectRewrapCandidates({
      data: { workspaceId: 'ws-1' },
    })
    expect(vaultCapped.candidates).toHaveLength(200)

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }])
    queue('workspaceObjects', [], [{ entityId: 't-1' }, { entityId: 't-2' }])
    queue(
      'vaultItems',
      Array.from({ length: 199 }, (_, index) => ({
        id: `v-${index}`,
        metadata: meta(),
        workspaceId: 'ws-1',
      })),
    )
    queue('totpSecrets', [
      { id: 't-1', metadata: meta() },
      { id: 't-2', metadata: meta() },
    ])
    const totpCapped = await listWorkspaceObjectRewrapCandidates({
      data: { workspaceId: 'ws-1' },
    })
    expect(totpCapped.candidates).toHaveLength(200)
    expect(totpCapped.candidates.at(-1)).toMatchObject({ kind: 'totp', id: 't-1' })
  })
})

describe('rewrapWorkspaceObjectDek', () => {
  const oldMeta = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'k-old',
      keyEpoch: 1,
      keyAadVersion: 2,
      dek: 'old-dek',
      title: 'Keep me',
      ...overrides,
    })

  const baseRewrap = (overrides: Record<string, unknown> = {}) => ({
    workspaceId: 'ws-1',
    kind: 'vault',
    id: 'vault-1',
    fromKeyId: 'k-old',
    fromEpoch: 1,
    fromWrappedDek: 'old-dek',
    toKeyId: 'k-active',
    toEpoch: 2,
    wrappedDek: 'new-dek',
    ...overrides,
  })

  it('validates sign-in, details, kind, key ids, and access', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).rejects.toThrow(
      'Sign in to rotate workspace object keys',
    )
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(rewrapWorkspaceObjectDek({ data: {} })).rejects.toThrow(
      'Workspace object details are invalid',
    )
    await expect(
      rewrapWorkspaceObjectDek({ data: baseRewrap({ workspaceId: '' }) }),
    ).rejects.toThrow('Workspace object details are invalid')
    await expect(
      rewrapWorkspaceObjectDek({ data: baseRewrap({ id: '' }) }),
    ).rejects.toThrow('Workspace object details are invalid')
    await expect(
      rewrapWorkspaceObjectDek({ data: baseRewrap({ kind: 'note' }) }),
    ).rejects.toThrow('Unsupported object kind')

    const invalidDetails: Array<Record<string, unknown>> = [
      { fromKeyId: '' },
      { toKeyId: '' },
      { fromEpoch: 1.5 },
      { fromEpoch: 0 },
      { toEpoch: 1.5 },
      { toEpoch: 0 },
      { fromWrappedDek: '' },
      { wrappedDek: '' },
    ]
    for (const detail of invalidDetails) {
      await expect(
        rewrapWorkspaceObjectDek({ data: baseRewrap(detail) }),
      ).rejects.toThrow('Workspace object rewrap details are invalid')
    }

    await expect(
      rewrapWorkspaceObjectDek({ data: baseRewrap({ fromKeyId: 'same', toKeyId: 'same' }) }),
    ).resolves.toEqual({ updated: false })

    mocks.getWorkspaceAccess.mockResolvedValue(null)
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).rejects.toThrow(
      'You do not have keychain write access to this workspace',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'admin',
      isOwner: true,
      keychainScope: null,
    })
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).rejects.toThrow(
      'You do not have keychain write access to this workspace',
    )
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'read',
      isOwner: false,
      keychainScope: 'read',
    })
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).rejects.toThrow(
      'You do not have keychain write access to this workspace',
    )
  })

  it('returns not updated for legacy workspaces, stale keys, or missing source keys', async () => {
    queue('workspaces', [])
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })
    resetState()
    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [])
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })
    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 3 }])
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })
    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-other', epoch: 2 }])
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })
    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [])
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })
  })

  it('rewraps vault objects with workspace association or links', async () => {
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'write',
      isOwner: false,
      keychainScope: 'write',
    })
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('vaultItems', [
      { id: 'vault-1', metadata: oldMeta(), workspaceId: 'ws-1', isTrashed: false },
    ])
    mocks.state.returning.vaultItems = [[{ id: 'vault-1' }]]
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: true,
    })
    const updated = mocks.state.updates.find((entry) => entry.table === 'vaultItems')
    expect(updated?.values.metadata).toEqual(expect.any(String))
    expect(JSON.parse(String(updated?.values.metadata))).toMatchObject({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'k-active',
      keyEpoch: 2,
      keyAadVersion: 2,
      dek: 'new-dek',
      title: 'Keep me',
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ tableId: 'vault_items', kind: 'vault', rowId: 'vault-1' }),
    )

    resetState()
    mocks.getWorkspaceAccess.mockResolvedValue({
      scope: 'admin',
      isOwner: true,
      keychainScope: 'write',
    })
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('vaultItems', [
      { id: 'vault-1', metadata: oldMeta(), workspaceId: null, isTrashed: false },
    ])
    queue('workspaceObjects', [{ id: 'link-1' }])
    mocks.state.returning.vaultItems = [[{ id: 'vault-1' }]]
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: true,
    })
  })

  it('skips vault rows that are missing, trashed, foreign, unlinked, or stale', async () => {
    const run = async (
      rows: unknown[],
      linkRows: unknown[] | null,
      expected = false,
      extra: { metadata?: string; returning?: unknown[][] } = {},
    ) => {
      resetState()
      queue('workspaces', [{ keyScheme: 'wdek_v1' }])
      queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
      queue('vaultItems', rows)
      if (linkRows) queue('workspaceObjects', linkRows)
      if (extra.returning) mocks.state.returning.vaultItems = extra.returning
      const result = await rewrapWorkspaceObjectDek({
        data: baseRewrap(extra.metadata ? { fromWrappedDek: extra.metadata } : {}),
      })
      expect(result).toEqual({ updated: expected })
      return result
    }

    await run([], null)
    await run(
      [{ id: 'vault-1', metadata: oldMeta(), workspaceId: 'ws-1', isTrashed: true }],
      null,
    )
    await run(
      [{ id: 'vault-1', metadata: oldMeta(), workspaceId: 'ws-other', isTrashed: false }],
      null,
    )
    await run(
      [{ id: 'vault-1', metadata: oldMeta(), workspaceId: null, isTrashed: false }],
      [],
    )

    // Metadata validation failures on the resolved row.
    const staleMetadata = [
      null,
      '{bad',
      oldMeta({ keyScheme: 'legacy' }),
      oldMeta({ keyWorkspaceId: 'ws-other' }),
      oldMeta({ keyId: 'k-other' }),
      oldMeta({ keyEpoch: 2 }),
      oldMeta({ keyAadVersion: 1 }),
      oldMeta({ dek: undefined }),
      oldMeta({ dek: 'different-dek' }),
    ]
    for (const metadata of staleMetadata) {
      resetState()
      queue('workspaces', [{ keyScheme: 'wdek_v1' }])
      queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
      queue('vaultItems', [
        {
          id: 'vault-1',
          metadata,
          workspaceId: 'ws-1',
          isTrashed: false,
        },
      ])
      await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
        updated: false,
      })
    }

    // Optimistic update lost the race.
    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('vaultItems', [
      { id: 'vault-1', metadata: oldMeta(), workspaceId: 'ws-1', isTrashed: false },
    ])
    mocks.state.returning.vaultItems = [[]]
    await expect(rewrapWorkspaceObjectDek({ data: baseRewrap() })).resolves.toEqual({
      updated: false,
    })
  })

  it('rewraps totp objects and verifies links and metadata', async () => {
    const totp = baseRewrap({ kind: 'totp', id: 'totp-1' })
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('totpSecrets', [{ id: 'totp-1', metadata: oldMeta(), isTrashed: false }])
    queue('workspaceObjects', [{ id: 'link-totp' }])
    mocks.state.returning.totpSecrets = [[{ id: 'totp-1' }]]
    await expect(rewrapWorkspaceObjectDek({ data: totp })).resolves.toEqual({
      updated: true,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ tableId: 'totp_secrets', kind: 'totp', rowId: 'totp-1' }),
    )

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('totpSecrets', [])
    await expect(rewrapWorkspaceObjectDek({ data: totp })).resolves.toEqual({
      updated: false,
    })

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('totpSecrets', [{ id: 'totp-1', metadata: oldMeta(), isTrashed: true }])
    await expect(rewrapWorkspaceObjectDek({ data: totp })).resolves.toEqual({
      updated: false,
    })

    resetState()
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'k-active', epoch: 2 }], [{ id: 'k-old' }])
    queue('totpSecrets', [{ id: 'totp-1', metadata: oldMeta(), isTrashed: false }])
    queue('workspaceObjects', [])
    await expect(rewrapWorkspaceObjectDek({ data: totp })).resolves.toEqual({
      updated: false,
    })
  })
})
