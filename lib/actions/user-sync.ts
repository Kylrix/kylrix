'use server';

import { getActor } from '@/lib/actions/secure-ops';
import { broadcastRealtimeEvent } from '@/lib/realtime/partykit';
import {
  deleteUserSyncState,
  readUserSyncState,
  writeUserSyncState,
  type UserSyncEntry,
} from '@/lib/sync/user-sync-state';

async function requireActor(jwt?: string) {
  const actor = await getActor(jwt).catch(() => null);
  if (!actor?.$id) throw new Error('Unauthorized');
  return actor;
}

async function broadcastUserSync(userId: string, entries: UserSyncEntry[]): Promise<void> {
  for (const entry of entries) {
    try {
      await broadcastRealtimeEvent({
        tableId: 'user_sync_state',
        rowId: `${userId}:${entry.key}`,
        action: 'update',
        userId,
        payload: {
          userId,
          key: entry.key,
          value: entry.value,
          updatedAt: entry.updatedAt,
        },
      });
    } catch (err) {
      console.warn('[user-sync] broadcast failed:', (err as Error)?.message || err);
    }
  }
}

/**
 * Read one or more synced keys, or everything under a prefix. Called on mount
 * by clients restoring cross-device state.
 */
export async function getUserSyncStateAction(
  params: { keys?: string[]; prefix?: string | null } = {},
  jwt?: string,
): Promise<{ states: Record<string, unknown>; updatedAt: Record<string, string> }> {
  const actor = await requireActor(jwt);
  const entries = await readUserSyncState({
    userId: actor.$id,
    keys: Array.isArray(params.keys) ? params.keys : undefined,
    prefix: params.prefix || null,
  });
  const states: Record<string, unknown> = {};
  const updatedAt: Record<string, string> = {};
  for (const entry of entries) {
    states[entry.key] = entry.value;
    updatedAt[entry.key] = entry.updatedAt;
  }
  return { states, updatedAt };
}

/** Write one key. Last write wins; the server clock is authoritative. */
export async function setUserSyncStateAction(
  params: { key: string; value: unknown },
  jwt?: string,
): Promise<{ key: string; updatedAt: string }> {
  const actor = await requireActor(jwt);
  const [entry] = await writeUserSyncState({
    userId: actor.$id,
    entries: [{ key: params.key, value: params.value }],
  });
  await broadcastUserSync(actor.$id, [entry]);
  return { key: entry.key, updatedAt: entry.updatedAt };
}

/** Write several keys in one round-trip (workspace + section + session, etc.). */
export async function setUserSyncStateBatchAction(
  params: { entries: Array<{ key: string; value: unknown }> },
  jwt?: string,
): Promise<{ entries: UserSyncEntry[] }> {
  const actor = await requireActor(jwt);
  const entries = await writeUserSyncState({
    userId: actor.$id,
    entries: Array.isArray(params.entries) ? params.entries : [],
  });
  await broadcastUserSync(actor.$id, entries);
  return { entries };
}

export async function deleteUserSyncStateAction(
  params: { key: string },
  jwt?: string,
): Promise<{ deleted: boolean }> {
  const actor = await requireActor(jwt);
  await deleteUserSyncState({ userId: actor.$id, key: params.key });
  await broadcastUserSync(actor.$id, [
    { key: params.key, value: null, updatedAt: new Date().toISOString() },
  ]);
  return { deleted: true };
}
