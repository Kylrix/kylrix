import { describe, expect, it, vi } from 'vitest'

vi.mock('./auth', () => ({
  KYLRIX_OAUTH_SCOPES: ['profile:read', 'notes:read'],
  authBaseURL: 'https://auth.kylrix.test',
}))
vi.mock('./public-origin', () => ({
  publicOrigin: (request: Request) => new URL(request.url).origin,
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

describe('oauth metadata helpers', () => {
  it('builds protected resource metadata', () => {
    const request = new Request('https://kylrix.test/.well-known/oauth-protected-resource')
    expect(protectedResourceMetadata(request, '/mcp')).toEqual({
      resource: 'https://kylrix.test/mcp',
      authorization_servers: ['https://auth.kylrix.test'],
      scopes_supported: ['profile:read', 'notes:read'],
      bearer_methods_supported: ['header'],
      resource_name: 'Kylrix MCP',
      resource_documentation: 'https://auth.kylrix.test/docs/mcp',
    })
  })

  it('returns JSON response, head response, and options preflight', async () => {
    const request = new Request('https://kylrix.test/.well-known/oauth-protected-resource')
    const response = protectedResourceResponse(request, '/api/mcp')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=300')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    await expect(response.json()).resolves.toMatchObject({ resource: 'https://kylrix.test/api/mcp' })

    const head = protectedResourceHead(request, '/mcp')
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect(head.headers.get('access-control-allow-origin')).toBe('*')

    const options = metadataOptions()
    expect(options.status).toBe(204)
    expect(await options.text()).toBe('')
    expect(options.headers.get('access-control-allow-origin')).toBe('*')
    expect(options.headers.get('access-control-allow-methods')).toBe('GET, HEAD, OPTIONS')
  })

  it('adds CORS headers to dynamic metadata GET responses', async () => {
    const response = await wellKnownMetadataGet(
      new Request('https://kylrix.test/.well-known/test'),
      () =>
        new Response('ok', {
          status: 201,
          statusText: 'Created',
          headers: { 'x-test': '1' },
        }),
    )
    expect(response.status).toBe(201)
    expect(response.statusText).toBe('Created')
    expect(response.headers.get('x-test')).toBe('1')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-allow-headers')).toBe(
      metadataCorsHeaders['access-control-allow-headers'],
    )
    expect(await response.text()).toBe('ok')
  })

  it('converts metadata HEAD requests into GET handler calls without a body', async () => {
    const handler = vi.fn(
      (request: Request) =>
        new Response(request.method === 'GET' ? 'get-body' : 'other', {
          status: 200,
          headers: { 'content-type': 'application/json', 'cache-control': 'public' },
        }),
    )
    const headRequest = new Request('https://kylrix.test/.well-known/test', {
      method: 'HEAD',
      headers: { 'x-custom': 'yes' },
    })
    const response = await wellKnownMetadataHead(headRequest, handler)
    expect(handler).toHaveBeenCalledTimes(1)
    const passed = handler.mock.calls[0][0] as Request
    expect(passed.method).toBe('GET')
    expect(passed.headers.get('x-custom')).toBe('yes')
    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })
})
