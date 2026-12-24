import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rawAuth: {
    api: { getSession: vi.fn() },
    handler: vi.fn(),
  },
  isUserLocked: vi.fn(),
  isAuthorizeGateFresh: vi.fn(),
  auditRequestMetaFromRequest: vi.fn(),
  recordAuditEvent: vi.fn(),
  cloudOriginsForDeployment: vi.fn(),
  configuredPublicOrigin: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (config: Record<string, unknown>) => ({ path, ...config }),
}))

vi.mock('../../../server/auth', () => ({
  rawAuth: mocks.rawAuth,
}))

vi.mock('../../../server/account-lock-store', () => ({
  isUserLocked: mocks.isUserLocked,
}))

vi.mock('../../../server/authorize-gate-store', () => ({
  isAuthorizeGateFresh: mocks.isAuthorizeGateFresh,
}))

vi.mock('../../../server/audit', () => ({
  auditRequestMetaFromRequest: mocks.auditRequestMetaFromRequest,
  recordAuditEvent: mocks.recordAuditEvent,
}))

vi.mock('../../../lib/deployment-mode', () => ({
  cloudOriginsForDeployment: mocks.cloudOriginsForDeployment,
  configuredPublicOrigin: mocks.configuredPublicOrigin,
}))

import { Route } from './$'

const handlers = (Route as any).server.handlers
const call = (method: 'GET' | 'POST' | 'OPTIONS', url: string, init?: RequestInit) =>
  handlers[method]({ request: new Request(url, { method, ...init }) })

const clearAuthEnv = () => {
  for (const key of [
    'NODE_ENV',
    'BETTER_AUTH_URL',
    'NEXT_PUBLIC_APP_URL',
    'KYLRIX_AUTH_BASE_URL',
    'NEXT_PUBLIC_APP_URI',
    'APP_URL',
  ]) {
    vi.stubEnv(key, '')
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  clearAuthEnv()
  vi.stubEnv('NODE_ENV', 'test')
  mocks.rawAuth.api.getSession.mockReset().mockResolvedValue(null)
  mocks.rawAuth.handler
    .mockReset()
    .mockImplementation(async () => new Response('ok', { status: 200 }))
  mocks.isUserLocked.mockReset().mockResolvedValue(false)
  mocks.isAuthorizeGateFresh.mockReset().mockResolvedValue(true)
  mocks.auditRequestMetaFromRequest.mockReset().mockReturnValue({
    path: '/api/auth/request',
    ip: '203.0.113.1',
    userAgent: 'test-agent',
  })
  mocks.recordAuditEvent.mockReset().mockResolvedValue(undefined)
  mocks.cloudOriginsForDeployment.mockReset().mockReturnValue(['https://cloud.example'])
  mocks.configuredPublicOrigin.mockReset().mockReturnValue('https://configured.example')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('auth route CORS preflight', () => {
  it('handles requests without origin and same-origin requests', async () => {
    let response = await call('OPTIONS', 'https://app.example/api/auth/session')
    expect(response.status).toBe(204)
    expect(response.headers.get('vary')).toBe('Origin')
    expect(response.headers.get('access-control-allow-origin')).toBeNull()

    response = await call('OPTIONS', 'https://app.example/api/auth/session', {
      headers: { origin: 'https://app.example' },
    })
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe('https://app.example')
    expect(response.headers.get('access-control-allow-credentials')).toBe('true')
    expect(response.headers.get('access-control-allow-methods')).toBe('GET, POST, OPTIONS')
    expect(response.headers.get('access-control-allow-headers')).toContain('x-kylrix-otp-channel')
    expect(response.headers.get('access-control-max-age')).toBe('600')
    expect(response.headers.get('vary')).toBe('Origin')
  })

  it('allows configured, cloud, and local development origins', async () => {
    mocks.cloudOriginsForDeployment.mockReturnValue(['https://cloud.example'])
    vi.stubEnv('KYLRIX_AUTH_BASE_URL', 'https://base.example/path')
    vi.stubEnv('NEXT_PUBLIC_APP_URI', 'https://app-uri.example/x')
    vi.stubEnv('APP_URL', 'https://app-url.example')

    for (const origin of [
      'https://cloud.example',
      'https://base.example',
      'https://app-uri.example',
      'https://app-url.example',
      'http://localhost:3005',
      'http://127.0.0.1:3005',
    ]) {
      const response = await call('OPTIONS', 'https://app.example/api/auth/x', {
        headers: { origin },
      })
      expect(response.status).toBe(204)
      expect(response.headers.get('access-control-allow-origin')).toBe(origin)
    }

    let response = await call('OPTIONS', 'https://app.example/api/auth/x', {
      headers: { origin: 'https://evil.example' },
    })
    expect(response.status).toBe(403)

    // Invalid candidate URLs are skipped and empty candidates are ignored.
    vi.stubEnv('NEXT_PUBLIC_APP_URI', 'http://[')
    vi.stubEnv('APP_URL', '')
    response = await call('OPTIONS', 'https://app.example/api/auth/x', {
      headers: { origin: 'https://evil.example' },
    })
    expect(response.status).toBe(403)
  })

  it('resolves production base URLs and fallbacks', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    mocks.cloudOriginsForDeployment.mockReturnValue([])
    vi.stubEnv('BETTER_AUTH_URL', 'https://better.example/path')
    let response = await call('OPTIONS', 'https://app.example/api/auth/x', {
      headers: { origin: 'https://better.example' },
    })
    expect(response.status).toBe(204)
    response = await call('OPTIONS', 'https://app.example/api/auth/x', {
      headers: { origin: 'http://localhost:3005' },
    })
    expect(response.status).toBe(403)

    vi.stubEnv('BETTER_AUTH_URL', '')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://next.example')
    response = await call('OPTIONS', 'https://app.example/api/auth/x', {
      headers: { origin: 'https://next.example' },
    })
    expect(response.status).toBe(204)

    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    response = await call('OPTIONS', 'https://app.example/api/auth/x', {
      headers: { origin: 'https://configured.example' },
    })
    expect(response.status).toBe(204)
    expect(mocks.configuredPublicOrigin).toHaveBeenCalled()
  })

  it('handles invalid request URLs safely', async () => {
    const response = await handlers.OPTIONS({
      request: {
        url: 'not a url',
        headers: new Headers({ origin: 'https://app.example' }),
      },
    })
    expect(response.status).toBe(403)
  })
})

describe('auth route locked account handling', () => {
  it('allows public auth paths for locked accounts', async () => {
    const paths = [
      '/api/auth/get-session',
      '/api/auth/ok',
      '/api/auth/error',
      '/api/auth/sign-out',
      '/api/auth/sign-in/email',
      '/api/auth/sign-up/email',
      '/api/auth/callback/google',
      '/api/auth/two-factor/verify-totp',
      '/api/auth/two-factor/verify-backup-code',
      '/api/auth/two-factor/send-otp',
      '/api/auth/email-otp/send-verification-otp',
    ]
    for (const path of paths) {
      mocks.rawAuth.api.getSession.mockClear()
      mocks.rawAuth.handler.mockClear()
      const response = await call('GET', `https://app.example${path}`, {
        headers: { cookie: 'session=1' },
      })
      expect(response.status).toBe(200)
      expect(mocks.rawAuth.handler).toHaveBeenCalledTimes(1)
    }
    expect(mocks.isUserLocked).not.toHaveBeenCalled()
  })

  it('normalizes path variants before checking locked allowances', async () => {
    const variants = [
      '/api/auth//SIGN-IN//email/',
      '/api/auth/%73ign-out',
      '/api/auth/two-factor%5Cverify-totp',
    ]
    for (const path of variants) {
      const response = await call('GET', `https://app.example${path}`, {
        headers: { cookie: 'session=1' },
      })
      expect(response.status).toBe(200)
    }

    // Invalid percent encoding falls back to the raw normalized path.
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({ user: { id: 'u1' } })
    const response = await call('GET', 'https://app.example/api/auth/%E0%A4%A', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)
  })

  it('rejects locked accounts on protected paths', async () => {
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({ user: { id: 'u1' } })
    mocks.isUserLocked.mockResolvedValueOnce(true)
    const response = await call('GET', 'https://app.example/api/auth/change-password', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      error: 'ACCOUNT_LOCKED',
      message: 'This account is locked. Unlock it from the recovery screen before making changes.',
    })
    expect(mocks.isUserLocked).toHaveBeenCalledWith('u1')
    expect(mocks.rawAuth.handler).not.toHaveBeenCalled()
  })

  it('skips session lookup without cookies and tolerates missing or failed sessions', async () => {
    await call('GET', 'https://app.example/api/auth/change-password')
    expect(mocks.rawAuth.api.getSession).not.toHaveBeenCalled()

    mocks.rawAuth.api.getSession.mockResolvedValueOnce(null)
    let response = await call('GET', 'https://app.example/api/auth/change-password', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockResolvedValueOnce({ user: { id: null } })
    response = await call('GET', 'https://app.example/api/auth/change-password', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockResolvedValueOnce({ user: { id: 'u2' } })
    mocks.isUserLocked.mockResolvedValueOnce(false)
    response = await call('GET', 'https://app.example/api/auth/change-password', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockRejectedValueOnce(new Error('session down'))
    response = await call('GET', 'https://app.example/api/auth/change-password', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockResolvedValueOnce({ user: { id: 'u3' } })
    mocks.isUserLocked.mockRejectedValueOnce(new Error('lock store down'))
    response = await call('GET', 'https://app.example/api/auth/change-password', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)
  })
})

describe('auth route authorize gate', () => {
  const consent = (body?: BodyInit | null, contentType?: string) =>
    call('POST', 'https://app.example/api/auth/oauth2/consent', {
      headers: {
        cookie: 'session=1',
        ...(contentType ? { 'content-type': contentType } : {}),
      },
      body,
    })

  beforeEach(() => {
    mocks.rawAuth.api.getSession.mockResolvedValue({
      user: { id: 'u1' },
      session: { id: 's1' },
    })
    mocks.isAuthorizeGateFresh.mockResolvedValue(false)
  })

  it('skips the gate for fresh sessions, wrong methods, wrong paths, and missing cookies', async () => {
    mocks.isAuthorizeGateFresh.mockResolvedValueOnce(true)
    let response = await consent(JSON.stringify({ accept: true }), 'application/json')
    expect(response.status).toBe(200)
    expect(mocks.isAuthorizeGateFresh).toHaveBeenCalledTimes(1)

    mocks.isAuthorizeGateFresh.mockClear()
    response = await call('GET', 'https://app.example/api/auth/oauth2/consent', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)
    expect(mocks.isAuthorizeGateFresh).not.toHaveBeenCalled()

    response = await call('POST', 'https://app.example/api/auth/sign-in/email', {
      headers: { cookie: 'session=1' },
    })
    expect(response.status).toBe(200)
    expect(mocks.isAuthorizeGateFresh).not.toHaveBeenCalled()

    response = await call('POST', 'https://app.example/api/auth/oauth2/consent', {
      body: JSON.stringify({ accept: true }),
      headers: { 'content-type': 'application/json' },
    })
    expect(response.status).toBe(200)
    expect(mocks.isAuthorizeGateFresh).not.toHaveBeenCalled()
  })

  it('gates normalized consent paths with missing session identities and failures', async () => {
    let response = await call('POST', 'https://app.example/api/auth/oauth2/consent/', {
      headers: { cookie: 'session=1', 'content-type': 'application/json' },
      body: JSON.stringify({ accept: true }),
    })
    expect(response.status).toBe(403)

    response = await call('POST', 'https://app.example/api/auth/%6Fauth2/consent', {
      headers: { cookie: 'session=1', 'content-type': 'application/json' },
      body: JSON.stringify({ accept: true }),
    })
    expect(response.status).toBe(403)

    mocks.rawAuth.api.getSession.mockResolvedValue({ user: null, session: { id: 's1' } })
    response = await consent(JSON.stringify({ accept: true }), 'application/json')
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockResolvedValue({ user: { id: 'u1' }, session: null })
    response = await consent(JSON.stringify({ accept: true }), 'application/json')
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockRejectedValue(new Error('down'))
    response = await consent(JSON.stringify({ accept: true }), 'application/json')
    expect(response.status).toBe(200)

    mocks.rawAuth.api.getSession.mockResolvedValue({
      user: { id: 'u1' },
      session: { id: 's1' },
    })
    mocks.isAuthorizeGateFresh.mockRejectedValueOnce(new Error('gate down'))
    response = await consent(JSON.stringify({ accept: true }), 'application/json')
    expect(response.status).toBe(200)
  })

  it('parses JSON consent accept values', async () => {
    for (const value of [false, 'false', 0, '0', 'maybe', null, undefined]) {
      mocks.rawAuth.handler.mockClear()
      const body = value === undefined ? '{}' : JSON.stringify({ accept: value })
      const response = await consent(body, 'application/json')
      expect(response.status).toBe(200)
      expect(mocks.rawAuth.handler).toHaveBeenCalledTimes(1)
    }
    for (const value of [true, 'true', 1, '1']) {
      mocks.rawAuth.handler.mockClear()
      const response = await consent(JSON.stringify({ accept: value }), 'application/json')
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({
        error: 'authorize_gate_required',
        message: 'Confirm your identity before authorizing this client.',
      })
    }

    // Invalid JSON and missing content types fall through to the gate.
    let response = await consent('not json', 'application/json')
    expect(response.status).toBe(403)
    response = await consent()
    expect(response.status).toBe(403)
  })

  it('parses form and multipart consent accept values', async () => {
    for (const [body, status] of [
      ['accept=false', 200],
      ['accept=0', 200],
      ['accept=maybe', 200],
      ['', 200],
      ['accept=+TRUE+', 403],
      ['accept=1', 403],
    ] as const) {
      const response = await consent(
        body,
        'application/x-www-form-urlencoded; charset=UTF-8',
      )
      expect(response.status).toBe(status)
    }

    const formTrue = new FormData()
    formTrue.append('accept', 'true')
    let response = await call('POST', 'https://app.example/api/auth/oauth2/consent', {
      headers: { cookie: 'session=1' },
      body: formTrue,
    })
    expect(response.status).toBe(403)

    const formFalse = new FormData()
    formFalse.append('accept', 'false')
    response = await call('POST', 'https://app.example/api/auth/oauth2/consent', {
      headers: { cookie: 'session=1' },
      body: formFalse,
    })
    expect(response.status).toBe(200)
  })
})

describe('auth route auditing', () => {
  it('passes through non-audited GET requests without recording events', async () => {
    mocks.rawAuth.handler.mockResolvedValueOnce(new Response('session', { status: 200 }))
    let response = await call('GET', 'https://app.example/api/auth/get-session')
    expect(await response.text()).toBe('session')
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled()
    expect(mocks.rawAuth.api.getSession).not.toHaveBeenCalled()

    // Empty route path normalizes to index.
    response = await call('GET', 'https://app.example/api/auth/')
    expect(response.status).toBe(200)
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled()

    // Invalid URLs fall back to the index path.
    response = await handlers.GET({
      request: { url: 'not a url', method: 'GET', headers: new Headers() },
    })
    expect(response.status).toBe(200)
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled()
  })

  it('records audited requests from session and response JSON bodies', async () => {
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({
      user: { id: 's1', email: 'session@example.com' },
    })
    mocks.rawAuth.handler.mockResolvedValueOnce(
      new Response(JSON.stringify({ user: { id: 'u1', email: 'user@example.com' } }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    )
    let response = await call('POST', 'https://app.example/api/auth/sign-in/email')
    expect(response.status).toBe(200)
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1)
    let event = mocks.recordAuditEvent.mock.calls[0][0]
    expect(event).toMatchObject({
      accountUserId: 'u1',
      actorUserId: 'u1',
      actorEmail: 'user@example.com',
      actorType: 'user',
      resourceId: 'u1',
      action: 'auth.sign.in.email',
      status: 'success',
      source: 'auth',
      method: 'POST',
      path: '/api/auth/request',
      ip: '203.0.113.1',
      userAgent: 'test-agent',
      metadata: { route: 'sign-in/email', statusCode: 200 },
    })
    expect(event.metadata.error).toBeUndefined()

    // Response body with only an id keeps the previous email.
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({
      user: { id: 's2', email: 'keep@example.com' },
    })
    mocks.rawAuth.handler.mockResolvedValueOnce(
      new Response(JSON.stringify({ user: { id: 'u2' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    await call('POST', 'https://app.example/api/auth/update-user')
    event = mocks.recordAuditEvent.mock.calls.at(-1)![0]
    expect(event).toMatchObject({
      actorUserId: 'u2',
      actorEmail: 'keep@example.com',
      actorType: 'user',
    })

    // Response body with only an email keeps the previous id.
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({
      user: { id: 's3', email: 'old@example.com' },
    })
    mocks.rawAuth.handler.mockResolvedValueOnce(
      new Response(JSON.stringify({ user: { email: 'new@example.com' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    await call('POST', 'https://app.example/api/auth/update-user')
    event = mocks.recordAuditEvent.mock.calls.at(-1)![0]
    expect(event).toMatchObject({
      actorUserId: 's3',
      actorEmail: 'new@example.com',
    })

    // Invalid JSON and missing user payloads fall back to the session user.
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({
      user: { id: 's4', email: 'fallback@example.com' },
    })
    mocks.rawAuth.handler.mockResolvedValueOnce(
      new Response('{bad', { status: 200, headers: { 'content-type': 'application/json' } }),
    )
    await call('POST', 'https://app.example/api/auth/update-user')
    event = mocks.recordAuditEvent.mock.calls.at(-1)![0]
    expect(event).toMatchObject({
      actorUserId: 's4',
      actorEmail: 'fallback@example.com',
    })

    // getSession failures do not block auth handling.
    mocks.rawAuth.api.getSession.mockRejectedValueOnce(new Error('session lookup failed'))
    mocks.rawAuth.handler.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    response = await call('POST', 'https://app.example/api/auth/sign-in/email')
    expect(response.status).toBe(200)
    event = mocks.recordAuditEvent.mock.calls.at(-1)![0]
    expect(event).toMatchObject({
      actorUserId: null,
      actorEmail: null,
      actorType: 'anonymous',
      status: 'success',
    })
  })

  it('records GET callback and verify requests as audited', async () => {
    mocks.rawAuth.handler.mockResolvedValue(
      new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } }),
    )
    await call('GET', 'https://app.example/api/auth/callback/google')
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1)
    expect(mocks.recordAuditEvent.mock.calls[0][0].action).toBe('auth.callback.google')

    mocks.recordAuditEvent.mockClear()
    await call('GET', 'https://app.example/api/auth/two-factor/verify-totp')
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1)

    mocks.recordAuditEvent.mockClear()
    await call('POST', 'https://app.example/api/auth/some-thing')
    expect(mocks.recordAuditEvent.mock.calls[0][0].action).toBe('auth.some.thing')
  })

  it('classifies redirect errors and response statuses in audit metadata', async () => {
    const cases: Array<[Response, string, string | undefined]> = [
      [
        new Response(null, {
          status: 302,
          headers: { location: '/login?error=denied' },
        }),
        'error',
        'denied',
      ],
      [
        new Response(null, {
          status: 302,
          headers: {
            location: '/login?error=denied&error_description=%20%20long%20reason%20%20',
          },
        }),
        'error',
        'long reason',
      ],
      [
        new Response(null, {
          status: 302,
          headers: { location: '/login?error=e&error_description=' + 'x'.repeat(300) },
        }),
        'error',
        'x'.repeat(240),
      ],
      [
        new Response(null, { status: 302, headers: { location: '/done' } }),
        'success',
        undefined,
      ],
      [new Response(null, { status: 302 }), 'success', undefined],
      [
        new Response(null, { status: 302, headers: { location: 'http://[' } }),
        'success',
        undefined,
      ],
      [new Response('denied', { status: 401 }), 'error', undefined],
    ]

    for (const [response, status, error] of cases) {
      mocks.recordAuditEvent.mockClear()
      mocks.rawAuth.handler.mockResolvedValueOnce(response)
      const result = await call('POST', 'https://app.example/api/auth/sign-in/email')
      expect(result.status).toBe(response.status)
      const event = mocks.recordAuditEvent.mock.calls[0][0]
      expect(event.status).toBe(status)
      if (error === undefined) expect(event.metadata.error).toBeUndefined()
      else expect(event.metadata.error).toBe(error)
    }
  })

  it('audits handler exceptions without masking auth failures', async () => {
    mocks.rawAuth.api.getSession.mockResolvedValueOnce({
      user: { id: 'u1', email: 'err@example.com' },
    })
    mocks.rawAuth.handler.mockRejectedValueOnce(new Error('auth exploded'))
    await expect(
      call('POST', 'https://app.example/api/auth/sign-in/email'),
    ).rejects.toThrow('auth exploded')
    let event = mocks.recordAuditEvent.mock.calls[0][0]
    expect(event).toMatchObject({
      accountUserId: 'u1',
      actorType: 'user',
      status: 'error',
      action: 'auth.sign.in.email',
      metadata: { route: 'sign-in/email', error: 'auth exploded' },
    })

    mocks.recordAuditEvent.mockClear()
    mocks.rawAuth.api.getSession.mockRejectedValueOnce(new Error('session down'))
    mocks.rawAuth.handler.mockRejectedValueOnce('string failure')
    await expect(
      call('POST', 'https://app.example/api/auth/sign-in/email'),
    ).rejects.toBe('string failure')
    event = mocks.recordAuditEvent.mock.calls[0][0]
    expect(event).toMatchObject({
      actorUserId: null,
      actorType: 'anonymous',
      metadata: { error: 'Auth handler failed' },
    })

    // Audit failures during exception handling do not replace the auth error.
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit down'))
    mocks.rawAuth.handler.mockRejectedValueOnce(new Error('original error'))
    await expect(
      call('POST', 'https://app.example/api/auth/sign-in/email'),
    ).rejects.toThrow('original error')

    // Audit failures during success handling still return the auth response.
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit down'))
    mocks.rawAuth.handler.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const response = await call('POST', 'https://app.example/api/auth/sign-in/email')
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('ok')
  })
})
