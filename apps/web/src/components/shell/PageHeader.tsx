import type { ReactNode } from 'react'

type EmptyStateProps = {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--ob-border-mid)] bg-[var(--ob-surface)]/60 px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ob-chip)] text-[var(--ob-text-muted)]">
        {icon}
      </span>
      <h2 className="text-base font-semibold text-[var(--ob-text-strong)]">{title}</h2>
      <p className="max-w-sm text-sm text-[var(--ob-text-muted)]">{description}</p>
      {action}
    </div>
  )
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          {title}
        </h1>
        <p className="mt-1 text-sm text-[var(--ob-text-muted)]">{description}</p>
      </div>
      {action}
    </div>
  )
}
