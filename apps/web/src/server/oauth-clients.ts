import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'

export type OAuthClientKind = 'web' | 'spa' | 'native'

export type OAuthClientSummary = {
  clientId: string
  name: string
  uri: string | null
  redirectUris: string[]
  scopes: string[]
  applicationType: 'web' | 'native'
  tokenEndpointAuthMethod: string
  kind: OAuthClientKind
  isPublic: boolean
  grantTypes: string[]
  createdAt: string | null
}

export type CreatedOAuthClient = OAuthClientSummary & {
  clientSecret: string | null
}

type RawOAuthClient = {
  client_id: string
  client_secret?: string
  scope?: string
  client_name?: string
  client_uri?: string
  redirect_uris?: string[]
  token_endpoint_auth_method?: string
  application_type?: string | null
  grant_types?: string[]
  client_id_issued_at?: number
}

type OAuthClientMutationInput = {
  name: string
  kind: OAuthClientKind
  homepageUrl?: string
  redirectUris: string[]
  scopes: string[]
}

function oauthErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string' && error.trim()) return error
  if (error && typeof error === 'object') {
    const record = error as { body?: unknown; data?: unknown; message?: unknown }
    for (const candidate of [record.body, record.data]) {
      if (!candidate || typeof candidate !== 'object') continue
      const detail = candidate as Record<string, unknown>
      for (const key of ['error_description', 'message', 'error', 'code']) {
        const value = detail[key]
        if (typeof value === 'string' && value.trim()) return value
      }
    }
    if (typeof record.message === 'string' && record.message.trim()) return record.message
  }
  return fallback
}

function toSummary(raw: RawOAuthClient): OAuthClientSummary {
  const applicationType = raw.application_type === 'native' ? 'native' : 'web'
  const tokenEndpointAuthMethod = raw.token_endpoint_auth_method || 'client_secret_basic'
  const isPublic = tokenEndpointAuthMethod === 'none'
  const kind: OAuthClientKind =
    applicationType === 'native' ? 'native' : isPublic ? 'spa' : 'web'
  const scopes = Array.from(
    new Set(
      (raw.scope ?? '')
        .split(/\s+/)
        .map((scope) => scope.trim())
        .filter(Boolean),
    ),
  )
  return {
    clientId: raw.client_id,
    name: raw.client_name?.trim() || 'Unnamed app',
    uri: raw.client_uri?.trim() || null,
    redirectUris: Array.isArray(raw.redirect_uris) ? raw.redirect_uris : [],
    scopes,
    applicationType,
    tokenEndpointAuthMethod,
    kind,
    isPublic,
    grantTypes: Array.isArray(raw.grant_types) ? raw.grant_types : [],
    createdAt:
      typeof raw.client_id_issued_at === 'number'
        ? new Date(raw.client_id_issued_at * 1000).toISOString()
        : null,
  }
}

function normalizeMutationInput(input: OAuthClientMutationInput): OAuthClientMutationInput {
  const kind: OAuthClientKind =
    input.kind === 'native' ? 'native' : input.kind === 'spa' ? 'spa' : 'web'
  const name = String(input.name ?? '').trim().slice(0, 120)
  const homepageUrl = String(input.homepageUrl ?? '').trim().slice(0, 500)
  const redirectUris = Array.from(
    new Set(
      (Array.isArray(input.redirectUris) ? input.redirectUris : [])
        .map((uri) => String(uri).trim())
        .filter(Boolean),
    ),
  )
  const scopes = Array.from(
    new Set(
      (Array.isArray(input.scopes) ? input.scopes : [])
        .map((scope) => String(scope).trim())
        .filter(Boolean),
    ),
  )
  return { name, kind, homepageUrl, redirectUris, scopes }
}

async function requireUserId(): Promise<void> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  if (!session?.user?.id) throw new Error('Sign in to manage OAuth clients')
}

export const listOAuthClients = createServerFn({ method: 'GET' }).handler(
  async (): Promise<OAuthClientSummary[]> => {
    const headers = getRequestHeaders()
    const session = await auth.api.getSession({ headers })
    if (!session?.user?.id) return []
    try {
      const clients = await auth.api.getOAuthClients({ headers })
      return (clients ?? []).map((client) => toSummary(client as unknown as RawOAuthClient))
    } catch (error) {
      throw new Error(oauthErrorMessage(error, 'Could not load OAuth clients'))
    }
  },
)

export const createOAuthClient = createServerFn({ method: 'POST' })
  .validator((input: OAuthClientMutationInput) => normalizeMutationInput(input))
  .handler(async ({ data }): Promise<CreatedOAuthClient> => {
    const headers = getRequestHeaders()
    await requireUserId()
    if (!data.name) throw new Error('App name is required')
    if (data.redirectUris.length === 0) throw new Error('Add at least one redirect URI')
    if (data.scopes.length === 0) throw new Error('Select at least one scope')

    const applicationType = data.kind === 'native' ? 'native' : 'web'
    const tokenEndpointAuthMethod = data.kind === 'web' ? 'client_secret_basic' : 'none'
    try {
      const raw = (await auth.api.createOAuthClient({
        headers,
        body: {
          client_name: data.name,
          ...(data.homepageUrl ? { client_uri: data.homepageUrl } : {}),
          redirect_uris: data.redirectUris,
          scope: data.scopes.join(' '),
          application_type: applicationType,
          token_endpoint_auth_method: tokenEndpointAuthMethod,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
        },
      })) as unknown as RawOAuthClient
      return {
        ...toSummary(raw),
        clientSecret: typeof raw.client_secret === 'string' ? raw.client_secret : null,
      }
    } catch (error) {
      throw new Error(oauthErrorMessage(error, 'Could not create the OAuth client'))
    }
  })

export const updateOAuthClient = createServerFn({ method: 'POST' })
  .validator((input: OAuthClientMutationInput & { clientId: string }) => {
    const normalized = normalizeMutationInput(input)
    const clientId = String(input.clientId ?? '').trim()
    if (!clientId) throw new Error('OAuth client is missing')
    return { ...normalized, clientId }
  })
  .handler(async ({ data }): Promise<OAuthClientSummary> => {
    const headers = getRequestHeaders()
    await requireUserId()
    if (!data.name) throw new Error('App name is required')
    if (data.redirectUris.length === 0) throw new Error('Add at least one redirect URI')
    if (data.scopes.length === 0) throw new Error('Select at least one scope')
    try {
      const raw = (await auth.api.updateOAuthClient({
        headers,
        body: {
          client_id: data.clientId,
          update: {
            client_name: data.name,
            client_uri: data.homepageUrl ?? '',
            redirect_uris: data.redirectUris,
            scope: data.scopes.join(' '),
          },
        },
      })) as unknown as RawOAuthClient
      return toSummary(raw)
    } catch (error) {
      throw new Error(oauthErrorMessage(error, 'Could not update the OAuth client'))
    }
  })

export const rotateOAuthClientSecret = createServerFn({ method: 'POST' })
  .validator((input: { clientId: string }) => {
    const clientId = String(input.clientId ?? '').trim()
    if (!clientId) throw new Error('OAuth client is missing')
    return { clientId }
  })
  .handler(async ({ data }): Promise<CreatedOAuthClient> => {
    const headers = getRequestHeaders()
    await requireUserId()
    try {
      const raw = (await auth.api.rotateClientSecret({
        headers,
        body: { client_id: data.clientId },
      })) as unknown as RawOAuthClient
      return {
        ...toSummary(raw),
        clientSecret: typeof raw.client_secret === 'string' ? raw.client_secret : null,
      }
    } catch (error) {
      throw new Error(oauthErrorMessage(error, 'Could not rotate the client secret'))
    }
  })

export const deleteOAuthClient = createServerFn({ method: 'POST' })
  .validator((input: { clientId: string }) => {
    const clientId = String(input.clientId ?? '').trim()
    if (!clientId) throw new Error('OAuth client is missing')
    return { clientId }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const headers = getRequestHeaders()
    await requireUserId()
    try {
      await auth.api.deleteOAuthClient({
        headers,
        body: { client_id: data.clientId },
      })
      return { ok: true }
    } catch (error) {
      throw new Error(oauthErrorMessage(error, 'Could not delete the OAuth client'))
    }
  })
