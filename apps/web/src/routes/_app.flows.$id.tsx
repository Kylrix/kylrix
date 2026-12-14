import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  CloudOff,
  Globe,
  GlobeLock,
  Pencil,
  Plus,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { LOCAL_FIRST_TTL_MS } from '../lib/local-first/freshness'
import { SignInButton } from '../components/auth/SignInButton'
import { CopyPublicLinkButton } from '../components/share/CopyPublicLinkButton'
import { formatRelativeTime } from '../lib/format'
import {
  buildPendingFlowDelete,
  buildPendingFlowUpdate,
  deleteLocalFlow,
  getLocalFlow,
  saveLocalFlow,
} from '../lib/offline/flow-store'
import type { LocalFlow } from '../lib/offline/flow-store'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { nudgeSync } from '../lib/local-first/sync'
import { readCacheEntry, readCacheSync, writeCache } from '../lib/offline/store'
import type { Flow, FlowDetail, FlowStep } from '../server/flows'
import type { FlowSurface } from '../server/flow-bindings'
import {
  getFlow,
  getFlowActivation,
  installFlow,
  listFlowRuns,
  runFlowNow,
  uninstallFlow,
  updateFlowActivation,
} from '../server/flows'
import { getCurrentSession } from '../server/session'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { MarkdownEditor } from '../components/markdown/MarkdownEditor'

export const Route = createFileRoute('/_app/flows/$id')({
  head: () => ({ meta: [{ title: 'Flow · Kylrix' }] }),
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        flow: null as FlowDetail | null,
        activation: null,
        runs: [],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const user = await getCurrentSession()
      const flow = user ? await getFlow({ data: { id: params.id } }) : null
      const activation =
        user && flow ? await getFlowActivation({ data: { id: params.id } }) : null
      const runs = user && flow ? await listFlowRuns({ data: { id: params.id } }) : []
      return { signedIn: Boolean(user), flow, activation, runs, offline: false, fromServer: true }
    } catch {
      return {
        signedIn: false,
        flow: null,
        activation: null,
        runs: [],
        offline: true,
        fromServer: false,
      }
    }
  },
  component: FlowDetailPage,
})

function StepList({
  title,
  steps,
  empty,
  busy,
  onChange,
}: {
  title: string
  steps: FlowStep[]
  empty: string
  busy: boolean
  onChange: (next: FlowStep[]) => void
}) {
  const [adding, setAdding] = useState(false)
  const [stepTitle, setStepTitle] = useState('')
  const [stepDetail, setStepDetail] = useState('')

  const add = (event: React.FormEvent) => {
    event.preventDefault()
    const nextTitle = stepTitle.trim()
    if (!nextTitle) return
    onChange([...steps, { title: nextTitle, detail: stepDetail.trim() }])
    setStepTitle('')
    setStepDetail('')
    setAdding(false)
  }

  return (
    <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">{title}</h2>
        <button
          type="button"
          onClick={() => setAdding((value) => !value)}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
        >
          {adding ? <X size={11} /> : <Plus size={11} />}
          {adding ? 'Cancel' : 'Add'}
        </button>
      </div>

      {steps.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--ob-text-muted)]">{empty}</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-2">
          {steps.map((step, index) => (
            <li
              key={`${title}-${index}-${step.title}`}
              className="flex gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--ob-chip)] text-[11px] font-semibold text-[var(--ob-text-muted)]">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--ob-text-strong)]">{step.title}</p>
                {step.detail && (
                  <MarkdownContent
                    content={step.detail}
                    className="mt-0.5 break-words text-xs leading-5 text-[var(--ob-text-muted)]"
                  />
                )}
              </div>
              <button
                type="button"
                aria-label={`Remove ${step.title}`}
                disabled={busy}
                onClick={() => onChange(steps.filter((_, i) => i !== index))}
                className="flex h-6 w-6 shrink-0 items-center justify-center self-start rounded-lg text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-40"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ol>
      )}

      {adding && (
        <form
          onSubmit={add}
          className="mt-3 flex flex-col gap-1.5 rounded-xl border border-dashed border-[var(--ob-border)] p-2.5"
        >
          <input
            value={stepTitle}
            onChange={(event) => setStepTitle(event.target.value)}
            placeholder={title === 'Triggers' ? 'When this happens…' : 'What to do…'}
            autoFocus
            maxLength={140}
            className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
          />
          <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1">
            <MarkdownEditor
              value={stepDetail}
              onChange={setStepDetail}
              minHeight={64}
              placeholder="Details (optional)"
              className="text-xs text-[var(--ob-text)]"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !stepTitle.trim()}
            className="self-end rounded-lg bg-[var(--ob-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-40"
          >
            Add {title === 'Triggers' ? 'trigger' : 'step'}
          </button>
        </form>
      )}
    </section>
  )
}

function FlowDetailPage() {
  const {
    flow: loaderFlow,
    activation: loaderActivation,
    runs: loaderRuns,
    offline: loaderOffline,
  } = Route.useLoaderData()
  const { id } = Route.useParams()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const navigate = useNavigate()
  const initialDetailEntry = readCacheSync<FlowDetail>(`flow:${id}`)?.items.find(
    (row) => row.id === id,
  )
  const initialCached =
    initialDetailEntry ??
    (() => {
      const hit = readCacheSync<Flow>('flows')?.items.find((row) => row.id === id)
      return hit
        ? ({ ...hit, steps: [], triggers: [], isOwner: false })
        : null
    })()
  const initialFlow = loaderFlow ?? initialCached
  const [flow, setFlow] = useState<FlowDetail | null>(initialFlow)
  const [hasDetail, setHasDetail] = useState(Boolean(loaderFlow || initialDetailEntry))
  const [activation, setActivation] = useState(loaderActivation)
  const [runs, setRuns] = useState(loaderRuns)
  const [offline, setOffline] = useState(loaderOffline)
  const [revalidateTick, setRevalidateTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [activationBusy, setActivationBusy] = useState(false)
  const [runNote, setRunNote] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [cachedFlow, setCachedFlow] = useState<FlowDetail | null>(initialCached)
  const [pendingFlow, setPendingFlow] = useState<LocalFlow | null>(null)
  const localMode = offline || !signedIn

  useEffect(() => {
    if (!offline && flow && hasDetail) void writeCache(`flow:${id}`, [flow])
  }, [offline, flow, hasDetail, id])

  useEffect(() => {
    const state = { cancelled: false }
    void getLocalFlow(id).then((row) => {
      if (!state.cancelled) setPendingFlow(row)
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
      const detail = await readCacheEntry<FlowDetail>(`flow:${id}`).catch(() => null)
      if (isCancelled()) return
      const cached = detail?.items.find((row) => row.id === id) ?? null
      if (cached) {
        setCachedFlow(cached)
        setHasDetail(true)
        return
      }
      const list = await readCacheEntry<Flow>('flows').catch(() => null)
      if (isCancelled()) return
      const hit = list?.items.find((row) => row.id === id)
      setCachedFlow(hit ? ({ ...hit, steps: [], triggers: [], isOwner: false }) : null)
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
      const detail = await readCacheEntry<FlowDetail>(`flow:${id}`).catch(() => null)
      const list = await readCacheEntry<Flow>('flows').catch(() => null)
      if (isCancelled()) return
      const detailCached = detail?.items.find((row) => row.id === id) ?? null
      const listHit = list?.items.find((row) => row.id === id) ?? null
      const cached =
        detailCached ??
        (listHit
          ? ({ ...listHit, steps: [], triggers: [], isOwner: false })
          : null)
      if (detailCached) {
        setHasDetail(true)
        if (!hasDetail) setFlow(detailCached)
      } else if (cached && !flow) {
        setFlow(cached)
      }
      const savedAt = detail?.savedAt ? Date.parse(detail.savedAt) : 0
      const fresh =
        revalidateTick === 0 &&
        Boolean(detail?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      try {
        let target = cached
        if (!fresh || !detailCached) {
          const remote = await getFlow({ data: { id } }).catch(() => null)
          if (isCancelled()) return
          if (remote) {
            target = remote
            setFlow(remote)
            setHasDetail(true)
            void writeCache(`flow:${id}`, [remote]).catch(() => undefined)
            const rows = list?.items ?? []
            const nextRows = rows.some((row) => row.id === remote.id)
              ? rows.map((row) => (row.id === remote.id ? remote : row))
              : [remote, ...rows]
            void writeCache('flows', nextRows).catch(() => undefined)
          }
        }
        const [nextActivation, nextRuns] = await Promise.all([
          getFlowActivation({ data: { id } }).catch(() => undefined),
          target ? listFlowRuns({ data: { id } }).catch(() => null) : Promise.resolve(null),
        ])
        if (isCancelled()) return
        if (nextActivation !== undefined) setActivation(nextActivation)
        if (nextRuns) setRuns(nextRuns)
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
      if (detail.kind !== 'flow' || detail.id !== id) return
      setPendingFlow(null)
      setRevalidateTick((tick) => tick + 1)
    }
    window.addEventListener('kylrix-local-synced', onSynced)
    return () => window.removeEventListener('kylrix-local-synced', onSynced)
  }, [id])

  const current: FlowDetail | null = pendingFlow
    ? {
        ...pendingFlow,
        steps: pendingFlow.detailSteps ?? [],
        triggers: pendingFlow.detailTriggers ?? [],
        isOwner: true,
      }
    : localMode
      ? cachedFlow
      : flow

  if (!current) {
    if (localMode) {
      return (
        <>
          <PageHeader title="Flow" description="Automations and triggers." />
          <EmptyState
            icon={<Workflow size={22} />}
            title={offline ? 'You are offline' : 'Not saved on this device'}
            description={
              offline
                ? 'This flow is not saved on this device. Open it again when you reconnect.'
                : 'Sign in to open this flow, or create it again and it will save here first.'
            }
            action={offline ? undefined : <SignInButton />}
          />
        </>
      )
    }
    return (
      <>
        <PageHeader title="Flow not found" description="It may have been removed." />
        <Link
          to="/flows"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ob-primary)] hover:underline"
        >
          <ArrowLeft size={14} /> Back to flows
        </Link>
      </>
    )
  }

  const save = async (patch: {
    name?: string
    description?: string
    steps?: FlowStep[]
    triggers?: FlowStep[]
  }) => {
    if (busy) return
    setBusy(true)
    try {
      const queued = buildPendingFlowUpdate(current, patch)
      await saveLocalFlow(queued)
      await enqueuePending('flow', current.id, 'upsert')
      nudgeSync()
      setPendingFlow(queued)
      setEditing(false)
    } finally {
      setBusy(false)
    }
  }

  const togglePublic = async () => {
    if (busy) return
    setBusy(true)
    try {
      const queued = buildPendingFlowUpdate(current, { isPublic: !current.isPublic })
      await saveLocalFlow(queued)
      await enqueuePending('flow', current.id, 'upsert')
      nudgeSync()
      setPendingFlow(queued)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy) return
    setBusy(true)
    try {
      if ((current as LocalFlow).localOnly && (current as LocalFlow).pendingAction === 'create') {
        await deleteLocalFlow(current.id)
        await cancelPending('flow', current.id)
      } else {
        await saveLocalFlow(buildPendingFlowDelete(current))
        await enqueuePending('flow', current.id, 'delete')
        nudgeSync()
      }
    } finally {
      setBusy(false)
    }
    await navigate({ to: '/flows' })
  }

  const changeActivation = async (patch: {
    installed?: boolean
    enabled?: boolean
    surfaces?: FlowSurface[]
  }) => {
    if (activationBusy || localMode) return
    setActivationBusy(true)
    setRunNote(null)
    try {
      if (patch.installed === true) {
        await installFlow({ data: { id: current.id } })
      } else if (patch.installed === false) {
        await uninstallFlow({ data: { id: current.id } })
      } else {
        await updateFlowActivation({
          data: { id: current.id, enabled: patch.enabled, surfaces: patch.surfaces },
        })
      }
      setRevalidateTick((tick) => tick + 1)
    } catch (error) {
      setRunNote(error instanceof Error ? error.message : 'Could not update this flow')
    } finally {
      setActivationBusy(false)
    }
  }

  const runNow = async () => {
    if (activationBusy || localMode) return
    setActivationBusy(true)
    setRunNote(null)
    try {
      const result = await runFlowNow({ data: { id: current.id } })
      setRunNote(result.ran ? 'Flow started.' : result.reason || 'Flow did not run.')
    } catch (error) {
      setRunNote(error instanceof Error ? error.message : 'Could not run this flow')
    } finally {
      setActivationBusy(false)
    }
  }

  return (
    <>
      <div className="mb-3">
        <Link
          to="/flows"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} /> All flows
        </Link>
      </div>

      {offline && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Changes are saved on this device and sync when you reconnect.</span>
        </div>
      )}

      {pendingFlow && !offline && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>
            {pendingFlow.pendingDelete
              ? signedIn
                ? 'This flow will be deleted when you reconnect.'
                : 'This flow will be deleted once you sign in.'
              : signedIn
                ? 'Saved on this device. It syncs when you reconnect.'
                : 'Saved on this device. Sign in to sync it.'}
          </span>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            {current.name || 'Untitled flow'}
          </h1>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            {current.kind} · {current.stepCount} {current.stepCount === 1 ? 'step' : 'steps'} ·{' '}
            {current.triggerCount} {current.triggerCount === 1 ? 'trigger' : 'triggers'} · updated{' '}
            {formatRelativeTime(current.updatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {current.isPublic && (
            <>
              <Link
                to="/flow/$id"
                params={{ id: current.id }}
                className="rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              >
                Public page
              </Link>
              <CopyPublicLinkButton
                path={`/flow/${current.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
              />
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setNameDraft(current.name)
              setDescriptionDraft(current.description)
              setEditing((value) => !value)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void togglePublic()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              current.isPublic
                ? 'border-[var(--ob-success)]/50 text-[var(--ob-success)]'
                : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
            }`}
          >
            {current.isPublic ? <Globe size={13} /> : <GlobeLock size={13} />}
            {current.isPublic ? 'Public' : 'Private'}
          </button>
          {confirmDelete ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-danger)]/40 bg-[var(--ob-danger-soft,var(--ob-chip))] px-2.5 py-1.5 text-xs text-[var(--ob-danger)]">
              Delete this flow?
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="font-semibold hover:underline disabled:opacity-50"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="hover:underline"
              >
                No
              </button>
            </span>
          ) : (
            <button
              type="button"
              aria-label="Delete flow"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] text-[var(--ob-text-subtle)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-danger)] disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Activation</h2>
            {activation && (
              <span className="text-[11px] font-medium text-[var(--ob-text-muted)]">
                {activation.installed
                  ? activation.enabled
                    ? 'Installed and active'
                    : 'Installed, paused'
                  : 'Not installed'}
              </span>
            )}
          </div>

          {!activation ? (
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              Sign in to install and run this flow.
            </p>
          ) : !activation.installed ? (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-sm text-[var(--ob-text-muted)]">
                Install this flow to let it react to changes in your workspace.
              </p>
              <button
                type="button"
                disabled={activationBusy}
                onClick={() => void changeActivation({ installed: true })}
                className="self-start rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
              >
                Install flow
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={activationBusy}
                  onClick={() => void changeActivation({ enabled: !activation.enabled })}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                    activation.enabled
                      ? 'border-[var(--ob-success)]/50 text-[var(--ob-success)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
                  }`}
                >
                  {activation.enabled ? 'Active' : 'Paused'}
                </button>
                <button
                  type="button"
                  disabled={activationBusy || !activation.enabled}
                  onClick={() => void runNow()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-50"
                >
                  Run now
                </button>
                <button
                  type="button"
                  disabled={activationBusy}
                  onClick={() => void changeActivation({ installed: false })}
                  className="text-xs text-[var(--ob-text-subtle)] underline-offset-2 hover:text-[var(--ob-danger)] hover:underline disabled:opacity-50"
                >
                  Uninstall
                </button>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--ob-text-subtle)]">
                  Where it can run
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(['web', 'mcp', 'api'] as const).map((surface) => {
                    const active = activation.surfaces.includes(surface)
                    return (
                      <button
                        key={surface}
                        type="button"
                        disabled={activationBusy || (active && activation.surfaces.length === 1)}
                        onClick={() =>
                          void changeActivation({
                            surfaces: active
                              ? activation.surfaces.filter((value) => value !== surface)
                              : [...activation.surfaces, surface],
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                          active
                            ? 'border-[var(--ob-primary)]/50 text-[var(--ob-primary)]'
                            : 'border-[var(--ob-border)] text-[var(--ob-text-subtle)] hover:bg-[var(--ob-hover)]'
                        }`}
                      >
                        {surface === 'web' ? 'App' : surface === 'mcp' ? 'MCP' : 'API'}
                      </button>
                    )
                  })}
                </div>
              </div>

              {runNote && (
                <p className="text-xs text-[var(--ob-text-muted)]">{runNote}</p>
              )}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">About</h2>
          {editing ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void save({ name: nameDraft, description: descriptionDraft })
              }}
              className="mt-2 flex flex-col gap-2"
            >
              <input
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                placeholder="Flow name"
                maxLength={200}
                className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-[var(--ob-text-strong)] outline-none focus:border-[var(--ob-primary)]"
              />
              <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1">
                <MarkdownEditor
                  value={descriptionDraft}
                  onChange={setDescriptionDraft}
                  minHeight={96}
                  placeholder="What does this flow take care of?"
                  className="text-sm text-[var(--ob-text)]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
                >
                  {busy ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="text-xs text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : current.description ? (
            <MarkdownContent
              content={current.description}
              className="mt-2 text-sm leading-6 text-[var(--ob-text-muted)]"
            />
          ) : (
            <p className="mt-2 text-sm text-[var(--ob-text-muted)]">
              No description yet. Use Edit to add one.
            </p>
          )}
        </section>

        <StepList
          title="Triggers"
          steps={current.triggers}
          empty="No triggers yet."
          busy={busy}
          onChange={(next) => void save({ triggers: next })}
        />
        <StepList
          title="Steps"
          steps={current.steps}
          empty="This flow has no steps yet."
          busy={busy}
          onChange={(next) => void save({ steps: next })}
        />

        {!localMode && runs.length > 0 && (
          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Recent runs</h2>
            <ul className="mt-2 flex flex-col divide-y divide-[var(--ob-border)]">
              {runs.map((run) => (
                <li key={run.id} className="flex flex-col gap-0.5 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span
                      className={`font-medium ${
                        run.status === 'error'
                          ? 'text-[var(--ob-danger)]'
                          : run.status === 'skipped'
                            ? 'text-[var(--ob-text-subtle)]'
                            : 'text-[var(--ob-success)]'
                      }`}
                    >
                      {run.status}
                    </span>
                    <span className="text-[var(--ob-text-muted)]">
                      {run.trigger} · {run.surface}
                    </span>
                    {run.durationMs != null && (
                      <span className="text-[var(--ob-text-subtle)]">{run.durationMs}ms</span>
                    )}
                    <span className="ml-auto text-[11px] text-[var(--ob-text-subtle)]">
                      {formatRelativeTime(run.createdAt)}
                    </span>
                  </div>
                  {run.error && (
                    <p className="break-words text-[11px] text-[var(--ob-danger)]">{run.error}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}
