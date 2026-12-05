import crypto from 'crypto';
import { and, count, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import {
  decryptWithKey,
  decryptWithKylrixMek,
  encryptWithKey,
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
 * keychain row, the sealed password, the SEK and the legacy escrow row.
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

export async function ensureSealTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      for (const ddl of DDL) {
        await db.run(sql.raw(ddl));
      }
    })().catch((err) => {
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}

const MANAGED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const ARGON_PARAMS = JSON.stringify({ algo: 'Argon2id', memory: 65536, iterations: 3, parallelism: 4 });

export function generateManagedPassword(length = 16): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += MANAGED_ALPHABET[crypto.randomInt(0, MANAGED_ALPHABET.length)];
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

export async function isConvenienceEnabled(userId: string): Promise<boolean> {
  await ensureSealTables();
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
    const rootB64 = decryptWithKey(matching.sealedRoot, envKey);
    return { key: parseKeyMaterial(rootB64), version: matching.version };
  }

  // Operator may have swapped KYLRIX_MEK before the rotation metadata was
  // finalized. Try every non-retired root with the current env key.
  for (const row of rows) {
    if (row.status === 'retired') continue;
    try {
      const rootB64 = decryptWithKey(row.sealedRoot, envKey);
      return { key: parseKeyMaterial(rootB64), version: row.version };
    } catch {}
  }
  return null;
}

export async function getActiveRoot(): Promise<RootRecord> {
  await ensureSealTables();
  const found = await findRootForEnvKey();
  if (found) return found;

  const envKey = getEnvRootKeyBuffer();
  const root = crypto.randomBytes(32);
  const now = new Date().toISOString();
  await db
    .insert(schema.sealRoots)
    .values({
      id: 'seal_root_v1',
      version: 1,
      sealedRoot: encryptWithKey(root.toString('base64'), envKey),
      envFingerprint: fingerprintKey(envKey),
      status: 'active',
      createdAt: now,
    })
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
    const sekB64 = decryptWithKey(existing[0].encryptedSealKey, root.key);
    return { key: parseKeyMaterial(sekB64), rootVersion: existing[0].rootVersion };
  }

  const sek = crypto.randomBytes(32);
  const now = new Date().toISOString();
  await db
    .insert(schema.userSealKeys)
    .values({
      userId,
      encryptedSealKey: encryptWithKey(sek.toString('base64'), root.key),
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
  const sekB64 = decryptWithKey(after[0].encryptedSealKey, root.key);
  return { key: parseKeyMaterial(sekB64), rootVersion: after[0].rootVersion };
}

export async function sealForUser(userId: string, plaintext: string): Promise<{ envelope: string; rootVersion: number }> {
  const { key, rootVersion } = await getOrCreateUserSealKey(userId);
  return { envelope: `sek1:${encryptWithKey(plaintext, key)}`, rootVersion };
}

export async function openForUser(userId: string, envelope: string): Promise<string> {
  const { key } = await getOrCreateUserSealKey(userId);
  const raw = envelope.startsWith('sek1:') ? envelope.slice(5) : envelope;
  return decryptWithKey(raw, key);
}

export async function mintManagedKey(userId: string, mek: Buffer): Promise<{ keychainId: string }> {
  if (!mek || mek.length !== 32) {
    throw new Error('Invalid MEK length for managed key');
  }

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
      await db.delete(schema.managedKeySeals).where(eq(schema.managedKeySeals.userId, userId));
      return null;
    }
    try {
      const password = await openForUser(userId, seal.encryptedPassword);
      const kek = await deriveArgonKey(password, Buffer.from(row.nonce, 'base64'));
      const mek = unwrapMekForServer(row.encryptedPayload, kek);
      if (mek.length !== 32) {
        await db
          .delete(schema.managedKeySeals)
          .where(eq(schema.managedKeySeals.userId, userId))
          .catch(() => {});
        return null;
      }
      await db
        .update(schema.managedKeySeals)
        .set({ lastUsedAt: new Date().toISOString() })
        .where(eq(schema.managedKeySeals.userId, userId))
        .catch(() => {});
      return { mek, source: 'managed' };
    } catch {
      // A rotated/removed seal key or an interrupted mint leaves the wrapper
      // inconsistent. Drop the seal so status.needsMint flips true and the next
      // unlock mints a fresh managed wrapper.
      await db
        .delete(schema.managedKeySeals)
        .where(eq(schema.managedKeySeals.userId, userId))
        .catch(() => {});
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

/** Deletes every managed/escrow artifact for a user. */
export async function disableManagedKeys(userId: string): Promise<void> {
  await ensureSealTables();
  const seals = await db
    .select({ keychainId: schema.managedKeySeals.keychainId })
    .from(schema.managedKeySeals)
    .where(eq(schema.managedKeySeals.userId, userId));

  await setConvenienceEnabled(userId, false);
  await db.delete(schema.managedKeySeals).where(eq(schema.managedKeySeals.userId, userId));
  await db.delete(schema.userSealKeys).where(eq(schema.userSealKeys.userId, userId));
  await db.delete(schema.userConvenienceSessions).where(eq(schema.userConvenienceSessions.userId, userId));

  const keychainIds = Array.from(new Set([
    `keychain_${userId}_managed`,
    ...seals.map((row) => row.keychainId).filter(Boolean),
  ]));
  if (keychainIds.length > 0) {
    await db.delete(schema.keychain).where(inArray(schema.keychain.id, keychainIds));
  }

  const { invalidateKeychainReadCache } = await import('@/lib/actions/turso-ops');
  await invalidateKeychainReadCache().catch(() => {});
}

export interface SealRootStatus {
  version: number | null;
  status: string | null;
  envFingerprint: string | null;
  activeFingerprint: string | null;
  envMatchesActive: boolean;
  rotatedAt: string | null;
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

  return {
    version: active?.version ?? null,
    status: active?.status ?? null,
    envFingerprint: active?.envFingerprint ?? null,
    activeFingerprint: envFingerprint,
    envMatchesActive: Boolean(active && envFingerprint && active.envFingerprint === envFingerprint),
    rotatedAt: active?.rotatedAt ?? null,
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

  await db.insert(schema.sealRoots).values({
    id: `seal_root_v${version}`,
    version,
    sealedRoot: encryptWithKey(current.key.toString('base64'), newEnvKey),
    envFingerprint: fingerprintKey(newEnvKey),
    status: 'active',
    createdAt: now,
  });

  await db
    .update(schema.sealRoots)
    .set({ status: 'superseded', rotatedAt: now })
    .where(and(eq(schema.sealRoots.status, 'active'), ne(schema.sealRoots.version, version)));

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
