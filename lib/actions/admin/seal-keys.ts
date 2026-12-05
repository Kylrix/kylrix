'use server';

import { getActor } from '@/lib/actions/secure-ops';
import { requireAdmin } from '@/lib/services/internal/admin';
import {
  disableManagedKeys,
  finalizeSealRotation,
  getSealRootStatus,
  listManagedSealUsers,
  rotateEnvRoot,
} from '@/lib/security/seal-keys';

async function requireAdminActor(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor) throw new Error('Unauthorized');
  requireAdmin(actor);
  return actor;
}

export async function getSealKeyStatusAction(jwt?: string) {
  await requireAdminActor(jwt);
  const status = await getSealRootStatus();
  const recentManagedUsers = await listManagedSealUsers(25);
  return { ...status, recentManagedUsers };
}

/**
 * Generates a fresh KYLRIX_MEK root, re-seals the active seal root under it and
 * returns the new env value once. Vault data and per-user seal keys are never
 * re-encrypted. The old env key keeps working until finalizeSealRotationAction.
 */
export async function rotateSealKeyAction(jwt?: string) {
  await requireAdminActor(jwt);
  return rotateEnvRoot();
}

export async function finalizeSealRotationAction(jwt?: string) {
  await requireAdminActor(jwt);
  return finalizeSealRotation();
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
  await requireAdminActor(jwt);
  const target = String(userId || '').trim();
  if (!target) throw new Error('userId is required');
  await disableManagedKeys(target);
  return { success: true, userId: target };
}
