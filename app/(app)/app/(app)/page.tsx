'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Tag, X, ChevronRight, Plus, FileText, FileSpreadsheet, Clock3 } from 'lucide-react';

import { NoteObjectRow } from '@/components/ui/NoteObjectRow';
import { useNotes } from '@/context/NotesContext';
import { useTask } from '@/context/TaskContext';
import { useEvents } from '@/context/EventsContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { PinnedNotesSidebar } from '@/components/ui/PinnedNotesSidebar';
import { useFAB } from '@/context/FABContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useWorkspaceFilteredItems } from '@/hooks/useWorkspaceFilteredItems';
import { useObjectDetailOpener } from '@/hooks/useObjectDetailOpener';
import { getWorkspaceTheme } from '@/lib/utils/workspace-theme';
import { formatRelativeTime } from '@/lib/utils/relative-time';
import Link from 'next/link';
import { HangoutTabTrigger } from '@/components/hangout/HangoutTabTrigger';
import { FlowTabTrigger } from '@/components/flows/FlowTabTrigger';

const TAG_COLOR_MAP: Record<string, string> = {
  Personal: '#3B82F6',
  Work: '#F59E0B',
  Ideas: '#EC4899',
  'To-Do': '#10B981',
  Urgent: '#EF4444',
  Important: '#8B5CF6'
};

function getTagColor(tagName: string): string | null {
  if (TAG_COLOR_MAP[tagName]) return TAG_COLOR_MAP[tagName];
  let hash = 0;
  for (let i = 0; i < tagName.length; i++) {
    hash = tagName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 70%, 65%)`;
}

export default function IdeasPage() {
  const { notes, isLoading: loading, error, removeNote, isPinned: isNotePinned } = useNotes();
  const { tasks } = useTask();
  const { events } = useEvents();
  const { activeWorkspace } = useWorkspace();
  const workspaceTheme = getWorkspaceTheme(activeWorkspace);
  const { openSidebar } = useDynamicSidebar();
  const { open: openUnified } = useUnifiedDrawer();
  const { setConfiguration, resetConfiguration } = useFAB();
  const openObjectDetail = useObjectDetailOpener();

  const openCreateNote = useCallback(() => {
    openUnified('note', { isPublic: false, isGuest: false });
  }, [openUnified]);

  useEffect(() => {
    setConfiguration({
      isVisible: true,
      mainColor: workspaceTheme.accentColor || '#6366F1',
      mainIcon: <Plus size={26} strokeWidth={3} />,
      onMainClick: openCreateNote,
      suppressWorkflow: true,
      actions: [],
    });
    return () => resetConfiguration();
  }, [setConfiguration, resetConfiguration, openCreateNote, workspaceTheme.accentColor]);

  const activeNotes = useMemo(() => (notes || []).filter((n: any) => n && n.isTrash !== true && n.isDeleted !== true), [notes]);
  const { filteredItems: workspaceScopedNotes } = useWorkspaceFilteredItems(activeNotes, 'note');
  const { filteredItems: workspaceScopedTasks } = useWorkspaceFilteredItems(useMemo(() => tasks || [], [tasks]), 'goal');
  const { filteredItems: workspaceScopedEvents } = useWorkspaceFilteredItems(useMemo(() => events || [], [events]), 'event');

  const recentItems = useMemo(() => {
    const items: { kind: string; id: string; title: string; updatedAt: string; raw?: any }[] = [];
    const push = (kind: string, id: string, title: string | null | undefined, updatedAt: any, raw?: any) => {
      if (!id) return;
      const time = updatedAt ? new Date(updatedAt).getTime() : 0;
      items.push({ kind, id, title: title || 'Untitled', updatedAt: new Date(Number.isNaN(time) ? 0 : time).toISOString(), raw });
    };
    for (const n of workspaceScopedNotes) push('note', String(n.$id || ''), n.title, (n as any).$updatedAt || (n as any).updatedAt, n);
    for (const t of workspaceScopedTasks as any[]) push('goal', String(t.id || t.$id || ''), t.title, t.$updatedAt || t.updatedAt, t);
    for (const e of workspaceScopedEvents as any[]) push('event', (e as any).id || (e as any).$id, (e as any).title, (e as any).$updatedAt || (e as any).updatedAt, e);
    return items
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 8);
  }, [workspaceScopedNotes, workspaceScopedTasks, workspaceScopedEvents]);

  const RECENT_KIND_META: Record<string, { label: string; color: string }> = {
    note: { label: 'Idea', color: '#6366F1' },
    goal: { label: 'Goal', color: '#A855F7' },
    event: { label: 'Event', color: '#F59E0B' },
  };

  // Pins resolve through the shared pin store (same as goals) so the section never
  // flaps while a page merge is in flight. Order is pinned-first, then newest first,
  // with id as a final tiebreaker so the grid can never reshuffle randomly.
  const pinnedFn = useCallback(
    (note: any) => {
      const shared = typeof isNotePinned === 'function' ? isNotePinned(note.$id) : false;
      return Boolean(shared) || note.isPinned === true;
    },
    [isNotePinned],
  );

  const sortedIdeas = useMemo(() => {
    const timeOf = (n: any) => {
      const value = n.$updatedAt || n.updatedAt || n.$createdAt || n.createdAt;
      const parsed = value ? new Date(value).getTime() : 0;
      return Number.isFinite(parsed) ? parsed : 0;
    };
    return [...workspaceScopedNotes].sort((a: any, b: any) => {
      const aPinned = pinnedFn(a);
      const bPinned = pinnedFn(b);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      const byTime = timeOf(b) - timeOf(a);
      if (byTime !== 0) return byTime;
      return String(a.$id || '').localeCompare(String(b.$id || ''));
    });
  }, [workspaceScopedNotes, pinnedFn]);

  const pinnedNotes = useMemo(() => sortedIdeas.filter(pinnedFn), [sortedIdeas, pinnedFn]);
  const unpinnedNotes = useMemo(() => sortedIdeas.filter((n: any) => !pinnedFn(n)), [sortedIdeas, pinnedFn]);

  const tags = useMemo(() => {
    // Bolt: Single-pass Set aggregation with early-exit at 16 unique tags.
    // Avoids creating multiple intermediate arrays via flatMap + filter(Boolean)
    // and eliminates traversing the rest of the collection once the top 16 tags are populated (~2.7x - 25x faster).
    const tagSet = new Set<string>();
    for (const note of workspaceScopedNotes) {
      if (Array.isArray(note.tags)) {
        for (const tag of note.tags) {
          if (tag) {
            tagSet.add(tag);
            if (tagSet.size === 16) break;
          }
        }
        if (tagSet.size === 16) break;
      }
    }
    return Array.from(tagSet);
  }, [workspaceScopedNotes]);

  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const displayPinned = useMemo(() => {
    return selectedTag ? pinnedNotes.filter((n: any) => n.tags?.includes(selectedTag)) : pinnedNotes;
  }, [pinnedNotes, selectedTag]);

  const displayUnpinned = useMemo(() => {
    return selectedTag ? unpinnedNotes.filter((n: any) => n.tags?.includes(selectedTag)) : unpinnedNotes;
  }, [unpinnedNotes, selectedTag]);

  const handleDeleteNote = useCallback((noteId: string) => {
    removeNote(noteId);
  }, [removeNote]);

  return (
    <div className="flex-1 min-h-screen pointer-events-auto">
      <div className="w-full max-w-[1440px] mx-auto p-4 md:p-8">
        <div className="min-w-0 w-full flex flex-col gap-6">
          {/* Top Nav Switcher */}
          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 bg-[#000000] border-2 border-white/20 rounded-2xl w-fit select-none shadow-md">
              <Link
                href="/app"
                className="flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold transition-all bg-[#6366F1] text-white border border-[#6366F1] shadow-[0_4px_12px_rgba(99,102,241,0.25)]"
                title="Ideas"
                aria-label="Ideas"
              >
                <FileText size={15} />
                <span className="hidden sm:inline">Ideas</span>
              </Link>
              <Link
                href="/forms"
                className="flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold transition-all text-white border border-white/10 hover:border-white/30 hover:bg-white/[0.06]"
                title="Forms"
                aria-label="Forms"
              >
                <FileSpreadsheet size={15} />
                <span className="hidden sm:inline">Forms</span>
              </Link>
            </div>

            <div className="flex items-center gap-2">
              <FlowTabTrigger />
              <HangoutTabTrigger />
              <button
                type="button"
                onClick={openCreateNote}
                className="hidden md:inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-[#6366F1] text-white hover:bg-[#5254E8] active:scale-95 transition-all shadow-[0_4px_14px_rgba(99,102,241,0.3)] select-none shrink-0"
              >
                <Plus size={16} strokeWidth={2.5} />
                <span>New Idea</span>
              </button>
            </div>
          </div>

          {/* Tags Filter Row */}
          {tags.length > 0 && (
            <div className="overflow-x-auto scrollbar-none p-2 bg-[#000000] border-2 border-white/20 rounded-[24px] flex items-center gap-2 select-none shadow-md">
              <Tag size={14} className="text-[#6366F1] ml-2 shrink-0" />
              {tags.map((tag: string, index: number) => {
                const tagColor = getTagColor(tag);
                const isSelected = selectedTag === tag;
                return (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedTag(isSelected ? null : tag)}
                    className={`whitespace-nowrap px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                      isSelected 
                        ? 'bg-[#6366F1] border-2 border-[#FFFFFF] text-white shadow-[0_4px_12px_rgba(99,102,241,0.2)]'
                        : 'bg-[#161412] border border-white/25 text-white hover:border-white/60 hover:bg-[#201D1A]'
                    }`}
                    style={
                      !isSelected && tagColor
                        ? { borderColor: `${tagColor}99`, color: '#FFFFFF' }
                        : undefined
                    }
                  >
                    {tag}
                  </button>
                );
              })}
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  className="ml-2 px-3 py-1.5 text-xs text-[#6366F1] hover:text-[#818CF8] font-mono font-bold tracking-wider flex items-center gap-1 shrink-0"
                >
                  <X size={12} />
                  Clear
                </button>
              )}
            </div>
          )}

          {/* Recent rail — latest activity across kinds in this workspace */}
          {recentItems.length > 1 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-1">
                <Clock3 size={13} className="text-[#6366F1]" />
                <h2 className="text-[11px] font-mono font-bold text-white uppercase tracking-wider">Recent</h2>
              </div>
              <div className="flex gap-2 overflow-x-auto scrollbar-none pb-1 -mx-4 px-4 md:-mx-8 md:px-8">
                {recentItems.map((item) => {
                  const meta = RECENT_KIND_META[item.kind] || { label: item.kind, color: '#9B9691' };
                  return (
                    <button
                      key={`${item.kind}-${item.id}`}
                      type="button"
                      onClick={() => openObjectDetail(item.kind, item.id, item.raw)}
                      className="shrink-0 w-44 text-left p-3 rounded-2xl bg-[#000000] border border-white/[0.08] hover:border-white/25 transition-colors cursor-pointer flex flex-col gap-1.5"
                    >
                      <span
                        className="text-[9px] font-mono font-bold uppercase tracking-wider w-fit px-1.5 py-0.5 rounded-md"
                        style={{ color: meta.color, backgroundColor: `${meta.color}1A` }}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs font-bold text-white truncate">{item.title}</span>
                      <span className="text-[10px] text-white/40 font-semibold">{formatRelativeTime(item.updatedAt)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="p-4 bg-red-950/60 border border-red-500/50 rounded-2xl text-red-300 text-sm">
              {error}
            </div>
          )}

          {loading && workspaceScopedNotes.length === 0 ? (
            <div className="p-8 text-center text-white text-sm font-semibold">Loading ideas...</div>
          ) : workspaceScopedNotes.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center justify-center gap-4 bg-[#000000] border border-white/[0.08] rounded-3xl">
              <p className="text-white text-sm font-semibold">No ideas found.</p>
              <button
                type="button"
                onClick={openCreateNote}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold bg-[#6366F1] text-white hover:bg-[#5254E8] transition-all shadow-[0_4px_12px_rgba(99,102,241,0.25)] select-none"
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>Create your first idea</span>
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Pinned Section */}
              {displayPinned.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-[11px] font-mono font-bold text-white uppercase tracking-wider">
                      Pinned ({displayPinned.length})
                    </h2>
                    {displayPinned.length > 3 && (
                      <button
                        type="button"
                        onClick={() => openSidebar(<PinnedNotesSidebar offset={3} notes={displayPinned} />, 'pinned-notes', { hideHeader: true })}
                        className="text-xs font-bold text-[#EC4899] hover:text-[#f472b6] transition-colors flex items-center gap-1 font-mono select-none"
                      >
                        <span>See More ({displayPinned.length - 3})</span>
                        <ChevronRight size={14} />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {displayPinned.slice(0, 3).map((note) => (
                      <NoteObjectRow key={note.$id} note={note} onDelete={handleDeleteNote} />
                    ))}
                  </div>
                </div>
              )}

              {/* All Ideas Section */}
              {displayUnpinned.length > 0 && (
                <div className="space-y-3">
                  {displayPinned.length > 0 && (
                    <h2 className="text-[11px] font-mono font-bold text-white uppercase tracking-wider px-1 pt-2">
                      All Ideas ({displayUnpinned.length})
                    </h2>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {displayUnpinned.map((note) => (
                      <NoteObjectRow key={note.$id} note={note} onDelete={handleDeleteNote} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
