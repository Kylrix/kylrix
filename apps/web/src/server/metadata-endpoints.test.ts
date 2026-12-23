import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  publicOrigin: vi.fn((request: Request) => new URL(request.url).origin),
}))

vi.mock('./auth', () => ({
  KYLRIX_OAUTH_SCOPES: ['openid', 'profile', 'notes:read'],
  authBaseURL: 'https://auth.example.test',
}))
vi.mock('./public-origin', () => ({
  publicOrigin: mocks.publicOrigin,
}))

import {
  metadataCorsHeaders,
  metadataOptions,
  protectedResourceHead,
  protectedResourceMetadata,
  protectedResourceResponse,
  wellKnownMetadataGet,
  wellKnownMetadataHead,
} from './oauth-metadata'
import { agentManifest, agentManifestOptions } from './agent-manifest'
import { robotsTxt, sitemapXml } from './seo'

beforeEach(() => {
  mocks.publicOrigin.mockImplementation((request: Request) => new URL(request.url).origin)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('oauth metadata endpoints', () => {
  it('builds protected resource metadata', () => {
    const request = new Request('http://localhost:3005/.well-known/oauth-protected-resource/mcp')
    expect(protectedResourceMetadata(request, '/mcp')).toEqual({
      resource: 'http://localhost:3005/mcp',
      authorization_servers: ['https://auth.example.test'],
      scopes_supported: ['openid', 'profile', 'notes:read'],
      bearer_methods_supported: ['header'],
      resource_name: 'Kylrix MCP',
      resource_documentation: 'https://auth.example.test/docs/mcp',
    })

    const response = protectedResourceResponse(request, '/mcp')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=300')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('returns metadata HEAD without a body and preserves headers', async () => {
    const request = new Request('http://localhost:3005/.well-known/oauth-protected-resource/mcp')
    const response = protectedResourceHead(request, '/mcp')
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('')
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, HEAD, OPTIONS')
  })

  it('handles metadata OPTIONS preflight', () => {
    const response = metadataOptions()
    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
    for (const [key, value] of Object.entries(metadataCorsHeaders)) {
      expect(response.headers.get(key)).toBe(value)
    }
  })

  it('wraps metadata handlers with CORS headers for GET and HEAD', async () => {
    const request = new Request('http://localhost:3005/.well-known/agent.json', {
      headers: { accept: 'application/json' },
    })
    const getResponse = await wellKnownMetadataGet(request, (incoming) => {
      expect(incoming).toBe(request)
      return new Response('hello', {
        status: 201,
        statusText: 'Created',
        headers: { 'x-custom': 'yes' },
      })
    })
    expect(getResponse.status).toBe(201)
    expect(getResponse.statusText).toBe('Created')
    expect(await getResponse.text()).toBe('hello')
    expect(getResponse.headers.get('x-custom')).toBe('yes')
    expect(getResponse.headers.get('access-control-allow-origin')).toBe('*')

    const headResponse = await wellKnownMetadataHead(request, async (incoming) => {
      expect(incoming.method).toBe('GET')
      expect(incoming.url).toBe(request.url)
      expect(incoming.headers.get('accept')).toBe('application/json')
      return new Response('body', { status: 202, headers: { 'x-custom': 'yes' } })
    })
    expect(headResponse.status).toBe(202)
    expect(await headResponse.text()).toBe('')
    expect(headResponse.headers.get('x-custom')).toBe('yes')
    expect(headResponse.headers.get('access-control-allow-headers')).toBe(
      'authorization, content-type, accept',
    )
  })
})

describe('seo responses', () => {
  it('renders robots.txt with crawler rules and sitemap URL', async () => {
    const response = robotsTxt(new Request('https://kylrix.test/robots.txt'))
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    const body = await response.text()
    expect(body).toContain('User-agent: *\n')
    expect(body).toContain('Allow: /\n')
    expect(body).toContain('Disallow: /app/\n')
    expect(body).toContain('Disallow: /*?*ref=*\n')
    expect(body).toContain('User-agent: GPTBot\n')
    expect(body).toContain(
      'User-agent: Bytespider\nUser-agent: PetalBot\nUser-agent: Scrapy\nUser-agent: CCBot\nDisallow: /\n',
    )
    expect(body).toContain('Sitemap: https://kylrix.test/sitemap.xml\n')
  })

  it('renders sitemap XML with all entries', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-05T06:07:08.000Z'))
    const response = sitemapXml(new Request('https://kylrix.test/sitemap.xml'))
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    const body = await response.text()
    expect(body).toContain('<loc>https://kylrix.test</loc>')
    expect(body).toContain('<loc>https://kylrix.test/pricing</loc>')
    expect(body).toContain('<loc>https://kylrix.test/sponsor</loc>')
    expect(body).toContain('<loc>https://kylrix.test/refund-policy</loc>')
    expect(body).toContain('<lastmod>2026-04-05T06:07:08.000Z</lastmod>')
    expect(body).toContain('<priority>1.0</priority>')
  })
})

describe('agent manifest endpoints', () => {
  it('returns the agent manifest with discovery URLs and CORS headers', async () => {
    const request = new Request('https://kylrix.test/.well-known/agent.json')
    const response = agentManifest(request)
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('cache-control')).toContain('max-age=3600')
    const manifest = await response.json()
    expect(manifest).toMatchObject({
      schema_version: '1.0.0',
      name_for_human: 'Kylrix',
      name_for_model: 'kylrix_agentic_os',
      legal_info_url: 'https://kylrix.test/terms-of-service',
      privacy_policy_url: 'https://kylrix.test/privacy-policy',
      pricing_url: 'https://kylrix.test/pricing',
      refund_policy_url: 'https://kylrix.test/refund-policy',
      feedback_url: 'https://kylrix.test/form/6aae3dab003a7247b90a',
      authentication: {
        type: 'bearer',
        token_format: 'kyl_pat_<uniqueId>_<secret>',
      },
    })
    expect(manifest.interfaces.mcp.url).toBe('https://kylrix.test/mcp')
    expect(manifest.interfaces.rest_api.base_url).toBe('https://kylrix.test/api/v1')
    expect(manifest.interfaces.rest_api.docs_url).toBe('https://kylrix.test/docs')
    expect(manifest.capabilities).toContain('vault:zero_exposure_encrypted_credentials_and_totp')
  })

  it('handles manifest OPTIONS preflight', () => {
    const response = agentManifestOptions()
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS')
    expect(response.headers.get('access-control-max-age')).toBe('86400')
  })
})
