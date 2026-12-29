import { ulid } from '@kylrix/protocol'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Clock, FileSpreadsheet, Loader2, Plus, Sparkles, X } from 'lucide-react'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar, useSidebarPanel } from '../sidebar/NativeSidebar'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import {
  SIDEBAR_INPUT,
  SidebarClearButton,
  SidebarFrame,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS } from '../sidebar/useAutoTitle'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../settings/SidebarChoiceField'
import { DateTimePickerLayer } from '../sidebar/SidebarPickers'
import type { DateTimePickerMessage } from '../sidebar/SidebarPickers'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { UpgradeSidebar } from '../settings/UpgradeSidebar'
import { FormOptionEditor } from './FormOptionEditor'
import { FormAnswerControl } from './FormAnswerControl'
import {
  CHOICE_TYPES,
  FIELD_TYPE_OPTIONS,
  POLL_FIELD_TYPES,
  POLL_FIELD_TYPE_OPTIONS,
  fieldTypeLabel,
  normalizeFieldType,
} from './form-field-config'
import {
  buildLocalForm,
  buildPendingFormUpdate,
  getLocalForm,
  listLocalForms,
  saveLocalForm,
} from '../../lib/offline/form-store'
import type { LocalForm } from '../../lib/offline/form-store'
import type { FormDetail, FormField } from '../../server/forms'
import { getBillingStatus } from '../../server/billing'
import { draftFormFromPrompt } from '../../server/form-draft'
import type { FormDraft } from '../../server/form-draft'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'
import {
  discardLocalFormDraft,
  planUntitledFormCleanup,
} from '../../lib/local-first/form-drafts'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { isFormEffectivelyClosed, normalizeFormClosesAt } from '../../lib/form-closure'
import {
  readLocalCrudChatSync,
  writeLocalCrudChat,
} from '../../lib/local-first/crud-chat'

type DraftField = {
  key: string
  id: string
  label: string
  type: string
  required: boolean
  options: string[]
}

export type FormComposerEditTarget = FormDetail & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
  detailFields?: FormField[]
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
    options: poll ? ['', ''] : [],
  }
}

function draftFieldsFromLocalForm(form: LocalForm): DraftField[] {
  const detailFields = Array.isArray(form.detailFields) ? form.detailFields : []
  const source: FormField[] =
    detailFields.length > 0
      ? detailFields
      : (Array.isArray(form.fields) ? form.fields : []).map((label) => ({
          id: ulid(),
          label: String(label),
          type: 'text',
          required: false,
          options: [],
        }))
  const isPoll = Boolean(form.isPoll)
  if (source.length === 0) return [emptyDraftField(isPoll)]
  return source.map((field) => ({
    key: field.id || ulid(),
    id: field.id || ulid(),
    label: field.label,
    type: isPoll && !POLL_FIELD_TYPES.has(field.type) ? 'radio' : field.type || 'text',
    required: Boolean(field.required),
    options: Array.isArray(field.options) ? [...field.options] : [],
  }))
}

function draftFieldsFromEditTarget(form: FormComposerEditTarget): DraftField[] {
  const isPoll = Boolean(form.isPoll)
  if (form.fields.length === 0) return [emptyDraftField(isPoll)]
  return form.fields.map((field) => ({
    key: field.id || ulid(),
    id: field.id || ulid(),
    label: field.label,
    type: isPoll && !POLL_FIELD_TYPES.has(field.type) ? 'radio' : field.type || 'text',
    required: Boolean(field.required),
    options: Array.isArray(field.options) ? [...field.options] : [],
  }))
}

function fieldsFromAiDraft(source: FormDraft['fields'], existing: DraftField[]): DraftField[] {
  const byId = new Map(existing.map((field) => [field.id, field]))
  return source.slice(0, 50).map((field, index) => {
    const match = (field.id ? byId.get(field.id) : undefined) ?? existing.at(index)
    return {
      key: match?.key ?? ulid(),
      id: field.id || match?.id || ulid(),
      label: field.label,
      type: field.type || 'text',
      required: Boolean(field.required),
      options: Array.isArray(field.options) ? [...field.options] : [],
    }
  })
}

function cleanOptionList(options: string[]): string[] {
  return Array.from(
    new Set(
      options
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
      const normalizedType = normalizeFieldType(field.type || 'text', isPoll)
      return {
        id: field.id || ulid(),
        label: field.label.trim().slice(0, 200),
        type: normalizedType,
        required: field.required,
        options: CHOICE_TYPES.has(normalizedType) ? cleanOptionList(field.options) : [],
      }
    })
}

function formatClosureDate(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function draftSignature(input: {
  title: string
  description: string
  fields: DraftField[]
  isPoll: boolean
  pollPublicVotes: boolean
  allowResponseEdit: boolean
  allowMultipleSubmissions: boolean
  closesAt: string | null
}): string {
  const fields = normalizeDraftFields(input.fields, input.isPoll)
  return JSON.stringify({
    title: input.title.trim().slice(0, TITLE_LIMITS.form),
    description: String(input.description).slice(0, 20_000),
    isPoll: input.isPoll,
    pollPublicVotes: input.isPoll && input.pollPublicVotes,
    allowResponseEdit: input.allowResponseEdit !== false,
    allowMultipleSubmissions: Boolean(input.allowMultipleSubmissions),
    closesAt: normalizeFormClosesAt(input.closesAt),
    fields: fields.map((field) => [
      field.id,
      field.label,
      field.type,
      field.required,
      field.options,
    ]),
  })
}

function FormComposerContent({
  api,
  workspaceId,
  onLocalSaved,
  editForm,
}: {
  api: SidebarLayerApi
  workspaceId: string | null
  onLocalSaved?: (form: LocalForm) => void
  editForm: FormComposerEditTarget | null
}) {
  const editing = Boolean(editForm?.id)
  const [title, setTitle] = useState(editForm?.title ?? '')
  const [description, setDescription] = useState(editForm?.description ?? '')
  const [fields, setFields] = useState<DraftField[]>(() =>
    editForm ? draftFieldsFromEditTarget(editForm) : [emptyDraftField()],
  )
  const [isPoll, setIsPoll] = useState(Boolean(editForm?.isPoll))
  const [pollPublicVotes, setPollPublicVotes] = useState(
    Boolean(editForm?.isPoll && editForm.pollPublicVotes),
  )
  const [allowResponseEdit, setAllowResponseEdit] = useState(
    editForm ? editForm.allowResponseEdit !== false : true,
  )
  const [allowMultipleSubmissions, setAllowMultipleSubmissions] = useState(
    Boolean(editForm?.allowMultipleSubmissions),
  )
  const [closesAt, setClosesAt] = useState<string | null>(editForm?.closesAt ?? null)
  const [aiAllowed, setAiAllowed] = useState<boolean | null>(null)
  const [aiMode, setAiMode] = useState(true)
  const [upgradeOpen, setUpgradeOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiNote, setAiNote] = useState<string | null>(null)
  const [aiIssues, setAiIssues] = useState<string[]>([])
  const [aiReply, setAiReply] = useState<string | null>(null)
  const [aiMessages, setAiMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([])
  const sidebar = useNativeSidebar()
  const openChoice = useSidebarChoice()
  const draftRef = useRef<LocalForm | null>(null)
  const draftObjectIdRef = useRef(editForm?.id ?? ulid())
  const aiUsedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const lastSavedSignatureRef = useRef<string | null>(
    editForm
      ? draftSignature({
          title: editForm.title,
          description: editForm.description,
          fields: draftFieldsFromEditTarget(editForm),
          isPoll: Boolean(editForm.isPoll),
          pollPublicVotes: Boolean(editForm.isPoll && editForm.pollPublicVotes),
          allowResponseEdit: editForm.allowResponseEdit !== false,
          allowMultipleSubmissions: Boolean(editForm.allowMultipleSubmissions),
          closesAt: editForm.closesAt ?? null,
        })
      : null,
  )
  const valuesRef = useRef({
    title,
    description,
    fields,
    isPoll,
    pollPublicVotes,
    allowResponseEdit,
    allowMultipleSubmissions,
    closesAt,
    workspaceId,
  })
  valuesRef.current = {
    title,
    description,
    fields,
    isPoll,
    pollPublicVotes,
    allowResponseEdit,
    allowMultipleSubmissions,
    closesAt,
    workspaceId,
  }

  useEffect(
    () =>
      api.subscribe((payload) => {
        if (!payload || typeof payload !== 'object') return
        const message = payload as Partial<DateTimePickerMessage>
        if (message.type === 'datetime-picked') {
          setClosesAt(message.start ? normalizeFormClosesAt(message.start) : null)
        }
      }),
    [api],
  )

  useEffect(() => {
    if (editing) return
    let cancelled = false
    const isCancelled = () => cancelled
    void (async () => {
      const rows = await listLocalForms().catch(() => [] as LocalForm[])
      if (isCancelled()) return
      const { resume, discard } = planUntitledFormCleanup(rows, workspaceId)
      await Promise.all(discard.map((row) => discardLocalFormDraft(row.id)))
      if (isCancelled() || !resume) return
      const current = valuesRef.current
      const edited = Boolean(
        current.title.trim() ||
          current.description.trim() ||
          current.fields.some((field) => field.label.trim()),
      )
      if (edited) return
      draftRef.current = resume
      draftObjectIdRef.current = resume.id
      setTitle(resume.title)
      setDescription(resume.description)
      setIsPoll(Boolean(resume.isPoll))
      setPollPublicVotes(Boolean(resume.isPoll && resume.pollPublicVotes))
      setAllowResponseEdit(resume.allowResponseEdit !== false)
      setAllowMultipleSubmissions(Boolean(resume.allowMultipleSubmissions))
      setClosesAt(resume.closesAt ?? null)
      const resumedFields = draftFieldsFromLocalForm(resume)
      setFields(resumedFields)
      lastSavedSignatureRef.current = draftSignature({
        title: resume.title,
        description: resume.description,
        fields: resumedFields,
        isPoll: Boolean(resume.isPoll),
        pollPublicVotes: Boolean(resume.isPoll && resume.pollPublicVotes),
        allowResponseEdit: resume.allowResponseEdit !== false,
        allowMultipleSubmissions: Boolean(resume.allowMultipleSubmissions),
        closesAt: resume.closesAt ?? null,
      })
    })()
    return () => {
      cancelled = true
    }
  }, [workspaceId, editing])

  useEffect(() => {
    let cancelled = false
    const isCancelled = () => cancelled
    void getBillingStatus()
      .then((status) => {
        if (isCancelled()) return
        const paid = Boolean(status && (status.isPro || status.tier !== 'FREE'))
        setAiAllowed(paid)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const validFields = normalizeDraftFields(fields, isPoll)
  const fieldTypeOptions = isPoll ? POLL_FIELD_TYPE_OPTIONS : FIELD_TYPE_OPTIONS

  const resetFields = () => {
    setTitle('')
    setDescription('')
    setFields([emptyDraftField()])
    setIsPoll(false)
    setPollPublicVotes(false)
    setAllowResponseEdit(true)
    setAllowMultipleSubmissions(false)
    setClosesAt(null)
    setAiPrompt('')
    setAiError(null)
    setAiNote(null)
    setAiIssues([])
    setAiReply(null)
    setAiMessages([])
  }

  const restoreDraft = (row: Record<string, unknown>) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    dirtyRef.current = false
    const local = row as unknown as LocalForm
    const restoredFields = draftFieldsFromLocalForm(local)
    const restored = {
      title: local.title,
      description: local.description,
      fields: restoredFields,
      isPoll: Boolean(local.isPoll),
      pollPublicVotes: Boolean(local.isPoll && local.pollPublicVotes),
      allowResponseEdit: local.allowResponseEdit !== false,
      allowMultipleSubmissions: Boolean(local.allowMultipleSubmissions),
      closesAt: local.closesAt ?? null,
    }
    draftRef.current = local
    draftObjectIdRef.current = local.id
    lastSavedSignatureRef.current = draftSignature(restored)
    setTitle(restored.title)
    setDescription(restored.description)
    setFields(restored.fields)
    setIsPoll(restored.isPoll)
    setPollPublicVotes(restored.pollPublicVotes)
    setAllowResponseEdit(restored.allowResponseEdit)
    setAllowMultipleSubmissions(restored.allowMultipleSubmissions)
    setClosesAt(restored.closesAt)
    onLocalSaved?.(local)
  }

  const togglePoll = (next: boolean) => {
    setIsPoll(next)
    if (!next) setPollPublicVotes(false)
    setFields((rows) =>
      next
        ? rows.map((row) =>
            POLL_FIELD_TYPES.has(row.type)
              ? row
              : { ...row, type: 'radio', options: row.options.length > 0 ? row.options : ['', ''] },
          )
        : rows,
    )
  }

  const discardDraft = () => {
    if (editing) return
    const draft = draftRef.current
    const objectId = draftObjectIdRef.current
    draftRef.current = null
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (draft) {
      void discardLocalFormDraft(draft.id)
    } else if (aiUsedRef.current) {
      void discardObjectAgentSessions({
        data: { targetType: 'form', targetId: objectId },
      }).catch(() => undefined)
    }
    aiUsedRef.current = false
  }

  const clearAll = () => {
    if (editing) {
      resetFields()
      return
    }
    discardDraft()
    resetFields()
    draftObjectIdRef.current = ulid()
  }

  const persistDraft = async (typing = true): Promise<LocalForm | null> => {
    const v = valuesRef.current
    const existing = draftRef.current
    const detailFields = normalizeDraftFields(v.fields, v.isPoll)
    const saveSignature = draftSignature({
      title: v.title,
      description: v.description,
      fields: v.fields,
      isPoll: v.isPoll,
      pollPublicVotes: v.pollPublicVotes,
      allowResponseEdit: v.allowResponseEdit,
      allowMultipleSubmissions: v.allowMultipleSubmissions,
      closesAt: v.closesAt,
    })
    const hasContent = Boolean(
      v.title.trim() ||
        v.description.trim() ||
        v.fields.some((field) => field.label.trim()),
    )
    if (!hasContent && !editing) {
      if (existing) {
        draftRef.current = null
        await discardLocalFormDraft(existing.id)
      }
      dirtyRef.current = false
      lastSavedSignatureRef.current = null
      return null
    }
    if (editing && editForm && saveSignature === lastSavedSignatureRef.current) {
      dirtyRef.current = false
      return draftRef.current ?? existing
    }
    const nextTitle = v.title.trim().slice(0, TITLE_LIMITS.form)
    const nextDescription = String(v.description).slice(0, 20_000)
    if (editing && editForm) {
      const baseRow = existing ?? (await getLocalForm(editForm.id).catch(() => null))
      const baseFields =
        baseRow?.detailFields && baseRow.detailFields.length > 0
          ? baseRow.detailFields
          : editForm.fields
      const base: FormComposerEditTarget = baseRow
        ? { ...editForm, ...baseRow, fields: baseFields, detailFields: baseRow.detailFields }
        : editForm
      const pending = buildPendingFormUpdate(base, {
        title: nextTitle || editForm.title,
        description: nextDescription,
        detailFields,
        isPoll: v.isPoll,
        pollPublicVotes: v.isPoll && v.pollPublicVotes,
        pollPublicIdentity: v.isPoll && Boolean(base.pollPublicIdentity),
        allowResponseEdit: v.allowResponseEdit,
        allowMultipleSubmissions: v.allowMultipleSubmissions,
        closesAt: v.closesAt,
      })
      pending.status = isFormEffectivelyClosed(pending.isClosed, pending.closesAt)
        ? 'closed'
        : pending.isPublic
          ? 'published'
          : 'draft'
      draftRef.current = pending
      await saveLocalForm(pending)
      if (pending.title && detailFields.length > 0) {
        await enqueuePending('form', pending.id, 'upsert', { typing })
        nudgeSync({ typing })
      } else {
        await cancelPending('form', pending.id)
      }
      lastSavedSignatureRef.current = saveSignature
      dirtyRef.current = false
      onLocalSaved?.(pending)
      return pending
    }
    const base =
      existing ??
      buildLocalForm({
        id: draftObjectIdRef.current,
        title: v.title,
        description: v.description,
        fields: detailFields.map((field) => field.label),
        detailFields,
        workspaceId: v.workspaceId,
        isPoll: v.isPoll,
        pollPublicVotes: v.isPoll && v.pollPublicVotes,
        allowResponseEdit: v.allowResponseEdit,
        allowMultipleSubmissions: v.allowMultipleSubmissions,
        closesAt: v.closesAt,
      })
    const draft: LocalForm = {
      ...base,
      title: nextTitle,
      description: nextDescription,
      fields: detailFields.map((field) => field.label),
      detailFields,
      fieldCount: detailFields.length,
      isPoll: v.isPoll,
      pollPublicVotes: v.isPoll && v.pollPublicVotes,
      pollPublicIdentity: v.isPoll && Boolean(base.pollPublicIdentity),
      allowResponseEdit: v.allowResponseEdit,
      allowMultipleSubmissions: v.allowMultipleSubmissions,
      closesAt: v.closesAt,
      workspaceId: v.workspaceId,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: 'create',
    }
    draftRef.current = draft
    await saveLocalForm(draft)
    if (draft.title && detailFields.length > 0) {
      await enqueuePending('form', draft.id, 'upsert', { typing })
      nudgeSync({ typing })
    } else {
      await cancelPending('form', draft.id)
    }
    lastSavedSignatureRef.current = saveSignature
    dirtyRef.current = false
    onLocalSaved?.(draft)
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
    if (!editing && !hasContent && !draftRef.current) return
    const signature = draftSignature({
      title: v.title,
      description: v.description,
      fields: v.fields,
      isPoll: v.isPoll,
      pollPublicVotes: v.pollPublicVotes,
      allowResponseEdit: v.allowResponseEdit,
      allowMultipleSubmissions: v.allowMultipleSubmissions,
      closesAt: v.closesAt,
    })
    if (signature === lastSavedSignatureRef.current) return
    dirtyRef.current = true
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
  }, [
    editing,
    title,
    description,
    fields,
    isPoll,
    pollPublicVotes,
    allowResponseEdit,
    allowMultipleSubmissions,
    closesAt,
  ])

  useEffect(() => {
    return () => {
      if (dirtyRef.current) void persistRef.current(false)
    }
  }, [])

  const openClosurePicker = () => {
    sidebar.push({
      key: 'form-closure-picker',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 78,
      render: (pickerApi) => (
        <DateTimePickerLayer
          api={pickerApi}
          parentKey={api.key}
          start={closesAt}
          end={null}
          mode="single"
          title="Closure date"
          accent="#6366F1"
        />
      ),
    })
  }

  const updateField = (key: string, patch: Partial<DraftField>) => {
    setFields((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const removeField = (key: string) => {
    setFields((rows) => rows.filter((row) => row.key !== key))
  }

  const toggleAiMode = (next: boolean) => {
    setAiMode(next)
    setAiError(null)
  }

  const sendAiPrompt = async () => {
    if (aiBusy) return
    const prompt = aiPrompt.trim()
    if (!prompt) return
    if (aiAllowed === false) {
      setAiError(null)
      setUpgradeOpen(true)
      return
    }
    setAiBusy(true)
    setAiError(null)
    const objectId = draftObjectIdRef.current
    const previousChat = readLocalCrudChatSync('form', objectId)
    const fallbackTitle =
      valuesRef.current.title.trim() || editForm?.title.trim() || 'Untitled form'
    let optimisticStarted = false
    const restoreChatCache = async () => {
      if (!optimisticStarted) return
      await writeLocalCrudChat('form', objectId, {
        title: previousChat?.title || fallbackTitle,
        messages: previousChat?.messages ?? [],
        updatedAt: previousChat?.updatedAt ?? new Date().toISOString(),
      }).catch(() => undefined)
    }
    try {
      let paid: boolean | null = aiAllowed
      if (paid === null) {
        const status = await getBillingStatus().catch(() => null)
        if (status) {
          paid = Boolean(status.isPro || status.tier !== 'FREE')
          setAiAllowed(paid)
        }
        if (paid === false) {
          setUpgradeOpen(true)
          return
        }
      }
      const current = valuesRef.current
      const currentFields = normalizeDraftFields(current.fields, current.isPoll)
      aiUsedRef.current = true
      optimisticStarted = true
      void writeLocalCrudChat('form', objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
      const result = await draftFormFromPrompt({
        data: {
          prompt,
          workspaceId: current.workspaceId,
          objectId,
          currentDraft: {
            title: current.title,
            description: current.description,
            isPoll: current.isPoll,
            pollPublicVotes: current.isPoll && current.pollPublicVotes,
            pollPublicIdentity: false,
            fields: currentFields.map((field) => ({
              id: field.id,
              label: field.label,
              type: field.type,
              required: field.required,
              options: field.options,
            })),
          },
        },
      })
      if (result.provider !== 'ai') {
        const message =
          result.note ||
          result.assistantContent ||
          'AI drafting is unavailable right now. Your draft was kept unchanged; try again or edit manually.'
        setAiError(message)
        setAiNote(result.note || null)
        setAiIssues(result.issues)
        setAiReply(result.reply || null)
        setAiMessages((messages) =>
          [
            ...messages,
            { role: 'user' as const, text: prompt },
            { role: 'assistant' as const, text: message },
          ].slice(-6),
        )
        void writeLocalCrudChat('form', objectId, {
          title: result.draft.title.trim() || fallbackTitle,
          messages: [
            ...(previousChat?.messages ?? []),
            { role: 'user', content: prompt },
            { role: 'assistant', content: result.assistantContent || message },
          ],
          updatedAt: new Date().toISOString(),
        }).catch(() => undefined)
        return
      }
      setTitle(result.draft.title)
      setDescription(result.draft.description)
      setIsPoll(result.draft.isPoll)
      setPollPublicVotes(Boolean(result.draft.isPoll && result.draft.pollPublicVotes))
      setFields(fieldsFromAiDraft(result.draft.fields, current.fields))
      setAiReply(result.reply)
      setAiNote(result.note)
      setAiIssues(result.issues)
      setAiMessages((messages) =>
        [
          ...messages,
          { role: 'user' as const, text: prompt },
          {
            role: 'assistant' as const,
            text: result.reply || result.note || 'Updated the form.',
          },
        ].slice(-6),
      )
      setAiPrompt('')
      const assistantLog =
        result.assistantContent || result.reply || result.note || 'Updated the form.'
      void writeLocalCrudChat('form', objectId, {
        title: result.draft.title.trim() || fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
          { role: 'assistant', content: assistantLog },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Could not update the form right now.'
      if (/pro and teams|pro_plan_required|AI form creation is available/i.test(message)) {
        await restoreChatCache()
        setAiAllowed(false)
        setUpgradeOpen(true)
        return
      }
      const errorText = message || 'AI drafting failed. Please try again.'
      setAiError(errorText)
      setAiNote(null)
      setAiIssues([])
      setAiReply(null)
      setAiMessages((messages) =>
        [
          ...messages,
          { role: 'user' as const, text: prompt },
          { role: 'assistant' as const, text: errorText },
        ].slice(-6),
      )
      void writeLocalCrudChat('form', objectId, {
        title: fallbackTitle,
        messages: [
          ...(previousChat?.messages ?? []),
          { role: 'user', content: prompt },
          { role: 'assistant', content: errorText },
        ],
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined)
    } finally {
      setAiBusy(false)
    }
  }


  return (
    <SidebarFrame
      icon={<FileSpreadsheet size={15} />}
      accent="#6366F1"
      title={editing ? (isPoll ? 'Edit Poll' : 'Edit Form') : isPoll ? 'New Poll' : 'New Form'}
      subtitle={
        editing
          ? 'Update questions and settings'
          : isPoll
            ? 'Add single-choice questions and optional public vote counts'
            : 'Build questions and collect answers'
      }
      onClose={() => api.close()}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ObjectHistoryControls
            kind="form"
            id={editing && editForm ? editForm.id : draftObjectIdRef.current}
            current={draftRef.current ?? editForm}
            disabled={aiBusy}
            onRestored={restoreDraft}
          />
          <ObjectSessionActions
            kind="form"
            id={editing && editForm ? editForm.id : draftObjectIdRef.current}
            title={title.trim() || editForm?.title || 'Untitled form'}
            workspaceId={valuesRef.current.workspaceId}
          />
          {!editing && <SidebarClearButton onClick={clearAll} />}
        </div>
      }
      footer={
        aiMode ? (
          <div className="flex flex-col gap-2.5">
            <div
              className={`flex items-end gap-2 rounded-2xl border bg-[var(--ob-canvas)] p-2 transition-colors ${
                aiError
                  ? 'border-red-500/40'
                  : 'border-[var(--ob-border)] focus-within:border-[#6366F1]/60'
              }`}
            >
              <textarea
                value={aiPrompt}
                onChange={(event) => setAiPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void sendAiPrompt()
                  }
                }}
                rows={1}
                maxLength={1_500}
                disabled={aiBusy}
                placeholder="Describe your form or ask for a change…"
                aria-label="AI form prompt"
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-xs leading-5 text-white outline-none placeholder:text-white disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendAiPrompt()}
                disabled={aiBusy || !aiPrompt.trim()}
                aria-label="Update form with AI"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6366F1] bg-[#6366F1] text-white transition-colors hover:bg-[#5254E8] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {aiBusy ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            </div>
            {aiError && <p className="text-[11px] leading-4 text-white">{aiError}</p>}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-mono text-[10px] text-white">
                {aiBusy
                  ? 'Updating form…'
                  : `${validFields.length} ${validFields.length === 1 ? 'question' : 'questions'}`}
              </span>
              <span className="font-mono text-[10px] text-white">
                {title.trim() || description.trim() || validFields.length > 0
                  ? 'Saved automatically'
                  : 'Changes save automatically'}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-mono text-[10px] text-white">
              {validFields.length} {validFields.length === 1 ? 'question' : 'questions'}
            </span>
            <span className="font-mono text-[10px] text-white">
              {title.trim() || description.trim() || validFields.length > 0
                ? 'Saved automatically'
                : 'Changes save automatically'}
            </span>
          </div>
        )
      }
    >
      <UpgradeSidebar open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
      <form
        onSubmit={(event) => {
          event.preventDefault()
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#6366F1]/35 bg-[#6366F1]/10 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#6366F1]/35 bg-[#6366F1]/15 text-white">
              <Sparkles size={14} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">{editing ? 'Edit with AI' : 'Create with AI'}</p>
              <p className="mt-0.5 text-[11px] leading-5 text-white">
                {aiMode
                  ? editing
                    ? 'Prompt to update this form, or use the manual builder.'
                    : 'Prompt to build and refine the form.'
                  : 'Use the manual builder below.'}
              </p>
            </div>
          </div>
          <SettingsSwitch
            checked={aiMode}
            onChange={toggleAiMode}
            label={editing ? 'Edit with AI' : 'Create with AI'}
          />
        </div>

        {aiMode ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <SidebarLabel>Live form preview</SidebarLabel>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-white">
                {aiBusy && <Loader2 size={11} className="animate-spin" />}
                {aiBusy ? 'Updating…' : `${validFields.length} ${validFields.length === 1 ? 'question' : 'questions'}`}
              </span>
            </div>

            <div className="rounded-[24px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
              {title.trim() || description.trim() || validFields.length > 0 ? (
                <div className="ob-depth-card rounded-[20px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                      {isPoll ? 'Poll' : 'Form'}
                    </span>
                    {isPoll && pollPublicVotes && (
                      <span className="ob-depth-chip inline-flex items-center rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                        Public votes
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg leading-tight font-black text-white [font-family:var(--font-display)]">
                    {title.trim() || 'Untitled form'}
                  </h3>
                  {description.trim() ? (
                    <MarkdownContent content={description} className="mt-1.5 text-xs" />
                  ) : (
                    <p className="mt-1.5 text-xs leading-5 text-white">
                      Add a description in your prompt if respondents need context.
                    </p>
                  )}
                  <div className="mt-4 flex flex-col gap-3">
                    {validFields.map((field, index) => (
                      <div key={field.id} className="flex flex-col gap-1.5">
                        <span className="text-xs font-bold text-white">
                          {index + 1}. {field.label}
                          {field.required && <span className="ml-1 text-white">*</span>}
                        </span>
                        <FormAnswerControl
                          field={field}
                          value=""
                          onChange={() => {}}
                          disabled
                        />
                      </div>
                    ))}
                    {validFields.length === 0 && (
                      <p className="rounded-xl border border-dashed border-[var(--ob-border-strong)] bg-[var(--ob-canvas)] px-3 py-5 text-center text-xs text-white">
                        Ask for questions in the prompt bar to add them here.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled
                    className="mt-4 w-full rounded-xl bg-[#6366F1] px-4 py-2.5 text-sm font-extrabold text-white"
                  >
                    {isPoll ? 'Submit vote' : 'Submit'}
                  </button>
                  <p className="mt-2 flex items-center justify-center gap-1 font-mono text-[10px] text-white">
                    <Sparkles size={10} /> Live draft preview
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#6366F1]/35 bg-[#6366F1]/15 text-white">
                    <Sparkles size={18} />
                  </span>
                  <p className="text-sm font-bold text-white">Your form will appear here</p>
                  <p className="max-w-xs text-xs leading-5 text-white">
                    Describe the form or poll you want in the prompt bar below. Every prompt updates
                    this preview progressively.
                  </p>
                </div>
              )}
            </div>

            {(aiMessages.length > 0 || aiNote || aiIssues.length > 0) && (
              <div className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
                {aiMessages.slice(-4).map((message, index) => (
                  <p key={`${message.role}-${index}`} className="text-[11px] leading-5 text-white">
                    <span className="mr-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                      {message.role === 'user' ? 'You' : 'AI'}
                    </span>
                    {message.text}
                  </p>
                ))}
                {aiReply && aiMessages.length === 0 && (
                  <p className="text-[11px] leading-5 text-white">{aiReply}</p>
                )}
                {aiNote && (
                  <p className="border-t border-[var(--ob-border)] pt-2 text-[11px] leading-5 text-white">
                    {aiNote}
                  </p>
                )}
                {aiIssues.length > 0 && (
                  <ul className="flex flex-col gap-1 border-t border-[var(--ob-border)] pt-2">
                    {aiIssues.slice(0, 5).map((issue) => (
                      <li key={issue} className="text-[11px] leading-4 text-white">
                        • {issue}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {aiError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-white">
                {aiError}
              </p>
            )}
          </div>
        ) : (
          <>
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

          <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Allow response editing</p>
                <p className="mt-0.5 text-[11px] leading-5 text-white">
                  Respondents can reopen and update the response they submitted.
                </p>
              </div>
              <SettingsSwitch
                checked={allowResponseEdit}
                onChange={setAllowResponseEdit}
                label="Allow response editing"
              />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-[var(--ob-border)] pt-2.5">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Allow multiple responses</p>
                <p className="mt-0.5 text-[11px] leading-5 text-white">
                  Let the same person submit more than one response.
                </p>
              </div>
              <SettingsSwitch
                checked={allowMultipleSubmissions}
                onChange={setAllowMultipleSubmissions}
                label="Allow multiple responses"
              />
            </div>
            <div className="border-t border-[var(--ob-border)] pt-2.5">
              <button
                type="button"
                onClick={openClosurePicker}
                className="flex w-full items-center justify-between gap-3 text-left"
                aria-label="Set closure date"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white">Closure date</p>
                  <p className="mt-0.5 text-[11px] leading-5 text-white">
                    {closesAt
                      ? `Closes ${formatClosureDate(closesAt)}`
                      : 'No closing date. Responses stay open until you close it.'}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-bold text-white">
                  <Clock size={12} />
                  {closesAt ? 'Change' : 'Set date'}
                </span>
              </button>
            </div>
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
                            onSelect: (type) => {
                              const nextType = normalizeFieldType(type, isPoll)
                              updateField(field.key, {
                                type: nextType,
                                options:
                                  CHOICE_TYPES.has(nextType) && field.options.length === 0
                                    ? ['', '']
                                    : field.options,
                              })
                            },
                          })
                        }
                        className="sm:w-auto sm:min-w-[170px]"
                      />
                      <div className="flex shrink-0 items-center gap-2 text-xs text-white">
                        <span>Required</span>
                        <SettingsSwitch
                          checked={field.required}
                          onChange={(next) => updateField(field.key, { required: next })}
                          label="Required question"
                        />
                      </div>
                    </div>

                    {CHOICE_TYPES.has(field.type) && (
                      <FormOptionEditor
                        value={field.options}
                        onChange={(options) => updateField(field.key, { options })}
                        className="pl-0 sm:pl-8"
                      />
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


          </>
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
  editForm,
}: {
  open: boolean
  onClose: () => void
  workspaceId: string | null
  onLocalSaved?: (form: LocalForm) => void
  editForm?: FormComposerEditTarget | null
}) {
  useSidebarPanel(open, {
    key: 'form-composer',
    width: 520,
    presentation: 'bottom',
    mobileHeight: 92,
    revision: editForm?.id ?? null,
    onClose,
    render: (api) => (
      <FormComposerContent
        key={editForm?.id ? `edit-${editForm.id}` : 'new'}
        api={api}
        workspaceId={editForm ? (editForm.workspaceId ?? null) : workspaceId}
        onLocalSaved={onLocalSaved}
        editForm={editForm ?? null}
      />
    ),
  })
  return null
}
