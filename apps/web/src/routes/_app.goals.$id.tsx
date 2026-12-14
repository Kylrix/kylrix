import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Bell, BellOff, CloudOff, Globe, GlobeLock, Target, Trash2 } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { CopyPublicLinkButton } from '../components/share/CopyPublicLinkButton'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel } from '../lib/format'
import type { Goal, GoalStatus } from '../server/goals'
import { createGoal, deleteGoal, getGoal, setGoalPublic, setGoalReminderEnabled, updateGoal } from '../server/goals'
import { getCurrentSession } from '../server/session'
import { readCache } from '../lib/offline/store'
import {
  buildPendingGoalDelete,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  getLocalGoal,
  saveLocalGoal,
} from '../lib/offline/goal-store'
import type { LocalGoal } from '../lib/offline/goal-store'
import { useOnlineTick } from '../lib/offline/online'

const STATUS_OPTIONS: { value: GoalStatus; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
]

const PRIORITIES = ['low', 'medium', 'high'] as const

export const Route = createFileRoute('/_app/goals/$id')({
  head: () => ({ meta: [{ title: 'Goal · Kylrix' }] }),
  loader: async ({ params }) => {
    try {
      const user = await getCurrentSession()
      const goal = user ? await getGoal({ data: { id: params.id } }) : null
      return { signedIn: Boolean(user), goal, offline: false }
    } catch {
      return { signedIn: false, goal: null, offline: true }
    }
  },
  component: GoalDetailPage,
})

function GoalDetailPage() {
  const { signedIn, goal, offline } = Route.useLoaderData()
  const { id } = Route.useParams()
  const router = useRouter()
  const navigate = useNavigate()

  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? 'todo')
  const [priority, setPriority] = useState(goal?.priority ?? 'medium')
  const [dueDate, setDueDate] = useState(goal?.dueDate?.slice(0, 10) ?? '')
  const [tags, setTags] = useState<string[]>(goal?.tags ?? [])
  const [tagDraft, setTagDraft] = useState('')
  const [isPublic, setIsPublic] = useState(goal?.isPublic ?? false)
  const [reminderEnabled, setReminderEnabled] = useState(goal?.reminderEnabled ?? true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cachedGoal, setCachedGoal] = useState<Goal | null>(null)
  const [pendingGoal, setPendingGoal] = useState<LocalGoal | null>(null)
  const [offlineTitle, setOfflineTitle] = useState('')
  const [offlineDescription, setOfflineDescription] = useState('')
  const [offlineStatus, setOfflineStatus] = useState<GoalStatus>('todo')
  const [offlinePriority, setOfflinePriority] = useState('medium')
  const [offlineDueDate, setOfflineDueDate] = useState('')
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()
  const localMode = offline || !signedIn

  useEffect(() => {
    if (!localMode) return
    const state = { cancelled: false }
    void (async () => {
      const local = await getLocalGoal(id)
      if (state.cancelled) return
      if (local) {
        setCachedGoal(local)
        return
      }
      const rows = await readCache<Goal>('goals')
      setCachedGoal(rows.find((row) => row.id === id) ?? null)
    })()
    return () => {
      state.cancelled = true
    }
  }, [localMode, id])

  useEffect(() => {
    if (localMode) return
    const state = { cancelled: false }
    void getLocalGoal(id).then((local) => {
      if (state.cancelled || !local) return
      setPendingGoal(local)
      setTitle(local.title)
      setDescription(local.description)
      setStatus(local.status)
      setPriority(local.priority)
      setDueDate(local.dueDate?.slice(0, 10) ?? '')
      setTags(local.tags)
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
      const local = await getLocalGoal(id)
      if (!local) return
      syncing.current = true
      try {
        if (local.pendingDelete) {
          if (local.pendingAction !== 'create') {
            await deleteGoal({ data: { id: local.id } })
          }
        } else if (local.pendingAction === 'create') {
          await createGoal({
            data: {
              id: local.id,
              title: local.title,
              description: local.description,
              status: local.status,
              priority: local.priority,
              dueDate: local.dueDate,
              tags: local.tags,
              workspaceId: local.workspaceId,
            },
          })
          if (local.shareChanged) {
            await setGoalPublic({ data: { id: local.id, isPublic: local.isPublic } })
          }
        } else {
          await updateGoal({
            data: {
              id: local.id,
              title: local.title,
              description: local.description,
              status: local.status,
              priority: local.priority,
              dueDate: local.dueDate,
              tags: local.tags,
            },
          })
          if (local.shareChanged) {
            await setGoalPublic({ data: { id: local.id, isPublic: local.isPublic } })
          }
        }
        await deleteLocalGoal(id)
        setPendingGoal(null)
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
    if (!localMode || !cachedGoal) return
    setOfflineTitle(cachedGoal.title)
    setOfflineDescription(cachedGoal.description)
    setOfflineStatus(cachedGoal.status)
    setOfflinePriority(cachedGoal.priority)
    setOfflineDueDate(cachedGoal.dueDate?.slice(0, 10) ?? '')
  }, [localMode, cachedGoal])

  const saveOffline = async () => {
    if (!cachedGoal || busy) return
    const dueDateValue = offlineDueDate ? new Date(`${offlineDueDate}T00:00:00`).toISOString() : null
    if (
      offlineTitle === cachedGoal.title &&
      offlineDescription === cachedGoal.description &&
      offlineStatus === cachedGoal.status &&
      offlinePriority === cachedGoal.priority &&
      dueDateValue === cachedGoal.dueDate
    ) {
      return
    }
    setBusy(true)
    try {
      const base = cachedGoal as LocalGoal
      const local = buildPendingGoalUpdate(
        base,
        {
          title: offlineTitle,
          description: offlineDescription,
          status: offlineStatus,
          priority: offlinePriority,
          dueDate: dueDateValue,
        },
        Boolean(base.shareChanged),
      )
      await saveLocalGoal(local)
      setCachedGoal(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    setTitle(goal?.title ?? '')
    setDescription(goal?.description ?? '')
    setStatus(goal?.status ?? 'todo')
    setPriority(goal?.priority ?? 'medium')
    setDueDate(goal?.dueDate?.slice(0, 10) ?? '')
    setTags(goal?.tags ?? [])
    setIsPublic(goal?.isPublic ?? false)
  }, [goal?.id, goal?.title, goal?.description, goal?.status, goal?.priority, goal?.dueDate, goal?.isPublic])

  if (localMode) {
    if (!cachedGoal) {
      return (
        <EmptyState
          icon={<Target size={22} />}
          title={offline ? 'You are offline' : 'Not saved on this device'}
          description={
            offline
              ? 'This goal is not saved on this device. Open it again when you reconnect.'
              : 'Sign in to open this goal, or create it again and it will save here first.'
          }
          action={offline ? undefined : <SignInButton />}
        />
      )
    }
    return (
      <>
        <Link
          to="/goals"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to goals
        </Link>
        <div className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
              Saved copy
            </span>
            <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
              {STATUS_OPTIONS.find((option) => option.value === cachedGoal.status)?.label ??
                cachedGoal.status}
            </span>
            <span className="ml-auto text-[11px] text-[var(--ob-text-subtle)]">
              {formatDateLabel(cachedGoal.dueDate)}
            </span>
          </div>
          <input
            value={offlineTitle}
            onChange={(event) => setOfflineTitle(event.target.value)}
            placeholder="Goal title"
            maxLength={206}
            className="w-full bg-transparent text-xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
          />
          <textarea
            value={offlineDescription}
            onChange={(event) => setOfflineDescription(event.target.value)}
            placeholder="What does done look like?"
            rows={5}
            className="mt-3 w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
          />
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
              Status
              <select
                value={offlineStatus}
                onChange={(event) => setOfflineStatus(event.target.value as GoalStatus)}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
              Priority
              <select
                value={offlinePriority}
                onChange={(event) => setOfflinePriority(event.target.value)}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] capitalize outline-none focus:border-[var(--ob-primary)]"
              >
                {PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
              Due date
              <input
                type="date"
                value={offlineDueDate}
                onChange={(event) => setOfflineDueDate(event.target.value)}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]"
              />
            </label>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--ob-border)] pt-4">
            {saved && <span className="text-xs text-[var(--ob-success)]">Saved on this device</span>}
            <button
              type="button"
              onClick={() => void saveOffline()}
              disabled={busy}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
          {cachedGoal.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {cachedGoal.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </>
    )
  }

  if (!goal) {
    return (
      <>
        <PageHeader title="Goal not found" description="It may have been moved to trash." />
        <Link
          to="/goals"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to goals
        </Link>
      </>
    )
  }

  const save = async () => {
    if (busy || !title.trim()) return
    setBusy(true)
    setError(null)
    const base = pendingGoal ?? goal
    try {
      await updateGoal({
        data: {
          id,
          title,
          description,
          status,
          priority,
          dueDate: dueDate ? new Date(`${dueDate}T00:00:00`).toISOString() : null,
          tags,
        },
      })
      await deleteLocalGoal(id)
      setPendingGoal(null)
      await router.invalidate()
      setSaved(true)
    } catch {
      const local = buildPendingGoalUpdate(
        base,
        {
          title,
          description,
          status,
          priority,
          dueDate: dueDate ? new Date(`${dueDate}T00:00:00`).toISOString() : null,
          tags,
        },
        Boolean(pendingGoal?.shareChanged),
      )
      await saveLocalGoal(local)
      setPendingGoal(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  const toggleShare = async () => {
    setBusy(true)
    setError(null)
    const base = pendingGoal ?? goal
    try {
      const result = await setGoalPublic({ data: { id, isPublic: !isPublic } })
      setIsPublic(result.isPublic)
      await deleteLocalGoal(id)
      setPendingGoal(null)
      await router.invalidate()
    } catch {
      const local = buildPendingGoalUpdate(base, { isPublic: !isPublic }, true)
      await saveLocalGoal(local)
      setPendingGoal(local)
      setIsPublic(!isPublic)
    } finally {
      setBusy(false)
    }
  }

  const toggleReminder = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await setGoalReminderEnabled({ data: { id, enabled: !reminderEnabled } })
      setReminderEnabled(result.reminderEnabled)
      await router.invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change this reminder')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteGoal({ data: { id } })
      await deleteLocalGoal(id)
      await router.invalidate()
      await navigate({ to: '/goals' })
    } catch {
      const local = buildPendingGoalDelete(pendingGoal ?? goal)
      await saveLocalGoal(local)
      setPendingGoal(local)
      await navigate({ to: '/goals' })
    } finally {
      setBusy(false)
    }
  }

  const selectClass =
    'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text)] outline-none focus:border-[var(--ob-primary)]'

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          to="/goals"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={15} />
          Goals
        </Link>
        <div className="flex items-center gap-1.5">
          {isPublic && (
            <>
              <Link
                to="/goal/$id"
                params={{ id }}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                <Globe size={12} />
                Public page
              </Link>
              <CopyPublicLinkButton path={`/goal/${id}`} />
            </>
          )}
          <ObjectFlowMenu kind="goal" id={id} workspaceId={goal.workspaceId} />
          <button
            type="button"
            onClick={() => void toggleReminder()}
            disabled={busy}
            aria-pressed={reminderEnabled}
            aria-label={reminderEnabled ? 'Turn off the due-date reminder' : 'Remind me before the due date'}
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
            aria-label={confirmDelete ? 'Confirm move to trash' : 'Move goal to trash'}
            title={confirmDelete ? 'Click again to move to trash' : 'Move goal to trash'}
            className={`flex h-8 items-center justify-center rounded-lg border border-[var(--ob-border)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50 ${
              confirmDelete
                ? 'px-2 text-xs font-semibold text-[var(--ob-danger)]'
                : 'w-8 text-[var(--ob-text-muted)] hover:text-[var(--ob-danger)]'
            }`}
          >
            {confirmDelete ? 'Trash?' : <Trash2 size={14} />}
          </button>
        </div>
      </div>

      {pendingGoal && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-xs text-[var(--ob-text-muted)]">
          <CloudOff size={13} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>Saved on this device. It syncs automatically when you reconnect.</span>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
        <input
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            setSaved(false)
          }}
          placeholder="Goal title"
          maxLength={206}
          className="w-full bg-transparent text-2xl font-semibold tracking-tight text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)]"
        />
        <textarea
          value={description}
          onChange={(event) => {
            setDescription(event.target.value)
            setSaved(false)
          }}
          placeholder="What does done look like?"
          rows={6}
          className="mt-4 min-h-[140px] w-full resize-y bg-transparent text-sm leading-7 text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)]"
        />

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            Status
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as GoalStatus)
                setSaved(false)
              }}
              className={selectClass}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            Priority
            <select
              value={priority}
              onChange={(event) => {
                setPriority(event.target.value)
                setSaved(false)
              }}
              className={`${selectClass} capitalize`}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            Due date
            <input
              type="date"
              value={dueDate}
              onChange={(event) => {
                setDueDate(event.target.value)
                setSaved(false)
              }}
              className={selectClass}
            />
          </label>
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] px-3 py-2 text-sm text-[var(--ob-danger)]">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]"
            >
              {tag}
              <button
                type="button"
                onClick={() => {
                  setTags((current) => current.filter((item) => item !== tag))
                  setSaved(false)
                }}
                aria-label={`Remove tag ${tag}`}
                className="transition-colors hover:text-[var(--ob-danger)]"
              >
                ×
              </button>
            </span>
          ))}
          <input
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault()
                const tag = tagDraft.trim().toLowerCase()
                if (tag) {
                  setTags((current) => (current.includes(tag) ? current : [...current, tag]))
                  setSaved(false)
                }
                setTagDraft('')
              }
            }}
            placeholder="Add tag"
            maxLength={40}
            className="w-20 rounded-full border border-dashed border-[var(--ob-border)] bg-transparent px-2 py-0.5 text-[10px] text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ob-border)] pt-4">
          <span className="text-[11px] text-[var(--ob-text-subtle)]">
            {goal.completedAt
              ? `Completed ${formatDateLabel(goal.completedAt)}`
              : 'Not completed yet'}
          </span>
          <div className="flex items-center gap-2">
            {saved && (
              <span className="text-xs text-[var(--ob-success)]">
                {pendingGoal ? 'Saved on this device' : 'Saved'}
              </span>
            )}
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy || !title.trim()}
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
