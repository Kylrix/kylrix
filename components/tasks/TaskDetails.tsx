'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Priority, TaskStatus, TaskCollaborator, CollaboratorPermission } from '@/types';

import { notes as noteApi } from '@/lib/kylrixflow';
import { 
  X, 
  Flag, 
  Calendar, 
  Sparkles, 
  Plus, 
  Trash2, 
  Edit3, 
  FileText, 
  Send, 
  ArrowLeft, 
  Globe,
  Tag as TagIcon,
  MessageSquare,
  Activity,
  RefreshCw,
  Check,
  Copy,
  Clock
} from 'lucide-react';
import {
  initGoalDiscussion,
  getResourceCollaborators,
  listThreadMessages,
  postThreadMessage,
  getOrCreateThread,
} from '@/lib/actions/client-ops';
import { toLocalDateInputString } from '@/lib/utils';
import { formatNoteCreatedDate } from '@/lib/date-utils';
import { useAuth } from '@/context/auth/AuthContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { goalPendingKey } from '@/lib/sync/goal-keys';
import { useLayout } from '@/context/LayoutContext';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { useOverlay } from '@/components/ui/OverlayContext';
import { exportToMarkdown, exportToPDF } from '@/lib/utils/export';
import { KylrixWYSIWYGEditor } from '@/components/editor/KylrixWYSIWYGEditor';
import { useTask } from '@/context/TaskContext';
import { useAI } from '@/hooks/useAI';
import { APPWRITE_CONFIG } from '@/lib/data';
import { Query } from '@/lib/data';
import { usePresence } from '@/components/providers/PresenceProvider';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/context/WorkspaceContext';
import { IdentityAvatar } from '@/components/IdentityBadge';
import ProjectLinker from '@/components/projects/ProjectLinker';
import { useProUpgrade } from '@/context/ProUpgradeContext';
import { useSubscription } from '@/context/subscription/SubscriptionContext';
import { hasPaidKylrixPlan } from '@/lib/utils';
import { billingTierHasPaidAccess } from '@/lib/subscription/tier-resolution';
import { MILESTONES_UPGRADE_LABEL } from '@/lib/agentic/access';
import { ShareLockButton } from '@/components/share/ShareLockButton';
import {
  Drawer,
  Box,
  Typography,
  Stack,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  alpha} from '@/lib/openbricks/primitives';
import { SyncStatusDot, SyncStatusLabel } from '@/components/ui/SyncStatusDot';
import { autonomicSyncEngine } from '@/lib/services/sync-engine';

const priorityColors: Record<Priority, string> = {
  low: '#A1A1AA',
  medium: '#14B8A6',
  high: '#F59E0B',
  urgent: '#EF4444'};

const statusLabels: Record<TaskStatus, string> = {
  todo: 'To Do',
  'in-progress': 'In Progress',
  done: 'Completed',
  blocked: 'Blocked',
  cancelled: 'Cancelled'};

interface TaskDetailsProps {
  taskId: string;
  onBack?: () => void;
}

export default function TaskDetails({ taskId, onBack }: TaskDetailsProps) {
  const { user } = useAuth();
  const { open: openUnified } = useUnifiedDrawer();
  const { closeSecondarySidebar} = useLayout();

  const { closeSidebar } = useDynamicSidebar();
  const { activeWorkspace, workspaces } = useWorkspace();
  const { closeOverlay } = useOverlay();

  const handleClose = () => {
    if (onBack) {
      onBack();
      return;
    }
    closeSidebar();
    closeOverlay();
    closeSecondarySidebar();
  };
  const { joinResource} = usePresence();

  useEffect(() => {
    if (taskId) {
      const unsub = joinResource(
        APPWRITE_CONFIG.DATABASES.FLOW,
        APPWRITE_CONFIG.TABLES.FLOW.TASKS,
        taskId
      );
      return () => {
        if (typeof unsub === 'function') unsub();
        autonomicSyncEngine.flushImmediately();
      };
    }
  }, [taskId, joinResource]);

  const {
    tasks,
    updateTask,
    completeTask,
    pushLiveGoal,
    deleteTask,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
    projects,
    labels} = useTask();

  const task = React.useMemo(() => {
    const current = tasks.find((t) => t.id === taskId);
    if (!current) return null;

    const childSubtasks = tasks
      .filter((candidate) => candidate.parentTaskId === taskId)
      .map((child) => ({
        id: child.id,
        title: child.title,
        completed: child.status === 'done',
        createdAt: child.createdAt,
        completedAt: child.status === 'done' ? child.completedAt : undefined}));

    return {
      ...current,
      subtasks: [...(current.subtasks || []), ...childSubtasks]};
  }, [tasks, taskId]);

  const { openProUpgrade } = useProUpgrade();
  const { currentTier } = useSubscription();
  const isPaid = hasPaidKylrixPlan(user) || billingTierHasPaidAccess(currentTier);

  const requirePaidMilestones = useCallback(() => {
    if (isPaid) return true;
    openProUpgrade(MILESTONES_UPGRADE_LABEL);
    return false;
  }, [isPaid, openProUpgrade]);

  const [newSubtask, setNewSubtask] = useState('');
  const [newComment, setNewComment] = useState('');
  const [noteQuery, _setNoteQuery] = useState('');
  const [_noteResults, setNoteResults] = useState<any[]>([]);
  const [_isSearchingNotes, setIsSearchingNotes] = useState(false);
  const [_linkedNoteTitles, setLinkedNoteTitles] = useState<Record<string, string>>({});
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const lastEditAtRef = React.useRef(0);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isPriorityOpen, setIsPriorityOpen] = useState(false);
  const [_taskParticipantProfiles, setTaskParticipantProfiles] = useState<any[]>([]);
  const [_isLoadingAssignees, setIsLoadingAssignees] = useState(false);
  const [_taskCollaboratorRows, _setTaskCollaboratorRows] = useState<TaskCollaborator[]>([]);
  const [,] = useState<any[]>([]);
  const [showProjectLinker, setShowProjectLinker] = useState(false);
  const [, _setPendingCollaboratorPermission] = useState<CollaboratorPermission>('write');
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isTagSelectorOpen, setIsTagSelectorOpen] = useState(false);
  const { ecosystemTags, refreshEcosystemTags } = useTask();

  // High-Fidelity Discussion State & Effects
  const { showSuccess, showError } = useToast();
  const [huddleMessages, setHuddleMessages] = useState<any[]>([]);
  const [huddleLoading, setHuddleLoading] = useState(false);
  const [huddleSending, setHuddleSending] = useState(false);
  const huddleMessageEndRef = React.useRef<HTMLDivElement>(null);

  const discussionNoteId = (task as any)?.primaryThreadId || task?.discussionId;

  // Load canonical thread messages (legacy discussionId notes bridged via ThreadService)
  React.useEffect(() => {
    if (!discussionNoteId && !task?.id) return;
    let active = true;
    setHuddleLoading(true);

    const loadDiscussionComments = async () => {
      try {
        let threadId = (task as any)?.primaryThreadId as string | undefined;
        if (!threadId && task?.id) {
          const ensured = await getOrCreateThread({
            parentKind: 'goal',
            parentId: task.id,
            channel: 'discuss',
            title: `Goal discussion: ${task.title || task.id}`,
            legacyNoteId: task.discussionId || null,
          });
          threadId = (ensured as any)?.thread?.id;
        }
        if (!threadId || !active) return;
        const rows = await listThreadMessages(threadId, { limit: 200 });
        if (!active) return;
        const { UsersService } = await import('@/lib/services/users');
        const msgs = await Promise.all(
          rows.map(async (row: any) => {
            let senderName = 'Collaborator';
            let senderAvatar: string | null = null;
            if (user && row.userId === user.$id) {
              senderName = user.name || 'You';
            } else {
              try {
                const profile = await UsersService.getProfileById(row.userId);
                if (profile) {
                    senderName = profile.name || profile.displayName || 'Collaborator';
                    senderAvatar = profile.avatar || profile.profilePicId || null;
                }
              } catch {}
            }
            return {
              id: row.id,
              senderId: row.userId,
              senderName,
              senderAvatar,
              content: row.content,
              timestamp: new Date(row.createdAt || Date.now()).getTime()};
          })
        );

        msgs.sort((a: any, b: any) => a.timestamp - b.timestamp);
        setHuddleMessages(msgs);
      } catch (err) {
        console.error('Failed to load discussion comments:', err);
      } finally {
        if (active) setHuddleLoading(false);
      }
    };

    loadDiscussionComments();
    return () => {
      active = false;
    };
  }, [discussionNoteId, task?.id, task?.discussionId, task?.title, user, (task as any)?.primaryThreadId]);

  React.useEffect(() => {
    huddleMessageEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [huddleMessages]);

  React.useEffect(() => {
    if (task?.id) {
      autonomicSyncEngine.requestObjectFreshness('goal', task.id, (refreshedGoal) => {
        const existing = task;
        const targetProjectId = (refreshedGoal as any)?.projectId || existing?.projectId || undefined;
        const isExplicitPersonal = targetProjectId === 'inbox' || targetProjectId === 'personal' || targetProjectId === 'default';
        const isWorkspace = !isExplicitPersonal && (
          (refreshedGoal as any)?.isWorkspace === true ||
          existing?.isWorkspace === true ||
          Boolean(targetProjectId && !isExplicitPersonal)
        );
        pushLiveGoal({
          ...existing,
          ...refreshedGoal,
          projectId: isExplicitPersonal ? 'inbox' : (targetProjectId || 'inbox'),
          isWorkspace: isExplicitPersonal ? false : isWorkspace,
        }, { pending: false });
      });
    }
  }, [task, pushLiveGoal]);

  const handleInitDiscussion = async () => {
    if (!task) return;
    setHuddleLoading(true);
    try {
      await initGoalDiscussion(task.id);
      showSuccess('Goal discussion ready');
    } catch (err) {
      console.error('Failed to init discussion:', err);
      showError('Failed to initialize discussion.');
    } finally {
      setHuddleLoading(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || huddleSending) return;
    if (!isPaid) {
      openProUpgrade('Discussions');
      return;
    }
    setHuddleSending(true);
    try {
      let threadId = (task as any)?.primaryThreadId || discussionNoteId;
      if (!threadId && task?.id) {
        const ensured = await getOrCreateThread({
          parentKind: 'goal',
          parentId: task.id,
          channel: 'discuss',
          title: `Goal discussion: ${task.title || task.id}`,
        });
        threadId = (ensured as any)?.thread?.id;
      }
      if (!threadId) throw new Error('No discussion thread');
      await postThreadMessage({ threadId, content: newComment.trim() });
      setNewComment('');
      const rows = await listThreadMessages(threadId, { limit: 200 });
      setHuddleMessages(
        rows.map((row: any) => ({
          id: row.id,
          senderId: row.userId,
          senderName: user?.name || 'You',
          senderAvatar: null,
          content: row.content,
          timestamp: new Date(row.createdAt || Date.now()).getTime(),
        })).sort((a: any, b: any) => a.timestamp - b.timestamp)
      );
    } catch (err) {
      console.error('Failed to send comment:', err);
      showError('Failed to send message.');
    } finally {
      setHuddleSending(false);
    }
  };

  // AI Integration
  const { } = useAI();
  const [_isGeneratingSubtasks,] = useState(false);


  React.useEffect(() => {
    if (task) {
      // Guard against clobbering active edits from incoming task context state updates
      if (Date.now() - lastEditAtRef.current < 2000) return;
      if (!isEditingTitle) setEditTitle(task.title || '');
      setEditDescription(task.description || '');
    }
  }, [task?.id, task?.title, task?.description, isEditingTitle]);

  const handleStartEditTitle = () => {
    const currentTask = task;
    if (!currentTask) return;
    setEditTitle(currentTask.title);
    setIsEditingTitle(true);
  };

  const handleSaveEditTitle = () => {
    // Live copy already mirrored via pushLiveGoal while typing.
    setIsEditingTitle(false);
  };

  const handleAddSubtask = async () => {
    const currentTask = task;
    if (!currentTask) return;
    if (!requirePaidMilestones()) return;
    const rawInput = newSubtask.trim();
    if (rawInput) {
      let title = rawInput.split('\n')[0].trim();
      if (title.length > 50) {
        title = title.substring(0, 50) + '...';
      }
      setNewSubtask('');
      await addSubtask(currentTask.id, title, rawInput);
    }
  };

  React.useEffect(() => {
    let active = true;

    const searchNotes = async () => {
      if (!task) return;
      if (noteQuery.trim().length < 2) {
        setNoteResults([]);
        setIsSearchingNotes(false);
        return;
      }

      setIsSearchingNotes(true);
      try {
        const res = await noteApi.list([
          Query.or([
            Query.search('searchTitle', noteQuery.trim()),
            Query.search('content', noteQuery.trim())]),
          Query.limit(6)]);
        if (!active) return;
        setNoteResults(res.rows.filter((row: any) => row.$id !== task.id));
      } catch (error) {
        console.error('Failed to search notes', error);
        if (active) setNoteResults([]);
      } finally {
        if (active) setIsSearchingNotes(false);
      }
    };

    const timer = setTimeout(searchNotes, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [noteQuery, task]);

  React.useEffect(() => {
    let active = true;
    const loadLinkedNotes = async () => {
      if (!task) return;
      const next: Record<string, string> = {};
      const entries = await Promise.all(
        (task.linkedNotes || []).map(async (noteId) => {
          try {
            const note = await noteApi.get(noteId);
            return [noteId, note?.title || noteId] as [string, string];
          } catch (_error) {
            return [noteId, noteId] as [string, string];
          }
        })
      );
      for (const [noteId, title] of entries) {
        next[noteId] = title;
      }
      if (active) setLinkedNoteTitles(next);
    };

    loadLinkedNotes();
    return () => {
      active = false;
    };
  }, [task]);

  // Fetch hydrated assignee profiles (Non-blocking background fetch)
  React.useEffect(() => {
    let active = true;
    const fetchAssigneeProfiles = async () => {
      if (!taskId) return;
      
      // Defer slightly for smooth sidebar mount
      await new Promise(resolve => setTimeout(resolve, 400));
      if (!active) return;

      setIsLoadingAssignees(true);
      try {
        const { collaborators } = await getResourceCollaborators({
          resourceId: taskId,
          resourceType: 'task'});
        if (active) setTaskParticipantProfiles(collaborators);
      } catch (err) {
        console.error('Failed to fetch assignee profiles:', err);
      } finally {
        if (active) setIsLoadingAssignees(false);
      }
    };

    fetchAssigneeProfiles();
    return () => { active = false; };
  }, [taskId]);

  const matchedWorkspace = useMemo(() => {
    if (task?.projectId) {
      const found = workspaces.find((w) => w.id === task.projectId);
      if (found) return found.title;
    }
    const foundProject = projects.find((p) => p.id === task?.projectId);
    if (foundProject?.name) return foundProject.name;
    return activeWorkspace.title;
  }, [task?.projectId, workspaces, projects, activeWorkspace.title]);
  
  const taskLabels = useMemo(() => {
    if (!task) return [];
    const known = labels.filter((label) => task.labels.includes(label.name));
    const knownNames = new Set(known.map((label) => label.name));
    const orphans = task.labels
      .filter((name) => !knownNames.has(name))
      .map((name) => ({ id: name, name, color: '#9B9691' }));
    return [...known, ...orphans];
  }, [labels, task]);

  if (!task) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center gap-4 bg-[#161412] text-[#9B9691] font-satoshi">
        <h3 className="text-lg font-extrabold font-clash text-[#F5F2ED] tracking-tight uppercase">Goal details unavailable</h3>
        <button
          type="button"
          onClick={handleClose}
          className="px-4 py-2 border border-[#34322F] hover:border-white/20 text-[#F5F2ED] rounded-xl hover:bg-white/5 transition-all font-bold"
        >
          Go Back
        </button>
      </div>
    );
  }

  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;
  const subtaskProgress = task.subtasks.length > 0
    ? (completedSubtasks / task.subtasks.length) * 100
    : 0;

  const handleStatusChange = (status: TaskStatus) => {
    updateTask(task.id, { status });
    setIsStatusOpen(false);
  };

  const handlePriorityChange = (priority: Priority) => {
    updateTask(task.id, { priority });
    setIsPriorityOpen(false);
  };




  return (
    <div className="flex flex-col h-full bg-[#161412] text-white font-satoshi relative overflow-hidden">
      {/* Ambient radial gradient spotlight */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-20%,rgba(168,85,247,0.12),transparent_60%)] pointer-events-none" />

      {/* Header - Sticky/Fixed at Top */}
      <div className="relative z-20 flex flex-col gap-3 p-5 md:p-6 border-b border-white/[0.08] bg-[#161412] shrink-0">
        {/* Row 1: chrome only — back + actions (title is not on this line) */}
        <div className="flex items-center justify-between gap-3">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to goals"
              className="p-2 text-white hover:text-white rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close goal details"
              className="p-2 text-white hover:text-white rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-colors shrink-0 md:hidden"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          <div className="flex items-center gap-1.5 shrink-0 ml-auto flex-wrap">
            {/* Copyable Goal ID & Workspace ID Badges */}
            {task?.id && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(task.id);
                }}
                className="px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-mono text-white/70 hover:text-white focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-colors flex items-center gap-1 cursor-pointer"
                title="Click to copy Goal ID"
                aria-label={`Copy Goal ID: ${task.id}`}
              >
                <span className="text-white/40 select-none">ID:</span>
                <span className="truncate max-w-[90px]">{task.id}</span>
              </button>
            )}

            {task?.projectId && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(task.projectId!);
                }}
                className="px-2 py-0.5 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-[11px] font-mono text-indigo-300 hover:text-indigo-200 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-colors flex items-center gap-1 cursor-pointer"
                title="Click to copy Workspace ID"
                aria-label={`Copy Workspace ID: ${task.projectId}`}
              >
                <span className="text-indigo-400/50 select-none">WS:</span>
                <span className="truncate max-w-[90px]">{task.projectId}</span>
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await completeTask(task.id);
              }}
              className={`p-2 rounded-xl focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all cursor-pointer ${
                task.status === 'done'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/30'
                  : 'text-[#9B9691] hover:text-emerald-400 hover:bg-white/5'
              }`}
              title={task.status === 'done' ? 'Mark as Incomplete' : 'Mark as Done'}
              aria-label={task.status === 'done' ? 'Mark as Incomplete' : 'Mark as Done'}
            >
              <Check className="w-4 h-4" strokeWidth={task.status === 'done' ? 3 : 2} />
            </button>
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('kylrix:open-sidekick', {
                    detail: {
                      type: 'goal',
                      id: task.id,
                      title: task.title,
                      content: task.description || '',
                      tags: task.labels || [],
                    },
                  })
                );
              }}
              className="p-2 text-[#A855F7] hover:text-white rounded-xl bg-[#A855F7]/15 border border-[#A855F7]/25 hover:bg-[#A855F7]/25 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all cursor-pointer"
              title="Sidekick Companion"
              aria-label="Open Sidekick Companion"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowProjectLinker(true)}
              className="p-2 text-[#9B9691] hover:text-white rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all cursor-pointer"
              title="Link Workspace"
              aria-label="Link Workspace"
            >
              <Activity className="w-4 h-4" />
            </button>
            <ShareLockButton
              resourceType="goal"
              resourceId={task.id}
              isPublic={Boolean(task.isPublic || task.labels?.includes('public') || ((task as any).tags && Array.isArray((task as any).tags) && (task as any).tags.includes('public')) || (task as any).visibility === 'public')}
              isGuest={Boolean(task.isGuest ?? (task.isPublic || task.labels?.includes('public') || ((task as any).tags && Array.isArray((task as any).tags) && (task as any).tags.includes('public')) || (task as any).visibility === 'public'))}
              resourceTitle={task.title}
              dek={task.dek}
              accentColor="#A855F7"
              onPublished={({ isPublic, isGuest }) => {
                updateTask(task.id, { isPublic, isGuest });
              }}
            />
            <button
              type="button"
              onClick={handleStartEditTitle}
              className="p-2 text-[#9B9691] hover:text-white rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all"
              title="Edit Title"
              aria-label="Edit Title"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <div className="relative inline-block">
              <button
                type="button"
                onClick={() => setIsExportOpen(!isExportOpen)}
                className="p-2 text-[#9B9691] hover:text-white rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all"
                title="Export Goal"
                aria-label="Export Goal"
                aria-haspopup="menu"
                aria-expanded={isExportOpen}
              >
                <FileText className="w-4 h-4" />
              </button>
              {isExportOpen && (
                <>
                  <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setIsExportOpen(false)} />
                  <div className="absolute right-0 mt-1 w-44 rounded-2xl bg-[#161412] border border-[#34322F] shadow-2xl p-1 z-50 font-satoshi flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsExportOpen(false);
                        exportToMarkdown(task.title, task.description || '');
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-bold rounded-xl transition-colors text-[#F5F2ED] hover:bg-white/5"
                    >
                      Export as Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsExportOpen(false);
                        exportToPDF(task.title, task.description || '');
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-bold rounded-xl transition-colors text-[#F5F2ED] hover:bg-white/5"
                    >
                      Export as PDF
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                openUnified('delete-confirm', {
                  title: 'Delete Goal?',
                  description: `Are you sure you want to permanently delete "${task.title}"?`,
                  onConfirm: async () => {
                    await deleteTask(task.id);
                    handleClose();
                  }
                });
              }}
              className="p-2 text-[#9B9691] hover:text-red-400 rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:outline-none transition-all"
              title="Delete Goal"
              aria-label="Delete Goal"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            {!onBack && (
              <button
                type="button"
                onClick={handleClose}
                className="p-2 text-[#9B9691] hover:text-white rounded-xl hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all"
                title="Close"
                aria-label="Close goal details"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Row 2: full-bleed title — free of back/action chrome */}
        <div className="w-full min-w-0 flex flex-col gap-1">
          {isEditingTitle ? (
            <input
              type="text"
              value={editTitle}
              onChange={(e) => {
                const nextTitle = e.target.value;
                setEditTitle(nextTitle);
                lastEditAtRef.current = Date.now();
                if (task && nextTitle.trim()) {
                  pushLiveGoal({
                    ...task,
                    title: nextTitle,
                    updatedAt: new Date(),
                  });
                }
              }}
              onBlur={handleSaveEditTitle}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveEditTitle()}
              autoFocus
              className="w-full min-w-0 bg-transparent border-0 outline-none text-base md:text-lg font-extrabold font-clash text-white tracking-tight uppercase border-b border-white/10 focus:border-[#A855F7] transition-all py-0.5"
            />
          ) : (
            <h2
              onClick={handleStartEditTitle}
              className="w-full min-w-0 text-base md:text-lg font-extrabold font-clash text-[#A855F7] tracking-tight uppercase break-words [overflow-wrap:anywhere] cursor-pointer hover:text-[#b975ff] transition-colors"
            >
              {task.title}
            </h2>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusDot resourceId={goalPendingKey(task.id)} kind="goal" />
            <SyncStatusLabel resourceId={goalPendingKey(task.id)} kind="goal" />
          </div>
        </div>

        {/* Row 3: Status & Priority Dropdowns */}
        <div className="flex items-center gap-2.5">
          {/* Status Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setIsStatusOpen(!isStatusOpen);
                setIsPriorityOpen(false);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1C1A18] border border-[#34322F] text-[10px] font-bold text-[#F5F2ED] rounded-xl hover:border-white/20 transition-colors uppercase tracking-wider font-mono"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#A855F7]" />
              <span>Status: {statusLabels[task.status]}</span>
            </button>
            {isStatusOpen && (
              <>
                <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setIsStatusOpen(false)} />
                <div className="absolute left-0 mt-1 w-44 rounded-2xl bg-[#161412] border border-[#34322F] shadow-2xl p-1 z-50 font-satoshi flex flex-col gap-0.5">
                  {Object.entries(statusLabels).map(([status, label]) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => handleStatusChange(status as TaskStatus)}
                      className={`w-full text-left px-3 py-2 text-xs font-bold rounded-xl transition-colors ${
                        task.status === status
                          ? 'bg-[#A855F7] text-[#0A0908]'
                          : 'text-[#F5F2ED] hover:bg-white/5'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Priority Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setIsPriorityOpen(!isPriorityOpen);
                setIsStatusOpen(false);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1C1A18] border border-[#34322F] text-[10px] font-bold rounded-xl hover:border-white/20 transition-colors uppercase tracking-wider font-mono"
              style={{ color: priorityColors[task.priority] }}
            >
              <Flag className="w-3.5 h-3.5" style={{ color: priorityColors[task.priority] }} />
              <span>Priority: {task.priority}</span>
            </button>
            {isPriorityOpen && (
              <>
                <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setIsPriorityOpen(false)} />
                <div className="absolute left-0 mt-1 w-44 rounded-2xl bg-[#161412] border border-[#34322F] shadow-2xl p-1 z-50 font-satoshi flex flex-col gap-0.5">
                  {(['low', 'medium', 'high', 'urgent'] as Priority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handlePriorityChange(p)}
                      className={`w-full text-left px-3 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-2 ${
                        task.priority === p
                          ? 'bg-[#A855F7] text-[#0A0908]'
                          : 'text-[#F5F2ED] hover:bg-white/5'
                      }`}
                    >
                      <Flag className="w-3 h-3" style={{ color: priorityColors[p] }} />
                      <span>{p.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Content Area - Scrollable */}
      <div className="relative z-10 flex-1 overflow-y-auto p-5 md:p-6 space-y-6 scrollbar-thin">
        {/* Objective Details Box */}
        <div className="p-5 rounded-[28px] bg-[#000000] border border-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.4)] flex flex-col">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[10px] font-black text-[#A855F7] uppercase tracking-wider font-mono">Objective details</span>
            {task.description && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(task.description || '');
                }}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-colors"
                title="Copy details"
                aria-label="Copy objective details"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="min-h-[120px] w-full">
            <KylrixWYSIWYGEditor
              value={editDescription}
              onChange={(nextVal) => {
                setEditDescription(nextVal);
                lastEditAtRef.current = Date.now();
                if (task) {
                  pushLiveGoal({
                    ...task,
                    description: nextVal,
                    updatedAt: new Date(),
                  });
                }
              }}
              parentId={task.id}
              parentKind="task"
              placeholder="Provide detailed parameters, voice notes, or attached objects for this goal..."
              minHeight="120px"
              className="w-full"
            />
          </div>
        </div>

        {/* Milestones Box */}
        {!task.parentTaskId && (
          <div className="p-5 rounded-[28px] bg-[#000000] border border-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-black text-[#A855F7] uppercase tracking-wider font-mono">Milestones</span>
              <span className="text-xs font-bold text-white font-mono">{completedSubtasks} / {task.subtasks.length}</span>
            </div>
            <div className="w-full h-1 bg-white/10 rounded-full mb-4 overflow-hidden">
              <div className="h-full bg-[#A855F7] transition-all duration-500" style={{ width: `${subtaskProgress}%` }} />
            </div>

            <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
              {task.subtasks.length === 0 ? (
                <div className="text-xs text-white opacity-50 italic py-2">No milestones yet.</div>
              ) : (
                task.subtasks.map((subtask) => (
                  <div key={subtask.id} className="flex items-start gap-3 py-1 group">
                    <input
                      type="checkbox"
                      checked={subtask.completed}
                      onChange={() => toggleSubtask(task.id, subtask.id)}
                      className="w-4 h-4 mt-0.5 rounded border-[#34322F] bg-transparent text-[#A855F7] focus:ring-0 focus:ring-offset-0 focus:outline-none cursor-pointer shrink-0"
                    />
                    <span 
                      onClick={() => openUnified('milestone-details', { taskId: subtask.id })}
                      className={`text-sm flex-1 min-w-0 break-words [overflow-wrap:anywhere] hover:underline cursor-pointer ${
                        subtask.completed ? 'text-[#9B9691] line-through' : 'text-[#F5F2ED]'
                      }`}
                    >
                      {subtask.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteSubtask(task.id, subtask.id)}
                      className="text-[#9B9691] hover:text-red-400 p-1 rounded transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100 focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:outline-none"
                      title="Delete milestone"
                      aria-label={`Delete milestone: ${subtask.title}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Add Milestone Bar */}
            <div className="flex gap-2 mt-4 p-1 bg-white/[0.02] rounded-xl border border-white/5 items-center">
              <input
                type="text"
                placeholder={isPaid ? 'Add milestone...' : 'Milestones — Pro / Teams'}
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  void handleAddSubtask();
                }}
                className="w-full bg-transparent border-0 outline-none px-3 py-1.5 text-xs text-[#F5F2ED] focus:ring-0 focus:outline-none font-satoshi"
              />
            </div>
          </div>
        )}

        {/* Actionable Meta Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 px-1">
          <div>
            <span className="text-[10px] font-black text-[#A855F7] uppercase tracking-wider mb-1.5 block font-mono">Workspace Domain</span>
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full bg-[#6366F1]" />
              <span className="text-sm font-bold text-[#F5F2ED]">{matchedWorkspace}</span>
            </div>
          </div>
          <div>
            <button
              type="button"
              onClick={() => {
                setIsPriorityOpen(!isPriorityOpen);
                setIsStatusOpen(false);
              }}
              className="flex flex-col items-start gap-1 w-full text-left bg-transparent border-0 outline-none p-0 cursor-pointer group"
            >
              <span className="text-[10px] font-black text-[#A855F7] group-hover:text-[#b975ff] transition-colors uppercase tracking-wider block font-mono">Urgency Level</span>
              <div className="flex items-center gap-2 text-[#F5F2ED]">
                <Flag className="w-4 h-4" style={{ color: priorityColors[task.priority] }} />
                <span className="text-sm font-bold capitalize group-hover:underline" style={{ color: priorityColors[task.priority] }}>{task.priority}</span>
              </div>
            </button>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-black text-[#A855F7] uppercase tracking-wider block font-mono">Target Deadline</span>
              {task.dueDate ? (
                <button
                  type="button"
                  onClick={() => updateTask(task.id, { dueDate: null })}
                  className="text-[10px] font-mono font-bold uppercase tracking-wider text-red-400/80 hover:text-red-300 transition-colors"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#A855F7]/30 transition-all">
                <Calendar className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
                <input
                  type="date"
                  value={toLocalDateInputString(task.dueDate)}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      updateTask(task.id, { dueDate: null });
                    } else {
                      const d = new Date(val);
                      if (task.dueDate) {
                        const existingDate = new Date(task.dueDate);
                        d.setHours(existingDate.getHours(), existingDate.getMinutes(), 0, 0);
                      } else {
                        d.setHours(12, 0, 0, 0);
                      }
                      updateTask(task.id, { dueDate: d });
                    }
                  }}
                  className="bg-transparent border-0 outline-none text-xs font-bold text-[#F5F2ED] focus:ring-0 p-0 cursor-pointer [color-scheme:dark]"
                />
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#A855F7]/30 transition-all">
                <Clock className="w-3.5 h-3.5 text-[#A855F7] shrink-0" />
                <input
                  type="time"
                  disabled={!task.dueDate}
                  value={(() => {
                    if (!task.dueDate) return '';
                    const d = new Date(task.dueDate);
                    const hh = String(d.getHours()).padStart(2, '0');
                    const mm = String(d.getMinutes()).padStart(2, '0');
                    return `${hh}:${mm}`;
                  })()}
                  onChange={(e) => {
                    if (!task.dueDate) return;
                    const val = e.target.value;
                    const d = new Date(task.dueDate);
                    if (!val) {
                      d.setHours(12, 0, 0, 0);
                    } else {
                      const [hours, minutes] = val.split(':').map(Number);
                      d.setHours(hours, minutes, 0, 0);
                    }
                    updateTask(task.id, { dueDate: d });
                  }}
                  className="bg-transparent border-0 outline-none text-xs font-bold text-[#F5F2ED] focus:ring-0 p-0 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed [color-scheme:dark]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Tags Section */}
        <div className="px-1">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-[#A855F7] uppercase tracking-wider block font-mono">Ecosystem Tags</span>
            <button
              type="button"
              onClick={() => setIsTagSelectorOpen(true)}
              className="p-1 text-[#A855F7] hover:text-white rounded-lg hover:bg-[#A855F7]/10 focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-colors flex shrink-0"
              title="Edit Tags"
              aria-label="Edit Tags"
            >
              <Plus size={14} strokeWidth={3} />
            </button>
          </div>
          {taskLabels.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {Array.from(new Map(taskLabels.map((l) => [l.name, l])).values()).map((label, idx) => (
                <div 
                  key={`${label.name}-${idx}`}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.03] border border-white/5 text-[11px] font-bold text-white/60"
                >
                  <TagIcon size={10} style={{ color: label.color || '#9B9691' }} />
                  <span>{label.name}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-white/20 italic">No tags associated with this goal. Click + to add tags.</div>
          )}
        </div>

        {/* Discussion Section — goals only; milestones hide this */}
        {!task.parentTaskId && (
        <div className="p-5 rounded-[28px] bg-[#0A0908] border border-white/5 shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
          <div className="flex justify-between items-center mb-4">
            <div className="flex items-center gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-[#A855F7]" />
                <span className="text-[10px] font-black text-[#A855F7] uppercase tracking-wider font-mono">Goal Discussion</span>
            </div>
            {discussionNoteId && (
                <div className="flex items-center gap-1.5 text-[9px] font-black text-[#10B981] uppercase tracking-[0.15em] font-mono">
                    <Activity size={10} className="animate-pulse" />
                    <span>Live Secure Channel</span>
                </div>
            )}
          </div>

          {!discussionNoteId ? (
            <div className="py-6 text-center">
              <Globe className="w-6 h-6 text-white/10 mx-auto mb-3" />
              <button
                type="button"
                onClick={handleInitDiscussion}
                disabled={huddleLoading}
                className="px-5 py-2.5 bg-[#A855F7] text-[#0A0908] font-black text-[11px] uppercase tracking-widest rounded-xl shadow-[0_8px_20px_-8px_rgba(168,85,247,0.4)] hover:bg-[#9333EA] hover:translate-y-[-1px] transition-all duration-200 font-satoshi flex items-center gap-2 mx-auto"
              >
                {huddleLoading ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} strokeWidth={3} />}
                <span>Start Discussion</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {huddleLoading && !huddleMessages.length ? (
                <div className="flex items-center justify-center py-6">
                  <div className="w-6 h-6 border-2 border-[#A855F7] border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <div className="space-y-4 max-h-[300px] overflow-y-auto pr-1 scrollbar-thin">
                  {huddleMessages.length === 0 ? (
                    <div className="text-[11px] text-white/20 font-black uppercase tracking-widest py-8 text-center flex flex-col gap-2">
                        <MessageSquare size={20} className="mx-auto opacity-10" />
                        No parameters defined yet.
                    </div>
                  ) : (
                    huddleMessages.map((msg) => {
                      const isOutgoing = msg.senderId === user?.$id;
                      return (
                        <div key={msg.id} className={`flex flex-col gap-1.5 ${isOutgoing ? 'items-end' : 'items-start'}`}>
                           <div className={`flex items-center gap-2 ${isOutgoing ? 'flex-row-reverse' : 'flex-row'}`}>
                                <IdentityAvatar
                                    fileId={msg.senderAvatar}
                                    alt={msg.senderName}
                                    fallback={msg.senderName.slice(0, 1).toUpperCase()}
                                    size={20}
                                    borderRadius="50%"
                                />
                                <span className="text-[10px] font-black text-white/30 font-mono uppercase tracking-wider">{msg.senderName}</span>
                           </div>
                           <div 
                             className={`px-3.5 py-2 rounded-2xl text-[13px] leading-relaxed max-w-[90%] border shadow-sm transition-all hover:shadow-md ${
                               isOutgoing
                                 ? 'bg-[#000000] border-white/[0.08] border-right-[3px] border-r-[#A855F7] text-white font-medium'
                                 : 'bg-[#000000] border-white/[0.08] border-left-[3px] border-l-[#A855F7]/50 text-white'
                             }`}
                           >
                             {msg.content}
                           </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={huddleMessageEndRef} />
                </div>
              )}

              <form onSubmit={handleSendMessage} className="flex gap-2 mt-2 p-1.5 bg-[#000000] rounded-2xl border border-white/[0.08] items-center focus-within:border-[#A855F7]/40 transition-all">
                <input
                  type="text"
                  placeholder="Message the team..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="w-full bg-transparent border-0 outline-none px-3 py-1.5 text-[13px] text-white font-medium placeholder:text-white/30 focus:ring-0 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={huddleSending || !newComment.trim()}
                  aria-label="Send discussion message"
                  className={`p-2 rounded-xl focus-visible:ring-2 focus-visible:ring-[#A855F7] focus-visible:outline-none transition-all shrink-0 ${
                      newComment.trim() 
                        ? 'bg-[#A855F7] text-[#0A0908] shadow-[0_4px_12px_-4px_rgba(168,85,247,0.4)]' 
                        : 'text-white/10'
                  }`}
                >
                  {huddleSending ? (
                    <RefreshCw className="animate-spin w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" strokeWidth={2.5} />
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
        )}

        {/* Metadata */}
        <div className="pt-4 border-t border-white/5">
          <span className="text-[10px] text-white/30 font-mono block">Created {formatNoteCreatedDate(task as any)}</span>
        </div>
      </div>

      {/* Project Linker Modal Integration */}
      {showProjectLinker && (
        <ProjectLinker
          open={showProjectLinker}
          onClose={() => setShowProjectLinker(false)}
          entityId={taskId}
          entityKind="goal"
          onLinked={async () => {
            // refresh projects list inside context or parent if needed
          }}
        />
      )}

      {/* Ecosystem Tags Selection Drawer */}
      {isTagSelectorOpen && (
        <Drawer
          anchor="bottom"
          open={isTagSelectorOpen}
          onClose={() => setIsTagSelectorOpen(false)}
          ModalProps={{ keepMounted: false, disablePortal: true }}
          sx={{
            zIndex: 15000,
            '& .ob-drawer-panel': {
              bgcolor: '#000000',
              backgroundImage: 'none',
              borderTop: '1px solid rgba(255, 255, 255, 0.1)',
              maxHeight: '60vh',
              width: '100%',
              p: 3}}}
        >
          <Stack direction="row" alignItems="center" justifyContent="between" sx={{ mb: 3 }}>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <TagIcon size={20} color="#A855F7" />
              <Typography sx={{ color: '#FFFFFF', fontWeight: 900, fontSize: '1.1rem', fontFamily: 'var(--font-clash)', letterSpacing: '-0.02em', textTransform: 'uppercase' }}>
                Select Tags
              </Typography>
            </Stack>
            <IconButton
              onClick={() => setIsTagSelectorOpen(false)}
              sx={{
                color: '#FFFFFF',
                bgcolor: '#161412',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                '&:hover': { bgcolor: '#201D1A' }}}
            >
              <X size={18} />
            </IconButton>
          </Stack>

          <Box sx={{ maxHeight: '40dvh', overflowY: 'auto', pr: 0.5 }}>
            <List sx={{ py: 0 }}>
              <ListItem disablePadding sx={{ mb: 1 }}>
                <ListItemButton 
                  onClick={() => {
                    setIsTagSelectorOpen(false);
                    openUnified('new-tag', { 
                      onSuccess: async () => {
                        await refreshEcosystemTags();
                        setIsTagSelectorOpen(true);
                      } 
                    });
                  }}
                  sx={{ 
                    borderRadius: '12px', 
                    bgcolor: alpha('#A855F7', 0.1),
                    border: `1px dashed ${alpha('#A855F7', 0.3)}`,
                    py: 1.5,
                    '&:hover': { bgcolor: alpha('#A855F7', 0.15) }
                  }}
                >
                  <Plus size={18} color="#A855F7" style={{ marginRight: '12px' }} />
                  <ListItemText 
                    primary="Create New Tag" 
                    primaryTypographyProps={{ sx: { color: '#A855F7', fontWeight: 800, fontSize: '0.9rem' } }}
                  />
                </ListItemButton>
              </ListItem>

              {(() => {
                const seenLower = new Set<string>();
                const uniqueTags = (ecosystemTags || []).filter((tag) => {
                  const key = String(tag.name || '').trim().toLowerCase();
                  if (!key || seenLower.has(key)) return false;
                  seenLower.add(key);
                  return true;
                });

                return uniqueTags.map((tag) => {
                  const tagLower = (tag.name || '').trim().toLowerCase();
                  const isSelected = (task.labels || []).some((l) => l.toLowerCase().trim() === tagLower);
                  const color = (tag as any).color || '#9B9691';

                  return (
                    <ListItem key={tag.$id} disablePadding sx={{ mb: 0.5 }}>
                      <ListItemButton 
                        onClick={async () => {
                          let nextLabels = [...(task.labels || [])];
                          if (!isSelected && tag.name) {
                            nextLabels.push(tag.name.trim());
                          } else if (isSelected && tag.name) {
                            nextLabels = nextLabels.filter((n) => n.toLowerCase().trim() !== tagLower);
                          }
                          await updateTask(task.id, { labels: nextLabels });
                        }}
                      sx={{ 
                        borderRadius: '12px', 
                        py: 1.5,
                        border: '1px solid transparent',
                        borderColor: isSelected ? color : 'transparent',
                        bgcolor: isSelected ? alpha(color, 0.1) : 'transparent',
                        '&:hover': { bgcolor: '#1C1A18' }
                      }}
                    >
                      <Box 
                        sx={{ 
                          width: 12, 
                          height: 12, 
                          borderRadius: '4px', 
                          bgcolor: color, 
                          mr: 2,
                          boxShadow: `0 0 10px ${alpha(color, 0.4)}`
                        }} 
                      />
                      <ListItemText 
                        primary={(tag.name || '').toUpperCase()} 
                        primaryTypographyProps={{ 
                          sx: { 
                            color: isSelected ? 'white' : '#9B9691', 
                            fontWeight: 900, 
                            fontSize: '0.8rem',
                            fontFamily: 'var(--font-mono)',
                            letterSpacing: '0.05em'
                          } 
                        }}
                      />
                      {isSelected && (
                        <Typography sx={{ color: color, fontWeight: 900, fontSize: '0.7rem', opacity: 0.8 }}>
                          SELECTED
                        </Typography>
                      )}
                    </ListItemButton>
                  </ListItem>
                );
              })
            })()}
            </List>
          </Box>
        </Drawer>
      )}
    </div>
  );
}
