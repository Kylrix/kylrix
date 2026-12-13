import { createFileRoute } from '@tanstack/react-router'
import {
  ApiError,
  apiCreateAgentSession,
  apiCreateEvent,
  apiCreateGoal,
  apiCreateIdea,
  apiCreateWorkspace,
  apiGetGoal,
  apiGetIdea,
  apiListChatMessages,
  apiListChats,
  apiSendChatMessage,
  apiDeleteGoal,
  apiDeleteIdea,
  apiListAgentMessages,
  apiListAgentSessions,
  apiListEvents,
  apiListFormResponses,
  apiListForms,
  apiListGoals,
  apiListIdeas,
  apiListTags,
  apiListWorkspaces,
  apiPostAgentMessage,
  apiProfile,
  apiSearch,
  apiUpdateGoal,
  apiUpdateIdea,
  scopeOk,
} from '../../../server/api-v1'
import type { BearerAuth } from '../../../server/pats'
import { verifyBearer } from '../../../server/pats'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, x-api-key',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    },
  })
}

function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) return json({ error: error.message }, error.status)
  const message = error instanceof Error ? error.message : 'Something went wrong'
  return json({ error: message }, 500)
}

async function authenticate(request: Request): Promise<BearerAuth | null> {
  const header = request.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const key = bearer || request.headers.get('x-api-key') || ''
  if (!key) return null
  return verifyBearer(key)
}

function requireScope(auth: BearerAuth, resource: string, field: 'read' | 'write') {
  if (!scopeOk(auth.scopes, resource, field)) {
    throw new ApiError(403, `This token lacks the ${resource}:${field} permission`)
  }
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await request.json()
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function handle(request: Request, method: string, splat: string): Promise<Response> {
  if (method === 'OPTIONS') return json({ ok: true })

  const segments = splat.split('/').filter(Boolean)
  if (segments.length === 0) {
    return json({
      name: 'Kylrix API',
      version: 'v1',
      endpoints: ['/me', '/workspaces', '/ideas', '/goals', '/events', '/tags', '/search'],
    })
  }

  const auth = await authenticate(request)
  if (!auth) return json({ error: 'Missing or invalid token' }, 401)

  const [resource, id] = segments

  try {
    if (resource === 'me' && method === 'GET') {
      requireScope(auth, 'profile', 'read')
      return json(await apiProfile(auth.userId))
    }

    if (resource === 'workspaces') {
      if (method === 'GET') {
        requireScope(auth, 'workspaces', 'read')
        return json(await apiListWorkspaces(auth.userId))
      }
      if (method === 'POST') {
        requireScope(auth, 'workspaces', 'write')
        return json(await apiCreateWorkspace(auth.userId, await bodyOf(request)), 201)
      }
    }

    if (resource === 'tags' && method === 'GET') {
      requireScope(auth, 'tags', 'read')
      return json(await apiListTags(auth.userId))
    }

    if (resource === 'search' && method === 'GET') {
      requireScope(auth, 'objects', 'read')
      const query = new URL(request.url).searchParams.get('q') ?? ''
      return json(await apiSearch(auth.userId, query))
    }

    if (resource === 'ideas') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'notes', 'read')
        return json(await apiListIdeas(auth.userId))
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'notes', 'write')
        return json(await apiCreateIdea(auth.userId, await bodyOf(request)), 201)
      }
      if (id && method === 'GET') {
        requireScope(auth, 'notes', 'read')
        return json(await apiGetIdea(auth.userId, id))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'notes', 'write')
        return json(await apiUpdateIdea(auth.userId, id, await bodyOf(request)))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'notes', 'write')
        return json(await apiDeleteIdea(auth.userId, id))
      }
    }

    if (resource === 'goals') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'goals', 'read')
        return json(await apiListGoals(auth.userId))
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'goals', 'write')
        return json(await apiCreateGoal(auth.userId, await bodyOf(request)), 201)
      }
      if (id && method === 'GET') {
        requireScope(auth, 'goals', 'read')
        return json(await apiGetGoal(auth.userId, id))
      }
      if (id && method === 'PATCH') {
        requireScope(auth, 'goals', 'write')
        return json(await apiUpdateGoal(auth.userId, id, await bodyOf(request)))
      }
      if (id && method === 'DELETE') {
        requireScope(auth, 'goals', 'write')
        return json(await apiDeleteGoal(auth.userId, id))
      }
    }

    if (resource === 'chats') {
      if (!id && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        return json(await apiListChats(auth.userId))
      }
      if (id && segments[2] === 'messages' && method === 'GET') {
        requireScope(auth, 'chats', 'read')
        return json(await apiListChatMessages(auth.userId, id))
      }
      if (id && segments[2] === 'messages' && method === 'POST') {
        requireScope(auth, 'chats', 'write')
        return json(await apiSendChatMessage(auth.userId, id, await bodyOf(request)), 201)
      }
    }

    if (resource === 'forms') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'forms', 'read')
        return json(await apiListForms(auth.userId))
      }
      if (method === 'GET' && id) {
        requireScope(auth, 'forms', 'read')
        return json(await apiListFormResponses(auth.userId, id))
      }
    }

    if (resource === 'agents') {
      const [, sub, agentId, leaf] = segments
      if (sub === 'sessions' && !agentId) {
        if (method === 'GET') {
          requireScope(auth, 'agents', 'read')
          return json(await apiListAgentSessions(auth.userId))
        }
        if (method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(await apiCreateAgentSession(auth.userId, await bodyOf(request)), 201)
        }
      }
      if (sub === 'sessions' && agentId && leaf === 'messages') {
        if (method === 'GET') {
          requireScope(auth, 'agents', 'read')
          return json(await apiListAgentMessages(auth.userId, agentId))
        }
        if (method === 'POST') {
          requireScope(auth, 'agents', 'write')
          return json(await apiPostAgentMessage(auth.userId, agentId, await bodyOf(request)), 201)
        }
      }
    }

    if (resource === 'events') {
      if (method === 'GET' && !id) {
        requireScope(auth, 'events', 'read')
        return json(await apiListEvents(auth.userId))
      }
      if (method === 'POST' && !id) {
        requireScope(auth, 'events', 'write')
        return json(await apiCreateEvent(auth.userId, await bodyOf(request)), 201)
      }
    }

    return json({ error: 'Not found' }, 404)
  } catch (error) {
    return errorResponse(error)
  }
}

export const Route = createFileRoute('/api/v1/$')({
  server: {
    handlers: {
      GET: ({ request, params }) => handle(request, 'GET', params._splat ?? ''),
      POST: ({ request, params }) => handle(request, 'POST', params._splat ?? ''),
      PATCH: ({ request, params }) => handle(request, 'PATCH', params._splat ?? ''),
      DELETE: ({ request, params }) => handle(request, 'DELETE', params._splat ?? ''),
      OPTIONS: () => handle(new Request('http://localhost/'), 'OPTIONS', ''),
    },
  },
})
