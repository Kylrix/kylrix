import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders, setCookie } from '@tanstack/react-start/server'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { auth } from './auth'
import { db } from './db/client'
import { keychain, passkey, user, verification } from './db/schema'
import {
  parsePasskeyMeta,
  resolvePasskeyRpId
  
} from '../lib/passkey-webauthn-options'
import type {PasskeySummary} from '../lib/passkey-webauthn-options';

type KeychainRow = typeof keychain.$inferSelect
type BetterAuthPasskeyRow = typeof passkey.$inferSelect

const CHALLENGE_TTL_MS = 5 * 60 * 1000
const CHALLENGE_IDENTIFIER = 'passkey-login-challenge'

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function passkeySecret(): string {
  const configured = process.env.BETTER_AUTH_SECRET || process.env.APPWRITE_API
  if (configured) return configured
  if (process.env.NODE_ENV === 'production') {
    throw new Error('A challenge signing secret must be configured in production')
  }
  return 'secret-key-fallback-dev-only'
}

function requestHost(): string {
  try {
    const headers = getRequestHeaders()
    const host = headers.get('host') || headers.get('x-forwarded-host') || ''
    const first = host.split(',')[0]?.trim().toLowerCase() || ''
    if (!first || first.length > 253 || /[\s/@\\?#]/.test(first)) return ''
    try {
      return new URL(`https://${first}`).host
    } catch {
      return ''
    }
  } catch {
    return ''
  }
}

function resolveOrigin(): { rpID: string; origin: string } {
  const host = requestHost() || 'localhost'
  const hostname = host.startsWith('[')
    ? host.slice(1, host.indexOf(']'))
    : host.split(':')[0]
  const rpID = resolvePasskeyRpId(hostname || 'localhost')
  const protocol = hostname === 'localhost' || hostname.startsWith('127.') ? 'http' : 'https'
  return { rpID, origin: `${protocol}://${host}` }
}

function createChallengeToken(challenge: string, expiresAt: number): string {
  const payload = JSON.stringify({ c: challenge, e: expiresAt })
  const payloadB64 = Buffer.from(payload).toString('base64url')
  const sig = createHmac('sha256', passkeySecret()).update(payloadB64).digest('base64url')
  return `${payloadB64}.${sig}`
}

function verifyChallengeToken(
  challengeToken: string,
): { valid: boolean; challenge?: string; expiresAt?: number; expired?: boolean } {
  const parts = challengeToken.split('.')
  if (parts.length !== 2) return { valid: false }
  const [payloadB64, sig] = parts
  if (!payloadB64 || !sig) return { valid: false }

  let secret: string
  try {
    secret = passkeySecret()
  } catch {
    return { valid: false }
  }

  const expectedSig = createHmac('sha256', secret).update(payloadB64).digest('base64url')
  const sigHash = createHash('sha256').update(sig).digest()
  const expectedHash = createHash('sha256').update(expectedSig).digest()
  if (!timingSafeEqual(sigHash, expectedHash)) return { valid: false }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as { c?: unknown; e?: unknown }
    const expiresAt = Number(payload.e)
    if (typeof payload.c !== 'string' || !payload.c || !Number.isFinite(expiresAt)) {
      return { valid: false }
    }
    if (Date.now() > expiresAt) return { valid: false, expired: true }
    return { valid: true, challenge: payload.c, expiresAt }
  } catch {
    return { valid: false }
  }
}

async function burnChallenge(
  challengeToken: string,
  challenge: string,
  expiresAt: number,
): Promise<boolean> {
  try {
    const id = `pkchal_${createHash('sha256').update(challengeToken).digest('hex')}`
    const consumed = await db
      .insert(verification)
      .values({
        id,
        identifier: CHALLENGE_IDENTIFIER,
        value: challenge,
        expiresAt: new Date(expiresAt),
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: verification.id })
    return consumed.length > 0
  } catch {
    return false
  }
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const normalized = email.trim().toLowerCase()
  if (!normalized) return null
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = ${normalized}`)
    .limit(1)
  return rows[0]?.id ?? null
}

function parseObjectJson(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return {}
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return {}
    }
    return {}
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) }
  }
  return {}
}

function updateKeychainPasskeyMetadata(
  row: KeychainRow,
  patch: { name?: string; authPasskey?: boolean; counter?: number },
): { nonce: string; metadata: string; updatedAt: string } {
  const rawMeta = parseObjectJson(row.metadata)
  const params = parseObjectJson(rawMeta.params ?? row.nonce ?? null)
  if (patch.name !== undefined) {
    rawMeta.name = patch.name
    params.name = patch.name
  }
  if (patch.authPasskey !== undefined) {
    rawMeta.authPasskey = patch.authPasskey
    params.authPasskey = patch.authPasskey
  }
  if (patch.counter !== undefined) {
    rawMeta.counter = patch.counter
    params.counter = patch.counter
  }
  const paramsJson = JSON.stringify(params)
  rawMeta.params = paramsJson
  return {
    nonce: paramsJson,
    metadata: JSON.stringify(rawMeta),
    updatedAt: new Date().toISOString(),
  }
}

function parseTransportList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

async function mirrorPasskeyIntoBetterAuth(
  entry: {
    userId: string
    credentialId: string
    publicKey: string
    counter: number
    name?: string | null
    deviceType?: string | null
    backedUp?: boolean
    transports?: string[]
    aaguid?: string | null
  },
  options?: { updateMetadata?: boolean },
): Promise<string> {
  const existing = await db
    .select({ id: passkey.id, userId: passkey.userId })
    .from(passkey)
    .where(eq(passkey.credentialID, entry.credentialId))
    .limit(1)

  if (existing.length > 0) {
    if (existing[0].userId !== entry.userId) {
      throw new Error('This passkey is already linked to another account.')
    }
    if (options?.updateMetadata) {
      await db
        .update(passkey)
        .set({
          name: entry.name?.trim() || null,
          publicKey: entry.publicKey,
          counter: entry.counter,
          deviceType: entry.deviceType || 'singleDevice',
          backedUp: entry.backedUp ?? false,
          transports: (entry.transports || []).join(','),
          aaguid: entry.aaguid || null,
        })
        .where(eq(passkey.id, existing[0].id))
    } else {
      await db
        .update(passkey)
        .set({ counter: entry.counter })
        .where(eq(passkey.id, existing[0].id))
    }
    return existing[0].id
  }

  const id = crypto.randomUUID()
  await db
    .insert(passkey)
    .values({
      id,
      name: entry.name?.trim() || null,
      publicKey: entry.publicKey,
      userId: entry.userId,
      credentialID: entry.credentialId,
      counter: entry.counter,
      deviceType: entry.deviceType || 'singleDevice',
      backedUp: entry.backedUp ?? false,
      transports: (entry.transports || []).join(','),
      createdAt: new Date(),
      aaguid: entry.aaguid || null,
    })
    .onConflictDoNothing()
  return id
}

function isoFromUnknown(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString()
  if (typeof value === 'string' && value.trim()) return value.trim()
  return null
}

export const listPasskeys = createServerFn({ method: 'GET' }).handler(
  async (): Promise<PasskeySummary[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const [keychainRows, baRows] = await Promise.all([
      db
        .select()
        .from(keychain)
        .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey'))),
      db.select().from(passkey).where(eq(passkey.userId, userId)),
    ])

    const baByCredential = new Map<string, BetterAuthPasskeyRow>()
    for (const row of baRows) {
      if (row.credentialID) baByCredential.set(row.credentialID, row)
    }

    const summaries = new Map<string, PasskeySummary>()
    for (const row of keychainRows) {
      const parsed = parsePasskeyMeta(row)
      if (!parsed.credentialId) continue
      const credentialId = parsed.credentialId
      const ba = baByCredential.get(credentialId)
      const baTransports = parseTransportList(ba?.transports)
      const transports =
        parsed.transports.length > 0 ? parsed.transports : baTransports
      const createdAt =
        parsed.created ??
        isoFromUnknown(row.createdAt) ??
        (ba ? isoFromUnknown(ba.createdAt) : null)
      summaries.set(credentialId, {
        credentialId,
        keychainId: row.id,
        betterAuthId: ba?.id ?? null,
        name: parsed.name ?? ba?.name ?? null,
        transports,
        authPasskey: parsed.authPasskey,
        hasVaultKey: true,
        hasLogin: parsed.authPasskey,
        rpId: parsed.rpId,
        prf: parsed.prf,
        counter: Math.max(parsed.counter, Number(ba?.counter) || 0),
        deviceType: parsed.deviceType ?? ba?.deviceType ?? null,
        backedUp: parsed.backedUp ?? ba?.backedUp ?? null,
        aaguid: parsed.aaguid ?? ba?.aaguid ?? null,
        createdAt,
      })
    }

    for (const row of baRows) {
      if (!row.credentialID || summaries.has(row.credentialID)) continue
      summaries.set(row.credentialID, {
        credentialId: row.credentialID,
        keychainId: null,
        betterAuthId: row.id,
        name: row.name ?? null,
        transports: parseTransportList(row.transports),
        authPasskey: true,
        hasVaultKey: false,
        hasLogin: true,
        rpId: null,
        prf: false,
        counter: Number(row.counter) || 0,
        deviceType: row.deviceType,
        backedUp: row.backedUp,
        aaguid: row.aaguid ?? null,
        createdAt: isoFromUnknown(row.createdAt),
      })
    }

    return Array.from(summaries.values()).sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0)
    })
  },
)

export type RegisterPasskeyInput = {
  registrationResponse: Record<string, unknown>
  expectedChallenge: string
  hostname?: string
  hostHeader?: string
  name: string
  useForLogin: boolean
  wrappedKey: string
  prf?: boolean
}

export const registerPasskey = createServerFn({ method: 'POST' })
  .validator((input: RegisterPasskeyInput) => ({
    registrationResponse:
      typeof input.registrationResponse === 'object' &&
      !Array.isArray(input.registrationResponse)
        ? input.registrationResponse
        : null,
    expectedChallenge:
      typeof input.expectedChallenge === 'string' ? input.expectedChallenge.trim() : '',
    hostname: typeof input.hostname === 'string' ? input.hostname.trim() : '',
    hostHeader: typeof input.hostHeader === 'string' ? input.hostHeader.trim() : '',
    name: typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '',
    useForLogin: input.useForLogin !== false,
    wrappedKey: typeof input.wrappedKey === 'string' ? input.wrappedKey.trim() : '',
    prf: input.prf === true,
  }))
  .handler(
    async ({
      data,
    }): Promise<{
      success: true
      credentialId: string
      publicKey: string
      counter: number
      deviceType: string
      backedUp: boolean
      aaguid: string | null
      transports: string[]
      authPasskey: boolean
    }> => {
      const userId = await currentUserId()
      if (!userId) throw new Error('You must be signed in to add a passkey.')
      if (!data.registrationResponse) throw new Error('Invalid passkey registration response.')
      if (!data.expectedChallenge) throw new Error('Missing passkey registration challenge.')
      if (!data.name) throw new Error('Give the passkey a name.')
      if (!data.wrappedKey) throw new Error('Missing vault key wrap for this passkey.')

      let wrappedBytes: Buffer
      try {
        const normalized = data.wrappedKey.replace(/-/g, '+').replace(/_/g, '/')
        wrappedBytes = Buffer.from(normalized, 'base64')
      } catch {
        throw new Error('Vault key wrap for this passkey is invalid.')
      }
      if (wrappedBytes.length <= 28 || wrappedBytes.length > 512) {
        throw new Error('Vault key wrap for this passkey is invalid.')
      }
      const wrappedKey = wrappedBytes.toString('base64')

      const { rpID, origin } = resolveOrigin()

      let verificationResult: Awaited<ReturnType<typeof verifyRegistrationResponse>>
      try {
        verificationResult = await verifyRegistrationResponse({
          response: data.registrationResponse as unknown as Parameters<
            typeof verifyRegistrationResponse
          >[0]['response'],
          expectedChallenge: data.expectedChallenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
        })
      } catch (error) {
        throw new Error(
          error instanceof Error ? error.message : 'Passkey registration could not be verified.',
        )
      }

      if (!verificationResult.verified) {
        throw new Error('Passkey registration could not be verified.')
      }

      const regInfo = verificationResult.registrationInfo as unknown as {
        credential?: { id?: string; publicKey?: Uint8Array; counter?: number }
        credentialPublicKey?: Uint8Array
        credentialDeviceType?: string
        credentialBackedUp?: boolean
        aaguid?: string
      }
      const credential = regInfo.credential || {}
      const credentialPublicKey = credential.publicKey || regInfo.credentialPublicKey
      if (!credentialPublicKey || credentialPublicKey.length === 0) {
        throw new Error('Registration returned empty public key.')
      }

      const publicKey = Buffer.from(credentialPublicKey).toString('base64')
      const counter = Number(credential.counter ?? 0) || 0
      const deviceType =
        typeof regInfo.credentialDeviceType === 'string' && regInfo.credentialDeviceType
          ? regInfo.credentialDeviceType
          : 'singleDevice'
      const backedUp = Boolean(regInfo.credentialBackedUp)
      const aaguid = typeof regInfo.aaguid === 'string' && regInfo.aaguid ? regInfo.aaguid : null
      const responsePayload = data.registrationResponse as {
        id?: unknown
        response?: { transports?: unknown }
      }
      const rawCredentialId =
        typeof responsePayload.id === 'string' && responsePayload.id.trim()
          ? responsePayload.id.trim()
          : typeof credential.id === 'string' && credential.id.trim()
            ? credential.id.trim()
            : ''
      if (!rawCredentialId) throw new Error('Registration returned no credential id.')
      const credentialId = rawCredentialId
      const transports = parseTransportList(responsePayload.response?.transports)

      const existingKeychainRows = await db
        .select()
        .from(keychain)
        .where(eq(keychain.type, 'passkey'))
      for (const row of existingKeychainRows) {
        if (parsePasskeyMeta(row).credentialId === credentialId) {
          throw new Error('This passkey is already registered.')
        }
      }

      const existingBaRows = await db
        .select()
        .from(passkey)
        .where(eq(passkey.credentialID, credentialId))
      const otherAccountRow = existingBaRows.find((row) => row.userId !== userId)
      if (otherAccountRow) {
        throw new Error('This passkey is already registered.')
      }

      const now = new Date().toISOString()
      const keychainId = crypto.randomUUID()
      const useForLogin = data.useForLogin
      const paramsJson = JSON.stringify({
        name: data.name,
        publicKey,
        counter,
        transports,
        created: now,
        rpId: rpID,
        prf: data.prf === true,
        authPasskey: useForLogin,
        deviceType,
        backedUp,
        aaguid,
      })
      const metadata = JSON.stringify({
        credentialId,
        publicKey,
        counter,
        transports,
        name: data.name,
        rpId: rpID,
        prf: data.prf === true,
        authPasskey: useForLogin,
        authPass: false,
        isBackup: false,
        created: now,
        deviceType,
        backedUp,
        aaguid,
        params: paramsJson,
      })

      try {
        await db.insert(keychain).values({
          id: keychainId,
          userId,
          account: 'passkey',
          type: 'passkey',
          encryptedPayload: wrappedKey,
          nonce: paramsJson,
          metadata,
          createdAt: now,
          updatedAt: now,
        })
      } catch {
        throw new Error('Could not save the passkey. Please try again.')
      }

      if (useForLogin) {
        try {
          await mirrorPasskeyIntoBetterAuth(
            {
              userId,
              credentialId,
              publicKey,
              counter,
              name: data.name,
              deviceType,
              backedUp,
              transports,
              aaguid,
            },
            { updateMetadata: true },
          )
        } catch (error) {
          await db.delete(keychain).where(eq(keychain.id, keychainId)).catch(() => {})
          const message =
            error instanceof Error && error.message.includes('another account')
              ? error.message
              : 'Could not enable sign in for this passkey. Please try again.'
          throw new Error(message)
        }
      } else if (existingBaRows.length > 0) {
        await db
          .delete(passkey)
          .where(and(eq(passkey.userId, userId), eq(passkey.credentialID, credentialId)))
          .catch(() => {})
      }

      return {
        success: true,
        credentialId,
        publicKey,
        counter,
        deviceType,
        backedUp,
        aaguid,
        transports,
        authPasskey: useForLogin,
      }
    },
  )

export type UpdatePasskeyInput = {
  credentialId: string
  name?: string
  authPasskey?: boolean
}

export const updatePasskey = createServerFn({ method: 'POST' })
  .validator((input: UpdatePasskeyInput) => ({
    credentialId: typeof input.credentialId === 'string' ? input.credentialId.trim() : '',
    name:
      typeof input.name === 'string' && input.name.trim()
        ? input.name.trim().slice(0, 80)
        : undefined,
    authPasskey: typeof input.authPasskey === 'boolean' ? input.authPasskey : undefined,
  }))
  .handler(async ({ data }): Promise<{ success: true }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Unauthorized')
    if (!data.credentialId) throw new Error('Missing passkey credential.')
    if (data.name === undefined && data.authPasskey === undefined) {
      throw new Error('Nothing to update for this passkey.')
    }

    const [keychainRows, baRows] = await Promise.all([
      db
        .select()
        .from(keychain)
        .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey'))),
      db
        .select()
        .from(passkey)
        .where(and(eq(passkey.userId, userId), eq(passkey.credentialID, data.credentialId))),
    ])

    const keychainRow =
      keychainRows.find((row) => parsePasskeyMeta(row).credentialId === data.credentialId) ??
      null
    if (!keychainRow && baRows.length === 0) {
      throw new Error('Passkey not found.')
    }

    if (data.name !== undefined) {
      const name = data.name
      if (keychainRow) {
        const oldFields = {
          nonce: keychainRow.nonce,
          metadata: keychainRow.metadata,
          updatedAt: keychainRow.updatedAt,
        }
        const nextFields = updateKeychainPasskeyMetadata(keychainRow, { name })
        await db
          .update(keychain)
          .set(nextFields)
          .where(and(eq(keychain.id, keychainRow.id), eq(keychain.userId, userId)))
        keychainRow.nonce = nextFields.nonce
        keychainRow.metadata = nextFields.metadata
        keychainRow.updatedAt = nextFields.updatedAt
        try {
          await db
            .update(passkey)
            .set({ name })
            .where(
              and(eq(passkey.userId, userId), eq(passkey.credentialID, data.credentialId)),
            )
        } catch {
          await db
            .update(keychain)
            .set(oldFields as typeof keychain.$inferInsert)
            .where(eq(keychain.id, keychainRow.id))
            .catch(() => {})
          throw new Error('Could not rename the passkey. Please try again.')
        }
      } else {
        await db
          .update(passkey)
          .set({ name })
          .where(and(eq(passkey.userId, userId), eq(passkey.credentialID, data.credentialId)))
      }
    }

    if (data.authPasskey !== undefined) {
      const enabled = data.authPasskey
      if (keychainRow) {
        const parsed = parsePasskeyMeta(keychainRow)
        const oldFields = {
          nonce: keychainRow.nonce,
          metadata: keychainRow.metadata,
          updatedAt: keychainRow.updatedAt,
        }
        const nextFields = updateKeychainPasskeyMetadata(keychainRow, { authPasskey: enabled })
        await db
          .update(keychain)
          .set(nextFields)
          .where(and(eq(keychain.id, keychainRow.id), eq(keychain.userId, userId)))

        if (enabled) {
          if (!parsed.publicKey) {
            await db
              .update(keychain)
              .set(oldFields as typeof keychain.$inferInsert)
              .where(eq(keychain.id, keychainRow.id))
              .catch(() => {})
            throw new Error('This passkey is missing its public key. Please add it again.')
          }
          try {
            await mirrorPasskeyIntoBetterAuth(
              {
                userId,
                credentialId: parsed.credentialId || data.credentialId,
                publicKey: parsed.publicKey,
                counter: Math.max(
                  parsed.counter,
                  ...baRows.map((row) => Number(row.counter) || 0),
                ),
                name: parsed.name,
                deviceType: parsed.deviceType,
                backedUp: parsed.backedUp ?? undefined,
                transports: parsed.transports,
                aaguid: parsed.aaguid,
              },
              { updateMetadata: true },
            )
          } catch (error) {
            await db
              .update(keychain)
              .set(oldFields as typeof keychain.$inferInsert)
              .where(eq(keychain.id, keychainRow.id))
              .catch(() => {})
            const message =
              error instanceof Error && error.message.includes('another account')
                ? error.message
                : 'Could not enable sign in for this passkey. Please try again.'
            throw new Error(message)
          }
        } else {
          try {
            await db
              .delete(passkey)
              .where(
                and(eq(passkey.userId, userId), eq(passkey.credentialID, data.credentialId)),
              )
          } catch {
            await db
              .update(keychain)
              .set(oldFields as typeof keychain.$inferInsert)
              .where(eq(keychain.id, keychainRow.id))
              .catch(() => {})
            throw new Error('Could not update sign in for this passkey. Please try again.')
          }
        }
      } else if (!enabled) {
        await db
          .delete(passkey)
          .where(and(eq(passkey.userId, userId), eq(passkey.credentialID, data.credentialId)))
      }
    }

    return { success: true }
  })

export type DeletePasskeyInput = {
  credentialId?: string
  keychainId?: string
}

export const deletePasskey = createServerFn({ method: 'POST' })
  .validator((input: DeletePasskeyInput) => ({
    credentialId: typeof input.credentialId === 'string' ? input.credentialId.trim() : '',
    keychainId: typeof input.keychainId === 'string' ? input.keychainId.trim() : '',
  }))
  .handler(async ({ data }): Promise<{ success: true }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Unauthorized')
    if (!data.credentialId && !data.keychainId) {
      throw new Error('Missing passkey identifier.')
    }

    const keychainRows = await db
      .select()
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey')))

    const matchedRows = keychainRows.filter((row) => {
      if (data.keychainId && row.id === data.keychainId) return true
      if (data.credentialId && parsePasskeyMeta(row).credentialId === data.credentialId) {
        return true
      }
      return false
    })

    const credentialIds = new Set<string>()
    if (data.credentialId) credentialIds.add(data.credentialId)
    for (const row of matchedRows) {
      const parsed = parsePasskeyMeta(row)
      if (parsed.credentialId) credentialIds.add(parsed.credentialId)
    }

    const rowIds = matchedRows.map((row) => row.id)
    if (rowIds.length > 0) {
      await db
        .delete(keychain)
        .where(and(eq(keychain.userId, userId), inArray(keychain.id, rowIds)))
    }

    if (credentialIds.size > 0) {
      await db
        .delete(passkey)
        .where(
          and(
            eq(passkey.userId, userId),
            inArray(passkey.credentialID, Array.from(credentialIds)),
          ),
        )
    }

    return { success: true }
  })

export const getPasskeyLoginStrategy = createServerFn({ method: 'POST' })
  .validator((input: Record<string, never> | undefined) => input ?? {})
  .handler(
    async (): Promise<{
      success: boolean
      native: boolean
      eligibleCount: number
      unmirroredCount: number
    }> => {
      try {
        const keychainRows = await db
          .select({
            account: keychain.account,
            metadata: keychain.metadata,
            nonce: keychain.nonce,
          })
          .from(keychain)
          .where(eq(keychain.type, 'passkey'))

        const credentialLoginState = new Map<string, boolean>()
        for (const row of keychainRows) {
          const parsed = parsePasskeyMeta(row)
          if (!parsed.credentialId) continue
          const previous = credentialLoginState.get(parsed.credentialId) ?? false
          credentialLoginState.set(parsed.credentialId, previous || parsed.authPasskey)
        }

        const eligible = new Set<string>()
        const disabled = new Set<string>()
        for (const [credentialId, canLogin] of credentialLoginState) {
          if (canLogin) eligible.add(credentialId)
          else disabled.add(credentialId)
        }

        const passkeyRows = await db
          .select({ credentialID: passkey.credentialID })
          .from(passkey)
        const mirrored = new Set(
          passkeyRows.map((row) => row.credentialID).filter((id): id is string => Boolean(id)),
        )
        const baLoginCapable = new Set(
          Array.from(mirrored).filter((credentialId) => !disabled.has(credentialId)),
        )
        const unmirrored = Array.from(eligible).filter(
          (credentialId) => !mirrored.has(credentialId),
        )
        const loginCapable = new Set<string>([...eligible, ...baLoginCapable])
        const native = unmirrored.length === 0 && loginCapable.size > 0

        return {
          success: true,
          native,
          eligibleCount: loginCapable.size,
          unmirroredCount: unmirrored.length,
        }
      } catch (error) {
        console.warn(
          '[passkeys] Passkey strategy lookup failed:',
          error instanceof Error ? error.message : error,
        )
        return { success: false, native: false, eligibleCount: 0, unmirroredCount: 0 }
      }
    },
  )

export type PasskeyLoginOptionsInput = {
  email?: string
  hostname?: string
  hostHeader?: string
}

export const getPasskeyLoginOptions = createServerFn({ method: 'POST' })
  .validator((input: PasskeyLoginOptionsInput | undefined) => ({
    email: typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '',
    hostname: typeof input?.hostname === 'string' ? input.hostname.trim() : '',
    hostHeader: typeof input?.hostHeader === 'string' ? input.hostHeader.trim() : '',
  }))
  .handler(
    async ({
      data,
    }): Promise<
      | {
          success: true
          options: Record<string, unknown>
          challengeToken: string
        }
      | { success: false; error: string }
    > => {
      try {
        let allowCredentials: { id: string; type: 'public-key' }[] = []

        if (data.email) {
          const userId = await findUserIdByEmail(data.email)
          if (userId) {
            const keychainRows = await db
              .select({
                account: keychain.account,
                metadata: keychain.metadata,
                nonce: keychain.nonce,
              })
              .from(keychain)
              .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey')))
            const parsedRows = keychainRows.map(parsePasskeyMeta)
            const disabled = new Set(
              parsedRows
                .filter((meta) => !meta.authPasskey && meta.credentialId)
                .map((meta) => meta.credentialId as string),
            )
            const allowed = new Set<string>()
            for (const meta of parsedRows) {
              if (meta.authPasskey && meta.credentialId) allowed.add(meta.credentialId)
            }
            const baRows = await db
              .select({ credentialID: passkey.credentialID })
              .from(passkey)
              .where(eq(passkey.userId, userId))
            for (const row of baRows) {
              if (row.credentialID && !disabled.has(row.credentialID)) {
                allowed.add(row.credentialID)
              }
            }
            allowCredentials = Array.from(allowed).map((id) => ({
              id,
              type: 'public-key' as const,
            }))
          }
        }

        const { rpID } = resolveOrigin()
        const options = await generateAuthenticationOptions({
          rpID,
          allowCredentials,
          userVerification: 'preferred',
        })

        const expiresAt = Date.now() + CHALLENGE_TTL_MS
        const challengeToken = createChallengeToken(options.challenge, expiresAt)

        return {
          success: true,
          options: JSON.parse(JSON.stringify(options)) as Record<string, unknown>,
          challengeToken,
        }
      } catch (error) {
        console.error(
          'Error generating passkey login options:',
          error instanceof Error ? error.message : error,
        )
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Could not start passkey sign in.',
        }
      }
    },
  )

export type VerifyPasskeyLoginInput = {
  authResp: Record<string, unknown>
  challengeToken: string
  hostname?: string
  hostHeader?: string
}

export const verifyPasskeyLogin = createServerFn({ method: 'POST' })
  .validator((input: VerifyPasskeyLoginInput) => ({
    authResp:
      typeof input.authResp === 'object' &&
      !Array.isArray(input.authResp)
        ? input.authResp
        : null,
    challengeToken:
      typeof input.challengeToken === 'string' ? input.challengeToken.trim() : '',
    hostname: typeof input.hostname === 'string' ? input.hostname.trim() : '',
    hostHeader: typeof input.hostHeader === 'string' ? input.hostHeader.trim() : '',
  }))
  .handler(
    async ({
      data,
    }): Promise<
      | {
          success: true
          verified: true
          userId: string
          wrappedKey: string
          fallbackSeed: string
        }
      | { success: false; error: string }
    > => {
      try {
        if (!data.authResp) return { success: false, error: 'Invalid passkey response.' }
        const authRespId =
          typeof data.authResp.id === 'string' ? data.authResp.id.trim() : ''
        if (!authRespId) return { success: false, error: 'Credential not found.' }
        if (!data.challengeToken) {
          return { success: false, error: 'Invalid challenge token.' }
        }

        const keychainRows = await db
          .select()
          .from(keychain)
          .where(eq(keychain.type, 'passkey'))
        let keychainRow: KeychainRow | null = null
        let parsed: ReturnType<typeof parsePasskeyMeta> | null = null
        for (const row of keychainRows) {
          const meta = parsePasskeyMeta(row)
          if (meta.credentialId && meta.credentialId === authRespId) {
            keychainRow = row
            parsed = meta
            break
          }
        }

        let baOnlyRow: BetterAuthPasskeyRow | null = null
        if (!keychainRow) {
          const baMatches = await db
            .select()
            .from(passkey)
            .where(eq(passkey.credentialID, authRespId))
            .limit(1)
          baOnlyRow = baMatches.at(0) ?? null
          if (!baOnlyRow) return { success: false, error: 'Credential not found.' }
        }

        let credentialOwnerId: string
        let credentialId: string
        let publicKeyBase64: string
        let storedCounter: number
        let transports: string[]

        if (keychainRow && parsed) {
          if (!parsed.credentialId) {
            return { success: false, error: 'Credential not found.' }
          }
          if (!parsed.authPasskey) {
            return { success: false, error: 'This passkey is not authorized for login.' }
          }
          if (!parsed.publicKey) {
            return {
              success: false,
              error: 'This passkey is missing its public key. Please add it again.',
            }
          }
          credentialOwnerId = keychainRow.userId
          credentialId = parsed.credentialId
          publicKeyBase64 = parsed.publicKey
          storedCounter = parsed.counter
          transports = parsed.transports
          try {
            const mirroredCounter = await db
              .select({ counter: passkey.counter })
              .from(passkey)
              .where(eq(passkey.credentialID, credentialId))
              .limit(1)
            if (mirroredCounter.length > 0) {
              storedCounter = Math.max(
                storedCounter,
                Number(mirroredCounter[0].counter) || 0,
              )
            }
          } catch {
            /* use keychain counter */
          }
        } else if (baOnlyRow) {
          credentialOwnerId = baOnlyRow.userId
          credentialId = baOnlyRow.credentialID
          publicKeyBase64 = baOnlyRow.publicKey
          storedCounter = Number(baOnlyRow.counter) || 0
          transports = parseTransportList(baOnlyRow.transports)
        } else {
          return { success: false, error: 'Credential not found.' }
        }

        const publicKeyBytes = Buffer.from(publicKeyBase64, 'base64')
        if (publicKeyBytes.length === 0) {
          return {
            success: false,
            error: 'This passkey is missing its public key. Please add it again.',
          }
        }

        const challengeCheck = verifyChallengeToken(data.challengeToken)
        if (!challengeCheck.valid || !challengeCheck.challenge) {
          return {
            success: false,
            error: challengeCheck.expired
              ? 'Login session expired. Please retry.'
              : 'Invalid challenge token.',
          }
        }

        const consumed = await burnChallenge(
          data.challengeToken,
          challengeCheck.challenge,
          challengeCheck.expiresAt || Date.now() + CHALLENGE_TTL_MS,
        )
        if (!consumed) {
          return {
            success: false,
            error: 'This passkey challenge was already used. Please retry.',
          }
        }

        const { rpID, origin } = resolveOrigin()
        let verificationResult: Awaited<ReturnType<typeof verifyAuthenticationResponse>>
        try {
          verificationResult = await verifyAuthenticationResponse({
            response: data.authResp as unknown as Parameters<
              typeof verifyAuthenticationResponse
            >[0]['response'],
            expectedChallenge: challengeCheck.challenge,
            expectedOrigin: origin,
            expectedRPID: rpID,
            credential: {
              id: credentialId,
              publicKey: Uint8Array.from(publicKeyBytes),
              counter: storedCounter,
              transports: transports as unknown as Parameters<
                typeof verifyAuthenticationResponse
              >[0]['credential']['transports'],
            },
          })
        } catch (error) {
          return {
            success: false,
            error:
              error instanceof Error ? error.message : 'Invalid WebAuthn assertion.',
          }
        }

        if (!verificationResult.verified) {
          return { success: false, error: 'Invalid WebAuthn assertion.' }
        }
        const newCounter = verificationResult.authenticationInfo.newCounter

        if (keychainRow) {
          try {
            const update = updateKeychainPasskeyMetadata(keychainRow, { counter: newCounter })
            await db
              .update(keychain)
              .set(update)
              .where(eq(keychain.id, keychainRow.id))
          } catch (error) {
            console.warn('Failed to update passkey counter:', error)
          }
        } else if (baOnlyRow) {
          try {
            await db
              .update(passkey)
              .set({ counter: newCounter })
              .where(eq(passkey.id, baOnlyRow.id))
          } catch (error) {
            console.warn('Failed to update passkey counter:', error)
          }
        }

        const userRows = await db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, credentialOwnerId))
          .limit(1)
        if (userRows.length === 0) {
          return { success: false, error: 'No account is linked to this passkey.' }
        }

        if (keychainRow && parsed) {
          try {
            await mirrorPasskeyIntoBetterAuth({
              userId: credentialOwnerId,
              credentialId,
              publicKey: publicKeyBase64,
              counter: newCounter,
              name: parsed.name,
              deviceType: parsed.deviceType,
              backedUp: parsed.backedUp ?? undefined,
              transports: parsed.transports,
              aaguid: parsed.aaguid,
            })
          } catch (error) {
            console.warn('[passkeys] Better Auth passkey mirror failed:', error)
          }
        }

        const ctx = await auth.$context
        const ctxTyped = ctx as unknown as {
          secret?: unknown
          internalAdapter: {
            createSession: (userId: string) => Promise<{ token?: string } | null | undefined>
          }
          authCookies?: {
            sessionToken?: { name?: string; attributes?: Record<string, unknown> }
          }
        }
        const betterSession = await ctxTyped.internalAdapter.createSession(credentialOwnerId)
        if (!betterSession?.token) {
          return { success: false, error: 'Could not create a session. Please retry.' }
        }

        const sessionCookie = ctxTyped.authCookies?.sessionToken
        if (!sessionCookie?.name) {
          return { success: false, error: 'Could not create a session. Please retry.' }
        }

        const ctxSecret =
          typeof ctxTyped.secret === 'string' ? ctxTyped.secret : passkeySecret()
        const signature = createHmac('sha256', ctxSecret)
          .update(betterSession.token)
          .digest('base64')
        const signedCookieValue = `${betterSession.token}.${signature}`
        const cookieAttributes = {
          ...(sessionCookie.attributes || {}),
          maxAge: sessionCookie.attributes?.maxAge ?? 7 * 24 * 60 * 60,
        } as Parameters<typeof setCookie>[2]

        setCookie(sessionCookie.name, signedCookieValue, cookieAttributes)
        setCookie(
          `${sessionCookie.name}_multi-${betterSession.token.toLowerCase()}`,
          signedCookieValue,
          cookieAttributes,
        )

        const fallbackSeed = keychainRow
          ? createHmac('sha256', passkeySecret())
              .update(credentialId + credentialOwnerId)
              .digest('base64')
          : ''

        return {
          success: true,
          verified: true,
          userId: credentialOwnerId,
          wrappedKey: keychainRow?.encryptedPayload ?? '',
          fallbackSeed,
        }
      } catch (error) {
        console.error(
          'Error verifying passkey login:',
          error instanceof Error ? error.message : error,
        )
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Passkey sign in failed.',
        }
      }
    },
  )

export const getPasskeyRegisterFallbackSeed = createServerFn({ method: 'POST' })
  .validator((input: { credentialId?: string } | undefined) => ({
    credentialId: typeof input?.credentialId === 'string' ? input.credentialId.trim() : '',
  }))
  .handler(
    async ({ data }): Promise<{ success: boolean; seed?: string; error?: string }> => {
      try {
        const userId = await currentUserId()
        if (!userId) throw new Error('Unauthorized')
        if (!data.credentialId) throw new Error('Missing credential id.')
        const fallbackSeed = createHmac('sha256', passkeySecret())
          .update(data.credentialId + userId)
          .digest('base64')
        return { success: true, seed: fallbackSeed }
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Could not prepare fallback key.',
        }
      }
    },
  )

export async function getLockedAccountPasskeyOptions(userId: string): Promise<
  | { success: true; options: Record<string, unknown>; challengeToken: string }
  | { success: false; error: string }
> {
  try {
    const keychainRows = await db
      .select({
        account: keychain.account,
        metadata: keychain.metadata,
        nonce: keychain.nonce,
      })
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey')))
    const parsedRows = keychainRows.map(parsePasskeyMeta)
    const disabled = new Set(
      parsedRows
        .filter((meta) => !meta.authPasskey && meta.credentialId)
        .map((meta) => meta.credentialId as string),
    )
    const allowed = new Set<string>()
    for (const meta of parsedRows) {
      if (meta.authPasskey && meta.credentialId) allowed.add(meta.credentialId)
    }
    const baRows = await db
      .select({ credentialID: passkey.credentialID })
      .from(passkey)
      .where(eq(passkey.userId, userId))
    for (const row of baRows) {
      if (row.credentialID && !disabled.has(row.credentialID)) allowed.add(row.credentialID)
    }
    if (allowed.size === 0) {
      return { success: false, error: 'No passkey is available for this account.' }
    }
    const { rpID } = resolveOrigin()
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: Array.from(allowed).map((id) => ({ id, type: 'public-key' as const })),
      userVerification: 'preferred',
    })
    const expiresAt = Date.now() + CHALLENGE_TTL_MS
    return {
      success: true,
      options: JSON.parse(JSON.stringify(options)) as Record<string, unknown>,
      challengeToken: createChallengeToken(options.challenge, expiresAt),
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Could not start passkey verification.',
    }
  }
}

export async function verifyLockedAccountPasskey(
  userId: string,
  authResp: Record<string, unknown> | null,
  challengeToken: string,
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    if (!authResp) return { success: false, error: 'Invalid passkey response.' }
    const authRespId = typeof authResp.id === 'string' ? authResp.id.trim() : ''
    if (!authRespId) return { success: false, error: 'Credential not found.' }
    if (!challengeToken) return { success: false, error: 'Invalid challenge token.' }

    const keychainRows = await db
      .select()
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'passkey')))
    let keychainRow: KeychainRow | null = null
    let parsed: ReturnType<typeof parsePasskeyMeta> | null = null
    for (const row of keychainRows) {
      const meta = parsePasskeyMeta(row)
      if (meta.credentialId && meta.credentialId === authRespId) {
        keychainRow = row
        parsed = meta
        break
      }
    }

    let baOnlyRow: BetterAuthPasskeyRow | null = null
    if (!keychainRow) {
      const baMatches = await db
        .select()
        .from(passkey)
        .where(and(eq(passkey.credentialID, authRespId), eq(passkey.userId, userId)))
        .limit(1)
      baOnlyRow = baMatches.at(0) ?? null
      if (!baOnlyRow) return { success: false, error: 'Credential not found.' }
    }

    let credentialId: string
    let publicKeyBase64: string
    let storedCounter: number
    let transports: string[]
    if (keychainRow && parsed) {
      if (!parsed.credentialId) return { success: false, error: 'Credential not found.' }
      if (!parsed.authPasskey) {
        return { success: false, error: 'This passkey is not authorized for login.' }
      }
      if (!parsed.publicKey) return { success: false, error: 'This passkey is missing its public key.' }
      credentialId = parsed.credentialId
      publicKeyBase64 = parsed.publicKey
      storedCounter = parsed.counter
      transports = parsed.transports
    } else if (baOnlyRow) {
      credentialId = baOnlyRow.credentialID
      publicKeyBase64 = baOnlyRow.publicKey
      storedCounter = Number(baOnlyRow.counter) || 0
      transports = parseTransportList(baOnlyRow.transports)
    } else {
      return { success: false, error: 'Credential not found.' }
    }

    const publicKeyBytes = Buffer.from(publicKeyBase64, 'base64')
    if (publicKeyBytes.length === 0) {
      return { success: false, error: 'This passkey is missing its public key.' }
    }
    const challengeCheck = verifyChallengeToken(challengeToken)
    if (!challengeCheck.valid || !challengeCheck.challenge) {
      return {
        success: false,
        error: challengeCheck.expired
          ? 'Passkey verification expired. Please retry.'
          : 'Invalid challenge token.',
      }
    }
    const consumed = await burnChallenge(
      challengeToken,
      challengeCheck.challenge,
      challengeCheck.expiresAt || Date.now() + CHALLENGE_TTL_MS,
    )
    if (!consumed) {
      return { success: false, error: 'This passkey challenge was already used. Please retry.' }
    }

    const { rpID, origin } = resolveOrigin()
    let verificationResult: Awaited<ReturnType<typeof verifyAuthenticationResponse>>
    try {
      verificationResult = await verifyAuthenticationResponse({
        response: authResp as unknown as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
        expectedChallenge: challengeCheck.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: credentialId,
          publicKey: Uint8Array.from(publicKeyBytes),
          counter: storedCounter,
          transports: transports as unknown as Parameters<
            typeof verifyAuthenticationResponse
          >[0]['credential']['transports'],
        },
      })
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Invalid passkey response.' }
    }
    if (!verificationResult.verified) return { success: false, error: 'Invalid passkey response.' }

    const newCounter = verificationResult.authenticationInfo.newCounter
    if (keychainRow) {
      try {
        await db
          .update(keychain)
          .set(updateKeychainPasskeyMetadata(keychainRow, { counter: newCounter }))
          .where(eq(keychain.id, keychainRow.id))
      } catch {
        /* counter sync is best effort */
      }
    } else if (baOnlyRow) {
      try {
        await db.update(passkey).set({ counter: newCounter }).where(eq(passkey.id, baOnlyRow.id))
      } catch {
        /* counter sync is best effort */
      }
    }
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Passkey verification failed.',
    }
  }
}
