import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

import { Route } from './webhook'

const SECRET = 'github-test-secret'
const originalSecret = process.env.GITHUB_WEBHOOK_SECRET
const handlers = (Route as any).server.handlers

async function sign(secret: string, body: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return `sha256=${Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')}`
}

async function post(body: string, headers: Record<string, string> = {}) {
  return handlers.POST({
    request: new Request('https://kylrix.tech/api/github/webhook', {
      method: 'POST',
      headers,
      body,
    }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.GITHUB_WEBHOOK_SECRET = SECRET
})

afterEach(() => {
  if (originalSecret === undefined) delete process.env.GITHUB_WEBHOOK_SECRET
  else process.env.GITHUB_WEBHOOK_SECRET = originalSecret
})

describe('GitHub webhook route', () => {
  it('reports readiness on GET', async () => {
    const response = handlers.GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      status: 'active',
      endpoint: '/api/github/webhook',
      message: 'Kylrix GitHub webhook ingestion endpoint',
    })
  })

  it('requires a configured secret and valid signature', async () => {
    delete process.env.GITHUB_WEBHOOK_SECRET
    let response = await post('{}', { 'x-hub-signature-256': 'sha256=abc' })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Webhook secret not configured' })

    process.env.GITHUB_WEBHOOK_SECRET = SECRET
    response = await post('{}')
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'Missing x-hub-signature-256' })

    response = await post('{}', { 'x-hub-signature-256': 'sha1=abc' })
    expect(response.status).toBe(401)

    response = await post('{}', { 'x-hub-signature-256': 'sha256=short' })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'Invalid webhook signature' })

    const wrongSameLength = `sha256=${'0'.repeat(64)}`
    response = await post('{}', { 'x-hub-signature-256': wrongSameLength })
    expect(response.status).toBe(403)
  })

  it('rejects malformed JSON payloads', async () => {
    const valid = async (body: string) =>
      post(body, { 'x-hub-signature-256': await sign(SECRET, body) })

    let response = await valid('not-json')
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Invalid JSON payload' })

    response = await valid('null')
    expect(response.status).toBe(400)

    response = await valid('"string"')
    expect(response.status).toBe(400)
  })

  it('handles ping deliveries with optional metadata', async () => {
    const body = JSON.stringify({ zen: 'Keep it simple.', hook_id: 42 })
    let response = await post(body, {
      'x-github-event': 'ping',
      'x-github-delivery': 'delivery-1',
      'x-hub-signature-256': await sign(SECRET, body),
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      ok: true,
      message: 'Pong! Kylrix GitHub webhook receiver active.',
      zen: 'Keep it simple.',
      hookId: 42,
      delivery: 'delivery-1',
    })

    const empty = JSON.stringify({})
    response = await post(empty, {
      'x-github-event': 'ping',
      'x-hub-signature-256': await sign(SECRET, empty),
    })
    expect(await response.json()).toEqual({
      ok: true,
      message: 'Pong! Kylrix GitHub webhook receiver active.',
      zen: null,
      hookId: null,
      delivery: '',
    })
  })

  it('acknowledges repository events with optional fields', async () => {
    const body = JSON.stringify({
      action: 'opened',
      repository: { full_name: 'Kylrix/kylrix' },
      sender: { login: 'ada' },
    })
    let response = await post(body, {
      'x-github-event': 'pull_request',
      'x-github-delivery': 'delivery-2',
      'x-hub-signature-256': await sign(SECRET, body),
    })
    expect(response.status).toBe(200)
    const payload = await response.json()
    expect(payload).toEqual({
      received: true,
      event: 'pull_request',
      action: 'opened',
      repo: 'Kylrix/kylrix',
      sender: 'ada',
      delivery: 'delivery-2',
      timestamp: expect.any(String),
    })
    expect(Number.isNaN(Date.parse(payload.timestamp))).toBe(false)

    const minimal = JSON.stringify({})
    response = await post(minimal, {
      'x-hub-signature-256': await sign(SECRET, minimal),
    })
    expect(await response.json()).toEqual({
      received: true,
      event: 'unknown',
      action: null,
      repo: 'unknown',
      sender: 'unknown',
      delivery: '',
      timestamp: expect.any(String),
    })
  })
})
