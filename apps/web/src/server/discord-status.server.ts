import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'
import { unlinkDiscordUserAccount } from './discord'

export type DiscordConnection = {
  id: string
  discordName: string | null
  activeWorkspaceId: string | null
  activeWorkspaceName: string | null
  createdAt: string | null
  updatedAt: string | null
  source: 'discord' | 'legacy'
}

export type DiscordStatus = {
  signedIn: boolean
  configured: boolean
  applicationId: string | null
  connected: boolean
  discordName: string | null
  activeWorkspaceName: string | null
  connectedAt: string | null
  connectionCount: number
  connections: DiscordConnection[]
}

function discordApplicationId(): string | null {
  const raw =
    process.env.DISCORD_APPLICATION_ID || process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID || ''
  const trimmed = raw.trim()
  return trimmed || null
}

function toIso(value: Date | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null
  }
  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isFinite(date.getTime()) ? date.toISOString() : null
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : value
}

function stamp(row: { createdAt: string | null; updatedAt: string | null }): number {
  return Math.max(Date.parse(row.updatedAt ?? '') || 0, Date.parse(row.createdAt ?? '') || 0)
}

async function loadDiscordConnections(userId: string): Promise<DiscordConnection[]> {
  const [rows, legacyRows] = await Promise.all([
    db
      .select({
        id: schema.discordConnections.id,
        discordName: schema.discordConnections.discordName,
        activeWorkspaceId: schema.discordConnections.activeWorkspaceId,
        activeWorkspaceName: schema.discordConnections.activeWorkspaceName,
        createdAt: schema.discordConnections.createdAt,
        updatedAt: schema.discordConnections.updatedAt,
      })
      .from(schema.discordConnections)
      .where(eq(schema.discordConnections.userId, userId))
      .limit(100)
      .catch(() => []),
    db
      .select({
        id: schema.oauthConsent.id,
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
      .limit(100)
      .catch(() => []),
  ])

  const connections: DiscordConnection[] = rows.map((row) => ({
    id: row.id,
    discordName: row.discordName ?? null,
    activeWorkspaceId: row.activeWorkspaceId ?? null,
    activeWorkspaceName: row.activeWorkspaceName ?? null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    source: 'discord',
  }))
  const seen = new Set(connections.map((connection) => connection.id))

  for (const row of legacyRows) {
    const referenceId = row.referenceId?.trim() || null
    const id = referenceId ?? `consent:${row.id}`
    if (seen.has(id)) continue
    seen.add(id)
    connections.push({
      id,
      discordName: null,
      activeWorkspaceId: null,
      activeWorkspaceName: null,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.createdAt),
      source: 'legacy',
    })
  }

  return connections.sort((a, b) => stamp(b) - stamp(a))
}

export const __serverFn_getDiscordStatus_handler = async (): Promise<DiscordStatus> => {
    const applicationId = discordApplicationId()
    const configured = Boolean(applicationId)
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) {
      return {
        signedIn: false,
        configured,
        applicationId,
        connected: false,
        discordName: null,
        activeWorkspaceName: null,
        connectedAt: null,
        connectionCount: 0,
        connections: [],
      }
    }

    const connections = await loadDiscordConnections(userId)
    const latest = connections.at(0) ?? null
    return {
      signedIn: true,
      configured,
      applicationId,
      connected: connections.length > 0,
      discordName: latest?.discordName ?? null,
      activeWorkspaceName: latest?.activeWorkspaceName ?? null,
      connectedAt: latest?.createdAt ?? latest?.updatedAt ?? null,
      connectionCount: connections.length,
      connections,
    }
  }
export const getDiscordStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getDiscordStatus_handler)

export const __serverFn_disconnectDiscordConnection_validator = (input: unknown) => ({
    id:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).id ?? '').trim()
        : '',
  })
export const __serverFn_disconnectDiscordConnection_handler = async ({ data }: { data: ReturnType<typeof __serverFn_disconnectDiscordConnection_validator> }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return { ok: false, error: 'Sign in first.' }
    if (!data.id) return { ok: false, error: 'Missing Discord connection.' }

    const [tableRows, legacyRows] = await Promise.all([
      db
        .select({ id: schema.discordConnections.id })
        .from(schema.discordConnections)
        .where(
          and(
            eq(schema.discordConnections.id, data.id),
            eq(schema.discordConnections.userId, userId),
          ),
        )
        .limit(1)
        .catch(() => []),
      db
        .select({ id: schema.oauthConsent.id, referenceId: schema.oauthConsent.referenceId })
        .from(schema.oauthConsent)
        .where(
          and(
            eq(schema.oauthConsent.clientId, 'discord_account'),
            eq(schema.oauthConsent.userId, userId),
          ),
        )
        .limit(100)
        .catch(() => []),
    ])

    const tableRow = tableRows.at(0) ?? null
    const legacyMatch =
      legacyRows.find((row) => {
        const referenceId = row.referenceId?.trim() || null
        return (
          row.id === data.id ||
          referenceId === data.id ||
          `consent:${row.id}` === data.id
        )
      }) ?? null
    if (!tableRow && !legacyMatch) {
      return { ok: false, error: 'Discord connection not found.' }
    }

    const discordId = tableRow?.id ?? legacyMatch?.referenceId?.trim() ?? null
    if (discordId) {
      await unlinkDiscordUserAccount(discordId)
    }
    if (legacyMatch) {
      await db
        .delete(schema.oauthConsent)
        .where(
          and(
            eq(schema.oauthConsent.id, legacyMatch.id),
            eq(schema.oauthConsent.userId, userId),
          ),
        )
        .catch(() => undefined)
    }
    return { ok: true }
  }
export const disconnectDiscordConnection = createServerFn({ method: 'POST' }).validator(__serverFn_disconnectDiscordConnection_validator).handler(__serverFn_disconnectDiscordConnection_handler)
