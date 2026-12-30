import { ulid } from '@kylrix/protocol'
import { useEffect, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { ObjectHistoryControls } from '../sidebar/ObjectHistoryControls'
import { ObjectSessionActions } from '../sidebar/ObjectSessionActions'
import {
  Check,
  Eye,
  FileSpreadsheet,
  Globe,
  GlobeLock,
  ListChecks,
  Lock,
  Pencil,
  Send,
  Settings2,
  Unlock,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { SidebarCard, SidebarFrame } from '../sidebar/SidebarChrome'
import { formatRelativeTime } from '../../lib/format'
import { isFormClosureDue, isFormEffectivelyClosed } from '../../lib/form-closure'
import type { Form, FormDetail, FormField, FormResponse } from '../../server/forms'
import { getFormDetail, listFormResponses } from '../../server/forms'
import { readCacheEntry, readCacheSync, writeCache } from '../../lib/offline/store'
import {
  buildPendingFormDelete,
  buildPendingFormUpdate,
  deleteLocalForm,
  getLocalForm,
  saveLocalForm,
} from '../../lib/offline/form-store'
import type { LocalForm } from '../../lib/offline/form-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { flushImmediately, nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { useShareSidebar } from '../share/ShareSidebarProvider'
import { useObjectSidebar } from '../sidebar/object-sidebar-context'
import { discardObjectAgentSessions } from '../../server/object-agent-sessions'
import { FormAnswerControl } from './FormAnswerControl'
import { FormComposer } from './FormComposer'
import { FormResponseCard } from './FormResponseCard'
import { FormQuickInsights } from './FormInsights'

type Tab = 'responses' | 'overview' | 'fields' | 'preview'

type FormView = FormDetail & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

function fieldsFromLocal(form: LocalForm): FormField[] {
  if (form.detailFields?.length) return form.detailFields
  return form.fields.map((label) => ({
    id: ulid(),
    label,
    type: 'text',
    required: false,
    options: [],
  }))
}

function formViewFromLocal(local: LocalForm, responseCount = 0): FormView {
  return {
    id: local.id,
    title: local.title,
    description: local.description,
    isPublic: local.isPublic,
    isGuest: Boolean(local.isGuest),
    isPublished: local.isPublished,
    isClosed: local.isClosed,
    isPoll: Boolean(local.isPoll),
    pollPublicVotes: Boolean(local.pollPublicVotes),
    pollPublicIdentity: Boolean(local.pollPublicIdentity),
    allowResponseEdit: local.allowResponseEdit !== false,
    allowMultipleSubmissions: Boolean(local.allowMultipleSubmissions),
    closesAt: local.closesAt ?? null,
    status: local.status,
    workspaceId: local.workspaceId,
    fieldCount: local.fieldCount,
    responseCount: Math.max(local.responseCount, responseCount),
    createdAt: local.createdAt,
    updatedAt: local.updatedAt,
    fields: fieldsFromLocal(local),
    localOnly: true,
    pendingAction: local.pendingAction,
  }
}

export function FormDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { openShare } = useShareSidebar()
  const { openFormResponse } = useObjectSidebar()
  const initialDetail =
    readCacheSync<FormDetail>(`form:${id}`)?.items.find((row) => row.id === id) ?? null
  const initialListHit = readCacheSync<Form>('forms')?.items.find((row) => row.id === id) ?? null
  const initialCached =
    initialDetail ?? (initialListHit ? ({ ...initialListHit, fields: [] }) : null)
  const initialResponses = readCacheSync<FormResponse>(`form-responses:${id}`)?.items ?? []
  const [form, setForm] = useState<FormView | null>(initialCached)
  const [responses, setResponses] = useState<FormResponse[]>(initialResponses)
  const [loading, setLoading] = useState(!initialCached)
  const [responsesLoading, setResponsesLoading] = useState(
    initialResponses.length === 0 && Boolean(initialCached?.responseCount),
  )
  const [responsesError, setResponsesError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('responses')
  const [refreshTick, setRefreshTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [editOpen, setEditOpen] = useState(false)

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: LocalForm | null = null
      try {
        local = await getLocalForm(id)
      } catch {
        local = null
      }
      if (isCancelled()) return
      if (local?.pendingDelete) {
        setForm(null)
        setLoading(false)
        return
      }
      let localActive: LocalForm | null = null
      if (local) {
        localActive = local
        setForm({
          id: local.id,
          title: local.title,
          description: local.description,
          isPublic: local.isPublic,
          isGuest: Boolean(local.isGuest),
          isPublished: local.isPublished,
          isClosed: local.isClosed,
          isPoll: Boolean(local.isPoll),
          pollPublicVotes: Boolean(local.pollPublicVotes),
          pollPublicIdentity: Boolean(local.pollPublicIdentity),
          allowResponseEdit: local.allowResponseEdit !== false,
          allowMultipleSubmissions: Boolean(local.allowMultipleSubmissions),
          closesAt: local.closesAt ?? null,
          status: local.status,
          workspaceId: local.workspaceId,
          fieldCount: local.fieldCount,
          responseCount: local.responseCount,
          createdAt: local.createdAt,
          updatedAt: local.updatedAt,
          fields: fieldsFromLocal(local),
          localOnly: true,
          pendingAction: local.pendingAction,
        })
        setLoading(false)
        if (local.pendingAction === 'create') return
      }
      const [detailEntry, listEntry, responsesEntry] = await Promise.all([
        readCacheEntry<FormDetail>(`form:${id}`).catch(() => null),
        readCacheEntry<Form>('forms').catch(() => null),
        readCacheEntry<FormResponse>(`form-responses:${id}`).catch(() => null),
      ])
      if (isCancelled()) return
      const detailCached = detailEntry?.items.find((row) => row.id === id) ?? null
      const listHit = listEntry?.items.find((row) => row.id === id) ?? null
      const cached = detailCached ?? (listHit ? ({ ...listHit, fields: [] }) : null)
      if (!localActive && cached) {
        setForm(cached)
        setLoading(false)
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
      const remote =
        detailResult.status === 'fulfilled'
          ? detailResult.value
            ? responseFloor > detailResult.value.responseCount
              ? { ...detailResult.value, responseCount: responseFloor }
              : detailResult.value
            : null
          : null

      if (detailResult.status === 'rejected') {
        setDetailError(
          detailResult.reason instanceof Error
            ? detailResult.reason.message
            : 'Could not refresh this form',
        )
      }

      if (remote) {
        if (localActive) {
          setForm((previous) => {
            if (!previous) return remote
            return {
              ...previous,
              responseCount: Math.max(previous.responseCount, remote.responseCount),
              fieldCount: previous.fields.length > 0 ? previous.fieldCount : remote.fieldCount,
              fields: previous.fields.length > 0 ? previous.fields : remote.fields,
            }
          })
        } else {
          setForm(remote)
        }
        void writeCache(`form:${id}`, [remote]).catch(() => undefined)
        if (listEntry) {
          const rows = listEntry.items
          const nextRows = rows.some((row) => row.id === remote.id)
            ? rows.map((row) => (row.id === remote.id ? remote : row))
            : [remote, ...rows]
          void writeCache('forms', nextRows).catch(() => undefined)
        }
      } else if (!cached && !localActive && detailResult.status === 'fulfilled') {
        setForm(null)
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
      setLoading(false)
      setResponsesLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id, refreshTick])

  useEffect(() => {
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: string; id?: string } | null>).detail
      if (!detail || detail.kind !== 'form' || detail.id !== id) return
      setRefreshTick((tick) => tick + 1)
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => window.removeEventListener('kylrix-remote-change', onRemote)
  }, [id])

  const liveForm = useLiveObjectRow<FormDetail & LocalForm>('form', id, `form:${id}`)
  useEffect(() => {
    if (!liveForm) return
    const liveUpdatedAt = String(liveForm.updatedAt)
    const formUpdatedAt = String(form?.updatedAt ?? '')
    if (form && liveUpdatedAt < formUpdatedAt) return
    const rawFields = (liveForm as { fields?: unknown }).fields
    const isLocal =
      'detailFields' in liveForm ||
      (Array.isArray(rawFields) && rawFields.some((field) => typeof field === 'string'))
    if (isLocal) {
      const local = liveForm as unknown as LocalForm
      setForm((previous) => {
        const next: FormView = {
          id: local.id,
          title: local.title,
          description: local.description,
          isPublic: local.isPublic,
          isGuest: Boolean(local.isGuest),
          isPublished: local.isPublished,
          isClosed: local.isClosed,
          isPoll: Boolean(local.isPoll),
          pollPublicVotes: Boolean(local.pollPublicVotes),
          pollPublicIdentity: Boolean(local.pollPublicIdentity),
          allowResponseEdit: local.allowResponseEdit !== false,
          allowMultipleSubmissions: Boolean(local.allowMultipleSubmissions),
          closesAt: local.closesAt ?? null,
          status: local.status,
          workspaceId: local.workspaceId,
          fieldCount: local.fieldCount,
          responseCount: Math.max(local.responseCount, previous?.responseCount ?? 0),
          createdAt: local.createdAt,
          updatedAt: local.updatedAt,
          fields: fieldsFromLocal(local),
          localOnly: true,
          pendingAction: local.pendingAction,
        }
        if (
          previous &&
          String(previous.updatedAt) === String(next.updatedAt) &&
          previous.responseCount === next.responseCount &&
          previous.title === next.title &&
          previous.description === next.description &&
          previous.isPublic === next.isPublic &&
          previous.isGuest === next.isGuest &&
          previous.isClosed === next.isClosed &&
          previous.isPoll === next.isPoll &&
          previous.pollPublicVotes === next.pollPublicVotes &&
          previous.allowResponseEdit === next.allowResponseEdit &&
          previous.allowMultipleSubmissions === next.allowMultipleSubmissions &&
          (previous.closesAt ?? null) === (next.closesAt ?? null) &&
          previous.fieldCount === next.fieldCount &&
          previous.fields.length === next.fields.length &&
          previous.fields.every(
            (field, index) =>
              field.id === next.fields[index]?.id &&
              field.label === next.fields[index]?.label &&
              field.type === next.fields[index]?.type &&
              field.required === next.fields[index]?.required &&
              field.options.join('\u0000') === next.fields[index]?.options.join('\u0000'),
          )
        ) {
          return previous
        }
        return next
      })
      setLoading(false)
    } else if (Array.isArray(rawFields) && rawFields.length > 0) {
      const nextCount = Math.max(form?.responseCount ?? 0, liveForm.responseCount)
      if (
        !form ||
        String(form.updatedAt) !== liveUpdatedAt ||
        form.responseCount !== nextCount
      ) {
        setForm({
          ...liveForm,
          responseCount: nextCount,
        })
      }
      setLoading(false)
    } else if (form) {
      const nextCount = Math.max(form.responseCount, liveForm.responseCount)
      if (
        String(form.updatedAt) !== String(liveForm.updatedAt) ||
        form.responseCount !== nextCount ||
        form.fieldCount !== liveForm.fieldCount
      ) {
        setForm({
          ...form,
          responseCount: nextCount,
          updatedAt: liveForm.updatedAt,
          fieldCount: liveForm.fieldCount,
        })
      }
      setLoading(false)
    }
  }, [liveForm, form])

  const patchLocal = async (
    base: FormView,
    patch: Partial<
      Pick<
        FormDetail,
        | 'title'
        | 'description'
        | 'isPublic'
        | 'isClosed'
        | 'isPoll'
        | 'pollPublicVotes'
        | 'pollPublicIdentity'
        | 'allowResponseEdit'
        | 'allowMultipleSubmissions'
        | 'closesAt'
      >
    > & {
      detailFields?: FormField[]
    },
  ) => {
    const local = buildPendingFormUpdate(base, patch)
    local.status = isFormEffectivelyClosed(local.isClosed, local.closesAt)
      ? 'closed'
      : local.isPublic
        ? 'published'
        : 'draft'
    await saveLocalForm(local)
    await enqueuePending('form', base.id, 'upsert')
    flushImmediately()
    setForm({
      ...base,
      ...patch,
      status: local.status,
      fields: patch.detailFields ?? base.fields,
      fieldCount: (patch.detailFields ?? base.fields).length,
      localOnly: true,
    })
    setSaved(true)
  }

  const shareUrl = (targetId: string) => `${window.location.origin}/form/${targetId}`

  const setPublished = async (target: FormView, next: boolean): Promise<string | null> => {
    await patchLocal(target, { isPublic: next })
    return next ? shareUrl(target.id) : null
  }

  const restoreForm = (row: Record<string, unknown>) => {
    const local = row as unknown as LocalForm
    setForm((previous) => formViewFromLocal(local, previous?.responseCount ?? 0))
    setSaved(true)
  }

  const openSharePanel = (target: FormView) => {
    openShare({
      resourceType: 'form',
      resourceId: target.id,
      title: target.title || 'Untitled',
      isPublic: target.isPublic,
      accentColor: '#6366F1',
      description: 'Publish this form at a public link. Unpublish anytime from this panel.',
      getShareUrl: async () => (target.isPublic ? shareUrl(target.id) : setPublished(target, true)),
      enableShare: () => setPublished(target, true),
      disableShare: async () => {
        await setPublished(target, false)
      },
    })
  }

  const toggleClosed = async (target: FormView) => {
    setBusy(true)
    try {
      const effectivelyClosed = isFormEffectivelyClosed(target.isClosed, target.closesAt)
      if (effectivelyClosed) {
        await patchLocal(target, {
          isClosed: false,
          ...(isFormClosureDue(target.closesAt) ? { closesAt: null } : {}),
        })
      } else {
        await patchLocal(target, { isClosed: true })
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (target: FormView) => {
    setBusy(true)
    try {
      if (target.localOnly && target.pendingAction === 'create') {
        await deleteLocalForm(id).catch(() => {})
        await cancelPending('form', id)
        await discardObjectAgentSessions({ data: { targetType: 'form', targetId: id } }).catch(
          () => undefined,
        )
      } else {
        await saveLocalForm(buildPendingFormDelete(target))
        await enqueuePending('form', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  const responseCount = form ? Math.max(form.responseCount, responses.length) : 0
  const effectivelyClosed = form
    ? isFormEffectivelyClosed(form.isClosed, form.closesAt)
    : false
  const statusLabel = effectivelyClosed ? 'Closed' : form?.isPublic ? 'Live' : 'Draft'
  const statusTone =
    form?.isPublic && !effectivelyClosed ? 'var(--ob-tone-emerald)' : 'var(--ob-tone-amber)'

  return (
    <>
      <SidebarFrame
        dataSearchHit={`form:${id}`}
      icon={<FileSpreadsheet size={15} />}
      accent="#6366F1"
      title={form?.title || 'Form'}
      titleAccessory={form ? <SyncStatusDot kind="form" id={form.id} /> : undefined}
      subtitle={
        form
          ? `${form.isPoll ? 'Poll' : 'Form'} · ${statusLabel} · ${responseCount} ${
              responseCount === 1 ? 'response' : 'responses'
            }`
          : loading
            ? 'Loading...'
            : 'Not found'
      }
      onClose={() => api.close()}
      headerActions={
        form ? (
          <>
            <ObjectHistoryControls
              kind="form"
              id={form.id}
              current={form}
              disabled={busy}
              onRestored={restoreForm}
            />
            <button
              type="button"
              onClick={() => openSharePanel(form)}
              disabled={busy}
              title={form.isPublic ? 'Manage sharing' : 'Share form'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                form.isPublic
                  ? 'border-[#6366F1]/40 bg-[#6366F1]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {form.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <button
              type="button"
              onClick={() => void toggleClosed(form)}
              disabled={busy}
              title={effectivelyClosed ? 'Reopen form' : 'Close form'}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)] disabled:opacity-40"
            >
              {effectivelyClosed ? <Unlock size={14} /> : <Lock size={14} />}
            </button>
            <ObjectSessionActions
              kind="form"
              id={form.id}
              title={form.title || 'Untitled form'}
              workspaceId={form.workspaceId ?? null}
            />
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              title="Edit form"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)]"
            >
              <Pencil size={14} />
            </button>
            <ObjectOverflowButton
  kind="form"
  id={form.id}
  title={form.title || 'Untitled'}
  workspaceId={form.workspaceId ?? null}
  row={form}
  onDelete={() => void remove(form)}
  disabled={busy}
/>
          </>
        ) : undefined
      }
      footer={
        form ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">
              {saved ? 'Saved' : `Updated ${formatRelativeTime(form.updatedAt)}`}
            </span>
            <span className="font-mono text-[10px] text-white">
              {form.fieldCount} {form.fieldCount === 1 ? 'question' : 'questions'}
            </span>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white">Loading form...</p>
      ) : !form ? (
        <p className="py-12 text-center text-xs text-white">This form could not be found.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div
            role="tablist"
            aria-label="Form sections"
            className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {(
              [
                { key: 'responses', label: 'Responses', icon: Send },
                { key: 'overview', label: 'Overview', icon: Settings2 },
                { key: 'fields', label: 'Fields', icon: ListChecks },
                { key: 'preview', label: 'Preview', icon: Eye },
              ] as const
            ).map(({ key, label, icon: Icon }) => {
              const active = tab === key
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                    active
                      ? 'border-[var(--ob-primary)] bg-[#6366F1]/15 text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
                  }`}
                >
                  <Icon size={13} />
                  {label}
                  {key === 'responses' && (
                    <span
                      className={`min-w-5 rounded-full px-1.5 py-0.5 text-center font-mono text-[9px] font-bold ${
                        active
                          ? 'bg-[#6366F1] text-white'
                          : 'bg-[var(--ob-canvas)] text-white'
                      }`}
                    >
                      {responseCount}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {tab === 'responses' && (
            <div className="flex flex-col gap-3">
              <FormQuickInsights fields={form.fields} responses={responses} />
              {(responsesError || detailError) && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-white">
                  <span>
                    {responsesError
                      ? `Could not load responses: ${responsesError}`
                      : `Could not refresh form details: ${detailError}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefreshTick((tick) => tick + 1)}
                    className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1 text-[10px] font-bold text-white hover:border-[var(--ob-border-strong)]"
                  >
                    Retry
                  </button>
                </div>
              )}
              {responses.length === 0 ? (
                responsesLoading ? (
                  <SidebarCard className="py-10 text-center">
                    <FileSpreadsheet size={22} className="mx-auto text-white" />
                    <p className="mt-2 text-sm font-bold text-white">Loading responses…</p>
                    <p className="mt-1 text-xs text-white">
                      Fetching answers submitted for this form.
                    </p>
                  </SidebarCard>
                ) : responsesError ? null : (
                  <SidebarCard className="py-10 text-center">
                    <FileSpreadsheet size={22} className="mx-auto text-white" />
                    <p className="mt-2 text-sm font-bold text-white">No responses yet</p>
                    <p className="mt-1 text-xs text-white">
                      Responses will appear here as people fill out the form.
                    </p>
                  </SidebarCard>
                )
              ) : (
                responses.map((response, index) => (
                  <FormResponseCard
                    key={response.id}
                    response={response}
                    index={index}
                    total={responses.length}
                    fieldCount={form.fieldCount}
                    onOpen={() => openFormResponse(form.id, response.id)}
                  />
                ))
              )}
            </div>
          )}

          {tab === 'overview' && (
            <div className="flex flex-col gap-3">
              <SidebarCard className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className="ob-depth-chip inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-white"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${statusTone} 14.5%, transparent)`,
                      borderColor: `color-mix(in srgb, ${statusTone} 53.3%, transparent)`,
                    }}
                  >
                    {statusLabel}
                  </span>
                  {form.isPoll && (
                    <span className="ob-depth-chip inline-flex items-center rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/15 px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-white">
                      Poll
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-white">
                    Updated {formatRelativeTime(form.updatedAt)}
                  </span>
                </div>
                {form.description ? (
                  <MarkdownContent content={form.description} className="text-sm" />
                ) : (
                  <p className="text-sm leading-6 text-white">No description yet.</p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2">
                    <p className="font-mono text-[10px] tracking-wider text-white uppercase">Fields</p>
                    <p className="text-lg font-black text-white">{form.fieldCount}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2">
                    <p className="font-mono text-[10px] tracking-wider text-white uppercase">Responses</p>
                    <p className="text-lg font-black text-white">{responseCount}</p>
                  </div>
                </div>
              </SidebarCard>
              {form.isPublic && (
                <div className="rounded-xl border border-[#6366F1]/25 bg-[#6366F1]/10 px-3 py-2 text-[11px] text-white">
                  {form.isPoll
                    ? 'Anyone with the public link can vote in this poll.'
                    : 'Anyone with the public link can fill out this form.'}
                </div>
              )}
              {form.isPoll && form.pollPublicVotes && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-white">
                  Public vote counts are enabled. Voters can see how many people chose each
                  option.
                </div>
              )}
              <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-[11px] text-white">
                {form.allowResponseEdit !== false
                  ? 'Respondents can edit their submission after sending it.'
                  : 'Response editing is turned off for this form.'}
                {form.allowMultipleSubmissions
                  ? ' Multiple responses are allowed.'
                  : ' One response per person or device.'}
                {form.closesAt
                  ? ` Closes ${new Date(form.closesAt).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}${isFormClosureDue(form.closesAt) ? ' (passed).' : '.'}`
                  : ' No closing date set.'}
              </div>
            </div>
          )}

          {tab === 'fields' && (
            <div className="flex flex-col gap-2">
              {form.fields.length === 0 ? (
                <p className="py-10 text-center text-xs text-white">No questions yet.</p>
              ) : (
                form.fields.map((field, index) => (
                  <SidebarCard key={field.id || index} className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/15 font-mono text-[10px] font-bold text-white">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white">
                        {field.label}
                        {field.required && <span className="ml-1 text-white">*</span>}
                      </p>
                      {field.options.length > 0 && (
                        <p className="truncate text-xs text-white">{field.options.join(' · ')}</p>
                      )}
                    </div>
                    <span className="ob-depth-chip shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
                      {field.type}
                    </span>
                  </SidebarCard>
                ))
              )}
            </div>
          )}

          {tab === 'preview' && (
            <div className="rounded-[26px] border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-4">
              <div className="ob-depth-card rounded-[22px] border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
                <h3 className="text-lg font-black text-white [font-family:var(--font-display)]">
                  {form.title || 'Untitled form'}
                </h3>
                {form.description && (
                  <MarkdownContent content={form.description} className="mt-1 text-xs" />
                )}
                <div className="mt-4 flex flex-col gap-3">
                  {form.fields.map((field, index) => (
                    <div key={field.id || index} className="flex flex-col gap-1.5">
                      <span className="text-xs font-bold text-white">
                        {field.label}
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
                </div>
                <button
                  type="button"
                  disabled
                  className="mt-4 w-full rounded-xl bg-[#6366F1] px-4 py-2.5 text-sm font-extrabold text-white"
                >
                  Submit
                </button>
                <p className="mt-2 flex items-center justify-center gap-1 font-mono text-[10px] text-white">
                  <Check size={10} /> This is a preview
                </p>
              </div>
            </div>
          )}
          {tab !== 'responses' && (
            <ObjectMetadataCard
              id={form.id}
              workspaceId={form.workspaceId}
              createdAt={form.createdAt}
              updatedAt={form.updatedAt}
            />
          )}
        </div>
      )}
      </SidebarFrame>
      <FormComposer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        workspaceId={form?.workspaceId ?? null}
        editForm={form}
      />
    </>
  )
}
