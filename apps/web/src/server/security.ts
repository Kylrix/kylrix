import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { getMasterpassSyncStatus } from './auth-status.server'

export type ActiveSession = {
  id: string
  createdAt: string
  expiresAt: string
  ipAddress: string | null
  userAgent: string | null
  isCurrent: boolean
}

export const listActiveSessions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ActiveSession[]> => {
    const headers = getRequestHeaders()
    const current = await auth.api.getSession({ headers })
    if (!current) return []

    const sessions = await auth.api.listSessions({ headers })
    return sessions
      .map((session) => ({
        id: session.id,
        createdAt: new Date(session.createdAt).toISOString(),
        expiresAt: new Date(session.expiresAt).toISOString(),
        ipAddress: session.ipAddress ?? null,
        userAgent: session.userAgent ?? null,
        isCurrent: session.id === current.session.id,
      }))
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.createdAt.localeCompare(a.createdAt))
  },
)

export const revokeActiveSession = createServerFn({ method: 'POST' })
  .validator((input: { sessionId: string }) => ({ sessionId: String(input.sessionId) }))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    const current = await auth.api.getSession({ headers })
    if (!current) throw new Error('Sign in to manage devices')
    const sessions = await auth.api.listSessions({ headers })
    const target = sessions.find((session) => session.id === data.sessionId)
    if (!target) throw new Error('Session not found')
    await auth.api.revokeSession({
      headers,
      body: { token: target.token },
    })
    return { ok: true }
  })

export const revokeOtherSessions = createServerFn({ method: 'POST' }).handler(async () => {
  const headers = getRequestHeaders()
  const current = await auth.api.getSession({ headers })
  if (!current) throw new Error('Sign in to manage devices')
  await auth.api.revokeOtherSessions({ headers })
  return { ok: true }
})

export type AccountPasswordSyncStatus = {
  hasVault: boolean
  hasCredential: boolean
  synced: boolean
}

export const getAccountPasswordSyncStatus = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AccountPasswordSyncStatus> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    const userId = session?.user.id ?? null
    if (!userId) return { hasVault: false, hasCredential: false, synced: false }
    try {
      return await getMasterpassSyncStatus(userId)
    } catch {
      return { hasVault: false, hasCredential: false, synced: false }
    }
  },
)

export const changeAccountPassword = createServerFn({ method: 'POST' })
  .validator((input: { currentPassword: string; newPassword: string }) => ({
    currentPassword: String(input.currentPassword),
    newPassword: String(input.newPassword),
  }))
  .handler(async ({ data }) => {
    if (data.newPassword.length < 8) throw new Error('New password must be at least 8 characters')
    await auth.api.changePassword({
      headers: getRequestHeaders(),
      body: {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
        revokeOtherSessions: true,
      },
    })
    return { ok: true }
  })
