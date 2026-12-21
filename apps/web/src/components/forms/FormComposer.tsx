import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_TEXTAREA,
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
  const [description, setDescription] = useState('')
  const [questions, setQuestions] = useState('')
  const autoSource = description.trim() ? description : questions
  const { title, visible: titleVisible, isManual, setTitle, resetTitle } = useAutoTitle(
    autoSource,
    TITLE_LIMITS.form,
  )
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
    resetTitle()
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
    const existingFields = base.detailFields ?? []
    const detailFields = nextFields.map((label, index) => {
      const previous =
        existingFields.find((field) => field.label === label) ?? existingFields.at(index)
      return {
        id: previous?.id ?? ulid(),
        label,
        type: previous?.type ?? 'text',
        required: previous?.required ?? false,
        options: previous?.options ?? [],
      }
    })
    const draft: LocalForm = {
      ...base,
      title: v.title.trim().slice(0, TITLE_LIMITS.form),
      description: String(v.description).slice(0, 20_000),
      fields: nextFields,
      detailFields,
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
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-white">
            {fields.length} {fields.length === 1 ? 'question' : 'questions'}
          </span>
          <div className="flex items-center gap-2">
            <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
            <SidebarDoneButton
              onClick={() => void submit()}
              busy={busy}
              disabled={!title.trim() || fields.length === 0}
              label="Create form"
              accent="#6366F1"
            />
          </div>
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
            maxLength={TITLE_LIMITS.form}
            placeholder="Untitled form"
            auto={!isManual}
          />
        )}

        <div className="flex flex-col gap-2">
          <SidebarLabel>Description</SidebarLabel>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#6366F1]/50">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="A short description people see before they start"
              minHeight={100}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <SidebarLabel>Questions</SidebarLabel>
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
            <textarea
              value={questions}
              onChange={(event) => setQuestions(event.target.value)}
              placeholder={'One question per line\nYour name\nWhat are you building?\nHow can we help?'}
              rows={7}
              autoFocus
              className={`${SIDEBAR_TEXTAREA} min-h-[170px] font-mono text-xs`}
            />
            <span className="text-[11px] leading-5 text-white">
              One question per line. The form starts as a draft you can publish later.
            </span>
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
    presentation: 'bottom',
    mobileHeight: 92,
    onClose,
    render: (api) => (
      <FormComposerContent
        api={api}
        workspaceId={workspaceId}
        onLocalSaved={onLocalSaved}
      />
    ),
  })
  return null
}
