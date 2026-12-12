'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getPublicProductName } from '@/lib/config/product-client';

const PRODUCT_NAME = getPublicProductName();
import {
  Bot,
  Check,
  ChevronLeft,
  Cpu,
  FolderKanban,
  History,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Send,
  Sparkles,
  Trash2,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { Drawer, Box } from '@/lib/openbricks/primitives';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { ulid } from '@/lib/utils/ulid';
import { useAuth } from '@/context/auth/AuthContext';
import { useNotes } from '@/context/NotesContext';
import { useTask } from '@/context/TaskContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { AgenticMarkdown } from '@/components/agentic/AgenticMarkdown';
import { CollaboratorsButton } from '@/components/collaboration/CollaboratorsButton';
import { formatRelativeTime } from '@/lib/utils/relative-time';
import {
  executeDualPathAgent,
  WORKSPACE_SLASH_COMMANDS,
  type DualPathExecutionResult,
} from '@/lib/agentic/offline-engine';
import {
  createAgentSessionSecure,
  deleteAgentSessionSecure,
  ensureWorkspaceDefaultAgentSessionSecure,
  listAgentSessionMessagesSecure,
  listAgentSessionsSecure,
  updateAgentSessionSecure,
  type AgentSessionScope,
} from '@/lib/actions/agent-sessions';
import { AgenticSessionLocalStore } from '@/lib/agentic/session-local-store';

export interface WorkspaceCopilotDrawerProps {
  workspaceId: string;
  workspaceTitle?: string;
  onClose: () => void;
  open?: boolean;
  embedded?: boolean;
}

type ChatRole = 'user' | 'assistant' | 'system' | 'tool' | 'agent';

type CopilotMessage = {
  id: string;
  role: ChatRole;
  content: string;
  source?: string | null;
  author?: string | null;
  at?: string | null;
  mode?: 'online' | 'offline';
  toolCall?: {
    toolKey: string;
    specifier?: string;
    args?: Record<string, unknown>;
  };
};

type CopilotSession = {
  id: string;
  $id: string;
  title: string;
  preview: string;
  harness: string | null;
  status: string;
  isPinned: boolean;
  isWorkspace: boolean;
  workspaceId: string | null;
  projectId: string | null;
  targetType: string | null;
  targetId: string | null;
  source: string;
  messageCount: number;
  createdAt: string | null;
  updatedAt: string | null;
};

const QUICK_ACTION_PILLS = [
  { label: 'Draft meeting summary', prompt: 'Create idea: Workspace Meeting Summary' },
  { label: 'List overdue goals', prompt: '/search overdue' },
  { label: 'Export workspace envs', prompt: 'Export workspace envs' },
  { label: 'Provision agent key', prompt: 'Provision agent key' },
];

const SOURCE_META: Record<string, { label: string; color: string }> = {
  'claude-code': { label: 'Claude Code', color: '#D97757' },
  codex: { label: 'Codex', color: '#10A37F' },
  cursor: { label: 'Cursor', color: '#7C3AED' },
  'kylrix-web': { label: PRODUCT_NAME, color: '#6366F1' },
  kylrix: { label: PRODUCT_NAME, color: '#6366F1' },
  api: { label: 'API', color: '#F59E0B' },
  mcp: { label: 'MCP', color: '#38BDF8' },
  offline: { label: 'Offline', color: '#FBBF24' },
  history: { label: 'Earlier', color: '#9B9691' },
};

function sourceMeta(source?: string | null) {
  if (!source) return null;
  const key = source.toLowerCase();
  return SOURCE_META[key] || { label: source, color: '#9B9691' };
}

function isPersonalContext(workspaceId: string) {
  return !workspaceId || workspaceId === 'personal';
}

function defaultScope(_workspaceId: string): AgentSessionScope {
  // Open on All so a session is never "missing" after a workspace switch. The
  // tabs still narrow to Workspace or Personal in one tap.
  return 'all';
}

/** Chats the copilot itself owns. Object sidekicks (targetType note/idea/…) stay out. */
function isCopilotChatSession(row: { targetType?: string | null }): boolean {
  return !row.targetType || row.targetType === 'workspace' || row.targetType === 'personal';
}

function copilotScopeMatches(
  row: { projectId?: string | null; workspaceId?: string | null },
  workspaceId: string
): boolean {
  const project = row.projectId ?? row.workspaceId ?? null;
  if (isPersonalContext(workspaceId)) return !project;
  return project === workspaceId;
}

function parseLocalHistory(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapLocalMessages(rows: any[], fallbackAt?: string | null): CopilotMessage[] {
  return (rows || [])
    .filter((row) => row && typeof row.content === 'string' && row.content.length > 0)
    .map((row, index) => ({
      id: row.id || `local_${index}`,
      role: (row.role || 'assistant') as ChatRole,
      content: row.content,
      source: row.source ?? 'kylrix-web',
      author: row.author ?? null,
      at: row.at || row.createdAt || fallbackAt || null,
    }));
}

function sessionSignature(rows: CopilotSession[]) {
  return rows.map((row) => `${row.id}:${row.title}:${row.isPinned ? 1 : 0}:${row.updatedAt || ''}`).join('|');
}

function messageSignature(rows: CopilotMessage[]) {
  return rows.map((row) => `${row.id}:${row.content.length}`).join('|');
}

export function WorkspaceCopilotDrawer({
  workspaceId,
  workspaceTitle = 'Workspace',
  onClose,
  open = true,
  embedded = false,
}: WorkspaceCopilotDrawerProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { notes = [] } = useNotes();
  const { tasks = [] } = useTask();
  const { open: openUnified } = useUnifiedDrawer();

  const personalContext = isPersonalContext(workspaceId);
  const localWorkspace = personalContext ? 'personal' : workspaceId;
  const [scope, setScope] = useState<AgentSessionScope>(() => defaultScope(workspaceId));
  const [view, setView] = useState<'sessions' | 'chat'>('chat');
  const [sessions, setSessions] = useState<CopilotSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionTitle, setActiveSessionTitle] = useState('');
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);
  const sessionSigRef = useRef('');
  const messageSigRef = useRef('');
  const sendingRef = useRef(false);
  const messagesRef = useRef<CopilotMessage[]>([]);

  useEffect(() => {
    sendingRef.current = sending;
  }, [sending]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const effectiveScope: AgentSessionScope =
    personalContext && scope === 'workspace' ? 'personal' : scope;
  const activeSession = sessions.find((row) => row.id === activeSessionId) || null;
  const tabs: AgentSessionScope[] = personalContext ? ['personal', 'all'] : ['workspace', 'personal', 'all'];

  useEffect(() => {
    const updateOnlineStatus = () => setIsOfflineMode(!navigator.onLine);
    updateOnlineStatus();
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
    };
  }, []);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const loadSessions = useCallback(
    async (targetScope: AgentSessionScope, opts?: { silent?: boolean }) => {
      if (!user?.$id) return;
      const cacheKey = `f_agent_sessions_${user.$id}_${targetScope}_${workspaceId}`;
      if (!opts?.silent) {
        setLoadingSessions(true);
        LocalEngine.cacheGet<CopilotSession[]>(cacheKey)
          .then((cached) => {
            if (!Array.isArray(cached) || !cached.length) return;
            const signature = sessionSignature(cached);
            if (signature !== sessionSigRef.current) {
              sessionSigRef.current = signature;
              setSessions(cached);
            }
          })
          .catch(() => {});
      }
      try {
        const rows = (await listAgentSessionsSecure({
          scope: targetScope,
          workspaceId: personalContext ? null : workspaceId,
        })) as CopilotSession[];
        const signature = sessionSignature(rows);
        if (signature !== sessionSigRef.current) {
          sessionSigRef.current = signature;
          setSessions(rows);
        }
        LocalEngine.cacheSet(cacheKey, rows).catch(() => {});
      } catch (err: any) {
        if (!opts?.silent && !sessionSigRef.current) {
          setError(err?.message || 'Could not load agent sessions.');
        }
      } finally {
        if (!opts?.silent) setLoadingSessions(false);
      }
    },
    [user?.$id, workspaceId, personalContext]
  );

  const loadMessages = useCallback(async (sessionId: string, opts?: { silent?: boolean }) => {
    const cacheKey = `f_agent_msgs_${sessionId}`;
    if (!opts?.silent) {
      LocalEngine.cacheGet<CopilotMessage[]>(cacheKey)
        .then((cached) => {
          if (!Array.isArray(cached) || !cached.length) return;
          const signature = messageSignature(cached);
          if (signature !== messageSigRef.current) {
            messageSigRef.current = signature;
            setMessages(cached);
          }
        })
        .catch(() => {});
    }
    try {
      const rows = (await listAgentSessionMessagesSecure(sessionId)) as any[];
      const mapped = rows.map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        source: row.source,
        author: row.author,
        at: row.at || row.createdAt || null,
      }));
      const signature = messageSignature(mapped);
      if (signature !== messageSigRef.current) {
        messageSigRef.current = signature;
        setMessages(mapped);
      }
      LocalEngine.cacheSet(cacheKey, mapped).catch(() => {});
    } catch {
      /* keep cached thread */
    }
  }, []);

  const hydrateLocalSession = useCallback(async (sessionId: string, title?: string | null) => {
    const local = await AgenticSessionLocalStore.getSession(sessionId);
    setActiveSessionId(sessionId);
    setActiveSessionTitle(title || local?.context || 'Agent session');
    setView('chat');
    setError(null);
    messageSigRef.current = '';
    if (local?.chatHistory?.length) {
      setMessages(mapLocalMessages(local.chatHistory, local.updatedAt));
      return;
    }
    const cached = await LocalEngine.cacheGet<CopilotMessage[]>(`f_agent_msgs_${sessionId}`);
    setMessages(Array.isArray(cached) ? cached : []);
  }, []);

  /**
   * Landing resolution — open the actual conversation, never a picker.
   * 1. last activated session cached for this workspace
   * 2. any cached chat session in the workspace
   * 3. deterministic workspace default (one per workspace, single server call on cold cache)
   * 4. offline deterministic default
   */
  const resolveWorkspaceSession = useCallback(async (): Promise<string | null> => {
    const userId = user?.$id;
    if (!userId) return null;
    const workspaceRef = personalContext ? 'personal' : workspaceId;

    const adopt = async (sessionId: string, title?: string | null) => {
      await AgenticSessionLocalStore.setActiveSessionId(userId, sessionId, workspaceRef);
      await hydrateLocalSession(sessionId, title);
      void loadMessages(sessionId, { silent: true });
      return sessionId;
    };

    const lastActiveId = await AgenticSessionLocalStore.getActiveSessionId(userId, workspaceRef);
    if (lastActiveId) {
      const local = await AgenticSessionLocalStore.getSession(lastActiveId);
      if (local) return adopt(lastActiveId, local.context);
      const summaries = await AgenticSessionLocalStore.getSessionsList(userId);
      const summary = summaries.find((row) => row.id === lastActiveId);
      if (summary) return adopt(lastActiveId, summary.context);
    }

    const summaries = await AgenticSessionLocalStore.getSessionsList(userId);
    const cachedChat = summaries.find(
      (row) => isCopilotChatSession(row) && copilotScopeMatches(row, workspaceId)
    );
    if (cachedChat) return adopt(cachedChat.id, cachedChat.context);

    try {
      const row: any = await ensureWorkspaceDefaultAgentSessionSecure({
        workspaceId: personalContext ? null : workspaceId,
      });
      const context =
        row.title || row.context || (personalContext ? 'Personal session' : 'Workspace home');
      await AgenticSessionLocalStore.upsertSession({
        id: row.id,
        userId,
        context,
        chatHistory: parseLocalHistory(row.chatHistory),
        projectId: personalContext ? null : workspaceId,
        isWorkspace: !personalContext,
        isWorkspaceDefault: true,
      });
      return adopt(row.id, context);
    } catch {
      /* offline — fall through to the local default */
    }

    const fallback = await AgenticSessionLocalStore.ensureLocalWorkspaceDefaultSession(
      userId,
      workspaceRef
    );
    return adopt(fallback.id, fallback.context);
  }, [user?.$id, personalContext, workspaceId, hydrateLocalSession, loadMessages]);

  useEffect(() => {
    if (!open || !user?.$id) return;
    const nextScope = defaultScope(workspaceId);
    setScope(nextScope);
    setView('chat');
    setActiveSessionId(null);
    setActiveSessionTitle('');
    setMessages([]);
    setError(null);
    sessionSigRef.current = '';
    messageSigRef.current = '';
    void loadSessions(nextScope);
    void resolveWorkspaceSession();
  }, [open, user?.$id, workspaceId, loadSessions, resolveWorkspaceSession]);

  useEffect(() => {
    const grew = messages.length > prevCountRef.current;
    prevCountRef.current = messages.length;
    if ((grew || sending) && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, sending]);

  useEffect(() => {
    if (!open || view !== 'chat' || !activeSessionId) return;
    let cancelled = false;
    const pull = async () => {
      if (sendingRef.current) return;
      try {
        const rows = (await listAgentSessionMessagesSecure(activeSessionId)) as any[];
        if (cancelled) return;
        const mapped = rows.map((row) => ({
          id: row.id,
          role: row.role,
          content: row.content,
          source: row.source,
          author: row.author,
          at: row.at || row.createdAt || null,
        }));
        const signature = messageSignature(mapped);
        if (signature !== messageSigRef.current) {
          messageSigRef.current = signature;
          setMessages(mapped);
          LocalEngine.cacheSet(`f_agent_msgs_${activeSessionId}`, mapped).catch(() => {});
        }
      } catch {
        /* polling is best-effort */
      }
    };
    const timer = window.setInterval(pull, 9000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, view, activeSessionId]);

  const switchScope = (next: AgentSessionScope) => {
    setScope(next);
    sessionSigRef.current = '';
    void loadSessions(next);
  };

  const openSession = (sessionId: string) => {
    const summary = sessions.find((row) => row.id === sessionId);
    setActiveSessionId(sessionId);
    setActiveSessionTitle(summary?.title || 'Agent session');
    setView('chat');
    setError(null);
    sessionSigRef.current = '';
    messageSigRef.current = '';
    setMessages([]);
    const userId = user?.$id;
    if (!userId) {
      void loadMessages(sessionId);
      return;
    }
    void AgenticSessionLocalStore.setActiveSessionId(userId, sessionId, localWorkspace);
    void AgenticSessionLocalStore.getSession(sessionId).then((local) => {
      if (local?.chatHistory?.length) {
        setMessages(mapLocalMessages(local.chatHistory, local.updatedAt));
      }
      void loadMessages(sessionId, { silent: true });
    });
  };

  const openHistory = () => {
    setView('sessions');
    void loadSessions(effectiveScope, { silent: sessions.length > 0 });
  };

  // Always land back on the conversation layer — never dismiss the whole
  // drawer just because history was open.
  const backToChat = () => {
    setView('chat');
    if (!activeSessionId) void resolveWorkspaceSession();
  };

  const workspaceTargetId = effectiveScope === 'personal' || personalContext ? null : workspaceId;

  const startNewSession = async () => {
    if (sending) return;
    setError(null);
    // Reuse an existing empty chat in this scope instead of spinning a new one.
    const matchesTarget = (row: CopilotSession) =>
      workspaceTargetId
        ? row.workspaceId === workspaceTargetId || row.projectId === workspaceTargetId
        : !row.workspaceId && !row.projectId;
    const reusable = sessions.find(
      (row) => row.messageCount === 0 && row.id !== activeSessionId && matchesTarget(row)
    );
    if (reusable) {
      openSession(reusable.id);
      return;
    }
    try {
      const row = (await createAgentSessionSecure({
        title: 'New session',
        workspaceId: workspaceTargetId,
        workspaceTitle,
        targetType: null,
        targetId: null,
      })) as CopilotSession;
      sessionSigRef.current = '';
      setSessions((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
      if (user?.$id) {
        void AgenticSessionLocalStore.upsertSession({
          id: row.id,
          userId: user.$id,
          context: row.title || 'New session',
          chatHistory: [],
          projectId: workspaceTargetId,
          isWorkspace: Boolean(workspaceTargetId),
        });
      }
      openSession(row.id);
    } catch (err: any) {
      setError(err?.message || 'Could not create a session.');
    }
  };

  const renameSession = async (sessionId: string, title: string) => {
    const nextTitle = title.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!nextTitle) return;
    setRenamingId(null);
    setSessions((prev) => prev.map((row) => (row.id === sessionId ? { ...row, title: nextTitle } : row)));
    try {
      await updateAgentSessionSecure(sessionId, { title: nextTitle });
      sessionSigRef.current = '';
    } catch (err: any) {
      setError(err?.message || 'Could not rename the session.');
    }
  };

  const togglePin = async (session: CopilotSession) => {
    const nextPinned = !session.isPinned;
    setSessions((prev) => {
      const next = prev.map((row) => (row.id === session.id ? { ...row, isPinned: nextPinned } : row));
      return next.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
    });
    try {
      await updateAgentSessionSecure(session.id, { isPinned: nextPinned });
      sessionSigRef.current = '';
    } catch (err: any) {
      setError(err?.message || 'Could not update the session.');
      void loadSessions(effectiveScope, { silent: true });
    }
  };

  const removeSession = async (session: CopilotSession) => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete "${session.title}"? Its messages go with it.`)) {
      return;
    }
    if (activeSessionId === session.id) {
      setActiveSessionId(null);
      setActiveSessionTitle('');
      setMessages([]);
      void resolveWorkspaceSession();
    }
    setSessions((prev) => prev.filter((row) => row.id !== session.id));
    if (user?.$id) {
      void AgenticSessionLocalStore.removeSession(session.id, user.$id, localWorkspace);
    }
    try {
      await deleteAgentSessionSecure(session.id);
      sessionSigRef.current = '';
    } catch (err: any) {
      setError(err?.message || 'Could not delete the session.');
      void loadSessions(effectiveScope, { silent: true });
    }
  };

  const handleSend = async (overridePrompt?: string) => {
    const text = (overridePrompt || input).trim();
    if (!text || sending) return;

    setSending(true);
    setError(null);
    setInput('');
    const optimisticId = ulid();
    const optimistic: CopilotMessage = {
      id: optimisticId,
      role: 'user',
      content: text,
      source: 'kylrix-web',
      at: new Date().toISOString(),
    };
    const optimisticThread = [...messagesRef.current, optimistic];
    messagesRef.current = optimisticThread;
    setMessages(optimisticThread);
    let sessionId = activeSessionId;
    let createdNew = false;

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const executionResult: DualPathExecutionResult = await executeDualPathAgent({
          prompt: text,
          workspaceId,
          workspaceTitle,
          userId: user?.$id,
          onlineExecutor: async () => ({ success: false, error: 'offline' }),
        });
        const offlineReply: CopilotMessage = {
          id: ulid(),
          role: 'assistant',
          content: executionResult.response,
          mode: executionResult.mode,
          source: 'offline',
          at: new Date().toISOString(),
          toolCall: executionResult.toolCall,
        };
        const nextThread = [...messagesRef.current, offlineReply];
        messagesRef.current = nextThread;
        setMessages(nextThread);
        if (sessionId) {
          LocalEngine.cacheSet(`f_agent_msgs_${sessionId}`, nextThread).catch(() => {});
        }
        if (executionResult.toolCall?.toolKey) {
          try {
            const { executeAgenticToolCallWithToast } = await import('@/lib/agentic/client-executor');
            await executeAgenticToolCallWithToast(
              {
                toolKey: executionResult.toolCall.toolKey,
                specifier: executionResult.toolCall.specifier,
                args: executionResult.toolCall.args || {},
              },
              {
                user: user ? { $id: user.$id } : null,
                router,
                notes,
                tasks,
                openDrawer: (type: string, payload?: Record<string, unknown>) => {
                  openUnified(type as any, payload);
                },
              }
            );
          } catch (toolErr) {
            console.warn('[WorkspaceCopilot] Client tool executor warning:', toolErr);
          }
        }
        return;
      }

      if (!sessionId) {
        const row = (await createAgentSessionSecure({
          title: 'New session',
          workspaceId: workspaceTargetId,
          workspaceTitle,
          targetType: null,
          targetId: null,
        })) as CopilotSession;
        sessionId = row.id;
        createdNew = true;
        sessionSigRef.current = '';
        setSessions((prev) => [row, ...prev.filter((item) => item.id !== row.id)]);
        setActiveSessionId(row.id);
        setActiveSessionTitle(row.title || 'Agent session');
        setView('chat');
        if (user?.$id) {
          void AgenticSessionLocalStore.upsertSession({
            id: row.id,
            userId: user.$id,
            context: row.title || 'New session',
            chatHistory: [],
            projectId: workspaceTargetId,
            isWorkspace: Boolean(workspaceTargetId),
          });
        }
      }

      if (user?.$id) {
        void AgenticSessionLocalStore.setActiveSessionId(user.$id, sessionId, localWorkspace);
      }

      const { executeSidekickChat } = await import('@/lib/actions/sidekick');
      const res = await executeSidekickChat({
        target: {
          type: 'workspace',
          id: workspaceId || 'personal',
          title: workspaceTitle,
        },
        message: text,
        sessionId,
      });
      if (!res.success) {
        throw new Error(res.error || 'The agent could not answer.');
      }

      if (createdNew) {
        void renameSession(sessionId, text.slice(0, 60));
        setActiveSessionTitle(text.slice(0, 60));
      }
      await loadMessages(sessionId);
      void loadSessions(effectiveScope, { silent: true });
    } catch (err: any) {
      console.error('[WorkspaceCopilot] Execution failure:', err);
      setError(err?.message || 'Something went wrong. Your message was not sent.');
      if (createdNew && sessionId) {
        setSessions((prev) => prev.filter((row) => row.id !== sessionId));
        if (user?.$id) {
          void AgenticSessionLocalStore.removeSession(sessionId, user.$id, localWorkspace);
        }
        setActiveSessionId(null);
        setActiveSessionTitle('');
        setMessages(messagesRef.current.filter((message) => message.id !== optimisticId));
        void deleteAgentSessionSecure(sessionId).catch(() => {});
        void resolveWorkspaceSession();
      }
    } finally {
      setSending(false);
    }
  };

  const renderSessionRow = (session: CopilotSession) => {
    const pinned = session.isPinned;
    const isRenaming = renamingId === session.id;
    const meta = session.harness ? sourceMeta(session.harness) : null;
    return (
      <div
        key={session.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          if (!isRenaming) openSession(session.id);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !isRenaming) openSession(session.id);
        }}
        className="group w-full text-left rounded-2xl border border-white/[0.07] bg-[#121110] hover:bg-[#181511] hover:border-white/20 transition-colors cursor-pointer px-3.5 py-3 flex items-start gap-3"
      >
        <div className="w-8 h-8 rounded-xl bg-[#6366F1]/12 border border-[#6366F1]/25 flex items-center justify-center shrink-0 mt-0.5">
          <MessageSquare size={14} className="text-[#818CF8]" />
        </div>
        <div className="min-w-0 flex-1">
          {isRenaming ? (
            <div className="flex items-center gap-1.5" onClick={(event) => event.stopPropagation()}>
              <input
                autoFocus
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') renameSession(session.id, renameValue);
                  if (event.key === 'Escape') setRenamingId(null);
                }}
                className="flex-1 min-w-0 bg-[#0A0908] border border-[#6366F1]/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                aria-label="Save name"
                onClick={() => renameSession(session.id, renameValue)}
                className="w-6 h-6 rounded-md bg-[#6366F1]/20 text-[#C7D2FE] flex items-center justify-center"
              >
                <Check size={12} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              {pinned && <Pin size={11} className="text-[#F472B6] shrink-0" />}
              <span className="text-[13px] font-bold text-white truncate">{session.title}</span>
              {meta && (
                <span
                  className="ml-auto shrink-0 text-[9px] font-mono font-bold uppercase tracking-wide px-1.5 py-0.5 rounded"
                  style={{ color: meta.color, backgroundColor: `${meta.color}1A` }}
                >
                  {meta.label}
                </span>
              )}
            </div>
          )}
          <p className="text-[11px] text-white/45 truncate mt-0.5">
            {session.preview || 'No messages yet — start the conversation.'}
          </p>
          <div className="flex items-center gap-2 mt-1 text-[10px] font-mono text-white/30">
            <span>{session.updatedAt ? formatRelativeTime(session.updatedAt) : 'new'}</span>
            <span>•</span>
            <span>
              {session.messageCount} {session.messageCount === 1 ? 'message' : 'messages'}
            </span>
            {session.isWorkspace && (
              <>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <FolderKanban size={9} />
                  workspace
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            aria-label={pinned ? 'Unpin session' : 'Pin session'}
            onClick={(event) => {
              event.stopPropagation();
              void togglePin(session);
            }}
            className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/40 hover:text-[#F472B6] flex items-center justify-center"
          >
            {pinned ? <PinOff size={13} /> : <Pin size={13} />}
          </button>
          <button
            type="button"
            aria-label="Rename session"
            onClick={(event) => {
              event.stopPropagation();
              setRenamingId(session.id);
              setRenameValue(session.title);
            }}
            className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/40 hover:text-white flex items-center justify-center"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            aria-label="Delete session"
            onClick={(event) => {
              event.stopPropagation();
              void removeSession(session);
            }}
            className="w-7 h-7 rounded-lg hover:bg-red-500/15 text-white/40 hover:text-red-300 flex items-center justify-center"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    );
  };

  const header = (
    <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between shrink-0 bg-[#0A0908]">
      <div className="flex items-center gap-3 min-w-0">
        {view === 'chat' ? (
          <div className="w-9 h-9 rounded-xl bg-[#6366F1]/15 border border-[#6366F1]/30 flex items-center justify-center shrink-0">
            <Bot size={18} className="text-[#6366F1]" />
          </div>
        ) : (
          <button
            type="button"
            onClick={backToChat}
            aria-label="Back to the conversation"
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white flex items-center justify-center shrink-0"
          >
            <ChevronLeft size={16} />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-clash font-extrabold text-sm text-white tracking-tight truncate">
              {view === 'chat' ? activeSessionTitle || activeSession?.title || 'Agent session' : 'Session history'}
            </span>
            {view === 'sessions' && <span className="text-[10px] font-mono text-white/40">•</span>}
            {view === 'sessions' && (
              <span className="text-xs font-semibold text-white/70 truncate max-w-[140px]">{workspaceTitle}</span>
            )}
          </div>
          <p className="text-[10px] text-white/40 font-mono mt-0.5 truncate">
            {view === 'chat'
              ? 'Shared memory — Claude Code, Codex and MCP agents can read and reply'
              : 'Every conversation in this context, most recent first'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {isOfflineMode && (
          <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold">
            <WifiOff size={12} />
            <span className="hidden sm:inline">Offline</span>
          </div>
        )}
        {view === 'chat' && activeSessionId ? (
          <CollaboratorsButton resourceType="agent_session" resourceId={activeSessionId} title="This chat" />
        ) : null}
        {view === 'chat' && (
          <>
            <button
              type="button"
              onClick={openHistory}
              aria-label="Session history"
              title="Session history"
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <History size={15} />
            </button>
            <button
              type="button"
              onClick={() => void startNewSession()}
              disabled={sending}
              aria-label="New session"
              title="New session"
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus size={15} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={view === 'sessions' ? backToChat : onClose}
          aria-label={view === 'sessions' ? 'Close session history' : 'Close agent sessions'}
          className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );

  const sessionsView = (
    <>
      <div className="px-4 pt-3 pb-2 flex items-center gap-1.5 shrink-0">
        {tabs.map((tab) => {
          const isActive = effectiveScope === tab;
          const label = tab === 'workspace' ? 'Workspace' : tab === 'personal' ? 'Personal' : 'All';
          const Icon = tab === 'workspace' ? FolderKanban : tab === 'personal' ? User : Sparkles;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => switchScope(tab)}
              aria-pressed={isActive}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-colors ${
                isActive
                  ? 'bg-[#6366F1]/20 border-[#6366F1]/50 text-white'
                  : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white hover:border-white/25'
              }`}
            >
              <Icon size={12} />
              {label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => void startNewSession()}
          className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white text-[11px] font-extrabold transition-colors shrink-0"
        >
          <Plus size={13} strokeWidth={2.5} />
          New
        </button>
      </div>

      <div className="px-4 pb-2 shrink-0">
        <p className="text-[10px] leading-relaxed text-white/35 font-mono">
          {effectiveScope === 'workspace'
            ? 'Sessions here travel with this workspace. Switch workspaces and they stay put.'
            : effectiveScope === 'personal'
              ? 'Personal sessions follow you everywhere. Workspace sessions live under their workspace.'
              : 'Everything you own in one list, so a session never looks lost after a workspace switch.'}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 flex flex-col gap-2 min-h-0">
        {loadingSessions && sessions.length === 0 ? (
          <div className="p-6 text-center text-white/40 text-xs font-semibold">Loading sessions…</div>
        ) : sessions.length === 0 ? (
          <div className="mt-6 p-6 rounded-3xl border border-white/[0.07] bg-[#121110] text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#6366F1]/12 border border-[#6366F1]/25 flex items-center justify-center">
              <MessageSquare size={18} className="text-[#818CF8]" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">No sessions here yet</p>
              <p className="text-[11px] text-white/45 leading-relaxed max-w-[280px] mx-auto">
                {effectiveScope === 'workspace'
                  ? 'Start a session for this workspace. Anything you write is available to your external agents too.'
                  : effectiveScope === 'personal'
                    ? 'Start a personal session. It stays with you in every workspace.'
                    : 'Nothing yet. Create a session and it will show up here.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startNewSession()}
              className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-extrabold"
            >
              <Plus size={14} strokeWidth={2.5} />
              New session
            </button>
          </div>
        ) : (
          sessions.map(renderSessionRow)
        )}
      </div>

      <div className="p-4 border-t border-white/[0.08] bg-[#0A0908] shrink-0">
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Start a new session — write the first prompt…"
            className="flex-1 bg-[#161412] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#6366F1] min-w-0 font-satoshi"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            aria-label="Start session"
            className="px-4 py-3 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] disabled:opacity-40 text-white font-bold flex items-center justify-center shrink-0 cursor-pointer transition-all"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </>
  );

  const chatView = (
    <>
      {messages.length === 0 ? (
        <div className="flex-1 overflow-y-auto px-5 py-6 flex flex-col items-center justify-center gap-4 min-h-0">
          <div className="w-12 h-12 rounded-2xl bg-[#6366F1]/12 border border-[#6366F1]/25 flex items-center justify-center">
            <Sparkles size={20} className="text-[#818CF8]" />
          </div>
          <div className="text-center space-y-1.5 max-w-[300px]">
            <p className="text-sm font-bold text-white">This session is empty</p>
            <p className="text-[11px] text-white/45 leading-relaxed">
              Write what you want here — from your phone, desktop, or through Claude Code and Codex. They read this
              thread and can reply right inside it.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {QUICK_ACTION_PILLS.map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={() => void handleSend(pill.prompt)}
                disabled={sending}
                className="px-2.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-[#6366F1]/15 border border-white/[0.08] hover:border-[#6366F1]/30 text-[11px] font-medium text-white/80 hover:text-white transition-all whitespace-nowrap disabled:opacity-50"
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4 min-h-0">
          {messages.map((message) => {
            const isUser = message.role === 'user';
            const isSystem = message.role === 'system' || message.role === 'tool';
            const meta = sourceMeta(message.source);
            if (isSystem) {
              return (
                <div key={message.id} className="self-center max-w-[88%] text-center">
                  <p className="text-[10px] font-mono text-white/30 leading-relaxed whitespace-pre-wrap">
                    {message.content}
                  </p>
                </div>
              );
            }
            return (
              <div
                key={message.id}
                className={`flex flex-col gap-1 max-w-[88%] ${isUser ? 'self-end items-end' : 'self-start items-start'}`}
              >
                {!isUser && meta && (
                  <span
                    className="text-[9px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded"
                    style={{ color: meta.color, backgroundColor: `${meta.color}1A` }}
                  >
                    {meta.label}
                    {message.author ? ` · ${message.author}` : ''}
                  </span>
                )}
                <div
                  className={`rounded-2xl px-4 py-3 text-[13px] leading-relaxed ${
                    isUser
                      ? 'bg-[#6366F1] text-white shadow-sm font-medium'
                      : 'bg-[#161412] border border-white/[0.08] text-white/90 shadow-sm'
                  }`}
                >
                  <AgenticMarkdown content={message.content} />
                  {message.toolCall && (
                    <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center gap-2 text-[11px] font-mono text-[#818CF8]">
                      <Check size={13} className="text-emerald-400 shrink-0" />
                      <span className="font-bold">Tool:</span>
                      <span className="truncate">{message.toolCall.toolKey}</span>
                    </div>
                  )}
                </div>
                <div className={`flex items-center gap-1.5 text-[10px] text-white/30 px-1 font-mono ${isUser ? 'justify-end' : ''}`}>
                  {message.at && <span>{formatRelativeTime(message.at)}</span>}
                  {message.mode === 'offline' && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1 text-amber-400/80">
                        <Cpu size={9} />
                        offline engine
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {sending && (
            <div className="self-start flex items-center gap-2 rounded-2xl bg-[#161412] border border-white/[0.08] px-4 py-3 text-xs text-white/60 animate-pulse">
              <Sparkles size={14} className="text-[#6366F1] animate-spin" />
              <span>{PRODUCT_NAME} is thinking…</span>
            </div>
          )}
        </div>
      )}

      <div className="px-4 py-1.5 bg-[#121110] border-t border-white/[0.05] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        <span className="text-[10px] uppercase font-mono tracking-wider text-white/40 mr-1">Commands:</span>
        {WORKSPACE_SLASH_COMMANDS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => setInput(chip.command)}
            className="px-2 py-0.5 rounded-md bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-[10px] font-mono text-white/60 hover:text-white transition-colors whitespace-nowrap"
            title={chip.description}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="p-4 border-t border-white/[0.08] bg-[#0A0908] shrink-0">
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Message this session…"
            className="flex-1 bg-[#161412] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#6366F1] min-w-0 font-satoshi"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="px-4 py-3 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] disabled:opacity-40 text-white font-bold flex items-center justify-center shrink-0 cursor-pointer transition-all"
          >
            <Send size={16} />
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-white/25 font-mono text-center">
          Session memory syncs across your devices and agents. External tool transcripts are not uploaded.
        </p>
      </div>
    </>
  );

  const content = (
    <div className="h-full flex flex-col bg-[#0A0908] overflow-hidden text-white font-satoshi">
      {header}
      {error && (
        <div className="mx-4 mt-2 px-3 py-2 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-[11px] font-semibold">
          {error}
        </div>
      )}
      {view === 'sessions' ? sessionsView : chatView}
    </div>
  );

  if (!open) return null;
  if (embedded) return content;

  if (!isMobile) {
    const { NativeSidebarMount } = require('@/components/layout/NativeSidebarMount');
    return (
      <NativeSidebarMount
        active={open}
        sidebarKey={`workspace-copilot-${workspaceId}`}
        width={520}
        title="Agent Sessions"
      >
        {content}
      </NativeSidebarMount>
    );
  }

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          height: '88dvh',
          maxHeight: '92dvh',
          bgcolor: '#0A0908',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          borderTopLeftRadius: '24px',
          borderTopRightRadius: '24px',
          zIndex: 1401,
        } as any,
      }}
      ModalProps={{ keepMounted: false, disablePortal: true, sx: { zIndex: 1400 } as any }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 1.5 }}>
        <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: '#3D3A36' }} />
      </Box>
      <div className="h-[calc(100%-24px)] overflow-hidden">{content}</div>
    </Drawer>
  );
}
