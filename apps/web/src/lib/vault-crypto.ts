import { argon2idAsync } from '@noble/hashes/argon2.js'

const IV_LENGTH = 16
const ARGON2_SALT_LENGTH = 32

export const VAULT_ENCRYPTED_FIELDS = [
  'name',
  'url',
  'username',
  'password',
  'notes',
  'customFields',
  'cardNumber',
  'cardholderName',
  'cardExpiry',
  'cardCVV',
  'cardPIN',
] as const

export const TOTP_FIELDS = ['issuer', 'accountName', 'secretKey', 'url'] as const

export function looksEncrypted(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  if (
    trimmed.startsWith('aes-gcm:') ||
    trimmed.startsWith('{"iv"') ||
    trimmed.startsWith('{"ct"') ||
    trimmed.includes('::') ||
    trimmed.startsWith('[DECRYPTION_')
  ) {
    return true
  }
  if (trimmed.length < 44 || !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) return false
  try {
    const decoded = atob(trimmed)
    if (decoded.length < 32) return false
    let nonPrintable = 0
    for (let index = 0; index < Math.min(decoded.length, 16); index += 1) {
      const code = decoded.charCodeAt(index)
      if (code < 32 || code > 126) nonPrintable += 1
    }
    return nonPrintable >= 2
  } catch {
    return false
  }
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.trim().replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function parseKeyToBytes(input: string): Uint8Array<ArrayBuffer> {
  let trimmed = input.trim()
  try {
    trimmed = decodeURIComponent(trimmed)
  } catch {
    /* keep raw */
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    const bytes = new Uint8Array(32)
    for (let index = 0; index < 32; index += 1) {
      bytes[index] = Number.parseInt(trimmed.slice(index * 2, index * 2 + 2), 16)
    }
    return bytes
  }
  return base64ToBytes(trimmed)
}

function parseSalt(input: string): Uint8Array<ArrayBuffer> {
  const trimmed = input.trim()
  if (/^[0-9a-fA-F]{32,64}$/.test(trimmed)) {
    const bytes = new Uint8Array(trimmed.length / 2)
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Number.parseInt(trimmed.slice(index * 2, index * 2 + 2), 16)
    }
    return bytes
  }
  try {
    const bytes = base64ToBytes(trimmed)
    if (bytes.length > 0) return bytes
  } catch {
    /* fall through to text salt */
  }
  return new TextEncoder().encode(trimmed)
}

async function importAesKey(
  bytes: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM', length: 256 }, false, usages)
}

function aesGcmParams(iv: Uint8Array<ArrayBuffer>, aad?: string): AesGcmParams {
  if (aad) {
    return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) }
  }
  return { name: 'AES-GCM', iv }
}

async function decryptBytes(
  ciphertextBase64: string,
  key: CryptoKey,
  aad?: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const combined = base64ToBytes(ciphertextBase64)
  if (combined.length <= IV_LENGTH) {
    throw new Error('Ciphertext too short for AES-GCM decryption')
  }
  const iv = new Uint8Array(combined.subarray(0, IV_LENGTH))
  const data = new Uint8Array(combined.subarray(IV_LENGTH))
  const decrypted = await crypto.subtle.decrypt(aesGcmParams(iv, aad), key, data)
  return new Uint8Array(decrypted)
}

export function bytesToBase64(bytes: Uint8Array<ArrayBuffer>): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

async function encryptFieldWithKey(
  plaintext: string,
  key: CryptoKey,
  aad?: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(16))
  const data = new TextEncoder().encode(plaintext)
  const encrypted = await crypto.subtle.encrypt(aesGcmParams(iv, aad), key, data)
  const combined = new Uint8Array(16 + encrypted.byteLength)
  combined.set(iv, 0)
  combined.set(new Uint8Array(encrypted), 16)
  return bytesToBase64(combined)
}

function normalizeWrappedKeyBytes(raw: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (raw.length === 32) return raw
  try {
    let text = new TextDecoder().decode(raw).trim()
    if (
      (text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'"))
    ) {
      try {
        const parsed: unknown = JSON.parse(text)
        if (typeof parsed === 'string') text = parsed.trim()
      } catch {
        text = text.slice(1, -1).trim()
      }
    }
    if (text) {
      const parsed = parseKeyToBytes(text)
      if (parsed.length === 32) return parsed
    }
  } catch {
    /* fall through */
  }
  throw new Error('Wrapped key has invalid length')
}

async function resolveDek(
  mekKey: CryptoKey,
  existingWrappedDek?: string | null,
  aad?: string,
): Promise<{ dekKey: CryptoKey; wrappedDek: string }> {
  if (existingWrappedDek && existingWrappedDek.trim()) {
    try {
      const rawDek = normalizeWrappedKeyBytes(
        await decryptBytes(existingWrappedDek.trim(), mekKey, aad),
      )
      return {
        dekKey: await importAesKey(rawDek, ['encrypt', 'decrypt']),
        wrappedDek: existingWrappedDek.trim(),
      }
    } catch {
      throw new Error('Could not unlock the existing item key')
    }
  }
  const fresh = crypto.getRandomValues(new Uint8Array(32))
  return {
    dekKey: await importAesKey(fresh, ['encrypt', 'decrypt']),
    wrappedDek: await encryptFieldWithKey(bytesToBase64(fresh), mekKey, aad),
  }
}

export async function sealFields(
  input: Record<string, string | null | undefined>,
  fields: readonly string[],
  mekBytes: Uint8Array<ArrayBuffer>,
  existingWrappedDek?: string | null,
  aad?: string,
  dekAad?: string,
): Promise<{ encryptedFields: Record<string, string | null>; wrappedDek: string }> {
  const mekKey = await importAesKey(mekBytes, ['encrypt', 'decrypt'])
  const { dekKey, wrappedDek } = await resolveDek(mekKey, existingWrappedDek, dekAad ?? aad)

  const encryptedFields: Record<string, string | null> = {}
  for (const field of fields) {
    const value = input[field]
    if (value === undefined) continue
    if (value === null || !value.trim()) {
      encryptedFields[field] = null
      continue
    }
    encryptedFields[field] = await encryptFieldWithKey(value, dekKey, aad)
  }
  return { encryptedFields, wrappedDek }
}

async function decryptFieldWithKey(
  ciphertextBase64: string,
  key: CryptoKey,
  aad?: string,
): Promise<string> {
  const bytes = await decryptBytes(ciphertextBase64, key, aad)
  return new TextDecoder().decode(bytes)
}

function decodeLegacyMekString(value: string): string {
  const trimmed = value.trim()
  if (!trimmed.startsWith('"') || !trimmed.endsWith('"')) return value
  try {
    const parsed: unknown = JSON.parse(trimmed)
    return typeof parsed === 'string' ? parsed : value
  } catch {
    return value
  }
}

async function wrappedDekKey(
  row: VaultSecretLike,
  mekKey: CryptoKey,
  aad?: string,
): Promise<CryptoKey | null> {
  if (!row.dek || !row.dek.trim()) return null
  try {
    const rawDek = normalizeWrappedKeyBytes(await decryptBytes(row.dek.trim(), mekKey, aad))
    return await importAesKey(rawDek, ['decrypt'])
  } catch {
    return null
  }
}

type VaultSecretLike = Record<string, unknown> & { dek?: string | null }

export type UnsealedVaultItem = Record<string, string | null>

export async function unsealFields(
  row: VaultSecretLike,
  fields: readonly string[],
  mekBytes: Uint8Array<ArrayBuffer>,
  aad?: string,
  dekAad?: string,
): Promise<UnsealedVaultItem> {
  const mekKey = await importAesKey(mekBytes, ['decrypt'])
  const dekKey = await wrappedDekKey(row, mekKey, dekAad ?? aad)
  const keys = dekKey ? [dekKey, mekKey] : [mekKey]

  const result: UnsealedVaultItem = {}
  for (const field of fields) {
    const value = row[field]
    if (typeof value !== 'string' || !value.trim()) {
      result[field] = null
      continue
    }
    let decrypted: string | null = null
    let usedDek = false
    for (const [index, key] of keys.entries()) {
      try {
        decrypted = await decryptFieldWithKey(value, key, aad)
        usedDek = Boolean(dekKey) && index === 0
        break
      } catch {
        /* try the next available key before treating the value as legacy plaintext */
      }
    }
    result[field] =
      decrypted === null ? value : usedDek ? decrypted : decodeLegacyMekString(decrypted)
  }
  return result
}

export async function unsealVaultRow(
  row: VaultSecretLike,
  mekBytes: Uint8Array<ArrayBuffer>,
  aad?: string,
  dekAad?: string,
): Promise<UnsealedVaultItem> {
  return unsealFields(row, VAULT_ENCRYPTED_FIELDS, mekBytes, aad, dekAad)
}

export async function unsealFieldsStrict(
  row: Record<string, unknown> & { dek?: string | null },
  fields: readonly string[],
  keyBytes: Uint8Array<ArrayBuffer>,
  aad?: string,
  dekAad?: string,
): Promise<UnsealedVaultItem> {
  const baseKey = await importAesKey(keyBytes, ['decrypt'])
  let dekKey: CryptoKey | null = null
  if (typeof row.dek === 'string' && row.dek.trim()) {
    try {
      const rawDek = normalizeWrappedKeyBytes(
        await decryptBytes(row.dek.trim(), baseKey, dekAad ?? aad),
      )
      dekKey = await importAesKey(rawDek, ['decrypt'])
    } catch {
      throw new Error('Could not unlock the existing item key')
    }
  }
  const result: UnsealedVaultItem = {}
  for (const field of fields) {
    const value = row[field]
    if (typeof value !== 'string' || !value.trim()) {
      result[field] = null
      continue
    }
    let decrypted: string | null = null
    let usedDek = false
    if (dekKey) {
      try {
        decrypted = await decryptFieldWithKey(value, dekKey, aad)
        usedDek = true
      } catch {
        decrypted = null
      }
    }
    if (decrypted === null) {
      try {
        decrypted = await decryptFieldWithKey(value, baseKey, aad)
      } catch {
        throw new Error('Could not decrypt the item before moving it')
      }
    }
    result[field] = usedDek ? decrypted : decodeLegacyMekString(decrypted)
  }
  return result
}

function paramsIndicateArgon(params: unknown): boolean {
  if (typeof params === 'string') return params.includes('Argon2id')
  if (params && typeof params === 'object' && 'algo' in params) {
    return (params as { algo?: unknown }).algo === 'Argon2id'
  }
  return false
}

export async function wrapMekForPassword(
  password: string,
  mekBytes: Uint8Array<ArrayBuffer>,
): Promise<{ wrappedKey: string; salt: string; params: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const derived = await argon2idAsync(password, salt, { t: 3, m: 65_536, p: 4, dkLen: 32 })
  const kekKey = await importAesKey(new Uint8Array(derived), ['encrypt', 'decrypt'])
  const wrappedKey = await encryptFieldWithKey(bytesToBase64(mekBytes), kekKey)
  return {
    wrappedKey,
    salt: bytesToBase64(salt),
    params: JSON.stringify({ algo: 'Argon2id', memory: 65_536, iterations: 3, parallelism: 4 }),
  }
}

function seedToBytes(seed: ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> {
  const source = seed instanceof Uint8Array ? seed : new Uint8Array(seed)
  const copy = new Uint8Array(source.byteLength)
  copy.set(source)
  return copy
}

export async function wrapMekWithPasskeySeed(
  seed: ArrayBuffer | Uint8Array,
  mekBytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const seedBytes = seedToBytes(seed)
  const key = await crypto.subtle.importKey('raw', seedBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
  ])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, mekBytes)
  const combined = new Uint8Array(iv.length + encrypted.byteLength)
  combined.set(iv, 0)
  combined.set(new Uint8Array(encrypted), iv.length)
  return bytesToBase64(combined)
}

export async function unwrapMekWithPasskeySeed(
  seed: ArrayBuffer | Uint8Array,
  wrappedKeyBase64: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const seedBytes = seedToBytes(seed)
    const combined = base64ToBytes(wrappedKeyBase64)
    if (combined.length <= 12) return null
    const iv = new Uint8Array(combined.subarray(0, 12))
    const ciphertext = new Uint8Array(combined.subarray(12))
    const key = await crypto.subtle.importKey('raw', seedBytes, { name: 'AES-GCM' }, false, [
      'decrypt',
    ])
    const decrypted = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext),
    )
    return normalizeWrappedKeyBytes(decrypted)
  } catch {
    return null
  }
}

export async function createMekForPassword(password: string): Promise<{
  mekBytes: Uint8Array<ArrayBuffer>
  wrappedKey: string
  salt: string
  params: string
}> {
  const mekBytes = crypto.getRandomValues(new Uint8Array(32))
  const wrapped = await wrapMekForPassword(password, mekBytes)
  return { mekBytes, ...wrapped }
}

export async function deriveMekFromMasterPassword(input: {
  password: string
  salt: string
  wrappedKey: string
  params?: unknown
  isArgon?: boolean
}): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!input.password || !input.salt || !input.wrappedKey) return null

  const saltBytes = parseSalt(input.salt)
  const isArgon = Boolean(
    input.isArgon ||
      saltBytes.length === ARGON2_SALT_LENGTH ||
      paramsIndicateArgon(input.params),
  )

  const wrapped = parseKeyToBytes(input.wrappedKey)
  if (wrapped.length <= IV_LENGTH) return null
  const iv = new Uint8Array(wrapped.subarray(0, IV_LENGTH))
  const ciphertext = new Uint8Array(wrapped.subarray(IV_LENGTH))

  const tryDecrypt = async (rawKey: Uint8Array<ArrayBuffer>) => {
    const key = await importAesKey(rawKey, ['decrypt'])
    const decrypted = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext))
    if (decrypted.length === 32) return decrypted
    // Legacy rows wrap the raw 32-byte MEK; older TanStack rows wrapped the
    // 44-char base64 text of the MEK. Normalize both to the raw 32 bytes.
    try {
      const text = new TextDecoder().decode(decrypted)
      const parsed = parseKeyToBytes(text)
      if (parsed.length === 32) return parsed
    } catch {
      /* fall through */
    }
    throw new Error('Derived vault key has invalid length')
  }

  if (isArgon) {
    try {
      const hash = await argon2idAsync(input.password, saltBytes, {
        t: 3,
        m: 65_536,
        p: 4,
        dkLen: 32,
      })
      return await tryDecrypt(new Uint8Array(hash))
    } catch {
      /* fall through to PBKDF2 */
    }
  }

  const baseMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(input.password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )
  for (const iterations of [600_000, 100_000]) {
    try {
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
        baseMaterial,
        256,
      )
      return await tryDecrypt(new Uint8Array(bits))
    } catch {
      /* try next cost or give up */
    }
  }
  return null
}

export async function unwrapDekBase64(
  row: VaultSecretLike,
  mekBytes: Uint8Array<ArrayBuffer>,
  aad?: string,
): Promise<string | null> {
  const wrapped = typeof row.dek === 'string' ? row.dek.trim() : ''
  if (!wrapped) return null
  try {
    const mekKey = await importAesKey(mekBytes, ['decrypt'])
    const rawDek = normalizeWrappedKeyBytes(await decryptBytes(wrapped, mekKey, aad))
    return bytesToBase64(rawDek)
  } catch {
    return null
  }
}

export async function rewrapDekBase64(input: {
  wrappedDek: string
  fromKey: Uint8Array<ArrayBuffer>
  fromAad?: string
  toKey: Uint8Array<ArrayBuffer>
  toAad?: string
}): Promise<string> {
  const rawDek = await unwrapDekBase64(
    { dek: input.wrappedDek },
    input.fromKey,
    input.fromAad,
  )
  if (!rawDek) throw new Error('Could not unlock the existing item key')
  const toKey = await importAesKey(input.toKey, ['encrypt'])
  return encryptFieldWithKey(rawDek, toKey, input.toAad)
}

export function encodeDekFragment(rawBase64: string): string {
  return rawBase64.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeDekFragment(fragment: string): string {
  let value = fragment.trim()
  try {
    value = decodeURIComponent(value)
  } catch {
    /* keep raw */
  }
  value = value.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '+')
  const pad = (4 - (value.length % 4)) % 4
  return value + '='.repeat(pad)
}

const decryptKeyCache = new Map<string, Promise<CryptoKey>>()

function importDecryptKeyCached(dekBase64: string): Promise<CryptoKey> {
  const cached = decryptKeyCache.get(dekBase64)
  if (cached) return cached
  const pending = importAesKey(base64ToBytes(dekBase64), ['decrypt'])
  decryptKeyCache.set(dekBase64, pending)
  if (decryptKeyCache.size > 32) {
    const oldest = decryptKeyCache.keys().next().value
    if (oldest && oldest !== dekBase64) decryptKeyCache.delete(oldest)
  }
  pending.catch(() => decryptKeyCache.delete(dekBase64))
  return pending
}

export async function decryptWithDek(
  ciphertextBase64: string,
  dekBase64: string,
  aad?: string,
): Promise<string | null> {
  try {
    const key = await importDecryptKeyCached(dekBase64)
    return await decryptFieldWithKey(ciphertextBase64, key, aad)
  } catch {
    return null
  }
}

export async function encryptWithDek(
  plaintext: string,
  dekBase64: string,
): Promise<string> {
  const key = await importAesKey(base64ToBytes(dekBase64), ['encrypt'])
  return encryptFieldWithKey(plaintext, key)
}
