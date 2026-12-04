'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Layers, Settings2 } from 'lucide-react';
import { flowRuntime } from '@/lib/flows/runtime';
import { useFlowVersion, useInstalledFlows } from '@/lib/flows/use-flows';

export type ObjectFlowMenuProps = {
  entityKind: string;
  entityId: string;
  workspaceId?: string | null;
  className?: string;
  compact?: boolean;
};

/**
 * Per-object flow switchboard: turn any installed flow off for this specific
 * object (or workspace) without touching global settings.
 */
export function ObjectFlowMenu({
  entityKind,
  entityId,
  workspaceId = null,
  className = '',
  compact = false,
}: ObjectFlowMenuProps) {
  useFlowVersion();
  const installedFlows = useInstalledFlows();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!installedFlows.length) return null;

  const target = { entityKind, entityId, workspaceId };
  const activeCount = installedFlows.filter((flow) => flowRuntime.isEnabled(flow.id, target)).length;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 font-semibold text-white/65 transition hover:bg-white/10 hover:text-white ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Flows on this item"
      >
        <Layers size={13} />
        <span>Flows</span>
        <span className="rounded-full bg-white/10 px-1.5 text-[10px] font-black text-white/70">{activeCount}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-[280px] overflow-hidden rounded-xl border border-white/15 bg-[#161412] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-white/45">
              Flows on this item
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push('/flows');
              }}
              className="flex items-center gap-1 text-[10px] font-semibold text-[#C084FC] hover:text-white"
            >
              <Settings2 size={11} /> Manage
            </button>
          </div>
          <div className="max-h-[260px] overflow-y-auto p-1.5">
            {installedFlows.map((flow) => {
              const on = flowRuntime.isEnabled(flow.id, target);
              return (
                <button
                  key={flow.id}
                  type="button"
                  onClick={() => void flowRuntime.setEnabled(flow.id, !on, target)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-semibold text-white/75">{flow.name}</span>
                    <span className="block truncate text-[10px] text-white/35">
                      {flow.kind || 'automation'}
                      {flow.surfaces?.length ? ` · ${flow.surfaces.join('/')}` : ''}
                    </span>
                  </span>
                  <span
                    className={`relative h-4 w-7 shrink-0 rounded-full border transition ${
                      on ? 'border-emerald-400/40 bg-emerald-500/30' : 'border-white/15 bg-white/10'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-all ${
                        on ? 'left-3.5' : 'left-0.5'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
