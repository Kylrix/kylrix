import { useCallback, useEffect, useState } from 'react'
import {
  PREFERENCES_CHANGE_EVENT,
  PREFERENCES_SYNC_EVENT,
  knownSyncedPreference,
} from './preferences'
import type {
  PreferencesChangeDetail,
  PreferencesSyncEventDetail,
  SyncedPreferences,
} from './preferences'

function readBooleanPreference(value: unknown, key: string): boolean | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const entry = (value as Record<string, unknown>)[key]
  return typeof entry === 'boolean' ? entry : undefined
}

export function useSyncedBooleanPreference(
  key: string,
  fallback: boolean,
): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(() => {
    const known = knownSyncedPreference(key)
    return typeof known === 'boolean' ? known : fallback
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<PreferencesSyncEventDetail | null>).detail
      const next = readBooleanPreference(detail?.preferences, key)
      if (next !== undefined) setValue(next)
    }
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<PreferencesChangeDetail | null>).detail
      const next = readBooleanPreference(detail?.preferences, key)
      if (next !== undefined) setValue(next)
    }
    window.addEventListener(PREFERENCES_SYNC_EVENT, onSync)
    window.addEventListener(PREFERENCES_CHANGE_EVENT, onChange)
    return () => {
      window.removeEventListener(PREFERENCES_SYNC_EVENT, onSync)
      window.removeEventListener(PREFERENCES_CHANGE_EVENT, onChange)
    }
  }, [key])

  const update = useCallback(
    (next: boolean) => {
      setValue(next)
      if (typeof window === 'undefined') return
      const preferences: SyncedPreferences = { [key]: next }
      window.dispatchEvent(
        new CustomEvent<PreferencesChangeDetail>(PREFERENCES_CHANGE_EVENT, {
          detail: { preferences, at: Date.now() },
        }),
      )
    },
    [key],
  )

  return [value, update]
}
