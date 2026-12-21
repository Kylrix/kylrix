import { useEffect, useRef, useState } from 'react'
import { Check, FileSpreadsheet, RotateCcw } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_TEXTAREA,
  SidebarFrame,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  buildLocalForm,
  deleteLocalForm,
  saveLocalForm,
} from '../../lib/offline/form-store'
import type { LocalForm } from '../../lib/offline/form-store'
import type { Form } from '../../server/forms'
import { readCacheSync } from '../../lib/offline/store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

function FormComposerContent({
  api,
  workspaceId,
  onLocalSaved,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  onLocalSaved?: (form: LocalForm) => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [questions, setQuestions] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const draftRef = useRef<LocalForm | null>(null)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const valuesRef = useRef({ title, description, questions, workspaceId })
  valuesRef.current = { title, description, questions, workspaceId }

  const fields = questions
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const resetFields = () => {
    setTitle('')
    setDescription('')
    setQuestions('')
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
        readCacheSync<Form>('forms')?.items.some((row) => row.id === draft.id),
      )
      await deleteLocalForm(draft.id).catch(() => {})
      await cancelPending('form', draft.id)
      if (synced) {
        await enqueuePending('form', draft.id, 'delete')
        nudgeSync()
      }
    })()
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
  }

  const persistDraft = async (): Promise<LocalForm | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const nextFields = v.questions
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const hasContent = Boolean(v.title.trim() || v.description.trim() || nextFields.length > 0)
    if (!hasContent && !existing) return null
    const base =
      existing ??
      buildLocalForm({
        title: v.title,
        description: v.description,
        fields: nextFields,
        workspaceId: v.workspaceId,
      })
    const draft: LocalForm = {
      ...base,
      title: v.title.trim().slice(0, 200),
      description: String(v.description).slice(0, 20_000),
      fields: nextFields,
      fieldCount: nextFields.length,
      workspaceId: v.workspaceId,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = draft
    await saveLocalForm(draft)
    if (draft.title && nextFields.length > 0) {
      await enqueuePending('form', draft.id, 'upsert', { typing: true })
      nudgeSync({ typing: true })
    } else {
      await cancelPending('form', draft.id)
    }
    return draft
  }
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft

  useEffect(() => {
    const v = valuesRef.current
    const nextFields = v.questions
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    const hasContent = Boolean(v.title.trim() || v.description.trim() || nextFields.length > 0)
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
  }, [title, description, questions])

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

  const submit = async () => {
    if (busy) return
    if (!title.trim() || fields.length === 0) return
    setError(null)
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const saved = await persistDraft()
      if (!saved) return
      await enqueuePending('form', saved.id, 'upsert')
      nudgeSync()
      onLocalSaved?.(saved)
      skipCleanupRef.current = true
      draftRef.current = null
      resetFields()
      api.close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the form')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<FileSpreadsheet size={15} />}
      accent="#6366F1"
      title="New Form"
      subtitle="Ask questions and collect answers"
      onBack={() => api.close()}
      headerActions={
        <>
          <button
            type="button"
            onClick={clearAll}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/20 bg-[var(--ob-surface)] px-2.5 py-1.5 text-xs font-bold text-white transition-all hover:border-red-500/50"
          >
            <RotateCcw size={13} />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !title.trim() || fields.length === 0}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#6366F1] px-3 py-1.5 text-xs font-extrabold text-white transition-all hover:brightness-110 disabled:opacity-40"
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
          <SidebarLabel>Form Title</SidebarLabel>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled form"
            autoFocus
            maxLength={200}
            className="w-full border-0 border-b border-white/10 bg-transparent px-0 py-1.5 text-lg font-bold text-white placeholder:text-[var(--ob-text-strong)] outline-none transition-colors focus:border-[#6366F1] [font-family:var(--font-display)]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Description</SidebarLabel>
          <div className="rounded-xl border border-white/10 bg-[var(--ob-canvas)] px-3 py-1 transition-colors focus-within:border-[#6366F1]/40">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="A short description people see before they start"
              minHeight={100}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <SidebarLabel>Questions</SidebarLabel>
          <textarea
            value={questions}
            onChange={(event) => setQuestions(event.target.value)}
            placeholder={'One question per line\nYour name\nWhat are you building?\nHow can we help?'}
            rows={7}
            className={`${SIDEBAR_TEXTAREA_NESTED} min-h-[160px] font-mono text-xs`}
          />
          <span className="font-mono text-[10px] text-white">
            {fields.length} {fields.length === 1 ? 'question' : 'questions'} - the form starts as a
            draft you can publish later.
          </span>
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

const SIDEBAR_TEXTAREA_NESTED = SIDEBAR_TEXTAREA.replace('bg-[var(--ob-surface)]', 'bg-[var(--ob-canvas)]')

export function FormComposer({
  open,
  onClose,
  workspaceId,
  onLocalSaved,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  onLocalSaved?: (form: LocalForm) => void
}) {
  useSidebarPanel(open, {
    key: 'form-composer',
    width: 480,
    onClose,
    render: (api) => (
      <FormComposerContent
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
