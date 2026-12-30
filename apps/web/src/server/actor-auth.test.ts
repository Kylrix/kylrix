import { createHash } from 'node:crypto'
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
  }
  const isReject = (value: unknown): value is { __reject: unknown } =>
    Boolean(value && typeof value === 'object' && '__reject' in value)
  const resolveEntry = (entry: unknown) =>
    isReject(entry) ? Promise.reject(entry.__reject) : Promise.resolve(entry)
  const nextEntry = (kind: keyof typeof queues) => {
    if (queues[kind].length > 0) return queues[kind].shift()
    return kind === 'select' ? [] : undefined
  }

  function baseChain(kind: keyof typeof queues) {
    const chain: Record<string, any> = {
      from() {
        return chain
      },
      where() {
        return chain
      },
      limit() {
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
    user: table('user'),
    verification: table('verification'),
  }

  const mocks = {
    schema,
    queues,
    records,
    db: {
      select: vi.fn((_selection?: unknown) => baseChain('select')),
      insert: vi.fn((tableValue: { __table?: string }) => {
        const record: (typeof records.inserts)[number] = {
          table: tableValue?.__table ?? '',
          values: {},
        }
        const chain = baseChain('insert')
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
        const chain = baseChain('update')
        chain.set = (values: Record<string, unknown>) => {
          record.values = values
          return chain
        }
        chain.where = (cond: unknown) => {
          record.cond = cond
          return chain
        }
        return chain
      }),
      delete: vi.fn((tableValue: { __table?: string }) => {
        const record: (typeof records.deletes)[number] = {
          table: tableValue?.__table ?? '',
        }
        records.deletes.push(record)
        const chain = baseChain('delete')
        chain.where = (cond: unknown) => {
          record.cond = cond
          return chain
        }
        return chain
      }),
    },
    ulid: vi.fn(),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    ne: vi.fn((left: unknown, right: unknown) => ({ op: 'ne', left, right })),
    sql: vi.fn((...args: unknown[]) => ({ op: 'sql', args })),
    MASTER_PASSWORD_MIN_LENGTH: 12,
    disableManagedKeys: vi.fn(),
    hasPersonalKeychain: vi.fn(),
    isManagedKeyEnabled: vi.fn(),
    provisionManagedVaultForUser: vi.fn(),
    resolveManagedMek: vi.fn(),
    unwrapPersonalPasswordKeychain: vi.fn(),
    upsertPersonalPasswordKeychain: vi.fn(),
    validateMasterPassword: vi.fn(),
    PAT_SCOPES: ['pat.read'],
    createTokenForUser: vi.fn(),
    appUrl: vi.fn(),
    sendLoopsEmail: vi.fn(),
    invalidateUserPlanContext: vi.fn(),
    resolveUserPlanContext: vi.fn(),
    UNVERIFIED_RATE_LIMITS: { perMinute: 8, perDay: 125 },
    rateLimitsForTier: vi.fn(),
    ensurePersonalWorkspace: vi.fn(),
    purgeAccountById: vi.fn(),
    UsernameClaimError: class UsernameClaimError extends Error {
      status: number
      code: string
      constructor(message: string, status = 400, code = 'username_error') {
        super(message)
        this.name = 'UsernameClaimError'
        this.status = status
        this.code = code
      }
    },
    claimUsernameForUser: vi.fn(),
    ensureUsernameForUser: vi.fn(),
    ensureUsernameSchema: vi.fn(),
  }
  return mocks
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  ne: mocks.ne,
  sql: mocks.sql,
}))
vi.mock('./db/client', () => ({ db: mocks.db }))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./seal-keys', () => ({
  MASTER_PASSWORD_MIN_LENGTH: mocks.MASTER_PASSWORD_MIN_LENGTH,
  disableManagedKeys: (...args: unknown[]) => mocks.disableManagedKeys(...args),
  hasPersonalKeychain: (...args: unknown[]) => mocks.hasPersonalKeychain(...args),
  isManagedKeyEnabled: (...args: unknown[]) => mocks.isManagedKeyEnabled(...args),
  provisionManagedVaultForUser: (...args: unknown[]) =>
    mocks.provisionManagedVaultForUser(...args),
  resolveManagedMek: (...args: unknown[]) => mocks.resolveManagedMek(...args),
  unwrapPersonalPasswordKeychain: (...args: unknown[]) =>
    mocks.unwrapPersonalPasswordKeychain(...args),
  upsertPersonalPasswordKeychain: (...args: unknown[]) =>
    mocks.upsertPersonalPasswordKeychain(...args),
  validateMasterPassword: (...args: unknown[]) =>
    mocks.validateMasterPassword(...args),
}))
vi.mock('./pats.server', () => ({
  PAT_SCOPES: mocks.PAT_SCOPES,
  createTokenForUser: (...args: unknown[]) => mocks.createTokenForUser(...args),
}))
vi.mock('./email', () => ({
  appUrl: (...args: unknown[]) => mocks.appUrl(...args),
  sendLoopsEmail: (...args: unknown[]) => mocks.sendLoopsEmail(...args),
}))
vi.mock('./billing/entitlements', () => ({
  invalidateUserPlanContext: (...args: unknown[]) =>
    mocks.invalidateUserPlanContext(...args),
  resolveUserPlanContext: (...args: unknown[]) =>
    mocks.resolveUserPlanContext(...args),
}))
vi.mock('./rate-limits', () => ({
  UNVERIFIED_RATE_LIMITS: mocks.UNVERIFIED_RATE_LIMITS,
  rateLimitsForTier: (...args: unknown[]) => mocks.rateLimitsForTier(...args),
}))
vi.mock('./workspaces.server', () => ({
  ensurePersonalWorkspace: (...args: unknown[]) =>
    mocks.ensurePersonalWorkspace(...args),
}))
vi.mock('./unverified-cleanup', () => ({
  purgeAccountById: (...args: unknown[]) => mocks.purgeAccountById(...args),
}))
vi.mock('./account-lock-store', () => ({
  isUserLocked: vi.fn(async () => false),
}))
vi.mock('./usernames', () => ({
  UsernameClaimError: mocks.UsernameClaimError,
  claimUsernameForUser: (...args: unknown[]) =>
    mocks.claimUsernameForUser(...args),
  ensureUsernameForUser: (...args: unknown[]) =>
    mocks.ensureUsernameForUser(...args),
  ensureUsernameSchema: (...args: unknown[]) =>
    mocks.ensureUsernameSchema(...args),
}))

let consoleSpies: {
  log: ReturnType<typeof vi.spyOn>
  warn: ReturnType<typeof vi.spyOn>
  error: ReturnType<typeof vi.spyOn>
}

const defaultValidate = (raw: unknown): string => {
  if (typeof raw !== 'string' || raw.length < mocks.MASTER_PASSWORD_MIN_LENGTH) {
    throw new Error('Master password is too short')
  }
  return raw.trim()
}

function resetMocks() {
  for (const queue of Object.values(mocks.queues)) queue.length = 0
  mocks.records.inserts.length = 0
  mocks.records.updates.length = 0
  mocks.records.deletes.length = 0

  mocks.db.select.mockClear()
  mocks.db.insert.mockClear()
  mocks.db.update.mockClear()
  mocks.db.delete.mockClear()
  mocks.ulid.mockReset()
  mocks.ulid.mockReturnValue('ulid-1')

  mocks.disableManagedKeys.mockReset()
  mocks.disableManagedKeys.mockResolvedValue(undefined)
  mocks.hasPersonalKeychain.mockReset()
  mocks.hasPersonalKeychain.mockResolvedValue(false)
  mocks.isManagedKeyEnabled.mockReset()
  mocks.isManagedKeyEnabled.mockResolvedValue(true)
  mocks.provisionManagedVaultForUser.mockReset()
  mocks.provisionManagedVaultForUser.mockResolvedValue({
    mek: Buffer.alloc(32, 7),
  })
  mocks.resolveManagedMek.mockReset()
  mocks.resolveManagedMek.mockResolvedValue(null)
  mocks.unwrapPersonalPasswordKeychain.mockReset()
  mocks.unwrapPersonalPasswordKeychain.mockResolvedValue(null)
  mocks.upsertPersonalPasswordKeychain.mockReset()
  mocks.upsertPersonalPasswordKeychain.mockResolvedValue(undefined)
  mocks.validateMasterPassword.mockReset()
  mocks.validateMasterPassword.mockImplementation(defaultValidate)

  mocks.createTokenForUser.mockReset()
  mocks.createTokenForUser.mockResolvedValue({
    token: 'tok-1',
    view: { id: 'pat-1' },
  })
  mocks.appUrl.mockReset()
  mocks.appUrl.mockImplementation((path: string) => `https://app.test${path}`)
  mocks.sendLoopsEmail.mockReset()
  mocks.sendLoopsEmail.mockResolvedValue({ success: true })

  mocks.invalidateUserPlanContext.mockReset()
  mocks.resolveUserPlanContext.mockReset()
  mocks.resolveUserPlanContext.mockResolvedValue({
    emailVerified: true,
    tier: 'FREE',
  })
  mocks.rateLimitsForTier.mockReset()
  mocks.rateLimitsForTier.mockImplementation((tier: string) =>
    tier === 'PRO'
      ? { perMinute: 600, perDay: 50_000 }
      : { perMinute: 30, perDay: 500 },
  )
  mocks.ensurePersonalWorkspace.mockReset()
  mocks.ensurePersonalWorkspace.mockResolvedValue(undefined)
  mocks.purgeAccountById.mockReset()
  mocks.purgeAccountById.mockResolvedValue(undefined)
  mocks.claimUsernameForUser.mockReset()
  mocks.claimUsernameForUser.mockResolvedValue({
    username: 'alice',
    displayUsername: 'Alice',
  })
  mocks.ensureUsernameForUser.mockReset()
  mocks.ensureUsernameForUser.mockResolvedValue('generated')
  mocks.ensureUsernameSchema.mockReset()
  mocks.ensureUsernameSchema.mockResolvedValue(undefined)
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

async function loadActorAuth() {
  vi.resetModules()
  return import('./actor-auth')
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function futureDate(ms = 10 * 60_000) {
  return new Date(Date.now() + ms)
}

function verificationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    identifier: 'actor_email_verify:u1',
    value: '{}',
    expiresAt: futureDate(),
    ...overrides,
  }
}

describe('actor auth helpers and throttling', () => {
  it('constructs ActorAuthError with defaults and validates email addresses', async () => {
    const mod = await loadActorAuth()
    const error = new mod.ActorAuthError('Bad input')
    expect(error).toMatchObject({
      name: 'ActorAuthError',
      message: 'Bad input',
      status: 400,
      code: 'actor_auth_error',
      retryAfter: null,
    })
    const explicit = new mod.ActorAuthError('Slow down', 429, 'rate_limited', 5)
    expect(explicit).toMatchObject({
      status: 429,
      code: 'rate_limited',
      retryAfter: 5,
    })

    expect(mod.isValidEmail('  Alice@Example.com ')).toBe(true)
    expect(mod.isValidEmail('a@b.c')).toBe(true)
    expect(mod.isValidEmail('ab')).toBe(false)
    expect(mod.isValidEmail('no-at.example.com')).toBe(false)
    expect(mod.isValidEmail('a@example')).toBe(false)
    expect(mod.isValidEmail(`${'a'.repeat(320)}@example.com`)).toBe(false)
    expect(mod.isValidEmail('a b@example.com')).toBe(false)
  })

  it('tracks throttling windows and cleans up the bucket map', async () => {
    const mod = await loadActorAuth()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10_000)
    try {
      expect(mod.consumeActorThrottle('window-key', 2, 60_000)).toBeNull()
      expect(mod.consumeActorThrottle('window-key', 2, 60_000)).toBeNull()
      expect(mod.consumeActorThrottle('window-key', 2, 60_000)).toBe(60)
      nowSpy.mockReturnValue(70_000)
      expect(mod.consumeActorThrottle('window-key', 2, 60_000)).toBeNull()

      expect(mod.consumeActorThrottle('empty-hits', 0, 1_000)).toBeNaN()
      for (let i = 0; i < 8_000; i += 1) {
        mod.consumeActorThrottle(`bulk-${i}`, 1, 1_000)
      }
      expect(mod.consumeActorThrottle('trigger-a', 1, 1_000)).toBeNull()
      expect(mod.consumeActorThrottle('trigger-b', 1, 1_000)).toBeNull()
      nowSpy.mockReturnValue(71_000)
      expect(mod.consumeActorThrottle('after-expiry', 1, 1_000)).toBeNull()
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('returns unverified and tier-based actor limits', async () => {
    const mod = await loadActorAuth()
    mocks.resolveUserPlanContext.mockResolvedValueOnce({
      emailVerified: false,
      tier: 'FREE',
    })
    const unverified = await mod.actorLimitsForUser('u1')
    expect(unverified).toEqual({
      perMinute: 8,
      perDay: 125,
      tier: 'FREE',
      unverified: true,
      note: expect.stringContaining('Unverified actors are limited to 8 req/min and 125/day'),
    })
    expect(mocks.rateLimitsForTier).not.toHaveBeenCalled()

    mocks.resolveUserPlanContext.mockResolvedValueOnce({
      emailVerified: true,
      tier: 'PRO',
    })
    const verified = await mod.actorLimitsForUser('u2')
    expect(mocks.rateLimitsForTier).toHaveBeenCalledWith('PRO')
    expect(verified).toEqual({
      perMinute: 600,
      perDay: 50_000,
      tier: 'PRO',
      unverified: false,
      note: 'Email verified: standard plan rate limits are active.',
    })
  })
})

describe('bootstrapActor', () => {
  it('bootstraps a default managed actor and covers source/name variants', async () => {
    const mod = await loadActorAuth()
    const provisionedMek = Buffer.alloc(32, 9)
    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({ mek: provisionedMek })

    const result = await mod.bootstrapActor(
      { name: 123 },
      { source: 'mcp', clientKey: 'ip-one' },
    )
    expect(mocks.ensurePersonalWorkspace).toHaveBeenCalledWith('ulid-1')
    expect(mocks.provisionManagedVaultForUser).toHaveBeenCalledWith('ulid-1')
    expect(mocks.upsertPersonalPasswordKeychain).not.toHaveBeenCalled()
    expect(mocks.disableManagedKeys).not.toHaveBeenCalled()
    expect(mocks.createTokenForUser).toHaveBeenCalledWith('ulid-1', {
      name: 'Actor MCP Key',
      scopes: ['pat.read'],
      expiresInDays: 0,
    })
    expect(mocks.records.inserts[0]).toMatchObject({
      table: 'user',
      values: expect.objectContaining({
        id: 'ulid-1',
        name: 'Actor',
        email: 'actor_ulid-1@unverified.kylrix.local',
        emailVerified: false,
      }),
    })
    expect(provisionedMek.every((byte) => byte === 0)).toBe(true)
    expect(result).toMatchObject({
      ok: true,
      accountId: 'ulid-1',
      actor: {
        id: 'ulid-1',
        accountId: 'ulid-1',
        name: 'Actor',
        email: null,
        emailVerified: false,
      },
      token: 'tok-1',
      tokenType: 'Bearer',
      pat: { id: 'pat-1' },
      keychain: {
        mode: 'managed',
        managedEnabled: true,
        personalKeychain: false,
        masterPasswordSet: false,
      },
      limits: { tier: 'FREE', unverified: false },
      recovery: {
        accountId: 'ulid-1',
        hasMasterPass: false,
        methods: [
          'bearer token',
          'attach + verify an email, then sign in on web or recover via email',
        ],
      },
    })
    expect(result.recovery).not.toHaveProperty('warning')
    expect(result.nextSteps).toHaveLength(5)

    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({
      mek: Buffer.alloc(32, 2),
    })
    const second = await mod.bootstrapActor({ name: `  ${'A'.repeat(130)}  ` })
    expect(mocks.records.inserts[1].values.name).toHaveLength(120)
    expect(mocks.createTokenForUser).toHaveBeenLastCalledWith('ulid-1', {
      name: 'Actor API Key',
      scopes: ['pat.read'],
      expiresInDays: 0,
    })
    expect(second.recovery).toMatchObject({
      hasMasterPass: false,
    })
  })

  it('supports master password aliases, self-custodial flags, and personal keychains', async () => {
    const mod = await loadActorAuth()
    const mek1 = Buffer.alloc(32, 4)
    mocks.provisionManagedVaultForUser.mockResolvedValue({ mek: mek1 })
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.upsertPersonalPasswordKeychain.mockResolvedValue(undefined)

    const personal = await mod.bootstrapActor(
      {
        masterPassword: '  master-password-1  ',
        selfCustodial: '1',
      },
      { clientKey: 'ip-2' },
    )
    expect(mocks.upsertPersonalPasswordKeychain).toHaveBeenCalledWith(
      'ulid-1',
      'master-password-1',
      mek1,
    )
    expect(mocks.disableManagedKeys).toHaveBeenCalledWith('ulid-1')
    expect(personal.keychain).toEqual({
      mode: 'self_custodial',
      managedEnabled: true,
      personalKeychain: true,
      masterPasswordSet: true,
    })
    expect(personal.recovery).toMatchObject({
      hasMasterPass: true,
      methods: [
        'accountId + masterPass (POST /api/v1/auth/recover or MCP recover_actor)',
        'bearer token',
      ],
      warning: expect.stringContaining('Self-custodial only'),
    })

    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({
      mek: Buffer.alloc(32, 5),
    })
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    const managedAndPersonal = await mod.bootstrapActor(
      {
        masterPass: 'master-password-2',
        selfCustodialOnly: 1,
      },
      { clientKey: 'ip-3' },
    )
    expect((managedAndPersonal as any).keychain.mode).toBe('self_custodial')

    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({
      mek: Buffer.alloc(32, 6),
    })
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    const third = await mod.bootstrapActor(
      {
        master_password: 'master-password-3',
        self_custodial_only: 'true',
      },
      { clientKey: 'ip-4' },
    )
    expect((third as any).keychain.mode).toBe('self_custodial')
    expect(mocks.upsertPersonalPasswordKeychain).toHaveBeenCalledTimes(3)

    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({
      mek: Buffer.alloc(32, 7),
    })
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    const personalOnly = await mod.bootstrapActor(
      { masterPass: 'master-password-4' },
      { clientKey: 'ip-5' },
    )
    expect((personalOnly as any).keychain.mode).toBe('managed_and_personal')
    expect(mocks.disableManagedKeys).toHaveBeenCalledTimes(3)
  })

  it('rejects missing, invalid, and unprovisionable master passwords', async () => {
    const mod = await loadActorAuth()
    await expect(
      mod.bootstrapActor(
        { selfCustodialOnly: true },
        { clientKey: 'ip-a' },
      ),
    ).rejects.toMatchObject({
      status: 400,
      code: 'master_pass_required',
      message: expect.stringContaining('selfCustodialOnly requires a masterPass'),
    })

    mocks.validateMasterPassword.mockImplementationOnce(() => {
      throw new Error('Too weak')
    })
    await expect(
      mod.bootstrapActor({ masterPass: 'bad' }, { clientKey: 'ip-b' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'invalid_master_pass',
      message: 'Too weak',
    })

    mocks.validateMasterPassword.mockImplementationOnce(() => {
      throw 'raw validation failure'
    })
    await expect(
      mod.bootstrapActor({ masterPass: 'bad' }, { clientKey: 'ip-c' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'invalid_master_pass',
      message: 'Invalid master password',
    })

    mocks.provisionManagedVaultForUser.mockResolvedValueOnce(null)
    mocks.purgeAccountById.mockRejectedValueOnce(new Error('purge failed'))
    await expect(
      mod.bootstrapActor(
        { masterPass: 'master-password-valid', selfCustodialOnly: true },
        { clientKey: 'ip-d' },
      ),
    ).rejects.toMatchObject({
      status: 503,
      code: 'keychain_unavailable',
      message: 'Managed key provisioning is unavailable right now.',
    })
    expect(mocks.purgeAccountById).toHaveBeenCalledWith(
      'ulid-1',
      'actor_ulid-1@unverified.kylrix.local',
    )
  })

  it('warns on workspace setup failures and logs provisioning failures', async () => {
    const mod = await loadActorAuth()
    mocks.ensurePersonalWorkspace.mockRejectedValueOnce(new Error('ws error'))
    await mod.bootstrapActor({}, { clientKey: 'ip-e' })
    expect(consoleSpies.warn).toHaveBeenCalledWith(
      '[actor-auth] personal workspace setup failed',
      { userId: 'ulid-1', message: 'ws error' },
    )

    mocks.ensurePersonalWorkspace.mockRejectedValueOnce('ws raw')
    await mod.bootstrapActor({}, { clientKey: 'ip-f' })
    expect(consoleSpies.warn).toHaveBeenLastCalledWith(
      '[actor-auth] personal workspace setup failed',
      { userId: 'ulid-1', message: 'ws raw' },
    )

    mocks.provisionManagedVaultForUser.mockRejectedValueOnce(new Error('vault error'))
    mocks.purgeAccountById.mockRejectedValueOnce('purge raw')
    await expect(
      mod.bootstrapActor({}, { clientKey: 'ip-g' }),
    ).rejects.toMatchObject({
      status: 500,
      code: 'bootstrap_failed',
      message: 'Could not finish actor setup right now. Try again.',
    })
    expect(consoleSpies.error).toHaveBeenLastCalledWith(
      '[actor-auth] bootstrap provisioning failed',
      { userId: 'ulid-1', message: 'vault error' },
    )

    mocks.createTokenForUser.mockRejectedValueOnce('token raw')
    await expect(
      mod.bootstrapActor({}, { clientKey: 'ip-h' }),
    ).rejects.toMatchObject({ status: 500, code: 'bootstrap_failed' })
    expect(consoleSpies.error).toHaveBeenLastCalledWith(
      '[actor-auth] bootstrap provisioning failed',
      { userId: 'ulid-1', message: 'token raw' },
    )
  })

  it('logs user insert failures for errors and raw values', async () => {
    const mod = await loadActorAuth()
    mocks.queues.insert.push({ __reject: new Error('insert error') })
    await expect(
      mod.bootstrapActor({}, { clientKey: 'ip-i' }),
    ).rejects.toMatchObject({
      status: 500,
      code: 'bootstrap_failed',
      message: 'Could not create actor right now. Try again.',
    })
    expect(consoleSpies.error).toHaveBeenLastCalledWith(
      '[actor-auth] bootstrap insert failed',
      { message: 'insert error' },
    )

    mocks.queues.insert.push({ __reject: 'insert raw' })
    await expect(
      mod.bootstrapActor({}, { clientKey: 'ip-j' }),
    ).rejects.toMatchObject({ status: 500, code: 'bootstrap_failed' })
    expect(consoleSpies.error).toHaveBeenLastCalledWith(
      '[actor-auth] bootstrap insert failed',
      { message: 'insert raw' },
    )
  })

  it('rate limits bootstrap attempts and uses singular retry wording', async () => {
    const mod = await loadActorAuth()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(100_000)
    try {
      await mod.bootstrapActor({}, { clientKey: '127.0.0.1' })
      await mod.bootstrapActor({}, { clientKey: '127.0.0.1' })
      await mod.bootstrapActor({}, { clientKey: '127.0.0.1' })
      await expect(
        mod.bootstrapActor({}, { clientKey: '127.0.0.1' }),
      ).rejects.toMatchObject({
        status: 429,
        code: 'rate_limited',
        retryAfter: 60,
        message: 'Too many bootstrap attempts from this IP. Try again in 60 seconds.',
      })
      nowSpy.mockReturnValue(159_999)
      await expect(
        mod.bootstrapActor({}, { clientKey: '127.0.0.1' }),
      ).rejects.toMatchObject({
        status: 429,
        code: 'rate_limited',
        retryAfter: 1,
        message: 'Too many bootstrap attempts from this IP. Try again in 1 second.',
      })
    } finally {
      nowSpy.mockRestore()
    }
  })
})

describe('sendActorEmailVerification', () => {
  it('validates emails, accounts, conflicts, and already-verified addresses', async () => {
    const mod = await loadActorAuth()
    await expect(
      mod.sendActorEmailVerification('u1', { email: 'nope' }, { clientKey: 'ip-1' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_email' })

    mocks.queues.select.push([])
    await expect(
      mod.sendActorEmailVerification(
        'u1',
        { email: 'a@example.com' },
        { clientKey: 'ip-2' },
      ),
    ).rejects.toMatchObject({ status: 404, code: 'account_not_found' })

    mocks.queues.select.push([
      { id: 'u1', name: 'Ada', email: 'same@example.com', emailVerified: true },
    ])
    const already = await mod.sendActorEmailVerification(
      'u1',
      { email: ' SAME@example.com ' },
      { clientKey: 'ip-3' },
    )
    expect(already).toEqual({
      ok: true,
      sent: false,
      email: 'same@example.com',
      emailVerified: true,
      message: 'That email is already verified for this actor.',
    })

    mocks.queues.select.push(
      [
        { id: 'u4', name: 'Ada', email: 'old@example.com', emailVerified: 1 },
      ],
      [{ id: 'other' }],
    )
    await expect(
      mod.sendActorEmailVerification(
        'u4',
        { email: 'new@example.com' },
        { clientKey: 'ip-4' },
      ),
    ).rejects.toMatchObject({ status: 409, code: 'email_in_use' })
  })

  it('stores a hashed verification code, sends email, and returns masked metadata', async () => {
    const mod = await loadActorAuth()
    mocks.queues.select.push(
      [
        { id: 'u1', name: 'Ada', email: 'old@example.com', emailVerified: 0 },
      ],
      [],
    )
    const result = await mod.sendActorEmailVerification(
      'u1',
      { email: ' New@Example.com ' },
      { clientKey: 'ip-5' },
    )
    expect(mocks.records.deletes[0]).toMatchObject({ table: 'verification' })
    expect(mocks.records.inserts[0]).toMatchObject({ table: 'verification' })
    const inserted = mocks.records.inserts[0].values
    expect(inserted).toMatchObject({
      id: 'ulid-1',
      identifier: 'actor_email_verify:u1',
    })
    const stored = JSON.parse(String(inserted.value))
    expect(stored).toMatchObject({ email: 'new@example.com', attempts: 0 })
    expect(stored.hash).toBe(
      sha256(`u1:new@example.com:${mocks.sendLoopsEmail.mock.calls[0][0].code}`),
    )
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith({
      to: 'new@example.com',
      template: 'loginCode',
      subject: 'Verify your email for Kylrix',
      eyebrow: 'KYLRIX · VERIFY EMAIL',
      title: 'Verify your email',
      previewText:
        'Use this one-time code to verify your email and unlock your Kylrix actor.',
      body: 'Enter this one-time code to verify this email for your Kylrix actor. Verification unlocks standard rate limits, username claiming, and seamless web sign-in with Google/GitHub.',
      code: expect.stringMatching(/^\d{6}$/),
      codeLabel: 'VERIFICATION CODE',
      expiryNote:
        'This code expires in 10 minutes. If you did not request it, ignore this message.',
      ctaText: 'Open Kylrix',
      ctaUrl: 'https://app.test/login',
      footerLabel:
        'Kylrix will never ask you for this code. If you did not request it, you can safely ignore this message.',
      recipientName: 'Ada',
    })
    expect(result).toEqual({
      ok: true,
      sent: true,
      to: 'n***@example.com',
      expiresInSeconds: 600,
      hint: 'Call verify_actor_email (or POST /api/v1/auth/email/verify) with the 6-digit code from your inbox. The code is never returned by the API.',
    })

    mocks.records.inserts.length = 0
    mocks.records.deletes.length = 0
    mocks.sendLoopsEmail.mockClear()
    mocks.queues.select.push(
      [
        { id: 'u1', name: '', email: 'old@example.com', emailVerified: false },
      ],
      [],
    )
    await mod.sendActorEmailVerification(
      'u1',
      { email: 'b@example.com' },
      { clientKey: 'ip-6' },
    )
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({ recipientName: undefined, to: 'b@example.com' }),
    )
  })

  it('logs email delivery failures and cleans up verification records', async () => {
    const mod = await loadActorAuth()
    mocks.queues.select.push(
      [{ id: 'u1', name: 'Ada', email: 'old@example.com', emailVerified: false }],
      [],
    )
    mocks.queues.delete.push(undefined, { __reject: new Error('cleanup error') })
    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: 'mail down' })
    await expect(
      mod.sendActorEmailVerification('u1', { email: 'a@example.com' }),
    ).rejects.toMatchObject({
      status: 503,
      code: 'email_delivery_unavailable',
    })
    expect(consoleSpies.warn).toHaveBeenCalledWith(
      '[actor-auth] verification email delivery failed:',
      'mail down',
    )

    mocks.queues.select.push(
      [{ id: 'u1', name: 'Ada', email: 'old@example.com', emailVerified: false }],
      [],
    )
    mocks.queues.delete.push(undefined, undefined)
    mocks.sendLoopsEmail.mockRejectedValueOnce(new Error('smtp down'))
    await expect(
      mod.sendActorEmailVerification(
        'u1',
        { email: 'a@example.com' },
        { clientKey: 'ip-8' },
      ),
    ).rejects.toMatchObject({ status: 503 })
    expect(consoleSpies.warn).toHaveBeenLastCalledWith(
      '[actor-auth] verification email delivery error:',
      'smtp down',
    )

    mocks.queues.select.push(
      [{ id: 'u1', name: 'Ada', email: 'old@example.com', emailVerified: false }],
      [],
    )
    mocks.queues.delete.push(undefined, undefined)
    mocks.sendLoopsEmail.mockRejectedValueOnce('smtp raw')
    await expect(
      mod.sendActorEmailVerification(
        'u1',
        { email: 'a@example.com' },
        { clientKey: 'ip-9' },
      ),
    ).rejects.toMatchObject({ status: 503 })
    expect(consoleSpies.warn).toHaveBeenLastCalledWith(
      '[actor-auth] verification email delivery error:',
      'smtp raw',
    )
  })
})

describe('verifyActorEmail', () => {
  it('rejects malformed codes, missing rows, and expired or invalid records', async () => {
    const mod = await loadActorAuth()
    await expect(
      mod.verifyActorEmail('u1', { code: '123' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })

    mocks.queues.select.push([])
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-2' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })

    mocks.queues.select.push([
      verificationRow({ expiresAt: new Date(Date.now() - 1_000), value: '{}' }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-3' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })

    mocks.queues.select.push([
      verificationRow({ expiresAt: 'not-a-date', value: '{}' }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-4' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })

    mocks.queues.select.push([
      verificationRow({
        expiresAt: futureDate().toISOString(),
        value: 'not-json',
      }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-5' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })

    mocks.queues.select.push([
      verificationRow({
        value: JSON.stringify({ email: 'a@example.com' }),
      }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-6' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })

    mocks.queues.select.push([
      verificationRow({
        value: JSON.stringify({ hash: 'abc' }),
      }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-7' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })
    expect(mocks.records.deletes.length).toBeGreaterThanOrEqual(5)
  })

  it('increments attempts for mismatched hashes and deletes exhausted codes', async () => {
    const mod = await loadActorAuth()
    const hash = sha256('u1:a@example.com:000000')
    mocks.queues.select.push([
      verificationRow({
        value: JSON.stringify({ email: 'a@example.com', hash, attempts: 2 }),
      }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '999999' }, { clientKey: 'ip-a' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })
    expect(mocks.records.updates).toHaveLength(1)
    expect(
      JSON.parse(String(mocks.records.updates[0].values?.value)),
    ).toEqual({ email: 'a@example.com', hash, attempts: 3 })

    mocks.records.updates.length = 0
    mocks.records.deletes.length = 0
    mocks.queues.select.push([
      verificationRow({
        value: JSON.stringify({ email: 'a@example.com', hash, attempts: 4 }),
      }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '999999' }, { clientKey: 'ip-b' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })
    expect(mocks.records.updates).toHaveLength(0)
    expect(mocks.records.deletes).toHaveLength(1)

    mocks.records.updates.length = 0
    mocks.queues.select.push([
      verificationRow({
        value: JSON.stringify({ email: 'a@example.com', hash: 'short' }),
      }),
    ])
    await expect(
      mod.verifyActorEmail('u1', { code: '999999' }, { clientKey: 'ip-c' }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_code' })
    expect(
      JSON.parse(String(mocks.records.updates[0].values?.value)),
    ).toMatchObject({ attempts: 1 })
  })

  it('verifies codes, handles conflicts and update errors, and returns profiles', async () => {
    const mod = await loadActorAuth()
    const hash = sha256('u1:new@example.com:123456')
    const rowValue = JSON.stringify({
      email: ' New@Example.com ',
      hash,
      attempts: '0',
    })

    mocks.queues.select.push(
      [verificationRow({ value: rowValue })],
      [{ id: 'other' }],
    )
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-d' }),
    ).rejects.toMatchObject({ status: 409, code: 'email_in_use' })
    expect(mocks.records.deletes).toHaveLength(1)

    mocks.records.deletes.length = 0
    mocks.queues.select.push([verificationRow({ value: rowValue })], [])
    mocks.queues.update.push({
      __reject: new Error('UNIQUE constraint failed: user.email'),
    })
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-e' }),
    ).rejects.toMatchObject({ status: 409, code: 'email_in_use' })

    mocks.queues.select.push([verificationRow({ value: rowValue })], [])
    mocks.queues.update.push({ __reject: 'sqlite_constraint failed' })
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-f' }),
    ).rejects.toMatchObject({ status: 409, code: 'email_in_use' })

    mocks.queues.select.push([verificationRow({ value: rowValue })], [])
    mocks.queues.update.push({ __reject: new Error('disk full') })
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-g' }),
    ).rejects.toThrow('disk full')

    mocks.queues.select.push([verificationRow({ value: rowValue })], [])
    mocks.queues.update.push({ __reject: 'disk raw' })
    await expect(
      mod.verifyActorEmail('u1', { code: '123456' }, { clientKey: 'ip-h' }),
    ).rejects.toBe('disk raw')

    mocks.records.updates.length = 0
    mocks.records.deletes.length = 0
    mocks.queues.select.push(
      [verificationRow({ value: rowValue })],
      [],
      [{ username: 'alice', name: 'Alice' }],
    )
    const success = await mod.verifyActorEmail(
      'u1',
      { code: '123456' },
      { clientKey: 'ip-i' },
    )
    expect(mocks.records.updates).toEqual([
      expect.objectContaining({
        table: 'user',
        values: expect.objectContaining({
          email: 'new@example.com',
          emailVerified: true,
          updatedAt: expect.any(Date),
        }),
      }),
    ])
    expect(mocks.invalidateUserPlanContext).toHaveBeenCalledWith('u1')
    expect(success).toMatchObject({
      ok: true,
      accountId: 'u1',
      actor: {
        id: 'u1',
        name: 'Alice',
        email: 'new@example.com',
        emailVerified: true,
        username: 'alice',
      },
      email: 'new@example.com',
      emailVerified: true,
      username: 'alice',
      limits: { tier: 'FREE' },
    })

    mocks.queues.select.push(
      [verificationRow({ value: rowValue })],
      [],
      [],
    )
    const noCurrent = await mod.verifyActorEmail(
      'u1',
      { code: '123456' },
      { clientKey: 'ip-j' },
    )
    expect(noCurrent.actor).toMatchObject({
      name: null,
      username: null,
    })
    expect(noCurrent.username).toBeNull()
  })
})

describe('claimActorUsername', () => {
  it('claims usernames, handles handle fallbacks, and translates claim errors', async () => {
    const mod = await loadActorAuth()
    const result = await mod.claimActorUsername('u1', { username: ' alice ' })
    expect(mocks.ensureUsernameSchema).toHaveBeenCalled()
    expect(mocks.claimUsernameForUser).toHaveBeenCalledWith('u1', ' alice ')
    expect(result).toEqual({
      ok: true,
      accountId: 'u1',
      username: 'alice',
      displayUsername: 'Alice',
    })

    await mod.claimActorUsername('u1', { handle: 'bob' })
    expect(mocks.claimUsernameForUser).toHaveBeenLastCalledWith('u1', 'bob')
    await mod.claimActorUsername('u1', {})
    expect(mocks.claimUsernameForUser).toHaveBeenLastCalledWith('u1', undefined)

    mocks.claimUsernameForUser.mockRejectedValueOnce(
      new mocks.UsernameClaimError('Name taken', 409, 'username_taken'),
    )
    await expect(
      mod.claimActorUsername('u1', { username: 'alice' }),
    ).rejects.toMatchObject({
      name: 'ActorAuthError',
      message: 'Name taken',
      status: 409,
      code: 'username_taken',
    })

    const generic = new Error('db error')
    mocks.claimUsernameForUser.mockRejectedValueOnce(generic)
    await expect(
      mod.claimActorUsername('u1', { username: 'alice' }),
    ).rejects.toBe(generic)
  })
})

describe('setActorMasterPassword', () => {
  it('sets a master password using managed MEKs and computes keychain warnings', async () => {
    const mod = await loadActorAuth()
    const mek = Buffer.alloc(32, 3)
    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce({ mek })
    mocks.hasPersonalKeychain
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    mocks.isManagedKeyEnabled.mockResolvedValueOnce(true)

    const result = await mod.setActorMasterPassword('u1', {
      masterPassword: '  strong-password  ',
    })
    expect(mocks.validateMasterPassword).toHaveBeenCalledWith('  strong-password  ')
    expect(mocks.upsertPersonalPasswordKeychain).toHaveBeenCalledWith(
      'u1',
      'strong-password',
      mek,
    )
    expect(mocks.disableManagedKeys).not.toHaveBeenCalled()
    expect(mek.every((byte) => byte === 0)).toBe(true)
    expect(result).toMatchObject({
      ok: true,
      accountId: 'u1',
      keychain: {
        mode: 'managed_and_personal',
        managedEnabled: true,
        personalKeychain: true,
        masterPasswordSet: true,
      },
      recovery: {
        hasMasterPass: true,
      },
      warning:
        'Managed unlock remains enabled alongside your personal master password; it only turns off when you explicitly disable it.',
    })
    expect((result.recovery as Record<string, unknown>).warning).toBeUndefined()

    const mek2 = Buffer.alloc(32, 4)
    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce({ mek: mek2 })
    mocks.hasPersonalKeychain
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    mocks.isManagedKeyEnabled.mockResolvedValueOnce(false)
    const selfCustodial = await mod.setActorMasterPassword('u1', {
      master_password: 'strong-password-2',
      disableManaged: true,
    })
    expect(mocks.disableManagedKeys).toHaveBeenCalledWith('u1')
    expect(selfCustodial).toMatchObject({
      keychain: {
        mode: 'self_custodial',
        managedEnabled: false,
        personalKeychain: true,
      },
      recovery: {
        warning: expect.stringContaining('Self-custodial only'),
      },
      warning:
        'Managed unlock is now disabled. Kylrix cannot recover this account or vault without your master password.',
    })

    const mek3 = Buffer.alloc(32, 5)
    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce({ mek: mek3 })
    mocks.hasPersonalKeychain
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    mocks.isManagedKeyEnabled.mockResolvedValueOnce(false)
    const staysDisabled = await mod.setActorMasterPassword('u1', {
      masterPass: 'strong-password-3',
    })
    expect(staysDisabled.warning).toBe(
      'Managed unlock stays disabled; your personal master password is now updated.',
    )
  })

  it('supports self-custodial unwrapping and provisioning fallbacks', async () => {
    const mod = await loadActorAuth()
    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
    const currentMek = Buffer.alloc(32, 6)
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(currentMek)
    const changed = await mod.setActorMasterPassword('u1', {
      masterPass: 'new-master-password',
      currentMasterPass: 'old-master-password',
    })
    expect(mocks.validateMasterPassword).toHaveBeenCalledWith('old-master-password')
    expect(mocks.unwrapPersonalPasswordKeychain).toHaveBeenCalledWith(
      'u1',
      'old-master-password',
    )
    expect(mocks.upsertPersonalPasswordKeychain).toHaveBeenCalledWith(
      'u1',
      'new-master-password',
      currentMek,
    )
    expect((changed as any).keychain.mode).toBe('managed_and_personal')

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
    const aliasMek = Buffer.alloc(32, 7)
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(aliasMek)
    await mod.setActorMasterPassword('u1', {
      masterPass: 'new-master-password',
      current_master_password: 'old-master-password-alias',
    })
    expect(mocks.unwrapPersonalPasswordKeychain).toHaveBeenLastCalledWith(
      'u1',
      'old-master-password-alias',
    )

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
    const noCurrentMek = Buffer.alloc(32, 8)
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(noCurrentMek)
    await mod.setActorMasterPassword('u1', {
      masterPass: 'new-master-password',
    })
    expect(mocks.unwrapPersonalPasswordKeychain).toHaveBeenLastCalledWith(
      'u1',
      'new-master-password',
    )

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(false)
    const provisionedMek = Buffer.alloc(32, 9)
    mocks.provisionManagedVaultForUser.mockResolvedValueOnce({ mek: provisionedMek })
    await mod.setActorMasterPassword('u1', { masterPass: 'new-master-password' })
    expect(mocks.upsertPersonalPasswordKeychain).toHaveBeenLastCalledWith(
      'u1',
      'new-master-password',
      provisionedMek,
    )
  })

  it('rejects invalid passwords, missing accounts, and unavailable key sources', async () => {
    const mod = await loadActorAuth()
    mocks.validateMasterPassword.mockImplementationOnce(() => {
      throw new Error('weak')
    })
    await expect(
      mod.setActorMasterPassword('u1', { masterPass: 'bad' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'invalid_master_pass',
      message: 'weak',
    })

    mocks.validateMasterPassword.mockImplementationOnce(() => {
      throw 'raw weak'
    })
    await expect(
      mod.setActorMasterPassword('u1', { masterPass: 'bad' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'invalid_master_pass',
      message: 'Invalid master password',
    })

    mocks.queues.select.push([])
    await expect(
      mod.setActorMasterPassword('u1', { masterPass: 'strong-password' }),
    ).rejects.toMatchObject({ status: 404, code: 'account_not_found' })

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.validateMasterPassword.mockImplementationOnce(defaultValidate)
    mocks.validateMasterPassword.mockImplementationOnce(() => {
      throw new Error('bad current')
    })
    await expect(
      mod.setActorMasterPassword('u1', {
        masterPass: 'strong-password',
        currentMasterPassword: 'bad-current',
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'invalid_master_pass',
      message: 'Current master password is invalid.',
    })

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(null)
    await expect(
      mod.setActorMasterPassword('u1', {
        masterPass: 'strong-password',
        currentMasterPass: 'current-password',
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'invalid_master_pass',
      message: 'Current master password is invalid.',
    })

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(true)
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(null)
    await expect(
      mod.setActorMasterPassword('u1', { masterPass: 'strong-password' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'current_master_pass_required',
      message:
        'Provide currentMasterPass to change the master password on a self-custodial account.',
    })

    mocks.queues.select.push([{ id: 'u1' }])
    mocks.resolveManagedMek.mockResolvedValueOnce(null)
    mocks.hasPersonalKeychain.mockResolvedValueOnce(false)
    mocks.provisionManagedVaultForUser.mockResolvedValueOnce(null)
    await expect(
      mod.setActorMasterPassword('u1', { masterPass: 'strong-password' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'keychain_unavailable',
      message: 'No vault key is available to wrap. Contact support.',
    })
  })
})

describe('recoverActor', () => {
  it('recovers verified and unverified actors with source and input aliases', async () => {
    const mod = await loadActorAuth()
    const mek = Buffer.alloc(32, 1)
    mocks.queues.select.push([
      {
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.com',
        emailVerified: true,
        username: 'ada',
      },
    ])
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(mek)
    mocks.isManagedKeyEnabled.mockResolvedValueOnce(true)
    const verified = await mod.recoverActor(
      { accountId: 'u1', masterPass: 'master-password' },
      { source: 'mcp', clientKey: 'ip-1' },
    )
    expect(mocks.unwrapPersonalPasswordKeychain).toHaveBeenCalledWith(
      'u1',
      'master-password',
    )
    expect(mek.every((byte) => byte === 0)).toBe(true)
    expect(mocks.createTokenForUser).toHaveBeenCalledWith('u1', {
      name: 'Actor Recovery MCP Key',
      scopes: ['pat.read'],
      expiresInDays: 0,
    })
    expect(verified).toMatchObject({
      ok: true,
      accountId: 'u1',
      actor: {
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.com',
        emailVerified: true,
        username: 'ada',
      },
      token: 'tok-1',
      tokenType: 'Bearer',
      pat: { id: 'pat-1' },
      keychain: { managedEnabled: true, personalKeychain: true },
      hint: 'The previous token is still valid unless revoked; store this new token securely.',
    })

    mocks.queues.select.push([
      {
        id: 'u2',
        name: 'Grace',
        email: 'grace@example.com',
        emailVerified: false,
        username: 'grace',
      },
    ])
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(Buffer.alloc(32, 2))
    mocks.isManagedKeyEnabled.mockResolvedValueOnce(false)
    const unverified = await mod.recoverActor(
      { account_id: 'u2', masterPassword: 'master-password-2' },
      { clientKey: 'ip-2' },
    )
    expect(mocks.createTokenForUser).toHaveBeenLastCalledWith('u2', {
      name: 'Actor Recovery Key',
      scopes: ['pat.read'],
      expiresInDays: 0,
    })
    expect(unverified.actor).toMatchObject({
      email: null,
      emailVerified: false,
      username: null,
    })
    expect((unverified as any).keychain.managedEnabled).toBe(false)
  })

  it('handles credential aliases, missing inputs, and bad accounts or passwords', async () => {
    const mod = await loadActorAuth()
    await expect(mod.recoverActor({})).rejects.toMatchObject({
      status: 400,
      code: 'invalid_credentials',
    })

    mocks.queues.select.push([])
    await expect(
      mod.recoverActor(
        { accountId: 'missing', master_password: 'master-password' },
        { clientKey: 'ip-3' },
      ),
    ).rejects.toMatchObject({
      status: 401,
      code: 'invalid_credentials',
      message: expect.stringContaining('Invalid account ID or master password'),
    })

    mocks.queues.select.push([
      { id: 'u1', name: 'Ada', email: 'a@example.com', emailVerified: false, username: null },
    ])
    mocks.unwrapPersonalPasswordKeychain.mockResolvedValueOnce(null)
    await expect(
      mod.recoverActor(
        { accountId: 'u1', masterPass: 'wrong-password' },
        { clientKey: 'ip-4' },
      ),
    ).rejects.toMatchObject({ status: 401, code: 'invalid_credentials' })
  })
})

describe('actorProfileForUser', () => {
  it('returns unverified, verified, and generated usernames or rejects missing accounts', async () => {
    const mod = await loadActorAuth()
    mocks.queues.select.push([])
    await expect(mod.actorProfileForUser('u1')).rejects.toMatchObject({
      status: 404,
      code: 'account_not_found',
    })

    mocks.queues.select.push([
      {
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.com',
        emailVerified: false,
        username: null,
        displayUsername: null,
      },
    ])
    const unverified = await mod.actorProfileForUser('u1')
    expect(unverified).toMatchObject({
      id: 'u1',
      accountId: 'u1',
      email: null,
      emailVerified: false,
      username: null,
      displayUsername: null,
      limits: { tier: 'FREE' },
    })
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()

    mocks.queues.select.push([
      {
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.com',
        emailVerified: 1,
        username: 'ada',
        displayUsername: 'Ada D',
      },
    ])
    const verified = await mod.actorProfileForUser('u1')
    expect(verified).toMatchObject({
      email: 'ada@example.com',
      emailVerified: true,
      username: 'ada',
      displayUsername: 'Ada D',
    })
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()

    mocks.queues.select.push([
      {
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.com',
        emailVerified: true,
        username: null,
        displayUsername: null,
      },
    ])
    const generated = await mod.actorProfileForUser('u1')
    expect(mocks.ensureUsernameSchema).toHaveBeenCalled()
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({
      id: 'u1',
      email: 'ada@example.com',
      name: 'Ada',
    })
    expect(generated).toMatchObject({
      username: 'generated',
      displayUsername: 'generated',
    })
  })
})
