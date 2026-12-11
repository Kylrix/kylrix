'use server';

import { getActor } from '@/lib/actions/secure-ops/shared';

/**
 * Server-only bridge for share links on legacy vault rows without a surfaced
 * DEK. The client must never import `@/lib/api/resources` directly: that chain
 * reaches the Better Auth adapter and throws in production browsers.
 */
function sessionActor(userId: string) {
  return { userId, kind: 'session', scopes: ['*'] } as any;
}

export async function prepareCredentialShareDekAction(
  id: string,
  fields: Record<string, unknown>,
  mek: string,
): Promise<{ dek: string }> {
  const actor = await getActor();
  if (!actor?.$id) throw new Error('Unauthorized');
  if (!mek) throw new Error('Unlock your vault to create a share link');

  const { ApiResources } = await import('@/lib/api/resources');
  const updated = await ApiResources.updateVaultItem(sessionActor(actor.$id), id, fields, { mek });
  const dek = (updated as any)?.dek || null;
  if (!dek) throw new Error('Could not prepare this credential for sharing');
  return { dek };
}

export async function prepareTotpShareDekAction(
  id: string,
  fields: Record<string, unknown>,
  mek: string,
): Promise<{ dek: string }> {
  const actor = await getActor();
  if (!actor?.$id) throw new Error('Unauthorized');
  if (!mek) throw new Error('Unlock your vault to create a share link');

  const { ApiResources } = await import('@/lib/api/resources');
  const updated = await ApiResources.updateTotpSecret(sessionActor(actor.$id), id, fields, { mek });
  const dek = (updated as any)?.dek || null;
  if (!dek) throw new Error('Could not prepare this code for sharing');
  return { dek };
}
