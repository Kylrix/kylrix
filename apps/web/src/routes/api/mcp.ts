import { createFileRoute } from '@tanstack/react-router'
import { handleMcp } from '../../server/mcp'
import { verifyOAuthAccessToken } from '../../server/oauth-verify'
import { PAT_SCOPES, verifyBearer } from '../../server/pats'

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
  return { userId: oauth.userId, scopes, tokenId: `oauth:${oauth.clientId}`, kind: 'oauth' as const }
}

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      GET: () => new Response(JSON.stringify({ error: 'Use POST for JSON-RPC' }), { status: 405 }),
      OPTIONS: () =>
        new Response(null, {
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'authorization, content-type',
            'access-control-allow-methods': 'POST, GET, OPTIONS',
          },
        }),
      POST: async ({ request }) => {
        const auth = await authenticate(request)
        if (!auth) {
          return new Response(JSON.stringify({ error: 'Missing or invalid token' }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          })
        }
        return handleMcp(request, auth)
      },
    },
  },
})
