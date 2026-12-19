"use client";

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useRouter } from 'next/navigation';
type Credentials = any;
import { useAppwriteVault } from '@/context/appwrite-context';
import { getCurrentUserSnapshot } from '@/lib/data';
import {
  deleteCredential} from '@/lib/data';
import { useResourcePins } from '@/context/ResourcePinContext';
import toast from 'react-hot-toast';
import CredentialItem from '@/components/app/dashboard/CredentialItem';
import CredentialDetail from '@/components/app/dashboard/CredentialDetail';
import CredentialDialog from '@/components/app/dashboard/CredentialDialog';
import SudoModal from '@/components/overlays/SudoModal';
import { useSudo } from '@/context/SudoContext';
import { MultiSectionContainer } from '@/context/SectionContext';
import { useOverlay } from '@/components/ui/OverlayContext';
import { useDynamicSidebar } from '@/components/ui/DynamicSidebar';
import { ArrowLeft, Plus, Eye, EyeOff, ArrowUpDown, RefreshCw, Lock, KeyRound, ShieldCheck } from 'lucide-react';

import { useFAB } from '@/context/FABContext';
import { TOTPPageContent } from './totp/TOTPContent';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useProjectObjects } from '@/hooks/useProjectObjects';
import { isDefaultWorkspaceObject } from '@/lib/workspaces/is-default-workspace-object';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { HangoutTabTrigger } from '@/components/hangout/HangoutTabTrigger';

import { FlowTabTrigger } from '@/components/flows/FlowTabTrigger';
import VaultAuditDrawer from '@/components/vault/VaultAuditDrawer';
import { VaultMergePanel } from '@/components/vault/VaultMergePanel';
import { useSelection } from '@/context/SelectionContext';
import {
  MOVE_OBJECT_EVENT,
  applyPendingWorkspaceMoveOverlay,
  applyWorkspaceMoveToItem,
  workspaceMoveKindsMatch,
} from '@/lib/projects/move-object-to-workspace';
import {
  beginVaultMerge,
  cancelVaultMerge,
  syncVaultMergePool,
  toggleVaultMergeId,
  useVaultMerge,
} from '@/lib/vault/merge-store';
import { useOpenEcosystemPorter } from '@/components/porter/useOpenEcosystemPorter';



/** Collapse twin list entries (stale LocalEngine cache / optimistic+realtime races). */
function dedupeCredentialsById(rows: Credentials[]): Credentials[] {
  const byId = new Map<string, Credentials>();
  for (const row of rows) {
    if (!row) continue;
    const id = row.$id || (row as any).id;
    if (!id) continue;
    byId.set(id, { ...row, $id: id });
  }
  return Array.from(byId.values());
}

function DashboardPageContent() {
  const { user, isVaultUnlocked, isVaultBlurEnabled, setVaultBlurEnabled } = useAppwriteVault();
  const { isPinned: isResourcePinned, togglePin, setLocalPin } = useResourcePins();
  const { activeWorkspace } = useWorkspace();
  const { requestSudo } = useSudo();
  const { exitSelectMode } = useSelection();
  const merge = useVaultMerge();
  const router = useRouter();
  const { openOverlay, closeOverlay } = useOverlay();
  const { openSidebar, closeSidebar } = useDynamicSidebar();
  const { setConfiguration, resetConfiguration } = useFAB();
  
  // Master password modal — only auto-open when unlock-on-demand is off
  const [showMasterPassDrawer, setShowMasterPassDrawer] = useState(false);
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [activeTab, setActiveTab] = useState<'secrets' | 'totp'>('secrets');

  // State for all credentials, fetched once
  const [allCredentials, setAllCredentials] = useState<Credentials[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [dialogType, setDialogType] = useState<string>("login");
  const [editCredential, setEditCredential] = useState<Credentials | null>(null);
  const [dialogPrefill, setDialogPrefill] = useState<{ name?: string; url?: string } | undefined>(undefined);
  const [, setSelectedCredential] = useState<Credentials | null>(null);

  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isSelectMode, _setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggleSelection = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };


  // Handlers
  const handleAdd = useCallback(() => {
    if (!isVaultUnlocked()) {
      requestSudo({
        onSuccess: () => {
          setEditCredential(null);
          setDialogType("login");
          setShowDialog(true);
        },
      });
      return;
    }
    setEditCredential(null);
    setDialogType("login");
    setShowDialog(true);
  }, [isVaultUnlocked, requestSudo]);

  useEffect(() => {
    if (activeTab === 'secrets') {
      setConfiguration({
        isVisible: true,
        mainColor: '#6366F1',
        mainIcon: <Plus size={26} strokeWidth={2.5} />,
        onMainClick: handleAdd,
        actions: [
          { id: 'add-secret', label: 'ADD SECRET', icon: <Plus size={20} />, onClick: handleAdd }
        ]
      });
      return () => resetConfiguration();
    }
  }, [activeTab, handleAdd, setConfiguration, resetConfiguration]);

  const requireUnlock = useCallback(
    (onSuccess: () => void) => {
      if (isVaultUnlocked()) {
        onSuccess();
        return;
      }
      requestSudo({ onSuccess });
    },
    [isVaultUnlocked, requestSudo]
  );

  const handleStartMerge = useCallback(
    (cred: Credentials) => {
      const id = String(cred.$id || cred.id || '');
      if (!id) return;
      requireUnlock(() => {
        exitSelectMode();
        beginVaultMerge(id);
      });
    },
    [requireUnlock, exitSelectMode],
  );

  useEffect(() => {
    return () => cancelVaultMerge();
  }, []);

  const mergeWorkspaceKey = activeWorkspace?.id || 'personal';
  useEffect(() => {
    cancelVaultMerge();
  }, [mergeWorkspaceKey]);

  const openCredential = useCallback(
    (cred: Credentials) => {
      const open = () => {
        setSelectedCredential(cred);
        // Same canonical surface as ideas/goals: native right rail on desktop,
        // fullscreen overlay on mobile. The legacy SectionContext grid track
        // squeezed this into a ~310px column beside empty panel tracks.
        // 768px matches NativeSidebarBridge/GlobalShell's desktop shell cutoff.
        const isWide = typeof window !== 'undefined' && window.innerWidth >= 768;
        if (isWide) {
          openSidebar(
            <CredentialDetail
              credential={cred}
              onClose={() => closeSidebar()}
              isMobile={false}
              inline
            />,
            cred.$id,
            { hideHeader: true },
          );
        } else {
          openOverlay(
            <CredentialDetail
              credential={cred}
              onClose={() => closeOverlay()}
              isMobile
            />
          );
        }
      };
      requireUnlock(open);
    },
    [openSidebar, closeSidebar, openOverlay, closeOverlay, requireUnlock],
  );

  const handleEdit = (cred: Credentials) => {
    requireUnlock(() => {
      setEditCredential(cred);
      setShowDialog(true);
    });
  };

  const loadAllCredentials = useCallback(async (background = false, cursorToUse: string | null = null, force = false) => {
    const authUid = user?.id || user?.$id || (typeof window !== 'undefined' ? (getCurrentUserSnapshot()?.id || getCurrentUserSnapshot()?.$id || '') : '') || '';
    // Auth not resolved yet: painting an empty vault here is the empty-flash bug.
    if (!authUid) {
      setLoading(true);
      return;
    }
    const activeUserId = authUid;
    if (!background && !cursorToUse) setLoading(true);
    if (cursorToUse) setLoadingMore(true);

    const currentWsId = activeWorkspace?.isPersonal ? 'personal' : activeWorkspace?.id || 'personal';
    const cacheKey = `vault_credentials_${activeUserId}_${currentWsId}`;
    const guestFallbackKey = `vault_credentials_guest_${currentWsId}`;
    let paintedFromCache = false;

    // Instant local copy read on mount and workspace change for 0ms initial render
    if (!cursorToUse && !force) {
      try {
        const { LocalEngine } = await import('@/lib/services/LocalEngine');
        const primaryCache = await LocalEngine.cacheGet<any[]>(cacheKey);
        const cachedRows = primaryCache ||
          (currentWsId === 'personal' ? await LocalEngine.cacheGet<any[]>(`vault_credentials_${activeUserId}`) : null) ||
          (activeUserId !== 'guest' ? await LocalEngine.cacheGet<any[]>(`f_vault_creds_${activeUserId}`) : null) ||
          (await LocalEngine.cacheGet<any[]>('f_vault_creds')) ||
          (activeUserId !== 'guest' ? await LocalEngine.cacheGet<any[]>(guestFallbackKey) : null);
        if (cachedRows && Array.isArray(cachedRows) && cachedRows.length > 0) {
          const unique = dedupeCredentialsById(cachedRows as Credentials[]);
          paintedFromCache = true;
          setAllCredentials(unique);
          setHasMore(unique.length === 50);
          setNextCursor(unique.length === 50 ? (unique[unique.length - 1] as any).$id : null);
          // Seed the primary lane from a fallback write-through lane so the
          // next landing paints and gates fresh here instead of refetching.
          if (!primaryCache && unique.length > 0) {
            void LocalEngine.cacheSet(cacheKey, unique);
          } else if (unique.length !== cachedRows.length) {
            void LocalEngine.cacheSet(cacheKey, unique);
          }
          setLoading(false);
        }

        // Local-first: a copy younger than a minute is authoritative — no DB read.
        const fresh = await LocalEngine.cacheGet<any[]>(cacheKey, 60_000);
        if (Array.isArray(fresh) && fresh.length > 0) {
          setHasMore(fresh.length === 50);
          setNextCursor(fresh.length === 50 ? (fresh[fresh.length - 1] as any).$id : null);
          setLoading(false);
          return;
        }
      } catch {}
    }

    try {
      const { LocalEngine } = await import('@/lib/services/LocalEngine');

      if (!cursorToUse) {
        const targetWsId = activeWorkspace?.isPersonal ? undefined : activeWorkspace?.id;

        const applyRows = (rows: Credentials[]) => {
          const overlaid = applyPendingWorkspaceMoveOverlay(
            Array.isArray(rows) ? rows : [],
            'credential',
            activeWorkspace?.isPersonal ? null : activeWorkspace?.id || null,
          );
          const unique = dedupeCredentialsById(overlaid);
          if (unique.length !== (Array.isArray(rows) ? rows.length : 0)) {
            void LocalEngine.cacheSet(cacheKey, unique);
          }
          // Never let an empty server response wipe a known-good local list (stale
          // server caches / transient errors would otherwise blank the vault).
          setAllCredentials((prev) => (unique.length === 0 && prev.length > 0 ? prev : unique));
          setHasMore(unique.length === 50);
          setNextCursor(unique.length === 50 && unique.length ? (unique[unique.length - 1] as any).$id : null);
        };

        const fetchRows = () => LocalEngine.query<Credentials[]>(
          cacheKey,
          async () => {
            const { listVaultCredentials } = await import('@/lib/actions/client-ops');
            const res = await listVaultCredentials(activeUserId, targetWsId);
            return dedupeCredentialsById(((res?.rows || [])).map((row: any) => ({
              ...row,
              $id: row.$id || row.id,
            })) as Credentials[]);
          },
          {
            ttl: 60_000,
            force,
          }
        );

        if (activeUserId === 'guest') {
          applyRows((await LocalEngine.cacheGet<any[]>(guestFallbackKey)) || []);
        } else if (paintedFromCache && !force) {
          // Stale local copy: the grid is already painted from IndexedDB, so
          // refresh silently and never block the landing on the network.
          void fetchRows()
            .then(applyRows)
            .catch((err) => console.warn('[Vault] Background refresh failed:', err))
            .finally(() => setLoading(false));
          return;
        } else {
          applyRows(await fetchRows());
        }
      }
    } catch (error: unknown) {
      console.error("[Vault] Failed to load credentials:", error);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [user?.$id, activeWorkspace?.id, activeWorkspace?.isPersonal]);

  const openPorter = useOpenEcosystemPorter({
    surface: activeTab === 'totp' ? 'vault-totp' : 'vault-secrets',
    onImported: () => {
      void loadAllCredentials(true, null, true);
    },
  });

  const loadMoreCredentials = useCallback(() => {
    if (loadingMore || !hasMore || !nextCursor) return;
    void loadAllCredentials(true, nextCursor);
  }, [loadingMore, hasMore, nextCursor, loadAllCredentials]);

  const hydrateVaultData = useCallback(async () => {
    // Cache-first: loadAllCredentials hydrates from LocalEngine and only hits the
    // network when the local copy is stale. Forcing a second read here made every
    // visit refetch from Turso.
    await loadAllCredentials(false, null, false);
  }, [loadAllCredentials]);

  useEffect(() => {
    void hydrateVaultData();
  }, [hydrateVaultData]);

  // Merge completion: paint the new row immediately, then reconcile with the
  // authoritative list. The event row is the raw server payload (no timestamps
  // in older builds), so without the reload it sorted to the bottom of the grid
  // and looked like nothing was created.
  useEffect(() => {
    const handleMerged = (event: Event) => {
      const created = (event as CustomEvent).detail?.credential;
      const id = created?.$id || created?.id;
      const isWorkspaceMerge = Boolean(activeWorkspace && !activeWorkspace.isPersonal);
      const now = new Date().toISOString();
      let optimisticRow: Credentials | null = null;

      if (id) {
        optimisticRow = {
          ...created,
          $id: id,
          $createdAt: created?.$createdAt || created?.createdAt || now,
          $updatedAt: created?.$updatedAt || created?.updatedAt || now,
          ...(isWorkspaceMerge ? { projectId: activeWorkspace!.id, isWorkspace: true } : {}),
        };
        setAllCredentials((prev) => dedupeCredentialsById([optimisticRow!, ...prev]));
      }

      void loadAllCredentials(true, null, true).then(() => {
        if (!id || !optimisticRow) return;
        setAllCredentials((prev) =>
          prev.some((row) => row.$id === id) ? prev : dedupeCredentialsById([optimisticRow!, ...prev]),
        );
      });
    };
    window.addEventListener('kylrix:vault-merge-complete', handleMerged);
    return () => window.removeEventListener('kylrix:vault-merge-complete', handleMerged);
  }, [activeWorkspace?.id, activeWorkspace?.isPersonal, loadAllCredentials]);

  // Inline detail edits seal the patch server-side; pull the authoritative row
  // so the grid title/metadata follow even when a realtime push is missed.
  useEffect(() => {
    const handleUpdated = () => {
      void loadAllCredentials(true, null, true);
    };
    window.addEventListener('kylrix:credential-updated', handleUpdated);
    return () => window.removeEventListener('kylrix:credential-updated', handleUpdated);
  }, [loadAllCredentials]);

  // Instant local-first updates when a credential is moved between workspaces
  useEffect(() => {
    const onObjectMoved = (event: Event) => {
      const detail = (event as CustomEvent<any>)?.detail;
      if (!detail?.entityId) return;
      if (!workspaceMoveKindsMatch(detail.entityKind, 'credential')) return;
      setAllCredentials((prev) => {
        let changed = false;
        const next = prev.map((cred: any) => {
          const id = cred?.$id || cred?.id;
          if (String(id) !== String(detail.entityId)) return cred;
          changed = true;
          return applyWorkspaceMoveToItem(cred, detail);
        });
        return changed ? dedupeCredentialsById(next) : prev;
      });
    };
    window.addEventListener(MOVE_OBJECT_EVENT, onObjectMoved as EventListener);
    return () => window.removeEventListener(MOVE_OBJECT_EVENT, onObjectMoved as EventListener);
  }, []);

  // Realtime live updates for credentials
  useEffect(() => {
    const activeUserId = user?.id || user?.$id || (typeof window !== 'undefined' ? (getCurrentUserSnapshot()?.id || getCurrentUserSnapshot()?.$id || '') : '');
    if (!activeUserId) return;
    let unsub: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      try {
        const { LocalEngine } = await import('@/lib/services/LocalEngine');
        const { KYLRIX_CONFIG } = await import('@/lib/data');
        const credsChannel = `databases.${KYLRIX_CONFIG.DATABASES.VAULT}.tables.${KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS}.rows`;

        const cleanup = await LocalEngine.subscribeRealtime(credsChannel, (payload: any) => {
          if (!payload || !payload.$id || cancelled) return;
          const isOwn = !payload.userId || payload.userId === activeUserId;
          const isWorkspaceItem =
            Boolean(activeWorkspace) ||
            payload.isWorkspace === true ||
            Boolean(payload.projectId) ||
            (Array.isArray(payload.tags) && payload.tags.some((t: string) => t.startsWith('workspace:') || t.startsWith('project:')));

          if (!isOwn && !isWorkspaceItem) return;

          const isDeleted = payload.isDeleted === true || payload.isTrash === true;
          if (isDeleted) {
            setAllCredentials(prev => prev.filter(c => c.$id !== payload.$id));
            return;
          }

          setAllCredentials(prev => {
            const idx = prev.findIndex(c => c.$id === payload.$id);
            if (idx >= 0) {
              const updated = [...prev];
              updated[idx] = { ...updated[idx], ...payload };
              return dedupeCredentialsById(updated);
            }
            return dedupeCredentialsById([payload, ...prev]);
          });
        });
        if (cancelled) cleanup();
        else unsub = cleanup;
      } catch {}
    })();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [user?.$id]);

  const { open: openUnifiedDrawer } = useUnifiedDrawer();

  const openDeleteDrawer = useCallback((cred: Credentials) => {
    requireUnlock(() => {
      const displayName = (() => {
        try {
          const { looksEncrypted } = require('@/lib/masterpass-crypto');
          return looksEncrypted(cred?.name) ? 'Secret' : cred?.name || 'Secret';
        } catch {
          return cred?.name || 'Secret';
        }
      })();
      openUnifiedDrawer('delete-confirm', {
        title: `Move "${displayName}" to Trash?`,
        resourceName: 'this secret',
        confirmLabel: 'Move to Trash',
        onConfirm: async () => {
          // 1. Instant local removal
          setAllCredentials((prev) => prev.filter((c) => c.$id !== cred.$id));

          // 2. LocalEngine cache purge + trash cache + event so /trash reflects it instantly
          try {
            const uid = user?.$id || user?.id || 'guest';
            const { LocalEngine } = await import('@/lib/services/LocalEngine');
            for (const key of [
              `vault_credentials_${uid}`,
              `vault_credentials_${uid}_personal`,
              `vault_credentials_${uid}_${activeWorkspace?.isPersonal ? 'personal' : activeWorkspace?.id || 'personal'}`,
              'f_vault_creds',
              `f_vault_creds_${uid}`,
            ]) {
              const cached = await LocalEngine.cacheGet<any[]>(key).catch(() => null);
              if (Array.isArray(cached)) {
                await LocalEngine.cacheSet(key, cached.filter((r: any) => (r?.$id || r?.id) !== cred.$id));
              }
            }
            const trashCacheKey = `trash_all_${uid}`;
            const existingTrash = (await LocalEngine.cacheGet<any[]>(trashCacheKey)) || [];
            const { KYLRIX_CONFIG } = await import('@/lib/data');
            const newTrashItem = {
              id: cred.$id,
              title: displayName,
              type: 'Secret',
              deletedAt: new Date().toISOString(),
              databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
              tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS,
              projectId: (cred as any).projectId || undefined,
              isWorkspace: Boolean((cred as any).isWorkspace || (cred as any).projectId),
            };
            await LocalEngine.cacheSet(trashCacheKey, [newTrashItem, ...existingTrash.filter((t: any) => t.id !== cred.$id)]);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('kylrix:trash-updated', { detail: { item: newTrashItem } }));
            }
          } catch {}

          // 3. Remote trash sync (deleteCredential trashes server-side on first delete)
          try {
            await deleteCredential(cred.$id);
            toast.success('Secret moved to Trash.');
          } catch (err) {
            console.error('[Vault] Remote trash sync failed:', err);
            throw err;
          }
        },
      });
    });
  }, [requireUnlock, openUnifiedDrawer, user?.$id, user?.id, activeWorkspace?.id, activeWorkspace?.isPersonal]);

  const handleTogglePin = async (id: string) => {
    const credential = allCredentials.find((c) => c.$id === id);
    if (!credential || !user?.$id) return;
    const ownerId = credential.userId || user.$id;
    const currentlyPinned = isResourcePinned('credential', id, ownerId, credential.isPinned);
    const isOwner = user.$id === ownerId;

    try {
      const nextPinned = await togglePin({
        resourceType: 'credential',
        resourceId: id,
        ownerId,
        rowIsPinned: credential.isPinned,
        setOwnerRowPin: async (pinned) => {
          const { setCredentialPinned } = await import('@/lib/data');
          await setCredentialPinned(id, pinned);
        }});
      if (isOwner) {
        setAllCredentials((prev) => prev.map((c) => (c.$id === id ? { ...c, isPinned: nextPinned } : c)));
      }
      toast.success(nextPinned ? 'Pinned to top' : 'Unpinned');
    } catch (_error: unknown) {
      if (!isOwner) {
        setLocalPin('credential', id, currentlyPinned);
      }
      toast.error('Failed to toggle pin');
    }
  };

  const handleMasterPassSuccess = useCallback(() => {
    setShowMasterPassDrawer(false);
    void hydrateVaultData();
  }, [hydrateVaultData]);

  // Eagerly pull custom workspace credentials into local state when switching workspaces
  useEffect(() => {
    if (!activeWorkspace || activeWorkspace.isPersonal) return;
    const wsId = activeWorkspace.id;
    let cancelled = false;

    void (async () => {
      try {
        const { ProjectsService } = await import('@/lib/data');
        const tagged = await ProjectsService.listTaggedResources(wsId).catch(() => null);
        if (tagged?.credentials && Array.isArray(tagged.credentials) && tagged.credentials.length > 0 && !cancelled) {
          setAllCredentials((prev) => {
            const byId = new Map(prev.map((c) => [c.$id, c]));
            tagged.credentials.forEach((c: any) => {
              const id = c.$id || c.id;
              if (id) byId.set(id, { ...byId.get(id), ...c, $id: id, projectId: wsId, isWorkspace: true });
            });
            return dedupeCredentialsById(Array.from(byId.values()));
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.id]);

  const sortedCredentials = useMemo(() => {
    return [...dedupeCredentialsById(allCredentials)].sort((a, b) => {
      const aPinned = isResourcePinned('credential', a.$id, a.userId, a.isPinned);
      const bPinned = isResourcePinned('credential', b.$id, b.userId, b.isPinned);
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      const timeA = new Date((a as any).$updatedAt || (a as any).updatedAt || (a as any).$createdAt || (a as any).createdAt || 0).getTime();
      const timeB = new Date((b as any).$updatedAt || (b as any).updatedAt || (b as any).$createdAt || (b as any).createdAt || 0).getTime();
      return timeB - timeA;
    });
  }, [allCredentials, isResourcePinned]);

  const { rows: vaultProjectObjects } = useProjectObjects(activeWorkspace?.isPersonal ? null : activeWorkspace?.id, 'credential');
  const workspaceCredentialIds = useMemo(() => new Set(vaultProjectObjects.map((po) => po.entityId).filter(Boolean)), [vaultProjectObjects]);

  const workspaceScopedCredentials = useMemo(() => {
    if (!activeWorkspace || activeWorkspace.isPersonal) {
      return sortedCredentials.filter(isDefaultWorkspaceObject);
    }
    const wsId = activeWorkspace.id;
    return sortedCredentials.filter((c: any) => {
      const id = c.$id || c.id;
      return (
        (id && workspaceCredentialIds.has(id)) ||
        c.projectId === wsId ||
        c.workspaceId === wsId ||
        c.project_id === wsId
      );
    });
  }, [sortedCredentials, activeWorkspace, workspaceCredentialIds]);

  useEffect(() => {
    if (!merge.active) return;
    syncVaultMergePool(workspaceScopedCredentials);
  }, [merge.active, workspaceScopedCredentials]);

  const vaultGridClass =
    'grid gap-4 items-stretch [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]';

  const refreshCredentials = (force = true) => {
    if (!user?.$id) return;
    void loadAllCredentials(true, null, force);
  };

  const handleCopy = (value: string) => {
    if (!isVaultUnlocked()) {
      requireUnlock(() => {
        void hydrateVaultData().then(() => {
          toast.success('Unlocked — tap copy again');
        });
      });
      return;
    }
    navigator.clipboard.writeText(value);
    toast.success("Copied to clipboard!");
  };

  const { isAuthReady } = useAppwriteVault();

  if (!isAuthReady) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#161412]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen pb-10 bg-[#161412] pt-4 md:pt-8 relative">
      <div 
        className="flex-1 flex flex-col transition-opacity duration-300"
        style={{
          pointerEvents: showMasterPassDrawer ? 'none' : 'auto',
          opacity: showMasterPassDrawer ? 0.3 : 1
        }}
      >
        <MultiSectionContainer panels={['note', 'totp', 'projects']}>
          <div>
            {/* Tab Switcher */}
            <div className="px-4 md:px-12 mb-6 flex items-center justify-between">
              <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 bg-[#000000] border-2 border-white/20 rounded-2xl w-fit select-none shadow-md">
                <button
                  onClick={() => setActiveTab('secrets')}
                  className={`flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                    activeTab === 'secrets'
                      ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                      : 'text-white/70 border-2 border-transparent hover:text-white hover:bg-white/[0.06] hover:border-white/20'
                  }`}
                  title="Secrets"
                  aria-label="Secrets"
                >
                  <Lock size={15} />
                  <span className="hidden sm:inline">Secrets</span>
                </button>
                <button
                  onClick={() => setActiveTab('totp')}
                  className={`flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                    activeTab === 'totp'
                      ? 'bg-[#6366F1] text-white border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.35)]'
                      : 'text-white/60 border-2 border-transparent hover:text-white hover:bg-white/[0.06] hover:border-white/20'
                  }`}
                  title="TOTP"
                  aria-label="TOTP"
                >
                  <KeyRound size={15} />
                  <span className="hidden sm:inline">TOTP</span>
                </button>
              </div>



              <div className="flex items-center gap-2">
                <FlowTabTrigger />
                <HangoutTabTrigger />
              </div>


            </div>

            {activeTab === 'secrets' ? (
              <div>
                {/* Header Section */}
                <div className="px-4 md:px-12">
                  <div className="flex items-center gap-3.5 mb-8">
                    <button 
                      onClick={() => router.back()} 
                      className="p-2 text-white bg-[#000000] border-2 border-white/20 rounded-xl hover:border-white/40 hover:bg-[#1C1A18] transition-colors"
                    >
                      <ArrowLeft size={20} />
                    </button>
                    <h1 className="text-2xl font-black font-clash text-white">
                      Secrets
                    </h1>
                    
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        onClick={handleAdd}
                        className="hidden md:inline-flex items-center gap-2 px-5 py-2.5 bg-[#6366F1] hover:bg-[#5254E8] text-white font-black rounded-xl transition-colors text-xs border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.3)]"
                      >
                        <Plus size={16} />
                        Add Secret
                      </button>

                      <button
                        onClick={() => requireUnlock(() => setShowAuditDrawer(true))}
                        className="p-2 border-2 border-white/20 rounded-xl text-[#10B981] bg-[#000000] hover:border-[#10B981]/50 hover:bg-[#1C1A18] transition-colors"
                        title="Security Check"
                      >
                        <ShieldCheck size={16} />
                      </button>

                      <button
                        onClick={() => setVaultBlurEnabled(!isVaultBlurEnabled)}
                        className={`p-2 border-2 border-white/20 rounded-xl transition-colors ${
                          isVaultBlurEnabled ? 'text-white/40 bg-[#000000]' : 'text-[#6366F1] bg-[#000000] border-[#6366F1]/50'
                        } hover:border-white/40 hover:bg-[#1C1A18]`}
                        title="Toggle secret blur visibility"
                      >
                        {isVaultBlurEnabled ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>

                      <button
                        onClick={openPorter}
                        className="p-2 border-2 border-white/20 rounded-xl text-white/70 bg-[#000000] hover:text-white hover:border-white/40 hover:bg-[#1C1A18] transition-colors"
                        title="Import / Export"
                      >
                        <ArrowUpDown size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Credentials — goals-style desktop grid + pinned section (UI-only) */}
                  <div className="flex flex-col gap-8 w-full max-w-none">
                    {loading ? (
                      <div className={vaultGridClass}>
                        {Array.from({ length: 6 }).map((_, i) => (
                          <CredentialItem key={`skeleton-${i}`} credential={{ $id: `skeleton-${i}`, name: 'Loading...', username: '', type: 'password' } as any} onCopy={() => {}} onEdit={() => {}} onDelete={() => {}} />
                        ))}
                      </div>
                    ) : workspaceScopedCredentials.length === 0 ? (
                      <div className="p-16 text-center rounded-[32px] bg-[#000000] border-2 border-white/20 flex flex-col items-center justify-center shadow-xl">
                        <Lock className="h-12 w-12 text-white/30 mb-4" />
                        <h2 className="text-xl font-black text-white mb-2 font-clash">
                          No Secrets Found
                        </h2>
                        <p className="text-white/60 max-w-xs mx-auto mb-6 text-sm">
                          Your secure vault is empty. Store passwords, logins, or cards safely.
                        </p>
                        <div className="flex items-center gap-3">
                          <button
                            onClick={handleAdd}
                            className="inline-flex items-center gap-2 px-6 h-12 bg-[#6366F1] hover:bg-[#5254E8] text-white font-black rounded-2xl transition-colors border-2 border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.3)]"
                          >
                            <Plus size={18} />
                            Add Secret
                          </button>
                          <button
                            onClick={async () => {
                              try {
                                const { getRxDB } = await import('@/lib/webrtc/RxDBManager');
                                const db = await getRxDB().catch(() => null);
                                if (db && user?.$id) {
                                  await db.cache.findOne(`vault_credentials_${user.$id}`).remove().catch(() => {});
                                }
                              } catch {}
                              void loadAllCredentials(true, null, true);
                            }}
                            className="inline-flex items-center gap-2 px-4 h-12 bg-[#000000] hover:bg-[#1C1A18] text-white/80 hover:text-white border-2 border-white/20 hover:border-white/40 font-bold rounded-2xl text-xs transition-colors"
                          >
                            <RefreshCw size={15} />
                            Sync Remote
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                      <div className={vaultGridClass}>
                        {workspaceScopedCredentials.map((cred: Credentials) => (
                          <CredentialItem
                            key={cred.$id}
                            credential={cred}
                            onCopy={handleCopy}
                            onEdit={() => handleEdit(cred)}
                            onDelete={() => openDeleteDrawer(cred)}
                            onTogglePin={() => handleTogglePin(cred.$id)}
                            isBlurEnabled={isVaultBlurEnabled}
                            isSelectMode={isSelectMode}
                            isSelected={selectedIds.includes(cred.$id)}
                            onToggleSelect={() => toggleSelection(cred.$id)}
                            onShared={(id) => {
                              setAllCredentials(prev =>
                                prev.map(c => c.$id === id ? { ...c, isPublic: true, isGuest: true } : c)
                              );
                            }}
                            onStartMerge={() => handleStartMerge(cred)}
                            mergeMode={merge.active}
                            mergeSelected={merge.selectedIds.includes(cred.$id)}
                            onMergeToggle={() => toggleVaultMergeId(cred.$id)}
                            onClick={() => openCredential(cred)}
                          />
                        ))}
                      </div>
                      {hasMore && (
                        <div className="flex justify-center mt-8">
                          <button
                            onClick={loadMoreCredentials}
                            disabled={loadingMore}
                            className="px-6 py-2.5 rounded-xl bg-[#161412] hover:bg-[#1C1A18] border border-[#1C1A18] text-xs font-bold text-white/80 hover:text-white transition-colors disabled:opacity-50 flex items-center gap-2"
                          >
                            {loadingMore ? (
                              <>
                                <RefreshCw size={14} className="animate-spin text-emerald-500" />
                                Loading older secrets...
                              </>
                            ) : (
                              'Load More Secrets'
                            )}
                          </button>
                        </div>
                      )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <TOTPPageContent isTabMode={true} />
            )}
          </div>
        </MultiSectionContainer>
      </div>

      {showDialog && (
        <CredentialDialog
          open={showDialog}
          onClose={() => {
            setShowDialog(false);
            setDialogPrefill(undefined);
          }}
          initial={editCredential}
          prefill={dialogPrefill}
          defaultType={dialogType}
          onSaved={async (saved: any) => {
            // saved is RAW ciphertext (LocalEngine already mirrored in VaultService).
            // RAM list paint only — never decrypt-then-cacheSet. Dedupe before force refresh.
            if (saved && (saved as any).$id) {
              setAllCredentials((prev) => {
                const id = (saved as any).$id;
                const without = prev.filter((c) => c.$id !== id);
                return dedupeCredentialsById([saved as any, ...without]);
              });
            }
            refreshCredentials(true);
          }}
        />
      )}

      {showMasterPassDrawer && (
        <SudoModal
          isOpen={showMasterPassDrawer}
          app="vault"
          onSuccess={handleMasterPassSuccess}
          onCancel={() => { }}
        />
      )}

      {showAuditDrawer && (
        <VaultAuditDrawer
          open={showAuditDrawer}
          onClose={() => setShowAuditDrawer(false)}
          credentials={workspaceScopedCredentials}
          workspace={activeWorkspace}
        />
      )}

      {merge.active && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-[90] max-h-[76dvh] overflow-y-auto rounded-t-[24px] border-t-2 border-white/20 bg-[#161412] shadow-2xl">
          <VaultMergePanel />
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen bg-[#0A0908]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500" />
        </div>
      }
    >
      <DashboardPageContent />
    </Suspense>
  );
}
