import { useEffect } from 'react'
import { X } from 'lucide-react'

export function Panel({
  open,
  onClose,
  title,
  subtitle,
  icon,
  width = 480,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  icon?: React.ReactNode
  width?: number
  children: React.ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 md:pointer-events-none">
      <button
        type="button"
        aria-label="Close panel"
        onClick={onClose}
        className="absolute inset-0 bg-black/50 md:hidden"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ '--panel-w': `${width}px` } as React.CSSProperties}
        className="absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col rounded-t-2xl border-t border-[var(--ob-border)] bg-[var(--ob-surface-raised)] shadow-2xl md:pointer-events-auto md:inset-x-auto md:bottom-0 md:right-0 md:top-[88px] md:h-[calc(100dvh-88px)] md:max-h-none md:w-[var(--panel-w)] md:rounded-none md:border-l md:border-t-0"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--ob-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ob-text-strong)]">
              {icon}
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[var(--ob-text-muted)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </section>
    </div>
  )
}
