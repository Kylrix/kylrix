import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Check, FileText, Plus, RotateCcw, Tag as TagIcon, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { TagPickerLayer } from '../sidebar/SidebarPickers'
import type { TagPickerMessage } from '../sidebar/SidebarPickers'
import { createIdea } from '../../server/ideas'
import type { Idea } from '../../server/ideas'
import { buildLocalIdea, saveLocalIdea } from '../../lib/offline/idea-store'

function IdeaComposerContent({
  api,
  workspaceId,
  signedIn,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (idea: Idea) => void
}) {
  const router = useRouter()
  const sidebar = useNativeSidebar()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [isPublic, setIsPublic] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  const clearAll = () => {
    setTitle('')
    setContent('')
    setTags([])
    setIsPublic(false)
    setError(null)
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
      if (!signedIn) {
        const idea = {
          ...buildLocalIdea({ title, content, workspaceId }),
          tags,
          isPublic,
        }
        await saveLocalIdea(idea)
        onLocalSaved?.(idea)
      } else {
        try {
          await createIdea({ data: { title, content, tags, isPublic, workspaceId } })
          await router.invalidate()
        } catch {
          const idea = {
            ...buildLocalIdea({ title, content, workspaceId }),
            tags,
            isPublic,
          }
          await saveLocalIdea(idea)
          onLocalSaved?.(idea)
        }
      }
      clearAll()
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
      subtitle={signedIn ? 'Saves to your workspace' : 'Saves on this device'}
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
            className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-lg font-bold text-white placeholder-white/20 outline-none transition-colors focus:border-[#EC4899] [font-family:var(--font-display)]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Note</SidebarLabel>
          <div className="rounded-2xl border border-white/10 bg-[#100F0E] transition-colors focus-within:border-[#EC4899]/40">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Write it down before it disappears..."
              rows={9}
              className={`${SIDEBAR_TEXTAREA} min-h-[220px] border-0 bg-transparent`}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-white/5 bg-[#1C1A18] p-3.5">
          <div className="flex items-center justify-between">
            <SidebarLabel>Tags</SidebarLabel>
            <button
              type="button"
              onClick={openTagPicker}
              className="flex items-center gap-1 text-[10px] font-mono font-bold tracking-wider text-[#EC4899] uppercase transition-colors hover:text-[#F472B6]"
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EC4899]/40 bg-[#100F0E] px-2.5 py-1 font-mono text-[10px] font-extrabold text-[#F472B6] uppercase transition-colors hover:bg-[#1C1A18]"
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
              className="flex w-full items-center gap-2 rounded-xl border border-dashed border-white/10 px-3 py-2 text-left text-xs text-white/30 transition-all hover:border-[#EC4899]/30 hover:text-white/60"
            >
              <TagIcon size={13} className="text-[#EC4899]/60" />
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
                        ? 'border-[#EC4899]/40 bg-[#EC4899]/15 text-[#EC4899]'
                        : 'border-white/10 bg-white/[0.03] text-white/45'
                    }`}
                  >
                    {value}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {!signedIn && (
          <p className="rounded-xl border border-white/10 bg-[#0A0908] px-3 py-2 text-xs text-white/45">
            This idea saves on this device first. Sign in whenever you want it to sync everywhere.
          </p>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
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
  signedIn,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  signedIn: boolean
  onLocalSaved?: (idea: Idea) => void
}) {
  useSidebarPanel(open, {
    key: 'idea-composer',
    width: 480,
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
        signedIn={signedIn}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
