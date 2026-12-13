import { createFileRoute, Link } from '@tanstack/react-router'
import { CalendarDays, Globe } from 'lucide-react'
import { formatDateLabel, formatTimeLabel } from '../lib/format'
import { getPublicEvent } from '../server/events'

export const Route = createFileRoute('/e/$id')({
  loader: async ({ params }) => {
    const event = await getPublicEvent({ data: { id: params.id } })
    return { event }
  },
  component: PublicEventPage,
})

function PublicEventPage() {
  const { event } = Route.useLoaderData()

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--ob-primary)] text-sm font-bold text-[var(--ob-on-primary)]">
              K
            </span>
            <span className="text-base font-semibold tracking-tight text-[var(--ob-text-strong)]">
              Kylrix
            </span>
          </Link>
          <Link
            to="/sign-in"
            className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!event ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <CalendarDays size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              This event is not public
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              The link may be expired, or the owner turned sharing off.
            </p>
          </div>
        ) : (
          <article className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6 sm:p-8">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
              {event.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ob-text-subtle)]">
                <Globe size={11} />
                Public event
              </span>
              <span className="text-[11px] text-[var(--ob-text-subtle)]">
                · {formatDateLabel(event.startTime)}
                {event.isAllDay ? '' : ` at ${formatTimeLabel(event.startTime)}`}
                {event.location ? ` · ${event.location}` : ''}
              </span>
            </div>
            {event.description && (
              <div className="mt-6 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--ob-text)]">
                {event.description}
              </div>
            )}
          </article>
        )}
      </main>
    </div>
  )
}
