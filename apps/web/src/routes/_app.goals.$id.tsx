import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { useEffect, useState } from 'react'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Bell, BellOff, Globe, GlobeLock, Target } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { SignInButton } from '../components/auth/SignInButton'
import { formatDateLabel } from '../lib/format'
import type { Goal, GoalStatus } from '../server/goals'
import { getGoal } from '../server/goals'
import { getCurrentSession } from '../server/session'
import { LOCAL_FIRST_TTL_MS } from '../lib/local-first/freshness'
import { readCacheEntry, readCacheSync, writeCache } from '../lib/offline/store'
import {
  buildPendingGoalDelete,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  getLocalGoal,
  saveLocalGoal,
} from '../lib/offline/goal-store'
import type { LocalGoal } from '../lib/offline/goal-store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import { useLiveObjectRow } from '../lib/local-first/hooks'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'
import { useNativeSidebar } from '../components/sidebar/NativeSidebar'
import { DatePickerLayer } from '../components/sidebar/SidebarPickers'
import type { DatePickerMessage } from '../components/sidebar/SidebarPickers'
import {
  SidebarChoiceButton,
  useSidebarChoice,
} from '../components/settings/SidebarChoiceField'

type LiveGoal = Goal & {
  localOnly?: true
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
}

const STATUS_OPTIONS: { value: GoalStatus; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
]

const PRIORITIES = ['low', 'medium', 'high'] as const

export const Route = createFileRoute('/_app/goals/$id')({
  head: ({ loaderData, params }) => {
    const goal = loaderData?.goal ?? null
    const title = goal?.title || 'Goal'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(goal?.description, 'Track this goal on Kylrix.', 160),
      path: `/goals/${params.id}`,
      image: ogImageUrl({ kind: 'goal', id: params.id, version: goal?.updatedAt }),
      imageAlt: title,
      noindex: Boolean(goal) && !goal?.isPublic,
    })
  },
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        goal: null as Goal | null,
        offline: false,
        fromServer: false,
      }
    }
    try {
      const user = await getCurrentSession()
      const goal = user ? await getGoal({ data: { id: params.id } }) : null
      return { signedIn: Boolean(user), goal, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, goal: null, offline: true, fromServer: false }
    }
  },
  component: GoalDetailPage,
})

function GoalDetailPage() {
  const { goal: loaderGoal, offline: loaderOffline } = Route.useLoaderData()
  const { id } = Route.useParams()
  const shell = useShellSession()
  const { openShare } = useShareSidebar()
  const signedIn = Boolean(shell.user)
  const navigate = useNavigate()
  const sidebar = useNativeSidebar()
  const openChoice = useSidebarChoice()
  const initialCached = readCacheSync<Goal>('goals')?.items.find((row) => row.id === id) ?? null
  const initialGoal = loaderGoal ?? initialCached

  const [goal, setGoal] = useState<Goal | null>(initialGoal)
  const [offline, setOffline] = useState(loaderOffline)
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [title, setTitle] = useState(initialGoal?.title ?? '')
  const [description, setDescription] = useState(initialGoal?.description ?? '')
  const [status, setStatus] = useState<GoalStatus>(initialGoal?.status ?? 'todo')
  const [priority, setPriority] = useState(initialGoal?.priority ?? 'medium')
  const [dueDate, setDueDate] = useState(initialGoal?.dueDate?.slice(0, 10) ?? '')
  const [tags, setTags] = useState<string[]>(initialGoal?.tags ?? [])
  const [tagDraft, setTagDraft] = useState('')
  const [isPublic, setIsPublic] = useState(initialGoal?.isPublic ?? false)
  const [reminderEnabled, setReminderEnabled] = useState(initialGoal?.reminderEnabled ?? true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cachedGoal, setCachedGoal] = useState<Goal | null>(initialCached)
  const [pendingGoal, setPendingGoal] = useState<LocalGoal | null>(null)
  const [offlineTitle, setOfflineTitle] = useState(initialCached?.title ?? '')
  const [offlineDescription, setOfflineDescription] = useState(initialCached?.description ?? '')
  const [offlineStatus, setOfflineStatus] = useState<GoalStatus>(initialCached?.status ?? 'todo')
  const [offlinePriority, setOfflinePriority] = useState(initialCached?.priority ?? 'medium')
  const [offlineDueDate, setOfflineDueDate] = useState(initialCached?.dueDate?.slice(0, 10) ?? '')
  const localMode = offline || !signedIn
  const liveGoal = useLiveObjectRow<LiveGoal>('goal', id)

  const statusLabel = (value: GoalStatus) =>
    STATUS_OPTIONS.find((option) => option.value === value)?.label ?? value

  const openStatusChoice = (value: GoalStatus, onSelect: (next: GoalStatus) => void) => {
    openChoice({
      title: 'Goal status',
      subtitle: 'Track where this goal stands',
      options: STATUS_OPTIONS.map((option) => ({
        value: option.value,
        label: option.label,
      })),
      value,
      accent: '#A855F7',
      onSelect: (next) => onSelect(next as GoalStatus),
    })
  }

  const openPriorityChoice = (value: string, onSelect: (next: string) => void) => {
    openChoice({
      title: 'Goal priority',
      subtitle: 'Choose how urgent this goal is',
      options: PRIORITIES.map((option) => ({
        value: option,
        label: option.charAt(0).toUpperCase() + option.slice(1),
      })),
      value,
      accent: '#A855F7',
      onSelect,
    })
  }

  const openDueDatePicker = (value: string, onSelect: (next: string) => void) => {
    const key = `goal-due-date-${Date.now()}`
    sidebar.push({
      key,
      width: 460,
      title: 'Due date',
      render: (pickerApi) => (
        <DatePickerLayer
          api={pickerApi}
          parentKey={key}
          value={value || null}
          title="Due date"
          accent="#A855F7"
        />
      ),
      onMessage: (payload) => {
        const message = payload as DatePickerMessage
        onSelect(message.value ?? '')
      },
    })
  }

  useEffect(() => {
    if (!liveGoal) return
    if (liveGoal.localOnly) {
      setPendingGoal(liveGoal)
      setCachedGoal(liveGoal)
      return
    }
    setPendingGoal(null)
    if (localMode) {
      setCachedGoal(liveGoal)
      return
    }
    setGoal((previous) =>
      !previous || String(liveGoal.updatedAt) > String(previous.updatedAt) ? liveGoal : previous,
    )
  }, [liveGoal, localMode])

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
      const entry = await readCacheEntry<Goal>('goals').catch(() => null)
      setCachedGoal(entry?.items.find((row) => row.id === id) ?? null)
    })()
    return () => {
      state.cancelled = true
    }
  }, [localMode, id])

  useEffect(() => {
    if (!signedIn || localMode) return
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const entry = await readCacheEntry<Goal>('goals').catch(() => null)
      if (isCancelled()) return
      const cached = entry?.items.find((row) => row.id === id) ?? null
      if (cached && !goal) setGoal(cached)
      const savedAt = entry?.savedAt ? Date.parse(entry.savedAt) : 0
      const fresh =
        revalidateTick === 0 &&
        Boolean(entry?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && cached) {
        setOffline(false)
        return
      }
      try {
        const remote = await getGoal({ data: { id } })
        if (isCancelled() || !remote) return
        setGoal((previous) =>
          !previous || String(remote.updatedAt) >= String(previous.updatedAt) ? remote : previous,
        )
        setOffline(false)
        const rows = entry?.items ?? []
        const nextRows = rows.some((row) => row.id === remote.id)
          ? rows.map((row) =>
              row.id === remote.id && String(row.updatedAt) <= String(remote.updatedAt)
                ? remote
                : row,
            )
          : [remote, ...rows]
        void writeCache('goals', nextRows).catch(() => undefined)
      } catch {
        if (!isCancelled() && typeof navigator !== 'undefined' && navigator.onLine === false) {
          setOffline(true)
        }
      }
    })()
    return () => {
      state.cancelled = true
    }
  }, [signedIn, localMode, id, revalidateTick])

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
      setReminderEnabled(local.reminderEnabled)
    })
    return () => {
      state.cancelled = true
    }
  }, [localMode, id])

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string }>).detail
      if (detail.kind !== 'goal' || detail.id !== id) return
      setPendingGoal(null)
      setRevalidateTick((tick) => tick + 1)
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [id])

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
      await enqueuePending('goal', local.id, 'upsert')
      nudgeSync()
      setCachedGoal(local)
      setPendingGoal(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (pendingGoal) return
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
          title="This goal is not available"
          description="Sign in to open this goal, or ask the owner for a public link."
          action={<SignInButton />}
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
          <MarkdownEditor
            value={offlineDescription}
            onChange={setOfflineDescription}
            placeholder="What does done look like?"
            minHeight={140}
            className="mt-3 text-sm leading-7 text-[var(--ob-text)]"
          />
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div className="flex min-w-44 flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
              <span>Status</span>
              <SidebarChoiceButton
                value={statusLabel(offlineStatus)}
                onClick={() => openStatusChoice(offlineStatus, setOfflineStatus)}
              />
            </div>
            <div className="flex min-w-44 flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
              <span>Priority</span>
              <SidebarChoiceButton
                value={offlinePriority.charAt(0).toUpperCase() + offlinePriority.slice(1)}
                onClick={() => openPriorityChoice(offlinePriority, setOfflinePriority)}
              />
            </div>
            <div className="flex min-w-44 flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
              <span>Due date</span>
              <SidebarChoiceButton
                value={offlineDueDate ? formatDateLabel(offlineDueDate) : 'No due date'}
                onClick={() => openDueDatePicker(offlineDueDate, setOfflineDueDate)}
              />
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--ob-border)] pt-4">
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

  const activeGoal = pendingGoal ?? goal

  if (!activeGoal) {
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
    try {
      const local = buildPendingGoalUpdate(
        activeGoal,
        {
          title,
          description,
          status,
          priority,
          dueDate: dueDate ? new Date(`${dueDate}T00:00:00`).toISOString() : null,
          tags,
        },
        Boolean((activeGoal as LocalGoal).shareChanged),
      )
      await saveLocalGoal(local)
      await enqueuePending('goal', id, 'upsert')
      nudgeSync()
      setPendingGoal(local)
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  const shareUrl = `${window.location.origin}/goal/${id}`

  const setShared = async (next: boolean): Promise<string | null> => {
    setError(null)
    try {
      const local = buildPendingGoalUpdate(activeGoal, { isPublic: next }, true)
      await saveLocalGoal(local)
      await enqueuePending('goal', id, 'upsert')
      nudgeSync()
      setPendingGoal(local)
      setIsPublic(next)
      return next ? shareUrl : null
    } finally {
      setBusy(false)
    }
  }

  const openSharePanel = () => {
    openShare({
      resourceType: 'goal',
      resourceId: id,
      title: title || 'Untitled',
      isPublic,
      accentColor: '#A855F7',
      description: 'Share this goal with a public link. Stop sharing anytime from this panel.',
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

  const toggleReminder = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const local = buildPendingGoalUpdate(
        activeGoal,
        { reminderEnabled: !reminderEnabled },
        Boolean((activeGoal as LocalGoal).shareChanged),
      )
      await saveLocalGoal(local)
      await enqueuePending('goal', id, 'upsert')
      nudgeSync()
      setPendingGoal(local)
      setReminderEnabled(!reminderEnabled)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      if (pendingGoal && !pendingGoal.pendingAction && !goal) {
        await deleteLocalGoal(id)
        await cancelPending('goal', id)
      } else if (pendingGoal?.pendingAction === 'create') {
        await deleteLocalGoal(id)
        await cancelPending('goal', id)
      } else {
        const local = buildPendingGoalDelete(activeGoal)
        await saveLocalGoal(local)
        await enqueuePending('goal', id, 'delete')
        nudgeSync()
      }
      await navigate({ to: '/goals' })
    } finally {
      setBusy(false)
    }
  }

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
          <ObjectFlowMenu kind="goal" id={id} workspaceId={activeGoal.workspaceId} />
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
            onClick={openSharePanel}
            disabled={busy}
            aria-pressed={isPublic}
            aria-label={isPublic ? 'Manage sharing' : 'Share publicly'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
              isPublic
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
            }`}
          >
            {isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
          </button>
          <ObjectOverflowButton
            kind="goal"
            id={goal.id}
            title={title || 'Untitled'}
            workspaceId={goal.workspaceId ?? null}
            row={goal}
            onDelete={remove}
            disabled={busy}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ob-border)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
          />
        </div>
      </div>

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
        <MarkdownEditor
          value={description}
          onChange={(next) => {
            setDescription(next)
            setSaved(false)
          }}
          placeholder="What does done look like?"
          minHeight={140}
          className="mt-4 text-sm leading-7 text-[var(--ob-text)]"
        />

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex min-w-44 flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            <span>Status</span>
            <SidebarChoiceButton
              value={statusLabel(status)}
              onClick={() =>
                openStatusChoice(status, (next) => {
                  setStatus(next)
                  setSaved(false)
                })
              }
            />
          </div>
          <div className="flex min-w-44 flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            <span>Priority</span>
            <SidebarChoiceButton
              value={priority.charAt(0).toUpperCase() + priority.slice(1)}
              onClick={() =>
                openPriorityChoice(priority, (next) => {
                  setPriority(next)
                  setSaved(false)
                })
              }
            />
          </div>
          <div className="flex min-w-44 flex-col gap-1 text-xs text-[var(--ob-text-muted)]">
            <span>Due date</span>
            <SidebarChoiceButton
              value={dueDate ? formatDateLabel(dueDate) : 'No due date'}
              onClick={() =>
                openDueDatePicker(dueDate, (next) => {
                  setDueDate(next)
                  setSaved(false)
                })
              }
            />
          </div>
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
            {activeGoal.completedAt
              ? `Completed ${formatDateLabel(activeGoal.completedAt)}`
              : 'Not completed yet'}
          </span>
          <div className="flex items-center gap-2">
            {saved && (
              <span className="text-xs text-[var(--ob-success)]">Saved</span>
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
