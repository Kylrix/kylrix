import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, inArray } from 'drizzle-orm'
import { auth } from './auth'
import { syncUserImageForUser } from './avatars'
import { db, schema } from './db/client'
import { listFirstPartyClientsForUser } from './pats.server'
import type { FirstPartyCliSession } from './pats'

export type { FirstPartyCliSession }

// Server-owned identifiers for internal OAuth rows that are represented by
// dedicated first-party clients (Discord/Telegram), never third-party apps.
const FIRST_PARTY_OAUTH_CLIENT_IDS = new Set(['discord_account', 'telegram_account'])

function isFirstPartyOAuthClient(clientId: string): boolean {
  return FIRST_PARTY_OAUTH_CLIENT_IDS.has(clientId)
}

export type LinkedIdentity = {
  id: string
  provider: string
  accountId: string
  connected: boolean
  createdAt: string | null
}

export type AuthorizedApp = {
  consentId: string
  clientId: string
  name: string | null
  uri: string | null
  icon: string | null
  createdAt: string | null
}

function toIso(value: Date | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

async function loadIdentities(userId: string): Promise<LinkedIdentity[]> {
  try {
    const rows = await db
      .select({
        id: schema.account.id,
        providerId: schema.account.providerId,
        accountId: schema.account.accountId,
        createdAt: schema.account.createdAt,
      })
      .from(schema.account)
      .where(eq(schema.account.userId, userId))

    return rows
      .filter((row) => row.providerId && row.providerId.toLowerCase() !== 'appwrite')
      .map((row) => ({
        id: row.id,
        provider: row.providerId.toLowerCase(),
        accountId: row.accountId,
        connected: true,
        createdAt: toIso(row.createdAt),
      }))
  } catch (error) {
    console.error('[identities] Failed to load linked accounts', error)
    return []
  }
}

async function loadAuthorizedApps(userId: string): Promise<AuthorizedApp[]> {
  try {
    const rows = await db
      .select({
        consentId: schema.oauthConsent.id,
        clientId: schema.oauthClient.clientId,
        name: schema.oauthClient.name,
        uri: schema.oauthClient.uri,
        icon: schema.oauthClient.icon,
        createdAt: schema.oauthConsent.createdAt,
      })
      .from(schema.oauthConsent)
      .innerJoin(schema.oauthClient, eq(schema.oauthConsent.clientId, schema.oauthClient.clientId))
      .where(eq(schema.oauthConsent.userId, userId))

    return rows
      .filter((row) => !isFirstPartyOAuthClient(row.clientId))
      .map((row) => ({
        consentId: row.consentId,
        clientId: row.clientId,
        name: row.name || null,
        uri: row.uri,
        icon: row.icon,
        createdAt: toIso(row.createdAt),
      }))
  } catch (error) {
    console.error('[identities] Failed to load authorized apps', error)
    return []
  }
}

export const __serverFn_listIdentities_handler = async (): Promise<{ identities: LinkedIdentity[]; apps: AuthorizedApp[] }> => {
    const userId = await currentUserId()
    if (!userId) return { identities: [], apps: [] }

    const [identities, apps] = await Promise.all([
      loadIdentities(userId),
      loadAuthorizedApps(userId),
    ])
    return { identities, apps }
  }
export const listIdentities = createServerFn({ method: 'GET' }).handler(__serverFn_listIdentities_handler)

export const __serverFn_listFirstPartyClients_handler = async (): Promise<FirstPartyCliSession[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    try {
      return await listFirstPartyClientsForUser(userId)
    } catch (error) {
      console.error('[identities] Failed to load first-party CLI sessions', error)
      return []
    }
  }
export const listFirstPartyClients = createServerFn({ method: 'GET' }).handler(__serverFn_listFirstPartyClients_handler)

export const __serverFn_unlinkIdentity_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_unlinkIdentity_handler = async ({ data }: { data: ReturnType<typeof __serverFn_unlinkIdentity_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage connected accounts')
    if (!data.id) throw new Error('Connected account is missing')

    const existing = await db
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(and(eq(schema.account.id, data.id), eq(schema.account.userId, userId)))
      .limit(1)
    if (existing.length === 0) throw new Error('That connected account no longer exists')

    await Promise.all([
      db
        .delete(schema.account)
        .where(and(eq(schema.account.id, data.id), eq(schema.account.userId, userId))),
      db
        .delete(schema.oauthConsent)
        .where(and(eq(schema.oauthConsent.id, data.id), eq(schema.oauthConsent.userId, userId))),
    ])
    await syncUserImageForUser(userId)
    return { ok: true }
  }
export const unlinkIdentity = createServerFn({ method: 'POST' }).validator(__serverFn_unlinkIdentity_validator).handler(__serverFn_unlinkIdentity_handler)

export const __serverFn_revokeAuthorizedApp_validator = (input: { consentId: string }) => ({
    consentId: String(input.consentId),
  })
export const __serverFn_revokeAuthorizedApp_handler = async ({ data }: { data: ReturnType<typeof __serverFn_revokeAuthorizedApp_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage connected apps')
    if (!data.consentId) throw new Error('Authorized app is missing')

    const existing = await db
      .select({ clientId: schema.oauthConsent.clientId })
      .from(schema.oauthConsent)
      .where(
        and(eq(schema.oauthConsent.id, data.consentId), eq(schema.oauthConsent.userId, userId)),
      )
      .limit(1)
    if (existing.length === 0) throw new Error('That authorized app no longer exists')
    if (isFirstPartyOAuthClient(existing[0].clientId)) {
      throw new Error('First-party connections are managed from their own client card')
    }

    const revokedAt = new Date()
    await db
      .delete(schema.oauthConsent)
      .where(
        and(eq(schema.oauthConsent.id, data.consentId), eq(schema.oauthConsent.userId, userId)),
      )
    await Promise.all([
      db
        .update(schema.oauthAccessToken)
        .set({ revoked: revokedAt })
        .where(
          and(
            eq(schema.oauthAccessToken.userId, userId),
            eq(schema.oauthAccessToken.clientId, existing[0].clientId),
          ),
        ),
      db
        .update(schema.oauthRefreshToken)
        .set({ revoked: revokedAt })
        .where(
          and(
            eq(schema.oauthRefreshToken.userId, userId),
            eq(schema.oauthRefreshToken.clientId, existing[0].clientId),
          ),
        ),
    ])
    return { ok: true }
  }
export const revokeAuthorizedApp = createServerFn({ method: 'POST' }).validator(__serverFn_revokeAuthorizedApp_validator).handler(__serverFn_revokeAuthorizedApp_handler)

export const __serverFn_revokeAllAuthorizedApps_handler = async (): Promise<{ ok: true; revoked: number }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage connected apps')

    const consents = await db
      .select({ id: schema.oauthConsent.id, clientId: schema.oauthConsent.clientId })
      .from(schema.oauthConsent)
      .where(eq(schema.oauthConsent.userId, userId))
    const thirdParty = consents.filter((consent) => !isFirstPartyOAuthClient(consent.clientId))
    if (thirdParty.length === 0) return { ok: true, revoked: 0 }

    const consentIds = thirdParty.map((consent) => consent.id)
    const clientIds = [...new Set(thirdParty.map((consent) => consent.clientId))]
    const revokedAt = new Date()

    await db
      .delete(schema.oauthConsent)
      .where(
        and(
          eq(schema.oauthConsent.userId, userId),
          inArray(schema.oauthConsent.id, consentIds),
        ),
      )
    await Promise.all([
      db
        .update(schema.oauthAccessToken)
        .set({ revoked: revokedAt })
        .where(
          and(
            eq(schema.oauthAccessToken.userId, userId),
            inArray(schema.oauthAccessToken.clientId, clientIds),
          ),
        ),
      db
        .update(schema.oauthRefreshToken)
        .set({ revoked: revokedAt })
        .where(
          and(
            eq(schema.oauthRefreshToken.userId, userId),
            inArray(schema.oauthRefreshToken.clientId, clientIds),
          ),
        ),
    ])
    return { ok: true, revoked: consentIds.length }
  }
export const revokeAllAuthorizedApps = createServerFn({ method: 'POST' }).handler(__serverFn_revokeAllAuthorizedApps_handler)
