import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'

export type DiscordStatus = {
  signedIn: boolean
  configured: boolean
  connected: boolean
  discordName: string | null
  activeWorkspaceName: string | null
  connectedAt: string | null
}

function isDiscordConfigured(): boolean {
  return Boolean(
    process.env.DISCORD_APPLICATION_ID || process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID,
  )
}

export const getDiscordStatus = createServerFn({ method: 'GET' }).handler(
  async (): Promise<DiscordStatus> => {
    const configured = isDiscordConfigured()
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) {
      return {
        signedIn: false,
        configured,
        connected: false,
        discordName: null,
        activeWorkspaceName: null,
        connectedAt: null,
      }
    }

    const rows = await db
      .select({
        discordName: schema.discordConnections.discordName,
        activeWorkspaceName: schema.discordConnections.activeWorkspaceName,
        createdAt: schema.discordConnections.createdAt,
        updatedAt: schema.discordConnections.updatedAt,
      })
      .from(schema.discordConnections)
      .where(eq(schema.discordConnections.userId, userId))
      .limit(20)
      .catch(() => [])

    const stamp = (row: { createdAt: string | null; updatedAt: string | null }) =>
      Math.max(Date.parse(row.updatedAt ?? '') || 0, Date.parse(row.createdAt ?? '') || 0)
    const latest = [...rows].sort((a, b) => stamp(b) - stamp(a)).at(0) ?? null
    if (latest) {
      return {
        signedIn: true,
        configured,
        connected: true,
        discordName: latest.discordName ?? null,
        activeWorkspaceName: latest.activeWorkspaceName ?? null,
        connectedAt: latest.createdAt ?? latest.updatedAt ?? null,
      }
    }

    // Older links stored only a Discord OAuth consent reference.
    const legacy = (
      await db
        .select({
          referenceId: schema.oauthConsent.referenceId,
          createdAt: schema.oauthConsent.createdAt,
        })
        .from(schema.oauthConsent)
        .where(
          and(
            eq(schema.oauthConsent.clientId, 'discord_account'),
            eq(schema.oauthConsent.userId, userId),
          ),
        )
        .limit(1)
        .catch(() => [])
    ).at(0)

    return {
      signedIn: true,
      configured,
      connected: Boolean(legacy?.referenceId),
      discordName: null,
      activeWorkspaceName: null,
      connectedAt:
        legacy?.createdAt instanceof Date ? legacy.createdAt.toISOString() : null,
    }
  },
)
