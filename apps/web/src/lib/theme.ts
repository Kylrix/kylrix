export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_STORAGE_KEY = 'kylrix_theme_pref'
export const THEME_MEDIA_QUERY = '(prefers-color-scheme: dark)'
export const THEME_COLORS = { dark: '#161412', light: '#f6f3ef' } as const

const listeners = new Set<() => void>()

export function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice
  if (typeof window === 'undefined') return 'dark'
  return window.matchMedia(THEME_MEDIA_QUERY).matches ? 'dark' : 'light'
}

function syncThemeColor(resolved: 'light' | 'dark') {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved])
}

export function applyTheme(choice: ThemeChoice, options: { persist?: boolean } = {}) {
  if (typeof window === 'undefined') return
  const resolved = resolveTheme(choice)
  const root = document.documentElement
  root.setAttribute('data-theme', resolved)
  root.style.colorScheme = resolved
  syncThemeColor(resolved)
  if (options.persist !== false) localStorage.setItem(THEME_STORAGE_KEY, choice)
  listeners.forEach((listener) => listener())
}

export function readThemeChoice(): ThemeChoice {
  if (typeof window === 'undefined') return 'system'
  const stored = localStorage.getItem(THEME_STORAGE_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
