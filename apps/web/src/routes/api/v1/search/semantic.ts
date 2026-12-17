import { createFileRoute } from '@tanstack/react-router'
import { scopeOk } from '../../../../server/api-v1'
import { authenticateBearerRequest } from '../../../../server/bearer-auth'
import { isBoundCollaboratorToken } from '../../../../server/access'
import { TokenRateLimitError } from '../../../../server/pats'
import { searchSemantic, upsertVectors, generateEmbedding } from '../../../../server/vectorize'

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, x-api-key',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json', ...headers },
  })
}

function errorResponse(error: unknown): Response {
  if (error instanceof TokenRateLimitError) {
    return json(
      { ok: false, error: error.message, code: error.code },
      error.status,
      error.retryAfter !== null ? { 'retry-after': String(error.retryAfter) } : {},
    )
  }
  const status =
    typeof (error as { status?: unknown } | null)?.status === 'number'
      ? (error as { status: number }).status
      : 500
  if (status >= 500) {
    console.error('[semantic-search] request failed', error)
    return json({ ok: false, error: 'Semantic search failed' }, status)
  }
  const message = error instanceof Error ? error.message : 'Request failed'
  return json({ ok: false, error: message }, status)
}

export const Route = createFileRoute('/api/v1/search/semantic')({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: corsHeaders }),
      GET: async ({ request }) => {
        try {
          const auth = await authenticateBearerRequest(request)
          if (!auth) return json({ ok: false, error: 'Missing or invalid token' }, 401)
          if (isBoundCollaboratorToken(auth)) {
            return json({ ok: false, error: 'Collaborator tokens cannot use semantic search' }, 403)
          }
          if (!scopeOk(auth.scopes, 'notes', 'read')) {
            throw Object.assign(new Error('This token lacks the notes:read permission'), {
              status: 403,
            })
          }

          const url = new URL(request.url)
          const query = (url.searchParams.get('q') ?? '').trim().slice(0, 2_000)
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
          const auth = await authenticateBearerRequest(request)
          if (!auth) return json({ ok: false, error: 'Missing or invalid token' }, 401)
          if (isBoundCollaboratorToken(auth)) {
            return json({ ok: false, error: 'Collaborator tokens cannot use semantic search' }, 403)
          }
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
          const id = typeof body.id === 'string' ? body.id.trim().slice(0, 200) : ''
          const text = typeof body.text === 'string' ? body.text.slice(0, 16_000) : ''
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
