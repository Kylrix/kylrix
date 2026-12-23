// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  THEME_MEDIA_QUERY: '(prefers-color-scheme: dark)',
  THEME_STORAGE_KEY: 'kylrix_theme_pref',
  applyTheme: vi.fn(),
  readThemeChoice: vi.fn(),
  subscribeTheme: vi.fn(),
  mediaAdd: vi.fn(),
  mediaRemove: vi.fn(),
}))

vi.mock('./theme', () => ({
  THEME_MEDIA_QUERY: mocks.THEME_MEDIA_QUERY,
  THEME_STORAGE_KEY: mocks.THEME_STORAGE_KEY,
  applyTheme: mocks.applyTheme,
  readThemeChoice: mocks.readThemeChoice,
  subscribeTheme: mocks.subscribeTheme,
}))

import { useThemeChoice } from './use-theme'

let syncListener: (() => void) | null = null
let unsubscribe: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
  syncListener = null
  unsubscribe = vi.fn()
  mocks.readThemeChoice.mockReturnValue('dark')
  mocks.subscribeTheme.mockImplementation((listener: () => void) => {
    syncListener = listener
    return unsubscribe
  })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      addEventListener: mocks.mediaAdd,
      removeEventListener: mocks.mediaRemove,
    })),
  })
})

describe('useThemeChoice', () => {
  it('syncs theme choices from store, system media, and storage events', () => {
    const { result, unmount } = renderHook(() => useThemeChoice())
    expect(result.current[0]).toBe('dark')
    expect(mocks.subscribeTheme).toHaveBeenCalledWith(expect.any(Function))
    expect(mocks.mediaAdd).toHaveBeenCalledWith('change', expect.any(Function))

    // Store sync callback updates local state.
    mocks.readThemeChoice.mockReturnValue('light')
    act(() => syncListener?.())
    expect(result.current[0]).toBe('light')

    // System media change only applies when the preference is 'system'.
    const onMediaChange = mocks.mediaAdd.mock.calls[0][1] as () => void
    mocks.readThemeChoice.mockReturnValue('dark')
    onMediaChange()
    expect(mocks.applyTheme).not.toHaveBeenCalled()
    mocks.readThemeChoice.mockReturnValue('system')
    onMediaChange()
    expect(mocks.applyTheme).toHaveBeenCalledWith('system', { persist: false })
    mocks.applyTheme.mockClear()

    // Storage events for other keys are ignored.
    window.dispatchEvent(new StorageEvent('storage', { key: 'other' }))
    expect(mocks.applyTheme).not.toHaveBeenCalled()

    mocks.readThemeChoice.mockReturnValue('light')
    window.dispatchEvent(new StorageEvent('storage', { key: mocks.THEME_STORAGE_KEY }))
    expect(mocks.applyTheme).toHaveBeenCalledWith('light', { persist: false })
    expect(result.current[0]).toBe('light')

    act(() => {
      result.current[1]('system')
    })
    expect(mocks.applyTheme).toHaveBeenLastCalledWith('system')

    unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(mocks.mediaRemove).toHaveBeenCalledWith('change', onMediaChange)
  })
})
