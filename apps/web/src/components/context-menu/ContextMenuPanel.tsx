import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { MouseEvent } from 'react'
import type { ContextMenuItem } from './ContextMenuProvider'

export function ContextMenuPanel({
  onCloseAction,
  items,
  title,
}: {
  onCloseAction: () => void
  items: ContextMenuItem[]
  title?: string
}) {
  const [menuStack, setMenuStack] = useState<ContextMenuItem[][]>([items])
  const currentItems = menuStack[menuStack.length - 1]
  const isSubmenu = menuStack.length > 1

  useEffect(() => {
    setMenuStack((prev) => {
      if (prev.length <= 1) return [items]
      const prevSubmenu = prev[1]
      const parentItem = items.find(
        (item) =>
          item.submenu &&
          item.submenu.length === prevSubmenu.length &&
          item.submenu.every((entry, index) => entry.label === prevSubmenu[index]?.label),
      )
      if (parentItem?.submenu) return [items, parentItem.submenu]
      return [items]
    })
  }, [items])

  const handleBack = useCallback((event: MouseEvent) => {
    event.stopPropagation()
    setMenuStack((prev) => {
      const next = [...prev]
      next.pop()
      return next
    })
  }, [])

  const handleItemClick = (item: ContextMenuItem) => {
    if (item.submenu) {
      const submenu = item.submenu
      setMenuStack((prev) => [...prev, submenu])
      return
    }
    if (item.onClick) {
      void Promise.resolve(item.onClick()).catch(() => {
        /* action failure is surfaced by the owning surface */
      })
      if (!item.keepOpen) onCloseAction()
    }
  }

  return (
    <div
      data-kylrix-context-menu="true"
      className="flex min-h-0 w-full flex-1 flex-col gap-2.5 overflow-y-auto bg-[var(--ob-surface)] p-3.5 text-white sm:p-4"
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex shrink-0 flex-col gap-1 border-b border-[var(--ob-border)] pb-2">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-white">
            Actions
          </p>
          <button
            type="button"
            onClick={onCloseAction}
            className="cursor-pointer rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 text-xs font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-white"
          >
            Close
          </button>
        </div>
        {title ? (
          <h4 className="max-w-full truncate text-sm font-extrabold leading-tight text-white [font-family:var(--font-display)]">
            {title}
          </h4>
        ) : null}
      </div>

      {isSubmenu && (
        <button
          type="button"
          onClick={handleBack}
          className="mb-0.5 flex w-full cursor-pointer items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-white transition-all hover:text-white"
        >
          <ChevronLeft size={15} />
          <span>Back</span>
        </button>
      )}

      <div className="flex flex-col gap-1.5">
        {currentItems.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              handleItemClick(item)
            }}
            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all duration-150 sm:text-sm ${
              item.variant === 'destructive'
                ? 'border-red-500/20 bg-red-500/10 text-white hover:bg-red-500/20'
                : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[#6366F1] hover:text-white'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {item.icon && (
                <div className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5 text-white">
                  {item.icon}
                </div>
              )}
              <span className="whitespace-normal break-words leading-snug">{item.label}</span>
            </div>
            {item.submenu ? <ChevronRight size={15} className="shrink-0 text-white" /> : null}
          </button>
        ))}
      </div>
    </div>
  )
}
