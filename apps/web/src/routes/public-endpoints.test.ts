import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  robotsTxt: vi.fn(),
  sitemapXml: vi.fn(),
  agentManifest: vi.fn(),
  agentManifestOptions: vi.fn(),
  openIdMetadata: vi.fn(() => 'openid-handler'),
  authServerMetadata: vi.fn(() => 'auth-server-handler'),
  metadataOptions: vi.fn(() => new Response(null, { status: 204 })),
  wellKnownMetadataGet: vi.fn(),
  wellKnownMetadataHead: vi.fn(),
  protectedResourceResponse: vi.fn(),
  protectedResourceHead: vi.fn(),
  select: vi.fn(),
  from: vi.fn(),
  jwks: { table: 'jwks' },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
  }),
}))
vi.mock('../server/seo', () => ({
  robotsTxt: mocks.robotsTxt,
  sitemapXml: mocks.sitemapXml,
}))
vi.mock('../server/agent-manifest', () => ({
  agentManifest: mocks.agentManifest,
  agentManifestOptions: mocks.agentManifestOptions,
}))
vi.mock('@better-auth/oauth-provider', () => ({
  oauthProviderOpenIdConfigMetadata: mocks.openIdMetadata,
  oauthProviderAuthServerMetadata: mocks.authServerMetadata,
}))
vi.mock('../server/auth', () => ({ auth: { auth: true } }))
vi.mock('../server/oauth-metadata', () => ({
  metadataOptions: mocks.metadataOptions,
  wellKnownMetadataGet: mocks.wellKnownMetadataGet,
  wellKnownMetadataHead: mocks.wellKnownMetadataHead,
  protectedResourceResponse: mocks.protectedResourceResponse,
  protectedResourceHead: mocks.protectedResourceHead,
}))
vi.mock('../server/db/client', () => ({
  db: { select: mocks.select },
}))
vi.mock('../server/db/schema', () => ({ jwks: mocks.jwks }))

import { Route as RobotsRoute } from './robots[.]txt'
import { Route as SitemapRoute } from './sitemap[.]xml'
import { Route as AgentManifestRoute } from './[.]well-known/agent[.]json'
import { Route as PluginManifestRoute } from './[.]well-known/ai-plugin[.]json'
import { Route as OpenIdRoute } from './[.]well-known/openid-configuration'
import { Route as OpenIdMcpRoute } from './[.]well-known/openid-configuration/mcp'
import { Route as OpenIdApiMcpRoute } from './[.]well-known/openid-configuration/api/mcp'
import { Route as OpenIdApiV1McpRoute } from './[.]well-known/openid-configuration/api/v1/mcp'
import { Route as AuthServerRoute } from './[.]well-known/oauth-authorization-server'
import { Route as AuthServerMcpRoute } from './[.]well-known/oauth-authorization-server/mcp'
import { Route as AuthServerApiMcpRoute } from './[.]well-known/oauth-authorization-server/api/mcp'
import { Route as AuthServerApiV1McpRoute } from './[.]well-known/oauth-authorization-server/api/v1/mcp'
import { Route as ProtectedResourceRoute } from './[.]well-known/oauth-protected-resource'
import { Route as ProtectedResourceMcpRoute } from './[.]well-known/oauth-protected-resource/mcp'
import { Route as ProtectedResourceApiMcpRoute } from './[.]well-known/oauth-protected-resource/api/mcp'
import { Route as ProtectedResourceApiV1McpRoute } from './[.]well-known/oauth-protected-resource/api/v1/mcp'
import { Route as JwksRoute } from './[.]well-known/jwks[.]json'
import { Route as SyncBeaconRoute } from './api/sync-beacon'
import { Route as HealthRoute } from './api/health'

type Handler = (ctx: { request: Request }) => unknown
const handlers = (route: unknown) =>
  (route as { server: { handlers: Record<string, Handler> } }).server.handlers

const request = new Request('https://kylrix.tech/.well-known/test')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReturnValue({ from: mocks.from })
  mocks.from.mockResolvedValue([])
})

describe('robots, sitemap, manifests, and sync beacon', () => {
  it('delegates public metadata handlers', async () => {
    mocks.robotsTxt.mockReturnValue('robots')
    mocks.sitemapXml.mockReturnValue('sitemap')
    mocks.agentManifest.mockReturnValue('manifest')
    mocks.agentManifestOptions.mockReturnValue('options')

    expect(handlers(RobotsRoute).GET({ request })).toBe('robots')
    expect(mocks.robotsTxt).toHaveBeenCalledWith(request)
    expect(handlers(SitemapRoute).GET({ request })).toBe('sitemap')
    expect(mocks.sitemapXml).toHaveBeenCalledWith(request)

    for (const route of [AgentManifestRoute, PluginManifestRoute]) {
      expect(handlers(route).GET({ request })).toBe('manifest')
      expect(handlers(route).OPTIONS({ request })).toBe('options')
    }
    expect(mocks.agentManifest).toHaveBeenCalledWith(request)
    expect(mocks.agentManifestOptions).toHaveBeenCalledTimes(2)

    const response = handlers(SyncBeaconRoute).POST({ request }) as Response
    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
  })

  it('returns a health response with an ISO timestamp', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'))
    try {
      const response = handlers(HealthRoute).GET({ request }) as Response
      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
        status: 'ok',
        app: 'kylrix',
        timestamp: '2026-01-02T03:04:05.000Z',
      })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('OIDC and OAuth discovery routes', () => {
  it('serves OpenID configuration across all path variants', async () => {
    mocks.wellKnownMetadataGet.mockReturnValue('get-response')
    mocks.wellKnownMetadataHead.mockReturnValue('head-response')
    for (const route of [OpenIdRoute, OpenIdMcpRoute, OpenIdApiMcpRoute, OpenIdApiV1McpRoute]) {
      expect(handlers(route).GET({ request })).toBe('get-response')
      expect(mocks.wellKnownMetadataGet).toHaveBeenLastCalledWith(request, 'openid-handler')
      expect(handlers(route).HEAD({ request })).toBe('head-response')
      expect(mocks.wellKnownMetadataHead).toHaveBeenLastCalledWith(request, 'openid-handler')
      expect(handlers(route).OPTIONS({ request })).toBeInstanceOf(Response)
    }
  })

  it('serves authorization server metadata across all path variants', async () => {
    mocks.wellKnownMetadataGet.mockReturnValue('get-response')
    mocks.wellKnownMetadataHead.mockReturnValue('head-response')
    for (const route of [
      AuthServerRoute,
      AuthServerMcpRoute,
      AuthServerApiMcpRoute,
      AuthServerApiV1McpRoute,
    ]) {
      expect(handlers(route).GET({ request })).toBe('get-response')
      expect(mocks.wellKnownMetadataGet).toHaveBeenLastCalledWith(
        request,
        'auth-server-handler',
      )
      expect(handlers(route).HEAD({ request })).toBe('head-response')
      expect(mocks.wellKnownMetadataHead).toHaveBeenLastCalledWith(
        request,
        'auth-server-handler',
      )
      expect(handlers(route).OPTIONS({ request })).toBeInstanceOf(Response)
    }
  })

  it('serves protected resource metadata with the right resource paths', () => {
    mocks.protectedResourceResponse.mockReturnValue('get')
    mocks.protectedResourceHead.mockReturnValue('head')
    const cases: Array<[unknown, string]> = [
      [ProtectedResourceRoute, '/api/v1/mcp'],
      [ProtectedResourceMcpRoute, '/mcp'],
      [ProtectedResourceApiMcpRoute, '/api/mcp'],
      [ProtectedResourceApiV1McpRoute, '/api/v1/mcp'],
    ]
    for (const [route, resource] of cases) {
      expect(handlers(route).GET({ request })).toBe('get')
      expect(mocks.protectedResourceResponse).toHaveBeenLastCalledWith(request, resource)
      expect(handlers(route).HEAD({ request })).toBe('head')
      expect(mocks.protectedResourceHead).toHaveBeenLastCalledWith(request, resource)
      expect(handlers(route).OPTIONS({ request })).toBeInstanceOf(Response)
    }
  })
})

describe('JWKS route', () => {
  it('formats public JWKs and filters invalid or symmetric keys', async () => {
    mocks.from.mockResolvedValue([
      { id: 'oct', publicKey: JSON.stringify({ kty: 'oct', k: 'secret' }), alg: 'HS256' },
      {
        id: 'rsa',
        publicKey: JSON.stringify({
          kty: 'RSA',
          n: 'mod',
          e: 'AQAB',
          alg: 'RS256',
          crv: 5,
          x: 'x',
          y: 'y',
        }),
        alg: null,
      },
      {
        id: 'ed',
        publicKey: JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: 'pub', alg: 'EdDSA' }),
        alg: null,
      },
      { id: 'bad', publicKey: '{bad', alg: 'RS256' },
      { id: 'empty', publicKey: null, alg: 'RS256' },
      { id: 'plain', publicKey: '{}', alg: null },
    ])

    const response = (await handlers(JwksRoute).GET({ request })) as Response
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600')
    await expect(response.json()).resolves.toEqual({
      keys: [
        {
          kid: 'rsa',
          kty: 'RSA',
          alg: 'RS256',
          use: 'sig',
          n: 'mod',
          e: 'AQAB',
          x: 'x',
          y: 'y',
        },
        { kid: 'ed', kty: 'OKP', alg: 'EdDSA', use: 'sig', crv: 'Ed25519', x: 'pub' },
        { kid: 'empty', alg: 'RS256', use: 'sig' },
        { kid: 'plain', alg: 'EdDSA', use: 'sig' },
      ],
    })
    expect(mocks.select).toHaveBeenCalledTimes(1)
    expect(mocks.from).toHaveBeenCalledWith(mocks.jwks)
  })

  it('falls back to an empty key list on database errors', async () => {
    mocks.from.mockRejectedValue(new Error('db down'))
    const response = (await handlers(JwksRoute).GET({ request })) as Response
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBeNull()
    await expect(response.json()).resolves.toEqual({ keys: [] })
  })
})
