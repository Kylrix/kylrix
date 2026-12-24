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
    updates: [] as Array<{
      table: string
      set: Record<string, unknown>
      where: unknown
      returning: boolean
      returningCols?: unknown
    }>,
    updateReturning: {} as Record<string, unknown[]>,
    inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
    deletes: [] as Array<{ table: string; where: unknown }>,
    deleteQueue: [] as Array<Error | undefined>,
    executes: [] as unknown[],
    executeQueue: [] as Array<Error | undefined>,
    limitValues: [] as number[],
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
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
    const op = {
      table: tableRef?.__table ?? 'unknown',
      set: {} as Record<string, unknown>,
      where: null as unknown,
      returning: false,
      returningCols: undefined as unknown,
    }
    const chain: Record<string, any> = {
      set(values: Record<string, unknown>) {
        op.set = values
        return chain
      },
      where(where: unknown) {
        op.where = where
        state.updates.push(op)
        return chain
      },
      returning(cols: unknown) {
        op.returning = true
        op.returningCols = cols
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        if (!op.returning) return Promise.resolve(undefined).then(resolve, reject)
        const queue = state.updateReturning[op.table]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        if (!op.returning) return Promise.resolve(undefined).catch(onRejected)
        const queue = state.updateReturning[op.table]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createInsert = (tableRef: any) => ({
    values(values: Record<string, unknown>) {
      state.inserts.push({ table: tableRef?.__table ?? 'unknown', values })
      return Promise.resolve()
    },
  })

  const createDelete = (tableRef: any) => ({
    where(where: unknown) {
      state.deletes.push({ table: tableRef?.__table ?? 'unknown', where })
      const failure = state.deleteQueue.shift()
      return failure ? Promise.reject(failure) : Promise.resolve()
    },
  })

  const reject = (error: unknown) => ({ __reject: error })

  return {
    state,
    createSelect,
    createUpdate,
    createInsert,
    createDelete,
    reject,
    getRequestHeaders: vi.fn(() => new Headers()),
    ulid: vi.fn(() => 'ulid-1'),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    desc: vi.fn((value: unknown) => ({ op: 'desc', value })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    gt: vi.fn((left: unknown, right: unknown) => ({ op: 'gt', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((value: unknown) => ({ op: 'isNull', value })),
    lt: vi.fn((left: unknown, right: unknown) => ({ op: 'lt', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    authApi: { getSession: vi.fn() },
    schema: {
      keychain: table('keychain'),
      totpSecrets: table('totpSecrets'),
      totpTempShares: table('totpTempShares'),
      vaultItems: table('vaultItems'),
      workspaceKeys: table('workspaceKeys'),
      workspaceObjects: table('workspaceObjects'),
      workspaces: table('workspaces'),
    },
    canAccessPersonalWorkspaceEntity: vi.fn(),
    canUseWorkspaceKeychain: vi.fn(),
    canWriteWithWorkspaceKeychain: vi.fn(),
    getPersonalWorkspaceGrants: vi.fn(),
    getWorkspaceAccess: vi.fn(),
    getWorkspaceCapabilities: vi.fn(),
    myWorkspaceIds: vi.fn(),
    workspaceKeychainIds: vi.fn(),
    looksEncrypted: vi.fn(),
    parseKeyToBytes: vi.fn(),
    sealFields: vi.fn(),
    unsealFields: vi.fn(),
    parsePasskeyMeta: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    conflictResult: vi.fn(),
    isStaleExpected: vi.fn(),
    parseExpectedUpdatedAt: vi.fn(),
    clearPublicVaultSuspension: vi.fn(),
    getPublicVaultSuspensionState: vi.fn(),
    PUBLIC_VAULT_SUSPENSION_THRESHOLD: 5,
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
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
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as { data: unknown }).data
                : options,
            ),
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
  gt: mocks.gt,
  inArray: mocks.inArray,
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
    insert: vi.fn((tableRef: unknown) => mocks.createInsert(tableRef)),
    delete: vi.fn((tableRef: unknown) => mocks.createDelete(tableRef)),
    $client: {
      execute: vi.fn((sql: unknown) => {
        mocks.state.executes.push(sql)
        const failure = mocks.state.executeQueue.shift()
        return failure ? Promise.reject(failure) : Promise.resolve({})
      }),
    },
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./workspaces', () => ({
  canAccessPersonalWorkspaceEntity: mocks.canAccessPersonalWorkspaceEntity,
  canUseWorkspaceKeychain: mocks.canUseWorkspaceKeychain,
  canWriteWithWorkspaceKeychain: mocks.canWriteWithWorkspaceKeychain,
  getPersonalWorkspaceGrants: mocks.getPersonalWorkspaceGrants,
  getWorkspaceAccess: mocks.getWorkspaceAccess,
  getWorkspaceCapabilities: mocks.getWorkspaceCapabilities,
  myWorkspaceIds: mocks.myWorkspaceIds,
  workspaceKeychainIds: mocks.workspaceKeychainIds,
}))
vi.mock('../lib/vault-crypto', () => ({
  looksEncrypted: mocks.looksEncrypted,
  parseKeyToBytes: mocks.parseKeyToBytes,
  sealFields: mocks.sealFields,
  TOTP_FIELDS: ['issuer', 'accountName', 'secretKey', 'url'],
  unsealFields: mocks.unsealFields,
  VAULT_ENCRYPTED_FIELDS: [
    'name',
    'url',
    'username',
    'password',
    'notes',
    'customFields',
    'cardNumber',
    'cardholderName',
    'cardExpiry',
    'cardCVV',
    'cardPIN',
  ],
}))
vi.mock('../lib/passkey-webauthn-options', () => ({
  parsePasskeyMeta: mocks.parsePasskeyMeta,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))
vi.mock('./sync-guard', () => ({
  conflictResult: mocks.conflictResult,
  isStaleExpected: mocks.isStaleExpected,
  parseExpectedUpdatedAt: mocks.parseExpectedUpdatedAt,
}))
vi.mock('./public-vault-safety', () => ({
  clearPublicVaultSuspension: mocks.clearPublicVaultSuspension,
  getPublicVaultSuspensionState: mocks.getPublicVaultSuspensionState,
  PUBLIC_VAULT_SUSPENSION_THRESHOLD: mocks.PUBLIC_VAULT_SUSPENSION_THRESHOLD,
}))

import { createVaultSecret, deleteTotpSecret, deleteVaultSecret, getVaultKeychain, migrateLegacyWorkspaceObject, prepareTotpShareDek, setTotpSecretPublic, setVaultSecretPublic, updateTotpSecret } from './vault'

function queue(tableName: string, ...batches: unknown[]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

const TIMESTAMP = '2026-01-02T00:00:00.000Z'

function vaultRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    userId: 'user-1',
    title: 'Title',
    type: 'login',
    encryptedData: 'cipher',
    iv: null,
    metadata: null,
    username: null,
    password: null,
    url: null,
    notes: null,
    customFields: null,
    cardNumber: null,
    cardholderName: null,
    cardExpiry: null,
    cardCVV: null,
    cardPIN: null,
    storageVersion: 2,
    isWorkspace: false,
    workspaceId: null,
    isTrashed: false,
    deletedAt: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  }
}

function totpRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    userId: 'user-1',
    account: 'Account',
    encryptedSecret: 'secret',
    metadata: null,
    createdAt: TIMESTAMP,
    isTrashed: false,
    deletedAt: null,
    ...overrides,
  }
}

function keychainRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'k1',
    userId: 'user-1',
    account: 'masterpass',
    type: 'password',
    encryptedPayload: 'wrapped',
    nonce: null,
    metadata: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  }
}

async function signInAs(userId = 'user-1') {
  mocks.authApi.getSession.mockResolvedValue({ user: { id: userId } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.tables = {}
  mocks.state.updates = []
  mocks.state.updateReturning = {}
  mocks.state.inserts = []
  mocks.state.deletes = []
  mocks.state.deleteQueue = []
  mocks.state.executes = []
  mocks.state.executeQueue = []
  mocks.state.limitValues = []
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.authApi.getSession.mockResolvedValue(null)
  mocks.ulid.mockReset().mockReturnValue('ulid-1')
  mocks.and.mockReset().mockImplementation((...items: unknown[]) => ({ op: 'and', items }))
  mocks.desc.mockReset().mockImplementation((value: unknown) => ({ op: 'desc', value }))
  mocks.eq.mockReset().mockImplementation((left: unknown, right: unknown) => ({ op: 'eq', left, right }))
  mocks.gt.mockReset().mockImplementation((left: unknown, right: unknown) => ({ op: 'gt', left, right }))
  mocks.inArray.mockReset().mockImplementation((left: unknown, right: unknown) => ({ op: 'inArray', left, right }))
  mocks.isNull.mockReset().mockImplementation((value: unknown) => ({ op: 'isNull', value }))
  mocks.lt.mockReset().mockImplementation((left: unknown, right: unknown) => ({ op: 'lt', left, right }))
  mocks.or.mockReset().mockImplementation((...items: unknown[]) => ({ op: 'or', items }))
  mocks.canAccessPersonalWorkspaceEntity.mockReset().mockImplementation(async (userId: string, ownerId: string) => userId === ownerId)
  mocks.canUseWorkspaceKeychain.mockReset().mockResolvedValue(true)
  mocks.canWriteWithWorkspaceKeychain.mockReset().mockResolvedValue(true)
  mocks.getPersonalWorkspaceGrants.mockReset().mockResolvedValue({
    readOwnerIds: ['user-1'],
    writeOwnerIds: ['user-1'],
    keychainOwnerIds: ['user-1'],
  })
  mocks.getWorkspaceAccess.mockReset().mockResolvedValue(null)
  mocks.getWorkspaceCapabilities.mockReset().mockResolvedValue({
    readIds: ['ws-1'],
    writeIds: ['ws-1'],
    adminIds: ['ws-1'],
    keychainIds: ['ws-1'],
  })
  mocks.myWorkspaceIds.mockReset().mockResolvedValue(['ws-1'])
  mocks.workspaceKeychainIds.mockReset().mockResolvedValue(['ws-1'])
  mocks.looksEncrypted.mockReset().mockImplementation((value: unknown) => typeof value === 'string' && value.startsWith('enc:'))
  mocks.parseKeyToBytes.mockReset().mockImplementation((value: string) => {
    if (value === 'throw') throw new Error('bad key')
    if (value === 'short') return new Uint8Array(16)
    return new Uint8Array(32)
  })
  mocks.sealFields.mockReset().mockImplementation(async (payload: Record<string, string | null | undefined>, fields: readonly string[]) => {
    const encryptedFields: Record<string, string | null> = {}
    for (const field of fields) {
      if (payload[field] === undefined) continue
      encryptedFields[field] = payload[field] === null ? null : `sealed:${payload[field]}`
    }
    return { encryptedFields, wrappedDek: 'wrapped-dek' }
  })
  mocks.unsealFields.mockReset().mockImplementation(async (source: Record<string, unknown>, fields: readonly string[]) => {
    const result: Record<string, string | null> = {}
    for (const field of fields) {
      const raw = source[field]
      result[field] = typeof raw === 'string' ? `plain:${raw}` : null
    }
    return result
  })
  mocks.parsePasskeyMeta.mockReset().mockReturnValue({
    credentialId: 'cred-1',
    publicKey: 'pub-1',
    counter: 4,
    transports: ['internal'],
    authPasskey: true,
    rpId: 'rp-1',
    prf: true,
    name: 'Passkey',
    created: null,
    deviceType: 'platform',
    backedUp: true,
    aaguid: 'aaguid-1',
  })
  mocks.broadcastRealtimeEvent.mockReset().mockResolvedValue(undefined)
  mocks.parseExpectedUpdatedAt.mockReset().mockImplementation((value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null,
  )
  mocks.isStaleExpected.mockReset().mockImplementation((expected: unknown, current: unknown) =>
    Boolean(expected && expected !== current),
  )
  mocks.conflictResult.mockReset().mockImplementation((id: string, reason: string, current: string) => ({
    conflict: reason,
    id,
    currentUpdatedAt: current,
  }))
  mocks.clearPublicVaultSuspension.mockReset().mockResolvedValue(undefined)
  mocks.getPublicVaultSuspensionState.mockReset().mockResolvedValue({
    suspended: false,
    suspendedAt: null,
    reportCount: 0,
  })
})

function migrationMeta(overrides: Record<string, unknown> = {}) {
  return {
    keyScheme: 'wdek_v1',
    keyWorkspaceId: 'ws-1',
    keyId: 'key-1',
    keyEpoch: 1,
    keyAadVersion: 2,
    dek: 'wrapped-dek',
    ...overrides,
  }
}

function queueMigrationBase(options: {
  workspaceId?: string
  workspaceRow?: Record<string, unknown> | null
  activeKey?: Record<string, unknown> | null
} = {}) {
  const workspaceId = options.workspaceId ?? 'ws-1'
  mocks.getWorkspaceAccess.mockResolvedValue({
    keychainScope: true,
    scope: 'write',
    workspaceId,
  })
  queue('workspaces', [
    options.workspaceRow === undefined
      ? { keyScheme: 'wdek_v1', creatorId: 'owner-1', ownerId: null }
      : options.workspaceRow,
  ])
  if (options.activeKey !== null) {
    queue('workspaceKeys', [
      options.activeKey ?? { id: 'key-1', epoch: 1 },
    ])
  }
}

function migrationInput(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: 'ws-1',
    kind: 'vault',
    id: 'v1',
    keyId: 'key-1',
    epoch: 1,
    expectedMetadata: null,
    metadata: JSON.stringify(migrationMeta()),
    title: 'Migrated',
    fields: { username: 'alice' },
    ...overrides,
  }
}

describe('migrateLegacyWorkspaceObject', () => {
  it('validates auth, access, and workspace key state', async () => {
    await expect(
      (migrateLegacyWorkspaceObject as any)({ data: migrationInput() }),
    ).rejects.toThrow('Sign in to upgrade workspace items')
    await signInAs('user-1')

    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ workspaceId: '  ', id: 'v1' }),
      }),
    ).rejects.toThrow('Workspace item details are invalid')
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ workspaceId: 'ws-1', id: '' }),
      }),
    ).rejects.toThrow('Workspace item details are invalid')
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ kind: 'idea' }),
      }),
    ).rejects.toThrow('Unsupported object kind')
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ keyId: '' }),
      }),
    ).rejects.toThrow('Workspace key details are invalid')
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ epoch: 0 }),
      }),
    ).rejects.toThrow('Workspace key details are invalid')
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ epoch: 'nope' }),
      }),
    ).rejects.toThrow('Workspace key details are invalid')

    mocks.getWorkspaceAccess.mockResolvedValueOnce(null)
    await expect(
      (migrateLegacyWorkspaceObject as any)({ data: migrationInput() }),
    ).rejects.toThrow('You do not have keychain write access to this workspace')
    mocks.getWorkspaceAccess.mockResolvedValueOnce({
      keychainScope: false,
      scope: 'write',
    })
    await expect(
      (migrateLegacyWorkspaceObject as any)({ data: migrationInput() }),
    ).rejects.toThrow('You do not have keychain write access to this workspace')
    mocks.getWorkspaceAccess.mockResolvedValueOnce({
      keychainScope: true,
      scope: 'read',
    })
    await expect(
      (migrateLegacyWorkspaceObject as any)({ data: migrationInput() }),
    ).rejects.toThrow('You do not have keychain write access to this workspace')

    queueMigrationBase({ workspaceRow: null })
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase({
      workspaceRow: { keyScheme: 'legacy', creatorId: 'owner-1', ownerId: null },
    })
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase({ activeKey: null })
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase({ activeKey: { id: 'other-key', epoch: 1 } })
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase({ activeKey: { id: 'key-1', epoch: 2 } })
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })
  })

  it('rejects invalid incoming workspace key metadata', async () => {
    await signInAs('user-1')
    const invalidMutations: Array<Record<string, unknown>> = [
      { keyScheme: 'other' },
      { keyAadVersion: 1 },
      { keyWorkspaceId: 'other-ws' },
      { keyId: 'other-key' },
      { keyEpoch: 9 },
      { dek: undefined },
    ]
    for (const mutation of invalidMutations) {
      queueMigrationBase()
      const meta = migrationMeta(mutation)
      if (mutation.dek === undefined) delete (meta as any).dek
      await expect(
        (migrateLegacyWorkspaceObject as any)({
          data: migrationInput({ metadata: JSON.stringify(meta) }),
        }),
      ).rejects.toThrow('Workspace item key metadata is invalid')
    }
    queueMigrationBase()
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ metadata: 'not-json' }),
      }),
    ).rejects.toThrow('Workspace item key metadata is invalid')
  })

  it('migrates vault objects across personal and linked workspace paths', async () => {
    await signInAs('user-1')

    // Personal workspace (workspaceId equals ownerId).
    queueMigrationBase({
      workspaceId: 'ws-personal',
      workspaceRow: { keyScheme: 'wdek_v1', creatorId: null, ownerId: 'ws-personal' },
    })
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        userId: 'ws-personal',
        title: 'Legacy',
        metadata: null,
        storageVersion: 1,
      }),
    ])
    queue('workspaceObjects', [])
    mocks.state.updateReturning.vaultItems = [[{ id: 'v1' }]]
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({
          workspaceId: 'ws-personal',
          id: 'v1',
          metadata: JSON.stringify(migrationMeta({ keyWorkspaceId: 'ws-personal' })),
          title: '',
          fields: { username: 'u', password: null },
        }),
      }),
    ).toEqual({ updated: true })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      title: 'Legacy',
      storageVersion: 2,
      encryptedData: '',
      username: 'u',
      password: null,
      url: null,
    })
    expect(mocks.state.updates.at(-1)?.where).toBeTruthy()
    expect(mocks.isNull).toHaveBeenCalledWith(mocks.schema.vaultItems.metadata)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'vault',
        action: 'update',
        workspaceId: 'ws-personal',
        tableId: 'vault_items',
      }),
    )

    // Non-personal workspace using links and an expected metadata value.
    const linkedMeta = JSON.stringify({ workspaceId: 'ws-1', projectId: 'ws-1' })
    queueMigrationBase({ activeKey: { id: 'locked-key', epoch: 4 } })
    mocks.getWorkspaceAccess.mockResolvedValueOnce({
      keychainScope: true,
      scope: 'admin',
    })
    queue('vaultItems', [
      vaultRow({
        id: 'v-linked',
        userId: 'owner-1',
        title: 'Linked',
        metadata: linkedMeta,
        workspaceId: null,
      }),
    ])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    mocks.state.updateReturning.vaultItems = [[{ id: 'v-linked' }]]
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({
          id: 'v-linked',
          keyId: 'locked-key',
          epoch: 4,
          expectedMetadata: linkedMeta,
          metadata: JSON.stringify(migrationMeta({ keyId: 'locked-key', keyEpoch: 4 })),
          fields: {},
        }),
      }),
    ).toEqual({ updated: true })
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.vaultItems.metadata, linkedMeta)

    // Non-personal matching via entity workspaceId only.
    queueMigrationBase()
    queue('vaultItems', [
      vaultRow({
        id: 'v-direct',
        userId: 'owner-2',
        metadata: null,
        workspaceId: 'ws-1',
      }),
    ])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    mocks.state.updateReturning.vaultItems = [[{ id: 'v-direct' }]]
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ id: 'v-direct' }),
      }),
    ).toEqual({ updated: true })
  })

  it('skips vault objects that fail ownership, link, metadata, and update guards', async () => {
    await signInAs('user-1')

    queueMigrationBase()
    queue('vaultItems', [])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('vaultItems', [vaultRow({ id: 'v1', isTrashed: true })])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('vaultItems', [vaultRow({ id: 'v1', metadata: '{"x":1}' })])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        metadata: JSON.stringify(migrationMeta()),
      }),
    ])
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ expectedMetadata: JSON.stringify(migrationMeta()) }),
      }),
    ).toEqual({ updated: false })

    queueMigrationBase()
    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-other' })])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    queue('workspaceObjects', [{ workspaceId: 'ws-2' }])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        workspaceId: 'ws-1',
        metadata: JSON.stringify({ workspaceId: 'ws-2' }),
      }),
    ])
    queue('workspaceObjects', [])
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ expectedMetadata: JSON.stringify({ workspaceId: 'ws-2' }) }),
      }),
    ).toEqual({ updated: false })

    queueMigrationBase()
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        workspaceId: 'ws-1',
        metadata: JSON.stringify({ projectId: 'ws-3' }),
      }),
    ])
    queue('workspaceObjects', [])
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: migrationInput({ expectedMetadata: JSON.stringify({ projectId: 'ws-3' }) }),
      }),
    ).toEqual({ updated: false })

    // Personal workspace owner mismatch.
    queueMigrationBase({
      workspaceId: 'ws-1',
      workspaceRow: { keyScheme: 'wdek_v1', creatorId: null, ownerId: 'ws-1' },
    })
    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'other-user', metadata: null })])
    queue('workspaceObjects', [])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    // Non-personal without entity workspaceId or link.
    queueMigrationBase()
    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-1', metadata: null })])
    queue('workspaceObjects', [])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })

    // Update returning no rows (race lost).
    queueMigrationBase()
    queue('vaultItems', [
      vaultRow({ id: 'v1', userId: 'owner-1', metadata: null, workspaceId: 'ws-1' }),
    ])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    mocks.state.updateReturning.vaultItems = [[]]
    expect(await (migrateLegacyWorkspaceObject as any)({ data: migrationInput() })).toEqual({
      updated: false,
    })
  })

  it('migrates TOTP objects and validates all TOTP guards', async () => {
    await signInAs('user-1')

    const totpInput = (overrides: Record<string, unknown> = {}) =>
      migrationInput({
        kind: 'totp',
        id: 't1',
        fields: {},
        encryptedSecret: 'new-cipher',
        ...overrides,
      })

    // Valid personal migration.
    queueMigrationBase({
      workspaceId: 'ws-1',
      workspaceRow: { keyScheme: 'wdek_v1', creatorId: null, ownerId: 'ws-1' },
    })
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'ws-1', metadata: null })])
    queue('workspaceObjects', [])
    mocks.state.updateReturning.totpSecrets = [[{ id: 't1' }]]
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: true,
    })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      encryptedSecret: 'new-cipher',
      metadata: expect.any(String),
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'totp',
        action: 'update',
        workspaceId: 'ws-1',
        tableId: 'totp_secrets',
      }),
    )

    // Valid non-personal migration via attached metadata.
    const attachedMeta = JSON.stringify({
      workspaceId: 'ws-1',
      projectId: 'ws-1',
      isWorkspace: true,
    })
    queueMigrationBase()
    queue('totpSecrets', [
      totpRow({ id: 't1', userId: 'owner-1', metadata: attachedMeta }),
    ])
    queue('workspaceObjects', [])
    mocks.state.updateReturning.totpSecrets = [[{ id: 't1' }]]
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: totpInput({ expectedMetadata: attachedMeta }),
      }),
    ).toEqual({ updated: true })

    // Valid non-personal migration via link.
    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-1', metadata: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    mocks.state.updateReturning.totpSecrets = [[{ id: 't1' }]]
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: true,
    })

    // Missing/trashed row, metadata mismatch, existing workspace key meta.
    queueMigrationBase()
    queue('totpSecrets', [])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true })])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', metadata: '{"x":1}' })])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })

    queueMigrationBase()
    queue('totpSecrets', [
      totpRow({ id: 't1', metadata: JSON.stringify(migrationMeta()) }),
    ])
    expect(
      await (migrateLegacyWorkspaceObject as any)({
        data: totpInput({ expectedMetadata: JSON.stringify(migrationMeta()) }),
      }),
    ).toEqual({ updated: false })

    // Missing encrypted secret.
    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', metadata: null })])
    await expect(
      (migrateLegacyWorkspaceObject as any)({
        data: totpInput({ encryptedSecret: '' }),
      }),
    ).rejects.toThrow('Missing encrypted secret')

    // Foreign link.
    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', metadata: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-2' }])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })

    // Foreign attached metadata workspaceId and projectId.
    for (const key of ['workspaceId', 'projectId']) {
      const foreignMeta = JSON.stringify({ [key]: 'ws-foreign' })
      queueMigrationBase()
      queue('totpSecrets', [totpRow({ id: 't1', metadata: foreignMeta })])
      queue('workspaceObjects', [])
      expect(
        await (migrateLegacyWorkspaceObject as any)({
          data: totpInput({ expectedMetadata: foreignMeta }),
        }),
      ).toEqual({ updated: false })
    }

    // Personal owner mismatch.
    queueMigrationBase({
      workspaceId: 'ws-1',
      workspaceRow: { keyScheme: 'wdek_v1', creatorId: null, ownerId: 'ws-1' },
    })
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'other-user', metadata: null })])
    queue('workspaceObjects', [])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })

    // Non-personal with neither link nor matching attachment.
    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-1', metadata: null })])
    queue('workspaceObjects', [])
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })

    // Lost update race.
    queueMigrationBase()
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-1', metadata: null })])
    queue('workspaceObjects', [{ workspaceId: 'ws-1' }])
    mocks.state.updateReturning.totpSecrets = [[]]
    expect(await (migrateLegacyWorkspaceObject as any)({ data: totpInput() })).toEqual({
      updated: false,
    })
  })
})

describe('vault coverage edges', () => {
  it('handles inaccessible workspace and personal rows in loaders', async () => {
    await signInAs()
    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    mocks.canUseWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect((deleteVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'Vault item not found',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-2', workspaceId: null })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect((deleteVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'Vault item not found',
    )

    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect((updateTotpSecret as any)({ data: { id: 't1', account: 'A' } })).rejects.toThrow(
      'Authenticator not found',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-2', workspaceId: null })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(
      (setVaultSecretPublic as any)({ data: { id: 'v1', isPublic: true } }),
    ).rejects.toThrow('Vault item not found')
  })

  it('handles TOTP row version metadata and stale workspace-key writes', async () => {
    await signInAs()
    const keyMeta = JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'key-1',
      keyEpoch: 1,
      keyAadVersion: 2,
    })
    queue('totpSecrets', [totpRow({ id: 't1', metadata: keyMeta })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (updateTotpSecret as any)({ data: { id: 't1', encryptedSecret: 'new' } }),
    ).toEqual({ conflict: 'stale', id: 't1', currentUpdatedAt: TIMESTAMP })

    queue('totpSecrets', [
      totpRow({
        id: 't1',
        isTrashed: true,
        deletedAt: null,
        metadata: JSON.stringify({ updatedAt: 'meta-version' }),
      }),
    ])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (updateTotpSecret as any)({ data: { id: 't1', account: 'A' } }),
    ).toEqual({
      conflict: 'trashed',
      id: 't1',
      currentUpdatedAt: 'meta-version',
    })

    queue('totpSecrets', [
      totpRow({
        id: 't1',
        isTrashed: true,
        deletedAt: null,
        metadata: JSON.stringify({ updatedAt: 'meta-version' }),
      }),
    ])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(await (deleteTotpSecret as any)({ data: { id: 't1' } })).toEqual({
      id: 't1',
      updatedAt: 'meta-version',
    })

    queue('totpSecrets', [
      totpRow({
        id: 't1',
        isTrashed: true,
        deletedAt: null,
        metadata: JSON.stringify({ updatedAt: '' }),
      }),
    ])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(await (deleteTotpSecret as any)({ data: { id: 't1' } })).toEqual({
      id: 't1',
      updatedAt: TIMESTAMP,
    })

    queue('totpSecrets', [
      totpRow({ id: 't1', isTrashed: true, deletedAt: null, metadata: null }),
    ])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (setTotpSecretPublic as any)({ data: { id: 't1', isPublic: true } }),
    ).toEqual({
      conflict: 'trashed',
      id: 't1',
      currentUpdatedAt: TIMESTAMP,
    })
  })

  it('parses invalid keychain params strings and parameter objects', async () => {
    await signInAs()
    queue('keychain', [
      keychainRow({
        id: 'k-invalid-string',
        metadata: JSON.stringify({ params: 'not-json' }),
      }),
      keychainRow({
        id: 'k-valid-string',
        metadata: JSON.stringify({ params: JSON.stringify({ algo: 'argon2', memory: 1 }) }),
      }),
      keychainRow({
        id: 'k-algorithm',
        metadata: JSON.stringify({ params: { algorithm: 'pbkdf2' } }),
      }),
      keychainRow({
        id: 'k-empty-object',
        metadata: JSON.stringify({ params: { salt: 'x' } }),
      }),
    ])
    const entries = await (getVaultKeychain as any)({ data: {} })
    expect(entries).toHaveLength(4)
    expect(entries[0]).toMatchObject({ params: 'not-json', isArgon: false })
    expect(entries[1]).toMatchObject({
      params: { algo: 'argon2', memory: 1 },
      isArgon: true,
    })
    expect(entries[2]).toMatchObject({ params: { algorithm: 'pbkdf2' }, isArgon: false })
    expect(entries[3]).toMatchObject({ params: { salt: 'x' }, isArgon: false })
  })

  it('migrates legacy vault items with null effective fields', async () => {
    await signInAs()
    queue('vaultItems', [
      vaultRow({
        id: 'v-legacy',
        storageVersion: 1,
        title: 'Legacy',
        metadata: JSON.stringify({ name: 'Legacy' }),
      }),
    ])
    const result = await (createVaultSecret as any)({
      data: { id: 'v-legacy', title: 'Updated' },
    })
    expect(result).toMatchObject({ id: 'v-legacy', updatedAt: expect.any(String) })
    const update = mocks.state.updates.at(-1)
    expect(update?.set).toMatchObject({
      title: 'Updated',
      storageVersion: 2,
      username: null,
      password: 'cipher',
      url: null,
    })
  })

  it('covers migration validator defaults with missing fields', async () => {
    await signInAs()
    await expect((migrateLegacyWorkspaceObject as any)({ data: {} })).rejects.toThrow(
      'Workspace item details are invalid',
    )
  })

  it('rejects TOTP share DEK requests with an empty mek', async () => {
    await signInAs()
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 't1', mek: '' } }),
    ).rejects.toThrow('Unlock your vault to create a share link')
  })
})
