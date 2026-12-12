import crypto from 'crypto';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import {
  decryptWithKey,
  decryptWithKeyAad,
  decryptWithKylrixMek,
  encryptWithKeyAad,
  fingerprintKey,
  getEnvRootKeyBuffer,
  parseKeyMaterial,
} from '@/lib/crypto/kylrix-mek';

/**
 * Seal-key hierarchy for convenience mode:
 *
 *   KYLRIX_MEK (env root) -> seal root (DB, sealed under env root)
 *     -> per-user seal key (SEK, sealed under seal root)
 *       -> managed master password (sealed under SEK)
 *         -> Argon2id KEK -> wrapped MEK (keychain row, type='managed')
 *
 * Rotating the env root only re-seals the seal root; vault data and per-user
 * keys are never touched. Disabling convenience mode deletes the managed
 * keychain row, the sealed managed password and the legacy escrow row, but
 * keeps the user's SEK because the same key seals BYOK provider keys.
 */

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
    root_version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    rotated_at TEXT,
    last_used_at TEXT
  )`,
];

let tablesReady: Promise<void> | null = null;

async function runDdl(ddl: string, tolerate?: RegExp): Promise<void> {
  try {
    await db.run(sql.raw(ddl));
  } catch (err: any) {
    // Drizzle rewrites the message to "Failed query: ..."; the real SQLite
    // reason (e.g. "duplicate column name: origin") sits on err.cause.
    const message = [err?.message, err?.cause?.message, err?.code, err?.cause?.code]
      .filter(Boolean)
      .join(' | ');
    if (tolerate && tolerate.test(message)) return;
    throw err;
  }
}

export async function ensureSealTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      for (const ddl of DDL) {
        await runDdl(ddl);
      }
      // Tables that predate the `origin` column need a one-time ALTER; SQLite
      // has no ADD COLUMN IF NOT EXISTS, so a duplicate-column error is benign.
      await runDdl(
        `ALTER TABLE seal_roots ADD COLUMN origin TEXT NOT NULL DEFAULT 'generated'`,
        /duplicate column|already exists/i,
      );
      // Normalize any historical double-active rows before enforcing the
      // partial unique index (keep the highest version active).
      await runDdl(
        `UPDATE seal_roots SET status = 'superseded'
         WHERE status = 'active'
           AND version <> (SELECT MAX(version) FROM seal_roots WHERE status = 'active')`,
        /no such table/i,
      );
      await runDdl(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_seal_roots_active ON seal_roots(status) WHERE status = 'active'`,
        /unique constraint|UNIQUE constraint/i,
      );
    })().catch((err) => {
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}

const sealRootAad = (version: number) => `kylrix:seal_root:v${version}`;
const sekAad = (userId: string) => `kylrix:sek:${userId}`;

function unsealRoot(envelope: string, envKey: Buffer, version: number): string {
  try {
    return decryptWithKeyAad(envelope, envKey, sealRootAad(version));
  } catch {
    // Rows written before AAD binding remain readable under the original key.
    return decryptWithKey(envelope, envKey);
  }
}

function unsealSek(envelope: string, rootKey: Buffer, userId: string): string {
  try {
    return decryptWithKeyAad(envelope, rootKey, sekAad(userId));
  } catch {
    return decryptWithKey(envelope, rootKey);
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
  };
}

// Mirrors the strong secret generator in lib/api/vault-crypto so managed master
// passwords have the same shape as user-generated 16-char vault passwords.
const MANAGED_CHARSET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{};:,.<>?';
const ARGON_PARAMS = JSON.stringify({ algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 });

export function generateManagedPassword(length = 16): string {
  const chars = MANAGED_CHARSET;
  const maxValidByte = 256 - (256 % chars.length);
  let out = '';
  while (out.length < length) {
    const bytes = crypto.randomBytes(Math.max(16, length * 2));
    for (let i = 0; i < bytes.length && out.length < length; i += 1) {
      if (bytes[i] < maxValidByte) out += chars[bytes[i] % chars.length];
    }
  }
  return out;
}

async function deriveArgonKey(password: string, salt: Buffer): Promise<Buffer> {
  const { argon2id } = await import('hash-wasm');
  const hash = await argon2id({
    password,
    salt: new Uint8Array(salt),
    parallelism: 4,
    iterations: 3,
    memorySize: 65536,
    hashLength: 32,
    outputType: 'binary',
  });
  return Buffer.from(hash as Uint8Array);
}

function wrapMekForClient(mek: Buffer, kek: Buffer, salt: Buffer): {
  wrappedKey: string;
  salt: string;
  params: string;
} {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const ciphertext = Buffer.concat([cipher.update(mek), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, ciphertext, tag]);
  return {
    wrappedKey: combined.toString('base64'),
    salt: salt.toString('base64'),
    params: ARGON_PARAMS,
  };
}

function unwrapMekForServer(wrappedKeyB64: string, kek: Buffer): Buffer {
  const combined = Buffer.from(wrappedKeyB64, 'base64');
  if (combined.length < 33) throw new Error('Managed keychain row is malformed');
  const iv = combined.subarray(0, 16);
  const tag = combined.subarray(combined.length - 16);
  const ciphertext = combined.subarray(16, combined.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', kek, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/** A user-owned unlock path (master password or passkey), not the managed wrapper. */
export async function hasPersonalKeychain(userId: string): Promise<boolean> {
  await ensureSealTables();
  const rows = await db
    .select({ id: schema.keychain.id })
    .from(schema.keychain)
    .where(
      and(
        eq(schema.keychain.userId, userId),
        inArray(schema.keychain.type, ['password', 'passkey']),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function isConvenienceEnabled(userId: string): Promise<boolean> {
  await ensureSealTables();
  // Managed unlock is mandatory until the user configures their own keychain.
  // This is what keeps managed-only accounts from ever having nothing to open.
  if (!(await hasPersonalKeychain(userId))) return true;

  const rows = await db
    .select({ enabled: schema.convenienceSettings.enabled })
    .from(schema.convenienceSettings)
    .where(eq(schema.convenienceSettings.userId, userId))
    .limit(1);
  return rows.length === 0 ? true : Boolean(rows[0].enabled);
}

export async function setConvenienceEnabled(userId: string, enabled: boolean): Promise<void> {
  await ensureSealTables();
  const now = new Date().toISOString();
  await db
    .insert(schema.convenienceSettings)
    .values({ userId, enabled, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.convenienceSettings.userId,
      set: { enabled, updatedAt: now },
    });
}

interface RootRecord {
  key: Buffer;
  version: number;
  origin: string;
}

async function findRootForEnvKey(): Promise<RootRecord | null> {
  const envKey = getEnvRootKeyBuffer();
  const envFingerprint = fingerprintKey(envKey);
  const rows = await db
    .select()
    .from(schema.sealRoots)
    .orderBy(desc(schema.sealRoots.version));

  const matching = rows.find((row) => row.envFingerprint === envFingerprint && row.status !== 'retired');
  if (matching) {
    const rootB64 = unsealRoot(matching.sealedRoot, envKey, matching.version);
    return { key: parseKeyMaterial(rootB64), version: matching.version, origin: matching.origin || 'generated' };
  }

  // Operator may have swapped KYLRIX_MEK before the rotation metadata was
  // finalized. Try every non-retired root with the current env key.
  for (const row of rows) {
    if (row.status === 'retired') continue;
    try {
      const rootB64 = unsealRoot(row.sealedRoot, envKey, row.version);
      return { key: parseKeyMaterial(rootB64), version: row.version, origin: row.origin || 'generated' };
    } catch {}
  }
  return null;
}

export async function getActiveRoot(): Promise<RootRecord> {
  await ensureSealTables();
  const found = await findRootForEnvKey();
  if (found) return found;

  const existing = await db.select({ id: schema.sealRoots.id }).from(schema.sealRoots).limit(1);
  if (existing.length > 0) {
    // Never mint a second root here: it would orphan every existing SEK.
    throw new Error(
      'Seal root exists but cannot be opened with the current KYLRIX_MEK. ' +
        'Restore the original env key or complete a managed rotation before redeploying.',
    );
  }

  const envKey = getEnvRootKeyBuffer();
  const root = crypto.randomBytes(32);
  const now = new Date().toISOString();
  await db
    .insert(schema.sealRoots)
    .values(sealRootRow(root, envKey, 1, 'generated', now))
    .onConflictDoNothing();

  const after = await findRootForEnvKey();
  if (!after) {
    throw new Error(
      'Seal root exists but cannot be opened with the current KYLRIX_MEK. ' +
        'Restore the original env key or complete a managed rotation before redeploying.'
    );
  }
  return after;
}

export async function getOrCreateUserSealKey(userId: string): Promise<{ key: Buffer; rootVersion: number }> {
  await ensureSealTables();
  const root = await getActiveRoot();

  const existing = await db
    .select()
    .from(schema.userSealKeys)
    .where(eq(schema.userSealKeys.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    const sekB64 = unsealSek(existing[0].encryptedSealKey, root.key, userId);
    return { key: parseKeyMaterial(sekB64), rootVersion: existing[0].rootVersion };
  }

  const sek = crypto.randomBytes(32);
  const now = new Date().toISOString();
  await db
    .insert(schema.userSealKeys)
    .values({
      userId,
      encryptedSealKey: encryptWithKeyAad(sek.toString('base64'), root.key, sekAad(userId)),
      rootVersion: root.version,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const after = await db
    .select()
    .from(schema.userSealKeys)
    .where(eq(schema.userSealKeys.userId, userId))
    .limit(1);
  if (!after[0]) throw new Error('Failed to create user seal key');
  const sekB64 = unsealSek(after[0].encryptedSealKey, root.key, userId);
  return { key: parseKeyMaterial(sekB64), rootVersion: after[0].rootVersion };
}

export async function sealForUser(userId: string, plaintext: string): Promise<{ envelope: string; rootVersion: number }> {
  const { key, rootVersion } = await getOrCreateUserSealKey(userId);
  return { envelope: `sek1:${encryptWithKeyAad(plaintext, key, sekAad(userId))}`, rootVersion };
}

export async function openForUser(userId: string, envelope: string): Promise<string> {
  const { key } = await getOrCreateUserSealKey(userId);
  const raw = envelope.startsWith('sek1:') ? envelope.slice(5) : envelope;
  // Rows written before AAD binding still open without additional data.
  try {
    return decryptWithKeyAad(raw, key, sekAad(userId));
  } catch {
    return decryptWithKey(raw, key);
  }
}

export async function mintManagedKey(userId: string, mek: Buffer): Promise<{ keychainId: string }> {
  if (!mek || mek.length !== 32) {
    throw new Error('Invalid MEK length for managed key');
  }
  // The wrapper is being (re)written: any cached unwrap may belong to the
  // previous MEK, and the keychain id is deterministic so it cannot tell them apart.
  invalidateManagedMekCache(userId);

  const managedPassword = generateManagedPassword();
  const salt = crypto.randomBytes(32);
  const kek = await deriveArgonKey(managedPassword, salt);
  const wrapped = wrapMekForClient(mek, kek, salt);

  const keychainId = `keychain_${userId}_managed`;
  const seal = await sealForUser(userId, managedPassword);
  const now = new Date().toISOString();
  // Both rows must land together: a half-written pair is an unopenable wrapper.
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
      });

    await tx
      .insert(schema.managedKeySeals)
      .values({
        userId,
        keychainId,
        encryptedPassword: seal.envelope,
        rootVersion: seal.rootVersion,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: schema.managedKeySeals.userId,
        set: {
          keychainId,
          encryptedPassword: seal.envelope,
          rootVersion: seal.rootVersion,
          rotatedAt: now,
        },
      });
  });

  // The legacy escrow column stored the raw MEK sealed directly under the env
  // root. Once the managed wrapper exists it is redundant.
  await db
    .delete(schema.userConvenienceSessions)
    .where(eq(schema.userConvenienceSessions.userId, userId))
    .catch(() => {});

  const { invalidateKeychainReadCache } = await import('@/lib/actions/turso-ops');
  await invalidateKeychainReadCache().catch(() => {});

  return { keychainId };
}

/**
 * Short-lived in-process cache of unwrapped managed MEKs. Managed unlock is
 * server-recoverable by design; this only skips the Argon2id unwrap for repeat
 * unlocks on the same instance. The key lives in process memory only, expires
 * quickly, and is wiped on mint/disable.
 */
const MANAGED_MEK_CACHE_TTL_MS = 5 * 60_000;
const managedMekCache = new Map<string, { mek: Buffer; keychainId: string; expiresAt: number }>();

function readCachedManagedMek(userId: string, keychainId: string): Buffer | null {
  const entry = managedMekCache.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now() || entry.keychainId !== keychainId) {
    managedMekCache.delete(userId);
    entry.mek.fill(0);
    return null;
  }
  // Hand out a copy: callers zero the buffer after encoding it.
  return Buffer.from(entry.mek);
}

function cacheManagedMek(userId: string, keychainId: string, mek: Buffer): void {
  const previous = managedMekCache.get(userId);
  if (previous) previous.mek.fill(0);
  managedMekCache.set(userId, {
    mek: Buffer.from(mek),
    keychainId,
    expiresAt: Date.now() + MANAGED_MEK_CACHE_TTL_MS,
  });
}

function invalidateManagedMekCache(userId: string): void {
  const entry = managedMekCache.get(userId);
  if (!entry) return;
  entry.mek.fill(0);
  managedMekCache.delete(userId);
}

export async function resolveManagedMek(userId: string): Promise<{ mek: Buffer; source: 'managed' | 'legacy' } | null> {
  await ensureSealTables();
  if (!(await isConvenienceEnabled(userId))) return null;

  const seals = await db
    .select()
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId))
    .limit(1);

  if (seals.length > 0) {
    const seal = seals[0];
    const keychainRows = await db
      .select()
      .from(schema.keychain)
      .where(eq(schema.keychain.id, seal.keychainId))
      .limit(1);
    const row = keychainRows[0];
    if (!row || !row.encryptedPayload || !row.nonce) {
      // Keep the seal row: it marks that a wrapper exists, so auto-provision
      // will not silently mint a fresh MEK over unreadable vault rows.
      return null;
    }
    const cachedMek = readCachedManagedMek(userId, seal.keychainId);
    if (cachedMek) return { mek: cachedMek, source: 'managed' };
    try {
      const password = await openForUser(userId, seal.encryptedPassword);
      const kek = await deriveArgonKey(password, Buffer.from(row.nonce, 'base64'));
      const mek = unwrapMekForServer(row.encryptedPayload, kek);
      if (mek.length !== 32) return null;
      cacheManagedMek(userId, seal.keychainId, mek);
      await db
        .update(schema.managedKeySeals)
        .set({ lastUsedAt: new Date().toISOString() })
        .where(eq(schema.managedKeySeals.userId, userId))
        .catch(() => {});
      return { mek, source: 'managed' };
    } catch {
      // A rotated/removed root or an interrupted mint leaves the wrapper
      // unreadable. Never delete it here: auto-provision would then replace the
      // MEK and orphan every row sealed with the original one. Surface failure
      // instead so an operator can repair the root or the user can set up their
      // own keychain.
      return null;
    }
  }

  const legacy = await db
    .select()
    .from(schema.userConvenienceSessions)
    .where(eq(schema.userConvenienceSessions.userId, userId))
    .limit(1);
  const legacyRow = legacy[0];
  if (!legacyRow?.publicKey) return null;

  if (legacyRow.expiresAt && Date.now() > new Date(legacyRow.expiresAt).getTime()) {
    await db
      .delete(schema.userConvenienceSessions)
      .where(eq(schema.userConvenienceSessions.id, legacyRow.id))
      .catch(() => {});
    return null;
  }

  try {
    const mekB64 = decryptWithKylrixMek(legacyRow.publicKey);
    const mek = Buffer.from(mekB64, 'base64');
    if (mek.length !== 32) return null;
    await mintManagedKey(userId, mek);
    return { mek, source: 'legacy' };
  } catch {
    return null;
  }
}

export interface ProvisionedVaultMek {
  mek: Buffer;
  source: 'managed' | 'legacy' | 'created';
  created: boolean;
}

// Coalesce concurrent provisioning for the same account so two requests can
// never mint competing MEKs and strand rows sealed under the losing key.
const provisioningInflight = new Map<string, Promise<ProvisionedVaultMek | null>>();

/**
 * Auto-provisions the lazy managed keychain.
 *
 * - If a managed/legacy wrapper exists and convenience mode is on, unwrap it.
 * - If the user has a personal keychain, never mint: their MEK needs their
 *   master password and a fresh MEK would orphan every existing row.
 * - Otherwise generate a 256-bit MEK and mint a managed wrapper with a random
 *   16-char master password, so the account is usable with zero prompts.
 */
export async function provisionManagedVaultForUser(
  userId: string,
  opts?: { replaceBroken?: boolean },
): Promise<ProvisionedVaultMek | null> {
  const pending = provisioningInflight.get(userId);
  if (pending) return pending;

  const task = (async (): Promise<ProvisionedVaultMek | null> => {
    await ensureSealTables();
    if (!(await isConvenienceEnabled(userId))) return null;

    const resolved = await resolveManagedMek(userId);
    if (resolved) {
      return { mek: resolved.mek, source: resolved.source, created: false };
    }

    if (await hasPersonalKeychain(userId)) {
      // A user MEK exists but is locked; they must unlock once with their own
      // password/passkey before managed escrow can be minted.
      return null;
    }

    // A wrapper row that failed to open must never be overwritten silently:
    // minting a new MEK here would orphan rows sealed with the original key.
    const existingSeal = await db
      .select({ userId: schema.managedKeySeals.userId })
      .from(schema.managedKeySeals)
      .where(eq(schema.managedKeySeals.userId, userId))
      .limit(1);
    const existingLegacy = await db
      .select({ id: schema.userConvenienceSessions.id })
      .from(schema.userConvenienceSessions)
      .where(eq(schema.userConvenienceSessions.userId, userId))
      .limit(1);
    if (existingSeal.length > 0 || existingLegacy.length > 0) {
      if (!opts?.replaceBroken) return null;
      // Explicit recovery path (personal setup after an unreadable wrapper).
      await db.delete(schema.managedKeySeals).where(eq(schema.managedKeySeals.userId, userId));
      await db.delete(schema.userConvenienceSessions).where(eq(schema.userConvenienceSessions.userId, userId));
    }

    const mek = crypto.randomBytes(32);
    await mintManagedKey(userId, mek);

    // Re-read the wrapper so concurrent writers converge on the canonical MEK.
    const canonical = await resolveManagedMek(userId);
    if (canonical) {
      if (canonical.mek !== mek) mek.fill(0);
      return { mek: canonical.mek, source: canonical.source, created: true };
    }
    return { mek, source: 'created', created: true };
  })().finally(() => {
    provisioningInflight.delete(userId);
  });

  provisioningInflight.set(userId, task);
  return task;
}

/**
 * Deletes the managed wrapper and escrow rows for a user. The shared per-user
 * SEK is kept: it also seals BYOK provider keys, so deleting it would strand
 * credentials that have nothing to do with convenience mode.
 */
export async function disableManagedKeys(userId: string): Promise<void> {
  await ensureSealTables();
  if (!(await hasPersonalKeychain(userId))) {
    throw new Error(
      'Set up your own master password or passkey before turning off managed unlock. ' +
        'Managed is the only way into this vault right now.',
    );
  }
  const seals = await db
    .select({ keychainId: schema.managedKeySeals.keychainId })
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId));

  await setConvenienceEnabled(userId, false);
  await db.delete(schema.managedKeySeals).where(eq(schema.managedKeySeals.userId, userId));
  await db.delete(schema.userConvenienceSessions).where(eq(schema.userConvenienceSessions.userId, userId));

  const keychainIds = Array.from(new Set([
    `keychain_${userId}_managed`,
    ...seals.map((row) => row.keychainId).filter(Boolean),
  ]));
  if (keychainIds.length > 0) {
    await db.delete(schema.keychain).where(inArray(schema.keychain.id, keychainIds));
  }

  invalidateManagedMekCache(userId);
  const { invalidateKeychainReadCache } = await import('@/lib/actions/turso-ops');
  await invalidateKeychainReadCache().catch(() => {});
}

export interface SealRootStatus {
  version: number | null;
  status: string | null;
  /** Fingerprint of the running KYLRIX_MEK env value. */
  envFingerprint: string | null;
  /** Fingerprint recorded on the active seal_roots row. */
  activeFingerprint: string | null;
  envMatchesActive: boolean;
  origin: string | null;
  rotatedAt: string | null;
  supersededRoots: number;
  managedUsers: number;
  sealKeyUsers: number;
}

export async function getSealRootStatus(): Promise<SealRootStatus> {
  await ensureSealTables();
  const roots = await db
    .select()
    .from(schema.sealRoots)
    .orderBy(desc(schema.sealRoots.version))
    .limit(10);
  const active = roots.find((row) => row.status === 'active') || roots[0] || null;

  let envFingerprint: string | null = null;
  try {
    envFingerprint = fingerprintKey(getEnvRootKeyBuffer());
  } catch {
    envFingerprint = null;
  }

  const [managedCount] = await db
    .select({ value: count() })
    .from(schema.managedKeySeals);
  const [sealKeyCount] = await db
    .select({ value: count() })
    .from(schema.userSealKeys);
  const [supersededCount] = await db
    .select({ value: count() })
    .from(schema.sealRoots)
    .where(eq(schema.sealRoots.status, 'superseded'));
  const superseded = Number(supersededCount?.value || 0);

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
  };
}

export async function listManagedSealUsers(limit = 25): Promise<Array<{
  userId: string;
  createdAt: string;
  rotatedAt: string | null;
  lastUsedAt: string | null;
}>> {
  await ensureSealTables();
  const rows = await db
    .select({
      userId: schema.managedKeySeals.userId,
      createdAt: schema.managedKeySeals.createdAt,
      rotatedAt: schema.managedKeySeals.rotatedAt,
      lastUsedAt: schema.managedKeySeals.lastUsedAt,
    })
    .from(schema.managedKeySeals)
    .orderBy(desc(schema.managedKeySeals.createdAt))
    .limit(Math.max(1, Math.min(100, limit)));
  return rows;
}

export interface ImportOperatorRootResult {
  version: number;
  fingerprint: string;
  origin: 'operator';
  resealedUsers: number;
}

/**
 * Replaces the active seal root with operator-supplied key material.
 *
 * The new root is sealed under the running KYLRIX_MEK with per-version AAD,
 * every existing user SEK is re-sealed under it (so managed wrappers keep
 * opening), and the previous root is kept as superseded for rollback reads
 * until finalizeSealRotation() removes it. Vault ciphertext is never touched.
 */
export async function importOperatorRoot(rootKey: Buffer): Promise<ImportOperatorRootResult> {
  await ensureSealTables();
  if (!rootKey || rootKey.length !== 32) {
    throw new Error('Root key must be exactly 32 bytes');
  }

  const envKey = getEnvRootKeyBuffer();
  const latest = await db
    .select({ version: schema.sealRoots.version })
    .from(schema.sealRoots)
    .orderBy(desc(schema.sealRoots.version))
    .limit(1);
  const current = latest.length > 0 ? await getActiveRoot() : null;
  // Always use MAX(version)+1: with a pending rotation the readable row can be
  // older than the highest version, and reusing that number would collide.
  const nextVersion = Number(latest[0]?.version || 0) + 1;
  const fingerprint = fingerprintKey(rootKey);

  if (current && fingerprint === fingerprintKey(current.key)) {
    return { version: current.version, fingerprint, origin: 'operator', resealedUsers: 0 };
  }

  const now = new Date().toISOString();
  const sekRows = await db.select().from(schema.userSealKeys);
  if (!current && sekRows.length > 0) {
    throw new Error('Found user seal keys but no readable root. Restore the original KYLRIX_MEK first.');
  }
  // Decrypt everything before mutating anything; inconsistent legacy data
  // aborts the import instead of orphaning half the SEKs.
  const resealed = sekRows.map((row) => {
    let sekB64: string;
    try {
      sekB64 = current ? unsealSek(row.encryptedSealKey, current.key, row.userId) : '';
    } catch {
      throw new Error(
        `Existing seal key for ${row.userId} cannot be opened with the current root. Aborting without changes.`,
      );
    }
    return {
      userId: row.userId,
      encryptedSealKey: encryptWithKeyAad(sekB64, rootKey, sekAad(row.userId)),
    };
  });

  await db.transaction(async (tx) => {
    await tx
      .update(schema.sealRoots)
      .set({ status: 'superseded', rotatedAt: now })
      .where(eq(schema.sealRoots.status, 'active'));
    await tx
      .insert(schema.sealRoots)
      .values(sealRootRow(rootKey, envKey, nextVersion, 'operator', now));
    for (const row of resealed) {
      await tx
        .update(schema.userSealKeys)
        .set({ encryptedSealKey: row.encryptedSealKey, rootVersion: nextVersion, updatedAt: now })
        .where(eq(schema.userSealKeys.userId, row.userId));
    }
    if (resealed.length > 0) {
      // Informational: the managed password envelope opens through the SEK.
      await tx.update(schema.managedKeySeals).set({ rootVersion: nextVersion });
    }
  });

  return { version: nextVersion, fingerprint, origin: 'operator', resealedUsers: resealed.length };
}

/**
 * Rotates the env root key. The seal root is re-sealed under the new env key;
 * per-user seal keys and vault data are untouched. The caller must surface the
 * returned key to the operator, who replaces KYLRIX_MEK. Old env keys keep
 * working until finalizeSealRotation() deletes the superseded roots.
 */
export async function rotateEnvRoot(): Promise<{
  version: number;
  newEnvKey: string;
  fingerprint: string;
}> {
  await ensureSealTables();
  const current = await getActiveRoot();

  // Migrate any legacy escrow rows while the current env key is still valid.
  const legacyRows = await db.select().from(schema.userConvenienceSessions).limit(100);
  for (const row of legacyRows) {
    try {
      const mekB64 = decryptWithKylrixMek(row.publicKey || '');
      const mek = Buffer.from(mekB64, 'base64');
      if (mek.length === 32) await mintManagedKey(row.userId, mek);
    } catch {}
  }

  const now = new Date().toISOString();
  const latest = await db
    .select({ version: schema.sealRoots.version })
    .from(schema.sealRoots)
    .orderBy(desc(schema.sealRoots.version))
    .limit(1);
  const version = Number(latest[0]?.version || 0) + 1;

  const newEnvKey = crypto.randomBytes(32);
  const newEnvKeyB64 = newEnvKey.toString('base64');

  // Supersede first, then insert, so the partial unique index on `active`
  // never sees two active rows even if the process dies mid-rotation.
  await db.transaction(async (tx) => {
    await tx
      .update(schema.sealRoots)
      .set({ status: 'superseded', rotatedAt: now })
      .where(eq(schema.sealRoots.status, 'active'));
    await tx
      .insert(schema.sealRoots)
      .values(sealRootRow(current.key, newEnvKey, version, current.origin || 'generated', now));
  });

  return { version, newEnvKey: newEnvKeyB64, fingerprint: fingerprintKey(newEnvKey) };
}

/** Deletes superseded roots after the operator has updated KYLRIX_MEK. */
export async function finalizeSealRotation(): Promise<{ removed: number }> {
  await ensureSealTables();
  const envFingerprint = fingerprintKey(getEnvRootKeyBuffer());
  const activeRows = await db
    .select()
    .from(schema.sealRoots)
    .where(eq(schema.sealRoots.status, 'active'))
    .orderBy(desc(schema.sealRoots.version))
    .limit(1);
  const active = activeRows[0];
  if (!active || active.envFingerprint !== envFingerprint) {
    throw new Error('Update KYLRIX_MEK to the rotated key and redeploy before finalizing.');
  }
  const removed = await db
    .delete(schema.sealRoots)
    .where(eq(schema.sealRoots.status, 'superseded'))
    .returning({ id: schema.sealRoots.id })
    .catch(() => [] as Array<{ id: string }>);
  return { removed: removed.length };
}
