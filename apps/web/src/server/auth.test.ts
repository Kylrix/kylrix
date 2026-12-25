import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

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

  const selectImpl = {
    fn: async (_table: string): Promise<unknown[]> => [],
  }
  const updateImpl = {
    fn: async (_record: unknown): Promise<void> => {},
  }
  const dbSelectCalls: unknown[] = []
  const updateRecords: Array<{
    table?: string
    values?: Record<string, unknown>
    where?: unknown
  }> = []

  function makeSelectChain() {
    let tableName = ''
    const chain: Record<string, unknown> = {
      from(tableValue: { __table?: string }) {
        tableName = tableValue?.__table ?? ''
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
        return Promise.resolve()
          .then(() => selectImpl.fn(tableName))
          .then(resolve, reject)
      },
    }
    return chain
  }

  function makeUpdateChain(tableValue: { __table?: string }) {
    const record: (typeof updateRecords)[number] = {
      table: tableValue?.__table,
      values: {},
      where: undefined,
    }
    updateRecords.push(record)
    const chain: Record<string, unknown> = {
      set(values: Record<string, unknown>) {
        record.values = values
        return chain
      },
      where(condition: unknown) {
        record.where = condition
        return Promise.resolve().then(() => updateImpl.fn(record))
      },
    }
    return chain
  }

  const mocks = {
    schema: {
      user: table('user'),
      session: table('session'),
      account: table('account'),
      verification: table('verification'),
      passkey: table('passkey'),
      twoFactor: table('twoFactor'),
      jwks: table('jwks'),
      oauthClient: table('oauthClient'),
      oauthResource: table('oauthResource'),
      oauthClientResource: table('oauthClientResource'),
      oauthRefreshToken: table('oauthRefreshToken'),
      oauthAccessToken: table('oauthAccessToken'),
      oauthConsent: table('oauthConsent'),
      oauthClientAssertion: table('oauthClientAssertion'),
      apiKeys: table('apiKeys'),
      keychain: table('keychain'),
    },
    selectImpl,
    updateImpl,
    dbSelectCalls,
    updateRecords,
    db: {
      select: vi.fn((selection: unknown) => {
        dbSelectCalls.push(selection)
        return makeSelectChain()
      }),
      update: vi.fn((tableValue: { __table?: string }) =>
        makeUpdateChain(tableValue),
      ),
    },
    authConfig: null as Record<string, any> | null,
    authInstance: null as Record<string, any> | null,
    drizzleAdapterArgs: null as unknown[] | null,
    oauthConfig: null as Record<string, any> | null,
    passkeyConfig: null as Record<string, any> | null,
    apiKeyConfig: null as Record<string, any> | null,
    emailOtpConfig: null as Record<string, any> | null,
    twoFactorConfig: null as Record<string, any> | null,
    bearerCalls: 0,
    multiSessionConfig: null as Record<string, any> | null,
    jwtConfig: null as Record<string, any> | null,
    usernameConfig: null as Record<string, any> | null,
    getSessionImpl: (async () => null) as (...args: any[]) => Promise<any>,
    actionImpl: (async (...args: any[]) => args[0]) as (
      ...args: any[]
    ) => Promise<any>,
    cloudOriginsForDeployment: vi.fn(),
    configuredPublicOrigin: vi.fn(),
    isSelfHostedDeployment: vi.fn(),
    isAuthPasswordlessModeEnabled: vi.fn(),
    isEmailPasswordSignupEnabled: vi.fn(),
    sendLoopsEmail: vi.fn(),
    dispatchTelegramNotification: vi.fn(),
    parsePasskeyMeta: vi.fn(),
    resolvePasskeyRpId: vi.fn(),
    isUserLocked: vi.fn(),
    syncUserImageForUser: vi.fn(),
    isAuthorizeGateFresh: vi.fn(),
    ensureUsernameSchema: vi.fn(),
    assignUsernameForNewUser: vi.fn(),
  }

  return mocks
})

vi.mock('drizzle-orm', () => ({
  eq: (left: unknown, right: unknown) => ({ op: 'eq', left, right }),
}))
vi.mock('./db/client', () => ({
  db: mocks.db,
  schema: mocks.schema,
}))
vi.mock('better-auth', () => ({
  betterAuth: (config: Record<string, any>) => {
    mocks.authConfig = config
    const instance: Record<string, any> = {
      api: {
        getSession: (...args: any[]) => mocks.getSessionImpl(...args),
        action: (...args: any[]) => mocks.actionImpl(...args),
        prop: 'api-prop',
      },
      marker: 'instance-marker',
      boundEcho: function (this: unknown) {
        return this === instance
      },
    }
    mocks.authInstance = instance
    return instance
  },
}))
vi.mock('better-auth/api', () => {
  class APIError extends Error {
    status: number
    body: unknown
    constructor(status: number, body?: { message?: string }) {
      super(body?.message ?? 'API Error')
      this.name = 'APIError'
      this.status = status
      this.body = body
    }
  }
  return { APIError }
})
vi.mock('@better-auth/api-key', () => ({
  apiKey: (config: Record<string, any>) => {
    mocks.apiKeyConfig = config
    return { plugin: 'apiKey', config }
  },
}))
vi.mock('@better-auth/drizzle-adapter', () => ({
  drizzleAdapter: (...args: unknown[]) => {
    mocks.drizzleAdapterArgs = args
    return { plugin: 'drizzleAdapter' }
  },
}))
vi.mock('@better-auth/oauth-provider', () => ({
  oauthProvider: (config: Record<string, any>) => {
    mocks.oauthConfig = config
    return { plugin: 'oauthProvider', config }
  },
}))
vi.mock('@better-auth/passkey', () => ({
  passkey: (config: Record<string, any>) => {
    mocks.passkeyConfig = config
    return { plugin: 'passkey', config }
  },
}))
vi.mock('better-auth/plugins', () => ({
  emailOTP: (config: Record<string, any>) => {
    mocks.emailOtpConfig = config
    return { plugin: 'emailOTP', config }
  },
  twoFactor: (config: Record<string, any>) => {
    mocks.twoFactorConfig = config
    return { plugin: 'twoFactor', config }
  },
  bearer: () => {
    mocks.bearerCalls += 1
    return { plugin: 'bearer' }
  },
  multiSession: (config: Record<string, any>) => {
    mocks.multiSessionConfig = config
    return { plugin: 'multiSession', config }
  },
  jwt: (config: Record<string, any>) => {
    mocks.jwtConfig = config
    return { plugin: 'jwt', config }
  },
  username: (config: Record<string, any>) => {
    mocks.usernameConfig = config
    return { plugin: 'username', config }
  },
}))
vi.mock('./scopes', () => ({
  PAT_SCOPES: ['pat.read'],
  GEMINI_COMPATIBILITY_SCOPES: ['gemini.compat'],
}))
vi.mock('./auth-policy', () => ({
  ACCOUNT_PASSWORD_MIN_LENGTH: 16,
  isAuthPasswordlessModeEnabled: () => mocks.isAuthPasswordlessModeEnabled(),
  isEmailPasswordSignupEnabled: () => mocks.isEmailPasswordSignupEnabled(),
}))
vi.mock('./email', () => ({
  appUrl: (path: string) => `https://app.test${path}`,
  sendLoopsEmail: (input: unknown) => mocks.sendLoopsEmail(input),
}))
vi.mock('../lib/passkey-webauthn-options', () => ({
  parsePasskeyMeta: (row: unknown) => mocks.parsePasskeyMeta(row),
  resolvePasskeyRpId: (hostname: string) =>
    mocks.resolvePasskeyRpId(hostname),
}))
vi.mock('../lib/deployment-mode', () => ({
  cloudOriginsForDeployment: () => mocks.cloudOriginsForDeployment(),
  configuredPublicOrigin: () => mocks.configuredPublicOrigin(),
  isSelfHostedDeployment: () => mocks.isSelfHostedDeployment(),
}))
vi.mock('./account-lock-store', () => ({
  isUserLocked: (userId: string) => mocks.isUserLocked(userId),
}))
vi.mock('./avatars', () => ({
  syncUserImageForUser: (userId: string) => mocks.syncUserImageForUser(userId),
}))
vi.mock('./authorize-gate-store', () => ({
  isAuthorizeGateFresh: (userId: string, sessionId: string) =>
    mocks.isAuthorizeGateFresh(userId, sessionId),
}))
vi.mock('./usernames', () => ({
  assignUsernameForNewUser: (data: unknown) =>
    mocks.assignUsernameForNewUser(data),
  ensureUsernameSchema: () => mocks.ensureUsernameSchema(),
}))
vi.mock('./telegram.server', () => ({
  dispatchTelegramNotification: (
    userId: string,
    text: string,
    options: unknown,
  ) => mocks.dispatchTelegramNotification(userId, text, options),
}))

const ENV_KEYS = [
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'KYLRIX_AUTH_BASE_URL',
  'NODE_ENV',
  'NEXT_PUBLIC_APP_URI',
  'APP_URL',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
] as const

const originalEnv: Record<string, string | undefined> = {}
for (const key of ENV_KEYS) originalEnv[key] = process.env[key]

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
}

function unsetEnv(...keys: Array<(typeof ENV_KEYS)[number]>) {
  for (const key of keys) delete process.env[key]
}

function configureDefaultMocks() {
  mocks.authConfig = null
  mocks.authInstance = null
  mocks.drizzleAdapterArgs = null
  mocks.oauthConfig = null
  mocks.passkeyConfig = null
  mocks.apiKeyConfig = null
  mocks.emailOtpConfig = null
  mocks.twoFactorConfig = null
  mocks.bearerCalls = 0
  mocks.multiSessionConfig = null
  mocks.jwtConfig = null
  mocks.usernameConfig = null
  mocks.selectImpl.fn = async () => []
  mocks.updateImpl.fn = async () => {}
  mocks.dbSelectCalls.length = 0
  mocks.updateRecords.length = 0
  mocks.getSessionImpl = async () => null
  mocks.actionImpl = async (...args: unknown[]) => args[0]

  mocks.cloudOriginsForDeployment.mockReset()
  mocks.cloudOriginsForDeployment.mockReturnValue([
    'https://kylrix.tech',
    'https://kylrix.space',
  ])
  mocks.configuredPublicOrigin.mockReset()
  mocks.configuredPublicOrigin.mockReturnValue('https://configured.example')
  mocks.isSelfHostedDeployment.mockReset()
  mocks.isSelfHostedDeployment.mockReturnValue(false)
  mocks.isAuthPasswordlessModeEnabled.mockReset()
  mocks.isAuthPasswordlessModeEnabled.mockReturnValue(false)
  mocks.isEmailPasswordSignupEnabled.mockReset()
  mocks.isEmailPasswordSignupEnabled.mockReturnValue(true)
  mocks.sendLoopsEmail.mockReset()
  mocks.sendLoopsEmail.mockResolvedValue({ success: true })
  mocks.dispatchTelegramNotification.mockReset()
  mocks.dispatchTelegramNotification.mockResolvedValue(true)
  mocks.parsePasskeyMeta.mockReset()
  mocks.parsePasskeyMeta.mockReturnValue({
    credentialId: 'cred-1',
    authPasskey: true,
  })
  mocks.resolvePasskeyRpId.mockReset()
  mocks.resolvePasskeyRpId.mockImplementation((hostname: string) => {
    if (!hostname || hostname === '127.0.0.1') return hostname || 'localhost'
    return hostname === 'localhost' ? 'localhost' : hostname
  })
  mocks.isUserLocked.mockReset()
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.syncUserImageForUser.mockReset()
  mocks.syncUserImageForUser.mockResolvedValue(undefined)
  mocks.isAuthorizeGateFresh.mockReset()
  mocks.isAuthorizeGateFresh.mockResolvedValue(false)
  mocks.ensureUsernameSchema.mockReset()
  mocks.ensureUsernameSchema.mockResolvedValue(undefined)
  mocks.assignUsernameForNewUser.mockReset()
  mocks.assignUsernameForNewUser.mockResolvedValue({
    username: 'assigned-user',
    displayUsername: 'Assigned User',
  })
}

async function loadAuth() {
  vi.resetModules()
  return import('./auth')
}

beforeEach(() => {
  vi.unstubAllGlobals()
  restoreEnv()
  process.env.BETTER_AUTH_SECRET = 'test-secret'
  process.env.NODE_ENV = 'test'
  configureDefaultMocks()
})

afterAll(() => {
  vi.unstubAllGlobals()
  restoreEnv()
})

describe('auth module configuration', () => {
  it('uses localhost base URL in non-production and exports scopes and wrapped clients', async () => {
    const mod = await loadAuth()
    expect(mod.authBaseURL).toBe('http://localhost:3005')
    expect(mod.KYLRIX_OAUTH_SCOPES).toEqual(
      expect.arrayContaining([
        'openid',
        'profile',
        'email',
        'offline_access',
        'phone',
        'pat.read',
        'gemini.compat',
      ]),
    )
    expect(mod.rawAuth).toBe(mocks.authInstance)
    expect(mod.auth).not.toBeNull()
    expect(mod.auth).not.toBe(mod.rawAuth)

    const config = mocks.authConfig!
    expect(config.appName).toBe('Kylrix')
    expect(config.baseURL).toBe('http://localhost:3005')
    expect(config.secret).toBe('test-secret')
    expect(config.emailAndPassword).toEqual({
      enabled: true,
      disableSignUp: false,
      minPasswordLength: 16,
    })
    expect(config.account).toEqual({
      accountLinking: { enabled: true, trustedProviders: ['google', 'github'] },
    })
    expect(mocks.drizzleAdapterArgs?.[0]).toBe(mocks.db)
    expect(mocks.drizzleAdapterArgs?.[1]).toEqual(
      expect.objectContaining({
        provider: 'sqlite',
        schema: expect.objectContaining({
          user: mocks.schema.user,
          passkey: mocks.schema.passkey,
          apikey: mocks.schema.apiKeys,
        }),
      }),
    )
    expect(mocks.bearerCalls).toBe(1)
    expect(mocks.multiSessionConfig).toEqual({ maximumSessions: 5 })
    expect(mocks.jwtConfig).toEqual({
      jwt: { issuer: 'http://localhost:3005' },
    })
    expect(mocks.usernameConfig).toEqual({
      minUsernameLength: 3,
      maxUsernameLength: 32,
    })
    expect(mocks.emailOtpConfig?.sendVerificationOTP).toBeTypeOf('function')
    expect(mocks.twoFactorConfig?.otpOptions?.sendOTP).toBeTypeOf('function')
    expect(mocks.apiKeyConfig).toMatchObject({
      enableMetadata: true,
      maximumNameLength: 160,
      maximumPrefixLength: 40,
      defaultPrefix: 'kyl_pat_',
      defaultKeyLength: 32,
    })
    expect(mocks.oauthConfig).toMatchObject({
      loginPage: '/login',
      consentPage: '/oauth/consent',
      allowDynamicClientRegistration: true,
      refreshTokenReuseInterval: 30,
    })
  })

  it('uses KYLRIX_AUTH_BASE_URL in non-production and includes dev origins', async () => {
    process.env.KYLRIX_AUTH_BASE_URL = 'https://dev.example/custom'
    process.env.NEXT_PUBLIC_APP_URI = 'https://uri.example/some/path'
    process.env.APP_URL = ''
    const mod = await loadAuth()
    expect(mod.authBaseURL).toBe('https://dev.example/custom')
    const config = mocks.authConfig!
    expect(config.trustedOrigins).toEqual(
      expect.arrayContaining([
        'https://dev.example/custom',
        'https://kylrix.tech',
        'https://kylrix.space',
        'http://localhost:3005',
        'http://127.0.0.1:3005',
        'https://uri.example/some/path',
      ]),
    )
    expect(config.trustedOrigins).not.toContain('')
  })

  it('uses the production base URL fallback chain', async () => {
    process.env.NODE_ENV = 'production'
    process.env.BETTER_AUTH_URL = 'https://primary.example'
    process.env.NEXT_PUBLIC_APP_URL = 'https://next.example'
    let mod = await loadAuth()
    expect(mod.authBaseURL).toBe('https://primary.example')

    unsetEnv('BETTER_AUTH_URL')
    mod = await loadAuth()
    expect(mod.authBaseURL).toBe('https://next.example')

    unsetEnv('NEXT_PUBLIC_APP_URL')
    mod = await loadAuth()
    expect(mod.authBaseURL).toBe('https://configured.example')

    const config = mocks.authConfig!
    expect(config.trustedOrigins).not.toContain('http://localhost:3005')
    expect(config.trustedOrigins).not.toContain('http://127.0.0.1:3005')
  })

  it('returns null clients and empty base URL during browser imports', async () => {
    unsetEnv('BETTER_AUTH_SECRET')
    vi.stubGlobal('window', {})
    const mod = await loadAuth()
    expect(mod.authBaseURL).toBe('')
    expect(mod.rawAuth).toBeNull()
    expect(mod.auth).toBeNull()
    expect(mocks.authConfig).toBeNull()
  })

  it('throws when BETTER_AUTH_SECRET is missing on the server', async () => {
    unsetEnv('BETTER_AUTH_SECRET')
    await expect(loadAuth()).rejects.toThrow(
      'BETTER_AUTH_SECRET is not configured',
    )
  })

  it('handles invalid origin and base URLs in origin and passkey resolution', async () => {
    process.env.KYLRIX_AUTH_BASE_URL = '::bad-url'
    process.env.APP_URL = 'not a url'
    process.env.NEXT_PUBLIC_APP_URI = 'https://uri.example/path'
    const mod = await loadAuth()
    expect(mod.authBaseURL).toBe('::bad-url')
    const config = mocks.authConfig!
    expect(config.trustedOrigins).toContain('not a url')
    const resources: string[] = mocks.oauthConfig!.resources
    expect(resources).toContain('https://uri.example/mcp')
    expect(resources).toContain('https://uri.example/api/v1/mcp')
    expect(resources).toContain('https://uri.example/api/mcp')
    expect(resources.some((item) => item.includes('not a url'))).toBe(false)
    expect(mocks.resolvePasskeyRpId).not.toHaveBeenCalled()
    expect(mocks.passkeyConfig).toMatchObject({
      rpName: 'Kylrix',
      rpID: 'localhost',
    })
  })

  it('configures valid social providers and respects auth policy policies', async () => {
    process.env.KYLRIX_AUTH_BASE_URL = 'https://kylrix.tech'
    process.env.GITHUB_CLIENT_ID = 'gh-id'
    process.env.GITHUB_CLIENT_SECRET = 'gh-secret'
    process.env.GOOGLE_CLIENT_ID = 'google-id'
    process.env.GOOGLE_CLIENT_SECRET = 'google-secret'
    mocks.isAuthPasswordlessModeEnabled.mockReturnValue(true)
    mocks.isEmailPasswordSignupEnabled.mockReturnValue(false)
    mocks.resolvePasskeyRpId.mockReturnValue('kylrix.tech')
    mocks.cloudOriginsForDeployment.mockReturnValue([])
    await loadAuth()
    const config = mocks.authConfig!
    expect(config.emailAndPassword).toEqual({
      enabled: false,
      disableSignUp: true,
      minPasswordLength: 16,
    })
    expect(config.socialProviders).toEqual({
      github: { clientId: 'gh-id', clientSecret: 'gh-secret' },
      google: { clientId: 'google-id', clientSecret: 'google-secret' },
    })
    expect(mocks.passkeyConfig!.origin).toEqual(
      expect.arrayContaining(['https://kylrix.tech']),
    )
  })

  it('omits social providers when credentials are incomplete', async () => {
    process.env.GITHUB_CLIENT_ID = 'gh-id'
    process.env.GOOGLE_CLIENT_ID = 'google-id'
    await loadAuth()
    expect(mocks.authConfig!.socialProviders).toEqual({})

    unsetEnv('GITHUB_CLIENT_ID', 'GOOGLE_CLIENT_ID')
    process.env.GITHUB_CLIENT_SECRET = 'gh-secret'
    process.env.GOOGLE_CLIENT_SECRET = 'google-secret'
    await loadAuth()
    expect(mocks.authConfig!.socialProviders).toEqual({})

    unsetEnv('GITHUB_CLIENT_SECRET', 'GOOGLE_CLIENT_SECRET')
    process.env.GITHUB_CLIENT_ID = 'gh-id'
    process.env.GOOGLE_CLIENT_SECRET = 'google-secret'
    await loadAuth()
    expect(mocks.authConfig!.socialProviders).toEqual({})
  })

  it('adds hosted passkey origins only for cloud deployments', async () => {
    unsetEnv('KYLRIX_AUTH_BASE_URL')
    mocks.cloudOriginsForDeployment.mockReturnValue([])

    mocks.resolvePasskeyRpId.mockReturnValue('kylrix.tech')
    await loadAuth()
    expect(mocks.passkeyConfig!.origin).toContain('https://kylrix.tech')

    mocks.resolvePasskeyRpId.mockReturnValue('kylrix.space')
    await loadAuth()
    expect(mocks.passkeyConfig!.origin).toEqual(
      expect.arrayContaining(['https://kylrix.space', 'https://www.kylrix.space']),
    )

    mocks.resolvePasskeyRpId.mockReturnValue('other.example')
    await loadAuth()
    expect(mocks.passkeyConfig!.origin).not.toContain('https://kylrix.tech')
    expect(mocks.passkeyConfig!.origin).not.toContain('https://kylrix.space')

    mocks.resolvePasskeyRpId.mockReturnValue('kylrix.tech')
    mocks.isSelfHostedDeployment.mockReturnValue(true)
    await loadAuth()
    expect(mocks.passkeyConfig!.origin).not.toContain('https://kylrix.tech')
  })
})

describe('database hooks', () => {
  it('blocks sessions for locked users and skips the check without a userId', async () => {
    await loadAuth()
    const before = mocks.authConfig!.databaseHooks.session.create.before
    expect(await before({})).toBeUndefined()
    expect(mocks.isUserLocked).not.toHaveBeenCalled()

    mocks.isUserLocked.mockResolvedValueOnce(true)
    expect(await before({ userId: 'user-1' })).toBe(false)

    mocks.isUserLocked.mockResolvedValueOnce(false)
    expect(await before({ userId: 'user-1' })).toBeUndefined()
  })

  it('syncs avatars after account changes only for valid user ids', async () => {
    await loadAuth()
    const hooks = mocks.authConfig!.databaseHooks.account
    await hooks.create.after({ userId: '  user-1  ' })
    expect(mocks.syncUserImageForUser).toHaveBeenCalledWith('user-1')

    await hooks.update.after(null)
    await hooks.delete.after({ userId: '   ' })
    await hooks.delete.after({ userId: 42 })
    expect(mocks.syncUserImageForUser).toHaveBeenCalledTimes(1)
  })

  it('normalizes email verification and usernames on user creation', async () => {
    await loadAuth()
    const before = mocks.authConfig!.databaseHooks.user.create.before

    expect(await before({ email: 'a@example.com', emailVerified: false })).toEqual({
      data: {
        email: 'a@example.com',
        emailVerified: false,
        username: null,
        displayUsername: null,
      },
    })

    expect(
      await before({
        email: 'a@example.com',
        emailVerified: true,
        username: '  alice  ',
        displayUsername: 'Alice Display',
      }),
    ).toEqual({
      data: {
        email: 'a@example.com',
        emailVerified: true,
        username: 'alice',
        displayUsername: 'Alice Display',
      },
    })
    expect(mocks.ensureUsernameSchema).toHaveBeenCalled()

    expect(
      await before({
        email: 'b@example.com',
        emailVerified: 1,
        username: '  bob  ',
        displayUsername: '   ',
      }),
    ).toEqual({
      data: {
        email: 'b@example.com',
        emailVerified: 1,
        username: 'bob',
        displayUsername: 'bob',
      },
    })

    expect(
      await before({
        email: 'c@example.com',
        emailVerified: 'true',
        username: 42,
      }),
    ).toEqual({
      data: {
        email: 'c@example.com',
        emailVerified: 'true',
        username: 'assigned-user',
        displayUsername: 'Assigned User',
      },
    })
    expect(mocks.assignUsernameForNewUser).toHaveBeenCalledWith({
      email: 'c@example.com',
      emailVerified: 'true',
      username: 42,
    })

    expect(
      await before({ email: 'd@example.com', emailVerified: true, username: '' }),
    ).toEqual({
      data: {
        email: 'd@example.com',
        emailVerified: true,
        username: 'assigned-user',
        displayUsername: 'Assigned User',
      },
    })
  })
})

describe('email OTP plugin', () => {
  function userRows() {
    mocks.selectImpl.fn = async (table) =>
      table === 'user' ? [{ id: 'user-1', name: 'Ada' }] : []
  }

  it('reads OTP channel hints from headers, requests, and fallbacks', async () => {
    await loadAuth()
    const send = mocks.emailOtpConfig!.sendVerificationOTP
    mocks.dispatchTelegramNotification.mockResolvedValue(false)

    mocks.sendLoopsEmail.mockResolvedValue({ success: true })
    await send({ email: ' Person@Example.com ', otp: '123456', type: 'sign-in' }, undefined)
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        to: 'person@example.com',
        code: '123456',
        template: 'loginCode',
      }),
    )

    await send(
      { email: 'a@example.com', otp: '1', type: 'sign-in' },
      { getHeader: () => ' EMAIL ' },
    )
    expect(mocks.dispatchTelegramNotification).not.toHaveBeenCalled()

    userRows()
    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    await send(
      { email: 'a@example.com', otp: '2', type: 'sign-in' },
      { getHeader: () => { throw new Error('no header') } },
    )

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(true)
    await send(
      { email: 'a@example.com', otp: '3', type: 'sign-in' },
      {
        headers: {
          get: (name: string) =>
            name === 'x-kylrix-otp-channel' ? 'telegram' : null,
        },
      },
    )
    expect(mocks.dispatchTelegramNotification).toHaveBeenCalledTimes(2)

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    await send(
      { email: 'a@example.com', otp: '4', type: 'sign-in' },
      { headers: { 'x-kylrix-otp-channel': 'telegram' } },
    )

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    await send(
      { email: 'a@example.com', otp: '5', type: 'sign-in' },
      {
        headers: { get: () => '' },
        request: { headers: new Headers({ 'x-kylrix-otp-channel': 'telegram' }) },
      },
    )

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    await send(
      { email: 'a@example.com', otp: '6', type: 'sign-in' },
      { headers: { 'x-kylrix-otp-channel': 123 } },
    )

    mocks.sendLoopsEmail.mockClear()
    await send(
      { email: 'a@example.com', otp: '7', type: 'sign-in' },
      { getHeader: () => 'sms' },
    )
    expect(mocks.sendLoopsEmail).toHaveBeenCalledTimes(1)

    mocks.sendLoopsEmail.mockClear()
    const throwingHeaders = new Proxy(
      {},
      {
        get() {
          throw new Error('bad headers')
        },
      },
    )
    await send(
      { email: 'a@example.com', otp: '8', type: 'sign-in' },
      { headers: throwingHeaders },
    )
    expect(mocks.sendLoopsEmail).toHaveBeenCalledTimes(1)
  })

  it('handles user lookup failures, truncated names, and locked accounts', async () => {
    await loadAuth()
    const send = mocks.emailOtpConfig!.sendVerificationOTP
    mocks.dispatchTelegramNotification.mockResolvedValue(false)

    mocks.selectImpl.fn = async () => {
      throw new Error('db down')
    }
    await expect(
      send({ email: 'a@example.com', otp: '1', type: 'sign-in' }, undefined),
    ).resolves.toBeUndefined()
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ recipientName: undefined }),
    )

    userRows()
    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(
      send({ email: 'a@example.com', otp: '2', type: 'sign-in' }, undefined),
    ).resolves.toBeUndefined()
    expect(mocks.isUserLocked).not.toHaveBeenCalled()

    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(
      send({ email: 'a@example.com', otp: '3', type: 'email-verification' }, undefined),
    ).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining('account is locked'),
    })

    mocks.selectImpl.fn = async (table) =>
      table === 'user' ? [{ id: 'user-2', name: '' }] : []
    mocks.isUserLocked.mockResolvedValueOnce(false)
    await send({ email: 'empty@example.com', otp: '4', type: 'sign-in' }, undefined)
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ recipientName: undefined, to: 'empty@example.com' }),
    )
  })

  it('prefers Telegram delivery and falls back to email with the right template', async () => {
    await loadAuth()
    const send = mocks.emailOtpConfig!.sendVerificationOTP
    userRows()

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(true)
    await send({ email: 'a@example.com', otp: '111111', type: 'sign-in' }, undefined)
    expect(mocks.dispatchTelegramNotification).toHaveBeenLastCalledWith(
      'user-1',
      expect.stringContaining('Kylrix login code'),
      { notificationType: 'standard', title: 'Kylrix login code' },
    )
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()

    mocks.sendLoopsEmail.mockClear()
    mocks.dispatchTelegramNotification.mockResolvedValueOnce(true)
    await send(
      { email: 'a@example.com', otp: '222222', type: 'forget-password' },
      { getHeader: () => 'telegram' },
    )
    expect(mocks.dispatchTelegramNotification).toHaveBeenLastCalledWith(
      'user-1',
      expect.stringContaining('Kylrix password reset code'),
      { notificationType: 'standard', title: 'Kylrix password reset code' },
    )
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()

    mocks.sendLoopsEmail.mockClear()
    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    await send(
      { email: 'a@example.com', otp: '333333', type: 'forget-password' },
      undefined,
    )
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        code: '333333',
        template: 'passwordReset',
        codeLabel: 'RESET CODE',
      }),
    )

    mocks.dispatchTelegramNotification.mockRejectedValueOnce(new Error('tg down'))
    await send({ email: 'a@example.com', otp: '444444', type: 'sign-in' }, undefined)
    expect(mocks.sendLoopsEmail).toHaveBeenCalledTimes(2)

    mocks.sendLoopsEmail.mockClear()
    mocks.selectImpl.fn = async () => []
    await expect(
      send(
        { email: 'missing@example.com', otp: '555555', type: 'sign-in' },
        { getHeader: () => 'telegram' },
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('No Kylrix account'),
    })
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()
  })

  it('surfaces email delivery failures with structured errors and warnings', async () => {
    await loadAuth()
    const send = mocks.emailOtpConfig!.sendVerificationOTP
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: 'bad key' })
      await expect(
        send({ email: 'a@example.com', otp: '1', type: 'sign-in' }, undefined),
      ).rejects.toMatchObject({
        status: 500,
        message: expect.stringContaining('could not send your email code'),
      })
      expect(warn).toHaveBeenCalledWith(
        '[Auth] OTP email delivery failed:',
        'bad key',
      )

      mocks.sendLoopsEmail.mockRejectedValueOnce(new Error('smtp down'))
      await expect(
        send({ email: 'a@example.com', otp: '2', type: 'sign-in' }, undefined),
      ).rejects.toMatchObject({ status: 500 })
      expect(warn).toHaveBeenCalledWith(
        '[Auth] OTP email delivery error:',
        'smtp down',
      )

      mocks.sendLoopsEmail.mockRejectedValueOnce('raw failure')
      await expect(
        send({ email: 'a@example.com', otp: '3', type: 'sign-in' }, undefined),
      ).rejects.toMatchObject({ status: 500 })
      expect(warn).toHaveBeenCalledWith(
        '[Auth] OTP email delivery error:',
        'raw failure',
      )
    } finally {
      warn.mockRestore()
    }
  })
})

describe('two-factor and key generator plugins', () => {
  it('delivers two-factor codes via Telegram or email and reports failures', async () => {
    await loadAuth()
    const send = mocks.twoFactorConfig!.otpOptions.sendOTP
    const user = { id: 'user-1', email: 'a@example.com', name: 'Ada' }

    await send({ user, otp: '123456' }, { getHeader: () => 'email' })
    expect(mocks.dispatchTelegramNotification).not.toHaveBeenCalled()
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        to: 'a@example.com',
        code: '123456',
        template: 'twoFactor',
        recipientName: 'Ada',
      }),
    )

    mocks.sendLoopsEmail.mockClear()
    mocks.dispatchTelegramNotification.mockResolvedValueOnce(true)
    await send({ user, otp: '234567' }, undefined)
    expect(mocks.dispatchTelegramNotification).toHaveBeenLastCalledWith(
      'user-1',
      expect.stringContaining('Kylrix two-factor code'),
      { notificationType: 'standard', title: 'Kylrix two-factor code' },
    )
    expect(mocks.sendLoopsEmail).not.toHaveBeenCalled()

    mocks.dispatchTelegramNotification.mockResolvedValueOnce(false)
    await send(
      { user: { ...user, name: '' }, otp: '345678' },
      { getHeader: () => 'telegram' },
    )
    expect(mocks.sendLoopsEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ recipientName: undefined }),
    )

    mocks.sendLoopsEmail.mockClear()
    mocks.dispatchTelegramNotification.mockRejectedValueOnce('tg fail')
    await send({ user, otp: '456789' }, undefined)
    expect(mocks.sendLoopsEmail).toHaveBeenCalledTimes(1)

    mocks.sendLoopsEmail.mockResolvedValueOnce({ success: false, error: 'nope' })
    await expect(
      send({ user, otp: '567890' }, { getHeader: () => 'email' }),
    ).rejects.toMatchObject({
      status: 500,
      message: expect.stringContaining('could not send your two-factor code'),
    })
  })

  it('generates API keys with custom and default prefixes', async () => {
    await loadAuth()
    const generate = mocks.apiKeyConfig!.customKeyGenerator
    const custom = generate({ prefix: 'custom_' })
    expect(custom).toMatch(/^custom_[A-Za-z0-9_-]+$/)
    expect(custom).not.toContain('=')

    const fallback = generate({ prefix: '' })
    expect(fallback).toMatch(/^kyl_pat_[A-Za-z0-9_-]+$/)
    expect(fallback).not.toContain('+')
    expect(fallback).not.toContain('/')

    const missingPrefix = generate({})
    expect(missingPrefix).toMatch(/^kyl_pat_/)
  })
})

describe('passkey authentication hook', () => {
  it('uses credential id fallbacks and skips updates when nothing matches', async () => {
    await loadAuth()
    const afterVerification =
      mocks.passkeyConfig!.authentication.afterVerification
    mocks.parsePasskeyMeta.mockReturnValue({
      credentialId: 'other',
      authPasskey: true,
    })

    await afterVerification({
      verification: { authenticationInfo: { credentialID: 'cred-x', newCounter: 5 } },
      clientData: { id: 'client-other' },
    })
    expect(mocks.dbSelectCalls).toHaveLength(1)
    expect(mocks.updateRecords).toHaveLength(0)

    await afterVerification({
      verification: { authenticationInfo: {} },
      clientData: { id: 'client-cred' },
    })
    expect(mocks.dbSelectCalls).toHaveLength(2)

    await afterVerification({
      verification: { authenticationInfo: {} },
      clientData: { id: 123 },
    })
    expect(mocks.dbSelectCalls).toHaveLength(2)
  })

  it('updates every matching passkey row with parsed metadata variants', async () => {
    await loadAuth()
    const afterVerification =
      mocks.passkeyConfig!.authentication.afterVerification
    mocks.parsePasskeyMeta.mockImplementation((row: any) => ({
      credentialId: row.parsedCredentialId,
      authPasskey: true,
    }))
    mocks.selectImpl.fn = async (table) =>
      table === 'keychain'
        ? [
            {
              id: 'skip',
              parsedCredentialId: 'other',
              metadata: '{"skip":true}',
            },
            {
              id: 'r1',
              parsedCredentialId: 'cred-1',
              metadata: '{"params":{"a":1}}',
              nonce: '{"ignored":1}',
            },
            {
              id: 'r2',
              parsedCredentialId: 'cred-1',
              metadata: '   ',
              nonce: '{"b":2}',
            },
            {
              id: 'r3',
              parsedCredentialId: 'cred-1',
              metadata: '[]',
              nonce: '',
            },
            {
              id: 'r4',
              parsedCredentialId: 'cred-1',
              metadata: '5',
              nonce: [],
            },
            {
              id: 'r5',
              parsedCredentialId: 'cred-1',
              metadata: 'not-json',
              nonce: undefined,
            },
            {
              id: 'r6',
              parsedCredentialId: 'cred-1',
              metadata: { params: { c: 3 } },
            },
            {
              id: 'r7',
              parsedCredentialId: 'cred-1',
              metadata: 42,
            },
            {
              id: 'r8',
              parsedCredentialId: 'cred-1',
              metadata: '{"params":null}',
              nonce: '{"d":4}',
            },
            {
              id: 'r9',
              parsedCredentialId: 'cred-1',
              metadata: '{"params":null}',
              nonce: null,
            },
          ]
        : []

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await afterVerification({
        verification: { authenticationInfo: { credentialID: 'cred-1', newCounter: 7 } },
        clientData: {},
      })
    } finally {
      warn.mockRestore()
    }

    expect(mocks.updateRecords).toHaveLength(9)
    expect(
      mocks.updateRecords.map((record) => (record.where as any).right),
    ).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9'])
    const values = mocks.updateRecords.map((record) => record.values!)
    expect(JSON.parse(String(values[0].nonce))).toEqual({ a: 1, counter: 7 })
    expect(JSON.parse(String(values[1].nonce))).toEqual({ b: 2, counter: 7 })
    expect(JSON.parse(String(values[2].nonce))).toEqual({ counter: 7 })
    expect(JSON.parse(String(values[3].nonce))).toEqual({ counter: 7 })
    expect(JSON.parse(String(values[4].nonce))).toEqual({ counter: 7 })
    expect(JSON.parse(String(values[5].nonce))).toEqual({ c: 3, counter: 7 })
    expect(JSON.parse(String(values[6].nonce))).toEqual({ counter: 7 })
    expect(JSON.parse(String(values[7].nonce))).toEqual({ d: 4, counter: 7 })
    expect(JSON.parse(String(values[8].nonce))).toEqual({ counter: 7 })
    const meta = JSON.parse(String(values[0].metadata))
    expect(meta).toMatchObject({
      counter: 7,
      params: JSON.stringify({ a: 1, counter: 7 }),
    })
    expect(typeof values[0].updatedAt).toBe('string')
  })

  it('supports a zero new counter and throws for disabled passkeys', async () => {
    await loadAuth()
    const afterVerification =
      mocks.passkeyConfig!.authentication.afterVerification
    mocks.parsePasskeyMeta.mockImplementation((row: any) => ({
      credentialId: row.parsedCredentialId,
      authPasskey: row.authPasskey ?? true,
    }))

    mocks.selectImpl.fn = async (table) =>
      table === 'keychain'
        ? [{ id: 'r1', parsedCredentialId: 'cred-1', metadata: '{}' }]
        : []
    await afterVerification({
      verification: { authenticationInfo: { credentialID: 'cred-1' } },
      clientData: {},
    })
    expect(mocks.updateRecords).toHaveLength(1)
    expect(JSON.parse(String(mocks.updateRecords[0].values!.nonce))).toEqual({
      counter: 0,
    })

    mocks.updateRecords.length = 0
    mocks.selectImpl.fn = async (table) =>
      table === 'keychain'
        ? [
            {
              id: 'disabled',
              parsedCredentialId: 'cred-1',
              authPasskey: false,
              metadata: '{}',
            },
            {
              id: 'after-disabled',
              parsedCredentialId: 'cred-1',
              authPasskey: true,
              metadata: '{}',
            },
          ]
        : []
    await expect(
      afterVerification({
        verification: { authenticationInfo: { credentialID: 'cred-1', newCounter: 2 } },
        clientData: {},
      }),
    ).rejects.toThrow('Passkey login is disabled for this credential')
    expect(mocks.updateRecords).toHaveLength(0)
  })

  it('warns and continues when database or parsing fails', async () => {
    await loadAuth()
    const afterVerification =
      mocks.passkeyConfig!.authentication.afterVerification
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      mocks.selectImpl.fn = async () => {
        throw new Error('db offline')
      }
      await expect(
        afterVerification({
          verification: { authenticationInfo: { credentialID: 'cred-1' } },
          clientData: {},
        }),
      ).resolves.toBeUndefined()
      expect(warn).toHaveBeenCalledWith(
        '[auth] Failed to sync passkey unlock counter:',
        'db offline',
      )

      mocks.selectImpl.fn = async () => {
        throw 'raw failure'
      }
      await expect(
        afterVerification({
          verification: { authenticationInfo: { credentialID: 'cred-1' } },
          clientData: {},
        }),
      ).resolves.toBeUndefined()
      expect(warn).toHaveBeenCalledWith(
        '[auth] Failed to sync passkey unlock counter:',
        'raw failure',
      )
    } finally {
      warn.mockRestore()
    }
  })
})

describe('oauth provider post-login hook', () => {
  it('redirects to consent when the authorize gate is stale', async () => {
    await loadAuth()
    const postLogin = mocks.oauthConfig!.postLogin
    expect(postLogin.consentReferenceId()).toBeUndefined()

    expect(await postLogin.shouldRedirect({ user: {}, session: { id: 's1' } })).toBe(false)
    expect(await postLogin.shouldRedirect({ user: { id: 'u1' }, session: {} })).toBe(false)

    mocks.isAuthorizeGateFresh.mockResolvedValueOnce(true)
    expect(
      await postLogin.shouldRedirect({ user: { id: 'u1' }, session: { id: 's1' } }),
    ).toBe(false)

    mocks.isAuthorizeGateFresh.mockResolvedValueOnce(false)
    expect(
      await postLogin.shouldRedirect({ user: { id: 'u1' }, session: { id: 's1' } }),
    ).toBe(true)
    expect(mocks.isAuthorizeGateFresh).toHaveBeenLastCalledWith('u1', 's1')
  })
})

describe('auth wrappers', () => {
  it('hides locked sessions and throws on locked API calls with headers', async () => {
    const mod = await loadAuth()
    const auth: any = mod.auth

    mocks.getSessionImpl = async () => null
    expect(await auth.api.getSession()).toBeNull()
    expect(mocks.isUserLocked).not.toHaveBeenCalled()

    const session = { user: { id: 'u1' }, token: 't1' }
    mocks.getSessionImpl = async () => session
    mocks.isUserLocked.mockResolvedValueOnce(true)
    expect(await auth.api.getSession({ headers: {} })).toBeNull()

    mocks.isUserLocked.mockResolvedValueOnce(false)
    expect(await auth.api.getSession({ headers: {} })).toBe(session)

    mocks.getSessionImpl = async () => ({ token: 'no-user' })
    expect(await auth.api.getSession({})).toEqual({ token: 'no-user' })

    mocks.getSessionImpl = async () => session
    mocks.isUserLocked.mockResolvedValue(false)
    expect(await auth.api.action()).toBeUndefined()
    expect(mocks.getSessionImpl).toBeTypeOf('function')

    let sessionCalls = 0
    mocks.getSessionImpl = async () => {
      sessionCalls += 1
      return null
    }
    expect(await auth.api.action('not-object')).toBe('not-object')
    expect(await auth.api.action({})).toEqual({})
    expect(await auth.api.action({ headers: 'h1' })).toEqual({ headers: 'h1' })
    expect(sessionCalls).toBe(1)

    mocks.getSessionImpl = async () => ({ user: { id: 'u2' } })
    mocks.isUserLocked.mockResolvedValueOnce(false)
    expect(await auth.api.action({ headers: 'h2' })).toEqual({ headers: 'h2' })

    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(auth.api.action({ headers: 'h3' })).rejects.toMatchObject({
      status: 403,
      message: 'This account is locked. Unlock it before continuing.',
    })

    expect(auth.api.prop).toBe('api-prop')
  })

  it('binds instance functions and exposes raw properties through the proxy', async () => {
    const mod = await loadAuth()
    const auth: any = mod.auth
    const rawAuth: any = mod.rawAuth
    expect(rawAuth?.marker).toBe('instance-marker')
    expect(auth?.marker).toBe('instance-marker')
    expect(auth?.boundEcho()).toBe(true)
    const unbound = auth?.boundEcho
    expect(unbound?.()).toBe(true)
    expect(auth?.api).not.toBe(rawAuth?.api)
  })
})
