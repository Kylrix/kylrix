import { useEffect, useRef, useState } from 'react'
import { Calendar, Check, Plus, RotateCcw, Tag as TagIcon, Target, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarFrame,
  SidebarLabel,
  toDateInputValue,
} from '../sidebar/SidebarChrome'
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
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  const [tags, setTags] = useState<string[]>([])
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
        const message = payload as DatePickerMessage | TagPickerMessage
        if (message.type === 'date-picked') {
          const value = message.value
          setDueDate(value ? new Date(`${value}T12:00:00`).toISOString() : '')
        } else {
          setTags(message.tags)
        }
      }),
    [api],
  )

  const resetFields = () => {
    setTitle('')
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
    const titleValue = v.title.trim().slice(0, 206)
    const draft: LocalGoal = {
      ...base,
      title: titleValue,
      description: String(v.description ?? '').slice(0, 20_000),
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
      onBack={() => api.close()}
      headerActions={
        <>
          <button
            type="button"
            onClick={clearAll}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 px-2.5 py-1.5 text-xs font-bold text-red-400 transition-all hover:bg-white/5 hover:text-red-300"
          >
            <RotateCcw size={13} />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !title.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-extrabold text-white shadow-[0_4px_12px_rgba(16,185,129,0.25)] transition-all hover:brightness-110 disabled:opacity-40"
          >
            <Check size={13} strokeWidth={3} />
            <span>{busy ? 'Saving...' : 'Done'}</span>
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <SidebarLabel>Goal Title</SidebarLabel>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="What do you want to accomplish?"
            autoFocus
            maxLength={206}
            className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-lg font-bold text-white placeholder-white/20 outline-none transition-colors focus:border-[#A855F7] [font-family:var(--font-display)]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Description &amp; Milestones</SidebarLabel>
          <div className="rounded-2xl border border-white/10 bg-[#100F0E] px-3.5 py-1 transition-colors focus-within:border-[#A855F7]/40">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="Break down your goal, steps, or notes..."
              minHeight={140}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3.5 rounded-2xl border border-white/5 bg-[#1C1A18] p-3.5">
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
                  onClick={() => setDueDate('')}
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
            {dueDate && (
              <span className="font-mono text-[10px] text-white/30">
                {toDateInputValue(dueDate)}
              </span>
            )}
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
                    onClick={() =>
                      setTags((current) => current.filter((entry) => entry !== tag))
                    }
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

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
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
    onClose,
    render: (api) => (
      <GoalComposerContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        workspaceId={workspaceId}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
