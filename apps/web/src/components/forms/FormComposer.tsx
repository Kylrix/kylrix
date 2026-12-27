import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { FileSpreadsheet, Plus, X } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarClearButton,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS } from '../sidebar/useAutoTitle'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../settings/SidebarChoiceField'
import type { ChoiceOption } from '../settings/SidebarChoiceField'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  buildLocalForm,
  listLocalForms,
  saveLocalForm,
} from '../../lib/offline/form-store'
import type { LocalForm } from '../../lib/offline/form-store'
import type { FormField } from '../../server/forms'
import {
  discardLocalFormDraft,
  planUntitledFormCleanup,
} from '../../lib/local-first/form-drafts'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'

const CHOICE_TYPES = new Set(['select', 'radio', 'checkbox'])
const POLL_FIELD_TYPES = new Set(['select', 'radio'])
const FIELD_TYPE_OPTIONS: ChoiceOption[] = [
  { value: 'text', label: 'Short text', description: 'One-line answer.' },
  { value: 'textarea', label: 'Long text', description: 'Multi-line paragraph answer.' },
  { value: 'email', label: 'Email', description: 'Validated email address.' },
  { value: 'number', label: 'Number', description: 'Numeric answer.' },
  { value: 'date', label: 'Date', description: 'Pick a date.' },
  { value: 'url', label: 'URL', description: 'Web address.' },
  { value: 'select', label: 'Dropdown', description: 'Choose one option from a list.' },
  { value: 'radio', label: 'Single choice', description: 'Choose one visible option.' },
  { value: 'checkbox', label: 'Checkboxes', description: 'Select one or more options.' },
]
const POLL_FIELD_TYPE_OPTIONS = FIELD_TYPE_OPTIONS.filter((option) =>
  POLL_FIELD_TYPES.has(option.value),
)

function fieldTypeLabel(value: string): string {
  return FIELD_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? 'Short text'
}

type DraftField = {
  key: string
  id: string
  label: string
  type: string
  required: boolean
  options: string
}

const SIDEBAR_INPUT_NESTED = SIDEBAR_INPUT.replace(
  'bg-[var(--ob-surface)]',
  'bg-[var(--ob-canvas)]',
)

function emptyDraftField(poll = false): DraftField {
  return {
    key: ulid(),
    id: ulid(),
    label: '',
    type: poll ? 'radio' : 'text',
    required: false,
    options: '',
  }
}

function draftFieldsFromLocalForm(form: LocalForm): DraftField[] {
  const detailFields = Array.isArray(form.detailFields) ? form.detailFields : []
  const source: FormField[] =
    detailFields.length > 0
      ? detailFields
      : (Array.isArray(form.fields) ? form.fields : []).map((label) => ({
          id: ulid(),
          label: String(label ?? ''),
          type: 'text',
          required: false,
          options: [],
        }))
  const isPoll = Boolean(form.isPoll)
  if (source.length === 0) return [emptyDraftField(isPoll)]
  return source.map((field) => ({
    key: field.id || ulid(),
    id: field.id || ulid(),
    label: field.label ?? '',
    type: isPoll && !POLL_FIELD_TYPES.has(field.type) ? 'radio' : field.type || 'text',
    required: Boolean(field.required),
    options: Array.isArray(field.options) ? field.options.join('\n') : '',
  }))
}

function splitOptions(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split('\n')
        .map((option) => option.trim())
        .filter(Boolean),
    ),
  ).slice(0, 20)
}

function normalizeDraftFields(fields: DraftField[], isPoll = false): FormField[] {
  return fields
    .filter((field) => field.label.trim())
    .slice(0, 50)
    .map((field) => {
      const type = field.type || 'text'
      const normalizedType = isPoll && !POLL_FIELD_TYPES.has(type) ? 'radio' : type
      return {
        id: field.id || ulid(),
        label: field.label.trim().slice(0, 200),
        type: normalizedType,
        required: field.required,
        options: CHOICE_TYPES.has(normalizedType) ? splitOptions(field.options) : [],
      }
    })
}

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
  const [fields, setFields] = useState<DraftField[]>(() => [emptyDraftField()])
  const [isPoll, setIsPoll] = useState(false)
  const [pollPublicVotes, setPollPublicVotes] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const openChoice = useSidebarChoice()
  const draftRef = useRef<LocalForm | null>(null)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const valuesRef = useRef({ title, description, fields, isPoll, pollPublicVotes, workspaceId })
  valuesRef.current = { title, description, fields, isPoll, pollPublicVotes, workspaceId }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const rows = await listLocalForms().catch(() => [] as LocalForm[])
      if (cancelled) return
      const { resume, discard } = planUntitledFormCleanup(rows, workspaceId)
      await Promise.all(discard.map((row) => discardLocalFormDraft(row.id)))
      if (cancelled || !resume) return
      const current = valuesRef.current
      const edited = Boolean(
        current.title.trim() ||
          current.description.trim() ||
          current.fields.some((field) => field.label.trim()),
      )
      if (edited) return
      draftRef.current = resume
      setTitle(resume.title)
      setDescription(resume.description ?? '')
      setIsPoll(Boolean(resume.isPoll))
      setPollPublicVotes(Boolean(resume.isPoll && resume.pollPublicVotes))
      setFields(draftFieldsFromLocalForm(resume))
    })()
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  const validFields = normalizeDraftFields(fields, isPoll)
  const fieldTypeOptions = isPoll ? POLL_FIELD_TYPE_OPTIONS : FIELD_TYPE_OPTIONS

  const resetFields = () => {
    setTitle('')
    setDescription('')
    setFields([emptyDraftField()])
    setIsPoll(false)
    setPollPublicVotes(false)
    setError(null)
  }

  const togglePoll = (next: boolean) => {
    setIsPoll(next)
    if (!next) setPollPublicVotes(false)
    setFields((rows) =>
      next
        ? rows.map((row) =>
            POLL_FIELD_TYPES.has(row.type) ? row : { ...row, type: 'radio' },
          )
        : rows,
    )
  }

  const discardDraft = () => {
    const draft = draftRef.current
    draftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (!draft) return
    void discardLocalFormDraft(draft.id)
  }

  const clearAll = () => {
    discardDraft()
    resetFields()
  }

  const persistDraft = async (): Promise<LocalForm | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const detailFields = normalizeDraftFields(v.fields, v.isPoll)
    const hasContent = Boolean(
      v.title.trim() ||
        v.description.trim() ||
        v.fields.some((field) => field.label.trim()),
    )
    if (!hasContent) {
      if (existing) {
        draftRef.current = null
        await discardLocalFormDraft(existing.id)
      }
      return null
    }
    const base =
      existing ??
      buildLocalForm({
        title: v.title,
        description: v.description,
        fields: detailFields.map((field) => field.label),
        detailFields,
        workspaceId: v.workspaceId,
        isPoll: v.isPoll,
        pollPublicVotes: v.isPoll && v.pollPublicVotes,
      })
    const draft: LocalForm = {
      ...base,
      title: v.title.trim().slice(0, TITLE_LIMITS.form),
      description: String(v.description).slice(0, 20_000),
      fields: detailFields.map((field) => field.label),
      detailFields,
      fieldCount: detailFields.length,
      isPoll: v.isPoll,
      pollPublicVotes: v.isPoll && v.pollPublicVotes,
      pollPublicIdentity: v.isPoll && Boolean(base.pollPublicIdentity),
      workspaceId: v.workspaceId,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = draft
    await saveLocalForm(draft)
    if (draft.title && detailFields.length > 0) {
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
    const hasContent = Boolean(
      v.title.trim() ||
        v.description.trim() ||
        v.fields.some((field) => field.label.trim()),
    )
    if (!hasContent && !draftRef.current) return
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
  }, [title, description, fields, isPoll, pollPublicVotes])

  useEffect(() => {
    return () => {
      if (skipCleanupRef.current) return
      void persistRef.current()
    }
  }, [])

  const updateField = (key: string, patch: Partial<DraftField>) => {
    setFields((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const removeField = (key: string) => {
    setFields((rows) => rows.filter((row) => row.key !== key))
  }

  const submit = async () => {
    if (busy) return
    setError(null)
    if (!title.trim()) {
      setError('Give the form a title')
      return
    }
    const cleanFields = normalizeDraftFields(fields, isPoll)
    if (cleanFields.length === 0) {
      setError('Add at least one question with a label')
      return
    }
    const badChoice = cleanFields.find(
      (field) => CHOICE_TYPES.has(field.type) && field.options.length < 2,
    )
    if (badChoice) {
      setError(`Add at least two options for "${badChoice.label}"`)
      return
    }
    setBusy(true)
    try {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      const saved = (await persistDraft())!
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
      title={isPoll ? 'New Poll' : 'New Form'}
      subtitle={
        isPoll
          ? 'Add single-choice questions and optional public vote counts'
          : 'Build questions and collect answers'
      }
      onClose={() => api.close()}
      headerActions={<SidebarClearButton onClick={clearAll} disabled={busy} />}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono text-[10px] text-white">
            {validFields.length} {validFields.length === 1 ? 'question' : 'questions'}
          </span>
          <div className="flex items-center justify-end gap-2">
            <SidebarGhostButton onClick={() => api.close()}>Cancel</SidebarGhostButton>
            <SidebarDoneButton
              onClick={() => void submit()}
              busy={busy}
              disabled={!title.trim() || validFields.length === 0}
              label={isPoll ? 'Create poll' : 'Create form'}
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
        <SidebarTitleField
          value={title}
          onChange={setTitle}
          maxLength={TITLE_LIMITS.form}
          placeholder="Form title"
          label="Title"
        />

        <div className="flex flex-col gap-2">
          <SidebarLabel>Description</SidebarLabel>
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-4 py-2 transition-colors focus-within:border-[#6366F1]/50">
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="Context people see before they start"
              minHeight={96}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Poll mode</p>
              <p className="mt-0.5 text-[11px] leading-5 text-white">
                Ask single-choice questions and gather votes.
              </p>
            </div>
            <SettingsSwitch checked={isPoll} onChange={togglePoll} label="Poll mode" />
          </div>
          {isPoll && (
            <div className="flex items-center justify-between gap-3 border-t border-[var(--ob-border)] pt-2.5">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Make poll votes public</p>
                <p className="mt-0.5 text-[11px] leading-5 text-white">
                  Voters see vote counts for each option after voting.
                </p>
              </div>
              <SettingsSwitch
                checked={pollPublicVotes}
                onChange={setPollPublicVotes}
                label="Make poll votes public"
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Questions</SidebarLabel>
            <button
              type="button"
              onClick={() => setFields((rows) => [...rows, emptyDraftField(isPoll)])}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <Plus size={12} /> Add question
            </button>
          </div>

          {fields.length === 0 ? (
            <button
              type="button"
              onClick={() => setFields([emptyDraftField(isPoll)])}
              className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-4 py-8 text-center text-xs text-white transition-colors hover:border-[#6366F1]/60"
            >
              <Plus size={18} />
              Add your first question
            </button>
          ) : (
            <div className="flex flex-col gap-2.5">
              {fields.map((field, index) => (
                <div
                  key={field.key}
                  className="flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/15 font-mono text-[10px] font-bold text-white">
                      {index + 1}
                    </span>
                    <input
                      value={field.label}
                      onChange={(event) => updateField(field.key, { label: event.target.value })}
                      placeholder="Question"
                      aria-label={`Question ${index + 1}`}
                      maxLength={200}
                      className={`${SIDEBAR_INPUT_NESTED} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      aria-label="Remove question"
                      onClick={() => removeField(field.key)}
                      className="rounded-lg border border-transparent p-1.5 text-white transition-colors hover:border-[var(--ob-border-strong)]"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 pl-8 sm:flex-row sm:items-center sm:gap-3">
                    <SidebarChoiceButton
                      value={fieldTypeLabel(field.type)}
                      ariaLabel={`Question ${index + 1} type`}
                      onClick={() =>
                        openChoice({
                          title: `Question ${index + 1} type`,
                          subtitle: 'Choose how people answer this question',
                          options: fieldTypeOptions,
                          value: field.type,
                          accent: '#6366F1',
                          onSelect: (type) =>
                            updateField(field.key, {
                              type: isPoll && !POLL_FIELD_TYPES.has(type) ? 'radio' : type,
                            }),
                        })
                      }
                      className="sm:w-auto sm:min-w-[170px]"
                    />
                    <label className="flex shrink-0 items-center gap-1.5 text-xs text-white">
                      <input
                        type="checkbox"
                        checked={field.required}
                        onChange={(event) =>
                          updateField(field.key, { required: event.target.checked })
                        }
                      />
                      Required
                    </label>
                  </div>

                  {CHOICE_TYPES.has(field.type) && (
                    <div className="flex flex-col gap-1.5 pl-8">
                      <span className="font-mono text-[10px] text-white">
                        Options — one per line
                      </span>
                      <textarea
                        value={field.options}
                        onChange={(event) =>
                          updateField(field.key, { options: event.target.value })
                        }
                        rows={3}
                        placeholder={'First option\nSecond option'}
                        className={`${SIDEBAR_INPUT_NESTED} resize-y font-mono text-xs leading-6`}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] leading-5 text-white">
            {isPoll
              ? 'New polls start as drafts. Publish and share a link when you are ready.'
              : 'New forms start as drafts. Publish and share a link when you are ready.'}
          </p>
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
    width: 520,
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
