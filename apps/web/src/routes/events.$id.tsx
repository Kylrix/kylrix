import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Bell,
  BellOff,
  CalendarDays,
  CalendarPlus,
  Check,
  CloudOff,
  Copy,
  Globe,
  GlobeLock,
  MapPin,
  Trash2,
  Video,
} from 'lucide-react'
import { ObjectComments } from '../components/comments/ObjectComments'
import { SharedPageShell, SharedUnavailable } from '../components/share/SharedPageShell'
import { SharedWorkspaceBar } from '../components/share/SharedWorkspaceBar'
import { SignInButton } from '../components/auth/SignInButton'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { formatDateLabel, formatTimeLabel } from '../lib/format'
import { listObjectComments } from '../server/comments'
import type { EventItem, PublicEvent } from '../server/events'
import {
  createEvent,
  deleteEvent,
  getEvent,
  getPublicEvent,
  setEventPublic,
  setEventReminderEnabled,
  updateEvent,
} from '../server/events'
import { getCurrentSession } from '../server/session'
import { readCache } from '../lib/offline/store'
import {
  buildPendingEventDelete,
  buildPendingEventUpdate,
  deleteLocalEvent,
  getLocalEvent,
  saveLocalEvent,
} from '../lib/offline/event-store'
import type { LocalEvent } from '../lib/offline/event-store'
import { useOnlineTick } from '../lib/offline/online'

export const Route = createFileRoute('/events/$id')({
  head: () => ({ meta: [{ title: 'Event · Kylrix' }] }),
  loader: async ({ params }) => {
    let user: Awaited<ReturnType<typeof getCurrentSession>> = null
    try {
      user = await getCurrentSession()
    } catch {
      user = null
    }

    let event: EventItem | null = null
    let loadFailed = false
    if (user) {
      try {
        event = await getEvent({ data: { id: params.id } })
      } catch {
        loadFailed = true
      }
    }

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
        offline: loadFailed && !shared,
      }
    }

    const comments = event.isPublic
      ? await listObjectComments({ data: { targetType: 'event', targetId: event.id } }).catch(
          () => [],
        )
      : []
    return { signedIn: true, event, shared: null, comments, offline: false }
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
    `UID:${event.id}@kylrix.space`,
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

function EventDetailPage() {
  const { signedIn, event, shared, comments, offline } = Route.useLoaderData()
  const { id } = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()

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
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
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
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()
  const localMode = !event && (offline || !signedIn)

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
    if (!localMode) return
    void getLocalEvent(id).then((local) => {
      if (!local) return
      setPendingEvent(local)
      setTitle(local.title)
      setDescription(local.description)
      setStartTime(toLocalInput(local.startTime))
      setEndTime(toLocalInput(local.endTime))
      setLocation(local.location ?? '')
      setMeetingUrl(local.meetingUrl ?? '')
      setIsAllDay(local.isAllDay)
      setIsPublic(local.isPublic)
    })
  }, [offline, id, localMode])

  useEffect(() => {
    if (offline || !signedIn || syncing.current || !event) return
    const state = { cancelled: false }
    void (async () => {
      const local = await getLocalEvent(id)
      if (state.cancelled || !local) return
      syncing.current = true
      try {
        if (local.pendingDelete) {
          if (local.pendingAction !== 'create') {
            await deleteEvent({ data: { id: local.id } })
          }
        } else if (local.pendingAction === 'create') {
          await createEvent({
            data: {
              id: local.id,
              title: local.title,
              description: local.description,
              startTime: local.startTime,
              endTime: local.endTime,
              location: local.location ?? '',
              meetingUrl: local.meetingUrl ?? '',
              isAllDay: local.isAllDay,
              workspaceId: local.workspaceId,
            },
          })
          if (local.shareChanged) {
            await setEventPublic({ data: { id: local.id, isPublic: local.isPublic } })
          }
        } else {
          await updateEvent({
            data: {
              id: local.id,
              title: local.title,
              description: local.description,
              startTime: local.startTime,
              endTime: local.endTime,
              location: local.location,
              meetingUrl: local.meetingUrl,
              isAllDay: local.isAllDay,
            },
          })
          if (local.shareChanged) {
            await setEventPublic({ data: { id: local.id, isPublic: local.isPublic } })
          }
        }
        await deleteLocalEvent(id)
        setPendingEvent(null)
        await router.invalidate()
      } catch {
        /* stays queued for the next reconnect */
      } finally {
        syncing.current = false
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [onlineTick, offline, signedIn, id, router, event])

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
    if (!cachedEvent || busy || !offlineTitle.trim() || !offlineStart) return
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
      setCachedEvent(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  if (shared && !event) {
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

          <article className="overflow-hidden rounded-[22px] border border-white/[0.08] bg-black shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)]">
            <div className="border-b border-white/[0.08] p-5 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366F1]/35 bg-[#6366F1]/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#6366F1]">
                  <Globe size={11} />
                  Shared event
                </span>
                {shared.isAllDay && (
                  <span className="rounded-full border border-white/20 bg-[#161412] px-2.5 py-1 text-[11px] font-semibold text-white">
                    All day
                  </span>
                )}
              </div>
              <h1 className="mt-3 break-words text-3xl font-extrabold leading-tight tracking-tight text-white [font-family:var(--font-display)] sm:text-4xl">
                {shared.title}
              </h1>
            </div>

            <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-8">
              <div className="rounded-2xl border border-white/[0.08] bg-[#161412] p-4">
                <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  <CalendarDays size={12} className="text-[#6366F1]" />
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
                <div className="rounded-2xl border border-white/[0.08] bg-[#161412] p-4">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                    <MapPin size={12} className="text-[#6366F1]" />
                    Where
                  </p>
                  {shared.location && (
                    <p className="mt-2 break-words text-sm font-bold text-white">{shared.location}</p>
                  )}
                  {shared.meetingUrl && (
                    <a
                      href={shared.meetingUrl}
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
              <div className="rounded-2xl border border-white/[0.08] bg-[#141210] p-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  About
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-7 text-white">
                  {shared.description || 'No additional details were added to this event.'}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-[#161412] px-3.5 text-xs font-semibold text-white transition-colors hover:border-white/40"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadIcs(shared)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-[#161412] px-3.5 text-xs font-semibold text-white transition-colors hover:border-white/40"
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
            title={offline ? 'You are offline' : 'Not saved on this device'}
            description={
              offline
                ? 'This event is not saved on this device. Open it again when you reconnect.'
                : 'Sign in to open this event, or ask the owner for a public link.'
            }
          />
          {!offline && (
            <div className="flex justify-center pb-12">
              <SignInButton className="inline-flex rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white" />
            </div>
          )}
        </SharedPageShell>
      )
    }

    const inputClass =
      'rounded-xl border border-white/[0.12] bg-[#0B0A09] px-3 py-2 text-sm text-white outline-none focus:border-[#6366F1]'

    return (
      <SharedPageShell signedIn={signedIn}>
        <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
          <Link
            to="/events"
            className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-[#6366F1]"
          >
            <ArrowLeft size={15} />
            Events
          </Link>
          <div className="rounded-[22px] border border-white/[0.08] bg-black p-5 sm:p-7">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
                Saved copy
              </span>
              <span className="text-[11px] font-medium text-white">
                {formatDateLabel(cachedEvent.startTime)} ·{' '}
                {formatTimeLabel(cachedEvent.startTime, cachedEvent.isAllDay)}
              </span>
            </div>
            <input
              value={offlineTitle}
              onChange={(input) => setOfflineTitle(input.target.value)}
              placeholder="Event title"
              maxLength={206}
              className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-white outline-none placeholder:text-white/35 [font-family:var(--font-display)]"
            />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                type="datetime-local"
                value={offlineStart}
                onChange={(input) => setOfflineStart(input.target.value)}
                className={inputClass}
              />
              <input
                type="datetime-local"
                value={offlineEnd}
                onChange={(input) => setOfflineEnd(input.target.value)}
                className={inputClass}
              />
            </div>
            <label className="mt-3 flex items-center gap-2 text-xs font-medium text-white">
              <input
                type="checkbox"
                checked={offlineAllDay}
                onChange={(input) => setOfflineAllDay(input.target.checked)}
                className="accent-[#6366F1]"
              />
              All day
            </label>
            <div className="mt-3 flex flex-col gap-2">
              <input
                value={offlineLocation}
                onChange={(input) => setOfflineLocation(input.target.value)}
                placeholder="Location"
                className={inputClass}
              />
              <input
                value={offlineMeetingUrl}
                onChange={(input) => setOfflineMeetingUrl(input.target.value)}
                placeholder="Meeting link"
                className={inputClass}
              />
            </div>
            <textarea
              value={offlineDescription}
              onChange={(input) => setOfflineDescription(input.target.value)}
              placeholder="What is this about?"
              rows={6}
              className="mt-3 w-full resize-y bg-transparent text-[15px] leading-7 text-white outline-none placeholder:text-white/35"
            />
            <div className="mt-4 flex items-center justify-end gap-2 border-t border-white/[0.08] pt-4">
              {saved && <span className="text-xs text-emerald-400">Saved on this device</span>}
              <button
                type="button"
                onClick={() => void saveOffline()}
                disabled={busy || !offlineTitle.trim() || !offlineStart}
                className="rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      </SharedPageShell>
    )
  }

  if (!event) {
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
    setError(null)
    const base = pendingEvent ?? event
    try {
      await updateEvent({
        data: {
          id,
          title,
          description,
          startTime: new Date(startTime).toISOString(),
          endTime: endTime ? new Date(endTime).toISOString() : new Date(startTime).toISOString(),
          location: location.trim() ? location : null,
          meetingUrl: meetingUrl.trim() ? meetingUrl : null,
          isAllDay,
        },
      })
      await deleteLocalEvent(id)
      setPendingEvent(null)
      await router.invalidate()
      setSaved(true)
    } catch {
      const local = buildPendingEventUpdate(
        base,
        {
          title,
          description,
          startTime: new Date(startTime).toISOString(),
          endTime: endTime ? new Date(endTime).toISOString() : new Date(startTime).toISOString(),
          location: location.trim() ? location : null,
          meetingUrl: meetingUrl.trim() ? meetingUrl : null,
          isAllDay,
        },
        Boolean(pendingEvent?.shareChanged),
      )
      await saveLocalEvent(local)
      setPendingEvent(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  const toggleReminder = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await setEventReminderEnabled({ data: { id, enabled: !reminderEnabled } })
      setReminderEnabled(result.reminderEnabled)
      await router.invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change this reminder')
    } finally {
      setBusy(false)
    }
  }

  const toggleShare = async () => {
    setBusy(true)
    setError(null)
    const base = pendingEvent ?? event
    try {
      const result = await setEventPublic({ data: { id, isPublic: !isPublic } })
      setIsPublic(result.isPublic)
      await deleteLocalEvent(id)
      setPendingEvent(null)
      await router.invalidate()
    } catch {
      const local = buildPendingEventUpdate(base, { isPublic: !isPublic }, true)
      await saveLocalEvent(local)
      setPendingEvent(local)
      setIsPublic(!isPublic)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteEvent({ data: { id } })
      await deleteLocalEvent(id)
      await router.invalidate()
      await navigate({ to: '/events' })
    } catch {
      const local = buildPendingEventDelete(pendingEvent ?? event)
      await saveLocalEvent(local)
      setPendingEvent(local)
      await navigate({ to: '/events' })
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-white/[0.12] bg-[#0B0A09] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-[#6366F1]'

  return (
    <SharedPageShell signedIn={signedIn}>
      <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/events"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-white transition-colors hover:text-[#6366F1]"
          >
            <ArrowLeft size={15} />
            Events
          </Link>
          <div className="flex flex-wrap items-center gap-1.5">
            <ObjectFlowMenu kind="event" id={id} workspaceId={event.workspaceId} />
            <button
              type="button"
              onClick={() => void toggleReminder()}
              disabled={busy}
              aria-pressed={reminderEnabled}
              aria-label={reminderEnabled ? 'Turn off the start reminder' : 'Remind me before it starts'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
                reminderEnabled
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/10 text-[#6366F1]'
                  : 'border-white/20 bg-black text-white hover:border-white/40'
              }`}
            >
              {reminderEnabled ? <Bell size={15} /> : <BellOff size={15} />}
            </button>
            <button
              type="button"
              onClick={() => void toggleShare()}
              disabled={busy}
              aria-pressed={isPublic}
              aria-label={isPublic ? 'Stop sharing publicly' : 'Share publicly'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
                isPublic
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/10 text-[#6366F1]'
                  : 'border-white/20 bg-black text-white hover:border-white/40'
              }`}
            >
              {isPublic ? <GlobeLock size={15} /> : <Globe size={15} />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true)
                  return
                }
                setConfirmDelete(false)
                void remove()
              }}
              disabled={busy}
              aria-label={confirmDelete ? 'Confirm delete event' : 'Delete event'}
              title={confirmDelete ? 'Click again to delete' : 'Delete event'}
              className={`flex h-9 items-center justify-center rounded-xl border border-white/20 bg-black transition-colors hover:border-red-500/50 hover:text-red-400 disabled:opacity-50 ${
                confirmDelete ? 'px-2.5 text-xs font-semibold text-red-400' : 'w-9 text-white'
              }`}
            >
              {confirmDelete ? 'Delete?' : <Trash2 size={15} />}
            </button>
          </div>
        </div>

        <SharedWorkspaceBar
          objectType="event"
          signedIn={signedIn}
          itemData={{
            id: event.id,
            title: event.title,
            description: event.description,
            status: event.isAllDay ? 'All day' : 'Scheduled',
            dueDate: `${formatDateLabel(event.startTime)} ${formatTimeLabel(event.startTime, event.isAllDay)}`,
            fields: [
              ...(event.location ? [{ label: 'Location', value: event.location }] : []),
              ...(event.meetingUrl ? [{ label: 'Meeting link', value: event.meetingUrl }] : []),
            ],
          }}
        />

        {pendingEvent && (
          <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-white/[0.12] bg-[#161412] px-4 py-3 text-xs text-white">
            <CloudOff size={13} className="shrink-0" />
            <span>Saved on this device. It syncs automatically when you reconnect.</span>
          </div>
        )}

        {isPublic && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#6366F1]/30 bg-[#6366F1]/10 px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Globe size={13} className="text-[#6366F1]" />
              Anyone with this link can view the event.
            </p>
            <Link
              to="/events/$id"
              params={{ id }}
              target="_blank"
              className="text-xs font-semibold text-[#6366F1] hover:underline"
            >
              Open public link
            </Link>
          </div>
        )}

        <div className="rounded-[22px] border border-white/[0.08] bg-black p-5 sm:p-7">
          <input
            value={title}
            onChange={(input) => {
              setTitle(input.target.value)
              setSaved(false)
            }}
            placeholder="Event title"
            maxLength={206}
            className="w-full bg-transparent text-3xl font-extrabold tracking-tight text-white outline-none placeholder:text-white/35 [font-family:var(--font-display)]"
          />
          <textarea
            value={description}
            onChange={(input) => {
              setDescription(input.target.value)
              setSaved(false)
            }}
            placeholder="Agenda, notes, or context"
            rows={5}
            className="mt-4 min-h-[130px] w-full resize-y bg-transparent text-[15px] leading-7 text-white outline-none placeholder:text-white/35"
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
                }}
                placeholder="Video call or meeting link"
                type="url"
                maxLength={500}
                className={inputClass}
              />
            </label>
          </div>

          {error && (
            <p className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
            <span className="text-[11px] font-medium text-white">
              {formatDateLabel(event.startTime)} · {formatTimeLabel(event.startTime, event.isAllDay)}
            </span>
            <div className="flex items-center gap-2">
              {saved && (
                <span className="text-xs text-emerald-400">
                  {pendingEvent ? 'Saved on this device' : 'Saved'}
                </span>
              )}
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !title.trim() || !startTime}
                className="rounded-xl bg-[#6366F1] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#5254E8] disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>

        {event.isPublic && (
          <ObjectComments
            targetType="event"
            targetId={event.id}
            signedIn={signedIn}
            comments={comments}
          />
        )}
      </div>
    </SharedPageShell>
  )
}
