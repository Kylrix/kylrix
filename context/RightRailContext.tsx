'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { useSidebar } from '@/components/ui/SidebarContext';
import { useAuth } from '@/context/auth/AuthContext';
import { LocalEngine } from '@/lib/services/LocalEngine';
import {
  emptySidebarMemory,
  routeKeyFromPathname,
  SIDEBAR_MEMORY_CACHE_KEY,
  type RouteSidebarMemory,
  type SidebarMemoryDoc,
  type SidebarRestoreHint,
} from '@/lib/sidebar/native-sidebar-memory';
import { getSettings, updateSettings, createSettings } from '@/lib/data';

export type NativeSidebarOpenOptions = {
  key?: string;
  width?: number;
  /** Stubborn surfaces (agentic) survive route changes until explicit close */
  sticky?: boolean;
  /** Serializable hint for cross-device restore */
  restore?: SidebarRestoreHint | null;
  title?: string;
};

type RailLayer = {
  key: string;
  content: ReactNode;
  width: number;
  title: string | null;
  sticky: boolean;
  restore: SidebarRestoreHint | null;
};

type NativeSidebarContextType = {
  isOpen: boolean;
  width: number;
  content: ReactNode | null;
  activeKey: string | null;
  sticky: boolean;
  title: string | null;
  /** True when a stacked surface sits above another surface. */
  canGoBack: boolean;
  /** Number of mounted rail surfaces (base + stacked). */
  depth: number;
  open: (content: ReactNode, options?: NativeSidebarOpenOptions) => void;
  /** Open a surface above the current one; the current one stays mounted underneath. */
  push: (content: ReactNode, options?: NativeSidebarOpenOptions) => void;
  /** Instant swap — same shell, new body (no unload of host) */
  swap: (content: ReactNode, options?: NativeSidebarOpenOptions) => void;
  close: (key?: string) => void;
  /** Pop the top stacked surface, restoring the one underneath. */
  back: () => void;
  /** Force-close even sticky (user X / dismiss) */
  dismiss: () => void;
};

/** Stable API only — mounts must not subscribe to `content` or they loop. */
type NativeSidebarApi = {
  open: NativeSidebarContextType['open'];
  push: NativeSidebarContextType['push'];
  swap: NativeSidebarContextType['swap'];
  close: NativeSidebarContextType['close'];
  back: NativeSidebarContextType['back'];
  dismiss: NativeSidebarContextType['dismiss'];
  getActiveKey: () => string | null;
  getDepth: () => number;
};

const NativeSidebarContext = createContext<NativeSidebarContextType | undefined>(
  undefined,
);

const NativeSidebarApiContext = createContext<NativeSidebarApi | null>(null);

const DEFAULT_WIDTH = 420;
const DETAIL_WIDTH = 560;
const WIDE_WIDTH = 720;

export const NATIVE_SIDEBAR_WIDTHS = {
  default: DEFAULT_WIDTH,
  detail: DETAIL_WIDTH,
  wide: WIDE_WIDTH,
  compact: 380,
} as const;

function topOf(stack: RailLayer[]): RailLayer | null {
  return stack.length ? stack[stack.length - 1] : null;
}

function layersEqual(a: RailLayer, b: RailLayer): boolean {
  return (
    a.key === b.key &&
    a.content === b.content &&
    a.width === b.width &&
    a.sticky === b.sticky &&
    a.title === b.title &&
    a.restore === b.restore
  );
}

/**
 * Unified native right sidebar — one host, instant content swap.
 * Pushes page content; contracts primary left nav without clobbering user preference.
 *
 * The rail is a stack: `open` selects the base surface (replacing anything below),
 * `push` layers a surface above it (the base stays mounted and hidden), and `back`
 * pops to the surface underneath. State underneath is never destroyed, so a
 * history/selector panel can close without losing the editor or chat it came from.
 */
export function NativeSidebarProvider({ children }: { children: ReactNode }) {
  const { acquireRightRail, releaseRightRail } = useSidebar();
  const { user } = useAuth();
  const pathname = usePathname();
  const [layers, setLayers] = useState<RailLayer[]>([]);
  const layersRef = useRef<RailLayer[]>([]);
  const memoryRef = useRef<SidebarMemoryDoc>(emptySidebarMemory());
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setStack = useCallback((next: RailLayer[]) => {
    layersRef.current = next;
    setLayers(next);
  }, []);

  const persistMemory = useCallback(
    (doc: SidebarMemoryDoc) => {
      memoryRef.current = doc;
      const userId = user?.$id;
      if (!userId) return;
      void LocalEngine.cacheSet(SIDEBAR_MEMORY_CACHE_KEY(userId), doc);
      if (persistTimer.current) clearTimeout(persistTimer.current);
      persistTimer.current = setTimeout(() => {
        void (async () => {
          try {
            const row = await getSettings(userId);
            let existing: any = {};
            if (row?.settings) {
              try {
                existing = JSON.parse(row.settings);
              } catch {
                existing = {};
              }
            }
            existing.sidebarMemory = doc;
            const payload = { settings: JSON.stringify(existing) };
            if (row) await updateSettings(userId, payload);
            else await createSettings({ userId, settings: payload.settings });
          } catch {
            /* offline / first run */
          }
        })();
      }, 800);
    },
    [user?.$id],
  );

  const writeRouteMemory = useCallback(
    (entry: RouteSidebarMemory | null) => {
      const route = routeKeyFromPathname(pathname);
      const next: SidebarMemoryDoc = {
        ...memoryRef.current,
        byRoute: { ...memoryRef.current.byRoute },
        updatedAt: Date.now(),
      };
      if (entry?.key) next.byRoute[route] = { ...entry, updatedAt: Date.now() };
      else delete next.byRoute[route];
      persistMemory(next);
    },
    [pathname, persistMemory],
  );

  const writeAgenticMemory = useCallback(
    (open: boolean, prompt?: string | null, autoRun?: boolean) => {
      const next: SidebarMemoryDoc = {
        ...memoryRef.current,
        agentic: {
          open,
          prompt: prompt ?? null,
          autoRun: Boolean(autoRun),
          updatedAt: Date.now(),
        },
        updatedAt: Date.now(),
      };
      persistMemory(next);
    },
    [persistMemory],
  );

  const rememberLayer = useCallback(
    (layer: RailLayer | null) => {
      writeRouteMemory(
        layer
          ? {
              key: layer.key,
              width: layer.width,
              sticky: layer.sticky,
              restore: layer.restore,
            }
          : null,
      );
      if (layer && (layer.key === 'agentic' || layer.sticky)) {
        writeAgenticMemory(
          true,
          (layer.restore?.payload?.prompt as string) || null,
          Boolean(layer.restore?.payload?.autoRun),
        );
      }
    },
    [writeRouteMemory, writeAgenticMemory],
  );

  // Hydrate from LocalEngine → settings
  useEffect(() => {
    if (!user?.$id) return;
    let cancelled = false;
    (async () => {
      const local = await LocalEngine.cacheGet<SidebarMemoryDoc>(
        SIDEBAR_MEMORY_CACHE_KEY(user.$id),
      );
      if (local && !cancelled) memoryRef.current = local;
      try {
        const row = await getSettings(user.$id);
        if (!row?.settings || cancelled) return;
        const config = JSON.parse(row.settings);
        if (config.sidebarMemory) {
          memoryRef.current = {
            ...emptySidebarMemory(),
            ...config.sidebarMemory,
            byRoute: {
              ...(local?.byRoute || {}),
              ...(config.sidebarMemory.byRoute || {}),
            },
          };
          void LocalEngine.cacheSet(
            SIDEBAR_MEMORY_CACHE_KEY(user.$id),
            memoryRef.current,
          );
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.$id]);

  const makeLayer = useCallback(
    (content: ReactNode, options?: NativeSidebarOpenOptions): RailLayer => ({
      key: options?.key ?? 'native',
      content,
      width: options?.width ?? DEFAULT_WIDTH,
      title: options?.title ?? null,
      sticky: Boolean(options?.sticky),
      restore: options?.restore ?? null,
    }),
    [],
  );

  const open = useCallback(
    (next: ReactNode, options?: NativeSidebarOpenOptions) => {
      const layer = makeLayer(next, options);
      const current = layersRef.current;
      if (current.length === 1 && layersEqual(current[0], layer)) return;
      for (const entry of current) {
        if (entry.key !== layer.key) releaseRightRail(entry.key);
      }
      acquireRightRail(layer.key);
      setStack([layer]);
      rememberLayer(layer);
    },
    [acquireRightRail, releaseRightRail, makeLayer, rememberLayer, setStack],
  );

  const push = useCallback(
    (next: ReactNode, options?: NativeSidebarOpenOptions) => {
      const layer = makeLayer(next, options);
      const current = layersRef.current;
      const top = topOf(current);
      if (top?.key === layer.key) {
        if (layersEqual(top, layer)) return;
        const nextStack = [...current.slice(0, -1), layer];
        setStack(nextStack);
        rememberLayer(layer);
        return;
      }
      if (top && layersEqual(top, layer)) return;
      acquireRightRail(layer.key);
      setStack([...current, layer]);
      rememberLayer(layer);
    },
    [acquireRightRail, makeLayer, rememberLayer, setStack],
  );

  const swap = useCallback(
    (next: ReactNode, options?: NativeSidebarOpenOptions) => {
      const layer = makeLayer(next, options);
      const current = layersRef.current;
      const top = topOf(current);
      if (!top) {
        acquireRightRail(layer.key);
        setStack([layer]);
        rememberLayer(layer);
        return;
      }
      if (layersEqual(top, layer)) return;
      if (top.key !== layer.key) {
        releaseRightRail(top.key);
        acquireRightRail(layer.key);
      }
      const nextStack = [...current.slice(0, -1), layer];
      setStack(nextStack);
      rememberLayer(layer);
    },
    [acquireRightRail, releaseRightRail, makeLayer, rememberLayer, setStack],
  );

  const dismiss = useCallback(() => {
    const current = layersRef.current;
    const top = topOf(current);
    const wasAgentic = Boolean(top && (top.key === 'agentic' || top.sticky));
    for (const entry of current) releaseRightRail(entry.key);
    setStack([]);
    writeRouteMemory(null);
    if (wasAgentic) writeAgenticMemory(false);
  }, [releaseRightRail, setStack, writeAgenticMemory, writeRouteMemory]);

  const back = useCallback(() => {
    const current = layersRef.current;
    if (current.length <= 1) {
      dismiss();
      return;
    }
    const top = current[current.length - 1];
    releaseRightRail(top.key);
    const next = current.slice(0, -1);
    setStack(next);
    rememberLayer(next[next.length - 1] ?? null);
  }, [dismiss, releaseRightRail, rememberLayer, setStack]);

  const close = useCallback(
    (key?: string) => {
      const current = layersRef.current;
      if (!current.length) return;
      if (!key) {
        // Soft close pops one layer; sticky surfaces ignore it (use dismiss()).
        if (current[current.length - 1].sticky) return;
        back();
        return;
      }
      const index = current.findIndex((entry) => entry.key === key);
      if (index === -1) return;
      if (index === current.length - 1) {
        back();
        return;
      }
      // Removing a lower layer also removes everything stacked above it.
      const removed = current.slice(index);
      for (const entry of removed) releaseRightRail(entry.key);
      const next = current.slice(0, index);
      setStack(next);
      if (next.length) {
        rememberLayer(next[next.length - 1]);
      } else {
        writeRouteMemory(null);
        if (removed.some((entry) => entry.key === 'agentic' || entry.sticky)) {
          writeAgenticMemory(false);
        }
      }
    },
    [
      back,
      releaseRightRail,
      rememberLayer,
      setStack,
      writeAgenticMemory,
      writeRouteMemory,
    ],
  );

  const prevPathRef = useRef(pathname);
  useEffect(() => {
    if (prevPathRef.current === pathname) return;
    prevPathRef.current = pathname;
    if (topOf(layersRef.current)?.sticky) return;
    if (layersRef.current.length) dismiss();
  }, [pathname, dismiss]);

  useEffect(() => {
    return () => {
      for (const entry of layersRef.current) releaseRightRail(entry.key);
      if (persistTimer.current) clearTimeout(persistTimer.current);
    };
  }, [releaseRightRail]);

  const top = topOf(layers);
  const activeKey = top?.key ?? null;
  const width = top?.width ?? DEFAULT_WIDTH;
  const title = top?.title ?? null;
  const sticky = top?.sticky ?? false;
  const canGoBack = layers.length > 1;
  const depth = layers.length;

  // Render every layer; only the top is visible. Hidden layers stay mounted so
  // their draft state, editor scroll and chat history survive the stack.
  const content = useMemo(() => {
    if (!layers.length) return null;
    const topIndex = layers.length - 1;
    return (
      <div className="relative flex h-full min-h-0 w-full flex-col">
        {layers.map((layer, index) => (
          <div
            key={layer.key}
            className="h-full min-h-0 w-full flex-1"
            style={{
              display: index === topIndex ? 'flex' : 'none',
              flexDirection: 'column',
            }}
          >
            {layer.content}
          </div>
        ))}
      </div>
    );
  }, [layers]);

  const value = useMemo(
    () => ({
      isOpen: content !== null,
      width,
      content,
      activeKey,
      sticky,
      title,
      canGoBack,
      depth,
      open,
      push,
      swap,
      close,
      back,
      dismiss,
    }),
    [
      content,
      width,
      activeKey,
      sticky,
      title,
      canGoBack,
      depth,
      open,
      push,
      swap,
      close,
      back,
      dismiss,
    ],
  );

  const apiValue = useMemo<NativeSidebarApi>(
    () => ({
      open,
      push,
      swap,
      close,
      back,
      dismiss,
      getActiveKey: () => topOf(layersRef.current)?.key ?? null,
      getDepth: () => layersRef.current.length,
    }),
    [open, push, swap, close, back, dismiss],
  );

  return (
    <NativeSidebarApiContext.Provider value={apiValue}>
      <NativeSidebarContext.Provider value={value}>
        {children}
      </NativeSidebarContext.Provider>
    </NativeSidebarApiContext.Provider>
  );
}

export function useNativeSidebar() {
  const ctx = useContext(NativeSidebarContext);
  if (!ctx) {
    throw new Error('useNativeSidebar must be used within a NativeSidebarProvider');
  }
  return ctx;
}

/** API-only — safe for mounts/topbar (does not re-render on content swaps). */
export function useNativeSidebarApiOptional() {
  return useContext(NativeSidebarApiContext);
}

export function useNativeSidebarOptional() {
  return useContext(NativeSidebarContext);
}

/** @deprecated use useNativeSidebar — kept for Sudo / RightRail callers */
export function useRightRail() {
  const native = useNativeSidebar();
  return {
    isOpen: native.isOpen,
    width: native.width,
    content: native.content,
    activeKey: native.activeKey,
    canGoBack: native.canGoBack,
    open: native.open,
    push: native.push,
    back: native.back,
    close: native.close,
  };
}

export function useRightRailOptional() {
  return useNativeSidebarOptional();
}
