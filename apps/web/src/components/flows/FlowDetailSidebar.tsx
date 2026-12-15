import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Globe,
  GlobeLock,
  Layers,
  Play,
  Plus,
  Trash2,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { MarkdownContent } from '../markdown/MarkdownContent'
import { MarkdownEditor } from '../markdown/MarkdownEditor'
import {
  SidebarCard,
  SidebarDoneButton,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SIDEBAR_INPUT,
} from '../sidebar/SidebarChrome'
import { formatRelativeTime } from '../../lib/format'
import type { Flow, FlowDetail, FlowStep } from '../../server/flows'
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
import { useLiveObjectRow } from '../../lib/local-first/hooks'

type FlowView = FlowDetail & { localOnly?: boolean; pendingAction?: 'create' | 'update' }
type DraftStep = { id: string; title: string; detail: string }

function draftFrom(steps: FlowStep[]): DraftStep[] {
  return steps.map((step) => ({
    id: crypto.randomUUID(),
    title: step.title,
    detail: step.detail,
  }))
}

function plainFrom(steps: DraftStep[]): FlowStep[] {
  return steps
    .map((step) => ({ title: step.title.trim(), detail: step.detail.trim() }))
    .filter((step) => step.title || step.detail)
}

function flowViewFromLocal(local: LocalFlow): FlowView {
  const base: FlowDetail = {
    id: local.id,
    workflowId: local.workflowId,
    name: local.name,
    description: local.description,
    kind: local.kind,
    isPublic: local.isPublic,
    reviewStatus: local.reviewStatus,
    stepCount: local.stepCount,
    triggerCount: local.triggerCount,
    installCount: local.installCount,
    version: local.version,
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
  const initialDetail = readCacheSync<FlowDetail>(`flow:${id}`)?.items.find((row) => row.id === id) ?? null
  const initialListHit = readCacheSync<Flow>('flows')?.items.find((row) => row.id === id) ?? null
  const initialCached =
    initialDetail ??
    (initialListHit ? ({ ...initialListHit, steps: [], triggers: [], isOwner: false }) : null)
  const [flow, setFlow] = useState<FlowView | null>(initialCached)
  const [loading, setLoading] = useState(!initialCached)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [runMessage, setRunMessage] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [steps, setSteps] = useState<DraftStep[]>([])
  const [triggers, setTriggers] = useState<DraftStep[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
          isPublic: local.isPublic,
          reviewStatus: local.reviewStatus,
          stepCount: local.stepCount,
          triggerCount: local.triggerCount,
          installCount: local.installCount,
          version: local.version,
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
    setSteps(draftFrom(flow.steps))
    setTriggers(draftFrom(flow.triggers))
    setEditing(true)
    setRunMessage(null)
    setError(null)
  }

  const patchLocal = async (
    patch: Partial<Pick<Flow, 'name' | 'description' | 'isPublic'>> & {
      steps?: FlowStep[]
      triggers?: FlowStep[]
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
    const nextSteps = plainFrom(steps)
    const nextTriggers = plainFrom(triggers)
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

  const togglePublic = async () => {
    if (!flow || busy) return
    const next = !flow.isPublic
    setBusy(true)
    try {
      await patchLocal({ isPublic: next })
    } finally {
      setBusy(false)
    }
  }

  const copyShareUrl = async () => {
    if (!flow) return
    const url = `${window.location.origin}/flow/${flow.id}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('Copy flow link', url)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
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

  const addRow = (target: 'steps' | 'triggers') => {
    const row: DraftStep = { id: crypto.randomUUID(), title: '', detail: '' }
    if (target === 'steps') setSteps((prev) => [...prev, row])
    else setTriggers((prev) => [...prev, row])
  }

  const updateRow = (
    target: 'steps' | 'triggers',
    rowId: string,
    patch: Partial<DraftStep>,
  ) => {
    const updater = (prev: DraftStep[]) =>
      prev.map((row) => (row.id === rowId ? { ...row, ...patch } : row))
    if (target === 'steps') setSteps(updater)
    else setTriggers(updater)
  }

  const removeRow = (target: 'steps' | 'triggers', rowId: string) => {
    const updater = (prev: DraftStep[]) => prev.filter((row) => row.id !== rowId)
    if (target === 'steps') setSteps(updater)
    else setTriggers(updater)
  }

  const renderStepRows = (
    target: 'steps' | 'triggers',
    rows: DraftStep[],
    placeholder: string,
  ) => (
    <div className="flex flex-col gap-2">
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 py-5 text-center text-xs text-white/35">
          No {target} yet.
        </p>
      ) : (
        rows.map((row, index) => (
          <div
            key={row.id}
            className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0A0908] p-2.5"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-[#C084FC]">
                {index + 1}
              </span>
              <input
                value={row.title}
                onChange={(event) => updateRow(target, row.id, { title: event.target.value })}
                placeholder={placeholder}
                className={`${SIDEBAR_INPUT} min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={() => removeRow(target, row.id)}
                className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-red-400"
                aria-label={`Remove ${target} row`}
              >
                <X size={14} />
              </button>
            </div>
            <div className="ml-8">
              <MarkdownEditor
                value={row.detail}
                onChange={(next) => updateRow(target, row.id, { detail: next })}
                placeholder="Details"
                minHeight={64}
                className="text-xs leading-5"
              />
            </div>
          </div>
        ))
      )}
    </div>
  )

  return (
    <SidebarFrame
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
      onBack={() => api.close()}
      headerActions={
        flow ? (
          <>
            <button
              type="button"
              onClick={() => void togglePublic()}
              disabled={busy}
              title={flow.isPublic ? 'Unpublish flow' : 'Publish flow'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all disabled:opacity-40 ${
                flow.isPublic
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/15 text-[#C084FC]'
                  : 'border-white/10 bg-[#0A0908] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {flow.isPublic ? <GlobeLock size={14} /> : <Globe size={14} />}
            </button>
            <button
              type="button"
              onClick={() => void copyShareUrl()}
              title="Copy share link"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white"
            >
              {copied ? <Check size={14} className="text-[#34D399]" /> : <Copy size={14} />}
            </button>
            <button
              type="button"
              onClick={() => void runNow()}
              disabled={busy}
              title="Run now"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white disabled:opacity-40"
            >
              <Play size={14} />
            </button>
            <button
              type="button"
              onClick={startEdit}
              disabled={editing}
              title="Edit flow"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#0A0908] text-white/60 transition-all hover:border-white/20 hover:text-white disabled:opacity-40"
            >
              <Layers size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true)
                  return
                }
                void remove()
              }}
              disabled={busy}
              title={confirmDelete ? 'Click again to delete' : 'Move to trash'}
              className={`flex h-8 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-400 transition-all hover:bg-red-500/20 disabled:opacity-40 ${
                confirmDelete ? 'px-2 text-[11px] font-bold' : 'w-8'
              }`}
            >
              {confirmDelete ? 'Trash?' : <Trash2 size={14} />}
            </button>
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
            <span className="font-mono text-[10px] text-white/35">
              {saved ? 'Saved' : `Updated ${formatRelativeTime(flow.updatedAt)}`}
            </span>
            <SidebarGhostButton onClick={() => api.close()}>Close</SidebarGhostButton>
          </div>
        ) : undefined
      }
    >
      {loading ? (
        <p className="py-12 text-center text-xs text-white/35">Loading flow...</p>
      ) : !flow ? (
        <p className="py-12 text-center text-xs text-white/35">This flow could not be found.</p>
      ) : editing ? (
        <div className="flex flex-col gap-3">
          <SidebarCard className="flex flex-col gap-3">
            <SidebarLabel>Name</SidebarLabel>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Flow name"
              maxLength={200}
              className={SIDEBAR_INPUT}
            />
            <SidebarLabel>Description</SidebarLabel>
            <div className="rounded-xl border border-white/10 bg-[#0A0908] px-3 py-1 transition-colors focus-within:border-[#A855F7]/40">
              <MarkdownEditor
                value={description}
                onChange={setDescription}
                placeholder="What does this flow take care of?"
                minHeight={90}
              />
            </div>
          </SidebarCard>

          <SidebarCard className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <SidebarLabel>Triggers</SidebarLabel>
              <button
                type="button"
                onClick={() => addRow('triggers')}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-bold text-white/60 hover:bg-white/[0.06] hover:text-white"
              >
                <Plus size={12} /> Add trigger
              </button>
            </div>
            {renderStepRows('triggers', triggers, 'When should this run?')}
          </SidebarCard>

          <SidebarCard className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <SidebarLabel>Steps</SidebarLabel>
              <button
                type="button"
                onClick={() => addRow('steps')}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-bold text-white/60 hover:bg-white/[0.06] hover:text-white"
              >
                <Plus size={12} /> Add step
              </button>
            </div>
            {renderStepRows('steps', steps, 'What happens?')}
          </SidebarCard>

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-mono font-bold tracking-widest text-white/40 uppercase">
              Flow
            </p>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                flow.isPublic
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/10 text-[#C084FC]'
                  : 'border-white/15 text-white/45'
              }`}
            >
              {flow.isPublic ? 'Published' : 'Private'}
            </span>
          </div>

          {flow.description ? (
            <MarkdownContent
              content={flow.description}
              className="text-sm leading-6 text-white/60"
            />
          ) : null}

          {runMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/10 px-3 py-2 text-xs text-[#4ADE80]">
              <Zap size={13} />
              {runMessage}
            </div>
          )}

          <SidebarCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">Flow Status</h3>
                <p className="text-[11px] text-white/40">Sharing and visibility</p>
              </div>
              <button
                type="button"
                onClick={() => void togglePublic()}
                disabled={busy}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                  flow.isPublic
                    ? 'border-[#A855F7]/30 bg-[#A855F7]/10 text-[#C084FC] hover:bg-[#A855F7]/20'
                    : 'border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                }`}
              >
                {flow.isPublic ? <GlobeLock size={12} /> : <Globe size={12} />}
                {flow.isPublic ? 'Unpublish' : 'Publish'}
              </button>
            </div>
            {flow.isPublic && (
              <button
                type="button"
                onClick={() => void copyShareUrl()}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0A0908] px-3 py-2 text-left text-xs text-white/55 hover:text-white"
              >
                <span className="truncate font-mono text-[11px]">/flow/{flow.id}</span>
                {copied ? (
                  <Check size={13} className="shrink-0 text-[#34D399]" />
                ) : (
                  <Copy size={13} className="shrink-0" />
                )}
              </button>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-white/45">
                {flow.kind}
              </span>
              <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-white/45">
                v{flow.version}
              </span>
              <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-white/45">
                {flow.installCount} installs
              </span>
            </div>
          </SidebarCard>

          <section className="flex flex-col gap-2">
            <SidebarLabel>Triggers</SidebarLabel>
            {flow.triggers.length === 0 ? (
              <p className="rounded-[18px] border border-dashed border-white/10 py-5 text-center text-xs text-white/35">
                No triggers set.
              </p>
            ) : (
              flow.triggers.map((step, index) => (
                <div
                  key={`${step.title}-${index}`}
                  className="rounded-[18px] border border-white/[0.05] bg-[#0A0908] p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-[#C084FC]">
                      {index + 1}
                    </span>
                    <p className="text-sm font-bold text-white">{step.title || 'Trigger'}</p>
                  </div>
                  {step.detail && (
                    <p className="mt-1.5 pl-7 text-xs leading-5 text-white/50">{step.detail}</p>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="flex flex-col gap-2">
            <SidebarLabel>Steps</SidebarLabel>
            {flow.steps.length === 0 ? (
              <p className="rounded-[18px] border border-dashed border-white/10 py-5 text-center text-xs text-white/35">
                No steps yet. Edit this flow to add some.
              </p>
            ) : (
              flow.steps.map((step, index) => (
                <div
                  key={`${step.title}-${index}`}
                  className="rounded-[18px] border border-white/[0.05] bg-[#0A0908] p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#A855F7]/30 bg-[#A855F7]/15 font-mono text-[10px] font-bold text-[#C084FC]">
                      {index + 1}
                    </span>
                    <p className="text-sm font-bold text-white">{step.title || 'Step'}</p>
                  </div>
                  {step.detail && (
                    <p className="mt-1.5 pl-7 text-xs leading-5 text-white/50">{step.detail}</p>
                  )}
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </SidebarFrame>
  )
}
