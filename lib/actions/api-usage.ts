'use server';

import { Query } from '@/lib/data';
import { systemTables } from '@/lib/data/system-tables';
import { KYLRIX_CONFIG } from '@/lib/data';
import { getActor } from '@/lib/actions/secure-ops';
import { resolveApiRateLimits } from '@/lib/api/rate-limits';

const DB = KYLRIX_CONFIG.DATABASES.FLOW;
const USER_RATE = 'api_user_rate_state';

function minuteKey(d: Date) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function dayKey(d: Date) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

type ApiUsageSnapshot = {
  tier: string;
  perMinute: number;
  perDay: number;
  usedMinute: number;
  usedDay: number;
  remainingMinute: number;
  remainingDay: number;
  resetMinuteEpoch: number;
  resetDayEpoch: number;
};

/**
 * Read-only view of the caller's own API rate buckets. Never increments — the
 * meter must not consume the quota it displays.
 */
export async function getMyApiUsageAction(jwt?: string): Promise<ApiUsageSnapshot> {
  const user = await getActor(jwt);
  if (!user?.$id) throw new Error('Unauthorized');

  const limits = await resolveApiRateLimits(user.$id);
  const now = new Date();

  let minuteCount = 0;
  let dayCount = 0;
  try {
    const res = await systemTables().listRows({
      databaseId: DB,
      tableId: USER_RATE,
      queries: [Query.equal('userId', user.$id), Query.limit(1)],
    });
    const row: any = res.rows[0];
    if (row) {
      if (row.minuteKey === minuteKey(now)) minuteCount = Number(row.minuteCount) || 0;
      if (row.hourKey === dayKey(now)) dayCount = Number(row.hourCount) || 0;
    }
  } catch {
    // Meter is best-effort; an unreadable row simply means "no usage yet".
  }

  const resetMinuteEpoch = Math.floor((Math.floor(now.getTime() / 60000) * 60000 + 60000) / 1000);
  const resetDayEpoch = Math.floor((Math.floor(now.getTime() / 86400000) * 86400000 + 86400000) / 1000);

  return {
    tier: limits.tier,
    perMinute: limits.perMinute,
    perDay: limits.perDay,
    usedMinute: minuteCount,
    usedDay: dayCount,
    remainingMinute: Math.max(0, limits.perMinute - minuteCount),
    remainingDay: Math.max(0, limits.perDay - dayCount),
    resetMinuteEpoch,
    resetDayEpoch,
  };
}
