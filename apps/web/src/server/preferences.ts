import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { userSettings } from './db/schema'
import { broadcastRealtimeEvent } from './realtime'
import {
  SYNCED_USER_PREFS_KEY,
  SYNCED_USER_PREFS_REVISION_KEY,
  isThemePreference,
  mergeSyncedPreferences,
  normalizeSyncedPreferences,
} from '../lib/preferences'
import type { PreferencesSnapshot, SyncedPreferences } from '../lib/preferences'

function parsePreferencesRecord(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as Record<string, unknown>
  } catch {
    return {}
  }
}

function readRevision(record: Record<string, unknown>): number | null {
  const value = record[SYNCED_USER_PREFS_REVISION_KEY]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readSyncedPreferences(
  outer: Record<string, unknown>,
  fallbackTheme: string | null,
): SyncedPreferences {
  const synced = normalizeSyncedPreferences(outer[SYNCED_USER_PREFS_KEY])
  if (!synced.theme && isThemePreference(fallbackTheme)) synced.theme = fallbackTheme
  return synced
}

export async function getPreferencesForUser(userId: string): Promise<PreferencesSnapshot> {
  const row = (
    await db
      .select({
        preferences: userSettings.preferences,
        theme: userSettings.theme,
        updatedAt: userSettings.updatedAt,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1)
  ).at(0)
  if (!row) return { preferences: {}, updatedAt: null, revision: null }
  const outer = parsePreferencesRecord(row.preferences)
  return {
    preferences: readSyncedPreferences(outer, row.theme ?? null),
    updatedAt: row.updatedAt,
    revision: readRevision(outer),
  }
}

export async function updatePreferencesForUser(
  userId: string,
  patchInput: unknown,
): Promise<PreferencesSnapshot> {
  const patch = normalizeSyncedPreferences(patchInput)
  if (Object.keys(patch).length === 0) return getPreferencesForUser(userId)

  const now = new Date().toISOString()
  const row = (
    await db
      .select({
        preferences: userSettings.preferences,
        theme: userSettings.theme,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1)
  ).at(0)
  const outer = parsePreferencesRecord(row?.preferences)
  const currentSynced = readSyncedPreferences(outer, row?.theme ?? null)
  const nextSynced = mergeSyncedPreferences(currentSynced, patch)
  const previousRevision = readRevision(outer) ?? 0
  const revision = Math.max(Date.now(), previousRevision + 1)
  const nextOuter: Record<string, unknown> = {
    ...outer,
    [SYNCED_USER_PREFS_KEY]: nextSynced,
    [SYNCED_USER_PREFS_REVISION_KEY]: revision,
  }
  const theme = isThemePreference(nextSynced.theme) ? nextSynced.theme : null
  const preferencesJson = JSON.stringify(nextOuter)

  if (row) {
    await db
      .update(userSettings)
      .set({ preferences: preferencesJson, theme, updatedAt: now })
      .where(eq(userSettings.userId, userId))
  } else {
    await db.insert(userSettings).values({
      id: `settings-${userId}`,
      userId,
      preferences: preferencesJson,
      securityFlags: '{}',
      theme,
      createdAt: now,
      updatedAt: now,
    })
  }

  await broadcastRealtimeEvent({
    userId,
    kind: 'preferences',
    rowId: userId,
    action: 'update',
    payload: {
      preferences: nextSynced,
      updatedAt: now,
      revision,
    },
  })

  return { preferences: nextSynced, updatedAt: now, revision }
}

export const getMyPreferences = createServerFn({ method: 'GET' }).handler(
  async (): Promise<PreferencesSnapshot | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    return getPreferencesForUser(session.user.id)
  },
)

export const updateMyPreferences = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const record =
      input && typeof input === 'object' && !Array.isArray(input)
        ? (input as Record<string, unknown>)
        : {}
    const raw = 'preferences' in record ? record.preferences : record
    return { preferences: normalizeSyncedPreferences(raw) }
  })
  .handler(async ({ data }): Promise<PreferencesSnapshot | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    return updatePreferencesForUser(session.user.id, data.preferences)
  })
