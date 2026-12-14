import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { CalendarDays, MapPin, Plus, Trash2, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { EventComposer } from '../components/events/EventComposer'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { formatDayLabel, formatTimeLabel } from '../lib/format'
import {
  buildPendingEventDelete,
  deleteLocalEvent,
  listLocalEvents,
  saveLocalEvent,
} from '../lib/offline/event-store'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import type { LocalEvent } from '../lib/offline/event-store'
import type { EventItem } from '../server/events'
import { createEvent, deleteEvent, listEvents, setEventPublic, updateEvent } from '../server/events'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/events/')({
  head: () => ({ meta: [{ title: 'Events · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const events = user ? await listEvents() : []
      return { signedIn: Boolean(user), events, offline: false }
    } catch {
      return { signedIn: false, events: [], offline: true }
    }
  },
  component: EventsPage,
})

type EventView = EventItem & {
  localOnly?: boolean
  cachedOnly?: boolean
  pendingAction?: 'create' | 'update'
}

function EventsPage() {
  const { signedIn, events, offline } = Route.useLoaderData()
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const [localEvents, setLocalEvents] = useState<LocalEvent[]>([])
  const [cachedEvents, setCachedEvents] = useState<EventItem[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/events', search: {}, replace: true })
  }

  useEffect(() => {
    let cancelled = false
    void listLocalEvents().then((rows) => {
      if (!cancelled) setLocalEvents(rows)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn) void writeCache('events', events)
  }, [signedIn, events])

  useEffect(() => {
    if (signedIn && !offline) return
    let cancelled = false
    void readCache<EventItem>('events').then((rows) => {
      if (!cancelled) setCachedEvents(rows)
    })
    return () => {
      cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    if (!signedIn || localEvents.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const event of localEvents) {
          if (event.pendingDelete) {
            if (event.pendingAction !== 'create') {
              await deleteEvent({ data: { id: event.id } })
            }
          } else if (event.pendingAction === 'update') {
            await updateEvent({
              data: {
                id: event.id,
                title: event.title,
                description: event.description,
                startTime: event.startTime,
                endTime: event.endTime,
                location: event.location,
                meetingUrl: event.meetingUrl,
                isAllDay: event.isAllDay,
              },
            })
            if (event.shareChanged) {
              await setEventPublic({ data: { id: event.id, isPublic: event.isPublic } })
            }
          } else {
            await createEvent({
              data: {
                id: event.id,
                title: event.title,
                description: event.description,
                location: event.location ?? '',
                meetingUrl: event.meetingUrl ?? '',
                startTime: event.startTime,
                endTime: event.endTime,
                isAllDay: event.isAllDay,
                workspaceId: event.workspaceId ?? active?.id ?? null,
              },
            })
            if (event.shareChanged) {
              await setEventPublic({ data: { id: event.id, isPublic: event.isPublic } })
            }
          }
          await deleteLocalEvent(event.id)
          pushed.push(event.id)
        }
        setLocalEvents((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalEvents((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [signedIn, localEvents, active, router, onlineTick])

  const allEvents = useMemo<EventView[]>(() => {
    const localById = new Map(localEvents.map((row) => [row.id, row]))
    const deletedIds = new Set(localEvents.filter((row) => row.pendingDelete).map((row) => row.id))
    const seen = new Set<string>()
    const merged: EventView[] = []
    for (const event of events) {
      if (deletedIds.has(event.id)) continue
      seen.add(event.id)
      merged.push(localById.get(event.id) ?? event)
    }
    for (const event of cachedEvents) {
      if (seen.has(event.id) || deletedIds.has(event.id)) continue
      seen.add(event.id)
      merged.push(localById.get(event.id) ?? { ...event, cachedOnly: true })
    }
    for (const event of localEvents) {
      if (seen.has(event.id) || event.pendingDelete) continue
      seen.add(event.id)
      merged.push(event)
    }
    return merged
  }, [events, cachedEvents, localEvents])

  const scoped = useMemo(
    () =>
      offline || !signedIn
        ? allEvents
        : allEvents.filter((event) => (active ? event.workspaceId === active.id : !event.workspaceId)),
    [allEvents, active, offline, signedIn],
  )

  const groups = useMemo(() => {
    const map = new Map<string, EventView[]>()
    for (const event of scoped) {
      const key = formatDayLabel(event.startTime)
      const list = map.get(key) ?? []
      list.push(event)
      map.set(key, list)
    }
    return Array.from(map.entries())
  }, [scoped])

  const remove = async (event: EventView) => {
    setDeletingId(event.id)
    try {
      if (event.localOnly && event.pendingAction !== 'update') {
        await deleteLocalEvent(event.id)
        setLocalEvents((rows) => rows.filter((row) => row.id !== event.id))
      } else {
        try {
          await deleteEvent({ data: { id: event.id } })
          await router.invalidate()
        } catch {
          const pending = buildPendingEventDelete(event)
          await saveLocalEvent(pending)
          setLocalEvents((rows) =>
            rows.some((row) => row.id === event.id)
              ? rows.map((row) => (row.id === event.id ? pending : row))
              : [pending, ...rows],
          )
        }
      }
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
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
          >
            <Plus size={16} strokeWidth={2.5} />
            New event
          </button>
        }
      />

      {offline ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing events saved on this device.</span>
        </div>
      ) : (
        !signedIn && (
          <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
            <WifiOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
            <span>Events save on this device first. Nothing is lost when the network drops.</span>
            <button
              type="button"
              onClick={openLogin}
              className="font-semibold text-[var(--ob-primary)] hover:underline"
            >
              Sign in to sync
            </button>
          </div>
        )
      )}

      {scoped.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="No events yet"
          description="Schedule your first event. It is kept on this device and syncs when you sign in."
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
                      {event.localOnly ? (
                        <p className="block truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                          {event.title}
                        </p>
                      ) : (
                        <Link
                          to="/events/$id"
                          params={{ id: event.id }}
                          className="block truncate text-sm font-semibold text-[var(--ob-text-strong)] hover:underline"
                        >
                          {event.title}
                        </Link>
                      )}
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
                    {event.localOnly && (
                      <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                        {event.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                      </span>
                    )}
                    {event.cachedOnly && (
                      <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                        Saved copy
                      </span>
                    )}
                    {(
                      <button
                        type="button"
                        aria-label="Delete event"
                        disabled={deletingId === event.id}
                        onClick={() => remove(event)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ob-text-subtle)] opacity-0 transition-all hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <EventComposer
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={active?.id ?? null}
        signedIn={signedIn}
        onLocalSaved={(event) =>
          setLocalEvents((rows) => [{ ...event, localOnly: true }, ...rows])
        }
      />
    </>
  )
}
