import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { rawAuth } from './auth'
import { db } from './db/client'
import {
  keychain,
  passkey,
  telegramConnections,
  twoFactor,
  user,
  verification,
} from './db/schema'
import {
  getLockedAccountPasskeyOptions,
  verifyLockedAccountPasskey,
} from './passkey-lockdown'
import { appUrl, sendLoopsEmail } from './email'
import { dispatchTelegramNotification } from './telegram.server'
import { recordAuditEvent, auditRequestMetaFromHeaders } from './audit'
import { isUserLocked } from './account-lock-store'
import { deriveMekFromMasterPassword } from '../lib/vault-crypto'
import { parsePasskeyMeta } from '../lib/passkey-webauthn-options'
import {
  AUTHORIZE_GATE_WINDOW_SECONDS,
  ensureAuthorizeGateSchema,
  getAuthorizeGateAttemptState,
  getAuthorizeGateRow,
  markAuthorizeGateVerified,
  registerAuthorizeGateFailure,
} from './authorize-gate-store'
import type {
  AuthorizeGateAttemptState,
  AuthorizeGateMethod,
} from './authorize-gate-store'

export type { AuthorizeGateMethod } from './authorize-gate-store'

export type AuthorizeGateFactors = {
  passkey: boolean
  masterpass: boolean
  twoFactor: boolean
  telegramCode: boolean
  emailCode: boolean
}

export type AuthorizeGateStatus = {
  authenticated: boolean
  fresh: boolean
  verifiedAt: string | null
  expiresAt: string | null
  method: AuthorizeGateMethod | null
  windowSeconds: number
  factors: AuthorizeGateFactors
  email: string | null
  attemptsRemaining: number
  retryAfterSeconds: number
  lockedUntil: string | null
}

type RawSession = {
  session: { id: string }
  user: { id: string; email?: string | null; name?: string | null }
}

async function requireSession(headers: Headers): Promise<RawSession> {
  const session = await rawAuth!.api.getSession({ headers }).catch(() => null)
  if (!session?.user.id || !session.session.id) {
    throw new Error('Sign in to confirm this authorization.')
  }
  if (await isUserLocked(session.user.id)) {
    throw new Error('This account is locked. Unlock it before continuing.')
  }
  return session
}

function maskEmail(email: string | null): string | null {
  if (!email) return null
  const [local, domain] = email.split('@')
  if (!local || !domain) return null
  const visible = local.slice(0, Math.min(2, local.length))
  return `${visible}${'*'.repeat(Math.max(1, local.length - visible.length))}@${domain}`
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

  const disabledPasskeys = new Set<string>()
  let keychainAuthPasskey = false
  for (const row of keychainRows) {
    const meta = parsePasskeyMeta(row)
    if (!meta.authPasskey && meta.credentialId) disabledPasskeys.add(meta.credentialId)
    if (meta.authPasskey && meta.credentialId) keychainAuthPasskey = true
  }
  const hasPasskey =
    keychainAuthPasskey ||
    passkeyRows.some((row) => row.credentialID && !disabledPasskeys.has(row.credentialID))
  const passwordRows = await db
    .select({ id: keychain.id })
    .from(keychain)
    .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
    .limit(1)

  return {
    email: accountRow?.email ?? null,
    hasTwoFactor,
    hasPasskey,
    hasMasterpass: passwordRows.length > 0,
    telegramAvailable: telegramRows.length > 0,
  }
}

async function readGateAttempt(
  userId: string,
  sessionId: string,
): Promise<AuthorizeGateAttemptState> {
  return getAuthorizeGateAttemptState(userId, sessionId)
}

function attemptBlocked(attempt: AuthorizeGateAttemptState): string | null {
  if (attempt.retryAfterSeconds > 0) {
    return `Too many attempts. Try again in ${attempt.retryAfterSeconds} seconds.`
  }
  return null
}

function failureResult(
  failed: AuthorizeGateAttemptState,
  error: string,
) {
  return {
    ok: false as const,
    error:
      failed.retryAfterSeconds > 0
        ? `Too many attempts. Try again in ${failed.retryAfterSeconds} seconds.`
        : error,
    attemptsRemaining: failed.attemptsRemaining,
    retryAfterSeconds: failed.retryAfterSeconds,
  }
}

async function completeVerification(session: RawSession, method: AuthorizeGateMethod) {
  const userId = session.user.id
  const sessionId = session.session.id
  const { verifiedAt, expiresAt } = await markAuthorizeGateVerified(userId, sessionId, method)
  const headers = getRequestHeaders()
  const requestMeta = auditRequestMetaFromHeaders(headers, 'POST', null)
  await recordAuditEvent({
    accountUserId: userId,
    actorUserId: userId,
    actorEmail: session.user.email ?? null,
    actorType: 'user',
    actorId: null,
    onBehalfOfUserId: userId,
    workspaceId: null,
    action: 'security.authorize_gate.verified',
    resourceType: 'account',
    resourceId: userId,
    status: 'success',
    source: 'web',
    method: 'POST',
    path: requestMeta.path,
    ip: requestMeta.ip,
    userAgent: requestMeta.userAgent,
    metadata: { method, verifiedAt, expiresAt },
  }).catch(() => undefined)
  return { ok: true as const, method, verifiedAt, expiresAt }
}

export const __serverFn_getAuthorizeGateStatus_handler = async (): Promise<AuthorizeGateStatus> => {
    const headers = getRequestHeaders()
    const session = (await rawAuth!.api
      .getSession({ headers })
      .catch(() => null)) as unknown as RawSession | null
    if (!session?.user.id || !session.session.id) {
      return {
        authenticated: false,
        fresh: false,
        verifiedAt: null,
        expiresAt: null,
        method: null,
        windowSeconds: AUTHORIZE_GATE_WINDOW_SECONDS,
        factors: {
          passkey: false,
          masterpass: false,
          twoFactor: false,
          telegramCode: false,
          emailCode: false,
        },
        email: null,
        attemptsRemaining: 0,
        retryAfterSeconds: 0,
        lockedUntil: null,
      }
    }
    const userId = session.user.id
    const sessionId = session.session.id
    await ensureAuthorizeGateSchema()
    const [factorInfo, row, attempt] = await Promise.all([
      readFactors(userId),
      getAuthorizeGateRow(userId, sessionId),
      readGateAttempt(userId, sessionId),
    ])
    const now = Date.now()
    const expiresMs = row?.expiresAt ? new Date(row.expiresAt).getTime() : 0
    const fresh = Number.isFinite(expiresMs) && expiresMs > now
    return {
      authenticated: true,
      fresh,
      verifiedAt: row?.verifiedAt ?? null,
      expiresAt: row?.expiresAt ?? null,
      method: fresh ? (row?.method ?? null) : null,
      windowSeconds: AUTHORIZE_GATE_WINDOW_SECONDS,
      factors: {
        passkey: factorInfo.hasPasskey,
        masterpass: factorInfo.hasMasterpass,
        twoFactor: factorInfo.hasTwoFactor,
        telegramCode: factorInfo.telegramAvailable,
        emailCode: Boolean(factorInfo.email),
      },
      email: maskEmail(factorInfo.email),
      attemptsRemaining: attempt.attemptsRemaining,
      retryAfterSeconds: attempt.retryAfterSeconds,
      lockedUntil: attempt.lockedUntil,
    }
  }
export const getAuthorizeGateStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getAuthorizeGateStatus_handler)

export const __serverFn_verifyAuthorizeGateTwoFactor_validator = (input: { code?: string; mode?: string }) => ({
    code: String(input.code ?? '').trim(),
    mode: input.mode === 'backup' ? ('backup' as const) : ('totp' as const),
  })
export const __serverFn_verifyAuthorizeGateTwoFactor_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyAuthorizeGateTwoFactor_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const sessionId = session.session.id
    const attempt = await readGateAttempt(userId, sessionId)
    const blocked = attemptBlocked(attempt)
    if (blocked) {
      return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    }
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
      const failed = await registerAuthorizeGateFailure(userId, sessionId)
      return failureResult(failed, 'That code was not valid. Try again.')
    }
    return completeVerification(session, 'two_factor')
  }
export const verifyAuthorizeGateTwoFactor = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGateTwoFactor_validator).handler(__serverFn_verifyAuthorizeGateTwoFactor_handler)

export const __serverFn_getAuthorizeGatePasskeyOptions_handler = async () => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const sessionId = session.session.id
    const attempt = await readGateAttempt(userId, sessionId)
    const blocked = attemptBlocked(attempt)
    if (blocked) {
      return { success: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    }
    const factors = await readFactors(userId)
    if (!factors.hasPasskey) {
      return { success: false as const, error: 'No passkey is available for this account.' }
    }
    return getLockedAccountPasskeyOptions(userId)
  }
export const getAuthorizeGatePasskeyOptions = createServerFn({ method: 'POST' }).handler(__serverFn_getAuthorizeGatePasskeyOptions_handler)

export const __serverFn_verifyAuthorizeGatePasskey_validator = (input: { authResp: Record<string, unknown> | null; challengeToken?: string }) => ({
    authResp:
      input.authResp && typeof input.authResp === 'object' && !Array.isArray(input.authResp)
        ? input.authResp
        : null,
    challengeToken: String(input.challengeToken ?? '').trim(),
  })
export const __serverFn_verifyAuthorizeGatePasskey_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyAuthorizeGatePasskey_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const sessionId = session.session.id
    const attempt = await readGateAttempt(userId, sessionId)
    const blocked = attemptBlocked(attempt)
    if (blocked) {
      return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    }
    const result = await verifyLockedAccountPasskey(
      userId,
      data.authResp,
      data.challengeToken,
    )
    if (!result.success) {
      const failed = await registerAuthorizeGateFailure(userId, sessionId)
      return failureResult(failed, result.error)
    }
    return completeVerification(session, 'passkey')
  }
export const verifyAuthorizeGatePasskey = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGatePasskey_validator).handler(__serverFn_verifyAuthorizeGatePasskey_handler)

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
    const algo =
      typeof bag.algo === 'string'
        ? bag.algo
        : typeof bag.algorithm === 'string'
          ? bag.algorithm
          : ''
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
    const algo =
      typeof bag.algo === 'string'
        ? bag.algo
        : typeof bag.algorithm === 'string'
          ? bag.algorithm
          : ''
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

export const __serverFn_verifyAuthorizeGateMasterpass_validator = (input: { password?: string }) => ({ password: String(input.password ?? '') })
export const __serverFn_verifyAuthorizeGateMasterpass_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyAuthorizeGateMasterpass_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const sessionId = session.session.id
    const attempt = await readGateAttempt(userId, sessionId)
    const blocked = attemptBlocked(attempt)
    if (blocked) {
      return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    }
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
      const failed = await registerAuthorizeGateFailure(userId, sessionId)
      return failureResult(failed, 'That master password was not correct.')
    }
    return completeVerification(session, 'masterpass')
  }
export const verifyAuthorizeGateMasterpass = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGateMasterpass_validator).handler(__serverFn_verifyAuthorizeGateMasterpass_handler)

const CODE_IDENTIFIER_PREFIX = 'authorize-gate:code:'
const CODE_TTL_MS = 10 * 60 * 1000
const CODE_RESEND_MS = 30 * 1000
const CODE_MAX_ATTEMPTS = 5

function codeSecret(): string {
  return process.env.BETTER_AUTH_SECRET || 'kylrix-authorize-gate-code-fallback'
}

function hashGateCode(userId: string, sessionId: string, code: string): string {
  return createHmac('sha256', codeSecret()).update(`${userId}:${sessionId}:${code}`).digest('hex')
}

function codeIdentifier(userId: string, sessionId: string): string {
  return `${CODE_IDENTIFIER_PREFIX}${userId}:${sessionId}`
}

function codeRowId(userId: string, sessionId: string): string {
  return `agc_${createHash('sha256').update(`${userId}:${sessionId}`).digest('hex').slice(0, 32)}`
}

type StoredGateCode = {
  hash: string
  sentAt: number
  expiresAt: number
  channel: 'telegram' | 'email'
  attempts: number
}

async function readStoredGateCode(
  userId: string,
  sessionId: string,
): Promise<StoredGateCode | null> {
  try {
    const row = (
      await db
        .select()
        .from(verification)
        .where(eq(verification.identifier, codeIdentifier(userId, sessionId)))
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
    return parsed as StoredGateCode
  } catch {
    return null
  }
}

async function writeStoredGateCode(
  userId: string,
  sessionId: string,
  value: StoredGateCode,
) {
  const identifier = codeIdentifier(userId, sessionId)
  const now = new Date()
  await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
  await db.insert(verification).values({
    id: codeRowId(userId, sessionId),
    identifier,
    value: JSON.stringify(value),
    expiresAt: new Date(value.expiresAt),
    createdAt: now,
    updatedAt: now,
  })
}

export const __serverFn_requestAuthorizeGateCode_validator = (input: { channel?: string } | undefined) => ({
    channel:
      input?.channel === 'telegram' || input?.channel === 'email'
        ? input.channel
        : ('auto' as const),
  })
export const __serverFn_requestAuthorizeGateCode_handler = async ({ data }: { data: ReturnType<typeof __serverFn_requestAuthorizeGateCode_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const sessionId = session.session.id
    const attempt = await readGateAttempt(userId, sessionId)
    const blocked = attemptBlocked(attempt)
    if (blocked) {
      return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    }

    const existing = await readStoredGateCode(userId, sessionId)
    const now = Date.now()
    if (existing && now - existing.sentAt < CODE_RESEND_MS) {
      const retryAfterSeconds = Math.ceil((CODE_RESEND_MS - (now - existing.sentAt)) / 1000)
      return {
        ok: false as const,
        error: `Wait ${retryAfterSeconds} seconds before requesting another code.`,
        retryAfterSeconds,
      }
    }

    const factorInfo = await readFactors(userId)
    const email = factorInfo.email
    const telegramAvailable = factorInfo.telegramAvailable
    if (data.channel === 'telegram' && !telegramAvailable) {
      return {
        ok: false as const,
        error: 'Telegram is not connected for this account. Use email instead.',
      }
    }
    if (data.channel === 'email' && !email) {
      return { ok: false as const, error: 'No email address is available on this account.' }
    }
    let chosen: 'telegram' | 'email' =
      data.channel === 'email' ? 'email' : telegramAvailable ? 'telegram' : 'email'
    if (data.channel === 'auto') chosen = telegramAvailable ? 'telegram' : 'email'
    if (chosen === 'email' && !email) {
      return { ok: false as const, error: 'No verification method is available on this account.' }
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    let delivered = false
    if (chosen === 'telegram') {
      const text = `🔐 <b>Kylrix authorization code</b>\n\nYour code is <code>${code}</code>\n\nUse it to authorize a client on your Kylrix account. It expires in 10 minutes. Never share it with anyone.`
      delivered = await dispatchTelegramNotification(userId, text, {
        notificationType: 'standard',
        title: 'Kylrix authorization code',
      }).catch(() => false)
      if (!delivered && data.channel === 'auto' && email) {
        chosen = 'email'
      } else if (!delivered) {
        return {
          ok: false as const,
          error: 'Could not deliver the code to Telegram. Try email instead.',
        }
      }
    }
    if (!delivered && chosen === 'email') {
      const result = await sendLoopsEmail({
        to: email as string,
        template: 'twoFactor',
        subject: 'Your Kylrix authorization code',
        eyebrow: 'KYLRIX · CLIENT AUTHORIZATION',
        title: 'Confirm client authorization',
        previewText: 'Use this one-time code to authorize a client to access your Kylrix account.',
        body: 'Enter this one-time code to confirm that you are authorizing a client to access your Kylrix account.',
        code,
        codeLabel: 'AUTHORIZATION CODE',
        expiryNote:
          'This code expires in 10 minutes. If you did not try to authorize a client, ignore this message and review your active sessions.',
        ctaText: 'Review security settings',
        ctaUrl: appUrl('/settings?tab=security'),
        footerLabel:
          'If you did not try to authorize a client, ignore this message and review your active sessions.',
        recipientName: session.user.name || undefined,
      }).catch(() => ({ success: false, error: 'Email delivery failed' }))
      delivered = result.success
      if (!delivered) {
        return {
          ok: false as const,
          error: result.error || 'Could not send the authorization code by email.',
        }
      }
    }

    const sentAt = Date.now()
    await writeStoredGateCode(userId, sessionId, {
      hash: hashGateCode(userId, sessionId, code),
      sentAt,
      expiresAt: sentAt + CODE_TTL_MS,
      channel: chosen,
      attempts: 0,
    })
    return {
      ok: true as const,
      channel: chosen,
      error: undefined,
      retryAfterSeconds: Math.ceil(CODE_RESEND_MS / 1000),
      expiresInSeconds: Math.ceil(CODE_TTL_MS / 1000),
    }
  }
export const requestAuthorizeGateCode = createServerFn({ method: 'POST' }).validator(__serverFn_requestAuthorizeGateCode_validator).handler(__serverFn_requestAuthorizeGateCode_handler)

export const __serverFn_verifyAuthorizeGateCode_validator = (input: { code?: string }) => ({
    code: String(input.code ?? '').replace(/\s+/g, '').trim(),
  })
export const __serverFn_verifyAuthorizeGateCode_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyAuthorizeGateCode_validator> }) => {
    const headers = getRequestHeaders()
    const session = await requireSession(headers)
    const userId = session.user.id
    const sessionId = session.session.id
    const attempt = await readGateAttempt(userId, sessionId)
    const blocked = attemptBlocked(attempt)
    if (blocked) {
      return { ok: false as const, error: blocked, retryAfterSeconds: attempt.retryAfterSeconds }
    }
    if (!data.code) return { ok: false as const, error: 'Enter the code we sent you.' }

    const stored = await readStoredGateCode(userId, sessionId)
    if (!stored || stored.expiresAt <= Date.now()) {
      return { ok: false as const, error: 'That code expired. Request a new one.' }
    }
    if (stored.attempts >= CODE_MAX_ATTEMPTS) {
      return { ok: false as const, error: 'Too many attempts for this code. Request a new one.' }
    }
    const expected = Buffer.from(stored.hash, 'hex')
    const actual = Buffer.from(hashGateCode(userId, sessionId, data.code), 'hex')
    const matches = expected.length === actual.length && timingSafeEqual(expected, actual)
    if (!matches) {
      stored.attempts += 1
      await writeStoredGateCode(userId, sessionId, stored).catch(() => undefined)
      const failed = await registerAuthorizeGateFailure(userId, sessionId)
      return failureResult(failed, 'That code was not valid. Try again.')
    }
    await db
      .delete(verification)
      .where(eq(verification.identifier, codeIdentifier(userId, sessionId)))
      .catch(() => undefined)
    return completeVerification(
      session,
      stored.channel === 'telegram' ? 'telegram_code' : 'email_code',
    )
  }
export const verifyAuthorizeGateCode = createServerFn({ method: 'POST' }).validator(__serverFn_verifyAuthorizeGateCode_validator).handler(__serverFn_verifyAuthorizeGateCode_handler)
