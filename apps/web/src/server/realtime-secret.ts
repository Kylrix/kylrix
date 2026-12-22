import { createHmac, randomBytes } from 'node:crypto'
import { canonicalRealtimePayload } from '../lib/realtime-signature'
import type { RealtimeSignatureFields } from '../lib/realtime-signature'

// Process-local fallback keeps the signing scheme closed when a deployment has
// not configured BETTER_AUTH_SECRET (development/self-host test instances).
// Lazy because Workers forbid generating random values in global scope.
let processSecret: string | null = null

function realtimeSecret(): string {
  const configured = process.env.KYLRIX_REALTIME_SECRET || process.env.BETTER_AUTH_SECRET
  if (configured) return configured
  processSecret ??= randomBytes(32).toString('hex')
  return processSecret
}

function roomToken(userId: string): string {
  return createHmac('sha256', realtimeSecret())
    .update(`room:${userId}`)
    .digest('base64url')
    .slice(0, 32)
}

export function realtimeRoomFor(userId: string): string {
  return `user-${userId}-${roomToken(userId)}`
}

export function realtimeSigningKey(userId: string): string {
  return createHmac('sha256', realtimeSecret()).update(`sign:${userId}`).digest('hex')
}

export function signRealtimeEvent(userId: string, fields: RealtimeSignatureFields): string {
  return createHmac('sha256', realtimeSigningKey(userId))
    .update(canonicalRealtimePayload(fields))
    .digest('hex')
}
