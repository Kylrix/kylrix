'use client';

/**
 * Transient local-first snapshots: the last known server state, kept alive on the
 * device so screens hydrate instantly and revalidate in the background.
 * Snapshots are discarded after `ttl` and are always safe to miss.
 */
type SnapshotEnvelope = { v: unknown; at: number };

const key = (name: string) => `kylrix:snapshot:${name}`;

export function readSnapshot<T>(name: string, ttlMs: number): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key(name));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SnapshotEnvelope;
    if (!parsed || typeof parsed.at !== 'number') return null;
    if (Date.now() - parsed.at > ttlMs) {
      window.localStorage.removeItem(key(name));
      return null;
    }
    return parsed.v as T;
  } catch {
    return null;
  }
}

export function writeSnapshot<T>(name: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key(name), JSON.stringify({ v: value, at: Date.now() }));
  } catch {}
}

export function clearSnapshot(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key(name));
  } catch {}
}
