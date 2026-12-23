import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  agentManifest: vi.fn((request: Request) => ({ manifest: request.url })),
  agentManifestOptions: vi.fn(() => ({ manifestOptions: true })),
  authServerMetadata: vi.fn((auth: unknown) => ({ kind: 'auth-server', auth })),
  openIdConfig: vi.fn((auth: unknown) => ({ kind: 'openid', auth })),
  metadataOptions: vi.fn(() => ({ metadataOptions: true })),
  wellKnownMetadataGet: vi.fn((request: Request, handler: unknown) => ({
    kind: 'get',
    url: request.url,
    handler,
  })),
  wellKnownMetadataHead: vi.fn((request: Request, handler: unknown) => ({
    kind: 'head',
    url: request.url,
    handler,
  })),
  protectedResourceResponse: vi.fn((request: Request, path: string) => ({
    kind: 'resource',
    url: request.url,
    path,
  })),
  protectedResourceHead: vi.fn((request: Request, path: string) => ({
    kind: 'resource-head',
    url: request.url,
    path,
  })),
  select: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('@better-auth/oauth-provider', () => ({
  oauthProviderAuthServerMetadata: mocks.authServerMetadata,
  oauthProviderOpenIdConfigMetadata: mocks.openIdConfig,
}))

vi.mock('../server/auth', () => ({ auth: { id: 'auth' } }))

vi.mock('../server/oauth-metadata', () => ({
  metadataOptions: mocks.metadataOptions,
  wellKnownMetadataGet: mocks.wellKnownMetadataGet,
  wellKnownMetadataHead: mocks.wellKnownMetadataHead,
  protectedResourceHead: mocks.protectedResourceHead,
  protectedResourceResponse: mocks.protectedResourceResponse,
}))

vi.mock('../server/agent-manifest', () => ({
  agentManifest: mocks.agentManifest,
  agentManifestOptions: mocks.agentManifestOptions,
}))

vi.mock('../server/mcp-endpoint', () => ({
  mcpGet: (request: Request) => ({ mcp: 'get', url: request.url }),
  mcpHead: (request: Request) => ({ mcp: 'head', url: request.url }),
  mcpPreflight: () => ({ mcp: 'options' }),
  mcpRpc: (request: Request) => ({ mcp: 'post', url: request.url }),
}))

const dbRows = vi.hoisted(() => [] as unknown[])
vi.mock('../server/db/schema', () => ({ jwks: 'jwks-table' }))
vi.mock('../server/db/client', () => ({
  db: {
    select: () => ({
      from: (table: string) => {
        if (table !== 'jwks-table') throw new Error('unexpected table')
        return mocks.select()
      },
    }),
  },
}))

import { Route as AgentJson } from './[.]well-known/agent[.]json'
import { Route as AiPlugin } from './[.]well-known/ai-plugin[.]json'
import { Route as Jwks } from './[.]well-known/jwks[.]json'
import { Route as AuthServer } from './[.]well-known/oauth-authorization-server'
import { Route as AuthServerMcp } from './[.]well-known/oauth-authorization-server/mcp'
import { Route as AuthServerApiMcp } from './[.]well-known/oauth-authorization-server/api/mcp'
import { Route as AuthServerApiV1Mcp } from './[.]well-known/oauth-authorization-server/api/v1/mcp'
import { Route as OpenId } from './[.]well-known/openid-configuration'
import { Route as OpenIdMcp } from './[.]well-known/openid-configuration/mcp'
import { Route as OpenIdApiMcp } from './[.]well-known/openid-configuration/api/mcp'
import { Route as OpenIdApiV1Mcp } from './[.]well-known/openid-configuration/api/v1/mcp'
import { Route as Resource } from './[.]well-known/oauth-protected-resource'
import { Route as ResourceMcp } from './[.]well-known/oauth-protected-resource/mcp'
import { Route as ResourceApiMcp } from './[.]well-known/oauth-protected-resource/api/mcp'
import { Route as ResourceApiV1Mcp } from './[.]well-known/oauth-protected-resource/api/v1/mcp'
import { Route as OAuthAuthorize } from './oauth/authorize'
import { Route as LegacyMcp } from './api/mcp'
import { Route as McpV1 } from './api/v1/mcp'
import { Route as ShortMcp } from './mcp'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReturnValue(dbRows)
})

const request = new Request('https://kylrix.tech/.well-known/test')

describe('agent manifest routes', () => {
  it('delegates GET and OPTIONS to the agent manifest handlers', () => {
    for (const route of [AgentJson, AiPlugin] as any[]) {
      const handlers = route.server.handlers
      expect(handlers.GET({ request })).toEqual({ manifest: request.url })
      expect(handlers.OPTIONS()).toEqual({ manifestOptions: true })
    }
    expect(mocks.agentManifest).toHaveBeenCalledTimes(2)
    expect(mocks.agentManifestOptions).toHaveBeenCalledTimes(2)
  })
})

describe('JWKS route', () => {
  it('publishes filtered public keys and falls back on database failure', async () => {
    mocks.select.mockReturnValueOnce([
      {
        id: 'rsa',
        alg: 'RS256',
        publicKey: JSON.stringify({
          kty: 'RSA',
          n: 'n-value',
          e: 'AQAB',
          x: 1,
          y: 123,
        }),
      },
      {
        id: 'ed',
        alg: null,
        publicKey: JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: 'x-value', alg: 'EdDSA' }),
      },
      { id: 'oct', alg: 'HS256', publicKey: JSON.stringify({ kty: 'oct', k: 'secret' }) },
      { id: 'bad', alg: 'RS256', publicKey: 'not-json' },
      { id: 'empty', alg: null, publicKey: null },
    ])
    const response = await (Jwks as any).server.handlers.GET()
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(await response.json()).toEqual({
      keys: [
        { kid: 'rsa', kty: 'RSA', alg: 'RS256', use: 'sig', n: 'n-value', e: 'AQAB' },
        { kid: 'ed', kty: 'OKP', alg: 'EdDSA', use: 'sig', crv: 'Ed25519', x: 'x-value' },
        { kid: 'empty', alg: 'EdDSA', use: 'sig' },
      ],
    })

    mocks.select.mockRejectedValueOnce(new Error('db down'))
    const fallback = await (Jwks as any).server.handlers.GET()
    expect(fallback.status).toBe(200)
    expect(await fallback.json()).toEqual({ keys: [] })
  })
})

describe('OAuth and OpenID metadata routes', () => {
  it('delegates auth-server metadata with GET, HEAD, and OPTIONS', () => {
    const authRoutes = [AuthServer, AuthServerMcp, AuthServerApiMcp, AuthServerApiV1Mcp] as any[]
    for (const route of authRoutes) {
      const handlers = route.server.handlers
      expect(handlers.GET({ request })).toEqual({
        kind: 'get',
        url: request.url,
        handler: { kind: 'auth-server', auth: { id: 'auth' } },
      })
      expect(handlers.HEAD({ request })).toEqual({
        kind: 'head',
        url: request.url,
        handler: { kind: 'auth-server', auth: { id: 'auth' } },
      })
      expect(handlers.OPTIONS()).toEqual({ metadataOptions: true })
    }
  })

  it('delegates OpenID configuration metadata', () => {
    const openIdRoutes = [OpenId, OpenIdMcp, OpenIdApiMcp, OpenIdApiV1Mcp] as any[]
    for (const route of openIdRoutes) {
      const handlers = route.server.handlers
      expect(handlers.GET({ request })).toEqual({
        kind: 'get',
        url: request.url,
        handler: { kind: 'openid', auth: { id: 'auth' } },
      })
      expect(handlers.HEAD({ request })).toEqual({
        kind: 'head',
        url: request.url,
        handler: { kind: 'openid', auth: { id: 'auth' } },
      })
      expect(handlers.OPTIONS()).toEqual({ metadataOptions: true })
    }
  })

  it('publishes protected resource metadata for each endpoint', () => {
    const cases: [any, string][] = [
      [Resource, '/api/v1/mcp'],
      [ResourceMcp, '/mcp'],
      [ResourceApiMcp, '/api/mcp'],
      [ResourceApiV1Mcp, '/api/v1/mcp'],
    ]
    for (const [route, path] of cases) {
      const handlers = route.server.handlers
      expect(handlers.GET({ request })).toEqual({
        kind: 'resource',
        url: request.url,
        path,
      })
      expect(handlers.HEAD({ request })).toEqual({
        kind: 'resource-head',
        url: request.url,
        path,
      })
      expect(handlers.OPTIONS()).toEqual({ metadataOptions: true })
    }
  })
})

describe('authorize redirect and MCP routes', () => {
  it('redirects the legacy OAuth authorize path to the auth API', () => {
    const response = (OAuthAuthorize as any).server.handlers.GET({
      request: new Request('https://kylrix.tech/oauth/authorize?client_id=abc&state=1'),
    })
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://kylrix.tech/api/auth/oauth2/authorize?client_id=abc&state=1',
    )
  })

  it('delegates MCP routes to endpoint handlers', () => {
    for (const route of [LegacyMcp, McpV1, ShortMcp] as any[]) {
      const handlers = route.server.handlers
      expect(handlers.GET({ request })).toEqual({ mcp: 'get', url: request.url })
      expect(handlers.HEAD({ request })).toEqual({ mcp: 'head', url: request.url })
      expect(handlers.OPTIONS()).toEqual({ mcp: 'options' })
      expect(handlers.POST({ request })).toEqual({ mcp: 'post', url: request.url })
    }
  })
})
