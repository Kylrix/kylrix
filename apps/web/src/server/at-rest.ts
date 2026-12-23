import crypto from 'node:crypto'
import { fingerprintKey, getEnvRootKeyBuffer } from './env-key'

const CURRENT_PREFIX = 'kenc2:'
const LEGACY_PREFIX = 'kenc1:'
const CURRENT_ENVELOPE_PATTERN = /^kenc2:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/
const LEGACY_ENVELOPE_PATTERN = /^kenc1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/
const AAD = Buffer.from('kylrix:at-rest:v1', 'utf8')
const ROOT_HKDF_SALT = Buffer.from('kylrix:at-rest:root:salt:v2', 'utf8')
const ROOT_HKDF_INFO = Buffer.from('kylrix:at-rest:root:v2', 'utf8')
const LEGACY_HKDF_SALT = Buffer.from('kylrix:at-rest:salt:v1', 'utf8')
const LEGACY_HKDF_INFO = Buffer.from('kylrix:at-rest:key:v1', 'utf8')

let derivedRootKey: Buffer | null = null
let legacyCachedFingerprint: string | null = null
let legacyCachedKey: Buffer | null = null

function hkdfSha256(ikm: Buffer, salt: Buffer, info: Buffer, length = 32): Buffer {
  const prk = crypto.createHmac('sha256', salt).update(ikm).digest()
  const blocks: Buffer[] = []
  let previous: Buffer = Buffer.alloc(0)
  let produced = 0
  for (let counter = 1; produced < length; counter += 1) {
    previous = crypto
      .createHmac('sha256', prk)
      .update(Buffer.concat([previous, info, Buffer.from([counter])]))
      .digest()
    blocks.push(previous)
    produced += previous.length
  }
  return Buffer.concat(blocks).subarray(0, length)
}

// Initialized asynchronously from the active seal root, which stays stable across KYLRIX_MEK rotation.
export function setAtRestRootKey(rootKey: Buffer): void {
  derivedRootKey = hkdfSha256(rootKey, ROOT_HKDF_SALT, ROOT_HKDF_INFO)
}

export function isAtRestEncrypted(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (CURRENT_ENVELOPE_PATTERN.test(value) || LEGACY_ENVELOPE_PATTERN.test(value))
  )
}

export function isCurrentAtRestEncrypted(value: unknown): value is string {
  return typeof value === 'string' && CURRENT_ENVELOPE_PATTERN.test(value)
}

export function isLegacyAtRestEncrypted(value: unknown): value is string {
  return typeof value === 'string' && LEGACY_ENVELOPE_PATTERN.test(value)
}

function getCurrentKey(): Buffer {
  if (!derivedRootKey) {
    throw new Error('At-rest encryption key is not initialized')
  }
  return derivedRootKey
}

// Decrypt-only fallback for rows written by the initial env-derived deployment.
function getLegacyKey(): Buffer {
  const root = getEnvRootKeyBuffer()
  const fingerprint = fingerprintKey(root)
  if (legacyCachedKey && legacyCachedFingerprint === fingerprint) return legacyCachedKey
  legacyCachedKey = hkdfSha256(root, LEGACY_HKDF_SALT, LEGACY_HKDF_INFO)
  legacyCachedFingerprint = fingerprint
  return legacyCachedKey
}

function encryptEnvelope(value: string, key: Buffer): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(AAD)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${CURRENT_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`
}

function decryptEnvelope(value: string, prefix: string, key: Buffer): string {
  const parts = value.slice(prefix.length).split(':')
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error('Malformed encrypted at-rest value')
  }
  const [ivPart, tagPart, ciphertextPart] = parts
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivPart, 'base64url'),
    )
    decipher.setAAD(AAD)
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    throw new Error('Failed to decrypt at-rest value')
  }
}

export function encryptAtRestValue(value: string): string {
  if (value === '') return value
  return encryptEnvelope(value, getCurrentKey())
}

export function decryptAtRestValue(value: string): string {
  if (value === '') return value
  if (isCurrentAtRestEncrypted(value)) {
    return decryptEnvelope(value, CURRENT_PREFIX, getCurrentKey())
  }
  if (isLegacyAtRestEncrypted(value)) {
    return decryptEnvelope(value, LEGACY_PREFIX, getLegacyKey())
  }
  return value
}

export function decryptNullableAtRestValue(value: unknown): string | null {
  if (value == null) return null
  return decryptAtRestValue(String(value))
}
