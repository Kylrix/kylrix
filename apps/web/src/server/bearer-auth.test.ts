import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verifyBearer: vi.fn(),
  verifyOAuthAccessToken: vi.fn(),
  recordTokenRequestSignal: vi.fn(),
  isUserLocked: vi.fn(),
  enforceApiRateLimit: vi.fn(),
}))

vi.mock('./pats.server', () => ({
  PAT_SCOPES: ['profile:read', 'notes:read', 'vault:read'],
  verifyBearer: mocks.verifyBearer,
}))
vi.mock('./oauth-verify', () => ({
  verifyOAuthAccessToken: mocks.verifyOAuthAccessToken,
}))
vi.mock('./security-manager.server', () => ({
  recordTokenRequestSignal: mocks.recordTokenRequestSignal,
}))
vi.mock('./account-lock-store', () => ({
  isUserLocked: mocks.isUserLocked,
}))
vi.mock('./rate-limits', () => ({
  enforceApiRateLimit: mocks.enforceApiRateLimit,
}))

import { authenticateBearerRequest } from './bearer-auth'

const pat = {
  userId: 'user-1',
  scopes: ['profile:read'],
  tokenId: 'pat-1',
  kind: 'pat' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.verifyBearer.mockResolvedValue(null)
  mocks.verifyOAuthAccessToken.mockResolvedValue(null)
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.recordTokenRequestSignal.mockResolvedValue(undefined)
  mocks.enforceApiRateLimit.mockResolvedValue(undefined)
})

describe('authenticateBearerRequest', () => {
  it('returns null without a bearer or api key', async () => {
    expect(await authenticateBearerRequest(new Request('https://kylrix.test/api/v1/ideas'))).toBeNull()
    expect(mocks.verifyBearer).not.toHaveBeenCalled()
  })

  it('reads bearer and x-api-key credentials', async () => {
    mocks.verifyBearer.mockResolvedValue(pat)
    await expect(
      authenticateBearerRequest(
        new Request('https://kylrix.test/api/v1/ideas', {
          headers: { authorization: 'Bearer   secret-token ' },
        }),
      ),
    ).resolves.toBe(pat)
    expect(mocks.verifyBearer).toHaveBeenCalledWith('secret-token')
    expect(mocks.enforceApiRateLimit).toHaveBeenCalledWith(pat)

    await authenticateBearerRequest(
      new Request('https://kylrix.test/api/v1/ideas', {
        headers: { 'x-api-key': 'api-key' },
      }),
    )
    expect(mocks.verifyBearer).toHaveBeenLastCalledWith('api-key')

    await authenticateBearerRequest(
      new Request('https://kylrix.test/api/v1/ideas', {
        headers: { authorization: 'Bearer   ', 'x-api-key': 'fallback-key' },
      }),
    )
    expect(mocks.verifyBearer).toHaveBeenLastCalledWith('fallback-key')

    const callsBeforeBasic = mocks.verifyBearer.mock.calls.length
    await expect(
      authenticateBearerRequest(
        new Request('https://kylrix.test/api/v1/ideas', {
          headers: { authorization: 'Basic abc' },
        }),
      ),
    ).resolves.toBeNull()
    expect(mocks.verifyBearer).toHaveBeenCalledTimes(callsBeforeBasic)
  })

  it('rejects locked PAT users and swallows signal recording failures', async () => {
    mocks.verifyBearer.mockResolvedValue(pat)
    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(
      authenticateBearerRequest(
        new Request('https://kylrix.test/api/v1/ideas', {
          headers: { authorization: 'Bearer secret', 'x-api-key': 'k' },
        }),
      ),
    ).resolves.toBeNull()
    expect(mocks.recordTokenRequestSignal).not.toHaveBeenCalled()
    expect(mocks.enforceApiRateLimit).not.toHaveBeenCalled()

    mocks.isUserLocked.mockResolvedValue(false)
    mocks.recordTokenRequestSignal.mockRejectedValue(new Error('audit down'))
    await expect(
      authenticateBearerRequest(
        new Request('https://kylrix.test/api/v1/ideas', {
          headers: { authorization: 'Bearer secret' },
        }),
      ),
    ).resolves.toBe(pat)
    expect(mocks.recordTokenRequestSignal).toHaveBeenCalledWith(pat, expect.any(Request))
    expect(mocks.enforceApiRateLimit).toHaveBeenCalledWith(pat)
  })

  it('maps OAuth scopes and compatibility grants', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({
      userId: 'oauth-user',
      clientId: 'client-1',
      scopes: ['profile:read', 'unknown:scope', 'notes:read'],
    })
    const request = new Request('https://kylrix.test/api/v1/ideas', {
      headers: { authorization: 'Bearer oauth-token' },
    })
    await expect(authenticateBearerRequest(request)).resolves.toEqual({
      userId: 'oauth-user',
      scopes: ['profile:read', 'notes:read'],
      tokenId: 'oauth:client-1',
      kind: 'oauth',
    })
    expect(mocks.enforceApiRateLimit).toHaveBeenCalledWith({
      userId: 'oauth-user',
      scopes: ['profile:read', 'notes:read'],
      tokenId: 'oauth:client-1',
      kind: 'oauth',
    })

    mocks.isUserLocked.mockResolvedValueOnce(true)
    await expect(
      authenticateBearerRequest(
        new Request('https://kylrix.test/api/v1/ideas', {
          headers: { authorization: 'Bearer oauth-token' },
        }),
      ),
    ).resolves.toBeNull()
  })

  it('returns null when OAuth verification fails or token is missing', async () => {
    mocks.verifyOAuthAccessToken.mockRejectedValue(new Error('bad token'))
    await expect(
      authenticateBearerRequest(
        new Request('https://kylrix.test/api/v1/ideas', {
          headers: { authorization: 'Bearer oauth-token' },
        }),
      ),
    ).resolves.toBeNull()
    expect(mocks.enforceApiRateLimit).not.toHaveBeenCalled()
  })

  it('expands Gemini compatibility scopes only on MCP requests', async () => {
    const oauth = {
      userId: 'oauth-user',
      clientId: 'gemini',
      scopes: ['TRIGGER_TOOLS_AND_FUNCTION', 'vault:read'],
    }
    mocks.verifyOAuthAccessToken.mockResolvedValue(oauth)

    for (const path of ['/mcp', '/api/v1/mcp', '/api/mcp', '/api/v1/mcp/', '/api/v1/mcp/messages']) {
      const result = await authenticateBearerRequest(
        new Request(`https://kylrix.test${path}`, {
          headers: { authorization: 'Bearer oauth-token' },
        }),
      )
      expect(result?.scopes).toEqual(
        expect.arrayContaining(['vault:read', 'profile:read', 'notes:read', 'workspaces:read']),
      )
      expect(result?.scopes).not.toContain('billing:read')
      expect(result?.scopes).not.toContain('security:read')
    }

    const nonMcp = await authenticateBearerRequest(
      new Request('https://kylrix.test/api/v1/ideas', {
        headers: { authorization: 'Bearer oauth-token' },
      }),
    )
    expect(nonMcp?.scopes).toEqual(['vault:read'])

    mocks.verifyOAuthAccessToken.mockResolvedValue({
      userId: 'oauth-user',
      clientId: 'plain',
      scopes: ['profile:read'],
    })
    const noCompat = await authenticateBearerRequest(
      new Request('https://kylrix.test/mcp', {
        headers: { authorization: 'Bearer oauth-token' },
      }),
    )
    expect(noCompat?.scopes).toEqual(['profile:read'])
  })

  it('treats root URLs as non-MCP', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({
      userId: 'oauth-user',
      clientId: 'gemini',
      scopes: ['ACCESS_VIEW_MANAGE_MCP_CONTENT', 'notes:read'],
    })
    const result = await authenticateBearerRequest(
      new Request('https://kylrix.test', {
        headers: { authorization: 'Bearer oauth-token' },
      }),
    )
    expect(result?.scopes).toEqual(['notes:read'])
  })

  it('treats malformed request URLs as non-MCP', async () => {
    mocks.verifyOAuthAccessToken.mockResolvedValue({
      userId: 'oauth-user',
      clientId: 'gemini',
      scopes: ['ACCESS_VIEW_MANAGE_MCP_CONTENT', 'notes:read'],
    })
    const fakeRequest = {
      url: '::::',
      headers: new Headers({ authorization: 'Bearer oauth-token' }),
    } as unknown as Request
    const result = await authenticateBearerRequest(fakeRequest)
    expect(result?.scopes).toEqual(['notes:read'])
  })
})
