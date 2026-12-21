import { useEffect, useRef, useState } from 'react'
import { Calendar, Plus, Tag as TagIcon, Target, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarClearButton,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS, useAutoTitle } from '../sidebar/useAutoTitle'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  DatePickerLayer,
  TagPickerLayer,
} from '../sidebar/SidebarPickers'
import type {
  DatePickerMessage,
  TagPickerMessage,
} from '../sidebar/SidebarPickers'
import type { Goal } from '../../server/goals'
import {
  buildLocalGoal,
  deleteLocalGoal,
  saveLocalGoal,
} from '../../lib/offline/goal-store'
import type { LocalGoal } from '../../lib/offline/goal-store'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

const PRIORITY_COLORS: Record<string, string> = {
  low: 'var(--ob-tone-green)',
  medium: 'var(--ob-tone-indigo)',
  high: 'var(--ob-tone-amber)',
}

function GoalComposerContent({
  api,
  workspaceId,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  onLocalSaved?: (goal: Goal) => void
}) {
  const sidebar = useNativeSidebar()
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const autoSource = description.trim() ? description : tags.join(' ')
  const { title, visible: titleVisible, isManual, setTitle, resetTitle } = useAutoTitle(
    autoSource,
    TITLE_LIMITS.goal,
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const draftRef = useRef<LocalGoal | null>(null)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const valuesRef = useRef({ title, description, priority, dueDate, tags, workspaceId })
  valuesRef.current = { title, description, priority, dueDate, tags, workspaceId }

  useEffect(
    () =>
      api.subscribe((payload) => {
        if (!payload || typeof payload !== 'object') return
        const message = payload as Partial<DatePickerMessage & TagPickerMessage>
        if (message.type === 'date-picked') {
          const value = message.value
          setDueDate(value ? new Date(`${value}T12:00:00`).toISOString() : '')
          return
        }
        if (message.type === 'tags-picked' && Array.isArray(message.tags)) {
          setTags(message.tags)
        }
      }),
    [api],
  )

  const resetFields = () => {
    resetTitle()
    setDescription('')
    setPriority('medium')
    setDueDate('')
    setTags([])
    setError(null)
  }

  const discardDraft = () => {
    const draft = draftRef.current
    draftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (!draft) return
    void (async () => {
      const synced = Boolean(
        readCacheSync<Goal>('goals')?.items.some((row) => row.id === draft.id),
      )
      await deleteLocalGoal(draft.id).catch(() => {})
      await cancelPending('goal', draft.id)
      if (synced) {
        await enqueuePending('goal', draft.id, 'delete')
        nudgeSync()
      }
    })()
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
  }

  const persistDraft = async (): Promise<LocalGoal | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const hasContent = Boolean(v.title.trim() || v.description.trim() || v.tags.length > 0)
    if (!hasContent && !existing) return null
    const base =
      existing ??
      buildLocalGoal({
        title: v.title,
        description: v.description,
        priority: v.priority,
        dueDate: v.dueDate || null,
        workspaceId: v.workspaceId,
        tags: v.tags,
      })
    const titleValue = v.title.trim().slice(0, TITLE_LIMITS.goal)
    const draft: LocalGoal = {
      ...base,
      title: titleValue,
      description: String(v.description).slice(0, 20_000),
      priority: v.priority,
      dueDate: v.dueDate || null,
      tags: v.tags,
      workspaceId: v.workspaceId,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = draft
    await saveLocalGoal(draft)
    if (titleValue) {
      await enqueuePending('goal', draft.id, 'upsert', { typing: true })
      nudgeSync({ typing: true })
    } else {
      await cancelPending('goal', draft.id)
    }
    return draft
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const v = valuesRef.current
    const hasContent = Boolean(v.title.trim() || v.description.trim() || v.tags.length > 0)
    if (!hasContent && !draftRef.current) return
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void persistRef.current()
    }, 180)
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [title, description, priority, dueDate, tags])

  useEffect(() => {
    return () => {
      if (skipCleanupRef.current) return
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      void persistRef.current()
    }
  }, [])

  const openDatePicker = () => {
    sidebar.push({
      key: 'date-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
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
      presentation: 'bottom',
      mobileHeight: 78,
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

  const submit = async () => {
    if (busy) return
    if (!title.trim()) return
    setError(null)
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const saved = await persistDraft()
      if (!saved) return
      await enqueuePending('goal', saved.id, 'upsert')
      nudgeSync()
      onLocalSaved?.(saved)
      skipCleanupRef.current = true
      draftRef.current = null
      resetFields()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the goal')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<Target size={15} />}
      accent="#A855F7"
      title="Create Goal"
      subtitle="Track something you want to finish"
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
          <SidebarDoneButton
            onClick={() => void submit()}
            busy={busy}
            disabled={!title.trim()}
            label="Save goal"
            accent="#A855F7"
          />
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        {titleVisible && (
          <SidebarTitleField
            value={title}
            onChange={setTitle}
            maxLength={TITLE_LIMITS.goal}
            placeholder="What do you want to accomplish?"
            auto={!isManual}
          />
        )}

        <div className="flex flex-col gap-2">
          <SidebarLabel>Description &amp; Milestones</SidebarLabel>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#A855F7]/50">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="Break down your goal, steps, or notes..."
              minHeight={140}
              autoFocus
            />
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
          <div className="flex flex-col gap-2">
            <SidebarLabel>Priority Level</SidebarLabel>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as const).map((value) => {
                const color = PRIORITY_COLORS[value]
                const active = priority === value
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPriority(value)}
                    className={`rounded-xl border px-1 py-2.5 text-center font-mono text-[10px] font-extrabold tracking-wider uppercase transition-colors ${
                      active
                        ? 'text-[var(--ob-on-tone-fill)]'
                        : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                    }`}
                    style={active ? { backgroundColor: color, borderColor: color } : undefined}
                  >
                    {value}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-[var(--ob-border)] pt-3">
            <div className="flex items-center justify-between">
              <SidebarLabel>Target Due Date</SidebarLabel>
              {dueDate ? (
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className="font-mono text-[10px] font-bold tracking-wider text-white uppercase underline-offset-2 transition-colors hover:underline"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={openDatePicker}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-left text-xs font-bold text-white transition-colors hover:border-[#A855F7]/50"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Calendar size={15} className="shrink-0 text-white" />
                <span className="truncate">
                  {dueDate
                    ? new Date(dueDate).toLocaleDateString('en-US', {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : 'Select a due date'}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Change
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-3 border-t border-[var(--ob-border)] pt-3">
            <div className="flex items-center justify-between">
              <SidebarLabel>Tags &amp; Categories</SidebarLabel>
              <button
                type="button"
                onClick={openTagPicker}
                className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 font-mono text-[10px] font-bold tracking-wider text-white uppercase transition-colors hover:border-[var(--ob-border-strong)]"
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
                    onClick={() =>
                      setTags((current) => current.filter((entry) => entry !== tag))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#A855F7]/45 bg-[#A855F7]/10 px-2.5 py-1.5 font-mono text-[10px] font-extrabold text-white uppercase transition-colors"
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
                className="flex w-full items-center gap-2 rounded-xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2.5 text-left text-xs text-white transition-colors hover:border-[#A855F7]/50"
              >
                <TagIcon size={13} className="text-white" />
                <span>No tags selected. Tap to add tags...</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}

export function GoalComposer({
  open,
  onClose,
  workspaceId,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  onLocalSaved?: (goal: Goal) => void
}) {
  useSidebarPanel(open, {
    key: 'goal-composer',
    width: 480,
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <GoalComposerContent
        api={api}
        workspaceId={workspaceId}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
