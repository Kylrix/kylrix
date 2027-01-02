import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { workflows, flowRuns, workspaceObjects } from './db/schema'
import { FlowInstallService } from './flow-installs'
import { FlowBindingService, resolveFlowBinding, objectScopeKey } from './flow-bindings'
import type { FlowSurface } from './flow-bindings'
import { runServerFlow } from './flow-runtime'
import { broadcastRealtimeEvent } from './realtime'
import { ensureFeedSchema } from './db/migrate-feed'
import { syncPublishedObjectToFeed } from './feed.server'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import type { SyncMutationResult } from './sync-guard'
import { assertProFeature, resolveUserPlanContext } from './billing/entitlements'
import { canWriteToWorkspace, getWorkspaceCapabilities } from './workspaces.server'
import { userHasResourceAccess } from './access.server'
import {
  getFlowAction,
  getFlowTrigger,
  sanitizeFlowStep,
  sanitizeFlowTrigger,
} from '../lib/flows/flow-catalog'
import type { FlowDraftStep, FlowDraftTrigger } from '../lib/flows/flow-catalog'

export type Flow = {
  id: string
  ownerId?: string
  workflowId: string
  name: string
  description: string
  kind: string
  isPublic: boolean
  isGuest: boolean
  isPublished: boolean
  workspaceId: string | null
  reviewStatus: string | null
  stepCount: number
  triggerCount: number
  installCount: number
  version: number
  createdAt: string | null
  updatedAt: string | null
}


export function parseFlowMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* ignore malformed metadata */
  }
  return {}
}

export function flowWorkspaceIdFromMetadata(raw: string | null | undefined): string | null {
  const meta = parseFlowMetadata(raw)
  const direct = meta.workspaceId ?? meta.projectId
  if (typeof direct === 'string' && direct.trim()) return direct.trim()
  return null
}

export function flowMetadataWithWorkspace(
  raw: string | null | undefined,
  workspaceId: string | null,
  updatedAt: string,
): string {
  return JSON.stringify({
    ...parseFlowMetadata(raw),
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    projectId: workspaceId,
    updatedAt,
  })
}

async function clearFlowWorkspaceObjects(flowId: string): Promise<void> {
  await db
    .delete(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, flowId),
        inArray(workspaceObjects.entityKind, ['flow', 'flows', 'workflow', 'workflows']),
      ),
    )
}

async function attachFlowWorkspaceObject(
  workspaceId: string,
  flowId: string,
  userId: string,
  createdAt: string,
): Promise<void> {
  const existing = await db
    .select({ id: workspaceObjects.id })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.workspaceId, workspaceId),
        eq(workspaceObjects.entityKind, 'flow'),
        eq(workspaceObjects.entityId, flowId),
      ),
    )
    .limit(1)
  if (existing.at(0)) return
  await db.insert(workspaceObjects).values({
    id: ulid(),
    workspaceId,
    entityKind: 'flow',
    entityId: flowId,
    userId,
    createdAt,
  })
}

const LIST_LIMIT = 200

function listLength(raw: string | null): number {
  if (!raw) return 0
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.length : 0
  } catch {
    return 0
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const __serverFn_listFlows_handler = async (): Promise<Flow[]> => {
  const userId = await currentUserId()
  if (!userId) return []
  return listFlowsForUser(userId)
}
export const listFlows = createServerFn({ method: 'GET' }).handler(__serverFn_listFlows_handler)

export async function listFlowsForUser(userId: string, limit?: number): Promise<Flow[]> {
  await ensureFeedSchema()
  const rows = await db
    .select({
      id: workflows.id,
      ownerId: workflows.ownerId,
      workflowId: workflows.workflowId,
      name: workflows.name,
      description: workflows.description,
      kind: workflows.flowKind,
      isPublic: workflows.isPublic,
      isGuest: workflows.isGuest,
      isPublished: workflows.isPublished,
      metadata: workflows.metadata,
      reviewStatus: workflows.reviewStatus,
      steps: workflows.steps,
      triggers: workflows.triggers,
      installCount: workflows.installCount,
      version: workflows.version,
      createdAt: workflows.createdAt,
      updatedAt: workflows.updatedAt,
    })
    .from(workflows)
    .where(and(eq(workflows.ownerId, userId), eq(workflows.isTrash, false)))
    .orderBy(desc(workflows.updatedAt))
    .limit(
      typeof limit === 'number' && Number.isFinite(limit) && limit > 0
        ? Math.min(LIST_LIMIT, Math.floor(limit))
        : LIST_LIMIT,
    )

  const capabilities = await getWorkspaceCapabilities(userId)
  const readableWorkspaces = new Set(capabilities.readIds)
  const rowIds = rows.map((row) => row.id)
  const linkedRows =
    rowIds.length > 0
      ? await db
          .select({ entityId: workspaceObjects.entityId, workspaceId: workspaceObjects.workspaceId })
          .from(workspaceObjects)
          .where(
            and(
              inArray(workspaceObjects.entityId, rowIds),
              inArray(workspaceObjects.entityKind, ['flow', 'flows', 'workflow', 'workflows']),
            ),
          )
          .limit(LIST_LIMIT * 4)
      : []
  const linksByFlow = new Map<string, string[]>()
  for (const link of linkedRows) {
    const list = linksByFlow.get(link.entityId) ?? []
    list.push(link.workspaceId)
    linksByFlow.set(link.entityId, list)
  }
  const visibleRows = rows.filter((row) => {
    const workspaceId = flowWorkspaceIdFromMetadata(row.metadata)
    if (workspaceId && !readableWorkspaces.has(workspaceId)) return false
    const linked = linksByFlow.get(row.id) ?? []
    if (linked.length > 0 && !linked.some((id) => readableWorkspaces.has(id))) return false
    return true
  })
  return visibleRows.map((row) => ({
    id: row.id,
    ownerId: row.ownerId ?? undefined,
    workflowId: row.workflowId,
    name: row.name,
    description: row.description ?? '',
    kind: row.kind ?? 'automation',
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    workspaceId: flowWorkspaceIdFromMetadata(row.metadata),
    reviewStatus: row.reviewStatus,
    stepCount: listLength(row.steps),
    triggerCount: listLength(row.triggers),
    installCount: row.installCount ?? 0,
    version: row.version ?? 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}

export type FlowStep = FlowDraftStep & FlowDraftTrigger

export type FlowDetail = Flow & {
  steps: FlowStep[]
  triggers: FlowStep[]
  isOwner: boolean
}

function parseFlowEntries(raw: string | null, kind: 'step' | 'trigger'): FlowStep[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const output: FlowStep[] = []
    parsed.forEach((entry, index) => {
      if (typeof entry === 'string') {
        const text = entry.trim()
        if (text) output.push({ title: text.slice(0, 140), detail: '' })
        return
      }
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return
      if (kind === 'step') {
        const step = sanitizeFlowStep(entry)
        if (!step) return
        const action = getFlowAction(step.actionId)
        const title =
          step.title?.trim() ||
          action?.label ||
          (step.flowId ? `Run flow ${step.flowId}` : '') ||
          `Step ${index + 1}`
        output.push({
          ...step,
          title,
          detail: step.detail?.trim() || action?.description || '',
        })
        return
      }
      const trigger = sanitizeFlowTrigger(entry)
      if (!trigger) return
      const definition = getFlowTrigger(trigger.type)
      const title = trigger.title?.trim() || definition?.label || `Trigger ${index + 1}`
      output.push({
        ...trigger,
        title,
        detail: trigger.detail?.trim() || definition?.description || '',
      })
    })
    return output
  } catch {
    return []
  }
}

function parseSteps(raw: string | null): FlowStep[] {
  return parseFlowEntries(raw, 'step')
}

function parseTriggers(raw: string | null): FlowStep[] {
  return parseFlowEntries(raw, 'trigger')
}

async function canAccessFlowAsCollaborator(
  userId: string,
  row: { id: string; workflowId: string | null },
  need: 'read' | 'write',
): Promise<boolean> {
  const candidates = [row.workflowId, row.id].filter((value): value is string => Boolean(value))
  for (const candidate of candidates) {
    if (await userHasResourceAccess(userId, 'flow', candidate, need)) return true
  }
  return false
}

async function loadFlowRow(id: string, userId: string) {
  const rows = await db
    .select()
    .from(workflows)
    .where(
      and(
        or(eq(workflows.id, id), eq(workflows.workflowId, id)),
        eq(workflows.ownerId, userId),
        eq(workflows.isTrash, false),
        isNull(workflows.deletedAt),
      ),
    )
    .limit(1)
  const row = rows.at(0)
  if (!row) return null
  const workspaceId = flowWorkspaceIdFromMetadata(row.metadata)
  const capabilities = await getWorkspaceCapabilities(userId)
  const readable = new Set(capabilities.readIds)
  if (workspaceId && !readable.has(workspaceId)) return null
  const links = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, row.id),
        inArray(workspaceObjects.entityKind, ['flow', 'flows', 'workflow', 'workflows']),
      ),
    )
    .limit(10)
  if (links.length > 0 && !links.some((link) => readable.has(link.workspaceId))) return null
  return row
}

async function loadAnyFlowRow(id: string) {
  const rows = await db
    .select()
    .from(workflows)
    .where(
      and(
        or(eq(workflows.id, id), eq(workflows.workflowId, id)),
        eq(workflows.isTrash, false),
        isNull(workflows.deletedAt),
      ),
    )
    .limit(1)
  return rows.at(0) ?? null
}

export function toFlowDetail(row: typeof workflows.$inferSelect, isOwner: boolean): FlowDetail {
  return {
    id: row.id,
    workflowId: row.workflowId,
    name: row.name,
    description: row.description ?? '',
    kind: row.flowKind ?? 'automation',
    isPublic: Boolean(row.isPublic),
    isGuest: Boolean(row.isGuest),
    isPublished: Boolean(row.isPublished),
    workspaceId: flowWorkspaceIdFromMetadata(row.metadata),
    reviewStatus: row.reviewStatus,
    stepCount: listLength(row.steps),
    triggerCount: listLength(row.triggers),
    installCount: row.installCount ?? 0,
    version: row.version ?? 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    steps: parseSteps(row.steps),
    triggers: parseTriggers(row.triggers),
    isOwner,
  }
}

export const __serverFn_getFlow_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getFlow_validator> }): Promise<FlowDetail | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    return getFlowForUser(userId, data.id)
  }
export const getFlow = createServerFn({ method: 'GET' }).validator(__serverFn_getFlow_validator).handler(__serverFn_getFlow_handler)

export async function getFlowForUser(userId: string, id: string): Promise<FlowDetail | null> {
  const row = await loadFlowRow(id, userId)
  if (row) return toFlowDetail(row, true)
  const shared = await loadAnyFlowRow(id)
  if (!shared) return null
  if (!(await canAccessFlowAsCollaborator(userId, shared, 'read'))) return null
  return toFlowDetail(shared, shared.ownerId === userId)
}

export async function getFlowById(
  id: string,
  viewerId?: string | null,
): Promise<FlowDetail | null> {
  const row = await loadAnyFlowRow(id)
  if (!row) return null
  return toFlowDetail(row, Boolean(viewerId && row.ownerId === viewerId))
}

export const __serverFn_getPublicFlow_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function getPublicFlowById(id: string): Promise<FlowDetail | null> {
    const rows = await db
      .select()
      .from(workflows)
      .where(
        and(
          or(eq(workflows.id, id), eq(workflows.workflowId, id)),
          or(eq(workflows.isPublic, true), eq(workflows.isGuest, true), eq(workflows.isPublished, true)),
          eq(workflows.isTrash, false),
        ),
      )
      .limit(1)
    const row = rows.at(0)
    if (!row) return null
    return {
      id: row.id,
      workflowId: row.workflowId,
      name: row.name,
      description: row.description ?? '',
      kind: row.flowKind ?? 'automation',
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      workspaceId: flowWorkspaceIdFromMetadata(row.metadata),
      reviewStatus: row.reviewStatus,
      stepCount: listLength(row.steps),
      triggerCount: listLength(row.triggers),
      installCount: row.installCount ?? 0,
      version: row.version ?? 1,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      steps: parseSteps(row.steps),
      triggers: parseTriggers(row.triggers),
      isOwner: false,
    }
}
export const __serverFn_getPublicFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicFlow_validator> }): Promise<FlowDetail | null> =>
  getPublicFlowById(data.id)
export const getPublicFlow = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicFlow_validator).handler(__serverFn_getPublicFlow_handler)

export function normalizeInputSteps(raw: unknown): FlowStep[] {
  const list = Array.isArray(raw) ? raw : []
  const output: FlowStep[] = []
  list.slice(0, 50).forEach((entry, index) => {
    const step = sanitizeFlowStep(entry)
    if (!step) return
    const action = getFlowAction(step.actionId)
    const title =
      step.title?.trim() ||
      action?.label ||
      (step.flowId ? `Run flow ${step.flowId}` : '') ||
      `Step ${index + 1}`
    output.push({
      ...step,
      title,
      detail: step.detail?.trim() || action?.description || '',
    })
  })
  return output
}

export function normalizeInputTriggers(raw: unknown): FlowStep[] {
  const list = Array.isArray(raw) ? raw : []
  const output: FlowStep[] = []
  list.slice(0, 50).forEach((entry, index) => {
    const trigger = sanitizeFlowTrigger(entry)
    if (!trigger) return
    const definition = getFlowTrigger(trigger.type)
    const title = trigger.title?.trim() || definition?.label || `Trigger ${index + 1}`
    output.push({
      ...trigger,
      title,
      detail: trigger.detail?.trim() || definition?.description || '',
    })
  })
  return output
}

export const __serverFn_createFlow_validator = (input: {
      id?: string
      name?: string
      description?: string
      kind?: string
      workspaceId?: string | null
      steps?: FlowDraftStep[]
      triggers?: FlowDraftTrigger[]
      isPublic?: boolean
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      name: String(input.name ?? '').trim().slice(0, 200),
      description: String(input.description ?? '').trim().slice(0, 20_000),
      kind: String(input.kind ?? 'automation').trim().slice(0, 60) || 'automation',
      workspaceId:
        input.workspaceId === undefined
          ? undefined
          : typeof input.workspaceId === 'string' && input.workspaceId.trim()
            ? input.workspaceId.trim()
            : null,
      steps: input.steps,
      triggers: input.triggers,
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
    })
export const __serverFn_createFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createFlow_validator> }): Promise<SyncMutationResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to create a flow')
    assertProFeature(await resolveUserPlanContext(userId), 'Background flows')
    if (data.workspaceId && !(await canWriteToWorkspace(userId, data.workspaceId))) {
      throw new Error('You do not have access to that workspace')
    }
    const now = new Date().toISOString()

    const existingRows = data.id
      ? await db
          .select({
            id: workflows.id,
            workflowId: workflows.workflowId,
            ownerId: workflows.ownerId,
            metadata: workflows.metadata,
            isTrash: workflows.isTrash,
            deletedAt: workflows.deletedAt,
            updatedAt: workflows.updatedAt,
          })
          .from(workflows)
          .where(eq(workflows.id, data.id))
          .limit(1)
      : []
    const existing = existingRows.at(0)
    if (existing && existing.ownerId !== userId) {
      if (!(await canAccessFlowAsCollaborator(userId, existing, 'write'))) {
        throw new Error('Flow not found')
      }
    }
    if (existing?.isTrash) {
      return conflictResult(data.id as string, 'trashed', existing.updatedAt ?? existing.deletedAt)
    }

    if (existing) {
      const existingWorkspaceId = flowWorkspaceIdFromMetadata(existing.metadata)
      const nextWorkspaceId =
        data.workspaceId === undefined ? existingWorkspaceId : data.workspaceId
      if (existingWorkspaceId && !(await canWriteToWorkspace(userId, existingWorkspaceId))) {
        throw new Error('Flow not found')
      }
      if (nextWorkspaceId && !(await canWriteToWorkspace(userId, nextWorkspaceId))) {
        throw new Error('You do not have access to that workspace')
      }
      const metadata =
        data.workspaceId === undefined
          ? existing.metadata
          : flowMetadataWithWorkspace(existing.metadata, nextWorkspaceId, now)
      await db
        .update(workflows)
        .set({
          name: data.name || 'Untitled flow',
          description: data.description,
          flowKind: data.kind,
          metadata,
          ...(data.steps !== undefined ? { steps: JSON.stringify(normalizeInputSteps(data.steps)) } : {}),
          ...(data.triggers !== undefined
            ? { triggers: JSON.stringify(normalizeInputTriggers(data.triggers)) }
            : {}),
          ...(data.isPublic !== undefined
            ? { isPublic: data.isPublic, isGuest: data.isPublic }
            : {}),
          updatedAt: now,
        })
        .where(eq(workflows.id, data.id as string))
      if (data.workspaceId !== undefined && nextWorkspaceId !== existingWorkspaceId) {
        await clearFlowWorkspaceObjects(data.id as string)
        if (nextWorkspaceId) {
          await attachFlowWorkspaceObject(nextWorkspaceId, data.id as string, userId, now)
        }
      }
      await broadcastRealtimeEvent({
        userId,
        kind: 'flow',
        rowId: data.id as string,
        action: 'update',
        workspaceId: nextWorkspaceId,
        tableId: 'workflows',
        payload: {
          id: data.id as string,
          name: data.name || 'Untitled flow',
          description: data.description,
          kind: data.kind,
          ...(data.isPublic !== undefined ? { isPublic: data.isPublic, isGuest: data.isPublic } : {}),
          workspaceId: nextWorkspaceId,
          updatedAt: now,
        },
      })
      return { id: data.id as string, updatedAt: now }
    }

    const id = data.id ?? ulid()
    const workspaceId = data.workspaceId ?? null
    const isPublic = data.isPublic ?? false
    const metadata = flowMetadataWithWorkspace(null, workspaceId, now)
    const inserted = {
      id,
      workflowId: id,
      name: data.name || 'Untitled flow',
      description: data.description,
      niche: 'general',
      steps: JSON.stringify(normalizeInputSteps(data.steps ?? [])),
      triggers: JSON.stringify(normalizeInputTriggers(data.triggers ?? [])),
      metadata,
      flowKind: data.kind,
      reviewStatus: 'approved',
      isPublic,
      isGuest: isPublic,
      ownerId: userId,
      installCount: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }
    await db.insert(workflows).values(inserted)
    if (workspaceId) {
      await attachFlowWorkspaceObject(workspaceId, id, userId, now)
    }
    await broadcastRealtimeEvent({
      userId,
      kind: 'flow',
      rowId: id,
      action: 'create',
      workspaceId,
      tableId: 'workflows',
      payload: {
        id,
        name: inserted.name,
        description: inserted.description,
        kind: inserted.flowKind,
        isPublic,
        isGuest: isPublic,
        workspaceId,
        createdAt: now,
        updatedAt: now,
      },
    })
    return { id, updatedAt: now }
  }
export const createFlow = createServerFn({ method: 'POST' }).validator(__serverFn_createFlow_validator).handler(__serverFn_createFlow_handler)

export type FlowPatch = {
  name?: string
  description?: string
  kind?: string
  steps?: FlowDraftStep[]
  triggers?: FlowDraftTrigger[]
  isPublic?: boolean
}

async function loadFlowTrashState(userId: string, id: string) {
  const rows = await db
    .select({
      id: workflows.id,
      isTrash: workflows.isTrash,
      deletedAt: workflows.deletedAt,
      updatedAt: workflows.updatedAt,
    })
    .from(workflows)
    .where(
      and(
        or(eq(workflows.id, id), eq(workflows.workflowId, id)),
        eq(workflows.ownerId, userId),
      ),
    )
    .limit(1)
  return rows.at(0) ?? null
}

export async function updateFlowForUser(
  userId: string,
  id: string,
  patch: FlowPatch,
  expectedUpdatedAt?: string | null,
): Promise<SyncMutationResult> {
  let row = await loadFlowRow(id, userId)
  if (!row) {
    const shared = await loadAnyFlowRow(id)
    if (shared && (await canAccessFlowAsCollaborator(userId, shared, 'write'))) {
      row = shared
    }
  }
  if (!row) {
    const state = await loadFlowTrashState(userId, id)
    if (state && (state.isTrash || state.deletedAt)) {
      return conflictResult(state.id, 'trashed', state.updatedAt ?? state.deletedAt)
    }
    throw new Error('Flow not found')
  }
  if (isStaleExpected(expectedUpdatedAt, row.updatedAt)) {
    return conflictResult(row.id, 'stale', row.updatedAt)
  }
  const now = new Date().toISOString()
  await applyFlowPatch(row.id, patch, now)
  await broadcastRealtimeEvent({
    userId,
    kind: 'flow',
    rowId: row.id,
    action: 'update',
    tableId: 'workflows',
    payload: { id: row.id, ...patch, updatedAt: now },
  })
  return { id: row.id, updatedAt: now }
}

export async function updateFlowById(id: string, patch: FlowPatch) {
  const row = await loadAnyFlowRow(id)
  if (!row) throw new Error('Flow not found')
  const now = new Date().toISOString()
  await applyFlowPatch(row.id, patch, now)
  return { id: row.id, updatedAt: now }
}

async function applyFlowPatch(rowId: string, patch: FlowPatch, now: string) {
  const set: Partial<typeof workflows.$inferInsert> = { updatedAt: now }
  if (patch.name !== undefined) set.name = patch.name.trim().slice(0, 200) || 'Untitled flow'
  if (patch.description !== undefined) {
    set.description = patch.description.trim().slice(0, 20_000)
  }
  if (patch.kind !== undefined) {
    set.flowKind = patch.kind.trim().slice(0, 60) || 'automation'
  }
  if (patch.steps !== undefined) set.steps = JSON.stringify(normalizeInputSteps(patch.steps))
  if (patch.triggers !== undefined) {
    set.triggers = JSON.stringify(normalizeInputTriggers(patch.triggers))
  }
  if (patch.isPublic !== undefined) {
    set.isPublic = patch.isPublic
    set.isGuest = patch.isPublic
  }
  await db.update(workflows).set(set).where(eq(workflows.id, rowId))
}

export const __serverFn_updateFlow_validator = (input: {
      id: string
      name?: string
      description?: string
      steps?: FlowDraftStep[]
      triggers?: FlowDraftTrigger[]
      isPublic?: boolean
      expectedUpdatedAt?: string | null
    }) => ({
      id: String(input.id),
      name: input.name,
      description: input.description,
      steps: input.steps,
      triggers: input.triggers,
      isPublic: input.isPublic === undefined ? undefined : Boolean(input.isPublic),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
    })
export const __serverFn_updateFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateFlow_validator> }): Promise<SyncMutationResult> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to edit this flow')
    return updateFlowForUser(
      userId,
      data.id,
      {
        name: data.name,
        description: data.description,
        steps: data.steps,
        triggers: data.triggers,
        isPublic: data.isPublic,
      },
      data.expectedUpdatedAt,
    )
  }
export const updateFlow = createServerFn({ method: 'POST' }).validator(__serverFn_updateFlow_validator).handler(__serverFn_updateFlow_handler)

export const __serverFn_deleteFlow_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteFlow_validator> }): Promise<SyncMutationResult & { deleted?: true }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete this flow')
    const row = await loadFlowRow(data.id, userId)
    if (!row) {
      const state = await loadFlowTrashState(userId, data.id)
      if (state && (state.isTrash || state.deletedAt)) {
        return { id: state.id, updatedAt: state.updatedAt ?? state.deletedAt, deleted: true }
      }
      throw new Error('Flow not found')
    }
    if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
      return conflictResult(row.id, 'stale', row.updatedAt)
    }
    const now = new Date().toISOString()
    await db
      .update(workflows)
      .set({ isTrash: true, deletedAt: now, updatedAt: now })
      .where(eq(workflows.id, row.id))
    await broadcastRealtimeEvent({
      userId,
      kind: 'flow',
      rowId: row.id,
      action: 'delete',
      tableId: 'workflows',
      payload: { id: row.id, isTrash: true, deletedAt: now, updatedAt: now },
    })
    await syncPublishedObjectToFeed({
      ownerId: userId,
      sourceKind: 'flow',
      sourceId: row.id,
      published: false,
    }).catch(() => undefined)
    return { id: row.id, updatedAt: now, deleted: true }
  }
export const deleteFlow = createServerFn({ method: 'POST' }).validator(__serverFn_deleteFlow_validator).handler(__serverFn_deleteFlow_handler)

export const __serverFn_setFlowPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: input.isPublic === true,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setFlowPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setFlowPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a flow')
    return setFlowPublicForUser(userId, data)
  }
export async function setFlowPublicForUser(
  userId: string,
  data: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null },
) {
    if (!userId) throw new Error('Sign in to share a flow')
    const row = await loadFlowRow(data.id, userId)
    if (!row) {
      const state = await loadFlowTrashState(userId, data.id)
      if (state && (state.isTrash || state.deletedAt)) {
        return conflictResult(state.id, 'trashed', state.updatedAt ?? state.deletedAt)
      }
      throw new Error('Flow not found')
    }
    if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
      return conflictResult(row.id, 'stale', row.updatedAt)
    }
    const now = new Date().toISOString()
    await db
      .update(workflows)
      .set({ isPublic: data.isPublic, isGuest: data.isPublic, updatedAt: now })
      .where(eq(workflows.id, row.id))
    await broadcastRealtimeEvent({
      userId,
      kind: 'flow',
      rowId: row.id,
      action: 'update',
      tableId: 'workflows',
      payload: { id: row.id, isPublic: data.isPublic, isGuest: data.isPublic, updatedAt: now },
    })
    return {
      id: row.id,
      isPublic: data.isPublic,
      isGuest: data.isPublic,
      isPublished: Boolean(row.isPublished),
      updatedAt: now,
    }
}
export const setFlowPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setFlowPublic_validator).handler(__serverFn_setFlowPublic_handler)

const ALL_SURFACES: FlowSurface[] = ['web', 'mcp', 'api']

export const __serverFn_listInstalledFlowIds_handler = async (): Promise<string[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    const installs = await FlowInstallService.listForInstaller(userId)
    return [...new Set(installs.map((install) => install.flowId))]
  }
export const listInstalledFlowIds = createServerFn({ method: 'GET' }).handler(__serverFn_listInstalledFlowIds_handler)

export type FlowActivation = {
  installed: boolean
  enabled: boolean
  surfaces: FlowSurface[]
}

export const __serverFn_getFlowActivation_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function getFlowActivationForUser(userId: string | null, id: string): Promise<FlowActivation | null> {
    if (!userId) return null
    const row = await loadFlowRow(id, userId)
    if (!row) return null
    const installs = await FlowInstallService.listForInstaller(userId)
    const bindings = await FlowBindingService.listForUser(userId)
    const resolved = resolveFlowBinding(bindings, row.id)
    return {
      installed: installs.some((install) => install.flowId === row.id),
      enabled: resolved.enabled,
      surfaces: resolved.surfaces ?? ALL_SURFACES,
    }
  }
export const __serverFn_getFlowActivation_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getFlowActivation_validator> }): Promise<FlowActivation | null> =>
    getFlowActivationForUser(await currentUserId(), data.id)
export const getFlowActivation = createServerFn({ method: 'GET' }).validator(__serverFn_getFlowActivation_validator).handler(__serverFn_getFlowActivation_handler)

export const __serverFn_installFlow_validator = (input: { id: string; scope?: 'user' | 'all' }) => ({
    id: String(input.id),
    scope: input.scope === 'all' ? ('all' as const) : ('user' as const),
  })
export async function installFlowForUser(
  userId: string | null,
  id: string,
  scope: 'user' | 'all' = 'user',
): Promise<FlowActivation | null> {
    if (!userId) throw new Error('Sign in to install this flow')
    const row = await loadFlowRow(id, userId)
    if (!row) throw new Error('Flow not found')
    await FlowInstallService.install(userId, row.id, { type: scope })
    await broadcastRealtimeEvent({
      userId,
      kind: 'flow',
      rowId: row.id,
      action: 'update',
      tableId: 'workflows',
      payload: { id: row.id, installed: true },
    })
    return getFlowActivationForUser(userId, row.id)
}
export const __serverFn_installFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_installFlow_validator> }): Promise<FlowActivation | null> =>
    installFlowForUser(await currentUserId(), data.id, data.scope)
export const installFlow = createServerFn({ method: 'POST' }).validator(__serverFn_installFlow_validator).handler(__serverFn_installFlow_handler)

export const __serverFn_uninstallFlow_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function uninstallFlowForUser(userId: string | null, id: string): Promise<FlowActivation | null> {
    if (!userId) throw new Error('Sign in to uninstall this flow')
    const row = await loadFlowRow(id, userId)
    if (!row) throw new Error('Flow not found')
    const installs = await FlowInstallService.listForInstaller(userId)
    for (const install of installs) {
      if (install.flowId === row.id) await FlowInstallService.revoke(install.id, userId)
    }
    await broadcastRealtimeEvent({
      userId,
      kind: 'flow',
      rowId: row.id,
      action: 'update',
      tableId: 'workflows',
      payload: { id: row.id, installed: false },
    })
    return getFlowActivationForUser(userId, row.id)
}
export const __serverFn_uninstallFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_uninstallFlow_validator> }): Promise<FlowActivation | null> =>
    uninstallFlowForUser(await currentUserId(), data.id)
export const uninstallFlow = createServerFn({ method: 'POST' }).validator(__serverFn_uninstallFlow_validator).handler(__serverFn_uninstallFlow_handler)

export const __serverFn_updateFlowActivation_validator = (input: { id: string; enabled?: boolean; surfaces?: FlowSurface[] }) => ({
      id: String(input.id),
      enabled: input.enabled === undefined ? undefined : input.enabled === true,
      surfaces: Array.isArray(input.surfaces)
        ? input.surfaces.filter((value) => ALL_SURFACES.includes(value))
        : undefined,
    })
export async function updateFlowActivationForUser(
  userId: string | null,
  data: { id: string; enabled?: boolean; surfaces?: FlowSurface[] },
): Promise<FlowActivation | null> {
    if (!userId) throw new Error('Sign in to change this flow')
    const row = await loadFlowRow(data.id, userId)
    if (!row) throw new Error('Flow not found')
    if (data.surfaces !== undefined && data.surfaces.length === 0) {
      throw new Error('Keep at least one surface enabled')
    }
    await FlowBindingService.upsert({
      userId,
      flowId: row.id,
      scopeType: 'user',
      scopeKey: 'user',
      enabled: data.enabled,
      surfaces: data.surfaces,
    })
    await broadcastRealtimeEvent({
      userId,
      kind: 'flow',
      rowId: row.id,
      action: 'update',
      tableId: 'workflows',
      payload: {
        id: row.id,
        enabled: data.enabled,
        surfaces: data.surfaces,
      },
    })
    return getFlowActivationForUser(userId, row.id)
}
export const __serverFn_updateFlowActivation_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateFlowActivation_validator> }): Promise<FlowActivation | null> =>
    updateFlowActivationForUser(await currentUserId(), data)
export const updateFlowActivation = createServerFn({ method: 'POST' }).validator(__serverFn_updateFlowActivation_validator).handler(__serverFn_updateFlowActivation_handler)

export const __serverFn_runFlowNow_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_runFlowNow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_runFlowNow_validator> }): Promise<{ ran: boolean; reason?: string }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to run this flow')
    const row = await loadFlowRow(data.id, userId)
    if (!row) throw new Error('Flow not found')
    return runServerFlow({
      userId,
      surface: 'web',
      flowId: row.id,
      trigger: 'manual',
    })
  }
export const runFlowNow = createServerFn({ method: 'POST' }).validator(__serverFn_runFlowNow_validator).handler(__serverFn_runFlowNow_handler)

export type FlowRun = {
  id: string
  trigger: string
  surface: string
  status: string
  error: string | null
  durationMs: number | null
  createdAt: string
}

export const __serverFn_listFlowRuns_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_listFlowRuns_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listFlowRuns_validator> }): Promise<FlowRun[]> => {
    const userId = await currentUserId()
    if (!userId) return []
    const row = await loadFlowRow(data.id, userId)
    if (!row) return []
    const rows = await db
      .select({
        id: flowRuns.id,
        trigger: flowRuns.trigger,
        surface: flowRuns.surface,
        status: flowRuns.status,
        error: flowRuns.error,
        durationMs: flowRuns.durationMs,
        createdAt: flowRuns.createdAt,
      })
      .from(flowRuns)
      .where(and(eq(flowRuns.userId, userId), eq(flowRuns.flowId, row.id)))
      .orderBy(desc(flowRuns.createdAt))
      .limit(20)
    return rows
  }
export const listFlowRuns = createServerFn({ method: 'GET' }).validator(__serverFn_listFlowRuns_validator).handler(__serverFn_listFlowRuns_handler)

/** Public flows from other people that can be installed. */
export async function listSharedFlowsForUser(userId: string | null): Promise<Flow[]> {
    if (!userId) return []
    const rows = await db
      .select({
        id: workflows.id,
        workflowId: workflows.workflowId,
        name: workflows.name,
        description: workflows.description,
        kind: workflows.flowKind,
        isPublic: workflows.isPublic,
        isGuest: workflows.isGuest,
        isPublished: workflows.isPublished,
        metadata: workflows.metadata,
        reviewStatus: workflows.reviewStatus,
        steps: workflows.steps,
        triggers: workflows.triggers,
        installCount: workflows.installCount,
        version: workflows.version,
        createdAt: workflows.createdAt,
        updatedAt: workflows.updatedAt,
      })
      .from(workflows)
      .where(
        and(
          or(eq(workflows.isPublic, true), eq(workflows.isGuest, true)),
          eq(workflows.isTrash, false),
          ne(workflows.ownerId, userId),
        ),
      )
      .orderBy(desc(workflows.installCount), desc(workflows.updatedAt))
      .limit(50)

    return rows.map((row) => ({
      id: row.id,
      workflowId: row.workflowId,
      name: row.name,
      description: row.description ?? '',
      kind: row.kind ?? 'automation',
      isPublic: Boolean(row.isPublic),
      isGuest: Boolean(row.isGuest),
      isPublished: Boolean(row.isPublished),
      workspaceId: flowWorkspaceIdFromMetadata(row.metadata),
      reviewStatus: row.reviewStatus,
      stepCount: listLength(row.steps),
      triggerCount: listLength(row.triggers),
      installCount: row.installCount ?? 0,
      version: row.version ?? 1,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
}
export const __serverFn_listSharedFlows_handler = async (): Promise<Flow[]> =>
    listSharedFlowsForUser(await currentUserId())
export const listSharedFlows = createServerFn({ method: 'GET' }).handler(__serverFn_listSharedFlows_handler)

export const __serverFn_installSharedFlow_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function installSharedFlowForUser(userId: string | null, id: string): Promise<{ installed: boolean }> {
    if (!userId) throw new Error('Sign in to install this flow')
    await FlowInstallService.install(userId, id, { type: 'user' })
    return { installed: true }
}
export const __serverFn_installSharedFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_installSharedFlow_validator> }): Promise<{ installed: boolean }> =>
    installSharedFlowForUser(await currentUserId(), data.id)
export const installSharedFlow = createServerFn({ method: 'POST' }).validator(__serverFn_installSharedFlow_validator).handler(__serverFn_installSharedFlow_handler)

export const __serverFn_uninstallSharedFlow_validator = (input: { id: string }) => ({ id: String(input.id) })
export async function uninstallSharedFlowForUser(userId: string | null, id: string): Promise<{ installed: boolean }> {
    if (!userId) throw new Error('Sign in to uninstall this flow')
    const installs = await FlowInstallService.listForInstaller(userId)
    for (const install of installs) {
      if (install.flowId === id) await FlowInstallService.revoke(install.id, userId)
    }
    return { installed: false }
}
export const __serverFn_uninstallSharedFlow_handler = async ({ data }: { data: ReturnType<typeof __serverFn_uninstallSharedFlow_validator> }): Promise<{ installed: boolean }> =>
    uninstallSharedFlowForUser(await currentUserId(), data.id)
export const uninstallSharedFlow = createServerFn({ method: 'POST' }).validator(__serverFn_uninstallSharedFlow_validator).handler(__serverFn_uninstallSharedFlow_handler)

export type ObjectFlowToggle = {
  id: string
  name: string
  kind: string
  enabled: boolean
}

function normalizeObjectTarget(input: {
  kind: string
  id: string
  workspaceId?: string | null
}) {
  return {
    kind: String(input.kind)
      .trim()
      .toLowerCase()
      .slice(0, 40),
    id: String(input.id).trim(),
    workspaceId: input.workspaceId ? String(input.workspaceId) : null,
  }
}

/** Installed flows with their effective on/off state for one object. */
export const __serverFn_getObjectFlows_validator = normalizeObjectTarget
export async function getObjectFlowsForUser(
  userId: string | null,
  data: { kind: string; id: string; workspaceId?: string | null },
): Promise<ObjectFlowToggle[]> {
    if (!userId || !data.kind || !data.id) return []
    const installs = await FlowInstallService.listForInstaller(userId)
    const flowIds = [...new Set(installs.map((install) => install.flowId))]
    if (flowIds.length === 0) return []
    const rows = await db
      .select({ id: workflows.id, name: workflows.name, kind: workflows.flowKind })
      .from(workflows)
      .where(and(inArray(workflows.id, flowIds), eq(workflows.isTrash, false)))
      .orderBy(desc(workflows.updatedAt))
    const bindings = await FlowBindingService.listForUser(userId)
    const target = {
      workspaceId: data.workspaceId,
      entityKind: data.kind,
      entityId: data.id,
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind ?? 'automation',
      enabled: resolveFlowBinding(bindings, row.id, target).enabled,
    }))
}
export const __serverFn_getObjectFlows_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getObjectFlows_validator> }): Promise<ObjectFlowToggle[]> =>
    getObjectFlowsForUser(await currentUserId(), data)
export const getObjectFlows = createServerFn({ method: 'GET' }).validator(__serverFn_getObjectFlows_validator).handler(__serverFn_getObjectFlows_handler)

/** Turn an installed flow on or off for one object, leaving global settings alone. */
export const __serverFn_setObjectFlowEnabled_validator = (input: { kind: string; id: string; flowId: string; enabled: boolean; workspaceId?: string | null }) => ({
      ...normalizeObjectTarget(input),
      flowId: String(input.flowId).trim(),
      enabled: input.enabled === true,
    })
export async function setObjectFlowEnabledForUser(
  userId: string | null,
  data: { kind: string; id: string; flowId: string; enabled: boolean; workspaceId?: string | null },
): Promise<{ enabled: boolean }> {
    if (!userId) throw new Error('Sign in to change flows')
    if (!data.kind || !data.id || !data.flowId) throw new Error('Missing item')
    const installs = await FlowInstallService.listForInstaller(userId)
    if (!installs.some((install) => install.flowId === data.flowId)) {
      throw new Error('Install this flow first')
    }
    await FlowBindingService.upsert({
      userId,
      flowId: data.flowId,
      scopeType: 'object',
      scopeKey: objectScopeKey(data.kind, data.id),
      enabled: data.enabled,
    })
    return { enabled: data.enabled }
}
export const __serverFn_setObjectFlowEnabled_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setObjectFlowEnabled_validator> }): Promise<{ enabled: boolean }> =>
    setObjectFlowEnabledForUser(await currentUserId(), data)
export const setObjectFlowEnabled = createServerFn({ method: 'POST' }).validator(__serverFn_setObjectFlowEnabled_validator).handler(__serverFn_setObjectFlowEnabled_handler)
