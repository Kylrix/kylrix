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

import {
  consumeTotpTempShare,
  createTotpSecret,
  createTotpTempShare,
  createVaultKeychain,
  createVaultSecret,
  deleteTotpSecret,
  deleteVaultSecret,
  getPublicTotpSecret,
  getPublicVaultSecret,
  getPublicVaultShareView,
  getTotpSecrets,
  getVaultKeychain,
  getVaultSecrets,
  migrateLegacyWorkspaceObject,
  prepareTotpShareDek,
  prepareVaultShareDek,
  saveVaultKeychain,
  setTotpSecretPublic,
  setVaultSecretPublic,
  updateTotpSecret,
  updateVaultSecret,
  vaultRowToSecret,
} from './vault'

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

describe('vault helpers', () => {
  it('maps legacy and v2 vault rows into secrets', () => {
    const legacy = vaultRowToSecret(
      vaultRow({
        id: 'v1',
        type: 'login',
        storageVersion: 1,
        encryptedData: 'legacy-password',
        metadata: JSON.stringify({
          name: 'Legacy Name',
          itemType: 'card',
          username: 'alice',
          password: 'meta-password',
          url: 'https://example.com',
          notes: 'notes',
          customFields: '[]',
          cardNumber: '4111',
          cardholderName: 'Alice',
          cardExpiry: '12/30',
          cardCVV: '123',
          cardPIN: '9999',
          dek: 'dek-meta',
          isPublic: true,
          isGuest: true,
          isShared: true,
        }),
      }),
    )
    expect(legacy).toMatchObject({
      id: 'v1',
      type: 'login',
      itemType: 'card',
      storageVersion: 1,
      name: 'Legacy Name',
      username: 'alice',
      password: 'meta-password',
      url: 'https://example.com',
      notes: 'notes',
      customFields: '[]',
      cardNumber: '4111',
      cardholderName: 'Alice',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '9999',
      dek: 'dek-meta',
      workspaceId: null,
      workspaceIds: [],
      isWorkspace: false,
      isPublic: true,
      isGuest: true,
      isShared: true,
    })

    const legacyFallback = vaultRowToSecret(
      vaultRow({
        id: 'v2',
        type: 'note',
        title: 'Column Title',
        storageVersion: 1,
        encryptedData: 'encrypted-fallback',
        metadata: JSON.stringify({ type: 'secret', name: '' }),
        workspaceId: 'ws-1',
        isWorkspace: false,
        username: 'column-user',
        url: 'https://column.example.com',
      }),
    )
    expect(legacyFallback).toMatchObject({
      itemType: 'secret',
      name: 'Column Title',
      password: 'encrypted-fallback',
      username: null,
      url: null,
      workspaceId: 'ws-1',
      workspaceIds: ['ws-1'],
      isWorkspace: true,
    })

    const v2 = vaultRowToSecret(
      vaultRow({
        id: 'v3',
        type: 'login',
        title: 'Modern',
        storageVersion: 2,
        encryptedData: 'legacy-ignore',
        metadata: JSON.stringify({ itemType: 'login', isPublic: false, dek: 'dek-v2' }),
        username: 'bob',
        password: 'modern-password',
        url: 'https://modern.example.com',
        notes: 'modern-notes',
        customFields: '["x"]',
        cardNumber: '5555',
        cardholderName: 'Bob',
        cardExpiry: '01/31',
        cardCVV: '321',
        cardPIN: '1111',
        workspaceId: null,
        isWorkspace: true,
      }),
    )
    expect(v2).toMatchObject({
      name: 'Modern',
      username: 'bob',
      password: 'modern-password',
      url: 'https://modern.example.com',
      notes: 'modern-notes',
      customFields: '["x"]',
      cardNumber: '5555',
      cardholderName: 'Bob',
      cardExpiry: '01/31',
      cardCVV: '321',
      cardPIN: '1111',
      dek: 'dek-v2',
      isWorkspace: true,
      isPublic: false,
      isGuest: false,
      isShared: false,
    })

    const v2Empty = vaultRowToSecret(
      vaultRow({
        id: 'v4',
        title: '',
        storageVersion: 2,
        metadata: JSON.stringify({ itemType: '', type: '' }),
        password: '',
      }),
    )
    expect(v2Empty).toMatchObject({ name: '', itemType: 'login', password: null, metadata: expect.any(String) })

    const noMetadata = vaultRowToSecret(vaultRow({ id: 'v5', metadata: null, title: '' }))
    expect(noMetadata).toMatchObject({ itemType: 'login', name: '', metadata: null })

    const invalidMetadata = vaultRowToSecret(vaultRow({ id: 'v6', metadata: '{bad', title: 'Fallback Title' }))
    expect(invalidMetadata).toMatchObject({ itemType: 'login', name: 'Fallback Title' })

    const arrayMetadata = vaultRowToSecret(vaultRow({ id: 'v7', metadata: '[]', title: 'Array' }))
    expect(arrayMetadata.itemType).toBe('login')

    const primitiveMetadata = vaultRowToSecret(vaultRow({ id: 'v8', metadata: '"str"', title: 'Primitive' }))
    expect(primitiveMetadata.itemType).toBe('login')
  })

  it('lists keychain entries with password and passkey variants', async () => {
    expect(await (getVaultKeychain as any)()).toEqual([])

    await signInAs()
    mocks.parsePasskeyMeta
      .mockReturnValueOnce({
        credentialId: 'cred-1',
        publicKey: 'pub-1',
        counter: 1,
        transports: ['internal'],
        authPasskey: true,
        rpId: 'rp-1',
        prf: true,
        name: 'Key',
        created: '2026-02-01T00:00:00.000Z',
        deviceType: 'platform',
        backedUp: true,
        aaguid: 'aa',
      })
      .mockReturnValueOnce({
        credentialId: null,
        publicKey: null,
        counter: 0,
        transports: [],
        authPasskey: false,
        rpId: null,
        prf: false,
        name: null,
        created: null,
        deviceType: null,
        backedUp: null,
        aaguid: null,
      })
    queue('keychain', [
      keychainRow({ id: 'identity', type: 'identity' }),
      keychainRow({
        id: 'argon-flag',
        type: 'password',
        nonce: null,
        metadata: JSON.stringify({ isArgon: true, isPending: true, salt: 'meta-salt' }),
      }),
      keychainRow({
        id: 'argon-param-object',
        type: 'password',
        nonce: 'nonce',
        metadata: JSON.stringify({
          params: { algo: 'argon2id', memory: 64, ignored: { nested: true } },
        }),
      }),
      keychainRow({
        id: 'raw-param-string',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: 'not-json' }),
      }),
      keychainRow({
        id: 'empty-param-string',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: '{}' }),
      }),
      keychainRow({
        id: 'is-argon-false-pbkdf2',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ isArgon: false, params: 'pbkdf2' }),
      }),
      keychainRow({
        id: 'is-argon-false-but-argon',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ isArgon: false, params: { algo: 'argon' } }),
      }),
      keychainRow({
        id: 'pbkdf2-object',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: { algo: 'pbkdf2' } }),
      }),
      keychainRow({
        id: 'pbkdf2-algorithm',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: { algorithm: 'PBKDF2-SHA256' } }),
      }),
      keychainRow({
        id: 'argon-algorithm',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: { algorithm: 'argon2' } }),
      }),
      keychainRow({
        id: 'argon-memory',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: { algo: 'other', memory: 32 } }),
      }),
      keychainRow({
        id: 'argon-memory-cost',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: { memoryCost: 32 } }),
      }),
      keychainRow({
        id: 'empty-params',
        type: 'password',
        nonce: null,
        metadata: JSON.stringify({ params: { nested: {} } }),
      }),
      keychainRow({
        id: 'array-params',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ params: [] }),
      }),
      keychainRow({
        id: 'null-params',
        type: 'password',
        nonce: null,
        metadata: JSON.stringify({ params: null }),
      }),
      keychainRow({
        id: 'meta-only',
        type: 'password',
        nonce: 'A'.repeat(64),
        metadata: JSON.stringify({ isArgon: false, params: { algo: 'other' } }),
      }),
      keychainRow({
        id: 'base64-salt',
        type: 'password',
        nonce: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
        metadata: '{}',
      }),
      keychainRow({
        id: 'bad-salt',
        type: 'password',
        nonce: '!!!',
        metadata: '{}',
      }),
      keychainRow({
        id: 'empty-salt',
        type: 'password',
        nonce: null,
        metadata: '{}',
      }),
      keychainRow({
        id: 'passkey-1',
        account: 'passkey',
        type: 'passkey',
        nonce: null,
        metadata: '{}',
      }),
      keychainRow({
        id: 'passkey-2',
        account: 'passkey',
        type: 'passkey',
        nonce: null,
        metadata: '{}',
      }),
    ])

    const entries = (await (getVaultKeychain as any)()) as Array<Record<string, unknown>>
    expect(entries.find((entry) => entry.id === 'identity')).toBeUndefined()
    expect(entries.find((entry) => entry.id === 'argon-flag')).toMatchObject({
      salt: 'meta-salt',
      isArgon: true,
      isPending: true,
    })
    expect(entries.find((entry) => entry.id === 'argon-param-object')).toMatchObject({
      params: { algo: 'argon2id', memory: 64 },
      isArgon: true,
    })
    expect(entries.find((entry) => entry.id === 'raw-param-string')).toMatchObject({
      params: 'not-json',
      isArgon: true,
    })
    expect(entries.find((entry) => entry.id === 'empty-param-string')).toMatchObject({
      params: '{}',
    })
    expect(entries.find((entry) => entry.id === 'is-argon-false-pbkdf2')).toMatchObject({ isArgon: false })
    expect(entries.find((entry) => entry.id === 'is-argon-false-but-argon')).toMatchObject({ isArgon: true })
    expect(entries.find((entry) => entry.id === 'pbkdf2-object')).toMatchObject({ isArgon: false })
    expect(entries.find((entry) => entry.id === 'pbkdf2-algorithm')).toMatchObject({ isArgon: false })
    expect(entries.find((entry) => entry.id === 'argon-algorithm')).toMatchObject({ isArgon: true })
    expect(entries.find((entry) => entry.id === 'argon-memory')).toMatchObject({ isArgon: true })
    expect(entries.find((entry) => entry.id === 'argon-memory-cost')).toMatchObject({ isArgon: true })
    expect(entries.find((entry) => entry.id === 'empty-params')).toMatchObject({ params: null, isArgon: false })
    expect(entries.find((entry) => entry.id === 'array-params')).toMatchObject({ params: null })
    expect(entries.find((entry) => entry.id === 'null-params')).toMatchObject({ params: null })
    expect(entries.find((entry) => entry.id === 'base64-salt')).toMatchObject({ isArgon: true })
    expect(entries.find((entry) => entry.id === 'bad-salt')).toMatchObject({ isArgon: false })
    expect(entries.find((entry) => entry.id === 'empty-salt')).toMatchObject({ isArgon: false })
    expect(entries.find((entry) => entry.id === 'passkey-1')).toMatchObject({
      credentialId: 'cred-1',
      createdAt: '2026-02-01T00:00:00.000Z',
      isArgon: false,
    })
    expect(entries.find((entry) => entry.id === 'passkey-2')).toMatchObject({
      createdAt: TIMESTAMP,
      deviceType: null,
    })
  })

  it('lists TOTP rows with membership, inheritance, and metadata variants', async () => {
    await signInAs()
    mocks.myWorkspaceIds.mockResolvedValue(['ws-1', 'ws-2'])
    mocks.workspaceKeychainIds.mockResolvedValue(['ws-1'])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1', 'owner-2'],
      writeOwnerIds: ['user-1', 'owner-2'],
      keychainOwnerIds: ['user-1', 'owner-2'],
    })
    queue('workspaceObjects', [
      { entityId: 't-ws', workspaceId: 'ws-1' },
      { entityId: 't-ws', workspaceId: 'ws-1' },
      { entityId: 't-nokey', workspaceId: 'ws-2' },
    ])
    queue('totpSecrets', [
      { id: 't-cand-plain', userId: 'owner-2' },
      { id: 't-cand-linked', userId: 'owner-2' },
    ])
    queue('workspaceObjects', [{ entityId: 't-cand-linked' }])
    queue('totpSecrets', [
      totpRow({ id: 't-ws', account: 'Acct1', metadata: null }),
      totpRow({ id: 't-nokey', metadata: JSON.stringify({ workspaceId: 'ws-1' }) }),
      totpRow({ id: 't-own-bad-attached', metadata: JSON.stringify({ workspaceId: 'ws-bad' }) }),
      totpRow({ id: 't-own-good-attached', metadata: JSON.stringify({ workspaceId: 'ws-1' }) }),
      totpRow({ id: 't-orphan-link', metadata: null }),
      totpRow({
        id: 't-meta-good',
        account: '',
        metadata: JSON.stringify({
          accountName: 'Meta Account',
          updatedAt: '2026-03-01T00:00:00.000Z',
          issuer: 'Issuer',
          url: 'https://otp.example.com',
          dek: 'dek-1',
          algorithm: 'SHA256',
          digits: 8,
          period: 60,
          isPublic: true,
          isGuest: true,
          isShared: true,
          extra: true,
        }),
      }),
      totpRow({ id: 't-bad-meta', account: '', metadata: '{bad' }),
      totpRow({ id: 't-cand-plain', userId: 'owner-2', account: 'Inherited', metadata: null }),
    ])
    queue('workspaceObjects', [
      { entityId: 't-ws' },
      { entityId: 't-nokey' },
      { entityId: 't-orphan-link' },
    ])

    const rows = (await (getTotpSecrets as any)()) as Array<Record<string, unknown>>
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.has('t-own-bad-attached')).toBe(false)
    expect(byId.has('t-orphan-link')).toBe(false)
    expect(byId.get('t-ws')).toMatchObject({
      account: 'Acct1',
      workspaceId: 'ws-1',
      workspaceIds: ['ws-1'],
      isWorkspace: true,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      metadata: null,
    })
    expect(byId.get('t-nokey')).toMatchObject({ workspaceId: 'ws-2', workspaceIds: ['ws-2'] })
    expect(byId.get('t-own-good-attached')).toBeTruthy()
    expect(byId.get('t-meta-good')).toMatchObject({
      account: 'Meta Account',
      updatedAt: '2026-03-01T00:00:00.000Z',
      issuer: 'Issuer',
      url: 'https://otp.example.com',
      dek: 'dek-1',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
      isPublic: true,
      isGuest: true,
      isShared: true,
      workspaceId: null,
      workspaceIds: [],
      isWorkspace: false,
    })
    expect(byId.get('t-bad-meta')).toMatchObject({
      account: 'Authenticator',
      updatedAt: TIMESTAMP,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    })
    expect(byId.get('t-cand-plain')).toMatchObject({
      account: 'Inherited',
      workspaceId: 'owner-2',
      workspaceIds: ['owner-2'],
      isWorkspace: true,
    })
  })

  it('handles empty TOTP listings and candidate/raw edge branches', async () => {
    expect(await (getTotpSecrets as any)()).toEqual([])

    await signInAs()
    mocks.myWorkspaceIds.mockResolvedValue([])
    mocks.workspaceKeychainIds.mockResolvedValue([])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1'],
      writeOwnerIds: ['user-1'],
      keychainOwnerIds: ['user-1'],
    })
    queue('totpSecrets', [])
    expect(await (getTotpSecrets as any)()).toEqual([])

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1', 'owner-2'],
      writeOwnerIds: ['user-1', 'owner-2'],
      keychainOwnerIds: ['user-1', 'owner-2'],
    })
    queue('totpSecrets', [])
    queue('totpSecrets', [])
    expect(await (getTotpSecrets as any)()).toEqual([])

    queue('totpSecrets', [])
    queue('totpSecrets', [totpRow({ id: 't-raw-empty', metadata: '[]' })])
    queue('workspaceObjects', [])
    const mapped = (await (getTotpSecrets as any)()) as Array<Record<string, unknown>>
    expect(mapped).toHaveLength(1)
    expect(mapped[0]).toMatchObject({ id: 't-raw-empty', isPublic: false, isGuest: false, isShared: false })
  })

  it('lists vault secrets with workspace membership and inheritance', async () => {
    expect(await (getVaultSecrets as any)()).toEqual([])

    await signInAs()
    mocks.workspaceKeychainIds.mockResolvedValue(['ws-1'])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1', 'owner-2'],
      writeOwnerIds: ['user-1', 'owner-2'],
      keychainOwnerIds: ['user-1', 'owner-2'],
    })
    queue('workspaceObjects', [
      { entityId: 'v-joined', workspaceId: 'ws-1' },
      { entityId: 'v-joined', workspaceId: 'ws-1' },
      { entityId: 'v-foreign', workspaceId: 'ws-1' },
    ])
    queue('vaultItems', [
      vaultRow({ id: 'v-joined', workspaceId: null, metadata: '{}' }),
      vaultRow({ id: 'v-in-ws', workspaceId: 'ws-1', metadata: '{}' }),
      vaultRow({ id: 'v-out-ws', workspaceId: 'ws-other', metadata: '{}' }),
      vaultRow({ id: 'v-inherited', userId: 'owner-2', workspaceId: null, storageVersion: 1, metadata: '{"name":"Shared"}' }),
      vaultRow({ id: 'v-other-personal', userId: 'owner-3', workspaceId: null, metadata: '{}' }),
    ])

    const rows = (await (getVaultSecrets as any)()) as Array<Record<string, unknown>>
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.has('v-out-ws')).toBe(false)
    expect(byId.get('v-joined')).toMatchObject({ workspaceIds: ['ws-1'], isWorkspace: true })
    expect(byId.get('v-in-ws')).toMatchObject({ workspaceIds: ['ws-1'], isWorkspace: true })
    expect(byId.get('v-inherited')).toMatchObject({
      workspaceIds: ['owner-2'],
      isWorkspace: true,
      storageVersion: 1,
    })
    expect(byId.get('v-other-personal')).toMatchObject({ workspaceIds: [], isWorkspace: false })
  })

  it('handles vault listing filters and null personal scope guards', async () => {
    await signInAs()
    mocks.workspaceKeychainIds.mockResolvedValue([])
    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1', 'owner-2'],
      writeOwnerIds: ['user-1', 'owner-2'],
      keychainOwnerIds: ['user-1', 'owner-2'],
    })
    mocks.and.mockReturnValueOnce(undefined)
    queue('vaultItems', [
      vaultRow({ id: 'v-filtered-ws', workspaceId: 'ws-x' }),
      vaultRow({ id: 'v-personal', workspaceId: null }),
    ])
    const rows = (await (getVaultSecrets as any)()) as Array<Record<string, unknown>>
    expect(rows.map((row) => row.id)).toEqual(['v-personal'])

    mocks.getPersonalWorkspaceGrants.mockResolvedValue({
      readOwnerIds: ['user-1'],
      writeOwnerIds: ['user-1'],
      keychainOwnerIds: ['user-1'],
    })
    queue('vaultItems', [])
    expect(await (getVaultSecrets as any)()).toEqual([])
  })
})

describe('createVaultSecret', () => {
  it('validates input and creates vault items with normalized fields', async () => {
    await expect((createVaultSecret as any)({ data: { title: 'Name' } })).rejects.toThrow(
      'Sign in to save a vault item',
    )
    await signInAs()
    await expect((createVaultSecret as any)({ data: { title: '   ' } })).rejects.toThrow(
      'Give the item a name',
    )

    await (createVaultSecret as any)({
      data: {
        title: '  Normalized Name  ',
        type: '',
        metadata: { itemType: 'note', custom: true },
        fields: {
          username: 'u',
          password: null,
          url: 123,
          notes: undefined,
          customFields: 'cf',
          unused: 'ignored',
        },
        workspaceId: undefined,
      },
    })
    const first = mocks.state.inserts.at(-1)
    expect(first?.table).toBe('vaultItems')
    expect(first?.values).toMatchObject({
      id: 'ulid-1',
      userId: 'user-1',
      title: 'Normalized Name',
      type: 'login',
      metadata: JSON.stringify({ itemType: 'note', custom: true }),
      username: 'u',
      password: null,
      url: '123',
      notes: null,
      customFields: 'cf',
      isWorkspace: false,
      workspaceId: null,
      storageVersion: 2,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'create',
        kind: 'vault',
        workspaceId: null,
        payload: expect.objectContaining({ type: 'login' }),
      }),
    )

    const lastVaultInsert = () =>
      [...mocks.state.inserts].reverse().find((insert) => insert.table === 'vaultItems')

    await (createVaultSecret as any)({
      data: {
        id: 123,
        type: 'card',
        title: 'Provided ID',
        metadata: '{"itemType":"card"}',
        fields: undefined,
        workspaceId: '  ws-1  ',
      },
    })
    const second = lastVaultInsert()
    expect(second?.values).toMatchObject({
      id: '123',
      type: 'card',
      workspaceId: 'ws-1',
      isWorkspace: true,
      metadata: JSON.stringify({ itemType: 'card', isWorkspace: true }),
    })

    await (createVaultSecret as any)({
      data: {
        title: 'Array metadata',
        metadata: [1, 2],
        workspaceId: 'x'.repeat(150),
      },
    })
    const third = lastVaultInsert()
    expect(String(third?.values.workspaceId)).toHaveLength(100)

    await (createVaultSecret as any)({
      data: {
        title: 'Null metadata',
        metadata: null,
        workspaceId: 42,
      },
    })
    const fourth = lastVaultInsert()
    expect(fourth?.values).toMatchObject({
      title: 'Null metadata',
      metadata: JSON.stringify({ isWorkspace: true, itemType: 'login' }),
      workspaceId: '42',
    })

    await (createVaultSecret as any)({
      data: {
        title: 'String metadata',
        metadata: '{bad',
        workspaceId: '   ',
      },
    })
    const fifth = lastVaultInsert()
    expect(fifth?.values).toMatchObject({
      metadata: JSON.stringify({ itemType: 'login' }),
      workspaceId: null,
    })

    await (createVaultSecret as any)({
      data: {
        title: 'Null workspace',
        metadata: null,
        workspaceId: null,
      },
    })
    expect(lastVaultInsert()?.values).toMatchObject({ workspaceId: null })

    await (createVaultSecret as any)({
      data: {
        title: 'Numeric metadata',
        metadata: 42,
        workspaceId: null,
      },
    })
    expect(lastVaultInsert()?.values.metadata).toBe(JSON.stringify({ itemType: 'login' }))
  })

  it('rejects workspace writes when keychain access is denied', async () => {
    await signInAs()
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      (createVaultSecret as any)({ data: { title: 'Name', workspaceId: 'ws-1' } }),
    ).rejects.toThrow('You cannot write encrypted items in this workspace')
  })

  it('creates workspace items with deduplicated join rows', async () => {
    await signInAs()
    queue('workspaceObjects', [])
    await (createVaultSecret as any)({
      data: { title: 'Workspace item', workspaceId: 'ws-1' },
    })
    const link = mocks.state.inserts.find((insert) => insert.table === 'workspaceObjects')
    expect(link?.values).toMatchObject({
      workspaceId: 'ws-1',
      entityKind: 'credential',
      entityId: 'ulid-1',
      userId: 'user-1',
    })

    queue('workspaceObjects', [{ id: 'existing-link' }])
    const before = mocks.state.inserts.length
    await (createVaultSecret as any)({
      data: { id: 'existing-id', title: 'Existing join', workspaceId: 'ws-2' },
    })
    expect(mocks.state.inserts.filter((insert) => insert.table === 'workspaceObjects')).toHaveLength(1)
    expect(mocks.state.inserts.at(-1)?.values.id).toBe('existing-id')
    expect(mocks.state.inserts.length).toBeGreaterThan(before)
  })

  it('updates existing vault items and resolves access branches', async () => {
    await signInAs()
    const legacyExisting = vaultRow({
      id: 'v-legacy',
      storageVersion: 1,
      workspaceId: null,
      metadata: JSON.stringify({
        itemType: 'login',
        name: 'Old Name',
        username: 'old-user',
        password: 'old-password',
        url: 'old-url',
        notes: 'old-notes',
        customFields: 'old-cf',
        cardNumber: 'old-card',
        cardholderName: 'old-holder',
        cardExpiry: 'old-exp',
        cardCVV: 'old-cvv',
        cardPIN: 'old-pin',
        dek: 'old-dek',
      }),
    })
    queue('vaultItems', [legacyExisting])
    await (createVaultSecret as any)({
      data: {
        id: 'v-legacy',
        title: 'Updated Title',
        metadata: { custom: 'meta' },
        fields: { username: 'new-user' },
      },
    })
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: 'vaultItems',
      set: {
        title: 'Updated Title',
        storageVersion: 2,
        encryptedData: '',
        username: 'new-user',
        password: 'old-password',
        url: 'old-url',
        notes: 'old-notes',
        customFields: 'old-cf',
        cardNumber: 'old-card',
        cardholderName: 'old-holder',
        cardExpiry: 'old-exp',
        cardCVV: 'old-cvv',
        cardPIN: 'old-pin',
        metadata: expect.any(String),
      },
    })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({
      itemType: 'login',
      custom: 'meta',
    })
    expect(mocks.state.updates.at(-1)?.set.metadata).not.toContain('"username"')

    queue('vaultItems', [
      vaultRow({ id: 'v-v2', storageVersion: 2, metadata: null, workspaceId: 'ws-1' }),
    ])
    await (createVaultSecret as any)({
      data: {
        id: 'v-v2',
        title: 'V2 Update',
        workspaceId: 'ws-1',
        fields: { password: 'new-password' },
      },
    })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      workspaceId: 'ws-1',
      isWorkspace: true,
      password: 'new-password',
      title: 'V2 Update',
    })
    expect(mocks.state.updates.at(-1)?.set.metadata).not.toContain('"password"')

    queue('vaultItems', [
      vaultRow({ id: 'v-v2', storageVersion: 2, metadata: '{}', workspaceId: 'ws-1' }),
    ])
    queue('workspaceObjects', [{ id: 'existing' }])
    await (createVaultSecret as any)({
      data: { id: 'v-v2', title: 'Detach', workspaceId: null, fields: {} },
    })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({ workspaceId: null, isWorkspace: false })
    expect(mocks.state.updates.at(-1)?.set.metadata).not.toContain('"name"')
  })

  it('handles workspace key metadata, trash, and stale conflicts', async () => {
    await signInAs()
    const keyMeta = JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'key-1',
      keyEpoch: 1,
      keyAadVersion: 2,
      extra: 'keep',
    })
    queue('vaultItems', [
      vaultRow({ id: 'v-key', storageVersion: 2, metadata: keyMeta, workspaceId: null }),
    ])
    const stale = await (createVaultSecret as any)({
      data: {
        id: 'v-key',
        title: 'Stale',
        metadata: { custom: true },
      },
    })
    expect(stale).toEqual({ conflict: 'stale', id: 'v-key', currentUpdatedAt: TIMESTAMP })

    queue('vaultItems', [
      vaultRow({ id: 'v-key', storageVersion: 2, metadata: keyMeta, workspaceId: null }),
    ])
    const staleNoMeta = await (createVaultSecret as any)({
      data: { id: 'v-key', title: 'Stale2', metadata: null },
    })
    expect(staleNoMeta).toMatchObject({ conflict: 'stale' })

    queue('vaultItems', [
      vaultRow({ id: 'v-key', storageVersion: 2, metadata: keyMeta, workspaceId: null }),
    ])
    const updated = await (createVaultSecret as any)({
      data: {
        id: 'v-key',
        title: 'Key update',
        metadata: {
          keyScheme: 'wdek_v1',
          keyWorkspaceId: 'ws-1',
          keyId: 'key-1',
          keyEpoch: 1,
          keyAadVersion: 2,
          custom: 'ok',
        },
      },
    })
    expect(updated).toMatchObject({ id: 'v-key', updatedAt: expect.any(String) })
    expect(mocks.state.updates.at(-1)?.set.metadata).toContain('"custom":"ok"')

    queue('vaultItems', [
      vaultRow({ id: 'v-trashed', isTrashed: true, workspaceId: null }),
    ])
    expect(
      await (createVaultSecret as any)({ data: { id: 'v-trashed', title: 'Trash' } }),
    ).toEqual({ conflict: 'trashed', id: 'v-trashed', currentUpdatedAt: TIMESTAMP })
  })

  it('handles access denial and owner-only moves on existing items', async () => {
    await signInAs()
    queue('vaultItems', [vaultRow({ id: 'v-ws', workspaceId: 'ws-1' })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      (createVaultSecret as any)({ data: { id: 'v-ws', title: 'Denied' } }),
    ).rejects.toThrow('Vault item not found')

    queue('vaultItems', [vaultRow({ id: 'v-other', userId: 'owner-2', workspaceId: null })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(false)
    await expect(
      (createVaultSecret as any)({ data: { id: 'v-other', title: 'Denied' } }),
    ).rejects.toThrow('Vault item not found')

    queue('vaultItems', [vaultRow({ id: 'v-other', userId: 'owner-2', workspaceId: null })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(true)
    await expect(
      (createVaultSecret as any)({
        data: { id: 'v-other', title: 'Move', workspaceId: 'ws-1' },
      }),
    ).rejects.toThrow('Only the owner can move a workspace item')

    queue('vaultItems', [vaultRow({ id: 'v-other', userId: 'owner-2', workspaceId: null })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValueOnce(true)
    await (createVaultSecret as any)({
      data: { id: 'v-other', title: 'Shared update', workspaceId: null, fields: {} },
    })
    expect(mocks.state.updates.at(-1)?.set.title).toBe('Shared update')
  })

  it('creates items when a provided id has no existing row', async () => {
    await signInAs()
    queue('vaultItems', [])
    await (createVaultSecret as any)({
      data: { id: 'new-id', title: 'Inserted with id' },
    })
    expect(mocks.state.inserts.at(-1)?.values.id).toBe('new-id')
  })
})

describe('updateVaultSecret', () => {
  it('checks auth, access, trash, and stale conflicts', async () => {
    await expect((updateVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'Sign in to update a vault item',
    )
    await signInAs()

    queue('vaultItems', [])
    await expect((updateVaultSecret as any)({ data: { id: 'missing' } })).rejects.toThrow(
      'Vault item not found',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect((updateVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'You do not have write access to this vault item',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-2' })])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect((updateVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'You do not have write access to this vault item',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', isTrashed: true })])
    expect(await (updateVaultSecret as any)({ data: { id: 'v1' } })).toEqual({
      conflict: 'trashed',
      id: 'v1',
      currentUpdatedAt: TIMESTAMP,
    })

    queue('vaultItems', [vaultRow({ id: 'v1' })])
    expect(
      await (updateVaultSecret as any)({ data: { id: 'v1', expectedUpdatedAt: 'older' } }),
    ).toEqual({ conflict: 'stale', id: 'v1', currentUpdatedAt: TIMESTAMP })
  })

  it('detects workspace-key stale writes and validates moves', async () => {
    await signInAs()
    const keyMeta = JSON.stringify({
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'key-1',
      keyEpoch: 1,
      keyAadVersion: 2,
    })
    queue('vaultItems', [vaultRow({ id: 'v1', metadata: keyMeta })])
    expect(
      await (updateVaultSecret as any)({
        data: { id: 'v1', metadata: { plain: true } },
      }),
    ).toMatchObject({ conflict: 'stale' })

    queue('vaultItems', [vaultRow({ id: 'v1', metadata: keyMeta })])
    expect(
      await (updateVaultSecret as any)({
        data: { id: 'v1', fields: { username: 'new' } },
      }),
    ).toMatchObject({ conflict: 'stale' })

    queue('vaultItems', [vaultRow({ id: 'v1' })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      (updateVaultSecret as any)({ data: { id: 'v1', workspaceId: 'ws-bad' } }),
    ).rejects.toThrow('You cannot write encrypted items in this workspace')

    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-2' })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
    await expect(
      (updateVaultSecret as any)({ data: { id: 'v1', workspaceId: 'ws-1' } }),
    ).rejects.toThrow('Only the owner can move a workspace item')
  })

  it('updates v2 items and attaches workspace links', async () => {
    await signInAs()
    queue('vaultItems', [
      vaultRow({
        id: 'v1',
        storageVersion: 2,
        metadata: JSON.stringify({ keep: 1 }),
        workspaceId: 'ws-1',
      }),
    ])
    queue('workspaceObjects', [])
    const result = await (updateVaultSecret as any)({
      data: {
        id: 'v1',
        title: '  New Title  ',
        type: 'card',
        metadata: { added: 2 },
        fields: { username: 'alice', password: null },
        workspaceId: 'ws-1',
        expectedUpdatedAt: TIMESTAMP,
      },
    })
    expect(result).toMatchObject({ id: 'v1', updatedAt: expect.any(String) })
    const update = mocks.state.updates.at(-1)
    expect(update?.set).toMatchObject({
      title: 'New Title',
      type: 'card',
      encryptedData: '',
      username: 'alice',
      password: null,
      workspaceId: 'ws-1',
      isWorkspace: true,
    })
    expect(JSON.parse(String(update?.set.metadata))).toMatchObject({ keep: 1, added: 2 })
    const link = mocks.state.inserts.find((insert) => insert.table === 'workspaceObjects')
    expect(link?.values).toMatchObject({ workspaceId: 'ws-1', entityKind: 'credential', entityId: 'v1' })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'update', workspaceId: 'ws-1' }),
    )
  })

  it('migrates legacy items with and without fields and handles detaches', async () => {
    await signInAs()
    queue('vaultItems', [
      vaultRow({
        id: 'v-legacy',
        storageVersion: 1,
        title: 'Column Title',
        workspaceId: null,
        metadata: JSON.stringify({
          name: 'Legacy Name',
          username: 'legacy-user',
          password: 'legacy-pass',
          itemType: 'login',
        }),
      }),
    ])
    await (updateVaultSecret as any)({
      data: { id: 'v-legacy', fields: { password: 'new-pass' } },
    })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({
      title: 'Legacy Name',
      storageVersion: 2,
      encryptedData: '',
      username: 'legacy-user',
      password: 'new-pass',
    })

    queue('vaultItems', [
      vaultRow({
        id: 'v-legacy',
        storageVersion: 1,
        title: '',
        workspaceId: null,
        metadata: JSON.stringify({ name: '' }),
      }),
    ])
    await (updateVaultSecret as any)({
      data: { id: 'v-legacy', fields: { username: 'new-user' } },
    })
    expect(mocks.state.updates.at(-1)?.set.title).toBeUndefined()

    queue('vaultItems', [vaultRow({ id: 'v-legacy', storageVersion: 1, workspaceId: null })])
    await (updateVaultSecret as any)({
      data: { id: 'v-legacy', title: 'Title only', fields: {} },
    })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({ title: 'Title only' })
    expect(mocks.state.updates.at(-1)?.set.storageVersion).toBeUndefined()
    expect(mocks.state.updates.at(-1)?.set.encryptedData).toBeUndefined()
    expect(mocks.state.updates.at(-1)?.set.metadata).toBeUndefined()

    queue('vaultItems', [vaultRow({ id: 'v-detach', workspaceId: 'ws-1' })])
    await (updateVaultSecret as any)({
      data: { id: 'v-detach', workspaceId: null, fields: {} },
    })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({ workspaceId: null, isWorkspace: false })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'ws-1' }),
    )
  })

  it('allows shared personal items to update without owner moves', async () => {
    await signInAs()
    queue('vaultItems', [vaultRow({ id: 'v-shared', userId: 'owner-2', workspaceId: null })])
    mocks.canAccessPersonalWorkspaceEntity.mockResolvedValue(true)
    await (updateVaultSecret as any)({
      data: { id: 'v-shared', workspaceId: null, title: '  Shared  ', type: '', fields: {} },
    })
    const update = mocks.state.updates.at(-1)
    expect(update?.set).toMatchObject({ title: 'Shared', type: 'login' })
    expect(update?.set.workspaceId).toBeUndefined()
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: null }),
    )
  })
})

describe('deleteVaultSecret and setVaultSecretPublic', () => {
  it('deletes vault items after validation and broadcasts', async () => {
    await expect((deleteVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'Sign in to delete a vault item',
    )
    await signInAs()
    queue('vaultItems', [])
    await expect((deleteVaultSecret as any)({ data: { id: 'missing' } })).rejects.toThrow(
      'Vault item not found',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect((deleteVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'You do not have write access to this vault item',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-2' })])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect((deleteVaultSecret as any)({ data: { id: 'v1' } })).rejects.toThrow(
      'You do not have write access to this vault item',
    )

    queue('vaultItems', [vaultRow({ id: 'v1', isTrashed: true, workspaceId: 'ws-1' })])
    expect(await (deleteVaultSecret as any)({ data: { id: 'v1' } })).toEqual({
      id: 'v1',
      updatedAt: TIMESTAMP,
    })

    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    expect(
      await (deleteVaultSecret as any)({ data: { id: 'v1', expectedUpdatedAt: 'old' } }),
    ).toEqual({ conflict: 'stale', id: 'v1', currentUpdatedAt: TIMESTAMP })

    queue('vaultItems', [vaultRow({ id: 'v1', type: 'login', workspaceId: 'ws-1' })])
    const deleted = await (deleteVaultSecret as any)({ data: { id: 'v1' } })
    expect(deleted).toMatchObject({ id: 'v1', updatedAt: expect.any(String) })
    expect(mocks.state.updates.at(-1)?.set).toMatchObject({ isTrashed: true })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'delete',
        workspaceId: 'ws-1',
        payload: expect.objectContaining({ title: 'Encrypted login' }),
      }),
    )

    queue('vaultItems', [vaultRow({ id: 'v-empty', type: '', workspaceId: null })])
    await (deleteVaultSecret as any)({ data: { id: 'v-empty' } })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ title: 'Encrypted item' }) }),
    )
  })

  it('shares vault items and clears suspension state', async () => {
    await expect(
      (setVaultSecretPublic as any)({ data: { id: 'v1', isPublic: true } }),
    ).rejects.toThrow('Sign in to share a vault item')
    await signInAs()
    queue('vaultItems', [])
    await expect(
      (setVaultSecretPublic as any)({ data: { id: 'missing', isPublic: true } }),
    ).rejects.toThrow('Vault item not found')

    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    mocks.canWriteWithWorkspaceKeychain.mockResolvedValueOnce(false)
    await expect(
      (setVaultSecretPublic as any)({ data: { id: 'v1', isPublic: true } }),
    ).rejects.toThrow('You do not have write access to this vault item')

    queue('vaultItems', [vaultRow({ id: 'v1', userId: 'owner-2' })])
    mocks.canAccessPersonalWorkspaceEntity
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    await expect(
      (setVaultSecretPublic as any)({ data: { id: 'v1', isPublic: true } }),
    ).rejects.toThrow('You do not have write access to this vault item')

    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1', isTrashed: true })])
    expect(
      await (setVaultSecretPublic as any)({ data: { id: 'v1', isPublic: true } }),
    ).toEqual({ conflict: 'trashed', id: 'v1', currentUpdatedAt: TIMESTAMP })

    queue('vaultItems', [vaultRow({ id: 'v1', workspaceId: 'ws-1' })])
    expect(
      await (setVaultSecretPublic as any)({
        data: { id: 'v1', isPublic: true, expectedUpdatedAt: 'old' },
      }),
    ).toEqual({ conflict: 'stale', id: 'v1', currentUpdatedAt: TIMESTAMP })

    queue('vaultItems', [
      vaultRow({ id: 'v1', workspaceId: 'ws-1', metadata: JSON.stringify({ custom: 1 }) }),
    ])
    const result = await (setVaultSecretPublic as any)({
      data: { id: 'v1', isPublic: true, expectedUpdatedAt: TIMESTAMP },
    })
    expect(result).toMatchObject({ id: 'v1', isPublic: true, updatedAt: expect.any(String) })
    const metadata = JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))
    expect(metadata).toMatchObject({ custom: 1, isPublic: true, isGuest: true, isShared: true })
    expect(mocks.clearPublicVaultSuspension).toHaveBeenCalledWith('v1')
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'ws-1', payload: expect.objectContaining({ isPublic: true }) }),
    )

    queue('vaultItems', [vaultRow({ id: 'v2', workspaceId: null, metadata: '{bad' })])
    await (setVaultSecretPublic as any)({ data: { id: 'v2', isPublic: false } })
    expect(JSON.parse(String(mocks.state.updates.at(-1)?.set.metadata))).toMatchObject({
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: null }),
    )
  })
})

describe('public vault shares', () => {
  it('returns public secrets for active shared items', async () => {
    const sharedMetadata = JSON.stringify({
      isPublic: true,
      itemType: 'login',
      name: 'Public Name',
      username: 'public-user',
      password: 'public-pass',
      url: 'https://public.example.com',
      notes: 'public-notes',
      customFields: '[]',
      cardNumber: '1111',
      cardholderName: 'Public',
      cardExpiry: '01/30',
      cardCVV: '123',
      cardPIN: '4567',
      keyScheme: 'wdek_v1',
      keyWorkspaceId: 'ws-1',
      keyId: 'key-1',
      keyEpoch: 1,
      keyAadVersion: 2,
    })
    queue('vaultItems', [vaultRow({ id: 'v-public', storageVersion: 1, metadata: sharedMetadata })])
    const secret = await (getPublicVaultSecret as any)({ data: { id: 'v-public' } })
    expect(secret).toMatchObject({
      id: 'v-public',
      itemType: 'login',
      name: 'Public Name',
      username: 'public-user',
      password: 'public-pass',
      url: 'https://public.example.com',
      notes: 'public-notes',
      customFields: '[]',
      cardNumber: '1111',
      cardholderName: 'Public',
      cardExpiry: '01/30',
      cardCVV: '123',
      cardPIN: '4567',
      updatedAt: TIMESTAMP,
    })
    expect(secret?.keyAad).toBeTruthy()

    queue('vaultItems', [
      vaultRow({ id: 'v-guest', metadata: JSON.stringify({ isGuest: true }), storageVersion: 2, title: 'Guest' }),
    ])
    const guest = await getPublicVaultShareViewServer({ id: 'v-guest' })
    expect(guest).toMatchObject({ state: 'active', secret: { id: 'v-guest', keyAad: null, name: 'Guest' } })

    queue('vaultItems', [
      vaultRow({ id: 'v-shared', metadata: JSON.stringify({ isShared: true }), storageVersion: 2, title: 'Shared' }),
    ])
    expect(await (getPublicVaultSecret as any)({ data: { id: 'v-shared' } })).toMatchObject({
      id: 'v-shared',
      keyAad: null,
    })
  })

  it('returns unavailable and suspended public share states', async () => {
    queue('vaultItems', [])
    expect(await (getPublicVaultSecret as any)({ data: { id: 'missing' } })).toBeNull()
    expect(await getPublicVaultShareViewServer({ id: 'missing' })).toEqual({ state: 'unavailable' })

    queue('vaultItems', [vaultRow({ id: 'v-private', metadata: JSON.stringify({ isPublic: false }) })])
    expect(await (getPublicVaultSecret as any)({ data: { id: 'v-private' } })).toBeNull()

    queue('vaultItems', [
      vaultRow({ id: 'v-suspended', metadata: JSON.stringify({ isPublic: true }) }),
    ])
    mocks.getPublicVaultSuspensionState.mockResolvedValueOnce({
      suspended: true,
      suspendedAt: '2026-04-01T00:00:00.000Z',
      reportCount: 3,
    })
    expect(await (getPublicVaultSecret as any)({ data: { id: 'v-suspended' } })).toBeNull()

    queue('vaultItems', [
      vaultRow({ id: 'v-suspended', metadata: JSON.stringify({ isPublic: true }) }),
    ])
    mocks.getPublicVaultSuspensionState.mockResolvedValueOnce({
      suspended: true,
      suspendedAt: '2026-04-01T00:00:00.000Z',
      reportCount: 3,
    })
    expect(await getPublicVaultShareViewServer({ id: 'v-suspended' })).toEqual({
      state: 'suspended',
      suspendedAt: '2026-04-01T00:00:00.000Z',
      reportCount: 3,
      threshold: 5,
    })
  })
})

async function getPublicVaultShareViewServer(data: { id: string }) {
  return (getPublicVaultShareView as any)({ data })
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
      if (mutation.dek === undefined) delete meta.dek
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
