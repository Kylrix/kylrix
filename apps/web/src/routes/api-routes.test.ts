import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  mcpGet: vi.fn(),
  mcpHead: vi.fn(),
  mcpPreflight: vi.fn(),
  mcpRpc: vi.fn(),
  handler: vi.fn(),
  handleDiscordGet: vi.fn(),
  handleDiscordPost: vi.fn(),
  handleBachsWebhook: vi.fn(),
  handleKelviqWebhook: vi.fn(),
  handleBlockBeeWebhook: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({
    path,
    ...config,
  }),
}))
vi.mock('../server/mcp-endpoint', () => ({
  mcpGet: mocks.mcpGet,
  mcpHead: mocks.mcpHead,
  mcpPreflight: mocks.mcpPreflight,
  mcpRpc: mocks.mcpRpc,
}))
vi.mock('../server/auth', () => ({
  auth: { handler: mocks.handler },
}))
vi.mock('../server/discord', () => ({
  handleDiscordGet: mocks.handleDiscordGet,
  handleDiscordPost: mocks.handleDiscordPost,
}))
vi.mock('../server/billing/webhooks', () => ({
  handleBachsWebhook: mocks.handleBachsWebhook,
  handleKelviqWebhook: mocks.handleKelviqWebhook,
  handleBlockBeeWebhook: mocks.handleBlockBeeWebhook,
}))

import { Route as ApiMcpRoute } from './api/mcp'
import { Route as McpRoute } from './mcp'
import { Route as ApiV1McpRoute } from './api/v1/mcp'
import { Route as McpMessagesRoute } from './api/v1/mcp/messages'
import { Route as OAuthTokenRoute } from './api/v1/oauth/token'
import { Route as OAuthUserinfoRoute } from './api/v1/oauth/userinfo'
import { Route as DiscordRoute } from './api/discord'
import { Route as DiscordInteractionsRoute } from './api/discord/interactions'
import { Route as BachsWebhookRoute } from './api/webhooks/bachs'
import { Route as KelviqWebhookRoute } from './api/webhooks/kelviq'
import { Route as BachsNotifyRoute } from './billing.bachs.notify'
import { Route as KelviqNotifyRoute } from './billing.kelviq.notify'
import { Route as BillingNotifyRoute } from './billing.notify'
import { Route as OAuthAuthorizeRoute } from './oauth/authorize'

type Handler = (ctx: { request: Request }) => unknown
const handlers = (route: unknown) =>
  (route as { server: { handlers: Record<string, Handler> } }).server.handlers

const request = new Request('https://kylrix.tech/api/test?x=1', {
  method: 'POST',
  headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
  body: '{"jsonrpc":"2.0"}',
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('MCP endpoint routes', () => {
  it('delegates all methods on every MCP endpoint alias', () => {
    mocks.mcpGet.mockReturnValue('get')
    mocks.mcpHead.mockReturnValue('head')
    mocks.mcpPreflight.mockReturnValue('options')
    mocks.mcpRpc.mockReturnValue('post')
    for (const route of [ApiMcpRoute, McpRoute, ApiV1McpRoute]) {
      const h = handlers(route)
      expect(h.GET({ request })).toBe('get')
      expect(h.HEAD({ request })).toBe('head')
      expect(h.OPTIONS({ request })).toBe('options')
      expect(h.POST({ request })).toBe('post')
    }
    expect(mocks.mcpGet).toHaveBeenCalledTimes(3)
    expect(mocks.mcpGet).toHaveBeenCalledWith(request)
    expect(mocks.mcpHead).toHaveBeenCalledWith(request)
    expect(mocks.mcpPreflight).toHaveBeenCalledTimes(3)
    expect(mocks.mcpRpc).toHaveBeenCalledWith(request)
  })

  it('retires legacy SSE message transport with 410 and CORS headers', async () => {
    const h = handlers(McpMessagesRoute)
    const options = h.OPTIONS({ request }) as Response
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-origin')).toBe('*')
    expect(options.headers.get('access-control-allow-headers')).toBe('*')
    expect(options.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')

    for (const method of ['POST', 'GET', 'DELETE'] as const) {
      const response = h[method]({ request }) as Response
      expect(response.status).toBe(410)
      expect(response.headers.get('content-type')).toBe('application/json')
      expect(response.headers.get('access-control-allow-origin')).toBe('*')
      await expect(response.json()).resolves.toMatchObject({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: expect.stringContaining('legacy SSE') },
      })
    }
  })
})

describe('OAuth alias routes', () => {
  it('redirects token requests to the Better Auth OAuth token endpoint', async () => {
    const h = handlers(OAuthTokenRoute)
    const options = h.OPTIONS({ request }) as Response
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')

    mocks.handler.mockResolvedValue(new Response('token', { status: 200 }))
    const response = (await h.POST({ request })) as Response
    expect(response.status).toBe(200)
    const forwarded = mocks.handler.mock.calls[0][0] as Request
    expect(forwarded.url).toBe('https://kylrix.tech/api/auth/oauth2/token?x=1')
    expect(forwarded.method).toBe('POST')
    expect(forwarded.headers.get('authorization')).toBe('Bearer token')
    await expect(forwarded.text()).resolves.toBe('{"jsonrpc":"2.0"}')
  })

  it('redirects userinfo GET and POST requests to Better Auth', async () => {
    const h = handlers(OAuthUserinfoRoute)
    const options = h.OPTIONS({ request }) as Response
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')

    mocks.handler.mockResolvedValueOnce(new Response('get', { status: 200 }))
    const getResponse = (await h.GET({ request })) as Response
    expect(getResponse.status).toBe(200)
    const getForwarded = mocks.handler.mock.calls[0][0] as Request
    expect(getForwarded.url).toBe('https://kylrix.tech/api/auth/oauth2/userinfo?x=1')
    expect(getForwarded.method).toBe('GET')
    expect(getForwarded.headers.get('authorization')).toBe('Bearer token')

    const postRequest = new Request('https://kylrix.tech/api/v1/oauth/userinfo?x=1', {
      method: 'POST',
      headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
      body: '{"jsonrpc":"2.0"}',
    })
    mocks.handler.mockResolvedValueOnce(new Response('post', { status: 201 }))
    const postResponse = (await h.POST({ request: postRequest })) as Response
    expect(postResponse.status).toBe(201)
    const postForwarded = mocks.handler.mock.calls[1][0] as Request
    expect(postForwarded.url).toBe('https://kylrix.tech/api/auth/oauth2/userinfo?x=1')
    expect(postForwarded.method).toBe('POST')
    await expect(postForwarded.text()).resolves.toBe('{"jsonrpc":"2.0"}')
  })

  it('redirects authorize requests with a 307 to Better Auth', () => {
    const response = handlers(OAuthAuthorizeRoute).GET({ request }) as Response
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://kylrix.tech/api/auth/oauth2/authorize?x=1',
    )
  })
})

describe('Discord, webhook, and billing routes', () => {
  it('serves Discord handlers and CORS preflight on both paths', async () => {
    mocks.handleDiscordGet.mockResolvedValue('get')
    mocks.handleDiscordPost.mockResolvedValue('post')
    for (const route of [DiscordRoute, DiscordInteractionsRoute]) {
      const h = handlers(route)
      const options = h.OPTIONS({ request }) as Response
      expect(options.status).toBe(204)
      expect(options.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')
      await expect(h.GET({ request })).resolves.toBe('get')
      await expect(h.POST({ request })).resolves.toBe('post')
    }
    expect(mocks.handleDiscordGet).toHaveBeenCalledWith(request)
    expect(mocks.handleDiscordPost).toHaveBeenCalledWith(request)
  })

  it('serves provider webhook endpoints and health messages', async () => {
    mocks.handleBachsWebhook.mockResolvedValue('bachs')
    mocks.handleKelviqWebhook.mockResolvedValue('kelviq')
    mocks.handleBlockBeeWebhook.mockResolvedValue('blockbee')

    for (const [route, label, post] of [
      [BachsWebhookRoute, 'Bachs webhook endpoint active', mocks.handleBachsWebhook],
      [KelviqWebhookRoute, 'Kelviq webhook endpoint active', mocks.handleKelviqWebhook],
      [BachsNotifyRoute, 'Bachs webhook endpoint active', mocks.handleBachsWebhook],
      [KelviqNotifyRoute, 'Kelviq webhook endpoint active', mocks.handleKelviqWebhook],
      [BillingNotifyRoute, '*ok*', mocks.handleBlockBeeWebhook],
    ] as const) {
      const h = handlers(route)
      const get = h.GET({ request }) as Response
      expect(get.status).toBe(200)
      await expect(get.text()).resolves.toBe(label)
      await expect(h.POST({ request })).resolves.toBe(await post(request))
    }
    expect(mocks.handleBachsWebhook).toHaveBeenCalledWith(request)
    expect(mocks.handleKelviqWebhook).toHaveBeenCalledWith(request)
    expect(mocks.handleBlockBeeWebhook).toHaveBeenCalledWith(request)
  })
})
