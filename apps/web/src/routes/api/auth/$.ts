import { createFileRoute } from '@tanstack/react-router'
import { auth } from '../../../server/auth'
import { auditRequestMetaFromRequest, recordAuditEvent } from '../../../server/audit'

function authPreflight(request: Request): Response {
  const origin = request.headers.get('origin') || new URL(request.url).origin
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers':
        request.headers.get('access-control-request-headers') ||
        'authorization, content-type, accept',
      vary: 'Origin',
    },
  })
}

function redirectErrorFromResponse(response: Response, requestUrl: string): string | null {
  if (response.status < 300 || response.status >= 400) return null
  const location = response.headers.get('location')
  if (!location) return null
  try {
    const target = new URL(location, requestUrl)
    const error = target.searchParams.get('error')
    if (!error) return null
    const description = target.searchParams.get('error_description')
    return (description || error).trim().slice(0, 240)
  } catch {
    return null
  }
}

async function auditedAuthHandler(request: Request): Promise<Response> {
  const startedAt = Date.now()
  let path = ''
  try {
    path = new URL(request.url).pathname.replace(/^\/api\/auth\/?/, '') || 'index'
  } catch {
    path = 'index'
  }
  const shouldAudit =
    request.method !== 'GET' || path.includes('callback') || path.includes('verify')
  if (!shouldAudit) return auth.handler(request)

  let userId: string | null = null
  let userEmail: string | null = null
  try {
    const session = (await auth.api.getSession({
      headers: request.headers,
    })) as unknown as {
      user?: { id?: string | null; email?: string | null }
    } | null
    userId = session?.user?.id ?? null
    userEmail = session?.user?.email ?? null
  } catch {
    // Session may not exist for sign-in/sign-up requests.
  }

  let response: Response
  try {
    response = await auth.handler(request)
  } catch (error) {
    try {
      const requestMeta = auditRequestMetaFromRequest(request)
      await recordAuditEvent({
        accountUserId: userId,
        actorUserId: userId,
        actorEmail: userEmail,
        actorType: userId ? 'user' : 'anonymous',
        actorId: null,
        onBehalfOfUserId: userId,
        workspaceId: null,
        action: `auth.${path.replace(/[^a-zA-Z0-9]+/g, '.')}`,
        resourceType: 'auth',
        resourceId: userId,
        status: 'error',
        source: 'auth',
        method: request.method,
        path: requestMeta.path,
        ip: requestMeta.ip,
        userAgent: requestMeta.userAgent,
        metadata: {
          route: path,
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message.slice(0, 240) : 'Auth handler failed',
        },
      })
    } catch {
      // Never mask auth errors with audit failures.
    }
    throw error
  }

  try {
    const contentType = response.headers.get('content-type') || ''
    if (response.ok && contentType.includes('application/json')) {
      const body = (await response.clone().json().catch(() => null)) as
        | { user?: { id?: string | null; email?: string | null } }
        | null
      if (body?.user?.id) userId = body.user.id
      if (body?.user?.email) userEmail = body.user.email
    }
    const redirectError = redirectErrorFromResponse(response, request.url)
    const succeeded =
      response.ok || (response.status >= 300 && response.status < 400 && !redirectError)
    const requestMeta = auditRequestMetaFromRequest(request)
    await recordAuditEvent({
      accountUserId: userId,
      actorUserId: userId,
      actorEmail: userEmail,
      actorType: userId ? 'user' : 'anonymous',
      actorId: null,
      onBehalfOfUserId: userId,
      workspaceId: null,
      action: `auth.${path.replace(/[^a-zA-Z0-9]+/g, '.')}`,
      resourceType: 'auth',
      resourceId: userId,
      status: succeeded ? 'success' : 'error',
      source: 'auth',
      method: request.method,
      path: requestMeta.path,
      ip: requestMeta.ip,
      userAgent: requestMeta.userAgent,
      metadata: {
        route: path,
        statusCode: response.status,
        durationMs: Date.now() - startedAt,
        ...(redirectError ? { error: redirectError } : {}),
      },
    })
  } catch {
    // Never let auditing interfere with authentication responses.
  }
  return response
}

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => auditedAuthHandler(request),
      POST: ({ request }) => auditedAuthHandler(request),
      OPTIONS: ({ request }) => authPreflight(request),
    },
  },
})
