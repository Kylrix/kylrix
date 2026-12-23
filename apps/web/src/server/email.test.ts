import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ulid: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))

import {
  appBaseUrl,
  appUrl,
  getLoopsApiKey,
  isLoopsConfigured,
  sendLoopsEmail,
} from './email'

const ENV_KEYS = [
  'LOOPS_API',
  'LOOPS_API_KEY',
  'NAME',
  'PRODUCT_NAME',
  'SELFHOSTED',
  'SELFHOST_MODE',
  'KYLRIX_APP_URL',
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'APP_URL',
  'NEXT_PUBLIC_APP_URI',
  'PUBLIC_APP_URL',
  'EMAIL_FROM',
  'LOOPS_NOTIFICATION_TEMPLATE_ID',
  'LOOPS_LOGIN_TEMPLATE_ID',
  'LOOPS_PASSWORD_RESET_TEMPLATE_ID',
  'LOOPS_TWO_FACTOR_TEMPLATE_ID',
  'LOOPS_ACCOUNT_UNLOCK_TEMPLATE_ID',
  'NODE_ENV',
]
const ORIGINAL_ENV = new Map(ENV_KEYS.map((key) => [key, process.env[key]]))

const setEnv = (values: Record<string, string | undefined>) => {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const key of ENV_KEYS) delete process.env[key]
  process.env.NODE_ENV = 'test'
  mocks.ulid.mockReturnValue('generated-idempotency-key')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

afterAll(() => {
  for (const [key, value] of ORIGINAL_ENV) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

const response = (options: {
  ok?: boolean
  status?: number
  statusText?: string
  json?: unknown
  jsonError?: boolean
  retryAfter?: string | null
}) => ({
  ok: options.ok ?? true,
  status: options.status ?? 200,
  statusText: options.statusText ?? '',
  headers: {
    get: vi.fn((name: string) =>
      name === 'retry-after' ? (options.retryAfter ?? null) : null,
    ),
  },
  json: options.jsonError
    ? vi.fn().mockRejectedValue(new Error('invalid json'))
    : vi.fn().mockResolvedValue(options.json ?? { success: true }),
})

const mockFetch = (...responses: Array<ReturnType<typeof response> | Error | string>) => {
  const fetchMock = vi.fn()
  for (const item of responses) {
    fetchMock.mockImplementationOnce(async () => {
      if (item instanceof Error) throw item
      if (typeof item === 'string') throw item
      return item
    })
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const captureTimeout = () => {
  const delays: number[] = []
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    delays.push(Number(ms))
    fn()
    return 0 as unknown as ReturnType<typeof setTimeout>
  }) as typeof setTimeout)
  return delays
}

describe('Loops configuration', () => {
  it('reads and trims API keys and reports configuration', () => {
    expect(getLoopsApiKey()).toBeUndefined()
    expect(isLoopsConfigured()).toBe(false)

    process.env.LOOPS_API = '  primary-key  '
    process.env.LOOPS_API_KEY = 'fallback'
    expect(getLoopsApiKey()).toBe('primary-key')
    expect(isLoopsConfigured()).toBe(true)

    delete process.env.LOOPS_API
    expect(getLoopsApiKey()).toBe('fallback')

    process.env.LOOPS_API_KEY = '   '
    expect(getLoopsApiKey()).toBeUndefined()
    expect(isLoopsConfigured()).toBe(false)
  })
})

describe('appBaseUrl and appUrl', () => {
  it('resolves defaults, loopback behavior, non-loopback origins, and legacy hosts', () => {
    expect(appBaseUrl()).toBe('https://kylrix.tech')

    process.env.KYLRIX_APP_URL = 'http://localhost:3005/path'
    expect(appBaseUrl()).toBe('http://localhost:3005')

    process.env.KYLRIX_APP_URL = 'http://127.0.0.1:3005'
    expect(appBaseUrl()).toBe('http://127.0.0.1:3005')

    process.env.KYLRIX_APP_URL = 'http://[::1]:3005'
    expect(appBaseUrl()).toBe('http://[::1]:3005')

    process.env.KYLRIX_APP_URL = 'http://localhost:3005'
    process.env.NODE_ENV = 'production'
    expect(appBaseUrl()).toBe('https://kylrix.tech')

    process.env.NODE_ENV = 'test'
    process.env.KYLRIX_APP_URL = 'https://example.com/foo/bar'
    expect(appBaseUrl()).toBe('https://example.com')

    process.env.KYLRIX_APP_URL = 'https://kylrix.space/somewhere'
    expect(appBaseUrl()).toBe('https://kylrix.tech')

    process.env.KYLRIX_APP_URL = 'https://www.kylrix.space/somewhere'
    expect(appBaseUrl()).toBe('https://kylrix.tech')
  })

  it('skips invalid origins, honors candidate order, and handles self-hosted deployments', () => {
    setEnv({
      KYLRIX_APP_URL: 'not a url',
      BETTER_AUTH_URL: 'ftp://example.com',
      NEXT_PUBLIC_APP_URL: '  https://ok.example/path  ',
      APP_URL: 'https://later.example',
    })
    expect(appBaseUrl()).toBe('https://ok.example')

    setEnv({
      KYLRIX_APP_URL: 'javascript:alert(1)',
      BETTER_AUTH_URL: 'https://fallback.example',
    })
    expect(appBaseUrl()).toBe('https://fallback.example')

    setEnv({
      SELFHOSTED: 'true',
      KYLRIX_APP_URL: 'https://legacy-selfhost.example/path',
    })
    expect(appBaseUrl()).toBe('https://legacy-selfhost.example')

    for (const flag of ['1', 'yes', 'on', 'TRUE']) {
      setEnv({
        KYLRIX_APP_URL: undefined,
        BETTER_AUTH_URL: undefined,
        NEXT_PUBLIC_APP_URL: undefined,
        APP_URL: undefined,
        SELFHOSTED: flag,
      })
      expect(appBaseUrl()).toBe('http://localhost:5003')
    }
    setEnv({ SELFHOSTED: undefined, SELFHOST_MODE: 'yes' })
    expect(appBaseUrl()).toBe('http://localhost:5003')

    setEnv({
      SELFHOSTED: 'false',
      SELFHOST_MODE: '0',
      KYLRIX_APP_URL: 'https://public.example',
    })
    expect(appBaseUrl()).toBe('https://public.example')
  })

  it('builds app URLs for relative, external, legacy, and malformed inputs', () => {
    expect(appUrl()).toBe('https://kylrix.tech/app')
    expect(appUrl('')).toBe('https://kylrix.tech/app')
    expect(appUrl('   ')).toBe('https://kylrix.tech/app')
    expect(appUrl('ideas/1')).toBe('https://kylrix.tech/ideas/1')
    expect(appUrl('/ideas/1')).toBe('https://kylrix.tech/ideas/1')
    expect(appUrl('  https://kylrix.space/a?b=1#c  ')).toBe(
      'https://kylrix.tech/a?b=1#c',
    )
    expect(appUrl('https://www.kylrix.space/a')).toBe('https://kylrix.tech/a')
    expect(appUrl('https://other.example/a')).toBe('https://other.example/a')
    expect(appUrl('http://[')).toBe('https://kylrix.tech/app')

    process.env.SELFHOSTED = 'true'
    expect(appUrl('https://kylrix.space/a?b=1')).toBe('https://kylrix.space/a?b=1')
    delete process.env.SELFHOSTED
  })
})

describe('sendLoopsEmail', () => {
  it('returns validation errors before calling fetch', async () => {
    const fetchMock = mockFetch()
    await expect(
      sendLoopsEmail({ to: 'a@example.com', subject: 'Hi' }),
    ).resolves.toEqual({ success: false, error: 'LOOPS_API is not configured' })

    process.env.LOOPS_API = 'key'
    await expect(sendLoopsEmail({ to: '  ', subject: 'Hi' })).resolves.toEqual({
      success: false,
      error: 'No email recipient provided',
    })
    await expect(sendLoopsEmail({ to: '', subject: 'Hi' })).resolves.toEqual({
      success: false,
      error: 'No email recipient provided',
    })
    await expect(sendLoopsEmail({ to: 'a@example.com', subject: '' })).resolves.toEqual({
      success: false,
      error: 'Email subject is required',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends a minimal notification email with defaults and generated idempotency key', async () => {
    process.env.LOOPS_API = 'key'
    const fetchMock = mockFetch(response({}))
    const result = await sendLoopsEmail({ to: ' ada@example.com ', subject: ' Hello ' })
    expect(result).toEqual({ success: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit]
    expect(url).toBe('https://app.loops.so/api/v1/transactional')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer key',
      'Idempotency-Key': 'generated-idempotency-key',
    })
    const payload = JSON.parse(String(init.body))
    expect(payload).toEqual({
      email: 'ada@example.com',
      transactionalId: 'cmxuj6d4s0jhq01b6uk0z4703',
      addToAudience: false,
      dataVariables: {
        subject: 'Hello',
        previewText: 'Hello',
        fromName: 'Kylrix',
        eyebrow: 'KYLRIX UPDATE',
        title: 'Hello',
        recipientName: 'ada',
        ctaText: 'Open Kylrix',
        ctaUrl: 'https://kylrix.tech/app',
        footerLabel: "You're receiving this because you have a Kylrix account.",
        paragraphs: [{ text: 'Hello' }],
      },
    })
  })

  it('uses product and brand environment configuration and overrides', async () => {
    process.env.LOOPS_API = 'key'
    setEnv({ NAME: 'Acme' })
    mockFetch(response({}), response({}), response({}))
    await sendLoopsEmail({ to: 'a@example.com', subject: 'S' })
    let payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.dataVariables.footerLabel).toContain('Acme')
    expect(payload.dataVariables.fromName).toBe('Acme')

    setEnv({ NAME: undefined, PRODUCT_NAME: 'Prody' })
    await sendLoopsEmail({ to: 'a@example.com', subject: 'S' })
    payload = JSON.parse(String((vi.mocked(fetch).mock.calls[1]![1] as RequestInit).body))
    expect(payload.dataVariables.fromName).toBe('Prody')

    setEnv({ NAME: '   ', PRODUCT_NAME: undefined })
    await sendLoopsEmail({ to: 'a@example.com', subject: 'S' })
    payload = JSON.parse(String((vi.mocked(fetch).mock.calls[2]![1] as RequestInit).body))
    expect(payload.dataVariables.fromName).toBe('Kylrix')
  })

  it('supports auth template defaults, overrides, env IDs, and recipient fallbacks', async () => {
    process.env.LOOPS_API = 'key'
    process.env.LOOPS_LOGIN_TEMPLATE_ID = ' env-login '
    mockFetch(response({}), response({}))
    await sendLoopsEmail({
      to: '@example.com',
      subject: 'Code',
      template: 'loginCode',
      brandName: '   ',
    })
    let payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.transactionalId).toBe('env-login')
    expect(payload.dataVariables).toMatchObject({
      fromName: 'Kylrix',
      recipientName: 'there',
      previewText: 'Code',
      eyebrow: 'KYLRIX ACCOUNT',
      footerLabel:
        'Kylrix will never ask you for this code. If you did not request it, you can safely ignore this message.',
      body: 'Use the one-time code below to continue.',
      code: '',
      codeLabel: 'ONE-TIME CODE',
      expiryNote:
        'This code expires in 5 minutes. If you did not request it, ignore this message.',
    })
    expect(payload.dataVariables.paragraphs).toBeUndefined()

    await sendLoopsEmail({
      to: 'ada@example.com',
      subject: 'Reset',
      template: 'passwordReset',
      brandName: 'MyBrand',
      recipientName: 'Ada L',
      previewText: '  Preview   text  ',
      title: 'Custom Title',
      ctaText: 'Go now',
      ctaUrl: '/login',
      footerLabel: 'Custom footer',
      eyebrow: 'Custom eyebrow',
      transactionalId: ' custom-id ',
      idempotencyKey: '  custom-key  ',
      body: 'Body text',
      code: '123456',
      codeLabel: 'CODE',
      expiryNote: 'Soon',
      dataVariables: { extra: true, subject: 'overridden' },
      from: '"Ada Lovelace" <ada@example.com>',
      fromName: 'Sender',
    })
    const [, init] = vi.mocked(fetch).mock.calls[1]! as [string, RequestInit]
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('custom-key')
    payload = JSON.parse(String(init.body))
    expect(payload.transactionalId).toBe('custom-id')
    expect(payload.dataVariables).toEqual({
      extra: true,
      subject: 'Reset',
      previewText: 'Preview text',
      fromName: 'Sender',
      eyebrow: 'Custom eyebrow',
      title: 'Custom Title',
      recipientName: 'Ada L',
      ctaText: 'Go now',
      ctaUrl: 'https://kylrix.tech/login',
      footerLabel: 'Custom footer',
      body: 'Body text',
      code: '123456',
      codeLabel: 'CODE',
      expiryNote: 'Soon',
    })
  })

  it('derives fields from HTML and text, stripping template chrome and decoding entities', async () => {
    process.env.LOOPS_API = 'key'
    mockFetch(response({}))
    const html = `
      <!-- comment -->
      <style>.x{}</style>
      <script>alert(1)</script>
      <head><title>X</title></head>
      <html><body>
      <p>Kylrix</p>
      <p>Hi Ada!</p>
      <h1>Welcome &amp; Hello</h1>
      <p>First&nbsp;line &#39;quoted&#39; &lt;tag&gt; &quot;x&quot; &#x41;&#66;</p>
      <br/>
      <p>Second <strong>bold</strong> line</p>
      <a href="https://kylrix.space/start?a=1&amp;b=2"><span>Get Started</span></a>
      <a href="https://other.example/empty"></a>
      </body></html>
    `
    await sendLoopsEmail({
      to: 'ada@example.com',
      subject: 'Subject',
      html,
      brandName: 'Kylrix',
    })
    const payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.dataVariables).toMatchObject({
      title: 'Welcome & Hello',
      ctaText: 'Get Started',
      ctaUrl: 'https://kylrix.tech/start?a=1&b=2',
      previewText: "First line 'quoted' <tag> \"x\" AB",
      paragraphs: [
        { text: "First line 'quoted' <tag> \"x\" AB" },
        { text: 'Second bold line' },
      ],
    })
  })

  it('prefers explicit paragraphs and supports text-derived paragraphs', async () => {
    process.env.LOOPS_API = 'key'
    mockFetch(response({}), response({}), response({}))
    await sendLoopsEmail({
      to: 'a@example.com',
      subject: 'S',
      paragraphs: ['  One  ', { text: 'Two' }, '   ', { text: 'Three' }],
      text: 'Ignored',
      previewText: '  spaced   preview  ',
      ctaUrl: 'login',
    })
    let payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.dataVariables.paragraphs).toEqual([
      { text: 'One' },
      { text: 'Two' },
      { text: 'Three' },
    ])
    expect(payload.dataVariables.ctaUrl).toBe('https://kylrix.tech/login')

    await sendLoopsEmail({
      to: 'a@example.com',
      subject: 'S',
      text: 'Line  one\r\n\r\nLine   two\nLine three',
    })
    payload = JSON.parse(String((vi.mocked(fetch).mock.calls[1]![1] as RequestInit).body))
    expect(payload.dataVariables.paragraphs).toEqual([
      { text: 'Line one' },
      { text: 'Line two' },
      { text: 'Line three' },
    ])

    await sendLoopsEmail({
      to: 'a@example.com',
      subject: 'S',
      body: '  explicit body  ',
      paragraphs: 'bad' as unknown as string[],
    })
    payload = JSON.parse(String((vi.mocked(fetch).mock.calls[2]![1] as RequestInit).body))
    expect(payload.dataVariables.paragraphs).toEqual([{ text: 'explicit body' }])
  })

  it('handles HTML without title, CTA, or paragraphs and email-from address parsing', async () => {
    process.env.LOOPS_API = 'key'
    process.env.EMAIL_FROM = 'Plain Name <plain@example.com>'
    mockFetch(response({}))
    await sendLoopsEmail({
      to: 'a@example.com',
      subject: 'Subject',
      html: '<div><a href="">Empty</a><a href="   ">SpaceLink</a><h1> </h1><p>Body</p><br/></div>',
    })
    let payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.dataVariables.fromName).toBe('Plain Name')
    expect(payload.dataVariables.ctaText).toBe('Open Kylrix')
    expect(payload.dataVariables.paragraphs).toEqual([
      { text: 'Empty SpaceLink' },
      { text: 'Body' },
    ])

    process.env.EMAIL_FROM = 'plain@example.com'
    mockFetch(response({}))
    await sendLoopsEmail({
      to: 'a@example.com',
      subject: 'Subject',
      html: '<p>Only body</p>',
      fromName: undefined,
    })
    payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.dataVariables.fromName).toBe('Kylrix')

    process.env.EMAIL_FROM = '<bracketed@example.com>'
    mockFetch(response({}))
    await sendLoopsEmail({ to: 'a@example.com', subject: 'Subject' })
    payload = JSON.parse(String((vi.mocked(fetch).mock.calls[0]![1] as RequestInit).body))
    expect(payload.dataVariables.fromName).toBe('Kylrix')
  })

  it('returns failure details for non-retryable responses and malformed response bodies', async () => {
    process.env.LOOPS_API = 'key'
    const cases: Array<{
      response: ReturnType<typeof response>
      error: string
    }> = [
      {
        response: response({ ok: false, status: 400, json: { message: 'Bad request' } }),
        error: 'Loops 400: Bad request',
      },
      {
        response: response({ ok: false, status: 400, json: { error: 'Bad error' } }),
        error: 'Loops 400: Bad error',
      },
      {
        response: response({
          ok: false,
          status: 400,
          json: { error: { message: 'Nested error' } },
        }),
        error: 'Loops 400: Nested error',
      },
      {
        response: response({ ok: false, status: 400, json: { error: {} } }),
        error: 'Loops 400: send failed',
      },
      {
        response: response({ ok: false, status: 400, statusText: 'Bad Request', json: null }),
        error: 'Loops 400: Bad Request',
      },
      {
        response: response({ ok: false, status: 400, json: null }),
        error: 'Loops 400: send failed',
      },
      {
        response: response({ ok: true, status: 200, json: { success: false }, retryAfter: 'not-a-number' }),
        error: 'Loops 200: send failed',
      },
    ]
    for (const entry of cases) {
      mockFetch(entry.response)
      await expect(
        sendLoopsEmail({ to: 'a@example.com', subject: 'S' }),
      ).resolves.toEqual({ success: false, error: entry.error })
    }

    mockFetch(response({ jsonError: true }))
    await expect(sendLoopsEmail({ to: 'a@example.com', subject: 'S' })).resolves.toEqual({
      success: true,
    })
  })

  it('retries retryable responses with Retry-After delays and then succeeds', async () => {
    process.env.LOOPS_API = 'key'
    const delays = captureTimeout()
    mockFetch(
      response({ ok: false, status: 429, statusText: 'Too Many', retryAfter: '2' }),
      response({ ok: false, status: 500, statusText: 'Err', retryAfter: '60' }),
      response({}),
    )
    await expect(sendLoopsEmail({ to: 'a@example.com', subject: 'S' })).resolves.toEqual({
      success: true,
    })
    expect(delays).toEqual([2000, 10000])
  })

  it('uses exponential delays for invalid retry headers and stops after three attempts', async () => {
    process.env.LOOPS_API = 'key'
    const delays = captureTimeout()
    mockFetch(
      response({ ok: false, status: 503, statusText: 'Down', retryAfter: '0' }),
      response({ ok: false, status: 502, statusText: 'Down' }),
      response({ ok: false, status: 500, statusText: 'Still down' }),
    )
    await expect(sendLoopsEmail({ to: 'a@example.com', subject: 'S' })).resolves.toEqual({
      success: false,
      error: 'Loops 500: Still down',
    })
    expect(delays).toEqual([1000, 2000])
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3)
  })

  it('retries thrown errors and reports non-Error failures', async () => {
    process.env.LOOPS_API = 'key'
    const delays = captureTimeout()
    mockFetch(new Error('network down'), new Error('still down'), 'string failure')
    await expect(sendLoopsEmail({ to: 'a@example.com', subject: 'S' })).resolves.toEqual({
      success: false,
      error: 'Loops request failed',
    })
    expect(delays).toEqual([1000, 2000])

    delays.length = 0
    mockFetch(new Error('network down'), response({}))
    await expect(sendLoopsEmail({ to: 'a@example.com', subject: 'S' })).resolves.toEqual({
      success: true,
    })
    expect(delays).toEqual([1000])
  })
})
