import { client } from '@/lib/db';

/**
 * Anti-abuse rails for unauthenticated-heavy create paths. These are not plan
 * quotas — the product promises unlimited workspaces and collaborators — they
 * only stop scripted floods from exhausting the shared database. Caps sit far
 * above anything a human or normal agent session produces.
 */

function positiveIntEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

export const WORKSPACE_CREATE_DAILY_CAP = positiveIntEnv('KYLRIX_WORKSPACE_CREATE_DAILY_CAP', 200);
export const PAT_CREATE_DAILY_CAP = positiveIntEnv('KYLRIX_PAT_CREATE_DAILY_CAP', 100);

/** `created_at` is mixed across import eras; normalize before comparing. */
const CREATED_SECONDS_SQL = `CAST(CASE
  WHEN typeof(created_at) IN ('integer', 'real') OR created_at GLOB '[0-9]*'
    THEN CASE WHEN CAST(created_at AS INTEGER) > 100000000000 THEN CAST(created_at AS INTEGER) / 1000 ELSE CAST(created_at AS INTEGER) END
  ELSE strftime('%s', created_at)
END AS INTEGER)`;

async function countCreatedSince(table: string, userColumn: string, userId: string): Promise<number> {
  const res = await client.execute({
    sql: `SELECT COUNT(*) AS total FROM ${table} WHERE ${userColumn} = ? AND ${CREATED_SECONDS_SQL} >= strftime('%s', 'now') - 86400`,
    args: [userId],
  });
  return Number((res.rows[0] as any)?.total) || 0;
}

function railError(label: string, cap: number): Error {
  const err = new Error(
    `Creation limit reached: ${cap} ${label} in the last 24 hours. This anti-abuse limit resets on a rolling basis.`,
  );
  (err as any).status = 429;
  (err as any).code = 'creation_limit_exceeded';
  return err;
}

export async function enforceWorkspaceCreationRail(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const created = await countCreatedSince('workspaces', 'creator_id', userId);
    if (created >= WORKSPACE_CREATE_DAILY_CAP) throw railError('workspaces', WORKSPACE_CREATE_DAILY_CAP);
  } catch (err: any) {
    if (err?.code === 'creation_limit_exceeded') throw err;
    // Fail open: a metrics query must never block legitimate workspace creation.
  }
}

export async function enforcePatCreationRail(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const created = await countCreatedSince('apikey', 'user_id', userId);
    if (created >= PAT_CREATE_DAILY_CAP) throw railError('API keys', PAT_CREATE_DAILY_CAP);
  } catch (err: any) {
    if (err?.code === 'creation_limit_exceeded') throw err;
  }
}
