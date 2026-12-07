'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useNativeSidebarApiOptional } from '@/context/RightRailContext';

type Props = {
  active: boolean;
  sidebarKey: string;
  width?: number;
  title?: string;
  sticky?: boolean;
  /**
   * Stack above the current rail surface instead of replacing it. The surface
   * underneath stays mounted, so drafts and in-progress edits are never lost.
   */
  stack?: boolean;
  children: ReactNode;
};

/** Per-key slot store — stacked surfaces must not overwrite each other. */
const slots = new Map<string, ReactNode>();
const slotListeners = new Set<() => void>();

function emitSlot() {
  slotListeners.forEach((listener) => listener());
}

function publishSlot(key: string, node: ReactNode) {
  if (slots.get(key) === node) return;
  slots.set(key, node);
  emitSlot();
}

function clearSlot(key: string) {
  if (slots.delete(key)) emitSlot();
}

function subscribeSlot(listener: () => void) {
  slotListeners.add(listener);
  return () => {
    slotListeners.delete(listener);
  };
}

/** Renders the active mount's children without going through sidebar setState. */
function NativeSidebarSlot({ sidebarKey }: { sidebarKey: string }) {
  const getSnapshot = useCallback(
    () => slots.get(sidebarKey) ?? null,
    [sidebarKey],
  );
  const node = useSyncExternalStore(subscribeSlot, getSnapshot, () => null);
  if (!node) return null;
  return <>{node}</>;
}

/**
 * Mounts children into the unified native right sidebar while `active`.
 * Children stream through an external slot so Topbar re-renders cannot
 * re-enter applyOpen/swap and blow the update depth.
 *
 * With `stack`, the mount pushes a layer above the current surface and its
 * deactivation pops that layer, restoring whatever was underneath.
 */
export function NativeSidebarMount({
  active,
  sidebarKey,
  width = 420,
  title,
  sticky,
  stack = false,
  children,
}: Props) {
  const api = useNativeSidebarApiOptional();
  const openedRef = useRef(false);
  const childrenRef = useRef(children);

  useEffect(() => {
    childrenRef.current = children;
  }, [children]);

  // Keep slot payload fresh without touching sidebar React state.
  useEffect(() => {
    if (!active) {
      clearSlot(sidebarKey);
      return;
    }
    publishSlot(sidebarKey, children);
  }, [active, sidebarKey, children]);

  // Open / close the layer once per activation — stable Slot element.
  useEffect(() => {
    if (!api) return;
    const opts = { key: sidebarKey, width, title, sticky };
    if (!active) {
      if (openedRef.current || api.getActiveKey() === sidebarKey) {
        api.close(sidebarKey);
        openedRef.current = false;
      }
      clearSlot(sidebarKey);
      return;
    }
    if (api.getActiveKey() === sidebarKey && openedRef.current) {
      return;
    }
    publishSlot(sidebarKey, childrenRef.current);
    const slot = <NativeSidebarSlot sidebarKey={sidebarKey} />;
    if (stack) api.push(slot, opts);
    else api.open(slot, opts);
    openedRef.current = true;
  }, [active, api, sidebarKey, width, title, sticky, stack]);

  useEffect(() => {
    return () => {
      clearSlot(sidebarKey);
      if (!api) return;
      if (api.getActiveKey() === sidebarKey) api.close(sidebarKey);
      openedRef.current = false;
    };
  }, [api, sidebarKey]);

  return null;
}
