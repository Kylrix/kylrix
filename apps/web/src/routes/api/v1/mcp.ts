import { createFileRoute } from '@tanstack/react-router'
import { handleMcp } from '../../../server/mcp'
import { verifyOAuthAccessToken } from '../../../server/oauth-verify'
import { PAT_SCOPES, verifyBearer } from '../../../server/pats'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, accept',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-expose-headers': 'www-authenticate',
}

function publicOrigin(request: Request): string {
  const url = new URL(request.url)
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const proto = forwardedProto || url.protocol.replace(':', '')
  const host = forwardedHost || request.headers.get('host') || url.host
  return host ? `${proto}://${host}` : url.origin
}

async function authenticate(request: Request) {
  const header = request.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const key = bearer || request.headers.get('x-api-key') || ''
  if (!key) return null
  const pat = await verifyBearer(key)
  if (pat) return pat
  const oauth = await verifyOAuthAccessToken(key).catch(() => null)
  if (!oauth) return null
  const scopes = oauth.scopes.filter((scope): scope is (typeof PAT_SCOPES)[number] =>
    (PAT_SCOPES as readonly string[]).includes(scope),
  )
  return { userId: oauth.userId, scopes, tokenId: `oauth:${oauth.clientId}` }
}

export const Route = createFileRoute('/api/v1/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => {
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
      },
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      POST: async ({ request }) => {
        const auth = await authenticate(request)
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
      },
    },
  },
})
