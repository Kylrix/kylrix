import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { useEffect, useState } from 'react'
import { ObjectOverflowButton } from '../components/context-menu/ObjectOverflowButton'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  Globe,
  GlobeLock,
  Pencil,
  Workflow,
} from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { LOCAL_FIRST_TTL_MS } from '../lib/local-first/freshness'
import { SignInButton } from '../components/auth/SignInButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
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
import { useLiveObjectRow } from '../lib/local-first/hooks'
import { readCacheEntry, readCacheSync, writeCache } from '../lib/offline/store'
import type { Flow, FlowDetail } from '../server/flows'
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
import { FlowBuilder, FlowRecipeSummary } from '../components/flows/FlowBuilder'
import { validateFlowDraft } from '../lib/flows/flow-catalog'
import type { FlowDraftStep, FlowDraftTrigger, FlowParams } from '../lib/flows/flow-catalog'

export const Route = createFileRoute('/_app/flows/$id')({
  head: ({ loaderData, params }) => {
    const flow = loaderData?.flow ?? null
    const title = flow?.name || 'Flow'
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(flow?.description, 'Automate this workflow on Kylrix.', 160),
      path: `/flows/${params.id}`,
      image: ogImageUrl({
        kind: 'flow',
        id: params.id,
        version: flow?.version ? String(flow.version) : null,
      }),
      imageAlt: title,
      noindex: Boolean(flow) && !flow?.isPublic,
    })
  },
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

function FlowDetailPage() {
  const {
    flow: loaderFlow,
    activation: loaderActivation,
    runs: loaderRuns,
    offline: loaderOffline,
  } = Route.useLoaderData()
  const { id } = Route.useParams()
  const shell = useShellSession()
  const { openShare } = useShareSidebar()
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
  const [builderSteps, setBuilderSteps] = useState<FlowDraftStep[]>([])
  const [builderTriggers, setBuilderTriggers] = useState<FlowDraftTrigger[]>([])
  const [builderIssues, setBuilderIssues] = useState<string[]>([])
  const [cachedFlow, setCachedFlow] = useState<FlowDetail | null>(initialCached)
  const flowOptions = (readCacheSync<Flow>('flows')?.items ?? []).map((row) => ({
    id: row.id,
    name: row.name,
  }))
  const [pendingFlow, setPendingFlow] = useState<LocalFlow | null>(null)
  const localMode = offline || !signedIn
  const liveFlow = useLiveObjectRow<LocalFlow & FlowDetail>('flow', id, `flow:${id}`)

  useEffect(() => {
    if (!liveFlow) return
    const isLocal =
      'detailSteps' in liveFlow ||
      'pendingAction' in liveFlow ||
      Boolean((liveFlow as { localOnly?: boolean }).localOnly)
    if (isLocal) {
      const local = liveFlow as unknown as LocalFlow
      setPendingFlow(local)
      if (localMode) {
        setCachedFlow({
          ...local,
          steps: local.detailSteps ?? [],
          triggers: local.detailTriggers ?? [],
          isOwner: true,
        })
        setHasDetail(true)
      }
      return
    }
    setPendingFlow(null)
    if (localMode) {
      setCachedFlow(liveFlow)
      setHasDetail(true)
      return
    }
    setFlow((previous) =>
      !previous || String(liveFlow.updatedAt) > String(previous.updatedAt) ? liveFlow : previous,
    )
    setHasDetail(true)
  }, [liveFlow, localMode])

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
            title="This flow is not available"
            description="Sign in to open this flow, or create a new one."
            action={<SignInButton />}
          />
        </>
      )
    }
    return (
      <>
        <PageHeader title="Flow not found" description="It may have been removed." />
        <Link
          to="/flows"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-white hover:underline"
        >
          <ArrowLeft size={14} /> Back to flows
        </Link>
      </>
    )
  }

  const startEdit = () => {
    setNameDraft(current.name)
    setDescriptionDraft(current.description)
    setBuilderSteps(
      current.steps.map((step) => ({
        ...step,
        params: step.params
          ? (JSON.parse(JSON.stringify(step.params)) as FlowParams)
          : undefined,
      })),
    )
    setBuilderTriggers(current.triggers.map((trigger) => ({ ...trigger })))
    setBuilderIssues([])
    setEditing(true)
  }

  const save = async (patch: {
    name?: string
    description?: string
    steps?: FlowDraftStep[]
    triggers?: FlowDraftTrigger[]
  }) => {
    if (busy) return
    const nextSteps = patch.steps ?? builderSteps
    const nextTriggers = patch.triggers ?? builderTriggers
    const issues = validateFlowDraft({ steps: nextSteps, triggers: nextTriggers })
    if (issues.length > 0) {
      setBuilderIssues(issues)
      return
    }
    setBusy(true)
    try {
      const queued = buildPendingFlowUpdate(current, {
        ...patch,
        ...(patch.steps ? {} : { steps: nextSteps }),
        ...(patch.triggers ? {} : { triggers: nextTriggers }),
      })
      await saveLocalFlow(queued)
      await enqueuePending('flow', current.id, 'upsert')
      nudgeSync()
      setPendingFlow(queued)
      setEditing(false)
    } finally {
      setBusy(false)
    }
  }

  const shareUrl = `${window.location.origin}/flow/${current.id}`

  const setShared = async (next: boolean): Promise<string | null> => {
    if (busy) return null
    setBusy(true)
    try {
      const queued = buildPendingFlowUpdate(current, { isPublic: next })
      await saveLocalFlow(queued)
      await enqueuePending('flow', current.id, 'upsert')
      nudgeSync()
      setPendingFlow(queued)
      return next ? shareUrl : null
    } finally {
      setBusy(false)
    }
  }

  const openSharePanel = () => {
    openShare({
      resourceType: 'flow',
      resourceId: current.id,
      title: current.name || 'Untitled',
      isPublic: current.isPublic,
      accentColor: '#A855F7',
      description: 'Share this flow with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (current.isPublic ? shareUrl : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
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
          className="inline-flex items-center gap-1.5 text-xs font-medium text-white transition-colors hover:text-[var(--ob-text)]"
        >
          <ArrowLeft size={13} /> All flows
        </Link>
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
            {current.name || 'Untitled flow'}
          </h1>
          <p className="mt-1 text-sm text-white">
            {current.kind} · {current.stepCount} {current.stepCount === 1 ? 'step' : 'steps'} ·{' '}
            {current.triggerCount} {current.triggerCount === 1 ? 'trigger' : 'triggers'} · updated{' '}
            {formatRelativeTime(current.updatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (editing) setEditing(false)
              else startEdit()
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/35 disabled:opacity-50"
          >
            <Pencil size={13} />
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={openSharePanel}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              current.isPublic
                ? 'border-[var(--ob-success)]/50 bg-[var(--ob-surface)] text-white'
                : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-white/35'
            }`}
          >
            {current.isPublic ? <Globe size={13} /> : <GlobeLock size={13} />}
            {current.isPublic ? 'Manage sharing' : 'Share'}
          </button>
          <ObjectOverflowButton
            kind="flow"
            id={current.id}
            title={current.name || 'Untitled'}
            workspaceId={current.workspaceId ?? null}
            row={current}
            onDelete={remove}
            disabled={busy}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-colors hover:border-white/35 disabled:opacity-40"
          />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Activation</h2>
            {activation && (
              <span className="text-[11px] font-medium text-white">
                {activation.installed
                  ? activation.enabled
                    ? 'Installed and active'
                    : 'Installed, paused'
                  : 'Not installed'}
              </span>
            )}
          </div>

          {!activation ? (
            <p className="mt-2 text-sm text-white">
              Sign in to install and run this flow.
            </p>
          ) : !activation.installed ? (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-sm text-white">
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
                      ? 'border-[var(--ob-success)]/50 bg-[var(--ob-canvas)] text-white'
                      : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-white/35'
                  }`}
                >
                  {activation.enabled ? 'Active' : 'Paused'}
                </button>
                <button
                  type="button"
                  disabled={activationBusy || !activation.enabled}
                  onClick={() => void runNow()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/35 disabled:opacity-50"
                >
                  Run now
                </button>
                <button
                  type="button"
                  disabled={activationBusy}
                  onClick={() => void changeActivation({ installed: false })}
                  className="text-xs text-white underline-offset-2 hover:text-white hover:underline disabled:opacity-50"
                >
                  Uninstall
                </button>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-white">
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
                            ? 'border-[var(--ob-primary)]/50 bg-[var(--ob-canvas)] text-white'
                            : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-white/35'
                        }`}
                      >
                        {surface === 'web' ? 'App' : surface === 'mcp' ? 'MCP' : 'API'}
                      </button>
                    )
                  })}
                </div>
              </div>

              {runNote && (
                <p className="text-xs text-white">{runNote}</p>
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
                void save({
                  name: nameDraft,
                  description: descriptionDraft,
                  steps: builderSteps,
                  triggers: builderTriggers,
                })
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
                  className="text-xs text-white hover:text-[var(--ob-text)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : current.description ? (
            <MarkdownContent
              content={current.description}
              className="mt-2 text-sm leading-6 text-white"
            />
          ) : (
            <p className="mt-2 text-sm text-white">
              No description yet. Use Edit to add one.
            </p>
          )}
        </section>

        {editing ? (
          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Builder</h2>
                <p className="text-[11px] text-white">Trigger, then ordered actions. Chain steps with variables.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={busy}
                className="text-xs text-white hover:underline disabled:opacity-50"
              >
                Cancel editing
              </button>
            </div>
            <FlowBuilder
              value={{ steps: builderSteps, triggers: builderTriggers }}
              onChange={(next) => {
                setBuilderSteps(next.steps)
                setBuilderTriggers(next.triggers)
                setBuilderIssues([])
              }}
              flowOptions={flowOptions}
              currentFlowId={current.id}
            />
            {builderIssues.length > 0 && (
              <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-white">
                {builderIssues[0]}
              </p>
            )}
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                disabled={busy || builderIssues.length > 0}
                onClick={() =>
                  void save({
                    name: nameDraft || current.name,
                    description: descriptionDraft,
                    steps: builderSteps,
                    triggers: builderTriggers,
                  })
                }
                className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ob-on-primary)] disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Save flow'}
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5">
            <FlowRecipeSummary triggers={current.triggers} steps={current.steps} />
          </section>
        )}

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
                          ? 'text-white'
                          : run.status === 'skipped'
                            ? 'text-white'
                            : 'text-white'
                      }`}
                    >
                      {run.status}
                    </span>
                    <span className="text-white">
                      {run.trigger} · {run.surface}
                    </span>
                    {run.durationMs != null && (
                      <span className="text-white">{run.durationMs}ms</span>
                    )}
                    <span className="ml-auto text-[11px] text-white">
                      {formatRelativeTime(run.createdAt)}
                    </span>
                  </div>
                  {run.error && (
                    <p className="break-words text-[11px] text-white">{run.error}</p>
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
