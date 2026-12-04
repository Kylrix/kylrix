'use client';

import { Code2, Pin, Plus, Sigma, Sparkles, Target, Zap } from 'lucide-react';
import { flowRuntime, type FlowUiItem } from '@/lib/flows/runtime';
import { useFlowUi } from '@/lib/flows/use-flows';
import type { FlowSlot, FlowSurface } from '@/lib/flows/manifest';

const ICONS: Record<string, typeof Zap> = {
  plus: Plus,
  pin: Pin,
  sparkles: Sparkles,
  code: Code2,
  target: Target,
  sigma: Sigma,
};

type Variant = 'topbar' | 'sidebar' | 'toolbar' | 'panel';

const VARIANT_CLASS: Record<Variant, string> = {
  topbar:
    'inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#161412] px-2.5 text-[11px] font-semibold text-white/70 transition hover:border-white/30 hover:text-white',
  sidebar:
    'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-white/60 transition hover:bg-white/5 hover:text-white',
  toolbar:
    'inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 hover:text-white',
  panel:
    'inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/65 transition hover:bg-white/10 hover:text-white',
};

export type FlowContributionHostProps = {
  slot: FlowSlot;
  surface?: FlowSurface;
  variant?: Variant;
  entity?: { kind: string; id: string; row?: Record<string, any> | null } | null;
  workspaceId?: string | null;
  className?: string;
  /** Optional override for items that can't run as a flow (e.g. shell-owned UI). */
  onItem?: (item: FlowUiItem) => boolean | void;
};

/**
 * Renders whatever installed flows contribute to a slot — buttons today,
 * widgets tomorrow. Because it reads the live runtime, installs appear here
 * without a reload.
 */
export function FlowContributionHost({
  slot,
  surface = 'web',
  variant = 'toolbar',
  entity = null,
  workspaceId = null,
  className = '',
  onItem,
}: FlowContributionHostProps) {
  const items = useFlowUi(slot, surface);
  if (!items.length) return null;

  const activate = (item: FlowUiItem) => {
    if (onItem?.(item)) return;
    const url = (item.params as any)?.url;
    if (item.preset === 'nav.link' && typeof url === 'string' && url) {
      window.dispatchEvent(new CustomEvent('kylrix:flow-navigate', { detail: { url } }));
      return;
    }
    if (item.preset === 'capture.quick') {
      window.dispatchEvent(new CustomEvent('kylrix:flow-quick-capture', { detail: { flowId: item.flowId } }));
    }
    void flowRuntime.runFlow(item.flowId, {
      type: 'ui.action',
      kind: entity?.kind,
      id: entity?.id,
      row: entity?.row || undefined,
      workspaceId,
      event: { preset: item.preset, slot: item.slot, label: item.label, ...(item.params || {}) },
    });
  };

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`} data-flow-slot={slot}>
      {items.map((item) => {
        const Icon = (item.icon && ICONS[item.icon]) || Zap;
        if (item.type === 'widget' && variant === 'sidebar') {
          return (
            <button
              key={`${item.flowId}-${item.preset}`}
              type="button"
              onClick={() => activate(item)}
              className={`${VARIANT_CLASS.sidebar} justify-between`}
            >
              <span className="flex items-center gap-2">
                <Icon size={13} />
                {item.label}
              </span>
              <span className="rounded-full border border-[#A855F7]/25 bg-[#A855F7]/10 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-[#C084FC]">
                Flow
              </span>
            </button>
          );
        }
        return (
          <button
            key={`${item.flowId}-${item.preset}`}
            type="button"
            onClick={() => activate(item)}
            className={VARIANT_CLASS[variant]}
            title={`${item.label} · ${item.flowName}`}
          >
            <Icon size={13} />
            {variant === 'topbar' ? null : <span>{item.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
