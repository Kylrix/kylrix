import { verifyOAuthAccessToken } from './oauth-verify'
import { PAT_SCOPES, verifyBearer } from './pats'
import type { BearerAuth, PatScope } from './pats'

export async function authenticateBearerRequest(request: Request): Promise<BearerAuth | null> {
  const header = request.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const key = bearer || request.headers.get('x-api-key') || ''
  if (!key) return null
  const pat = await verifyBearer(key)
  if (pat) return pat
  const oauth = await verifyOAuthAccessToken(key).catch(() => null)
  if (!oauth) return null
  const scopes = oauth.scopes.filter((scope): scope is PatScope =>
    (PAT_SCOPES as readonly string[]).includes(scope),
  )
  return {
    userId: oauth.userId,
    scopes,
    tokenId: `oauth:${oauth.clientId}`,
    kind: 'oauth',
  }
}
