// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  applyTheme: vi.fn(),
  readThemeChoice: vi.fn(() => 'dark' as 'system' | 'light' | 'dark'),
  subscribeTheme: vi.fn(),
  unsubscribe: vi.fn(),
  addMediaListener: vi.fn(),
  removeMediaListener: vi.fn(),
}))

vi.mock('./theme', () => ({
  THEME_MEDIA_QUERY: '(prefers-color-scheme: dark)',
  THEME_STORAGE_KEY: 'kylrix_theme_pref',
  applyTheme: mocks.applyTheme,
  readThemeChoice: mocks.readThemeChoice,
  subscribeTheme: mocks.subscribeTheme,
}))

import { useThemeChoice } from './use-theme'

let listener: (() => void) | null = null

function mediaQueryList() {
  return {
    matches: false,
    addEventListener: mocks.addMediaListener,
    removeEventListener: mocks.removeMediaListener,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  listener = null
  mocks.readThemeChoice.mockReturnValue('dark')
  mocks.unsubscribe.mockReset()
  mocks.subscribeTheme.mockImplementation((fn: () => void) => {
    listener = fn
    return mocks.unsubscribe
  })
  mocks.addMediaListener.mockReset()
  mocks.removeMediaListener.mockReset()
  window.matchMedia = vi.fn(mediaQueryList) as unknown as typeof window.matchMedia
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useThemeChoice', () => {
  it('reads the initial theme and applies updates through the setter', () => {
    mocks.readThemeChoice.mockReturnValue('light')
    const { result } = renderHook(() => useThemeChoice())
    expect(result.current[0]).toBe('light')
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)')

    act(() => {
      result.current[1]('system')
    })
    expect(mocks.applyTheme).toHaveBeenCalledWith('system')
  })

  it('syncs when theme subscribers fire', () => {
    const { result } = renderHook(() => useThemeChoice())
    expect(mocks.subscribeTheme).toHaveBeenCalledTimes(1)
    expect(listener).not.toBeNull()

    mocks.readThemeChoice.mockReturnValue('light')
    act(() => {
      listener?.()
    })
    expect(result.current[0]).toBe('light')
  })

  it('reapplies the system theme only when system is active', () => {
    renderHook(() => useThemeChoice())
    const mediaHandler = mocks.addMediaListener.mock.calls[0][1] as () => void
    expect(mocks.addMediaListener).toHaveBeenCalledWith('change', mediaHandler)

    mocks.readThemeChoice.mockReturnValue('dark')
    mediaHandler()
    expect(mocks.applyTheme).not.toHaveBeenCalled()

    mocks.readThemeChoice.mockReturnValue('system')
    mediaHandler()
    expect(mocks.applyTheme).toHaveBeenCalledWith('system', { persist: false })
  })

  it('applies and stores matching storage events while ignoring other keys', () => {
    const { result } = renderHook(() => useThemeChoice())
    window.dispatchEvent(new StorageEvent('storage', { key: 'other-key' }))
    expect(mocks.applyTheme).not.toHaveBeenCalled()

    mocks.readThemeChoice.mockReturnValue('light')
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'kylrix_theme_pref',
          newValue: 'light',
        }),
      )
    })
    expect(mocks.applyTheme).toHaveBeenCalledWith('light', { persist: false })
    expect(result.current[0]).toBe('light')
  })

  it('unsubscribes and removes listeners on unmount', () => {
    const { unmount } = renderHook(() => useThemeChoice())
    const mediaHandler = mocks.addMediaListener.mock.calls[0][1] as () => void
    unmount()
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1)
    expect(mocks.removeMediaListener).toHaveBeenCalledWith('change', mediaHandler)

    mocks.readThemeChoice.mockReturnValue('light')
    window.dispatchEvent(new StorageEvent('storage', { key: 'kylrix_theme_pref' }))
    expect(mocks.applyTheme).not.toHaveBeenCalled()
  })
})
