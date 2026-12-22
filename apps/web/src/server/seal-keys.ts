import crypto from 'node:crypto'
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { argon2idAsync } from '@noble/hashes/argon2.js'
import { db } from './db/client'
import * as schema from './db/schema'

const DDL = [
  `CREATE TABLE IF NOT EXISTS convenience_settings (
    user_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS seal_roots (
    id TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    sealed_root TEXT NOT NULL,
    env_fingerprint TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    origin TEXT NOT NULL DEFAULT 'generated',
    created_at TEXT NOT NULL,
    rotated_at TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_seal_roots_version ON seal_roots(version)`,
  `CREATE INDEX IF NOT EXISTS idx_seal_roots_status ON seal_roots(status)`,
  `CREATE TABLE IF NOT EXISTS user_seal_keys (
    user_id TEXT PRIMARY KEY,
    encrypted_seal_key TEXT NOT NULL,
    root_version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS managed_key_seals (
    user_id TEXT PRIMARY KEY,
    keychain_id TEXT NOT NULL,
    encrypted_password TEXT NOT NULL,
    encrypted_mek TEXT,
    root_version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    rotated_at TEXT,
    last_used_at TEXT
  )`,
]

let tablesReady: Promise<void> | null = null

async function runDdl(ddl: string, tolerate?: RegExp): Promise<void> {
  try {
    await db.run(sql.raw(ddl))
  } catch (err: unknown) {
    const e = err as { message?: string; cause?: { message?: string }; code?: string }
    const message = [e.message, e.cause?.message, e.code, e.cause?.code]
      .filter(Boolean)
      .join(' | ')
    if (tolerate && tolerate.test(message)) return
    throw err
  }
}

async function sealTablesAlreadyPresent(): Promise<boolean> {
  const rows = await db.all<{ name: string; sql: string | null }>(sql`
    SELECT name, sql FROM sqlite_master
    WHERE type IN ('table', 'index')
      AND name IN (
        'convenience_settings', 'seal_roots', 'user_seal_keys', 'managed_key_seals',
        'idx_seal_roots_version', 'idx_seal_roots_status', 'idx_seal_roots_active'
      )
  `)
  const definitions = new Map(rows.map((row) => [row.name, (row.sql ?? '').toLowerCase()]))
  const tables = ['convenience_settings', 'seal_roots', 'user_seal_keys', 'managed_key_seals']
  const indexes = ['idx_seal_roots_version', 'idx_seal_roots_status', 'idx_seal_roots_active']
  if (!tables.every((table) => definitions.has(table))) return false
  if (!indexes.every((index) => definitions.has(index))) return false
  if (!(definitions.get('seal_roots') ?? '').includes('origin')) return false
  return (definitions.get('managed_key_seals') ?? '').includes('encrypted_mek')
}

export async function ensureSealTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      if (await sealTablesAlreadyPresent()) return
      for (const ddl of DDL) {
        await runDdl(ddl)
      }
      await runDdl(
        `ALTER TABLE seal_roots ADD COLUMN origin TEXT NOT NULL DEFAULT 'generated'`,
        /duplicate column|already exists/i,
      )
      await runDdl(
        `ALTER TABLE managed_key_seals ADD COLUMN encrypted_mek TEXT`,
        /duplicate column|already exists/i,
      )
      await runDdl(
        `UPDATE seal_roots SET status = 'superseded'
         WHERE status = 'active'
           AND version <> (SELECT MAX(version) FROM seal_roots WHERE status = 'active')`,
        /no such table/i,
      )
      await runDdl(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_seal_roots_active ON seal_roots(status) WHERE status = 'active'`,
        /unique constraint|UNIQUE constraint/i,
      )
    })().catch((err) => {
      tablesReady = null
      throw err
    })
  }
  return tablesReady
}

function parseKeyMaterial(raw: string): Buffer {
  const clean = String(raw || '').trim()
  if (/^[0-9a-fA-F]{64}$/.test(clean)) return Buffer.from(clean, 'hex')
  if (clean.length === 44 && /^[A-Za-z0-9+/=]+$/.test(clean)) return Buffer.from(clean, 'base64')
  return crypto.createHash('sha256').update(clean).digest()
}

function getEnvRootKeyBuffer(): Buffer {
  const raw = (process.env.KYLRIX_MEK || '').trim()
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('KYLRIX_MEK must be configured in production')
    }
    return crypto
      .createHash('sha256')
      .update('kylrix-dev-master-encryption-key-local-only')
      .digest()
  }
  return parseKeyMaterial(raw)
}

function fingerprintKey(key: Buffer): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16)
}

function encryptEnvelope(plaintext: string, key: Buffer, aad: Buffer | null): string {
  if (!plaintext) return ''
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  if (aad) cipher.setAAD(aad)
  let encrypted = cipher.update(plaintext, 'utf8', 'base64')
  encrypted += cipher.final('base64')
  const tag = cipher.getAuthTag()
  return `aes-gcm:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted}`
}

function decryptEnvelope(envelope: string, key: Buffer, aad: Buffer | null): string {
  if (!envelope) return ''
  if (!envelope.startsWith('aes-gcm:')) {
    throw new Error('Invalid KYLRIX_MEK envelope format')
  }
  const parts = envelope.split(':')
  if (parts.length !== 4) {
    throw new Error('Malformed KYLRIX_MEK envelope format')
  }
  const [, ivB64, tagB64, ciphertextB64] = parts
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
  if (aad) decipher.setAAD(aad)
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  let decrypted = decipher.update(ciphertextB64, 'base64', 'utf8')
  decrypted += decipher.final('utf8')
  return decrypted
}

function encryptWithKey(plaintext: string, key: Buffer): string {
  return encryptEnvelope(plaintext, key, null)
}

function decryptWithKey(envelope: string, key: Buffer): string {
  return decryptEnvelope(envelope, key, null)
}

function encryptWithKeyAad(plaintext: string, key: Buffer, aad: string): string {
  return encryptEnvelope(plaintext, key, Buffer.from(aad, 'utf8'))
}

function decryptWithKeyAad(envelope: string, key: Buffer, aad: string): string {
  return decryptEnvelope(envelope, key, Buffer.from(aad, 'utf8'))
}

function decryptWithKylrixMek(envelope: string): string {
  return decryptWithKey(envelope, getEnvRootKeyBuffer())
}

const sealRootAad = (version: number) => `kylrix:seal_root:v${version}`
const sekAad = (userId: string) => `kylrix:sek:${userId}`

function unsealRoot(envelope: string, envKey: Buffer, version: number): string {
  try {
    return decryptWithKeyAad(envelope, envKey, sealRootAad(version))
  } catch {
    return decryptWithKey(envelope, envKey)
  }
}

function unsealSek(envelope: string, rootKey: Buffer, userId: string): string {
  try {
    return decryptWithKeyAad(envelope, rootKey, sekAad(userId))
  } catch {
    return decryptWithKey(envelope, rootKey)
  }
}

function sealRootRow(root: Buffer, envKey: Buffer, version: number, origin: string, now: string) {
  return {
    id: `seal_root_v${version}`,
    version,
    sealedRoot: encryptWithKeyAad(root.toString('base64'), envKey, sealRootAad(version)),
    envFingerprint: fingerprintKey(envKey),
    status: 'active',
    origin,
    createdAt: now,
  }
}

export const MASTER_PASSWORD_MIN_LENGTH = 16

export function validateMasterPassword(raw: unknown): string {
  const password = typeof raw === 'string' ? raw : ''
  if (password.length < MASTER_PASSWORD_MIN_LENGTH) {
    throw new Error(`Master password must be at least ${MASTER_PASSWORD_MIN_LENGTH} characters`)
  }
  if (password.length > 512) {
    throw new Error('Master password is too long')
  }
  return password
}

export async function wrapMekWithMasterPassword(
  masterPass: string,
  mek: Buffer,
): Promise<{ wrappedKey: string; salt: string; params: string }> {
  const password = validateMasterPassword(masterPass)
  if (mek.length !== 32) throw new Error('Invalid MEK length')
  const salt = crypto.randomBytes(32)
  const kek = await deriveArgonKey(password, salt)
  return wrapMekForClient(mek, kek, salt)
}

export async function unwrapMekWithMasterPassword(
  masterPass: string,
  wrappedKey: string,
  saltB64: string,
): Promise<Buffer | null> {
  try {
    const password = validateMasterPassword(masterPass)
    const salt = Buffer.from(saltB64 || '', 'base64')
    if (salt.length < 16) return null
    const kek = await deriveArgonKey(password, salt)
    const mek = unwrapMekForServer(wrappedKey, kek)
    if (mek.length !== 32) {
      mek.fill(0)
      return null
    }
    return mek
  } catch {
    return null
  }
}

export async function upsertPersonalPasswordKeychain(
  userId: string,
  masterPass: string,
  mek: Buffer,
): Promise<{ keychainId: string }> {
  const wrapped = await wrapMekWithMasterPassword(masterPass, mek)
  const keychainId = `keychain_${userId}_password`
  const now = new Date().toISOString()
  const existing = await db
    .select({ id: schema.keychain.id })
    .from(schema.keychain)
    .where(and(eq(schema.keychain.userId, userId), eq(schema.keychain.type, 'password')))
    .limit(1)
  if (existing.length > 0) {
    await db
      .update(schema.keychain)
      .set({
        account: 'masterpass',
        encryptedPayload: wrapped.wrappedKey,
        nonce: wrapped.salt,
        metadata: wrapped.params,
        updatedAt: now,
      })
      .where(eq(schema.keychain.id, existing[0].id))
    return { keychainId: existing[0].id }
  }
  await db.insert(schema.keychain).values({
    id: keychainId,
    userId,
    account: 'masterpass',
    type: 'password',
    encryptedPayload: wrapped.wrappedKey,
    nonce: wrapped.salt,
    metadata: wrapped.params,
    createdAt: now,
    updatedAt: now,
  })
  return { keychainId }
}

export async function unwrapPersonalPasswordKeychain(
  userId: string,
  masterPass: string,
): Promise<Buffer | null> {
  const rows = await db
    .select({
      encryptedPayload: schema.keychain.encryptedPayload,
      nonce: schema.keychain.nonce,
    })
    .from(schema.keychain)
    .where(
      and(
        eq(schema.keychain.userId, userId),
        inArray(schema.keychain.type, ['password', 'passkey']),
      ),
    )
    .limit(5)
  for (const row of rows) {
    if (!row.nonce) continue
    const mek = await unwrapMekWithMasterPassword(masterPass, row.encryptedPayload, row.nonce)
    if (mek) return mek
  }
  return null
}

export async function isManagedKeyEnabled(userId: string): Promise<boolean> {
  await ensureSealTables()
  if (!(await isConvenienceEnabled(userId))) return false
  const rows = await db
    .select({ userId: schema.managedKeySeals.userId })
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId))
    .limit(1)
  return rows.length > 0
}

const MANAGED_CHARSET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{};:,.<>?'
const ARGON_PARAMS = JSON.stringify({ algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 })

export function generateManagedPassword(length = 16): string {
  const chars = MANAGED_CHARSET
  const maxValidByte = 256 - (256 % chars.length)
  let out = ''
  while (out.length < length) {
    const bytes = crypto.randomBytes(Math.max(16, length * 2))
    for (let i = 0; i < bytes.length && out.length < length; i += 1) {
      if (bytes[i] < maxValidByte) out += chars[bytes[i] % chars.length]
    }
  }
  return out
}

async function deriveArgonKey(password: string, salt: Buffer): Promise<Buffer> {
  const hash = await argon2idAsync(password, new Uint8Array(salt), {
    t: 3,
    m: 65_536,
    p: 4,
    dkLen: 32,
  })
  return Buffer.from(hash)
}

function wrapMekForClient(
  mek: Buffer,
  kek: Buffer,
  salt: Buffer,
): { wrappedKey: string; salt: string; params: string } {
  const iv = crypto.randomBytes(16)
  const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv)
  const ciphertext = Buffer.concat([cipher.update(mek), cipher.final()])
  const tag = cipher.getAuthTag()
  const combined = Buffer.concat([iv, ciphertext, tag])
  return {
    wrappedKey: combined.toString('base64'),
    salt: salt.toString('base64'),
    params: ARGON_PARAMS,
  }
}

function unwrapMekForServer(wrappedKeyB64: string, kek: Buffer): Buffer {
  const combined = Buffer.from(wrappedKeyB64, 'base64')
  if (combined.length < 33) throw new Error('Managed keychain row is malformed')
  const iv = combined.subarray(0, 16)
  const tag = combined.subarray(combined.length - 16)
  const ciphertext = combined.subarray(16, combined.length - 16)
  const decipher = crypto.createDecipheriv('aes-256-gcm', kek, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

export async function hasPersonalKeychain(userId: string): Promise<boolean> {
  await ensureSealTables()
  const rows = await db
    .select({ id: schema.keychain.id })
    .from(schema.keychain)
    .where(
      and(
        eq(schema.keychain.userId, userId),
        inArray(schema.keychain.type, ['password', 'passkey']),
      ),
    )
    .limit(1)
  return rows.length > 0
}

export async function isConvenienceEnabled(userId: string): Promise<boolean> {
  await ensureSealTables()
  if (!(await hasPersonalKeychain(userId))) return true
  const rows = await db
    .select({ enabled: schema.convenienceSettings.enabled })
    .from(schema.convenienceSettings)
    .where(eq(schema.convenienceSettings.userId, userId))
    .limit(1)
  return rows.length === 0 ? true : Boolean(rows[0].enabled)
}

export async function setConvenienceEnabled(userId: string, enabled: boolean): Promise<void> {
  await ensureSealTables()
  const now = new Date().toISOString()
  await db
    .insert(schema.convenienceSettings)
    .values({ userId, enabled, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.convenienceSettings.userId,
      set: { enabled, updatedAt: now },
    })
}

interface RootRecord {
  key: Buffer
  version: number
  origin: string
}

async function findRootForEnvKey(): Promise<RootRecord | null> {
  const envKey = getEnvRootKeyBuffer()
  const envFingerprint = fingerprintKey(envKey)
  const rows = await db.select().from(schema.sealRoots).orderBy(desc(schema.sealRoots.version))

  const matching = rows.find((row) => row.envFingerprint === envFingerprint && row.status !== 'retired')
  if (matching) {
    const rootB64 = unsealRoot(matching.sealedRoot, envKey, matching.version)
    return {
      key: parseKeyMaterial(rootB64),
      version: matching.version,
      origin: matching.origin || 'generated',
    }
  }

  for (const row of rows) {
    if (row.status === 'retired') continue
    try {
      const rootB64 = unsealRoot(row.sealedRoot, envKey, row.version)
      return {
        key: parseKeyMaterial(rootB64),
        version: row.version,
        origin: row.origin || 'generated',
      }
    } catch {
      /* try next */
    }
  }
  return null
}

export async function getActiveRoot(): Promise<RootRecord> {
  await ensureSealTables()
  const found = await findRootForEnvKey()
  if (found) return found

  const existing = await db.select({ id: schema.sealRoots.id }).from(schema.sealRoots).limit(1)
  if (existing.length > 0) {
    throw new Error(
      'Seal root exists but cannot be opened with the current KYLRIX_MEK. ' +
        'Restore the original env key or complete a managed rotation before redeploying.',
    )
  }

  const envKey = getEnvRootKeyBuffer()
  const root = crypto.randomBytes(32)
  const now = new Date().toISOString()
  await db
    .insert(schema.sealRoots)
    .values(sealRootRow(root, envKey, 1, 'generated', now))
    .onConflictDoNothing()

  const after = await findRootForEnvKey()
  if (!after) {
    throw new Error(
      'Seal root exists but cannot be opened with the current KYLRIX_MEK. ' +
        'Restore the original env key or complete a managed rotation before redeploying.',
    )
  }
  return after
}

export async function getOrCreateUserSealKey(
  userId: string,
): Promise<{ key: Buffer; rootVersion: number }> {
  await ensureSealTables()
  const root = await getActiveRoot()

  const existing = await db
    .select()
    .from(schema.userSealKeys)
    .where(eq(schema.userSealKeys.userId, userId))
    .limit(1)

  if (existing.length > 0) {
    const sekB64 = unsealSek(existing[0].encryptedSealKey, root.key, userId)
    return { key: parseKeyMaterial(sekB64), rootVersion: existing[0].rootVersion }
  }

  const sek = crypto.randomBytes(32)
  const now = new Date().toISOString()
  await db
    .insert(schema.userSealKeys)
    .values({
      userId,
      encryptedSealKey: encryptWithKeyAad(sek.toString('base64'), root.key, sekAad(userId)),
      rootVersion: root.version,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()

  const after = await db
    .select()
    .from(schema.userSealKeys)
    .where(eq(schema.userSealKeys.userId, userId))
    .limit(1)
  if (!after[0]) throw new Error('Failed to create user seal key')
  const sekB64 = unsealSek(after[0].encryptedSealKey, root.key, userId)
  return { key: parseKeyMaterial(sekB64), rootVersion: after[0].rootVersion }
}

export async function sealForUser(
  userId: string,
  plaintext: string,
): Promise<{ envelope: string; rootVersion: number }> {
  const { key, rootVersion } = await getOrCreateUserSealKey(userId)
  return { envelope: `sek1:${encryptWithKeyAad(plaintext, key, sekAad(userId))}`, rootVersion }
}

export async function openForUser(userId: string, envelope: string): Promise<string> {
  const { key } = await getOrCreateUserSealKey(userId)
  const raw = envelope.startsWith('sek1:') ? envelope.slice(5) : envelope
  try {
    return decryptWithKeyAad(raw, key, sekAad(userId))
  } catch {
    return decryptWithKey(raw, key)
  }
}

export async function mintManagedKey(
  userId: string,
  mek: Buffer | null | undefined,
): Promise<{ keychainId: string }> {
  if (!mek || mek.length !== 32) {
    throw new Error('Invalid MEK length for managed key')
  }
  invalidateManagedMekCache(userId)

  const managedPassword = generateManagedPassword()
  const salt = crypto.randomBytes(32)
  const kek = await deriveArgonKey(managedPassword, salt)
  const wrapped = wrapMekForClient(mek, kek, salt)

  const keychainId = `keychain_${userId}_managed`
  const seal = await sealForUser(userId, managedPassword)
  const mekSeal = await sealForUser(userId, mek.toString('base64'))
  const now = new Date().toISOString()
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.keychain)
      .values({
        id: keychainId,
        userId,
        account: 'masterpass',
        type: 'managed',
        encryptedPayload: wrapped.wrappedKey,
        nonce: wrapped.salt,
        metadata: wrapped.params,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.keychain.id,
        set: {
          encryptedPayload: wrapped.wrappedKey,
          nonce: wrapped.salt,
          metadata: wrapped.params,
          updatedAt: now,
        },
      })

    await tx
      .insert(schema.managedKeySeals)
      .values({
        userId,
        keychainId,
        encryptedPassword: seal.envelope,
        encryptedMek: mekSeal.envelope,
        rootVersion: seal.rootVersion,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: schema.managedKeySeals.userId,
        set: {
          keychainId,
          encryptedPassword: seal.envelope,
          encryptedMek: mekSeal.envelope,
          rootVersion: seal.rootVersion,
          rotatedAt: now,
        },
      })
  })

  await db
    .delete(schema.userConvenienceSessions)
    .where(eq(schema.userConvenienceSessions.userId, userId))
    .catch(() => {})

  return { keychainId }
}

const MANAGED_MEK_CACHE_TTL_MS = 5 * 60_000
const managedMekCache = new Map<string, { mek: Buffer; keychainId: string; expiresAt: number }>()

function readCachedManagedMek(userId: string, keychainId: string): Buffer | null {
  const entry = managedMekCache.get(userId)
  if (!entry) return null
  if (entry.expiresAt <= Date.now() || entry.keychainId !== keychainId) {
    managedMekCache.delete(userId)
    entry.mek.fill(0)
    return null
  }
  return Buffer.from(entry.mek)
}

function cacheManagedMek(userId: string, keychainId: string, mek: Buffer): void {
  const previous = managedMekCache.get(userId)
  if (previous) previous.mek.fill(0)
  managedMekCache.set(userId, {
    mek: Buffer.from(mek),
    keychainId,
    expiresAt: Date.now() + MANAGED_MEK_CACHE_TTL_MS,
  })
}

function invalidateManagedMekCache(userId: string): void {
  const entry = managedMekCache.get(userId)
  if (!entry) return
  entry.mek.fill(0)
  managedMekCache.delete(userId)
}

export async function resolveManagedMek(
  userId: string,
): Promise<{ mek: Buffer; source: 'managed' | 'legacy' } | null> {
  await ensureSealTables()
  if (!(await isConvenienceEnabled(userId))) return null

  const seals = await db
    .select()
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId))
    .limit(1)

  if (seals.length > 0) {
    const seal = seals[0]
    const keychainRows = await db
      .select()
      .from(schema.keychain)
      .where(eq(schema.keychain.id, seal.keychainId))
      .limit(1)
    const row = keychainRows.at(0)
    if (!row || !row.encryptedPayload || !row.nonce) return null
    const cachedMek = readCachedManagedMek(userId, seal.keychainId)
    if (cachedMek) return { mek: cachedMek, source: 'managed' }
    if (seal.encryptedMek) {
      try {
        const mekB64 = await openForUser(userId, seal.encryptedMek)
        const fastMek = Buffer.from(mekB64, 'base64')
        if (fastMek.length === 32) {
          cacheManagedMek(userId, seal.keychainId, fastMek)
          await db
            .update(schema.managedKeySeals)
            .set({ lastUsedAt: new Date().toISOString() })
            .where(eq(schema.managedKeySeals.userId, userId))
            .catch(() => {})
          return { mek: fastMek, source: 'managed' }
        }
        fastMek.fill(0)
      } catch {
        /* fall back to Argon2 derivation */
      }
    }
    try {
      const password = await openForUser(userId, seal.encryptedPassword)
      const kek = await deriveArgonKey(password, Buffer.from(row.nonce, 'base64'))
      const mek = unwrapMekForServer(row.encryptedPayload, kek)
      if (mek.length !== 32) return null
      cacheManagedMek(userId, seal.keychainId, mek)
      const updates: { lastUsedAt: string; encryptedMek?: string } = {
        lastUsedAt: new Date().toISOString(),
      }
      if (!seal.encryptedMek) {
        try {
          updates.encryptedMek = (await sealForUser(userId, mek.toString('base64'))).envelope
        } catch {
          /* backfill is best effort */
        }
      }
      await db
        .update(schema.managedKeySeals)
        .set(updates)
        .where(eq(schema.managedKeySeals.userId, userId))
        .catch(() => {})
      return { mek, source: 'managed' }
    } catch {
      return null
    }
  }

  const legacy = await db
    .select()
    .from(schema.userConvenienceSessions)
    .where(eq(schema.userConvenienceSessions.userId, userId))
    .limit(1)
  const legacyRow = legacy.at(0)
  if (!legacyRow?.publicKey) return null

  if (legacyRow.expiresAt && Date.now() > new Date(legacyRow.expiresAt).getTime()) {
    await db
      .delete(schema.userConvenienceSessions)
      .where(eq(schema.userConvenienceSessions.id, legacyRow.id))
      .catch(() => {})
    return null
  }

  try {
    const mekB64 = decryptWithKylrixMek(legacyRow.publicKey)
    const mek = Buffer.from(mekB64, 'base64')
    if (mek.length !== 32) return null
    await mintManagedKey(userId, mek)
    return { mek, source: 'legacy' }
  } catch {
    return null
  }
}

export interface ProvisionedVaultMek {
  mek: Buffer
  source: 'managed' | 'legacy' | 'created'
  created: boolean
}

const provisioningInflight = new Map<string, Promise<ProvisionedVaultMek | null>>()

export async function provisionManagedVaultForUser(
  userId: string,
  opts?: { replaceBroken?: boolean },
): Promise<ProvisionedVaultMek | null> {
  const pending = provisioningInflight.get(userId)
  if (pending) return pending

  const task = (async (): Promise<ProvisionedVaultMek | null> => {
    await ensureSealTables()
    if (!(await isConvenienceEnabled(userId))) return null

    const resolved = await resolveManagedMek(userId)
    if (resolved) {
      return { mek: resolved.mek, source: resolved.source, created: false }
    }

    if (await hasPersonalKeychain(userId)) return null

    const existingSeal = await db
      .select({ userId: schema.managedKeySeals.userId })
      .from(schema.managedKeySeals)
      .where(eq(schema.managedKeySeals.userId, userId))
      .limit(1)
    const existingLegacy = await db
      .select({ id: schema.userConvenienceSessions.id })
      .from(schema.userConvenienceSessions)
      .where(eq(schema.userConvenienceSessions.userId, userId))
      .limit(1)
    if (existingSeal.length > 0 || existingLegacy.length > 0) {
      if (!opts?.replaceBroken) return null
      await db.delete(schema.managedKeySeals).where(eq(schema.managedKeySeals.userId, userId))
      await db
        .delete(schema.userConvenienceSessions)
        .where(eq(schema.userConvenienceSessions.userId, userId))
    }

    const mek = crypto.randomBytes(32)
    await mintManagedKey(userId, mek)

    const canonical = await resolveManagedMek(userId)
    if (canonical) {
      if (canonical.mek !== mek) mek.fill(0)
      return { mek: canonical.mek, source: canonical.source, created: true }
    }
    return { mek, source: 'created', created: true }
  })().finally(() => {
    provisioningInflight.delete(userId)
  })

  provisioningInflight.set(userId, task)
  return task
}

export async function disableManagedKeys(userId: string): Promise<void> {
  await ensureSealTables()
  if (!(await hasPersonalKeychain(userId))) {
    throw new Error(
      'Set up your own master password or passkey before turning off managed unlock. ' +
        'Managed is the only way into this vault right now.',
    )
  }
  const seals = await db
    .select({ keychainId: schema.managedKeySeals.keychainId })
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId))

  await setConvenienceEnabled(userId, false)
  await db.delete(schema.managedKeySeals).where(eq(schema.managedKeySeals.userId, userId))
  await db
    .delete(schema.userConvenienceSessions)
    .where(eq(schema.userConvenienceSessions.userId, userId))

  const keychainIds = Array.from(
    new Set([
      `keychain_${userId}_managed`,
      ...seals.map((row) => row.keychainId).filter(Boolean),
    ]),
  )
  if (keychainIds.length > 0) {
    await db.delete(schema.keychain).where(inArray(schema.keychain.id, keychainIds))
  }
  invalidateManagedMekCache(userId)
}

export interface SealRootStatus {
  version: number | null
  status: string | null
  envFingerprint: string | null
  activeFingerprint: string | null
  envMatchesActive: boolean
  origin: string | null
  rotatedAt: string | null
  supersededRoots: number
  managedUsers: number
  sealKeyUsers: number
}

export async function getSealRootStatus(): Promise<SealRootStatus> {
  await ensureSealTables()
  const roots = await db
    .select()
    .from(schema.sealRoots)
    .orderBy(desc(schema.sealRoots.version))
    .limit(10)
  const active = roots.find((row) => row.status === 'active') ?? roots.at(0) ?? null

  let envFingerprint: string | null = null
  try {
    envFingerprint = fingerprintKey(getEnvRootKeyBuffer())
  } catch {
    envFingerprint = null
  }

  const managedCount = (await db.select({ value: count() }).from(schema.managedKeySeals)).at(0)
  const sealKeyCount = (await db.select({ value: count() }).from(schema.userSealKeys)).at(0)
  const supersededCount = (
    await db
      .select({ value: count() })
      .from(schema.sealRoots)
      .where(eq(schema.sealRoots.status, 'superseded'))
  ).at(0)
  const superseded = Number(supersededCount?.value || 0)

  return {
    version: active?.version ?? null,
    status: active?.status ?? null,
    envFingerprint,
    activeFingerprint: active?.envFingerprint ?? null,
    envMatchesActive: Boolean(active && envFingerprint && active.envFingerprint === envFingerprint),
    origin: active?.origin ?? null,
    rotatedAt: active?.rotatedAt ?? null,
    supersededRoots: superseded,
    managedUsers: Number(managedCount?.value || 0),
    sealKeyUsers: Number(sealKeyCount?.value || 0),
  }
}
