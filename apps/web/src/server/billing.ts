import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import { auth } from './auth'
import { apiBillingStatus } from './api-v1'
import type { BillingStatus } from './api-v1'
import { db, schema } from './db/client'

export const getBillingStatus = createServerFn({ method: 'GET' }).handler(
  async (): Promise<BillingStatus | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    return apiBillingStatus(session.user.id)
  },
)

export type GiftRecipientLookup =
  | { ok: true; userId: string; name: string; username: string | null }
  | { ok: false; error: string }

export const resolveGiftRecipient = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    query:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).query ?? '')
        : '',
  }))
  .handler(async ({ data }): Promise<GiftRecipientLookup> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return { ok: false, error: 'Sign in to gift a plan.' }

    const raw = data.query.trim()
    if (!raw) return { ok: false, error: 'Enter a recipient username or user ID.' }
    const handle = raw.replace(/^@/, '').toLowerCase()

    const profileRow = (
      await db
        .select({
          userId: schema.profiles.userId,
          username: schema.profiles.username,
          displayName: schema.profiles.displayName,
        })
        .from(schema.profiles)
        .where(eq(schema.profiles.username, handle))
        .limit(1)
    ).at(0)
    if (profileRow) {
      return {
        ok: true,
        userId: profileRow.userId,
        name: profileRow.displayName || `@${profileRow.username}`,
        username: profileRow.username,
      }
    }

    const accountById = (
      await db
        .select({ id: schema.user.id, name: schema.user.name, username: schema.user.username })
        .from(schema.user)
        .where(eq(schema.user.id, raw))
        .limit(1)
    ).at(0)
    const account =
      accountById ??
      (
        await db
          .select({ id: schema.user.id, name: schema.user.name, username: schema.user.username })
          .from(schema.user)
          .where(eq(schema.user.username, handle))
          .limit(1)
      ).at(0)

    if (!account) {
      return { ok: false, error: 'No matching account found for that username or user ID.' }
    }
    return {
      ok: true,
      userId: account.id,
      name: account.name || (account.username ? `@${account.username}` : account.id),
      username: account.username ?? null,
    }
  })
