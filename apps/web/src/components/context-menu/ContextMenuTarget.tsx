import type { HTMLAttributes, ReactNode } from 'react'
import { useLongPress } from './useLongPress'

type ContextMenuTargetProps = Omit<HTMLAttributes<HTMLDivElement>, 'onContextMenu'> & {
  'data-search-hit'?: string
  onMenu: () => void
  onContextMenu?: HTMLAttributes<HTMLDivElement>['onContextMenu']
  children: ReactNode
}

export function ContextMenuTarget({
  onMenu,
  children,
  onContextMenu,
  onClickCapture,
  ...rest
}: ContextMenuTargetProps) {
  const { longPressHandlers, consumeClick } = useLongPress(onMenu)
  return (
    <div
      {...rest}
      {...longPressHandlers}
      onClickCapture={(event) => {
        if (consumeClick()) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        onClickCapture?.(event)
      }}
      onContextMenu={(event) => {
        onContextMenu?.(event)
        event.preventDefault()
        event.stopPropagation()
        onMenu()
      }}
    >
      {children}
    </div>
  )
}
