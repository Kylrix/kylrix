import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { account } from '@/lib/db/schema';

export const AGENTID_PROVIDER_ID = 'agentid';

export async function isAgentAccount(userId: string): Promise<boolean> {
  if (!userId) return false;
  const rows = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, AGENTID_PROVIDER_ID)))
    .limit(1);
  return rows.length > 0;
}
