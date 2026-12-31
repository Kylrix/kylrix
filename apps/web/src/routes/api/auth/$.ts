import { createFileRoute } from '@tanstack/react-router'
import { rawAuth } from '../../../server/auth'
import { isUserLocked } from '../../../server/account-lock-store'
import { isAuthorizeGateFresh } from '../../../server/authorize-gate-store'
import { auditRequestMetaFromRequest, recordAuditEvent } from '../../../server/audit'
import { cloudOriginsForDeployment, configuredPublicOrigin } from '../../../lib/deployment-mode'
import { saveOAuthWorkspaceGrant } from '../../../server/oauth-workspace-grants.server'
import { listWorkspacesForUser } from '../../../server/workspaces.server'

function trustedAuthOrigins(): Set<string> {
  const isProduction = process.env.NODE_ENV === 'production'
  const baseURL = isProduction
    ? process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || configuredPublicOrigin()
    : process.env.KYLRIX_AUTH_BASE_URL || 'http://localhost:3005'
  const candidates = [
    baseURL,
    ...cloudOriginsForDeployment(),
    ...(!isProduction ? ['http://localhost:3005', 'http://127.0.0.1:3005'] : []),
    process.env.NEXT_PUBLIC_APP_URI || '',
    process.env.APP_URL || '',
  ]
  const origins = new Set<string>()
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      origins.add(new URL(candidate).origin)
    } catch {
      // Ignore malformed configured origins.
    }
  }
  return origins
}

function authPreflight(request: Request): Response {
  const origin = request.headers.get('origin')
  if (!origin) {
    return new Response(null, { status: 204, headers: { vary: 'Origin' } })
  }
  let requestOrigin = ''
  try {
    requestOrigin = new URL(request.url).origin
  } catch {
    requestOrigin = ''
  }
  const allowed =
    origin === requestOrigin || trustedAuthOrigins().has(origin)
  if (!allowed) {
    return new Response(null, { status: 403, headers: { vary: 'Origin' } })
  }
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers':
        'authorization, content-type, accept, x-kylrix-otp-channel',
      'access-control-max-age': '600',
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

/**
 * Better Auth may normalize trailing slashes, duplicate slashes, and
 * percent-escapes before routing. Canonicalize first so security gates cannot
 * be skipped with a path variant such as `oauth2/consent/` or `%6Fauth2/consent`.
 */
function normalizeAuthPath(rawPath: string): string {
  let decoded = rawPath
  try {
    decoded = decodeURIComponent(rawPath)
  } catch {
    /* keep the raw value when it is not valid percent-encoding */
  }
  return decoded
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
}

function lockedAccountMayUseAuthPath(path: string): boolean {
  const clean = normalizeAuthPath(path)
  return (
    clean === 'get-session' ||
    clean === 'ok' ||
    clean === 'error' ||
    clean === 'sign-out' ||
    clean.startsWith('sign-in/') ||
    clean.startsWith('sign-up/') ||
    clean.startsWith('callback/') ||
    clean === 'two-factor/verify-totp' ||
    clean === 'two-factor/verify-backup-code' ||
    clean === 'two-factor/send-otp' ||
    clean === 'email-otp/send-verification-otp'
  )
}

async function lockedAuthRejection(request: Request, path: string): Promise<Response | null> {
  if (!request.headers.get('cookie')) return null
  if (lockedAccountMayUseAuthPath(path)) return null
  try {
    const session = (await rawAuth!.api.getSession({ headers: request.headers })) as unknown as {
      user?: { id?: string | null }
    } | null
    const userId = session?.user?.id ?? null
    if (!userId || !(await isUserLocked(userId))) return null
    return new Response(
      JSON.stringify({
        error: 'ACCOUNT_LOCKED',
        message: 'This account is locked. Unlock it from the recovery screen before making changes.',
      }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    )
  } catch {
    return null
  }
}

async function consentBodyAccepts(request: Request): Promise<boolean | null> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase()
  try {
    if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const form = await request.clone().formData()
      const raw = form.get('accept')
      const value = raw == null ? '' : String(raw).trim().toLowerCase()
      if (value === 'false' || value === '0') return false
      return value === 'true' || value === '1'
    }
    const body = (await request.clone().json()) as { accept?: unknown } | null
    const value = body?.accept
    if (value === false || value === 'false' || value === 0 || value === '0') return false
    return value === true || value === 'true' || value === 1 || value === '1'
  } catch {
    return null
  }
}

type ConsentWorkspacePlan = {
  userId: string
  clientId: string
  mode: 'all' | 'selected'
  workspaceIds: string[]
  canCreateWorkspaces: boolean
}

type ConsentWorkspaceParse =
  | { kind: 'skip' }
  | { kind: 'reject'; response: Response }
  | { kind: 'save'; plan: ConsentWorkspacePlan }

function consentJsonError(status: number, error: string, message: string): Response {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function parseWorkspaceSelectionValue(raw: unknown): 'all' | string[] | null {
  if (typeof raw === 'string') {
    const value = raw.trim()
    if (!value) return null
    if (value.toLowerCase() === 'all') return 'all'
    if (value.startsWith('[')) {
      try {
        return parseWorkspaceSelectionValue(JSON.parse(value))
      } catch {
        return null
      }
    }
    return [value]
  }
  if (Array.isArray(raw)) {
    const ids = raw
      .flatMap((entry) => {
        if (typeof entry !== 'string') return []
        const trimmed = entry.trim()
        if (!trimmed) return []
        if (trimmed.startsWith('[')) {
          try {
            return parseWorkspaceSelectionValue(JSON.parse(trimmed)) === 'all'
              ? []
              : (parseWorkspaceSelectionValue(JSON.parse(trimmed)) as string[])
          } catch {
            return []
          }
        }
        return [trimmed]
      })
    return ids.length > 0 ? Array.from(new Set(ids)) : null
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const record = raw as { workspace_access?: unknown; mode?: unknown; workspaceIds?: unknown; workspace_ids?: unknown }
    if (record.workspace_access !== undefined) return parseWorkspaceSelectionValue(record.workspace_access)
    if (record.mode === 'all') return 'all'
    if (record.mode === 'selected') {
      return parseWorkspaceSelectionValue(record.workspaceIds ?? record.workspace_ids)
    }
  }
  return null
}

async function parseConsentWorkspacePlan(request: Request): Promise<ConsentWorkspaceParse> {
  if (request.method !== 'POST') return { kind: 'skip' }
  const contentType = (request.headers.get('content-type') || '').toLowerCase()
  let accept: boolean | null = null
  let clientId = ''
  let workspaceRaw: unknown
  let createRaw: unknown
  try {
    if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const form = await request.clone().formData()
      const acceptRaw = form.get('accept')
      const acceptValue = acceptRaw == null ? '' : String(acceptRaw).trim().toLowerCase()
      accept = acceptValue === 'true' || acceptValue === '1'
      const clientField = form.get('client_id') ?? form.get('clientId')
      const bodyClientId = typeof clientField === 'string' ? clientField.trim() : ''
      const oauthQueryField = form.get('oauth_query')
      const oauthQuery =
        typeof oauthQueryField === 'string'
          ? oauthQueryField.replace(/^\?/, '')
          : new URLSearchParams(request.url.split('?')[1] ?? '').toString()
      const queryClientId = oauthQuery
        ? new URLSearchParams(oauthQuery).get('client_id') ||
          new URLSearchParams(oauthQuery).get('clientId') ||
          ''
        : ''
      if (bodyClientId && queryClientId && bodyClientId !== queryClientId) {
        return {
          kind: 'reject',
          response: consentJsonError(
            400,
            'client_id_mismatch',
            'The authorization request client does not match the consent response.',
          ),
        }
      }
      clientId = queryClientId || bodyClientId
      const workspaceEntries = form.getAll('workspace_access')
      workspaceRaw = workspaceEntries.length > 1 ? workspaceEntries : form.get('workspace_access')
      createRaw = form.get('create_workspaces')
    } else {
      const body = (await request.clone().json()) as Record<string, unknown> | null
      if (!body || typeof body !== 'object') return { kind: 'skip' }
      const acceptValue = body.accept
      accept =
        acceptValue === true ||
        acceptValue === 'true' ||
        acceptValue === 1 ||
        acceptValue === '1'
      const clientField = body.client_id ?? body.clientId
      const bodyClientId = typeof clientField === 'string' ? clientField.trim() : ''
      const oauthQuery =
        typeof body.oauth_query === 'string'
          ? body.oauth_query.replace(/^\?/, '')
          : new URLSearchParams(request.url.split('?')[1] ?? '').toString()
      const queryClientId = oauthQuery
        ? new URLSearchParams(oauthQuery).get('client_id') ||
          new URLSearchParams(oauthQuery).get('clientId') ||
          ''
        : ''
      if (bodyClientId && queryClientId && bodyClientId !== queryClientId) {
        return {
          kind: 'reject',
          response: consentJsonError(
            400,
            'client_id_mismatch',
            'The authorization request client does not match the consent response.',
          ),
        }
      }
      clientId = queryClientId || bodyClientId
      workspaceRaw = body.workspace_access ?? body.workspaceAccess
      createRaw = body.create_workspaces ?? body.createWorkspaces
    }
  } catch {
    return { kind: 'skip' }
  }
  if (accept === false) return { kind: 'skip' }
  if (!clientId) {
    return {
      kind: 'reject',
      response: consentJsonError(
        400,
        'client_id_required',
        'The authorization request is missing its client id. Reopen the consent page from the app.',
      ),
    }
  }
  const parsedSelection = parseWorkspaceSelectionValue(workspaceRaw)
  if (!parsedSelection) {
    return {
      kind: 'reject',
      response: consentJsonError(
        400,
        'workspace_selection_required',
        'Select at least one workspace, or choose all workspaces, before allowing this app.',
      ),
    }
  }
  let userId = ''
  try {
    const session = (await rawAuth!.api.getSession({ headers: request.headers })) as unknown as {
      user?: { id?: string | null }
    } | null
    userId = session?.user?.id ?? ''
  } catch {
    userId = ''
  }
  if (!userId) {
    return {
      kind: 'reject',
      response: consentJsonError(401, 'unauthorized', 'Sign in to approve this authorization request.'),
    }
  }
  let mode: 'all' | 'selected' = 'all'
  let workspaceIds: string[] = []
  if (parsedSelection !== 'all') {
    const available = await listWorkspacesForUser(userId).catch(() => [])
    const availableIds = new Set(available.map((workspace) => workspace.id))
    workspaceIds = parsedSelection.filter((id) => availableIds.has(id))
    if (workspaceIds.length !== parsedSelection.length || workspaceIds.length === 0) {
      return {
        kind: 'reject',
        response: consentJsonError(
          400,
          'invalid_workspace_selection',
          'One or more selected workspaces are not available for this account. Reload the consent page and choose again.',
        ),
      }
    }
    mode = 'selected'
  }
  const createRawText =
    createRaw === undefined || createRaw === null
      ? ''
      : String(createRaw).trim().toLowerCase()
  const canCreateWorkspaces = !(createRaw === false || createRawText === 'false' || createRawText === '0')
  return {
    kind: 'save',
    plan: { userId, clientId, mode, workspaceIds, canCreateWorkspaces },
  }
}

async function authorizeGateRejection(request: Request, path: string): Promise<Response | null> {
  if (request.method !== 'POST' || path.toLowerCase() !== 'oauth2/consent') return null
  if (!request.headers.get('cookie')) return null
  try {
    const session = (await rawAuth!.api.getSession({ headers: request.headers })) as unknown as {
      user?: { id?: string | null }
      session?: { id?: string | null }
    } | null
    const userId = session?.user?.id ?? null
    const sessionId = session?.session?.id ?? null
    if (!userId || !sessionId) return null
    if (await isAuthorizeGateFresh(userId, sessionId)) return null
    const accepts = await consentBodyAccepts(request)
    if (accepts === false) return null
    return new Response(
      JSON.stringify({
        error: 'authorize_gate_required',
        message: 'Confirm your identity before authorizing this client.',
      }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    )
  } catch {
    return null
  }
}

async function auditedAuthHandler(request: Request): Promise<Response> {
  const startedAt = Date.now()
  let path = ''
  try {
    path = normalizeAuthPath(new URL(request.url).pathname.replace(/^\/api\/auth\/?/, '')) || 'index'
  } catch {
    path = 'index'
  }
  const rejection = await lockedAuthRejection(request, path)
  if (rejection) return rejection
  const gateRejection = await authorizeGateRejection(request, path)
  if (gateRejection) return gateRejection
  const consentWorkspace =
    request.method === 'POST' && path.toLowerCase() === 'oauth2/consent'
      ? await parseConsentWorkspacePlan(request)
      : ({ kind: 'skip' } as const)
  if (consentWorkspace.kind === 'reject') return consentWorkspace.response

  const shouldAudit =
    request.method !== 'GET' || path.includes('callback') || path.includes('verify')
  if (!shouldAudit) return rawAuth!.handler(request)

  let userId: string | null = null
  let userEmail: string | null = null
  try {
    const session = (await rawAuth!.api.getSession({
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
    response = await rawAuth!.handler(request)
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

  if (consentWorkspace.kind === 'save') {
    const redirectError = redirectErrorFromResponse(response, request.url)
    const allowed =
      response.ok || (response.status >= 300 && response.status < 400 && !redirectError)
    if (allowed) {
      try {
        await saveOAuthWorkspaceGrant(consentWorkspace.plan)
      } catch {
        return consentJsonError(
          500,
          'workspace_grant_failed',
          'Could not save the workspace permission for this authorization. Try again.',
        )
      }
    }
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
