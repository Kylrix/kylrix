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

import { consumeTotpTempShare, createTotpSecret, createTotpTempShare, createVaultKeychain, deleteTotpSecret, getPublicTotpSecret, prepareTotpShareDek, prepareVaultShareDek, saveVaultKeychain, setTotpSecretPublic, updateTotpSecret } from './vault'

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

describe('TOTP CRUD', () => {
  it('creates and updates authenticators with metadata and workspace links', async () => {
    await expect(
      (createTotpSecret as any)({ data: { account: 'a', encryptedSecret: 's' } }),
    ).rejects.toThrow('Sign in to save an authenticator')
    await signInAs()
    await expect(
      (createTotpSecret as any)({ data: { account: '   ', encryptedSecret: 's' } }),
    ).rejects.toThrow('Give the authenticator an account name')
    await expect(
      (createTotpSecret as any)({ data: { account: 'a', encryptedSecret: '' } }),
    ).rejects.toThrow('Missing encrypted secret')

    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      (createTotpSecret as any)({
        data: { account: 'a', encryptedSecret: 's', workspaceId: 'ws-1' },
      }),
    ).rejects.toThrow('You cannot write encrypted items in this workspace')

    const created = await (createTotpSecret as any)({
      data: { account: '  Account  ', encryptedSecret: 'secret', metadata: { issuer: 'Iss' } },
    })
    expect(created).toMatchObject({ id: 'ulid-1', updatedAt: expect.any(String) })
    const insert = mocks.state.inserts.at(-1)
    expect(insert?.table).toBe('totpSecrets')
    expect(insert?.values).toMatchObject({
      id: 'ulid-1',
      account: 'Account',
      encryptedSecret: 'secret',
    })
    expect(JSON.parse(String(insert?.values.metadata))).toMatchObject({ issuer: 'Iss' })

    await (createTotpSecret as any)({
      data: {
        id: 't-custom',
        account: 'Custom',
        encryptedSecret: 'secret',
        metadata: '{"url":"https://example.com"}',
        workspaceId: ' ws-1 ',
      },
    })
    const insertWithMeta = [...mocks.state.inserts].reverse().find((item) => item.table === 'totpSecrets')
    expect(insertWithMeta?.values).toMatchObject({
      id: 't-custom',
      account: 'Custom',
      metadata: expect.any(String),
    })
    expect(JSON.parse(String(insertWithMeta?.values.metadata))).toMatchObject({
      url: 'https://example.com',
      isWorkspace: true,
    })
    expect(mocks.state.inserts.some((item) => item.table === 'workspaceObjects')).toBe(true)

    await (createTotpSecret as any)({
      data: { account: 'NoMeta', encryptedSecret: 'secret', metadata: null, workspaceId: null },
    })
    expect(JSON.parse(String(mocks.state.inserts.at(-1)?.values.metadata))).toMatchObject({})
  })

  it('handles existing authenticator updates and conflicts on create', async () => {
    await signInAs()
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(
      (createTotpSecret as any)({ data: { id: 't1', account: 'A', encryptedSecret: 's' } }),
    ).rejects.toThrow('Authenticator not found')

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true })])
    queue('workspaceObjects', [])
    expect(
      await (createTotpSecret as any)({
        data: { id: 't1', account: 'A', encryptedSecret: 's' },
      }),
    ).toEqual({ conflict: 'trashed', id: 't1', currentUpdatedAt: TIMESTAMP })

    const keyMeta = JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'key-1',
      keyEpoch: 1,
      keyAadVersion: 2,
    })
    queue('totpSecrets', [totpRow({ id: 't1', metadata: keyMeta })])
    queue('workspaceObjects', [])
    expect(
      await (createTotpSecret as any)({
        data: { id: 't1', account: 'A', encryptedSecret: 's', metadata: { plain: true } },
      }),
    ).toEqual({ conflict: 'stale', id: 't1', currentUpdatedAt: TIMESTAMP })

    queue('totpSecrets', [totpRow({ id: 't1', metadata: JSON.stringify({ old: true }) })])
    queue('workspaceObjects', [])
    await (createTotpSecret as any)({
      data: {
        id: 't1',
        account: 'Updated',
        encryptedSecret: 'new-secret',
        metadata: { added: true },
        workspaceId: 'ws-1',
      },
    })
    const update = mocks.state.updates.at(-1)
    expect(update?.set).toMatchObject({ account: 'Updated', encryptedSecret: 'new-secret' })
    expect(JSON.parse(String(update?.set.metadata))).toMatchObject({
      old: true,
      added: true,
      isWorkspace: true,
    })
    expect(mocks.state.inserts.some((item) => item.table === 'workspaceObjects')).toBe(true)

    queue('totpSecrets', [totpRow({ id: 't1', metadata: null })])
    queue('workspaceObjects', [])
    await (createTotpSecret as any)({
      data: { id: 't1', account: 'NoMeta', encryptedSecret: 'new-secret' },
    })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({})
  })

  it('updates authenticators with field validation and access checks', async () => {
    await expect((updateTotpSecret as any)({ data: { id: 't1' } })).rejects.toThrow(
      'Sign in to update an authenticator',
    )
    await signInAs()
    queue('totpSecrets', [])
    queue('workspaceObjects', [])
    await expect((updateTotpSecret as any)({ data: { id: 'missing' } })).rejects.toThrow(
      'Authenticator not found',
    )

    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect((updateTotpSecret as any)({ data: { id: 't1' } })).rejects.toThrow(
      'You do not have write access to this authenticator',
    )

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true, deletedAt: 'del' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(await (updateTotpSecret as any)({ data: { id: 't1' } })).toEqual({
      conflict: 'trashed',
      id: 't1',
      currentUpdatedAt: 'del',
    })

    queue('totpSecrets', [totpRow({ id: 't1' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (updateTotpSecret as any)({ data: { id: 't1', expectedUpdatedAt: 'old' } }),
    ).toEqual({ conflict: 'stale', id: 't1', currentUpdatedAt: TIMESTAMP })

    queue('totpSecrets', [totpRow({ id: 't1' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    await expect(
      (updateTotpSecret as any)({ data: { id: 't1', account: '   ' } }),
    ).rejects.toThrow('Give the authenticator an account name')

    queue('totpSecrets', [totpRow({ id: 't1' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    await expect(
      (updateTotpSecret as any)({ data: { id: 't1', encryptedSecret: '' } }),
    ).rejects.toThrow('Missing encrypted secret')

    queue('totpSecrets', [totpRow({ id: 't1' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      (updateTotpSecret as any)({ data: { id: 't1', workspaceId: 'ws-1' } }),
    ).rejects.toThrow('You cannot write encrypted items in this workspace')
  })

  it('updates authenticator metadata and workspace attachments', async () => {
    await signInAs()
    queue('totpSecrets', [totpRow({ id: 't1', metadata: JSON.stringify({ old: 1 }) })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    const result = await (updateTotpSecret as any)({
      data: {
        id: 't1',
        account: '  New  ',
        encryptedSecret: 'new-secret',
        metadata: { added: 2 },
        workspaceId: 'ws-1',
      },
    })
    expect(result).toMatchObject({ id: 't1', updatedAt: expect.any(String) })
    const update = mocks.state.updates.at(-1)
    expect(update?.set).toMatchObject({ account: 'New', encryptedSecret: 'new-secret' })
    expect(JSON.parse(String(update?.set.metadata))).toMatchObject({
      old: 1,
      added: 2,
      isWorkspace: true,
    })
    expect(mocks.state.inserts.some((item) => item.table === 'workspaceObjects')).toBe(true)

    // Account-only update includes metadata updatedAt, workspace-only attaches.
    queue('totpSecrets', [totpRow({ id: 't2', metadata: JSON.stringify({}) })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    await (updateTotpSecret as any)({
      data: { id: 't2', account: 'Account Only' },
    })
    expect(mocks.state.updates.at(-1)?.set.account).toBe('Account Only')
    expect(mocks.state.updates.at(-1)?.set.metadata).toEqual(expect.any(String))

    // Updating only workspaceId with no other patch still writes metadata and attaches.
    queue('totpSecrets', [totpRow({ id: 't3', metadata: null })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    await (updateTotpSecret as any)({
      data: { id: 't3', workspaceId: 'ws-1' },
    })
    expect(mocks.state.updates.at(-1)?.set).toEqual({
      metadata: expect.any(String),
    })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({
      isWorkspace: true,
    })

    // Empty patch: no metadata change, no update query.
    queue('totpSecrets', [totpRow({ id: 't4', metadata: null })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    const before = mocks.state.updates.length
    await (updateTotpSecret as any)({ data: { id: 't4' } })
    expect(mocks.state.updates.length).toBe(before)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ id: 't4', updatedAt: expect.any(String) }),
      }),
    )
  })

  it('supports workspace-linked TOTP access checks', async () => {
    await signInAs('member-1')
    const link = { workspaceId: 'ws-1' }
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [link])
    queue('workspaceObjects', [link])
    await (updateTotpSecret as any)({ data: { id: 't1', account: 'Shared' } })
    expect(mocks.getWorkspaceCapabilities).toHaveBeenCalledWith('member-1')
    expect(mocks.state.updates.at(-1)?.set.account).toBe('Shared')

    const defaultCaps = {
      readIds: ['ws-1'],
      writeIds: ['ws-1'],
      adminIds: ['ws-1'],
      keychainIds: ['ws-1'],
    }
    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [link])
    queue('workspaceObjects', [link])
    mocks.getWorkspaceCapabilities.mockResolvedValue({
      ...defaultCaps,
      writeIds: [],
    })
    await expect(
      (updateTotpSecret as any)({ data: { id: 't1', account: 'Denied' } }),
    ).rejects.toThrow('You do not have write access to this authenticator')

    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [link])
    queue('workspaceObjects', [link])
    mocks.getWorkspaceCapabilities
      .mockResolvedValueOnce(defaultCaps)
      .mockResolvedValue({
        readIds: [],
        writeIds: [],
        adminIds: [],
        keychainIds: [],
      })
    await expect(
      (updateTotpSecret as any)({ data: { id: 't1', account: 'No Keychain' } }),
    ).rejects.toThrow('You do not have write access to this authenticator')
    mocks.getWorkspaceCapabilities.mockResolvedValue(defaultCaps)
  })

  it('deletes and shares authenticators through write checks and conflicts', async () => {
    await expect((deleteTotpSecret as any)({ data: { id: 't1' } })).rejects.toThrow(
      'Sign in to delete an authenticator',
    )
    await signInAs()
    queue('totpSecrets', [])
    queue('workspaceObjects', [])
    await expect((deleteTotpSecret as any)({ data: { id: 'missing' } })).rejects.toThrow(
      'Authenticator not found',
    )

    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect((deleteTotpSecret as any)({ data: { id: 't1' } })).rejects.toThrow(
      'You do not have write access to this authenticator',
    )

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true, deletedAt: 'del' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(await (deleteTotpSecret as any)({ data: { id: 't1' } })).toEqual({
      id: 't1',
      updatedAt: 'del',
    })

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true, metadata: null })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(await (deleteTotpSecret as any)({ data: { id: 't1' } })).toEqual({
      id: 't1',
      updatedAt: TIMESTAMP,
    })

    queue('totpSecrets', [totpRow({ id: 't1' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (deleteTotpSecret as any)({ data: { id: 't1', expectedUpdatedAt: 'old' } }),
    ).toEqual({ conflict: 'stale', id: 't1', currentUpdatedAt: TIMESTAMP })

    queue('totpSecrets', [totpRow({ id: 't1', metadata: JSON.stringify({ a: 1 }) })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    const deleted = await (deleteTotpSecret as any)({ data: { id: 't1' } })
    expect(deleted).toMatchObject({ id: 't1', updatedAt: expect.any(String) })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      isTrashed: true,
      metadata: expect.any(String),
    })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({ a: 1 })

    mocks.authApi.getSession.mockResolvedValue(null)
    await expect((setTotpSecretPublic as any)({ data: { id: 't1', isPublic: true } })).rejects.toThrow(
      'Sign in to share an authenticator',
    )
    await signInAs()
    queue('totpSecrets', [])
    queue('workspaceObjects', []
    )
    await expect(
      (setTotpSecretPublic as any)({ data: { id: 'missing', isPublic: true } }),
    ).rejects.toThrow('Authenticator not found')

    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect(
      (setTotpSecretPublic as any)({ data: { id: 't1', isPublic: true } }),
    ).rejects.toThrow('You do not have write access to this authenticator')

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true, deletedAt: 'del' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (setTotpSecretPublic as any)({ data: { id: 't1', isPublic: true } }),
    ).toEqual({ conflict: 'trashed', id: 't1', currentUpdatedAt: 'del' })

    queue('totpSecrets', [totpRow({ id: 't1' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    expect(
      await (setTotpSecretPublic as any)({
        data: { id: 't1', isPublic: true, expectedUpdatedAt: 'old' },
      }),
    ).toEqual({ conflict: 'stale', id: 't1', currentUpdatedAt: TIMESTAMP })

    queue('totpSecrets', [totpRow({ id: 't1', metadata: JSON.stringify({ keep: 1 }) })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    const shared = await (setTotpSecretPublic as any)({
      data: { id: 't1', isPublic: true },
    })
    expect(shared).toMatchObject({ id: 't1', isPublic: true, updatedAt: expect.any(String) })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({
      keep: 1,
      isPublic: true,
      isGuest: true,
      isShared: true,
    })
  })

  it('returns public authenticator secrets with fallbacks', async () => {
    queue('totpSecrets', [])
    expect(await (getPublicTotpSecret as any)({ data: { id: 'missing' } })).toBeNull()

    queue('totpSecrets', [totpRow({ id: 't-private', metadata: JSON.stringify({ isPublic: false }) })])
    expect(await (getPublicTotpSecret as any)({ data: { id: 't-private' } })).toBeNull()

    queue('totpSecrets', [
      totpRow({
        id: 't-public',
        account: 'Pub',
        encryptedSecret: 'cipher',
        metadata: JSON.stringify({
          isPublic: true,
          issuer: 'Issuer',
          accountName: 'Name',
          url: 'https://totp.example.com',
          algorithm: 'SHA256',
          digits: 8,
          period: 60,
          keyScheme: 'wdek_v1',
          keyWorkspaceId: 'ws-1',
          keyId: 'key-1',
          keyEpoch: 1,
          keyAadVersion: 2,
        }),
      }),
    ])
    const pub = await (getPublicTotpSecret as any)({ data: { id: 't-public' } })
    expect(pub).toMatchObject({
      id: 't-public',
      account: 'Pub',
      encryptedSecret: 'cipher',
      issuer: 'Issuer',
      accountName: 'Name',
      url: 'https://totp.example.com',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    })
    expect(pub?.keyAad).toBeTruthy()

    queue('totpSecrets', [
      totpRow({
        id: 't-fallback',
        metadata: JSON.stringify({
          isGuest: true,
          algorithm: '',
          digits: 0,
          period: -1,
        }),
      }),
    ])
    const fallback = await (getPublicTotpSecret as any)({ data: { id: 't-fallback' } })
    expect(fallback).toMatchObject({
      keyAad: null,
      issuer: null,
      accountName: null,
      url: null,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    })
  })
})

describe('TOTP temporary shares', () => {
  it('initializes schema lazily and handles schema branches', async () => {
    await signInAs()
    const seedShare = () => {
      queue('totpSecrets', [totpRow({ id: 't1' })])
      queue('workspaceObjects', [])
      queue('workspaceObjects', [])
    }

    // First attempt fails schema creation; cleanup failure is swallowed too.
    seedShare()
    mocks.state.executeQueue.push(new Error('schema down'))
    mocks.state.deleteQueue.push(new Error('cleanup failed'))
    const first = await (createTotpTempShare as any)({
      data: { id: 't1', ciphertext: 'cipher' },
    })
    expect(first.token).toMatch(/^[0-9a-f]{64}$/)
    expect(mocks.state.executes).toHaveLength(1)
    await Promise.resolve()

    // Browser window path skips schema setup entirely.
    ;(globalThis as any).window = {}
    try {
      seedShare()
      await (createTotpTempShare as any)({ data: { id: 't1', ciphertext: 'cipher' } })
      expect(mocks.state.executes).toHaveLength(1)
    } finally {
      delete (globalThis as any).window
    }

    // Next Node call retries and caches both statements.
    seedShare()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10_000)
    try {
      const second = await (createTotpTempShare as any)({
        data: { id: 't1', ciphertext: 'cipher' },
      })
      expect(second.expiresAt).toBe(100_000)
      expect(mocks.state.executes).toHaveLength(3)
    } finally {
      nowSpy.mockRestore()
    }
    const insert = [...mocks.state.inserts].reverse().find((item) => item.table === 'totpTempShares')
    expect(insert?.values).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f]{64}$/),
      totpId: 't1',
      ciphertext: 'cipher',
      expiresAt: 100_000,
      createdAt: 10_000,
    })
    expect(mocks.state.deletes.some((item) => item.table === 'totpTempShares')).toBe(true)
  })

  it('validates temp share creation inputs and access', async () => {
    await expect(
      (createTotpTempShare as any)({ data: { id: 't1', ciphertext: 'c' } }),
    ).rejects.toThrow('Sign in to share an authenticator')
    await signInAs()
    await expect(
      (createTotpTempShare as any)({ data: { id: '', ciphertext: 'c' } }),
    ).rejects.toThrow('Missing authenticator')
    await expect(
      (createTotpTempShare as any)({ data: { id: 't1', ciphertext: '' } }),
    ).rejects.toThrow('Invalid temporary share payload')
    await expect(
      (createTotpTempShare as any)({
        data: { id: 't1', ciphertext: 'x'.repeat(16 * 1024 + 1) },
      }),
    ).rejects.toThrow('Invalid temporary share payload')
    await expect(
      (createTotpTempShare as any)({ data: { id: 't1', ciphertext: 123 } }),
    ).rejects.toThrow('Invalid temporary share payload')

    queue('totpSecrets', [])
    queue('workspaceObjects', [])
    await expect(
      (createTotpTempShare as any)({ data: { id: 't1', ciphertext: 'c' } }),
    ).rejects.toThrow('Authenticator not found')

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true })])
    queue('workspaceObjects', [])
    await expect(
      (createTotpTempShare as any)({ data: { id: 't1', ciphertext: 'c' } }),
    ).rejects.toThrow('Authenticator not found')

    queue('totpSecrets', [totpRow({ id: 't1', userId: 'owner-2' })])
    queue('workspaceObjects', [])
    queue('workspaceObjects', [])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect(
      (createTotpTempShare as any)({ data: { id: 't1', ciphertext: 'c' } }),
    ).rejects.toThrow('You do not have access to this authenticator')
  })

  it('consumes temporary shares with claim and row fallbacks', async () => {
    const token = 'a'.repeat(64)
    expect(await (consumeTotpTempShare as any)({ data: { token: 'bad' } })).toBeNull()

    mocks.state.updateReturning.totpTempShares = [[]]
    expect(await (consumeTotpTempShare as any)({ data: { token } })).toBeNull()

    mocks.state.updateReturning.totpTempShares = [[{ id: token }]]
    queue('totpTempShares', [])
    expect(await (consumeTotpTempShare as any)({ data: { token } })).toBeNull()

    mocks.state.updateReturning.totpTempShares = [[{ id: token }]]
    queue('totpTempShares', [{ ciphertext: 'cipher', expiresAt: 12345 }])
    expect(await (consumeTotpTempShare as any)({ data: { token } })).toEqual({
      ciphertext: 'cipher',
      expiresAt: 12345,
    })
  })
})

describe('vault keychain setup', () => {
  it('creates vault keychains and blocks duplicates', async () => {
    await expect(
      (createVaultKeychain as any)({ data: { wrappedKey: 'w', salt: 's', params: 'p' } }),
    ).rejects.toThrow('Sign in to set up your vault')
    await signInAs()
    await expect(
      (createVaultKeychain as any)({ data: { wrappedKey: '', salt: 's', params: 'p' } }),
    ).rejects.toThrow('Missing key material')
    await expect(
      (createVaultKeychain as any)({ data: { wrappedKey: 'w', salt: '', params: 'p' } }),
    ).rejects.toThrow('Missing key material')

    queue('keychain', [{ id: 'existing' }])
    await expect(
      (createVaultKeychain as any)({ data: { wrappedKey: 'w', salt: 's', params: 'p' } }),
    ).rejects.toThrow('A master password already exists for this account')

    queue('keychain', [])
    expect(
      await (createVaultKeychain as any)({
        data: { wrappedKey: 'w', salt: 's', params: 'p', account: 'alice' },
      }),
    ).toEqual({ ok: true })
    expect(mocks.state.inserts.at(-1)?.values).toMatchObject({
      id: 'keychain_user-1_password',
      userId: 'user-1',
      account: 'alice',
      type: 'password',
      encryptedPayload: 'w',
      nonce: 's',
      metadata: 'p',
    })

    queue('keychain', [])
    await (createVaultKeychain as any)({ data: { wrappedKey: 'w', salt: 's', params: 'p' } })
    expect(mocks.state.inserts.at(-1)?.values.account).toBe('masterpass')
  })

  it('saves keychains by updating or inserting', async () => {
    await expect(
      (saveVaultKeychain as any)({ data: { wrappedKey: 'w', salt: 's', params: 'p' } }),
    ).rejects.toThrow('Sign in to update your vault')
    await signInAs()
    await expect(
      (saveVaultKeychain as any)({ data: { wrappedKey: '', salt: 's', params: 'p' } }),
    ).rejects.toThrow('Missing key material')

    queue('keychain', [{ id: 'existing' }])
    expect(
      await (saveVaultKeychain as any)({ data: { wrappedKey: 'w', salt: 's', params: 'p' } }),
    ).toEqual({ ok: true })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      account: 'masterpass',
      encryptedPayload: 'w',
      nonce: 's',
      metadata: 'p',
    })

    queue('keychain', [])
    expect(
      await (saveVaultKeychain as any)({ data: { wrappedKey: 'w', salt: 's', params: 'p' } }),
    ).toEqual({ ok: true })
    expect(mocks.state.inserts.at(-1)?.values).toMatchObject({
      id: 'keychain_user-1_password',
      account: 'masterpass',
      encryptedPayload: 'w',
      nonce: 's',
      metadata: 'p',
    })
  })
})

describe('share DEK preparation', () => {
  it('validates vault share DEK auth, mek, access, and workspace keys', async () => {
    await expect(
      (prepareVaultShareDek as any)({ data: { id: 'v1', mek: 'm' } }),
    ).rejects.toThrow('Sign in to share this item')
    await signInAs()
    for (const mek of ['', '   ', 'short', 'throw']) {
      await expect(
        (prepareVaultShareDek as any)({ data: { id: 'v1', mek } }),
      ).rejects.toThrow('Unlock your vault to create a share link')
    }

    queue('vaultItems', [])
    await expect(
      (prepareVaultShareDek as any)({ data: { id: 'missing', mek: 'good' } }),
    ).rejects.toThrow('Vault item not found')

    queue('vaultItems', [vaultRow({ id: 'v1', isTrashed: true })])
    await expect(
      (prepareVaultShareDek as any)({ data: { id: 'v1', mek: 'good' } }),
    ).rejects.toThrow('Vault item not found')

    queue('vaultItems', [
      vaultRow({ id: 'v1', metadata: JSON.stringify(migrationMeta()) }),
    ])
    await expect(
      (prepareVaultShareDek as any)({ data: { id: 'v1', mek: 'good' } }),
    ).rejects.toThrow('Workspace-key items must be shared and rotated on-device')
  })

  it('rejects vault shares when encrypted fields could not be unsealed', async () => {
    await signInAs()
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        storageVersion: 2,
        username: 'enc:locked',
        password: 'plain',
        metadata: null,
      }),
    ])
    mocks.unsealFields.mockResolvedValueOnce({
      name: null,
      url: null,
      username: 'enc:locked',
      password: 'plain:plain',
      notes: null,
      customFields: null,
      cardNumber: null,
      cardholderName: null,
      cardExpiry: null,
      cardCVV: null,
      cardPIN: null,
    })
    await expect(
      (prepareVaultShareDek as any)({ data: { id: 'v1', mek: 'good' } }),
    ).rejects.toThrow('Could not unlock this item with the current vault key')
  })

  it('prepares vault share DEKs with overrides, rotation, and title fallback', async () => {
    await signInAs()
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        storageVersion: 2,
        title: 'Row title',
        username: 'alice',
        password: 'secret',
        metadata: JSON.stringify({ dek: 'existing-dek' }),
      }),
    ])
    const result = await (prepareVaultShareDek as any)({
      data: {
        id: 'v1',
        mek: 'good',
        rotate: true,
        fields: { username: 'bob', password: null },
      },
    })
    expect(result).toMatchObject({
      dek: 'wrapped-dek',
      fields: expect.objectContaining({
        username: 'sealed:bob',
        password: null,
      }),
    })
    expect(mocks.sealFields).toHaveBeenLastCalledWith(
      expect.objectContaining({ username: 'bob', password: null }),
      expect.arrayContaining(['name', 'username', 'password']),
      expect.any(Uint8Array),
      null,
    )
    const update = mocks.state.updates.at(-1)
    expect(update?.set).toMatchObject({
      title: 'sealed:plain:Row title',
      storageVersion: 2,
      encryptedData: '',
      username: 'sealed:bob',
      password: null,
    })
    expect(JSON.parse(String(update?.set.metadata))).toMatchObject({ dek: 'wrapped-dek' })

    queue('vaultItems', [
      vaultRow({
        id: 'v2',
        storageVersion: 2,
        title: 'Fallback title',
        name: null,
        metadata: JSON.stringify({ name: '', dek: 'old-dek' }),
      }),
    ])
    mocks.unsealFields.mockResolvedValueOnce({ name: null })
    await (prepareVaultShareDek as any)({
      data: { id: 'v2', mek: 'good', rotate: false },
    })
    expect(mocks.sealFields).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: null }),
      expect.any(Array),
      expect.any(Uint8Array),
      'old-dek',
    )
    expect(mocks.state.updates.at(-1)?.set.title).toBe('Fallback title')

    queue('vaultItems', [
      vaultRow({
        id: 'v3',
        storageVersion: 2,
        title: '',
        metadata: JSON.stringify({ name: '', dek: 'old-dek' }),
      }),
    ])
    mocks.unsealFields.mockResolvedValueOnce({ name: null })
    await (prepareVaultShareDek as any)({
      data: { id: 'v3', mek: 'good', rotate: false },
    })
    expect(mocks.state.updates.at(-1)?.set.title).toBe('')
  })

  it('validates TOTP share DEK inputs, access, and workspace keys', async () => {
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 't1', mek: 'good' } }),
    ).rejects.toThrow('Sign in to share this code')
    await signInAs()
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 't1', mek: 'short' } }),
    ).rejects.toThrow('Unlock your vault to create a share link')

    queue('totpSecrets', [])
    queue('workspaceObjects', [])
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 'missing', mek: 'good' } }),
    ).rejects.toThrow('Authenticator not found')

    queue('totpSecrets', [totpRow({ id: 't1', isTrashed: true })])
    queue('workspaceObjects', [])
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 't1', mek: 'good' } }),
    ).rejects.toThrow('Authenticator not found')

    queue('totpSecrets', [
      totpRow({ id: 't1', metadata: JSON.stringify(migrationMeta()) }),
    ])
    queue('workspaceObjects', [])
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 't1', mek: 'good' } }),
    ).rejects.toThrow('Workspace-key authenticators must be shared and rotated on-device')
  })

  it('rejects TOTP shares when fields remain sealed', async () => {
    await signInAs()
    queue('totpSecrets', [
      totpRow({
        id: 't1',
        encryptedSecret: 'enc:secret',
        metadata: JSON.stringify({ issuer: 'enc:issuer' }),
      }),
    ])
    queue('workspaceObjects', [])
    mocks.unsealFields.mockResolvedValueOnce({
      issuer: 'enc:issuer',
      accountName: null,
      secretKey: 'plain:secret',
      url: null,
    })
    await expect(
      (prepareTotpShareDek as any)({ data: { id: 't1', mek: 'good' } }),
    ).rejects.toThrow('Could not unlock this item with the current vault key')
  })

  it('prepares TOTP share DEKs with field overrides, rotation, and fallbacks', async () => {
    await signInAs()
    queue('totpSecrets', [
      totpRow({
        id: 't1',
        encryptedSecret: 'raw-secret',
        metadata: JSON.stringify({
          issuer: 'Issuer',
          accountName: 'Account',
          url: 'https://example.com',
          dek: 'old-dek',
          keep: 1,
        }),
      }),
    ])
    queue('workspaceObjects', [])
    const result = await (prepareTotpShareDek as any)({
      data: {
        id: 't1',
        mek: 'good',
        rotate: true,
        fields: {
          issuer: null,
          accountName: 123,
          secretKey: null,
          url: 'enc:new-url',
        },
      },
    })
    expect(result).toMatchObject({
      dek: 'wrapped-dek',
      fields: {
        issuer: null,
        accountName: 'sealed:plain:Account',
        url: 'sealed:enc:new-url',
        secretKey: null,
      },
    })
    expect(mocks.sealFields).toHaveBeenLastCalledWith(
      expect.objectContaining({
        issuer: null,
        accountName: 'plain:Account',
        url: 'enc:new-url',
        secretKey: null,
      }),
      expect.arrayContaining(['issuer', 'accountName', 'secretKey', 'url']),
      expect.any(Uint8Array),
      null,
    )
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      encryptedSecret: 'raw-secret',
      metadata: expect.any(String),
    })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({
      keep: 1,
      issuer: null,
      accountName: 'sealed:plain:Account',
      url: 'sealed:enc:new-url',
      dek: 'wrapped-dek',
    })

    queue('totpSecrets', [
      totpRow({
        id: 't2',
        encryptedSecret: 'raw-secret',
        metadata: JSON.stringify({ dek: 'existing-dek' }),
      }),
    ])
    queue('workspaceObjects', [])
    const result2 = await (prepareTotpShareDek as any)({
      data: { id: 't2', mek: 'good', rotate: false, fields: { url: null } },
    })
    expect(mocks.sealFields).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.any(Array),
      expect.any(Uint8Array),
      'existing-dek',
    )
    expect(result2.fields).toEqual({
      issuer: null,
      accountName: null,
      url: null,
      secretKey: 'sealed:plain:raw-secret',
    })
  })
})
