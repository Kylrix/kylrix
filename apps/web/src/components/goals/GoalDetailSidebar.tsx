import { useEffect, useRef, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import {
  Bell,
  BellOff,
  Calendar,
  Globe,
  GlobeLock,
  Plus,
  Tag as TagIcon,
  Target,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import {
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  toDateInputValue,
} from '../sidebar/SidebarChrome'
import {
  DatePickerLayer,
  TagPickerLayer,
} from '../sidebar/SidebarPickers'
import type {
  DatePickerMessage,
  TagPickerMessage,
} from '../sidebar/SidebarPickers'
import { formatDateLabel } from '../../lib/format'
import { getGoal } from '../../server/goals'
import type { Goal, GoalStatus } from '../../server/goals'
import { readCacheEntry, readCacheSync } from '../../lib/offline/store'
import { LOCAL_FIRST_TTL_MS } from '../../lib/local-first/freshness'
import {
  buildPendingGoalDelete,
  buildPendingGoalUpdate,
  deleteLocalGoal,
  getLocalGoal,
  saveLocalGoal,
} from '../../lib/offline/goal-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { nudgeSync } from '../../lib/local-first/sync'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { useShareSidebar } from '../share/ShareSidebarProvider'

const STATUS_OPTIONS: { value: GoalStatus; label: string; color: string }[] = [
  { value: 'todo', label: 'To do', color: 'var(--ob-text-muted)' },
  { value: 'in_progress', label: 'In progress', color: 'var(--ob-tone-indigo)' },
  { value: 'done', label: 'Done', color: 'var(--ob-tone-emerald)' },
  { value: 'blocked', label: 'Blocked', color: 'var(--ob-tone-red)' },
]

const PRIORITY_COLORS: Record<string, string> = {
  low: 'var(--ob-tone-green)',
  medium: 'var(--ob-tone-indigo)',
  high: 'var(--ob-tone-amber)',
}

type GoalView = Goal & { localOnly?: boolean; pendingAction?: 'create' | 'update'; shareChanged?: boolean }

type GoalPatch = Partial<
  Pick<
    Goal,
    'title' | 'description' | 'status' | 'priority' | 'dueDate' | 'tags' | 'isPublic' | 'reminderEnabled'
  >
>

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

export function GoalDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const sidebar = useNativeSidebar()
  const { openShare } = useShareSidebar()
  const initialCached = readCacheSync<Goal>('goals')?.items.find((row) => row.id === id) ?? null
  const [goal, setGoal] = useState<GoalView | null>(initialCached)
  const [title, setTitle] = useState(initialCached?.title ?? '')
  const [description, setDescription] = useState(initialCached?.description ?? '')
  const [status, setStatus] = useState<GoalStatus>(initialCached?.status ?? 'todo')
  const [priority, setPriority] = useState(initialCached?.priority ?? 'medium')
  const [dueDate, setDueDate] = useState(initialCached?.dueDate ?? '')
  const [tags, setTags] = useState<string[]>(initialCached?.tags ?? [])
  const [reminderEnabled, setReminderEnabled] = useState(initialCached?.reminderEnabled ?? true)
  const [loading, setLoading] = useState(!initialCached)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const goalRef = useRef<GoalView | null>(goal)
  goalRef.current = goal
  const timerRef = useRef<number | null>(null)
  const pendingPatchRef = useRef<GoalPatch | null>(null)
  const dirtyRef = useRef(false)
  const savePatchRef = useRef<
    (patch: GoalPatch, shareChanged?: boolean, typing?: boolean) => Promise<void>
  >(async () => {})

  const applyGoal = (next: GoalView | null) => {
    setGoal(next)
    setTitle(next?.title ?? '')
    setDescription(next?.description ?? '')
    setStatus(next?.status ?? 'todo')
    setPriority(next?.priority ?? 'medium')
    setDueDate(next?.dueDate ?? '')
    setTags(next?.tags ?? [])
    setReminderEnabled(next?.reminderEnabled ?? true)
  }

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: (GoalView & { pendingDelete?: boolean }) | null = null
      try {
        local = await getLocalGoal(id)
      } catch {
        local = null
      }
      if (isCancelled()) return
      if (local?.pendingDelete) {
        applyGoal(null)
        setLoading(false)
        return
      }
      if (local) {
        applyGoal(local)
        setLoading(false)
      }
      const cacheEntry = await readCacheEntry<Goal>('goals').catch(() => null)
      if (isCancelled()) return
      const cached = cacheEntry?.items.find((row) => row.id === id) ?? null
      if (!local && cached) {
        applyGoal(cached)
        setLoading(false)
      }
      if (!local && !cached) setLoading(false)
      if (local?.localOnly) return
      const savedAt = cacheEntry?.savedAt ? Date.parse(cacheEntry.savedAt) : 0
      const fresh =
        Boolean(cacheEntry?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && (cached || local)) return
      let remote: Goal | null = null
      try {
        remote = await getGoal({ data: { id } }).catch(() => null)
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (remote && !local && !dirtyRef.current) applyGoal(remote)
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id])

  const liveGoal = useLiveObjectRow<GoalView>('goal', id)
  useEffect(() => {
    if (!liveGoal) return
    const current = goalRef.current
    if (current && String(liveGoal.updatedAt) <= String(current.updatedAt)) return
    const dirty =
      dirtyRef.current ||
      Boolean(timerRef.current) ||
      Boolean(pendingPatchRef.current)
    if (dirty) {
      goalRef.current = liveGoal
      setGoal(liveGoal)
      return
    }
    applyGoal(liveGoal)
    setLoading(false)
  }, [liveGoal])

  const patchLocal = async (patch: GoalPatch, shareChanged = false, typing = false) => {
    const base = goalRef.current
    if (!base) return
    const local = buildPendingGoalUpdate(base, patch, shareChanged)
    goalRef.current = local
    setGoal(local)
    await saveLocalGoal(local)
    await enqueuePending('goal', local.id, 'upsert', typing ? { typing: true } : {})
    nudgeSync(typing ? { typing: true } : {})
    setSaved(true)
  }
  savePatchRef.current = patchLocal

  useEffect(() => {
    if (!goal || loading) return
    if (!title.trim()) {
      dirtyRef.current = true
      return
    }
    const dueInput = dueDate ? toDateInputValue(dueDate) : ''
    const goalDueInput = goal.dueDate ? toDateInputValue(goal.dueDate) : ''
    const due = dueDate
      ? dueInput.length === 10
        ? new Date(`${dueInput}T12:00:00`).toISOString()
        : dueDate
      : null
    const patch: GoalPatch = { title, description, status, priority, dueDate: due, tags }
    const changed =
      patch.title !== goal.title ||
      patch.description !== goal.description ||
      patch.status !== goal.status ||
      patch.priority !== goal.priority ||
      dueInput !== goalDueInput ||
      !sameTags(tags, goal.tags)
    if (!changed) {
      dirtyRef.current = false
      pendingPatchRef.current = null
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      return
    }
    dirtyRef.current = true
    pendingPatchRef.current = patch
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      const latest = pendingPatchRef.current
      if (!latest) return
      pendingPatchRef.current = null
      void savePatchRef
        .current(latest, Boolean(goalRef.current?.shareChanged), true)
        .finally(() => {
          if (!pendingPatchRef.current) dirtyRef.current = false
        })
    }, 200)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, description, status, priority, dueDate, tags, goal, loading])

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const pending = pendingPatchRef.current
      pendingPatchRef.current = null
      if (pending) {
        dirtyRef.current = false
        void savePatchRef.current(pending, Boolean(goalRef.current?.shareChanged), true)
      }
    }
  }, [])

  useEffect(
    () =>
      api.subscribe((payload) => {
        const message = payload as DatePickerMessage | TagPickerMessage
        if (message.type === 'date-picked') {
          setDueDate(message.value ? new Date(`${message.value}T12:00:00`).toISOString() : '')
          setSaved(false)
        } else {
          setTags(message.tags)
          setSaved(false)
        }
      }),
    [api],
  )

  const save = async () => {
    if (!goal || busy || !title.trim()) return
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingPatchRef.current = null
    dirtyRef.current = false
    setBusy(true)
    setError(null)
    const due = dueDate
      ? toDateInputValue(dueDate).length === 10
        ? new Date(`${toDateInputValue(dueDate)}T12:00:00`).toISOString()
        : dueDate
      : null
    const patch = { title, description, status, priority, dueDate: due, tags }
    try {
      await patchLocal(patch, Boolean(goal.shareChanged))
    } finally {
      setBusy(false)
    }
  }

  const shareUrl = (targetId: string) => `${window.location.origin}/goal/${targetId}`

  const setShared = async (next: boolean): Promise<string | null> => {
    if (!goal) return null
    await patchLocal({ isPublic: next }, true)
    return next ? shareUrl(goal.id) : null
  }

  const openSharePanel = () => {
    if (!goal) return
    openShare({
      resourceType: 'goal',
      resourceId: goal.id,
      title: goal.title || 'Untitled',
      isPublic: goal.isPublic,
      accentColor: '#A855F7',
      description: 'Share this goal with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (goal.isPublic ? shareUrl(goal.id) : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
  }

  const toggleReminder = async () => {
    if (!goal || busy) return
    setBusy(true)
    try {
      const next = !reminderEnabled
      setReminderEnabled(next)
      await patchLocal({ reminderEnabled: next }, Boolean(goal.shareChanged))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!goal || busy) return
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      pendingPatchRef.current = null
      dirtyRef.current = false
      if (goal.localOnly && goal.pendingAction === 'create') {
        await deleteLocalGoal(id).catch(() => {})
        await cancelPending('goal', id)
      } else {
        await saveLocalGoal(buildPendingGoalDelete(goal))
        await enqueuePending('goal', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  const openDatePicker = () => {
    sidebar.push({
      key: 'date-picker',
      width: 460,
      render: (pickerApi) => (
        <DatePickerLayer
          api={pickerApi}
          parentKey={api.key}
          value={dueDate || null}
          title="Target due date"
          accent="#A855F7"
        />
      ),
    })
  }

  const openTagPicker = () => {
    sidebar.push({
      key: 'tag-picker',
      width: 440,
      render: (pickerApi) => (
        <TagPickerLayer
          api={pickerApi}
          parentKey={api.key}
          value={tags}
          accent="#A855F7"
        />
      ),
    })
  }

  return (
    <SidebarFrame
      dataSearchHit={`goal:${id}`}
      icon={<Target size={15} />}
      accent="#A855F7"
      title={goal?.title || 'Goal'}
      titleAccessory={goal ? <SyncStatusDot kind="goal" id={goal.id} /> : undefined}
      subtitle={goal ? (goal.completedAt ? `Completed ${formatDateLabel(goal.completedAt)}` : 'Goal details') : loading ? 'Loading...' : 'Not found'}
      onBack={() => api.close()}
      headerActions={
        goal ? (
          <>
            <button
              type="button"
              onClick={() => void toggleReminder()}
              disabled={busy}
              title={reminderEnabled ? 'Turn off reminder' : 'Remind me before due date'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                reminderEnabled
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/15 text-[#C084FC]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {reminderEnabled ? <Bell size={14} /> : <BellOff size={14} />}
            </button>
            <button
              type="button"
              onClick={openSharePanel}
              disabled={busy}
              title={goal.isPublic ? 'Manage sharing' : 'Share publicly'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                goal.isPublic
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/15 text-[#C084FC]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {goal.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <ObjectOverflowButton
  kind="goal"
  id={goal.id}
  title={goal.title || 'Untitled'}
  workspaceId={goal.workspaceId ?? null}
  row={goal}
  onDelete={remove}
  disabled={busy}
/>
          </>
        ) : undefined
      }
      footer={
        goal ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white/35">
              {saved ? 'Saved' : 'Unsaved changes'}
            </span>
            <div className="flex items-center gap-2">
              <SidebarGhostButton onClick={() => api.close()}>Close</SidebarGhostButton>
              <SidebarDoneButton
                onClick={() => void save()}
                busy={busy}
                disabled={!title.trim()}
                label="Save goal"
                accent="#A855F7"
              />
            </div>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white/35">Loading goal...</p>
      ) : !goal ? (
        <p className="py-12 text-center text-xs text-white/35">This goal could not be found.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <SidebarLabel>Goal Title</SidebarLabel>
            <input
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setSaved(false)
              }}
              placeholder="Goal title"
              maxLength={206}
              className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-xl font-bold text-white placeholder-white/20 outline-none transition-colors focus:border-[#A855F7] [font-family:var(--font-display)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <SidebarLabel>Description &amp; Milestones</SidebarLabel>
            <div className="rounded-2xl border border-white/10 bg-[#100F0E] px-3.5 py-1 transition-colors focus-within:border-[#A855F7]/40">
              <MarkdownEditor
                value={description}
                onChange={(next) => {
                  setDescription(next)
                  setSaved(false)
                }}
                placeholder="What does done look like?"
                minHeight={140}
              />
            </div>
          </div>

          <div className="flex flex-col gap-3.5 rounded-2xl border border-white/5 bg-[#1C1A18] p-3.5">
            <div className="flex flex-col gap-2">
              <SidebarLabel>Status</SidebarLabel>
              <div className="grid grid-cols-2 gap-1.5">
                {STATUS_OPTIONS.map((option) => {
                  const active = status === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setStatus(option.value)
                        setSaved(false)
                      }}
                      className="rounded-xl border px-2 py-2 text-xs font-bold transition-all"
                      style={{
                        color: active ? 'var(--ob-text-strong)' : option.color,
                        borderColor: active
                          ? option.color
                          : `color-mix(in srgb, ${option.color} 18.8%, transparent)`,
                        backgroundColor: active
                          ? `color-mix(in srgb, ${option.color} 20%, transparent)`
                          : `color-mix(in srgb, ${option.color} 4.7%, transparent)`,
                      }}
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-white/5 pt-3">
              <SidebarLabel>Priority Level</SidebarLabel>
              <div className="grid grid-cols-3 gap-1.5">
                {(['low', 'medium', 'high'] as const).map((value) => {
                  const color = PRIORITY_COLORS[value]
                  const active = priority === value
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setPriority(value)
                        setSaved(false)
                      }}
                      className="rounded-xl border px-1 py-2 text-center font-mono text-[10px] font-extrabold tracking-wider uppercase transition-all"
                      style={{
                        color: active ? 'var(--ob-text-strong)' : color,
                        borderColor: active
                          ? color
                          : `color-mix(in srgb, ${color} 18.8%, transparent)`,
                        backgroundColor: active
                          ? `color-mix(in srgb, ${color} 26.7%, transparent)`
                          : `color-mix(in srgb, ${color} 4.7%, transparent)`,
                      }}
                    >
                      {value}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-white/5 pt-3">
              <div className="flex items-center justify-between">
                <SidebarLabel>Target Due Date</SidebarLabel>
                {dueDate ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDueDate('')
                      setSaved(false)
                    }}
                    className="font-mono text-[10px] font-bold tracking-wider text-red-400 uppercase transition-colors hover:text-red-300"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openDatePicker}
                  className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-left text-xs font-bold text-white transition-all hover:border-[#A855F7]/40 hover:bg-white/[0.03]"
                >
                  <Calendar size={14} className="shrink-0 text-[#A855F7]" />
                  <span className={dueDate ? 'text-white' : 'text-white/35'}>
                    {dueDate
                      ? new Date(dueDate).toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })
                      : 'Select a date'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openDatePicker}
                  className="shrink-0 rounded-xl border border-[#A855F7]/20 bg-[#A855F7]/10 px-3 py-2 font-mono text-[11px] font-bold tracking-wider text-[#A855F7] uppercase transition-all hover:bg-[#A855F7]/20"
                >
                  Pick Date
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-white/5 pt-3">
              <div className="flex items-center justify-between">
                <SidebarLabel>Tags &amp; Categories</SidebarLabel>
                <button
                  type="button"
                  onClick={openTagPicker}
                  className="flex items-center gap-1 font-mono text-[10px] font-bold tracking-wider text-[#A855F7] uppercase transition-colors hover:text-[#C084FC]"
                >
                  <Plus size={12} />
                  <span>Add Tag</span>
                </button>
              </div>
              {tags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setTags((current) => current.filter((entry) => entry !== tag))
                        setSaved(false)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#A855F7]/40 bg-[#100F0E] px-2.5 py-1 font-mono text-[10px] font-extrabold text-[#C084FC] uppercase transition-colors hover:bg-[#1C1A18]"
                    >
                      {tag}
                      <X size={10} />
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openTagPicker}
                  className="flex w-full items-center gap-2 rounded-xl border border-dashed border-white/10 px-3 py-2 text-left text-xs text-white/30 transition-all hover:border-[#A855F7]/30 hover:text-white/60"
                >
                  <TagIcon size={13} className="text-[#A855F7]/60" />
                  <span>No tags selected. Tap to add tags...</span>
                </button>
              )}
            </div>
          </div>

          {goal.isPublic && (
            <div className="flex items-center gap-2 rounded-xl border border-[#A855F7]/25 bg-[#A855F7]/10 px-3 py-2 text-[11px] text-white/60">
              <Globe size={13} className="text-[#C084FC]" />
              <span>Anyone with the public link can view this goal.</span>
            </div>
          )}

          <ObjectMetadataCard
            id={goal.id}
            workspaceId={goal.workspaceId}
            createdAt={goal.createdAt}
            updatedAt={goal.updatedAt}
          />

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      )}
    </SidebarFrame>
  )
}
