import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, sql } from 'drizzle-orm'
import * as nodeCrypto from 'node:crypto'
import { db } from './db/client'
import { account, keychain, user } from './db/schema'
import { getAuthMethodPolicy } from './auth-policy'
import { trustedClientIpFromHeaders } from './client-ip'

export type EmailAuthStatus = {
  success: boolean
  error?: string
  exists: boolean
  emailPasswordSignup: boolean
  emailPasswordSignin: boolean
  passkeySignup: boolean
  passwordless: boolean
}

const STATUS_WINDOW_MS = 60_000
const STATUS_IP_MAX = 30
const STATUS_EMAIL_MAX = 10
const STATUS_TRACKED_KEYS = 10_000
const statusAttempts = new Map<string, { count: number; resetAt: number }>()

function statusThrottled(key: string, max: number): boolean {
  const now = Date.now()
  if (statusAttempts.size > STATUS_TRACKED_KEYS) {
    for (const [other, entry] of statusAttempts) {
      if (entry.resetAt <= now) statusAttempts.delete(other)
    }
    while (statusAttempts.size > STATUS_TRACKED_KEYS) {
      const oldest = statusAttempts.keys().next().value as string
      statusAttempts.delete(oldest)
    }
  }
  const entry = statusAttempts.get(key)
  if (!entry || entry.resetAt <= now) {
    statusAttempts.set(key, { count: 1, resetAt: now + STATUS_WINDOW_MS })
    return false
  }
  entry.count += 1
  return entry.count > max
}

function emailThrottleKey(email: string): string {
  return nodeCrypto.createHash('sha256').update(email).digest('hex')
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

export const __serverFn_checkEmailAuthStatus_validator = (input: { email: string }) => ({ email: String(input.email || '') })
export const __serverFn_checkEmailAuthStatus_handler = async ({ data }: { data: ReturnType<typeof __serverFn_checkEmailAuthStatus_validator> }): Promise<EmailAuthStatus> => {
    const policy = getAuthMethodPolicy()
    const cleanEmail = data.email.trim().toLowerCase()
    const unavailable = (error: string): EmailAuthStatus => ({
      success: false,
      error,
      exists: false,
      ...policy,
    })
    if (!cleanEmail) return unavailable('Email is required')

    const headers = new Headers(getRequestHeaders())
    const ip = trustedClientIpFromHeaders(headers)
    if (
      statusThrottled(`status:ip:${ip}`, STATUS_IP_MAX) ||
      statusThrottled(`status:email:${emailThrottleKey(cleanEmail)}`, STATUS_EMAIL_MAX)
    ) {
      return unavailable('Too many attempts. Wait a minute and try again.')
    }

    try {
      const usersList = await db
        .select({ id: user.id })
        .from(user)
        .where(sql`lower(${user.email}) = ${cleanEmail}`)
        .limit(1)
      // Only existence is exposed. Account factors, sync state, linked Telegram
      // and internal user IDs stay behind authentication to prevent enumeration.
      return {
        success: true,
        exists: usersList.length > 0,
        ...policy,
      }
    } catch {
      console.error('Error checking email auth status')
      return unavailable('Could not check that email')
    }
  }
export const checkEmailAuthStatus = createServerFn({ method: 'GET' }).validator(__serverFn_checkEmailAuthStatus_validator).handler(__serverFn_checkEmailAuthStatus_handler)
