import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes as nodeRandomBytes,
} from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

  const queues = {
    select: [] as unknown[],
    insert: [] as unknown[],
    update: [] as unknown[],
    delete: [] as unknown[],
  }
  const records = {
    inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
    updates: [] as Array<{
      table: string
      values?: Record<string, unknown>
      cond?: unknown
    }>,
    deletes: [] as Array<{ table: string; cond?: unknown }>,
    conflicts: [] as Array<{ table: string; kind: string; arg?: unknown }>,
  }
  const isReject = (value: unknown): value is { __reject: unknown } =>
    Boolean(value && typeof value === 'object' && '__reject' in value)
  const resolveEntry = (entry: unknown) =>
    isReject(entry) ? Promise.reject(entry.__reject) : Promise.resolve(entry)
  const nextEntry = (kind: keyof typeof queues) => {
    if (queues[kind].length > 0) return queues[kind].shift()
    return kind === 'select' ? [] : undefined
  }

  function makeChain(kind: keyof typeof queues) {
    const chain: Record<string, any> = {
      _table: '',
      from(value: { __table?: string }) {
        chain._table = value?.__table ?? ''
        return chain
      },
      where(cond?: unknown) {
        if (kind === 'update' || kind === 'delete') {
          const record = records[kind === 'update' ? 'updates' : 'deletes'].at(-1)
          if (record) record.cond = cond
        }
        return chain
      },
      limit() {
        return chain
      },
      orderBy() {
        return chain
      },
      onConflictDoUpdate(arg: unknown) {
        records.conflicts.push({
          table: chain._table,
          kind: 'update',
          arg,
        })
        return chain
      },
      onConflictDoNothing() {
        records.conflicts.push({ table: chain._table, kind: 'nothing' })
        return chain
      },
      then(
        resolve: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        return resolveEntry(nextEntry(kind)).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(nextEntry(kind)).catch(onRejected)
      },
    }
    return chain
  }

  const schema = {
    keychain: table('keychain'),
    managedKeySeals: table('managedKeySeals'),
    convenienceSettings: table('convenienceSettings'),
    sealRoots: table('sealRoots'),
    userSealKeys: table('userSealKeys'),
    userConvenienceSessions: table('userConvenienceSessions'),
  }

  const mocks = {
    schema,
    queues,
    records,
    envKey: Buffer.alloc(32, 0x11),
    db: {
      select: vi.fn((_selection?: unknown) => makeChain('select')),
      insert: vi.fn((tableValue: { __table?: string }) => {
        const record: (typeof records.inserts)[number] = {
          table: tableValue?.__table ?? '',
          values: {},
        }
        const chain = makeChain('insert')
        chain._table = record.table
        chain.values = (values: Record<string, unknown>) => {
          record.values = values
          records.inserts.push(record)
          return chain
        }
        return chain
      }),
      update: vi.fn((tableValue: { __table?: string }) => {
        const record: (typeof records.updates)[number] = {
          table: tableValue?.__table ?? '',
        }
        records.updates.push(record)
        const chain = makeChain('update')
        chain._table = record.table
        chain.set = (values: Record<string, unknown>) => {
          record.values = values
          return chain
        }
        return chain
      }),
      delete: vi.fn((tableValue: { __table?: string }) => {
        const record: (typeof records.deletes)[number] = {
          table: tableValue?.__table ?? '',
        }
        records.deletes.push(record)
        const chain = makeChain('delete')
        chain._table = record.table
        return chain
      }),
      run: vi.fn(),
      all: vi.fn(),
      transaction: vi.fn(),
    },
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    inArray: vi.fn((left: unknown, values: unknown[]) => ({
      op: 'inArray',
      left,
      values,
    })),
    desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
    count: vi.fn(() => ({ op: 'count' })),
    sql: Object.assign(
      vi.fn((...args: unknown[]) => ({ op: 'sql', args })),
      { raw: vi.fn((ddl: string) => ({ op: 'sql.raw', ddl })) },
    ),
    argon2idAsync: vi.fn(),
    getEnvRootKeyBuffer: vi.fn(),
    fingerprintKey: vi.fn(),
    parseKeyMaterial: vi.fn(),
  }

  return mocks
})

vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  count: mocks.count,
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  sql: mocks.sql,
}))
vi.mock('@noble/hashes/argon2.js', () => ({
  argon2idAsync: (...args: unknown[]) => mocks.argon2idAsync(...args),
}))
vi.mock('./db/client', () => ({ db: mocks.db }))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./env-key', () => ({
  fingerprintKey: (...args: unknown[]) => mocks.fingerprintKey(...args),
  getEnvRootKeyBuffer: (...args: unknown[]) => mocks.getEnvRootKeyBuffer(...args),
  parseKeyMaterial: (...args: unknown[]) => mocks.parseKeyMaterial(...args),
}))

const FULL_DEFINITIONS: Record<string, string> = {
  convenience_settings: 'CREATE TABLE convenience_settings (user_id TEXT)',
  seal_roots:
    'CREATE TABLE seal_roots (id TEXT, origin TEXT, sealed_root TEXT)',
  user_seal_keys: 'CREATE TABLE user_seal_keys (user_id TEXT)',
  managed_key_seals:
    'CREATE TABLE managed_key_seals (user_id TEXT, encrypted_mek TEXT)',
  idx_seal_roots_version: 'CREATE UNIQUE INDEX idx_seal_roots_version ON seal_roots(version)',
  idx_seal_roots_status: 'CREATE INDEX idx_seal_roots_status ON seal_roots(status)',
  idx_seal_roots_active:
    'CREATE UNIQUE INDEX idx_seal_roots_active ON seal_roots(status) WHERE status = active',
}

function definitionRows(overrides: Record<string, string | null | undefined> = {}) {
  return Object.entries(FULL_DEFINITIONS)
    .filter(
      ([name]) =>
        !Object.prototype.hasOwnProperty.call(overrides, name) ||
        overrides[name] !== undefined,
    )
    .map(([name, sql]) => ({
      name,
      sql: Object.prototype.hasOwnProperty.call(overrides, name)
        ? (overrides[name] ?? null)
        : sql,
    }))
}

let consoleSpies: {
  log: ReturnType<typeof vi.spyOn>
  warn: ReturnType<typeof vi.spyOn>
  error: ReturnType<typeof vi.spyOn>
}

function resetMocks() {
  for (const queue of Object.values(mocks.queues)) queue.length = 0
  mocks.records.inserts.length = 0
  mocks.records.updates.length = 0
  mocks.records.deletes.length = 0
  mocks.records.conflicts.length = 0
  mocks.envKey = Buffer.alloc(32, 0x11)

  mocks.db.select.mockClear()
  mocks.db.insert.mockClear()
  mocks.db.update.mockClear()
  mocks.db.delete.mockClear()
  mocks.db.run.mockReset()
  mocks.db.run.mockResolvedValue(undefined)
  mocks.db.all.mockReset()
  mocks.db.all.mockResolvedValue(definitionRows())
  mocks.db.transaction.mockReset()
  mocks.db.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
    callback(mocks.db),
  )

  mocks.argon2idAsync.mockReset()
  mocks.argon2idAsync.mockImplementation(
    async (password: unknown, salt: Uint8Array) =>
      new Uint8Array(
        createHash('sha256')
          .update(String(password))
          .update(Buffer.from(salt))
          .digest(),
      ),
  )
  mocks.getEnvRootKeyBuffer.mockReset()
  mocks.getEnvRootKeyBuffer.mockImplementation(() => mocks.envKey)
  mocks.fingerprintKey.mockReset()
  mocks.fingerprintKey.mockImplementation((key: Buffer) =>
    key === mocks.envKey ? 'env-fp' : 'other-fp',
  )
  mocks.parseKeyMaterial.mockReset()
  mocks.parseKeyMaterial.mockImplementation((raw: string) =>
    Buffer.from(raw, 'base64'),
  )
}

beforeEach(() => {
  resetMocks()
  consoleSpies = {
    log: vi.spyOn(console, 'log').mockImplementation(() => {}),
    warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
    error: vi.spyOn(console, 'error').mockImplementation(() => {}),
  }
})

afterEach(() => {
  consoleSpies.log.mockRestore()
  consoleSpies.warn.mockRestore()
  consoleSpies.error.mockRestore()
})

async function loadSealKeys() {
  vi.resetModules()
  return import('./seal-keys')
}

function encryptEnvelope(
  plaintext: string,
  key: Buffer,
  aad?: string | null,
): string {
  if (!plaintext) return ''
  const iv = nodeRandomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'))
  let encrypted = cipher.update(plaintext, 'utf8', 'base64')
  encrypted += cipher.final('base64')
  const tag = cipher.getAuthTag()
  return `aes-gcm:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted}`
}

function decryptEnvelope(envelope: string, key: Buffer, aad?: string | null): string {
  const [, ivB64, tagB64, ciphertextB64] = envelope.split(':')
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivB64, 'base64'),
  )
  if (aad) decipher.setAAD(Buffer.from(aad, 'utf8'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  let decrypted = decipher.update(ciphertextB64, 'base64', 'utf8')
  decrypted += decipher.final('utf8')
  return decrypted
}

function wrapForPassword(
  mek: Buffer,
  password: string,
  salt: Buffer,
): { wrappedKey: string; salt: string; params: string } {
  const kek = createHash('sha256')
    .update(password)
    .update(salt)
    .digest()
  const iv = nodeRandomBytes(16)
  const cipher = createCipheriv('aes-256-gcm', kek, iv)
  const ciphertext = Buffer.concat([cipher.update(mek), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    wrappedKey: Buffer.concat([iv, ciphertext, tag]).toString('base64'),
    salt: salt.toString('base64'),
    params: 'params',
  }
}

function rootRow(opts: {
  key?: Buffer
  version?: number
  status?: string
  origin?: string
  envFingerprint?: string
  sealedRoot?: string
  noAad?: boolean
  rotatedAt?: string | null
} = {}) {
  const key = opts.key ?? Buffer.alloc(32, 0x22)
  const version = opts.version ?? 1
  const envKey = mocks.envKey
  const sealedRoot =
    opts.sealedRoot ??
    (opts.noAad
      ? encryptEnvelope(key.toString('base64'), envKey, null)
      : encryptEnvelope(
          key.toString('base64'),
          envKey,
          `kylrix:seal_root:v${version}`,
        ))
  return {
    id: `seal_root_v${version}`,
    version,
    sealedRoot,
    envFingerprint: opts.envFingerprint ?? 'env-fp',
    status: opts.status ?? 'active',
    origin: opts.origin ?? 'generated',
    createdAt: '2026-01-01T00:00:00.000Z',
    rotatedAt: opts.rotatedAt ?? null,
  }
}

function sekRow(
  userId: string,
  opts: {
    rootKey?: Buffer
    sekKey?: Buffer
    rootVersion?: number
    noAad?: boolean
  } = {},
) {
  const rootKey = opts.rootKey ?? Buffer.alloc(32, 0x22)
  const sekKey = opts.sekKey ?? Buffer.alloc(32, 0x33)
  const encryptedSealKey = opts.noAad
    ? encryptEnvelope(sekKey.toString('base64'), rootKey, null)
    : encryptEnvelope(
        sekKey.toString('base64'),
        rootKey,
        `kylrix:sek:${userId}`,
      )
  return {
    userId,
    encryptedSealKey,
    rootVersion: opts.rootVersion ?? 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function userSealEnvelope(
  plaintext: string,
  userId: string,
  sekKey = Buffer.alloc(32, 0x33),
) {
  return `sek1:${encryptEnvelope(plaintext, sekKey, `kylrix:sek:${userId}`)}`
}

function queueSelect(...entries: unknown[]) {
  mocks.queues.select.push(...entries)
}

function pushSelectResult(...results: unknown[][]) {
  for (const result of results) mocks.queues.select.push(result)
}

function queueSealUserCall(
  userId: string,
  opts: { rootKey?: Buffer; sekKey?: Buffer; rootVersion?: number } = {},
) {
  const root = rootRow({ key: opts.rootKey, version: opts.rootVersion ?? 1 })
  const sek = sekRow(userId, {
    rootKey: opts.rootKey,
    sekKey: opts.sekKey,
    rootVersion: opts.rootVersion ?? 1,
  })
  pushSelectResult([root], [sek])
  return { root, sek }
}

describe('ensureSealTables', () => {
  it('skips DDL when every table, index, and column is already present', async () => {
    const mod = await loadSealKeys()
    await mod.ensureSealTables()
    expect(mocks.db.all).toHaveBeenCalledTimes(1)
    expect(mocks.db.run).not.toHaveBeenCalled()
    await mod.ensureSealTables()
    expect(mocks.db.all).toHaveBeenCalledTimes(1)
  })

  it('treats present definitions with null sql as empty and rejects partial schemas', async () => {
    const scenarios: Array<Record<string, string | null>> = [
      { convenience_settings: undefined },
      { idx_seal_roots_active: undefined },
      { seal_roots: 'CREATE TABLE seal_roots (id TEXT, sealed_root TEXT)' },
      {
        managed_key_seals:
          'CREATE TABLE managed_key_seals (user_id TEXT)',
      },
    ]
    for (const scenario of scenarios) {
      resetMocks()
      mocks.db.all.mockResolvedValueOnce(
        definitionRows(scenario),
      )
      const mod = await loadSealKeys()
      await mod.ensureSealTables()
      expect(mocks.db.run).toHaveBeenCalledTimes(10)
    }

    resetMocks()
    mocks.db.all.mockResolvedValueOnce(
      definitionRows({ convenience_settings: null }),
    )
    const mod = await loadSealKeys()
    await mod.ensureSealTables()
    expect(mocks.db.run).not.toHaveBeenCalled()
  })

  it('runs DDL migrations and tolerates duplicate-column, missing-table, and unique-index errors', async () => {
    mocks.db.all.mockResolvedValueOnce([])
    mocks.db.run.mockImplementation(async (statement: { ddl: string }) => {
      const ddl = statement?.ddl ?? ''
      if (ddl.includes('ALTER TABLE seal_roots')) {
        throw { message: 'duplicate column name: origin', code: 'SQLITE_ERROR' }
      }
      if (ddl.includes('ALTER TABLE managed_key_seals')) {
        throw { cause: { message: 'already exists' } }
      }
      if (ddl.includes('UPDATE seal_roots')) {
        throw { code: 'no such table' }
      }
      if (ddl.includes('CREATE UNIQUE INDEX IF NOT EXISTS idx_seal_roots_active')) {
        throw { cause: { code: 'UNIQUE constraint failed' } }
      }
    })
    const mod = await loadSealKeys()
    await mod.ensureSealTables()
    expect(mocks.db.run).toHaveBeenCalledTimes(10)
  })

  it('throws non-tolerated DDL failures and retries after resetting the promise cache', async () => {
    mocks.db.all.mockResolvedValue([])
    mocks.db.run.mockRejectedValueOnce(new Error('first ddl failed'))
    const mod = await loadSealKeys()
    await expect(mod.ensureSealTables()).rejects.toThrow('first ddl failed')
    mocks.db.run.mockResolvedValue(undefined)
    await mod.ensureSealTables()
    expect(mocks.db.all).toHaveBeenCalledTimes(2)

    resetMocks()
    mocks.db.all.mockResolvedValueOnce([])
    mocks.db.run.mockImplementation(async (statement: { ddl: string }) => {
      if (statement.ddl.includes('ALTER TABLE seal_roots')) {
        throw { message: 'unexpected migration failure' }
      }
    })
    const mod2 = await loadSealKeys()
    await expect(mod2.ensureSealTables()).rejects.toEqual({
      message: 'unexpected migration failure',
    })
  })
})

describe('master password and envelope primitives', () => {
  it('validates master password inputs', async () => {
    const mod = await loadSealKeys()
    expect(() => mod.validateMasterPassword(123)).toThrow(
      'Master password must be at least 16 characters',
    )
    expect(() => mod.validateMasterPassword('short')).toThrow(
      'Master password must be at least 16 characters',
    )
    expect(() => mod.validateMasterPassword('x'.repeat(513))).toThrow(
      'Master password is too long',
    )
    expect(mod.validateMasterPassword('x'.repeat(16))).toBe('x'.repeat(16))
    expect(mod.validateMasterPassword('y'.repeat(512))).toBe('y'.repeat(512))
  })

  it('wraps and unwraps MEKs with master passwords and rejects malformed material', async () => {
    const mod = await loadSealKeys()
    const mek = Buffer.alloc(32, 0x44)
    await expect(
      mod.wrapMekWithMasterPassword('short', mek),
    ).rejects.toThrow('Master password must be at least 16 characters')
    await expect(
      mod.wrapMekWithMasterPassword('a-valid-master-password', Buffer.alloc(31)),
    ).rejects.toThrow('Invalid MEK length')

    const wrapped = await mod.wrapMekWithMasterPassword(
      'a-valid-master-password',
      mek,
    )
    expect(wrapped.params).toContain('Argon2id')
    expect(wrapped.salt.length).toBeGreaterThan(16)
    expect(wrapped.wrappedKey.length).toBeGreaterThan(40)

    const unwrapped = await mod.unwrapMekWithMasterPassword(
      'a-valid-master-password',
      wrapped.wrappedKey,
      wrapped.salt,
    )
    expect(unwrapped?.equals(mek)).toBe(true)
    expect(
      await mod.unwrapMekWithMasterPassword(
        'wrong-master-password',
        wrapped.wrappedKey,
        wrapped.salt,
      ),
    ).toBeNull()
    expect(
      await mod.unwrapMekWithMasterPassword(
        'a-valid-master-password',
        wrapped.wrappedKey,
        'short',
      ),
    ).toBeNull()
    expect(
      await mod.unwrapMekWithMasterPassword(
        'a-valid-master-password',
        wrapped.wrappedKey,
        '',
      ),
    ).toBeNull()
    expect(
      await mod.unwrapMekWithMasterPassword(
        'a-valid-master-password',
        'malformed',
        wrapped.salt,
      ),
    ).toBeNull()

    const salt = nodeRandomBytes(32)
    const wrong = wrapForPassword(
      Buffer.alloc(16, 1),
      'a-valid-master-password',
      salt,
    )
    expect(
      await mod.unwrapMekWithMasterPassword(
        'a-valid-master-password',
        wrong.wrappedKey,
        salt.toString('base64'),
      ),
    ).toBeNull()
  })

  it('upserts personal password keychains by updating or inserting rows', async () => {
    const mod = await loadSealKeys()
    const mek = Buffer.alloc(32, 5)
    pushSelectResult([{ id: 'existing-keychain' }])
    const updated = await mod.upsertPersonalPasswordKeychain(
      'u1',
      'a-valid-master-password',
      mek,
    )
    expect(updated).toEqual({ keychainId: 'existing-keychain' })
    expect(mocks.records.updates[0]).toMatchObject({
      table: 'keychain',
      values: expect.objectContaining({
        account: 'masterpass',
        metadata: expect.stringContaining('Argon2id'),
      }),
    })

    pushSelectResult([])
    const inserted = await mod.upsertPersonalPasswordKeychain(
      'u2',
      'a-valid-master-password',
      mek,
    )
    expect(inserted).toEqual({ keychainId: 'keychain_u2_password' })
    expect(mocks.records.inserts[0]).toMatchObject({
      table: 'keychain',
      values: expect.objectContaining({
        id: 'keychain_u2_password',
        userId: 'u2',
        type: 'password',
      }),
    })
  })

  it('unwraps personal password keychains across rows and skips unusable ones', async () => {
    const mod = await loadSealKeys()
    const mek = Buffer.alloc(32, 9)
    const salt = nodeRandomBytes(32)
    const wrapped = wrapForPassword(mek, 'a-valid-master-password', salt)
    pushSelectResult([
      { encryptedPayload: wrapped.wrappedKey, nonce: null },
      {
        encryptedPayload: 'bad',
        nonce: nodeRandomBytes(32).toString('base64'),
      },
      { encryptedPayload: wrapped.wrappedKey, nonce: wrapped.salt },
    ])
    const result = await mod.unwrapPersonalPasswordKeychain(
      'u1',
      'a-valid-master-password',
    )
    expect(result?.equals(mek)).toBe(true)

    pushSelectResult([
      { encryptedPayload: wrapped.wrappedKey, nonce: wrapped.salt },
    ])
    expect(
      await mod.unwrapPersonalPasswordKeychain('u1', 'wrong-master-password'),
    ).toBeNull()
  })

  it('generates managed passwords and checks keychain/convenience state', async () => {
    const mod = await loadSealKeys()
    expect(mod.generateManagedPassword(0)).toBe('')
    const generated = mod.generateManagedPassword(64)
    expect(generated).toHaveLength(64)
    expect(generated).toMatch(
      /^[a-zA-Z0-9!@#$%^&*()\-_=+\[\]{};:,.<>?]+$/,
    )

    // no personal keychain: convenience is enabled, management requires a seal row
    pushSelectResult([])
    expect(await mod.isConvenienceEnabled('u1')).toBe(true)
    pushSelectResult([], [])
    expect(await mod.isManagedKeyEnabled('u1')).toBe(false)
    pushSelectResult([], [{ userId: 'u1' }])
    expect(await mod.isManagedKeyEnabled('u1')).toBe(true)

    // personal keychain present without settings row still defaults to enabled
    pushSelectResult([{ id: 'k1' }], [])
    expect(await mod.isConvenienceEnabled('u2')).toBe(true)

    // personal keychain with explicit enabled/disabled rows
    pushSelectResult([{ id: 'k1' }], [{ enabled: 0 }])
    expect(await mod.isConvenienceEnabled('u3')).toBe(false)
    pushSelectResult([{ id: 'k1' }], [{ enabled: 1 }])
    expect(await mod.isConvenienceEnabled('u4')).toBe(true)
    pushSelectResult([{ id: 'k1' }], [{ enabled: 0 }])
    expect(await mod.isManagedKeyEnabled('u5')).toBe(false)
    pushSelectResult([{ id: 'k1' }], [{ enabled: 1 }])
    expect(await mod.isManagedKeyEnabled('u6')).toBe(false)
    pushSelectResult([{ id: 'k1' }], [{ enabled: 1 }], [{ userId: 'u6' }])
    expect(await mod.isManagedKeyEnabled('u6')).toBe(true)
  })

  it('updates convenience settings with conflict handling', async () => {
    const mod = await loadSealKeys()
    await mod.setConvenienceEnabled('u1', false)
    expect(mocks.records.inserts[0]).toMatchObject({
      table: 'convenienceSettings',
      values: expect.objectContaining({
        userId: 'u1',
        enabled: false,
      }),
    })
    expect(mocks.records.conflicts[0]).toMatchObject({
      table: 'convenienceSettings',
      kind: 'update',
    })
  })
})


describe('seal roots and user seal keys', () => {
  it('resolves roots by envelope fingerprint or by trying readable active roots', async () => {
    const mod = await loadSealKeys()
    const rootKey = Buffer.alloc(32, 0x51)
    const fallbackRow = rootRow({
      key: rootKey,
      version: 2,
      origin: '',
      noAad: true,
    })
    pushSelectResult([fallbackRow])
    const fallback = await mod.getActiveRoot()
    expect(fallback.key.equals(rootKey)).toBe(true)
    expect(fallback.version).toBe(2)
    expect(fallback.origin).toBe('generated')

    const importedRow = rootRow({
      key: rootKey,
      version: 3,
      origin: 'imported',
    })
    pushSelectResult([importedRow])
    const imported = await mod.getActiveRoot()
    expect(imported.origin).toBe('imported')

    const r1 = rootRow({ version: 1, envFingerprint: 'other-fp', sealedRoot: 'bad' })
    const r2 = rootRow({ version: 2, status: 'retired' })
    const r3 = rootRow({ version: 3, status: 'retired' })
    const r4 = rootRow({
      version: 4,
      envFingerprint: 'other-fp',
      sealedRoot: 'garbage',
    })
    const key5 = Buffer.alloc(32, 0x55)
    const r5 = rootRow({
      version: 5,
      key: key5,
      origin: 'imported',
      envFingerprint: 'other-fp',
    })
    pushSelectResult([r1, r2, r3, r4, r5])
    const looped = await mod.getActiveRoot()
    expect(looped.key.equals(key5)).toBe(true)
    expect(looped.version).toBe(5)
    expect(looped.origin).toBe('imported')

    pushSelectResult([
      rootRow({
        version: 6,
        key: key5,
        origin: '',
        envFingerprint: 'other-fp',
      }),
    ])
    const loopedFallback = await mod.getActiveRoot()
    expect(loopedFallback.version).toBe(6)
    expect(loopedFallback.origin).toBe('generated')
  })

  it('errors when an unreadable root exists and creates roots when none exist', async () => {
    const mod = await loadSealKeys()
    pushSelectResult([], [{ id: 'seal_root_v1' }])
    await expect(mod.getActiveRoot()).rejects.toThrow(
      /Seal root exists but cannot be opened/,
    )

    pushSelectResult([], [])
    await expect(mod.getActiveRoot()).rejects.toThrow(
      /Seal root exists but cannot be opened/,
    )
    expect(mocks.records.inserts[0]).toMatchObject({
      table: 'sealRoots',
      values: expect.objectContaining({
        id: 'seal_root_v1',
        version: 1,
        envFingerprint: 'env-fp',
        status: 'active',
        origin: 'generated',
      }),
    })
    expect(mocks.records.conflicts.at(-1)).toMatchObject({
      table: 'sealRoots',
      kind: 'nothing',
    })
    const inserted = mocks.records.inserts[0].values
    const rootB64 = decryptEnvelope(
      String(inserted.sealedRoot),
      mocks.envKey,
      'kylrix:seal_root:v1',
    )
    expect(Buffer.from(rootB64, 'base64')).toHaveLength(32)

    const afterKey = Buffer.alloc(32, 0x61)
    pushSelectResult([], [], [rootRow({ key: afterKey, version: 4 })])
    const created = await mod.getActiveRoot()
    expect(created.key.equals(afterKey)).toBe(true)
    expect(created.version).toBe(4)
  })

  it('returns existing user seal keys, falls back without AAD, and creates rows', async () => {
    const mod = await loadSealKeys()
    const userId = 'u1'
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    pushSelectResult([rootRow({ key: rootKey })], [sekRow(userId, { rootKey, sekKey })])
    const existing = await mod.getOrCreateUserSealKey(userId)
    expect(existing.key.equals(sekKey)).toBe(true)
    expect(existing.rootVersion).toBe(1)

    const fallbackKey = Buffer.alloc(32, 0x71)
    pushSelectResult(
      [rootRow({ key: rootKey })],
      [sekRow(userId, { rootKey, sekKey: fallbackKey, noAad: true, rootVersion: 2 })],
    )
    const fallback = await mod.getOrCreateUserSealKey(userId)
    expect(fallback.key.equals(fallbackKey)).toBe(true)
    expect(fallback.rootVersion).toBe(2)

    const afterKey = Buffer.alloc(32, 0x72)
    pushSelectResult(
      [rootRow({ key: rootKey })],
      [],
      [sekRow(userId, { rootKey, sekKey: afterKey })],
    )
    const created = await mod.getOrCreateUserSealKey(userId)
    expect(created.key.equals(afterKey)).toBe(true)
    const userKeyInsert = mocks.records.inserts.find(
      (row) => row.table === 'userSealKeys',
    )
    expect(userKeyInsert?.values).toMatchObject({
      userId,
      rootVersion: 1,
      encryptedSealKey: expect.stringMatching(/^aes-gcm:/),
    })
    expect(mocks.records.conflicts.at(-1)).toMatchObject({
      table: 'userSealKeys',
      kind: 'nothing',
    })

    pushSelectResult([rootRow({ key: rootKey })], [], [])
    await expect(mod.getOrCreateUserSealKey(userId)).rejects.toThrow(
      'Failed to create user seal key',
    )
  })

  it('seals and opens user envelopes with and without AAD', async () => {
    const mod = await loadSealKeys()
    const userId = 'u1'
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    queueSealUserCall(userId, { rootKey, sekKey })
    const sealed = await mod.sealForUser(userId, 'my-secret')
    expect(sealed.rootVersion).toBe(1)
    expect(sealed.envelope).toMatch(/^sek1:aes-gcm:/)
    expect(
      decryptEnvelope(sealed.envelope.slice(5), sekKey, `kylrix:sek:${userId}`),
    ).toBe('my-secret')

    queueSealUserCall(userId, { rootKey, sekKey })
    expect(await mod.openForUser(userId, sealed.envelope)).toBe('my-secret')

    const rawNoAad = encryptEnvelope('legacy-secret', sekKey, null)
    queueSealUserCall(userId, { rootKey, sekKey })
    expect(await mod.openForUser(userId, rawNoAad)).toBe('legacy-secret')

    queueSealUserCall(userId, { rootKey, sekKey })
    const emptySealed = await mod.sealForUser(userId, '')
    expect(emptySealed.envelope).toBe('sek1:')
    queueSealUserCall(userId, { rootKey, sekKey })
    expect(await mod.openForUser(userId, emptySealed.envelope)).toBe('')
  })

  it('mints managed keys with wrapped MEKs and seals, and rejects invalid MEK lengths', async () => {
    const mod = await loadSealKeys()
    await expect(mod.mintManagedKey('u1', null)).rejects.toThrow(
      'Invalid MEK length for managed key',
    )
    await expect(
      mod.mintManagedKey('u1', Buffer.alloc(31)),
    ).rejects.toThrow('Invalid MEK length for managed key')

    const userId = 'u1'
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    const mek = Buffer.alloc(32, 0x44)
    queueSealUserCall(userId, { rootKey, sekKey })
    queueSealUserCall(userId, { rootKey, sekKey })
    mocks.queues.delete.push({ __reject: new Error('session delete failed') })
    const result = await mod.mintManagedKey(userId, mek)
    expect(result).toEqual({ keychainId: 'keychain_u1_managed' })
    const keychainInsert = mocks.records.inserts.find(
      (row) => row.table === 'keychain',
    )
    const sealInsert = mocks.records.inserts.find(
      (row) => row.table === 'managedKeySeals',
    )
    expect(keychainInsert?.values).toMatchObject({
      id: 'keychain_u1_managed',
      userId,
      account: 'masterpass',
      type: 'managed',
      encryptedPayload: expect.any(String),
      nonce: expect.any(String),
      metadata: expect.stringContaining('Argon2id'),
    })
    expect(sealInsert?.values).toMatchObject({
      userId,
      keychainId: 'keychain_u1_managed',
      encryptedPassword: expect.stringMatching(/^sek1:aes-gcm:/),
      encryptedMek: expect.stringMatching(/^sek1:aes-gcm:/),
      rootVersion: 1,
    })
    expect(mocks.records.conflicts.map((row) => row.table)).toEqual(
      expect.arrayContaining(['keychain', 'managedKeySeals']),
    )
    expect(mocks.records.deletes.at(-1)).toMatchObject({
      table: 'userConvenienceSessions',
    })
  })
})

function managedSealFixture(opts: {
  userId?: string
  mek?: Buffer
  password?: string
  keychainId?: string
  secretKey?: Buffer
  rootKey?: Buffer
  encryptedMek?: string | null
  encryptedPassword?: string
  includeMek?: boolean
} = {}) {
  const userId = opts.userId ?? 'u1'
  const mek = opts.mek ?? Buffer.alloc(32, 0x66)
  const password = opts.password ?? 'managed-password'
  const keychainId = opts.keychainId ?? `keychain_${userId}_managed`
  const sekKey = opts.secretKey ?? Buffer.alloc(32, 0x33)
  const rootKey = opts.rootKey ?? Buffer.alloc(32, 0x22)
  const encryptedMek =
    opts.encryptedMek !== undefined
      ? opts.encryptedMek
      : opts.includeMek === false
        ? null
        : userSealEnvelope(mek.toString('base64'), userId, sekKey)
  const seal = {
    userId,
    keychainId,
    encryptedPassword:
      opts.encryptedPassword ??
      userSealEnvelope(password, userId, sekKey),
    encryptedMek,
    rootVersion: 1,
  }
  const salt = nodeRandomBytes(32)
  const wrapped = wrapForPassword(mek, password, salt)
  const keychainRow = {
    id: keychainId,
    encryptedPayload: wrapped.wrappedKey,
    nonce: wrapped.salt,
  }
  return { userId, mek, password, keychainId, sekKey, rootKey, seal, keychainRow }
}

describe('resolveManagedMek', () => {
  it('caches fast-path MEKs, refreshes expired entries, and handles keychain changes', async () => {
    const mod = await loadSealKeys()
    const fixture = managedSealFixture()
    const root = rootRow({ key: fixture.rootKey })
    const sek = sekRow(fixture.userId, {
      rootKey: fixture.rootKey,
      sekKey: fixture.sekKey,
    })

    pushSelectResult([], [fixture.seal], [fixture.keychainRow], [root], [sek])
    mocks.queues.update.push({ __reject: new Error('lastUsed update failed') })
    const first = await mod.resolveManagedMek(fixture.userId)
    expect(first?.source).toBe('managed')
    expect(first?.mek.equals(fixture.mek)).toBe(true)
    expect(mocks.records.updates[0]).toMatchObject({
      table: 'managedKeySeals',
      values: { lastUsedAt: expect.any(String) },
    })

    pushSelectResult([], [fixture.seal], [fixture.keychainRow])
    const cached = await mod.resolveManagedMek(fixture.userId)
    expect(cached?.mek.equals(fixture.mek)).toBe(true)
    expect(mocks.db.select).toHaveBeenCalledTimes(8)

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60_000)
    try {
      pushSelectResult(
        [],
        [fixture.seal],
        [fixture.keychainRow],
        [root],
        [sek],
      )
      const refreshed = await mod.resolveManagedMek(fixture.userId)
      expect(refreshed?.mek.equals(fixture.mek)).toBe(true)
    } finally {
      nowSpy.mockRestore()
    }

    const otherSeal = { ...fixture.seal, keychainId: 'keychain_other' }
    const otherKeychain = { ...fixture.keychainRow, id: 'keychain_other' }
    pushSelectResult([], [otherSeal], [otherKeychain], [root], [sek])
    const changed = await mod.resolveManagedMek(fixture.userId)
    expect(changed?.mek.equals(fixture.mek)).toBe(true)

    pushSelectResult([{ id: 'personal' }], [])
    await mod.disableManagedKeys(fixture.userId)
  })

  it('returns null for disabled convenience, missing keychain data, and bad payload lengths', async () => {
    const mod = await loadSealKeys()
    const fixture = managedSealFixture({ userId: 'udis' })
    pushSelectResult([{ id: 'personal' }], [{ enabled: 0 }])
    expect(await mod.resolveManagedMek('udis')).toBeNull()

    pushSelectResult([], [fixture.seal], [])
    expect(await mod.resolveManagedMek(fixture.userId)).toBeNull()

    pushSelectResult(
      [],
      [fixture.seal],
      [{ ...fixture.keychainRow, encryptedPayload: '' }],
    )
    expect(await mod.resolveManagedMek(fixture.userId)).toBeNull()

    pushSelectResult(
      [],
      [fixture.seal],
      [{ ...fixture.keychainRow, nonce: '' }],
    )
    expect(await mod.resolveManagedMek(fixture.userId)).toBeNull()
  })

  it('falls back to Argon2 derivation when fast MEK is malformed or missing', async () => {
    const mod = await loadSealKeys()
    const userId = 'u1'
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    const root = rootRow({ key: rootKey })
    const sek = sekRow(userId, { rootKey, sekKey })

    const wrongLengthFixture = managedSealFixture({
      userId,
      secretKey: sekKey,
      rootKey,
      encryptedMek: userSealEnvelope(
        Buffer.alloc(8, 1).toString('base64'),
        userId,
        sekKey,
      ),
    })
    pushSelectResult(
      [],
      [wrongLengthFixture.seal],
      [wrongLengthFixture.keychainRow],
      [root],
      [sek],
      [root],
      [sek],
    )
    mocks.queues.update.push({ __reject: new Error('update failed') })
    const wrongFast = await mod.resolveManagedMek(userId)
    expect(wrongFast?.mek.equals(wrongLengthFixture.mek)).toBe(true)
    expect(mocks.records.updates.at(-1)).toMatchObject({
      table: 'managedKeySeals',
      values: { lastUsedAt: expect.any(String) },
    })

    const malformedFastFixture = managedSealFixture({
      userId,
      secretKey: sekKey,
      rootKey,
      encryptedMek: 'not-an-envelope',
    })
    pushSelectResult(
      [],
      [malformedFastFixture.seal],
      [malformedFastFixture.keychainRow],
      [root],
      [sek],
      [root],
      [sek],
    )
    const malformedFast = await mod.resolveManagedMek(userId)
    expect(malformedFast?.mek.equals(malformedFastFixture.mek)).toBe(true)
  })

  it('backfills missing encrypted MEK on Argon success and tolerates backfill errors', async () => {
    const mod = await loadSealKeys()
    const userId = 'u1'
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    const root = rootRow({ key: rootKey })
    const sek = sekRow(userId, { rootKey, sekKey })
    const fixture = managedSealFixture({
      userId,
      secretKey: sekKey,
      rootKey,
      includeMek: false,
    })
    pushSelectResult(
      [],
      [fixture.seal],
      [fixture.keychainRow],
      [root],
      [sek],
      [root],
      [sek],
    )
    const backfilled = await mod.resolveManagedMek(userId)
    expect(backfilled?.mek.equals(fixture.mek)).toBe(true)
    expect(mocks.records.updates.at(-1)?.values).toMatchObject({
      lastUsedAt: expect.any(String),
      encryptedMek: expect.stringMatching(/^sek1:aes-gcm:/),
    })

    const failedUser = 'u2'
    const failedBackfill = managedSealFixture({
      userId: failedUser,
      secretKey: sekKey,
      rootKey,
      includeMek: false,
    })
    pushSelectResult(
      [],
      [failedBackfill.seal],
      [failedBackfill.keychainRow],
      [root],
      [sekRow(failedUser, { rootKey, sekKey })],
      { __reject: new Error('backfill failed') },
    )
    const stillResolved = await mod.resolveManagedMek(failedUser)
    expect(stillResolved?.mek.equals(failedBackfill.mek)).toBe(true)
    expect(mocks.records.updates.at(-1)?.values).toEqual({
      lastUsedAt: expect.any(String),
    })
  })

  it('returns null when Argon unwrap yields wrong lengths or fails', async () => {
    const mod = await loadSealKeys()
    const userId = 'u1'
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    const root = rootRow({ key: rootKey })
    const sek = sekRow(userId, { rootKey, sekKey })
    const wrongMekFixture = managedSealFixture({
      userId,
      secretKey: sekKey,
      rootKey,
      mek: Buffer.alloc(16, 3),
      includeMek: false,
    })
    pushSelectResult(
      [],
      [wrongMekFixture.seal],
      [wrongMekFixture.keychainRow],
      [root],
      [sek],
    )
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    const badPasswordFixture = managedSealFixture({
      userId,
      secretKey: sekKey,
      rootKey,
      includeMek: false,
      encryptedPassword: 'not-a-sealed-password',
    })
    pushSelectResult(
      [],
      [badPasswordFixture.seal],
      [badPasswordFixture.keychainRow],
      [root],
      [sek],
    )
    expect(await mod.resolveManagedMek(userId)).toBeNull()
  })

  it('resolves legacy convenience sessions for valid, expired, wrong, and bad MEKs', async () => {
    const mod = await loadSealKeys()
    const userId = 'u1'
    const mek = Buffer.alloc(32, 0x77)
    const goodPublicKey = encryptEnvelope(mek.toString('base64'), mocks.envKey, null)

    pushSelectResult([], [], [])
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    pushSelectResult([], [], [{ id: 'l1', publicKey: '' }])
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    pushSelectResult(
      [],
      [],
      [
        {
          id: 'l1',
          publicKey: goodPublicKey,
          expiresAt: new Date(Date.now() - 5_000).toISOString(),
        },
      ],
    )
    mocks.queues.delete.push({ __reject: new Error('expired delete failed') })
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    const shortMek = Buffer.alloc(8, 1)
    pushSelectResult(
      [],
      [],
      [
        {
          id: 'l2',
          publicKey: encryptEnvelope(
            shortMek.toString('base64'),
            mocks.envKey,
            null,
          ),
          expiresAt: null,
        },
      ],
    )
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    pushSelectResult(
      [],
      [],
      [{ id: 'l3', publicKey: 'malformed', expiresAt: null }],
    )
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    pushSelectResult(
      [],
      [],
      [{ id: 'l3b', publicKey: 'aes-gcm:only:three', expiresAt: null }],
    )
    expect(await mod.resolveManagedMek(userId)).toBeNull()

    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    pushSelectResult(
      [],
      [],
      [
        {
          id: 'l4',
          publicKey: goodPublicKey,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        },
      ],
      [rootRow({ key: rootKey })],
      [sekRow(userId, { rootKey, sekKey })],
      [rootRow({ key: rootKey })],
      [sekRow(userId, { rootKey, sekKey })],
    )
    const legacy = await mod.resolveManagedMek(userId)
    expect(legacy?.source).toBe('legacy')
    expect(legacy?.mek.equals(mek)).toBe(true)
  })

  it('replaces an existing cached MEK when concurrent resolutions race', async () => {
    const mod = await loadSealKeys()
    const fixture = managedSealFixture()
    const root = rootRow({ key: fixture.rootKey })
    const sek = sekRow(fixture.userId, {
      rootKey: fixture.rootKey,
      sekKey: fixture.sekKey,
    })
    let releaseRoot: ((value: unknown) => void) | undefined
    const pendingRoot = new Promise((resolve) => {
      releaseRoot = resolve
    })
    pushSelectResult(
      [],
      [fixture.seal],
      [fixture.keychainRow],
      pendingRoot,
    )
    const racing = mod.resolveManagedMek(fixture.userId)
    await new Promise((resolve) => setTimeout(resolve, 0))
    pushSelectResult(
      [],
      [fixture.seal],
      [fixture.keychainRow],
      [root],
      [sek],
      [sek],
    )
    const first = await mod.resolveManagedMek(fixture.userId)
    expect(first?.mek.equals(fixture.mek)).toBe(true)
    releaseRoot?.([root])
    const second = await racing
    expect(second?.mek.equals(fixture.mek)).toBe(true)
  })
})

describe('provisionManagedVaultForUser', () => {
  it('deduplicates concurrent provisioning and returns created MEKs', async () => {
    const mod = await loadSealKeys()
    let releaseAll: ((rows: unknown) => void) | undefined
    mocks.db.all.mockReturnValueOnce(
      new Promise((resolve) => {
        releaseAll = resolve
      }),
    )
    const first = mod.provisionManagedVaultForUser('u1')
    const second = mod.provisionManagedVaultForUser('u1')
    releaseAll?.(definitionRows())
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    pushSelectResult(
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [rootRow({ key: rootKey })],
      [sekRow('u1', { rootKey, sekKey })],
      [rootRow({ key: rootKey })],
      [sekRow('u1', { rootKey, sekKey })],
      [],
      [],
      [],
    )
    const [a, b] = await Promise.all([first, second])
    expect(a).toEqual({
      mek: expect.any(Buffer),
      source: 'created',
      created: true,
    })
    expect(b).toEqual(a)
    expect(a?.mek).toHaveLength(32)
  })

  it('returns resolved managed MEKs and null for disabled convenience or personal keychains', async () => {
    const mod = await loadSealKeys()
    const fixture = managedSealFixture({ userId: 'um' })
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    pushSelectResult(
      [],
      [],
      [fixture.seal],
      [fixture.keychainRow],
      [rootRow({ key: rootKey })],
      [sekRow('um', { rootKey, sekKey })],
    )
    const resolved = await mod.provisionManagedVaultForUser('um')
    expect(resolved).toEqual({
      mek: expect.any(Buffer),
      source: 'managed',
      created: false,
    })
    expect(resolved?.mek.equals(fixture.mek)).toBe(true)

    pushSelectResult([{ id: 'personal' }], [{ enabled: 0 }])
    expect(await mod.provisionManagedVaultForUser('udis')).toBeNull()

    pushSelectResult([], [], [], [], [{ id: 'personal' }])
    expect(await mod.provisionManagedVaultForUser('upersonal')).toBeNull()
  })

  it('returns null for broken existing seals unless replaceBroken is requested', async () => {
    const mod = await loadSealKeys()
    pushSelectResult(
      [],
      [],
      [],
      [],
      [],
      [{ userId: 'u1' }],
      [],
    )
    expect(await mod.provisionManagedVaultForUser('u1')).toBeNull()

    pushSelectResult(
      [],
      [],
      [],
      [],
      [],
      [],
      [{ id: 'legacy' }],
    )
    expect(await mod.provisionManagedVaultForUser('u1', { replaceBroken: false })).toBeNull()
  })

  it('replaces broken seals when requested, returning canonical or freshly created MEKs', async () => {
    const mod = await loadSealKeys()
    const rootKey = Buffer.alloc(32, 0x22)
    const sekKey = Buffer.alloc(32, 0x33)
    const canonicalMek = Buffer.alloc(32, 0x88)
    const canonicalFixture = managedSealFixture({
      userId: 'u1',
      secretKey: sekKey,
      rootKey,
      mek: canonicalMek,
      keychainId: 'keychain_u1_managed',
      encryptedMek: userSealEnvelope(
        canonicalMek.toString('base64'),
        'u1',
        sekKey,
      ),
    })
    pushSelectResult(
      [],
      [],
      [],
      [],
      [],
      [{ userId: 'u1' }],
      [],
      [rootRow({ key: rootKey })],
      [sekRow('u1', { rootKey, sekKey })],
      [rootRow({ key: rootKey })],
      [sekRow('u1', { rootKey, sekKey })],
      [],
      [canonicalFixture.seal],
      [canonicalFixture.keychainRow],
      [rootRow({ key: rootKey })],
      [sekRow('u1', { rootKey, sekKey })],
    )
    const replaced = await mod.provisionManagedVaultForUser('u1', {
      replaceBroken: true,
    })
    expect(replaced).toEqual({
      mek: expect.any(Buffer),
      source: 'managed',
      created: true,
    })
    expect(replaced?.mek.equals(canonicalFixture.mek)).toBe(true)
    expect(
      mocks.records.deletes.filter((row) => row.table === 'managedKeySeals').length,
    ).toBe(1)

    pushSelectResult(
      [],
      [],
      [],
      [],
      [],
      [],
      [{ id: 'legacy' }],
      [rootRow({ key: rootKey })],
      [sekRow('u2', { rootKey, sekKey })],
      [rootRow({ key: rootKey })],
      [sekRow('u2', { rootKey, sekKey })],
      [],
      [],
      [],
    )
    const created = await mod.provisionManagedVaultForUser('u2', {
      replaceBroken: true,
    })
    expect(created).toEqual({
      mek: expect.any(Buffer),
      source: 'created',
      created: true,
    })
  })

  it('resets in-flight tracking after table initialization failures', async () => {
    const mod = await loadSealKeys()
    mocks.db.all.mockRejectedValueOnce(new Error('tables unavailable'))
    await expect(mod.provisionManagedVaultForUser('u1')).rejects.toThrow(
      'tables unavailable',
    )
    pushSelectResult([{ id: 'personal' }], [{ enabled: 0 }])
    expect(await mod.provisionManagedVaultForUser('u1')).toBeNull()
  })
})

describe('disableManagedKeys and status reporting', () => {
  it('requires a personal keychain before disabling managed keys', async () => {
    const mod = await loadSealKeys()
    pushSelectResult([])
    await expect(mod.disableManagedKeys('u1')).rejects.toThrow(
      'Set up your own master password or passkey before turning off managed unlock.',
    )
  })

  it('disables managed keys, removes keychains, and honors concurrent cache entries', async () => {
    const mod = await loadSealKeys()
    const fixture = managedSealFixture({ userId: 'u1' })
    const root = rootRow({ key: fixture.rootKey })
    const sek = sekRow('u1', {
      rootKey: fixture.rootKey,
      sekKey: fixture.sekKey,
    })
    pushSelectResult([], [fixture.seal], [fixture.keychainRow], [root], [sek])
    await mod.resolveManagedMek('u1')

    pushSelectResult(
      [{ id: 'personal' }],
      [{ keychainId: '' }, { keychainId: 'keychain_u1_managed' }, { keychainId: 'other' }],
    )
    await mod.disableManagedKeys('u1')
    expect(mocks.records.inserts.at(-1)).toMatchObject({
      table: 'convenienceSettings',
      values: expect.objectContaining({ userId: 'u1', enabled: false }),
    })
    expect(mocks.records.deletes.map((row) => row.table)).toEqual(
      expect.arrayContaining([
        'managedKeySeals',
        'userConvenienceSessions',
        'keychain',
      ]),
    )
    const keychainDelete = mocks.records.deletes.find(
      (row) => row.table === 'keychain',
    )
    expect(keychainDelete?.cond).toMatchObject({
      op: 'inArray',
      values: expect.arrayContaining(['keychain_u1_managed', 'other']),
    })
  })

  it('reports seal root status for active, fallback, empty, and missing-env states', async () => {
    const mod = await loadSealKeys()
    pushSelectResult(
      [
        rootRow({
          version: 3,
          origin: 'imported',
          rotatedAt: '2026-02-02T00:00:00.000Z',
        }),
      ],
      [{ value: 3 }],
      [{ value: 2 }],
      [{ value: 1 }],
    )
    expect(await mod.getSealRootStatus()).toEqual({
      version: 3,
      status: 'active',
      envFingerprint: 'env-fp',
      activeFingerprint: 'env-fp',
      envMatchesActive: true,
      origin: 'imported',
      rotatedAt: '2026-02-02T00:00:00.000Z',
      supersededRoots: 1,
      managedUsers: 3,
      sealKeyUsers: 2,
    })

    pushSelectResult(
      [
        {
          version: 4,
          status: 'superseded',
          envFingerprint: 'other-fp',
          origin: undefined,
          rotatedAt: undefined,
        },
      ],
      [],
      [],
      [],
    )
    expect(await mod.getSealRootStatus()).toMatchObject({
      version: 4,
      status: 'superseded',
      envFingerprint: 'env-fp',
      activeFingerprint: 'other-fp',
      envMatchesActive: false,
      origin: null,
      rotatedAt: null,
      supersededRoots: 0,
      managedUsers: 0,
      sealKeyUsers: 0,
    })

    pushSelectResult([], [{ value: 0 }], [{ value: 2 }], [{ value: 0 }])
    expect(await mod.getSealRootStatus()).toEqual({
      version: null,
      status: null,
      envFingerprint: 'env-fp',
      activeFingerprint: null,
      envMatchesActive: false,
      origin: null,
      rotatedAt: null,
      supersededRoots: 0,
      managedUsers: 0,
      sealKeyUsers: 2,
    })

    mocks.getEnvRootKeyBuffer.mockImplementationOnce(() => {
      throw new Error('env root missing')
    })
    pushSelectResult([rootRow()], [], [], [])
    const noEnv = await mod.getSealRootStatus()
    expect(noEnv.envFingerprint).toBeNull()
    expect(noEnv.envMatchesActive).toBe(false)
  })
})
