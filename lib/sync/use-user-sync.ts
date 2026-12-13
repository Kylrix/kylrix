'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { setUserSyncStateAction } from '@/lib/actions/user-sync';
import {
  fetchSyncedValue,
  readSyncedLocal,
  signatureOf as signature,
  subscribeSyncedKey,
  writeSyncedLocal,
} from '@/lib/sync/user-sync-client';

/**
 * Cross-device user state, layered:
 *   1. localStorage gives an instant paint on this device.
 *   2. `user_sync_state` is the shared, authoritative copy.
 *   3. PartyKit pushes other-device writes into every open tab.
 *
 * Writes are debounced; the server clock stamps `updatedAt`, which is used for
 * last-write-wins comparison. A local edit made while a remote snapshot is in
 * flight is never clobbered by that snapshot.
 */

export { pushSyncedValue, subscribeSyncedKey } from '@/lib/sync/user-sync-client';

export type UseUserSyncOptions<T> = {
  debounceMs?: number;
  enabled?: boolean;
  /** Called when another device's write is applied (never for local edits). */
  onRemoteChange?: (value: T) => void;
};

export function useUserSyncState<T>(
  userId: string | null | undefined,
  key: string,
  initialValue: T,
  options: UseUserSyncOptions<T> = {},
): [T, (next: T | ((prev: T) => T)) => void] {
  const { debounceMs = 500, enabled = true, onRemoteChange } = options;
  const active = Boolean(enabled && userId && userId !== 'guest');

  const initialRef = useRef(initialValue);
  initialRef.current = initialValue;

  const [value, setValueState] = useState<T>(initialValue);
  const valueRef = useRef<T>(initialValue);
  const updatedAtRef = useRef<string>('');
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRemoteChangeRef = useRef(onRemoteChange);
  onRemoteChangeRef.current = onRemoteChange;

  const applyRemote = useCallback(
    (next: T, updatedAt: string) => {
      const changed = signature(next) !== signature(valueRef.current);
      valueRef.current = next;
      updatedAtRef.current = updatedAt;
      dirtyRef.current = false;
      if (userId) writeSyncedLocal(userId, key, next, updatedAt);
      if (changed) {
        setValueState(next);
        try {
          onRemoteChangeRef.current?.(next);
        } catch {
          /* subscriber errors must not break sync */
        }
      }
    },
    [key, userId],
  );

  const flush = useCallback(async () => {
    if (!active || !userId) return;
    const snapshot = valueRef.current;
    const snapshotSig = signature(snapshot);
    try {
      const res = await setUserSyncStateAction({ key, value: snapshot });
      // Only mark clean if nothing changed while the write was in flight.
      if (signature(valueRef.current) === snapshotSig) {
        dirtyRef.current = false;
        updatedAtRef.current = res.updatedAt;
        writeSyncedLocal(userId, key, snapshot, res.updatedAt);
      }
    } catch {
      /* offline — local copy survives, next edit retries */
    }
  }, [active, key, userId]);

  // Hydrate: local cache first (instant), then the shared server copy.
  useEffect(() => {
    if (!active || !userId) return;
    let cancelled = false;

    const local = readSyncedLocal<T>(userId, key);
    if (local.value !== undefined) {
      valueRef.current = local.value as T;
      updatedAtRef.current = local.updatedAt;
      setValueState(local.value as T);
    } else {
      valueRef.current = initialRef.current;
      updatedAtRef.current = '';
    }
    dirtyRef.current = false;

    void (async () => {
      const remote = await fetchSyncedValue<T>(userId, key);
      if (cancelled) return;
      if (remote.value === undefined && !remote.updatedAt) {
        // First device to ever use this key: seed the shared copy.
        if (local.value !== undefined) void flush();
        return;
      }
      if (dirtyRef.current) return;
      if (remote.updatedAt && remote.updatedAt < (local.updatedAt || '')) return;
      applyRemote(remote.value as T, remote.updatedAt);
    })();

    return () => {
      cancelled = true;
    };
    // `flush` is stable per key/user; initial refs intentionally excluded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, userId, key]);

  // Live updates from other devices/tabs.
  useEffect(() => {
    if (!active || !userId) return;
    return subscribeSyncedKey(userId, key, (next, updatedAt) => {
      if (!updatedAt || updatedAt <= (updatedAtRef.current || '')) return;
      applyRemote(next as T, updatedAt);
    });
  }, [active, userId, key, applyRemote]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      if (!active || !userId) {
        // Signed-out/local-only mode still needs to drive UI state.
        const resolved = typeof next === 'function' ? (next as (prev: T) => T)(valueRef.current) : next;
        valueRef.current = resolved;
        setValueState(resolved);
        return;
      }
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(valueRef.current) : next;
      if (signature(resolved) === signature(valueRef.current)) return;
      valueRef.current = resolved;
      setValueState(resolved);
      dirtyRef.current = true;
      const provisional = new Date().toISOString();
      updatedAtRef.current = provisional;
      writeSyncedLocal(userId, key, resolved, provisional);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void flush();
      }, debounceMs);
    },
    [active, userId, key, debounceMs, flush],
  );

  return [value, setValue];
}
