import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CalendarDays, Clock, MapPin, Users, WifiOff } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { EventComposer } from '../components/events/EventComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useWorkspace } from '../components/workspace/WorkspaceProvider'
import { generateEventPattern } from '../lib/event-pattern'
import { formatRelativeTime, formatTimeLabel } from '../lib/format'
import {
  buildPendingEventDelete,
  buildPendingEventUpdate,
  deleteLocalEvent,
  saveLocalEvent,
} from '../lib/offline/event-store'
import type { LocalEvent } from '../lib/offline/event-store'
import { listEvents } from '../server/events'
import type { EventItem } from '../server/events'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/events/')({
  head: () => ({ meta: [{ title: 'Events · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        events: [] as EventItem[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, events] = await Promise.all([getCurrentSession(), listEvents()])
      return { signedIn: Boolean(user), events, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, events: [] as EventItem[], offline: true, fromServer: false }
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
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const search = Route.useSearch()
  const { active } = useWorkspace()
  const { rows: events, offline: refreshOffline } = useLocalFirstCollection<EventItem>({
    cacheName: 'events',
    initialRows: loaderData.events,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listEvents(),
    revalidateKey: active?.id ?? 'personal',
  })
  const offline = refreshOffline
  const { open: openLogin } = useLoginDrawer()
  const router = useRouter()
  const { openDetail } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const cachedEvents = useCachedRows<EventItem>('events')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
  const { rows: localEvents } = useLocalRows<LocalEvent>('event')

  useEffect(() => {
    if (search.new === true) setComposerOpen(true)
  }, [search.new])

  const closeComposer = () => {
    setComposerOpen(false)
    if (search.new) void router.navigate({ to: '/events', search: {}, replace: true })
  }

  const allEvents = useMemo<EventView[]>(
    () => mergeLocalRows<EventItem>(events, cachedEvents, localEvents),
    [events, cachedEvents, localEvents],
  )

  const scoped = useMemo(
    () =>
      offline || !signedIn
        ? allEvents
        : allEvents.filter((event) => (active ? event.workspaceId === active.id : !event.workspaceId)),
    [allEvents, active, offline, signedIn],
  )


  const eventShareUrl = (id: string) => `${window.location.origin}/events/${id}`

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
      const updated = buildPendingEventUpdate(event, { isPublic: next }, true)
      await saveLocalEvent(updated)
      await enqueuePending('event', event.id, 'upsert')
      nudgeSync()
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
    if (!event.cachedOnly && event.localOnly && event.pendingAction === 'create') {
      await deleteLocalEvent(event.id)
      await cancelPending('event', event.id)
    } else {
      const pending = buildPendingEventDelete(event)
      await saveLocalEvent(pending)
      await enqueuePending('event', event.id, 'delete')
      nudgeSync()
    }
  }

  return (
    <>
      <EntitySwitchHeader group="goals" active="events" title="Events" />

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

                  <div className="absolute left-3 top-3 flex min-w-[48px] flex-col items-center rounded-xl border border-white/5 bg-[var(--ob-badge-bg)] px-2.5 py-1.5">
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
                      <SyncStatusDot kind="event" id={event.id} />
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
                      {event.cachedOnly && (offline || !signedIn) && (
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
      />
    </>
  )
}
