import crypto from 'node:crypto'
import { ulid } from '@kylrix/protocol'
import { and, eq, ne, sql } from 'drizzle-orm'
import { db } from './db/client'
import { user, verification } from './db/schema'
import {
  MASTER_PASSWORD_MIN_LENGTH,
  disableManagedKeys,
  hasPersonalKeychain,
  isManagedKeyEnabled,
  provisionManagedVaultForUser,
  resolveManagedMek,
  unwrapPersonalPasswordKeychain,
  upsertPersonalPasswordKeychain,
  validateMasterPassword,
} from './seal-keys'
import { PAT_SCOPES, createTokenForUser } from './pats.server'
import { appUrl, sendLoopsEmail } from './email'
import { invalidateUserPlanContext, resolveUserPlanContext } from './billing/entitlements'
import { isUserLocked } from './account-lock-store'
import { UNVERIFIED_RATE_LIMITS, rateLimitsForTier } from './rate-limits'
import type { RateLimitWindow } from './rate-limits'
import { ensurePersonalWorkspace } from './workspaces.server'
import { purgeAccountById } from './unverified-cleanup'
import {
  hasVerifiedTelegramConnection,
  sendTelegramLoginCode,
  telegramLoginConfigured,
} from './telegram-login.server'
import {
  UsernameClaimError,
  claimUsernameForUser,
  ensureUsernameForUser,
  ensureUsernameSchema,
} from './usernames'

export class ActorAuthError extends Error {
  status: number
  code: string
  retryAfter: number | null
  constructor(message: string, status = 400, code = 'actor_auth_error', retryAfter: number | null = null) {
    super(message)
    this.name = 'ActorAuthError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

type ThrottleEntry = { hits: number[]; windowMs: number }
const actorThrottleBuckets = new Map<string, ThrottleEntry>()
const ACTOR_THROTTLE_MAX_KEYS = 8_000

export function consumeActorThrottle(
  key: string,
  max: number,
  windowMs: number,
): number | null {
  const now = Date.now()
  if (actorThrottleBuckets.size > ACTOR_THROTTLE_MAX_KEYS) {
    for (const [other, entry] of actorThrottleBuckets) {
      const last = entry.hits.at(-1) ?? 0
      if (now - last >= entry.windowMs) actorThrottleBuckets.delete(other)
    }
    while (actorThrottleBuckets.size > ACTOR_THROTTLE_MAX_KEYS) {
      actorThrottleBuckets.delete(actorThrottleBuckets.keys().next().value as string)
    }
  }
  const existing = actorThrottleBuckets.get(key)
  const hits = (existing?.hits ?? []).filter((t) => now - t < windowMs)
  if (hits.length >= max) {
    actorThrottleBuckets.set(key, { hits, windowMs })
    return Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000))
  }
  hits.push(now)
  actorThrottleBuckets.set(key, { hits, windowMs })
  return null
}

function enforceThrottle(key: string, max: number, windowMs: number, message: string): void {
  const retryAfter = consumeActorThrottle(key, max, windowMs)
  if (retryAfter !== null) {
    throw new ActorAuthError(
      `${message} Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`,
      429,
      'rate_limited',
      retryAfter,
    )
  }
}

function throttleBootstrap(clientKey: string | null | undefined): void {
  const ip = String(clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:bootstrap:ip:min:${ip}`, 3, 60_000, 'Too many bootstrap attempts from this IP.')
  enforceThrottle(`actor:bootstrap:ip:day:${ip}`, 15, 24 * 60 * 60_000, 'Bootstrap limit reached for this IP today.')
}

function throttleRecover(clientKey: string | null | undefined, accountId: string): void {
  const ip = String(clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:recover:ip:min:${ip}`, 5, 60_000, 'Too many recovery attempts from this IP.')
  enforceThrottle(`actor:recover:ip:day:${ip}`, 20, 24 * 60 * 60_000, 'Recovery limit reached for this IP today.')
  const account = accountId.trim().slice(0, 128) || 'unknown'
  enforceThrottle(`actor:recover:account:10m:${account}`, 5, 10 * 60_000, 'Too many recovery attempts for this account.')
  enforceThrottle(`actor:recover:account:day:${account}`, 20, 24 * 60 * 60_000, 'Recovery limit reached for this account today.')
}

export function isValidEmail(raw: string): boolean {
  const value = raw.trim().toLowerCase()
  return value.length >= 3 && value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function maskEmail(email: string): string {
  const at = email.indexOf('@')
  return `${email.slice(0, 1)}***@${email.slice(at + 1)}`
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function readBool(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === '1'
}

export type ActorLimits = RateLimitWindow & {
  tier: string
  unverified: boolean
  note: string
}

export async function actorLimitsForUser(userId: string): Promise<ActorLimits> {
  const context = await resolveUserPlanContext(userId)
  if (!context.emailVerified) {
    return {
      ...UNVERIFIED_RATE_LIMITS,
      tier: context.tier,
      unverified: true,
      note: `Unverified actors are limited to ${UNVERIFIED_RATE_LIMITS.perMinute} req/min and ${UNVERIFIED_RATE_LIMITS.perDay}/day and are wiped after 6 months of inactivity. Verify an email to unlock standard limits.`,
    }
  }
  const limits = rateLimitsForTier(context.tier)
  return {
    ...limits,
    tier: context.tier,
    unverified: false,
    note: 'Email verified: standard plan rate limits are active.',
  }
}

function recoveryGuidance(opts: {
  accountId: string
  hasMasterPass: boolean
  selfCustodialOnly: boolean
}): Record<string, unknown> {
  const guidance: Record<string, unknown> = {
    accountId: opts.accountId,
    hasMasterPass: opts.hasMasterPass,
    methods: opts.hasMasterPass
      ? ['bearer token', 'email OTP sign-in', 'owner-approved pairing/OAuth', 'master password (vault/sudo only)']
      : ['bearer token', 'email OTP sign-in', 'owner-approved pairing/OAuth'],
    note: opts.hasMasterPass
      ? 'Store the accountId and master password somewhere safe and offline. Anyone with both can mint a new access token.'
      : 'Set a master password (POST /api/v1/auth/keys/password or MCP set_actor_master_password) to enable accountId + masterPass recovery.',
  }
  if (opts.selfCustodialOnly) {
    guidance.warning =
      'Self-custodial only: managed unlock is disabled and Kylrix cannot recover this account or vault without your master password. Losing the master password means permanent loss of encrypted data and access.'
  }
  guidance.retention =
    'Unverified actors with no activity for 6 months are permanently wiped, including all workspaces, objects, and keys. Attach and verify an email to remove the wipe timer.'
  guidance.emailLinking =
    'After verifying an email, signing in with Google/GitHub using that same verified email (or email code) reaches this same account automatically.'
  return guidance
}

export async function bootstrapActor(
  input: Record<string, unknown>,
  opts: { source?: 'api' | 'mcp' | 'internal'; clientKey?: string | null } = {},
): Promise<Record<string, unknown>> {
  throttleBootstrap(opts.clientKey)
  const rawName = readString(input.name).trim().slice(0, 120)
  const name = rawName || 'Actor'
  const masterPassRaw =
    readString(input.masterPass) ||
    readString(input.masterPassword) ||
    readString(input.master_password)
  const selfCustodialOnly =
    readBool(input.selfCustodialOnly) ||
    readBool(input.selfCustodial) ||
    readBool(input.self_custodial_only)
  if (selfCustodialOnly && !masterPassRaw) {
    throw new ActorAuthError(
      `selfCustodialOnly requires a masterPass of at least ${MASTER_PASSWORD_MIN_LENGTH} characters.`,
      400,
      'master_pass_required',
    )
  }
  let masterPass = ''
  if (masterPassRaw) {
    try {
      masterPass = validateMasterPassword(masterPassRaw)
    } catch (error) {
      throw new ActorAuthError(
        error instanceof Error ? error.message : 'Invalid master password',
        400,
        'invalid_master_pass',
      )
    }
  }

  const userId = ulid()
  const placeholderEmail = `actor_${userId.toLowerCase()}@unverified.kylrix.local`
  const now = new Date()
  try {
    await db.insert(user).values({
      id: userId,
      name,
      email: placeholderEmail,
      emailVerified: false,
      username: null,
      displayUsername: null,
      createdAt: now,
      updatedAt: now,
    })
  } catch (error) {
    console.error('[actor-auth] bootstrap insert failed', {
      message: error instanceof Error ? error.message : String(error),
    })
    throw new ActorAuthError('Could not create actor right now. Try again.', 500, 'bootstrap_failed')
  }

  let mek: Buffer | null = null
  let created: Awaited<ReturnType<typeof createTokenForUser>>
  let personalKeychain = false
  let managedEnabled = true
  let limits: ActorLimits
  try {
    await ensurePersonalWorkspace(userId).catch((error) => {
      console.warn('[actor-auth] personal workspace setup failed', {
        userId,
        message: error instanceof Error ? error.message : String(error),
      })
    })
    const provisioned = await provisionManagedVaultForUser(userId)
    if (provisioned?.mek) mek = provisioned.mek
    if (masterPass) {
      if (!mek) {
        throw new ActorAuthError('Managed key provisioning is unavailable right now.', 503, 'keychain_unavailable')
      }
      await upsertPersonalPasswordKeychain(userId, masterPass, mek)
      if (selfCustodialOnly) await disableManagedKeys(userId)
    }
    personalKeychain = await hasPersonalKeychain(userId)
    managedEnabled = await isManagedKeyEnabled(userId)
    created = await createTokenForUser(userId, {
      name: opts.source === 'mcp' ? 'Actor MCP Key' : 'Actor API Key',
      scopes: [...PAT_SCOPES],
      expiresInDays: 0,
    })
    limits = await actorLimitsForUser(userId)
  } catch (error) {
    await purgeAccountById(userId, placeholderEmail).catch(() => undefined)
    if (error instanceof ActorAuthError) throw error
    console.error('[actor-auth] bootstrap provisioning failed', {
      userId,
      message: error instanceof Error ? error.message : String(error),
    })
    throw new ActorAuthError('Could not finish actor setup right now. Try again.', 500, 'bootstrap_failed')
  } finally {
    if (mek) mek.fill(0)
  }

  return {
    ok: true,
    accountId: userId,
    actor: {
      id: userId,
      accountId: userId,
      name,
      username: null,
      email: null,
      emailVerified: false,
    },
    token: created.token,
    tokenType: 'Bearer',
    pat: created.view,
    username: null,
    verified: false,
    emailVerified: false,
    keychain: {
      mode: selfCustodialOnly
        ? 'self_custodial'
        : personalKeychain
          ? 'managed_and_personal'
          : 'managed',
      managedEnabled,
      personalKeychain,
      masterPasswordSet: personalKeychain,
    },
    limits,
    recovery: recoveryGuidance({ accountId: userId, hasMasterPass: personalKeychain, selfCustodialOnly }),
    nextSteps: [
      'Store accountId and the bearer token securely; the token is shown only once.',
      'Use Authorization: Bearer <token> for MCP /api/v1 calls. You already have a personal workspace and managed vault.',
      'Attach and verify an email with send_actor_email_verification / POST /api/v1/auth/email/send, then verify_actor_email / POST /api/v1/auth/email/verify. This removes the 6-month unverified wipe timer and unlocks standard rate limits.',
      'After verifying, claim a username with claim_actor_username / POST /api/v1/auth/username. Usernames are unavailable before verification.',
      'After verifying, signing in on the web with Google/GitHub using the same email links to this same actor automatically.',
    ],
  }
}

const EMAIL_VERIFY_PREFIX = 'actor_email_verify:'
const EMAIL_VERIFY_TTL_MS = 10 * 60_000
const EMAIL_VERIFY_MAX_ATTEMPTS = 5

function emailVerifyIdentifier(userId: string): string {
  return `${EMAIL_VERIFY_PREFIX}${userId}`
}

function hashCode(userId: string, email: string, code: string): string {
  return crypto.createHash('sha256').update(`${userId}:${email}:${code}`).digest('hex')
}

function safeHashEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

export async function sendActorEmailVerification(
  userId: string,
  input: Record<string, unknown>,
  opts: { clientKey?: string | null } = {},
): Promise<Record<string, unknown>> {
  const clientIp = String(opts.clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:email-send:ip:min:${clientIp}`, 5, 60_000, 'Too many email verification requests from this IP.')
  enforceThrottle(`actor:email-send:user:10m:${userId}`, 3, 10 * 60_000, 'Too many verification emails requested.')
  enforceThrottle(`actor:email-send:user:day:${userId}`, 10, 24 * 60 * 60_000, 'Daily verification email limit reached.')

  const rawEmail = readString(input.email).trim().toLowerCase()
  if (!isValidEmail(rawEmail)) {
    throw new ActorAuthError('A valid email address is required.', 400, 'invalid_email')
  }
  const row = (
    await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (!row) throw new ActorAuthError('Account not found.', 404, 'account_not_found')
  if (row.emailVerified && row.email.trim().toLowerCase() === rawEmail) {
    return {
      ok: true,
      sent: false,
      email: rawEmail,
      emailVerified: true,
      message: 'That email is already verified for this actor.',
    }
  }
  const conflict = (
    await db
      .select({ id: user.id })
      .from(user)
      .where(and(sql`lower(${user.email}) = ${rawEmail}`, ne(user.id, userId)))
      .limit(1)
  ).at(0)
  if (conflict) {
    throw new ActorAuthError('That email is already in use.', 409, 'email_in_use')
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const identifier = emailVerifyIdentifier(userId)
  const recordId = ulid()
  const value = JSON.stringify({
    email: rawEmail,
    hash: hashCode(userId, rawEmail, code),
    attempts: 0,
  })
  const now = new Date()
  const expiresAt = new Date(now.getTime() + EMAIL_VERIFY_TTL_MS)
  await db.delete(verification).where(eq(verification.identifier, identifier))
  await db.insert(verification).values({
    id: recordId,
    identifier,
    value,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  })

  let delivered = false
  try {
    const result = await sendLoopsEmail({
      to: rawEmail,
      template: 'loginCode',
      subject: 'Verify your email for Kylrix',
      eyebrow: 'KYLRIX · VERIFY EMAIL',
      title: 'Verify your email',
      previewText: 'Use this one-time code to verify your email and unlock your Kylrix actor.',
      body: 'Enter this one-time code to verify this email for your Kylrix actor. Verification unlocks standard rate limits, username claiming, and seamless web sign-in with Google/GitHub.',
      code,
      codeLabel: 'VERIFICATION CODE',
      expiryNote: 'This code expires in 10 minutes. If you did not request it, ignore this message.',
      ctaText: 'Open Kylrix',
      ctaUrl: appUrl('/login'),
      footerLabel: 'Kylrix will never ask you for this code. If you did not request it, you can safely ignore this message.',
      recipientName: row.name || undefined,
    })
    delivered = result.success
    if (!delivered) {
      console.warn('[actor-auth] verification email delivery failed:', result.error)
    }
  } catch (error) {
    console.warn(
      '[actor-auth] verification email delivery error:',
      error instanceof Error ? error.message : String(error),
    )
  }
  if (!delivered) {
    await db
      .delete(verification)
      .where(and(eq(verification.id, recordId), eq(verification.identifier, identifier)))
      .catch(() => undefined)
    throw new ActorAuthError('Email delivery is unavailable right now. Try again later.', 503, 'email_delivery_unavailable')
  }

  return {
    ok: true,
    sent: true,
    to: maskEmail(rawEmail),
    expiresInSeconds: Math.floor(EMAIL_VERIFY_TTL_MS / 1000),
    hint: 'Call verify_actor_email (or POST /api/v1/auth/email/verify) with the 6-digit code from your inbox. The code is never returned by the API.',
  }
}

export async function verifyActorEmail(
  userId: string,
  input: Record<string, unknown>,
  opts: { clientKey?: string | null } = {},
): Promise<Record<string, unknown>> {
  const clientIp = String(opts.clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:email-verify:ip:min:${clientIp}`, 10, 60_000, 'Too many verification attempts from this IP.')
  enforceThrottle(`actor:email-verify:user:10m:${userId}`, 10, 10 * 60_000, 'Too many verification attempts.')

  const code = readString(input.code).trim()
  if (!/^\d{6}$/.test(code)) {
    throw new ActorAuthError('A 6-digit verification code is required.', 400, 'invalid_code')
  }
  const identifier = emailVerifyIdentifier(userId)
  const row = (
    await db
      .select()
      .from(verification)
      .where(eq(verification.identifier, identifier))
      .limit(1)
  ).at(0)
  if (!row) throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  const expiresMs = row.expiresAt instanceof Date ? row.expiresAt.getTime() : new Date(row.expiresAt).getTime()
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }
  let record: { email?: unknown; hash?: unknown; attempts?: unknown } = {}
  try {
    record = JSON.parse(row.value) as typeof record
  } catch {
    record = {}
  }
  const email = typeof record.email === 'string' ? record.email.trim().toLowerCase() : ''
  const expectedHash = typeof record.hash === 'string' ? record.hash : ''
  const attempts = Number.isFinite(Number(record.attempts)) ? Number(record.attempts) : 0
  if (!email || !expectedHash) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }
  const actualHash = hashCode(userId, email, code)
  if (!safeHashEqual(actualHash, expectedHash)) {
    const nextAttempts = attempts + 1
    if (nextAttempts >= EMAIL_VERIFY_MAX_ATTEMPTS) {
      await db.delete(verification).where(eq(verification.id, row.id))
    } else {
      await db
        .update(verification)
        .set({
          value: JSON.stringify({ email, hash: expectedHash, attempts: nextAttempts }),
          updatedAt: new Date(),
        })
        .where(eq(verification.id, row.id))
    }
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }

  const conflict = (
    await db
      .select({ id: user.id })
      .from(user)
      .where(and(sql`lower(${user.email}) = ${email}`, ne(user.id, userId)))
      .limit(1)
  ).at(0)
  if (conflict) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('That email is already in use.', 409, 'email_in_use')
  }
  try {
    await db
      .update(user)
      .set({
        email,
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(user.id, userId))
  } catch (error) {
    if (/unique|sqlite_constraint/i.test(error instanceof Error ? error.message : String(error))) {
      await db.delete(verification).where(eq(verification.id, row.id))
      throw new ActorAuthError('That email is already in use.', 409, 'email_in_use')
    }
    throw error
  }
  await db.delete(verification).where(eq(verification.identifier, identifier))
  invalidateUserPlanContext(userId)
  const limits = await actorLimitsForUser(userId)
  const current = (
    await db
      .select({ username: user.username, name: user.name })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  return {
    ok: true,
    accountId: userId,
    actor: {
      id: userId,
      accountId: userId,
      name: current?.name ?? null,
      email,
      emailVerified: true,
      username: current?.username ?? null,
    },
    email,
    emailVerified: true,
    username: current?.username ?? null,
    limits,
    nextSteps: [
      'Claim your public username with claim_actor_username / POST /api/v1/auth/username.',
      'On the web, sign in with Google/GitHub using this same verified email (or with an email code) to reach this actor automatically.',
      'The 6-month unverified inactivity wipe no longer applies.',
    ],
  }
}

const EMAIL_OTP_PREFIX = 'actor_email_otp:'
const EMAIL_OTP_TTL_MS = 10 * 60_000
const EMAIL_OTP_MAX_ATTEMPTS = 5

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function emailOtpIdentifier(email: string): string {
  return `${EMAIL_OTP_PREFIX}${sha256Hex(email)}`
}

function emailOtpHash(email: string, code: string): string {
  return sha256Hex(`${email}:${code}`)
}

export async function sendActorEmailOtp(
  input: Record<string, unknown>,
  opts: { clientKey?: string | null } = {},
): Promise<Record<string, unknown>> {
  const clientIp = String(opts.clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:otp-send:ip:min:${clientIp}`, 5, 60_000, 'Too many email code requests from this IP.')
  enforceThrottle(`actor:otp-send:ip:day:${clientIp}`, 50, 24 * 60 * 60_000, 'Daily email code limit reached for this IP.')

  const email = readString(input.email).trim().toLowerCase()
  if (!isValidEmail(email)) {
    throw new ActorAuthError('A valid email address is required.', 400, 'invalid_email')
  }
  enforceThrottle(`actor:otp-send:email:10m:${email}`, 3, 10 * 60_000, 'Too many email code requests for this address.')
  enforceThrottle(`actor:otp-send:email:day:${email}`, 10, 24 * 60 * 60_000, 'Daily email code limit reached.')

  const existing = (
    await db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1)
  ).at(0)

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const identifier = emailOtpIdentifier(email)
  const recordId = ulid()
  const now = new Date()
  await db.delete(verification).where(eq(verification.identifier, identifier))
  await db.insert(verification).values({
    id: recordId,
    identifier,
    value: JSON.stringify({
      email,
      hash: emailOtpHash(email, code),
      attempts: 0,
    }),
    expiresAt: new Date(now.getTime() + EMAIL_OTP_TTL_MS),
    createdAt: now,
    updatedAt: now,
  })

  let delivered = false
  try {
    const result = await sendLoopsEmail({
      to: email,
      template: 'loginCode',
      subject: 'Your Kylrix sign-in code',
      eyebrow: 'KYLRIX · EMAIL CODE',
      title: 'Sign in or create your account',
      previewText: 'Use this one-time code to sign in or create your Kylrix account.',
      body: 'Enter this one-time code to sign in to your Kylrix account, or create one with this email if none exists yet.',
      code,
      codeLabel: 'SIGN-IN CODE',
      expiryNote: 'This code expires in 10 minutes. If you did not request it, ignore this message.',
      ctaText: 'Open Kylrix',
      ctaUrl: appUrl('/login'),
      footerLabel: 'Kylrix will never ask you for this code. If you did not request it, you can safely ignore this message.',
      recipientName: existing?.name || undefined,
    })
    delivered = result.success
    if (!delivered) {
      console.warn('[actor-auth] email OTP delivery failed:', result.error)
    }
  } catch (error) {
    console.warn(
      '[actor-auth] email OTP delivery error:',
      error instanceof Error ? error.message : String(error),
    )
  }
  if (!delivered) {
    await db
      .delete(verification)
      .where(and(eq(verification.id, recordId), eq(verification.identifier, identifier)))
      .catch(() => undefined)
    throw new ActorAuthError('Email delivery is unavailable right now. Try again later.', 503, 'email_delivery_unavailable')
  }

  return {
    ok: true,
    sent: true,
    to: maskEmail(email),
    expiresInSeconds: Math.floor(EMAIL_OTP_TTL_MS / 1000),
    hint: 'Call verify_email_otp (or POST /api/v1/auth/otp/verify) with the email and 6-digit code from your inbox. The code is never returned by the API.',
  }
}

export async function verifyActorEmailOtp(
  input: Record<string, unknown>,
  opts: { clientKey?: string | null; source?: 'api' | 'mcp' | 'internal' } = {},
): Promise<Record<string, unknown>> {
  const clientIp = String(opts.clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:otp-verify:ip:min:${clientIp}`, 10, 60_000, 'Too many verification attempts from this IP.')

  const email = readString(input.email).trim().toLowerCase()
  if (!isValidEmail(email)) {
    throw new ActorAuthError('A valid email address is required.', 400, 'invalid_email')
  }
  enforceThrottle(`actor:otp-verify:email:10m:${email}`, 10, 10 * 60_000, 'Too many verification attempts.')
  const code = readString(input.code).trim()
  if (!/^\d{6}$/.test(code)) {
    throw new ActorAuthError('A 6-digit verification code is required.', 400, 'invalid_code')
  }
  const identifier = emailOtpIdentifier(email)
  const row = (
    await db
      .select()
      .from(verification)
      .where(eq(verification.identifier, identifier))
      .limit(1)
  ).at(0)
  if (!row) throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  const expiresMs = row.expiresAt instanceof Date ? row.expiresAt.getTime() : new Date(row.expiresAt).getTime()
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }
  let record: { email?: unknown; hash?: unknown; attempts?: unknown } = {}
  try {
    record = JSON.parse(row.value) as typeof record
  } catch {
    record = {}
  }
  const storedEmail = typeof record.email === 'string' ? record.email.trim().toLowerCase() : ''
  const expectedHash = typeof record.hash === 'string' ? record.hash : ''
  const attempts = Number.isFinite(Number(record.attempts)) ? Number(record.attempts) : 0
  if (!storedEmail || !expectedHash || storedEmail !== email) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }
  const actualHash = emailOtpHash(email, code)
  if (!safeHashEqual(actualHash, expectedHash)) {
    const nextAttempts = attempts + 1
    if (nextAttempts >= EMAIL_OTP_MAX_ATTEMPTS) {
      await db.delete(verification).where(eq(verification.id, row.id))
    } else {
      await db
        .update(verification)
        .set({
          value: JSON.stringify({ email, hash: expectedHash, attempts: nextAttempts }),
          updatedAt: new Date(),
        })
        .where(eq(verification.id, row.id))
    }
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }

  const existing = (
    await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        username: user.username,
      })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1)
  ).at(0)

  let userId = existing?.id ?? ''
  const name = existing?.name.trim() || readString(input.name).trim().slice(0, 120) || email.split('@')[0] || 'Actor'
  let created = false

  if (!userId) {
    userId = ulid()
    const now = new Date()
    try {
      await db.insert(user).values({
        id: userId,
        name,
        email,
        emailVerified: true,
        username: null,
        displayUsername: null,
        createdAt: now,
        updatedAt: now,
      })
    } catch (error) {
      await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
      if (/unique|sqlite_constraint/i.test(error instanceof Error ? error.message : String(error))) {
        throw new ActorAuthError('That email is already in use.', 409, 'email_in_use')
      }
      console.error('[actor-auth] email OTP signup insert failed', {
        message: error instanceof Error ? error.message : String(error),
      })
      throw new ActorAuthError('Could not create actor right now. Try again.', 500, 'otp_signup_failed')
    }
    created = true
    let mek: Buffer | null = null
    try {
      await ensurePersonalWorkspace(userId).catch((error) => {
        console.warn('[actor-auth] personal workspace setup failed', {
          userId,
          message: error instanceof Error ? error.message : String(error),
        })
      })
      const provisioned = await provisionManagedVaultForUser(userId)
      if (provisioned?.mek) mek = provisioned.mek
    } catch (error) {
      if (mek) mek.fill(0)
      await purgeAccountById(userId, email).catch(() => undefined)
      await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
      console.error('[actor-auth] email OTP actor provisioning failed', {
        userId,
        message: error instanceof Error ? error.message : String(error),
      })
      throw new ActorAuthError('Could not finish actor setup right now. Try again.', 500, 'otp_signup_failed')
    } finally {
      if (mek) mek.fill(0)
    }
  } else {
    if (await isUserLocked(userId)) {
      await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
      throw new ActorAuthError(
        'This account is locked. Unlock it from the app before signing in.',
        423,
        'account_locked',
      )
    }
    if (!existing?.emailVerified) {
      try {
        await db
          .update(user)
          .set({ emailVerified: true, updatedAt: new Date() })
          .where(eq(user.id, userId))
      } catch (error) {
        if (/unique|sqlite_constraint/i.test(error instanceof Error ? error.message : String(error))) {
          await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
          throw new ActorAuthError('That email is already in use.', 409, 'email_in_use')
        }
        throw error
      }
    }
    invalidateUserPlanContext(userId)
  }

  await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
  invalidateUserPlanContext(userId)
  let username: string | null = null
  let pat: Awaited<ReturnType<typeof createTokenForUser>>
  try {
    await ensureUsernameSchema()
    username = await ensureUsernameForUser({ id: userId, email, name })
    pat = await createTokenForUser(userId, {
      name: opts.source === 'mcp' ? 'Actor MCP Key' : created ? 'Actor API Key' : 'CLI Session',
      scopes: [...PAT_SCOPES],
      expiresInDays: 0,
    })
  } catch (error) {
    if (created) await purgeAccountById(userId, email).catch(() => undefined)
    console.error('[actor-auth] email OTP sign in finalization failed', {
      userId,
      message: error instanceof Error ? error.message : String(error),
    })
    throw new ActorAuthError('Could not finish sign in right now. Try again.', 500, 'otp_signin_failed')
  }

  const limits = await actorLimitsForUser(userId)
  const actor = {
    id: userId,
    accountId: userId,
    name,
    email,
    emailVerified: true,
    username,
  }
  return {
    ok: true,
    accountId: userId,
    actor,
    user: actor,
    created,
    isNewAccount: created,
    token: pat.token,
    tokenType: 'Bearer',
    pat,
    email,
    emailVerified: true,
    username,
    limits,
    hint: 'Store the bearer token securely (shown only once). Use Authorization: Bearer <token> for subsequent MCP/API calls.',
    nextSteps: [
      'Use Authorization: Bearer <token> for MCP/API calls. Your account has a personal workspace and managed vault.',
      'Claim or change a username with claim_actor_username / POST /api/v1/auth/username.',
      'Sign in again later with email OTP (send_email_otp + verify_email_otp) or a connected Telegram chat (send_telegram_otp + verify_telegram_otp). There is no password signup; recovery uses email OTP or owner-approved pairing/OAuth.',
      'Upgrade plans with create_billing_checkout / POST /api/v1/billing/checkout, then follow nextAction from get_billing_payment / GET /api/v1/billing/payments/:id until completed. claim_billing_coupon applies fully discounted passes instantly.',
    ],
  }
}

export async function claimActorUsername(
  userId: string,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  enforceThrottle(`actor:username:user:min:${userId}`, 10, 60_000, 'Too many username attempts.')
  try {
    await ensureUsernameSchema()
    const claimed = await claimUsernameForUser(userId, input.username ?? input.handle)
    return {
      ok: true,
      accountId: userId,
      username: claimed.username,
      displayUsername: claimed.displayUsername,
    }
  } catch (error) {
    if (error instanceof UsernameClaimError) {
      throw new ActorAuthError(error.message, error.status, error.code)
    }
    throw error
  }
}

export async function setActorMasterPassword(
  userId: string,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const masterPassRaw =
    readString(input.masterPass) ||
    readString(input.masterPassword) ||
    readString(input.master_password)
  const currentPassRaw =
    readString(input.currentMasterPass) ||
    readString(input.currentMasterPassword) ||
    readString(input.current_master_password)
  const disableManaged = readBool(input.disableManaged) || readBool(input.selfCustodialOnly)
  let masterPass = ''
  try {
    masterPass = validateMasterPassword(masterPassRaw)
  } catch (error) {
    throw new ActorAuthError(
      error instanceof Error ? error.message : 'Invalid master password',
      400,
      'invalid_master_pass',
    )
  }
  const account = (
    await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1)
  ).at(0)
  if (!account) throw new ActorAuthError('Account not found.', 404, 'account_not_found')

  const hadPersonal = await hasPersonalKeychain(userId)
  let mek: Buffer | null = null
  try {
    const managed = await resolveManagedMek(userId)
    if (managed?.mek) {
      mek = managed.mek
    } else if (hadPersonal) {
      if (currentPassRaw) {
        let currentPass = currentPassRaw
        try {
          currentPass = validateMasterPassword(currentPassRaw)
        } catch {
          throw new ActorAuthError('Current master password is invalid.', 401, 'invalid_master_pass')
        }
        mek = await unwrapPersonalPasswordKeychain(userId, currentPass)
      } else {
        mek = await unwrapPersonalPasswordKeychain(userId, masterPass)
      }
      if (!mek) {
        throw new ActorAuthError(
          currentPassRaw
            ? 'Current master password is invalid.'
            : 'Provide currentMasterPass to change the master password on a self-custodial account.',
          currentPassRaw ? 401 : 409,
          currentPassRaw ? 'invalid_master_pass' : 'current_master_pass_required',
        )
      }
    } else {
      const provisioned = await provisionManagedVaultForUser(userId)
      if (provisioned?.mek) mek = provisioned.mek
    }
    if (!mek) {
      throw new ActorAuthError('No vault key is available to wrap. Contact support.', 409, 'keychain_unavailable')
    }
    await upsertPersonalPasswordKeychain(userId, masterPass, mek)
    if (disableManaged) await disableManagedKeys(userId)
  } finally {
    if (mek) mek.fill(0)
  }

  const managedEnabled = await isManagedKeyEnabled(userId)
  const personalKeychain = await hasPersonalKeychain(userId)
  return {
    ok: true,
    accountId: userId,
    keychain: {
      mode: managedEnabled ? 'managed_and_personal' : 'self_custodial',
      managedEnabled,
      personalKeychain,
      masterPasswordSet: personalKeychain,
    },
    recovery: recoveryGuidance({
      accountId: userId,
      hasMasterPass: personalKeychain,
      selfCustodialOnly: !managedEnabled,
    }),
    warning: disableManaged
      ? 'Managed unlock is now disabled. Kylrix cannot recover this account or vault without your master password.'
      : managedEnabled
        ? 'Managed unlock remains enabled alongside your personal master password; it only turns off when you explicitly disable it.'
        : 'Managed unlock stays disabled; your personal master password is now updated.',
  }
}

export async function recoverActor(
  input: Record<string, unknown>,
  opts: { source?: 'api' | 'mcp'; clientKey?: string | null } = {},
): Promise<Record<string, unknown>> {
  const accountId = readString(input.accountId || input.account_id).trim()
  const masterPass = readString(input.masterPass) || readString(input.masterPassword) || readString(input.master_password)
  throttleRecover(opts.clientKey, accountId)
  if (!accountId || !masterPass) {
    throw new ActorAuthError(
      'Provide your accountId and master password to recover access.',
      400,
      'invalid_credentials',
    )
  }
  const badCredentials = () =>
    new ActorAuthError(
      'Invalid account ID or master password. Recovery requires an actor created with a masterPass (or upgraded with set_actor_master_password).',
      401,
      'invalid_credentials',
    )
  const account = (
    await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        username: user.username,
      })
      .from(user)
      .where(eq(user.id, accountId))
      .limit(1)
  ).at(0)
  if (!account) throw badCredentials()
  const mek = await unwrapPersonalPasswordKeychain(account.id, masterPass)
  if (!mek) throw badCredentials()
  mek.fill(0)
  const created = await createTokenForUser(account.id, {
    name: opts.source === 'mcp' ? 'Actor Recovery MCP Key' : 'Actor Recovery Key',
    scopes: [...PAT_SCOPES],
    expiresInDays: 0,
  })
  const limits = await actorLimitsForUser(account.id)
  const verified = Boolean(account.emailVerified)
  return {
    ok: true,
    accountId: account.id,
    actor: {
      id: account.id,
      accountId: account.id,
      name: account.name,
      email: verified ? account.email : null,
      emailVerified: verified,
      username: verified ? account.username : null,
    },
    token: created.token,
    tokenType: 'Bearer',
    pat: created.view,
    limits,
    keychain: {
      managedEnabled: await isManagedKeyEnabled(account.id),
      personalKeychain: true,
    },
    hint: 'The previous token is still valid unless revoked; store this new token securely.',
  }
}

export async function actorProfileForUser(
  userId: string,
): Promise<Record<string, unknown>> {
  const row = (
    await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        username: user.username,
        displayUsername: user.displayUsername,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (!row) throw new ActorAuthError('Account not found.', 404, 'account_not_found')
  const verified = Boolean(row.emailVerified)
  let username = verified ? row.username : null
  if (verified && !username) {
    await ensureUsernameSchema()
    username = await ensureUsernameForUser({
      id: row.id,
      email: row.email,
      name: row.name,
    })
  }
  const limits = await actorLimitsForUser(userId)
  return {
    id: row.id,
    accountId: row.id,
    name: row.name,
    email: verified ? row.email : null,
    emailVerified: verified,
    username: verified ? username : null,
    displayUsername: verified ? (row.displayUsername ?? username) : null,
    limits,
    keychain: {
      managedEnabled: await isManagedKeyEnabled(userId),
      personalKeychain: await hasPersonalKeychain(userId),
    },
  }
}

const TELEGRAM_OTP_PREFIX = 'actor_telegram_otp:'

function telegramOtpIdentifier(email: string): string {
  return `${TELEGRAM_OTP_PREFIX}${sha256Hex(email)}`
}

export async function sendActorTelegramOtp(
  input: Record<string, unknown>,
  opts: { clientKey?: string | null } = {},
): Promise<Record<string, unknown>> {
  const clientIp = String(opts.clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:tg-otp-send:ip:min:${clientIp}`, 5, 60_000, 'Too many Telegram code requests from this IP.')
  enforceThrottle(`actor:tg-otp-send:ip:day:${clientIp}`, 50, 24 * 60 * 60_000, 'Daily Telegram code limit reached for this IP.')

  const email = readString(input.email).trim().toLowerCase()
  if (!isValidEmail(email)) {
    throw new ActorAuthError('A valid email address is required.', 400, 'invalid_email')
  }
  enforceThrottle(`actor:tg-otp-send:email:10m:${email}`, 3, 10 * 60_000, 'Too many Telegram code requests for this address.')
  enforceThrottle(`actor:tg-otp-send:email:day:${email}`, 10, 24 * 60 * 60_000, 'Daily Telegram code limit reached.')

  if (!telegramLoginConfigured()) {
    throw new ActorAuthError('Telegram sign-in is not configured on this deployment. Use email OTP instead.', 503, 'telegram_unavailable')
  }

  const existing = (
    await db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1)
  ).at(0)
  if (!existing) {
    throw new ActorAuthError(
      'No account exists for that email yet. Create one with email OTP first; Telegram OTP is sign-in only.',
      400,
      'account_not_found',
    )
  }
  if (await isUserLocked(existing.id)) {
    throw new ActorAuthError('This account is locked. Unlock it from the app before signing in.', 423, 'account_locked')
  }
  if (!(await hasVerifiedTelegramConnection(existing.id))) {
    throw new ActorAuthError(
      'This account has no verified Telegram connection. Link Telegram in Settings or sign in with email OTP.',
      400,
      'telegram_not_connected',
    )
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const identifier = telegramOtpIdentifier(email)
  const recordId = ulid()
  const now = new Date()
  await db.delete(verification).where(eq(verification.identifier, identifier))
  await db.insert(verification).values({
    id: recordId,
    identifier,
    value: JSON.stringify({
      email,
      hash: emailOtpHash(email, code),
      attempts: 0,
    }),
    expiresAt: new Date(now.getTime() + EMAIL_OTP_TTL_MS),
    createdAt: now,
    updatedAt: now,
  })

  const delivered = await sendTelegramLoginCode(existing.id, code, 'Kylrix sign-in code')
  if (!delivered) {
    await db
      .delete(verification)
      .where(and(eq(verification.id, recordId), eq(verification.identifier, identifier)))
      .catch(() => undefined)
    throw new ActorAuthError(
      'Telegram delivery failed. Make sure Telegram is connected and try again, or use email OTP.',
      503,
      'telegram_delivery_unavailable',
    )
  }

  return {
    ok: true,
    sent: true,
    channel: 'telegram',
    to: 'linked Telegram chat',
    expiresInSeconds: Math.floor(EMAIL_OTP_TTL_MS / 1000),
    hint: 'Call verify_telegram_otp (or POST /api/v1/auth/telegram/verify) with the email and 6-digit code from Telegram. The code is never returned by the API.',
  }
}

export async function verifyActorTelegramOtp(
  input: Record<string, unknown>,
  opts: { clientKey?: string | null; source?: 'api' | 'mcp' | 'internal' } = {},
): Promise<Record<string, unknown>> {
  const clientIp = String(opts.clientKey || 'unknown').slice(0, 128)
  enforceThrottle(`actor:tg-otp-verify:ip:min:${clientIp}`, 10, 60_000, 'Too many verification attempts from this IP.')

  const email = readString(input.email).trim().toLowerCase()
  if (!isValidEmail(email)) {
    throw new ActorAuthError('A valid email address is required.', 400, 'invalid_email')
  }
  enforceThrottle(`actor:tg-otp-verify:email:10m:${email}`, 10, 10 * 60_000, 'Too many verification attempts.')
  const code = readString(input.code).trim()
  if (!/^\d{6}$/.test(code)) {
    throw new ActorAuthError('A 6-digit verification code is required.', 400, 'invalid_code')
  }
  const identifier = telegramOtpIdentifier(email)
  const row = (
    await db
      .select()
      .from(verification)
      .where(eq(verification.identifier, identifier))
      .limit(1)
  ).at(0)
  if (!row) throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  const expiresMs = row.expiresAt instanceof Date ? row.expiresAt.getTime() : new Date(row.expiresAt).getTime()
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }
  let record: { email?: unknown; hash?: unknown; attempts?: unknown } = {}
  try {
    record = JSON.parse(row.value) as typeof record
  } catch {
    record = {}
  }
  const storedEmail = typeof record.email === 'string' ? record.email.trim().toLowerCase() : ''
  const expectedHash = typeof record.hash === 'string' ? record.hash : ''
  const attempts = Number.isFinite(Number(record.attempts)) ? Number(record.attempts) : 0
  if (!storedEmail || !expectedHash || storedEmail !== email) {
    await db.delete(verification).where(eq(verification.id, row.id))
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }
  const actualHash = emailOtpHash(email, code)
  if (!safeHashEqual(actualHash, expectedHash)) {
    const nextAttempts = attempts + 1
    if (nextAttempts >= EMAIL_OTP_MAX_ATTEMPTS) {
      await db.delete(verification).where(eq(verification.id, row.id))
    } else {
      await db
        .update(verification)
        .set({
          value: JSON.stringify({ email, hash: expectedHash, attempts: nextAttempts }),
          updatedAt: new Date(),
        })
        .where(eq(verification.id, row.id))
    }
    throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  }

  const existing = (
    await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        username: user.username,
      })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1)
  ).at(0)
  await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
  if (!existing) throw new ActorAuthError('Invalid or expired verification code.', 400, 'invalid_code')
  if (await isUserLocked(existing.id)) {
    throw new ActorAuthError('This account is locked. Unlock it from the app before signing in.', 423, 'account_locked')
  }

  const userId = existing.id
  const name = existing.name.trim() || email.split('@')[0] || 'Actor'
  const emailVerified = Boolean(existing.emailVerified)
  invalidateUserPlanContext(userId)
  let username: string | null = existing.username ?? null
  let pat: Awaited<ReturnType<typeof createTokenForUser>>
  try {
    await ensureUsernameSchema()
    username = await ensureUsernameForUser({ id: userId, email, name })
    pat = await createTokenForUser(userId, {
      name: opts.source === 'mcp' ? 'Actor MCP Key' : 'CLI Session',
      scopes: [...PAT_SCOPES],
      expiresInDays: 0,
    })
  } catch (error) {
    console.error('[actor-auth] Telegram OTP sign in finalization failed', {
      userId,
      message: error instanceof Error ? error.message : String(error),
    })
    throw new ActorAuthError('Could not finish sign in right now. Try again.', 500, 'otp_signin_failed')
  }

  const limits = await actorLimitsForUser(userId)
  const actor = { id: userId, accountId: userId, name, email, emailVerified, username }
  return {
    ok: true,
    accountId: userId,
    actor,
    user: actor,
    created: false,
    isNewAccount: false,
    channel: 'telegram',
    token: pat.token,
    tokenType: 'Bearer',
    pat,
    email,
    emailVerified,
    username,
    limits,
    hint: 'Store the bearer token securely (shown only once). Use Authorization: Bearer <token> for subsequent MCP/API calls.',
    nextSteps: [
      'Use Authorization: Bearer <token> for MCP/API calls.',
      'Upgrade plans with create_billing_checkout / POST /api/v1/billing/checkout, then follow nextAction from get_billing_payment / GET /api/v1/billing/payments/:id until completed.',
    ],
  }
}
