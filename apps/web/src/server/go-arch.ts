const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'te',
  'trailer',
  'upgrade',
  'proxy-authorization',
  'proxy-connection',
  'accept-encoding',
])

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-length',
  'content-encoding',
  'transfer-encoding',
  'keep-alive',
  'te',
  'trailer',
  'upgrade',
])

const TRUTHY = new Set(['1', 'true', 'yes', 'on'])

function readEnv(name: string): string {
  if (typeof process === 'undefined' || !process?.env) return ''
  return String(process.env[name] ?? '').trim()
}

export function isGoArchEnabled(): boolean {
  return TRUTHY.has(readEnv('GO_ARCH').toLowerCase())
}

export function getGoArchBackendUrl(): string {
  const configured = readEnv('GO_ARCH_BACKEND_URL') || 'http://127.0.0.1:4000'
  const parsed = new URL(configured)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('GO_ARCH_BACKEND_URL must use http or https')
  }
  return parsed.toString().replace(/\/+$/, '')
}

export function isGoArchBackendPath(path: string): boolean {
  return (
    path === '/health' ||
    path === '/ready' ||
    path.startsWith('/_kylrix/') ||
    path === '/metrics' ||
    path === '/api' ||
    path.startsWith('/api/') ||
    path === '/mcp' ||
    path.startsWith('/mcp/') ||
    path === '/oauth/authorize' ||
    path.startsWith('/oauth/authorize/') ||
    path === '/.well-known' ||
    path.startsWith('/.well-known/') ||
    path === '/billing/notify' ||
    path === '/billing/bachs/notify' ||
    path === '/billing/kelviq/notify'
  )
}

export async function proxyToGo(request: Request): Promise<Response> {
  const target = `${getGoArchBackendUrl()}${new URL(request.url).pathname}${new URL(request.url).search}`
  const headers = new Headers()
  for (const [name, value] of request.headers) {
    if (HOP_BY_HOP_REQUEST_HEADERS.has(name.toLowerCase())) continue
    headers.set(name, value)
  }
  const url = new URL(request.url)
  if (!headers.has('x-forwarded-host')) headers.set('x-forwarded-host', url.host)
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', url.protocol.replace(/:$/, ''))
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
      signal: request.signal,
      ...(hasBody ? { duplex: 'half' } : {}),
    } as RequestInit & { duplex?: 'half' })
    const responseHeaders = new Headers()
    for (const [name, value] of upstream.headers) {
      if (name.toLowerCase() === 'set-cookie') continue
      if (HOP_BY_HOP_RESPONSE_HEADERS.has(name.toLowerCase())) continue
      responseHeaders.set(name, value)
    }
    const cookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : [upstream.headers.get('set-cookie')].filter((value): value is string => Boolean(value))
    for (const cookie of cookies) responseHeaders.append('set-cookie', cookie)
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    })
  } catch {
    return new Response(
      JSON.stringify({
        error: 'go_backend_unavailable',
        message: 'The configured Go backend is unavailable. GO_ARCH mode never falls back to the standard stack.',
      }),
      {
        status: 502,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      },
    )
  }
}
