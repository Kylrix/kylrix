import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      {},
      {
        get: (_target, column) => ({ col: `${name}.${String(column)}` }),
      },
    )

  const state = {
    selectQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    executeQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: unknown }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deletes: [] as unknown[],
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry)
  }

  const makeChain = (getEntry: () => unknown) => {
    const chain = {
      from: () => chain,
      where: () => chain,
      limit: () => chain,
      set: () => chain,
      values: (values: unknown) => {
        state.inserts.push({ table: chain.table, values })
        return chain
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        resolveEntry(getEntry()).then(resolve, reject),
      catch: (onRejected: (reason: unknown) => unknown) =>
        resolveEntry(getEntry()).catch(onRejected),
    }
    return chain
  }

  const select = vi.fn(() => makeChain(() => state.selectQueue.shift() ?? []))
  const del = vi.fn(() => {
    const chain = makeChain(() => state.deleteQueue.shift())
    chain.where = (condition?: unknown) => {
      state.deletes.push(condition)
      return chain
    }
    return chain
  })
  const insert = vi.fn((table: unknown) => {
    const chain = makeChain(() => state.insertQueue.shift())
    Object.assign(chain, { table })
    return chain
  })
  const update = vi.fn((table: unknown) => {
    const chain = makeChain(() => state.updateQueue.shift())
    chain.set = (values: Record<string, unknown>) => {
      state.updates.push({ table, values })
      return chain
    }
    return chain
  })

  const schema = {
    apiKeys: table('apiKeys'),
    keychain: table('keychain'),
    oauthAccessToken: table('oauthAccessToken'),
    oauthConsent: table('oauthConsent'),
    oauthRefreshToken: table('oauthRefreshToken'),
    passkey: table('passkey'),
    session: table('session'),
    telegramConnections: table('telegramConnections'),
    tokenGrants: table('tokenGrants'),
    twoFactor: table('twoFactor'),
    user: table('user'),
    verification: table('verification'),
  }

  return {
    state,
    select,
    del,
    insert,
    update,
    schema,
    execute: vi.fn((query: unknown) => resolveEntry(state.executeQueue.shift() ?? { rows: [] })),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    isNull: vi.fn((left: unknown) => ({ op: 'isNull', left })),
    ne: vi.fn((left: unknown, right: unknown) => ({ op: 'ne', left, right })),
    randomInt: vi.fn(),
    parsePasskeyMeta: vi.fn(),
    getAccountLockdown: vi.fn(),
    isUserLocked: vi.fn(),
    lockAccount: vi.fn(),
    clearAccountLockdown: vi.fn(),
    getUnlockAttemptState: vi.fn(),
    registerUnlockFailure: vi.fn(),
    resetUnlockFailures: vi.fn(),
    recordAuditEvent: vi.fn(),
    auditRequestMetaFromHeaders: vi.fn(),
    appUrl: vi.fn(),
    sendLoopsEmail: vi.fn(),
    dispatchTelegramNotification: vi.fn(),
    deriveMekFromMasterPassword: vi.fn(),
    getLockedAccountPasskeyOptions: vi.fn(),
    verifyLockedAccountPasskey: vi.fn(),
    invalidatePairingsForUser: vi.fn(),
    getSession: vi.fn(),
    verifyBackupCode: vi.fn(),
    verifyTOTP: vi.fn(),
    getRequestHeaders: vi.fn(),
  }
})

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>()
  return { ...actual, randomInt: mocks.randomInt }
})
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({ getRequestHeaders: mocks.getRequestHeaders }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  isNull: mocks.isNull,
  ne: mocks.ne,
}))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    delete: mocks.del,
    insert: mocks.insert,
    update: mocks.update,
    $client: { execute: mocks.execute },
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./auth', () => ({
  rawAuth: {
    api: {
      getSession: mocks.getSession,
      verifyBackupCode: mocks.verifyBackupCode,
      verifyTOTP: mocks.verifyTOTP,
    },
  },
}))
vi.mock('./account-lock-store', () => ({
  clearAccountLockdown: mocks.clearAccountLockdown,
  getAccountLockdown: mocks.getAccountLockdown,
  getUnlockAttemptState: mocks.getUnlockAttemptState,
  isUserLocked: mocks.isUserLocked,
  lockAccount: mocks.lockAccount,
  registerUnlockFailure: mocks.registerUnlockFailure,
  resetUnlockFailures: mocks.resetUnlockFailures,
}))
vi.mock('./audit', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
  auditRequestMetaFromHeaders: mocks.auditRequestMetaFromHeaders,
}))
vi.mock('./email', () => ({ appUrl: mocks.appUrl, sendLoopsEmail: mocks.sendLoopsEmail }))
vi.mock('./telegram', () => ({ dispatchTelegramNotification: mocks.dispatchTelegramNotification }))
vi.mock('../lib/vault-crypto', () => ({
  deriveMekFromMasterPassword: mocks.deriveMekFromMasterPassword,
}))
vi.mock('../lib/passkey-webauthn-options', () => ({
  parsePasskeyMeta: mocks.parsePasskeyMeta,
}))
vi.mock('./passkey-lockdown', () => ({
  getLockedAccountPasskeyOptions: mocks.getLockedAccountPasskeyOptions,
  verifyLockedAccountPasskey: mocks.verifyLockedAccountPasskey,
}))
vi.mock('./pairing', () => ({ invalidatePairingsForUser: mocks.invalidatePairingsForUser }))

import {
  activateAccountLockdown,
  getAccountLockdownStatus,
  getLockdownPasskeyOptions,
  requestLockdownEmailCode,
  verifyLockdownEmailCode,
  verifyLockdownMasterpass,
  verifyLockdownPasskey,
  verifyLockdownTwoFactor,
} from './account-lockdown'

const reject = (error: unknown) => ({ __reject: error })

const session = (overrides: {
  user?: Record<string, unknown>
  session?: Record<string, unknown>
} = {}) => ({
  session: { id: 'sess1', ...(overrides.session ?? {}) },
  user: { id: 'u1', email: 'alice@example.com', name: 'Alice', ...(overrides.user ?? {}) },
})

const factorsQueue = (options: {
  user?: Array<Record<string, unknown>>
  twoFactor?: Array<Record<string, unknown>>
  keychain?: Array<Record<string, unknown>>
  passkeys?: Array<Record<string, unknown>>
  telegram?: Array<Record<string, unknown>>
  passwords?: Array<Record<string, unknown>>
}) => [
  options.user ?? [],
  options.twoFactor ?? [],
  options.keychain ?? [],
  options.passkeys ?? [],
  options.telegram ?? [],
  options.passwords ?? [],
]

const hashUnlockCode = (userId: string, code: string) =>
  createHmac('sha256', process.env.BETTER_AUTH_SECRET || 'kylrix-lockdown-code-fallback')
    .update(`${userId}:${code}`)
    .digest('hex')

const storedCode = (overrides: Record<string, unknown> = {}) => ({
  hash: hashUnlockCode('u1', '123456'),
  sentAt: Date.now() - 60_000,
  expiresAt: Date.now() + 60_000,
  channel: 'email',
  attempts: 0,
  ...overrides,
})

const storedRow = (value: unknown) => [{ value: JSON.stringify(value) }]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.executeQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.deletes.length = 0
  mocks.randomInt.mockReturnValue(123456)
  mocks.parsePasskeyMeta.mockImplementation((row: { metadata?: string | null }) => {
    try {
      const meta = row.metadata ? JSON.parse(row.metadata) : {}
      return { authPasskey: meta.authPasskey, credentialId: meta.credentialId }
    } catch {
      return {}
    }
  })
  mocks.getAccountLockdown.mockResolvedValue(null)
  mocks.isUserLocked.mockResolvedValue(true)
  mocks.lockAccount.mockResolvedValue(undefined)
  mocks.clearAccountLockdown.mockResolvedValue(undefined)
  mocks.getUnlockAttemptState.mockResolvedValue({
    attemptsRemaining: 4,
    retryAfterSeconds: 0,
    lockedUntil: null,
  })
  mocks.registerUnlockFailure.mockResolvedValue({
    attemptsRemaining: 3,
    retryAfterSeconds: 0,
    lockedUntil: null,
  })
  mocks.resetUnlockFailures.mockResolvedValue(undefined)
  mocks.recordAuditEvent.mockResolvedValue(undefined)
  mocks.auditRequestMetaFromHeaders.mockReturnValue({
    path: '/settings',
    ip: '127.0.0.1',
    userAgent: 'agent',
  })
  mocks.appUrl.mockReturnValue('https://kylrix.test/settings?tab=security')
  mocks.sendLoopsEmail.mockResolvedValue({ success: true, id: 'email1' })
  mocks.dispatchTelegramNotification.mockResolvedValue(true)
  mocks.deriveMekFromMasterPassword.mockResolvedValue(null)
  mocks.getLockedAccountPasskeyOptions.mockResolvedValue({
    success: true,
    options: {},
    challengeToken: 'challenge',
  })
  mocks.verifyLockedAccountPasskey.mockResolvedValue({ success: true })
  mocks.invalidatePairingsForUser.mockResolvedValue(undefined)
  mocks.getSession.mockResolvedValue(session())
  mocks.verifyBackupCode.mockResolvedValue(undefined)
  mocks.verifyTOTP.mockResolvedValue(undefined)
  mocks.getRequestHeaders.mockReturnValue(new Headers())
})

describe('getAccountLockdownStatus', () => {
  it('returns an unauthenticated status when no session is available', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await getAccountLockdownStatus({})).toEqual({
      authenticated: false,
      locked: false,
      lockedAt: null,
      factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: false },
      preferredMethod: null,
      email: null,
      telegramAvailable: false,
      attemptsRemaining: 0,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })

    mocks.getSession.mockRejectedValue(new Error('boom'))
    expect((await getAccountLockdownStatus({})).authenticated).toBe(false)
  })

  it('reports unlocked factors, masked email, and attempts', async () => {
    mocks.state.selectQueue = factorsQueue({
      user: [{ email: 'ab@example.com', twoFactorEnabled: true }],
      twoFactor: [{ id: 'tf1', verified: true }],
      keychain: [{ account: 'x', metadata: '{"authPasskey":true,"credentialId":"cred1"}', nonce: '' }],
      telegram: [{ id: 'u1' }],
      passwords: [{ id: 'pw1' }],
    })
    mocks.getAccountLockdown.mockResolvedValue(null)
    const status = await getAccountLockdownStatus({})
    expect(status).toEqual({
      authenticated: true,
      locked: false,
      lockedAt: null,
      factors: { twoFactor: true, passkey: true, masterpass: true, emailCode: true },
      preferredMethod: null,
      email: 'ab*@example.com',
      telegramAvailable: true,
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
  })

  it('detects factors from passkey rows and unverified two-factor rows', async () => {
    mocks.state.selectQueue = factorsQueue({
      user: [{ email: 'a@example.com', twoFactorEnabled: true }],
      twoFactor: [{ id: 'tf1', verified: false }],
      passkeys: [{ credentialID: 'cred' }],
    })
    const status = await getAccountLockdownStatus({})
    expect(status.factors).toEqual({
      twoFactor: false,
      passkey: true,
      masterpass: false,
      emailCode: true,
    })
    expect(status.email).toBe('a*@example.com')

    mocks.state.selectQueue = factorsQueue({
      user: [{ email: 'invalid-email', twoFactorEnabled: false }],
      keychain: [{ account: 'x', metadata: '{"authPasskey":true}', nonce: '' }],
    })
    const invalidEmail = await getAccountLockdownStatus({})
    expect(invalidEmail.email).toBeNull()
    expect(invalidEmail.factors.emailCode).toBe(true)

    mocks.state.selectQueue = factorsQueue({ user: [{ email: 'no-domain@', twoFactorEnabled: false }] })
    expect((await getAccountLockdownStatus({})).email).toBeNull()

    mocks.state.selectQueue = factorsQueue({ user: [{ email: null, twoFactorEnabled: false }] })
    expect((await getAccountLockdownStatus({})).email).toBeNull()
  })

  it('chooses the preferred factor when locked', async () => {
    mocks.getAccountLockdown.mockResolvedValue({
      lockedAt: '2026-01-01T00:00:00.000Z',
      lockedUntil: null,
    })
    const cases: Array<[Parameters<typeof factorsQueue>[0], string | null]> = [
      [
        {
          user: [{ email: 'a@b.com', twoFactorEnabled: true }],
          twoFactor: [{ verified: true }],
          passkeys: [{ credentialID: 'c' }],
          passwords: [{ id: 'p' }],
        },
        'two_factor',
      ],
      [
        { user: [{ email: 'a@b.com', twoFactorEnabled: false }], passkeys: [{ credentialID: 'c' }] },
        'passkey',
      ],
      [
        { user: [{ email: 'a@b.com', twoFactorEnabled: false }], passwords: [{ id: 'p' }] },
        'masterpass',
      ],
      [{ user: [{ email: 'a@b.com', twoFactorEnabled: false }] }, 'email_code'],
      [{ user: [{ email: null, twoFactorEnabled: false }] }, null],
    ]
    for (const [options, expected] of cases) {
      mocks.state.selectQueue = factorsQueue(options)
      const status = await getAccountLockdownStatus({})
      expect(status.locked).toBe(true)
      expect(status.lockedAt).toBe('2026-01-01T00:00:00.000Z')
      expect(status.preferredMethod).toBe(expected)
    }
  })
})

describe('activateAccountLockdown', () => {
  it('requires a session and returns an existing lock unchanged', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(activateAccountLockdown({})).rejects.toThrow('Sign in to manage lockdown.')

    mocks.getSession.mockResolvedValue(session())
    mocks.getAccountLockdown.mockResolvedValue({ lockedAt: '2026-01-01T00:00:00.000Z' })
    expect(await activateAccountLockdown({})).toEqual({
      ok: true,
      lockedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(mocks.lockAccount).not.toHaveBeenCalled()
  })

  it('revokes credentials, locks the account, and records an audit event', async () => {
    mocks.state.deleteQueue = [undefined, undefined]
    mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
    mocks.state.executeQueue = [undefined]
    const before = Date.now()
    const result = await activateAccountLockdown({})
    expect(result.ok).toBe(true)
    expect(new Date(result.lockedAt).getTime()).toBeGreaterThanOrEqual(before)
    expect(mocks.lockAccount).toHaveBeenCalledWith('u1', 'sess1')
    expect(mocks.del).toHaveBeenCalledTimes(2)
    expect(mocks.execute).toHaveBeenCalledWith({
      sql: 'UPDATE apikey SET enabled = 0 WHERE user_id = ?',
      args: ['u1'],
    })
    expect(mocks.invalidatePairingsForUser).toHaveBeenCalledWith('u1')
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'security.lockdown.enabled',
        actorEmail: 'alice@example.com',
        path: '/settings',
        ip: '127.0.0.1',
        userAgent: 'agent',
        metadata: { keptSessionId: 'sess1' },
      }),
    )
  })

  it('tolerates missing email and credential revocation failures', async () => {
    mocks.getSession.mockResolvedValue(session({ user: { email: null } }))
    mocks.state.deleteQueue = [reject(new Error('a')), reject(new Error('b'))]
    mocks.state.updateQueue = [
      reject(new Error('c')),
      reject(new Error('d')),
      reject(new Error('e')),
      reject(new Error('f')),
      reject(new Error('g')),
      reject(new Error('h')),
    ]
    mocks.state.executeQueue = [reject(new Error('legacy'))]
    mocks.invalidatePairingsForUser.mockRejectedValue(new Error('pairings'))
    mocks.recordAuditEvent.mockRejectedValue(new Error('audit down'))
    await expect(activateAccountLockdown({})).resolves.toMatchObject({ ok: true })
    expect(mocks.lockAccount).toHaveBeenCalled()
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ actorEmail: null }),
    )
  })
})

describe('two-factor, passkey, and master password unlock', () => {
  it('short-circuits when the account is not locked or attempts are blocked', async () => {
    mocks.isUserLocked.mockResolvedValue(false)
    expect(await verifyLockdownTwoFactor({ data: { code: '123456' } })).toEqual({ ok: true })
    expect(await getLockdownPasskeyOptions({})).toEqual({
      success: false,
      error: 'Account is not locked.',
    })
    expect(await verifyLockdownPasskey({ data: { authResp: null } })).toEqual({ ok: true })
    expect(await verifyLockdownMasterpass({ data: { password: 'x' } })).toEqual({ ok: true })
    expect(await verifyLockdownEmailCode({ data: { code: '1' } })).toEqual({ ok: true })

    mocks.isUserLocked.mockResolvedValue(true)
    mocks.getUnlockAttemptState.mockResolvedValue({
      attemptsRemaining: 0,
      retryAfterSeconds: 30,
      lockedUntil: '2026-01-01T00:00:30.000Z',
    })
    const blocked = { ok: false, error: 'Too many attempts. Try again in 30 seconds.', retryAfterSeconds: 30 }
    expect(await verifyLockdownTwoFactor({ data: { code: '123456' } })).toEqual(blocked)
    expect(await getLockdownPasskeyOptions({})).toEqual({
      success: false,
      error: blocked.error,
      retryAfterSeconds: 30,
    })
    expect(await verifyLockdownPasskey({ data: { authResp: {} } })).toEqual(blocked)
    expect(await verifyLockdownMasterpass({ data: { password: 'x' } })).toEqual(blocked)
    expect(await verifyLockdownEmailCode({ data: { code: '1' } })).toEqual(blocked)
  })

  it('verifies TOTP and backup codes and records failures', async () => {
    mocks.getUnlockAttemptState.mockResolvedValue({
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    expect(await verifyLockdownTwoFactor({ data: {} })).toEqual({
      ok: false,
      error: 'Enter your verification code.',
    })
    mocks.verifyTOTP.mockResolvedValue(undefined)
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit down'))
    mocks.state.deleteQueue = [undefined, undefined]
    mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
    mocks.state.executeQueue = [undefined]
    expect(await verifyLockdownTwoFactor({ data: { code: ' 123456 ' } })).toEqual({ ok: true })
    expect(mocks.verifyTOTP).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      body: { code: '123456' },
    })
    expect(mocks.clearAccountLockdown).toHaveBeenCalledWith('u1')
    expect(mocks.resetUnlockFailures).toHaveBeenCalledWith('u1')

    mocks.state.deleteQueue = [undefined, undefined]
    mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
    mocks.state.executeQueue = [undefined]
    expect(await verifyLockdownTwoFactor({ data: { code: 'backup', mode: 'backup' } })).toEqual({
      ok: true,
    })
    expect(mocks.verifyBackupCode).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      body: { code: 'backup', disableSession: true },
    })

    mocks.verifyTOTP.mockRejectedValue(new Error('bad code'))
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 2,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    expect(await verifyLockdownTwoFactor({ data: { code: 'wrong' } })).toEqual({
      ok: false,
      error: 'That code was not valid. Try again.',
      attemptsRemaining: 2,
      retryAfterSeconds: 0,
    })

    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 0,
      retryAfterSeconds: 60,
      lockedUntil: '2026-01-01',
    })
    expect(await verifyLockdownTwoFactor({ data: { code: 'wrong' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 60 seconds.',
      attemptsRemaining: 0,
      retryAfterSeconds: 60,
    })
  })

  it('returns passkey options and verifies passkey unlock attempts', async () => {
    mocks.getLockedAccountPasskeyOptions.mockResolvedValue({
      success: true,
      options: { challenge: 'c' },
      challengeToken: 'token',
    })
    expect(await getLockdownPasskeyOptions({})).toEqual({
      success: true,
      options: { challenge: 'c' },
      challengeToken: 'token',
    })

    mocks.verifyLockedAccountPasskey.mockResolvedValue({ success: false, error: 'Bad passkey' })
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 3,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    expect(
      await verifyLockdownPasskey({
        data: { authResp: { id: 'p' }, challengeToken: '  tok  ' },
      }),
    ).toEqual({
      ok: false,
      error: 'Bad passkey',
      attemptsRemaining: 3,
      retryAfterSeconds: 0,
    })
    expect(mocks.verifyLockedAccountPasskey).toHaveBeenCalledWith('u1', { id: 'p' }, 'tok')

    expect(await verifyLockdownPasskey({ data: { authResp: [] } })).toMatchObject({
      ok: false,
      error: 'Bad passkey',
    })
    expect(mocks.verifyLockedAccountPasskey).toHaveBeenLastCalledWith('u1', null, '')

    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 0,
      retryAfterSeconds: 45,
      lockedUntil: null,
    })
    expect(await verifyLockdownPasskey({ data: { authResp: null } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 45 seconds.',
      attemptsRemaining: 0,
      retryAfterSeconds: 45,
    })

    mocks.verifyLockedAccountPasskey.mockResolvedValue({ success: true })
    mocks.getSession.mockResolvedValue(session({ user: { email: null } }))
    mocks.state.deleteQueue = [undefined, undefined]
    mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
    mocks.state.executeQueue = [undefined]
    expect(await verifyLockdownPasskey({ data: { authResp: {} } })).toEqual({ ok: true })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ actorEmail: null }),
    )
  })

  it('validates master password input and failures', async () => {
    expect(await verifyLockdownMasterpass({ data: {} })).toEqual({
      ok: false,
      error: 'Enter your master password.',
    })
    mocks.state.selectQueue = [[]]
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 2,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    expect(await verifyLockdownMasterpass({ data: { password: 'wrong' } })).toEqual({
      ok: false,
      error: 'That master password was not correct.',
      attemptsRemaining: 2,
      retryAfterSeconds: 0,
    })

    mocks.state.selectQueue = [
      [
        { encryptedPayload: null, metadata: null, nonce: '' },
        { encryptedPayload: 'enc', metadata: '{}', nonce: '' },
      ],
    ]
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 0,
      retryAfterSeconds: 99,
      lockedUntil: null,
    })
    expect(await verifyLockdownMasterpass({ data: { password: 'wrong' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 99 seconds.',
      attemptsRemaining: 0,
      retryAfterSeconds: 99,
    })
  })

  it('parses keychain metadata variants and derives the MEK until one matches', async () => {
    const deriveCalls: unknown[] = []
    mocks.deriveMekFromMasterPassword.mockImplementation(async (input: unknown) => {
      deriveCalls.push(input)
      if (deriveCalls.length < 16) throw new Error('no match')
      return { mek: 'ok' }
    })
    mocks.state.selectQueue = [
      [
        { encryptedPayload: 'e1', metadata: { isArgon: true }, nonce: 'a'.repeat(32) },
        { encryptedPayload: 'e2', metadata: { isArgon: false }, nonce: 'a'.repeat(32) },
        { encryptedPayload: 'e3', metadata: '{"algo":"argon2id"}', nonce: 'salt' },
        { encryptedPayload: 'e4', metadata: '{"algorithm":"pbkdf2"}', nonce: 'salt' },
        { encryptedPayload: 'e5', metadata: '{"params":{"memory":65536}}', nonce: 'salt' },
        { encryptedPayload: 'e6', metadata: '{"params":"{\\"algo\\":\\"argon\\"}"}', nonce: 'salt' },
        { encryptedPayload: 'e7', metadata: '{"params":"not-json"}', nonce: 'salt' },
        { encryptedPayload: 'e8', metadata: '{"params":"pbkdf2"}', nonce: 'salt' },
        { encryptedPayload: 'e9', metadata: '{"params":{"algorithm":"PBKDF2"}}', nonce: 'salt' },
        { encryptedPayload: 'e10', metadata: 'not-json', nonce: 'c2FsdHNhbHRzYWx0c2Ex' },
        { encryptedPayload: 'e11', metadata: '{"salt":"abc","params":123}', nonce: '' },
        { encryptedPayload: 'e12', metadata: null, nonce: 'salt' },
        { encryptedPayload: 'e13', metadata: '{"params":"argon"}', nonce: 'salt' },
        { encryptedPayload: 'e14', metadata: '{"params":"123"}', nonce: 'salt' },
        { encryptedPayload: 'e15', metadata: '{}', nonce: 'a'.repeat(64) },
        { encryptedPayload: 'e16', metadata: '123', nonce: 'salt' },
      ],
    ]
    mocks.state.deleteQueue = [undefined, undefined]
    mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
    mocks.state.executeQueue = [undefined]
    expect(await verifyLockdownMasterpass({ data: { password: 'masterpass' } })).toEqual({
      ok: true,
    })
    expect(deriveCalls).toHaveLength(16)
    expect(deriveCalls[0]).toMatchObject({
      password: 'masterpass',
      salt: 'a'.repeat(32),
      params: { isArgon: true },
      isArgon: true,
    })
    expect(deriveCalls[1]).toMatchObject({ isArgon: false })
    expect(deriveCalls[2]).toMatchObject({ params: { algo: 'argon2id' }, isArgon: true })
    expect(deriveCalls[3]).toMatchObject({ isArgon: false })
    expect(deriveCalls[4]).toMatchObject({ isArgon: true })
    expect(deriveCalls[5]).toMatchObject({ params: { algo: 'argon' }, isArgon: true })
    expect(deriveCalls[6]).toMatchObject({ params: 'not-json', isArgon: false })
    expect(deriveCalls[7]).toMatchObject({ isArgon: false })
    expect(deriveCalls[8]).toMatchObject({ isArgon: false })
    expect(deriveCalls[9]).toMatchObject({ isArgon: false })
    expect(deriveCalls[10]).toMatchObject({ salt: 'abc', isArgon: false })
    expect(deriveCalls[12]).toMatchObject({ isArgon: true })
    expect(deriveCalls[14]).toMatchObject({ isArgon: true })
  })

  it('covers metadata and salt parsing edge cases', async () => {
    const inputs = [
      { metadata: '{"isArgon":false,"params":{"algo":"argon"}}', nonce: 'a'.repeat(32) },
      { metadata: '{"params":{"algo":"something"}}', nonce: 'a'.repeat(32) },
      { metadata: '{"params":null}', nonce: 'a'.repeat(32) },
      { metadata: '{"isArgon":false}', nonce: 'a'.repeat(32) },
      { metadata: '{"isArgon":false}', nonce: '!!!invalid-base64!!!' },
      { metadata: '{"params":{"memoryCost":1}}', nonce: 'salt' },
      { metadata: '{"params":{"algorithm":"argon2"}}', nonce: 'salt' },
      { metadata: '{"params":{"algo":1,"algorithm":"pbkdf2"}}', nonce: 'salt' },
      { metadata: '{"params":{"algo":1,"algorithm":"argon"}}', nonce: 'salt' },
      { metadata: '{"params":{"algo":1,"algorithm":2}}', nonce: 'salt' },
      { metadata: '[]', nonce: 'a'.repeat(32) },
      { metadata: '{}', nonce: '!!!invalid-base64!!!' },
    ]
    for (let index = 0; index < inputs.length; index += 1) {
      mocks.deriveMekFromMasterPassword.mockClear()
      mocks.state.selectQueue = [
        [{ encryptedPayload: 'enc', ...inputs[index] }],
      ]
      mocks.state.deleteQueue = [undefined, undefined]
      mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
      mocks.state.executeQueue = [undefined]
      mocks.deriveMekFromMasterPassword.mockResolvedValue({ mek: 'ok' })
      await verifyLockdownMasterpass({ data: { password: 'pw' } })
      expect(mocks.deriveMekFromMasterPassword).toHaveBeenCalledTimes(1)
    }
  })
})

describe('email unlock codes', () => {
  it('validates locked state, email availability, throttling, and channel choices', async () => {
    mocks.isUserLocked.mockResolvedValue(false)
    expect(await requestLockdownEmailCode({ data: {} })).toEqual({
      ok: false,
      error: 'Account is not locked.',
    })

    mocks.isUserLocked.mockResolvedValue(true)
    mocks.getSession.mockResolvedValue(session({ user: { email: null } }))
    expect(await requestLockdownEmailCode({ data: {} })).toEqual({
      ok: false,
      error: 'No email address is available on this account.',
    })

    expect(await requestLockdownEmailCode({ data: {} })).toBeDefined()
    mocks.getSession.mockResolvedValue(session())
    mocks.getUnlockAttemptState.mockResolvedValue({
      attemptsRemaining: 0,
      retryAfterSeconds: 12,
      lockedUntil: null,
    })
    expect(await requestLockdownEmailCode({ data: {} })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 12 seconds.',
      retryAfterSeconds: 12,
    })

    mocks.getUnlockAttemptState.mockResolvedValue({
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    mocks.state.selectQueue = [storedRow(storedCode({ sentAt: Date.now() - 10_000 }))]
    expect(await requestLockdownEmailCode({ data: {} })).toMatchObject({
      ok: false,
      retryAfterSeconds: 20,
    })

    mocks.state.selectQueue = [storedRow(storedCode({ sentAt: 0 })), ...factorsQueue({})]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    mocks.sendLoopsEmail.mockResolvedValue({ success: true })
    expect(await requestLockdownEmailCode({ data: {} })).toMatchObject({ ok: true, channel: 'email' })

    mocks.state.selectQueue = [storedRow({ sentAt: 0 }), ...factorsQueue({})]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    expect(await requestLockdownEmailCode()).toMatchObject({ ok: true, channel: 'email' })
  })

  it('handles telegram and email delivery paths', async () => {
    mocks.getUnlockAttemptState.mockResolvedValue({
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    const code = '123456'
    const successQueue = () => [
      [],
      ...factorsQueue({ telegram: [{ id: 'u1' }] }),
    ]
    mocks.state.selectQueue = successQueue()
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    const telegram = await requestLockdownEmailCode({ data: {} })
    expect(telegram).toEqual({
      ok: true,
      channel: 'telegram',
      error: undefined,
      retryAfterSeconds: 30,
    })
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'u1',
      expect.stringContaining('<code>123456</code>'),
      { notificationType: 'standard', title: 'Kylrix unlock code' },
    )
    const stored = mocks.state.inserts.at(-1)!.values as Record<string, unknown>
    expect(JSON.parse(String(stored.value))).toMatchObject({
      hash: hashUnlockCode('u1', code),
      channel: 'telegram',
      attempts: 0,
    })

    mocks.state.selectQueue = [[], ...factorsQueue({ telegram: [{ id: 'u1' }] })]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    expect(await requestLockdownEmailCode({ data: { channel: 'telegram' } })).toMatchObject({
      ok: true,
      channel: 'telegram',
    })

    mocks.state.selectQueue = [[], ...factorsQueue({ telegram: [] })]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    mocks.sendLoopsEmail.mockResolvedValue({ success: true })
    expect(await requestLockdownEmailCode({ data: { channel: 'auto' } })).toMatchObject({
      ok: true,
      channel: 'email',
    })
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'alice@example.com',
        template: 'accountUnlock',
        code: '123456',
        recipientName: 'Alice',
      }),
    )

    mocks.state.selectQueue = [[], ...factorsQueue({ telegram: [] })]
    expect(await requestLockdownEmailCode({ data: { channel: 'telegram' } })).toEqual({
      ok: false,
      error: 'Telegram is not connected for this account. Use email instead.',
    })

    mocks.state.selectQueue = [[], ...factorsQueue({ telegram: [{ id: 'u1' }] })]
    mocks.dispatchTelegramNotification.mockResolvedValue(false)
    expect(await requestLockdownEmailCode({ data: { channel: 'telegram' } })).toEqual({
      ok: false,
      error: 'Could not deliver the code to Telegram. Try email instead.',
    })

    mocks.state.selectQueue = [[], ...factorsQueue({ telegram: [{ id: 'u1' }] })]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    mocks.dispatchTelegramNotification.mockRejectedValue(new Error('telegram down'))
    mocks.sendLoopsEmail.mockResolvedValue({ success: true })
    expect(await requestLockdownEmailCode({ data: { channel: 'auto' } })).toMatchObject({
      ok: true,
      channel: 'email',
    })
  })

  it('handles email delivery failures and code padding', async () => {
    mocks.getUnlockAttemptState.mockResolvedValue({
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    mocks.state.selectQueue = [[], ...factorsQueue({})]
    mocks.sendLoopsEmail.mockResolvedValue({ success: false, error: 'SMTP down' })
    expect(await requestLockdownEmailCode({ data: { channel: 'email' } })).toEqual({
      ok: false,
      error: 'SMTP down',
    })

    mocks.state.selectQueue = [[], ...factorsQueue({})]
    mocks.sendLoopsEmail.mockResolvedValue({ success: false, error: '' })
    expect(await requestLockdownEmailCode({ data: { channel: 'email' } })).toEqual({
      ok: false,
      error: 'Could not send the unlock code by email.',
    })

    mocks.state.selectQueue = [[], ...factorsQueue({})]
    mocks.sendLoopsEmail.mockRejectedValue(new Error('smtp throw'))
    expect(await requestLockdownEmailCode({ data: { channel: 'email' } })).toEqual({
      ok: false,
      error: 'Email delivery failed',
    })

    mocks.randomInt.mockReturnValue(42)
    mocks.getSession.mockResolvedValue(session({ user: { name: '' } }))
    mocks.state.selectQueue = [[], ...factorsQueue({})]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [reject(new Error('delete ignored'))]
    mocks.sendLoopsEmail.mockResolvedValue({ success: true })
    expect(await requestLockdownEmailCode({ data: { channel: 'email' } })).toMatchObject({
      ok: true,
      channel: 'email',
    })
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ recipientName: undefined }),
    )
    const stored = mocks.state.inserts.at(-1)!.values as Record<string, unknown>
    expect(JSON.parse(String(stored.value)).hash).toBe(hashUnlockCode('u1', '000042'))
  })

  it('verifies email codes, expiry, attempts, and mismatches', async () => {
    expect(await verifyLockdownEmailCode({ data: {} })).toEqual({
      ok: false,
      error: 'Enter the code we sent you.',
    })

    mocks.state.selectQueue = [[], []]
    expect(await verifyLockdownEmailCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'That code expired. Request a new one.',
    })

    mocks.state.selectQueue = [storedRow({ hash: 'abc' })]
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 3,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    expect(await verifyLockdownEmailCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'That code was not valid. Try again.',
      attemptsRemaining: 3,
      retryAfterSeconds: 0,
    })

    mocks.state.selectQueue = [[{ value: '[]' }]]
    expect(await verifyLockdownEmailCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'That code expired. Request a new one.',
    })

    mocks.state.selectQueue = [reject(new Error('select fail'))]
    expect(await verifyLockdownEmailCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'That code expired. Request a new one.',
    })

    mocks.state.selectQueue = [storedRow(storedCode({ expiresAt: 0 }))]
    expect(await verifyLockdownEmailCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'That code expired. Request a new one.',
    })

    mocks.state.selectQueue = [storedRow(storedCode({ attempts: 5 }))]
    expect(await verifyLockdownEmailCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'Too many attempts for this code. Request a new one.',
    })

    mocks.state.selectQueue = [storedRow(storedCode())]
    mocks.verifyBackupCode.mockResolvedValue(undefined)
    const mismatchHash = storedCode({ hash: 'abcd' })
    mocks.state.selectQueue = [storedRow(mismatchHash)]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 3,
      retryAfterSeconds: 0,
      lockedUntil: null,
    })
    expect(await verifyLockdownEmailCode({ data: { code: ' 000000 ' } })).toEqual({
      ok: false,
      error: 'That code was not valid. Try again.',
      attemptsRemaining: 3,
      retryAfterSeconds: 0,
    })

    mocks.state.selectQueue = [storedRow(storedCode())]
    mocks.state.insertQueue = [undefined]
    mocks.state.deleteQueue = [undefined]
    mocks.registerUnlockFailure.mockResolvedValue({
      attemptsRemaining: 0,
      retryAfterSeconds: 30,
      lockedUntil: null,
    })
    expect(await verifyLockdownEmailCode({ data: { code: '000000' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 30 seconds.',
      attemptsRemaining: 0,
      retryAfterSeconds: 30,
    })

    mocks.state.selectQueue = [storedRow(storedCode()), [{ value: 'not-json' }]]
    mocks.state.insertQueue = [reject(new Error('insert fail'))]
    mocks.state.deleteQueue = [reject(new Error('delete fail'))]
    await expect(verifyLockdownEmailCode({ data: { code: '000000' } })).resolves.toMatchObject({
      ok: false,
    })

    mocks.state.selectQueue = [storedRow(storedCode())]
    mocks.state.deleteQueue = [reject(new Error('delete ignored'))]
    mocks.state.deleteQueue.push(undefined)
    mocks.state.updateQueue = [undefined, undefined, undefined, undefined]
    mocks.state.executeQueue = [undefined]
    expect(await verifyLockdownEmailCode({ data: { code: ' 123 456 ' } })).toEqual({ ok: true })
    expect(mocks.clearAccountLockdown).toHaveBeenCalledWith('u1')
  })
})
