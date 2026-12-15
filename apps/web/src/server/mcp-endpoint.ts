import { handleMcp } from './mcp'
import { authenticateBearerRequest } from './bearer-auth'
import { TokenRateLimitError } from './pats'
import type { BearerAuth } from './pats'
import { canonicalMcpPath, mcpResourceMetadataUrl, publicOrigin } from './public-origin'

export { publicOrigin }

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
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
  const authResult = await authenticate(request)
  if (!authResult.auth) {
    return authResult.response
  }
  const response = await handleMcp(request, authResult.auth)
  for (const [key, value] of Object.entries(corsHeaders)) {
    response.headers.set(key, value)
  }
  return response
}
