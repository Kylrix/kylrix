import { createFileRoute } from '@tanstack/react-router'
import { scopeOk } from '../../../../server/api-v1'
import type { BearerAuth } from '../../../../server/pats'
import { PAT_SCOPES, verifyBearer } from '../../../../server/pats'
import { verifyOAuthAccessToken } from '../../../../server/oauth-verify'
import { searchSemantic, upsertVectors, generateEmbedding } from '../../../../server/vectorize'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, x-api-key',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json' },
  })
}

function errorResponse(error: unknown): Response {
  const message = error instanceof Error ? error.message : 'Semantic search failed'
  const status =
    typeof (error as { status?: unknown } | null)?.status === 'number'
      ? (error as { status: number }).status
      : 500
  return json({ ok: false, error: message }, status)
}

async function authenticate(request: Request): Promise<BearerAuth | null> {
  const header = request.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const key = bearer || request.headers.get('x-api-key') || ''
  if (!key) return null
  const pat = await verifyBearer(key)
  if (pat) return pat
  const oauth = await verifyOAuthAccessToken(key).catch(() => null)
  if (!oauth) return null
  const scopes = oauth.scopes.filter((scope): scope is BearerAuth['scopes'][number] =>
    (PAT_SCOPES as readonly string[]).includes(scope),
  )
  return { userId: oauth.userId, scopes, tokenId: `oauth:${oauth.clientId}` }
}

export const Route = createFileRoute('/api/v1/search/semantic')({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      GET: async ({ request }) => {
        try {
          const auth = await authenticate(request)
          if (!auth) return json({ ok: false, error: 'Missing or invalid token' }, 401)
          if (!scopeOk(auth.scopes, 'notes', 'read')) {
            throw Object.assign(new Error('This token lacks the notes:read permission'), {
              status: 403,
            })
          }

          const url = new URL(request.url)
          const query = (url.searchParams.get('q') ?? '').trim()
          const topK = Math.min(
            Math.max(Number.parseInt(url.searchParams.get('topK') ?? '5', 10) || 5, 1),
            50,
          )
          if (!query) return json({ ok: false, error: 'Query parameter "q" is required' }, 400)

          const matches = await searchSemantic(query, topK, {
            userId: { $eq: auth.userId },
          })
          return json({
            ok: true,
            query,
            matches: matches.filter((match) => match.id.startsWith(`${auth.userId}:`)),
          })
        } catch (error) {
          return errorResponse(error)
        }
      },
      POST: async ({ request }) => {
        try {
          const auth = await authenticate(request)
          if (!auth) return json({ ok: false, error: 'Missing or invalid token' }, 401)
          if (!scopeOk(auth.scopes, 'notes', 'write')) {
            throw Object.assign(new Error('This token lacks the notes:write permission'), {
              status: 403,
            })
          }

          const body = (await request.json().catch(() => ({}))) as {
            id?: unknown
            text?: unknown
            metadata?: unknown
          }
          const id = typeof body.id === 'string' ? body.id.trim() : ''
          const text = typeof body.text === 'string' ? body.text : ''
          if (!id || !text) {
            return json({ ok: false, error: 'Both "id" and "text" are required' }, 400)
          }

          const metadata =
            body.metadata && typeof body.metadata === 'object'
              ? (body.metadata as Record<string, unknown>)
              : {}
          const vector = await generateEmbedding(text)
          const result = await upsertVectors([
            {
              id: `${auth.userId}:${id}`,
              values: vector,
              metadata: { ...metadata, userId: auth.userId },
            },
          ])
          return json({ ok: true, indexed: result.count, id })
        } catch (error) {
          return errorResponse(error)
        }
      },
    },
  },
})
