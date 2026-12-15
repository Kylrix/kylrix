export const KNOWN_ACCOUNTS_KEY = 'kylrix_known_accounts'
export const ACTIVE_ACCOUNT_ID_KEY = 'kylrix_active_account_id'
export const ACCOUNT_TRANSITION_MARKER_KEY = 'kylrix_account_transition_marker'
export const LAST_USED_AUTH_KEY = 'kylrix:auth:last-used'

export const PRESERVED_DEVICE_LOCAL_KEYS = new Set([
  'kylrix_theme_pref',
  'kylrix_sidebar_collapsed',
  LAST_USED_AUTH_KEY,
  KNOWN_ACCOUNTS_KEY,
  ACTIVE_ACCOUNT_ID_KEY,
])
