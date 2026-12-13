import { useMemo, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { CalendarDays, MapPin, Plus, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { EventComposer } from '../components/events/EventComposer'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDayLabel, formatTimeLabel } from '../lib/format'
import type { EventItem } from '../server/events'
import { deleteEvent, listEvents } from '../server/events'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/events/')({
  loader: async () => {
    const user = await getCurrentSession()
    const events = user ? await listEvents() : []
    return { signedIn: Boolean(user), events }
  },
  component: EventsPage,
})

function EventsPage() {
  const { signedIn, events } = Route.useLoaderData()
  const { active } = useWorkspace()
  const router = useRouter()
  const [composerOpen, setComposerOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const scoped = useMemo(
    () => events.filter((event) => (active ? event.workspaceId === active.id : !event.workspaceId)),
    [events, active],
  )

  const groups = useMemo(() => {
    const map = new Map<string, EventItem[]>()
    for (const event of scoped) {
      const key = formatDayLabel(event.startTime)
      const list = map.get(key) ?? []
      list.push(event)
      map.set(key, list)
    }
    return Array.from(map.entries())
  }, [scoped])

  const remove = async (event: EventItem) => {
    setDeletingId(event.id)
    try {
      await deleteEvent({ data: { id: event.id } })
      await router.invalidate()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Events"
        description={
          active
            ? `Dates and sessions on the ${active.name} timeline.`
            : 'Keep dates, sessions, and reminders on the same timeline as the work.'
        }
        action={
          signedIn ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
            >
              <Plus size={16} strokeWidth={2.5} />
              New event
            </button>
          ) : undefined
        }
      />

      {!signedIn ? (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="Sign in to see your events"
          description="Events are tied to your account so your timeline follows you across devices."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : scoped.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="No events yet"
          description="Events you schedule will appear here, in order of when they happen."
          action={
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Schedule your first event
            </button>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(([day, items]) => (
            <section key={day}>
              <h2 className="mb-2 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
                {day}
              </h2>
              <ul className="flex flex-col gap-2">
                {items.map((event) => (
                  <li
                    key={event.id}
                    className="group flex items-start gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
                  >
                    <div className="w-16 shrink-0 pt-0.5 text-xs font-semibold text-[var(--ob-primary)]">
                      {formatTimeLabel(event.startTime, event.isAllDay)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link
                        to="/events/$id"
                        params={{ id: event.id }}
                        className="block truncate text-sm font-semibold text-[var(--ob-text-strong)] hover:underline"
                      >
                        {event.title}
                      </Link>
                      {event.location && (
                        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[var(--ob-text-muted)]">
                          <MapPin size={11} className="shrink-0" />
                          {event.location}
                        </p>
                      )}
                      {event.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-[var(--ob-text-muted)]">
                          {event.description}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="Delete event"
                      disabled={deletingId === event.id}
                      onClick={() => remove(event)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <EventComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        workspaceId={active?.id ?? null}
      />
    </>
  )
}
