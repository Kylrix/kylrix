import { hmac } from '@noble/hashes/hmac.js'
import { sha1 } from '@noble/hashes/legacy.js'
import { sha256, sha512 } from '@noble/hashes/sha2.js'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32ToBytes(secret: string): Uint8Array {
  const clean = secret.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase()
  const bytes = new Uint8Array(Math.floor((clean.length * 5) / 8))
  let bits = 0
  let value = 0
  let index = 0
  for (const char of clean) {
    const digit = ALPHABET.indexOf(char)
    if (digit === -1) continue
    value = (value << 5) | digit
    bits += 5
    if (bits >= 8) {
      bytes[index] = (value >>> (bits - 8)) & 255
      index += 1
      bits -= 8
    }
  }
  return bytes.subarray(0, index)
}

function hashFor(algorithm: string) {
  const normalized = algorithm.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (normalized.includes('512')) return sha512
  if (normalized.includes('256')) return sha256
  return sha1
}

export function generateTotp(
  secret: string | null | undefined,
  options: { step?: number; digits?: number; algorithm?: string; timestamp?: number } = {},
): string {
  const step = options.step && options.step > 0 ? options.step : 30
  const digits = options.digits && options.digits > 0 ? options.digits : 6
  if (!secret) return '-'.repeat(digits)

  const timestamp = options.timestamp ?? Date.now()
  let counter = Math.floor(timestamp / 1000 / step)
  const counterBytes = new Uint8Array(8)
  for (let index = 7; index >= 0; index -= 1) {
    counterBytes[index] = counter & 0xff
    counter = Math.floor(counter / 256)
  }

  const digest = hmac(hashFor(options.algorithm ?? 'SHA1'), base32ToBytes(secret), counterBytes)
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)

  return (binary % 10 ** digits).toString().padStart(digits, '0')
}

export function secondsRemaining(step = 30, timestamp = Date.now()): number {
  const safeStep = step > 0 ? step : 30
  return safeStep - (Math.floor(timestamp / 1000) % safeStep)
}
