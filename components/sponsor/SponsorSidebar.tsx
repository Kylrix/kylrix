'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Drawer } from '@/lib/openbricks/primitives';
import { NativeSidebarMount } from '@/components/layout/NativeSidebarMount';
import { SponsorPanel } from './SponsorPanel';
import { getPublicProductName } from '@/lib/config/product-client';

const DESKTOP_MQ = '(min-width: 768px)';

function useIsDesktopRail() {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(DESKTOP_MQ).matches
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia(DESKTOP_MQ);
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return isDesktop;
}

/**
 * Sponsor surface for the native pushed right rail (desktop) and a full-height
 * drawer on mobile. The dedicated /sponsor page stays available inside the panel.
 */
export function SponsorSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const PRODUCT_NAME = getPublicProductName();
  const isDesktop = useIsDesktopRail();
  if (!open) return null;

  if (isDesktop) {
    return (
      <NativeSidebarMount active={open} sidebarKey="sponsor" width={520} title={`Sponsor ${PRODUCT_NAME}`}>
        <div className="flex h-full flex-col bg-[#000000] text-white">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
            <span className="font-clash text-sm font-extrabold tracking-tight">Sponsor {PRODUCT_NAME}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sponsor"
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white flex items-center justify-center"
            >
              <X size={16} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <SponsorPanel embedded />
          </div>
        </div>
      </NativeSidebarMount>
    );
  }

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      keepMounted={false}
      disablePortal
      PaperProps={{
        sx: {
          width: '100vw',
          maxWidth: '100vw',
          height: '100dvh',
          bgcolor: '#000000',
          backgroundImage: 'none',
          borderLeft: '1px solid rgba(255,255,255,0.08)',
        },
      }}
    >
      <div className="flex h-full flex-col bg-[#000000] text-white">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
          <span className="font-clash text-sm font-extrabold tracking-tight">Sponsor {PRODUCT_NAME}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sponsor"
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white flex items-center justify-center"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <SponsorPanel embedded />
        </div>
      </div>
    </Drawer>
  );
}
