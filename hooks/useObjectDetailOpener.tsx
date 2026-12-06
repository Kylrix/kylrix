'use client';

import { useCallback, type ReactNode } from 'react';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { useOverlay } from '@/components/ui/OverlayContext';
import { useSection } from '@/context/SectionContext';

/**
 * Open the canonical detail surface (desktop sidebar / mobile overlay)
 * for any object kind — same behavior as the global search results.
 */
export function useObjectDetailOpener() {
  const { openSidebar, closeSidebar } = useDynamicSidebar();
  const { openOverlay, closeOverlay } = useOverlay();
  const { setActiveDetail } = useSection();

  return useCallback(
    (kind: string, id: string, raw?: any) => {
      if (typeof window === 'undefined' || !id) return;
      const isWide = window.innerWidth >= 900;
      const show = (node: ReactNode, key: string) => {
        if (isWide) {
          openSidebar(node, key, { hideHeader: true });
        } else {
          openOverlay(node);
        }
      };
      const onClose = isWide ? closeSidebar : closeOverlay;

      if (kind === 'note') {
        if (raw) setActiveDetail({ type: 'note', id, data: raw });
        const Comp = require('@/components/ui/NoteDetailSidebar').NoteDetailSidebar;
        show(<Comp note={raw} onClose={onClose} />, id);
        return;
      }
      if (kind === 'goal' || kind === 'task') {
        const Comp = require('@/components/objects/GoalObjectDetail').GoalObjectDetail;
        show(<Comp taskId={id} embedded onClose={onClose} />, id);
        return;
      }
      if (kind === 'event') {
        const Comp = require('@/components/events/EventDetails').default;
        show(
          <Comp eventId={id} initialData={raw} onClose={onClose} onBack={onClose} />,
          id,
        );
      }
    },
    [openSidebar, closeSidebar, openOverlay, closeOverlay, setActiveDetail],
  );
}
