import { useEffect, useRef, useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Bell,
  BellOff,
  CalendarDays,
  CalendarPlus,
  Check,
  Copy,
  Globe,
  GlobeLock,
  MapPin,
  Video,
} from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { SharedWorkspaceBar } from '../components/share/SharedWorkspaceBar'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { SignInButton } from '../components/auth/SignInButton'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { formatDateLabel, formatTimeLabel } from '../lib/format'
import { listObjectComments } from '../server/comments'
import type { EventItem, PublicEvent } from '../server/events'
import { getEvent, getPublicEvent } from '../server/events'
import { getCurrentSession } from '../server/session'
import { readCache, readCacheSync } from '../lib/offline/store'
import { getShellState } from '../lib/local-first/shell-store'
import {
  buildPendingEventDelete,
  buildPendingEventUpdate,
  deleteLocalEvent,
  getLocalEvent,
  saveLocalEvent,
} from '../lib/offline/event-store'
import type { LocalEvent } from '../lib/offline/event-store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'

function safeMeetingHref(raw: string | null | undefined): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (!trimmed) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith('//')) return null
  const candidate = hasScheme ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    return parsed.toString()
  } catch {
    return null
  }
}

export const Route = createFileRoute('/events/$id')({
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      const cached = snapshot?.user
        ? (readCacheSync<EventItem>('events')?.items.find((row) => row.id === params.id) ?? null)
        : null
      return {
        signedIn: Boolean(snapshot?.user),
        event: cached,
        shared: null as PublicEvent | null,
        comments: [] as Awaited<ReturnType<typeof listObjectComments>>,
        offline: false,
        fromServer: false,
      }
    }
    let user: Awaited<ReturnType<typeof getCurrentSession>> = null
    try {
      user = await getCurrentSession()
    } catch {
      user = null
    }

    const eventResult = user
      ? await getEvent({ data: { id: params.id } })
          .then((value) => ({ event: value, failed: false }))
          .catch(() => ({ event: null as EventItem | null, failed: true }))
      : { event: null as EventItem | null, failed: false }
    const event = eventResult.event

    if (!event) {
      const shared = await getPublicEvent({ data: { id: params.id } }).catch(() => null)
      const comments = shared
        ? await listObjectComments({ data: { targetType: 'event', targetId: shared.id } }).catch(
            () => [],
          )
        : []
      return {
        signedIn: Boolean(user),
        event: null,
        shared,
        comments,
        offline: eventResult.failed && !shared,
        fromServer: true,
      }
    }

    const comments = event.isPublic
      ? await listObjectComments({ data: { targetType: 'event', targetId: event.id } }).catch(
          () => [],
        )
      : []
    return { signedIn: true, event, shared: null, comments, offline: false, fromServer: true }
  },
  head: ({ loaderData, params }) => {
    const shared = loaderData?.shared ?? null
    const event = loaderData?.event ?? null
    const isPublic = Boolean(shared || event?.isPublic)
    const title = shared?.title || event?.title || 'Shared event'
    const description = shared?.description ?? event?.description ?? ''
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(description, 'A shared event on Kylrix.', 160),
      path: `/events/${params.id}`,
      image: ogImageUrl({ kind: 'event', id: params.id }),
      imageAlt: title,
      type: 'article',
      noindex: !isPublic && Boolean(event),
    })
  },
  component: EventDetailPage,
})

function toLocalInput(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function icsDate(value: string): string {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function downloadIcs(event: PublicEvent | EventItem) {
  const start = icsDate(event.startTime)
  const end = icsDate(event.endTime || event.startTime)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kylrix//Shared Event//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@kylrix.tech`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${event.title.replace(/[\r\n]/g, ' ')}`,
    ...(event.location ? [`LOCATION:${event.location.replace(/[\r\n]/g, ' ')}`] : []),
    ...(event.description ? [`DESCRIPTION:${event.description.replace(/\r?\n/g, '\\n')}`] : []),
    ...(event.meetingUrl ? [`URL:${event.meetingUrl}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${event.title.trim().replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'event'}.ics`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

type EventRouteData = {
  signedIn: boolean
  event: EventItem | null
  shared: PublicEvent | null
  comments: Awaited<ReturnType<typeof listObjectComments>>
  offline: boolean
  fromServer: boolean
}

function EventDetailPage() {
  const { id } = Route.useParams()
  return <EventDetailContent key={id} />
}

function EventDetailContent() {
  const { openShare } = useShareSidebar()
  const loaderData = Route.useLoaderData()
  const { id } = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()
  const [data, setData] = useState<EventRouteData>(loaderData)
  const { signedIn, event, shared, comments, offline } = data
  const [hydrated, setHydrated] = useState(loaderData.fromServer || Boolean(loaderData.event))

  const [title, setTitle] = useState(event?.title ?? '')
  const [description, setDescription] = useState(event?.description ?? '')
  const [startTime, setStartTime] = useState(toLocalInput(event?.startTime ?? null))
  const [endTime, setEndTime] = useState(toLocalInput(event?.endTime ?? null))
  const [location, setLocation] = useState(event?.location ?? '')
  const [meetingUrl, setMeetingUrl] = useState(event?.meetingUrl ?? '')
  const [isAllDay, setIsAllDay] = useState(event?.isAllDay ?? false)
  const [isPublic, setIsPublic] = useState(event?.isPublic ?? false)
  const [reminderEnabled, setReminderEnabled] = useState(event?.reminderEnabled ?? true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [cachedEvent, setCachedEvent] = useState<EventItem | null>(null)
  const [pendingEvent, setPendingEvent] = useState<LocalEvent | null>(null)
  const [offlineTitle, setOfflineTitle] = useState('')
  const [offlineDescription, setOfflineDescription] = useState('')
  const [offlineStart, setOfflineStart] = useState('')
  const [offlineEnd, setOfflineEnd] = useState('')
  const [offlineLocation, setOfflineLocation] = useState('')
  const [offlineMeetingUrl, setOfflineMeetingUrl] = useState('')
  const [offlineAllDay, setOfflineAllDay] = useState(false)
  const localMode = !event && (offline || !signedIn)
  const saveFnRef = useRef<(() => void) | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const scheduleAutosave = () => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      saveFnRef.current?.()
    }, 500)
  }
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      saveFnRef.current?.()
    }
  }, [])

  useEffect(() => {
    if (loaderData.fromServer) {
      setData(loaderData)
      setHydrated(true)
      return
    }
    setData(loaderData)
    setHydrated(Boolean(loaderData.event))
    let cancelled = false
    const isCancelled = () => cancelled
    const load = async () => {
      const snapshot = getShellState()
      const user = snapshot ? snapshot.user : await getCurrentSession().catch(() => null)
      const remoteResult = user
        ? await getEvent({ data: { id } })
            .then((value) => ({ event: value, failed: false }))
            .catch(() => ({ event: null as EventItem | null, failed: true }))
        : { event: null as EventItem | null, failed: false }
      const remote = remoteResult.event
      if (user) {
        if (isCancelled()) return
        if (remote) {
          setData({
            signedIn: true,
            event: remote,
            shared: null,
            comments: [],
            offline: false,
            fromServer: false,
          })
          setHydrated(true)
          if (remote.isPublic) {
            const nextComments = await listObjectComments({
              data: { targetType: 'event', targetId: remote.id },
            }).catch(() => [])
            if (!isCancelled()) setData((previous) => ({ ...previous, comments: nextComments }))
          }
          return
        }
      }
      const sharedEvent = await getPublicEvent({ data: { id } }).catch(() => null)
      if (isCancelled()) return
      if (sharedEvent) {
        setData({
          signedIn: Boolean(user),
          event: null,
          shared: sharedEvent,
          comments: [],
          offline: false,
          fromServer: false,
        })
        setHydrated(true)
        const nextComments = await listObjectComments({
          data: { targetType: 'event', targetId: sharedEvent.id },
        }).catch(() => [])
        if (!isCancelled()) setData((previous) => ({ ...previous, comments: nextComments }))
        return
      }
      setData({
        signedIn: Boolean(user),
        event: loaderData.event,
        shared: null,
        comments: [],
        offline: remoteResult.failed && !loaderData.event,
        fromServer: false,
      })
      setHydrated(true)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [id, loaderData])

  useEffect(() => {
    if (!localMode || shared) return
    const state = { cancelled: false }
    void (async () => {
      const local = await getLocalEvent(id)
      if (state.cancelled) return
      if (local) {
        setCachedEvent(local)
        return
      }
      const rows = await readCache<EventItem>('events')
      setCachedEvent(rows.find((row) => row.id === id) ?? null)
    })()
    return () => {
      state.cancelled = true
    }
  }, [localMode, id, shared])

  useEffect(() => {
    if (shared) return
    const state = { cancelled: false }
    void getLocalEvent(id).then((local) => {
      if (state.cancelled || !local) return
      setPendingEvent(local)
      setTitle(local.title)
      setDescription(local.description)
      setStartTime(toLocalInput(local.startTime))
      setEndTime(toLocalInput(local.endTime))
      setLocation(local.location ?? '')
      setMeetingUrl(local.meetingUrl ?? '')
      setIsAllDay(local.isAllDay)
      setIsPublic(local.isPublic)
      setReminderEnabled(local.reminderEnabled !== false)
    })
    return () => {
      state.cancelled = true
    }
  }, [id, shared])

  useEffect(() => {
    const onSynced = (syncEvent: Event) => {
      const detail = (syncEvent as CustomEvent<{ kind?: string; id?: string }>).detail
      if (detail.kind !== 'event' || detail.id !== id) return
      setPendingEvent(null)
      void router.invalidate()
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [id, router])

  useEffect(() => {
    if (!localMode || !cachedEvent) return
    setOfflineTitle(cachedEvent.title)
    setOfflineDescription(cachedEvent.description)
    setOfflineStart(toLocalInput(cachedEvent.startTime))
    setOfflineEnd(toLocalInput(cachedEvent.endTime))
    setOfflineLocation(cachedEvent.location ?? '')
    setOfflineMeetingUrl(cachedEvent.meetingUrl ?? '')
    setOfflineAllDay(cachedEvent.isAllDay)
  }, [localMode, cachedEvent])

  useEffect(() => {
    if (pendingEvent) return
    setTitle(event?.title ?? '')
    setDescription(event?.description ?? '')
    setStartTime(toLocalInput(event?.startTime ?? null))
    setEndTime(toLocalInput(event?.endTime ?? null))
    setLocation(event?.location ?? '')
    setMeetingUrl(event?.meetingUrl ?? '')
    setIsAllDay(event?.isAllDay ?? false)
    setIsPublic(event?.isPublic ?? false)
  }, [
    event?.id,
    event?.title,
    event?.description,
    event?.startTime,
    event?.endTime,
    event?.location,
    event?.meetingUrl,
    event?.isAllDay,
    event?.isPublic,
  ])

  const saveOffline = async () => {
    if (busy || !offlineTitle.trim() || !offlineStart) return
    setBusy(true)
    try {
      const base = cachedEvent as LocalEvent
      const local = buildPendingEventUpdate(
        base,
        {
          title: offlineTitle,
          description: offlineDescription,
          startTime: new Date(offlineStart).toISOString(),
          endTime: offlineEnd ? new Date(offlineEnd).toISOString() : new Date(offlineStart).toISOString(),
          location: offlineLocation.trim() ? offlineLocation : null,
          meetingUrl: offlineMeetingUrl.trim() ? offlineMeetingUrl : null,
          isAllDay: offlineAllDay,
        },
        Boolean(base.shareChanged),
      )
      await saveLocalEvent(local)
      await enqueuePending('event', local.id, 'upsert')
      nudgeSync()
      setCachedEvent(local)
      setPendingEvent(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }
  saveFnRef.current = () => {
    void saveOffline()
  }

  if (!hydrated && !event && !shared) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="min-h-[70vh]" />
      </SharedPageShell>
    )
  }

  if (shared) {
    const meetingHref = safeMeetingHref(shared.meetingUrl)
    const copyLink = async () => {
      try {
        await navigator.clipboard.writeText(window.location.href)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1600)
      } catch {
        /* clipboard unavailable */
      }
    }

    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
          <SharedWorkspaceBar
            objectType="event"
            signedIn={signedIn}
            itemData={{
              id: shared.id,
              title: shared.title,
              description: shared.description,
              status: shared.isAllDay ? 'All day' : 'Scheduled',
              dueDate: `${formatDateLabel(shared.startTime)} ${formatTimeLabel(shared.startTime, shared.isAllDay)}`,
              fields: [
                ...(shared.location ? [{ label: 'Location', value: shared.location }] : []),
                ...(shared.meetingUrl ? [{ label: 'Meeting link', value: shared.meetingUrl }] : []),
              ],
            }}
          />

          <article className="overflow-hidden rounded-[22px] border border-white/[0.08] bg-[var(--ob-surface)] shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)]">
            <div className="border-b border-white/[0.08] p-5 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366F1]/35 bg-[#6366F1]/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  <Globe size={11} />
                  Shared event
                </span>
                {shared.isAllDay && (
                  <span className="rounded-full border border-white/20 bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-semibold text-white">
                    All day
                  </span>
                )}
              </div>
              <h1 className="mt-3 break-words text-3xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)] sm:text-4xl">
                {shared.title}
              </h1>
            </div>

            <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-8">
              <div className="rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] p-4">
                <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  <CalendarDays size={12} className="text-white" />
                  Date &amp; time
                </p>
                <p className="mt-2 text-base font-bold text-white">
                  {formatDateLabel(shared.startTime)}
                </p>
                <p className="mt-0.5 text-sm font-medium text-white">
                  {shared.isAllDay
                    ? 'All day'
                    : `${formatTimeLabel(shared.startTime, false)}${
                        shared.endTime && shared.endTime !== shared.startTime
                          ? ` – ${formatTimeLabel(shared.endTime, false)}`
                          : ''
                      }`}
                </p>
              </div>

              {(shared.meetingUrl || shared.location) && (
                <div className="rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] p-4">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                    <MapPin size={12} className="text-white" />
                    Where
                  </p>
                  {shared.location && (
                    <p className="mt-2 break-words text-sm font-bold text-white">{shared.location}</p>
                  )}
                  {meetingHref && (
                    <a
                      href={meetingHref}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#6366F1] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#5254E8]"
                    >
                      <Video size={13} />
                      Join meeting
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 pb-5 sm:px-8 sm:pb-8">
              <div className="rounded-2xl border border-white/[0.08] bg-[var(--ob-canvas)] p-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  About
                </p>
                <MarkdownContent
                  content={shared.description || 'No additional details were added to this event.'}
                  className="mt-2 break-words text-[15px] leading-7 text-white"
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-[var(--ob-canvas)] px-3.5 text-xs font-semibold text-white transition-colors hover:border-white/40"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadIcs(shared)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-[var(--ob-canvas)] px-3.5 text-xs font-semibold text-white transition-colors hover:border-white/40"
                >
                  <CalendarPlus size={13} />
                  Export calendar event
                </button>
                <span className="ml-auto text-[11px] font-medium text-white">
                  Read-only shared view
                </span>
              </div>
            </div>
          </article>

          <ObjectComments
            targetType="event"
            targetId={shared.id}
            signedIn={signedIn}
            comments={comments}
          />
        </div>
      </SharedPageShell>
    )
  }

  if (localMode) {
    if (!cachedEvent) {
      return (
        <SharedPageShell signedIn={signedIn}>
          <SharedUnavailable
            icon={<CalendarDays size={22} />}
            title="This event is not available"
            description="Sign in to open this event, or ask the owner for a public link."
          />
          <div className="flex justify-center pb-12">
            <SignInButton className="inline-flex rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white" />
          </div>
        </SharedPageShell>
      )
    }

    const inputClass =
      'rounded-xl border border-white/[0.12] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white outline-none focus:border-[#6366F1]'

    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
          <Link
            to="/events"
            className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-white"
          >
            <ArrowLeft size={15} />
            Events
          </Link>
          <div className="rounded-[22px] border border-white/[0.08] bg-[var(--ob-surface)] p-5 sm:p-7">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-white">
                {formatDateLabel(cachedEvent.startTime)} ·{' '}
                {formatTimeLabel(cachedEvent.startTime, cachedEvent.isAllDay)}
              </span>
            </div>
            <input
              value={offlineTitle}
              onChange={(input) => {
                setOfflineTitle(input.target.value)
                scheduleAutosave()
              }}
              placeholder="Event title"
              maxLength={206}
              className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-white outline-none placeholder:text-[var(--ob-text-strong)] [font-family:var(--font-display)]"
            />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                type="datetime-local"
                value={offlineStart}
                onChange={(input) => {
                  setOfflineStart(input.target.value)
                  scheduleAutosave()
                }}
                className={inputClass}
              />
              <input
                type="datetime-local"
                value={offlineEnd}
                onChange={(input) => {
                  setOfflineEnd(input.target.value)
                  scheduleAutosave()
                }}
                className={inputClass}
              />
            </div>
            <label className="mt-3 flex items-center gap-2 text-xs font-medium text-white">
              <input
                type="checkbox"
                checked={offlineAllDay}
                onChange={(input) => {
                  setOfflineAllDay(input.target.checked)
                  scheduleAutosave()
                }}
                className="accent-[#6366F1]"
              />
              All day
            </label>
            <div className="mt-3 flex flex-col gap-2">
              <input
                value={offlineLocation}
                onChange={(input) => {
                  setOfflineLocation(input.target.value)
                  scheduleAutosave()
                }}
                placeholder="Location"
                className={inputClass}
              />
              <input
                value={offlineMeetingUrl}
                onChange={(input) => {
                  setOfflineMeetingUrl(input.target.value)
                  scheduleAutosave()
                }}
                placeholder="Meeting link"
                className={inputClass}
              />
            </div>
            <MarkdownEditor
              value={offlineDescription}
              onChange={(next) => {
                setOfflineDescription(next)
                scheduleAutosave()
              }}
              placeholder="What is this about?"
              minHeight={140}
              className="mt-3 text-[15px] leading-7 text-white"
            />
            <div className="mt-4 flex items-center justify-end gap-2 border-t border-white/[0.08] pt-4">
              <span className="text-xs text-white">
                {busy ? 'Saving…' : 'Saved automatically'}
              </span>
            </div>
          </div>
        </div>
      </SharedPageShell>
    )
  }

  const current = pendingEvent ?? event
  if (!current) {
    return (
      <SharedPageShell signedIn={signedIn}>
        <SharedUnavailable
          icon={<CalendarDays size={22} />}
          title="This event is not public"
          description="The link may be expired, or the owner turned sharing off."
        />
      </SharedPageShell>
    )
  }

  const save = async () => {
    if (busy || !title.trim() || !startTime) return
    setBusy(true)
    try {
      const local = buildPendingEventUpdate(
        current,
        {
          title,
          description,
          startTime: new Date(startTime).toISOString(),
          endTime: endTime ? new Date(endTime).toISOString() : new Date(startTime).toISOString(),
          location: location.trim() ? location : null,
          meetingUrl: meetingUrl.trim() ? meetingUrl : null,
          isAllDay,
        },
        Boolean((current as LocalEvent).shareChanged),
      )
      await saveLocalEvent(local)
      await enqueuePending('event', id, 'upsert')
      nudgeSync()
      setPendingEvent(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }
  saveFnRef.current = () => {
    void save()
  }

  const toggleReminder = async () => {
    if (busy) return
    setBusy(true)
    try {
      const local = buildPendingEventUpdate(
        current,
        { reminderEnabled: !reminderEnabled },
        Boolean((current as LocalEvent).shareChanged),
      )
      await saveLocalEvent(local)
      await enqueuePending('event', id, 'upsert')
      nudgeSync()
      setPendingEvent(local)
      setReminderEnabled(!reminderEnabled)
    } finally {
      setBusy(false)
    }
  }

  const shareUrl = `${window.location.origin}/events/${id}`

  const setShared = async (next: boolean): Promise<string | null> => {
    try {
      const local = buildPendingEventUpdate(current, { isPublic: next }, true)
      await saveLocalEvent(local)
      await enqueuePending('event', id, 'upsert')
      nudgeSync()
      setPendingEvent(local)
      setIsPublic(next)
      return next ? shareUrl : null
    } finally {
      setBusy(false)
    }
  }

  const openSharePanel = () => {
    openShare({
      resourceType: 'event',
      resourceId: id,
      title: title || 'Untitled',
      isPublic,
      accentColor: '#22C55E',
      description: 'Share this event with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (isPublic ? shareUrl : setShared(true)),
      enableShare: () => {
        setBusy(true)
        return setShared(true)
      },
      disableShare: async () => {
        setBusy(true)
        await setShared(false)
      },
    })
  }

  const remove = async () => {
    setBusy(true)
    try {
      if (pendingEvent?.pendingAction === 'create') {
        await deleteLocalEvent(id)
        await cancelPending('event', id)
      } else {
        const local = buildPendingEventDelete(current)
        await saveLocalEvent(local)
        await enqueuePending('event', id, 'delete')
        nudgeSync()
        setPendingEvent(local)
      }
      await navigate({ to: '/events' })
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-white/[0.12] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]'

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/events"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-white transition-colors hover:text-white"
          >
            <ArrowLeft size={15} />
            Events
          </Link>
          <div className="flex flex-wrap items-center gap-1.5">
            <ObjectFlowMenu kind="event" id={id} workspaceId={current.workspaceId} />
            <button
              type="button"
              onClick={() => void toggleReminder()}
              disabled={busy}
              aria-pressed={reminderEnabled}
              aria-label={reminderEnabled ? 'Turn off the start reminder' : 'Remind me before it starts'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
                reminderEnabled
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/10 text-white'
                  : 'border-white/20 bg-[var(--ob-surface)] text-white hover:border-white/40'
              }`}
            >
              {reminderEnabled ? <Bell size={15} /> : <BellOff size={15} />}
            </button>
            <button
              type="button"
              onClick={openSharePanel}
              disabled={busy}
              aria-pressed={isPublic}
              aria-label={isPublic ? 'Manage sharing' : 'Share publicly'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
                isPublic
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/10 text-white'
                  : 'border-white/20 bg-[var(--ob-surface)] text-white hover:border-white/40'
              }`}
            >
              {isPublic ? <GlobeLock size={15} /> : <Globe size={15} />}
            </button>
            <ObjectOverflowButton
              kind="event"
              id={current.id}
              title={title || 'Untitled'}
              workspaceId={current.workspaceId ?? null}
              row={current}
              onDelete={remove}
              disabled={busy}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-[var(--ob-surface)] text-white transition-colors hover:border-white/40 disabled:opacity-50"
            />
          </div>
        </div>

        <SharedWorkspaceBar
          objectType="event"
          signedIn={signedIn}
          itemData={{
            id: current.id,
            title: current.title,
            description: current.description,
            status: current.isAllDay ? 'All day' : 'Scheduled',
            dueDate: `${formatDateLabel(current.startTime)} ${formatTimeLabel(current.startTime, current.isAllDay)}`,
            fields: [
              ...(current.location ? [{ label: 'Location', value: current.location }] : []),
              ...(current.meetingUrl ? [{ label: 'Meeting link', value: current.meetingUrl }] : []),
            ],
          }}
        />

        {isPublic && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#6366F1]/30 bg-[#6366F1]/10 px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Globe size={13} className="text-white" />
              Anyone with this link can view the event.
            </p>
            <Link
              to="/events/$id"
              params={{ id }}
              target="_blank"
              className="text-xs font-semibold text-white hover:underline"
            >
              Open public link
            </Link>
          </div>
        )}

        <div className="rounded-[22px] border border-white/[0.08] bg-[var(--ob-surface)] p-5 sm:p-7">
          <input
            value={title}
            onChange={(input) => {
              setTitle(input.target.value)
              setSaved(false)
              scheduleAutosave()
            }}
            placeholder="Event title"
            maxLength={206}
            className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-white outline-none placeholder:text-[var(--ob-text-strong)] [font-family:var(--font-display)]"
          />
          <MarkdownEditor
            value={description}
            onChange={(next) => {
              setDescription(next)
              setSaved(false)
              scheduleAutosave()
            }}
            placeholder="Agenda, notes, or context"
            minHeight={140}
            className="mt-4 text-[15px] leading-7 text-white"
          />

          <div className="mt-5 flex flex-wrap items-end gap-3">
            <label className="flex flex-1 flex-col gap-1.5 text-[11px] font-semibold text-white">
              Starts
              <input
                type="datetime-local"
                value={startTime}
                onChange={(input) => {
                  setStartTime(input.target.value)
                  setSaved(false)
                  scheduleAutosave()
                }}
                className={inputClass}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1.5 text-[11px] font-semibold text-white">
              Ends (optional)
              <input
                type="datetime-local"
                value={endTime}
                onChange={(input) => {
                  setEndTime(input.target.value)
                  setSaved(false)
                  scheduleAutosave()
                }}
                className={inputClass}
              />
            </label>
            <label className="flex h-10 items-center gap-2 text-sm font-medium text-white">
              <input
                type="checkbox"
                checked={isAllDay}
                onChange={(input) => {
                  setIsAllDay(input.target.checked)
                  setSaved(false)
                  scheduleAutosave()
                }}
                className="accent-[#6366F1]"
              />
              All day
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[11px] font-semibold text-white">
              Location
              <input
                value={location}
                onChange={(input) => {
                  setLocation(input.target.value)
                  setSaved(false)
                  scheduleAutosave()
                }}
                placeholder="Where is it?"
                maxLength={300}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[11px] font-semibold text-white">
              Join link
              <input
                value={meetingUrl}
                onChange={(input) => {
                  setMeetingUrl(input.target.value)
                  setSaved(false)
                  scheduleAutosave()
                }}
                placeholder="Video call or meeting link"
                type="url"
                maxLength={500}
                className={inputClass}
              />
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
            <span className="text-[11px] font-medium text-white">
              {formatDateLabel(current.startTime)} · {formatTimeLabel(current.startTime, current.isAllDay)}
            </span>
            <span className="text-xs text-white">
              {busy ? 'Saving…' : 'Saved automatically'}
            </span>
          </div>
        </div>

        {current.isPublic && (
          <ObjectComments
            targetType="event"
            targetId={current.id}
            signedIn={signedIn}
            comments={comments}
          />
        )}
      </div>
    </SharedPageShell>
  )
}
