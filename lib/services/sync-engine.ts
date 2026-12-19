'use client';

import { markNotePersistedRemote, markComposePersisted, markComposeDraft } from '@/lib/notes/compose-draft-registry';
import { getLiveNoteForSync, getLiveGoalForSync, getLiveEventForSync } from '@/lib/sync/pending-sync-bridge';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { isDogfoodSafetyActive } from '@/lib/deployment/surface';
import { parseGoalPendingKey, goalPendingKey } from '@/lib/sync/goal-keys';
import { pickGoalAutosavePayload } from '@/lib/goals/pick-goal-autosave-payload';
import {
  upsertVaultItemTurso,
  upsertTotpSecretTurso,
  upsertFormTurso,
  upsertGoalTurso,
  upsertEventTurso,
  upsertNoteTurso,
} from '@/lib/actions/turso-ops';


const pendingById = new Map<string, string>();
const pendingPayloads = new Map<string, any>();
const freshnessChecks = new Map<string, number>();
const statusListeners = new Set<() => void>();
const failedSyncAttempts = new Map<string, { count: number; lastFailedAt: number }>();

let globalIntensity = 0;
let lastKeystrokeTime = 0;
let lastPullAt = 0;
let syncTimeout: NodeJS.Timeout | null = null;
let retryTimeout: NodeJS.Timeout | null = null;
let isSyncing = false;
let isAuthPaused = false;
let flushQueuedDuringSync = false;
let firstPendingTimestamp: number | null = null;
let cycleWaiters: Array<() => void> = [];
let watchdogTimeout: ReturnType<typeof setTimeout> | null = null;

// Every sync cycle used to call /api/auth/get-session, tripling function invocations
// per write. Cache the identity briefly and invalidate it on auth events.
let cachedActiveUserId: { id: string; expiresAt: number } | null = null;
const ACTIVE_USER_CACHE_MS = 60_000;

async function resolveActiveUserId(): Promise<string | null> {
  if (cachedActiveUserId && cachedActiveUserId.expiresAt > Date.now()) {
    return cachedActiveUserId.id;
  }
  try {
    const { authClient } = await import('@/lib/auth/better-auth-client');
    const sessionRes = await authClient.getSession().catch(() => null);
    const id = sessionRes?.data?.user?.id || null;
    if (id) {
      cachedActiveUserId = { id, expiresAt: Date.now() + ACTIVE_USER_CACHE_MS };
    }
    return id;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('kylrix:auth:login', (event: any) => {
    const id = event?.detail?.user?.id;
    if (id) cachedActiveUserId = { id, expiresAt: Date.now() + ACTIVE_USER_CACHE_MS };
    if (isAuthPaused) {
      isAuthPaused = false;
      scheduleDemandFlush({ immediate: true });
    }
  });
  window.addEventListener('kylrix:auth:logout', () => {
    cachedActiveUserId = null;
  });
  window.addEventListener('online', () => {
    scheduleDemandFlush({ immediate: true });
  });
  // Background tabs throttle timers; flush whatever is queued as the page hides.
  window.addEventListener('pagehide', () => {
    if (pendingById.size > 0) scheduleDemandFlush({ immediate: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && pendingById.size > 0) {
      scheduleDemandFlush({ immediate: true });
    }
  });
}

// Coalesce keystrokes into a single server write. Per-keystroke flushes were
// the primary source of Vercel/Turso amplification on the web client — but the
// debounce itself must stay short enough that a save feels instant. A burst of
// typing still collapses into one write; a single edit lands in ~250ms.
const FLUSH_TYPING_DEBOUNCE_MS = 600;
const FLUSH_DISCRETE_MS = 250;
const HARD_CEILING_MS = 4_000;
const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 10_000;
// After this many failed flushes an item is dropped from the queue instead of
// retrying forever; the local draft is preserved and the next edit re-queues it.
const MAX_SYNC_ATTEMPTS = 12;

const activityListeners = new Set<(intensity: number) => void>();

function notifyStatusListeners() {
  statusListeners.forEach((l) => l());
}

function maxFailedAttempts(): number {
  let max = 0;
  failedSyncAttempts.forEach((info) => {
    if (info.count > max) max = info.count;
  });
  return max;
}

function scheduleDemandFlush(opts?: { immediate?: boolean; retry?: boolean; discrete?: boolean; activeEditing?: boolean }) {
  if (typeof window === 'undefined') return;
  if (isAuthPaused) return;
  if (isSyncing) {
    flushQueuedDuringSync = true;
    return;
  }
  if (pendingById.size === 0) {
    if (syncTimeout) clearTimeout(syncTimeout);
    if (retryTimeout) clearTimeout(retryTimeout);
    syncTimeout = null;
    retryTimeout = null;
    return;
  }

  if (opts?.immediate) {
    if (syncTimeout) clearTimeout(syncTimeout);
    if (retryTimeout) clearTimeout(retryTimeout);
    syncTimeout = null;
    retryTimeout = null;
    void autonomicSyncEngine.runCycle();
    return;
  }

  if (opts?.retry) {
    if (retryTimeout) return;
    const backoff = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * Math.pow(1.4, maxFailedAttempts()));
    retryTimeout = setTimeout(() => {
      retryTimeout = null;
      void autonomicSyncEngine.runCycle();
    }, backoff);
    return;
  }

  const now = Date.now();
  const isActivelyEditing = opts?.activeEditing || (now - lastKeystrokeTime < 1500);
  const delay = opts?.discrete ? FLUSH_DISCRETE_MS : (isActivelyEditing ? FLUSH_TYPING_DEBOUNCE_MS : FLUSH_DISCRETE_MS);

  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = setTimeout(() => {
    syncTimeout = null;
    void autonomicSyncEngine.runCycle();
  }, delay);
}

function triggerAutonomicSyncScheduler(opts?: { activeEditing?: boolean; discrete?: boolean }) {
  scheduleDemandFlush(opts);
}

/**
 * Safety net: if a debounce timer is ever lost (background tab timers, a
 * dropped cycle) the queue re-arms itself and force-flushes rather than
 * leaving an item amber for minutes. Failures are excluded so this can never
 * turn a backoff into a retry storm.
 */
function armWatchdog() {
  if (typeof window === 'undefined' || watchdogTimeout) return;
  watchdogTimeout = setTimeout(() => {
    watchdogTimeout = null;
    if (pendingById.size === 0 || isAuthPaused) return;
    const hasFailures = Array.from(failedSyncAttempts.values()).some((info) => info.count > 0);
    if (!hasFailures && !isSyncing) {
      scheduleDemandFlush({ immediate: true });
    }
    armWatchdog();
  }, 5_000);
}

function disarmWatchdogIfIdle() {
  if (pendingById.size === 0 && watchdogTimeout) {
    clearTimeout(watchdogTimeout);
    watchdogTimeout = null;
  }
}

function getRelatedKeys(rawId: string): string[] {
  const clean = String(rawId || '').trim();
  if (!clean) return [];
  if (clean.startsWith('move:')) return [clean];
  const keys = new Set<string>([clean]);
  if (clean.includes(':')) {
    const parts = clean.split(':');
    if (parts[1]) keys.add(parts[1]);
  } else {
    keys.add(`cred:${clean}`);
    keys.add(`totp:${clean}`);
    keys.add(`form:${clean}`);
    keys.add(`event:${clean}`);
    keys.add(goalPendingKey(clean));
  }
  return Array.from(keys);
}

async function flushCredentialPending(
  pendingKey: string,
  credId: string,
  queuedRevision: string,
  db: any,
  activeUserId: string | null
) {
  let payload = pendingPayloads.get(pendingKey) || pendingPayloads.get(credId);

  if (!payload && db) {
    try {
      const doc = await db.cache.findOne(`cred_${credId}`).exec();
      payload = doc?.data || null;
    } catch {
      payload = null;
    }
  }

  if (!payload || !activeUserId) {
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
    return;
  }

  const flushRevision = queuedRevision;

  try {
    let res: any;
    if (typeof window !== 'undefined') {
      const { updateVaultCredential } = await import('@/lib/actions/client-ops');
      res = await updateVaultCredential(credId, { ...payload, id: credId, userId: activeUserId })
        .then(() => ({ success: true }))
        .catch((err: any) => ({ success: false, error: err?.message }));
    } else {
      res = await upsertVaultItemTurso({ ...payload, id: credId, userId: activeUserId });
    }
    if (!res?.success) {
      if (res?.error && (res.error.includes('401') || res.error.toLowerCase().includes('unauthorized'))) {
        console.warn('[sync-engine] Vault mutation unauthenticated (401), canceling pending retry:', credId);
        autonomicSyncEngine.cancelPending(pendingKey);
        autonomicSyncEngine.cancelPending(credId);
        return;
      }
      throw new Error(res?.error || 'upsertVaultItemTurso failed');
    }
    failedSyncAttempts.delete(pendingKey);
    failedSyncAttempts.delete(credId);
    autonomicSyncEngine.ack(pendingKey, flushRevision);
    autonomicSyncEngine.ack(credId, flushRevision);
  } catch (err: any) {
    if (err?.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
      console.warn('[sync-engine] Vault mutation unauthenticated (401), canceling pending retry:', credId);
      autonomicSyncEngine.cancelPending(pendingKey);
      autonomicSyncEngine.cancelPending(credId);
      return;
    }
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

async function flushTotpPending(
  pendingKey: string,
  totpId: string,
  queuedRevision: string,
  db: any,
  activeUserId: string | null
) {
  let payload = pendingPayloads.get(pendingKey) || pendingPayloads.get(totpId);

  if (!payload && db) {
    try {
      const doc = await db.cache.findOne(`totp_${totpId}`).exec();
      payload = doc?.data || null;
    } catch {
      payload = null;
    }
  }

  if (!payload || !activeUserId) {
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
    return;
  }

  const flushRevision = queuedRevision;

  try {
    let res: any;
    if (typeof window !== 'undefined') {
      const { updateVaultTotp } = await import('@/lib/actions/client-ops');
      res = await updateVaultTotp(totpId, { ...payload, id: totpId, userId: activeUserId })
        .then(() => ({ success: true }))
        .catch((err: any) => ({ success: false, error: err?.message }));
    } else {
      res = await upsertTotpSecretTurso({ ...payload, id: totpId, userId: activeUserId });
    }
    if (!res?.success) {
      if (res?.error && (res.error.includes('401') || res.error.toLowerCase().includes('unauthorized'))) {
        console.warn('[sync-engine] TOTP mutation unauthenticated (401), canceling pending retry:', totpId);
        autonomicSyncEngine.cancelPending(pendingKey);
        autonomicSyncEngine.cancelPending(totpId);
        return;
      }
      throw new Error(res?.error || 'upsertTotpSecretTurso failed');
    }
    failedSyncAttempts.delete(pendingKey);
    failedSyncAttempts.delete(totpId);
    autonomicSyncEngine.ack(pendingKey, flushRevision);
    autonomicSyncEngine.ack(totpId, flushRevision);
  } catch (err: any) {
    if (err?.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
      console.warn('[sync-engine] TOTP mutation unauthenticated (401), canceling pending retry:', totpId);
      autonomicSyncEngine.cancelPending(pendingKey);
      autonomicSyncEngine.cancelPending(totpId);
      return;
    }
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

async function flushFormPending(
  pendingKey: string,
  formId: string,
  queuedRevision: string,
  db: any,
  activeUserId: string | null
) {
  let payload = pendingPayloads.get(pendingKey) || pendingPayloads.get(formId);

  if (!payload && db) {
    try {
      const doc = await db.cache.findOne(`form_${formId}`).exec();
      payload = doc?.data || null;
    } catch {
      payload = null;
    }
  }

  if (!payload || !activeUserId) {
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
    return;
  }

  const flushRevision = queuedRevision;

  try {
    const res = await upsertFormTurso({ ...payload, id: formId, userId: activeUserId });
    if (!res?.success) {
      if (res?.error && (res.error.includes('401') || res.error.toLowerCase().includes('unauthorized'))) {
        console.warn('[sync-engine] Form mutation unauthenticated (401), canceling pending retry:', formId);
        autonomicSyncEngine.cancelPending(pendingKey);
        autonomicSyncEngine.cancelPending(formId);
        return;
      }
      throw new Error(res?.error || 'upsertFormTurso failed');
    }
    failedSyncAttempts.delete(pendingKey);
    failedSyncAttempts.delete(formId);
    autonomicSyncEngine.ack(pendingKey, flushRevision);
    autonomicSyncEngine.ack(formId, flushRevision);
  } catch (err: any) {
    if (err?.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
      console.warn('[sync-engine] Form mutation unauthenticated (401), canceling pending retry:', formId);
      autonomicSyncEngine.cancelPending(pendingKey);
      autonomicSyncEngine.cancelPending(formId);
      return;
    }
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

async function flushGoalPending(
  pendingKey: string,
  goalId: string,
  queuedRevision: string,
  db: any,
  activeUserId: string | null
) {
  let payload = pendingPayloads.get(pendingKey) || pendingPayloads.get(goalId) || getLiveGoalForSync(goalId);

  if (!payload && db) {
    try {
      const doc = await db.cache.findOne(`goal_${goalId}`).exec();
      payload = doc?.data || null;
    } catch {
      payload = null;
    }
  }

  if (!payload || !activeUserId) {
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
    return;
  }

  const dataPayload: any = {
    ...pickGoalAutosavePayload(payload),
    userId: activeUserId,
  };
  if (!String(dataPayload.title || '').trim()) {
    dataPayload.title = String(dataPayload.description || '').trim().slice(0, 32) || 'Untitled Goal';
  }

  // Ack with the revision that was queued when this cycle started, not the
  // payload's own timestamp. Hydrated live copies can carry a newer/frozen
  // updatedAt than the queued revision; comparing against it made ack() a no-op
  // and re-flushed the same unchanged goal forever.
  const flushRevision = queuedRevision;

  try {
    const res = await upsertGoalTurso({ ...(dataPayload as any), id: goalId, userId: activeUserId, title: dataPayload.title });
    if (!res?.success) {
      if (res?.error && (res.error.includes('401') || res.error.toLowerCase().includes('unauthorized'))) {
        console.warn('[sync-engine] Goal mutation unauthenticated (401), canceling pending retry:', goalId);
        autonomicSyncEngine.cancelPending(pendingKey);
        autonomicSyncEngine.cancelPending(goalId);
        return;
      }
      throw new Error(res?.error || 'upsertGoalTurso failed');
    }
    failedSyncAttempts.delete(pendingKey);
    failedSyncAttempts.delete(goalId);
    autonomicSyncEngine.ack(pendingKey, flushRevision);
    autonomicSyncEngine.ack(goalId, flushRevision);
  } catch (err: any) {
    if (err?.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
      console.warn('[sync-engine] Goal mutation unauthenticated (401), canceling pending retry:', goalId);
      autonomicSyncEngine.cancelPending(pendingKey);
      autonomicSyncEngine.cancelPending(goalId);
      return;
    }
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

async function flushEventPending(
  pendingKey: string,
  eventId: string,
  queuedRevision: string,
  db: any,
  activeUserId: string | null
) {
  let payload = pendingPayloads.get(pendingKey) || pendingPayloads.get(eventId) || getLiveEventForSync(eventId);

  if (!payload && db) {
    try {
      const doc = await db.cache.findOne(`event_${eventId}`).exec();
      payload = doc?.data || null;
    } catch {
      payload = null;
    }
  }

  if (!payload || !activeUserId) {
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
    return;
  }

  const flushRevision = queuedRevision;

  try {
    const res = await upsertEventTurso({ ...payload, id: eventId, userId: activeUserId });
    if (!res?.success) {
      if (res?.error && (res.error.includes('401') || res.error.toLowerCase().includes('unauthorized'))) {
        console.warn('[sync-engine] Event mutation unauthenticated (401), canceling pending retry:', eventId);
        autonomicSyncEngine.cancelPending(pendingKey);
        autonomicSyncEngine.cancelPending(eventId);
        return;
      }
      throw new Error(res?.error || 'upsertEventTurso failed');
    }
    failedSyncAttempts.delete(pendingKey);
    failedSyncAttempts.delete(eventId);
    autonomicSyncEngine.ack(pendingKey, flushRevision);
    autonomicSyncEngine.ack(eventId, flushRevision);
  } catch (err: any) {
    if (err?.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
      console.warn('[sync-engine] Event mutation unauthenticated (401), canceling pending retry:', eventId);
      autonomicSyncEngine.cancelPending(pendingKey);
      autonomicSyncEngine.cancelPending(eventId);
      return;
    }
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

async function flushNotePending(
  noteId: string,
  queuedRevision: string,
  db: any,
  activeUserId: string | null
) {
  let payload = pendingPayloads.get(noteId) || getLiveNoteForSync(noteId);

  if (!payload && db) {
    try {
      const doc = await db.cache.findOne(`note_${noteId}`).exec();
      payload = doc?.data || null;
    } catch {
      payload = null;
    }
  }

  if (!payload || !activeUserId) {
    const prev = failedSyncAttempts.get(noteId) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(noteId, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
    return;
  }

  const flushRevision = queuedRevision;

  try {
    const res = await upsertNoteTurso({ ...payload, id: noteId, userId: activeUserId });
    if (!res?.success) {
      if (res?.error && (res.error.includes('401') || res.error.toLowerCase().includes('unauthorized'))) {
        console.warn('[sync-engine] Note mutation unauthenticated (401), canceling pending retry:', noteId);
        autonomicSyncEngine.cancelPending(noteId);
        return;
      }
      throw new Error(res?.error || 'upsertNoteTurso failed');
    }
    failedSyncAttempts.delete(noteId);
    autonomicSyncEngine.ack(noteId, flushRevision);
  } catch (err: any) {
    if (err?.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
      console.warn('[sync-engine] Note mutation unauthenticated (401), canceling pending retry:', noteId);
      autonomicSyncEngine.cancelPending(noteId);
      return;
    }
    const prev = failedSyncAttempts.get(noteId) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(noteId, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

async function flushMovePending(
  pendingKey: string,
  queuedRevision: string,
  activeUserId: string | null
) {
  const payload = pendingPayloads.get(pendingKey);
  if (!payload || !payload.entityId || !activeUserId) {
    if (!payload || !payload.entityId) {
      const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
      failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
      notifyStatusListeners();
    }
    return;
  }

  try {
    const { moveObjectToWorkspace } = await import('@/lib/actions/client-ops');
    const res: any = await moveObjectToWorkspace(
      payload.entityKind,
      payload.entityId,
      payload.targetWorkspaceId ?? null,
    );
    if (!res?.success) {
      const errorText = String(res?.error || '');
      if (errorText.includes('401') || errorText.toLowerCase().includes('unauthorized')) {
        console.warn('[sync-engine] Workspace move unauthenticated (401), canceling pending retry:', pendingKey);
        autonomicSyncEngine.cancelPending(pendingKey);
        return;
      }
      throw new Error(errorText || 'moveObjectToWorkspace failed');
    }
    failedSyncAttempts.delete(pendingKey);
    autonomicSyncEngine.ack(pendingKey, queuedRevision);
  } catch (err: any) {
    const message = String(err?.message || '');
    if (message.includes('401') || message.toLowerCase().includes('unauthorized')) {
      console.warn('[sync-engine] Workspace move unauthenticated (401), canceling pending retry:', pendingKey);
      autonomicSyncEngine.cancelPending(pendingKey);
      return;
    }
    const prev = failedSyncAttempts.get(pendingKey) || { count: 0, lastFailedAt: 0 };
    failedSyncAttempts.set(pendingKey, { count: prev.count + 1, lastFailedAt: Date.now() });
    notifyStatusListeners();
  }
}

/**
 * Live flow triggers: every client write funnels through markPending, so this
 * single hook lets installed flows react to note/goal/form/event/vault edits
 * instantly (no polling, no reload). The first sighting of an id is "created".
 */
const seenFlowEntityIds = new Set<string>();

function emitFlowObjectEvent(key: string, payload: any): void {
  if (typeof window === 'undefined' || !payload) return;
  if (key.startsWith('move:')) return;
  let kind = 'note';
  let entityId = key;
  if (key.startsWith('cred:')) {
    kind = 'vault';
    entityId = key.slice(5);
  } else if (key.startsWith('totp:')) {
    kind = 'totp';
    entityId = key.slice(5);
  } else if (key.startsWith('form:')) {
    kind = 'form';
    entityId = key.slice(5);
  } else if (key.startsWith('event:')) {
    kind = 'event';
    entityId = key.slice(6);
  } else if (key.startsWith('tag:')) {
    kind = 'tag';
    entityId = key.slice(4);
  } else {
    const goalKey = parseGoalPendingKey(key);
    if (goalKey) {
      kind = 'goal';
      entityId = String((payload.id || payload.$id || key.split(':').pop()) ?? key);
    }
  }

  const entityKey = `${kind}:${entityId}`;
  const action = seenFlowEntityIds.has(entityKey) ? 'updated' : 'created';
  if (!seenFlowEntityIds.has(entityKey)) {
    if (seenFlowEntityIds.size > 4000) seenFlowEntityIds.clear();
    seenFlowEntityIds.add(entityKey);
  }

  window.dispatchEvent(
    new CustomEvent('kylrix:flow-object-event', {
      detail: {
        type: `${kind}.${action}`,
        kind,
        id: entityId,
        row: payload,
        workspaceId: payload.projectId || payload.workspaceId || null,
      },
    })
  );
}

export const autonomicSyncEngine = {
  subscribeToActivity(callback: (intensity: number) => void) {
    activityListeners.add(callback);
    return () => {
      activityListeners.delete(callback);
    };
  },

  getActivityIntensity() {
    return globalIntensity;
  },

  nudge(discrete = false) {
    scheduleDemandFlush(discrete ? { discrete: true } : {});
  },

  flushImmediately() {
    scheduleDemandFlush({ immediate: true });
  },

  getLastPullAt() {
    return lastPullAt;
  },

  markPullComplete(at = Date.now()) {
    lastPullAt = at;
  },

  requestObjectFreshness(
    kind: string,
    id?: string,
    onRefreshed?: (item: any) => void,
    opts?: { force?: boolean }
  ) {
    if (typeof window === 'undefined') return;
    const cleanId = String(id || '').trim();
    const cacheKey = `${kind}:${cleanId}`;
    const now = Date.now();
    const FRESHNESS_WINDOW_MS = 30_000; // 30 seconds freshness window

    const lastCheck = freshnessChecks.get(cacheKey) || 0;
    if (!opts?.force && now - lastCheck < FRESHNESS_WINDOW_MS) {
      return;
    }
    freshnessChecks.set(cacheKey, now);

    // Non-blocking background fetch and compare
    void (async () => {
      try {
        let activeUserId: string | null = null;
        try {
          activeUserId = await resolveActiveUserId();
        } catch {}

        if (kind === 'note' && cleanId) {
          const { getNoteTurso } = await import('@/lib/actions/turso-ops');
          const res = await getNoteTurso(cleanId);
          if (res?.success && res?.row) {
            const remote = res.row;
            const local = await LocalEngine.cacheGet<any>(`note_${cleanId}`);
            const remoteTime = new Date(remote.updatedAt || remote.createdAt || 0).getTime();
            const localTime = new Date(local?.updatedAt || local?.$updatedAt || 0).getTime();
            if (remoteTime > localTime || !local) {
              const shaped = { ...local, ...remote, $id: remote.id || cleanId };
              await LocalEngine.cacheSet(`note_${cleanId}`, shaped);
              LocalEngine.snapshotBaseline(cleanId, shaped);
              window.dispatchEvent(new CustomEvent('kylrix:live-note-saved', { detail: { note: shaped } }));
              if (onRefreshed) onRefreshed(shaped);
            }
          }
        } else if (kind === 'goal' && cleanId) {
          const { listGoalsTurso } = await import('@/lib/actions/turso-ops');
          if (activeUserId) {
            const res = await listGoalsTurso(activeUserId);
            if (res?.success && Array.isArray(res.rows)) {
              const remote = res.rows.find((r: any) => r.id === cleanId || r.$id === cleanId);
              if (remote) {
                const local = await LocalEngine.cacheGet<any>(`goal_${cleanId}`);
                const remoteTime = new Date(remote.updatedAt || remote.createdAt || 0).getTime();
                const localTime = new Date(local?.updatedAt || local?.$updatedAt || 0).getTime();
                if (remoteTime > localTime || !local) {
                  const shaped = { ...local, ...remote, id: remote.id || cleanId };
                  await LocalEngine.cacheSet(`goal_${cleanId}`, shaped);
                  LocalEngine.snapshotBaseline(cleanId, shaped);
                  window.dispatchEvent(new CustomEvent('kylrix:live-task-saved', { detail: { task: shaped } }));
                  if (onRefreshed) onRefreshed(shaped);
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn(`[SyncEngine] requestObjectFreshness error for ${kind}:${cleanId}:`, err);
      }
    })();
  },

  subscribe(listener: () => void) {
    statusListeners.add(listener);
    return () => {
      statusListeners.delete(listener);
    };
  },

  markPending(
    noteId: string,
    revision?: string | null,
    payload?: any,
    opts?: { force?: boolean; discrete?: boolean }
  ) {
    const rawId = String(noteId || '').trim();
    if (!rawId) return;
    const rev = String(revision || Date.now()).trim() || String(Date.now());

    let id = rawId;
    if (!parseGoalPendingKey(rawId) && !rawId.includes(':') && getLiveGoalForSync(rawId)) {
      id = goalPendingKey(rawId);
    }

    if (pendingById.size === 0) {
      firstPendingTimestamp = Date.now();
    }

    pendingById.set(id, rev);
    if (payload) {
      pendingPayloads.set(id, payload);
      if (!rawId.startsWith('move:')) {
        pendingPayloads.set(rawId, payload);
        if (rawId.includes(':')) {
          const unPrefixed = rawId.split(':')[1];
          if (unPrefixed) pendingPayloads.set(unPrefixed, payload);
        }
      }
    }

    if (!parseGoalPendingKey(id) && !id.includes(':')) {
      markComposeDraft(id);
    }
    notifyStatusListeners();
    armWatchdog();

    if (payload) {
      try {
        emitFlowObjectEvent(id, payload);
      } catch {}
    }

    const duration = Date.now() - (firstPendingTimestamp || Date.now());
    if (opts?.force) {
      firstPendingTimestamp = Date.now();
      scheduleDemandFlush({ immediate: true });
    } else if (duration >= HARD_CEILING_MS) {
      // Safety write for very long uninterrupted typing: at most once per 15s,
      // far below the old per-keystroke ceiling.
      firstPendingTimestamp = Date.now();
      scheduleDemandFlush({ immediate: true });
    } else {
      triggerAutonomicSyncScheduler({ activeEditing: !opts?.discrete, discrete: opts?.discrete });
    }
  },

  isPending(noteId?: string | null) {
    const id = String(noteId || '').trim();
    if (!id) return false;
    if (id.startsWith('live-') || id.startsWith('thread-')) return true;
    if (pendingById.has(id)) return true;
    if (pendingById.has(`cred:${id}`)) return true;
    if (pendingById.has(`totp:${id}`)) return true;
    if (pendingById.has(`form:${id}`)) return true;
    if (pendingById.has(`event:${id}`)) return true;
    if (pendingById.has(`tag:${id}`)) return true;
    return pendingById.has(goalPendingKey(id));
  },

  listPendingIds(): string[] {
    return Array.from(pendingById.keys());
  },

  ack(noteId: string, flushedRevision?: string | null) {
    const id = String(noteId || '').trim();
    if (!id) return;
    const queued = pendingById.get(id);
    const flushed = String(flushedRevision || '').trim();
    if (flushed && queued && queued !== flushed) {
      notifyStatusListeners();
      return;
    }
    const cleanPayload = pendingPayloads.get(id) || (parseGoalPendingKey(id) ? pendingPayloads.get(parseGoalPendingKey(id)!) : null);

    const related = getRelatedKeys(id);
    for (const k of related) {
      pendingById.delete(k);
      pendingPayloads.delete(k);
      failedSyncAttempts.delete(k);
    }

    if (cleanPayload) {
      for (const k of related) {
        LocalEngine.snapshotBaseline(k, cleanPayload);
      }
    }
    if (!parseGoalPendingKey(id) && !id.includes(':')) {
      markComposePersisted(id);
      markNotePersistedRemote(id);
    }
    if (pendingById.size === 0) {
      firstPendingTimestamp = null;
    }
    disarmWatchdogIfIdle();
    notifyStatusListeners();
  },

  markConfirmed(noteOrResourceId: string) {
    const id = String(noteOrResourceId || '').trim();
    if (!id) return;
    this.ack(id);
    this.cancelPending(id);
  },

  cancelPending(noteOrGoalId: string) {
    const id = String(noteOrGoalId || '').trim();
    if (!id) return;
    const related = getRelatedKeys(id);
    for (const k of related) {
      pendingById.delete(k);
      pendingPayloads.delete(k);
      failedSyncAttempts.delete(k);
      LocalEngine.clearBaseline(k);
    }
    if (!parseGoalPendingKey(id) && !id.includes(':')) {
      markComposePersisted(id);
      markNotePersistedRemote(id);
    }
    if (pendingById.size === 0) {
      firstPendingTimestamp = null;
    }
    disarmWatchdogIfIdle();
    notifyStatusListeners();
  },

  async runCycle() {
    if (isAuthPaused || isDogfoodSafetyActive()) return;
    if (isSyncing) {
      // Resolve to the in-flight cycle instead of returning a no-op promise;
      // callers that need a durable write (e.g. share publish) can now await it.
      flushQueuedDuringSync = true;
      await new Promise<void>((resolve) => cycleWaiters.push(resolve));
      return;
    }
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    if (pendingById.size === 0) return;

    isSyncing = true;

    try {
      let activeUserId: string | null = null;
      if (typeof window !== 'undefined') {
        activeUserId = await resolveActiveUserId();
      }

      if (!activeUserId) return;

      const { getRxDB } = await import('@/lib/webrtc/RxDBManager');
      const db = await getRxDB().catch(() => null);

      const pendingIds = Array.from(pendingById.keys());
      // Bolt: Flush pending items concurrently with Promise.all to avoid sequential network latency
      await Promise.all(
        pendingIds.map(async (pendingId) => {
          const queuedRevision = pendingById.get(pendingId) || '';
          try {
            if (pendingId.startsWith('move:')) {
              await flushMovePending(pendingId, queuedRevision, activeUserId);
            } else if (pendingId.startsWith('cred:')) {
              const rawId = pendingId.replace(/^cred:/, '');
              await flushCredentialPending(pendingId, rawId, queuedRevision, db, activeUserId);
            } else if (pendingId.startsWith('totp:')) {
              const rawId = pendingId.replace(/^totp:/, '');
              await flushTotpPending(pendingId, rawId, queuedRevision, db, activeUserId);
            } else if (pendingId.startsWith('form:')) {
              const rawId = pendingId.replace(/^form:/, '');
              await flushFormPending(pendingId, rawId, queuedRevision, db, activeUserId);
            } else if (pendingId.startsWith('event:')) {
              const rawEventId = pendingId.replace(/^event:/, '');
              await flushEventPending(pendingId, rawEventId, queuedRevision, db, activeUserId);
            } else {
              const goalId = parseGoalPendingKey(pendingId);
              if (goalId) {
                await flushGoalPending(pendingId, goalId, queuedRevision, db, activeUserId);
              } else {
                await flushNotePending(pendingId, queuedRevision, db, activeUserId);
              }
            }
          } catch {}
        })
      );
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403 || String(err?.message || '').includes('401') || String(err?.message || '').toLowerCase().includes('unauthorized')) {
        console.warn('[SyncEngine] Auth failure during flush — pausing retry cycle to prevent log spam.');
        isAuthPaused = true;
        isSyncing = false;
        return;
      }
    } finally {
      isSyncing = false;
      if (!isAuthPaused) {
        // Terminal handling: stop retrying forever. Leaving a permanently failing item in
        // the queue caused an infinite retry storm against Vercel/Turso.
        for (const [key, info] of Array.from(failedSyncAttempts.entries())) {
          if (info.count >= MAX_SYNC_ATTEMPTS && pendingById.has(key)) {
            console.warn(`[SyncEngine] Dropping pending item after ${info.count} failed attempts: ${key}`);
            autonomicSyncEngine.cancelPending(key);
          }
        }
        const hasFlushable = pendingById.size > 0;
        if (!hasFlushable) {
          firstPendingTimestamp = null;
        }
        if (hasFlushable) {
          const hasFailures = Array.from(failedSyncAttempts.values()).some((info) => info.count > 0);
          if (hasFailures) {
            scheduleDemandFlush({ retry: true });
          } else if (flushQueuedDuringSync) {
            triggerAutonomicSyncScheduler();
          }
        }
      }
      flushQueuedDuringSync = false;
      const waiters = cycleWaiters;
      cycleWaiters = [];
      for (const resolve of waiters) resolve();
    }
  },
};
