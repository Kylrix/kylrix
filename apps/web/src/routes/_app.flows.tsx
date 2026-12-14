import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { CloudOff, Plus, Workflow } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { Panel } from '../components/shell/Panel'
import { formatRelativeTime } from '../lib/format'
import {
  buildLocalFlow,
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

const FLOW_KINDS = ['automation', 'agent', 'template'] as const

export const Route = createFileRoute('/_app/flows')({
  head: () => ({ meta: [{ title: 'Flows · Kylrix' }] }),
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({
    new:
      search.new === true || search.new === '1' || search.new === 'true' ? true : undefined,
  }),
  loader: async () => {
    try {
      const user = await getCurrentSession()
      const flows = user ? await listFlows() : []
      const installedIds = user ? await listInstalledFlowIds() : []
      const discover = user ? await listSharedFlows() : []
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
  const [localFlows, setLocalFlows] = useState<LocalFlow[]>([])
  const [cachedFlows, setCachedFlows] = useState<Flow[]>([])
  const [creating, setCreating] = useState(search.new === true)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<(typeof FLOW_KINDS)[number]>('automation')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [installBusyId, setInstallBusyId] = useState<string | null>(null)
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
            await updateFlow({
              data: {
                id: flow.id,
                name: flow.name,
                description: flow.description,
                steps: flow.detailSteps ?? [],
                triggers: flow.detailTriggers ?? [],
              },
            })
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

  const refreshLocal = async () => {
    setLocalFlows(await listLocalFlows())
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (signedIn && !offline) {
        const { id } = await createFlow({ data: { name, description, kind } })
        setCreating(false)
        setName('')
        setDescription('')
        setKind('automation')
        await router.invalidate()
        await navigate({ to: '/flows/$id', params: { id } })
        return
      }
      const local = buildLocalFlow({ name, description, kind })
      await saveLocalFlow(local)
      await refreshLocal()
      closeCreate()
      setName('')
      setDescription('')
      setKind('automation')
    } catch {
      const local = buildLocalFlow({ name, description, kind })
      await saveLocalFlow(local)
      await refreshLocal()
      closeCreate()
      setName('')
      setDescription('')
      setKind('automation')
    } finally {
      setBusy(false)
    }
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
        <div className="grid gap-3 sm:grid-cols-2">
          {allFlows.map((flow) => {
            const cardClass =
              'flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4 transition-colors hover:border-[var(--ob-primary)]/50'
            const body = (
              <>
                <h3 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                  {flow.name || 'Untitled flow'}
                </h3>
                {flow.description && (
                  <p className="line-clamp-2 text-sm text-[var(--ob-text-muted)]">
                    {flow.description}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ob-text-subtle)]">
                    {flow.kind}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${
                      flow.isPublic
                        ? 'border-[var(--ob-success)] text-[var(--ob-success)]'
                        : 'border-[var(--ob-border)] text-[var(--ob-text-muted)]'
                    }`}
                  >
                    {flow.isPublic ? 'Public' : 'Private'}
                  </span>
                  {flow.installed && (
                    <span className="rounded-full border border-[var(--ob-primary)]/50 px-2 py-0.5 text-[10px] font-medium text-[var(--ob-primary)]">
                      Installed
                    </span>
                  )}
                  <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    {flow.stepCount} {flow.stepCount === 1 ? 'step' : 'steps'}
                  </span>
                  <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                    {flow.triggerCount} {flow.triggerCount === 1 ? 'trigger' : 'triggers'}
                  </span>
                  {flow.localOnly && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      {flow.pendingAction === 'update' ? 'Waiting to sync' : 'On this device'}
                    </span>
                  )}
                  {flow.cachedOnly && (
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      Saved copy
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-[var(--ob-text-subtle)]">
                    {formatRelativeTime(flow.updatedAt)}
                  </span>
                </div>
              </>
            )
            if (flow.localOnly && flow.pendingAction !== 'update') {
              return (
                <div key={flow.id} className={cardClass}>
                  {body}
                </div>
              )
            }
            return (
              <Link key={flow.id} to="/flows/$id" params={{ id: flow.id }} className={cardClass}>
                {body}
              </Link>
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
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {discover.map((flow) => {
              const installed = installedIds.includes(flow.id)
              return (
                <div
                  key={flow.id}
                  className="flex flex-col gap-2 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-4"
                >
                  <h3 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                    {flow.name || 'Untitled flow'}
                  </h3>
                  {flow.description && (
                    <p className="line-clamp-2 text-sm text-[var(--ob-text-muted)]">
                      {flow.description}
                    </p>
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ob-text-subtle)]">
                      {flow.kind}
                    </span>
                    <span className="rounded-full border border-[var(--ob-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--ob-text-subtle)]">
                      {flow.installCount} {flow.installCount === 1 ? 'install' : 'installs'}
                    </span>
                    <button
                      type="button"
                      disabled={installBusyId === flow.id}
                      onClick={() => void toggleShared(flow.id)}
                      className={`ml-auto rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                        installed
                          ? 'border-[var(--ob-primary)]/50 text-[var(--ob-primary)]'
                          : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]'
                      }`}
                    >
                      {installed ? 'Installed' : 'Install'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <Panel
        open={creating}
        onClose={() => {
          if (!busy) closeCreate()
        }}
        title="New flow"
        width={440}
      >
          <form onSubmit={submit} className="flex flex-col p-4">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Weekly project review"
              autoFocus
              maxLength={200}
              className="w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text-strong)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="What does this flow take care of?"
              className="mt-2 w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-2.5 text-sm text-[var(--ob-text)] outline-none placeholder:text-[var(--ob-text-subtle)] focus:border-[var(--ob-primary)]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FLOW_KINDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(value)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    kind === value
                      ? 'border-[var(--ob-primary)] bg-[var(--ob-chip)] text-[var(--ob-text-strong)]'
                      : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:bg-[var(--ob-hover)]'
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
            {error && <p className="mt-2 text-xs text-[var(--ob-danger)]">{error}</p>}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeCreate}
                disabled={busy}
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Creating…' : 'Create flow'}
              </button>
            </div>
          </form>
      </Panel>
    </>
  )
}
