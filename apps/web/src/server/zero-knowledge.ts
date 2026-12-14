export type AetResourceKind = 'credential' | 'totp' | 'note'
export type AetResourceKey = `${AetResourceKind}:${string}`

export interface WrappedDekEntry {
  wrappedDek: string
  iv: string
  algorithm: 'AES-256-GCM'
}

export type WrappedDekMap = { [resourceKey: string]: WrappedDekEntry }

export interface AetEnvelope {
  v: 1
  alg: 'AES-256-GCM'
  kdf: 'HKDF-SHA256'
  salt: string
  resources: { credential: boolean; totp: boolean; note: boolean }
  createdAt: string
  deks: WrappedDekMap
}

export type ZeroKnowledgeErrorCode =
  | 'invalid_token'
  | 'legacy_token_format'
  | 'invalid_encoding'
  | 'invalid_key_length'
  | 'unsupported_algorithm'
  | 'invalid_envelope'
  | 'decrypt_failed'

export class ZeroKnowledgeError extends Error {
  readonly code: ZeroKnowledgeErrorCode
  constructor(code: ZeroKnowledgeErrorCode, message: string) {
    super(message)
    this.name = 'ZeroKnowledgeError'
    this.code = code
  }
}

export const AET_PREFIX = 'kyl_aet_'
export const AET_REGEX = /^kyl_aet_([0-9a-f]{8})_([A-Za-z0-9_-]{32})\.etk_([0-9a-f]{64})$/
export const AET_BEARER_REGEX = /^kyl_aet_([0-9a-f]{8})_([A-Za-z0-9_-]{32})$/

export function isAgentEnclaveToken(value: unknown): value is string {
  return typeof value === 'string' && AET_REGEX.test(value.trim())
}

/** Returns the bearer part of an AET, or the input unchanged if it is not an AET. */
export function toBearerCredential(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith(AET_PREFIX) && trimmed.includes('.')) {
    return trimmed.slice(0, trimmed.indexOf('.'))
  }
  return trimmed
}

function decodedLength(value: string): number | null {
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
    return atob(normalized).length
  } catch {
    return null
  }
}

export const AET_MAX_DEK_ENTRIES = 500
export const AET_MAX_ENVELOPE_CHARS = 196_608

const AET_RESOURCE_KEY_RE = /^(credential|totp|note):[A-Za-z0-9_-]{1,64}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Validates an AetEnvelope. Throws ZeroKnowledgeError('invalid_envelope') on any malformed field. */
export function validateAetEnvelope(envelope: unknown): AetEnvelope {
  const fail = (): never => {
    throw new ZeroKnowledgeError('invalid_envelope', 'Invalid agent key envelope')
  }
  if (!isRecord(envelope)) return fail()
  const env = envelope
  if (env.v !== 1 || env.alg !== 'AES-256-GCM' || env.kdf !== 'HKDF-SHA256') return fail()
  if (typeof env.salt !== 'string' || decodedLength(env.salt) !== 16) return fail()
  const resources = env.resources
  if (
    !isRecord(resources) ||
    typeof resources.credential !== 'boolean' ||
    typeof resources.totp !== 'boolean' ||
    typeof resources.note !== 'boolean'
  ) {
    return fail()
  }
  if (typeof env.createdAt !== 'string' || !env.createdAt) return fail()
  const deks = env.deks
  if (!isRecord(deks)) return fail()
  const entries = Object.entries(deks)
  if (entries.length > AET_MAX_DEK_ENTRIES) return fail()
  for (const [key, entry] of entries) {
    if (!AET_RESOURCE_KEY_RE.test(key) || !isRecord(entry)) return fail()
    if (entry.algorithm !== 'AES-256-GCM') return fail()
    if (typeof entry.iv !== 'string' || decodedLength(entry.iv) !== 12) return fail()
    if (typeof entry.wrappedDek !== 'string' || decodedLength(entry.wrappedDek) !== 48) return fail()
  }
  return envelope as unknown as AetEnvelope
}
