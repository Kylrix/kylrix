'use client';

import { useCallback, useRef, useState } from 'react';
import {
  ChevronLeft,
  Flag,
  History,
  MessageSquare,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '@/lib/utils/relative-time';

export interface AgenticSessionRow {
  id: string;
  context?: string | null;
  chatHistory?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  isPublic?: boolean;
  isGuest?: boolean;
  isPinned?: boolean;
  targetType?: string | null;
  targetId?: string | null;
}

type Props = {
  sessions: AgenticSessionRow[];
  loading: boolean;
  activeSessionId: string | null;
  accent: string;
  workspaceLabel?: string;
  onBack: () => void;
  onCreate: () => void;
  onSelect: (session: AgenticSessionRow) => void;
  onShare: (event: React.MouseEvent, session: AgenticSessionRow) => void;
  onTogglePin: (session: AgenticSessionRow) => void;
  onDelete: (event: React.MouseEvent, session: AgenticSessionRow) => void;
};

function previewTextOf(session: AgenticSessionRow): string {
  try {
    const parsed = JSON.parse(session.chatHistory || '[]');
    if (!Array.isArray(parsed) || !parsed.length) return 'Empty conversation';
    const last = parsed[parsed.length - 1];
    const raw = typeof last?.content === 'string' ? last.content : '';
    const body = raw.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!body) return 'Empty conversation';
    return `${last.role === 'user' ? 'You' : 'Kylie'}: ${body}`;
  } catch {
    return 'Empty conversation';
  }
}

function titleOf(session: AgenticSessionRow): string {
  if (session.context) return session.context;
  const date = session.createdAt ? new Date(session.createdAt) : new Date();
  return `Chat from ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function objectIcon(targetType?: string | null): string {
  switch (targetType) {
    case 'idea':
    case 'note':
      return '💡';
    case 'goal':
    case 'task':
      return '🎯';
    case 'project':
      return '📦';
    case 'form':
      return '📝';
    case 'vault':
    case 'credential':
      return '🔐';
    case 'event':
      return '📅';
    default:
      return '🔗';
  }
}

/**
 * Session history rail layer. Rendered both as a stacked native sidebar on
 * desktop and inside the mobile sheet. Back/Cancel only pop this layer — the
 * conversation it came from stays mounted underneath.
 */
export function AgenticSessionHistoryPanel({
  sessions,
  loading,
  activeSessionId,
  accent,
  workspaceLabel = 'This workspace',
  onBack,
  onCreate,
  onSelect,
  onShare,
  onTogglePin,
  onDelete,
}: Props) {
  const [actionTarget, setActionTarget] = useState<AgenticSessionRow | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLongPress = useCallback(() => {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }, []);

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-[#0B0A09] text-white">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-2.5 border-b border-white/10 px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to the conversation"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <History size={14} style={{ color: accent }} className="shrink-0" />
            <span className="truncate font-clash text-sm font-extrabold tracking-tight">
              Session history
            </span>
          </div>
          <p className="mt-0.5 truncate text-[10px] font-mono text-white/40">
            {workspaceLabel} · {sessions.length} {sessions.length === 1 ? 'chat' : 'chats'}
          </p>
        </div>
        <button
          type="button"
          onClick={onCreate}
          aria-label="New session"
          title="New session"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Plus size={15} />
        </button>
        <button
          type="button"
          onClick={onBack}
          aria-label="Close session history"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X size={15} />
        </button>
      </div>

      {/* List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {loading && sessions.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 py-16">
            <RefreshCw size={15} className="animate-spin text-[#9B9691]" />
            <span className="text-xs font-semibold text-[#9B9691]">Loading chats…</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="mx-auto mt-8 flex max-w-[300px] flex-col items-center gap-3 rounded-3xl border border-white/10 bg-[#121110] px-6 py-8 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
              <MessageSquare size={18} className="text-white/40" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">No sessions here yet</p>
              <p className="text-[11px] leading-relaxed text-white/45">
                Start a chat and it will show up here, newest first.
              </p>
            </div>
            <button
              type="button"
              onClick={onCreate}
              className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#6366F1] px-3.5 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#5254E8]"
            >
              <Plus size={14} strokeWidth={2.5} />
              New session
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {sessions.map((session) => {
              const isSelected = session.id === activeSessionId;
              const isObjectSession = Boolean(session.targetType && session.targetId);
              const pinned = session.isPinned === true;
              const shared = session.isPublic === true || session.isGuest === true;
              return (
                <div
                  key={session.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(session)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(session);
                    }
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setActionTarget(session);
                  }}
                  onTouchStart={() => {
                    clearLongPress();
                    longPressRef.current = setTimeout(() => setActionTarget(session), 450);
                  }}
                  onTouchEnd={clearLongPress}
                  onTouchMove={clearLongPress}
                  onTouchCancel={clearLongPress}
                  className={`group flex w-full cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                    isSelected
                      ? 'border-[#6366F1]/45 bg-[#6366F1]/10'
                      : 'border-white/10 bg-[#121110] hover:border-white/20 hover:bg-[#181511]'
                  }`}
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-sm">
                    {isObjectSession ? objectIcon(session.targetType) : <MessageSquare size={14} className="text-[#818CF8]" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pinned && <span className="text-[10px] font-bold text-[#F59E0B]">PINNED</span>}
                      <span className="truncate text-[13px] font-bold text-white">{titleOf(session)}</span>
                      {isObjectSession && (
                        <span className="shrink-0 rounded-md border border-[#A855F7]/25 bg-[#A855F7]/15 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wide text-[#E9D5FF]">
                          {session.targetType}
                        </span>
                      )}
                      {shared && (
                        <span className="shrink-0 rounded-md border border-indigo-500/25 bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wide text-[#818CF8]">
                          Shared
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] leading-relaxed text-white/45">
                      {previewTextOf(session)}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-white/30">
                      <span>{session.updatedAt || session.createdAt ? formatRelativeTime((session.updatedAt || session.createdAt) as string) : 'new'}</span>
                      <span>•</span>
                      <span>{isObjectSession ? 'object sidekick' : 'workspace chat'}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={shared ? 'Session is shared' : 'Share session'}
                      onClick={(event) => {
                        event.stopPropagation();
                        onShare(event, session);
                      }}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-white/10 ${
                        shared ? 'text-[#818CF8]' : 'text-white/35 hover:text-white'
                      }`}
                    >
                      <Share2 size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label="Session options"
                      onClick={(event) => {
                        event.stopPropagation();
                        setActionTarget(session);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Session actions — stays inside this layer */}
      {actionTarget && (
        <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/70">
          <div className="flex w-full flex-col gap-2.5 rounded-t-[24px] border-t border-white/10 bg-[#161412] px-4 py-4 animate-slide-up">
            <div className="mx-auto h-1 w-10 rounded-full bg-white/10" />
            <div className="pb-1 text-center">
              <div className="text-sm font-extrabold text-white">Session actions</div>
              <div className="mt-1 line-clamp-1 text-[11px] text-[#9B9691]">
                {actionTarget.context || 'Manage this chat thread'}
              </div>
            </div>
            <button
              type="button"
              onClick={(event) => {
                onShare(event, actionTarget);
                setActionTarget(null);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"
            >
              <Share2 size={16} />
              <span>
                {actionTarget.isPublic || actionTarget.isGuest
                  ? 'Copy shared link / make private'
                  : 'Share session'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onTogglePin(actionTarget);
                setActionTarget(null);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"
            >
              <Flag size={16} />
              <span>{actionTarget.isPinned ? 'Unpin session' : 'Pin session'}</span>
            </button>
            <button
              type="button"
              onClick={(event) => {
                onDelete(event, actionTarget);
                setActionTarget(null);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-400 transition-colors hover:bg-red-500/20"
            >
              <Trash2 size={16} />
              <span>Delete session</span>
            </button>
            <button
              type="button"
              onClick={() => setActionTarget(null)}
              className="flex w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-sm font-bold text-white/70"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
