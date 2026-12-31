import { handleMcp } from './mcp'
import { authenticateBearerRequest } from './bearer-auth'
import { TokenRateLimitError } from './pats.server'
import type { BearerAuth } from './pats'
import { canonicalMcpPath, mcpResourceMetadataUrl, publicOrigin } from './public-origin'
import { consumeActorThrottle } from './actor-auth'
import { trustedClientIp } from './client-ip'

export { publicOrigin }

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, content-type, accept, x-mek, mcp-protocol-version, mcp-session-id, last-event-id, x-kylrix-harness, x-kylrix-harness-name, x-kylrix-harness-version, x-kylrix-harness-instance, x-kylrix-instance-id, x-kylrix-machine-id, x-kylrix-machine, x-kylrix-machine-label, x-kylrix-machine-name, x-kylrix-machine-platform',
  'access-control-allow-methods': 'POST, GET, HEAD, OPTIONS',
  'access-control-expose-headers': 'www-authenticate, retry-after, mcp-protocol-version',
}

export function mcpDiscovery(request: Request): Response {
  const origin = publicOrigin(request)
  const path = canonicalMcpPath(new URL(request.url).pathname)
  return new Response(
    JSON.stringify({
      name: 'kylrix',
      displayName: 'Kylrix',
      description:
        'Kylrix Model Context Protocol (MCP) Server — workspace, ideas, goals, events, forms, flows, chats, and vault access for agents and LLMs.',
      version: '1.0.0',
      homepage: origin,
      iconUrl: `${origin}/apple-touch-icon.png`,
      protocol: '2025-06-18',
      endpoints: {
        http: `${origin}${path}`,
        api: `${origin}/api/v1/mcp`,
        legacy: `${origin}/api/mcp`,
        sse: `${origin}${path}?transport=sse`,
      },
    }),
    {
      headers: {
        ...corsHeaders,
        'content-type': 'application/json',
        'cache-control': 'public, max-age=300',
      },
    },
  )
}

export function mcpPreflight(): Response {
  return new Response(null, { status: 204, headers: corsHeaders })
}

function rateLimitResponse(error: TokenRateLimitError): Response {
  return new Response(JSON.stringify({ error: error.message, code: error.code }), {
    status: error.status,
    headers: {
      ...corsHeaders,
      'content-type': 'application/json',
      ...(error.retryAfter !== null ? { 'retry-after': String(error.retryAfter) } : {}),
    },
  })
}

async function authenticate(
  request: Request,
): Promise<{ auth: BearerAuth; response?: never } | { auth?: never; response: Response }> {
  try {
    const auth = await authenticateBearerRequest(request)
    if (!auth) return { response: unauthorized(request) }
    return { auth }
  } catch (error) {
    if (error instanceof TokenRateLimitError) return { response: rateLimitResponse(error) }
    throw error
  }
}

function hasCredentialHeader(request: Request): boolean {
  const header = request.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  return Boolean(bearer || request.headers.get('x-api-key'))
}

const EMBEDDED_TOKEN_KEYS = ['bearerToken', 'authToken', 'mcpToken', 'accessToken'] as const

async function embeddedBearerFromRequest(request: Request): Promise<string | null> {
  try {
    const clone = request.clone()
    const payload = (await clone.json()) as {
      method?: unknown
      params?: { arguments?: unknown } | null
    } | null
    if (!payload || payload.method !== 'tools/call') return null
    const args = payload.params?.arguments
    if (!args || typeof args !== 'object' || Array.isArray(args)) return null
    for (const key of EMBEDDED_TOKEN_KEYS) {
      const value = (args as Record<string, unknown>)[key]
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    return null
  } catch {
    return null
  }
}

function publicRateLimitResponse(retryAfter: number): Response {
  return new Response(
    JSON.stringify({
      error: 'rate_limited',
      message: 'Too many unauthenticated MCP requests from this IP. Wait and try again.',
      retry_after_sec: retryAfter,
    }),
    {
      status: 429,
      headers: {
        ...corsHeaders,
        'content-type': 'application/json',
        'retry-after': String(retryAfter),
      },
    },
  )
}

function applyCors(response: Response): Response {
  for (const [key, value] of Object.entries(corsHeaders)) {
    response.headers.set(key, value)
  }
  return response
}

function challengeValue(request: Request): string {
  return `Bearer resource_metadata="${mcpResourceMetadataUrl(request)}"`
}

function unauthorized(request: Request): Response {
  return new Response(
    JSON.stringify({
      error: 'invalid_token',
      error_description: 'Missing or invalid access token',
    }),
    {
      status: 401,
      headers: {
        ...corsHeaders,
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'www-authenticate': challengeValue(request),
      },
    },
  )
}

export async function mcpHead(request: Request): Promise<Response> {
  const authResult = await authenticate(request)
  if (!authResult.auth) {
    const response = authResult.response
    const headers = new Headers(response.headers)
    headers.delete('content-type')
    return new Response(null, { status: response.status, headers })
  }
  return new Response(null, {
    status: 200,
    headers: {
      ...corsHeaders,
      'content-type': 'application/json',
      'mcp-protocol-version': '2025-06-18',
    },
  })
}

export async function mcpGet(request: Request): Promise<Response> {
  const authResult = await authenticate(request)
  if (!authResult.auth) return authResult.response
  const accept = request.headers.get('accept')?.toLowerCase() ?? ''
  if (accept.includes('text/event-stream')) {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32600,
          message: 'SSE streaming is not supported. POST JSON-RPC requests to this endpoint.',
        },
      }),
      {
        status: 405,
        headers: { ...corsHeaders, 'content-type': 'application/json' },
      },
    )
  }
  return mcpDiscovery(request)
}

export async function mcpRpc(request: Request): Promise<Response> {
  let auth: BearerAuth | null = null
  if (hasCredentialHeader(request)) {
    const authResult = await authenticate(request)
    if (!authResult.auth) return applyCors(authResult.response)
    auth = authResult.auth
  } else {
    const embedded = await embeddedBearerFromRequest(request)
    if (embedded) {
      const headers = new Headers(request.headers)
      headers.set('authorization', `Bearer ${embedded}`)
      try {
        const verified = await authenticateBearerRequest(
          new Request(request.url, { method: 'POST', headers }),
        )
        if (!verified) return applyCors(unauthorized(request))
        auth = verified
      } catch (error) {
        if (error instanceof TokenRateLimitError) return applyCors(rateLimitResponse(error))
        throw error
      }
    }
  }
  if (!auth) {
    const ip = trustedClientIp(request).slice(0, 128)
    const retryAfter = consumeActorThrottle(`mcp:public:ip:min:${ip}`, 60, 60_000)
    if (retryAfter !== null) return publicRateLimitResponse(retryAfter)
  }
  const response = await handleMcp(request, auth)
  return applyCors(response)
}
