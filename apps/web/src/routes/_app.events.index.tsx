import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CalendarDays, Clock, MapPin, Plus, Trash2, Users, WifiOff } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { EventComposer } from '../components/events/EventComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { generateEventPattern } from '../lib/event-pattern'
import { formatRelativeTime, formatTimeLabel } from '../lib/format'
import {
  buildPendingEventDelete,
  buildPendingEventUpdate,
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
      const [user, events] = await Promise.all([getCurrentSession(), listEvents()])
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

function dayLabel(date: Date): 'Today' | 'Tomorrow' | null {
  if (Number.isNaN(date.getTime())) return null
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const today = startOf(new Date())
  const target = startOf(date)
  if (target === today) return 'Today'
  if (target === today + 86_400_000) return 'Tomorrow'
  return null
}

function EventsPage() {
  const { signedIn, events, offline } = Route.useLoaderData()
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const [localEvents, setLocalEvents] = useState<LocalEvent[]>([])
  const [cachedEvents, setCachedEvents] = useState<EventItem[]>([])
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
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


  const eventShareUrl = (id: string) => `${window.location.origin}/e/${id}`

  const copyEventLink = async (event: EventView) => {
    try {
      await navigator.clipboard.writeText(eventShareUrl(event.id))
      setShareCopiedId(event.id)
      window.setTimeout(() => {
        setShareCopiedId((current) => (current === event.id ? null : current))
      }, 1600)
    } catch {
      /* clipboard unavailable */
    }
  }

  const toggleShare = async (event: EventView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    if (shareBusyId) return
    setShareBusyId(event.id)
    try {
      const next = !event.isPublic
      if (event.localOnly || event.cachedOnly) {
        const updated = buildPendingEventUpdate(event, { isPublic: next }, true)
        await saveLocalEvent(updated)
        setLocalEvents((rows) =>
          rows.some((row) => row.id === event.id)
            ? rows.map((row) => (row.id === event.id ? updated : row))
            : [updated, ...rows],
        )
      } else {
        try {
          await setEventPublic({ data: { id: event.id, isPublic: next } })
          await router.invalidate()
        } catch {
          const updated = buildPendingEventUpdate(event, { isPublic: next }, true)
          await saveLocalEvent(updated)
          setLocalEvents((rows) =>
            rows.some((row) => row.id === event.id)
              ? rows.map((row) => (row.id === event.id ? updated : row))
              : [updated, ...rows],
          )
        }
      }
      if (next) await copyEventLink(event)
    } finally {
      setShareBusyId(null)
    }
  }

  const showEventMenu = (event: EventView) => {
    openMenu({
      title: `Event: ${event.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'event',
        title: event.title || 'Untitled',
        isPublic: event.isPublic,
        onOpen: () => openDetail('event', event.id),
        onCopyText: () =>
          navigator.clipboard.writeText(
            [event.title, event.description, event.location, event.startTime]
              .filter(Boolean)
              .join('\n'),
          ),
        onToggleShare: () => toggleShare(event),
        onCopyLink: () => copyEventLink(event),
        onDelete: () => remove(event),
      }),
    })
  }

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
        <div className="grid items-stretch gap-6 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(280px,1fr))] xl:[grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
          {scoped.map((event) => {
            const start = new Date(event.startTime)
            const validStart = !Number.isNaN(start.getTime())
            const month = validStart
              ? new Intl.DateTimeFormat(undefined, { month: 'short' }).format(start)
              : '—'
            const day = validStart ? start.getDate() : '—'
            const dayBadge = dayLabel(start)
            const timeLabel = event.isAllDay
              ? 'All day'
              : `${formatTimeLabel(event.startTime, false)} – ${formatTimeLabel(event.endTime, false)}`
            const updated = formatRelativeTime(event.updatedAt)
            const pattern = generateEventPattern(event.id + (event.title || ''))
            return (
              <ContextMenuTarget
                key={event.id}
                role="button"
                tabIndex={0}
                onMenu={() => showEventMenu(event)}
                onClick={() => openDetail('event', event.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    openDetail('event', event.id)
                  }
                }}
                className="ob-depth-card group flex h-full min-w-[260px] cursor-pointer flex-col overflow-hidden rounded-[28px] border border-white/[0.12] bg-[#000000] text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-[#22C55E]/55 hover:bg-[#080808] sm:min-w-[280px]"
              >
                <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden">
                  <div
                    className="h-full w-full transition-transform duration-400 group-hover:scale-105"
                    style={{ background: pattern }}
                    aria-hidden
                  />

                  <div className="absolute left-3 top-3 flex min-w-[48px] flex-col items-center rounded-xl border border-white/5 bg-black/85 px-2.5 py-1.5">
                    <span className="mb-1 font-mono text-[10px] font-extrabold uppercase leading-none tracking-wider text-[#22C55E]">
                      {month}
                    </span>
                    <span className="text-lg font-black leading-none text-white [font-family:var(--font-display)]">
                      {day}
                    </span>
                  </div>

                  <div
                    className="absolute right-3 top-3 flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ShareStatusButton
                      isPublic={event.isPublic}
                      accentColor="#22C55E"
                      busy={shareBusyId === event.id}
                      copied={shareCopiedId === event.id}
                      onClick={() => toggleShare(event)}
                      label={event.isPublic ? 'Stop sharing event' : 'Share event'}
                    />
                    <button
                      type="button"
                      aria-label="Delete event"
                      disabled={deletingId === event.id}
                      onClick={() => void remove(event)}
                      className="rounded-lg border border-white/10 bg-black/40 p-1.5 text-white opacity-0 transition-all duration-200 hover:text-[#EF4444] focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {dayBadge ? (
                    <span
                      className={`absolute bottom-3 left-3 rounded-md border border-black/10 px-2 py-0.5 font-mono text-[9px] font-black tracking-wider text-black ${
                        dayBadge === 'Today' ? 'bg-[#10B981]' : 'bg-[#3B82F6]'
                      }`}
                    >
                      {dayBadge.toUpperCase()}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-grow flex-col justify-between gap-3 p-5">
                  <div>
                    <div className="mb-2 flex min-w-0 items-center gap-1.5 overflow-hidden">
                      <h2 className="line-clamp-2 min-w-0 flex-1 text-base font-bold leading-snug tracking-tight text-white [font-family:var(--font-display)]">
                        {event.title || 'Untitled'}
                      </h2>
                    </div>
                    <div className="mb-1.5 flex items-center gap-2 text-white opacity-80">
                      <Clock size={14} className="shrink-0" />
                      <span className="text-[11px] font-semibold">{timeLabel}</span>
                    </div>
                    {event.location ? (
                      <div className="flex items-center gap-2 text-white opacity-70">
                        <MapPin size={14} className="shrink-0" />
                        <span className="truncate text-[11px] font-semibold">
                          {event.location}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-white/[0.08] pt-3">
                    <div className="flex items-center gap-1.5 text-white opacity-50">
                      <Users size={14} />
                      <span className="text-xs font-semibold">No attendees</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {event.localOnly && (
                        <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                          {event.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                        </span>
                      )}
                      {event.cachedOnly && (
                        <span className="rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-white/45">
                          Saved copy
                        </span>
                      )}
                      {updated && (
                        <span className="shrink-0 text-[10px] font-semibold text-white/35">
                          {updated}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </ContextMenuTarget>
            )
          })}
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
