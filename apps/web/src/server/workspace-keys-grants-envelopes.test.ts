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
vi.mock('./workspaces.server', () => ({
  getWorkspaceAccess: mocks.getWorkspaceAccess,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))

import { putWorkspaceKeyEnvelope, requestWorkspaceKeyGrant } from './workspace-keys.server'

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
