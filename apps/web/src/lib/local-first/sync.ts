import {
  ackPending,
  enqueuePending,
  enqueuePendingMove,
  listPending,
  pendingKey,
  pendingMoveKey,
  updatePending,
} from './queue'
import type { ObjectKind, PendingAction, PendingEntry } from './queue'
import {
  CACHE_BY_KIND,
  getLocalRow,
  isPendingRow,
  listLocalRows,
  removeLocalRow,
  stripLocalMarkers,
} from './registry'
import type { LocalRow } from './registry'
import { readCache, writeCache } from '../offline/store'
import {
  putVaultCacheRow,
  putVaultTotpCacheRow,
  removeVaultCacheRow,
  removeVaultTotpCacheRow,
} from './vault-cache'
import { createGoal, deleteGoal, setGoalPublic, setGoalReminderEnabled, updateGoal } from '../../server/goals'
import type { LocalGoal } from '../offline/goal-store'
import { createIdea, deleteIdea, updateIdea } from '../../server/ideas'
import type { LocalIdea } from '../offline/idea-store'
import { createEvent, deleteEvent, setEventPublic, setEventReminderEnabled, updateEvent } from '../../server/events'
import type { LocalEvent } from '../offline/event-store'
import {
  createForm,
  deleteForm,
  setFormClosed,
  setFormPublished,
  updateForm,
} from '../../server/forms'
import type { LocalForm } from '../offline/form-store'
import { createFlow, deleteFlow, setFlowPublic, updateFlow } from '../../server/flows'
import type { LocalFlow } from '../offline/flow-store'
import {
  createTotpSecret,
  createVaultSecret,
  deleteTotpSecret,
  deleteVaultSecret,
  setTotpSecretPublic,
  setVaultSecretPublic,
  updateTotpSecret,
  updateVaultSecret,
} from '../../server/vault'
import type { LocalTotpItem } from '../offline/totp-store'
import {
  removeTrashCacheItem,
  isTrashableKind,
  trashItemFromLocalRow,
  upsertTrashCacheItem,
} from './trash-cache'
import { vaultFieldsFromRow } from '../offline/vault-store'
import type { LocalVaultItem } from '../offline/vault-store'
import {
  addAgentCheckpoint,
  createAgentSession,
  deleteAgentSession,
  runAgentTurn,
  setAgentSessionPublic,
  updateAgentSession,
} from '../../server/agents'
import {
  deleteLocalAgentCheckpoint,
  deleteLocalAgentMessage,
  listPendingAgentCheckpoints,
  listPendingAgentMessages,
} from '../offline/agent-store'
import type { LocalAgentSession } from '../offline/agent-store'
import { compareMergePreference, rowVersion } from './merge'
import { moveObjectToWorkspace } from '../../server/move'
import {
  finalizeWorkspaceMoveLocally,
  hasNonMovePending,
} from './move'

const TYPING_DEBOUNCE = 600
const DISCRETE_DEBOUNCE = 250
const HARD_CEILING = 4_000
const RETRY_BASE = 500
const RETRY_MAX = 10_000
const SYNC_KINDS: ObjectKind[] = [
  'goal',
  'idea',
  'event',
  'form',
  'flow',
  'vault',
  'totp',
  'agent',
]

let started = false
let enabled = false
let flushing = false
let rerunRequested = false
let recoveredOrphans = false
let flushTimer: number | null = null
let flushTimerAt = 0
let retryTimer: number | null = null
let cleanupListeners: (() => void) | null = null

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

function isSyncEnabled(): boolean {
  return enabled
}

function dispatchSynced(entry: PendingEntry): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('kylrix-local-synced', {
      detail: { kind: entry.kind, id: entry.id },
    }),
  )
}

function dispatchSyncError(entry: PendingEntry, error: unknown): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('kylrix-local-sync-error', {
      detail: {
        kind: entry.kind,
        id: entry.id,
        message: error instanceof Error ? error.message : String(error),
      },
    }),
  )
}

function sortCache(kind: ObjectKind, rows: Record<string, unknown>[]) {
  const tieBreak = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    String(a.id ?? '').localeCompare(String(b.id ?? ''))
  switch (kind) {
    case 'event':
      return rows.sort((a, b) => {
        const start = String(a.startTime ?? '').localeCompare(String(b.startTime ?? ''))
        return start !== 0 ? start : tieBreak(a, b)
      })
    case 'totp':
      return rows.sort((a, b) => {
        const created = String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
        return created !== 0 ? created : tieBreak(a, b)
      })
    default:
      return rows.sort((a, b) => {
        const version = rowVersion(b as LocalRow).localeCompare(rowVersion(a as LocalRow))
        return version !== 0 ? version : tieBreak(a, b)
      })
  }
}

async function putCacheRow(kind: ObjectKind, row: LocalRow): Promise<void> {
  const stripped = stripLocalMarkers(row)
  if (kind === 'vault') {
    await putVaultCacheRow(stripped as unknown as Parameters<typeof putVaultCacheRow>[0])
    return
  }
  if (kind === 'totp') {
    await putVaultTotpCacheRow(stripped as unknown as Parameters<typeof putVaultTotpCacheRow>[0])
    return
  }
  const cacheName = CACHE_BY_KIND[kind]
  const existing = await readCache<Record<string, unknown>>(cacheName).catch(() => [])
  const previous = existing.find((item) => item.id === row.id)
  if (previous && compareMergePreference(previous as LocalRow, stripped as LocalRow) > 0) {
    return
  }
  const next = sortCache(
    kind,
    existing.filter((item) => item.id !== row.id).concat(stripped as Record<string, unknown>),
  )
  await writeCache(cacheName, next)
}

async function removeCacheRow(kind: ObjectKind, id: string): Promise<void> {
  if (kind === 'vault') {
    await removeVaultCacheRow(id)
    return
  }
  if (kind === 'totp') {
    await removeVaultTotpCacheRow(id)
    return
  }
  const cacheName = CACHE_BY_KIND[kind]
  const existing = await readCache<Record<string, unknown>>(cacheName).catch(() => [])
  const next = existing.filter((item) => item.id !== id)
  if (next.length === existing.length) return
  await writeCache(cacheName, next)
}

function isUnsyncedCreate(kind: ObjectKind, row: LocalRow | null): boolean {
  if (!row) return false
  const record = row as Record<string, unknown>
  if (kind === 'vault' || kind === 'totp') return record.pendingKind === 'create'
  return record.pendingAction === 'create'
}

async function syncGoal(entry: PendingEntry, row: LocalGoal | null): Promise<void> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('goal', row)) return
    await deleteGoal({ data: { id: entry.id } })
    return
  }
  if (!row) return
  const share = Boolean(row.shareChanged)
  const reminder = Boolean(row.reminderChanged)
  if (isUnsyncedCreate('goal', row)) {
    await createGoal({
      data: {
        id: row.id,
        title: row.title,
        description: row.description,
        status: row.status,
        priority: row.priority,
        dueDate: row.dueDate || null,
        tags: row.tags,
        workspaceId: row.workspaceId,
      },
    })
    if (share || row.isPublic) {
      await setGoalPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
    }
    if (reminder || row.reminderEnabled === false) {
      await setGoalReminderEnabled({
        data: { id: row.id, enabled: row.reminderEnabled !== false },
      })
    }
    return
  }
  await updateGoal({
    data: {
      id: row.id,
      title: row.title,
      description: row.description,
      priority: row.priority,
      dueDate: row.dueDate || null,
      status: row.status,
      tags: row.tags,
    },
  })
  if (share) {
    await setGoalPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
  }
  if (reminder) {
    await setGoalReminderEnabled({
      data: { id: row.id, enabled: row.reminderEnabled !== false },
    })
  }
}

async function syncIdea(entry: PendingEntry, row: LocalIdea | null): Promise<void> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('idea', row)) return
    await deleteIdea({ data: { id: entry.id } })
    return
  }
  if (!row) return
  if (isUnsyncedCreate('idea', row)) {
    await createIdea({
      data: {
        id: row.id,
        title: row.title,
        content: row.content,
        tags: row.tags,
        isPinned: row.isPinned,
        isPublic: row.isPublic,
        workspaceId: row.workspaceId,
      },
    })
    return
  }
  await updateIdea({
    data: {
      id: row.id,
      title: row.title,
      content: row.content,
      isPinned: row.isPinned,
      isPublic: row.isPublic,
      tags: row.tags,
    },
  })
}

async function syncEvent(entry: PendingEntry, row: LocalEvent | null): Promise<void> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('event', row)) return
    await deleteEvent({ data: { id: entry.id } })
    return
  }
  if (!row) return
  const share = Boolean(row.shareChanged)
  const reminder = Boolean(row.reminderChanged)
  if (isUnsyncedCreate('event', row)) {
    await createEvent({
      data: {
        id: row.id,
        title: row.title,
        description: row.description,
        startTime: row.startTime,
        endTime: row.endTime,
        location: row.location ?? '',
        meetingUrl: row.meetingUrl ?? '',
        isAllDay: row.isAllDay,
        workspaceId: row.workspaceId,
      },
    })
    if (share || row.isPublic) {
      await setEventPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
    }
    if (reminder || row.reminderEnabled === false) {
      await setEventReminderEnabled({
        data: { id: row.id, enabled: row.reminderEnabled !== false },
      })
    }
    return
  }
  await updateEvent({
    data: {
      id: row.id,
      title: row.title,
      description: row.description,
      startTime: row.startTime,
      endTime: row.endTime,
      location: row.location || null,
      meetingUrl: row.meetingUrl || null,
      isAllDay: row.isAllDay,
    },
  })
  if (share) {
    await setEventPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
  }
  if (reminder) {
    await setEventReminderEnabled({
      data: { id: row.id, enabled: row.reminderEnabled !== false },
    })
  }
}

async function syncForm(entry: PendingEntry, row: LocalForm | null): Promise<void> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('form', row)) return
    await deleteForm({ data: { id: entry.id } })
    return
  }
  if (!row) return
  const detailFields =
    row.detailFields && row.detailFields.length > 0
      ? row.detailFields
      : row.fields.map((label) => ({ label, type: 'text', required: false }))
  const fields = detailFields.map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    required: field.required,
    options: field.options,
  }))
  if (isUnsyncedCreate('form', row)) {
    await createForm({
      data: {
        id: row.id,
        title: row.title,
        description: row.description,
        fields: detailFields.map((field) => field.label),
        workspaceId: row.workspaceId,
      },
    })
    if (row.detailFields && row.detailFields.length > 0) {
      await updateForm({
        data: { id: row.id, title: row.title, description: row.description, fields },
      })
    }
    if (row.isPublished) {
      await setFormPublished({ data: { id: row.id, published: true } })
    }
    if (row.isClosed) {
      await setFormClosed({ data: { id: row.id, closed: true } })
    }
    return
  }
  if (fields.length > 0) {
    await updateForm({
      data: { id: row.id, title: row.title, description: row.description, fields },
    })
  }
  if (row.shareChanged) {
    await setFormPublished({ data: { id: row.id, published: Boolean(row.isPublished) } })
    await setFormClosed({ data: { id: row.id, closed: Boolean(row.isClosed) } })
  }
}

async function syncFlow(entry: PendingEntry, row: LocalFlow | null): Promise<void> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('flow', row)) return
    await deleteFlow({ data: { id: entry.id } })
    return
  }
  if (!row) return
  if (isUnsyncedCreate('flow', row)) {
    await createFlow({
      data: {
        id: row.id,
        name: row.name,
        description: row.description,
        kind: row.kind,
        workspaceId: row.workspaceId ?? null,
      },
    })
    if (row.detailSteps || row.detailTriggers) {
      await updateFlow({
        data: {
          id: row.id,
          name: row.name,
          description: row.description,
          steps: (row.detailSteps ?? []).map((step) => ({
            title: step.title,
            detail: step.detail,
          })),
          triggers: (row.detailTriggers ?? []).map((step) => ({
            title: step.title,
            detail: step.detail,
          })),
        },
      })
    }
    if (row.shareChanged || row.isPublic) {
      await setFlowPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
    }
    return
  }
  await updateFlow({
    data: {
      id: row.id,
      name: row.name,
      description: row.description,
      steps: row.detailSteps
        ? row.detailSteps.map((step) => ({ title: step.title, detail: step.detail }))
        : undefined,
      triggers: row.detailTriggers
        ? row.detailTriggers.map((step) => ({ title: step.title, detail: step.detail }))
        : undefined,
    },
  })
  if (row.shareChanged) {
    await setFlowPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
  }
}

function parseMetadataObject(raw: string | null | undefined): Record<string, unknown> {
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

function vaultSyncMetadata(row: LocalVaultItem): string {
  const base = {
    ...parseMetadataObject(row.metadata),
    ...parseMetadataObject(row.pendingMetadata),
  }
  const baseItemType =
    typeof base.itemType === 'string' && base.itemType
      ? base.itemType
      : typeof base.type === 'string' && base.type
        ? base.type
        : null
  const itemType = row.pendingType || row.itemType || row.type || baseItemType || 'login'
  const baseDek = typeof base.dek === 'string' && base.dek ? base.dek : null
  const dek = row.dek || baseDek
  const isPublic = typeof row.isPublic === 'boolean' ? row.isPublic : base.isPublic === true
  const isGuest =
    typeof row.isGuest === 'boolean' ? row.isGuest : base.isGuest === true || isPublic
  const isShared =
    typeof row.isShared === 'boolean' ? row.isShared : base.isShared === true || isPublic
  return JSON.stringify({
    ...base,
    itemType,
    dek,
    isPublic,
    isGuest,
    isShared,
  })
}

async function syncVault(entry: PendingEntry, row: LocalVaultItem | null): Promise<void> {
  if (entry.action === 'delete' || row?.pendingKind === 'delete') {
    if (isUnsyncedCreate('vault', row)) return
    await deleteVaultSecret({ data: { id: entry.id } })
    return
  }
  if (!row) return
  const fields = vaultFieldsFromRow(row)
  const metadata = vaultSyncMetadata(row)
  if (isUnsyncedCreate('vault', row)) {
    await createVaultSecret({
      data: {
        id: row.id,
        type: row.pendingType || row.itemType || row.type || 'login',
        title: row.name,
        metadata,
        fields,
        workspaceId: row.workspaceId ?? null,
      },
    })
    if (row.shareChanged || row.isPublic) {
      await setVaultSecretPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
    }
    return
  }
  await updateVaultSecret({
    data: {
      id: row.id,
      title: row.name,
      type: row.pendingType || row.itemType || row.type || undefined,
      metadata,
      fields,
      ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
    },
  })
  if (row.shareChanged) {
    await setVaultSecretPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
  }
}

function totpMetadataFallback(row: LocalTotpItem): string {
  return JSON.stringify({
    ...parseMetadataObject(row.metadata),
    issuer: row.issuer,
    accountName: row.accountName,
    url: row.url,
    algorithm: row.algorithm,
    digits: row.digits,
    period: row.period,
    dek: row.dek,
    isPublic: row.isPublic === true,
    isGuest: row.isGuest === true || row.isPublic === true,
    isShared: row.isShared === true || row.isPublic === true,
  })
}

async function syncTotp(entry: PendingEntry, row: LocalTotpItem | null): Promise<void> {
  if (entry.action === 'delete' || row?.pendingKind === 'delete') {
    if (isUnsyncedCreate('totp', row)) return
    await deleteTotpSecret({ data: { id: entry.id } })
    return
  }
  if (!row) return
  const account =
    [row.pendingAccount, row.issuer, row.accountName, row.account].find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    ) ?? 'Authenticator'
  const metadata = row.pendingMetadata ?? totpMetadataFallback(row)
  if (isUnsyncedCreate('totp', row)) {
    await createTotpSecret({
      data: {
        id: row.id,
        account,
        encryptedSecret: row.encryptedSecret,
        metadata,
        workspaceId: row.workspaceId ?? null,
      },
    })
    if (row.shareChanged || row.isPublic) {
      await setTotpSecretPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
    }
    return
  }
  await updateTotpSecret({
    data: {
      id: row.id,
      account,
      encryptedSecret: row.encryptedSecret,
      metadata,
      ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
    },
  })
  if (row.shareChanged) {
    await setTotpSecretPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
  }
}

async function syncAgent(entry: PendingEntry, row: LocalAgentSession | null): Promise<void> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('agent', row)) return
    await deleteAgentSession({ data: { id: entry.id } })
    return
  }
  if (!row) return
  if (isUnsyncedCreate('agent', row)) {
    await createAgentSession({
      data: { id: row.id, title: row.title, workspaceId: row.workspaceId },
    })
    if (row.shareChanged || row.isPublic) {
      await setAgentSessionPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
    }
    return
  }
  await updateAgentSession({
    data: { id: row.id, title: row.title, isPinned: row.isPinned },
  })
  if (row.shareChanged) {
    await setAgentSessionPublic({ data: { id: row.id, isPublic: Boolean(row.isPublic) } })
  }
}

const SERVER_MOVE_KIND: Record<ObjectKind, string> = {
  goal: 'goal',
  idea: 'note',
  event: 'event',
  form: 'form',
  flow: 'flow',
  vault: 'credential',
  totp: 'totp',
  agent: 'agent_session',
}

async function syncMove(entry: PendingEntry): Promise<{
  row: Record<string, unknown>
  previousWorkspaceId: string | null
}> {
  const local = (await getLocalRow(entry.kind, entry.id).catch(() => null)) as
    | Record<string, unknown>
    | null
  const target =
    entry.targetWorkspaceId !== undefined
      ? entry.targetWorkspaceId
      : (local?.pendingMoveTarget as string | null | undefined) ??
        (local?.workspaceId as string | null | undefined) ??
        null
  const source =
    entry.sourceWorkspaceId ??
    (local?.pendingMoveSource as string | null | undefined) ??
    null
  const result = await moveObjectToWorkspace({
    data: {
      kind: SERVER_MOVE_KIND[entry.kind],
      id: entry.id,
      targetWorkspaceId: target,
      sourceWorkspaceId: source,
    },
  })
  const entity = (result.entity ?? result.row ?? {}) as Record<string, unknown>
  return {
    row: {
      ...entity,
      id: result.entityId ?? entity.id ?? entry.id,
      workspaceId: result.workspaceId ?? null,
      isWorkspace: Boolean(result.workspaceId),
      updatedAt: result.updatedAt ?? entity.updatedAt,
    },
    previousWorkspaceId: result.previousWorkspaceId ?? source,
  }
}

async function finalizeMoveSuccess(
  entry: PendingEntry,
  serverRow: Record<string, unknown>,
  previousWorkspaceId: string | null,
): Promise<void> {
  const acked = await ackPending(entry.key, entry.revision)
  if (!acked) return
  await finalizeWorkspaceMoveLocally(
    entry.kind,
    entry.id,
    serverRow,
    previousWorkspaceId,
  )
  dispatchSynced(entry)
}

async function syncEntry(entry: PendingEntry): Promise<LocalRow | null> {
  const row = await getLocalRow(entry.kind, entry.id)
  switch (entry.kind) {
    case 'goal':
      await syncGoal(entry, row as LocalGoal | null)
      break
    case 'idea':
      await syncIdea(entry, row as LocalIdea | null)
      break
    case 'event':
      await syncEvent(entry, row as LocalEvent | null)
      break
    case 'form':
      await syncForm(entry, row as LocalForm | null)
      break
    case 'flow':
      await syncFlow(entry, row as LocalFlow | null)
      break
    case 'vault':
      await syncVault(entry, row as LocalVaultItem | null)
      break
    case 'totp':
      await syncTotp(entry, row as LocalTotpItem | null)
      break
    case 'agent':
      await syncAgent(entry, row as LocalAgentSession | null)
      break
  }
  return row
}

async function finalizeSuccess(entry: PendingEntry, snapshot: LocalRow | null): Promise<void> {
  const acked = await ackPending(entry.key, entry.revision)
  if (!acked) return
  if (entry.action === 'delete') {
    const current = await getLocalRow(entry.kind, entry.id)
    if (snapshot) {
      const trashItem = trashItemFromLocalRow(entry.kind, snapshot)
      if (trashItem) await upsertTrashCacheItem(trashItem)
    }
    if (current && current.updatedAt === snapshot?.updatedAt) {
      await removeLocalRow(entry.kind, entry.id)
    } else if (!current) {
      await removeLocalRow(entry.kind, entry.id).catch(() => {})
    }
    await removeCacheRow(entry.kind, entry.id)
    dispatchSynced(entry)
    return
  }
  if (!snapshot) {
    // No local row is left to push (already synced or discarded), so leave the
    // server and cache row intact; only clear the stale queue entry.
    dispatchSynced(entry)
    return
  }
  const current = await getLocalRow(entry.kind, entry.id)
  if (!current || current.updatedAt === snapshot.updatedAt) {
    await putCacheRow(entry.kind, snapshot)
    await removeLocalRow(entry.kind, entry.id)
    dispatchSynced(entry)
  }
}


async function flushAgentExtras(): Promise<void> {
  const messages = await listPendingAgentMessages().catch(() => [])
  for (const message of messages) {
    if (!enabled || !isOnline()) break
    try {
      await runAgentTurn({ data: { sessionId: message.sessionId, content: message.content } })
      await deleteLocalAgentMessage(message.id)
      dispatchExtraSynced(message.sessionId)
    } catch {
      /* retried on the next flush */
    }
  }
  const checkpoints = await listPendingAgentCheckpoints().catch(() => [])
  for (const checkpoint of checkpoints) {
    if (!enabled || !isOnline()) break
    try {
      await addAgentCheckpoint({
        data: {
          id: checkpoint.sessionId,
          summary: checkpoint.summary,
          next: checkpoint.next,
          kind: checkpoint.kind,
        },
      })
      await deleteLocalAgentCheckpoint(checkpoint.id)
      dispatchExtraSynced(checkpoint.sessionId)
    } catch {
      /* retried on the next flush */
    }
  }
}

function dispatchExtraSynced(sessionId: string): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('kylrix-local-synced', { detail: { kind: 'agent', id: sessionId } }),
  )
}

async function recoverOrphanedPendingRows(): Promise<void> {
  const existing = await listPending().catch(() => [])
  const queued = new Set(existing.map((entry) => entry.key))
  for (const kind of SYNC_KINDS) {
    const rows = await listLocalRows(kind).catch(() => [])
    for (const row of rows) {
      if (!isPendingRow(row)) continue
      const record = row as Record<string, unknown>
      const moveKey = pendingMoveKey(kind, row.id)
      if (record.pendingMove === true) {
        if (!queued.has(moveKey)) {
          await enqueuePendingMove(kind, row.id, {
            sourceWorkspaceId:
              (record.pendingMoveSource as string | null | undefined) ?? null,
            targetWorkspaceId:
              (record.pendingMoveTarget as string | null | undefined) ?? null,
          })
          queued.add(moveKey)
        }
        if (!hasNonMovePending(kind, record)) continue
      }
      const key = pendingKey(kind, row.id)
      if (queued.has(key)) continue
      const action: PendingAction =
        kind === 'vault' || kind === 'totp'
          ? record.pendingKind === 'delete'
            ? 'delete'
            : 'upsert'
          : record.pendingDelete === true
            ? 'delete'
            : 'upsert'
      await enqueuePending(kind, row.id, action)
      queued.add(key)
    }
  }
}

async function flushQueue(force = false): Promise<void> {
  if (!started || !enabled || flushing || !isOnline()) return
  flushing = true
  try {
    if (!recoveredOrphans) {
      try {
        await recoverOrphanedPendingRows()
        recoveredOrphans = true
      } catch {
        /* retried on the next flush */
      }
    }
    const pending = await listPending()
    let earliestRetry: number | null = null
    for (const entry of pending) {
      if (!isSyncEnabled()) break
      if (!isOnline()) break
      if (entry.nextAttemptAt && entry.nextAttemptAt > Date.now() && !force) {
        earliestRetry =
          earliestRetry === null
            ? entry.nextAttemptAt
            : Math.min(earliestRetry, entry.nextAttemptAt)
        continue
      }
      const row = await getLocalRow(entry.kind, entry.id).catch(() => null)
      if (entry.action === 'delete' && isUnsyncedCreate(entry.kind, row)) {
        if (await ackPending(entry.key, entry.revision)) {
          await removeLocalRow(entry.kind, entry.id)
          await removeCacheRow(entry.kind, entry.id)
          if (isTrashableKind(entry.kind)) await removeTrashCacheItem(entry.kind, entry.id)
          dispatchSynced(entry)
        }
        continue
      }
      try {
        if (entry.action === 'move') {
          const moved = await syncMove(entry)
          await finalizeMoveSuccess(entry, moved.row, moved.previousWorkspaceId)
        } else {
          const snapshot = await syncEntry(entry)
          await finalizeSuccess(entry, snapshot)
        }
      } catch (error) {
        dispatchSyncError(entry, error)
        const attempts = entry.attempts + 1
        const delay = Math.min(RETRY_MAX, RETRY_BASE * 2 ** Math.min(attempts, 6))
        const nextAttemptAt = Date.now() + delay
        await updatePending(entry, { attempts, nextAttemptAt })
        earliestRetry =
          earliestRetry === null ? nextAttemptAt : Math.min(earliestRetry, nextAttemptAt)
      }
    }
    if (isSyncEnabled() && isOnline()) {
      await flushAgentExtras()
    }
    if (earliestRetry !== null && isSyncEnabled()) {
      scheduleRetry(earliestRetry)
    }
  } finally {
    flushing = false
    if (rerunRequested && isSyncEnabled()) {
      rerunRequested = false
      scheduleFlush(0)
    }
  }
}

function scheduleRetry(at: number): void {
  if (retryTimer !== null) window.clearTimeout(retryTimer)
  const delay = Math.max(50, at - Date.now())
  retryTimer = window.setTimeout(() => {
    retryTimer = null
    void flushQueue()
  }, delay)
}

function scheduleFlush(delay: number): void {
  if (!started || !enabled) return
  if (flushing) {
    rerunRequested = true
    return
  }
  const target = Date.now() + delay
  if (flushTimer !== null) {
    if (flushTimerAt <= target) return
    window.clearTimeout(flushTimer)
  }
  flushTimerAt = target
  flushTimer = window.setTimeout(() => {
    flushTimer = null
    flushTimerAt = 0
    void flushQueue()
  }, delay)
}

export function nudgeSync(options: { typing?: boolean } = {}): void {
  if (!started || !enabled) return
  scheduleFlush(options.typing ? TYPING_DEBOUNCE : DISCRETE_DEBOUNCE)
}

export function flushImmediately(): void {
  if (!started || !enabled) return
  if (flushing) {
    rerunRequested = true
    return
  }
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer)
    flushTimer = null
    flushTimerAt = 0
  }
  void flushQueue(true)
}

export function setSyncEnabled(next: boolean): void {
  if (enabled === next) return
  enabled = next
  if (!enabled) {
    if (flushTimer !== null) window.clearTimeout(flushTimer)
    if (retryTimer !== null) window.clearTimeout(retryTimer)
    flushTimer = null
    retryTimer = null
    flushTimerAt = 0
    return
  }
  recoveredOrphans = false
  scheduleFlush(0)
}

export function initSyncEngine(): () => void {
  if (typeof window === 'undefined') return () => {}
  if (started) return cleanupListeners ?? (() => {})
  started = true

  const onQueued = (event: Event) => {
    const detail = (
      event as CustomEvent<{ entry?: PendingEntry; typing?: boolean } | null>
    ).detail
    if (!enabled || !detail?.entry) return
    const elapsed = Date.now() - detail.entry.queuedAt
    let delay = detail.typing ? TYPING_DEBOUNCE : DISCRETE_DEBOUNCE
    if (elapsed + delay > HARD_CEILING) delay = Math.max(0, HARD_CEILING - elapsed)
    scheduleFlush(delay)
  }
  const onOnline = () => {
    if (enabled) scheduleFlush(0)
  }
  const onOffline = () => {
    if (flushTimer !== null) window.clearTimeout(flushTimer)
    if (retryTimer !== null) window.clearTimeout(retryTimer)
    flushTimer = null
    retryTimer = null
    flushTimerAt = 0
  }

  window.addEventListener('kylrix-local-queued', onQueued)
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)

  cleanupListeners = () => {
    window.removeEventListener('kylrix-local-queued', onQueued)
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    if (flushTimer !== null) window.clearTimeout(flushTimer)
    if (retryTimer !== null) window.clearTimeout(retryTimer)
    flushTimer = null
    retryTimer = null
    flushTimerAt = 0
    started = false
    enabled = false
    flushing = false
    rerunRequested = false
    recoveredOrphans = false
    cleanupListeners = null
  }
  return cleanupListeners
}
