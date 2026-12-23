// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useOnlineTick } from './online'

describe('useOnlineTick', () => {
  it('increments when online and cleans up listener', () => {
    const { result, unmount } = renderHook(() => useOnlineTick())
    expect(result.current).toBe(0)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(1)
    unmount()
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(1)
  })
})
