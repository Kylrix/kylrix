import { PREFERENCES_CHANGE_EVENT } from './preferences'
import type { PreferencesChangeDetail } from './preferences'

export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_STORAGE_KEY = 'kylrix_theme_pref'
export const THEME_MEDIA_QUERY = '(prefers-color-scheme: dark)'
export const THEME_COLORS = { dark: '#161412', light: '#f6f3ef' } as const

const listeners = new Set<() => void>()

export function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia(THEME_MEDIA_QUERY).matches ? 'dark' : 'light'
}

function syncThemeColor(resolved: 'light' | 'dark') {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved])
}

export function applyTheme(
  choice: ThemeChoice,
  options: { persist?: boolean; broadcast?: boolean } = {},
) {
  if (typeof window === 'undefined') return
  const resolved = resolveTheme(choice)
  const root = document.documentElement
  root.setAttribute('data-theme', resolved)
  root.style.colorScheme = resolved
  syncThemeColor(resolved)
  const persist = options.persist !== false
  if (persist) localStorage.setItem(THEME_STORAGE_KEY, choice)
  listeners.forEach((listener) => listener())
  if (persist && options.broadcast !== false) {
    window.dispatchEvent(
      new CustomEvent<PreferencesChangeDetail>(PREFERENCES_CHANGE_EVENT, {
        detail: { preferences: { theme: choice }, at: Date.now() },
      }),
    )
  }
}

export function readThemeChoice(): ThemeChoice {
  if (typeof window === 'undefined') return 'system'
  const stored = localStorage.getItem(THEME_STORAGE_KEY)
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
