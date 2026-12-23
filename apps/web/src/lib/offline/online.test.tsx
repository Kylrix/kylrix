// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useOnlineTick } from './online'

describe('useOnlineTick', () => {
  it('increments on online events and removes the listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const { result, unmount } = renderHook(() => useOnlineTick())
    expect(result.current).toBe(0)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(1)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(2)
    unmount()
    expect(add).toHaveBeenCalledWith('online', expect.any(Function))
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function))
  })
})
