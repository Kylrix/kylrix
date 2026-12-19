'use client';

import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useProjectObjects } from '@/hooks/useProjectObjects';
import { isDefaultWorkspaceObject } from '@/lib/workspaces/is-default-workspace-object';
import { getSharedWorkspaceEntitiesSecure } from '@/lib/actions/secure-ops';
import { account } from '@/lib/data';
import {
  MOVE_OBJECT_EVENT,
  applyWorkspaceMoveToItem,
  workspaceMoveKindsMatch,
} from '@/lib/projects/move-object-to-workspace';

import { useAuth } from '@/context/auth/AuthContext';

// Every mounted list on a shared workspace called the same server action.
// Share one in-flight/remote result per (workspace, kind).
const sharedWorkspaceEntitiesCache = new Map<string, { data: any; expiresAt: number }>();
const sharedWorkspaceEntitiesInflight = new Map<string, Promise<any>>();

async function fetchSharedWorkspaceEntities(
  workspaceId: string,
  entityKind: string,
  force: boolean,
): Promise<{ success: boolean; rows: any[] }> {
  const key = `${workspaceId}:${entityKind}`;
  if (!force) {
    const cached = sharedWorkspaceEntitiesCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.data;
    const inflight = sharedWorkspaceEntitiesInflight.get(key);
    if (inflight) return inflight;
  }

  const promise = (async () => {
    let jwt: string | undefined = undefined;
    try {
      const res = await Promise.race([
        account.createJWT(),
        new Promise<null>((r) => setTimeout(() => r(null), 800)),
      ]);
      jwt = res?.jwt;
    } catch {}
    const result = await getSharedWorkspaceEntitiesSecure(workspaceId, entityKind, jwt);
    const ttl = result?.rows && result.rows.length > 0 ? 20_000 : 3_000;
    sharedWorkspaceEntitiesCache.set(key, { data: result, expiresAt: Date.now() + ttl });
    return result;
  })().finally(() => {
    sharedWorkspaceEntitiesInflight.delete(key);
  });

  sharedWorkspaceEntitiesInflight.set(key, promise);
  return promise;
}

export interface WorkspaceItemLike {
  $id?: string | null;
  id?: string | null;
  projectId?: string | null;
  isWorkspace?: boolean | null;
  [key: string]: any;
}

/**
 * Loads shared workspace entities directly via Server SDK action and caches
 * them in a dedicated LocalEngine pocket for 0ms loads and offline resilience.
 */
export function useSharedWorkspaceEntities<T = any>(
  workspaceId: string | null | undefined,
  entityKind: string,
  isSharedWorkspace: boolean,
): { rows: T[]; loading: boolean; refetch: () => Promise<void> } {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const cacheKey = workspaceId ? `f_shared_ws_${workspaceId}_${entityKind}` : null;

  const load = useCallback(
    async (force = false) => {
      if (!workspaceId || !isSharedWorkspace || !cacheKey) {
        if (mountedRef.current) {
          setRows([]);
          setLoading(false);
        }
        return;
      }

      if (inFlightRef.current && !force) return;
      inFlightRef.current = true;

      // 1. Try local copy first (LocalEngine pocket) for instant 0ms display
      if (!force) {
        try {
          const { LocalEngine } = await import('@/lib/services/LocalEngine');
          const cached = await LocalEngine.cacheGet<T[]>(cacheKey);
          if (Array.isArray(cached) && cached.length > 0 && mountedRef.current) {
            setRows(cached);
            setLoading(false);
            inFlightRef.current = false;
            return;
          } else {
            if (mountedRef.current) {
              setRows([]);
              setLoading(true);
            }
          }
        } catch {
          if (mountedRef.current) {
            setRows([]);
            setLoading(true);
          }
        }
      } else {
        if (mountedRef.current) setLoading(true);
      }

      // 2. Fetch from privileged Server Action using Server SDK
      try {
        const res = await fetchSharedWorkspaceEntities(workspaceId, entityKind, force);
        if (res.success && Array.isArray(res.rows) && mountedRef.current) {
          // Preserve a warm local copy if the server returns an empty page.
          if (res.rows.length > 0 || force) {
            setRows(res.rows);
            const { LocalEngine } = await import('@/lib/services/LocalEngine');
            void LocalEngine.cacheSet(cacheKey, res.rows);
          }
        }
      } catch (err) {
        console.warn('[useSharedWorkspaceEntities] fetch failed:', err);
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) setLoading(false);
      }
    },
    [workspaceId, isSharedWorkspace, cacheKey, entityKind],
  );

  // Instantly clear rows when switching workspaces to prevent cross-workspace ghost items
  useEffect(() => {
    setRows([]);
    void load();
  }, [workspaceId, entityKind, isSharedWorkspace, load]);

  const refetch = useCallback(() => load(true), [load]);

  useEffect(() => {
    if (!workspaceId || !isSharedWorkspace || !cacheKey) return;
    const onMove = (event: Event) => {
      const detail = (event as CustomEvent<any>).detail;
      if (!detail?.entityId) return;
      if (!workspaceMoveKindsMatch(detail.entityKind, entityKind)) return;
      const isSource = detail.sourceWorkspaceId && detail.sourceWorkspaceId === workspaceId;
      const isTarget = detail.targetWorkspaceId && detail.targetWorkspaceId === workspaceId;
      if (!isSource && !isTarget) return;
      sharedWorkspaceEntitiesCache.delete(`${workspaceId}:${entityKind}`);
      setRows((prev) => {
        let next = prev;
        if (isSource && !isTarget) {
          next = prev.filter((row: any) => String(row?.$id || row?.id || '') !== String(detail.entityId));
        } else if (isTarget) {
          const id = String(detail.entityId);
          const baseEntity = detail.entity
            ? applyWorkspaceMoveToItem(detail.entity, {
                entityKind: detail.entityKind,
                targetWorkspaceId: workspaceId,
                updatedAt: detail.updatedAt,
              })
            : null;
          const incoming: any = baseEntity
            ? {
                ...baseEntity,
                $id: (baseEntity as any).$id || id,
                id: (baseEntity as any).id || id,
                projectId: workspaceId,
                workspaceId,
                isWorkspace: true,
              }
            : null;
          if (incoming) {
            const idx = prev.findIndex((row: any) => String(row?.$id || row?.id || '') === id);
            if (idx >= 0) {
              next = [...prev];
              next[idx] = { ...(prev[idx] as any), ...incoming };
            } else {
              next = [incoming as T, ...prev];
            }
          }
        }
        if (next !== prev) {
          void (async () => {
            try {
              const { LocalEngine } = await import('@/lib/services/LocalEngine');
              await LocalEngine.cacheSet(cacheKey, next);
            } catch {}
          })();
        }
        return next;
      });
    };
    window.addEventListener(MOVE_OBJECT_EVENT, onMove);
    return () => window.removeEventListener(MOVE_OBJECT_EVENT, onMove);
  }, [workspaceId, isSharedWorkspace, cacheKey, entityKind]);

  return { rows, loading, refetch };
}

/**
 * Centralized Workspace Item Filter Hook
 * 
 * Filters any list of items (notes, goals, events, forms, credentials, totp, agent_session)
 * based on the active workspace context:
 * 
 * 1. Personal Workspace:
 *    - Uses `isDefaultWorkspaceObject(item)` (i.e. `isWorkspace !== true`).
 * 
 * 2. Owned Custom Workspace (`projectId`):
 *    - Uses the `project_objects` join table (`useProjectObjects(projectId, entityKind)`).
 *    - Includes items if their ID exists in `project_objects` or if `item.projectId === activeWorkspace.id`.
 * 
 * 3. Shared Workspace:
 *    - Uses `useSharedWorkspaceEntities` (Server SDK + LocalEngine pocket) to load shared items
 *      that the visitor does not own in Appwrite, seamlessly merging them into the grid.
 */
export function useWorkspaceFilteredItems<T extends WorkspaceItemLike>(
  items: T[],
  entityKind: 'note' | 'goal' | 'event' | 'form' | 'credential' | 'totp' | 'agent_session' | string,
): { filteredItems: T[]; isCustomWorkspace: boolean; loadingWorkspaceObjects: boolean } {
  const { activeWorkspace, isEntityPendingInActiveWorkspace } = useWorkspace();
  const { user } = useAuth();
  const userId = user?.$id || 'guest';

  const isCustomWorkspace = Boolean(activeWorkspace && !activeWorkspace.isPersonal);
  const isSharedWorkspace = Boolean(
    isCustomWorkspace &&
      (activeWorkspace?.isShared ||
        activeWorkspace?.isAgentic ||
        activeWorkspace?.isPublic ||
        activeWorkspace?.role === 'viewer' ||
        activeWorkspace?.role !== 'owner' ||
        (activeWorkspace?.ownerId && activeWorkspace.ownerId !== userId))
  );
  const customWorkspaceId = isCustomWorkspace ? activeWorkspace?.id : null;

  const { rows: workspaceProjectObjects, loading: loadingWorkspaceObjects } = useProjectObjects(
    customWorkspaceId,
    entityKind,
  );

  const { rows: sharedWorkspaceRows, loading: loadingSharedRows } = useSharedWorkspaceEntities<T>(
    customWorkspaceId,
    entityKind,
    isSharedWorkspace,
  );

  const filteredItems = useMemo(() => {
    const list = Array.isArray(items) ? items : [];

    if (!activeWorkspace || activeWorkspace.isPersonal) {
      return list.filter(isDefaultWorkspaceObject);
    }

    const pid = activeWorkspace.id;
    const registeredIds = new Set(
      workspaceProjectObjects.map((po) => po.entityId).filter(Boolean) as string[],
    );

    const extractItemPid = (item: any): string | null => {
      if (item.projectId) return item.projectId;
      if (item.project_id) return item.project_id;
      if (item.workspaceId) return item.workspaceId;
      if (item.metadata) {
        try {
          const meta = typeof item.metadata === 'string' ? JSON.parse(item.metadata) : item.metadata;
          if (meta?.projectId) return meta.projectId;
          if (meta?.workspaceId) return meta.workspaceId;
        } catch {}
      }
      if (Array.isArray(item.tags)) {
        for (const t of item.tags) {
          if (typeof t === 'string') {
            if (t.startsWith('project:')) return t.slice(8);
            if (t.startsWith('workspace:')) return t.slice(10);
            if (t.startsWith('ws:')) return t.slice(3);
          }
        }
      }
      return null;
    };

    const localMatching = list.filter((item) => {
      const id = item.$id || item.id;
      const itemPid = extractItemPid(item);
      if (!id && !itemPid) return false;
      if (id && registeredIds.has(id)) return true;
      if (itemPid === pid) return true;
      if (item.projectId === pid) return true;
      if ((item as any).isWorkspace === true && itemPid === pid) return true;
      if (id && isEntityPendingInActiveWorkspace(entityKind, id)) return true;
      return false;
    });

    const sortDesc = (a: T, b: T) => {
      const timeA = new Date((a as any).$updatedAt || (a as any).updatedAt || (a as any).$createdAt || (a as any).createdAt || 0).getTime();
      const timeB = new Date((b as any).$updatedAt || (b as any).updatedAt || (b as any).$createdAt || (b as any).createdAt || 0).getTime();
      return timeB - timeA;
    };

    if (isSharedWorkspace || sharedWorkspaceRows.length > 0) {
      const byId = new Map<string, T>();
      // 1. Add shared workspace rows from Server SDK (unsealed by agent MEK)
      sharedWorkspaceRows.forEach((r) => {
        const id = (r as any).$id || (r as any).id;
        if (id) byId.set(id, r);
      });
      // 2. Merge local items if not already unsealed from server
      localMatching.forEach((r) => {
        const id = (r as any).$id || (r as any).id;
        if (id && !byId.has(id)) byId.set(id, r);
      });
      return Array.from(byId.values()).sort(sortDesc);
    }

    return localMatching.sort(sortDesc);
  }, [
    items,
    activeWorkspace,
    workspaceProjectObjects,
    sharedWorkspaceRows,
    isSharedWorkspace,
    isEntityPendingInActiveWorkspace,
    entityKind,
  ]);

  return {
    filteredItems,
    isCustomWorkspace,
    loadingWorkspaceObjects: loadingWorkspaceObjects || (isSharedWorkspace && loadingSharedRows),
  };
}

