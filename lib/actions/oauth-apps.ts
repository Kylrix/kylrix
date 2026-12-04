'use server';

import { getActor } from '@/lib/actions/secure-ops/shared';

/** Revokes every access/refresh token issued to an OAuth app owned by the caller. */
export async function revokeOAuthAppTokensAction(appId: string) {
  const actor = await getActor();
  if (!actor?.$id) throw new Error('Unauthorized');

  const { db } = await import('@/lib/db');
  const schema = await import('@/lib/db/schema');
  const { and, eq } = await import('drizzle-orm');

  const owned = await db
    .select({ clientId: schema.oauthClient.clientId })
    .from(schema.oauthClient)
    .where(
      and(
        eq(schema.oauthClient.clientId, appId),
        eq(schema.oauthClient.userId, actor.$id)
      )
    )
    .limit(1);
  if (owned.length === 0) throw new Error('App not found');

  const revoked = new Date();
  await db
    .update(schema.oauthRefreshToken)
    .set({ revoked })
    .where(eq(schema.oauthRefreshToken.clientId, appId));
  await db
    .update(schema.oauthAccessToken)
    .set({ revoked })
    .where(eq(schema.oauthAccessToken.clientId, appId));

  return { success: true };
}
