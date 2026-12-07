'use client';

import React, { useCallback } from 'react';
import { Plus, X, Check, Share2, MoreVertical, Bot } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { executeInstantShare } from '@/lib/share/instant-share';
import { getWorkspaceTheme } from '@/lib/utils/workspace-theme';

function workspaceSubtitle(w: {
  isPersonal?: boolean;
  isAgentic?: boolean;
  isExternal?: boolean;
  externalClient?: string | null;
  isShared?: boolean;
  role?: string | null;
}): string {
  if (w.isPersonal) return 'Default workspace';
  if (w.isAgentic) return 'Agent workspace';
  if (w.isExternal) return `External workspace (${w.externalClient || 'CLI'})`;
  if (w.isShared) return w.role ? `Shared (${w.role})` : 'Shared with you';
  return 'Workspace';
}

export default function WorkspaceSwitcherPanel({ onClose }: { onClose?: () => void }) {
  const { activeWorkspace, workspaces, setActiveWorkspaceId, markWorkspacePublic } = useWorkspace();
  const { open: openUnified } = useUnifiedDrawer();

  const handleShare = useCallback(
    (e: React.MouseEvent, w: (typeof workspaces)[number]) => {
      e.stopPropagation();
      markWorkspacePublic(w.id);
      void executeInstantShare('project', w.id, {
        resourceTitle: w.title,
        isPublic: true,
        isGuest: true,
      });
      openUnified('share-context', {
        resourceType: 'project',
        resourceId: w.id,
        resourceTitle: w.title,
        isPublic: true,
        isGuest: true,
        accentColor: '#10B981',
      });
    },
    [markWorkspacePublic, openUnified],
  );

  const selectWorkspace = (id: string) => {
    setActiveWorkspaceId(id);
    onClose?.();
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#161412]">
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4 shrink-0">
        <div className="min-w-0">
          <h2 className="m-0 text-base font-black font-clash text-white leading-tight">Workspaces</h2>
          <p className="mt-0.5 text-[11px] font-semibold text-[#8E8A86]">
            {workspaces.length} available — switch, create, or manage
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#8E8A86] hover:text-white hover:bg-black transition-colors shrink-0"
          aria-label="Close workspaces"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2">
        {workspaces.map((w) => {
          const isActive = w.id === activeWorkspace?.id;
          const theme = getWorkspaceTheme(w);
          const accent = theme.accentColor || (w.isAgentic ? '#818CF8' : '#F59E0B');
          return (
            <div
              key={w.id}
              className={`rounded-xl border p-3 transition-colors ${
                isActive
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/[0.07]'
                  : 'border-white/[0.06] bg-black hover:border-white/[0.14]'
              }`}
            >
              <button
                type="button"
                onClick={() => selectWorkspace(w.id)}
                className="flex w-full items-center gap-3 text-left"
              >
                <span
                  className="h-9 w-9 rounded-lg grid place-items-center shrink-0 font-black text-xs"
                  style={{ backgroundColor: `${accent}26`, color: accent }}
                >
                  {w.isAgentic ? <Bot size={15} color={accent} /> : (w.title || 'W').charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-white">{w.title}</span>
                  <span className="block truncate text-[11px] font-semibold text-white/45">
                    {workspaceSubtitle(w)}
                  </span>
                </span>
                {isActive && <Check size={16} className="shrink-0 text-[#F59E0B]" />}
              </button>

              {!w.isPersonal && (
                <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.05] pt-2">
                  <button
                    type="button"
                    onClick={(e) => handleShare(e, w)}
                    className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                      w.isPublic
                        ? 'text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15'
                        : 'text-white/50 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Share2 size={12} />
                    {w.isPublic ? 'Sharing on' : 'Share'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openUnified('workspace-options', { workspace: w });
                    }}
                    className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-white/50 transition-colors hover:text-white hover:bg-white/[0.06]"
                  >
                    <MoreVertical size={12} />
                    Settings
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-white/[0.06] px-4 py-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onClose?.();
            openUnified('new-project');
          }}
          className="flex w-full items-center justify-center gap-2 h-10 rounded-xl bg-white text-black text-xs font-black hover:bg-white/90 transition-colors"
        >
          <Plus size={14} />
          New workspace
        </button>
      </div>
    </div>
  );
}
