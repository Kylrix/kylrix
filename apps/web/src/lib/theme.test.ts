// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyTheme,
  readThemeChoice,
  resolveTheme,
  subscribeTheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  type ThemeChoice,
} from './theme'

describe('theme helpers', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.style.colorScheme = ''
    document.head.innerHTML = ''
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves explicit and system theme choices', () => {
    expect(resolveTheme('light')).toBe('light')
    expect(resolveTheme('dark')).toBe('dark')
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
    expect(resolveTheme('system')).toBe('dark')
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
    expect(resolveTheme('system')).toBe('light')
  })

  it('applies theme, updates meta color, persists and broadcasts', () => {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)
    const events: Array<{ detail: unknown }> = []
    window.addEventListener('kylrix:preferences-change', (event) => events.push(event as CustomEvent))
    applyTheme('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(meta.getAttribute('content')).toBe(THEME_COLORS.light)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(events).toHaveLength(1)
    applyTheme('dark', { persist: false, broadcast: false })
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(events).toHaveLength(1)
    applyTheme('system', { broadcast: false })
    expect(events).toHaveLength(1)
    unsubscribe()
    applyTheme('light', { broadcast: false })
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('works without a theme-color meta tag', () => {
    expect(() => applyTheme('dark', { broadcast: false })).not.toThrow()
  })

  it('reads stored theme choices', () => {
    expect(readThemeChoice()).toBe('dark')
    for (const choice of ['light', 'dark', 'system'] as ThemeChoice[]) {
      localStorage.setItem(THEME_STORAGE_KEY, choice)
      expect(readThemeChoice()).toBe(choice)
    }
    localStorage.setItem(THEME_STORAGE_KEY, 'invalid')
    expect(readThemeChoice()).toBe('dark')
  })

  it('handles missing window safely', () => {
    vi.stubGlobal('window', undefined)
    try {
      expect(resolveTheme('system')).toBe('dark')
      expect(() => applyTheme('dark')).not.toThrow()
      expect(readThemeChoice()).toBe('dark')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
