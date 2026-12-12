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
  opts: { allowLegacyShort?: boolean } = {},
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

  // Cheap steady state: a matching hash means there is nothing to update and
  // no reason to pay for a second Argon2 unwrap.
  if (credential?.password) {
    const matches = await ctx.password
      .verify({ hash: credential.password, password })
      .catch(() => false);
    if (matches) return { success: true, changed: false };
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
  return { success: true, changed: true };
}
