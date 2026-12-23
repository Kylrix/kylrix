import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  robotsTxt: vi.fn(),
  sitemapXml: vi.fn(),
  handleBachsWebhook: vi.fn(),
  handleKelviqWebhook: vi.fn(),
  handleBlockBeeWebhook: vi.fn(),
  agentManifest: vi.fn(),
  agentManifestOptions: vi.fn(),
  mcpGet: vi.fn(),
  mcpHead: vi.fn(),
  mcpPreflight: vi.fn(),
  mcpRpc: vi.fn(),
  handleDiscordGet: vi.fn(),
  handleDiscordPost: vi.fn(),
  metadataOptions: vi.fn(),
  protectedResourceResponse: vi.fn(),
  protectedResourceHead: vi.fn(),
  wellKnownMetadataGet: vi.fn(),
  wellKnownMetadataHead: vi.fn(),
  authMetadata: vi.fn(() => ({ metadata: 'auth' })),
  oidcMetadata: vi.fn(() => ({ metadata: 'oidc' })),
  authHandler: vi.fn(),
  routes: [] as string[],
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => {
    mocks.routes.push(path)
    return { path, ...options }
  },
}))

vi.mock('../server/seo', () => ({
  robotsTxt: mocks.robotsTxt,
  sitemapXml: mocks.sitemapXml,
}))

vi.mock('../server/billing/webhooks', () => ({
  handleBachsWebhook: mocks.handleBachsWebhook,
  handleKelviqWebhook: mocks.handleKelviqWebhook,
  handleBlockBeeWebhook: mocks.handleBlockBeeWebhook,
}))

vi.mock('../server/agent-manifest', () => ({
  agentManifest: mocks.agentManifest,
  agentManifestOptions: mocks.agentManifestOptions,
}))

vi.mock('../server/mcp-endpoint', () => ({
  mcpGet: mocks.mcpGet,
  mcpHead: mocks.mcpHead,
  mcpPreflight: mocks.mcpPreflight,
  mcpRpc: mocks.mcpRpc,
}))

vi.mock('../server/discord', () => ({
  handleDiscordGet: mocks.handleDiscordGet,
  handleDiscordPost: mocks.handleDiscordPost,
}))

vi.mock('../server/oauth-metadata', () => ({
  metadataOptions: mocks.metadataOptions,
  protectedResourceResponse: mocks.protectedResourceResponse,
  protectedResourceHead: mocks.protectedResourceHead,
  wellKnownMetadataGet: mocks.wellKnownMetadataGet,
  wellKnownMetadataHead: mocks.wellKnownMetadataHead,
}))

vi.mock('@better-auth/oauth-provider', () => ({
  oauthProviderAuthServerMetadata: mocks.authMetadata,
  oauthProviderOpenIdConfigMetadata: mocks.oidcMetadata,
}))

vi.mock('../server/auth', () => ({
  auth: { handler: mocks.authHandler },
}))

const robots = await import('./robots[.]txt')
const sitemap = await import('./sitemap[.]xml')
const health = await import('./api/health')
const syncBeacon = await import('./api/sync-beacon')
const bachsNotify = await import('./billing.bachs.notify')
const kelviqNotify = await import('./billing.kelviq.notify')
const blockbeeNotify = await import('./billing.notify')
const agentJson = await import('./[.]well-known/agent[.]json')
const aiPluginJson = await import('./[.]well-known/ai-plugin[.]json')
const bachsWebhook = await import('./api/webhooks/bachs')
const kelviqWebhook = await import('./api/webhooks/kelviq')
const apiV1Mcp = await import('./api/v1/mcp')
const apiMcp = await import('./api/mcp')
const shortMcp = await import('./mcp')
const authorize = await import('./oauth/authorize')
const discord = await import('./api/discord')
const discordInteractions = await import('./api/discord/interactions')
const protectedRoot = await import('./[.]well-known/oauth-protected-resource')
const protectedMcp = await import('./[.]well-known/oauth-protected-resource/mcp')
const protectedApiMcp = await import('./[.]well-known/oauth-protected-resource/api/mcp')
const protectedApiV1Mcp = await import('./[.]well-known/oauth-protected-resource/api/v1/mcp')
const authServerRoot = await import('./[.]well-known/oauth-authorization-server')
const openidRoot = await import('./[.]well-known/openid-configuration')
const authServerMcp = await import('./[.]well-known/oauth-authorization-server/mcp')
const authServerApiMcp = await import('./[.]well-known/oauth-authorization-server/api/mcp')
const authServerApiV1Mcp = await import('./[.]well-known/oauth-authorization-server/api/v1/mcp')
const openidMcp = await import('./[.]well-known/openid-configuration/mcp')
const openidApiMcp = await import('./[.]well-known/openid-configuration/api/mcp')
const openidApiV1Mcp = await import('./[.]well-known/openid-configuration/api/v1/mcp')
const token = await import('./api/v1/oauth/token')
const messages = await import('./api/v1/mcp/messages')
const userinfo = await import('./api/v1/oauth/userinfo')

function handlers(route: { server?: { handlers?: Record<string, Function> } }) {
  return route.server?.handlers ?? {}
}

const request = (path = '/test', init?: RequestInit) =>
  new Request(`https://kylrix.tech${path}`, init)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.routes.length = 0
  mocks.robotsTxt.mockReturnValue('robots')
  mocks.sitemapXml.mockReturnValue('sitemap')
  mocks.handleBachsWebhook.mockResolvedValue('bachs-response')
  mocks.handleKelviqWebhook.mockResolvedValue('kelviq-response')
  mocks.handleBlockBeeWebhook.mockResolvedValue('blockbee-response')
  mocks.agentManifest.mockReturnValue('manifest')
  mocks.agentManifestOptions.mockReturnValue('manifest-options')
  mocks.mcpGet.mockReturnValue('mcp-get')
  mocks.mcpHead.mockReturnValue('mcp-head')
  mocks.mcpPreflight.mockReturnValue('mcp-options')
  mocks.mcpRpc.mockReturnValue('mcp-post')
  mocks.handleDiscordGet.mockResolvedValue('discord-get')
  mocks.handleDiscordPost.mockResolvedValue('discord-post')
  mocks.metadataOptions.mockReturnValue('metadata-options')
  mocks.protectedResourceResponse.mockReturnValue('protected-get')
  mocks.protectedResourceHead.mockReturnValue('protected-head')
  mocks.wellKnownMetadataGet.mockReturnValue('metadata-get')
  mocks.wellKnownMetadataHead.mockReturnValue('metadata-head')
  mocks.authHandler.mockResolvedValue('auth-response')
})

describe('basic route handlers', () => {
  it('serves robots, sitemap, health, and sync beacons', async () => {
    const robotsReq = request('/robots.txt')
    expect(handlers(robots.Route).GET({ request: robotsReq })).toBe('robots')
    expect(mocks.robotsTxt).toHaveBeenCalledWith(robotsReq)

    const sitemapReq = request('/sitemap.xml')
    expect(handlers(sitemap.Route).GET({ request: sitemapReq })).toBe('sitemap')
    expect(mocks.sitemapXml).toHaveBeenCalledWith(sitemapReq)

    const healthRes = handlers(health.Route).GET()
    expect(healthRes.status).toBe(200)
    expect(await healthRes.json()).toEqual({
      status: 'ok',
      app: 'kylrix',
      timestamp: expect.any(String),
    })

    const beacon = handlers(syncBeacon.Route).POST()
    expect(beacon.status).toBe(204)
    expect(await beacon.text()).toBe('')
  })

  it('serves webhook endpoints and delegates POST requests', async () => {
    for (const [route, text, delegate] of [
      [bachsNotify.Route, 'Bachs webhook endpoint active', mocks.handleBachsWebhook],
      [bachsWebhook.Route, 'Bachs webhook endpoint active', mocks.handleBachsWebhook],
      [kelviqNotify.Route, 'Kelviq webhook endpoint active', mocks.handleKelviqWebhook],
      [kelviqWebhook.Route, 'Kelviq webhook endpoint active', mocks.handleKelviqWebhook],
      [blockbeeNotify.Route, '*ok*', mocks.handleBlockBeeWebhook],
    ] as const) {
      const getRes = handlers(route).GET()
      expect(getRes.status).toBe(200)
      expect(await getRes.text()).toBe(text)
      const req = request('/webhook')
      await handlers(route).POST({ request: req })
      expect(delegate).toHaveBeenCalledWith(req)
    }
  })

  it('serves agent manifest endpoints', () => {
    for (const route of [agentJson.Route, aiPluginJson.Route]) {
      const req = request('/.well-known/agent.json')
      expect(handlers(route).GET({ request: req })).toBe('manifest')
      expect(mocks.agentManifest).toHaveBeenLastCalledWith(req)
      expect(handlers(route).OPTIONS()).toBe('manifest-options')
    }
  })

  it('serves all MCP endpoint aliases', () => {
    for (const route of [apiV1Mcp.Route, apiMcp.Route, shortMcp.Route]) {
      const req = request('/mcp')
      expect(handlers(route).GET({ request: req })).toBe('mcp-get')
      expect(handlers(route).HEAD({ request: req })).toBe('mcp-head')
      expect(handlers(route).OPTIONS()).toBe('mcp-options')
      expect(handlers(route).POST({ request: req })).toBe('mcp-post')
      expect(mocks.mcpGet).toHaveBeenLastCalledWith(req)
      expect(mocks.mcpHead).toHaveBeenLastCalledWith(req)
      expect(mocks.mcpRpc).toHaveBeenLastCalledWith(req)
    }
  })
})

describe('oauth and discord route handlers', () => {
  it('redirects oauth authorization preserving query parameters', () => {
    const res = handlers(authorize.Route).GET({
      request: request('/oauth/authorize?client_id=abc&state=xyz'),
    })
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe(
      'https://kylrix.tech/api/auth/oauth2/authorize?client_id=abc&state=xyz',
    )
  })

  it('serves discord endpoints with CORS headers', async () => {
    for (const route of [discord.Route, discordInteractions.Route]) {
      const options = handlers(route).OPTIONS()
      expect(options.status).toBe(204)
      expect(options.headers.get('access-control-allow-origin')).toBe('*')
      expect(options.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')

      const req = request('/api/discord', { method: 'POST' })
      await expect(handlers(route).GET({ request: req })).resolves.toBe('discord-get')
      await expect(handlers(route).POST({ request: req })).resolves.toBe('discord-post')
      expect(mocks.handleDiscordGet).toHaveBeenLastCalledWith(req)
      expect(mocks.handleDiscordPost).toHaveBeenLastCalledWith(req)
    }
  })

  it('serves protected resource metadata for each endpoint path', () => {
    for (const [route, path] of [
      [protectedRoot.Route, '/api/v1/mcp'],
      [protectedMcp.Route, '/mcp'],
      [protectedApiMcp.Route, '/api/mcp'],
      [protectedApiV1Mcp.Route, '/api/v1/mcp'],
    ] as const) {
      const req = request('/.well-known/oauth-protected-resource')
      expect(handlers(route).GET({ request: req })).toBe('protected-get')
      expect(mocks.protectedResourceResponse).toHaveBeenLastCalledWith(req, path)
      expect(handlers(route).HEAD({ request: req })).toBe('protected-head')
      expect(mocks.protectedResourceHead).toHaveBeenLastCalledWith(req, path)
      expect(handlers(route).OPTIONS()).toBe('metadata-options')
    }
  })

  it('serves authorization server and OIDC metadata for each path', () => {
    for (const route of [
      authServerRoot.Route,
      authServerMcp.Route,
      authServerApiMcp.Route,
      authServerApiV1Mcp.Route,
    ]) {
      const req = request('/.well-known/oauth-authorization-server')
      expect(handlers(route).GET({ request: req })).toBe('metadata-get')
      expect(mocks.wellKnownMetadataGet).toHaveBeenLastCalledWith(req, { metadata: 'auth' })
      expect(handlers(route).HEAD({ request: req })).toBe('metadata-head')
      expect(mocks.wellKnownMetadataHead).toHaveBeenLastCalledWith(req, { metadata: 'auth' })
      expect(handlers(route).OPTIONS()).toBe('metadata-options')
    }

    for (const route of [
      openidRoot.Route,
      openidMcp.Route,
      openidApiMcp.Route,
      openidApiV1Mcp.Route,
    ]) {
      const req = request('/.well-known/openid-configuration')
      expect(handlers(route).GET({ request: req })).toBe('metadata-get')
      expect(mocks.wellKnownMetadataGet).toHaveBeenLastCalledWith(req, { metadata: 'oidc' })
      expect(handlers(route).HEAD({ request: req })).toBe('metadata-head')
      expect(mocks.wellKnownMetadataHead).toHaveBeenLastCalledWith(req, { metadata: 'oidc' })
      expect(handlers(route).OPTIONS()).toBe('metadata-options')
    }
  })

  it('proxies token and userinfo endpoints to Better Auth', async () => {
    const tokenOptions = handlers(token.Route).OPTIONS()
    expect(tokenOptions.status).toBe(204)
    expect(tokenOptions.headers.get('access-control-allow-origin')).toBe('*')
    const tokenReq = request('/api/v1/oauth/token?x=1', {
      method: 'POST',
      headers: { authorization: 'Bearer token', 'x-custom': 'yes' },
      body: 'grant_type=authorization_code',
    })
    await expect(handlers(token.Route).POST({ request: tokenReq })).resolves.toBe('auth-response')
    const forwardedToken = mocks.authHandler.mock.calls[0][0] as Request
    expect(forwardedToken.url).toBe('https://kylrix.tech/api/auth/oauth2/token?x=1')
    expect(forwardedToken.method).toBe('POST')
    expect(forwardedToken.headers.get('authorization')).toBe('Bearer token')
    expect(forwardedToken.headers.get('x-custom')).toBe('yes')
    expect(await forwardedToken.text()).toBe('grant_type=authorization_code')

    const userinfoOptions = handlers(userinfo.Route).OPTIONS()
    expect(userinfoOptions.status).toBe(204)
    expect(userinfoOptions.headers.get('access-control-allow-methods')).toBe(
      'GET, POST, OPTIONS',
    )
    const getReq = request('/api/v1/oauth/userinfo?y=2', {
      headers: { authorization: 'Bearer token' },
    })
    await expect(handlers(userinfo.Route).GET({ request: getReq })).resolves.toBe(
      'auth-response',
    )
    const forwardedGet = mocks.authHandler.mock.calls[1][0] as Request
    expect(forwardedGet.url).toBe('https://kylrix.tech/api/auth/oauth2/userinfo?y=2')
    expect(forwardedGet.method).toBe('GET')
    expect(forwardedGet.headers.get('authorization')).toBe('Bearer token')

    const postReq = request('/api/v1/oauth/userinfo', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'token=abc',
    })
    await expect(handlers(userinfo.Route).POST({ request: postReq })).resolves.toBe(
      'auth-response',
    )
    const forwardedPost = mocks.authHandler.mock.calls[2][0] as Request
    expect(forwardedPost.method).toBe('POST')
    expect(forwardedPost.headers.get('content-type')).toBe(
      'application/x-www-form-urlencoded',
    )
    expect(await forwardedPost.text()).toBe('token=abc')
  })

  it('retires the legacy SSE transport with CORS responses', async () => {
    const options = handlers(messages.Route).OPTIONS()
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-origin')).toBe('*')
    expect(options.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')

    for (const method of ['POST', 'GET', 'DELETE'] as const) {
      const res = await handlers(messages.Route)[method]()
      expect(res.status).toBe(410)
      expect(res.headers.get('access-control-allow-origin')).toBe('*')
      expect(res.headers.get('content-type')).toBe('application/json')
      expect(await res.json()).toEqual({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32000,
          message:
            'The legacy SSE transport is retired. POST JSON-RPC directly to /api/v1/mcp.',
        },
      })
    }
  })
})
