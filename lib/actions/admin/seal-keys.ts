'use server';

import { getActor } from '@/lib/actions/secure-ops';
import { requireAdmin } from '@/lib/services/internal/admin';
import { parseStrictKeyMaterial } from '@/lib/crypto/kylrix-mek';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { ulid } from '@/lib/utils/ulid';
import {
  disableManagedKeys,
  finalizeSealRotation,
  getSealRootStatus,
  importOperatorRoot,
  listManagedSealUsers,
  rotateEnvRoot,
} from '@/lib/security/seal-keys';

async function requireAdminActor(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor) throw new Error('Unauthorized');
  requireAdmin(actor);
  return actor;
}

/**
 * Root-key operations are irreversible for live vault wrappers, so each action
 * requires an explicit confirmation phrase and is capped per admin per hour.
 * A compromised admin session cannot loop rotations to exhaust or wedge escrow.
 */
const OP_LIMIT = 5;
const OP_WINDOW_MS = 60 * 60 * 1000;
const opWindows = new Map<string, number[]>();

function enforceRootOpRateLimit(actorId: string, operation: string): void {
  const now = Date.now();
  const key = `${actorId}:${operation}`;
  const hits = (opWindows.get(key) || []).filter((ts) => now - ts < OP_WINDOW_MS);
  if (hits.length >= OP_LIMIT) {
    throw new Error('Too many root-key operations. Try again later.');
  }
  hits.push(now);
  opWindows.set(key, hits);
}

function requireConfirmation(actual: string, expected: string): void {
  if (String(actual || '').trim().toUpperCase() !== expected) {
    throw new Error(`Confirmation phrase must be "${expected}"`);
  }
}

async function auditRootOp(
  actorId: string,
  action: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    // Direct insert: insertSecurityLogTurso rejects calls that carry the
    // `next-action` header, which is exactly what a server action has.
    await db.insert(schema.securityLogs).values({
      id: ulid(),
      userId: actorId,
      action,
      status: 'success',
      metadata: JSON.stringify(metadata),
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Audit failures must never block an operator rotation.
  }
}

export async function getSealKeyStatusAction(jwt?: string) {
  await requireAdminActor(jwt);
  const status = await getSealRootStatus();
  const recentManagedUsers = await listManagedSealUsers(25);
  return { ...status, recentManagedUsers };
}

/**
 * Seals operator-supplied root key material under the running KYLRIX_MEK and
 * makes it the active root. Existing user seal keys are re-sealed, so managed
 * wrappers keep opening; vault ciphertext is never re-encrypted. The plaintext
 * root is never returned or persisted.
 */
export async function importSealRootKeyAction(
  rootKey: string,
  confirmation: string,
  jwt?: string,
) {
  const actor = await requireAdminActor(jwt);
  requireConfirmation(confirmation, 'STORE ROOT KEY');
  enforceRootOpRateLimit(actor.$id, 'import');

  const key = parseStrictKeyMaterial(rootKey, 'Root key');
  const result = await importOperatorRoot(key);
  key.fill(0);

  await auditRootOp(actor.$id, 'admin.seal_root.import', {
    version: result.version,
    fingerprint: result.fingerprint,
    resealedUsers: result.resealedUsers,
  });

  return result;
}

/**
 * Generates a fresh KYLRIX_MEK root, re-seals the active seal root under it and
 * returns the new env value once. Vault data and per-user seal keys are never
 * re-encrypted. The old env key keeps working until finalizeSealRotationAction.
 */
export async function rotateSealKeyAction(confirmation: string, jwt?: string) {
  const actor = await requireAdminActor(jwt);
  requireConfirmation(confirmation, 'ROTATE');
  enforceRootOpRateLimit(actor.$id, 'rotate');

  const result = await rotateEnvRoot();
  await auditRootOp(actor.$id, 'admin.seal_root.rotate', {
    version: result.version,
    fingerprint: result.fingerprint,
  });
  return result;
}

export async function finalizeSealRotationAction(confirmation: string, jwt?: string) {
  const actor = await requireAdminActor(jwt);
  requireConfirmation(confirmation, 'FINALIZE');
  enforceRootOpRateLimit(actor.$id, 'finalize');

  const result = await finalizeSealRotation();
  await auditRootOp(actor.$id, 'admin.seal_root.finalize', { removed: result.removed });
  return result;
}

export async function listManagedKeyUsersAction(jwt?: string, limit = 100) {
  await requireAdminActor(jwt);
  return listManagedSealUsers(limit);
}

/**
 * Revokes a user's managed wrapper and turns convenience mode off for them, so
 * the wrapper is not silently re-minted on their next unlock.
 */
export async function revokeManagedKeyForUserAction(userId: string, jwt?: string) {
  const actor = await requireAdminActor(jwt);
  enforceRootOpRateLimit(actor.$id, 'revoke');
  const target = String(userId || '').trim();
  if (!target) throw new Error('userId is required');
  await disableManagedKeys(target);
  await auditRootOp(actor.$id, 'admin.seal_root.revoke_user', { userId: target });
  return { success: true, userId: target };
}
