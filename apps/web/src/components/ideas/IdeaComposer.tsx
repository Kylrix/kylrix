import { useEffect, useRef, useState } from 'react'
import { Check, FileText, Plus, RotateCcw, Tag as TagIcon, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { TagPickerLayer } from '../sidebar/SidebarPickers'
import type { TagPickerMessage } from '../sidebar/SidebarPickers'
import type { Idea } from '../../server/ideas'
import {
  buildLocalIdea,
  deleteLocalIdea,
  saveLocalIdea,
} from '../../lib/offline/idea-store'
import type { LocalIdea } from '../../lib/offline/idea-store'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

function IdeaComposerContent({
  api,
  workspaceId,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  onLocalSaved?: (idea: Idea) => void
}) {
  const sidebar = useNativeSidebar()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [isPublic, setIsPublic] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const draftRef = useRef<LocalIdea | null>(null)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const valuesRef = useRef({ title, content, tags, isPublic, workspaceId })
  valuesRef.current = { title, content, tags, isPublic, workspaceId }

  useEffect(
    () =>
      api.subscribe((payload) => {
        const message = payload as TagPickerMessage
        setTags(message.tags)
      }),
    [api],
  )

  useEffect(() => {
    try {
      const prefill = window.localStorage.getItem('kylrix:draft:prefill')
      if (!prefill) return
      window.localStorage.removeItem('kylrix:draft:prefill')
      setContent(prefill)
      const firstLine = prefill.split('\n')[0]?.trim().slice(0, 80)
      if (firstLine) setTitle(firstLine)
    } catch {
      /* storage unavailable */
    }
  }, [])

  const resetFields = () => {
    setTitle('')
    setContent('')
    setTags([])
    setIsPublic(false)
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
        readCacheSync<Idea>('ideas')?.items.some((row) => row.id === draft.id),
      )
      await deleteLocalIdea(draft.id).catch(() => {})
      await cancelPending('idea', draft.id)
      if (synced) {
        await enqueuePending('idea', draft.id, 'delete')
        nudgeSync()
      }
    })()
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
  }

  const persistDraft = async (): Promise<LocalIdea | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const hasContent = Boolean(v.title.trim() || v.content.trim())
    if (!hasContent && !existing) return null
    const base =
      existing ?? buildLocalIdea({ title: v.title, content: v.content, workspaceId: v.workspaceId })
    const titleValue =
      v.title.trim().slice(0, 206) ||
      v.content.trim().split('\n')[0]?.trim().slice(0, 206) ||
      'Untitled'
    const draft: LocalIdea = {
      ...base,
      title: titleValue,
      content: String(v.content),
      tags: v.tags,
      isPublic: v.isPublic,
      workspaceId: v.workspaceId,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = draft
    await saveLocalIdea(draft)
    if (hasContent) {
      await enqueuePending('idea', draft.id, 'upsert', { typing: true })
      nudgeSync({ typing: true })
    } else {
      await cancelPending('idea', draft.id)
    }
    return draft
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const v = valuesRef.current
    const hasContent = Boolean(v.title.trim() || v.content.trim())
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
  }, [title, content, tags, isPublic])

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

  const openTagPicker = () => {
    sidebar.push({
      key: 'tag-picker',
      width: 440,
      render: (pickerApi) => (
        <TagPickerLayer
          api={pickerApi}
          parentKey={api.key}
          value={tags}
          accent="#EC4899"
        />
      ),
    })
  }

  const submit = async () => {
    if (busy) return
    if (!title.trim() && !content.trim()) return
    setError(null)
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const saved = await persistDraft()
      if (!saved) return
      await enqueuePending('idea', saved.id, 'upsert')
      nudgeSync()
      onLocalSaved?.(saved)
      skipCleanupRef.current = true
      draftRef.current = null
      resetFields()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the idea')
    } finally {
      setBusy(false)
    }
  }

  const removeTag = (tag: string) => setTags((current) => current.filter((entry) => entry !== tag))

  return (
    <SidebarFrame
      icon={<FileText size={15} />}
      accent="#EC4899"
      title="New Idea"
      subtitle="Write down a new idea"
      onBack={() => api.close()}
      headerActions={
        <>
          <button
            type="button"
            onClick={clearAll}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 bg-[var(--ob-surface)] px-2.5 py-1.5 text-xs font-bold text-white transition-all hover:border-red-500/50 hover:text-white"
          >
            <RotateCcw size={13} />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || (!title.trim() && !content.trim())}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#EC4899] px-3 py-1.5 text-xs font-extrabold text-white transition-all hover:brightness-110 disabled:opacity-40"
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
          <SidebarLabel>Title</SidebarLabel>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Give it a short, clear title..."
            autoFocus
            maxLength={206}
            className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-lg font-bold text-white placeholder:text-[var(--ob-text-strong)] outline-none transition-colors focus:border-[#EC4899] [font-family:var(--font-display)]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Content</SidebarLabel>
          <div className="rounded-2xl border border-white/10 bg-[var(--ob-canvas)] px-3.5 py-1 transition-colors focus-within:border-[#EC4899]/40">
            <MarkdownEditor
              value={content}
              onChange={setContent}
              placeholder="Write it down before it disappears..."
              minHeight={220}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-white/5 bg-[var(--ob-canvas)] p-3.5">
          <div className="flex items-center justify-between">
            <SidebarLabel>Tags</SidebarLabel>
            <button
              type="button"
              onClick={openTagPicker}
              className="flex items-center gap-1 text-[10px] font-mono font-bold tracking-wider text-white uppercase transition-colors hover:text-white"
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
                  onClick={() => removeTag(tag)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EC4899]/40 bg-[var(--ob-surface)] px-2.5 py-1 font-mono text-[10px] font-extrabold text-white uppercase transition-colors"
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
              className="flex w-full items-center gap-2 rounded-xl border border-dashed border-white/10 px-3 py-2 text-left text-xs text-white transition-all hover:border-[#EC4899]/30 hover:text-white"
            >
              <TagIcon size={13} className="text-white" />
              <span>No tags selected. Tap to add tags...</span>
            </button>
          )}

          <div className="flex items-center justify-between border-t border-white/5 pt-3">
            <SidebarLabel>Visibility</SidebarLabel>
            <div className="flex gap-1.5">
              {(['private', 'public'] as const).map((value) => {
                const active = (value === 'public') === isPublic
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setIsPublic(value === 'public')}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-black tracking-wider uppercase transition-colors ${
                      active
                        ? 'border-[#EC4899]/40 bg-[#EC4899]/15 text-white'
                        : 'border-white/10 bg-[var(--ob-surface)] text-white'
                    }`}
                  >
                    {value}
                  </button>
                )
              })}
            </div>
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

export function IdeaComposer({
  open,
  onClose,
  workspaceId,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  onLocalSaved?: (idea: Idea) => void
}) {
  useSidebarPanel(open, {
    key: 'idea-composer',
    width: 480,
    onClose,
    render: (api) => (
      <IdeaComposerContent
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
