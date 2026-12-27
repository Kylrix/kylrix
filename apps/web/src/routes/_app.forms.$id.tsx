import { ulid } from '@kylrix/protocol'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Check,
  FileSpreadsheet,
  Globe,
  GlobeLock,
  Lock,
  Pencil,
  Plus,
  Unlock,
  X,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { SignInButton } from '../components/auth/SignInButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import type { Form, FormDetail, FormField, FormResponse } from '../server/forms'
import { readCacheEntry, readCacheSync, writeCache } from '../lib/offline/store'
import {
  buildPendingFormDelete,
  buildPendingFormUpdate,
  deleteLocalForm,
  getLocalForm,
  saveLocalForm,
} from '../lib/offline/form-store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import { useLiveObjectRow } from '../lib/local-first/hooks'
import type { LocalForm } from '../lib/offline/form-store'
import { getFormDetail, listFormResponses } from '../server/forms'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'
import {
  SettingsSwitch,
  SidebarChoiceButton,
  useSidebarChoice,
} from '../components/settings/SidebarChoiceField'
import { FormOptionEditor } from '../components/forms/FormOptionEditor'
import {
  CHOICE_TYPES,
  FIELD_TYPE_OPTIONS,
  POLL_FIELD_TYPES,
  POLL_FIELD_TYPE_OPTIONS,
  fieldTypeLabel,
  normalizeFieldType,
} from '../components/forms/form-field-config'

const FIELD_CLASS =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-sm text-[var(--ob-text)] outline-none transition-colors focus:border-[var(--ob-primary)]'
const FIELD_CLASS_NESTED =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-sm text-[var(--ob-text)] outline-none transition-colors focus:border-[var(--ob-primary)]'

type DraftField = {
  key: string
  id: string
  label: string
  type: string
  required: boolean
  options: string[]
}

export const Route = createFileRoute('/_app/forms/$id')({
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        form: null as FormDetail | null,
        responses: [] as FormResponse[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const user = await getCurrentSession()
      if (!user) {
        return { signedIn: false, form: null, responses: [], offline: false, fromServer: true }
      }
      const form = await getFormDetail({ data: { id: params.id } })
      const responses = form ? await listFormResponses({ data: { formId: params.id } }) : []
      return { signedIn: true, form, responses, offline: false, fromServer: true }
    } catch {
      return { signedIn: false, form: null, responses: [], offline: true, fromServer: false }
    }
  },
  head: ({ loaderData, params }) => {
    const form = loaderData?.form ?? null
    const title = form?.title || 'Form'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(form?.description, 'Build and share this form on Kylrix.', 160),
      path: `/forms/${params.id}`,
      image: ogImageUrl({ kind: 'form', id: params.id, version: form?.updatedAt }),
      imageAlt: title,
      noindex: Boolean(form) && !form?.isPublished,
    })
  },
  component: FormDetailPage,
})

function FormDetailPage() {
  const { form: loaderForm, responses: loaderResponses, offline: loaderOffline } =
    Route.useLoaderData()
  const { id } = Route.useParams()
  const shell = useShellSession()
  const { openShare } = useShareSidebar()
  const signedIn = Boolean(shell.user)
  const router = useRouter()
  const initialDetailEntry = readCacheSync<FormDetail>(`form:${id}`)?.items.find(
    (row) => row.id === id,
  )
  const initialDetail =
    initialDetailEntry ??
    (() => {
      const hit = readCacheSync<Form>('forms')?.items.find((row) => row.id === id)
      return hit ? ({ ...hit, fields: [] }) : null
    })()
  const initialForm = loaderForm ?? initialDetail
  const [form, setForm] = useState<FormDetail | null>(initialForm)
  const [hasDetail, setHasDetail] = useState(Boolean(loaderForm || initialDetailEntry))
  const [responses, setResponses] = useState<FormResponse[]>(
    loaderResponses.length > 0
      ? loaderResponses
      : (readCacheSync<FormResponse>(`form-responses:${id}`)?.items ?? []),
  )
  const [responsesLoading, setResponsesLoading] = useState(
    loaderResponses.length === 0 && Boolean(initialForm?.responseCount),
  )
  const [responsesError, setResponsesError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [offline, setOffline] = useState(loaderOffline)
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [draftFields, setDraftFields] = useState<DraftField[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isPoll, setIsPoll] = useState(false)
  const [pollPublicVotes, setPollPublicVotes] = useState(false)
  const [cachedDetail, setCachedDetail] = useState<FormDetail | null>(initialDetail)
  const [pendingForm, setPendingForm] = useState<LocalForm | null>(null)
  const openChoice = useSidebarChoice()
  const localMode = offline || !signedIn
  const liveForm = useLiveObjectRow<LocalForm & FormDetail>('form', id, `form:${id}`)

  useEffect(() => {
    if (!liveForm) return
    const rawFields = (liveForm as { fields?: unknown }).fields
    const isLocal =
      'detailFields' in liveForm ||
      (Array.isArray(rawFields) && rawFields.some((field) => typeof field === 'string'))
    if (isLocal) {
      const local = liveForm as unknown as LocalForm
      if (localMode) {
        const detailFields =
          local.detailFields && local.detailFields.length > 0
            ? local.detailFields
            : local.fields.map((label) => ({
                id: ulid(),
                label,
                type: 'text',
                required: false,
                options: [],
              }))
        setPendingForm({ ...local, detailFields })
        setCachedDetail({ ...local, fields: detailFields })
        setHasDetail(true)
      } else {
        setPendingForm(local)
      }
      return
    }
    setPendingForm(null)
    if (localMode) {
      setCachedDetail(liveForm)
      setHasDetail(true)
      return
    }
    setForm((previous) => {
      if (!previous) return liveForm
      const liveUpdatedAt = String(liveForm.updatedAt)
      const previousUpdatedAt = String(previous.updatedAt)
      if (liveUpdatedAt < previousUpdatedAt) return previous
      const nextCount = Math.max(previous.responseCount, liveForm.responseCount)
      const liveFields = (liveForm as { fields?: unknown }).fields
      const hasLiveFields = Array.isArray(liveFields) && liveFields.length > 0
      if (
        liveUpdatedAt === previousUpdatedAt &&
        nextCount === previous.responseCount &&
        previous.fields.length > 0 &&
        liveForm.fieldCount === previous.fieldCount
      ) {
        return previous
      }
      if (hasLiveFields) return { ...liveForm, responseCount: nextCount }
      return {
        ...previous,
        responseCount: nextCount,
        updatedAt: liveForm.updatedAt,
        fieldCount: liveForm.fieldCount,
      }
    })
    setHasDetail(true)
  }, [liveForm, localMode])

  useEffect(() => {
    if (!offline && form && hasDetail) void writeCache(`form:${id}`, [form])
  }, [offline, form, hasDetail, id])

  useEffect(() => {
    const state = { cancelled: false }
    void getLocalForm(id).then((row) => {
      if (!state.cancelled) setPendingForm(row)
    })
    return () => {
      state.cancelled = true
    }
  }, [id])

  useEffect(() => {
    if (!localMode) return
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      const detail = await readCacheEntry<FormDetail>(`form:${id}`).catch(() => null)
      if (isCancelled()) return
      const cached = detail?.items.find((row) => row.id === id) ?? null
      if (cached) {
        setCachedDetail(cached)
        setHasDetail(true)
        return
      }
      const list = await readCacheEntry<Form>('forms').catch(() => null)
      if (isCancelled()) return
      const hit = list?.items.find((row) => row.id === id)
      setCachedDetail(hit ? ({ ...hit, fields: [] }) : null)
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
      const [detail, list, responsesEntry] = await Promise.all([
        readCacheEntry<FormDetail>(`form:${id}`).catch(() => null),
        readCacheEntry<Form>('forms').catch(() => null),
        readCacheEntry<FormResponse>(`form-responses:${id}`).catch(() => null),
      ])
      if (isCancelled()) return
      const detailCached = detail?.items.find((row) => row.id === id) ?? null
      const listHit = list?.items.find((row) => row.id === id) ?? null
      const cached = detailCached ?? (listHit ? ({ ...listHit, fields: [] }) : null)
      if (detailCached) {
        setHasDetail(true)
        setForm((previous) => previous ?? detailCached)
      } else if (cached) {
        setForm((previous) => previous ?? cached)
      }
      const cachedResponses = responsesEntry?.items ?? []
      if (cachedResponses.length > 0) {
        setResponses((previous) => (previous.length > 0 ? previous : cachedResponses))
        setResponsesLoading(false)
      } else {
        setResponsesLoading(true)
      }
      setResponsesError(null)
      setDetailError(null)

      const [detailResult, responsesResult] = await Promise.allSettled([
        getFormDetail({ data: { id } }),
        listFormResponses({ data: { formId: id } }),
      ])
      if (isCancelled()) return

      const responseRows =
        responsesResult.status === 'fulfilled' ? responsesResult.value : null
      const responseFloor = responseRows?.length ?? 0

      if (detailResult.status === 'fulfilled') {
        const remote = detailResult.value
        if (remote) {
          const nextRemote =
            responseFloor > remote.responseCount
              ? { ...remote, responseCount: responseFloor }
              : remote
          setForm(nextRemote)
          setHasDetail(true)
          void writeCache(`form:${id}`, [nextRemote]).catch(() => undefined)
          if (list) {
            const rows = list.items
            const nextRows = rows.some((row) => row.id === nextRemote.id)
              ? rows.map((row) => (row.id === nextRemote.id ? nextRemote : row))
              : [nextRemote, ...rows]
            void writeCache('forms', nextRows).catch(() => undefined)
          }
        }
      } else {
        setDetailError(
          detailResult.reason instanceof Error
            ? detailResult.reason.message
            : 'Could not refresh this form',
        )
      }

      if (responsesResult.status === 'fulfilled') {
        const nextResponses = responsesResult.value
        setResponses(nextResponses)
        void writeCache(`form-responses:${id}`, nextResponses).catch(() => undefined)
        setResponsesError(null)
        if (nextResponses.length > 0) {
          setForm((previous) =>
            previous && previous.responseCount < nextResponses.length
              ? { ...previous, responseCount: nextResponses.length }
              : previous,
          )
        }
      } else {
        setResponsesError(
          responsesResult.reason instanceof Error
            ? responsesResult.reason.message
            : 'Could not load form responses',
        )
      }

      if (
        detailResult.status === 'rejected' &&
        responsesResult.status === 'rejected' &&
        typeof navigator !== 'undefined' &&
        navigator.onLine === false
      ) {
        setOffline(true)
      } else if (detailResult.status === 'fulfilled' || responsesResult.status === 'fulfilled') {
        setOffline(false)
      }
      setResponsesLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [signedIn, localMode, id, revalidateTick])

  useEffect(() => {
    const onSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string }>).detail
      if (detail.kind !== 'form' || detail.id !== id) return
      setPendingForm(null)
      setRevalidateTick((tick) => tick + 1)
    }
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string } | null>).detail
      if (!detail || detail.kind !== 'form' || detail.id !== id) return
      setRevalidateTick((tick) => tick + 1)
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => {
      window.removeEventListener('kylrix-local-synced', onSynced)
      window.removeEventListener('kylrix-remote-change', onRemote)
    }
  }, [id, router])

  const current: FormDetail | null = pendingForm
    ? {
        ...pendingForm,
        fields: pendingForm.detailFields ?? [],
        responseCount: Math.max(
          pendingForm.responseCount,
          localMode ? 0 : (form?.responseCount ?? 0),
        ),
      }
    : localMode
      ? cachedDetail
      : form

  const responseCount = current ? Math.max(current.responseCount, responses.length) : 0

  const labelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const field of current?.fields ?? []) map.set(field.id, field.label)
    return map
  }, [current])

  if (!current) {
    if (localMode) {
      return (
        <>
          <PageHeader title="Form" description="Questions and responses." />
          <EmptyState
            icon={<FileSpreadsheet size={22} />}
            title="This form is not available"
            description="Sign in to view this form, or create a new one."
            action={<SignInButton />}
          />
        </>
      )
    }
    return (
      <>
        <PageHeader title="Form not found" description="This form may have been moved to trash." />
        <Link
          to="/forms"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-white hover:underline"
        >
          <ArrowLeft size={14} />
          Back to forms
        </Link>
      </>
    )
  }

  const remove = async () => {
    if (pendingForm?.pendingAction === 'create') {
      await deleteLocalForm(current.id)
      await cancelPending('form', current.id)
    } else {
      const pending = buildPendingFormDelete(current)
      await saveLocalForm(pending)
      await enqueuePending('form', current.id, 'delete')
      nudgeSync()
      setPendingForm(pending)
    }
    await router.navigate({ to: '/forms' })
  }

  const queueShareChange = async (patch: { isPublished?: boolean; isClosed?: boolean }) => {
    const pending = buildPendingFormUpdate(current, patch)
    await saveLocalForm(pending)
    await enqueuePending('form', current.id, 'upsert')
    nudgeSync()
    setPendingForm(pending)
  }

  const shareUrl = `${window.location.origin}/form/${current.id}`

  const setShared = async (next: boolean): Promise<string | null> => {
    await queueShareChange({ isPublished: next })
    return next ? shareUrl : null
  }

  const openSharePanel = () => {
    openShare({
      resourceType: 'form',
      resourceId: current.id,
      title: current.title || 'Untitled',
      isPublic: current.isPublished,
      accentColor: '#6366F1',
      description: 'Publish this form at a public link. Unpublish anytime from this panel.',
      getShareUrl: async () => (current.isPublished ? shareUrl : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
  }

  const toggleClosed = async () => {
    await queueShareChange({ isClosed: !current.isClosed })
  }

  const startEdit = () => {
    const targetPoll = Boolean(current.isPoll)
    setTitle(current.title)
    setDescription(current.description)
    setIsPoll(targetPoll)
    setPollPublicVotes(Boolean(targetPoll && current.pollPublicVotes))
    setDraftFields(
      current.fields.map((field) => ({
        key: field.id || ulid(),
        id: field.id,
        label: field.label,
        type:
          targetPoll && !POLL_FIELD_TYPES.has(field.type)
            ? 'radio'
            : field.type || 'text',
        required: field.required,
        options: [...field.options],
      })),
    )
    setError(null)
    setEditing(true)
  }

  const updateDraft = (index: number, patch: Partial<DraftField>) => {
    setDraftFields((prev) => prev.map((field, i) => (i === index ? { ...field, ...patch } : field)))
  }

  const togglePoll = (next: boolean) => {
    setIsPoll(next)
    if (!next) setPollPublicVotes(false)
    setDraftFields((prev) =>
      next
        ? prev.map((field) =>
            POLL_FIELD_TYPES.has(field.type)
              ? field
              : { ...field, type: 'radio', options: field.options.length > 0 ? field.options : ['', ''] },
          )
        : prev,
    )
  }

  const fieldTypeOptions = isPoll ? POLL_FIELD_TYPE_OPTIONS : FIELD_TYPE_OPTIONS

  const save = async () => {
    const clean = draftFields.filter((field) => field.label.trim())
    if (!title.trim()) {
      setError('Give the form a title')
      return
    }
    if (clean.length === 0) {
      setError('Add at least one question')
      return
    }
    const effectivePoll = isPoll
    const fields = clean.map((field) => {
      const rawType = field.type || 'text'
      const type = effectivePoll && !POLL_FIELD_TYPES.has(rawType) ? 'radio' : rawType
      return {
        id: field.id || undefined,
        label: field.label.trim(),
        type,
        required: field.required,
        options: CHOICE_TYPES.has(type)
          ? Array.from(
              new Set(
                field.options
                  .map((option) => option.trim())
                  .filter(Boolean),
              ),
            ).slice(0, 20)
          : [],
      }
    })
    const badChoice = fields.find(
      (field) => CHOICE_TYPES.has(field.type) && field.options.length < 2,
    )
    if (badChoice) {
      setError(`Add at least two options for "${badChoice.label}"`)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const detailFields: FormField[] = fields.map((field) => ({
        id: field.id ?? '',
        label: field.label,
        type: field.type,
        required: field.required,
        options: field.options,
      }))
      const pending = buildPendingFormUpdate(current, {
        title: title.trim(),
        description,
        detailFields,
        isPoll: effectivePoll,
        pollPublicVotes: effectivePoll && pollPublicVotes,
        pollPublicIdentity: effectivePoll && Boolean(current.pollPublicIdentity),
      })
      await saveLocalForm(pending)
      await enqueuePending('form', current.id, 'upsert')
      nudgeSync()
      setPendingForm(pending)
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const statusLabel = current.isClosed ? 'Closed' : current.isPublished ? 'Live' : 'Draft'
  const statusTone =
    current.isPublished && !current.isClosed ? 'var(--ob-tone-emerald)' : 'var(--ob-tone-amber)'

  if (editing) {
    return (
      <>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-white hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} />
          Cancel editing
        </button>

        <h1 className="text-2xl font-black tracking-tight text-white [font-family:var(--font-display)] sm:text-3xl">
          Edit form
        </h1>

        <div className="mt-5 flex flex-col gap-4">
          <section className="ob-depth-card flex flex-col gap-3 rounded-[26px] border border-white/20 bg-[var(--ob-surface)] p-5">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-white">
              Title
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className={FIELD_CLASS}
                placeholder="Form title"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-white">
              Description
              <MarkdownEditor
                value={description}
                onChange={setDescription}
                minHeight={96}
                className="text-sm text-[var(--ob-text)]"
                placeholder="Optional context for respondents"
              />
            </label>
          </section>

          <section className="ob-depth-card flex flex-col gap-3 rounded-[26px] border border-white/20 bg-[var(--ob-surface)] p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Poll mode</p>
                <p className="mt-0.5 text-xs leading-5 text-white">
                  Ask single-choice questions and gather votes.
                </p>
              </div>
              <SettingsSwitch checked={isPoll} onChange={togglePoll} label="Poll mode" />
            </div>
            {isPoll && (
              <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">Make poll votes public</p>
                  <p className="mt-0.5 text-xs leading-5 text-white">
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
          </section>

          <section className="ob-depth-card rounded-[26px] border border-white/20 bg-[var(--ob-surface)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-white">Questions</h2>
              <button
                type="button"
                onClick={() =>
                  setDraftFields((prev) => [
                    ...prev,
                    {
                      key: ulid(),
                      id: '',
                      label: '',
                      type: isPoll ? 'radio' : 'text',
                      required: false,
                      options: isPoll ? ['', ''] : [],
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:border-white/40"
              >
                <Plus size={13} />
                Add question
              </button>
            </div>

            {draftFields.length === 0 ? (
              <p className="mt-3 text-sm text-white">No questions yet.</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-3">
                {draftFields.map((field, index) => (
                  <li
                    key={field.key}
                    className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-[var(--ob-canvas)] p-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#6366F1]/35 bg-[#6366F1]/15 font-mono text-[10px] font-bold text-white">
                        {index + 1}
                      </span>
                      <input
                        value={field.label}
                        onChange={(event) => updateDraft(index, { label: event.target.value })}
                        className={`${FIELD_CLASS_NESTED} min-w-0 flex-1`}
                        placeholder="Question"
                      />
                      <button
                        type="button"
                        aria-label="Remove question"
                        onClick={() =>
                          setDraftFields((prev) => prev.filter((_, i) => i !== index))
                        }
                        className="rounded-lg border border-transparent p-1.5 text-white transition-colors hover:border-white/30"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pl-8">
                      <SidebarChoiceButton
                        value={fieldTypeLabel(field.type)}
                        ariaLabel={`Question ${index + 1} type`}
                        surface="canvas"
                        onClick={() =>
                          openChoice({
                            title: `Question ${index + 1} type`,
                            subtitle: 'Choose how people answer this question',
                            options: fieldTypeOptions,
                            value: field.type,
                            accent: '#6366F1',
                            onSelect: (type) => {
                              const nextType = normalizeFieldType(type, isPoll)
                              updateDraft(index, {
                                type: nextType,
                                options:
                                  CHOICE_TYPES.has(nextType) && field.options.length === 0
                                    ? ['', '']
                                    : field.options,
                              })
                            },
                          })
                        }
                        className="w-full sm:w-auto sm:min-w-[170px]"
                      />
                      <div className="flex shrink-0 items-center gap-2 text-xs text-white">
                        <span>Required</span>
                        <SettingsSwitch
                          checked={field.required}
                          onChange={(next) => updateDraft(index, { required: next })}
                          label="Required question"
                        />
                      </div>
                    </div>
                    {CHOICE_TYPES.has(field.type) && (
                      <FormOptionEditor
                        value={field.options}
                        onChange={(options) => updateDraft(index, { options })}
                        className="pl-0 sm:pl-8"
                      />
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {error && <p className="text-sm text-white">{error}</p>}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] shadow-[0_4px_12px_rgba(99,102,241,0.25)] transition-all hover:bg-[#5254E8] disabled:opacity-50"
            >
              <Check size={14} />
              {saving ? 'Saving…' : 'Save form'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditing(false)}
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:border-white/40 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <Link
        to="/forms"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-white hover:text-[var(--ob-text)]"
      >
        <ArrowLeft size={13} />
        All forms
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-black tracking-tight text-white [font-family:var(--font-display)] sm:text-3xl">
            {current.title || 'Untitled form'}
          </h1>
          {current.description && (
            <MarkdownContent
              content={current.description}
              className="mt-2 max-w-2xl text-sm leading-relaxed text-white"
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ObjectFlowMenu kind="form" id={id} workspaceId={current.workspaceId} />
          <button
            type="button"
            onClick={startEdit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-white/40"
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            type="button"
            onClick={openSharePanel}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              current.isPublished
                ? 'border-[#6366F1] bg-[#6366F1] text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] hover:bg-[#5254E8]'
                : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[#6366F1]'
            }`}
          >
            {current.isPublished ? <GlobeLock size={13} /> : <Globe size={13} />}
            {current.isPublished ? 'Manage sharing' : 'Share'}
          </button>
          <button
            type="button"
            onClick={() => void toggleClosed()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-white/40"
          >
            {current.isClosed ? <Unlock size={13} /> : <Lock size={13} />}
            {current.isClosed ? 'Reopen' : 'Close'}
          </button>
          <ObjectOverflowButton
            kind="form"
            id={current.id}
            title={title || current.title || 'Untitled'}
            workspaceId={current.workspaceId ?? null}
            row={current}
            onDelete={remove}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-white/40"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span
          className="ob-depth-chip inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-white"
          style={{
            backgroundColor: `color-mix(in srgb, ${statusTone} 14.5%, transparent)`,
            borderColor: `color-mix(in srgb, ${statusTone} 53.3%, transparent)`,
          }}
        >
          {statusLabel}
        </span>
        {current.isPoll && (
          <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/15 px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-white">
            Poll{current.pollPublicVotes ? ' · Public votes' : ''}
          </span>
        )}
        <span className="ob-depth-chip inline-flex items-center rounded-lg border border-white/15 bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
          {current.fieldCount} {current.fieldCount === 1 ? 'field' : 'fields'}
        </span>
        <span className="ob-depth-chip inline-flex items-center rounded-lg border border-white/15 bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
          {responseCount} {responseCount === 1 ? 'response' : 'responses'}
        </span>
        <span className="text-[11px] font-semibold text-white">
          Updated {formatRelativeTime(current.updatedAt)}
        </span>
      </div>

      {current.isPublished && (
        <div className="ob-depth-card mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-white/15 bg-[var(--ob-surface)] px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs text-white">
            <Globe size={13} className="text-white" />
            {current.isPoll
              ? 'Anyone with this link can vote in this poll.'
              : 'Anyone with this link can fill out this form.'}
          </p>
          <Link
            to="/form/$id"
            params={{ id: current.id }}
            target="_blank"
            className="text-xs font-semibold text-white hover:underline"
          >
            Open public form
          </Link>
        </div>
      )}

      {current.fields.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
            Questions
          </h2>
          <ol className="flex flex-col gap-2.5">
            {current.fields.map((field, index) => (
              <li
                key={field.id || index}
                className="flex items-center gap-3 rounded-[22px] border border-white/15 bg-[var(--ob-surface)] px-4 py-3.5"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#6366F1]/35 bg-[#6366F1]/15 font-mono text-[10px] font-bold text-white">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">
                    {field.label}
                    {field.required && <span className="ml-1 text-white">*</span>}
                  </p>
                  {field.options.length > 0 && (
                    <p className="mt-0.5 truncate text-xs text-white">
                      {field.options.join(' · ')}
                    </p>
                  )}
                </div>
                <span className="ob-depth-chip shrink-0 rounded-lg border border-white/15 bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                  {field.type}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
            Responses
          </h2>
          {(responsesError || detailError) && (
            <button
              type="button"
              onClick={() => setRevalidateTick((tick) => tick + 1)}
              className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              Retry
            </button>
          )}
        </div>
        {responsesError && (
          <p className="mb-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-white">
            Could not load responses: {responsesError}
          </p>
        )}
        {detailError && !responsesError && (
          <p className="mb-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-white">
            Could not refresh form details: {detailError}
          </p>
        )}
        {responses.length === 0 ? (
          responsesLoading ? (
            <div className="rounded-[26px] border border-white/15 bg-[var(--ob-surface)] px-5 py-10 text-center text-sm text-white">
              Loading responses…
            </div>
          ) : responsesError ? null : (
            <EmptyState
              icon={<FileSpreadsheet size={22} />}
              title="No responses yet"
              description="Responses will appear here as people fill out the form."
            />
          )
        ) : (
          <ul className="flex flex-col gap-3">
            {responses.map((response, index) => (
              <li
                key={response.id}
                className="ob-depth-card rounded-[26px] border border-white/20 bg-[var(--ob-surface)] p-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-white">
                    Response {responses.length - index}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    {formatDateLabel(response.createdAt)}
                  </span>
                </div>
                <dl className="flex flex-col gap-2.5">
                  {Object.entries(response.answers).map(([key, value]) => (
                    <div key={key} className="flex flex-col gap-0.5">
                      <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                        {labelById.get(key) ?? key}
                      </dt>
                      <dd className="break-words text-sm leading-relaxed text-white">
                        {value ? (
                          <MarkdownContent content={value} className="text-sm" />
                        ) : (
                          '—'
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
