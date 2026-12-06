'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { CreateDrawerKind } from '@/components/objects/ObjectCreateDrawer';

const ObjectCreateDrawer = dynamic(
  () => import('@/components/objects/ObjectCreateDrawer').then((m) => m.ObjectCreateDrawer),
  { ssr: false },
);

export type QuickCreateKind = CreateDrawerKind;

interface QuickCreateState {
  kind: QuickCreateKind;
  initialContent?: { title?: string; content?: string; isPublic?: boolean; isGuest?: boolean };
}

interface QuickCreateContextType {
  openQuickCreate: (kind: QuickCreateKind, initialContent?: QuickCreateState['initialContent']) => void;
}

const QuickCreateContext = createContext<QuickCreateContextType>({
  openQuickCreate: () => {},
});

export function QuickCreateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<QuickCreateState | null>(null);

  const openQuickCreate = useCallback(
    (kind: QuickCreateKind, initialContent?: QuickCreateState['initialContent']) => {
      setState({ kind, initialContent });
    },
    [],
  );

  const close = useCallback(() => setState(null), []);

  const value = useMemo(() => ({ openQuickCreate }), [openQuickCreate]);

  return (
    <QuickCreateContext.Provider value={value}>
      {children}
      {state && (
        <ObjectCreateDrawer
          open
          kind={state.kind}
          initialContent={state.initialContent}
          onClose={close}
        />
      )}
    </QuickCreateContext.Provider>
  );
}

export function useQuickCreate() {
  return useContext(QuickCreateContext);
}
