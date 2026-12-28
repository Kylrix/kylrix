import { ulid } from '@kylrix/protocol'
import type { Flow, FlowDetail, FlowStep } from '../../server/flows'
import { createLocalStore } from './store'
import { capturePendingPatch, pendingBaseOf } from './pending-patch'
import { recordObjectHistory } from './object-history'

export type LocalFlow = Flow & {
  localOnly?: boolean
  pendingAction?: 'create' | 'update'
  pendingDelete?: boolean
  shareChanged?: boolean
  detailSteps?: FlowStep[]
  detailTriggers?: FlowStep[]
  pendingBaseUpdatedAt?: string | null
  pendingPatch?: Record<string, unknown> | null
}

const store = createLocalStore<LocalFlow>('flows')

export async function listLocalFlows(): Promise<LocalFlow[]> {
  const rows = await store.list()
  return rows.sort((a, b) => ((a.updatedAt ?? '') < (b.updatedAt ?? '') ? 1 : -1))
}

export async function getLocalFlow(id: string): Promise<LocalFlow | null> {
  const rows = await store.list()
  return rows.find((row) => row.id === id) ?? null
}

export async function saveLocalFlow(flow: LocalFlow): Promise<void> {
  await store.save(flow)
}

export async function deleteLocalFlow(id: string): Promise<void> {
  await store.remove(id)
}

export async function restoreLocalFlow(id: string): Promise<void> {
  const row = await getLocalFlow(id)
  if (!row?.pendingDelete) return
  await store.save({ ...row, pendingDelete: undefined })
}

export function buildLocalFlow(input: {
  id?: string
  name: string
  description?: string
  kind: string
  workspaceId?: string | null
}): LocalFlow {
  const now = new Date().toISOString()
  const id = input.id?.trim() || ulid()
  return {
    id,
    workflowId: id,
    name: input.name.trim().slice(0, 200) || 'Untitled flow',
    description: String(input.description ?? '').slice(0, 20_000),
    kind: input.kind,
    workspaceId: input.workspaceId ?? null,
    isPublic: false,
    isGuest: false,
    isPublished: false,
    reviewStatus: null,
    stepCount: 0,
    triggerCount: 0,
    installCount: 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
    localOnly: true,
    pendingAction: 'create',
  }
}

export function buildPendingFlowUpdate(
  flow: FlowDetail & { localOnly?: boolean; pendingAction?: 'create' | 'update' },
  patch: Partial<Pick<Flow, 'name' | 'description' | 'isPublic' | 'isGuest'>> & {
    steps?: FlowStep[]
    triggers?: FlowStep[]
  },
): LocalFlow {
  const steps = patch.steps ?? flow.steps
  const triggers = patch.triggers ?? flow.triggers
  const shared = patch.isPublic !== undefined ? patch.isPublic : patch.isGuest
  const nextPatch = shared !== undefined ? { ...patch, isPublic: shared, isGuest: shared } : patch
  const next: LocalFlow = {
    ...flow,
    ...nextPatch,
    ...capturePendingPatch(flow, nextPatch),
    stepCount: steps.length,
    triggerCount: triggers.length,
    detailSteps: steps,
    detailTriggers: triggers,
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingAction: flow.localOnly && flow.pendingAction === 'create' ? 'create' : 'update',
    shareChanged: nextPatch.isPublic !== undefined ? true : Boolean((flow as LocalFlow).shareChanged),
  }
  recordObjectHistory('flow', flow.id, flow, next)
  return next
}

export function buildPendingFlowDelete(flow: FlowDetail): LocalFlow {
  return {
    ...flow,
    pendingBaseUpdatedAt: pendingBaseOf(flow),
    updatedAt: new Date().toISOString(),
    localOnly: true,
    pendingDelete: true,
  }
}
