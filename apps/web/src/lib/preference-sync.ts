import { THEME_STORAGE_KEY, applyTheme, readThemeChoice } from './theme'
import {
  PREFERENCES_CHANGE_EVENT,
  PREFERENCES_SYNC_EVENT,
  mergeSyncedPreferences,
  normalizeSyncedPreferences,
  preferencesFromRealtimePayload,
  rememberPreferencePatch,
  rememberSyncedPreferences,
  revisionFromPayload,
} from './preferences'
import type {
  PreferencesChangeDetail,
  PreferencesSnapshot,
  PreferencesSyncEventDetail,
  SyncedPreferences,
} from './preferences'
import { getMyPreferences, updateMyPreferences } from '../server/preferences'

const PENDING_KEY_PREFIX = 'kylrix_preferences_pending:'
const FETCH_THROTTLE_MS = 30_000
const RETRY_BASE_MS = 500
const RETRY_MAX_MS = 10_000

type PendingPreferences = {
  preferences: SyncedPreferences
  at: number
}

const lastAppliedRevision = new Map<string, number>()
const lastFetchAt = new Map<string, number>()
const inFlightFlush = new Map<string, Promise<void>>()
const inFlightFetch = new Map<string, Promise<void>>()
const retryTimers = new Map<string, number>()
const retryAttempts = new Map<string, number>()

function clearFlushRetry(userId: string): void {
  if (typeof window === 'undefined') return
  const timer = retryTimers.get(userId)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    retryTimers.delete(userId)
  }
}

function scheduleFlushRetry(userId: string): void {
  if (typeof window === 'undefined') return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if (retryTimers.has(userId)) return
  const attempt = retryAttempts.get(userId) ?? 0
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(attempt, 4))
  retryAttempts.set(userId, attempt + 1)
  const timer = window.setTimeout(() => {
    retryTimers.delete(userId)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    void flushPendingPreferences(userId)
  }, delay)
  retryTimers.set(userId, timer)
}

function pendingKey(userId: string): string {
  return `${PENDING_KEY_PREFIX}${userId}`
}

function readPending(userId: string): PendingPreferences | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(pendingKey(userId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    const preferences = normalizeSyncedPreferences(record.preferences)
    if (Object.keys(preferences).length === 0) return null
    const at = typeof record.at === 'number' && Number.isFinite(record.at) ? record.at : 0
    return { preferences, at }
  } catch {
    return null
  }
}

function writePending(userId: string, pending: PendingPreferences): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(pendingKey(userId), JSON.stringify(pending))
  } catch {
    /* ignore quota errors */
  }
}

function clearPending(userId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(pendingKey(userId))
  } catch {
    /* ignore */
  }
}

function snapshotRevision(snapshot: PreferencesSnapshot): number {
  if (typeof snapshot.revision === 'number' && Number.isFinite(snapshot.revision)) {
    return snapshot.revision
  }
  const parsed = snapshot.updatedAt ? Date.parse(snapshot.updatedAt) : 0
  return Number.isFinite(parsed) ? parsed : 0
}

function isStaleForUser(userId: string, revision: number): boolean {
  if (revision <= 0) return false
  const applied = lastAppliedRevision.get(userId) ?? 0
  return applied > 0 && revision <= applied
}

function applyThemeFromPreferences(preferences: SyncedPreferences): void {
  const theme = preferences.theme
  if (!theme) return
  if (readThemeChoice() === theme) {
    try {
      if (window.localStorage.getItem(THEME_STORAGE_KEY) !== theme) {
        applyTheme(theme, { persist: true, broadcast: false })
      }
    } catch {
      /* ignore */
    }
    return
  }
  applyTheme(theme, { persist: true, broadcast: false })
}

function applySyncedPreferences(
  preferences: SyncedPreferences,
  meta: { updatedAt: string | null; revision: number | null; source: 'server' | 'realtime' },
): void {
  if (Object.keys(preferences).length === 0) return
  rememberSyncedPreferences(preferences)
  applyThemeFromPreferences(preferences)
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<PreferencesSyncEventDetail>(PREFERENCES_SYNC_EVENT, {
      detail: {
        preferences,
        updatedAt: meta.updatedAt,
        revision: meta.revision,
        source: meta.source,
      },
    }),
  )
}

export function queuePreferencePatch(userId: string, input: unknown): void {
  if (typeof window === 'undefined' || !userId) return
  const patch = normalizeSyncedPreferences(input)
  if (Object.keys(patch).length === 0) return
  rememberPreferencePatch(patch)
  const existing = readPending(userId)
  const merged = existing
    ? mergeSyncedPreferences(existing.preferences, patch)
    : normalizeSyncedPreferences(patch)
  writePending(userId, {
    preferences: merged,
    at: Math.max(Date.now(), existing?.at ?? 0) + (existing ? 1 : 0),
  })
  void flushPendingPreferences(userId)
}

export async function flushPendingPreferences(userId: string): Promise<void> {
  if (typeof window === 'undefined' || !userId) return
  const existing = inFlightFlush.get(userId)
  if (existing) return existing
  const run = (async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      const pending = readPending(userId)
      if (!pending) return
      let snapshot: PreferencesSnapshot | null = null
      try {
        snapshot = await updateMyPreferences({ data: { preferences: pending.preferences } })
      } catch {
        scheduleFlushRetry(userId)
        return
      }
      if (!snapshot) return
      const latest = readPending(userId)
      if (latest && latest.at > pending.at) continue
      clearPending(userId)
      clearFlushRetry(userId)
      retryAttempts.delete(userId)
      const revision = snapshotRevision(snapshot)
      if (revision > 0) lastAppliedRevision.set(userId, revision)
      applySyncedPreferences(snapshot.preferences, {
        updatedAt: snapshot.updatedAt,
        revision: snapshot.revision,
        source: 'server',
      })
      return
    }
  })()
  inFlightFlush.set(userId, run)
  try {
    await run
  } finally {
    inFlightFlush.delete(userId)
  }
  return run
}

export async function syncPreferencesFromServer(userId: string): Promise<void> {
  if (typeof window === 'undefined' || !userId) return
  const existing = inFlightFetch.get(userId)
  if (existing) return existing
  const run = (async () => {
    await flushPendingPreferences(userId)
    if (readPending(userId)) return
    const now = Date.now()
    const last = lastFetchAt.get(userId) ?? 0
    if (now - last < FETCH_THROTTLE_MS) return
    let snapshot: PreferencesSnapshot | null = null
    try {
      snapshot = await getMyPreferences()
    } catch {
      return
    }
    lastFetchAt.set(userId, now)
    if (!snapshot) return
    if (readPending(userId)) return
    const revision = snapshotRevision(snapshot)
    if (isStaleForUser(userId, revision)) return
    if (revision > 0) lastAppliedRevision.set(userId, revision)
    applySyncedPreferences(snapshot.preferences, {
      updatedAt: snapshot.updatedAt,
      revision: snapshot.revision,
      source: 'server',
    })
  })()
  inFlightFetch.set(userId, run)
  try {
    await run
  } finally {
    inFlightFetch.delete(userId)
  }
  return run
}

export function applyRemotePreferences(
  userId: string,
  payload: Record<string, unknown> | null,
): void {
  if (!userId || !payload) return
  if (readPending(userId)) return
  const preferences = preferencesFromRealtimePayload(payload)
  if (!preferences || Object.keys(preferences).length === 0) return
  const revision = revisionFromPayload(payload)
  if (revision !== null) {
    if (isStaleForUser(userId, revision)) return
    lastAppliedRevision.set(userId, revision)
  }
  const updatedAt = typeof payload.updatedAt === 'string' ? payload.updatedAt : null
  applySyncedPreferences(preferences, {
    updatedAt,
    revision,
    source: 'realtime',
  })
}

export function subscribeToLocalPreferenceChanges(userId: string): () => void {
  if (typeof window === 'undefined' || !userId) return () => {}
  const onChange = (event: Event) => {
    const detail = (event as CustomEvent<PreferencesChangeDetail | null>).detail
    if (!detail?.preferences) return
    queuePreferencePatch(userId, detail.preferences)
  }
  window.addEventListener(PREFERENCES_CHANGE_EVENT, onChange)
  return () => window.removeEventListener(PREFERENCES_CHANGE_EVENT, onChange)
}
