import { AsyncLocalStorage } from 'node:async_hooks';
import type { FlowSurface } from '@/lib/flows/manifest';

/**
 * Tracks which transport is executing a write so flows can honour surface
 * restrictions (a web-UI flow must never fire because of an API call).
 */
export type SurfaceContext = {
  surface: Extract<FlowSurface, 'web' | 'api' | 'mcp'>;
  userId?: string | null;
};

const storage = new AsyncLocalStorage<SurfaceContext>();

export function runWithSurfaceContext<T>(ctx: SurfaceContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function getSurfaceContext(): SurfaceContext | null {
  return storage.getStore() || null;
}
