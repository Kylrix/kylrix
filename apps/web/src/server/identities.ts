import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'

export type LinkedIdentity = {
  id: string
  provider: string
  accountId: string
  createdAt: string
}

export type AuthorizedApp = {
  consentId: string
  clientId: string
  name: string
  uri: string | null
  icon: string | null
  createdAt: string | null
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listIdentities = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ identities: LinkedIdentity[]; apps: AuthorizedApp[] }> => {
    const userId = await currentUserId()
    if (!userId) return { identities: [], apps: [] }

    const accounts = await db
      .select({
        id: schema.account.id,
        providerId: schema.account.providerId,
        accountId: schema.account.accountId,
        createdAt: schema.account.createdAt,
      })
      .from(schema.account)
      .where(eq(schema.account.userId, userId))

    const consents = await db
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

    return {
      identities: accounts.map((row) => ({
        id: row.id,
        provider: row.providerId,
        accountId: row.accountId,
        createdAt: row.createdAt.toISOString(),
      })),
      apps: consents.map((row) => ({
        consentId: row.consentId,
        clientId: row.clientId,
        name: row.name ?? row.clientId,
        uri: row.uri,
        icon: row.icon,
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      })),
    }
  },
)

export const unlinkIdentity = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage connected accounts')
    await db
      .delete(schema.account)
      .where(and(eq(schema.account.id, data.id), eq(schema.account.userId, userId)))
    return { ok: true }
  })

export const revokeAuthorizedApp = createServerFn({ method: 'POST' })
  .validator((input: { consentId: string }) => ({ consentId: String(input.consentId) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to manage connected apps')
    await db
      .delete(schema.oauthConsent)
      .where(and(eq(schema.oauthConsent.id, data.consentId), eq(schema.oauthConsent.userId, userId)))
    return { ok: true }
  })
