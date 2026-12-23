import crypto from 'node:crypto'
import { fingerprintKey, getEnvRootKeyBuffer } from './env-key'

const PREFIX = 'kenc1:'
const ENVELOPE_PATTERN = /^kenc1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]+$/
const AAD = Buffer.from('kylrix:at-rest:v1', 'utf8')
const HKDF_SALT = Buffer.from('kylrix:at-rest:salt:v1', 'utf8')
const HKDF_INFO = Buffer.from('kylrix:at-rest:key:v1', 'utf8')

let cachedFingerprint: string | null = null
let cachedKey: Buffer | null = null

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

// Derived deterministically from KYLRIX_MEK so there is no key-minting mutation or creation race.
export function getAtRestKey(): Buffer {
  const root = getEnvRootKeyBuffer()
  const fingerprint = fingerprintKey(root)
  if (cachedKey && cachedFingerprint === fingerprint) return cachedKey
  cachedKey = hkdfSha256(root, HKDF_SALT, HKDF_INFO)
  cachedFingerprint = fingerprint
  return cachedKey
}

export function isAtRestEncrypted(value: unknown): value is string {
  return typeof value === 'string' && ENVELOPE_PATTERN.test(value)
}

export function encryptAtRestValue(value: string): string {
  if (value === '') return value
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', getAtRestKey(), iv)
  cipher.setAAD(AAD)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`
}

export function decryptAtRestValue(value: string): string {
  if (value === '') return value
  if (!isAtRestEncrypted(value)) return value
  const parts = value.slice(PREFIX.length).split(':')
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error('Malformed encrypted at-rest value')
  }
  const [ivPart, tagPart, ciphertextPart] = parts
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getAtRestKey(),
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

export function decryptNullableAtRestValue(value: unknown): string | null {
  if (value == null) return null
  return decryptAtRestValue(String(value))
}
