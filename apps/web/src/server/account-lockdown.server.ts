import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq, isNull, ne } from 'drizzle-orm'
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { rawAuth } from './auth'
import { db } from './db/client'
import {
  apiKeys,
  keychain,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
  passkey,
  session as authSession,
  telegramConnections,
  tokenGrants,
  twoFactor,
  user,
  verification,
} from './db/schema'
import {
  clearAccountLockdown,
  getAccountLockdown,
  getUnlockAttemptState,
  isUserLocked,
  lockAccount,
  registerUnlockFailure,
  resetUnlockFailures,
} from './account-lock-store'
import { recordAuditEvent, auditRequestMetaFromHeaders } from './audit'
import { appUrl, sendLoopsEmail } from './email'
import { dispatchTelegramNotification } from './telegram.server'
import { deriveMekFromMasterPassword } from '../lib/vault-crypto'
import { parsePasskeyMeta } from '../lib/passkey-webauthn-options'
import {
  getLockedAccountPasskeyOptions,
  verifyLockedAccountPasskey,
} from './passkey-lockdown'

export type LockdownFactor = 'two_factor' | 'passkey' | 'masterpass' | 'email_code'

export type AccountLockdownStatus = {
  authenticated: boolean
  locked: boolean
  lockedAt: string | null
  factors: {
    twoFactor: boolean
    passkey: boolean
    masterpass: boolean
    emailCode: boolean
  }
  preferredMethod: LockdownFactor | null
  email: string | null
  telegramAvailable: boolean
  attemptsRemaining: number
  retryAfterSeconds: number
  lockedUntil: string | null
}

type RawSession = {
  session: { id: string }
  user: { id: string; email?: string | null; name?: string | null }
}

async function requireSession(headers: Headers): Promise<RawSession> {
  const session = await rawAuth!.api.getSession({ headers })
  if (!session) throw new Error('Sign in to manage lockdown.')
  return session
}

async function readFactors(userId: string) {
  const [userRows, twoFactorRows, keychainRows, passkeyRows, telegramRows] = await Promise.all([
    db
      .select({ email: user.email, twoFactorEnabled: user.twoFactorEnabled })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    db
      .select({ id: twoFactor.id, verified: twoFactor.verified })
      .from(twoFactor)
      .where(eq(twoFactor.userId, userId))
      .limit(1),
    db
      .select({ account: keychain.account, metadata: keychain.metadata, nonce: keychain.nonce })
      .from(keychain)
      .where(eq(keychain.userId, userId)),
    db
      .select({ credentialID: passkey.credentialID })
      .from(passkey)
      .where(eq(passkey.userId, userId)),
    db
      .select({ id: telegramConnections.id })
      .from(telegramConnections)
      .where(and(eq(telegramConnections.id, userId), eq(telegramConnections.isVerified, true)))
      .limit(1),
  ])

  const accountRow = userRows.at(0)
  const hasTwoFactor =
    Boolean(accountRow?.twoFactorEnabled) && twoFactorRows.some((row) => row.verified !== false)

  let hasPasskey = passkeyRows.length > 0
  let hasMasterpass = false
  for (const row of keychainRows) {
    const meta = parsePasskeyMeta(row)
    if (meta.authPasskey && meta.credentialId) hasPasskey = true
  }
  const passwordRows = await db
    .select({ id: keychain.id })
    .from(keychain)
    .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
    .limit(1)
  hasMasterpass = passwordRows.length > 0

  return {
    email: accountRow?.email ?? null,
    hasTwoFactor,
    hasPasskey,
    hasMasterpass,
    telegramAvailable: telegramRows.length > 0,
  }
}

function maskEmail(email: string | null): string | null {
  if (!email) return null
  const [local, domain] = email.split('@')
  if (!local || !domain) return null
  const visible = local.slice(0, Math.min(2, local.length))
  return `${visible}${'*'.repeat(Math.max(1, local.length - visible.length))}@${domain}`
}

function preferredFactor(factors: AccountLockdownStatus['factors']): LockdownFactor | null {
  if (factors.twoFactor) return 'two_factor'
  if (factors.passkey) return 'passkey'
  if (factors.masterpass) return 'masterpass'
  if (factors.emailCode) return 'email_code'
  return null
}

export const __serverFn_getAccountLockdownStatus_handler = async (): Promise<AccountLockdownStatus> => {
    const headers = getRequestHeaders()
    const session = await rawAuth!.api.getSession({ headers }).catch(() => null)
    if (!session) {
      return {
        authenticated: false,
        locked: false,
        lockedAt: null,
        factors: { twoFactor: false, passkey: false, masterpass: false, emailCode: false },
        preferredMethod: null,
        email: null,
        telegramAvailable: false,
        attemptsRemaining: 0,
        retryAfterSeconds: 0,
        lockedUntil: null,
      }
    }
    const userId = session.user.id
    const [lock, factorInfo, attempt] = await Promise.all([
      getAccountLockdown(userId),
      readFactors(userId),
      getUnlockAttemptState(userId),
    ])
    const factors = {
      twoFactor: factorInfo.hasTwoFactor,
      passkey: factorInfo.hasPasskey,
      masterpass: factorInfo.hasMasterpass,
      emailCode: Boolean(factorInfo.email),
    }
    return {
      authenticated: true,
      locked: Boolean(lock),
      lockedAt: lock?.lockedAt ?? null,
      factors,
      preferredMethod: lock ? preferredFactor(factors) : null,
      email: maskEmail(factorInfo.email),
      telegramAvailable: factorInfo.telegramAvailable,
      attemptsRemaining: attempt.attemptsRemaining,
      retryAfterSeconds: attempt.retryAfterSeconds,
      lockedUntil: attempt.lockedUntil,
    }
  }
export const getAccountLockdownStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getAccountLockdownStatus_handler)

/**
 * Revoke every credential the account holds except the recovery session.
 * Run on lock and again on unlock: anything minted through a path that missed
 * the lockdown gate (pairing exchange, OAuth refresh, legacy token table) is
 * destroyed before the account becomes usable again.
 */
async function revokeAccountCredentials(userId: string, keepSessionId: string): Promise<void> {
  try {
    await db
      .delete(authSession)
      .where(and(eq(authSession.userId, userId), ne(authSession.id, keepSessionId)))
  } catch {
    /* continue revoking other credentials */
  }
  try {
    await db
      .update(apiKeys)
      .set({ enabled: false, updatedAt: new Date() })
      .where(eq(apiKeys.referenceId, userId))
  } catch {
    /* token tables may not exist yet */
  }
  try {
    await db
      .update(tokenGrants)
      .set({ revokedAt: new Date().toISOString() })
      .where(and(eq(tokenGrants.ownerId, userId), isNull(tokenGrants.revokedAt)))
  } catch {
    /* token grants table may not exist yet */
  }
  try {
    await db.$client.execute({
      sql: 'UPDATE apikey SET enabled = 0 WHERE user_id = ?',
      args: [userId],
    })
  } catch {
    /* legacy table is optional */
  }
  try {
    const now = new Date()
    await db
      .update(oauthAccessToken)
      .set({ revoked: now })
      .where(eq(oauthAccessToken.userId, userId))
    await db
      .update(oauthRefreshToken)
      .set({ revoked: now })
      .where(eq(oauthRefreshToken.userId, userId))
    await db.delete(oauthConsent).where(eq(oauthConsent.userId, userId))
  } catch {
    /* OAuth tables may not exist yet */
  }
  try {
    const { invalidatePairingsForUser } = await import('./pairing.server')
    await invalidatePairingsForUser(userId)
  } catch {
    /* pairing state is best-effort during revocation */
  }
}

export const __serverFn_activateAccountLockdown_handler = async () => {
  const headers = getRequestHeaders()
  const session = await requireSession(headers)
  const userId = session.user.id
  const currentSessionId = session.session.id
  const existing = await getAccountLockdown(userId)
  if (existing) return { ok: true as const, lockedAt: existing.lockedAt }

  // Keep the current browser session for recovery, revoke everything else.
  await revokeAccountCredentials(userId, currentSessionId)

  await lockAccount(userId, currentSessionId)
  const lockedAt = new Date().toISOString()
  const requestMeta = auditRequestMetaFromHeaders(headers, 'POST', null)
  await recordAuditEvent({
    accountUserId: userId,
    actorUserId: userId,
    actorEmail: session.user.email ?? null,
    actorType: 'user',
    actorId: null,
    onBehalfOfUserId: userId,
    workspaceId: null,
    action: 'security.lockdown.enabled',
    resourceType: 'account',
    resourceId: userId,
    status: 'success',
    source: 'web',
    method: 'POST',
    path: requestMeta.path,
    ip: requestMeta.ip,
    userAgent: requestMeta.userAgent,
    metadata: { keptSessionId: currentSessionId },
  }).catch(() => undefined)

  return { ok: true as const, lockedAt }
}
export const activateAccountLockdown = createServerFn({ method: 'POST' }).handler(__serverFn_activateAccountLockdown_handler)

async function completeUnlock(session: RawSession, method: LockdownFactor) {
  const userId = session.user.id
  // Only the session that completed recovery survives.
  await revokeAccountCredentials(userId, session.session.id)
  await clearAccountLockdown(userId)
  await resetUnlockFailures(userId)
  await recordAuditEvent({
    accountUserId: userId,
    actorUserId: userId,
    actorEmail: session.user.email ?? null,
    actorType: 'user',
    actorId: null,
    onBehalfOfUserId: userId,
    workspaceId: null,
    action: 'security.lockdown.unlocked',
    resourceType: 'account',
    resourceId: userId,
    status: 'success',
    source: 'web',
    metadata: { method },
  }).catch(() => undefined)
  return { ok: true as const }
}

function attemptBlocked(attempt: { retryAfterSeconds: number }): string | null {
  if (attempt.retryAfterSeconds > 0) {
    return `Too many attempts. Try again in ${attempt.retryAfterSeconds} seconds.`
  }
  return null
}

export const __serverFn_verifyLockdownTwoFactor_validator = (input: { code?: string; mode?: string }) => ({
    code: String(input.code ?? '').trim(),
    mode: input.mode === 'backup' ? ('backup' as const) : ('totp' as const),
  })
export const __serverFn_verifyLockdownTwoFactor_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyLockdownTwoFactor_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    if (!(await isUserLocked(userId))) return { ok: true as const }
    const attempt = await getUnlockAttemptState(userId)
    const blocked = attemptBlocked(attempt)
    if (blocked) return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    if (!data.code) return { ok: false as const, error: 'Enter your verification code.' }

    try {
      if (data.mode === 'backup') {
        await rawAuth!.api.verifyBackupCode({
          headers,
          body: { code: data.code, disableSession: true },
        })
      } else {
        await rawAuth!.api.verifyTOTP({
          headers,
          body: { code: data.code },
        })
      }
    } catch {
      const failed = await registerUnlockFailure(userId)
      return {
        ok: false as const,
        error:
          failed.retryAfterSeconds > 0
            ? `Too many attempts. Try again in ${failed.retryAfterSeconds} seconds.`
            : 'That code was not valid. Try again.',
        attemptsRemaining: failed.attemptsRemaining,
        retryAfterSeconds: failed.retryAfterSeconds,
      }
    }
    return completeUnlock(session, 'two_factor')
  }
export const verifyLockdownTwoFactor = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownTwoFactor_validator).handler(__serverFn_verifyLockdownTwoFactor_handler)

export const __serverFn_getLockdownPasskeyOptions_handler = async () => {
  const headers = getRequestHeaders()
  const session = await requireSession(headers)
  const userId = session.user.id
  if (!(await isUserLocked(userId))) return { success: false as const, error: 'Account is not locked.' }
  const attempt = await getUnlockAttemptState(userId)
  const blocked = attemptBlocked(attempt)
  if (blocked) return { success: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
  return getLockedAccountPasskeyOptions(userId)
}
export const getLockdownPasskeyOptions = createServerFn({ method: 'POST' }).handler(__serverFn_getLockdownPasskeyOptions_handler)

export const __serverFn_verifyLockdownPasskey_validator = (input: { authResp: Record<string, unknown> | null; challengeToken?: string }) => ({
    authResp:
      input.authResp && typeof input.authResp === 'object' && !Array.isArray(input.authResp)
        ? input.authResp
        : null,
    challengeToken: String(input.challengeToken ?? '').trim(),
  })
export const __serverFn_verifyLockdownPasskey_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyLockdownPasskey_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    if (!(await isUserLocked(userId))) return { ok: true as const }
    const attempt = await getUnlockAttemptState(userId)
    const blocked = attemptBlocked(attempt)
    if (blocked) return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    const result = await verifyLockedAccountPasskey(userId, data.authResp, data.challengeToken)
    if (!result.success) {
      const failed = await registerUnlockFailure(userId)
      return {
        ok: false as const,
        error: failed.retryAfterSeconds > 0 ? `Too many attempts. Try again in ${failed.retryAfterSeconds} seconds.` : result.error,
        attemptsRemaining: failed.attemptsRemaining,
        retryAfterSeconds: failed.retryAfterSeconds,
      }
    }
    return completeUnlock(session, 'passkey')
  }
export const verifyLockdownPasskey = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownPasskey_validator).handler(__serverFn_verifyLockdownPasskey_handler)

function parseKeychainMeta(raw: unknown): Record<string, unknown> {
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

function keychainParams(meta: Record<string, unknown>): unknown {
  const raw = meta.params !== undefined ? meta.params : meta
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed
    } catch {
      /* fall through */
    }
    return raw
  }
  return raw
}

function paramsIndicateArgon(params: unknown): boolean {
  if (!params) return false
  if (typeof params === 'string') return /argon/i.test(params)
  if (typeof params === 'object') {
    const bag = params as Record<string, unknown>
    const algo = typeof bag.algo === 'string' ? bag.algo : typeof bag.algorithm === 'string' ? bag.algorithm : ''
    if (/argon/i.test(algo)) return true
    if (typeof bag.memory === 'number' || typeof bag.memoryCost === 'number') return true
  }
  return false
}

function paramsIndicatePbkdf2(params: unknown): boolean {
  if (!params) return false
  if (typeof params === 'string') return /pbkdf2/i.test(params)
  if (typeof params === 'object') {
    const bag = params as Record<string, unknown>
    const algo = typeof bag.algo === 'string' ? bag.algo : typeof bag.algorithm === 'string' ? bag.algorithm : ''
    return /pbkdf2/i.test(algo)
  }
  return false
}

function saltByteLength(salt: string): number {
  const trimmed = salt.trim()
  if (/^[0-9a-fA-F]{32,64}$/.test(trimmed)) return Math.floor(trimmed.length / 2)
  try {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/')
    return atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4)).length
  } catch {
    return trimmed.length
  }
}

function keychainIsArgon(meta: Record<string, unknown>, salt: string): boolean {
  if (meta.isArgon === true) return true
  const params = keychainParams(meta)
  if (meta.isArgon === false && !paramsIndicateArgon(params)) return false
  if (paramsIndicateArgon(params)) return true
  if (paramsIndicatePbkdf2(params)) return false
  return saltByteLength(salt) === 32
}

export const __serverFn_verifyLockdownMasterpass_validator = (input: { password?: string }) => ({ password: String(input.password ?? '') })
export const __serverFn_verifyLockdownMasterpass_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyLockdownMasterpass_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    if (!(await isUserLocked(userId))) return { ok: true as const }
    const attempt = await getUnlockAttemptState(userId)
    const blocked = attemptBlocked(attempt)
    if (blocked) return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    if (!data.password) return { ok: false as const, error: 'Enter your master password.' }

    const rows = await db
      .select()
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
      .limit(10)
    let matched = false
    for (const row of rows) {
      if (!row.encryptedPayload) continue
      const meta = parseKeychainMeta(row.metadata)
      const salt = row.nonce || (typeof meta.salt === 'string' ? meta.salt : '')
      if (!salt) continue
      const derived = await deriveMekFromMasterPassword({
        password: data.password,
        salt,
        wrappedKey: row.encryptedPayload,
        params: keychainParams(meta),
        isArgon: keychainIsArgon(meta, salt),
      }).catch(() => null)
      if (derived) {
        matched = true
        break
      }
    }
    if (!matched) {
      const failed = await registerUnlockFailure(userId)
      return {
        ok: false as const,
        error:
          failed.retryAfterSeconds > 0
            ? `Too many attempts. Try again in ${failed.retryAfterSeconds} seconds.`
            : 'That master password was not correct.',
        attemptsRemaining: failed.attemptsRemaining,
        retryAfterSeconds: failed.retryAfterSeconds,
      }
    }
    return completeUnlock(session, 'masterpass')
  }
export const verifyLockdownMasterpass = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownMasterpass_validator).handler(__serverFn_verifyLockdownMasterpass_handler)

const EMAIL_CODE_IDENTIFIER = 'lockdown:code:'
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000
const EMAIL_CODE_RESEND_MS = 30 * 1000
const EMAIL_CODE_MAX_ATTEMPTS = 5

function codeSecret(): string {
  return process.env.BETTER_AUTH_SECRET || 'kylrix-lockdown-code-fallback'
}

function hashUnlockCode(userId: string, code: string): string {
  return createHmac('sha256', codeSecret()).update(`${userId}:${code}`).digest('hex')
}

type StoredUnlockCode = {
  hash: string
  sentAt: number
  expiresAt: number
  channel: 'telegram' | 'email'
  attempts: number
}

async function readStoredUnlockCode(userId: string): Promise<StoredUnlockCode | null> {
  try {
    const row = (
      await db
        .select()
        .from(verification)
        .where(eq(verification.identifier, `${EMAIL_CODE_IDENTIFIER}${userId}`))
        .limit(1)
    ).at(0)
    if (!row) return null
    const parsed: unknown = JSON.parse(row.value)
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as { hash?: unknown }).hash !== 'string'
    ) {
      return null
    }
    return parsed as StoredUnlockCode
  } catch {
    return null
  }
}

async function writeStoredUnlockCode(userId: string, value: StoredUnlockCode) {
  const identifier = `${EMAIL_CODE_IDENTIFIER}${userId}`
  const expiresAt = new Date(value.expiresAt)
  const now = new Date()
  await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
  await db.insert(verification).values({
    id: `ldc_${userId}`,
    identifier,
    value: JSON.stringify(value),
    expiresAt,
    createdAt: now,
    updatedAt: now,
  })
}

export const __serverFn_requestLockdownEmailCode_validator = (input: { channel?: string } | undefined) => ({
    channel:
      input?.channel === 'telegram' || input?.channel === 'email'
        ? input.channel
        : ('auto' as const),
  })
export const __serverFn_requestLockdownEmailCode_handler = async ({ data }: { data: ReturnType<typeof __serverFn_requestLockdownEmailCode_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const email = session.user.email
    if (!(await isUserLocked(userId))) return { ok: false as const, error: 'Account is not locked.' }
    if (!email) return { ok: false as const, error: 'No email address is available on this account.' }
    const attempt = await getUnlockAttemptState(userId)
    const blocked = attemptBlocked(attempt)
    if (blocked) return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }

    const existing = await readStoredUnlockCode(userId)
    const now = Date.now()
    if (existing && now - existing.sentAt < EMAIL_CODE_RESEND_MS) {
      const retryAfterSeconds = Math.ceil((EMAIL_CODE_RESEND_MS - (now - existing.sentAt)) / 1000)
      return {
        ok: false as const,
        error: `Wait ${retryAfterSeconds} seconds before requesting another code.`,
        retryAfterSeconds,
      }
    }

    const factorInfo = await readFactors(userId)
    const telegramAvailable = factorInfo.telegramAvailable
    let chosen: 'telegram' | 'email' = data.channel === 'email' ? 'email' : 'telegram'
    if (data.channel === 'auto') chosen = telegramAvailable ? 'telegram' : 'email'
    if (data.channel === 'telegram' && !telegramAvailable) {
      return { ok: false as const, error: 'Telegram is not connected for this account. Use email instead.' }
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    let delivered = false
    if (chosen === 'telegram') {
      const text = `🔐 <b>Kylrix unlock code</b>\n\nYour code is <code>${code}</code>\n\nIt expires in 10 minutes. Never share it with anyone.`
      delivered = await dispatchTelegramNotification(userId, text, {
        notificationType: 'standard',
        title: 'Kylrix unlock code',
      }).catch(() => false)
      if (!delivered && data.channel === 'auto') {
        chosen = 'email'
      } else if (!delivered) {
        return { ok: false as const, error: 'Could not deliver the code to Telegram. Try email instead.' }
      }
    }
    if (!delivered && chosen === 'email') {
      const result = await sendLoopsEmail({
        to: email,
        template: 'accountUnlock',
        subject: 'Your Kylrix unlock code',
        eyebrow: 'KYLRIX · ACCOUNT UNLOCK',
        title: 'Unlock your Kylrix account',
        previewText: 'Use this one-time code to unlock your Kylrix account.',
        body: 'Enter this one-time code to unlock your Kylrix account.',
        code,
        codeLabel: 'UNLOCK CODE',
        expiryNote:
          'This code expires in 10 minutes. If you did not request an account unlock, ignore this message and review your active sessions.',
        ctaText: 'Open security settings',
        ctaUrl: appUrl('/settings?tab=security'),
        footerLabel:
          'If you did not request an account unlock, ignore this message and review your active sessions.',
        recipientName: session.user.name || undefined,
      }).catch(() => ({ success: false, error: 'Email delivery failed' }))
      delivered = result.success
      if (!delivered) {
        return { ok: false as const, error: result.error || 'Could not send the unlock code by email.' }
      }
    }

    const sentAt = Date.now()
    await writeStoredUnlockCode(userId, {
      hash: hashUnlockCode(userId, code),
      sentAt,
      expiresAt: sentAt + EMAIL_CODE_TTL_MS,
      channel: chosen,
      attempts: 0,
    })
    return {
      ok: true as const,
      channel: chosen,
      error: undefined,
      retryAfterSeconds: Math.ceil(EMAIL_CODE_RESEND_MS / 1000),
    }
  }
export const requestLockdownEmailCode = createServerFn({ method: 'POST' }).validator(__serverFn_requestLockdownEmailCode_validator).handler(__serverFn_requestLockdownEmailCode_handler)

export const __serverFn_verifyLockdownEmailCode_validator = (input: { code?: string }) => ({
    code: String(input.code ?? '').replace(/\s+/g, '').trim(),
  })
export const __serverFn_verifyLockdownEmailCode_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyLockdownEmailCode_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    if (!(await isUserLocked(userId))) return { ok: true as const }
    const attempt = await getUnlockAttemptState(userId)
    const blocked = attemptBlocked(attempt)
    if (blocked) return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    if (!data.code) return { ok: false as const, error: 'Enter the code we sent you.' }

    const stored = await readStoredUnlockCode(userId)
    if (!stored || stored.expiresAt <= Date.now()) {
      return { ok: false as const, error: 'That code expired. Request a new one.' }
    }
    if (stored.attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      return { ok: false as const, error: 'Too many attempts for this code. Request a new one.' }
    }
    const expected = Buffer.from(stored.hash, 'hex')
    const actual = Buffer.from(hashUnlockCode(userId, data.code), 'hex')
    const matches = expected.length === actual.length && timingSafeEqual(expected, actual)
    if (!matches) {
      stored.attempts += 1
      await writeStoredUnlockCode(userId, stored).catch(() => undefined)
      const failed = await registerUnlockFailure(userId)
      return {
        ok: false as const,
        error:
          failed.retryAfterSeconds > 0
            ? `Too many attempts. Try again in ${failed.retryAfterSeconds} seconds.`
            : 'That code was not valid. Try again.',
        attemptsRemaining: failed.attemptsRemaining,
        retryAfterSeconds: failed.retryAfterSeconds,
      }
    }
    await db
      .delete(verification)
      .where(eq(verification.identifier, `${EMAIL_CODE_IDENTIFIER}${userId}`))
      .catch(() => undefined)
    return completeUnlock(session, 'email_code')
  }
export const verifyLockdownEmailCode = createServerFn({ method: 'POST' }).validator(__serverFn_verifyLockdownEmailCode_validator).handler(__serverFn_verifyLockdownEmailCode_handler)
