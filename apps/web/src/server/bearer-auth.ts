import { verifyOAuthAccessToken } from './oauth-verify'
import { PAT_SCOPES, verifyBearer } from './pats.server'
import type { BearerAuth, PatScope } from './pats'
import { GEMINI_COMPATIBILITY_SCOPES, MCP_COMPATIBILITY_PAT_SCOPES } from './scopes'
import { recordTokenRequestSignal } from './security-manager.server'
import { isUserLocked } from './account-lock-store'
import { enforceApiRateLimit } from './rate-limits'
import { scheduleBackgroundTask } from './realtime'
import { harnessIdentityFromHeaders } from '../lib/harnesses'
import { scheduleHarnessTouch } from './harnesses.server'
import { loadOAuthWorkspaceGrant } from './oauth-workspace-grants.server'

function isMcpRequest(request: Request): boolean {
  let pathname = ''
  try {
    pathname = new URL(request.url).pathname.replace(/\/+$/, '') || '/'
  } catch {
    return false
  }
  return (
    pathname === '/mcp' ||
    pathname === '/api/v1/mcp' ||
    pathname === '/api/mcp' ||
    pathname.startsWith('/api/v1/mcp/')
  )
}

export async function authenticateBearerRequest(request: Request): Promise<BearerAuth | null> {
  const header = request.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const key = bearer || request.headers.get('x-api-key') || ''
  if (!key) return null
  const pat = await verifyBearer(key)
  if (pat) {
    if (await isUserLocked(pat.userId)) return null
    scheduleBackgroundTask(recordTokenRequestSignal(pat, request).catch(() => undefined))
    await enforceApiRateLimit(pat)
    const harness = harnessIdentityFromHeaders(pat.userId, request.headers)
    if (harness) {
      pat.harness = harness
      scheduleHarnessTouch(pat.userId, harness)
    }
    return pat
  }
  const oauth = await verifyOAuthAccessToken(key).catch(() => null)
  if (!oauth) return null
  if (await isUserLocked(oauth.userId)) return null
  const tokenScopes = new Set(oauth.scopes)
  const scopes = new Set<PatScope>()
  for (const scope of PAT_SCOPES) {
    if (tokenScopes.has(scope)) scopes.add(scope)
  }
  if (
    isMcpRequest(request) &&
    GEMINI_COMPATIBILITY_SCOPES.some((scope) => tokenScopes.has(scope))
  ) {
    for (const scope of MCP_COMPATIBILITY_PAT_SCOPES) scopes.add(scope)
  }
  const workspaceGrant = await loadOAuthWorkspaceGrant(oauth.userId, oauth.clientId)
  const auth: BearerAuth = {
    userId: oauth.userId,
    scopes: [...scopes],
    tokenId: `oauth:${oauth.clientId}`,
    kind: 'oauth',
    oauthClientId: oauth.clientId,
    workspaceGrant,
  }
  const harness = harnessIdentityFromHeaders(auth.userId, request.headers)
  if (harness) {
    auth.harness = harness
    scheduleHarnessTouch(auth.userId, harness)
  }
  await enforceApiRateLimit(auth)
  return auth
}
