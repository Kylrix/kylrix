import { ulid } from '@kylrix/protocol'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { useEffect, useState } from 'react'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  FileSpreadsheet,
  Globe,
  GlobeLock,
  Lock,
  Pencil,
  Unlock,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { SignInButton } from '../components/auth/SignInButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { ObjectFlowMenu } from '../components/flows/ObjectFlowMenu'
import { formatRelativeTime } from '../lib/format'
import { isFormClosureDue, isFormEffectivelyClosed } from '../lib/form-closure'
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
import { flushImmediately, nudgeSync } from '../lib/local-first/sync'
import { useLiveObjectRow } from '../lib/local-first/hooks'
import type { LocalForm } from '../lib/offline/form-store'
import { getFormDetail, listFormResponses } from '../server/forms'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { FormResponseCard } from '../components/forms/FormResponseCard'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'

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
      noindex: Boolean(form) && !form?.isPublic,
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
  const { openFormResponse } = useObjectSidebar()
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
  const [cachedDetail, setCachedDetail] = useState<FormDetail | null>(initialDetail)
  const [pendingForm, setPendingForm] = useState<LocalForm | null>(null)
  const [composerOpen, setComposerOpen] = useState(false)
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
        const remoteResponseCount =
          detailResult.status === 'fulfilled' && detailResult.value
            ? detailResult.value.responseCount
            : null
        const keepCached =
          nextResponses.length === 0 &&
          cachedResponses.length > 0 &&
          (remoteResponseCount === null || remoteResponseCount > 0)
        if (!keepCached) {
          setResponses(nextResponses)
          void writeCache(`form-responses:${id}`, nextResponses).catch(() => undefined)
        } else {
          setResponses((previous) => (previous.length > 0 ? previous : cachedResponses))
        }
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

  const queueShareChange = async (patch: {
    isPublic?: boolean
    isClosed?: boolean
    allowResponseEdit?: boolean
    allowMultipleSubmissions?: boolean
    closesAt?: string | null
  }) => {
    const pending = buildPendingFormUpdate(current, patch)
    await saveLocalForm(pending)
    await enqueuePending('form', current.id, 'upsert')
    flushImmediately()
    setPendingForm(pending)
  }

  const shareUrl = `${window.location.origin}/form/${current.id}`

  const setShared = async (next: boolean): Promise<string | null> => {
    await queueShareChange({ isPublic: next })
    return next ? shareUrl : null
  }

  const openSharePanel = () => {
    openShare({
      resourceType: 'form',
      resourceId: current.id,
      title: current.title || 'Untitled',
      isPublic: current.isPublic,
      accentColor: '#6366F1',
      description: 'Publish this form at a public link. Unpublish anytime from this panel.',
      getShareUrl: async () => (current.isPublic ? shareUrl : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
  }

  const toggleClosed = async () => {
    if (isFormEffectivelyClosed(current.isClosed, current.closesAt)) {
      await queueShareChange({
        isClosed: false,
        ...(isFormClosureDue(current.closesAt) ? { closesAt: null } : {}),
      })
    } else {
      await queueShareChange({ isClosed: true })
    }
  }

  const effectivelyClosed = isFormEffectivelyClosed(current.isClosed, current.closesAt)
  const statusLabel = effectivelyClosed ? 'Closed' : current.isPublic ? 'Live' : 'Draft'
  const statusTone =
    current.isPublic && !effectivelyClosed ? 'var(--ob-tone-emerald)' : 'var(--ob-tone-amber)'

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
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            type="button"
            onClick={openSharePanel}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              current.isPublic
                ? 'border-[#6366F1] bg-[#6366F1] text-white shadow-[0_4px_12px_rgba(99,102,241,0.25)] hover:bg-[#5254E8]'
                : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[#6366F1]'
            }`}
          >
            {current.isPublic ? <GlobeLock size={13} /> : <Globe size={13} />}
            {current.isPublic ? 'Manage sharing' : 'Share'}
          </button>
          <button
            type="button"
            onClick={() => void toggleClosed()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[var(--ob-border-strong)]"
          >
            {effectivelyClosed ? <Unlock size={13} /> : <Lock size={13} />}
            {effectivelyClosed ? 'Reopen' : 'Close'}
          </button>
          <ObjectOverflowButton
            kind="form"
            id={current.id}
            title={current.title || 'Untitled'}
            workspaceId={current.workspaceId ?? null}
            row={current}
            onDelete={remove}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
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
        <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
          {current.fieldCount} {current.fieldCount === 1 ? 'field' : 'fields'}
        </span>
        <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
          {responseCount} {responseCount === 1 ? 'response' : 'responses'}
        </span>
        <span className="text-[11px] font-semibold text-white">
          Updated {formatRelativeTime(current.updatedAt)}
        </span>
      </div>

      {current.isPublic && (
        <div className="ob-depth-card mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3">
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
                className="flex items-center gap-3 rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3.5"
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
                <span className="ob-depth-chip shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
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
            <div className="rounded-[26px] border border-[var(--ob-border)] bg-[var(--ob-surface)] px-5 py-10 text-center text-sm text-white">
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
              <li key={response.id}>
                <FormResponseCard
                  variant="page"
                  response={response}
                  index={index}
                  total={responses.length}
                  fieldCount={current.fieldCount}
                  onOpen={() => openFormResponse(current.id, response.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <ObjectCrudSidebar
        mode="update"
        kind="form"
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        workspaceId={current.workspaceId}
        editForm={current}
      />
    </>
  )
}
