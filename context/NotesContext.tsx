"use client";


import { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode, useMemo } from 'react';
import { 
  listNotesPaginated,
  updateNote,
  realtime,
  KYLRIX_DATABASE_ID,
  getNotePublicState,
  decryptPublicEncryptedNote,
  getCurrentUserSnapshot,
} from '@/lib/data';
import { KYLRIX_CONFIG } from '@/lib/data';
import type { Notes } from '@/lib/data';
import { useAuth } from '@/context/auth/AuthContext';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { isExcludedNote } from '@/lib/data';
import { useDataNexus } from './DataNexusContext';
import { useResourcePins } from '@/context/ResourcePinContext';
import { resolveNoteCardTitle } from '@/constants/noteTitle';
import {
  markComposeDraft,
  markComposePersisted,
  isUnpersistedComposeDraft,
  isEphemeralComposeNoteId,
  markNotePersistedRemote} from '@/lib/notes/compose-draft-registry';
import {
  mergeServerPageWithLocalCopy,
  sortPinnedThenCreatedAt} from '@/lib/sync/local-copy-sync';
import { autonomicSyncEngine } from '@/lib/services/sync-engine';
import { registerLiveNoteGetter } from '@/lib/sync/pending-sync-bridge';
import { loadNotesFromLocalCopy, warmNotesLocalCopy } from '@/lib/notes/load-local-notes';
import { subscribeLocalSoftRefresh } from '@/lib/sync/local-soft-refresh';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useWorkspaceFilteredItems } from '@/hooks/useWorkspaceFilteredItems';

type LiveEditGuard = {
  title: string;
  content: string;
  tags: string[];
  at: number;
};

function mergeFetchedNotesWithLocalDrafts(
  serverBatch: Notes[],
  localNotes: Notes[],
  guards: Map<string, LiveEditGuard>,
  deletedIds?: Set<string>,
  opts?: { completeServerPage?: boolean },
): Notes[] {
  // A page may only prune clean local-only rows when it is at least as large as the
  // live list. A short/partial page (the "only one idea shows" bug) must never wipe
  // the list; tombstones remain the primary removal path.
  const localOnlyIsLive = (row: Notes) => {
    if (!row?.$id) return false;
    if (isEphemeralComposeNoteId(row.$id)) return true;
    if (guards.has(row.$id)) return true;
    if (autonomicSyncEngine.isPending(row.$id)) return true;
    if (LocalEngine.hasObjectDiff(row.$id, row)) return true;
    // Unclaimed guest drafts can still be claimed by the signed-in user.
    return !row.userId || row.userId === 'guest';
  };

  return mergeServerPageWithLocalCopy<Notes>({
    serverBatch,
    localNotes: opts?.completeServerPage ? localNotes.filter(localOnlyIsLive) : localNotes,
    guards,
    deletedIds,
    normalize: normalizeVisibility,
    applyGuard: (serverNote, guard) =>
      mergeServerWithLiveGuard(serverNote, {
        title: guard.title || '',
        content: guard.content || '',
        tags: Array.isArray(guard.tags) ? guard.tags : [],
        at: guard.at || Date.now()}),
  });
}

function dedupeNotesById(rows: Notes[]): Notes[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (!row.$id || seen.has(row.$id)) return false;
    seen.add(row.$id);
    return true;
  });
}

function mergeServerWithLiveGuard(serverNote: Notes, guard: LiveEditGuard): Notes {
  const displayTitle = resolveNoteCardTitle(guard.title, guard.content) || serverNote.title || '';
  return normalizeVisibility({
    ...serverNote,
    title: displayTitle,
    content: guard.content,
    tags: guard.tags.length ? guard.tags : serverNote.tags});
}

interface NotesContextType {
  notes: Notes[];
  totalNotes: number;
  isLoading: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  refetchNotes: () => void;
  upsertNote: (note: Notes) => void;
  /** Live-copy upsert. `pending: false` = already remote / hydrate (no amber). Default enqueues engine flush. */
  pushLiveNote: (note: Notes, options?: { pending?: boolean }) => void;
  registerComposeSession: (noteId: string) => void;
  unregisterComposeSession: (noteId: string) => void;
  clearLiveNoteGuard: (noteId: string) => void;
  removeNote: (noteId: string) => void;
  migrateDraftNoteId: (ephemeralId: string, savedId: string) => void;
  /** Bumps when compose draft set changes — create lifecycle UI (not the sync dot). */
  composeSyncEpoch: number;
  pinnedIds: string[];
  pinNote: (noteId: string) => Promise<void>;
  unpinNote: (noteId: string) => Promise<void>;
  isPinned: (noteId: string) => boolean;
  isUnpersistedComposeDraft: (noteId?: string | null) => boolean;
}

const NotesContext = createContext<NotesContextType>({
  notes: [],
  totalNotes: 0,
  isLoading: false,
  error: null,
  hasMore: false,
  loadMore: async () => {},
  refetchNotes: () => {},
  upsertNote: () => {},
  pushLiveNote: () => {},
  registerComposeSession: () => {},
  unregisterComposeSession: () => {},
  clearLiveNoteGuard: () => {},
  removeNote: () => {},
  migrateDraftNoteId: () => {},
  composeSyncEpoch: 0,
  pinnedIds: [],
  pinNote: async () => {},
  unpinNote: async () => {},
  isPinned: () => false,
  isUnpersistedComposeDraft: () => false,
});

function normalizeNoteTagValue(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((t) => String(t || '').trim()).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  const raw = value.trim();
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((t) => String(t || '').trim()).filter(Boolean);
    } catch {}
  }
  return raw.split(',').map((t) => t.trim()).filter(Boolean);
}

function normalizeVisibility(note: Notes, existingNote?: Notes): Notes {
  const meta = (() => {
    try {
      return typeof note.metadata === 'string' ? JSON.parse(note.metadata) : (note.metadata || {});
    } catch {
      return {};
    }
  })();
  const existingMeta = (() => {
    try {
      return existingNote && typeof existingNote.metadata === 'string' ? JSON.parse(existingNote.metadata) : (existingNote?.metadata || {});
    } catch {
      return {};
    }
  })();

  // Prefer a field that is explicitly present (including null/empty) so moving an idea
  // back to personal actually clears the workspace stamp instead of inheriting the old one.
  const hasProjectField = Object.prototype.hasOwnProperty.call(note, 'projectId') || Object.prototype.hasOwnProperty.call(note, 'workspaceId');
  const rawProjectId = hasProjectField
    ? ((note as any).projectId ?? (note as any).workspaceId ?? undefined)
    : (meta.projectId ?? meta.workspaceId ?? (note as any).projectId ?? (note as any).workspaceId ?? (existingNote as any)?.projectId ?? existingMeta?.projectId ?? undefined);
  const isExplicitPersonal =
    rawProjectId === 'inbox' ||
    rawProjectId === 'personal' ||
    rawProjectId === 'default' ||
    rawProjectId === '' ||
    rawProjectId === null;
  const isActualWorkspaceId = Boolean(rawProjectId && !isExplicitPersonal);
  const workspaceFlag =
    note.isWorkspace ??
    meta.isWorkspace ??
    (existingNote as any)?.isWorkspace ??
    existingMeta?.isWorkspace;
  const isWorkspace = !isExplicitPersonal && (workspaceFlag === true || isActualWorkspaceId);
  return {
    ...note,
    isPublic: getNotePublicState(note),
    tags: normalizeNoteTagValue((note as any).tags),
    projectId: isExplicitPersonal ? undefined : (rawProjectId || undefined),
    // Keep both aliases consistent: a stale workspace_id would keep the row hidden in personal.
    workspaceId: isExplicitPersonal ? undefined : ((note as any).workspaceId ?? rawProjectId ?? undefined),
    isWorkspace: isExplicitPersonal ? false : isWorkspace,
  } as Notes;
}

export function pushNotesBatchTurso(notes: Notes[], userId: string, opts?: { force?: boolean }) {
  if (!userId || userId === 'guest' || !Array.isArray(notes) || notes.length === 0) return;

  // Filter notes that are pending mutation or modified relative to baseline unless force is true
  const dirtyNotes = opts?.force
    ? notes
    : notes.filter((n) => {
        const id = n.$id || (n as any).id;
        if (!id) return false;
        return autonomicSyncEngine.isPending(id) || LocalEngine.hasObjectDiff(id, n);
      });

  if (dirtyNotes.length === 0) return;

  void import('@/lib/actions/turso-ops').then(({ upsertNotesBatchTurso }) => {
    const batchPayloads = dirtyNotes.map((n) => {
      const nId = n.$id || (n as any).id;
      const nowIso = new Date().toISOString();
      return {
        id: nId,
        userId,
        title: n.title || '',
        content: n.content || '',
        summary: (n as any).summary || null,
        isLocked: Boolean((n as any).isLocked),
        isPublished: Boolean((n as any).isPublished),
        isPinned: Boolean((n as any).isPinned),
        isTrashed: Boolean((n as any).isTrash || (n as any).isTrashed),
        isPublic: Boolean((n as any).isPublic),
        isEncrypted: Boolean((n as any).isEncrypted),
        isAgentic: Boolean((n as any).isAgentic),
        isWorkspace: Boolean((n as any).isWorkspace),
        projectId: (n as any).projectId || (n as any).workspaceId || null,
        workspaceId: (n as any).workspaceId || (n as any).projectId || null,
        category: (n as any).category || null,
        tags: Array.isArray(n.tags) ? JSON.stringify(n.tags) : ((n.tags as any) || null),
        metadata: (n as any).metadata ?? null,
        format: (n as any).format ?? null,
        dek: (n as any).dek ?? null,
        article: (n as any).article ?? null,
        crdt: (n as any).crdt ?? null,
        attachments: (n as any).attachments ?? null,
        parentNoteId: (n as any).parentNoteId || null,
        status: (n as any).status ?? null,
        createdAt: n.createdAt || n.$createdAt || nowIso,
        updatedAt: n.updatedAt || n.$updatedAt || nowIso,
      };
    });

    upsertNotesBatchTurso(batchPayloads).catch((err) => {
      console.warn('[NotesContext] Turso upsertNotesBatchTurso failed:', err);
    });
  }).catch(() => {});
}


async function getthreadNotes(): Promise<Notes[]> {
  if (typeof window === 'undefined') return [];
  const historyRaw = localStorage.getItem('kylrix_thread_notes_v2');
  if (!historyRaw) return [];
  try {
    const history = JSON.parse(historyRaw);
    if (!Array.isArray(history)) return [];
    const { decryptThreadData } = await import('@/lib/encryption/thread-crypto');
    const mapped = await Promise.all(history.map(async (item: any) => {
      const meta = (() => {
        try { return JSON.parse(item.metadata || '{}'); } catch { return {}; }
      })();
      const kind = meta?.send_object?.kind || 'note';
      if (kind !== 'note' || meta?._deleted === true) return null;

      let decryptedTitle = item.title;
      let decryptedContent = item.content || '';
      if (item.decryptionKey) {
        try {
          decryptedTitle = await decryptThreadData(item.title, item.decryptionKey);
          decryptedContent = await decryptThreadData(item.content || '', item.decryptionKey);
        } catch (e) {
          console.error('Failed to decrypt thread note in getthreadNotes:', e);
        }
      }
      return {
        $id: item.id,
        $createdAt: item.createdAt,
        $updatedAt: item.createdAt,
        title: decryptedTitle,
        content: decryptedContent,
        format: 'text',
        tags: [],
        userId: 'thread',
        isPublic: false,
        isGuest: false,
        metadata: item.metadata || '{}',
      };
    }));
    return mapped.filter(Boolean) as any as Notes[];
  } catch (e) {
    console.error('Failed to parse thread history in getthreadNotes', e);
    return [];
  }
}

// Outside component scope
const sweepInFlightRef = { current: false };

export function NotesProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Notes[]>([]);
  const [composeSyncEpoch, setComposeSyncEpoch] = useState(0);
  const [unpersistedComposeDraftIds, setUnpersistedComposeDraftIds] = useState<Set<string>>(new Set());
  const [totalNotes, setTotalNotes] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [_pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [isCacheLoaded, setIsCacheLoaded] = useState(false);
  const hydratedUserIdRef = useRef<string | null>(null);

  // Make useAuth optional - try to use it if available
  let user = null;
  let isAuthenticated = false;
  let isAuthLoading = true;
  
  try {
    const authContext = useAuth();
    user = authContext.user;
    isAuthenticated = authContext.isAuthenticated;
    isAuthLoading = authContext.isLoading;
  } catch (_e) {
    // AuthProvider not available yet, that's fine
    isAuthLoading = false;
  }

  const { setCachedData, invalidate, getCachedData, getCachedDataAsync } = useDataNexus();
  const { pinSets, isPinned: isResourcePinned, togglePin } = useResourcePins();
  const { activeWorkspace } = useWorkspace();

  const activeUserId = user?.$id || (typeof window !== 'undefined' ? (getCurrentUserSnapshot()?.$id || 'guest') : 'guest');
  const PINNED_CACHE_KEY = useMemo(() => `pinned_ids_${activeUserId}`, [activeUserId]);
  const INITIAL_NOTES_CACHE_KEY = useMemo(() => `initial_notes_${activeUserId}`, [activeUserId]);

  // Refs to avoid unnecessary re-creations / dependency loops
  const isFetchingRef = useRef(false);
  const notesRef = useRef<Notes[]>([]);
  const cursorRef = useRef<string | null>(null);
  const lastPullAtRef = useRef(0);
  const lastFreshFetchAtRef = useRef(0);
  const liveEditGuardsRef = useRef(new Map<string, LiveEditGuard>());
  const activeComposeNoteIdsRef = useRef(new Set<string>());
  useEffect(() => { notesRef.current = notes; }, [notes]);
  useEffect(() => { cursorRef.current = cursor; }, [cursor]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleLogout = () => {
      setNotes([]);
      notesRef.current = [];
      setTotalNotes(0);
      setCursor(null);
      setHasMore(true);
      setIsCacheLoaded(false);
      hydratedUserIdRef.current = null;
    };
    window.addEventListener('kylrix:auth:logout', handleLogout);
    return () => window.removeEventListener('kylrix:auth:logout', handleLogout);
  }, []);

  // Instant local hydration — same cascade as attach-object drawer / goals.
  // Re-runs when auth resolves guest → real user so we don't stick on an empty guest miss.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const hydrateFromCache = async () => {
      const userId = activeUserId;
      const prevHydratedId = hydratedUserIdRef.current;
      if (prevHydratedId !== userId) {
        // Guest → signed-in (and snapshot → session) is the same visit, not an account
        // switch. Wiping here produced the one-item flash → clear → reload cascade.
        const genuineAccountSwitch =
          Boolean(prevHydratedId) && prevHydratedId !== 'guest' && userId !== 'guest';
        if (genuineAccountSwitch) {
          setNotes([]);
          notesRef.current = [];
          setTotalNotes(0);
          setCursor(null);
          setHasMore(true);
          setIsCacheLoaded(false);
        }
        hydratedUserIdRef.current = userId;
      } else if (isCacheLoaded) {
        return;
      }

      // Local copy is only a cushion; a stalled IndexedDB init must never block the live list.
      const localPromise = loadNotesFromLocalCopy({
        userId,
        existingNotes: notesRef.current,
        getCachedDataSync: (key) => getCachedData(key),
        getCachedDataAsync: (key) => getCachedDataAsync(key),
      });
      const local = await Promise.race([
        localPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);

      if (cancelled) return;

      const applyLocalNotes = (notesToApply: Notes[]) => {
        if (!notesToApply.length) return;
        // Union every source: painted live rows win duplicate ids, but cached rows are
        // never dropped just because one early row (thread note / delta echo) is on
        // screen. Discarding them latched the grid at a single idea until a full reload.
        setNotes((prev) => {
          const prevList = Array.isArray(prev) ? prev : [];
          const merged = new Map<string, Notes>();
          notesToApply.forEach((n) => n.$id && merged.set(n.$id, n));
          prevList.forEach((n) => n.$id && merged.set(n.$id, n));
          return Array.from(merged.values());
        });
        setTotalNotes((prev) => Math.max(prev || 0, notesToApply.length));
        void warmNotesLocalCopy(userId, notesToApply);
        // Set baseline for clean hydrated local notes
        for (const n of notesToApply) {
          if (n.$id) LocalEngine.snapshotBaseline(n.$id, n);
        }
      };

      if (local?.notes?.length) {
        applyLocalNotes(local.notes);
        setCursor(local.cursor ?? null);
        setHasMore(local.hasMore ?? true);
        console.log('[NotesContext] Instant cold start via local copy cascade.');
      } else {
        // The 1500ms race only protects first paint. If IndexedDB was slow, still merge
        // the copy when it finally resolves or a one-row thread echo sticks forever.
        void localPromise
          .then((late) => {
            if (cancelled || !late?.notes?.length) return;
            applyLocalNotes(late.notes);
          })
          .catch(() => {});
      }
      hydratedUserIdRef.current = userId;
      setIsLoading(false);
      setIsCacheLoaded(true);
    };

    void hydrateFromCache();

    // Rite of passage: soft refresh from LocalEngine whenever any object card/detail is opened
    const unsubscribe = subscribeLocalSoftRefresh((kind) => {
      if (!kind || kind === 'note' || kind === 'idea') {
        void (async () => {
          const local = await loadNotesFromLocalCopy({
            userId: activeUserId,
            existingNotes: notesRef.current.filter((n) => !LocalEngine.isDeleted(n.$id, activeUserId)),
            getCachedDataSync: (key) => getCachedData(key),
            getCachedDataAsync: (key) => getCachedDataAsync(key),
          });
          if (local?.notes?.length) {
            setNotes((prev) => {
              const mergedById = new Map<string, Notes>();
              (Array.isArray(prev) ? prev : [])
                .filter((n) => !LocalEngine.isDeleted(n.$id, activeUserId))
                .forEach((n) => mergedById.set(n.$id, n));
              local.notes
                .filter((n) => !LocalEngine.isDeleted(n.$id, activeUserId))
                .forEach((n) => {
                  const existing = mergedById.get(n.$id);
                  mergedById.set(n.$id, existing ? { ...existing, ...n } : n);
                });
              return Array.from(mergedById.values());
            });
          }
        })();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    activeUserId,
    isAuthLoading,
    isCacheLoaded,
    getCachedData,
    getCachedDataAsync,
  ]);

  const PAGE_SIZE = Number(process.env.NEXT_PUBLIC_NOTES_PAGE_SIZE || 50);

  const fetchBatch = useCallback(async (reset: boolean = false, fresh: boolean = reset) => {
    if (isFetchingRef.current) return;

    if (!isAuthenticated) {
      if (!isAuthLoading && !user?.$id) {
        setIsLoading(false);
        setHasMore(false);
        setError(null);
      }
      return;
    }
    
    isFetchingRef.current = true;
    // StrictMode double-mounts (and rapid remounts) must not issue duplicate fresh reads.
    const bypassServerCache = fresh && Date.now() - lastFreshFetchAtRef.current > 2_000;
    if (bypassServerCache) lastFreshFetchAtRef.current = Date.now();
    if (reset) {
      setError(null);
    }

    try {
      // Load thread notes and deleted IDs
      const historyRaw = typeof window !== 'undefined' ? localStorage.getItem('kylrix_thread_notes_v2') : null;
      const deletedIds = new Set<string>(LocalEngine.getDeletedIds(activeUserId));
      if (historyRaw) {
        try {
          const history = JSON.parse(historyRaw);
          if (Array.isArray(history)) {
            history.forEach((h: any) => {
              try {
                const meta = JSON.parse(h.metadata || '{}');
                if (meta?._deleted === true) {
                  deletedIds.add(h.id);
                }
              } catch {}
            });
          }
        } catch {}
      }
      const threadNotes = await getthreadNotes();

      // Pinned repatriation is secondary — sorted in-memory via sortPinnedThenCreatedAt (like goals), not a separate fetch.

      // On reset always reconcile with the server; local copy already painted instantly.
      let res: { rows: any[]; total?: number; hasMore?: boolean; nextCursor?: string | null } | undefined;
      if (reset && INITIAL_NOTES_CACHE_KEY) {
        const fetcher = async () => {
          if (user?.$id) {
            try {
              const { listNotesTurso } = await import('@/lib/actions/turso-ops');
              const tursoRes = await listNotesTurso(user.$id, { fresh: bypassServerCache });
              if (tursoRes?.success && Array.isArray(tursoRes.rows) && tursoRes.rows.length > 0) {
                return {
                  rows: tursoRes.rows.map((r: any) => ({ ...r, $id: r.id || r.$id })),
                  total: tursoRes.rows.length,
                  hasMore: false,
                  nextCursor: null,
                };
              }
            } catch {}
          }
          return listNotesPaginated({
            limit: PAGE_SIZE,
            cursor: null,
            userId: user?.$id,
          });
        };
        
        // Always hit the server directly. Local-copy hydration already painted instantly;
        // routing this through LocalEngine.query returned a stale in-memory page forever.
        res = await fetcher();
        
        // Update other states based on this initial fetch
        const batch = mergeFetchedNotesWithLocalDrafts(
          (res?.rows || []).map((note: Notes) => normalizeVisibility(note)).filter((n: any) => !deletedIds.has(n.$id) && !isExcludedNote(n)),
          notesRef.current,
          liveEditGuardsRef.current,
          deletedIds,
        );
        const withthreads = dedupeNotesById([...threadNotes, ...batch]) as Notes[];
        const serverRowCount = Array.isArray(res?.rows) ? res.rows.length : 0;
        const serverPageComplete = !res?.hasMore && serverRowCount > 0;
        setNotes((prev) => {
          const prevList = Array.isArray(prev) ? prev : [];
          // Decide "complete page" from the live list at update time. A stale ref could
          // report a one-row list while the rendered list is full, which pruned it back
          // down to a single idea.
          const completePage =
            serverPageComplete && serverRowCount >= prevList.length;
          return mergeFetchedNotesWithLocalDrafts(
            withthreads,
            prevList,
            liveEditGuardsRef.current,
            deletedIds,
            { completeServerPage: completePage },
          );
        });
        setTotalNotes(res?.total || 0);
        setHasMore(!!res?.hasMore);
        setCursor(res?.nextCursor || null);

        // Also cache individual notes for NoteEditorPage
        withthreads.forEach(note => {
          if (note?.$id) {
            setCachedData(`note_${note.$id}`, note);
            LocalEngine.snapshotBaseline(note.$id, note);
          }
        });
        if (user?.$id) {
          void warmNotesLocalCopy(user.$id, withthreads);
          pushNotesBatchTurso(withthreads, user.$id);
        }
      } else {
        // Normal pagination or force refetch
        res = await listNotesPaginated({
          limit: PAGE_SIZE,
          cursor: reset ? null : (cursorRef.current || null),
          userId: user?.$id});

        const fetchedRows = (res?.rows || [])
          .map((note: Notes) => normalizeVisibility(note))
          .filter((n: any) => !deletedIds.has(n.$id) && !isExcludedNote(n));

        setNotes(prev => {
          const safePrev = Array.isArray(prev) ? prev : [];
          if (reset) {
            return mergeFetchedNotesWithLocalDrafts(
              fetchedRows,
              safePrev,
              liveEditGuardsRef.current,
              deletedIds,
            );
          }
          const existingIds = new Set(safePrev.map(n => n.$id));
          const newOnes = fetchedRows.filter((n: any) => !existingIds.has(n.$id));
          return [...safePrev, ...newOnes];
        });

        setTotalNotes(res?.total || 0);
        setHasMore(!!res?.hasMore);
        if (res?.nextCursor) {
          setCursor(res.nextCursor);
        } else if (reset) {
          setCursor(null);
        }

        // Cache the first page result if it was a reset
        if (reset && INITIAL_NOTES_CACHE_KEY) {
            setCachedData(INITIAL_NOTES_CACHE_KEY, {
                notes: fetchedRows,
                totalNotes: res?.total || 0,
                cursor: res?.nextCursor || null,
                hasMore: !!res?.hasMore
            });
            if (user?.$id) void warmNotesLocalCopy(user.$id, fetchedRows);
        }
        if (user?.$id && fetchedRows.length > 0) {
          fetchedRows.forEach(n => { if (n?.$id) LocalEngine.snapshotBaseline(n.$id, n); });
          pushNotesBatchTurso(fetchedRows, user.$id);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch notes');
      // Never wipe a populated live copy on a failed pull.
      if (reset && notesRef.current.length === 0) {
        setNotes([]);
        setTotalNotes(0);
      }
      setHasMore(false);
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
      lastPullAtRef.current = Date.now();
      autonomicSyncEngine.markPullComplete();
    }
  }, [isAuthenticated, isAuthLoading, user?.$id, PAGE_SIZE, setCachedData, INITIAL_NOTES_CACHE_KEY]);

  const loadMore = useCallback(async () => {
    if (!hasMore || isFetchingRef.current) return;
    await fetchBatch(false);
  }, [hasMore, fetchBatch]);

  const refetchNotes = useCallback(() => {
    setCursor(null);
    cursorRef.current = null;
    setHasMore(true);
    // Invalidate initial page cache
    if (INITIAL_NOTES_CACHE_KEY) invalidate(INITIAL_NOTES_CACHE_KEY);
    fetchBatch(true);
  }, [fetchBatch, INITIAL_NOTES_CACHE_KEY, invalidate]);

  // Soft pull heartbeat: focus/visibility/poll. The old 5-minute gate made remote bot writes
  // invisible for far too long; 10s throttle keeps focus cheap while staying near-live.
  useEffect(() => {
    if (!isAuthenticated || !user?.$id) return;

    const maybeSoftPull = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isFetchingRef.current) return;
      const last = lastPullAtRef.current || autonomicSyncEngine.getLastPullAt();
      if (Date.now() - last < 10_000) return;
      // Soft pull relies on the server-side 60s cache + realtime events; only explicit
      // user actions/mounts should force a fresh database read.
      void fetchBatch(true, false);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') maybeSoftPull();
    };
    const pollTimer = window.setInterval(maybeSoftPull, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [isAuthenticated, user?.$id, fetchBatch]);

  // Initial fetch logic - fetch once on user change or login
  const hasInitiallyFetchedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    // Server truth must not wait for IndexedDB. Hydration paints local rows independently.
    if (isAuthenticated && user?.$id) {
      if (hasInitiallyFetchedForUserRef.current !== user.$id) {
        hasInitiallyFetchedForUserRef.current = user.$id;
        fetchBatch(true);
      }
    } else if (!isAuthLoading && !isAuthenticated) {
      setIsLoading(false);
      setHasMore(false);
      hasInitiallyFetchedForUserRef.current = null;
    }
  }, [isAuthenticated, isAuthLoading, user?.$id, fetchBatch]);

  const transferComposeSession = useCallback((ephemeralId: string, savedId: string) => {
    const guard = liveEditGuardsRef.current.get(ephemeralId);
    if (guard) {
      liveEditGuardsRef.current.set(savedId, guard);
      liveEditGuardsRef.current.delete(ephemeralId);
    }
    if (activeComposeNoteIdsRef.current.has(ephemeralId)) {
      activeComposeNoteIdsRef.current.delete(ephemeralId);
    }
    activeComposeNoteIdsRef.current.add(savedId);
    markNotePersistedRemote(ephemeralId);
    markNotePersistedRemote(savedId);
  }, []);

  const upsertNote = useCallback((note: Notes) => {
    let added = false;
    let finalNormalized = note;
    setNotes((prev) => {
      const existingIndex = prev.findIndex((n) => n.$id === note.$id);
      const existing = existingIndex !== -1 ? prev[existingIndex] : undefined;
      const normalized = normalizeVisibility(note, existing);
      finalNormalized = normalized;
      if (existing) {
        if (
          existing.title === normalized.title &&
          existing.content === normalized.content &&
          existing.isPublic === normalized.isPublic &&
          existing.isGuest === normalized.isGuest &&
          existing.isWorkspace === (normalized as any).isWorkspace &&
          (existing as any).projectId === (normalized as any).projectId &&
          JSON.stringify(existing.tags) === JSON.stringify(normalized.tags)
        ) {
          return prev;
        }
        const updated = dedupeNotesById(prev.map((item) => (item.$id === normalized.$id ? { ...item, ...normalized } : item)));
        if (INITIAL_NOTES_CACHE_KEY) {
          setCachedData(INITIAL_NOTES_CACHE_KEY, {
            rows: updated,
            notes: updated,
            total: updated.length,
            totalNotes: updated.length,
            cursor: cursorRef.current,
            hasMore: true});
        }
        return updated;
      }
      added = true;
      const updated = dedupeNotesById([normalized, ...prev]);
      if (INITIAL_NOTES_CACHE_KEY) {
        setCachedData(INITIAL_NOTES_CACHE_KEY, {
          rows: updated,
          notes: updated,
          total: updated.length,
          totalNotes: updated.length,
          cursor: cursorRef.current,
          hasMore: true});
      }
      return updated;
    });
    if (added) {
      setTotalNotes((prev) => prev + 1);
    }
    setCachedData(`note_${finalNormalized.$id}`, finalNormalized);
    // Remote persistence belongs to the sync engine only. This fired on every keystroke
    // (pushLiveNote -> upsertNote) and raced the 300ms coalesced engine flush.
  }, [setCachedData, INITIAL_NOTES_CACHE_KEY]);

  const pushLiveNote = useCallback((note: Notes, options?: { pending?: boolean }) => {
    if (!note?.$id) return;
    const tags = Array.isArray(note.tags) ? note.tags : [];
    const cardTitle = resolveNoteCardTitle(note.title, note.content) || note.title || '';
    const isPending = options?.pending !== false;
    if (isPending) {
      liveEditGuardsRef.current.set(note.$id, {
        title: cardTitle,
        content: note.content || '',
        tags,
        at: Date.now()});
    } else {
      liveEditGuardsRef.current.delete(note.$id);
    }
    const nowIso = new Date().toISOString();
    const stamped: Notes = {
      ...note,
      title: cardTitle,
      content: note.content || '',
      tags,
      $updatedAt: isPending ? nowIso : (note.$updatedAt || note.updatedAt || nowIso),
      updatedAt: isPending ? nowIso : (note.updatedAt || note.$updatedAt || nowIso),
    };
    upsertNote(stamped);
    // Remote persistence is exclusively the sync engine's job. Writing Turso here made every
    // keystroke a network round-trip and raced the 300ms coalesced flush.
    // Sync engine is SoT for amber — enqueue live revision (never an Appwrite field).
    if (isPending) {
      autonomicSyncEngine.markPending(stamped.$id, stamped.updatedAt, stamped);
      // Nudge coalesces into the engine's idle debounce; it never flushes per keystroke.
      autonomicSyncEngine.nudge(true);
    } else {
      autonomicSyncEngine.markConfirmed(stamped.$id);
    }
  }, [upsertNote, activeUserId]);

  /** Compose-lifecycle only. Dot green/amber is engine.ack / markPending — never here. */
  const registerComposeSession = useCallback((noteId: string) => {
    if (!noteId) return;
    if (activeComposeNoteIdsRef.current.has(noteId)) return;
    activeComposeNoteIdsRef.current.add(noteId);
    markComposeDraft(noteId);
    setUnpersistedComposeDraftIds((prev) => {
      const next = new Set(prev);
      next.add(noteId);
      return next;
    });
    setComposeSyncEpoch((n) => n + 1);
  }, []);

  const unregisterComposeSession = useCallback((noteId: string) => {
    if (!noteId) return;
    if (!activeComposeNoteIdsRef.current.has(noteId)) return;
    activeComposeNoteIdsRef.current.delete(noteId);
    markComposePersisted(noteId);
    setUnpersistedComposeDraftIds((prev) => {
      const next = new Set(prev);
      next.delete(noteId);
      return next;
    });
    setComposeSyncEpoch((n) => n + 1);
  }, []);

  const isUnpersistedComposeDraftLocal = useCallback((noteId?: string | null) => {
    if (!noteId) return false;
    return unpersistedComposeDraftIds.has(noteId);
  }, [unpersistedComposeDraftIds]);

  // Sync engine reads live-copy payloads from here — never from a detail-owned cache.
  useEffect(() => {
    registerLiveNoteGetter((noteId) => notesRef.current.find((n) => n.$id === noteId) || null);
    return () => registerLiveNoteGetter(null);
  }, []);

  useEffect(() => {
    const onSyncComplete = (event: Event) => {
      const noteId = String((event as CustomEvent)?.detail?.noteId || '').trim();
      if (!noteId) return;
      unregisterComposeSession(noteId);
      markNotePersistedRemote(noteId);
    };
    const onSyncPending = (event: Event) => {
      const noteId = String((event as CustomEvent)?.detail?.noteId || '').trim();
      if (!noteId) return;
      registerComposeSession(noteId);
    };
    const onLiveNoteSaved = (event: Event) => {
      const incoming = (event as CustomEvent)?.detail?.note;
      if (!incoming) return;
      const normalized = normalizeVisibility(incoming as Notes);
      upsertNote(normalized);
    };
    window.addEventListener('kylrix:sync-complete', onSyncComplete as EventListener);
    window.addEventListener('kylrix:sync-pending', onSyncPending as EventListener);
    window.addEventListener('kylrix:live-note-saved', onLiveNoteSaved as EventListener);
    return () => {
      window.removeEventListener('kylrix:sync-complete', onSyncComplete as EventListener);
      window.removeEventListener('kylrix:sync-pending', onSyncPending as EventListener);
      window.removeEventListener('kylrix:live-note-saved', onLiveNoteSaved as EventListener);
    };
  }, [unregisterComposeSession, registerComposeSession, upsertNote]);

  const clearLiveNoteGuard = useCallback((noteId: string) => {
    liveEditGuardsRef.current.delete(noteId);
  }, []);

  const opportunisticallyDecryptNote = useCallback(async (note: Notes) => {
    if (!note?.$id) return;
    if (!ecosystemSecurity.status.isUnlocked) return; // Guard against vault-locked state

    const meta = (() => {
      try { return JSON.parse(note.metadata || '{}'); } catch { return {}; }
    })();

    if (!getNotePublicState(note) || !meta.isEncrypted || meta.encryptionVersion !== 'T4') return;

    const decrypted = await decryptPublicEncryptedNote(note);
    if (!decrypted || decrypted.title === note.title && decrypted.content === note.content) return;

    setNotes(prev => prev.map(item => item.$id === decrypted.$id ? normalizeVisibility(decrypted) : item));
    setCachedData(`note_${decrypted.$id}`, normalizeVisibility(decrypted));
  }, [setCachedData]);

  const sweepEncryptedNotes = useCallback(async () => {
    if (sweepInFlightRef.current || !isAuthenticated) return;
    sweepInFlightRef.current = true;
    try {
      await Promise.all(notesRef.current.map(opportunisticallyDecryptNote));
    } finally {
      sweepInFlightRef.current = false;
    }
  }, [isAuthenticated, opportunisticallyDecryptNote]);

  const removeNote = useCallback((noteId: string) => {
    void LocalEngine.markDeleted(noteId, activeUserId);
    setNotes((prev) => prev.filter((note) => note.$id !== noteId));
    setTotalNotes((prev) => Math.max(0, prev - 1));
    // Also remove from pinned if it was pinned
    setPinnedIds((prev) => prev.filter(id => id !== noteId));
    // Cancel any pending sync mutation immediately so it never resuscitates
    autonomicSyncEngine.cancelPending(noteId);
    liveEditGuardsRef.current.delete(noteId);
    activeComposeNoteIdsRef.current.delete(noteId);
    // Invalidate caches
    invalidate(`note_${noteId}`);
    if (INITIAL_NOTES_CACHE_KEY) {
      invalidate(INITIAL_NOTES_CACHE_KEY);
      const cached = getCachedData<any>(INITIAL_NOTES_CACHE_KEY);
      if (cached && Array.isArray(cached.notes)) {
        const updated = cached.notes.filter((n: any) => n.$id !== noteId);
        setCachedData(INITIAL_NOTES_CACHE_KEY, { ...cached, notes: updated, totalNotes: updated.length });
      }
    }
    // Best-effort RxDB cleanup
    if (typeof window !== 'undefined') {
      import('@/lib/webrtc/RxDBManager').then(({ getRxDB }) => {
        getRxDB().then((db) => {
          db.notes.findOne(noteId).remove().catch(() => {});
          db.cache.findOne(`note_${noteId}`).remove().catch(() => {});
        }).catch(() => {});
      }).catch(() => {});
      void import('@/lib/actions/turso-ops').then(({ deleteNoteTurso }) => {
        void deleteNoteTurso(noteId);
      }).catch(() => {});
    }
  }, [invalidate, INITIAL_NOTES_CACHE_KEY, activeUserId, getCachedData, setCachedData]);

  const migrateDraftNoteId = useCallback((ephemeralId: string, savedId: string) => {
    if (!ephemeralId || !savedId || ephemeralId === savedId) return;

    transferComposeSession(ephemeralId, savedId);

    setNotes((prev) => {
      const hasSaved = prev.some((n) => n.$id === savedId);
      const hasEphemeral = prev.some((n) => n.$id === ephemeralId);
      const guard = liveEditGuardsRef.current.get(savedId) || liveEditGuardsRef.current.get(ephemeralId);

      if (hasSaved && !hasEphemeral) {
        if (!guard) return dedupeNotesById(prev);
        return dedupeNotesById(prev.map((n) => (
          n.$id === savedId ? mergeServerWithLiveGuard(n, guard) : n
        )));
      }

      let migratedNote: Notes | undefined;
      const mapped = prev.flatMap((note) => {
        if (note.$id === ephemeralId) {
          migratedNote = normalizeVisibility({ ...note, $id: savedId });
          return [migratedNote];
        }
        if (note.$id === savedId && hasEphemeral) {
          return [];
        }
        return [note];
      });

      const next = dedupeNotesById(mapped);
      if (migratedNote) setCachedData(`note_${savedId}`, migratedNote);
      return next;
    });
    invalidate(`note_${ephemeralId}`);
  }, [invalidate, setCachedData, transferComposeSession]);

  const scheduleInvalidateInitialNotesPage = useCallback(() => {
    if (INITIAL_NOTES_CACHE_KEY) invalidate(INITIAL_NOTES_CACHE_KEY);
  }, [invalidate, INITIAL_NOTES_CACHE_KEY]);

  // Realtime subscription
  useEffect(() => {
    if (!isAuthenticated || !user?.$id) return;

    // The unified realtime facade subscribes to the user room + global room on the live worker.
    // `ideas`/`notes` prefixes match every emitted action; legacy channels are kept for older hubs.
    const channels = [
      'ideas',
      'notes',
      `databases.${KYLRIX_DATABASE_ID}.tables.${KYLRIX_CONFIG.TABLES.NOTE.NOTES}.rows`,
      `databases.${KYLRIX_DATABASE_ID}.collections.${KYLRIX_CONFIG.TABLES.NOTE.NOTES}.documents`,
      'databases.turso.tables.ideas.rows',
      'databases.turso.tables.notes.rows'
    ];
    
    // Seed the realtime facade with the authenticated id so the user room is joined
    // even if a client session lookup is slow or unavailable.
    void import('@/lib/realtime/partykit').then(({ partyRealtime }) => partyRealtime.setUserId(user.$id));

    const sub = realtime.subscribe(channels, (response: any) => {
      const payload = normalizeVisibility(response.payload as Notes);
      const isKnownNote = notesRef.current.some(n => n.$id === payload.$id);
      const isWorkspaceNote = Boolean(payload.isWorkspace || (payload as any).projectId);
      const isOwner =
        !user?.$id ||
        isKnownNote ||
        isWorkspaceNote ||
        payload.isPublic ||
        payload.isGuest ||
        !payload.userId ||
        payload.userId === user.$id ||
        (payload as any).owner_id === user.$id ||
        (payload as any).creatorId === user.$id;
      if (!isOwner) return;

      const isCreate = response.events.some((e: string) => e.endsWith('.create'));
      const isUpdate = response.events.some((e: string) => e.endsWith('.update'));
      const isDelete = response.events.some((e: string) => e.endsWith('.delete'));
      const isTrash = (payload as any).isTrash === true || (payload as any).isDeleted === true;

      if (isDelete || isTrash) {
        liveEditGuardsRef.current.delete(payload.$id);
        autonomicSyncEngine.markConfirmed(payload.$id);
        // Tombstone locally so hydration/soft-refresh cannot resurrect a remote delete.
        void LocalEngine.markDeleted(payload.$id, activeUserId);
        setNotes(prev => prev.filter(n => n.$id !== payload.$id));
        setTotalNotes(prev => Math.max(0, prev - 1));
        setPinnedIds(prev => prev.filter(id => id !== payload.$id));
        invalidate(`note_${payload.$id}`);
        scheduleInvalidateInitialNotesPage();
        try {
          const { invalidateNoteRowClientCache } = require('@/lib/data');
          invalidateNoteRowClientCache(payload.$id);
        } catch {}
        return;
      }

      if (isCreate) {
        liveEditGuardsRef.current.delete(payload.$id);
        autonomicSyncEngine.markConfirmed(payload.$id);
        const normalized = normalizeVisibility(payload);

        if (activeComposeNoteIdsRef.current.has(payload.$id) || notesRef.current.some(n => n.$id === payload.$id)) {
          setNotes(prev => dedupeNotesById(prev.map(n => n.$id === payload.$id ? normalized : n)));
          setCachedData(`note_${payload.$id}`, normalized);
          return;
        }

        const liveComposeId = [...activeComposeNoteIdsRef.current].find(
          (id) => isUnpersistedComposeDraft(id) && notesRef.current.some((n) => n.$id === id),
        );
        if (liveComposeId) {
          transferComposeSession(liveComposeId, payload.$id);
          setNotes((prev) => dedupeNotesById([
            normalized,
            ...prev.filter((n) => n.$id !== liveComposeId && n.$id !== payload.$id),
          ]));
          setCachedData(`note_${payload.$id}`, normalized);
          if (INITIAL_NOTES_CACHE_KEY) invalidate(INITIAL_NOTES_CACHE_KEY);
          void opportunisticallyDecryptNote(payload);
          return;
        }

        setNotes(prev => {
          if (prev.some(n => n.$id === payload.$id)) {
            return dedupeNotesById(prev.map(n => n.$id === payload.$id ? normalized : n));
          }
          return dedupeNotesById([normalized, ...prev]);
        });
        const alreadyListed = notesRef.current.some(n => n.$id === payload.$id);
        if (!alreadyListed) {
          setTotalNotes(prev => prev + 1);
        }
        setCachedData(`note_${payload.$id}`, normalized);
        if (INITIAL_NOTES_CACHE_KEY) invalidate(INITIAL_NOTES_CACHE_KEY);
        void opportunisticallyDecryptNote(payload);
      } else if (isUpdate) {
        // Never clobber in-flight local typing with a stale echo of our own write.
        if (liveEditGuardsRef.current.has(payload.$id) || autonomicSyncEngine.isPending(payload.$id)) {
          return;
        }
        autonomicSyncEngine.markConfirmed(payload.$id);
        const normalized = normalizeVisibility(payload);
        const alreadyListed = notesRef.current.some(n => n.$id === payload.$id);
        setNotes(prev => {
          if (prev.some(n => n.$id === payload.$id)) {
            return prev.map(n => n.$id === payload.$id ? { ...n, ...normalized } : n);
          }
          return dedupeNotesById([normalized, ...prev]);
        });
        if (!alreadyListed) setTotalNotes(prev => prev + 1);
        setCachedData(`note_${payload.$id}`, normalized);
        scheduleInvalidateInitialNotesPage();
        void opportunisticallyDecryptNote(payload);
      }
    });
    
    return () => {
      if (typeof sub === 'function') {
        (sub as any)();
      } else if (sub && typeof (sub as any).unsubscribe === 'function') {
        (sub as any).unsubscribe();
      }
    };
  }, [isAuthenticated, user?.$id, activeUserId, setCachedData, invalidate, opportunisticallyDecryptNote, INITIAL_NOTES_CACHE_KEY, scheduleInvalidateInitialNotesPage, transferComposeSession]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onVaultUnlocked = () => {
      void sweepEncryptedNotes();
    };
    window.addEventListener('kylrix:vault-unlocked', onVaultUnlocked);
    return () => window.removeEventListener('kylrix:vault-unlocked', onVaultUnlocked);
  }, [sweepEncryptedNotes]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      console.log('[NotesContext] Network connection restored. Refetching notes...');
      if (isAuthenticated) {
        refetchNotes();
      }
    };

    const handlethreadClaimed = () => {
      console.log('[NotesContext] thread items claimed. Refetching notes...');
      if (isAuthenticated) {
        refetchNotes();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('kylrix:thread-claimed', handlethreadClaimed);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('kylrix:thread-claimed', handlethreadClaimed);
    };
  }, [isAuthenticated, refetchNotes]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (!notesRef.current.length) return;
    if (!sweepInFlightRef.current) {
      void sweepEncryptedNotes();
    }
  }, [isAuthenticated, notes.length, sweepEncryptedNotes]);

  const noteOwnerId = useCallback((note: Notes) => note.creatorId || note.userId || user?.$id || '', [user?.$id]);

  const isPinned = useCallback((noteId: string) => {
    const note = notes.find(n => n.$id === noteId);
    if (!note) return pinSets.note.has(noteId);
    return isResourcePinned('note', noteId, noteOwnerId(note), note.isPinned);
  }, [notes, pinSets.note, isResourcePinned, noteOwnerId]);

  const effectivePinnedIds = useMemo(() => {
    const ids = new Set<string>(pinSets.note);
    notes.forEach((note) => {
      if (isResourcePinned('note', note.$id, noteOwnerId(note), note.isPinned)) {
        ids.add(note.$id);
      }
    });
    return Array.from(ids);
  }, [notes, pinSets.note, isResourcePinned, noteOwnerId]);

  useEffect(() => {
    if (!PINNED_CACHE_KEY) return;
    setPinnedIds(effectivePinnedIds);
    setCachedData(PINNED_CACHE_KEY, effectivePinnedIds);
  }, [effectivePinnedIds, PINNED_CACHE_KEY, setCachedData]);

  // Pinned show via single local-engine fetch + sortPinnedThenCreatedAt — no separate missing-pinned hydration (goals pattern).

  const applyNotePin = useCallback(async (noteId: string, pinned: boolean) => {
    const note = notes.find(n => n.$id === noteId);
    const ownerId = note ? noteOwnerId(note) : (user?.$id || '');
    const currentlyPinned = isPinned(noteId);
    if (currentlyPinned === pinned) return;

    const isOwner = !user?.$id || !ownerId || user.$id === ownerId;

    // 1. Optimistic instant local update
    setNotes((prev) => prev.map((n) => (n.$id === noteId ? { ...n, isPinned: pinned } : n)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kylrix:note-pinned', { detail: { noteId, isPinned: pinned } }));
    }

    try {
      await togglePin({
        resourceType: 'note',
        resourceId: noteId,
        ownerId,
        rowIsPinned: note?.isPinned,
        setOwnerRowPin: async (nextPinned) => {
          await updateNote(noteId, { isPinned: nextPinned } as any);
        },
      });
      if (isOwner) {
        setNotes((prev) => prev.map((n) => (n.$id === noteId ? { ...n, isPinned: pinned } : n)));
      }
    } catch (err) {
      // Revert optimistic update on failure
      setNotes((prev) => prev.map((n) => (n.$id === noteId ? { ...n, isPinned: currentlyPinned } : n)));
      throw err;
    }
  }, [notes, user?.$id, noteOwnerId, isPinned, togglePin]);

  const pinNote = useCallback(async (noteId: string) => {
    await applyNotePin(noteId, true);
  }, [applyNotePin]);

  const unpinNote = useCallback(async (noteId: string) => {
    await applyNotePin(noteId, false);
  }, [applyNotePin]);

  const { filteredItems: workspaceScopedNotes } = useWorkspaceFilteredItems(notes, 'note');

  // When activeWorkspace switches to a custom workspace, eagerly pull any workspace notes not yet in memory
  useEffect(() => {
    if (!activeWorkspace || activeWorkspace.isPersonal) return;
    const wsId = activeWorkspace.id;
    let cancelled = false;

    void (async () => {
      try {
        const { ProjectsService } = await import('@/lib/data');
        const tagged = await ProjectsService.listTaggedResources(wsId).catch(() => null);
        if (tagged?.notes && Array.isArray(tagged.notes) && tagged.notes.length > 0 && !cancelled) {
          tagged.notes.forEach((n: any) => {
            const id = n.$id || n.id;
            if (id) {
              const stamped = { ...n, $id: id, projectId: wsId, isWorkspace: true };
              upsertNote(stamped);
            }
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.id]);

  const sortedNotes = useMemo(() => {
    // Bolt: Optimization - Pre-compute isPinned boolean state once per note in a Map
    // to avoid calling isResourcePinned O(N log N) times inside the sort comparator and .map() pass.
    const notePinMap = new Map<string, boolean>();
    for (const row of workspaceScopedNotes) {
      notePinMap.set(row.$id, isResourcePinned('note', row.$id, noteOwnerId(row), row.isPinned));
    }
    return sortPinnedThenCreatedAt(workspaceScopedNotes, (row) =>
      notePinMap.get(row.$id) ?? false,
    ).map((row) => {
      const pinned = notePinMap.get(row.$id) ?? false;
      return row.isPinned === pinned ? row : { ...row, isPinned: pinned };
    });
  }, [workspaceScopedNotes, isResourcePinned, noteOwnerId]);

  /**
   * Memoize the context value so consumers (note list, sidebar, search, etc.) don't
   * re-render whenever NotesProvider re-renders for unrelated state changes.
   */
  const contextValue = useMemo<NotesContextType>(
    () => ({
      notes: sortedNotes,
      totalNotes: totalNotes || 0,
      isLoading,
      error,
      hasMore,
      loadMore,
      refetchNotes,
      upsertNote,
      pushLiveNote,
      registerComposeSession,
      unregisterComposeSession,
      clearLiveNoteGuard,
      removeNote,
      migrateDraftNoteId,
      composeSyncEpoch,
      pinnedIds: effectivePinnedIds,
      pinNote,
      unpinNote,
      isPinned,
      isUnpersistedComposeDraft: isUnpersistedComposeDraftLocal}),
    [
      sortedNotes,
      totalNotes,
      isLoading,
      error,
      hasMore,
      loadMore,
      refetchNotes,
      upsertNote,
      pushLiveNote,
      registerComposeSession,
      unregisterComposeSession,
      clearLiveNoteGuard,
      removeNote,
      migrateDraftNoteId,
      composeSyncEpoch,
      effectivePinnedIds,
      pinNote,
      unpinNote,
      isPinned,
      isUnpersistedComposeDraftLocal,
    ]
  );

  return (
    <NotesContext.Provider value={contextValue}>
      {children}
    </NotesContext.Provider>
  );
}

export function useNotes() {
  const context = useContext(NotesContext);
  return context || ({} as any);
}
