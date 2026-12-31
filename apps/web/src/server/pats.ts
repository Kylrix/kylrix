import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import type { PatScope } from './scopes'
import type { HarnessRequestIdentity } from '../lib/harnesses'
import {
  createTokenForUser,
  listTokensForUser,
  normalizeScopes,
  revokeTokenForUser,
} from './pats.server'

export type { PatScope }

export type PatCategory =
  | 'user_pat'
  | 'agent_provisioning_key'
  | 'agentic_pat'
  | 'workspace_pat'
  | 'punch_token'
  | 'agent_enclave_token'
  | 'collaborator_token'

export type TokenGrantPermission = 'viewer' | 'editor' | 'admin'

export type TokenGrantResource = {
  resourceType: string
  resourceId: string
}

export type TokenGrantView = {
  id: string
  tokenId: string
  resourceType: string
  resourceId: string
  resources: TokenGrantResource[]
  permission: TokenGrantPermission
  createdAt: string
  expiresAt: string | null
  revokedAt: string | null
}

export type FirstPartyClientStamp = {
  kind: 'cli'
  clientType: string
  clientName: string
  pairingId: string
}

export type TokenView = {
  id: string
  name: string
  prefix: string
  category: PatCategory
  agentId: string | null
  workspaceId: string | null
  scopes: PatScope[]
  status: 'active' | 'revoked'
  expiresAt: string | null
  lastUsedAt: string | null
  createdAt: string | null
  grant: TokenGrantView | null
  firstPartyClient: FirstPartyClientStamp | null
}

export type CreatedToken = {
  token: string
  view: TokenView
}

export type TokenGrantBinding = {
  resourceType: string
  resourceId: string
  permission: TokenGrantPermission
  resources?: TokenGrantResource[]
}

export type FirstPartyCliSession = {
  id: string
  name: string
  clientType: string
  pairingId: string | null
  createdAt: string | null
  lastUsedAt: string | null
  expiresAt: string | null
}

export type CreateTokenInput = {
  name?: unknown
  scopes?: unknown
  expiresInDays?: unknown
  expiresAt?: unknown
  keyCategory?: unknown
  agentId?: unknown
  aetEnvelope?: unknown
  workspaceId?: unknown
  firstPartyClient?: unknown
}

export type OAuthWorkspaceGrant = {
  mode: 'all' | 'selected'
  workspaceIds: string[]
  createdWorkspaceIds: string[]
  canCreateWorkspaces: boolean
}

export type BearerAuth = {
  userId: string
  scopes: PatScope[]
  tokenId: string
  category?: PatCategory | null
  agentId?: string | null
  workspaceId?: string | null
  kind?: 'pat' | 'oauth' | null
  oauthClientId?: string | null
  workspaceGrant?: OAuthWorkspaceGrant | null
  grant?: TokenGrantView | null
  harness?: HarnessRequestIdentity | null
}

export type EnclaveEnvelopeView = {
  envelope: unknown
  scopes: PatScope[]
  expiresAt: string | null
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listTokens = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TokenView[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    return listTokensForUser(userId)
  },
)

export const createToken = createServerFn({ method: 'POST' })
  .validator(
    (input: { name?: string; scopes?: unknown; expiresInDays?: number }) => ({
      name: String(input.name ?? '').trim().slice(0, 160),
      scopes: normalizeScopes(input.scopes),
      expiresInDays: Number(input.expiresInDays) || 0,
    }),
  )
  .handler(async ({ data }): Promise<CreatedToken> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a token')
    return createTokenForUser(userId, data)
  })

export const revokeToken = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to revoke tokens')
    return revokeTokenForUser(userId, data.id)
  })
