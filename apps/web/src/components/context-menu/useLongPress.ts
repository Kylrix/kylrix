import { useCallback, useEffect, useRef } from 'react'
import type { PointerEvent, TouchEvent } from 'react'

const LONG_PRESS_MS = 480
const MOVE_TOLERANCE_PX = 12

type ActivePress = {
  source: 'pointer' | 'touch'
  x: number
  y: number
}

export function useLongPress(onLongPress?: () => void) {
  const timer = useRef<number | null>(null)
  const clickResetTimer = useRef<number | null>(null)
  const fired = useRef(false)
  const active = useRef<ActivePress | null>(null)
  const onLongPressRef = useRef(onLongPress)
  onLongPressRef.current = onLongPress

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    active.current = null
  }, [])

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      if (clickResetTimer.current !== null) window.clearTimeout(clickResetTimer.current)
    }
  }, [])

  const start = useCallback(
    (source: ActivePress['source'], x: number, y: number) => {
      if (!onLongPressRef.current) return
      if (active.current && active.current.source === 'pointer' && source === 'touch') return
      clear()
      if (clickResetTimer.current !== null) {
        window.clearTimeout(clickResetTimer.current)
        clickResetTimer.current = null
      }
      fired.current = false
      active.current = { source, x, y }
      timer.current = window.setTimeout(() => {
        timer.current = null
        active.current = null
        fired.current = true
        onLongPressRef.current?.()
        clickResetTimer.current = window.setTimeout(() => {
          fired.current = false
          clickResetTimer.current = null
        }, 900)
      }, LONG_PRESS_MS)
    },
    [clear],
  )

  const move = useCallback(
    (source: ActivePress['source'], x: number, y: number) => {
      const press = active.current
      if (!press || press.source !== source) return
      if (Math.hypot(x - press.x, y - press.y) > MOVE_TOLERANCE_PX) clear()
    },
    [clear],
  )

  const end = useCallback(
    (source: ActivePress['source']) => {
      if (active.current && active.current.source !== source) return
      clear()
    },
    [clear],
  )

  const longPressHandlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') return
      if (event.button !== undefined && event.button !== 0) return
      start('pointer', event.clientX, event.clientY)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') return
      move('pointer', event.clientX, event.clientY)
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') return
      end('pointer')
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') return
      end('pointer')
    },
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      if (active.current?.source === 'pointer') return
      const touch: Touch | undefined = event.touches[0]
      if (!touch) return
      start('touch', touch.clientX, touch.clientY)
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      if (active.current?.source !== 'touch') return
      const touch: Touch | undefined = event.touches[0]
      if (!touch) return
      move('touch', touch.clientX, touch.clientY)
    },
    onTouchEnd: () => end('touch'),
    onTouchCancel: () => end('touch'),
  }

  const consumeClick = useCallback(() => {
    if (!fired.current) return false
    fired.current = false
    if (clickResetTimer.current !== null) {
      window.clearTimeout(clickResetTimer.current)
      clickResetTimer.current = null
    }
    return true
  }, [])

  return { longPressHandlers, consumeClick }
}
