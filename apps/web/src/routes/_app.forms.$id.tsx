import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  Check,
  CloudOff,
  FileSpreadsheet,
  Globe,
  GlobeLock,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { LOCAL_FIRST_TTL_MS } from '../lib/local-first/freshness'
import { SignInButton } from '../components/auth/SignInButton'
import { CopyPublicLinkButton } from '../components/share/CopyPublicLinkButton'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import type { Form, FormDetail, FormResponse } from '../server/forms'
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
import type { LocalForm } from '../lib/offline/form-store'
import { getFormDetail, listFormResponses } from '../server/forms'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'

const CHOICE_TYPES = new Set(['select', 'radio', 'checkbox'])
const FIELD_TYPE_OPTIONS = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'email', label: 'Email' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Dropdown' },
  { value: 'radio', label: 'Single choice' },
  { value: 'checkbox', label: 'Checkboxes' },
]
const FIELD_CLASS =
  'rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-sm text-[var(--ob-text)] outline-none transition-colors focus:border-[var(--ob-primary)]'

type DraftField = {
  key: string
  id: string
  label: string
  type: string
  required: boolean
  options: string
}

export const Route = createFileRoute('/_app/forms/$id')({
  head: () => ({ meta: [{ title: 'Form · Kylrix' }] }),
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
  component: FormDetailPage,
})

function FormDetailPage() {
  const { form: loaderForm, responses: loaderResponses, offline: loaderOffline } =
    Route.useLoaderData()
  const { id } = Route.useParams()
  const shell = useShellSession()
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
  const [offline, setOffline] = useState(loaderOffline)
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [draftFields, setDraftFields] = useState<DraftField[]>([])
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [cachedDetail, setCachedDetail] = useState<FormDetail | null>(initialDetail)
  const [pendingForm, setPendingForm] = useState<LocalForm | null>(null)
  const localMode = offline || !signedIn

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
      const detail = await readCacheEntry<FormDetail>(`form:${id}`).catch(() => null)
      const list = await readCacheEntry<Form>('forms').catch(() => null)
      if (isCancelled()) return
      const detailCached = detail?.items.find((row) => row.id === id) ?? null
      const listHit = list?.items.find((row) => row.id === id) ?? null
      const cached = detailCached ?? (listHit ? ({ ...listHit, fields: [] }) : null)
      if (detailCached) {
        setHasDetail(true)
        if (!hasDetail) setForm(detailCached)
      } else if (cached && !form) {
        setForm(cached)
      }
      const savedAt = detail?.savedAt ? Date.parse(detail.savedAt) : 0
      const fresh =
        revalidateTick === 0 &&
        Boolean(detail?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && detailCached) {
        setOffline(false)
        return
      }
      try {
        const remote = await getFormDetail({ data: { id } }).catch(() => null)
        if (isCancelled()) return
        if (remote) {
          const nextResponses = await listFormResponses({ data: { formId: id } }).catch(() => [])
          if (isCancelled()) return
          setForm(remote)
          setResponses(nextResponses)
          setHasDetail(true)
          void writeCache(`form:${id}`, [remote]).catch(() => undefined)
          const rows = list?.items ?? []
          const nextRows = rows.some((row) => row.id === remote.id)
            ? rows.map((row) => (row.id === remote.id ? remote : row))
            : [remote, ...rows]
          void writeCache('forms', nextRows).catch(() => undefined)
        }
        setOffline(false)
      } catch {
        if (!isCancelled() && typeof navigator !== 'undefined' && navigator.onLine === false) {
          setOffline(true)
        }
      }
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
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [id, router])

  const current: FormDetail | null = pendingForm
    ? { ...pendingForm, fields: pendingForm.detailFields ?? [] }
    : localMode
      ? cachedDetail
      : form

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
            title={offline ? 'You are offline' : 'Not saved on this device'}
            description={
              offline
                ? 'This form is not saved on this device. Open it again when you reconnect.'
                : 'Sign in to view this form, or create it again and it will save here first.'
            }
            action={offline ? undefined : <SignInButton />}
          />
        </>
      )
    }
    return (
      <>
        <PageHeader title="Form not found" description="This form may have been moved to trash." />
        <Link
          to="/forms"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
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

  const togglePublished = async () => {
    await queueShareChange({ isPublished: !current.isPublished })
  }

  const toggleClosed = async () => {
    await queueShareChange({ isClosed: !current.isClosed })
  }

  const startEdit = () => {
    setTitle(current.title)
    setDescription(current.description)
    setDraftFields(
      current.fields.map((field) => ({
        key: field.id || crypto.randomUUID(),
        id: field.id,
        label: field.label,
        type: field.type,
        required: field.required,
        options: field.options.join('\n'),
      })),
    )
    setError(null)
    setEditing(true)
  }

  const updateDraft = (index: number, patch: Partial<DraftField>) => {
    setDraftFields((prev) => prev.map((field, i) => (i === index ? { ...field, ...patch } : field)))
  }

  const splitOptions = (raw: string) =>
    raw
      .split(/[\n,]/)
      .map((option) => option.trim())
      .filter(Boolean)

  const save = async () => {
    if (saving) return
    const clean = draftFields.filter((field) => field.label.trim())
    if (!title.trim()) {
      setError('Give the form a title')
      return
    }
    if (clean.length === 0) {
      setError('Add at least one question')
      return
    }
    const badChoice = clean.find(
      (field) => CHOICE_TYPES.has(field.type) && splitOptions(field.options).length < 2,
    )
    if (badChoice) {
      setError(`Add at least two options for "${badChoice.label.trim() || 'a choice question'}"`)
      return
    }
    const fields = clean.map((field) => ({
      id: field.id || undefined,
      label: field.label.trim(),
      type: field.type,
      required: field.required,
      options: CHOICE_TYPES.has(field.type) ? splitOptions(field.options) : [],
    }))
    setSaving(true)
    setError(null)
    try {
      const pending = buildPendingFormUpdate(current, {
        title: title.trim(),
        description,
        detailFields: fields.map((field) => ({
          id: field.id ?? '',
          label: field.label,
          type: field.type,
          required: field.required,
          options: field.options,
        })),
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

  if (editing) {
    return (
      <>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} />
          Cancel editing
        </button>

        <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
          Edit form
        </h1>

        <div className="mt-5 flex flex-col gap-4">
          <section className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ob-text-muted)]">
              Title
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className={FIELD_CLASS}
                placeholder="Form title"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ob-text-muted)]">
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

          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Questions</h2>
              <button
                type="button"
                onClick={() =>
                  setDraftFields((prev) => [
                    ...prev,
                    {
                      key: crypto.randomUUID(),
                      id: '',
                      label: '',
                      type: 'text',
                      required: false,
                      options: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                <Plus size={13} />
                Add question
              </button>
            </div>

            {draftFields.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--ob-text-muted)]">No questions yet.</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-3">
                {draftFields.map((field, index) => (
                  <li
                    key={field.key}
                    className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-subtle)]">
                        {index + 1}
                      </span>
                      <input
                        value={field.label}
                        onChange={(event) => updateDraft(index, { label: event.target.value })}
                        className={`${FIELD_CLASS} min-w-0 flex-1`}
                        placeholder="Question"
                      />
                      <button
                        type="button"
                        aria-label="Remove question"
                        onClick={() =>
                          setDraftFields((prev) => prev.filter((_, i) => i !== index))
                        }
                        className="rounded-lg p-1.5 text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)]"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pl-8">
                      <select
                        value={field.type}
                        onChange={(event) => updateDraft(index, { type: event.target.value })}
                        className={FIELD_CLASS}
                      >
                        {FIELD_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(event) =>
                            updateDraft(index, { required: event.target.checked })
                          }
                        />
                        Required
                      </label>
                    </div>
                    {CHOICE_TYPES.has(field.type) && (
                      <label className="flex flex-col gap-1 pl-8 text-xs font-medium text-[var(--ob-text-muted)]">
                        Options (one per line)
                        <textarea
                          value={field.options}
                          onChange={(event) => updateDraft(index, { options: event.target.value })}
                          rows={3}
                          className={`${FIELD_CLASS} resize-y leading-6`}
                          placeholder={'First option\nSecond option'}
                        />
                      </label>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {error && <p className="text-sm text-[var(--ob-danger)]">{error}</p>}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
            >
              <Check size={14} />
              {saving ? 'Saving…' : 'Save form'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditing(false)}
              className="rounded-xl border border-[var(--ob-border)] px-4 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] disabled:opacity-50"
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
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
      >
        <ArrowLeft size={13} />
        All forms
      </Link>

      {offline && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Changes are saved on this device and sync when you reconnect.</span>
        </div>
      )}

      {pendingForm && !offline && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>
            {pendingForm.pendingDelete
              ? signedIn
                ? 'This form will be moved to trash when you reconnect.'
                : 'This form will be moved to trash once you sign in.'
              : signedIn
                ? 'Saved on this device. It syncs when you reconnect.'
                : 'Saved on this device. Sign in to sync it.'}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            {current.title || 'Untitled form'}
          </h1>
          {current.description && (
            <MarkdownContent
              content={current.description}
              className="mt-1 max-w-2xl text-sm text-[var(--ob-text-muted)]"
            />
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <ObjectFlowMenu kind="form" id={id} workspaceId={current.workspaceId} />
          <button
            type="button"
            onClick={startEdit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            type="button"
            onClick={() => void togglePublished()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              current.isPublished
                ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-primary)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:border-[var(--ob-primary)] hover:text-[var(--ob-text-strong)]'
            }`}
          >
            {current.isPublished ? <GlobeLock size={13} /> : <Globe size={13} />}
            {current.isPublished ? 'Unpublish' : 'Publish'}
          </button>
          {current.isPublished && (
            <Link
              to="/form/$id"
              params={{ id }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              <Globe size={13} />
              Public page
            </Link>
          )}
          {current.isPublished && (
            <CopyPublicLinkButton
              path={`/form/${id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            />
          )}
          <button
            type="button"
            onClick={() => void toggleClosed()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
          >
            {current.isClosed ? <Unlock size={13} /> : <Lock size={13} />}
            {current.isClosed ? 'Reopen' : 'Close'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true)
                return
              }
              setConfirmDelete(false)
              void remove()
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              confirmDelete
                ? 'border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft)] text-[var(--ob-danger)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:border-[var(--ob-danger)]/40 hover:text-[var(--ob-danger)]'
            }`}
          >
            <Trash2 size={13} />
            {confirmDelete ? 'Confirm trash' : 'Move to trash'}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase ${
            current.isClosed
              ? 'border-[var(--ob-border)] text-[var(--ob-text-subtle)]'
              : current.isPublished
                ? 'border-[var(--ob-success)] text-[var(--ob-success)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
          }`}
        >
          {current.isClosed ? 'Closed' : current.isPublished ? 'Live' : 'Draft'}
        </span>
        <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
          {current.fieldCount} {current.fieldCount === 1 ? 'field' : 'fields'}
        </span>
        <span className="rounded-full border border-[var(--ob-border)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
          {current.responseCount} {current.responseCount === 1 ? 'response' : 'responses'}
        </span>
        <span className="text-[11px] text-[var(--ob-text-subtle)]">
          Updated {formatRelativeTime(current.updatedAt)}
        </span>
      </div>

      {current.isPublished && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--ob-primary)]/30 bg-[var(--ob-chip)] px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs text-[var(--ob-text-muted)]">
            <Globe size={13} className="text-[var(--ob-primary)]" />
            Anyone with this link can fill out the current.
          </p>
          <Link
            to="/form/$id"
            params={{ id: current.id }}
            target="_blank"
            className="text-xs font-semibold text-[var(--ob-primary)] hover:underline"
          >
            Open public form
          </Link>
        </div>
      )}

      {current.fields.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
            Questions
          </h2>
          <ol className="flex flex-col gap-2">
            {current.fields.map((field, index) => (
              <li
                key={field.id || index}
                className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-subtle)]">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--ob-text-strong)]">
                    {field.label}
                    {field.required && <span className="ml-1 text-[var(--ob-danger)]">*</span>}
                  </p>
                  {field.options.length > 0 && (
                    <p className="truncate text-xs text-[var(--ob-text-muted)]">
                      {field.options.join(' · ')}
                    </p>
                  )}
                </div>
                <span className="shrink-0 rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ob-text-subtle)]">
                  {field.type}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-xs font-semibold tracking-wider uppercase text-[var(--ob-text-subtle)]">
          Responses
        </h2>
        {responses.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet size={22} />}
            title="No responses yet"
            description="Responses will appear here as people fill out the form."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {responses.map((response, index) => (
              <li
                key={response.id}
                className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ob-text-strong)]">
                    Response {responses.length - index}
                  </span>
                  <span className="text-[11px] text-[var(--ob-text-subtle)]">
                    {formatDateLabel(response.createdAt)}
                  </span>
                </div>
                <dl className="flex flex-col gap-1.5">
                  {Object.entries(response.answers).map(([key, value]) => (
                    <div key={key} className="flex flex-col gap-0.5">
                      <dt className="text-[11px] text-[var(--ob-text-subtle)]">
                        {labelById.get(key) ?? key}
                      </dt>
                      <dd className="break-words text-sm text-[var(--ob-text)]">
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
