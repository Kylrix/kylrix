import {
  getUserSyncStateAction,
  setUserSyncStateAction,
} from '@/lib/actions/user-sync';
import { partyRealtime } from '@/lib/realtime/partykit';

/**
 * Framework-free half of the cross-device sync layer so server actions and
 * non-React stores can mirror state without importing the React hook module.
 */

const LOCAL_PREFIX = 'kylrix_sync_v1';

function localValueKey(userId: string, key: string) {
  return `${LOCAL_PREFIX}_${userId}_${key}`;
}

function localMetaKey(userId: string, key: string) {
  return `${LOCAL_PREFIX}_${userId}_${key}__at`;
}

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function safeParse(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function readSyncedLocal<T>(userId: string, key: string): { value: T | undefined; updatedAt: string } {
  if (!hasStorage() || !userId) return { value: undefined, updatedAt: '' };
  const value = safeParse(window.localStorage.getItem(localValueKey(userId, key))) as T | undefined;
  const updatedAt = window.localStorage.getItem(localMetaKey(userId, key)) || '';
  return { value, updatedAt };
}

export function writeSyncedLocal<T>(userId: string, key: string, value: T, updatedAt: string) {
  if (!hasStorage() || !userId) return;
  try {
    window.localStorage.setItem(localValueKey(userId, key), JSON.stringify(value ?? null));
    window.localStorage.setItem(localMetaKey(userId, key), updatedAt);
  } catch {
    /* quota exceeded — server copy still exists */
  }
}

/** Fire-and-forget write for non-React modules (agentic store, drafts). */
export async function pushSyncedValue(userId: string | null | undefined, key: string, value: unknown): Promise<string | null> {
  if (!userId || userId === 'guest') return null;
  try {
    const res = await setUserSyncStateAction({ key, value });
    writeSyncedLocal(userId, key, value, res.updatedAt);
    return res.updatedAt;
  } catch {
    return null;
  }
}

export async function fetchSyncedValue<T>(
  userId: string | null | undefined,
  key: string,
): Promise<{ value: T | undefined; updatedAt: string }> {
  if (!userId || userId === 'guest') return { value: undefined, updatedAt: '' };
  try {
    const res = await getUserSyncStateAction({ keys: [key] });
    return {
      value: (key in res.states ? res.states[key] : undefined) as T | undefined,
      updatedAt: res.updatedAt[key] || '',
    };
  } catch {
    return { value: undefined, updatedAt: '' };
  }
}

/**
 * Realtime `user_sync_state` event source shared by the hook and plain modules.
 * Returns an unsubscribe function. Filters to the matching user + key.
 */
export function subscribeSyncedKey(
  userId: string | null | undefined,
  key: string,
  handler: (value: unknown, updatedAt: string) => void,
): () => void {
  if (!userId || userId === 'guest') return () => {};
  return partyRealtime.subscribe('user_sync_state', (event: any) => {
    const payload = event?.payload;
    if (!payload || payload.userId !== userId || payload.key !== key) return;
    handler(payload.value, String(payload.updatedAt || ''));
  });
}

export function signatureOf(value: unknown): string {
  try {
    return JSON.stringify(value ?? null);
  } catch {
    return '';
  }
}
