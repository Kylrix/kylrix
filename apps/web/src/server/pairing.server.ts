import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { eq, inArray, like } from 'drizzle-orm'
import { apiBillingStatus } from './api-v1'
import { auth } from './auth'
import { db } from './db/client'
import { verification } from './db/schema'
import { createTokenForUser, normalizeScopes } from './pats.server'
import type { PatScope } from './pats'
import { isUserLocked } from './account-lock-store'
import { isAuthorizeGateFresh } from './authorize-gate-store'

const PAIRING_EXPIRY_SECONDS = 900
const POLLING_INTERVAL_SECONDS = 5

const USER_IDENTIFIER_PREFIX = 'pairing:user:'
const DEVICE_IDENTIFIER_PREFIX = 'pairing:device:'

// Device pairing is initiated by unauthenticated clients, so the approver must
// never be able to hand out credential-management, provisioning, or billing powers.
const BLOCKED_SCOPES = new Set<PatScope>([
  'pats:read',
  'pats:write',
  'agents:provision',
  'billing:write',
])

type PairingStatus = 'pending' | 'approved' | 'denied' | 'expired'

type PairingRecord = {
  id: string
  deviceCode: string
  userCode: string
  requestedScopes: PatScope[]
  status: PairingStatus
  clientName: string
  clientType: string
  pairingMetadata: PairingMetadata | null
  statusMeta: {
    grantedUserId?: string
    grantedScopes?: PatScope[]
    exchangedAt?: string
    punchPatId?: string
  }
  createdAt: string
  expiresAt: string
  decidedAt?: string
  userId?: string
}

const storeKey = '__kylrix_tanstack_pairing_store__'
const globalStore = globalThis as typeof globalThis & {
  [storeKey]?: {
    byUserCode: Map<string, PairingRecord>
    byDeviceCode: Map<string, PairingRecord>
  }
}
const store =
  globalStore[storeKey] ??
  (globalStore[storeKey] = {
    byUserCode: new Map<string, PairingRecord>(),
    byDeviceCode: new Map<string, PairingRecord>(),
  })

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function normalizeUserCode(input: string): string {
  const clean = input.trim().toUpperCase().replace(/\s+/g, '')
  if (/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`
  }
  return clean
}

function generateHumanUserCode(): string {
  const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
  const bytes = randomBytes(8)
  let first = ''
  let second = ''
  for (let i = 0; i < 4; i++) {
    first += chars[bytes[i] % chars.length]
    second += chars[bytes[i + 4] % chars.length]
  }
  return `${first}-${second}`
}

function sanitizeScopes(raw: unknown): PatScope[] {
  return normalizeScopes(raw).filter((scope) => !BLOCKED_SCOPES.has(scope))
}

function userIdentifier(userCode: string): string {
  return `${USER_IDENTIFIER_PREFIX}${normalizeUserCode(userCode)}`
}

function deviceIdentifier(deviceCode: string): string {
  return `${DEVICE_IDENTIFIER_PREFIX}${deviceCode.trim()}`
}

async function readRecord(identifier: string): Promise<PairingRecord | null> {
  try {
    const row = (
      await db
        .select({ value: verification.value, expiresAt: verification.expiresAt })
        .from(verification)
        .where(eq(verification.identifier, identifier))
        .limit(1)
    ).at(0)
    if (!row) return null
    if (row.expiresAt.getTime() <= Date.now()) {
      await db.delete(verification).where(eq(verification.identifier, identifier)).catch(() => undefined)
      return null
    }
    const parsed: unknown = JSON.parse(row.value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as PairingRecord)
      : null
  } catch {
    return null
  }
}

async function persistRecord(record: PairingRecord): Promise<void> {
  store.byUserCode.set(normalizeUserCode(record.userCode), record)
  store.byDeviceCode.set(record.deviceCode, record)

  const identifiers = [userIdentifier(record.userCode), deviceIdentifier(record.deviceCode)]
  const value = JSON.stringify(record)
  const expiresAt = new Date(record.expiresAt)
  const now = new Date()
  try {
    await db.delete(verification).where(inArray(verification.identifier, identifiers))
    await db.insert(verification).values(
      identifiers.map((identifier, index) => ({
        id: `${record.id}_${index}`,
        identifier,
        value,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })),
    )
  } catch {
    // The in-memory mirror still serves single-instance flows when the
    // verification table is unavailable.
  }
}

function findRecord(userCode: string): PairingRecord | null {
  const normalized = normalizeUserCode(userCode)
  return store.byUserCode.get(normalized) ?? null
}

function isExpired(record: PairingRecord): boolean {
  return new Date(record.expiresAt).getTime() < Date.now()
}

export type PairingMetadata = Record<string, string | number | boolean | null>

function toPairingMetadata(value: unknown): PairingMetadata | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const out: PairingMetadata = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (entry === null || typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') {
      out[key] = entry
    }
  }
  return Object.keys(out).length > 0 ? out : null
}

export type PairingRequestInput = {
  clientName?: string
  clientType?: string
  requestedScopes?: unknown
  pairingMetadata?: unknown
}

export async function requestPairing(input: PairingRequestInput, baseUrl: string) {
  const now = new Date()
  const expiresAt = new Date(now.getTime() + PAIRING_EXPIRY_SECONDS * 1000)
  const userCode = generateHumanUserCode()
  const record: PairingRecord = {
    id: ulid(),
    deviceCode: `dev_${base64url(randomBytes(24))}`,
    userCode,
    requestedScopes: sanitizeScopes(input.requestedScopes),
    status: 'pending',
    clientName: String(input.clientName ?? 'Kylrix Client').trim().slice(0, 120) || 'Kylrix Client',
    clientType: String(input.clientType ?? 'cli').trim().slice(0, 40) || 'cli',
    pairingMetadata: toPairingMetadata(input.pairingMetadata),
    statusMeta: {},
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  }
  await persistRecord(record)

  return {
    id: record.id,
    deviceCode: record.deviceCode,
    userCode: record.userCode,
    verificationUri: `${baseUrl}/pair`,
    verificationUriComplete: `${baseUrl}/pair?code=${encodeURIComponent(record.userCode)}`,
    expiresIn: PAIRING_EXPIRY_SECONDS,
    interval: POLLING_INTERVAL_SECONDS,
    clientName: record.clientName,
    clientType: record.clientType,
    requestedScopes: record.requestedScopes,
    status: 'pending' as const,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  }
}

export type PairingLookupView = {
  id: string
  clientName: string
  clientType: string
  requestedScopes: PatScope[]
  status: PairingStatus
  expiresAt: string
  pairingMetadata: PairingMetadata | null
}

export async function lookupPairingByUserCode(
  userCode: string,
): Promise<PairingLookupView | null> {
  const normalized = normalizeUserCode(userCode)
  const record = (await readRecord(userIdentifier(normalized))) ?? findRecord(normalized)
  if (!record) return null
  if (isExpired(record)) {
    record.status = 'expired'
    await persistRecord(record)
    return null
  }
  return {
    id: record.id,
    clientName: record.clientName,
    clientType: record.clientType,
    requestedScopes: record.requestedScopes,
    status: record.status,
    expiresAt: record.expiresAt,
    pairingMetadata: record.pairingMetadata,
  }
}

export async function decidePairing(params: {
  userCode: string
  userId: string
  action: 'approve' | 'deny'
  grantedScopes?: unknown
  sessionId?: string | null
}): Promise<{ ok: boolean; error?: string; code?: 'authorize_gate_required' }> {
  const normalized = normalizeUserCode(params.userCode)
  const record = (await readRecord(userIdentifier(normalized))) ?? findRecord(normalized)
  if (!record) return { ok: false, error: 'Pairing session not found or expired.' }
  if (record.status !== 'pending') {
    return { ok: false, error: `Pairing session has already been ${record.status}.` }
  }
  if (isExpired(record)) {
    record.status = 'expired'
    await persistRecord(record)
    return { ok: false, error: 'Pairing session has expired.' }
  }

  if (params.action === 'deny') {
    record.status = 'denied'
    record.decidedAt = new Date().toISOString()
    await persistRecord(record)
    return { ok: true }
  }

  if (await isUserLocked(params.userId)) {
    return { ok: false, error: 'This account is locked. Unlock it before approving clients.' }
  }
  // Approval must come from this browser session and its own fresh gate.
  // A bearer token (or any other session's gate) is never enough to hand out
  // a long-lived credential.
  const fresh = params.sessionId
    ? await isAuthorizeGateFresh(params.userId, params.sessionId)
    : false
  if (!fresh) {
    return {
      ok: false,
      code: 'authorize_gate_required',
      error: 'Confirm your identity to authorize this client.',
    }
  }

  if (record.clientType === 'self_hosted_sync') {
    const billing = await apiBillingStatus(params.userId)
    if (!billing.active) {
      return {
        ok: false,
        error:
          'Cloud Sync requires a paid cloud plan. Upgrade the destination cloud account to Pro, ' +
          'or to Teams/Org if this self-hosted instance belongs to an organization, then approve again.',
      }
    }
  }

  const requested = sanitizeScopes(record.requestedScopes)
  const granted = sanitizeScopes(params.grantedScopes)
  const scopes = granted.length > 0 ? granted.filter((scope) => requested.includes(scope)) : requested
  if (scopes.length === 0) {
    return { ok: false, error: 'No acceptable scopes were requested for this pairing session.' }
  }

  record.status = 'approved'
  record.userId = params.userId
  record.statusMeta.grantedScopes = scopes
  record.decidedAt = new Date().toISOString()
  await persistRecord(record)
  return { ok: true }
}

export type PairingExchange =
  | { status: 'authorization_pending' }
  | { status: 'expired'; error: string }
  | { status: 'access_denied'; error: string }
  | { status: 'approved'; token: string; userId: string; scopes: PatScope[] }

const exchangeClaims = new Set<string>()

async function claimPairingExchange(deviceCode: string): Promise<boolean> {
  if (exchangeClaims.has(deviceCode)) return false
  exchangeClaims.add(deviceCode)
  try {
    const now = new Date()
    const inserted = await db
      .insert(verification)
      .values({
        id: `pairclaim_${ulid()}`,
        identifier: `pairing:exchange:${deviceCode}`,
        value: now.toISOString(),
        expiresAt: new Date(now.getTime() + PAIRING_EXPIRY_SECONDS * 1000),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: verification.id })
    return inserted.length > 0
  } catch {
    // Verification storage is degraded; the in-memory claim still holds for
    // this instance, matching the pairing record's own fallback behavior.
    return true
  }
}

export async function exchangePairingDeviceCode(deviceCode: string): Promise<PairingExchange> {
  const clean = deviceCode.trim()
  if (!clean) return { status: 'access_denied', error: 'device_code is required' }

  const record =
    (await readRecord(deviceIdentifier(clean))) ?? store.byDeviceCode.get(clean) ?? null
  if (!record) return { status: 'access_denied', error: 'Invalid pairing session state' }

  if (isExpired(record) || record.status === 'expired') {
    record.status = 'expired'
    await persistRecord(record)
    return { status: 'expired', error: 'Pairing code expired' }
  }
  if (record.status === 'denied') return { status: 'access_denied', error: 'User denied authorization' }
  if (record.status === 'pending') return { status: 'authorization_pending' }

  if (record.statusMeta.exchangedAt) {
    return { status: 'access_denied', error: 'Pairing grant has already been exchanged' }
  }
  const scopes = sanitizeScopes(record.statusMeta.grantedScopes ?? record.requestedScopes)
  if (scopes.length === 0) {
    return { status: 'access_denied', error: 'Pairing grant has no acceptable scopes' }
  }

  const userId = record.userId ?? record.statusMeta.grantedUserId
  if (!userId) return { status: 'access_denied', error: 'Pairing grant has no owner' }
  if (await isUserLocked(userId)) {
    return { status: 'access_denied', error: 'Account is locked' }
  }

  // Atomically claim the one-time grant before minting. Two concurrent
  // exchanges on different instances race here; the verification
  // identifier's primary key decides exactly one winner.
  const claimed = await claimPairingExchange(clean)
  if (!claimed) {
    return { status: 'access_denied', error: 'Pairing grant has already been exchanged' }
  }

  const clientType = record.clientType.trim().toLowerCase()
  const { token, view } = await createTokenForUser(userId, {
    name: `${record.clientName} (Punch Grant)`,
    scopes,
    keyCategory: 'punch_token',
    ...(clientType === 'cli'
      ? {
          firstPartyClient: {
            kind: 'cli',
            clientType,
            clientName: record.clientName,
            pairingId: record.id,
          },
        }
      : {}),
  })

  record.statusMeta.exchangedAt = new Date().toISOString()
  record.statusMeta.punchPatId = view.id
  await persistRecord(record)

  return { status: 'approved', token, userId, scopes }
}

export type PairingPeek = {
  status: 'pending' | 'approved' | 'denied' | 'expired'
  userId?: string
}

// Read-only status check so clients can poll without consuming the one-time
// punch token before the account is actually linked.
export async function peekPairingStatus(deviceCode: string): Promise<PairingPeek> {
  const clean = deviceCode.trim()
  if (!clean) return { status: 'expired' }
  const record = (await readRecord(deviceIdentifier(clean))) ?? store.byDeviceCode.get(clean) ?? null
  if (!record) return { status: 'expired' }
  if (isExpired(record) || record.status === 'expired') {
    record.status = 'expired'
    await persistRecord(record)
    return { status: 'expired' }
  }
  if (record.status === 'denied') return { status: 'denied' }
  if (record.status === 'pending') return { status: 'pending' }
  return { status: 'approved', userId: record.userId ?? record.statusMeta.grantedUserId }
}

export const __serverFn_verifyPairing_validator = (input: { code: string }) => ({ code: String(input.code) })
export const __serverFn_verifyPairing_handler = async ({ data }: { data: ReturnType<typeof __serverFn_verifyPairing_validator> }) => {
    return lookupPairingByUserCode(data.code)
  }
export const verifyPairing = createServerFn({ method: 'GET' }).validator(__serverFn_verifyPairing_validator).handler(__serverFn_verifyPairing_handler)

export const __serverFn_approvePairing_validator = (input: { code: string; action: string; grantedScopes?: string[] }) => ({
    code: String(input.code),
    action: input.action === 'deny' ? ('deny' as const) : ('approve' as const),
    grantedScopes: Array.isArray(input.grantedScopes) ? input.grantedScopes : undefined,
  })
export const __serverFn_approvePairing_handler = async ({ data }: { data: ReturnType<typeof __serverFn_approvePairing_validator> }) => {
    const session = await auth.api
      .getSession({ headers: getRequestHeaders() })
      .catch(() => null)
    if (!session) throw new Error('Sign in on this browser to authorize this client.')
    const result = await decidePairing({
      userCode: data.code,
      userId: session.user.id,
      action: data.action,
      grantedScopes: data.grantedScopes,
      sessionId: session.session.id,
    })
    if (!result.ok) throw new Error(result.error)
    return { ok: true, action: data.action }
  }
export const approvePairing = createServerFn({ method: 'POST' }).validator(__serverFn_approvePairing_validator).handler(__serverFn_approvePairing_handler)


export async function invalidatePairingsForUser(userId: string): Promise<void> {
  if (!userId) return
  const now = new Date().toISOString()
  for (const record of new Set(store.byDeviceCode.values())) {
    if (record.userId === userId || record.statusMeta.grantedUserId === userId) {
      record.status = 'denied'
      record.decidedAt = now
      await persistRecord(record)
    }
  }
  try {
    const rows = await db
      .select({ identifier: verification.identifier, value: verification.value })
      .from(verification)
      .where(like(verification.identifier, 'pairing:%'))
    for (const row of rows) {
      let parsed: unknown
      try {
        parsed = JSON.parse(row.value)
      } catch {
        continue
      }
      if (!parsed || typeof parsed !== 'object') continue
      const record = parsed as PairingRecord
      if (
        record.userId !== userId &&
        record.statusMeta.grantedUserId !== userId
      ) {
        continue
      }
      record.status = 'denied'
      record.decidedAt = now
      await db
        .update(verification)
        .set({ value: JSON.stringify(record), updatedAt: new Date() })
        .where(eq(verification.identifier, row.identifier))
    }
  } catch {
    // In-memory invalidation still applies for the active instance.
  }
}
