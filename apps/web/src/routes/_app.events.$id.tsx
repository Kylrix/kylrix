import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, redirect, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Bell, BellOff, CalendarDays, CloudOff, Globe, GlobeLock, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { CopyPublicLinkButton } from '../components/share/CopyPublicLinkButton'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel, formatTimeLabel } from '../lib/format'
import type { EventItem } from '../server/events'
import {
  createEvent,
  deleteEvent,
  getEvent,
  getPublicEvent,
  setEventPublic,
  setEventReminderEnabled,
  updateEvent,
} from '../server/events'
import { readCache } from '../lib/offline/store'
import { getCurrentSession } from '../server/session'
import {
  buildPendingEventDelete,
  buildPendingEventUpdate,
  deleteLocalEvent,
  getLocalEvent,
  saveLocalEvent,
} from '../lib/offline/event-store'
import type { LocalEvent } from '../lib/offline/event-store'
import { useOnlineTick } from '../lib/offline/online'

export const Route = createFileRoute('/_app/events/$id')({
  head: () => ({ meta: [{ title: 'Event · Kylrix' }] }),
  loader: async ({ params }) => {
    let user: Awaited<ReturnType<typeof getCurrentSession>> = null
    try {
      user = await getCurrentSession()
    } catch {
      return { signedIn: false, event: null, offline: true }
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
      if (shared) {
        throw redirect({ to: '/e/$id', params: { id: params.id } })
      }
      return { signedIn: Boolean(user), event: null, offline: loadFailed }
    }

    return { signedIn: true, event, offline: false }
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

function EventDetailPage() {
  const { signedIn, event, offline } = Route.useLoaderData()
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
  const localMode = offline || !signedIn

  useEffect(() => {
    if (!localMode) return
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
  }, [localMode, id])

  useEffect(() => {
    if (localMode) return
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
    })
    return () => {
      state.cancelled = true
    }
  }, [offline, id])

  useEffect(() => {
    if (offline || !signedIn || syncing.current) return
    const state = { cancelled: false }
    void (async () => {
      const local = await getLocalEvent(id)
      if (!local) return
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
        // Stays queued for the next reconnect.
      } finally {
        syncing.current = false
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [onlineTick, offline, signedIn, id, router])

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

  if (localMode) {
    if (!cachedEvent) {
      return (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title={offline ? 'You are offline' : 'Not saved on this device'}
          description={
            offline
              ? 'This event is not saved on this device. Open it again when you reconnect.'
              : 'Sign in to open this event, or create it again and it will save here first.'
          }
          action={offline ? undefined : <SignInButton />}
        />
      )
    }
    return (
      <>
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to events
        </Link>
        <div className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
              Saved copy
            </span>
            <span className="text-[11px] text-[var(--ob-text-subtle)]">
              {formatDateLabel(cachedEvent.startTime)} ·{' '}
              {formatTimeLabel(cachedEvent.startTime, cachedEvent.isAllDay)}
            </span>
          </div>
          <input
            value={offlineTitle}
            onChange={(input) => setOfflineTitle(input.target.value)}
            placeholder="Event title"
            maxLength={206}
            className="w-full bg-transparent text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
          />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              type="datetime-local"
              value={offlineStart}
              onChange={(input) => setOfflineStart(input.target.value)}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
            <input
              type="datetime-local"
              value={offlineEnd}
              onChange={(input) => setOfflineEnd(input.target.value)}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
            />
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-[var(--ob-text-muted)]">
            <input
              type="checkbox"
              checked={offlineAllDay}
              onChange={(input) => setOfflineAllDay(input.target.checked)}
            />
            All day
          </label>
          <div className="mt-3 flex flex-col gap-2">
            <input
              value={offlineLocation}
              onChange={(input) => setOfflineLocation(input.target.value)}
              placeholder="Location"
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
            <input
              value={offlineMeetingUrl}
              onChange={(input) => setOfflineMeetingUrl(input.target.value)}
              placeholder="Meeting link"
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
          </div>
          <textarea
            value={offlineDescription}
            onChange={(input) => setOfflineDescription(input.target.value)}
            placeholder="What is this about?"
            rows={5}
            className="mt-3 w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
          />
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--ob-border)] pt-4">
            {saved && <span className="text-xs text-[var(--ob-success)]">Saved on this device</span>}
            <button
              type="button"
              onClick={() => void saveOffline()}
              disabled={busy || !offlineTitle.trim() || !offlineStart}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </>
    )
  }

  if (!event) {
    return (
      <>
        <PageHeader title="Event not found" description="It may have been deleted." />
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to events
        </Link>
      </>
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
    'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]'

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={15} />
          Events
        </Link>
        <div className="flex items-center gap-1.5">
          {isPublic && (
            <>
              <Link
                to="/e/$id"
                params={{ id }}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                <Globe size={12} />
                Public page
              </Link>
              <CopyPublicLinkButton path={`/e/${id}`} />
            </>
          )}
          <ObjectFlowMenu kind="event" id={id} workspaceId={event.workspaceId} />
          <button
            type="button"
            onClick={() => void toggleReminder()}
            disabled={busy}
            aria-pressed={reminderEnabled}
            aria-label={reminderEnabled ? 'Turn off the start reminder' : 'Remind me before it starts'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
              reminderEnabled
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            {reminderEnabled ? <Bell size={14} /> : <BellOff size={14} />}
          </button>
          <button
            type="button"
            onClick={() => void toggleShare()}
            disabled={busy}
            aria-pressed={isPublic}
            aria-label={isPublic ? 'Stop sharing publicly' : 'Share publicly'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
              isPublic
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            {isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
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
            className={`flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              confirmDelete
                ? 'px-2 text-xs font-semibold text-[var(--ob-danger)]'
                : 'w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]'
            }`}
          >
            {confirmDelete ? 'Delete?' : <Trash2 size={14} />}
          </button>
        </div>
      </div>

      {pendingEvent && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-xs text-[var(--ob-text-muted)]">
          <CloudOff size={13} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>Saved on this device. It syncs automatically when you reconnect.</span>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
        <input
          value={title}
          onChange={(input) => {
            setTitle(input.target.value)
            setSaved(false)
          }}
          placeholder="Event title"
          maxLength={206}
          className="w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
        />
        <textarea
          value={description}
          onChange={(input) => {
            setDescription(input.target.value)
            setSaved(false)
          }}
          placeholder="Agenda, notes, or context"
          rows={5}
          className="mt-4 min-h-[120px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
        />

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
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
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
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
          <label className="flex items-center gap-2 pb-2.5 text-sm text-[var(--ob-text)]">
            <input
              type="checkbox"
              checked={isAllDay}
              onChange={(input) => {
                setIsAllDay(input.target.checked)
                setSaved(false)
              }}
              className="accent-[var(--ob-primary)]"
            />
            All day
          </label>
        </div>

        <label className="mt-3 flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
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

        <label className="mt-3 flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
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

        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4">
          <span className="text-[11px] text-[var(--ob-text-subtle)]">
            {formatDateLabel(event.startTime)} · {formatTimeLabel(event.startTime, event.isAllDay)}
          </span>
          <div className="flex items-center gap-2">
            {saved && (
              <span className="text-xs text-[var(--ob-success)]">
                {pendingEvent ? 'Saved on this device' : 'Saved'}
              </span>
            )}
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy || !title.trim() || !startTime}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
