import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
    selectQueue: [] as unknown[],
    insertQueue: [] as unknown[],
    updateQueue: [] as unknown[],
    deleteQueue: [] as unknown[],
    inserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
    deletes: [] as unknown[],
  }
  const resolveEntry = (entry: unknown) =>
    entry && typeof entry === 'object' && '__reject' in entry
      ? Promise.reject((entry as { __reject: unknown }).__reject)
      : Promise.resolve(entry)

  function makeChain(table: unknown, getEntry: () => unknown) {
    const chain: Record<string, any> = {
      __table: table,
      from() {
        return chain
      },
      where() {
        return chain
      },
      limit() {
        return chain
      },
      returning() {
        return chain
      },
      onConflictDoNothing() {
        return chain
      },
      set(values: Record<string, unknown>) {
        state.updates.push({ table, values })
        return chain
      },
      values(values: Record<string, unknown>) {
        state.inserts.push({ table, values })
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return resolveEntry(getEntry()).catch(onRejected)
      },
    }
    return chain
  }

  let idCounter = 0
  return {
    state,
    parsedMeta: (overrides: Record<string, unknown> = {}) => ({
      credentialId: null,
      publicKey: null,
      counter: 0,
      transports: [] as string[],
      authPasskey: true,
      rpId: null,
      prf: false,
      name: null,
      created: null,
      deviceType: null,
      backedUp: null,
      aaguid: null,
      ...overrides,
    }),
    createSelect: () =>
      makeChain(
        'select',
        () => (state.selectQueue.length > 0 ? state.selectQueue.shift() : []),
      ),
    createInsert: (table: unknown) => {
      const chain = makeChain(
        table,
        () => (state.insertQueue.length > 0 ? state.insertQueue.shift() : undefined),
      )
      return chain
    },
    createUpdate: (table: unknown) => {
      const chain = makeChain(
        table,
        () => (state.updateQueue.length > 0 ? state.updateQueue.shift() : undefined),
      )
      return chain
    },
    createDelete: (table: unknown) => {
      const chain = makeChain(
        table,
        () => (state.deleteQueue.length > 0 ? state.deleteQueue.shift() : undefined),
      )
      chain.where = (...args: unknown[]) => {
        state.deletes.push({ table, args })
        return chain
      }
      return chain
    },
    ulid: vi.fn(() => `ulid-${++idCounter}`),
    getRequestHeaders: vi.fn(),
    setCookie: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    schema: {
      keychain: table('keychain'),
      passkey: table('passkey'),
      user: table('user'),
    },
    getSession: vi.fn(),
    getContext: vi.fn(),
    createSession: vi.fn(),
    isUserLocked: vi.fn(),
    parsePasskeyMeta: vi.fn(),
    trustedClientIpFromHeaders: vi.fn(),
    generateAuthenticationOptions: vi.fn(),
    verifyRegistrationResponse: vi.fn(),
    verifyAuthenticationResponse: vi.fn(),
    burnChallenge: vi.fn(),
    createChallengeToken: vi.fn((challenge: string) => `token:${challenge}`),
    parseTransportList: vi.fn((value: unknown) => {
      if (Array.isArray(value)) {
        return value
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      }
      if (typeof value === 'string') {
        return value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      }
      return []
    }),
    passkeySecret: vi.fn(() => 'fallback-secret'),
    resolveOrigin: vi.fn(() => ({ rpID: 'localhost', origin: 'http://localhost:3000' })),
    updateKeychainPasskeyMetadata: vi.fn(),
    verifyChallengeToken: vi.fn(),
    consoleWarn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
    consoleError: vi.spyOn(console, 'error').mockImplementation(() => {}),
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
  setCookie: mocks.setCookie,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  inArray: mocks.inArray,
}))
vi.mock('@simplewebauthn/server', () => ({
  generateAuthenticationOptions: mocks.generateAuthenticationOptions,
  verifyRegistrationResponse: mocks.verifyRegistrationResponse,
  verifyAuthenticationResponse: mocks.verifyAuthenticationResponse,
}))
vi.mock('./auth', () => ({
  auth: {
    api: { getSession: mocks.getSession },
    get $context() {
      return mocks.getContext()
    },
  },
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    insert: vi.fn((table: unknown) => mocks.createInsert(table)),
    update: vi.fn((table: unknown) => mocks.createUpdate(table)),
    delete: vi.fn((table: unknown) => mocks.createDelete(table)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))
vi.mock('../lib/passkey-webauthn-options', () => ({
  parsePasskeyMeta: mocks.parsePasskeyMeta,
}))
vi.mock('./client-ip', () => ({
  trustedClientIpFromHeaders: mocks.trustedClientIpFromHeaders,
}))
vi.mock('./passkey-core', () => ({
  burnChallenge: mocks.burnChallenge,
  CHALLENGE_TTL_MS: 300_000,
  createChallengeToken: mocks.createChallengeToken,
  parseTransportList: mocks.parseTransportList,
  passkeySecret: mocks.passkeySecret,
  resolveOrigin: mocks.resolveOrigin,
  updateKeychainPasskeyMetadata: mocks.updateKeychainPasskeyMetadata,
  verifyChallengeToken: mocks.verifyChallengeToken,
}))

import {
  deletePasskey as deletePasskeyRaw,
  getPasskeyLoginOptions as getPasskeyLoginOptionsRaw,
  getPasskeyLoginStrategy as getPasskeyLoginStrategyRaw,
  listPasskeys as listPasskeysRaw,
  registerPasskey as registerPasskeyRaw,
  updatePasskey as updatePasskeyRaw,
  verifyPasskeyLogin as verifyPasskeyLoginRaw,
} from './passkeys'

const listPasskeys = (input?: any): Promise<any> => (listPasskeysRaw as any)(input)
const registerPasskey = (input?: any): Promise<any> => (registerPasskeyRaw as any)(input)
const updatePasskey = (input?: any): Promise<any> => (updatePasskeyRaw as any)(input)
const deletePasskey = (input?: any): Promise<any> => (deletePasskeyRaw as any)(input)
const getPasskeyLoginStrategy = (input?: any): Promise<any> =>
  (getPasskeyLoginStrategyRaw as any)(input)
const getPasskeyLoginOptions = (input?: any): Promise<any> =>
  (getPasskeyLoginOptionsRaw as any)(input)
const verifyPasskeyLogin = (input?: any): Promise<any> => (verifyPasskeyLoginRaw as any)(input)

const meta = mocks.parsedMeta

function keychainRow(overrides: Record<string, unknown> = {}) {
  const parsed = overrides.__parsed ?? meta({ credentialId: 'cred-1' })
  return {
    id: 'kc-1',
    userId: 'user-1',
    account: 'passkey',
    type: 'passkey',
    encryptedPayload: 'wrapped-key',
    nonce: 'nonce-1',
    metadata: '{}',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    __parsed: parsed,
    ...overrides,
  }
}

function baRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ba-1',
    userId: 'user-1',
    credentialID: 'cred-1',
    publicKey: Buffer.from('public-key').toString('base64'),
    counter: 1,
    transports: 'internal',
    name: 'Laptop',
    deviceType: 'singleDevice',
    backedUp: false,
    aaguid: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function registrationResponse(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cred-1',
    response: { transports: ['internal'] },
    ...overrides,
  }
}

function validRegisterInput(overrides: Record<string, unknown> = {}): any {
  return {
    registrationResponse: registrationResponse(),
    expectedChallenge: 'challenge-1',
    name: 'Laptop',
    wrappedKey: Buffer.alloc(64, 1).toString('base64'),
    useForLogin: true,
    prf: true,
    ...overrides,
  }
}

function verifiedRegistration(
  regInfo: Record<string, unknown> = {
    credential: {
      id: 'cred-1',
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
    },
    credentialDeviceType: 'multiDevice',
    credentialBackedUp: true,
    aaguid: 'aaguid-1',
  },
) {
  return { verified: true, registrationInfo: regInfo }
}

function defaultContext(overrides: Record<string, unknown> = {}) {
  return {
    secret: 'context-secret',
    internalAdapter: { createSession: mocks.createSession },
    authCookies: {
      sessionToken: { name: 'better-auth.session_token', attributes: {} },
    },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.selectQueue.length = 0
  mocks.state.insertQueue.length = 0
  mocks.state.updateQueue.length = 0
  mocks.state.deleteQueue.length = 0
  mocks.state.inserts.length = 0
  mocks.state.updates.length = 0
  mocks.state.deletes.length = 0
  mocks.getSession.mockReset()
  mocks.getContext.mockReset()
  mocks.createSession.mockReset()
  mocks.isUserLocked.mockReset()
  mocks.parsePasskeyMeta.mockReset()
  mocks.parsePasskeyMeta.mockImplementation(
    (row: any) => row?.__parsed ?? meta({ credentialId: row?.credentialId ?? null }),
  )
  mocks.trustedClientIpFromHeaders.mockReset()
  mocks.trustedClientIpFromHeaders.mockImplementation(
    (headers: Headers) => headers.get('x-ip') ?? 'ip-default',
  )
  mocks.generateAuthenticationOptions.mockReset()
  mocks.generateAuthenticationOptions.mockResolvedValue({ challenge: 'auth-challenge' })
  mocks.verifyRegistrationResponse.mockReset()
  mocks.verifyRegistrationResponse.mockResolvedValue(verifiedRegistration())
  mocks.verifyAuthenticationResponse.mockReset()
  mocks.verifyAuthenticationResponse.mockResolvedValue({
    verified: true,
    authenticationInfo: { newCounter: 5 },
  })
  mocks.burnChallenge.mockReset()
  mocks.burnChallenge.mockResolvedValue(true)
  mocks.createChallengeToken.mockReset()
  mocks.createChallengeToken.mockImplementation((challenge: string) => `token:${challenge}`)
  mocks.parseTransportList.mockReset()
  mocks.parseTransportList.mockImplementation((value: unknown) => {
    if (Array.isArray(value)) {
      return value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    }
    if (typeof value === 'string') {
      return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    }
    return []
  })
  mocks.passkeySecret.mockReset()
  mocks.passkeySecret.mockReturnValue('fallback-secret')
  mocks.resolveOrigin.mockReset()
  mocks.resolveOrigin.mockReturnValue({ rpID: 'localhost', origin: 'http://localhost:3000' })
  mocks.updateKeychainPasskeyMetadata.mockReset()
  mocks.updateKeychainPasskeyMetadata.mockReturnValue({
    nonce: 'next-nonce',
    metadata: 'next-meta',
    updatedAt: 'next-updated',
  })
  mocks.verifyChallengeToken.mockReset()
  mocks.verifyChallengeToken.mockReturnValue({
    valid: true,
    challenge: 'auth-challenge',
    expiresAt: Date.now() + 60_000,
  })
  mocks.getRequestHeaders.mockReset()
  mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': 'ip-default' }))
  mocks.getContext.mockReset()
  mocks.getContext.mockResolvedValue(defaultContext())
  mocks.createSession.mockReset()
  mocks.createSession.mockResolvedValue({ token: 'session-token' })
  mocks.isUserLocked.mockReset()
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.consoleWarn.mockClear()
  mocks.consoleError.mockClear()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('listPasskeys', () => {
  it('returns an empty list when signed out', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await listPasskeys()).toEqual([])
  })

  it('merges keychain and better-auth passkeys with fallbacks and sorting', async () => {
    mocks.state.selectQueue.push([
      keychainRow({
        id: 'kc-full',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        __parsed: meta({
          credentialId: 'cred-full',
          publicKey: 'pk',
          counter: 3,
          transports: [],
          authPasskey: true,
          rpId: 'localhost',
          prf: true,
          name: 'Keychain name',
          created: '2026-01-03T00:00:00.000Z',
          deviceType: 'multiDevice',
          backedUp: true,
          aaguid: 'aaguid-full',
        }),
      }),
      keychainRow({
        id: 'kc-fallback',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        __parsed: meta({
          credentialId: 'cred-fallback',
          counter: 2,
          transports: ['usb'],
          name: null,
          created: null,
          deviceType: null,
          backedUp: null,
          aaguid: null,
        }),
      }),
      keychainRow({
        id: 'kc-date-fallback',
        createdAt: '2026-01-01T00:00:00.000Z',
        __parsed: meta({
          credentialId: 'cred-date',
          created: null,
        }),
      }),
      keychainRow({
        id: 'kc-ba-date',
        createdAt: new Date('invalid'),
        __parsed: meta({
          credentialId: 'cred-ba-date',
          created: null,
        }),
      }),
      keychainRow({
        id: 'kc-no-cred',
        __parsed: meta({ credentialId: null }),
      }),
    ])
    mocks.state.selectQueue.push([
      baRow({
        id: 'ba-full',
        credentialID: 'cred-full',
        counter: 5,
        transports: 'usb, nfc',
        name: 'BA name',
        deviceType: 'singleDevice',
        backedUp: false,
        aaguid: 'aaguid-ba',
        createdAt: new Date('2026-01-04T00:00:00.000Z'),
      }),
      baRow({
        id: 'ba-fallback',
        credentialID: 'cred-fallback',
        counter: 'not-a-number',
        transports: 'ble',
        name: 'BA fallback',
        createdAt: 'bad',
      }),
      baRow({
        id: 'ba-date',
        credentialID: 'cred-ba-date',
        createdAt: new Date('2026-01-05T00:00:00.000Z'),
      }),
      baRow({ id: 'ba-null-cred', credentialID: null, createdAt: null }),
    ])

    const result = await listPasskeys()
    expect(result.map((row: any) => row.credentialId)).toEqual([
      'cred-ba-date',
      'cred-full',
      'cred-fallback',
      'cred-date',
    ])
    expect(result.find((row: any) => row.credentialId === 'cred-full')).toMatchObject({
      keychainId: 'kc-full',
      betterAuthId: 'ba-full',
      name: 'Keychain name',
      transports: ['usb', 'nfc'],
      counter: 5,
      deviceType: 'multiDevice',
      backedUp: true,
      aaguid: 'aaguid-full',
      createdAt: '2026-01-03T00:00:00.000Z',
      authPasskey: true,
      hasLogin: true,
      hasVaultKey: true,
    })
    expect(result.find((row: any) => row.credentialId === 'cred-fallback')).toMatchObject({
      name: 'BA fallback',
      transports: ['usb'],
      counter: 2,
      createdAt: '2026-01-02T00:00:00.000Z',
      betterAuthId: 'ba-fallback',
    })
    expect(result.find((row: any) => row.credentialId === 'cred-date')).toMatchObject({
      betterAuthId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(result.find((row: any) => row.credentialId === 'cred-ba-date')).toMatchObject({
      keychainId: 'kc-ba-date',
      betterAuthId: 'ba-date',
      createdAt: '2026-01-05T00:00:00.000Z',
    })
  })

  it('adds better-auth-only passkeys and defaults missing optional fields', async () => {
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([
      baRow({
        id: 'ba-only',
        credentialID: 'cred-only',
        name: null,
        transports: null,
        counter: null,
        deviceType: null,
        backedUp: null,
        aaguid: null,
        createdAt: null,
      }),
      baRow({ id: 'ba-empty-cred', credentialID: '' }),
    ])

    const result = await listPasskeys()
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      credentialId: 'cred-only',
      keychainId: null,
      betterAuthId: 'ba-only',
      name: null,
      transports: [],
      authPasskey: true,
      hasVaultKey: false,
      hasLogin: true,
      rpId: null,
      prf: false,
      counter: 0,
      deviceType: null,
      backedUp: null,
      aaguid: null,
      createdAt: null,
    })
  })

  it('sorts entries with invalid or missing timestamps as epoch', async () => {
    mocks.state.selectQueue.push([
      keychainRow({
        __parsed: meta({ credentialId: 'cred-invalid-a', created: 'not-a-date' }),
      }),
      keychainRow({
        createdAt: new Date('invalid'),
        __parsed: meta({ credentialId: 'cred-missing', created: null }),
      }),
      keychainRow({
        __parsed: meta({ credentialId: 'cred-invalid-b', created: 'also-bad' }),
      }),
    ])
    mocks.state.selectQueue.push([])
    const result = await listPasskeys()
    expect(result).toHaveLength(3)
  })

  it('falls back to better auth createdAt and null timestamps', async () => {
    mocks.state.selectQueue.push([
      keychainRow({
        createdAt: new Date('invalid'),
        __parsed: meta({ credentialId: 'cred-ba-fallback', created: null }),
      }),
    ])
    mocks.state.selectQueue.push([
      baRow({
        credentialID: 'cred-ba-fallback',
        createdAt: '2026-02-01T00:00:00.000Z',
      }),
    ])
    const withBa = await listPasskeys()
    expect(withBa[0].createdAt).toBe('2026-02-01T00:00:00.000Z')

    mocks.state.selectQueue.push([
      keychainRow({
        createdAt: new Date('invalid'),
        __parsed: meta({ credentialId: 'cred-no-ba', created: null }),
      }),
    ])
    mocks.state.selectQueue.push([])
    const withoutBa = await listPasskeys()
    expect(withoutBa[0].createdAt).toBeNull()
  })
})

describe('registerPasskey', () => {
  it('validates auth, payload, wrapped key, and prf', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'You must be signed in to add a passkey.',
    )

    await expect(
      registerPasskey(validRegisterInput({ registrationResponse: null })),
    ).rejects.toThrow('Invalid passkey registration response.')

    await expect(
      registerPasskey(validRegisterInput({ registrationResponse: [] })),
    ).rejects.toThrow('Invalid passkey registration response.')

    await expect(
      registerPasskey(validRegisterInput({ expectedChallenge: '  ' })),
    ).rejects.toThrow('Missing passkey registration challenge.')

    await expect(
      registerPasskey(validRegisterInput({ expectedChallenge: 42 })),
    ).rejects.toThrow('Missing passkey registration challenge.')

    await expect(registerPasskey(validRegisterInput({ name: 42 }))).rejects.toThrow(
      'Give the passkey a name.',
    )
    await expect(registerPasskey(validRegisterInput({ name: '   ' }))).rejects.toThrow(
      'Give the passkey a name.',
    )

    await expect(registerPasskey(validRegisterInput({ wrappedKey: '' }))).rejects.toThrow(
      'Missing vault key wrap for this passkey.',
    )
    await expect(registerPasskey(validRegisterInput({ wrappedKey: 42 }))).rejects.toThrow(
      'Missing vault key wrap for this passkey.',
    )

    await expect(registerPasskey(validRegisterInput({ prf: false }))).rejects.toThrow(
      'Passkeys must support PRF to unlock your vault. Refresh the page and try again.',
    )

    await expect(
      registerPasskey(validRegisterInput({ wrappedKey: Buffer.alloc(28).toString('base64') })),
    ).rejects.toThrow('Vault key wrap for this passkey is invalid.')

    await expect(
      registerPasskey(validRegisterInput({ wrappedKey: Buffer.alloc(513).toString('base64') })),
    ).rejects.toThrow('Vault key wrap for this passkey is invalid.')
  })

  it('normalizes url-safe base64 wrapped keys', async () => {
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    const wrapped = Buffer.alloc(64, 0xfb).toString('base64url')
    const result = await registerPasskey(
      validRegisterInput({
        wrappedKey: wrapped,
        useForLogin: false,
        hostname: ' app.example.com ',
        hostHeader: ' example.com ',
      }),
    )
    expect(result.success).toBe(true)
    const inserted = mocks.state.inserts[0].values
    expect(String(inserted.encryptedPayload)).not.toContain('-')
    expect(String(inserted.encryptedPayload)).not.toContain('_')
  })

  it('surfaces verification errors and unverified responses', async () => {
    mocks.verifyRegistrationResponse.mockRejectedValueOnce(new Error('bad attestation'))
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow('bad attestation')

    mocks.verifyRegistrationResponse.mockRejectedValueOnce('not an error')
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'Passkey registration could not be verified.',
    )

    mocks.verifyRegistrationResponse.mockResolvedValueOnce({ verified: false })
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'Passkey registration could not be verified.',
    )
  })

  it('rejects missing public keys and credential ids', async () => {
    mocks.verifyRegistrationResponse.mockResolvedValueOnce(
      verifiedRegistration({
        credential: { id: 'cred-1' },
        credentialPublicKey: new Uint8Array([]),
      }),
    )
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'Registration returned empty public key.',
    )

    mocks.verifyRegistrationResponse.mockResolvedValueOnce(
      verifiedRegistration({
        credential: { id: 'cred-1' },
        credentialPublicKey: new Uint8Array([9, 8]),
      }),
    )
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    const legacyKey = await registerPasskey(
      validRegisterInput({
        registrationResponse: registrationResponse({ id: undefined }),
        useForLogin: false,
      }),
    )
    expect(legacyKey.publicKey).toBe(Buffer.from([9, 8]).toString('base64'))

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.verifyRegistrationResponse.mockResolvedValueOnce(
      verifiedRegistration({
        credentialPublicKey: new Uint8Array([7]),
        credentialDeviceType: 'singleDevice',
      }),
    )
    const noCredentialObject = await registerPasskey(
      validRegisterInput({
        registrationResponse: registrationResponse({ id: 'cred-no-object' }),
        useForLogin: false,
      }),
    )
    expect(noCredentialObject.credentialId).toBe('cred-no-object')
    expect(noCredentialObject.publicKey).toBe(Buffer.from([7]).toString('base64'))

    mocks.verifyRegistrationResponse.mockResolvedValueOnce(
      verifiedRegistration({
        credential: { id: '   ', publicKey: new Uint8Array([1]) },
      }),
    )
    await expect(
      registerPasskey(validRegisterInput({ registrationResponse: { id: '   ' } })),
    ).rejects.toThrow('Registration returned no credential id.')
  })

  it('uses credential info defaults and rejects existing registrations', async () => {
    mocks.verifyRegistrationResponse.mockResolvedValueOnce(
      verifiedRegistration({
        credential: {
          id: 'cred-defaults',
          publicKey: new Uint8Array([1, 2]),
          counter: 'bad',
        },
        credentialDeviceType: '',
        credentialBackedUp: false,
        aaguid: '',
      }),
    )
    mocks.resolveOrigin.mockReturnValue({ rpID: 'example.test', origin: 'https://example.test' })
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([
      baRow({ id: 'ba-existing', userId: 'user-1', credentialID: 'cred-defaults' }),
    ])
    const result = await registerPasskey(
      validRegisterInput({
        registrationResponse: registrationResponse({
          id: 'cred-defaults',
          response: { transports: 'usb, nfc' },
        }),
        name: '  My Key  ',
        useForLogin: true,
      }),
    )
    expect(result).toMatchObject({
      success: true,
      credentialId: 'cred-defaults',
      counter: 0,
      deviceType: 'singleDevice',
      backedUp: false,
      aaguid: null,
      transports: ['usb', 'nfc'],
      authPasskey: true,
    })
    expect(mocks.verifyRegistrationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedOrigin: 'https://example.test',
        expectedRPID: 'example.test',
      }),
    )
    expect(mocks.state.inserts[0].values).toMatchObject({
      account: 'passkey',
      type: 'passkey',
      userId: 'user-1',
    })
    const keychainMeta = JSON.parse(String(mocks.state.inserts[0].values.metadata))
    expect(keychainMeta).toMatchObject({
      credentialId: 'cred-defaults',
      name: 'My Key',
      rpId: 'example.test',
      authPasskey: true,
      authPass: false,
      isBackup: false,
      deviceType: 'singleDevice',
      backedUp: false,
      aaguid: null,
    })
    expect(mocks.state.updates.some((u) => u.table === mocks.schema.passkey)).toBe(true)

    mocks.state.selectQueue.push([
      keychainRow({ __parsed: meta({ credentialId: 'cred-dupe' }) }),
    ])
    await expect(
      registerPasskey(
        validRegisterInput({
          registrationResponse: registrationResponse({ id: 'cred-dupe' }),
        }),
      ),
    ).rejects.toThrow('This passkey is already registered.')

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow({ userId: 'other-user', credentialID: 'cred-dupe' })])
    await expect(
      registerPasskey(
        validRegisterInput({
          registrationResponse: registrationResponse({ id: 'cred-dupe' }),
        }),
      ),
    ).rejects.toThrow('This passkey is already registered.')
  })

  it('rejects duplicate keychain entries with non-matching metadata fallback', async () => {
    mocks.state.selectQueue.push([
      keychainRow({ __parsed: meta({ credentialId: 'other' }) }),
    ])
    mocks.state.selectQueue.push([])
    const result = await registerPasskey(
      validRegisterInput({
        registrationResponse: registrationResponse({ id: 'cred-unique' }),
        useForLogin: false,
      }),
    )
    expect(result.credentialId).toBe('cred-unique')
  })

  it('handles keychain insert failures and pre-check duplicates', async () => {
    mocks.state.insertQueue.push({ __reject: new Error('disk full') })
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'Could not save the passkey. Please try again.',
    )

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow({ userId: 'someone-else', credentialID: 'cred-1' })])
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'This passkey is already registered.',
    )
    expect(mocks.state.deletes).toHaveLength(0)
  })

  it('rolls back keychain insert when mirror to better auth rejects', async () => {
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([
      baRow({ id: 'existing-ba', userId: 'someone-else', credentialID: 'cred-1' }),
    ])
    mocks.state.deleteQueue.push(undefined)
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'This passkey is already linked to another account.',
    )
    expect(mocks.state.deletes).toHaveLength(1)

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.insertQueue.push(undefined)
    mocks.state.insertQueue.push({ __reject: new Error('mirror insert failure') })
    mocks.state.deleteQueue.push(undefined)
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'Could not enable sign in for this passkey. Please try again.',
    )
    expect(mocks.state.deletes).toHaveLength(2)

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    mocks.state.insertQueue.push(undefined)
    mocks.state.insertQueue.push({ __reject: new Error('mirror insert failure') })
    mocks.state.deleteQueue.push({ __reject: new Error('rollback failure') })
    await expect(registerPasskey(validRegisterInput())).rejects.toThrow(
      'Could not enable sign in for this passkey. Please try again.',
    )
    expect(mocks.state.deletes).toHaveLength(3)
  })

  it('removes stale better auth row when registering without login', async () => {
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow({ id: 'own-ba', userId: 'user-1' })])
    mocks.state.deleteQueue.push(undefined)
    const result = await registerPasskey(validRegisterInput({ useForLogin: false }))
    expect(result.authPasskey).toBe(false)
    expect(mocks.state.deletes).toHaveLength(1)

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow({ id: 'own-ba', userId: 'user-1' })])
    mocks.state.deleteQueue.push({ __reject: new Error('delete failure') })
    const stillSucceeds = await registerPasskey(validRegisterInput({ useForLogin: false }))
    expect(stillSucceeds.success).toBe(true)
  })
})

describe('updatePasskey', () => {
  it('validates input and auth', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(updatePasskey({ credentialId: 'cred-1', name: 'New' })).rejects.toThrow(
      'Unauthorized',
    )

    await expect(updatePasskey({ credentialId: '   ', name: 'New' })).rejects.toThrow(
      'Missing passkey credential.',
    )
    await expect(
      updatePasskey({ credentialId: 42 as unknown as string, name: 'New' }),
    ).rejects.toThrow('Missing passkey credential.')

    await expect(updatePasskey({ credentialId: 'cred-1', name: '   ' })).rejects.toThrow(
      'Nothing to update for this passkey.',
    )

    await expect(updatePasskey({ credentialId: 'cred-1' })).rejects.toThrow(
      'Nothing to update for this passkey.',
    )
  })

  it('throws when no matching keychain or better auth row exists', async () => {
    mocks.state.selectQueue.push([keychainRow({ __parsed: meta({ credentialId: 'other' }) })])
    mocks.state.selectQueue.push([])
    await expect(updatePasskey({ credentialId: 'cred-missing', name: 'New' })).rejects.toThrow(
      'Passkey not found.',
    )
  })

  it('renames passkeys in keychain and better auth, including fallback', async () => {
    const row = keychainRow()
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.updateQueue.push(undefined)
    mocks.state.updateQueue.push(undefined)
    expect(
      await updatePasskey({ credentialId: 'cred-1', name: '  Renamed passkey  ' }),
    ).toEqual({ success: true })
    expect(mocks.updateKeychainPasskeyMetadata).toHaveBeenCalledWith(row, {
      name: 'Renamed passkey',
    })
    expect(row.nonce).toBe('next-nonce')
    expect(row.metadata).toBe('next-meta')
    expect(row.updatedAt).toBe('next-updated')
    expect(mocks.state.updates.map((u) => u.table)).toEqual([
      mocks.schema.keychain,
      mocks.schema.passkey,
    ])

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow({ credentialID: 'cred-ba-only' })])
    mocks.state.updateQueue.push(undefined)
    expect(
      await updatePasskey({ credentialId: 'cred-ba-only', name: 'BA rename' }),
    ).toEqual({ success: true })
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: mocks.schema.passkey,
      values: { name: 'BA rename' },
    })
  })

  it('rolls back keychain metadata when better auth rename fails', async () => {
    const row = keychainRow()
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.updateQueue.push(undefined)
    mocks.state.updateQueue.push({ __reject: new Error('rename failed') })
    mocks.state.updateQueue.push(undefined)
    await expect(
      updatePasskey({ credentialId: 'cred-1', name: 'Renamed' }),
    ).rejects.toThrow('Could not rename the passkey. Please try again.')
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: mocks.schema.keychain,
      values: {
        nonce: 'nonce-1',
        metadata: '{}',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    })
  })

  it('swallows rollback failures when rename rollback itself fails', async () => {
    const row = keychainRow()
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.updateQueue.push(undefined)
    mocks.state.updateQueue.push({ __reject: new Error('rename failed') })
    mocks.state.updateQueue.push({ __reject: new Error('rollback failed') })
    await expect(
      updatePasskey({ credentialId: 'cred-1', name: 'Renamed' }),
    ).rejects.toThrow('Could not rename the passkey. Please try again.')
  })

  it('enables login by mirroring keychain passkey metadata with counters', async () => {
    const row = keychainRow({
      __parsed: meta({
        credentialId: 'cred-1',
        publicKey: 'cHVibGlj',
        counter: 4,
        name: 'Laptop',
        deviceType: 'multiDevice',
        backedUp: true,
        transports: ['usb'],
        aaguid: 'aaguid-1',
      }),
    })
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([
      baRow({ counter: 'bad' }),
      baRow({ counter: 9 }),
    ])
    mocks.state.updateQueue.push(undefined) // keychain next
    mocks.state.selectQueue.push([]) // mirror select existing
    mocks.state.insertQueue.push(undefined) // mirror insert
    expect(await updatePasskey({ credentialId: 'cred-1', authPasskey: true })).toEqual({
      success: true,
    })
    expect(mocks.state.inserts.at(-1)).toMatchObject({
      table: mocks.schema.passkey,
      values: {
        credentialID: 'cred-1',
        userId: 'user-1',
        publicKey: 'cHVibGlj',
        counter: 9,
        name: 'Laptop',
        deviceType: 'multiDevice',
        backedUp: true,
        transports: 'usb',
        aaguid: 'aaguid-1',
      },
    })
  })

  it('updates an existing better auth mirror with fallback metadata', async () => {
    const row = keychainRow({
      __parsed: meta({
        credentialId: 'cred-1',
        publicKey: 'cHVibGlj',
        counter: 1,
        name: null,
        deviceType: null,
        backedUp: null,
        transports: [],
        aaguid: null,
      }),
    })
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([baRow({ id: 'own-ba', userId: 'user-1' })])
    mocks.state.updateQueue.push(undefined) // keychain next fields
    mocks.state.selectQueue.push([baRow({ id: 'own-ba', userId: 'user-1' })]) // mirror existing
    mocks.state.updateQueue.push(undefined) // mirror update
    expect(await updatePasskey({ credentialId: 'cred-1', authPasskey: true })).toEqual({
      success: true,
    })
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: mocks.schema.passkey,
      values: {
        name: null,
        publicKey: 'cHVibGlj',
        counter: 1,
        deviceType: 'singleDevice',
        backedUp: false,
        transports: '',
        aaguid: null,
      },
    })
  })

  it('enables login with empty fallback metadata and empty ba rows', async () => {
    const row = keychainRow({
      __parsed: meta({
        credentialId: 'cred-1',
        publicKey: 'cHVibGlj',
        counter: 2,
        name: null,
        deviceType: null,
        backedUp: null,
        transports: [],
        aaguid: null,
      }),
    })
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([])
    mocks.state.insertQueue.push(undefined)
    await updatePasskey({ credentialId: 'cred-1', authPasskey: true })
    expect(mocks.state.inserts.at(-1)?.values).toMatchObject({
      name: null,
      deviceType: 'singleDevice',
      backedUp: false,
      transports: '',
      aaguid: null,
    })
  })

  it('rejects enabling login without a public key and rolls back', async () => {
    const row = keychainRow({
      __parsed: meta({ credentialId: 'cred-1', publicKey: null }),
    })
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.updateQueue.push(undefined)
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: true })).rejects.toThrow(
      'This passkey is missing its public key. Please add it again.',
    )
    expect(mocks.state.updates.at(-1)).toMatchObject({
      table: mocks.schema.keychain,
      values: { nonce: 'nonce-1', metadata: '{}' },
    })

    mocks.state.selectQueue.push([keychainRow({
      __parsed: meta({ credentialId: 'cred-1', publicKey: null }),
    })])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.updateQueue.push({ __reject: new Error('rollback failed') })
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: true })).rejects.toThrow(
      'This passkey is missing its public key. Please add it again.',
    )
  })

  it('handles mirror errors when enabling login and rolls back', async () => {
    const row = keychainRow({
      __parsed: meta({ credentialId: 'cred-1', publicKey: 'cHVibGlj' }),
    })
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([baRow({ userId: 'different-user', credentialID: 'cred-1' })])
    mocks.state.updateQueue.push(undefined)
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: true })).rejects.toThrow(
      'This passkey is already linked to another account.',
    )

    const row2 = keychainRow({
      __parsed: meta({ credentialId: 'cred-1', publicKey: 'cHVibGlj' }),
    })
    mocks.state.selectQueue.push([row2])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([])
    mocks.state.insertQueue.push({ __reject: new Error('insert failed') })
    mocks.state.updateQueue.push(undefined)
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: true })).rejects.toThrow(
      'Could not enable sign in for this passkey. Please try again.',
    )

    const row3 = keychainRow({
      __parsed: meta({ credentialId: 'cred-1', publicKey: 'cHVibGlj' }),
    })
    mocks.state.selectQueue.push([row3])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([])
    mocks.state.insertQueue.push({ __reject: new Error('insert failed') })
    mocks.state.updateQueue.push({ __reject: new Error('rollback failed') })
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: true })).rejects.toThrow(
      'Could not enable sign in for this passkey. Please try again.',
    )
  })

  it('disables login in keychain and better auth, with rollback failure branch', async () => {
    const row = keychainRow()
    mocks.state.selectQueue.push([row])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.updateQueue.push(undefined)
    mocks.state.deleteQueue.push(undefined)
    expect(await updatePasskey({ credentialId: 'cred-1', authPasskey: false })).toEqual({
      success: true,
    })
    expect(mocks.state.deletes).toHaveLength(1)

    const row2 = keychainRow()
    mocks.state.selectQueue.push([row2])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.updateQueue.push(undefined)
    mocks.state.deleteQueue.push({ __reject: new Error('delete failed') })
    mocks.state.updateQueue.push(undefined)
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: false })).rejects.toThrow(
      'Could not update sign in for this passkey. Please try again.',
    )

    const row3 = keychainRow()
    mocks.state.selectQueue.push([row3])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.updateQueue.push(undefined)
    mocks.state.deleteQueue.push({ __reject: new Error('delete failed') })
    mocks.state.updateQueue.push({ __reject: new Error('rollback failed') })
    await expect(updatePasskey({ credentialId: 'cred-1', authPasskey: false })).rejects.toThrow(
      'Could not update sign in for this passkey. Please try again.',
    )
  })

  it('handles better-auth-only rows for authPasskey updates', async () => {
    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow()])
    mocks.state.deleteQueue.push(undefined)
    expect(await updatePasskey({ credentialId: 'cred-1', authPasskey: false })).toEqual({
      success: true,
    })

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([baRow()])
    expect(await updatePasskey({ credentialId: 'cred-1', authPasskey: true })).toEqual({
      success: true,
    })
  })
})

describe('deletePasskey', () => {
  it('validates auth and identifiers', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(deletePasskey({ credentialId: 'cred-1' })).rejects.toThrow('Unauthorized')
    await expect(deletePasskey({})).rejects.toThrow('Missing passkey identifier.')
    await expect(deletePasskey({ credentialId: '   ', keychainId: '  ' })).rejects.toThrow(
      'Missing passkey identifier.',
    )
  })

  it('deletes matching keychain rows and better auth passkeys', async () => {
    mocks.state.selectQueue.push([
      keychainRow({ id: 'kc-cred', __parsed: meta({ credentialId: 'cred-1' }) }),
      keychainRow({ id: 'kc-id', __parsed: meta({ credentialId: 'cred-id-only' }) }),
      keychainRow({ id: 'kc-match-both', __parsed: meta({ credentialId: 'cred-both' }) }),
      keychainRow({ id: 'kc-other', __parsed: meta({ credentialId: 'cred-other' }) }),
    ])
    expect(
      await deletePasskey({ credentialId: 'cred-1', keychainId: 'kc-id' }),
    ).toEqual({ success: true })
    expect(mocks.inArray).toHaveBeenCalledTimes(2)
    expect(mocks.state.deletes).toHaveLength(2)
  })

  it('deletes by keychain id when no credential id is supplied', async () => {
    mocks.state.selectQueue.push([
      keychainRow({ id: 'kc-only', __parsed: meta({ credentialId: null }) }),
    ])
    expect(await deletePasskey({ keychainId: 'kc-only' })).toEqual({ success: true })
    expect(mocks.state.deletes).toHaveLength(1)
    expect((mocks.state.deletes[0] as any).args[0]).toBeTruthy()
  })

  it('does nothing when no rows or credential ids match', async () => {
    mocks.state.selectQueue.push([])
    expect(await deletePasskey({ credentialId: 'cred-ghost' })).toEqual({ success: true })
    expect(mocks.state.deletes).toHaveLength(1)
    expect((mocks.state.deletes[0] as any).table).toBe(mocks.schema.passkey)
    expect(mocks.inArray).toHaveBeenCalledTimes(1)

    mocks.state.selectQueue.push([
      keychainRow({ id: 'kc-unmatched', __parsed: meta({ credentialId: 'other' }) }),
    ])
    expect(await deletePasskey({ keychainId: 'missing-id' })).toEqual({ success: true })
    expect(mocks.state.deletes).toHaveLength(1)
  })
})

describe('getPasskeyLoginStrategy', () => {
  it('reports native eligibility across keychain and better auth rows', async () => {
    mocks.state.selectQueue.push([
      { __parsed: meta({ credentialId: 'cred-eligible', authPasskey: true }) },
      { __parsed: meta({ credentialId: 'cred-eligible', authPasskey: false }) },
      { __parsed: meta({ credentialId: 'cred-disabled', authPasskey: false }) },
      { __parsed: meta({ credentialId: 'cred-disabled', authPasskey: false }) },
      { __parsed: meta({ credentialId: null }) },
    ])
    mocks.state.selectQueue.push([
      { credentialID: 'cred-eligible' },
      { credentialID: 'cred-disabled' },
      { credentialID: null },
    ])
    expect(await getPasskeyLoginStrategy()).toEqual({
      success: true,
      native: true,
      eligibleCount: 1,
      unmirroredCount: 0,
    })
  })

  it('reports unmirrored eligible passkeys when better auth lacks them', async () => {
    mocks.state.selectQueue.push([
      { __parsed: meta({ credentialId: 'cred-unmirrored', authPasskey: true }) },
      { __parsed: meta({ credentialId: 'cred-mirrored', authPasskey: false }) },
    ])
    mocks.state.selectQueue.push([{ credentialID: 'cred-mirrored' }])
    expect(await getPasskeyLoginStrategy({})).toEqual({
      success: true,
      native: false,
      eligibleCount: 1,
      unmirroredCount: 1,
    })

    mocks.state.selectQueue.push([])
    mocks.state.selectQueue.push([])
    expect(await getPasskeyLoginStrategy({})).toEqual({
      success: true,
      native: false,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
  })

  it('logs lookup errors and returns a failure result', async () => {
    mocks.state.selectQueue.push({ __reject: new Error('db down') })
    expect(await getPasskeyLoginStrategy()).toEqual({
      success: false,
      native: false,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    expect(mocks.consoleWarn).toHaveBeenCalledWith(
      '[passkeys] Passkey strategy lookup failed:',
      'db down',
    )

    mocks.state.selectQueue.push({ __reject: 'not an error' })
    expect(await getPasskeyLoginStrategy()).toEqual({
      success: false,
      native: false,
      eligibleCount: 0,
      unmirroredCount: 0,
    })
    expect(mocks.consoleWarn).toHaveBeenLastCalledWith(
      '[passkeys] Passkey strategy lookup failed:',
      'not an error',
    )
  })
})

describe('getPasskeyLoginOptions', () => {
  it('generates authentication options and a challenge token', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': '198.51.100.10' }))
    mocks.generateAuthenticationOptions.mockResolvedValue({
      challenge: 'options-challenge',
      rpId: 'localhost',
    })
    const result = await getPasskeyLoginOptions({
      email: '  USER@Example.COM ',
      hostname: ' app.example.com ',
      hostHeader: ' example.com ',
    })
    expect(result).toEqual({
      success: true,
      options: { challenge: 'options-challenge', rpId: 'localhost' },
      challengeToken: 'token:options-challenge',
    })
    expect(mocks.generateAuthenticationOptions).toHaveBeenCalledWith({
      rpID: 'localhost',
      allowCredentials: [],
      userVerification: 'preferred',
    })
    expect(mocks.createChallengeToken).toHaveBeenCalledWith(
      'options-challenge',
      Date.now() + 300_000,
    )

    const defaults = await getPasskeyLoginOptions(undefined)
    expect(defaults.success).toBe(true)
    expect(mocks.trustedClientIpFromHeaders).toHaveBeenCalledWith(expect.any(Headers))
  })

  it('handles error instances and unknown error values', async () => {
    mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': '198.51.100.11' }))
    mocks.generateAuthenticationOptions.mockRejectedValueOnce(new Error('webauthn down'))
    expect(await getPasskeyLoginOptions()).toEqual({
      success: false,
      error: 'webauthn down',
    })
    expect(mocks.consoleError).toHaveBeenCalledWith(
      'Error generating passkey login options:',
      'webauthn down',
    )

    mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': '198.51.100.12' }))
    mocks.generateAuthenticationOptions.mockRejectedValueOnce('string error')
    expect(await getPasskeyLoginOptions()).toEqual({
      success: false,
      error: 'Could not start passkey sign in.',
    })
    expect(mocks.consoleError).toHaveBeenLastCalledWith(
      'Error generating passkey login options:',
      'string error',
    )
  })

  it('throttles repeated requests by client ip and resets after a minute', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': '198.51.100.20' }))
    for (let i = 0; i < 30; i += 1) {
      const result = await getPasskeyLoginOptions()
      expect(result.success).toBe(true)
    }
    const blocked = await getPasskeyLoginOptions()
    expect(blocked).toEqual({
      success: false,
      error: 'Too many attempts. Wait a minute and try again.',
    })

    vi.setSystemTime(new Date('2026-01-01T00:01:01.000Z'))
    const afterReset = await getPasskeyLoginOptions()
    expect(afterReset.success).toBe(true)
  })

  it('prunes expired and oldest entries when the throttle map is large', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    let ipCounter = 0
    mocks.getRequestHeaders.mockImplementation(
      () => new Headers({ 'x-ip': `203.0.113.${ipCounter}` }),
    )
    for (ipCounter = 0; ipCounter < 5001; ipCounter += 1) {
      mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': `10.0.${Math.floor(ipCounter / 250)}.${ipCounter % 250}` }))
      const result = await getPasskeyLoginOptions()
      expect(result.success).toBe(true)
    }

    // All existing entries are expired when the next request arrives.
    vi.setSystemTime(new Date('2026-01-01T00:02:00.000Z'))
    mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': '192.0.2.200' }))
    await getPasskeyLoginOptions()

    // Now fill the map with unexpired entries to exercise oldest eviction.
    vi.setSystemTime(new Date('2026-01-01T00:03:00.000Z'))
    for (let i = 0; i < 5001; i += 1) {
      mocks.getRequestHeaders.mockReturnValue(
        new Headers({ 'x-ip': `10.1.${Math.floor(i / 250)}.${i % 250}` }),
      )
      await getPasskeyLoginOptions()
    }
    mocks.getRequestHeaders.mockReturnValue(new Headers({ 'x-ip': '192.0.2.201' }))
    await getPasskeyLoginOptions()
  })
})

describe('verifyPasskeyLogin', () => {
  function validVerifyInput(overrides: Record<string, unknown> = {}) {
    return {
      authResp: { id: 'cred-1', response: {} },
      challengeToken: 'challenge-token',
      hostname: ' localhost ',
      hostHeader: ' localhost ',
      ...overrides,
    }
  }

  it('validates input, credential presence, and challenge token', async () => {
    expect(await verifyPasskeyLogin({ authResp: null, challengeToken: 'tok' })).toEqual({
      success: false,
      error: 'Invalid passkey response.',
    })
    expect(await verifyPasskeyLogin({ authResp: [], challengeToken: 'tok' })).toEqual({
      success: false,
      error: 'Invalid passkey response.',
    })
    expect(
      await verifyPasskeyLogin({ authResp: { id: '   ' }, challengeToken: 'tok' }),
    ).toEqual({ success: false, error: 'Credential not found.' })
    expect(await verifyPasskeyLogin({ authResp: { id: 42 }, challengeToken: 'tok' })).toEqual({
      success: false,
      error: 'Credential not found.',
    })
    expect(
      await verifyPasskeyLogin({ authResp: { id: 'cred-1' }, challengeToken: '   ' }),
    ).toEqual({ success: false, error: 'Invalid challenge token.' })
    expect(
      await verifyPasskeyLogin({
        authResp: { id: 'cred-1' },
        challengeToken: 42 as unknown as string,
      }),
    ).toEqual({ success: false, error: 'Invalid challenge token.' })

    mocks.state.selectQueue.push([])
    expect(
      await verifyPasskeyLogin({ authResp: { id: 'cred-1' }, challengeToken: 'tok' }),
    ).toEqual({ success: false, error: 'Credential not found.' })
  })

  it('rejects disabled passkeys, missing public keys, and bad challenges', async () => {
    // Disabled keychain passkey
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([
      keychainRow({
        __parsed: meta({ credentialId: 'other', authPasskey: true }),
      }),
      keychainRow({
        __parsed: meta({ credentialId: 'cred-1', authPasskey: false }),
      }),
    ])
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'This passkey is not authorized for login.',
    })

    // Missing public key
    mocks.state.selectQueue.push([baRow({ publicKey: '' })])
    mocks.state.selectQueue.push([])
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'This passkey is missing its public key. Please add it again.',
    })

    // Expired challenge
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.verifyChallengeToken.mockReturnValueOnce({
      valid: false,
      expired: true,
    })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Login session expired. Please retry.',
    })

    // Invalid challenge
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.verifyChallengeToken.mockReturnValueOnce({ valid: false })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Invalid challenge token.',
    })

    // Valid but empty challenge
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.verifyChallengeToken.mockReturnValueOnce({
      valid: true,
      challenge: '',
      expiresAt: 123,
    })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Invalid challenge token.',
    })

    // Already used challenge
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.burnChallenge.mockResolvedValueOnce(false)
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'This passkey challenge was already used. Please retry.',
    })
  })

  it('handles webauthn assertion errors and unverified assertions', async () => {
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.verifyAuthenticationResponse.mockRejectedValueOnce(new Error('assertion failed'))
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'assertion failed',
    })

    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.verifyAuthenticationResponse.mockRejectedValueOnce('bad assertion')
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Invalid WebAuthn assertion.',
    })

    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.verifyAuthenticationResponse.mockResolvedValueOnce({ verified: false })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Invalid WebAuthn assertion.',
    })
  })

  it('updates counters, handles missing challenge expiresAt, and signs in', async () => {
    const kcRow = keychainRow({ encryptedPayload: 'wrapped-login-key' })
    mocks.state.selectQueue.push([baRow({ counter: 'bad', transports: 'usb, internal' })])
    mocks.state.selectQueue.push([kcRow])
    mocks.state.updateQueue.push(undefined)
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.updateKeychainPasskeyMetadata.mockReturnValueOnce({
      nonce: 'n2',
      metadata: 'm2',
      updatedAt: 'u2',
    })

    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: true,
      verified: true,
      userId: 'user-1',
      wrappedKey: 'wrapped-login-key',
    })
    expect(mocks.burnChallenge).toHaveBeenCalledWith(
      'challenge-token',
      'auth-challenge',
      expect.any(Number),
    )
    expect(mocks.verifyAuthenticationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedChallenge: 'auth-challenge',
        expectedOrigin: 'http://localhost:3000',
        expectedRPID: 'localhost',
        credential: expect.objectContaining({
          id: 'cred-1',
          counter: 0,
          transports: ['usb', 'internal'],
        }),
      }),
    )
    expect(mocks.state.updates).toContainEqual({
      table: mocks.schema.keychain,
      values: { nonce: 'n2', metadata: 'm2', updatedAt: 'u2' },
    })
    expect(mocks.state.updates).toContainEqual({
      table: mocks.schema.passkey,
      values: { counter: 5 },
    })
    expect(mocks.setCookie).toHaveBeenCalledTimes(2)
    expect(mocks.setCookie).toHaveBeenCalledWith(
      'better-auth.session_token',
      expect.stringMatching(/^session-token\./),
      expect.objectContaining({ maxAge: 7 * 24 * 60 * 60 }),
    )
    expect(mocks.setCookie).toHaveBeenCalledWith(
      'better-auth.session_token_multi-session-token',
      expect.stringMatching(/^session-token\./),
      expect.objectContaining({ maxAge: 7 * 24 * 60 * 60 }),
    )

    // Without keychain row, challenge expiresAt fallback and no keychain update
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.verifyChallengeToken.mockReturnValueOnce({
      valid: true,
      challenge: 'fallback-challenge',
      expiresAt: 0,
    })
    const noKeychain = await verifyPasskeyLogin(validVerifyInput())
    expect(noKeychain).toMatchObject({ success: true, wrappedKey: '' })
    expect(mocks.burnChallenge).toHaveBeenLastCalledWith(
      'challenge-token',
      'fallback-challenge',
      expect.any(Number),
    )
  })

  it('logs counter update failures and continues', async () => {
    const kcRow = keychainRow()
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([kcRow])
    mocks.state.updateQueue.push({ __reject: new Error('keychain update failed') })
    mocks.state.updateQueue.push({ __reject: new Error('passkey update failed') })
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.verifyChallengeToken.mockReturnValueOnce({
      valid: true,
      challenge: 'c1',
      expiresAt: Date.now() + 1000,
    })
    const result = await verifyPasskeyLogin(validVerifyInput())
    expect(result).toMatchObject({ success: true })
    expect(mocks.consoleWarn).toHaveBeenCalledWith(
      'Failed to update passkey counter:',
      expect.any(Error),
    )
  })

  it('rejects missing accounts and locked accounts', async () => {
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([])
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'No account is linked to this passkey.',
    })

    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.isUserLocked.mockResolvedValueOnce(true)
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'This account is locked. Unlock it before signing in.',
    })
  })

  it('rejects session creation failures and handles cookie configuration', async () => {
    // Session creation returns no token
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.createSession.mockResolvedValueOnce(null)
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Could not create a session. Please retry.',
    })

    // Session creation returns object without token
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.createSession.mockResolvedValueOnce({ token: '' })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Could not create a session. Please retry.',
    })

    // Missing session cookie name
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.getContext.mockResolvedValueOnce(defaultContext({ authCookies: {} }))
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Could not create a session. Please retry.',
    })

    // Cookie attributes with maxAge and missing secret fallback, plus no attributes
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.getContext.mockResolvedValueOnce(
      defaultContext({
        secret: undefined,
        authCookies: {
          sessionToken: { name: 'custom_session', attributes: { maxAge: 1234, path: '/' } },
        },
      }),
    )
    const customCookie = await verifyPasskeyLogin(validVerifyInput())
    expect(customCookie).toMatchObject({ success: true })
    expect(mocks.passkeySecret).toHaveBeenCalled()
    expect(mocks.setCookie).toHaveBeenLastCalledWith(
      'custom_session_multi-session-token',
      expect.any(String),
      expect.objectContaining({ maxAge: 1234, path: '/' }),
    )

    // Cookie attributes omitted entirely
    mocks.state.selectQueue.push([baRow()])
    mocks.state.selectQueue.push([])
    mocks.state.updateQueue.push(undefined)
    mocks.state.selectQueue.push([{ id: 'user-1' }])
    mocks.getContext.mockResolvedValueOnce(
      defaultContext({
        authCookies: { sessionToken: { name: 'bare_session' } },
      }),
    )
    const bareCookie = await verifyPasskeyLogin(validVerifyInput())
    expect(bareCookie).toMatchObject({ success: true })
    expect(mocks.setCookie).toHaveBeenLastCalledWith(
      'bare_session_multi-session-token',
      expect.any(String),
      expect.objectContaining({ maxAge: 7 * 24 * 60 * 60 }),
    )
  })

  it('logs unexpected errors and returns failure messages', async () => {
    mocks.state.selectQueue.push({ __reject: new Error('unexpected') })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'unexpected',
    })
    expect(mocks.consoleError).toHaveBeenCalledWith(
      'Error verifying passkey login:',
      'unexpected',
    )

    mocks.state.selectQueue.push({ __reject: 'string failure' })
    expect(await verifyPasskeyLogin(validVerifyInput())).toEqual({
      success: false,
      error: 'Passkey sign in failed.',
    })
    expect(mocks.consoleError).toHaveBeenLastCalledWith(
      'Error verifying passkey login:',
      'string failure',
    )
  })
})
