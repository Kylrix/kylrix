import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { deriveMekFromMasterPassword } from '@/lib/api/vault-crypto';
import { ACCOUNT_PASSWORD_MIN_LENGTH } from '@/lib/security/password-policy';

/**
 * A self-provisioned vault master password is the user's account password.
 * This module keeps the Better Auth credential row identical to the password
 * that actually unlocks the `password` keychain. Managed-keychain passwords are
 * generated, never user-known, and must never be mirrored here.
 */

const attemptBuckets = new Map<string, { count: number; resetAt: number }>();
const ATTEMPT_WINDOW_MS = 60_000;
const ATTEMPT_MAX_PER_WINDOW = 20;

function parseKeychainMetadata(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...(raw as Record<string, any>) };
  const text = String(raw);
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : { params: text };
  } catch {
    return { params: text };
  }
}

/**
 * Binds the credential hash to one exact keychain wrapping. Rotating the
 * masterpass rewrites the wrapped key/salt, which changes the fingerprint and
 * invalidates a stale "synced" marker without any explicit cleanup.
 */
function authSyncFingerprint(
  credentialHash: string,
  row: { encryptedPayload: string; nonce: string | null },
): string {
  return createHash('sha256')
    .update(`${credentialHash}\u0000${row.encryptedPayload}\u0000${row.nonce || ''}`)
    .digest('hex');
}

async function passwordKeychainRows(userId: string) {
  return db
    .select({
      id: schema.keychain.id,
      encryptedPayload: schema.keychain.encryptedPayload,
      nonce: schema.keychain.nonce,
      metadata: schema.keychain.metadata,
    })
    .from(schema.keychain)
    .where(and(eq(schema.keychain.userId, userId), eq(schema.keychain.type, 'password')));
}

function matchesSyncMarker(
  rows: Awaited<ReturnType<typeof passwordKeychainRows>>,
  credentialHash: string,
): boolean {
  return rows.some((row) => {
    if (!row.encryptedPayload) return false;
    const marker = parseKeychainMetadata(row.metadata).authSync;
    return (
      marker &&
      typeof marker.fingerprint === 'string' &&
      marker.fingerprint === authSyncFingerprint(credentialHash, row)
    );
  });
}

/** True when some password row already carries a matching `authSync` marker. */
async function isCredentialSynced(userId: string, credentialHash: string): Promise<boolean> {
  return matchesSyncMarker(await passwordKeychainRows(userId), credentialHash);
}

export type MasterpassSyncStatus = {
  /** A `password` keychain row exists — the user has a personal vault. */
  hasVault: boolean;
  /** A Better Auth credential row exists — password sign-in is possible. */
  hasCredential: boolean;
  /** The credential hash and the current keychain wrapping share an authSync fingerprint. */
  synced: boolean;
};

/**
 * Login-time probe. One credential read + one keychain read + SHA-256 only —
 * never Argon2/scrypt — so it is safe on every email-check debounce. `synced`
 * means the vault master password is provably the same as the account password.
 */
export async function getMasterpassSyncStatus(userId: string): Promise<MasterpassSyncStatus> {
  if (!userId) return { hasVault: false, hasCredential: false, synced: false };
  const [credentialRows, rows] = await Promise.all([
    db
      .select({ password: schema.account.password })
      .from(schema.account)
      .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'credential')))
      .limit(1),
    passwordKeychainRows(userId),
  ]);
  const credentialHash = credentialRows[0]?.password || null;
  return {
    hasVault: rows.length > 0,
    hasCredential: Boolean(credentialHash),
    synced: Boolean(credentialHash) && matchesSyncMarker(rows, credentialHash as string),
  };
}

/**
 * Stamps every password row with the current sync fingerprint. Best-effort:
 * losing the marker only costs one extra scrypt verify on the next unlock.
 */
async function recordCredentialSync(userId: string, credentialHash: string): Promise<void> {
  try {
    const rows = await passwordKeychainRows(userId);
    if (!rows.length) return;
    const now = new Date();
    await Promise.all(
      rows.map((row) => {
        if (!row.encryptedPayload) return Promise.resolve();
        const metadata = parseKeychainMetadata(row.metadata);
        metadata.authSync = {
          fingerprint: authSyncFingerprint(credentialHash, row),
          at: now.toISOString(),
        };
        return db
          .update(schema.keychain)
          .set({ metadata: JSON.stringify(metadata), updatedAt: now.toISOString() })
          .where(eq(schema.keychain.id, row.id));
      }),
    );
  } catch {}
}

function consumeAttempt(userId: string): boolean {
  const now = Date.now();
  if (attemptBuckets.size > 5000) attemptBuckets.clear();
  const bucket = attemptBuckets.get(userId);
  if (!bucket || bucket.resetAt <= now) {
    attemptBuckets.set(userId, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= ATTEMPT_MAX_PER_WINDOW;
}

/** Proves the password unwraps at least one self-provisioned keychain row. */
export async function verifyMasterPasswordForUser(userId: string, password: string): Promise<boolean> {
  if (!userId || !password) return false;
  const rows = await db
    .select({
      encryptedPayload: schema.keychain.encryptedPayload,
      nonce: schema.keychain.nonce,
      metadata: schema.keychain.metadata,
    })
    .from(schema.keychain)
    .where(and(eq(schema.keychain.userId, userId), eq(schema.keychain.type, 'password')));

  for (const row of rows) {
    if (!row.encryptedPayload || !row.nonce) continue;
    let params: any = row.metadata;
    if (typeof params === 'string') {
      try { params = JSON.parse(params); } catch {}
    }
    const mek = await deriveMekFromMasterPassword({
      password,
      salt: row.nonce,
      wrappedKey: row.encryptedPayload,
      params,
    }).catch(() => null);
    if (mek) {
      mek.fill(0);
      return true;
    }
  }
  return false;
}

export type MasterpassSyncResult = { success: true; changed: boolean };

export async function syncMasterPasswordToBetterAuth(
  userId: string,
  password: string,
  opts: { allowLegacyShort?: boolean; unlockProven?: boolean } = {},
): Promise<MasterpassSyncResult> {
  if (!userId || !password) throw new Error('INVALID_MASTER_PASSWORD');
  if (!opts.allowLegacyShort && password.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
    throw new Error('PASSWORD_TOO_SHORT');
  }
  if (!consumeAttempt(userId)) throw new Error('SYNC_THROTTLED');

  const { auth } = await import('@/lib/auth/better-auth');
  const ctx = await auth.$context;

  const credentialRows = await db
    .select({ id: schema.account.id, password: schema.account.password })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'credential')))
    .limit(1);
  const credential = credentialRows[0] || null;

  const currentHash = credential?.password || null;

  // Fast steady state: after a caller-proven unlock, a matching sync marker
  // (credential hash bound to this exact keychain wrapping) means neither an
  // Argon2 unwrap nor a scrypt verify is needed.
  if (currentHash && opts.unlockProven) {
    const synced = await isCredentialSynced(userId, currentHash).catch(() => false);
    if (synced) return { success: true, changed: false };
  }

  // Cheap fallback: a matching credential hash confirms the password without
  // touching the keychain, and heals the marker for the next unlock.
  if (currentHash) {
    const matches = await ctx.password
      .verify({ hash: currentHash, password })
      .catch(() => false);
    if (matches) {
      await recordCredentialSync(userId, currentHash);
      return { success: true, changed: false };
    }
  }

  // Any write requires proof that this password actually opens the vault.
  if (!(await verifyMasterPasswordForUser(userId, password))) {
    throw new Error('INVALID_MASTER_PASSWORD');
  }

  const passwordHash = await ctx.password.hash(password);
  if (credential) {
    // Target the exact credential row: internalAdapter.updatePassword assumes
    // accountId === userId, which imported rows do not always follow.
    await db
      .update(schema.account)
      .set({ password: passwordHash, updatedAt: new Date() })
      .where(eq(schema.account.id, credential.id));
  } else {
    await ctx.internalAdapter.createAccount({
      userId,
      providerId: 'credential',
      accountId: userId,
      password: passwordHash,
    });
  }
  await recordCredentialSync(userId, passwordHash);
  void import('@/lib/services/internal/team-audit')
    .then(({ recordTeamAuditEvent }) =>
      recordTeamAuditEvent({
        userId,
        action: 'masterpass.rotated',
        resourceType: 'account',
        resourceId: userId,
      }),
    )
    .catch(() => {});
  return { success: true, changed: true };
}
