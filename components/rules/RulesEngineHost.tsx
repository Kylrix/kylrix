'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/auth/AuthContext';
import { startRulesEngine, stopRulesEngine, runRulesCycle } from '@/lib/rules/engine';
import RulesDrawer from '@/components/rules/RulesDrawer';

/**
 * Runs the client-side automation rules engine for the signed-in user and hosts
 * the rules drawer (opened via the `kylrix:open-rules` window event).
 */
export function RulesEngineHost() {
  const { user } = useAuth();
  const uid = (user as any)?.$id || (user as any)?.id || null;
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!uid) return;
    startRulesEngine(uid);
    const onRulesChanged = (e: Event) => {
      const detail = (e as CustomEvent).detail as { userId?: string } | undefined;
      if (detail?.userId && detail.userId !== uid) return;
      void runRulesCycle(uid);
    };
    window.addEventListener('kylrix:rules-changed', onRulesChanged);
    return () => {
      stopRulesEngine();
      window.removeEventListener('kylrix:rules-changed', onRulesChanged);
    };
  }, [uid]);

  useEffect(() => {
    const onOpen = () => setDrawerOpen(true);
    window.addEventListener('kylrix:open-rules', onOpen);
    return () => window.removeEventListener('kylrix:open-rules', onOpen);
  }, []);

  if (!uid) return null;
  return (
    <>
      {drawerOpen && (
        <RulesDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} userId={uid} />
      )}
    </>
  );
}
