import { useCallback, useEffect, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode, TouchEvent } from 'react'
import type { ObjectKind } from '../../lib/local-first/queue'
import { SyncStatusDot } from '../common/SyncStatusDot'

export function ObjectCard({
  variant = 'idea',
  uniform = false,
  selected = false,
  railColor,
  onClick,
  onContextMenu,
  onLongPress,
  leading,
  title,
  titleClassName,
  syncKind,
  syncId,
  subtitle,
  trailing,
  footer,
}: {
  variant?: 'idea' | 'task'
  uniform?: boolean
  selected?: boolean
  railColor?: string
  onClick?: () => void
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void
  onLongPress?: () => void
  leading?: ReactNode
  title: ReactNode
  titleClassName?: string
  syncKind?: ObjectKind
  syncId?: string
  subtitle?: ReactNode
  trailing?: ReactNode
  footer?: ReactNode
}) {
  const isIdea = variant === 'idea'
  const rootClass = isIdea
    ? `ob-depth-card group relative w-full min-w-[260px] cursor-pointer select-none overflow-hidden text-left transition-all duration-200 hover:-translate-y-[2px] hover:border-white/50 sm:min-w-[280px] ${
        selected ? 'border-[#10B981] bg-[#000000] ring-2 ring-[#10B981]' : 'border-white/20 bg-[#000000]'
      } rounded-[26px] border ${uniform ? 'flex h-full min-h-[152px] flex-col sm:min-h-[164px] lg:min-h-[176px] xl:min-h-[188px]' : ''}`
    : `ob-depth-card group relative w-full min-w-[260px] cursor-pointer select-none overflow-hidden text-left transition-all duration-200 hover:-translate-y-[2px] hover:border-white/50 sm:min-w-[280px] ${
        selected ? 'border-[#10B981] bg-[#000000] ring-2 ring-[#10B981]' : 'border-white/20 bg-[#000000]'
      } rounded-2xl border ${uniform ? 'flex h-full min-h-[112px] flex-col sm:min-h-[120px] lg:min-h-[128px]' : ''}`
  const bodyClass = isIdea
    ? `flex flex-col gap-3 p-5 ${uniform ? 'h-full min-h-0 flex-1' : ''}`
    : `flex flex-col gap-2 py-3.5 pl-4 pr-3.5 ${uniform ? 'h-full min-h-0 flex-1' : ''}`
  const titleBase = isIdea
    ? 'line-clamp-2 font-display font-black text-white text-[0.95rem] sm:text-[1rem] leading-[1.25]'
    : 'line-clamp-2 font-display text-[0.9375rem] font-semibold tracking-[-0.01em] text-white'
  const subtitleBase = isIdea
    ? `break-words text-[0.8125rem] font-medium leading-relaxed text-white sm:text-sm ${
        uniform ? 'line-clamp-2' : 'line-clamp-3'
      }`
    : 'line-clamp-2 text-[0.8125rem] font-medium leading-snug text-white'

  const longPressTimer = useRef<number | null>(null)
  const longPressFired = useRef(false)

  const clearLongPress = useCallback(() => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }, [])

  useEffect(() => clearLongPress, [clearLongPress])

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!onLongPress) return
    clearLongPress()
    longPressFired.current = false
    const touch: Touch | undefined = event.touches[0]
    if (!touch) return
    longPressTimer.current = window.setTimeout(() => {
      longPressFired.current = true
      onLongPress()
    }, 480)
  }

  const handleClick = () => {
    if (longPressFired.current) {
      longPressFired.current = false
      return
    }
    onClick?.()
  }

  const handleKey = (event: KeyboardEvent) => {
    if (!onClick) return
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onClick()
    }
  }

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={handleClick}
      onKeyDown={handleKey}
      onContextMenu={onContextMenu}
      onTouchStart={handleTouchStart}
      onTouchEnd={clearLongPress}
      onTouchMove={clearLongPress}
      onTouchCancel={clearLongPress}
      className={rootClass}
    >
      {!isIdea && railColor ? (
        <span
          className="absolute bottom-3 left-0 top-3 w-[3px] rounded-full"
          style={{ backgroundColor: railColor }}
        />
      ) : null}
      <div className={bodyClass}>
        <div className="flex flex-shrink-0 items-start justify-between gap-2.5">
          {leading ? (
            <div className="flex-shrink-0 pt-0.5" onClick={(event) => event.stopPropagation()}>
              {leading}
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 items-start gap-1.5">
            <div className={`min-w-0 flex-1 leading-snug ${titleClassName ?? titleBase}`}>
              {title}
            </div>
            {syncKind && syncId ? (
              <SyncStatusDot kind={syncKind} id={syncId} className="mt-1.5" />
            ) : null}
          </div>
          {trailing ? (
            <div
              className="flex flex-shrink-0 items-center gap-0.5"
              onClick={(event) => event.stopPropagation()}
            >
              {trailing}
            </div>
          ) : null}
        </div>

        {subtitle ? (
          <div className={`min-h-0 flex-1 ${leading ? 'pl-9' : ''}`}>
            {typeof subtitle === 'string' ? (
              <p className={subtitleBase}>{subtitle}</p>
            ) : (
              subtitle
            )}
          </div>
        ) : null}

        {footer ? (
          <div
            className={`mt-auto flex-shrink-0 ${
              isIdea
                ? 'border-t border-white/[0.08]'
                : `border-t border-white/[0.08] pt-2 ${leading ? 'pl-9' : ''}`
            }`}
            onClick={(event) => event.stopPropagation()}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}
