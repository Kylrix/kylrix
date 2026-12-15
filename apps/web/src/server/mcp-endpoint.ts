import { handleMcp } from './mcp'
import { authenticateBearerRequest } from './bearer-auth'
import { TokenRateLimitError } from './pats'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, accept',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-expose-headers': 'www-authenticate, retry-after',
}

export function publicOrigin(request: Request): string {
  const url = new URL(request.url)
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const proto = forwardedProto || url.protocol.replace(':', '')
  const host = forwardedHost || request.headers.get('host') || url.host
  return host ? `${proto}://${host}` : url.origin
}

export function mcpDiscovery(request: Request): Response {
  const origin = publicOrigin(request)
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
        http: `${origin}/api/v1/mcp`,
        sse: `${origin}/api/v1/mcp?transport=sse`,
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

export async function mcpRpc(request: Request): Promise<Response> {
  let auth
  try {
    auth = await authenticateBearerRequest(request)
  } catch (error) {
    if (error instanceof TokenRateLimitError) {
      return new Response(JSON.stringify({ error: error.message, code: error.code }), {
        status: error.status,
        headers: {
          ...corsHeaders,
          'content-type': 'application/json',
          ...(error.retryAfter !== null ? { 'retry-after': String(error.retryAfter) } : {}),
        },
      })
    }
    throw error
  }
  if (!auth) {
    return new Response(JSON.stringify({ error: 'Missing or invalid token' }), {
      status: 401,
      headers: {
        ...corsHeaders,
        'content-type': 'application/json',
        'www-authenticate': `Bearer resource_metadata="${publicOrigin(request)}/.well-known/oauth-protected-resource"`,
      },
    })
  }
  const response = await handleMcp(request, auth)
  for (const [key, value] of Object.entries(corsHeaders)) {
    response.headers.set(key, value)
  }
  return response
}
