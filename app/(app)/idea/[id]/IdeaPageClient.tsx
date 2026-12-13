'use client';

/**
 * IdeaPageClient — Smart permission-aware wrapper for /idea/[id]
 *
 * Access resolution (server-authoritative, not gameable client-side):
 *   owner           → full NoteDetailSidebar (edit/delete/share)
 *   write-collab    → NoteDetailSidebar, readOnly=false, no delete/share-toggle
 *   read-collab     → NoteDetailSidebar, readOnly=true (preview only)
 *   guest           → note.isGuest=true; NoteDetailSidebar readOnly=true
 *   public          → note.isPublic=true; NoteDetailSidebar readOnly=true
 *   none            → Beautiful no-access screen
 */

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth/AuthContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useDataNexus } from '@/context/DataNexusContext';
import { NoteDetailSidebar, NoteAccessRole } from '@/components/ui/NoteDetailSidebar';
import { SharedWorkspaceBar } from '@/components/common/SharedWorkspaceBar';
import type { Notes } from '@/lib/data';
import {
  realtime,
  KYLRIX_DATABASE_ID,
  isNoteEditableByAnyone} from '@/lib/data';
import { KYLRIX_CONFIG } from '@/lib/data';
import { resolveResourceOwnerId } from '@/lib/utils/resource-ids';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { decryptThreadData } from '@/lib/encryption/thread-crypto';
import { Lock, ArrowLeft, LogIn, Globe, AlertTriangle } from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────────────────────

interface IdeaPageClientProps {
  noteId: string;
  decryptionKey?: string;
  initialNote?: Notes | null;
}

type AccessResult =
  | { role: 'owner' | 'write-collab' | 'read-collab' | 'guest' | 'public'; note: Notes }
  | { role: 'none'; reason: 'not-found' | 'no-access' | 'expired' }
  | { role: 'loading' };

// ─── Helpers ─────────────────────────────────────────────────────────────────



function parseNoteMeta(note: Notes) {
  try {
    return JSON.parse(note.metadata || '{}');
  } catch {
    return {};
  }
}

async function decryptNoteIfNeeded(note: Notes, key?: string): Promise<Notes> {
  const meta = parseNoteMeta(note);
  const isT4 = meta.isEncrypted && meta.encryptionVersion === 'T4';
  // Lock state = non-empty dek column (same rule as vault)
  const isLocked = !!note.dek && !meta.clientDecrypted;
  const isthread = !!meta.isthread;

  if (!isT4 && !isLocked && !isthread) return note;
  if (!key) {
    if (isLocked || isT4 || isthread) {
      throw new Error('This idea is encrypted and requires a decryption key.');
    }
    return note;
  }

  // URL keys are URL-safe base64 (vault / lock DEK style)
  const normalized = key.replace(/-/g, '+').replace(/_/g, '/');
  const pad = (4 - (normalized.length % 4)) % 4;
  const keyBuffer = ecosystemSecurity.decodeBase64(normalized + '='.repeat(pad));
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBuffer as BufferSource,
    { name: 'AES-GCM', length: 256 },
    true,
    ['decrypt']
  );

  if (isLocked) {
    const titleSource = meta.encryptedTitle || note.title || '';
    return {
      ...note,
      title: await ecosystemSecurity.decryptWithKey(titleSource, cryptoKey),
      content: await ecosystemSecurity.decryptWithKey(note.content || '', cryptoKey),
      metadata: JSON.stringify({ ...meta, clientDecrypted: true }),
    };
  }

  if (isT4) {
    return {
      ...note,
      title: await ecosystemSecurity.decryptWithKey(meta.encryptedTitle || note.title || '', cryptoKey),
      content: await ecosystemSecurity.decryptWithKey(note.content || '', cryptoKey),
      metadata: JSON.stringify({ ...meta, clientDecrypted: true })};
  }

  return {
    ...note,
    title: await decryptThreadData(note.title || '', key),
    content: await decryptThreadData(note.content || '', key),
    metadata: JSON.stringify({ ...meta, clientDecrypted: true })};
}

function resolveCollaboratorRole(note: Notes, userId: string): 'write-collab' | 'read-collab' | null {
  const collabs = Array.isArray(note.collaborators) ? note.collaborators : [];
  for (const c of collabs) {
    try {
      const parsed = typeof c === 'string' ? JSON.parse(c) : c;
      if (parsed?.userId === userId) {
        return parsed?.permission === 'write' ? 'write-collab' : 'read-collab';
      }
    } catch {}
  }
  return null;
}

function computeRole(note: Notes, userId?: string): NoteAccessRole | 'none' {
  const ownerId = resolveResourceOwnerId(note as Record<string, unknown>);

  // Owner
  if (userId && ownerId && userId === ownerId) return 'owner';

  // Collaborator
  if (userId) {
    const collabRole = resolveCollaboratorRole(note, userId);
    if (collabRole) return collabRole;
  }

  // Legacy editableByAnyone → treat as write-collab if authenticated
  if (userId && isNoteEditableByAnyone(note)) return 'write-collab';

  // Guest access (any authenticated user allowed if isGuest=true)
  if ((note as any).isGuest === true) return 'guest';

  // Public access
  if (note.isPublic === true) return 'public';

  return 'none';
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function IdeaPageClient({ noteId, decryptionKey, initialNote }: IdeaPageClientProps) {
  const router = useRouter();
  const { open: openDrawer } = useUnifiedDrawer();
  const { user, isAuthenticated } = useAuth();
  const { setCachedData, invalidate } = useDataNexus();

  const [access, setAccess] = useState<AccessResult>(() => {
    if (initialNote) {
      const role = computeRole(initialNote, user?.$id);
      if (role !== 'none') {
        return { role: role as any, note: initialNote };
      }
    }
    return { role: 'loading' };
  });
  const [_isRefreshing, _setIsRefreshing] = useState(false);

  const CACHE_KEY = useMemo(() => `idea_page_note_${noteId}`, [noteId]);

  // Decrypt initialNote on mount if key is available
  useEffect(() => {
    let cancelled = false;
    if (initialNote && decryptionKey) {
      void (async () => {
        try {
          const decrypted = await decryptNoteIfNeeded(initialNote, decryptionKey);
          if (!cancelled) {
            const role = computeRole(decrypted, user?.$id);
            if (role !== 'none') {
              setAccess({ role: role as any, note: decrypted });
            }
          }
        } catch {}
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [initialNote, decryptionKey, user?.$id]);

  // ── Permission Resolution ─────────────────────────────────────────────────
  const resolveAccess = useCallback(async (forceRefresh = false): Promise<void> => {
    try {
      const { SharedOfflineSubstrate } = await import('@/lib/share/shared-offline-substrate');

      await SharedOfflineSubstrate.syncSharedRoute<Notes>({
        kind: 'note',
        id: noteId,
        currentUserId: user?.$id,
        initialData: forceRefresh ? null : initialNote,
        onLocalHit: async (cachedRaw) => {
          try {
            const decrypted = await decryptNoteIfNeeded(cachedRaw, decryptionKey);
            const role = computeRole(decrypted, user?.$id);
            if (role !== 'none') {
              setAccess({ role: role as any, note: decrypted });
            }
          } catch {
            // Encrypted without a usable key: still show the locked shell instead of spinning.
            const role = computeRole(cachedRaw, user?.$id);
            if (role !== 'none') {
              setAccess({ role: role as any, note: cachedRaw });
            }
          }
        },
        fetchRemote: async () => {
          const { getSharedNoteData } = await import('@/lib/actions/client-ops');
          return await getSharedNoteData(noteId);
        },
        isAccessibleRemote: (raw, uid) => {
          const meta = parseNoteMeta(raw);
          if (meta.isthread && meta.expiresAt && new Date(meta.expiresAt) < new Date()) {
            return false;
          }
          const role = computeRole(raw, uid);
          return role !== 'none';
        },
        onRemoteSuccess: async (raw) => {
          let note: Notes;
          try {
            note = await decryptNoteIfNeeded(raw, decryptionKey);
          } catch {
            note = raw;
          }
          const role = computeRole(note, user?.$id);
          if (role === 'none') {
            await SharedOfflineSubstrate.evictShared('note', noteId);
            setAccess({ role: 'none', reason: 'no-access' });
            return;
          }
          setCachedData(CACHE_KEY, note, 1000 * 60 * 30);
          setAccess({ role: role as any, note });
        },
        onAccessRevoked: (reason) => {
          setAccess({ role: 'none', reason });
        },
      });
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('not found') || msg.includes('404')) {
        setAccess({ role: 'none', reason: 'not-found' });
      } else {
        setAccess({ role: 'none', reason: 'no-access' });
      }
    }
  }, [user?.$id, noteId, decryptionKey, CACHE_KEY, setCachedData, initialNote]);

  useEffect(() => {
    resolveAccess();
  }, [resolveAccess]);

  // Realtime subscription — updates note when modified by owner/collab
  useEffect(() => {
    if (!noteId) return;
    if (access.role === 'loading' || access.role === 'none') return;

    const channels = [
      `ideas:${noteId}`,
      `notes:${noteId}`,
      `doc:${noteId}`,
      `row:${noteId}`,
      'ideas',
      'notes',
      `databases.turso.collections.ideas.documents.${noteId}`,
      `databases.${KYLRIX_DATABASE_ID}.collections.${KYLRIX_CONFIG.TABLES.NOTE.NOTES}.documents.${noteId}`,
      `databases.${KYLRIX_DATABASE_ID}.tables.${KYLRIX_CONFIG.TABLES.NOTE.NOTES}.rows.${noteId}`
    ];
    const sub = realtime.subscribe(channels, (response: any) => {
      const payload = response.payload as Notes;
      const targetId = payload?.$id || payload?.id;
      if (targetId && targetId !== noteId) return;

      const isDelete = response.events?.some((e: string) => e.endsWith('.delete'));

      if (isDelete || (payload as any)?.isTrash === true || (payload as any)?.isDeleted === true) {
        setAccess({ role: 'none', reason: 'not-found' });
        invalidate(CACHE_KEY);
        void import('@/lib/share/shared-offline-substrate').then(({ SharedOfflineSubstrate }) => {
          void SharedOfflineSubstrate.evictShared('note', noteId);
        });
        return;
      }

      if (payload && (payload.title !== undefined || payload.content !== undefined)) {
        void (async () => {
          try {
            const note = await decryptNoteIfNeeded(payload, decryptionKey);
            const role = computeRole(note, user?.$id);
            if (role !== 'none') {
              setAccess({ role: role as any, note });
            }
          } catch {}
        })();
      }

      // Live update event received: re-trigger authoritative remote access resolution
      void resolveAccess(true);
    });

    return () => {
      if (typeof sub === 'function') (sub as any)();
      else if (sub && typeof (sub as any).unsubscribe === 'function') (sub as any).unsubscribe();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, access.role, CACHE_KEY]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleNoteUpdate = useCallback((updated: Notes) => {
    setAccess((prev) => {
      if (prev.role === 'loading' || prev.role === 'none') return prev;
      return { role: prev.role, note: updated };
    });
    setCachedData(CACHE_KEY, updated);
  }, [CACHE_KEY, setCachedData]);

  const handleNoteDelete = useCallback((_noteId: string) => {
    router.push('/app');
  }, [router]);

  const handleBack = useCallback(() => {
    if (window.history.length > 2) router.back();
    else router.push('/app');
  }, [router]);

  // ── Render states ─────────────────────────────────────────────────────────

  // Loading
  if (access.role === 'loading') {
    return (
      <div className="min-h-screen bg-[#161412] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-full border-2 border-[#6366F1]/30 border-t-[#6366F1] animate-spin" />
          <p className="text-white/40 text-sm font-semibold">Loading idea…</p>
        </div>
      </div>
    );
  }

  // No access
  if (access.role === 'none') {
    const isExpired = (access as any).reason === 'expired';
    const isNotFound = (access as any).reason === 'not-found';
    const needsLogin = !isAuthenticated && !isExpired && !isNotFound;

    return (
      <div className="min-h-screen bg-[#161412] flex items-center justify-center px-6">
        <div className="max-w-md w-full text-center space-y-8">
          {/* Icon */}
          <div className="relative mx-auto w-20 h-20">
            <div className="absolute inset-0 bg-[#6366F1]/10 rounded-2xl blur-xl" />
            <div className="relative w-20 h-20 rounded-2xl bg-[#161412] border border-white/8 flex items-center justify-center">
              {isExpired ? (
                <AlertTriangle className="w-8 h-8 text-amber-400/70" />
              ) : isNotFound ? (
                <Globe className="w-8 h-8 text-white/30" />
              ) : (
                <Lock className="w-8 h-8 text-[#6366F1]/60" />
              )}
            </div>
          </div>

          {/* Text */}
          <div className="space-y-2">
            <h1 className="text-white text-2xl font-black tracking-tight font-clash">
              {isExpired
                ? 'Idea has expired'
                : isNotFound
                ? 'Idea not found'
                : 'Access restricted'}
            </h1>
            <p className="text-white/45 text-sm font-semibold leading-relaxed">
              {isExpired
                ? 'This temporary note is no longer available. It was set to expire automatically.'
                : isNotFound
                ? "This idea doesn't exist or has been deleted by the owner."
                : needsLogin
                ? 'This idea is private. Sign in to check if you have access.'
                : "You don't have permission to view this note. Ask the owner to share it with you."}
            </p>
          </div>

          {/* CTA */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={handleBack}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 border border-white/8 text-white/70 hover:text-white hover:bg-white/10 text-sm font-bold transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Go back
            </button>
            {needsLogin && (
              <button
                onClick={() => {
                  openDrawer('login', {
                    title: 'Sign In to Access Idea',
                    subtitle: 'Log in or create an account to view this private idea.',
                  });
                }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#6366F1]/90 text-white text-sm font-bold transition-all cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Sign in
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Access granted — determine readOnly
  const { role, note } = access;
  const isReadOnly = role === 'read-collab' || role === 'guest' || role === 'public';
  const showDelete = role === 'owner';
  const showExpand = false; // page layout — no expand button needed

  return (
    <div className="min-h-screen bg-[#161412]">
      <div className="mx-auto flex min-h-screen w-full max-w-[1000px] flex-col px-3 pb-12 pt-4 sm:px-6 sm:pt-6 lg:px-8">
        <div className="sticky top-3 z-30">
          <SharedWorkspaceBar
            objectType="idea"
            itemData={{
              title: note.title || 'Untitled Idea',
              content: note.content || '',
              id: note.$id || note.id,
              rawJson: note,
            }}
          />
        </div>
        <NoteDetailSidebar
          note={note}
          onUpdate={handleNoteUpdate}
          onDelete={handleNoteDelete}
          onBack={handleBack}
          layout="page"
          showExpandButton={showExpand}
          showHeaderDeleteButton={showDelete}
          readOnly={isReadOnly}
          accessRole={role}
          decryptionKey={decryptionKey}
        />
      </div>
    </div>
  );
}
