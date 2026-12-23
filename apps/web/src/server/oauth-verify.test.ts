import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createHash: vi.fn(),
  importJWK: vi.fn(),
  jwtVerify: vi.fn(),
  select: vi.fn(),
}))

vi.mock('node:crypto', () => ({
  createHash: mocks.createHash,
}))
vi.mock('jose', () => ({
  importJWK: mocks.importJWK,
  jwtVerify: mocks.jwtVerify,
}))
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
const schema = vi.hoisted(() => ({
  jwks: { publicKey: 'jwks.publicKey', alg: 'jwks.alg', expiresAt: 'jwks.expiresAt' },
  oauthAccessToken: {
    token: 'oauthAccessToken.token',
    revoked: 'oauthAccessToken.revoked',
    expiresAt: 'oauthAccessToken.expiresAt',
    userId: 'oauthAccessToken.userId',
    clientId: 'oauthAccessToken.clientId',
    scopes: 'oauthAccessToken.scopes',
  },
  oauthClient: { clientId: 'oauthClient.clientId', disabled: 'oauthClient.disabled' },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
}))

import { verifyOAuthAccessToken } from './oauth-verify'

const savedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  KYLRIX_AUTH_BASE_URL: process.env.KYLRIX_AUTH_BASE_URL,
}

type SelectPlan = {
  tokenRows?: unknown[]
  jwksRows?: unknown[]
  clientRows?: unknown[]
  tokenError?: Error
  jwksError?: Error
}

function mockDb(plan: SelectPlan) {
  mocks.select.mockImplementation(() => ({
    from: (table: unknown) => {
      if (table === schema.oauthAccessToken) {
        return {
          where: () => ({
            limit: async () => {
              if (plan.tokenError) throw plan.tokenError
              return plan.tokenRows ?? []
            },
          }),
        }
      }
      if (table === schema.jwks) {
        return {
          limit: async () => {
            if (plan.jwksError) throw plan.jwksError
            return plan.jwksRows ?? []
          },
        }
      }
      if (table === schema.oauthClient) {
        return {
          where: () => ({
            limit: async () => plan.clientRows ?? [],
          }),
        }
      }
      throw new Error('unexpected table')
    },
  }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReset()
  mocks.createHash.mockReturnValue({
    update: vi.fn(() => ({ digest: vi.fn(() => 'hashed-token') })),
  })
  mocks.importJWK.mockResolvedValue({ key: true })
  mocks.jwtVerify.mockRejectedValue(new Error('invalid'))
  mockDb({})
})

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('verifyOAuthAccessToken database lookup', () => {
  it('accepts a hashed token row and parses JSON array scopes', async () => {
    mockDb({
      tokenRows: [
        {
          token: 'hashed-token',
          revoked: false,
          expiresAt: new Date(Date.now() + 60_000),
          userId: 'user-1',
          clientId: 'client-1',
          scopes: JSON.stringify(['profile:read', 42, 'notes:read']),
        },
      ],
    })
    await expect(verifyOAuthAccessToken('raw-token')).resolves.toEqual({
      userId: 'user-1',
      clientId: 'client-1',
      scopes: ['profile:read', 'notes:read'],
    })
  })

  it('skips a revoked hashed row then accepts the raw token candidate', async () => {
    mocks.select
      .mockImplementationOnce(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              { token: 'hashed-token', revoked: true, userId: 'u', clientId: 'c', scopes: [] },
            ],
          }),
        }),
      }))
      .mockImplementationOnce(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                token: 'raw-token',
                revoked: false,
                expiresAt: null,
                userId: 'user-2',
                clientId: 'client-2',
                scopes: 'profile:read   notes:read',
              },
            ],
          }),
        }),
      }))
    await expect(verifyOAuthAccessToken('raw-token')).resolves.toEqual({
      userId: 'user-2',
      clientId: 'client-2',
      scopes: ['profile:read', 'notes:read'],
    })
    expect(mocks.select).toHaveBeenCalledTimes(2)
  })

  it('skips expired and unowned rows', async () => {
    for (const row of [
      {
        token: 'hashed-token',
        revoked: false,
        expiresAt: new Date(Date.now() - 1000),
        userId: 'u',
        clientId: 'c',
        scopes: [],
      },
      {
        token: 'hashed-token',
        revoked: false,
        expiresAt: null,
        userId: null,
        clientId: 'c',
        scopes: [],
      },
      {
        token: 'hashed-token',
        revoked: true,
        expiresAt: null,
        userId: 'u',
        clientId: 'c',
        scopes: [],
      },
    ]) {
      mockDb({ tokenRows: [row] })
      await expect(verifyOAuthAccessToken('raw-token')).resolves.toBeNull()
    }
  })

  it('parses non-JSON scope strings as space delimited without duplicating candidate lookup', async () => {
    mocks.createHash.mockReturnValue({
      update: vi.fn(() => ({ digest: vi.fn(() => 'raw-token') })),
    })
    mockDb({
      tokenRows: [
        {
          token: 'raw-token',
          revoked: false,
          expiresAt: null,
          userId: 'user-1',
          clientId: 'client-1',
          scopes: '{not-json} notes:read',
        },
      ],
    })
    await expect(verifyOAuthAccessToken('raw-token')).resolves.toEqual({
      userId: 'user-1',
      clientId: 'client-1',
      scopes: ['{not-json}', 'notes:read'],
    })
    expect(mocks.select).toHaveBeenCalledTimes(1)
  })

  it('handles array/string/empty scopes', async () => {
    for (const [scopes, expected] of [
      [['profile:read', null, 1], ['profile:read']],
      [null, []],
    ] as const) {
      mockDb({
        tokenRows: [
          {
            token: 'hashed-token',
            revoked: false,
            expiresAt: null,
            userId: 'u',
            clientId: 'c',
            scopes,
          },
        ],
      })
      await expect(verifyOAuthAccessToken('raw-token')).resolves.toMatchObject({
        scopes: expected,
      })
    }
  })
})

describe('verifyOAuthAccessToken JWT fallback', () => {
  const publicKey = JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y' })

  it('verifies a JWT using configured prod issuer and audience', async () => {
    process.env.NODE_ENV = 'production'
    process.env.BETTER_AUTH_URL = 'https://auth.kylrix.test/'
    mockDb({
      tokenError: new Error('db select failed'),
      jwksRows: [
        { publicKey: null },
        { publicKey },
      ],
      clientRows: [{ disabled: false }],
    })
    mocks.jwtVerify.mockResolvedValue({
      protectedHeader: { typ: 'at+jwt' },
      payload: { sub: 'user-1', client_id: 'client-1', azp: 'client-1', scope: 'profile:read  notes:read' },
    })

    await expect(verifyOAuthAccessToken('jwt-token')).resolves.toEqual({
      userId: 'user-1',
      clientId: 'client-1',
      scopes: ['profile:read', 'notes:read'],
    })
    expect(mocks.importJWK).toHaveBeenCalledWith(
      { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' },
      'ES256',
    )
    expect(mocks.jwtVerify).toHaveBeenCalledWith('jwt-token', { key: true }, {
      algorithms: ['ES256'],
      issuer: ['https://auth.kylrix.test/', 'https://auth.kylrix.test'],
      audience: [
        'https://auth.kylrix.test/',
        'https://auth.kylrix.test',
        'https://auth.kylrix.test/mcp',
        'https://auth.kylrix.test/api/v1',
        'https://auth.kylrix.test/api/mcp',
      ],
    })
  })

  it('falls back to the public app URL and default issuer in production', async () => {
    process.env.NODE_ENV = 'production'
    delete process.env.BETTER_AUTH_URL
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.kylrix.test/'
    mockDb({
      jwksRows: [{ publicKey }],
      clientRows: [{ disabled: false }],
    })
    mocks.jwtVerify.mockResolvedValue({
      protectedHeader: { typ: 'at+jwt' },
      payload: { sub: 'user-1', client_id: 'client-1', scope: 'profile:read' },
    })
    await expect(verifyOAuthAccessToken('jwt-token')).resolves.toEqual({
      userId: 'user-1',
      clientId: 'client-1',
      scopes: ['profile:read'],
    })
    expect(mocks.jwtVerify).toHaveBeenCalledWith(
      'jwt-token',
      { key: true },
      expect.objectContaining({
        issuer: ['https://app.kylrix.test/', 'https://app.kylrix.test'],
      }),
    )

    delete process.env.NEXT_PUBLIC_APP_URL
    mocks.jwtVerify.mockClear()
    await expect(verifyOAuthAccessToken('jwt-token')).resolves.toEqual({
      userId: 'user-1',
      clientId: 'client-1',
      scopes: ['profile:read'],
    })
    expect(mocks.jwtVerify).toHaveBeenCalledWith(
      'jwt-token',
      { key: true },
      expect.objectContaining({
        issuer: ['https://kylrix.tech'],
      }),
    )
  })

  it('uses explicit key algs, payload algs, curve inference, and falls back to azp', async () => {
    mockDb({
      jwksRows: [
        { publicKey, alg: 'ES384', expiresAt: new Date(Date.now() - 1000) },
        { publicKey, alg: 'PS256' },
        { publicKey: JSON.stringify({ alg: 'PS384' }) },
        { publicKey: JSON.stringify({ crv: 'P-384' }) },
        { publicKey: JSON.stringify({ crv: 'P-521' }) },
        { publicKey: JSON.stringify({}) },
      ],
      clientRows: [{ disabled: false }],
    })
    mocks.jwtVerify
      .mockRejectedValueOnce(new Error('bad key'))
      .mockRejectedValueOnce(new Error('bad key'))
      .mockRejectedValueOnce(new Error('bad key'))
      .mockRejectedValueOnce(new Error('bad key'))
      .mockResolvedValueOnce({
        protectedHeader: { typ: 'at+jwt' },
        payload: { sub: 'user-1', azp: 'legacy-client' },
      })

    await expect(verifyOAuthAccessToken('jwt-token')).resolves.toEqual({
      userId: 'user-1',
      clientId: 'legacy-client',
      scopes: [],
    })
    expect(mocks.importJWK.mock.calls.map(([, alg]) => alg)).toEqual([
      'PS256',
      'PS384',
      'ES384',
      'ES512',
      'EdDSA',
    ])
  })

  it('rejects tokens with wrong typ, missing subject, mismatched client, or disabled client', async () => {
    const scenarios: Array<{
      payload: Record<string, unknown>
      header?: Record<string, unknown>
      clientRows?: unknown[]
    }> = [
      { payload: { sub: 'u', client_id: 'c' }, header: { typ: 'JWT' } },
      { payload: { client_id: 'c' } },
      { payload: { sub: 'u' } },
      { payload: { sub: 'u', client_id: 'c', azp: 'other' } },
      { payload: { sub: 'u', client_id: 'c' }, clientRows: [] },
      { payload: { sub: 'u', client_id: 'c' }, clientRows: [{ disabled: true }] },
    ]
    for (const scenario of scenarios) {
      mocks.jwtVerify.mockResolvedValueOnce({
        protectedHeader: scenario.header ?? { typ: 'at+jwt' },
        payload: scenario.payload,
      })
      mockDb({
        jwksRows: [{ publicKey }],
        clientRows: scenario.clientRows ?? [{ disabled: false }],
      })
      await expect(verifyOAuthAccessToken('jwt-token')).resolves.toBeNull()
    }
  })

  it('returns null when jwks loading fails or configuration is malformed', async () => {
    mockDb({ jwksError: new Error('db down') })
    await expect(verifyOAuthAccessToken('jwt-token')).resolves.toBeNull()

    mocks.jwtVerify.mockResolvedValue({
      protectedHeader: { typ: 'at+jwt' },
      payload: { sub: 'u', client_id: 'c', scope: 'profile:read' },
    })
    mockDb({ jwksRows: [{ publicKey }], clientRows: [{ disabled: false }] })
    process.env.KYLRIX_AUTH_BASE_URL = 'not-a-url'
    await expect(verifyOAuthAccessToken('jwt-token')).resolves.toEqual({
      userId: 'u',
      clientId: 'c',
      scopes: ['profile:read'],
    })
    expect(mocks.jwtVerify).toHaveBeenCalledWith(
      'jwt-token',
      { key: true },
      expect.objectContaining({
        issuer: ['not-a-url'],
        audience: expect.arrayContaining(['not-a-url', 'not-a-url/mcp']),
      }),
    )
  })
})
