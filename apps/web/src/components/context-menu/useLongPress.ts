import { useCallback, useEffect, useRef } from 'react'
import type { TouchEvent } from 'react'

export function useLongPress(onLongPress?: () => void) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [])

  useEffect(() => clear, [clear])

  const longPressHandlers = {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      if (!onLongPress) return
      clear()
      fired.current = false
      const touch: Touch | undefined = event.touches[0]
      if (!touch) return
      timer.current = window.setTimeout(() => {
        fired.current = true
        onLongPress()
      }, 480)
    },
    onTouchEnd: clear,
    onTouchMove: clear,
    onTouchCancel: clear,
  }

  const consumeClick = useCallback(() => {
    if (!fired.current) return false
    fired.current = false
    return true
  }, [])

  return { longPressHandlers, consumeClick }
}
