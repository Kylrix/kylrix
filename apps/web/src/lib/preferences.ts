import type { ThemeChoice } from './theme'
import type { JsonValue } from './json-value'

export const PREFERENCES_CHANGE_EVENT = 'kylrix:preferences-change'
export const PREFERENCES_SYNC_EVENT = 'kylrix:preferences-synced'
export const SYNCED_USER_PREFS_KEY = 'userPrefs'
export const SYNCED_USER_PREFS_REVISION_KEY = '_userPrefsRevision'
export const ACTIVE_WORKSPACE_PREFERENCE_KEY = 'activeWorkspaceId'
export const GOALS_DONE_COLLAPSED_PREFERENCE_KEY = 'goalsDoneCollapsed'
export const MAX_SYNCED_PREFERENCES_BYTES = 16_384

const KEY_RE = /^[A-Za-z0-9_.-]{1,64}$/
const MAX_DEPTH = 6
const MAX_ENTRIES = 100
const MAX_STRING_LENGTH = 4_000

export type SyncedPreferences = {
  [key: string]: JsonValue
  theme?: ThemeChoice
  activeWorkspaceId?: string | null
}

export type PreferencesChangeDetail = {
  preferences: SyncedPreferences
  at: number
}

export type PreferencesSnapshot = {
  preferences: SyncedPreferences
  updatedAt: string | null
  revision: number | null
}

export type PreferencesSyncEventDetail = {
  preferences: SyncedPreferences
  updatedAt: string | null
  revision: number | null
  source: 'server' | 'realtime'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function isThemePreference(value: unknown): value is ThemeChoice {
  return value === 'system' || value === 'light' || value === 'dark'
}

function sanitizeJsonValue(value: unknown, depth: number): JsonValue {
  if (depth > MAX_DEPTH) return undefined
  if (value === null) return null
  if (typeof value === 'string') return value.slice(0, MAX_STRING_LENGTH)
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ENTRIES)
      .map((entry) => sanitizeJsonValue(entry, depth + 1))
      .filter((entry) => entry !== undefined)
  }
  const record = asRecord(value)
  if (record) {
    const result: Record<string, JsonValue> = {}
    for (const [key, entry] of Object.entries(record).slice(0, MAX_ENTRIES)) {
      if (!KEY_RE.test(key)) continue
      const clean = sanitizeJsonValue(entry, depth + 1)
      if (clean !== undefined) result[key] = clean
    }
    return result
  }
  return undefined
}

export function normalizeSyncedPreferences(raw: unknown): SyncedPreferences {
  const record = asRecord(raw)
  if (!record) return {}
  const result: SyncedPreferences = {}
  for (const [key, value] of Object.entries(record).slice(0, MAX_ENTRIES)) {
    if (!KEY_RE.test(key)) continue
    const clean = sanitizeJsonValue(value, 0)
    if (clean !== undefined) result[key] = clean
  }
  if ('theme' in result && !isThemePreference(result.theme)) delete result.theme
  if (ACTIVE_WORKSPACE_PREFERENCE_KEY in result) {
    const value = result[ACTIVE_WORKSPACE_PREFERENCE_KEY]
    if (value === null) {
      result[ACTIVE_WORKSPACE_PREFERENCE_KEY] = null
    } else if (typeof value === 'string') {
      const trimmed = value.trim().slice(0, 128)
      result[ACTIVE_WORKSPACE_PREFERENCE_KEY] = trimmed || null
    } else {
      delete result[ACTIVE_WORKSPACE_PREFERENCE_KEY]
    }
  }
  if (JSON.stringify(result).length > MAX_SYNCED_PREFERENCES_BYTES) return {}
  return result
}

export function activeWorkspaceIdFromPreferences(
  preferences: SyncedPreferences,
): { present: boolean; id: string | null } {
  if (!Object.prototype.hasOwnProperty.call(preferences, ACTIVE_WORKSPACE_PREFERENCE_KEY)) {
    return { present: false, id: null }
  }
  const value = preferences[ACTIVE_WORKSPACE_PREFERENCE_KEY]
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return { present: true, id: trimmed || null }
  }
  return { present: true, id: null }
}

function mergeObjects(
  base: Record<string, JsonValue>,
  patch: Record<string, JsonValue>,
  depth: number,
): Record<string, JsonValue> {
  const next: Record<string, JsonValue> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    const current = next[key]
    if (depth < MAX_DEPTH && asRecord(current) && asRecord(value)) {
      next[key] = mergeObjects(
        current as Record<string, JsonValue>,
        value as Record<string, JsonValue>,
        depth + 1,
      )
    } else {
      next[key] = value
    }
  }
  return next
}

export function mergeSyncedPreferences(base: unknown, patch: unknown): SyncedPreferences {
  const merged = mergeObjects(
    normalizeSyncedPreferences(base),
    normalizeSyncedPreferences(patch),
    0,
  )
  return normalizeSyncedPreferences(merged)
}

export function preferencesFromRealtimePayload(payload: unknown): SyncedPreferences | null {
  const record = asRecord(payload)
  if (!record) return null
  if ('preferences' in record) return normalizeSyncedPreferences(record.preferences)
  return normalizeSyncedPreferences(record)
}

export function revisionFromPayload(payload: unknown): number | null {
  const record = asRecord(payload)
  if (!record) return null
  const value = record.revision
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

let knownPreferences: SyncedPreferences = {}

export function rememberSyncedPreferences(preferences: SyncedPreferences): void {
  knownPreferences = preferences
}

export function rememberPreferencePatch(patch: SyncedPreferences): void {
  if (Object.keys(patch).length === 0) return
  knownPreferences = mergeSyncedPreferences(knownPreferences, patch)
}

export function knownSyncedPreference(key: string): JsonValue | undefined {
  return knownPreferences[key]
}
