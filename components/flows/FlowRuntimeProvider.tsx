'use client';

import { ReactNode, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth/AuthContext';
import { flowRuntime } from '@/lib/flows/runtime';

/**
 * Keeps the live flow runtime in sync with auth + other tabs.
 * Installs, disables, and surface changes take effect without a reload.
 */
export function FlowRuntimeProvider({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const userId = user?.$id ?? null;

  useEffect(() => {
    if (isLoading) return;
    void flowRuntime.hydrate(userId, userId ? undefined : { force: true });
  }, [userId, isLoading]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const refresh = () => {
      if (flowRuntime.isHydrating()) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!flowRuntime.isHydrating()) {
          void flowRuntime.hydrate(userId, { force: true });
        }
      }, 300);
    };

    const onNavigate = (event: Event) => {
      const url = (event as CustomEvent)?.detail?.url;
      if (typeof url === 'string' && url) router.push(url);
    };
    const onMode = (event: Event) => {
      const detail = (event as CustomEvent)?.detail || {};
      window.localStorage.setItem('kylrix:flow-mode', JSON.stringify(detail));
    };
    const onObjectEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail?.type) return;
      flowRuntime.dispatch({
        ...detail,
        actor: userId ? { id: userId, kind: 'user' } : null,
      });
    };

    const onFlowsChanged = (event: Event) => {
      // 'sync' is emitted by the runtime itself after hydrate/pull; re-hydrating
      // on it creates an endless hydrate -> dispatch -> hydrate loop.
      const action = (event as CustomEvent)?.detail?.action;
      if (action === 'sync') return;
      refresh();
    };

    window.addEventListener('kylrix:flows-changed', onFlowsChanged);
    window.addEventListener('kylrix:flow-navigate', onNavigate);
    window.addEventListener('kylrix:flow-mode', onMode);
    window.addEventListener('kylrix:flow-object-event', onObjectEvent);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('kylrix:flows-changed', onFlowsChanged);
      window.removeEventListener('kylrix:flow-navigate', onNavigate);
      window.removeEventListener('kylrix:flow-mode', onMode);
      window.removeEventListener('kylrix:flow-object-event', onObjectEvent);
    };
  }, [userId, router]);

  return <>{children}</>;
}
