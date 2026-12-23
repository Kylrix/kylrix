import { describe, expect, it } from 'vitest'
import {
  ACCOUNT_TRANSITION_MARKER_KEY,
  ACTIVE_ACCOUNT_ID_KEY,
  KNOWN_ACCOUNTS_KEY,
  LAST_USED_AUTH_KEY,
  PRESERVED_DEVICE_LOCAL_KEYS,
} from './account-storage-keys'

describe('account storage keys', () => {
  it('defines stable storage keys and preserves only device-local keys across account switches', () => {
    expect(KNOWN_ACCOUNTS_KEY).toBe('kylrix_known_accounts')
    expect(ACTIVE_ACCOUNT_ID_KEY).toBe('kylrix_active_account_id')
    expect(ACCOUNT_TRANSITION_MARKER_KEY).toBe('kylrix_account_transition_marker')
    expect(LAST_USED_AUTH_KEY).toBe('kylrix:auth:last-used')
    expect(PRESERVED_DEVICE_LOCAL_KEYS).toEqual(
      new Set([
        'kylrix_theme_pref',
        'kylrix_sidebar_collapsed',
        LAST_USED_AUTH_KEY,
        KNOWN_ACCOUNTS_KEY,
        ACTIVE_ACCOUNT_ID_KEY,
      ]),
    )
    expect(PRESERVED_DEVICE_LOCAL_KEYS.has('kylrix_cached_ideas')).toBe(false)
  })
})
