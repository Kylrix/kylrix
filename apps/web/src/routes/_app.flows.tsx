import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronRight, CloudOff, Download, Plus, Trash2, Workflow, Zap } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { FlowComposer } from '../components/flows/FlowComposer'
import { useObjectSidebar } from '../components/sidebar/ObjectSidebarProvider'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { formatRelativeTime } from '../lib/format'
import {
  deleteLocalFlow,
  listLocalFlows,
  saveLocalFlow,
} from '../lib/offline/flow-store'
import type { LocalFlow } from '../lib/offline/flow-store'
import { useOnlineTick } from '../lib/offline/online'
import { readCache, writeCache } from '../lib/offline/store'
import type { Flow } from '../server/flows'
import {
  createFlow,
  deleteFlow,
  installSharedFlow,
  listFlows,
  listInstalledFlowIds,
  listSharedFlows,
  setFlowPublic,
  uninstallSharedFlow,
  updateFlow,
} from '../server/flows'
import { getCurrentSession } from '../server/session'

export const Route = createFileRoute('/_app/flows')({
  head: () => ({ meta: [{ title: 'Flows · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    try {
      const [user, flows, installedIds, discover] = await Promise.all([
        getCurrentSession(),
        listFlows(),
        listInstalledFlowIds(),
        listSharedFlows(),
      ])
      return { signedIn: Boolean(user), flows, installedIds, discover, offline: false }
    } catch {
      return { signedIn: false, flows: [], installedIds: [], discover: [], offline: true }
    }
  },
  component: FlowsPage,
})

type FlowView = Flow & {
  localOnly?: boolean
  cachedOnly?: boolean
  installed?: boolean
  pendingAction?: 'create' | 'update'
}

function FlowsPage() {
  const { signedIn, flows, installedIds, discover, offline } = Route.useLoaderData()
  const search = Route.useSearch()
  const router = useRouter()
  const navigate = useNavigate()
  const { openDetail } = useObjectSidebar()
  const { open: openLogin } = useLoginDrawer()
  const { openMenu } = useContextMenu()
  const [localFlows, setLocalFlows] = useState<LocalFlow[]>([])
  const [cachedFlows, setCachedFlows] = useState<Flow[]>([])
  const [creating, setCreating] = useState(search.new === true)
  const [installBusyId, setInstallBusyId] = useState<string | null>(null)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
  const syncing = useRef(false)
  const onlineTick = useOnlineTick()

  useEffect(() => {
    if (search.new === true) setCreating(true)
  }, [search.new])

  const closeCreate = () => {
    setCreating(false)
    if (search.new) void navigate({ to: '/flows', search: {}, replace: true })
  }

  useEffect(() => {
    const state = { cancelled: false }
    void listLocalFlows().then((rows) => {
      if (!state.cancelled) setLocalFlows(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [])

  useEffect(() => {
    if (signedIn && !offline) void writeCache('flows', flows)
  }, [signedIn, offline, flows])

  useEffect(() => {
    if (signedIn && !offline) return
    const state = { cancelled: false }
    void readCache<Flow>('flows').then((rows) => {
      if (!state.cancelled) setCachedFlows(rows)
    })
    return () => {
      state.cancelled = true
    }
  }, [offline, signedIn])

  useEffect(() => {
    if (offline || !signedIn || localFlows.length === 0 || syncing.current) return
    syncing.current = true
    void (async () => {
      const pushed: string[] = []
      try {
        for (const flow of localFlows) {
          if (flow.pendingDelete) {
            if (flow.pendingAction !== 'create') {
              await deleteFlow({ data: { id: flow.id } })
            }
          } else if (flow.pendingAction === 'update') {
            if (flow.detailSteps || flow.detailTriggers) {
              await updateFlow({
                data: {
                  id: flow.id,
                  name: flow.name,
                  description: flow.description,
                  steps: flow.detailSteps ?? [],
                  triggers: flow.detailTriggers ?? [],
                },
              })
            }
            await setFlowPublic({ data: { id: flow.id, isPublic: flow.isPublic } })
          } else {
            await createFlow({
              data: {
                id: flow.id,
                name: flow.name,
                description: flow.description,
                kind: flow.kind,
              },
            })
            if (flow.detailSteps || flow.detailTriggers) {
              await updateFlow({
                data: {
                  id: flow.id,
                  steps: flow.detailSteps ?? [],
                  triggers: flow.detailTriggers ?? [],
                },
              })
            }
            await setFlowPublic({ data: { id: flow.id, isPublic: flow.isPublic } })
          }
          await deleteLocalFlow(flow.id)
          pushed.push(flow.id)
        }
        setLocalFlows((rows) => rows.filter((row) => !pushed.includes(row.id)))
        await router.invalidate()
      } catch {
        if (pushed.length > 0) {
          setLocalFlows((rows) => rows.filter((row) => !pushed.includes(row.id)))
        }
      } finally {
        syncing.current = false
      }
    })()
  }, [offline, signedIn, localFlows, router, onlineTick])

  const allFlows = useMemo<FlowView[]>(() => {
    const localById = new Map(localFlows.map((row) => [row.id, row]))
    const deletedIds = new Set(localFlows.filter((row) => row.pendingDelete).map((row) => row.id))
    const seen = new Set<string>()
    const merged: FlowView[] = []
    for (const flow of flows) {
      if (deletedIds.has(flow.id)) continue
      seen.add(flow.id)
      merged.push(localById.get(flow.id) ?? { ...flow, installed: installedIds.includes(flow.id) })
    }
    for (const flow of cachedFlows) {
      if (seen.has(flow.id) || deletedIds.has(flow.id)) continue
      seen.add(flow.id)
      merged.push(localById.get(flow.id) ?? { ...flow, cachedOnly: true })
    }
    for (const flow of localFlows) {
      if (seen.has(flow.id) || flow.pendingDelete) continue
      seen.add(flow.id)
      merged.push(flow)
    }
    return merged
  }, [flows, cachedFlows, localFlows])


  const flowShareUrl = (id: string) => `${window.location.origin}/flow/${id}`

  const buildFlowShareUpdate = (flow: FlowView, isPublic: boolean): LocalFlow => {
    const existing = flow as Partial<LocalFlow>
    return {
      ...flow,
      isPublic,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: existing.pendingAction === 'create' ? 'create' : 'update',
      detailSteps: existing.detailSteps,
      detailTriggers: existing.detailTriggers,
    }
  }

  const copyFlowLink = async (flow: FlowView) => {
    try {
      await navigator.clipboard.writeText(flowShareUrl(flow.id))
      setShareCopiedId(flow.id)
      window.setTimeout(() => {
        setShareCopiedId((current) => (current === flow.id ? null : current))
      }, 1600)
    } catch {
      /* clipboard unavailable */
    }
  }

  const toggleShare = async (flow: FlowView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    if (shareBusyId) return
    setShareBusyId(flow.id)
    try {
      const next = !flow.isPublic
      if (flow.localOnly || flow.cachedOnly) {
        const updated = buildFlowShareUpdate(flow, next)
        await saveLocalFlow(updated)
        setLocalFlows((rows) =>
          rows.some((row) => row.id === flow.id)
            ? rows.map((row) => (row.id === flow.id ? updated : row))
            : [updated, ...rows],
        )
      } else {
        try {
          await setFlowPublic({ data: { id: flow.id, isPublic: next } })
          await router.invalidate()
        } catch {
          const updated = buildFlowShareUpdate(flow, next)
          await saveLocalFlow(updated)
          setLocalFlows((rows) =>
            rows.some((row) => row.id === flow.id)
              ? rows.map((row) => (row.id === flow.id ? updated : row))
              : [updated, ...rows],
          )
        }
      }
      if (next) await copyFlowLink(flow)
    } finally {
      setShareBusyId(null)
    }
  }

  const remove = async (flow: FlowView) => {
    if (flow.localOnly && flow.pendingAction !== 'update') {
      await deleteLocalFlow(flow.id)
      setLocalFlows((rows) => rows.filter((row) => row.id !== flow.id))
      return
    }
    try {
      await deleteFlow({ data: { id: flow.id } })
      await router.invalidate()
    } catch {
      const existing = flow as Partial<LocalFlow>
      const pending: LocalFlow = {
        ...flow,
        updatedAt: new Date().toISOString(),
        localOnly: true,
        pendingDelete: true,
        detailSteps: existing.detailSteps,
        detailTriggers: existing.detailTriggers,
      }
      await saveLocalFlow(pending)
      setLocalFlows((rows) =>
        rows.some((row) => row.id === flow.id)
          ? rows.map((row) => (row.id === flow.id ? pending : row))
          : [pending, ...rows],
      )
    }
  }

  const showFlowMenu = (flow: FlowView) => {
    openMenu({
      title: `Flow: ${flow.name || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'flow',
        title: flow.name || 'Untitled',
        isPublic: flow.isPublic,
        onOpen: () => openDetail('flow', flow.id),
        onCopyText: () =>
          navigator.clipboard.writeText(
            flow.description ? `${flow.name}\n\n${flow.description}` : flow.name,
          ),
        onToggleShare: () => toggleShare(flow),
        onCopyLink: () => copyFlowLink(flow),
        onDelete: () => remove(flow),
      }),
    })
  }

  const refreshLocal = async () => {
    setLocalFlows(await listLocalFlows())
  }

  const toggleShared = async (flowId: string) => {
    if (installBusyId) return
    setInstallBusyId(flowId)
    try {
      if (installedIds.includes(flowId)) {
        await uninstallSharedFlow({ data: { id: flowId } })
      } else {
        await installSharedFlow({ data: { id: flowId } })
      }
      await router.invalidate()
    } catch {
      // Leave the state unchanged; the next action can retry.
    } finally {
      setInstallBusyId(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Flows"
        description="Automations that run the busywork while you do the real work."
        action={
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
          >
            <Plus size={16} strokeWidth={2.5} />
            New flow
          </button>
        }
      />

      {offline && (
        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-4 py-3 text-sm text-[var(--ob-text-muted)]">
          <CloudOff size={15} className="shrink-0 text-[var(--ob-text-subtle)]" />
          <span>You are offline. Showing flows saved on this device.</span>
        </div>
      )}

      {allFlows.length === 0 ? (
        <EmptyState
          icon={<Workflow size={22} />}
          title={!signedIn && !offline ? 'No flows on this device yet' : 'No flows yet'}
          description={
            !signedIn && !offline
              ? 'Flows you build are saved here first. Sign in later and they will follow you to every device.'
              : 'Write down the triggers and steps once, then reuse them whenever the work comes back.'
          }
          action={
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Create your first flow
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {allFlows.map((flow) => {
            const updated = formatRelativeTime(flow.updatedAt)
            return (
              <ContextMenuTarget
                key={flow.id}
                role="button"
                tabIndex={0}
                onMenu={() => showFlowMenu(flow)}
                onClick={() => openDetail('flow', flow.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    openDetail('flow', flow.id)
                  }
                }}
                className="ob-depth-card group flex h-full cursor-pointer flex-col rounded-2xl border border-white/12 bg-[#000000] p-4 text-left transition hover:-translate-y-0.5 hover:border-white/25"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/15 bg-[#161412] text-[#A855F7]">
                      <Zap size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">
                        {flow.name || 'Untitled flow'}
                      </p>
                      <span className="block truncate text-[11px] text-white/50">
                        {flow.kind || 'automation'}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <ShareStatusButton
                      isPublic={flow.isPublic}
                      accentColor="#A855F7"
                      busy={shareBusyId === flow.id}
                      copied={shareCopiedId === flow.id}
                      onClick={() => toggleShare(flow)}
                      label={flow.isPublic ? 'Stop sharing flow' : 'Share flow'}
                    />
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        flow.isPublic
                          ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                          : 'border-white/15 bg-white/5 text-white/50'
                      }`}
                    >
                      {flow.isPublic ? 'Public' : 'Private'}
                    </span>
                  </div>
                </div>
                {flow.description && (
                  <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-white/60">
                    {flow.description}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/60">
                    {flow.kind || 'automation'}
                  </span>
                  <span className="text-[10px] text-white/35">
                    {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'}
                  </span>
                  <span className="text-[10px] text-white/35">
                    {flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'}
                  </span>
                  {flow.installed && (
                    <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      Installed
                    </span>
                  )}
                  {flow.localOnly && (
                    <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/50">
                      {flow.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                    </span>
                  )}
                  {flow.cachedOnly && (
                    <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/50">
                      Saved copy
                    </span>
                  )}
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-white/50 transition group-hover:text-white">
                    Details <ChevronRight size={12} />
                  </span>
                  {updated && (
                    <span className="shrink-0 text-[10px] font-semibold text-white/35">
                      {updated}
                    </span>
                  )}
                </div>
              </ContextMenuTarget>
            )
          })}
        </div>
      )}

      {signedIn && !offline && discover.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Discover</h2>
          <p className="mt-1 text-sm text-[var(--ob-text-muted)]">
            Public flows shared by others. Install one to let it run here.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {discover.map((flow) => {
              const installed = installedIds.includes(flow.id)
              return (
                <div
                  key={flow.id}
                  className="group flex h-full flex-col rounded-2xl border border-white/12 bg-[#000000] p-4 transition hover:border-white/25"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/15 bg-[#161412] text-[#A855F7]">
                        <Zap size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {flow.name || 'Untitled flow'}
                        </p>
                        <span className="block truncate text-[11px] text-white/50">
                          {flow.kind || 'automation'}
                        </span>
                      </div>
                    </div>
                    {installed && (
                      <span className="shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                        Installed
                      </span>
                    )}
                  </div>
                  {flow.description && (
                    <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-white/60">
                      {flow.description}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/60">
                      {flow.kind || 'automation'}
                    </span>
                    <span className="text-[10px] text-white/35">
                      {flow.installCount} {flow.installCount === 1 ? 'install' : 'installs'}
                    </span>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-white/50">
                      Details <ChevronRight size={12} />
                    </span>
                    <button
                      type="button"
                      disabled={installBusyId === flow.id}
                      onClick={() => void toggleShared(flow.id)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                        installed
                          ? 'border-white/15 bg-white/5 text-white/70 hover:bg-white/10'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                      }`}
                    >
                      {installed ? (
                        <>
                          <Trash2 size={12} /> Remove
                        </>
                      ) : (
                        <>
                          <Download size={12} /> Install
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <FlowComposer
        open={creating}
        onClose={closeCreate}
        signedIn={signedIn && !offline}
        onSaved={() => void refreshLocal()}
      />
    </>
  )
}
