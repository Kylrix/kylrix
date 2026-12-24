import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as nodeCrypto from 'node:crypto'

const mocks = vi.hoisted(() => ({
  rowsQueue: [] as unknown[][],
  select: vi.fn(),
  schema: {
    account: { password: { col: 'password' }, userId: { col: 'userId' }, providerId: { col: 'providerId' } },
    keychain: {
      encryptedPayload: { col: 'encryptedPayload' },
      nonce: { col: 'nonce' },
      metadata: { col: 'metadata' },
      userId: { col: 'userId' },
      type: { col: 'type' },
    },
    user: { id: { col: 'id' }, email: { col: 'email' } },
  },
  policy: {
    emailPasswordSignup: true,
    emailPasswordSignin: false,
    passkeySignup: true,
    passwordless: false,
  },
  getAuthMethodPolicy: vi.fn(),
  trustedClientIpFromHeaders: vi.fn(),
  getRequestHeaders: vi.fn(),
  ip: '1.2.3.4',
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (ctx: { data: unknown }) => unknown) => (options?: { data?: unknown }) =>
        handler({
          data: validate(options && 'data' in options ? options.data : undefined),
        }),
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
    op: 'sql',
    strings,
    values,
  })),
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
}))
vi.mock('./auth-policy', () => ({
  getAuthMethodPolicy: mocks.getAuthMethodPolicy,
}))
vi.mock('./client-ip', () => ({
  trustedClientIpFromHeaders: mocks.trustedClientIpFromHeaders,
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

let mod: typeof import('./auth-status')

function selectChain(rows: unknown[]) {
  const thenable = {
    limit: vi.fn(async () => rows),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  }
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => thenable),
    })),
  }
}

function fingerprint(credentialHash: string, encryptedPayload: string, nonce: string | null) {
  return nodeCrypto
    .createHash('sha256')
    .update(`${credentialHash}\u0000${encryptedPayload}\u0000${nonce || ''}`)
    .digest('hex')
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.rowsQueue = []
  mocks.ip = '1.2.3.4'
  mocks.getAuthMethodPolicy.mockReturnValue(mocks.policy)
  mocks.trustedClientIpFromHeaders.mockImplementation(() => mocks.ip)
  mocks.getRequestHeaders.mockReturnValue({})
  mocks.select.mockImplementation(() => selectChain(mocks.rowsQueue.shift() ?? []))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.resetModules()
  mod = await import('./auth-status')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('getMasterpassSyncStatus', () => {
  it('handles missing credentials and empty vaults', async () => {
    mocks.rowsQueue.push([], [{ encryptedPayload: 'enc', nonce: null, metadata: null }])
    await expect(mod.getMasterpassSyncStatus('user-1')).resolves.toEqual({
      hasVault: true,
      hasCredential: false,
      synced: false,
    })

    mocks.rowsQueue.push([{ password: 'hash' }], [])
    await expect(mod.getMasterpassSyncStatus('user-1')).resolves.toEqual({
      hasVault: false,
      hasCredential: true,
      synced: false,
    })
  })

  it('matches metadata fingerprints across object and JSON formats', async () => {
    const credentialHash = 'credential-hash'
    const good = fingerprint(credentialHash, 'enc-ok', 'nonce-ok')
    mocks.rowsQueue.push(
      [{ password: credentialHash }],
      [
        { encryptedPayload: '', nonce: null, metadata: null },
        { encryptedPayload: 'enc-null-meta', nonce: null, metadata: null },
        { encryptedPayload: 'enc-bad-json', nonce: null, metadata: 'not-json' },
        { encryptedPayload: 'enc-array', nonce: null, metadata: '[]' },
        { encryptedPayload: 'enc-number', nonce: null, metadata: '42' },
        {
          encryptedPayload: 'enc-num-fp',
          nonce: null,
          metadata: { authSync: { fingerprint: 123 } },
        },
        {
          encryptedPayload: 'enc-wrong',
          nonce: null,
          metadata: { authSync: { fingerprint: 'wrong' } },
        },
        {
          encryptedPayload: 'enc-ok',
          nonce: 'nonce-ok',
          metadata: JSON.stringify({ authSync: { fingerprint: good } }),
        },
      ],
    )
    await expect(mod.getMasterpassSyncStatus('user-1')).resolves.toEqual({
      hasVault: true,
      hasCredential: true,
      synced: true,
    })

    mocks.rowsQueue.push(
      [{ password: credentialHash }],
      [
        { encryptedPayload: 'enc', nonce: null, metadata: { authSync: null } },
        { encryptedPayload: 'enc', nonce: null, metadata: { authSync: { fingerprint: 'other' } } },
      ],
    )
    await expect(mod.getMasterpassSyncStatus('user-1')).resolves.toMatchObject({
      synced: false,
    })
  })
})

describe('checkEmailAuthStatus', () => {
  it('validates and reports policy flags with existing and missing users', async () => {
    await expect(mod.checkEmailAuthStatus({ data: { email: '   ' } })).resolves.toEqual({
      success: false,
      error: 'Email is required',
      exists: false,
      ...mocks.policy,
    })
    await expect(
      mod.checkEmailAuthStatus({ data: { email: null as never } }),
    ).resolves.toEqual({
      success: false,
      error: 'Email is required',
      exists: false,
      ...mocks.policy,
    })

    mocks.rowsQueue.push([{ id: 'user-1' }])
    await expect(
      mod.checkEmailAuthStatus({ data: { email: ' User@Example.com ' } }),
    ).resolves.toEqual({
      success: true,
      exists: true,
      ...mocks.policy,
    })

    await expect(
      mod.checkEmailAuthStatus({ data: { email: 'missing@example.com' } }),
    ).resolves.toEqual({
      success: true,
      exists: false,
      ...mocks.policy,
    })
  })

  it('handles database failures safely', async () => {
    mocks.select.mockImplementationOnce(() => {
      throw new Error('db down')
    })
    await expect(
      mod.checkEmailAuthStatus({ data: { email: 'user@example.com' } }),
    ).resolves.toEqual({
      success: false,
      error: 'Could not check that email',
      exists: false,
      ...mocks.policy,
    })
    expect(console.error).toHaveBeenCalledWith('Error checking email auth status')
  })

  it('throttles repeated attempts per email and resets after the window', async () => {
    for (let i = 0; i < 10; i += 1) {
      mocks.ip = `10.0.0.${i}`
      const result = await mod.checkEmailAuthStatus({ data: { email: 'same@example.com' } })
      expect(result.success).toBe(true)
    }
    mocks.ip = '10.0.0.99'
    await expect(
      mod.checkEmailAuthStatus({ data: { email: ' SAME@example.com ' } }),
    ).resolves.toMatchObject({
      success: false,
      error: 'Too many attempts. Wait a minute and try again.',
    })

    vi.advanceTimersByTime(60_000)
    mocks.ip = '10.0.0.100'
    await expect(
      mod.checkEmailAuthStatus({ data: { email: 'same@example.com' } }),
    ).resolves.toMatchObject({ success: true })
  })

  it('prunes expired and excess throttle entries when the map grows past 10000', async () => {
    for (let i = 0; i < 5000; i += 1) {
      mocks.ip = `2001:db8::${i}`
      await expect(
        mod.checkEmailAuthStatus({ data: { email: `bulk${i}@example.com` } }),
      ).resolves.toMatchObject({ success: true })
    }

    mocks.ip = '2001:db8::fresh'
    await expect(
      mod.checkEmailAuthStatus({ data: { email: 'fresh@example.com' } }),
    ).resolves.toMatchObject({ success: true })

    vi.advanceTimersByTime(60_001)
    mocks.ip = '2001:db8::late'
    await expect(
      mod.checkEmailAuthStatus({ data: { email: 'late@example.com' } }),
    ).resolves.toMatchObject({ success: true })
  }, 30_000)

  it('throttles repeated attempts per IP', async () => {
    mocks.ip = '192.0.2.10'
    for (let i = 0; i < 30; i += 1) {
      const result = await mod.checkEmailAuthStatus({
        data: { email: `person${i}@example.com` },
      })
      expect(result.success).toBe(true)
    }
    await expect(
      mod.checkEmailAuthStatus({ data: { email: 'person31@example.com' } }),
    ).resolves.toMatchObject({
      success: false,
      error: 'Too many attempts. Wait a minute and try again.',
    })
  })
})
