import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from './auth'
import { normalizeSyncedPreferences } from '../lib/preferences'
import type { PreferencesSnapshot } from '../lib/preferences'
import { getPreferencesForUser, updatePreferencesForUser } from './preferences.server'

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
