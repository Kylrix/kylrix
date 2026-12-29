import { staticPageHead } from '../lib/site-meta'
import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronRight, Download, Plus, Trash2, Workflow, Zap } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { ObjectCrudSidebar } from '../components/sidebar/ObjectCrudSidebar'
import { FlowTemplateGallery } from '../components/flows/FlowBuilder'
import type { FlowTemplate } from '../lib/flows/flow-catalog'
import { useObjectSidebar } from '../components/sidebar/object-sidebar-context'
import { useLoginDrawer } from '../components/auth/LoginDrawerProvider'
import { useContextMenu } from '../components/context-menu/ContextMenuProvider'
import { buildObjectMenuItems } from '../components/context-menu/ObjectMenu'
import { useWorkspaceMove } from '../components/context-menu/WorkspaceMoveMenu'
import { ContextMenuTarget } from '../components/context-menu/ContextMenuTarget'
import { ShareStatusButton } from '../components/share/ShareStatusButton'
import { useShareSidebar } from '../components/share/ShareSidebarProvider'
import { SyncStatusDot } from '../components/common/SyncStatusDot'
import { formatRelativeTime } from '../lib/format'
import { deleteLocalFlow, saveLocalFlow } from '../lib/offline/flow-store'
import { capturePendingPatch } from '../lib/offline/pending-patch'
import type { LocalFlow } from '../lib/offline/flow-store'
import type { Flow } from '../server/flows'
import {
  installSharedFlow,
  listFlows,
  listInstalledFlowIds,
  listSharedFlows,
  uninstallSharedFlow,
} from '../server/flows'
import { cancelPending, enqueuePending } from '../lib/local-first/queue'
import { useCachedRows, useLocalRows } from '../lib/local-first/hooks'
import { useLocalFirstCollection } from '../lib/local-first/collection'
import { useShellSession } from '../components/shell/ShellSessionProvider'
import { getShellState } from '../lib/local-first/shell-store'
import { mergeLocalRows } from '../lib/local-first/merge'
import { nudgeSync } from '../lib/local-first/sync'
import { getCurrentSession } from '../server/session'
import {
  getStoredActiveWorkspaceId,
  itemMatchesWorkspaceScope,
  useWorkspace,
  workspaceScopeId,
} from '../components/workspace/WorkspaceProvider'

export const Route = createFileRoute('/_app/flows')({
  head: () => staticPageHead('flows'),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    if (typeof window !== 'undefined') {
      const snapshot = getShellState()
      return {
        signedIn: Boolean(snapshot?.user),
        flows: [] as Flow[],
        installedIds: [] as string[],
        discover: [] as Flow[],
        offline: false,
        fromServer: false,
      }
    }
    try {
      const [user, flows, installedIds, discover] = await Promise.all([
        getCurrentSession(),
        listFlows(),
        listInstalledFlowIds(),
        listSharedFlows(),
      ])
      return { signedIn: Boolean(user), flows, installedIds, discover, offline: false, fromServer: true }
    } catch {
      return {
        signedIn: false,
        flows: [] as Flow[],
        installedIds: [] as string[],
        discover: [] as Flow[],
        offline: true,
        fromServer: false,
      }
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
  const loaderData = Route.useLoaderData()
  const shell = useShellSession()
  const signedIn = Boolean(shell.user)
  const { active } = useWorkspace()
  const storedWorkspaceId = getStoredActiveWorkspaceId()
  const activeWorkspaceId = active ? workspaceScopeId(active) : storedWorkspaceId
  const flowsCollection = useLocalFirstCollection<Flow>({
    cacheName: 'flows',
    initialRows: loaderData.flows,
    initialFromServer: loaderData.fromServer,
    initialOffline: loaderData.offline,
    enabled: signedIn,
    fetchRemote: () => listFlows(),
    revalidateKey: activeWorkspaceId ?? 'personal',
    hasScopedRows: (rows) =>
      rows.some((flow) =>
        itemMatchesWorkspaceScope(active, storedWorkspaceId, flow.workspaceId, flow.ownerId),
      ),
  })
  const installedCollection = useLocalFirstCollection<string>({
    cacheName: 'flow-installed-ids',
    initialRows: loaderData.installedIds,
    initialFromServer: loaderData.fromServer,
    enabled: signedIn,
    fetchRemote: () => listInstalledFlowIds(),
  })
  const discoverCollection = useLocalFirstCollection<Flow>({
    cacheName: 'discover-flows',
    initialRows: loaderData.discover,
    initialFromServer: loaderData.fromServer,
    enabled: signedIn,
    fetchRemote: () => listSharedFlows(),
  })
  const { rows: flows, offline } = flowsCollection
  const { rows: installedIds } = installedCollection
  const { rows: discover } = discoverCollection
  const search = Route.useSearch()
  const navigate = useNavigate()
  const { openDetail, openCollaboratorKeys, confirmDelete } = useObjectSidebar()
  const { open: openLogin } = useLoginDrawer()
  const { openShare } = useShareSidebar()
  const { openMenu } = useContextMenu()
  const getMoveItems = useWorkspaceMove()
  const cachedFlows = useCachedRows<Flow>('flows')
  const [creating, setCreating] = useState(search.new === true)
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [installBusyId, setInstallBusyId] = useState<string | null>(null)
  const { rows: localFlows } = useLocalRows<LocalFlow>('flow')

  useEffect(() => {
    if (search.new === true) setCreating(true)
  }, [search.new])

  const closeCreate = () => {
    setCreating(false)
    setTemplateId(null)
    if (search.new) void navigate({ to: '/flows', search: {}, replace: true })
  }

  const startFromTemplate = (template: FlowTemplate) => {
    setTemplateId(template.id)
    setCreating(true)
  }

  const startBlank = () => {
    setTemplateId(null)
    setCreating(true)
  }

  const allFlows = useMemo<FlowView[]>(
    () =>
      (mergeLocalRows<Flow>(flows, cachedFlows, localFlows) as FlowView[]).map((flow) => ({
        ...flow,
        installed: installedIds.includes(flow.id),
      })),
    [flows, cachedFlows, localFlows, installedIds],
  )

  const scopedFlows = useMemo(
    () =>
      allFlows
        .filter((flow) =>
          itemMatchesWorkspaceScope(active, storedWorkspaceId, flow.workspaceId, flow.ownerId),
        )
        .sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))),
    [allFlows, active, storedWorkspaceId],
  )

  const flowShareUrl = (id: string) => `${window.location.origin}/flow/${id}`

  const buildFlowShareUpdate = (flow: FlowView, isPublic: boolean): LocalFlow => {
    const existing = flow as Partial<LocalFlow>
    const sharePatch = capturePendingPatch(flow, { isPublic, isGuest: isPublic })
    return {
      ...flow,
      isPublic,
      isGuest: isPublic,
      updatedAt: new Date().toISOString(),
      localOnly: true,
      pendingAction: existing.pendingAction === 'create' ? 'create' : 'update',
      detailSteps: existing.detailSteps,
      detailTriggers: existing.detailTriggers,
      shareChanged: true,
      ...sharePatch,
    }
  }

  const setFlowPublic = async (flow: FlowView, next: boolean): Promise<string | null> => {
    const updated = buildFlowShareUpdate(flow, next)
    await saveLocalFlow(updated)
    await enqueuePending('flow', flow.id, 'upsert')
    nudgeSync()
    return next ? flowShareUrl(flow.id) : null
  }

  const shareFlow = (flow: FlowView) => {
    if (!signedIn) {
      openLogin()
      return
    }
    const title = flow.name || 'Untitled'
    openShare({
      resourceType: 'flow',
      resourceId: flow.id,
      title,
      isPublic: flow.isPublic,
      accentColor: '#A855F7',
      description: 'Share this flow with a public link. Stop sharing anytime from this panel.',
      getShareUrl: async () => (flow.isPublic ? flowShareUrl(flow.id) : setFlowPublic(flow, true)),
      enableShare: () => setFlowPublic(flow, true),
      disableShare: async () => {
        await setFlowPublic(flow, false)
      },
    })
  }

  const remove = async (flow: FlowView) => {
    if (!flow.cachedOnly && flow.localOnly && flow.pendingAction === 'create') {
      await deleteLocalFlow(flow.id)
      await cancelPending('flow', flow.id)
      return
    }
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
    await enqueuePending('flow', flow.id, 'delete')
    nudgeSync()
  }

  const showFlowMenu = (flow: FlowView) => {
    openMenu({
      title: `Flow: ${flow.name || 'Untitled'}`,
      items: buildObjectMenuItems({
        kind: 'flow',
        title: flow.name || 'Untitled',
        moveItems: getMoveItems({
          kind: 'flow',
          id: flow.id,
          title: flow.name || 'Untitled',
          row: flow,
          sourceWorkspaceId: flow.workspaceId ?? null,
        }),
        isPublic: flow.isPublic,
        onOpen: () => openDetail('flow', flow.id),
        onCollaboratorKeys: () =>
          openCollaboratorKeys('flow', flow.id, flow.name || 'Untitled'),
        onCopyText: () =>
          navigator.clipboard.writeText(
            flow.description ? `${flow.name}\n\n${flow.description}` : flow.name,
          ),
        onToggleShare: () => shareFlow(flow),
        onDelete: () => confirmDelete({ kind: 'flow', id: flow.id, title: flow.name || 'Untitled', onConfirm: () => remove(flow) }),
      }),
    })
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
      installedCollection.refresh(true)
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
            onClick={startBlank}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-colors hover:bg-[var(--ob-primary-dark)]"
          >
            <Plus size={16} strokeWidth={2.5} />
            New flow
          </button>
        }
      />

      {scopedFlows.length === 0 ? (
        <EmptyState
          icon={<Workflow size={22} />}
          title="No flows yet"
          description="Write down the triggers and steps once, then reuse them whenever the work comes back."
          action={
            <button
              type="button"
              onClick={startBlank}
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Create your first flow
            </button>
          }
        />
      ) : (
        <div className={`flex flex-wrap gap-4 ${scopedFlows.length === 1 ? 'justify-center' : 'justify-start'}`}>
          {scopedFlows.map((flow) => {
            const updated = formatRelativeTime(flow.updatedAt)
            return (
              <div
                key={flow.id}
                className="w-full md:w-[calc((100%-1rem)/2)] xl:w-[calc((100%-2rem)/3)]"
              >
                <ContextMenuTarget
                  data-search-hit={`flow:${flow.id}`}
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
                className="ob-depth-card group flex h-full cursor-pointer flex-col rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 text-left transition hover:-translate-y-0.5 hover:border-[var(--ob-border-strong)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
                      <Zap size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="font-display min-w-0 truncate text-sm font-bold text-white">
                          {flow.name || 'Untitled flow'}
                        </p>
                        <SyncStatusDot kind="flow" id={flow.id} />
                      </div>
                      <span className="block truncate text-[11px] text-white">
                        {flow.kind || 'automation'}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <ShareStatusButton
                      isPublic={flow.isPublic}
                      accentColor="#A855F7"
                      onClick={() => shareFlow(flow)}
                      label={flow.isPublic ? 'Manage sharing' : 'Share flow'}
                    />
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        flow.isPublic
                          ? 'border-emerald-500/25 bg-emerald-500/10 text-white'
                          : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white'
                      }`}
                    >
                      {flow.isPublic ? 'Public' : 'Private'}
                    </span>
                  </div>
                </div>
                {flow.description && (
                  <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-white">
                    {flow.description}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 text-[10px] font-bold text-white">
                    {flow.kind || 'automation'}
                  </span>
                  <span className="text-[10px] text-white">
                    {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'}
                  </span>
                  <span className="text-[10px] text-white">
                    {flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'}
                  </span>
                  {flow.installed && (
                    <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-white">
                      Installed
                    </span>
                  )}
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-white transition group-hover:text-white">
                    Details <ChevronRight size={12} />
                  </span>
                  {updated && (
                    <span className="shrink-0 text-[10px] font-semibold text-white">
                      {updated}
                    </span>
                  )}
                </div>
                </ContextMenuTarget>
              </div>
            )
          })}
        </div>
      )}

      {scopedFlows.length < 4 && (
        <div className="mt-8 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4">
          <FlowTemplateGallery
            onUse={startFromTemplate}
            limit={4}
            title={scopedFlows.length === 0 ? 'Start from a template' : 'Need another flow?'}
            description={
              scopedFlows.length === 0
                ? 'Pick a ready-made recipe, or build one with the AI assist.'
                : 'Copy a recipe and tweak it in seconds.'
            }
          />
        </div>
      )}

      {signedIn && !offline && discover.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">Discover</h2>
          <p className="mt-1 text-sm text-white">
            Public flows shared by others. Install one to let it run here.
          </p>
          <div className={`mt-3 flex flex-wrap gap-4 ${discover.length === 1 ? 'justify-center' : 'justify-start'}`}>
            {discover.map((flow) => {
              const installed = installedIds.includes(flow.id)
              return (
                <div
                  key={flow.id}
                  className="w-full md:w-[calc((100%-1rem)/2)] xl:w-[calc((100%-2rem)/3)]"
                >
                  <div className="group flex h-full flex-col rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition hover:border-[var(--ob-border-strong)]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white">
                        <Zap size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-display truncate text-sm font-bold text-white">
                          {flow.name || 'Untitled flow'}
                        </p>
                        <span className="block truncate text-[11px] text-white">
                          {flow.kind || 'automation'}
                        </span>
                      </div>
                    </div>
                    {installed && (
                      <span className="shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-white">
                        Installed
                      </span>
                    )}
                  </div>
                  {flow.description && (
                    <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-white">
                      {flow.description}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2 py-0.5 text-[10px] font-bold text-white">
                      {flow.kind || 'automation'}
                    </span>
                    <span className="text-[10px] text-white">
                      {flow.installCount} {flow.installCount === 1 ? 'install' : 'installs'}
                    </span>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-white">
                      Details <ChevronRight size={12} />
                    </span>
                    <button
                      type="button"
                      disabled={installBusyId === flow.id}
                      onClick={() => void toggleShared(flow.id)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                        installed
                          ? 'border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white hover:border-[var(--ob-border-strong)]'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-white hover:bg-emerald-500/20'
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
                </div>
              )
            })}
          </div>
        </section>
      )}

      <ObjectCrudSidebar mode="create" kind="flow" open={creating} onClose={closeCreate} templateId={templateId} />
    </>
  )
}
