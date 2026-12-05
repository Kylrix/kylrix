'use client';

import React, { useEffect, useState, useTransition, useMemo, useCallback, useRef } from 'react';
import {
  Send,
  Lock,
  MessageCircleMore,
  Check,
  Loader2,
  Plus,
  Search,
  X,
  Sparkles,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pin,
  Share2,
  Users,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import { IdentityAvatar } from '@/components/IdentityBadge';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { useAuth } from '@/lib/auth';
import { useContextMenu } from '@/components/ui/ContextMenuContext';
import { useResourcePins } from '@/context/ResourcePinContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useProUpgrade } from '@/context/ProUpgradeContext';
import { hasPaidKylrixPlan } from '@/lib/utils';
import { ChatService } from '@/lib/services/chat';
import { UsersService } from '@/lib/services/users';
import { realtime } from '@/lib/data';
import { KYLRIX_CONFIG } from '@/lib/data';
import { LocalEngine } from '@/lib/services/LocalEngine';
import {
  peekChatsListMemory,
  peekThreadsListMemory,
  peekMessagesMemory,
  patchConversationListPreview,
  readChatsListLocal,
  readMessagesLocal,
  readThreadsListLocal,
  writeChatsListLocal,
  writeThreadsListLocal,
  clearChatsListMemory,
  clearThreadsListMemory,
} from '@/lib/chat/local-chat-cache';
import { buildPublicResourceUrl } from '@/lib/share/public-url';
import type { PublicResourceType } from '@/lib/share/resource-types';
import toast from 'react-hot-toast';
import { useOverlay } from '@/components/ui/OverlayContext';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { openCommObjectDetail } from '@/components/objects/CommObjectDetail';
import { useWorkspace } from '@/context/WorkspaceContext';
import { ChatCreateDrawer } from '@/components/objects/ChatCreateDrawer';
import {
  formatConversationListTime,
  resolveConversationListLabel,
  resolveDirectChatPeerId,
} from '@/lib/chat/conversation-list-label';
import {
  ENCRYPTED_LIST_PREVIEW_LABEL,
  resolveConversationPreviewText,
} from '@/lib/chat/conversation-preview-label';
import { isLikelyChatCiphertext } from '@/lib/chat/local-chat-cache';
import { getCachedIdentityById, resolveIdentityById, seedIdentityCache } from '@/lib/identity-cache';

export type ShareObject = {
  id: string;
  title: string;
  kind: string;
  resourceType: PublicResourceType;
  isPublic?: boolean;
  isGuest?: boolean;
};

export interface HangoutsDrawerProps {
  mode?: 'browse' | 'share';
  workspaceId?: string;
  workspaceTitle?: string;
  initialConversationId?: string;
  object?: ShareObject;
  onClose?: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

export function HangoutsDrawer({
  mode = 'browse',
  workspaceId: propWorkspaceId,
  workspaceTitle: propWorkspaceTitle,
  initialConversationId,
  object,
  onClose,
  isExpanded,
  onToggleExpand,
}: HangoutsDrawerProps) {
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const { openOverlay, closeOverlay } = useOverlay();
  const { openSidebar, closeSidebar } = useDynamicSidebar();
  const contextMenu = useContextMenu();
  const openMenu = contextMenu?.openMenu;
  const { open: openUnified } = useUnifiedDrawer();
  const { openProUpgrade } = useProUpgrade();
  const { isPinned: isResourcePinned, togglePin } = useResourcePins();
  const isPro = hasPaidKylrixPlan(user);
  const [, startTransition] = useTransition();
  const openedInitialRef = useRef(false);

  const LONG_PRESS_MS = 480;
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);

  const clearLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const [secureChats, setSecureChats] = useState<any[]>(() => peekChatsListMemory(user?.$id));
  const [threads, setThreads] = useState<any[]>(() => peekThreadsListMemory(user?.$id));
  const [initialLoading, setInitialLoading] = useState<boolean>(() => !peekChatsListMemory(user?.$id).length && !peekThreadsListMemory(user?.$id).length);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'direct' | 'group' | 'thread'>('all');
  const [showCreateChat, setShowCreateChat] = useState(false);
  const [identityHydrationTick, setIdentityHydrationTick] = useState(0);
  const [isUnlocked, setIsUnlocked] = useState(() => ecosystemSecurity.status.isUnlocked);

  useEffect(() => {
    const handleLogout = () => {
      setSecureChats([]);
      setThreads([]);
      setInitialLoading(false);
      clearChatsListMemory();
      clearThreadsListMemory();
    };
    window.addEventListener('kylrix:auth:logout', handleLogout);
    return () => window.removeEventListener('kylrix:auth:logout', handleLogout);
  }, []);

  useEffect(() => {
    return ecosystemSecurity.onStatusChange((status) => {
      setIsUnlocked(status.isUnlocked);
    });
  }, []);

  const isVaultUnlocked = isUnlocked;

  const hydrateDecryptedSecureChats = useCallback(
    async (rows: any[]) => {
      if (!user?.$id || !ecosystemSecurity.status.isUnlocked || !rows.length) return rows;
      const patches = new Map<string, { name?: string; lastMessageText?: string }>();
      await Promise.allSettled(
        rows
          .filter((conv) => conv?.isEncrypted || conv?.is_encrypted)
          .map(async (conv) => {
            const id = conv.$id || conv.id;
            if (!id) return;
            try {
              const decrypted = await (ChatService as any)._decryptConversation({ ...conv }, user.$id);
              if (!decrypted) {
                patches.set(id, { lastMessageText: conv.lastMessageText || '[Encrypted Message]' });
                return;
              }
              const patch: { name?: string; lastMessageText?: string } = {};
              if (
                decrypted.name &&
                decrypted.name !== conv.name &&
                !isLikelyChatCiphertext(decrypted.name)
              ) {
                patch.name = decrypted.name;
              }
              if (
                decrypted.lastMessageText &&
                decrypted.lastMessageText !== conv.lastMessageText &&
                !isLikelyChatCiphertext(decrypted.lastMessageText)
              ) {
                patch.lastMessageText = decrypted.lastMessageText;
              }
              patches.set(id, {
                ...patch,
                lastMessageText: patch.lastMessageText || conv.lastMessageText || '[Encrypted Message]',
              });
            } catch {
              patches.set(id, { lastMessageText: conv.lastMessageText || '[Encrypted Message]' });
            }
          }),
      );
      if (!patches.size) return rows;
      return rows.map((conv) => {
        const id = conv.$id || conv.id;
        const patch = id ? patches.get(id) : undefined;
        return patch ? { ...conv, ...patch } : conv;
      });
    },
    [user?.$id],
  );

  const openConversation = useCallback(
    (conversationId: string, kind: 'chat' | 'thread' = 'chat', title?: string) => {
      onClose?.();
      openCommObjectDetail({
        conversationId,
        kind,
        title,
        fullscreen: true,
        openSidebar,
        openOverlay,
        closeSidebar,
        closeOverlay,
      });
    },
    [onClose, openSidebar, openOverlay, closeSidebar, closeOverlay],
  );

  const currentWorkspaceId = propWorkspaceId || (!activeWorkspace?.isPersonal ? activeWorkspace?.id : undefined);
  const currentWorkspaceTitle = propWorkspaceTitle || (!activeWorkspace?.isPersonal ? (activeWorkspace?.title || (activeWorkspace as any)?.name) : undefined);

  // Eagerly hydrate chats and threads
  const refreshChats = useCallback(async () => {
    const currentUserId = user?.$id;
    if (!currentUserId) {
      setSecureChats([]);
      setThreads([]);
      setInitialLoading(false);
      return;
    }

    try {
      const [cachedChats, cachedThreads] = await Promise.all([
        readChatsListLocal(currentUserId),
        readThreadsListLocal(currentUserId),
      ]);

      const enrichFromMessageCache = async (rows: any[]) => {
        const next = [...rows];
        await Promise.all(
          next.map(async (row, i) => {
            const id = String(row?.$id || row?.id || '');
            if (!id) return;
            const msgs = peekMessagesMemory(id);
            const localMsgs = msgs.length ? msgs : await readMessagesLocal(id);
            if (!localMsgs.length) return;
            const latest = localMsgs[localMsgs.length - 1];
            const at = String(latest?.$createdAt || latest?.createdAt || '');
            const text = String(latest?.content || '');
            const rowAt = String(row.lastMessageAt || '');
            if (at && (!rowAt || new Date(at).getTime() >= new Date(rowAt).getTime())) {
              next[i] = {
                ...row,
                lastMessageAt: at || row.lastMessageAt,
                lastMessageText: row.isEncrypted
                  ? isLikelyChatCiphertext(text)
                    ? text
                    : row.lastMessageText
                  : text || row.lastMessageText,
                lastMessageId: latest?.$id || row.lastMessageId,
              };
            }
          }),
        );
        return next;
      };

      if (cachedChats?.length) {
        const enriched = await enrichFromMessageCache(cachedChats);
        const filteredCached = enriched.filter((c: any) => !LocalEngine.isDeleted(c.$id || c.id, currentUserId));
        const decryptedCached = await hydrateDecryptedSecureChats(filteredCached);
        startTransition(() => setSecureChats(decryptedCached));
      } else {
        startTransition(() => setSecureChats([]));
      }
      if (cachedThreads?.length) {
        const filteredThreads = cachedThreads.filter((t: any) => !LocalEngine.isDeleted(t.$id || t.id, currentUserId));
        startTransition(() => setThreads(filteredThreads));
      } else {
        startTransition(() => setThreads([]));
      }

      // Authoritative remote fetch in background
      try {
        const res = await ChatService.getConversations(currentUserId, { forceRefresh: true });
        // A failed fetch (authoritative: false) must not paint an empty inbox over cached rows.
        if (!Array.isArray(res) && res?.authoritative === false) return;
        const rows = (Array.isArray(res) ? res : res?.rows || []).filter((r: any) => !LocalEngine.isDeleted(r.$id || r.id, currentUserId));
        const enriched = await enrichFromMessageCache(rows);
        const decryptedRows = await hydrateDecryptedSecureChats(enriched);
        startTransition(() => setSecureChats(decryptedRows));
        void writeChatsListLocal(enriched, currentUserId);
      } catch (fetchErr) {
        console.warn('[HangoutsDrawer] Network conversations fetch error:', fetchErr);
      }
    } catch (err) {
      console.warn('[HangoutsDrawer] Local read error:', err);
    } finally {
      setInitialLoading(false);
    }
  }, [user?.$id, hydrateDecryptedSecureChats]);

  const prevUserIdRef = useRef<string | undefined>(user?.$id);
  useEffect(() => {
    if (prevUserIdRef.current !== user?.$id) {
      prevUserIdRef.current = user?.$id;
      setSecureChats(peekChatsListMemory(user?.$id));
      setThreads(peekThreadsListMemory(user?.$id));
      setInitialLoading(true);
      void refreshChats();
    }
  }, [user?.$id, refreshChats]);

  const openHangoutMenu = useCallback(
    (target: any, e?: React.MouseEvent | React.TouchEvent) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      if (!openMenu) return;

      const clientX = e && 'clientX' in e ? e.clientX : 0;
      const clientY = e && 'clientY' in e ? e.clientY : 0;
      const isPinned = isResourcePinned('conversation', target.id, user?.$id, false);

      const items = [
        {
          label: 'Open Hangout',
          icon: <MessageSquare size={16} className="text-[#A855F7]" />,
          onClick: () => {
            openConversation(
              target.id,
              target.kind === 'thread' ? 'thread' : 'chat',
              target.label,
            );
          },
        },
        {
          label: isPinned ? 'Unpin Hangout' : 'Pin Hangout',
          icon: <Pin size={16} className={isPinned ? 'rotate-45 text-[#A855F7]' : ''} />,
          onClick: async () => {
            try {
              await togglePin({
                resourceType: 'conversation',
                resourceId: target.id,
                ownerId: user?.$id || '',
                rowIsPinned: false,
                setOwnerRowPin: async () => {},
              });
              toast.success(isPinned ? 'Hangout unpinned' : 'Hangout pinned');
            } catch (err: any) {
              toast.error(err?.message || 'Failed to toggle pin');
            }
          },
        },
        {
          label: 'Copy Public Link',
          icon: <Share2 size={16} className="text-emerald-500" />,
          onClick: async () => {
            try {
              const url = `${window.location.origin}/app?chat=${target.id}`;
              await navigator.clipboard.writeText(url);
              toast.success('Hangout link copied');
            } catch {
              toast.error('Failed to copy link');
            }
          },
        },
        {
          label: 'Collaborators & Members',
          icon: <Users size={16} />,
          onClick: () => {
            openUnified('share-note', {
              resourceType: 'chat',
              noteId: target.id,
              noteTitle: target.label,
            });
          },
        },
        {
          label: 'Sidekick',
          icon: <Sparkles size={16} className="text-[#A855F7]" />,
          onClick: () => {
            window.dispatchEvent(
              new CustomEvent('kylrix:open-sidekick', {
                detail: {
                  type: target.kind === 'thread' ? 'hangout' : 'chat',
                  id: target.id,
                  title: target.label,
                  content: target.lastMessageText || '',
                },
              })
            );
          },
        },
        {
          label: 'Delete Hangout',
          icon: <Trash2 size={16} className="text-red-500" />,
          variant: 'destructive' as const,
          onClick: () => {
            openUnified('delete-confirm', {
              title: `Delete "${target.label}"?`,
              resourceName: 'this hangout',
              confirmLabel: 'Delete Hangout',
              onConfirm: async () => {
                try {
                  await LocalEngine.trashHangout(
                    {
                      id: target.id,
                      title: target.label,
                      kind: target.kind === 'secure' ? 'secure' : 'thread',
                      rawData: target.raw,
                    },
                    user?.$id,
                  );
                } catch {}

                if (target.kind === 'secure') {
                  startTransition(() => {
                    setSecureChats((prev) => {
                      const next = prev.filter((c: any) => (c.$id || c.id) !== target.id);
                      void writeChatsListLocal(next, user?.$id);
                      return next;
                    });
                  });
                } else {
                  startTransition(() => {
                    setThreads((prev) => {
                      const next = prev.filter((t: any) => (t.$id || t.id) !== target.id);
                      void writeThreadsListLocal(next, user?.$id);
                      return next;
                    });
                  });
                }
                toast.success('Hangout moved to trash');
                window.dispatchEvent(new CustomEvent('kylrix:trash-updated', { detail: { id: target.id } }));
                void refreshChats();
              },
            });
          },
        },
      ];

      openMenu({
        x: clientX,
        y: clientY,
        items,
        appType: 'connect',
        title: target.label,
      });
    },
    [
      isPro,
      isResourcePinned,
      openConversation,
      openMenu,
      openProUpgrade,
      openUnified,
      refreshChats,
      togglePin,
      user?.$id,
    ],
  );

  useEffect(() => {
    void refreshChats();
  }, [refreshChats]);

  useEffect(() => {
    const handleTrashUpdated = () => {
      void refreshChats();
    };
    window.addEventListener('kylrix:trash-updated', handleTrashUpdated);
    return () => window.removeEventListener('kylrix:trash-updated', handleTrashUpdated);
  }, [refreshChats]);

  useEffect(() => {
    if (!isVaultUnlocked) return;
    let cancelled = false;
    void (async () => {
      const current = peekChatsListMemory(user?.$id);
      if (!current.length) return;
      const decryptedRows = await hydrateDecryptedSecureChats(current);
      if (cancelled) return;
      startTransition(() => setSecureChats(decryptedRows));
      void writeChatsListLocal(decryptedRows, user?.$id);
    })();
    return () => {
      cancelled = true;
    };
  }, [isVaultUnlocked, hydrateDecryptedSecureChats, user?.$id]);

  // Realtime subscription
  useEffect(() => {
    if (!user?.$id) return;
    const dbId = KYLRIX_CONFIG.DATABASES.CHAT;
    const convsTable = KYLRIX_CONFIG.TABLES.CHAT.CONVERSATIONS;
    const msgsTable = KYLRIX_CONFIG.TABLES.CHAT.MESSAGES;
    const threadsTable = KYLRIX_CONFIG.TABLES.NOTE.THREADS;

    const channels = [
      `databases.${dbId}.tables.${convsTable}.rows`,
      `databases.${dbId}.tables.${msgsTable}.rows`,
      `databases.${dbId}.tables.${threadsTable}.rows`,
      `databases.${dbId}.collections.${convsTable}.documents`,
      `databases.${dbId}.collections.${msgsTable}.documents`,
      `databases.${dbId}.collections.${threadsTable}.documents`,
    ];

    let closed = false;
    let sub: any = null;

    const closeSub = async (handle: any) => {
      if (!handle) return;
      try {
        if (typeof handle.close === 'function') await handle.close();
        else if (typeof handle.unsubscribe === 'function') handle.unsubscribe();
        else if (typeof handle === 'function') handle();
      } catch {
        /* ignore */
      }
    };

    try {
      sub = realtime.subscribe(channels, (event: any) => {
      const payload = event.payload;
      if (!payload) return;
      const events: string[] = event.events || [];

      const touchesConversations = events.some(
        (e: string) => e.includes(`tables.${convsTable}.`) || e.includes(`collections.${convsTable}.`),
      );
      const touchesMessages = events.some(
        (e: string) => e.includes(`tables.${msgsTable}.`) || e.includes(`collections.${msgsTable}.`),
      );

      if (touchesConversations) {
        if (events.some((e: string) => e.includes('.delete'))) {
          const deletedId = payload.$id || payload.id;
          startTransition(() => {
            setSecureChats((prev) => {
              const next = prev.filter((c: any) => (c.$id || c.id) !== deletedId);
              void writeChatsListLocal(next);
              return next;
            });
          });
        } else {
          startTransition(() => {
            setSecureChats((prev) => {
              const id = payload.$id || payload.id;
              const idx = prev.findIndex((c: any) => (c.$id || c.id) === id);
              let next: any[];
              if (idx >= 0) {
                next = [...prev];
                next[idx] = { ...next[idx], ...payload };
              } else {
                next = [payload, ...prev];
              }
              next.sort(
                (a, b) =>
                  new Date(b.lastMessageAt || b.updatedAt || b.createdAt || 0).getTime() -
                  new Date(a.lastMessageAt || a.updatedAt || a.createdAt || 0).getTime(),
              );
              void writeChatsListLocal(next);
              return next;
            });
          });
        }
      }

      if (touchesMessages) {
        const convId = payload.conversationId;
        if (convId) {
          const listHit = peekChatsListMemory().find((c: any) => (c.$id || c.id) === convId);
          patchConversationListPreview(convId, {
            lastMessageText: String(payload.content || ''),
            lastMessageAt: String(payload.$createdAt || payload.createdAt || new Date().toISOString()),
            lastMessageId: String(payload.$id || ''),
            isEncrypted: Boolean(listHit?.isEncrypted),
          });
          startTransition(() => {
            setSecureChats((prev) => {
              const idx = prev.findIndex((c: any) => (c.$id || c.id) === convId);
              if (idx < 0) {
                void refreshChats();
                return prev;
              }
              const encrypted = Boolean(prev[idx]?.isEncrypted);
              const rawText = String(payload.content || '');
              const updated = {
                ...prev[idx],
                lastMessageText:
                  encrypted && rawText && !(rawText.length > 40 && !rawText.includes(' '))
                    ? prev[idx].lastMessageText
                    : rawText || prev[idx].lastMessageText,
                lastMessageAt:
                  payload.$createdAt || payload.createdAt || new Date().toISOString(),
              };
              const next = [...prev];
              next[idx] = updated;
              next.sort(
                (a, b) =>
                  new Date(b.lastMessageAt || b.updatedAt || b.createdAt || 0).getTime() -
                  new Date(a.lastMessageAt || a.updatedAt || a.createdAt || 0).getTime(),
              );
              return next;
            });
          });
        }
      }
    });
    if (closed) {
      void closeSub(sub);
    }
  } catch (_e) {}

    return () => {
      closed = true;
      void closeSub(sub);
    };
  }, [user?.$id, refreshChats]);

  // Deep-link: open fullscreen chat and close the hangouts list drawer
  useEffect(() => {
    if (openedInitialRef.current || mode !== 'browse' || !initialConversationId) return;
    openedInitialRef.current = true;
    openConversation(initialConversationId, 'chat');
  }, [mode, initialConversationId, openConversation]);

  // Ensure workspace discussion exists in the list
  useEffect(() => {
    if (mode !== 'browse' || !currentWorkspaceId || initialConversationId || !user?.$id) return;
    let cancelled = false;
    void (async () => {
      try {
        const conv = await ChatService.getOrCreateWorkspaceConversation(
          currentWorkspaceId,
          currentWorkspaceTitle,
          user.$id,
        );
        if (!cancelled && conv?.$id) {
          void refreshChats();
        }
      } catch (err: any) {
        console.warn('[HangoutsDrawer] Failed to get/create workspace discussion:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, currentWorkspaceId, currentWorkspaceTitle, initialConversationId, user?.$id, refreshChats]);

  // Resolve peer display names
  useEffect(() => {
    if (!user?.$id || !secureChats.length) return;
    const peerIds = new Set<string>();
    for (const c of secureChats) {
      if (c.type === 'group' || c.type === 'channel') continue;
      const peerId = resolveDirectChatPeerId(c.participants, user.$id);
      if (peerId && !getCachedIdentityById(peerId)) peerIds.add(peerId);
    }
    if (!peerIds.size) return;
    let cancelled = false;
    void (async () => {
      await Promise.all(
        [...peerIds].slice(0, 24).map(async (peerId) => {
          const identity = await resolveIdentityById(peerId, () => UsersService.getProfileById(peerId));
          if (identity) seedIdentityCache(identity);
        }),
      );
      if (!cancelled) setIdentityHydrationTick((n) => n + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [secureChats, user?.$id]);

  const allTargets = useMemo(() => {
    void identityHydrationTick;
    const secure = secureChats.map((c: any) => {
      const resolved = resolveConversationListLabel({
        conversation: c,
        currentUserId: user?.$id,
        workspaceTitle: currentWorkspaceTitle,
      });
      return {
        id: c.$id || c.id,
        label: resolved.label,
        otherUserId: resolved.otherUserId,
        isSelf: resolved.isSelf,
        kind: 'secure' as const,
        type: c.type || 'direct',
        raw: c,
        isEncrypted: !!c.isEncrypted,
        participants: c.participants || [],
        lastMessageText: c.lastMessageText || '',
        lastMessageAt: c.lastMessageAt || c.updatedAt || c.createdAt,
        isWorkspace: !!c.isWorkspace,
      };
    });
    const discuss = threads.map((t: any) => ({
      id: t.$id || t.id,
      label:
        t.title ||
        t.name ||
        (t.lastMessageText && String(t.lastMessageText).slice(0, 48)) ||
        'Thread',
      otherUserId: undefined as string | undefined,
      isSelf: false,
      kind: 'thread' as const,
      type: 'thread',
      raw: t,
      isEncrypted: false,
      participants: t.participants || [],
      lastMessageText: t.lastMessageText || '',
      lastMessageAt: t.lastMessageAt || t.updatedAt || t.createdAt,
      isWorkspace: false,
    }));
    return [...secure, ...discuss].sort(
      (a, b) =>
        new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime(),
    );
  }, [secureChats, threads, user?.$id, currentWorkspaceTitle, identityHydrationTick]);

  const filteredTargets = useMemo(() => {
    return allTargets.filter((t) => {
      if (filterTab === 'direct' && (t.kind !== 'secure' || t.type !== 'direct')) return false;
      if (filterTab === 'group' && (t.kind !== 'secure' || t.type !== 'group')) return false;
      if (filterTab === 'thread' && t.kind !== 'thread') return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        t.label.toLowerCase().includes(q) ||
        (t.lastMessageText && t.lastMessageText.toLowerCase().includes(q))
      );
    });
  }, [allTargets, filterTab, searchQuery]);

  const toggleShareSelect = (id: string, disabled?: boolean) => {
    if (disabled) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleShareSend = async () => {
    if (!user?.$id || !object || selected.size === 0) return;
    setSending(true);
    try {
      if (!object.isPublic || !object.isGuest) {
        try {
          const { toggleResourcePublicGuest } = await import('@/lib/actions/client-ops');
          await toggleResourcePublicGuest({
            resourceType: object.resourceType,
            resourceId: object.id,
            mode: 'publish',
          });
        } catch (e) {
          console.warn('[HangoutShare] toggle public failed', e);
        }
      }
      let shareUrl = '';
      try {
        shareUrl = buildPublicResourceUrl(object.resourceType, object.id, {});
      } catch {
        shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/${object.resourceType}/${object.id}` : '';
      }
      const messageText = `${object.title ? `${object.title}\n` : ''}${shareUrl}`.trim() + `\n\nShared ${object.kind}`;

      const targets = allTargets.filter((t) => selected.has(t.id));
      await Promise.all(
        targets.map(async (target) => {
          if (target.kind === 'secure') {
            await ChatService.sendMessage(target.id, user.$id, messageText, 'text' as any, [], undefined, {
              type: 'objectShare',
              objectKind: object.kind,
              objectId: object.id,
              title: object.title,
              url: shareUrl,
            } as any);
          } else {
            const { postThreadMessage } = await import('@/lib/actions/client-ops');
            await postThreadMessage({
              threadId: target.id,
              content: messageText,
            });
          }
        })
      );
      toast.success(`Shared to ${targets.length} hangout${targets.length > 1 ? 's' : ''}`);
      onClose?.();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to share');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full max-w-full flex-col overflow-hidden bg-[#161412] text-white select-none">
      {/* Slim top controls */}
      <div className="flex shrink-0 items-center justify-between border-b-2 border-white/20 bg-[#161412] px-4 sm:px-6 py-3">
        <span className="truncate text-xs font-mono font-bold uppercase tracking-wider text-[#A855F7]">
          {mode === 'share' ? 'Share to Inbox' : 'Inbox'}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {mode === 'browse' && (
            <button
              type="button"
              onClick={() => setShowCreateChat(true)}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#000000] border-2 border-white/20 text-white/70 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              title="New message"
            >
              <Plus size={15} />
            </button>
          )}
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#000000] border-2 border-white/20 text-white/70 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              title={isExpanded ? 'Dock drawer' : 'Expand'}
            >
              {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#000000] border-2 border-white/20 text-white/70 transition-colors hover:bg-white/10 hover:text-white cursor-pointer ml-1"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="w-full max-w-3xl mx-auto flex flex-col flex-1 min-h-0">
        {/* Title */}
        <div className="shrink-0 px-5 pt-4 pb-1">
          <h2 className="m-0 truncate font-clash text-lg font-black text-white">
            {mode === 'share' && object ? `Share "${object.title || 'Item'}"` : 'Inboxes'}
          </h2>
          <p className="m-0 mt-1 truncate font-satoshi text-xs font-bold text-white/60">
            {mode === 'share'
              ? 'Pick inboxes to send this to'
              : currentWorkspaceTitle
                ? `${currentWorkspaceTitle} · Connect`
                : 'Discussions, channels, and private chats'}
          </p>
        </div>

      {/* Search & filter pills */}
      {mode === 'browse' && (
        <div className="shrink-0 space-y-2.5 px-4 pb-3 pt-2">
          <div className="relative flex items-center">
            <Search size={14} className="pointer-events-none absolute left-3.5 text-white/50" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search inboxes..."
              className="h-10 w-full rounded-2xl border-2 border-white/20 bg-[#000000] pl-9 pr-3 text-xs text-white placeholder:text-white/40 focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="flex gap-0.5 rounded-2xl border-2 border-white/20 bg-[#000000] p-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'direct', label: 'Direct' },
                { id: 'group', label: 'Groups' },
                { id: 'thread', label: 'Threads' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`min-w-0 flex-1 rounded-xl px-2 py-1.5 text-[11px] font-extrabold transition-all ${
                  filterTab === tab.id
                    ? 'bg-[#161412] text-white shadow-sm border border-white/20'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Conversation list */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {initialLoading && filteredTargets.length === 0 ? (
          <div className="space-y-0 py-1">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-3 px-4 py-3">
                <div className="h-12 w-12 shrink-0 rounded-full bg-white/[0.06]" />
                <div className="min-w-0 flex-1 space-y-2 border-b border-white/[0.06] pb-3">
                  <div className="h-3.5 w-2/5 rounded bg-white/[0.08]" />
                  <div className="h-2.5 w-3/5 rounded bg-white/[0.04]" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredTargets.length === 0 ? (
          <div className="flex flex-col items-center justify-center space-y-3 px-4 py-16 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-full border border-white/[0.08] bg-[#0A0908] text-white/30">
              <MessageCircleMore size={20} />
            </div>
            <p className="m-0 font-satoshi text-xs font-bold text-white/40">
              {searchQuery ? 'No matching inboxes' : 'No inboxes yet'}
            </p>
            {mode === 'browse' && (
              <button
                type="button"
                onClick={() => setShowCreateChat(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-[#A855F7] px-4 py-2.5 text-xs font-extrabold text-white transition-all hover:bg-[#9333ea]"
              >
                <Plus size={14} />
                <span>Start a conversation</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2 px-4 py-2">
            {filteredTargets.map((target) => {
              const isSelected = selected.has(target.id);
              const isSecureLocked = target.kind === 'secure' && target.isEncrypted && !isVaultUnlocked;
              const isPinned = isResourcePinned('conversation', target.id, user?.$id, false);
              const previewFallback =
                target.kind === 'secure'
                  ? target.type === 'group'
                    ? `${target.participants?.length || 2} members`
                    : 'No messages yet'
                  : 'Resource discussion';
              const displayPreview = resolveConversationPreviewText(target.lastMessageText, {
                isEncrypted: target.isEncrypted,
                isVaultUnlocked,
                fallback: previewFallback,
              });
              const previewIsEncrypted = displayPreview === ENCRYPTED_LIST_PREVIEW_LABEL;
              const avatarUserId =
                target.otherUserId ||
                  (target.kind === 'secure'
                  ? (Array.isArray(target.participants)
                    ? target.participants.find((p: string) => p !== user?.$id)
                    : undefined)
                  : undefined);
              const timeLabel = formatConversationListTime(target.lastMessageAt);

              const handleTouchStart = (e: React.TouchEvent) => {
                if (mode === 'share' || isSecureLocked) return;
                longPressFired.current = false;
                clearLongPress();
                const touch = e.touches[0];
                longPressTimer.current = setTimeout(() => {
                  longPressFired.current = true;
                  openHangoutMenu(target, {
                    preventDefault: () => {},
                    stopPropagation: () => {},
                    clientX: touch?.clientX ?? 0,
                    clientY: touch?.clientY ?? 0,
                  } as any);
                }, LONG_PRESS_MS);
              };

              return (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => {
                    if (longPressFired.current) {
                      longPressFired.current = false;
                      return;
                    }
                    if (mode === 'share') {
                      toggleShareSelect(target.id, isSecureLocked);
                    } else if (!isSecureLocked) {
                      openConversation(
                        target.id,
                        target.kind === 'thread' ? 'thread' : 'chat',
                        target.label,
                      );
                    }
                  }}
                  onContextMenu={(e) => {
                    if (mode === 'share' || isSecureLocked) return;
                    openHangoutMenu(target, e);
                  }}
                  onTouchStart={handleTouchStart}
                  onTouchEnd={clearLongPress}
                  onTouchMove={clearLongPress}
                  onTouchCancel={clearLongPress}
                  disabled={mode === 'share' && isSecureLocked}
                  className={`group relative flex w-full max-w-full items-center gap-3.5 p-3.5 rounded-2xl bg-[#000000] border-2 border-white/20 text-left transition-all ${
                    isSecureLocked
                      ? 'cursor-not-allowed opacity-45'
                      : 'hover:border-white/40 hover:bg-white/[0.04] active:scale-[0.99]'
                  } ${mode === 'share' && isSelected ? 'border-[#A855F7] bg-[#A855F7]/10' : ''}`}
                >
                  <div className="relative shrink-0">
                    {target.kind === 'secure' ? (
                      <IdentityAvatar
                        userId={avatarUserId}
                        size={48}
                        fallback={(target.label || '?').replace(/^@/, '').charAt(0).toUpperCase()}
                      />
                    ) : (
                      <div className="grid h-12 w-12 place-items-center rounded-full bg-[#161412] border border-white/20 text-[#A855F7]">
                        <MessageCircleMore size={20} />
                      </div>
                    )}
                    {target.isWorkspace ? (
                      <div className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full border-2 border-[#000000] bg-[#A855F7]">
                        <Sparkles size={8} className="text-white" />
                      </div>
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="truncate text-[15px] font-bold leading-tight text-white">
                          {target.label}
                        </span>
                        {target.isEncrypted ? (
                          <Lock size={12} className="shrink-0 text-[#F59E0B]" aria-hidden />
                        ) : null}
                      </div>
                      {timeLabel ? (
                        <span className="shrink-0 text-[11px] font-semibold text-white/50">{timeLabel}</span>
                      ) : null}
                    </div>
                    <p className="m-0 mt-1 truncate text-[13px] leading-snug text-white/70">
                      {previewIsEncrypted ? (
                        <span className="inline-flex items-center gap-1">
                          <Lock size={12} className="text-white/50" />
                          <span>{displayPreview}</span>
                        </span>
                      ) : (
                        displayPreview
                      )}
                      {isSecureLocked ? ' · vault locked' : ''}
                    </p>
                  </div>

                  {mode === 'share' ? (
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        isSelected
                          ? 'border-[#A855F7] bg-[#A855F7] text-white'
                          : 'border-white/30 text-transparent'
                      }`}
                    >
                      <Check size={12} strokeWidth={3} />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      {isPinned ? (
                        <Pin size={14} className="text-[#A855F7] fill-[#A855F7] shrink-0" />
                      ) : null}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openHangoutMenu(target, e);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#161412] border border-white/10 text-white/50 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white cursor-pointer"
                        title="Hangout actions"
                      >
                        <MoreVertical size={15} />
                      </button>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Share footer */}
      {mode === 'share' && (
        <div className="shrink-0 border-t border-white/5 bg-[#161412] px-5 py-3 md:py-3.5">
          <button
            type="button"
            onClick={handleShareSend}
            disabled={sending || selected.size === 0}
            className="inline-flex h-11 min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#A855F7] text-xs font-extrabold text-white transition-all disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} strokeWidth={2.5} />}
            {sending
              ? 'Sending...'
              : `Send to ${selected.size || ''} ${
                  selected.size === 1 ? 'hangout' : selected.size ? 'hangouts' : 'hangout'
                }`.trim()}
          </button>
        </div>
      )}
      </div>

      {showCreateChat && (
        <ChatCreateDrawer
          open={showCreateChat}
          onClose={() => {
            setShowCreateChat(false);
            void refreshChats();
          }}
        />
      )}
    </div>
  );
}

HangoutsDrawer.displayName = 'HangoutsDrawer';
