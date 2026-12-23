import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { configuredPublicOrigin } from '../lib/deployment-mode'
import { resolvePasskeyRpId } from '../lib/passkey-webauthn-options'
import { db } from './db/client'
import { verification } from './db/schema'
import type { keychain, passkey } from './db/schema'

export type KeychainRow = typeof keychain.$inferSelect
export type BetterAuthPasskeyRow = typeof passkey.$inferSelect

export const CHALLENGE_TTL_MS = 5 * 60 * 1000
const CHALLENGE_IDENTIFIER = 'passkey-login-challenge'

export function passkeySecret(): string {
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

function loopbackRequestOrigin(): string | null {
  if (process.env.NODE_ENV === 'production') return null
  const host = requestHost()
  if (!host) return null
  const hostname = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.split(':')[0]
  if (hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '::1') return null
  return `http://${host}`
}

/**
 * WebAuthn RP ID and expected origin come from trusted configuration, never
 * from the request Host/X-Forwarded-Host. Only loopback dev servers are allowed
 * to use their own origin.
 */
export function resolveOrigin(): { rpID: string; origin: string } {
  const origin = loopbackRequestOrigin() || (() => {
    const configured = configuredPublicOrigin().replace(/\/+$/, '')
    try {
      return new URL(configured).origin
    } catch {
      return configured
    }
  })()
  let hostname = 'localhost'
  try {
    hostname = new URL(origin).hostname
  } catch {
    /* keep localhost default */
  }
  if (hostname.startsWith('[') && hostname.endsWith(']')) hostname = hostname.slice(1, -1)
  return { rpID: resolvePasskeyRpId(hostname || 'localhost'), origin }
}

export function createChallengeToken(challenge: string, expiresAt: number): string {
  const payload = JSON.stringify({ c: challenge, e: expiresAt })
  const payloadB64 = Buffer.from(payload).toString('base64url')
  const sig = createHmac('sha256', passkeySecret()).update(payloadB64).digest('base64url')
  return `${payloadB64}.${sig}`
}

export function verifyChallengeToken(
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

export async function burnChallenge(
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

export function updateKeychainPasskeyMetadata(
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

export function parseTransportList(value: unknown): string[] {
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
