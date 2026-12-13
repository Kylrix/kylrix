import { createFileRoute, Link } from '@tanstack/react-router'
import { CalendarDays, Globe, Video } from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { formatDateLabel, formatTimeLabel } from '../lib/format'
import { listObjectComments } from '../server/comments'
import { getPublicEvent } from '../server/events'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/e/$id')({
  loader: async ({ params }) => {
    const [user, event] = await Promise.all([
      getCurrentSession(),
      getPublicEvent({ data: { id: params.id } }),
    ])
    const comments = event
      ? await listObjectComments({ data: { targetType: 'event', targetId: event.id } })
      : []
    return { signedIn: Boolean(user), event, comments }
  },
  component: PublicEventPage,
})

function PublicEventPage() {
  const { signedIn, event, comments } = Route.useLoaderData()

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
            {event.meetingUrl && (
              <a
                href={event.meetingUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
              >
                <Video size={14} />
                Join the meeting
              </a>
            )}
            {event.description && (
              <div className="mt-6 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--ob-text)]">
                {event.description}
              </div>
            )}
          </article>
        )}

        {event && (
          <ObjectComments
            targetType="event"
            targetId={event.id}
            signedIn={signedIn}
            comments={comments}
          />
        )}
      </main>
    </div>
  )
}
