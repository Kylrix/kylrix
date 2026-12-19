'use client';

import React, { useState } from 'react';
import { FolderKanban, Check, Sparkles, User, ArrowRightLeft, X } from 'lucide-react';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useWorkspace, type WorkspaceItem } from '@/context/WorkspaceContext';
import { useAuth } from '@/context/auth/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { moveObjectToWorkspaceLocalFirst } from '@/lib/projects/move-object-to-workspace';

type MoveToWorkspaceData = {
  entityKind?: string;
  entityId?: string;
  entityTitle?: string;
  currentWorkspaceId?: string;
  resourceType?: string;
  resourceId?: string;
  resourceTitle?: string;
  noteId?: string;
  noteTitle?: string;
  taskId?: string;
  taskTitle?: string;
};

export function MoveToWorkspaceDrawer() {
  const { activeContent, drawerData, close } = useUnifiedDrawer();
  const { workspaces, activeWorkspace } = useWorkspace();
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [movingId, setMovingId] = useState<string | null>(null);

  const isOpen = activeContent === 'move-to-workspace';
  if (!isOpen) return null;

  const data = (drawerData || {}) as MoveToWorkspaceData;
  const rawKind = (data.entityKind || data.resourceType || 'item').toLowerCase();
  const entityId = data.entityId || data.resourceId || data.noteId || data.taskId || '';
  const entityTitle = data.entityTitle || data.resourceTitle || data.noteTitle || data.taskTitle || 'Item';
  const uid = (user as any)?.id || user?.$id || 'guest';

  const isPersonalMarker = (value: string | null | undefined) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return true;
    return (
      normalized === uid.toLowerCase() ||
      normalized === 'guest' ||
      normalized === 'personal' ||
      normalized === 'inbox' ||
      normalized === 'default' ||
      normalized === 'personal_workspace'
    );
  };

  const activeNonPersonal =
    activeWorkspace && !activeWorkspace.isPersonal && !isPersonalMarker(activeWorkspace.id)
      ? activeWorkspace.id
      : null;
  const rawDataWorkspace = data.currentWorkspaceId ? String(data.currentWorkspaceId) : '';
  const currentWorkspaceId = rawDataWorkspace
    ? (isPersonalMarker(rawDataWorkspace) ? null : rawDataWorkspace)
    : activeNonPersonal;

  const handleSelectWorkspace = async (targetWs: WorkspaceItem) => {
    if (!entityId || movingId) return;
    setMovingId(targetWs.id);

    try {
      const isPersonalTarget =
        targetWs.isPersonal ||
        targetWs.id === uid ||
        ['personal', 'inbox', 'default', 'guest', 'personal_workspace'].includes(
          String(targetWs.id || '').trim().toLowerCase(),
        );
      const targetWorkspaceId = isPersonalTarget ? null : targetWs.id;

      await moveObjectToWorkspaceLocalFirst({
        entityKind: rawKind,
        entityId,
        sourceWorkspaceId: currentWorkspaceId,
        targetWorkspaceId,
        userId: uid,
        entity: (data as any).entity || undefined,
      });

      showSuccess(`Moved "${entityTitle}" to ${targetWs.title}`);
      close();
    } catch (err: any) {
      showError(err?.message || 'Failed to move object to workspace');
    } finally {
      setMovingId(null);
    }
  };

  return (
    <div className="p-6 pb-8 max-h-[75dvh] overflow-y-auto bg-[#161412] text-white font-satoshi">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-[#6366F1]/15 border border-[#6366F1]/30 text-[#818CF8]">
            <ArrowRightLeft size={18} />
          </div>
          <div>
            <h3 className="text-base font-black text-white font-clash leading-tight">
              Move to Workspace
            </h3>
            <span className="text-[11px] font-mono text-white/50 uppercase tracking-wider block mt-0.5">
              Select Destination Workspace
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={close}
          className="p-1.5 rounded-xl bg-[#0A0908] border border-white/10 text-white/50 hover:text-white transition-colors cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>

      <p className="text-xs text-white/60 mb-4">
        Choose target workspace for <strong className="text-white font-bold">&ldquo;{entityTitle}&rdquo;</strong>. The object will instantly swap to the selected workspace.
      </p>

      {/* Workspaces List */}
      <div className="flex flex-col gap-2">
        {workspaces.map((w) => {
          const isCurrent = w.isPersonal
            ? !currentWorkspaceId
            : currentWorkspaceId === w.id;
          const isSelected = movingId === w.id;

          return (
            <button
              key={w.id}
              type="button"
              disabled={Boolean(movingId)}
              onClick={() => handleSelectWorkspace(w)}
              className={`w-full flex items-center justify-between p-3.5 rounded-2xl border text-left transition-all duration-150 cursor-pointer ${
                isCurrent
                  ? 'bg-[#6366F1]/15 border-[#6366F1]/40 text-white'
                  : 'bg-[#0A0908] border-white/10 hover:border-[#6366F1]/50 hover:bg-[#161412] text-[#F5F2ED]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className={`p-2 rounded-xl border shrink-0 ${
                  w.isPersonal
                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                    : w.isAgentic
                      ? 'bg-purple-500/10 border-purple-500/20 text-purple-400'
                      : 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
                }`}>
                  {w.isPersonal ? <User size={16} /> : w.isAgentic ? <Sparkles size={16} /> : <FolderKanban size={16} />}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm text-white truncate font-clash">
                      {w.title}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md bg-[#6366F1]/20 border border-[#6366F1]/40 text-[#818CF8] font-bold">
                        Current
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-white/50 block truncate mt-0.5 font-satoshi">
                    {w.isPersonal
                      ? 'Default personal workspace'
                      : w.isAgentic
                        ? 'Agent workspace'
                        : w.isShared
                          ? 'Shared workspace'
                          : 'Custom workspace'}
                  </span>
                </div>
              </div>

              {isSelected ? (
                <div className="p-1 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                  <Check size={16} />
                </div>
              ) : isCurrent ? (
                <div className="w-2.5 h-2.5 rounded-full bg-[#818CF8] shadow-[0_0_8px_#818CF8]" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
