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

import { getMyIdentityKey, getWorkspaceKeyState, registerIdentityKey } from './workspace-keys'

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
