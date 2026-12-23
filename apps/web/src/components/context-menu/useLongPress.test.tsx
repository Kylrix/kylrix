// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLongPress } from './useLongPress'

const pointer = (overrides: Record<string, unknown> = {}) =>
  ({
    pointerType: 'touch',
    button: 0,
    clientX: 10,
    clientY: 10,
    ...overrides,
  }) as never

const touch = (touches: { clientX: number; clientY: number }[]) => ({ touches }) as never

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useLongPress', () => {
  it('fires after the long-press delay and consumes the following click', () => {
    const onLongPress = vi.fn()
    const { result, unmount } = renderHook(() => useLongPress(onLongPress))
    const handlers = result.current.longPressHandlers

    handlers.onPointerDown(pointer({ pointerType: 'pen', clientX: 10, clientY: 10 }))
    act(() => {
      vi.advanceTimersByTime(479)
    })
    expect(onLongPress).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)
    expect(result.current.consumeClick()).toBe(true)
    expect(result.current.consumeClick()).toBe(false)

    handlers.onPointerDown(pointer({ clientX: 5, clientY: 5 }))
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).toHaveBeenCalledTimes(2)
    act(() => {
      vi.advanceTimersByTime(900)
    })
    expect(result.current.consumeClick()).toBe(false)
    unmount()
  })

  it('handles ignored mouse and secondary pointer events', () => {
    const onLongPress = vi.fn()
    const { result } = renderHook(() => useLongPress(onLongPress))
    const handlers = result.current.longPressHandlers

    handlers.onPointerDown(pointer({ pointerType: 'mouse' }))
    handlers.onPointerDown(pointer({ button: 2 }))
    handlers.onPointerMove(pointer({ pointerType: 'mouse' }))
    handlers.onPointerUp(pointer({ pointerType: 'mouse' }))
    handlers.onPointerCancel(pointer({ pointerType: 'mouse' }))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(onLongPress).not.toHaveBeenCalled()

    handlers.onPointerUp(pointer())
    handlers.onPointerCancel(pointer())
    expect(result.current.consumeClick()).toBe(false)
  })

  it('starts and cancels pointer presses based on movement and release', () => {
    const onLongPress = vi.fn()
    const { result } = renderHook(() => useLongPress(onLongPress))
    const handlers = result.current.longPressHandlers

    handlers.onPointerDown(pointer({ clientX: 10, clientY: 10 }))
    // Touch start is ignored while a pointer press is active.
    handlers.onTouchStart(touch([{ clientX: 20, clientY: 20 }]))
    handlers.onPointerMove(pointer({ clientX: 15, clientY: 15 }))
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)

    // Starting a new press clears a pending click-reset timer.
    handlers.onPointerDown(pointer({ clientX: 10, clientY: 10 }))
    handlers.onPointerMove(pointer({ clientX: 30, clientY: 30 }))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)

    handlers.onPointerDown(pointer({ clientX: 0, clientY: 0 }))
    handlers.onPointerUp(pointer())
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)

    handlers.onPointerDown(pointer({ clientX: 0, clientY: 0 }))
    handlers.onPointerCancel(pointer())
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })

  it('supports touch gestures and movement cancellation', () => {
    const onLongPress = vi.fn()
    const { result } = renderHook(() => useLongPress(onLongPress))
    const handlers = result.current.longPressHandlers

    handlers.onTouchStart(touch([]))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(onLongPress).not.toHaveBeenCalled()

    handlers.onTouchStart(touch([{ clientX: 10, clientY: 10 }]))
    handlers.onTouchMove(touch([{ clientX: 15, clientY: 15 }]))
    handlers.onTouchStart(touch([{ clientX: 15, clientY: 15 }]))
    handlers.onTouchMove(touch([]))
    handlers.onTouchMove(touch([{ clientX: 40, clientY: 40 }]))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(onLongPress).not.toHaveBeenCalled()

    handlers.onTouchStart(touch([{ clientX: 10, clientY: 10 }]))
    handlers.onPointerMove(pointer({ clientX: 30, clientY: 30 }))
    handlers.onTouchEnd()
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).not.toHaveBeenCalled()

    handlers.onTouchStart(touch([{ clientX: 10, clientY: 10 }]))
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)
    handlers.onTouchEnd()
    handlers.onTouchCancel()
  })

  it('ignores source mismatches and handles missing callbacks and cleanup', () => {
    const noCallback = renderHook(() => useLongPress())
    noCallback.result.current.longPressHandlers.onPointerDown(pointer())
    noCallback.result.current.longPressHandlers.onTouchStart(touch([{ clientX: 1, clientY: 1 }]))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    noCallback.unmount()

    const onLongPress = vi.fn()
    const { result, unmount } = renderHook(() => useLongPress(onLongPress))
    const handlers = result.current.longPressHandlers

    handlers.onPointerDown(pointer({ pointerType: 'pen' }))
    handlers.onTouchMove(touch([{ clientX: 10, clientY: 10 }]))
    handlers.onTouchEnd()
    handlers.onPointerMove(pointer({ pointerType: 'pen' }))
    handlers.onPointerUp(pointer({ pointerType: 'pen' }))

    handlers.onTouchStart(touch([{ clientX: 5, clientY: 5 }]))
    handlers.onPointerUp(pointer({ pointerType: 'pen' }))
    handlers.onTouchCancel()
    unmount()

    // Cleanup clears both active timers.
    const bothTimers = renderHook(() => useLongPress(onLongPress))
    bothTimers.result.current.longPressHandlers.onPointerDown(pointer())
    act(() => {
      vi.advanceTimersByTime(480)
    })
    bothTimers.result.current.longPressHandlers.onPointerDown(pointer())
    bothTimers.unmount()
  })

  it('supports re-entrant click consumption from the long-press callback', () => {
    const consumeRef = { current: (): boolean => false }
    const onLongPress = vi.fn(() => {
      consumeRef.current()
    })
    const { result } = renderHook(() => useLongPress(onLongPress))
    consumeRef.current = result.current.consumeClick
    result.current.longPressHandlers.onPointerDown(pointer())
    act(() => {
      vi.advanceTimersByTime(480)
    })
    expect(onLongPress).toHaveBeenCalledTimes(1)
    expect(consumeRef.current()).toBe(false)
  })
})
