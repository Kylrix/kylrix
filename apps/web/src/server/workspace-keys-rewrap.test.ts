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

import { listWorkspaceObjectRewrapCandidates, rewrapWorkspaceObjectDek } from './workspace-keys'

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
