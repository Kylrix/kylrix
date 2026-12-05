type Entry = { data: unknown; expiresAt: number };

/**
 * Small per-process read cache: short TTL + in-flight coalescing.
 * Server actions are separate POSTs, so React `cache()` cannot dedupe them;
 * this stops N components mounting (or StrictMode double renders) from
 * re-running the same query N times. Mutations must call `invalidate`.
 */
export function createReadCache(defaultTtlMs = 30_000) {
  const entries = new Map<string, Entry>();
  const inflight = new Map<string, Promise<unknown>>();

  function isCacheable(data: unknown) {
    return !(data && typeof data === 'object' && (data as any).success === false);
  }

  return {
    run<T>(key: string, loader: () => Promise<T>, ttlMs = defaultTtlMs): Promise<T> {
      const hit = entries.get(key);
      if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.data as T);

      const pending = inflight.get(key);
      if (pending) return pending as Promise<T>;

      const promise = loader()
        .then((data) => {
          if (ttlMs > 0 && isCacheable(data)) {
            entries.set(key, { data, expiresAt: Date.now() + ttlMs });
          }
          return data;
        })
        .finally(() => {
          if (inflight.get(key) === promise) inflight.delete(key);
        });

      inflight.set(key, promise);
      return promise;
    },

    invalidate(prefix: string) {
      for (const key of Array.from(entries.keys())) {
        if (key.startsWith(prefix)) entries.delete(key);
      }
    },

    clear() {
      entries.clear();
    },
  };
}
