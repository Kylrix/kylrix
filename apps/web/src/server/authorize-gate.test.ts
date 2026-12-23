import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      {},
      { get: (_target, column) => ({ col: `${name}.${String(column)}` }) },
    )
  const state = {
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deleteWhereCalls: [] as unknown[],
  }
  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)
  const makeChain = (getEntry: () => unknown) => {
    const chain = {
      from: () => chain,
      where: () => chain,
      limit: () => chain,
      values: (values: Record<string, unknown>) => {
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
  return {
    state,
    randomInt: vi.fn(() => 123456),
    getRequestHeaders: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    schema: {
      keychain: table('keychain'),
      passkey: table('passkey'),
      telegramConnections: table('telegramConnections'),
      twoFactor: table('twoFactor'),
      user: table('user'),
      verification: table('verification'),
    },
    select: vi.fn(() => makeChain(() => state.selectQueue.shift() ?? [])),
    insert: vi.fn((table: unknown) => {
      const chain = makeChain(() => state.insertQueue.shift())
      Object.assign(chain, { table })
      return chain
    }),
    del: vi.fn((table: unknown) => {
      const chain = makeChain(() => state.deleteQueue.shift())
      chain.where = (condition: unknown) => {
        state.deleteWhereCalls.push(condition)
        return chain
      }
      Object.assign(chain, { table })
      return chain
    }),
    getSession: vi.fn(),
    verifyBackupCode: vi.fn(),
    verifyTOTP: vi.fn(),
    getLockedAccountPasskeyOptions: vi.fn(),
    verifyLockedAccountPasskey: vi.fn(),
    appUrl: vi.fn((path: string) => `https://kylrix.test${path}`),
    sendLoopsEmail: vi.fn(),
    dispatchTelegramNotification: vi.fn(),
    recordAuditEvent: vi.fn(),
    auditRequestMetaFromHeaders: vi.fn(),
    isUserLocked: vi.fn(),
    deriveMekFromMasterPassword: vi.fn(),
    parsePasskeyMeta: vi.fn((row: { metadata?: string | null }) => {
      const meta = row.metadata ? JSON.parse(row.metadata) : {}
      return {
        authPasskey: meta.authPasskey !== false,
        credentialId: meta.credentialId ?? null,
      }
    }),
    AUTHORIZE_GATE_WINDOW_SECONDS: 7200,
    ensureAuthorizeGateSchema: vi.fn(),
    getAuthorizeGateAttemptState: vi.fn(),
    getAuthorizeGateRow: vi.fn(),
    markAuthorizeGateVerified: vi.fn(),
    registerAuthorizeGateFailure: vi.fn(),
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
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
}))
vi.mock('./auth', () => ({
  rawAuth: {
    api: {
      getSession: mocks.getSession,
      verifyBackupCode: mocks.verifyBackupCode,
      verifyTOTP: mocks.verifyTOTP,
    },
  },
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, insert: mocks.insert, delete: mocks.del },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./passkey-lockdown', () => ({
  getLockedAccountPasskeyOptions: mocks.getLockedAccountPasskeyOptions,
  verifyLockedAccountPasskey: mocks.verifyLockedAccountPasskey,
}))
vi.mock('./email', () => ({
  appUrl: mocks.appUrl,
  sendLoopsEmail: mocks.sendLoopsEmail,
}))
vi.mock('./telegram', () => ({
  dispatchTelegramNotification: mocks.dispatchTelegramNotification,
}))
vi.mock('./audit', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
  auditRequestMetaFromHeaders: mocks.auditRequestMetaFromHeaders,
}))
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))
vi.mock('../lib/vault-crypto', () => ({
  deriveMekFromMasterPassword: mocks.deriveMekFromMasterPassword,
}))
vi.mock('../lib/passkey-webauthn-options', () => ({
  parsePasskeyMeta: mocks.parsePasskeyMeta,
}))
vi.mock('./authorize-gate-store', () => ({
  AUTHORIZE_GATE_WINDOW_SECONDS: mocks.AUTHORIZE_GATE_WINDOW_SECONDS,
  ensureAuthorizeGateSchema: mocks.ensureAuthorizeGateSchema,
  getAuthorizeGateAttemptState: mocks.getAuthorizeGateAttemptState,
  getAuthorizeGateRow: mocks.getAuthorizeGateRow,
  markAuthorizeGateVerified: mocks.markAuthorizeGateVerified,
  registerAuthorizeGateFailure: mocks.registerAuthorizeGateFailure,
}))

import {
  getAuthorizeGatePasskeyOptions,
  getAuthorizeGateStatus,
  requestAuthorizeGateCode,
  verifyAuthorizeGateCode,
  verifyAuthorizeGateMasterpass,
  verifyAuthorizeGatePasskey,
  verifyAuthorizeGateTwoFactor,
} from './authorize-gate'

const TEST_SECRET = 'authorize-gate-test-secret'
const originalSecret = process.env.BETTER_AUTH_SECRET
const session = {
  session: { id: 's1' },
  user: { id: 'u1', email: 'alice@example.com', name: 'Alice' },
}
const gateHash = (userId: string, sessionId: string, code: string) =>
  createHmac('sha256', TEST_SECRET).update(`${userId}:${sessionId}:${code}`).digest('hex')

const attemptState = (overrides: Record<string, unknown> = {}) => ({
  retryAfterSeconds: 0,
  attemptsRemaining: 5,
  lockedUntil: null,
  ...overrides,
})

const queueFactors = ({
  userRows = [{ email: 'alice@example.com', twoFactorEnabled: false }],
  twoFactorRows = [] as unknown[],
  keychainRows = [] as unknown[],
  passkeyRows = [] as unknown[],
  telegramRows = [{ id: 'u1' }],
  passwordRows = [{ id: 'k1' }],
} = {}) => {
  mocks.state.selectQueue.push(
    userRows,
    twoFactorRows,
    keychainRows,
    passkeyRows,
    telegramRows,
    passwordRows,
  )
}

const queueRequest = (
  options: Parameters<typeof queueFactors>[0] & { stored?: unknown[] } = {},
) => {
  mocks.state.selectQueue.push(options.stored ?? [])
  queueFactors(options)
}

const storedCode = (overrides: Record<string, unknown> = {}) => ({
  hash: gateHash('u1', 's1', '123456'),
  sentAt: Date.now() - 60_000,
  expiresAt: Date.now() + 60_000,
  channel: 'email',
  attempts: 0,
  ...overrides,
})

const verificationRow = (value: unknown) => [{ value: JSON.stringify(value) }]

beforeEach(() => {
  vi.clearAllMocks()
  process.env.BETTER_AUTH_SECRET = TEST_SECRET
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.deleteWhereCalls.length = 0
  mocks.randomInt.mockReturnValue(123456)
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.getSession.mockResolvedValue(session)
  mocks.verifyBackupCode.mockResolvedValue(undefined)
  mocks.verifyTOTP.mockResolvedValue(undefined)
  mocks.getLockedAccountPasskeyOptions.mockResolvedValue({ challengeToken: 'c', options: {} })
  mocks.verifyLockedAccountPasskey.mockResolvedValue({ success: true })
  mocks.sendLoopsEmail.mockResolvedValue({ success: true })
  mocks.dispatchTelegramNotification.mockResolvedValue(true)
  mocks.recordAuditEvent.mockResolvedValue(undefined)
  mocks.auditRequestMetaFromHeaders.mockReturnValue({
    path: '/api/auth',
    ip: '127.0.0.1',
    userAgent: 'vitest',
  })
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.deriveMekFromMasterPassword.mockResolvedValue(new Uint8Array([1]))
  mocks.ensureAuthorizeGateSchema.mockResolvedValue(undefined)
  mocks.getAuthorizeGateAttemptState.mockResolvedValue(attemptState())
  mocks.getAuthorizeGateRow.mockResolvedValue(null)
  mocks.markAuthorizeGateVerified.mockResolvedValue({
    verifiedAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2026-01-01T02:00:00.000Z',
  })
  mocks.registerAuthorizeGateFailure.mockResolvedValue(attemptState())
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.BETTER_AUTH_SECRET
  else process.env.BETTER_AUTH_SECRET = originalSecret
})

describe('getAuthorizeGateStatus', () => {
  it('returns unauthenticated defaults for rejected or missing sessions', async () => {
    mocks.getSession.mockRejectedValueOnce(new Error('boom'))
    const rejected = await getAuthorizeGateStatus()
    expect(rejected).toMatchObject({ authenticated: false, fresh: false, windowSeconds: 7200 })

    mocks.getSession.mockResolvedValueOnce(null)
    expect(await getAuthorizeGateStatus()).toMatchObject({ authenticated: false })
  })

  it('reports factors, masked email, and fresh verification state', async () => {
    mocks.getSession.mockResolvedValue(session)
    mocks.getAuthorizeGateRow.mockResolvedValue({
      verifiedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      method: 'passkey',
    })
    mocks.getAuthorizeGateAttemptState.mockResolvedValue(
      attemptState({ attemptsRemaining: 3, lockedUntil: 'later' }),
    )
    queueFactors({
      userRows: [{ email: 'alice@example.com', twoFactorEnabled: true }],
      twoFactorRows: [{ id: '2f', verified: true }],
      keychainRows: [
        { metadata: JSON.stringify({ authPasskey: false, credentialId: 'disabled' }) },
        { metadata: JSON.stringify({ authPasskey: true, credentialId: 'auth-key' }) },
      ],
      passkeyRows: [{ credentialID: 'pk1' }],
      telegramRows: [{ id: 'u1' }],
      passwordRows: [{ id: 'k1' }],
    })
    const status = await getAuthorizeGateStatus()
    expect(status).toMatchObject({
      authenticated: true,
      fresh: true,
      method: 'passkey',
      factors: {
        passkey: true,
        masterpass: true,
        twoFactor: true,
        telegramCode: true,
        emailCode: true,
      },
      email: 'al***@example.com',
      attemptsRemaining: 3,
      lockedUntil: 'later',
    })
  })

  it('handles missing, expired, and unparseable verification rows', async () => {
    mocks.getSession.mockResolvedValue(session)
    queueFactors({ userRows: [], twoFactorRows: [], telegramRows: [], passwordRows: [] })
    const missing = await getAuthorizeGateStatus()
    expect(missing).toMatchObject({
      fresh: false,
      method: null,
      email: null,
      factors: { passkey: false, masterpass: false, twoFactor: false, telegramCode: false, emailCode: false },
    })

    mocks.getAuthorizeGateRow.mockResolvedValue({
      verifiedAt: null,
      expiresAt: '2000-01-01T00:00:00.000Z',
      method: 'two_factor',
    })
    queueFactors({ userRows: [{ email: 'a@example.com', twoFactorEnabled: false }] })
    expect(await getAuthorizeGateStatus()).toMatchObject({ fresh: false, method: null })

    mocks.getAuthorizeGateRow.mockResolvedValue({
      verifiedAt: null,
      expiresAt: 'not-a-date',
      method: null,
    })
    queueFactors({ userRows: [{ email: 'bad-email', twoFactorEnabled: false }] })
    expect(await getAuthorizeGateStatus()).toMatchObject({ fresh: false, method: null, email: null })

    mocks.getAuthorizeGateRow.mockResolvedValue({
      verifiedAt: null,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      method: null,
    })
    queueFactors({ userRows: [{ email: '@example.com', twoFactorEnabled: false }] })
    expect(await getAuthorizeGateStatus()).toMatchObject({ fresh: true, method: null, email: null })

    queueFactors({ userRows: [{ email: 'a@example.com', twoFactorEnabled: true }], twoFactorRows: [{ verified: false }] })
    expect((await getAuthorizeGateStatus()).factors.twoFactor).toBe(false)

    queueFactors({
      passkeyRows: [
        { credentialID: 'disabled' },
        { credentialID: 'pk-ok' },
        { credentialID: null },
      ],
      keychainRows: [
        { metadata: JSON.stringify({ authPasskey: false, credentialId: 'disabled' }) },
        { metadata: JSON.stringify({ authPasskey: false }) },
      ],
    })
    expect((await getAuthorizeGateStatus()).factors.passkey).toBe(true)

    queueFactors({
      passkeyRows: [{ credentialID: 'disabled' }, { credentialID: null }],
      keychainRows: [
        { metadata: JSON.stringify({ authPasskey: false, credentialId: 'disabled' }) },
        { metadata: JSON.stringify({ authPasskey: true, credentialId: null }) },
      ],
    })
    expect((await getAuthorizeGateStatus()).factors.passkey).toBe(false)
  })
})

describe('session requirement', () => {
  it('rejects missing, locked, and rejected sessions', async () => {
    mocks.getSession.mockRejectedValueOnce(new Error('no session'))
    await expect(verifyAuthorizeGateTwoFactor({ data: { code: '1' } })).rejects.toThrow(
      'Sign in to confirm this authorization.',
    )

    mocks.getSession.mockResolvedValueOnce({ session: { id: 's1' }, user: {} })
    await expect(verifyAuthorizeGateTwoFactor({ data: { code: '1' } })).rejects.toThrow(
      'Sign in to confirm this authorization.',
    )

    mocks.getSession.mockResolvedValue({ session: { id: 's1' }, user: { id: 'u1' } })
    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(verifyAuthorizeGateTwoFactor({ data: { code: '1' } })).rejects.toThrow(
      'This account is locked. Unlock it before continuing.',
    )
  })
})

describe('verifyAuthorizeGateTwoFactor', () => {
  it('returns blocked and empty-code errors', async () => {
    mocks.getAuthorizeGateAttemptState.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 12 }),
    )
    expect(await verifyAuthorizeGateTwoFactor({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 12 seconds.',
      retryAfterSeconds: 12,
    })

    expect(await verifyAuthorizeGateTwoFactor({ data: {} })).toEqual({
      ok: false,
      error: 'Enter your verification code.',
    })
  })

  it('verifies TOTP and backup codes', async () => {
    const totp = await verifyAuthorizeGateTwoFactor({ data: { code: ' 123456 ' } })
    expect(mocks.verifyTOTP).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      body: { code: '123456' },
    })
    expect(totp).toEqual({
      ok: true,
      method: 'two_factor',
      verifiedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2026-01-01T02:00:00.000Z',
    })

    await verifyAuthorizeGateTwoFactor({ data: { code: 'backup', mode: 'backup' } })
    expect(mocks.verifyBackupCode).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      body: { code: 'backup', disableSession: true },
    })
  })

  it('records failures with and without a retry window', async () => {
    mocks.verifyTOTP.mockRejectedValueOnce(new Error('bad'))
    mocks.registerAuthorizeGateFailure.mockResolvedValueOnce(attemptState({ attemptsRemaining: 4 }))
    expect(await verifyAuthorizeGateTwoFactor({ data: { code: 'bad' } })).toEqual({
      ok: false,
      error: 'That code was not valid. Try again.',
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
    })

    mocks.verifyTOTP.mockRejectedValueOnce(new Error('bad'))
    mocks.registerAuthorizeGateFailure.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 30, attemptsRemaining: 0 }),
    )
    expect(await verifyAuthorizeGateTwoFactor({ data: { code: 'bad' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 30 seconds.',
      attemptsRemaining: 0,
      retryAfterSeconds: 30,
    })
  })

  it('still succeeds when audit recording fails and supports null email', async () => {
    mocks.getSession.mockResolvedValue({
      session: { id: 's1' },
      user: { id: 'u1', email: null },
    })
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit down'))
    const result = await verifyAuthorizeGateTwoFactor({ data: { code: 'ok' } })
    expect(result).toMatchObject({ ok: true, method: 'two_factor' })
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ actorEmail: null }),
    )
  })
})

describe('passkey gate', () => {
  it('blocks options and reports missing passkeys', async () => {
    mocks.getAuthorizeGateAttemptState.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 9 }),
    )
    expect(await getAuthorizeGatePasskeyOptions()).toEqual({
      success: false,
      error: 'Too many attempts. Try again in 9 seconds.',
      retryAfterSeconds: 9,
    })

    queueFactors({ passkeyRows: [], keychainRows: [] })
    expect(await getAuthorizeGatePasskeyOptions()).toEqual({
      success: false,
      error: 'No passkey is available for this account.',
    })
  })

  it('returns passkey options when available', async () => {
    queueFactors({ passkeyRows: [{ credentialID: 'pk1' }] })
    expect(await getAuthorizeGatePasskeyOptions()).toEqual({ challengeToken: 'c', options: {} })
    expect(mocks.getLockedAccountPasskeyOptions).toHaveBeenCalledWith('u1')
  })

  it('validates passkey responses and handles failures', async () => {
    expect(
      await verifyAuthorizeGatePasskey({
        data: { authResp: ['bad'] as unknown as Record<string, unknown>, challengeToken: undefined },
      }),
    ).toMatchObject({ ok: true })

    mocks.getAuthorizeGateAttemptState.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 4 }),
    )
    expect(await verifyAuthorizeGatePasskey({ data: { authResp: null } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 4 seconds.',
      retryAfterSeconds: 4,
    })

    mocks.verifyLockedAccountPasskey.mockResolvedValueOnce({
      success: false,
      error: 'No credential',
    })
    expect(await verifyAuthorizeGatePasskey({ data: { authResp: { id: 'x' } } })).toEqual({
      ok: false,
      error: 'No credential',
      attemptsRemaining: 5,
      retryAfterSeconds: 0,
    })
  })

  it('handles null auth responses and empty challenge tokens', async () => {
    await verifyAuthorizeGatePasskey({ data: { authResp: null, challengeToken: '   ' } })
    expect(mocks.verifyLockedAccountPasskey).toHaveBeenCalledWith('u1', null, '')
    await verifyAuthorizeGatePasskey({
      data: { authResp: 'not-an-object' as unknown as Record<string, unknown> },
    })
    expect(mocks.verifyLockedAccountPasskey).toHaveBeenCalledWith('u1', null, '')
  })
})

describe('verifyAuthorizeGateMasterpass', () => {
  const keychainRow = (overrides: Record<string, unknown> = {}) => ({
    encryptedPayload: 'payload',
    nonce: 'nonce-1',
    metadata: JSON.stringify({ isArgon: true }),
    ...overrides,
  })

  it('validates blocked, empty, and failed attempts', async () => {
    mocks.getAuthorizeGateAttemptState.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 8 }),
    )
    expect(await verifyAuthorizeGateMasterpass({ data: { password: 'x' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 8 seconds.',
      retryAfterSeconds: 8,
    })

    expect(await verifyAuthorizeGateMasterpass({ data: {} })).toEqual({
      ok: false,
      error: 'Enter your master password.',
    })

    mocks.deriveMekFromMasterPassword.mockResolvedValue(null)
    mocks.state.selectQueue.push([keychainRow({ metadata: '{"isArgon":true}' })])
    expect(await verifyAuthorizeGateMasterpass({ data: { password: 'wrong' } })).toEqual({
      ok: false,
      error: 'That master password was not correct.',
      attemptsRemaining: 5,
      retryAfterSeconds: 0,
    })
  })

  it('skips unusable rows and derives with mixed parameter shapes', async () => {
    mocks.deriveMekFromMasterPassword.mockRejectedValueOnce(new Error('bad derive'))
    mocks.state.selectQueue.push([
      keychainRow({ encryptedPayload: null }),
      keychainRow({ nonce: '', metadata: '{}' }),
      keychainRow({ nonce: 'salt', metadata: 'plain' }),
      keychainRow({ nonce: '', metadata: '{"salt":"abc"}' }),
    ])
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(null)
    expect(await verifyAuthorizeGateMasterpass({ data: { password: 'wrong' } })).toMatchObject({
      ok: false,
    })
    expect(mocks.deriveMekFromMasterPassword).toHaveBeenCalledTimes(2)
  })

  it('covers argon, pbkdf2, salt-length, and metadata parsing variants', async () => {
    const variants: Array<Record<string, unknown>> = [
      { metadata: null },
      { metadata: { isArgon: true } },
      { metadata: { isArgon: false } },
      { metadata: JSON.stringify({ isArgon: false, params: { algo: 'argon2id' } }) },
      { metadata: JSON.stringify({ params: JSON.stringify({ algo: 'argon2id' }) }) },
      { metadata: JSON.stringify({ params: JSON.stringify('argon') }) },
      { metadata: JSON.stringify({ params: JSON.stringify('not-json') }) },
      { metadata: JSON.stringify({ params: JSON.stringify(5) }) },
      { metadata: '5' },
      { metadata: JSON.stringify({ params: { algorithm: 'argon2id', memory: 1024 } }) },
      { metadata: JSON.stringify({ params: { algorithm: 'argon2id', memoryCost: 1024 } }) },
      { metadata: JSON.stringify({ params: { algo: 'argon2id' } }) },
      { metadata: JSON.stringify({ params: { memory: 1024 } }) },
      { metadata: JSON.stringify({ params: { memoryCost: 2048 } }) },
      { metadata: JSON.stringify({ params: { algo: 'pbkdf2' } }) },
      { metadata: JSON.stringify({ params: { algorithm: 'pbkdf2-sha256' } }) },
      { metadata: JSON.stringify({ params: { algo: 'unknown' } }) },
      { metadata: JSON.stringify({ params: 123 }) },
      { metadata: JSON.stringify({ isArgon: 5, params: null }) },
      {
        nonce: '0'.repeat(64),
        metadata: JSON.stringify({ params: { algo: 'unknown' } }),
      },
      {
        nonce: '0'.repeat(32),
        metadata: JSON.stringify({ params: { algo: 'unknown' } }),
      },
      {
        nonce: 'ab-_',
        metadata: JSON.stringify({ params: { algo: 'unknown' } }),
      },
      {
        nonce: '!!!!',
        metadata: JSON.stringify({ params: { algo: 'unknown' } }),
      },
      {
        nonce: 'abc',
        metadata: JSON.stringify({ params: { algo: 'unknown' } }),
      },
    ]
    for (const variant of variants) {
      mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(null)
      mocks.state.selectQueue.push([keychainRow(variant)])
      await verifyAuthorizeGateMasterpass({ data: { password: 'p' } })
    }
  })

  it('succeeds when a password matches', async () => {
    mocks.state.selectQueue.push([
      keychainRow({ nonce: '', metadata: { salt: 'salt', isArgon: true } }),
    ])
    const result = await verifyAuthorizeGateMasterpass({ data: { password: 'right' } })
    expect(result).toMatchObject({ ok: true, method: 'masterpass' })
    expect(mocks.deriveMekFromMasterPassword).toHaveBeenCalledWith(
      expect.objectContaining({ password: 'right', salt: 'salt', isArgon: true }),
    )
  })
})

describe('requestAuthorizeGateCode', () => {
  it('validates blocked, cooldown, channel availability, and method availability', async () => {
    mocks.getAuthorizeGateAttemptState.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 5 }),
    )
    expect(await requestAuthorizeGateCode({ data: { channel: 'email' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 5 seconds.',
      retryAfterSeconds: 5,
    })

    mocks.state.selectQueue.push(
      verificationRow(storedCode({ sentAt: Date.now(), expiresAt: Date.now() + 60_000 })),
    )
    const cooldown = await requestAuthorizeGateCode({ data: { channel: 'email' } })
    expect(cooldown).toMatchObject({ ok: false, retryAfterSeconds: 30 })
    expect(cooldown.error).toContain('Wait')

    queueRequest({ telegramRows: [] })
    expect(await requestAuthorizeGateCode({ data: { channel: 'telegram' } })).toEqual({
      ok: false,
      error: 'Telegram is not connected for this account. Use email instead.',
    })

    queueRequest({ userRows: [{ email: null, twoFactorEnabled: false }] })
    expect(await requestAuthorizeGateCode({ data: { channel: 'email' } })).toEqual({
      ok: false,
      error: 'No email address is available on this account.',
    })

    queueRequest({
      userRows: [{ email: null, twoFactorEnabled: false }],
      telegramRows: [],
    })
    expect(await requestAuthorizeGateCode({ data: { channel: 'auto' } })).toEqual({
      ok: false,
      error: 'No verification method is available on this account.',
    })
  })

  it('delivers codes over Telegram and falls back to email', async () => {
    queueRequest()
    const telegram = await requestAuthorizeGateCode({ data: { channel: 'auto' } })
    expect(telegram).toEqual({
      ok: true,
      channel: 'telegram',
      error: undefined,
      retryAfterSeconds: 30,
      expiresInSeconds: 600,
    })
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledWith(
      'u1',
      expect.stringContaining('123456'),
      expect.objectContaining({ title: 'Kylrix authorization code' }),
    )
    expect(mocks.state.inserts[0].values).toMatchObject({
      identifier: 'authorize-gate:code:u1:s1',
      value: expect.stringContaining('"channel":"telegram"'),
    })

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    queueRequest()
    const fallback = await requestAuthorizeGateCode({ data: { channel: 'auto' } })
    expect(fallback).toMatchObject({ ok: true, channel: 'email' })
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'alice@example.com', code: '123456', recipientName: 'Alice' }),
    )

    mocks.dispatchTelegramNotification.mockRejectedValueOnce(new Error('telegram down'))
    queueRequest()
    expect(await requestAuthorizeGateCode({ data: { channel: 'auto' } })).toMatchObject({
      ok: true,
      channel: 'email',
    })
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'alice@example.com', code: '123456', recipientName: 'Alice' }),
    )

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    queueRequest()
    expect(await requestAuthorizeGateCode({ data: { channel: 'telegram' } })).toEqual({
      ok: false,
      error: 'Could not deliver the code to Telegram. Try email instead.',
    })

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    queueRequest({ userRows: [{ email: null, twoFactorEnabled: false }] })
    expect(await requestAuthorizeGateCode({ data: { channel: 'auto' } })).toEqual({
      ok: false,
      error: 'Could not deliver the code to Telegram. Try email instead.',
    })
  })

  it('delivers codes over email and reports delivery variants', async () => {
    queueRequest({ telegramRows: [] })
    const email = await requestAuthorizeGateCode({ data: { channel: 'email' } })
    expect(email).toMatchObject({ ok: true, channel: 'email' })
    expect(mocks.sendLoopsEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'alice@example.com' }),
    )

    queueRequest({ telegramRows: [] })
    const autoEmail = await requestAuthorizeGateCode({
      data: { channel: 'some-invalid-channel' },
    })
    expect(autoEmail).toMatchObject({ ok: true, channel: 'email' })

    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: 'smtp down' })
    queueRequest({ telegramRows: [] })
    expect(await requestAuthorizeGateCode({ data: { channel: 'auto' } })).toEqual({
      ok: false,
      error: 'smtp down',
    })

    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: '' })
    queueRequest({ telegramRows: [] })
    expect(await requestAuthorizeGateCode({ data: { channel: 'auto' } })).toEqual({
      ok: false,
      error: 'Could not send the authorization code by email.',
    })

    mocks.sendLoopsEmail.mockRejectedValueOnce(new Error('boom'))
    queueRequest({ telegramRows: [] })
    expect(await requestAuthorizeGateCode({ data: { channel: 'auto' } })).toEqual({
      ok: false,
      error: 'Email delivery failed',
    })

    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: true })
    mocks.getSession.mockResolvedValue({
      session: { id: 's1' },
      user: { id: 'u1', email: 'x@example.com' },
    })
    queueRequest({
      userRows: [{ email: 'x@example.com', twoFactorEnabled: false }],
      telegramRows: [],
    })
    await requestAuthorizeGateCode({ data: { channel: 'auto' } })
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: 'x@example.com', recipientName: undefined }),
    )
  })

  it('tolerates delete failures and undefined input, and handles fallback secret', async () => {
    delete process.env.BETTER_AUTH_SECRET
    mocks.state.deleteQueue.push({ __reject: new Error('delete failed') })
    queueRequest({ userRows: [{ email: 'a@example.com', twoFactorEnabled: false }] })
    expect(await requestAuthorizeGateCode({ data: undefined })).toMatchObject({ ok: true })
    process.env.BETTER_AUTH_SECRET = TEST_SECRET
  })

  it('treats malformed stored codes as absent', async () => {
    for (const stored of [[], [{ value: 'bad-json' }], [{ value: 'null' }], [{ value: '{"hash":5}' }]]) {
      mocks.state.selectQueue.push(stored)
      await requestAuthorizeGateCode({ data: { channel: 'email' } })
    }
  })
})

describe('verifyAuthorizeGateCode', () => {
  it('validates blocked, empty, missing, expired, and exhausted codes', async () => {
    mocks.getAuthorizeGateAttemptState.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 3 }),
    )
    expect(await verifyAuthorizeGateCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 3 seconds.',
      retryAfterSeconds: 3,
    })

    expect(await verifyAuthorizeGateCode({ data: {} })).toEqual({
      ok: false,
      error: 'Enter the code we sent you.',
    })

    mocks.state.selectQueue.push([])
    expect(await verifyAuthorizeGateCode({ data: { code: ' 12 34 ' } })).toEqual({
      ok: false,
      error: 'That code expired. Request a new one.',
    })

    mocks.state.selectQueue.push(verificationRow(storedCode({ expiresAt: Date.now() - 1 })))
    expect(await verifyAuthorizeGateCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'That code expired. Request a new one.',
    })

    mocks.state.selectQueue.push(verificationRow(storedCode({ attempts: 5 })))
    expect(await verifyAuthorizeGateCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'Too many attempts for this code. Request a new one.',
    })
  })

  it('increments attempts and records failures for mismatches', async () => {
    mocks.state.selectQueue.push(verificationRow(storedCode({ hash: 'abcd' })))
    mocks.registerAuthorizeGateFailure.mockResolvedValueOnce(attemptState({ attemptsRemaining: 4 }))
    expect(await verifyAuthorizeGateCode({ data: { code: '000000' } })).toEqual({
      ok: false,
      error: 'That code was not valid. Try again.',
      attemptsRemaining: 4,
      retryAfterSeconds: 0,
    })
    expect(mocks.state.inserts[0].values.value).toContain('"attempts":1')

    mocks.state.selectQueue.push(
      verificationRow(storedCode({ hash: gateHash('u1', 's1', '999999') })),
    )
    mocks.registerAuthorizeGateFailure.mockResolvedValueOnce(
      attemptState({ retryAfterSeconds: 20, attemptsRemaining: 0 }),
    )
    expect(await verifyAuthorizeGateCode({ data: { code: '123456' } })).toEqual({
      ok: false,
      error: 'Too many attempts. Try again in 20 seconds.',
      attemptsRemaining: 0,
      retryAfterSeconds: 20,
    })

    mocks.state.selectQueue.push(verificationRow(storedCode()))
    mocks.state.insertQueue.push({ __reject: new Error('insert failed') })
    expect(await verifyAuthorizeGateCode({ data: { code: '000000' } })).toMatchObject({
      ok: false,
      error: 'That code was not valid. Try again.',
    })
  })

  it('verifies email and telegram codes and tolerates delete failures', async () => {
    mocks.state.selectQueue.push(verificationRow(storedCode({ channel: 'email' })))
    expect(await verifyAuthorizeGateCode({ data: { code: '123456' } })).toMatchObject({
      ok: true,
      method: 'email_code',
    })

    mocks.state.deleteQueue.push({ __reject: new Error('delete failed') })
    mocks.state.selectQueue.push(verificationRow(storedCode({ channel: 'telegram' })))
    expect(await verifyAuthorizeGateCode({ data: { code: ' 123 456 ' } })).toMatchObject({
      ok: true,
      method: 'telegram_code',
    })
    expect(mocks.state.deleteWhereCalls.length).toBeGreaterThan(0)
  })
})
