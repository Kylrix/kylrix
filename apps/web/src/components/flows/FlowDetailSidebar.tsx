import { useEffect, useState } from 'react'
import { ObjectOverflowButton } from '../context-menu/ObjectOverflowButton'
import { Globe, GlobeLock, Layers, Play, Workflow, Zap } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarTitleField,
} from '../sidebar/SidebarChrome'
import { TITLE_LIMITS } from '../sidebar/useAutoTitle'
import { formatRelativeTime } from '../../lib/format'
import type { Flow, FlowDetail } from '../../server/flows'
import { FlowBuilder, FlowRecipeSummary } from './FlowBuilder'
import { validateFlowDraft } from '../../lib/flows/flow-catalog'
import type { FlowDraftStep, FlowDraftTrigger, FlowParams } from '../../lib/flows/flow-catalog'
import { getFlow, runFlowNow } from '../../server/flows'
import { readCacheEntry, readCacheSync, writeCache } from '../../lib/offline/store'
import { LOCAL_FIRST_TTL_MS } from '../../lib/local-first/freshness'
import {
  buildPendingFlowDelete,
  buildPendingFlowUpdate,
  deleteLocalFlow,
  getLocalFlow,
  saveLocalFlow,
} from '../../lib/offline/flow-store'
import type { LocalFlow } from '../../lib/offline/flow-store'
import { cancelPending, enqueuePending } from '../../lib/local-first/queue'
import { nudgeSync } from '../../lib/local-first/sync'
import { SyncStatusDot } from '../common/SyncStatusDot'
import { ObjectMetadataCard } from '../common/ObjectMetadataCard'
import { useLiveObjectRow } from '../../lib/local-first/hooks'
import { useShareSidebar } from '../share/ShareSidebarProvider'

type FlowView = FlowDetail & { localOnly?: boolean; pendingAction?: 'create' | 'update' }

function flowViewFromLocal(local: LocalFlow): FlowView {
  const base: FlowDetail = {
    id: local.id,
    workflowId: local.workflowId,
    name: local.name,
    description: local.description,
    kind: local.kind,
    workspaceId: local.workspaceId ?? null,
    isPublic: local.isPublic,
    reviewStatus: local.reviewStatus,
    stepCount: local.stepCount,
    triggerCount: local.triggerCount,
    installCount: local.installCount,
    version: local.version,
    createdAt: local.createdAt ?? null,
    updatedAt: local.updatedAt,
    steps: local.detailSteps ?? [],
    triggers: local.detailTriggers ?? [],
    isOwner: true,
  }
  return {
    ...base,
    ...local,
    steps: local.detailSteps ?? base.steps,
    triggers: local.detailTriggers ?? base.triggers,
    localOnly: true,
  }
}

export function FlowDetailSidebar({ api, id }: { api: SidebarLayerApi; id: string }) {
  const { openShare } = useShareSidebar()
  const initialDetail = readCacheSync<FlowDetail>(`flow:${id}`)?.items.find((row) => row.id === id) ?? null
  const initialListHit = readCacheSync<Flow>('flows')?.items.find((row) => row.id === id) ?? null
  const initialCached =
    initialDetail ??
    (initialListHit ? ({ ...initialListHit, steps: [], triggers: [], isOwner: false }) : null)
  const [flow, setFlow] = useState<FlowView | null>(initialCached)
  const [loading, setLoading] = useState(!initialCached)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [runMessage, setRunMessage] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [builderSteps, setBuilderSteps] = useState<FlowDraftStep[]>([])
  const [builderTriggers, setBuilderTriggers] = useState<FlowDraftTrigger[]>([])
  const [builderIssues, setBuilderIssues] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const flowOptions = (readCacheSync<Flow>('flows')?.items ?? []).map((row) => ({
    id: row.id,
    name: row.name,
  }))

  useEffect(() => {
    const state = { cancelled: false }
    const isCancelled = () => state.cancelled
    void (async () => {
      let local: LocalFlow | null = null
      try {
        local = await getLocalFlow(id)
      } catch {
        local = null
      }
      if (isCancelled()) return
      if (local?.pendingDelete) {
        setFlow(null)
        setLoading(false)
        return
      }
      if (local) {
        const base: FlowDetail = {
          id: local.id,
          workflowId: local.workflowId,
          name: local.name,
          description: local.description,
          kind: local.kind,
          workspaceId: local.workspaceId ?? null,
          isPublic: local.isPublic,
          reviewStatus: local.reviewStatus,
          stepCount: local.stepCount,
          triggerCount: local.triggerCount,
          installCount: local.installCount,
          version: local.version,
          createdAt: local.createdAt ?? null,
          updatedAt: local.updatedAt,
          steps: local.detailSteps ?? [],
          triggers: local.detailTriggers ?? [],
          isOwner: true,
        }
        setFlow({
          ...base,
          ...local,
          steps: local.detailSteps ?? base.steps,
          triggers: local.detailTriggers ?? base.triggers,
          localOnly: true,
        })
        setLoading(false)
        return
      }
      const [detailEntry, listEntry] = await Promise.all([
        readCacheEntry<FlowDetail>(`flow:${id}`).catch(() => null),
        readCacheEntry<Flow>('flows').catch(() => null),
      ])
      if (isCancelled()) return
      const detailCached = detailEntry?.items.find((row) => row.id === id) ?? null
      const listHit = listEntry?.items.find((row) => row.id === id) ?? null
      const cached =
        detailCached ?? (listHit ? ({ ...listHit, steps: [], triggers: [], isOwner: false }) : null)
      if (cached) {
        setFlow(cached)
        setLoading(false)
      }
      const savedAt = detailEntry?.savedAt ? Date.parse(detailEntry.savedAt) : 0
      const fresh =
        Boolean(detailEntry?.savedAt) &&
        Number.isFinite(savedAt) &&
        Date.now() - savedAt < LOCAL_FIRST_TTL_MS
      if (fresh && detailCached) return
      let remote: FlowDetail | null = null
      try {
        remote = await getFlow({ data: { id } }).catch(() => null)
      } catch {
        remote = null
      }
      if (isCancelled()) return
      if (remote) {
        setFlow(remote)
        void writeCache(`flow:${id}`, [remote]).catch(() => undefined)
        const rows = listEntry?.items ?? []
        const nextRows = rows.some((row) => row.id === remote.id)
          ? rows.map((row) => (row.id === remote.id ? remote : row))
          : [remote, ...rows]
        void writeCache('flows', nextRows).catch(() => undefined)
      } else if (!cached) {
        setFlow(null)
      }
      setLoading(false)
    })()
    return () => {
      state.cancelled = true
    }
  }, [id])

  const liveFlow = useLiveObjectRow<LocalFlow & FlowView>('flow', id, `flow:${id}`)
  useEffect(() => {
    if (!liveFlow) return
    if (flow && String(liveFlow.updatedAt) <= String(flow.updatedAt)) return
    const isLocal =
      'detailSteps' in liveFlow ||
      'pendingAction' in liveFlow ||
      Boolean((liveFlow as { localOnly?: boolean }).localOnly)
    const next = isLocal
      ? flowViewFromLocal(liveFlow)
      : liveFlow
    setFlow(next)
    setLoading(false)
  }, [liveFlow, flow])

  const startEdit = () => {
    if (!flow) return
    setName(flow.name)
    setDescription(flow.description)
    setBuilderSteps(
      flow.steps.map((step) => ({
        ...step,
        params: step.params
          ? (JSON.parse(JSON.stringify(step.params)) as FlowParams)
          : undefined,
      })),
    )
    setBuilderTriggers(flow.triggers.map((trigger) => ({ ...trigger })))
    setBuilderIssues([])
    setEditing(true)
    setRunMessage(null)
    setError(null)
  }

  const patchLocal = async (
    patch: Partial<Pick<Flow, 'name' | 'description' | 'isPublic'>> & {
      steps?: FlowDraftStep[]
      triggers?: FlowDraftTrigger[]
    },
  ) => {
    if (!flow) return
    const local = buildPendingFlowUpdate(flow, patch)
    await saveLocalFlow(local)
    await enqueuePending('flow', flow.id, 'upsert')
    nudgeSync()
    setFlow({
      ...flow,
      ...patch,
      steps: patch.steps ?? flow.steps,
      triggers: patch.triggers ?? flow.triggers,
      stepCount: (patch.steps ?? flow.steps).length,
      triggerCount: (patch.triggers ?? flow.triggers).length,
      localOnly: true,
    })
    setSaved(true)
  }

  const saveEdit = async () => {
    if (!flow || busy) return
    if (!name.trim()) return
    const issues = validateFlowDraft({ steps: builderSteps, triggers: builderTriggers })
    if (issues.length > 0) {
      setBuilderIssues(issues)
      return
    }
    const nextSteps = builderSteps
    const nextTriggers = builderTriggers
    setBusy(true)
    setError(null)
    try {
      await patchLocal({
        name: name.trim(),
        description,
        steps: nextSteps,
        triggers: nextTriggers,
      })
      setEditing(false)
    } finally {
      setBusy(false)
    }
  }

  const shareUrl = (targetId: string) => `${window.location.origin}/flow/${targetId}`

  const setShared = async (next: boolean): Promise<string | null> => {
    if (!flow) return null
    await patchLocal({ isPublic: next })
    return next ? shareUrl(flow.id) : null
  }

  const openSharePanel = () => {
    if (!flow) return
    openShare({
      resourceType: 'flow',
      resourceId: flow.id,
      title: flow.name || 'Untitled',
      isPublic: flow.isPublic,
      accentColor: '#A855F7',
      description: 'Share this flow with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (flow.isPublic ? shareUrl(flow.id) : setShared(true)),
      enableShare: () => setShared(true),
      disableShare: async () => {
        await setShared(false)
      },
    })
  }

  const runNow = async () => {
    if (!flow || busy) return
    setBusy(true)
    setError(null)
    setRunMessage(null)
    try {
      const result = await runFlowNow({ data: { id } })
      setRunMessage(result.ran ? 'Flow ran successfully.' : result.reason || 'Flow did not run.')
    } catch (err) {
      setRunMessage(err instanceof Error ? err.message : 'Could not run this flow.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!flow || busy) return
    setBusy(true)
    try {
      if (flow.localOnly && flow.pendingAction === 'create') {
        await deleteLocalFlow(id).catch(() => {})
        await cancelPending('flow', id)
      } else {
        await saveLocalFlow(buildPendingFlowDelete(flow))
        await enqueuePending('flow', id, 'delete')
        nudgeSync()
      }
      api.close()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      dataSearchHit={`flow:${id}`}
      icon={<Workflow size={15} />}
      accent="#A855F7"
      title={flow?.name || 'Flow'}
      titleAccessory={flow ? <SyncStatusDot kind="flow" id={flow.id} /> : undefined}
      subtitle={
        flow
          ? `${flow.kind} · ${flow.stepCount} steps · v${flow.version}`
          : loading
            ? 'Loading...'
            : 'Not found'
      }
      onClose={() => api.close()}
      headerActions={
        flow ? (
          <>
            <button
              type="button"
              onClick={openSharePanel}
              disabled={busy}
              title={flow.isPublic ? 'Manage sharing' : 'Share flow'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                flow.isPublic
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/15 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
              }`}
            >
              {flow.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <button
              type="button"
              onClick={() => void runNow()}
              disabled={busy}
              title="Run now"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)] disabled:opacity-40"
            >
              <Play size={14} />
            </button>
            <button
              type="button"
              onClick={startEdit}
              disabled={editing}
              title="Edit flow"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)] disabled:opacity-40"
            >
              <Layers size={14} />
            </button>
            <ObjectOverflowButton
  kind="flow"
  id={flow.id}
  title={flow.name || 'Untitled'}
  workspaceId={flow.workspaceId ?? null}
  row={flow}
  onDelete={remove}
  disabled={busy}
/>
          </>
        ) : undefined
      }
      footer={
        editing ? (
          <div className="flex items-center justify-end gap-2">
            <SidebarGhostButton onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </SidebarGhostButton>
            <SidebarDoneButton
              onClick={() => void saveEdit()}
              busy={busy}
              disabled={!name.trim()}
              label="Save flow"
              accent="#A855F7"
            />
          </div>
        ) : flow ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-white">
              {saved ? 'Saved' : `Updated ${formatRelativeTime(flow.updatedAt)}`}
            </span>
            <span className="font-mono text-[10px] text-white">
              {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'}
            </span>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white">Loading flow...</p>
      ) : !flow ? (
        <p className="py-12 text-center text-xs text-white">This flow could not be found.</p>
      ) : editing ? (
        <div className="flex flex-col gap-4">
          <SidebarTitleField
            value={name}
            onChange={setName}
            maxLength={TITLE_LIMITS.flow}
            placeholder="Flow name"
            label="Name"
          />

          <SidebarCard className="flex flex-col gap-2">
            <SidebarLabel>Description</SidebarLabel>
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1 transition-colors focus-within:border-[#A855F7]/40">
              <MarkdownEditor
                value={description}
                onChange={setDescription}
                placeholder="What does this flow take care of?"
                minHeight={90}
              />
            </div>
          </SidebarCard>

          <FlowBuilder
            value={{ steps: builderSteps, triggers: builderTriggers }}
            onChange={(next) => {
              setBuilderSteps(next.steps)
              setBuilderTriggers(next.triggers)
              setBuilderIssues([])
            }}
            flowOptions={flowOptions}
            currentFlowId={flow.id}
            compact
          />
          {builderIssues.length > 0 && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-white">
              {builderIssues[0]}
            </p>
          )}

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
              Flow
            </p>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                flow.isPublic
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/10 text-white'
                  : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white'
              }`}
            >
              {flow.isPublic ? 'Published' : 'Private'}
            </span>
          </div>

          {flow.description ? (
            <MarkdownContent
              content={flow.description}
              className="text-sm leading-6 text-white"
            />
          ) : null}

          {runMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/10 px-3 py-2 text-xs text-white">
              <Zap size={13} />
              {runMessage}
            </div>
          )}

          <SidebarCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">Flow Status</h3>
                <p className="text-[11px] text-white">Sharing and visibility</p>
              </div>
              <button
                type="button"
                onClick={openSharePanel}
                disabled={busy}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                  flow.isPublic
                    ? 'border-[#A855F7]/30 bg-[#A855F7]/10 text-white hover:border-[#A855F7]/60'
                    : 'border-[var(--ob-border)] bg-[var(--ob-surface)] text-white hover:border-[var(--ob-border-strong)]'
                }`}
              >
                {flow.isPublic ? <GlobeLock size={12} /> : <Globe size={12} />}
                {flow.isPublic ? 'Manage sharing' : 'Share'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                {flow.kind}
              </span>
              <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                v{flow.version}
              </span>
              <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                {flow.installCount} installs
              </span>
            </div>
          </SidebarCard>

          <FlowRecipeSummary triggers={flow.triggers} steps={flow.steps} />

          <ObjectMetadataCard
            id={flow.id}
            workspaceId={flow.workspaceId ?? null}
            createdAt={flow.createdAt}
            updatedAt={flow.updatedAt}
          />
        </div>
      )}
    </SidebarFrame>
  )
}
