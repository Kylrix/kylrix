import type { AsyncLocalStorage as AsyncLocalStorageType } from 'node:async_hooks';
import type { FlowSurface } from '@/lib/flows/manifest';

/**
 * Tracks which transport is executing a write so flows can honour surface
 * restrictions (a web-UI flow must never fire because of an API call).
 *
 * The repository is imported by isomorphic code, so `node:async_hooks` must
 * never appear as a static import: Turbopack fails to build browser chunks
 * that reference it. Resolve it at runtime on the server only.
 */
export type SurfaceContext = {
  surface: Extract<FlowSurface, 'web' | 'api' | 'mcp'>;
  userId?: string | null;
};

function createStorage(): AsyncLocalStorageType<SurfaceContext> | null {
  if (typeof window !== 'undefined') return null;
  try {
    const proc = (globalThis as any).process;
    const mod = proc?.getBuiltinModule?.('node:async_hooks');
    if (mod?.AsyncLocalStorage) return new mod.AsyncLocalStorage();
  } catch {
    // Older Node: fall through to a no-op context.
  }
  return null;
}

const storage = createStorage();

export function runWithSurfaceContext<T>(ctx: SurfaceContext, fn: () => T): T {
  return storage ? storage.run(ctx, fn) : fn();
}

export function getSurfaceContext(): SurfaceContext | null {
  return storage?.getStore() || null;
}
