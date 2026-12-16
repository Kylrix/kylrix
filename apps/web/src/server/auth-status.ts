import { createServerFn } from '@tanstack/react-start'
import { and, eq, sql } from 'drizzle-orm'
import * as nodeCrypto from 'node:crypto'
import { db } from './db/client'
import { account, keychain, telegramConnections, user } from './db/schema'
import { getAuthMethodPolicy } from './auth-policy'

export type EmailAuthStatus = {
  success: boolean
  error?: string
  exists: boolean
  hasMasterpass: boolean
  hasPassword: boolean
  vaultSynced: boolean
  telegramAvailable: boolean
  userId?: string
  emailPasswordSignup: boolean
  emailPasswordSignin: boolean
  passkeySignup: boolean
  passwordless: boolean
}

function parseKeychainMetadata(raw: unknown): Record<string, unknown> {
  if (!raw) return {}
  if (typeof raw === 'object') return { ...(raw as Record<string, unknown>) }
  const text = String(raw)
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { params: text }
  } catch {
    return { params: text }
  }
}

function authSyncFingerprint(
  credentialHash: string,
  row: { encryptedPayload: string; nonce: string | null },
): string {
  return nodeCrypto
    .createHash('sha256')
    .update(`${credentialHash}\u0000${row.encryptedPayload}\u0000${row.nonce || ''}`)
    .digest('hex')
}

export async function getMasterpassSyncStatus(userId: string) {
  const [credentialRows, keychainRows] = await Promise.all([
    db
      .select({ password: account.password })
      .from(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, 'credential')))
      .limit(1),
    db
      .select({
        encryptedPayload: keychain.encryptedPayload,
        nonce: keychain.nonce,
        metadata: keychain.metadata,
      })
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password'))),
  ])
  const credentialHash = credentialRows[0]?.password || null
  const synced = credentialHash
    ? keychainRows.some((row) => {
        if (!row.encryptedPayload) return false
        const marker = parseKeychainMetadata(row.metadata).authSync as
          | { fingerprint?: unknown }
          | undefined
        return (
          Boolean(marker) &&
          typeof marker?.fingerprint === 'string' &&
          marker.fingerprint === authSyncFingerprint(credentialHash, row)
        )
      })
    : false
  return {
    hasVault: keychainRows.length > 0,
    hasCredential: Boolean(credentialHash),
    synced,
  }
}

export const checkEmailAuthStatus = createServerFn({ method: 'GET' })
  .validator((input: { email: string }) => ({ email: String(input.email || '') }))
  .handler(async ({ data }): Promise<EmailAuthStatus> => {
    const policy = getAuthMethodPolicy()
    const cleanEmail = data.email.trim().toLowerCase()
    if (!cleanEmail) {
      return {
        success: false,
        error: 'Email is required',
        exists: false,
        hasMasterpass: false,
        hasPassword: false,
        vaultSynced: false,
        telegramAvailable: false,
        ...policy,
      }
    }

    try {
      const usersList = await db
        .select({ id: user.id })
        .from(user)
        .where(sql`lower(${user.email}) = ${cleanEmail}`)
        .limit(1)

      if (usersList.length === 0) {
        return {
          success: true,
          exists: false,
          hasMasterpass: false,
          hasPassword: false,
          vaultSynced: false,
          telegramAvailable: false,
          ...policy,
        }
      }

      const userId = usersList[0].id
      let hasMasterpass = false
      let hasPassword = false
      let vaultSynced = false
      let telegramAvailable = false

      try {
        const telegramRows = await db
          .select({ id: telegramConnections.id })
          .from(telegramConnections)
          .where(and(eq(telegramConnections.id, userId), eq(telegramConnections.isVerified, true)))
          .limit(1)
        telegramAvailable = telegramRows.length > 0
      } catch (error) {
        console.warn('Error checking telegram connection:', error)
      }

      try {
        const status = await getMasterpassSyncStatus(userId)
        hasMasterpass = status.hasVault
        hasPassword = status.hasCredential
        vaultSynced = status.synced
      } catch (error) {
        console.warn('Error checking masterpass sync status:', error)
      }

      return {
        success: true,
        exists: true,
        hasMasterpass,
        hasPassword,
        vaultSynced,
        telegramAvailable,
        userId,
        ...policy,
      }
    } catch (error) {
      console.error('Error checking email auth status:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Could not check that email',
        exists: false,
        hasMasterpass: false,
        hasPassword: false,
        vaultSynced: false,
        telegramAvailable: false,
        ...policy,
      }
    }
  })
