import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  blockBee: vi.fn((request: Request) => ({ webhook: 'blockbee', url: request.url })),
  bachs: vi.fn((request: Request) => ({ webhook: 'bachs', url: request.url })),
  kelviq: vi.fn((request: Request) => ({ webhook: 'kelviq', url: request.url })),
  discordGet: vi.fn(async (request: Request) => ({ discord: 'get', url: request.url })),
  discordPost: vi.fn(async (request: Request) => ({ discord: 'post', url: request.url })),
  authHandler: vi.fn(),
  captured: null as null | {
    url: string
    method: string
    authorization: string | null
    body: string
  },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../server/billing/webhooks', () => ({
  handleBlockBeeWebhook: mocks.blockBee,
  handleBachsWebhook: mocks.bachs,
  handleKelviqWebhook: mocks.kelviq,
}))

vi.mock('../server/discord', () => ({
  handleDiscordGet: mocks.discordGet,
  handleDiscordPost: mocks.discordPost,
}))

vi.mock('../server/auth', () => ({
  auth: {
    handler: async (request: Request) => {
      mocks.captured = {
        url: request.url,
        method: request.method,
        authorization: request.headers.get('authorization'),
        body: await request.text(),
      }
      return new Response('auth-ok', { status: 200 })
    },
  },
}))

import { Route as Health } from './api/health'
import { Route as SyncBeacon } from './api/sync-beacon'
import { Route as BillingNotify } from './billing.notify'
import { Route as BillingBachsNotify } from './billing.bachs.notify'
import { Route as BillingKelviqNotify } from './billing.kelviq.notify'
import { Route as WebhookBachs } from './api/webhooks/bachs'
import { Route as WebhookKelviq } from './api/webhooks/kelviq'
import { Route as Discord } from './api/discord'
import { Route as DiscordInteractions } from './api/discord/interactions'
import { Route as McpMessages } from './api/v1/mcp/messages'
import { Route as OAuthToken } from './api/v1/oauth/token'
import { Route as OAuthUserInfo } from './api/v1/oauth/userinfo'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.captured = null
})

const request = new Request('https://kylrix.tech/test')

describe('health and sync beacon routes', () => {
  it('returns health metadata and accepts sync beacons', async () => {
    const response = (Health as any).server.handlers.GET()
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.status).toBe('ok')
    expect(body.app).toBe('kylrix')
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false)

    const beacon = (SyncBeacon as any).server.handlers.POST()
    expect(beacon.status).toBe(204)
  })
})

describe('billing webhook alias routes', () => {
  it('reports active endpoints and delegates POSTs', async () => {
    const blockBeeGet = (BillingNotify as any).server.handlers.GET()
    expect(blockBeeGet.status).toBe(200)
    expect(await blockBeeGet.text()).toBe('*ok*')
    expect((BillingNotify as any).server.handlers.POST({ request })).toEqual({
      webhook: 'blockbee',
      url: request.url,
    })

    for (const route of [BillingBachsNotify, WebhookBachs] as any[]) {
      const get = route.server.handlers.GET()
      expect(get.status).toBe(200)
      expect(await get.text()).toBe('Bachs webhook endpoint active')
      expect(route.server.handlers.POST({ request })).toEqual({
        webhook: 'bachs',
        url: request.url,
      })
    }

    for (const route of [BillingKelviqNotify, WebhookKelviq] as any[]) {
      const get = route.server.handlers.GET()
      expect(get.status).toBe(200)
      expect(await get.text()).toBe('Kelviq webhook endpoint active')
      expect(route.server.handlers.POST({ request })).toEqual({
        webhook: 'kelviq',
        url: request.url,
      })
    }
  })
})

describe('discord routes', () => {
  it('handles CORS preflight and delegates GET/POST', async () => {
    for (const route of [Discord, DiscordInteractions] as any[]) {
      const handlers = route.server.handlers
      const options = handlers.OPTIONS()
      expect(options.status).toBe(204)
      expect(options.headers.get('access-control-allow-origin')).toBe('*')
      expect(options.headers.get('access-control-allow-headers')).toBe(
        'authorization, content-type',
      )
      expect(options.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')
      expect(await handlers.GET({ request })).toEqual({ discord: 'get', url: request.url })
      expect(await handlers.POST({ request })).toEqual({ discord: 'post', url: request.url })
    }
  })
})

describe('retired MCP SSE messages route', () => {
  it('advertises CORS and returns 410 for legacy transports', async () => {
    const handlers = (McpMessages as any).server.handlers
    const options = handlers.OPTIONS()
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-headers')).toBe('*')

    for (const method of ['POST', 'GET', 'DELETE'] as const) {
      const response = handlers[method]()
      expect(response.status).toBe(410)
      expect(response.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')
      expect(await response.json()).toEqual({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32000,
          message: 'The legacy SSE transport is retired. POST JSON-RPC directly to /api/v1/mcp.',
        },
      })
    }
  })
})

describe('OAuth token and userinfo routes', () => {
  it('proxies token requests to the auth handler', async () => {
    const handlers = (OAuthToken as any).server.handlers
    const options = handlers.OPTIONS()
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')

    const response = await handlers.POST({
      request: new Request('https://kylrix.tech/api/v1/oauth/token?x=1', {
        method: 'POST',
        headers: { authorization: 'Bearer token' },
        body: 'grant_type=authorization_code',
      }),
    })
    expect(response.status).toBe(200)
    expect(mocks.captured).toEqual({
      url: 'https://kylrix.tech/api/auth/oauth2/token?x=1',
      method: 'POST',
      authorization: 'Bearer token',
      body: 'grant_type=authorization_code',
    })
  })

  it('proxies userinfo GET and POST requests', async () => {
    const handlers = (OAuthUserInfo as any).server.handlers
    const options = handlers.OPTIONS()
    expect(options.status).toBe(204)
    expect(options.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')

    await handlers.GET({
      request: new Request('https://kylrix.tech/api/v1/oauth/userinfo?x=1', {
        headers: { authorization: 'Bearer token' },
      }),
    })
    expect(mocks.captured).toEqual({
      url: 'https://kylrix.tech/api/auth/oauth2/userinfo?x=1',
      method: 'GET',
      authorization: 'Bearer token',
      body: '',
    })

    await handlers.POST({
      request: new Request('https://kylrix.tech/api/v1/oauth/userinfo', {
        method: 'POST',
        headers: { authorization: 'Bearer token2' },
        body: 'payload=1',
      }),
    })
    expect(mocks.captured).toEqual({
      url: 'https://kylrix.tech/api/auth/oauth2/userinfo',
      method: 'POST',
      authorization: 'Bearer token2',
      body: 'payload=1',
    })
  })
})
