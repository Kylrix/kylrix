import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CalendarDays, Clock, MapPin, Users } from 'lucide-react'
import { EmptyState } from '../components/shell/PageHeader'
import { EntitySwitchHeader } from '../components/shell/EntitySwitchHeader'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import {
  useWorkspace,
  getStoredActiveWorkspaceId,
  itemMatchesWorkspaceScope,
  workspaceScopeId,
} from '../components/workspace/WorkspaceProvider'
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
  head: () => staticPageHead('events'),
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
  const storedWorkspaceId = getStoredActiveWorkspaceId()
  const activeWorkspaceId = active ? workspaceScopeId(active) : storedWorkspaceId
  const { rows: events } = useLocalFirstCollection<EventItem>({
    cacheName: 'events',
    initialRows: loaderData.events,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listEvents(),
    revalidateKey: activeWorkspaceId ?? 'personal',
    hasScopedRows: (rows) =>
      rows.some((event) =>
        itemMatchesWorkspaceScope(active, storedWorkspaceId, event.workspaceId, event.creatorId),
      ),
  })
  const { open: openLogin } = useLoginDrawer()
  const { openShare } = useShareSidebar()
  const router = useRouter()
  const { openDetail, openCollaboratorKeys, confirmDelete } = useObjectSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const cachedEvents = useCachedRows<EventItem>('events')
  const [composerOpen, setComposerOpen] = useState(search.new === true)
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
      allEvents
        .filter((event) =>
          itemMatchesWorkspaceScope(active, storedWorkspaceId, event.workspaceId, event.creatorId),
        )
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))),
    [allEvents, active, storedWorkspaceId],
  )


  const eventShareUrl = (id: string) => `${window.location.origin}/events/${id}`

  const setEventPublic = async (event: EventView, next: boolean): Promise<string | null> => {
    const updated = buildPendingEventUpdate(event, { isPublic: next }, true)
    await saveLocalEvent(updated)
    await enqueuePending('event', event.id, 'upsert')
    nudgeSync()
    return next ? eventShareUrl(event.id) : null
  }

  const shareEvent = (event: EventView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    const title = event.title || 'Untitled'
    openShare({
      resourceType: 'event',
      resourceId: event.id,
      title,
      isPublic: event.isPublic,
      accentColor: '#22C55E',
      description: 'Share this event with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (event.isPublic ? eventShareUrl(event.id) : setEventPublic(event, true)),
      enableShare: () => setEventPublic(event, true),
      disableShare: async () => {
        await setEventPublic(event, false)
      },
    })
  }

  const showEventMenu = (event: EventView) => {
    openMenu({
      title: `Event: ${event.title || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'event',
        title: event.title || 'Untitled',
        moveItems: getMoveItems({
          kind: 'event',
          id: event.id,
          title: event.title || 'Untitled',
          row: event,
          sourceWorkspaceId: event.workspaceId ?? null,
        }),
        isPublic: event.isPublic,
        onOpen: () => openDetail('event', event.id),
        onCollaboratorKeys: () =>
          openCollaboratorKeys('event', event.id, event.title || 'Untitled'),
        onCopyText: () =>
          navigator.clipboard.writeText(
            [event.title, event.description, event.location, event.startTime]
              .filter(Boolean)
              .join('\n'),
          ),
        onToggleShare: () => shareEvent(event),
        onDelete: () => confirmDelete({ kind: 'event', id: event.id, title: event.title || 'Untitled', onConfirm: () => remove(event) }),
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

      {scoped.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="No events yet"
          description="Schedule your first event to get started."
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
                data-search-hit={`event:${event.id}`}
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
                className="ob-depth-card group flex h-full min-w-[260px] cursor-pointer flex-col overflow-hidden rounded-[28px] border border-[var(--ob-border)] bg-[var(--ob-surface)] text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-[#22C55E]/55 sm:min-w-[280px]"
              >
                <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden">
                  <div
                    className="h-full w-full transition-transform duration-400 group-hover:scale-105"
                    style={{ background: pattern }}
                    aria-hidden
                  />

                  <div className="absolute left-3 top-3 flex min-w-[48px] flex-col items-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-badge-bg)] px-2.5 py-1.5">
                    <span className="mb-1 font-mono text-[10px] font-extrabold uppercase leading-none tracking-wider text-white">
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
                      onClick={() => shareEvent(event)}
                      label={event.isPublic ? 'Manage sharing' : 'Share event'}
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
                    <div className="mb-1.5 flex items-center gap-2 text-white">
                      <Clock size={14} className="shrink-0" />
                      <span className="text-[11px] font-semibold">{timeLabel}</span>
                    </div>
                    {event.location ? (
                      <div className="flex items-center gap-2 text-white">
                        <MapPin size={14} className="shrink-0" />
                        <span className="truncate text-[11px] font-semibold">
                          {event.location}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-[var(--ob-border)] pt-3">
                    <div className="flex items-center gap-1.5 text-white">
                      <Users size={14} />
                      <span className="text-xs font-semibold">No attendees</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {updated && (
                        <span className="shrink-0 text-[10px] font-semibold text-white">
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

      <ObjectCrudSidebar
        mode="create"
        kind="event"
        open={composerOpen}
        onClose={closeComposer}
        workspaceId={activeWorkspaceId}
      />
    </>
  )
}
