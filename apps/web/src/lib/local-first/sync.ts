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
  saveLocalRow,
  stripLocalMarkers,
} from './registry'
import type { LocalRow } from './registry'
import { invalidateCacheFreshness, readCache, writeCache } from '../offline/store'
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
import { createFeedItem, deleteFeedItem, updateFeedItem } from '../../server/feed'
import type { LocalFeedItem } from '../offline/feed-store'
import { createEvent, deleteEvent, setEventPublic, setEventReminderEnabled, updateEvent } from '../../server/events'
import type { LocalEvent } from '../offline/event-store'
import {
  createForm,
  deleteForm,
  setFormClosed,
  setFormPublic,
  updateForm,
} from '../../server/forms'
import type { LocalForm } from '../offline/form-store'
import { createFlow, deleteFlow, setFlowPublic, updateFlow } from '../../server/flows'
import type { FlowStep } from '../../server/flows'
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
  createInboxChannelFn,
  createInboxThreadFn,
  deleteInboxChannelFn,
  deleteInboxConversationFn,
  deleteInboxMessageFn,
  renameInboxChannelFn,
  syncInboxConversationFn,
  upsertInboxMessageFn,
  upsertInboxThreadMessageFn,
} from '../../server/inbox'
import type {
  LocalInboxChannel,
  LocalInboxConversation,
  LocalInboxMessage,
  LocalInboxThread,
  LocalInboxThreadMessage,
} from '../offline/inbox-store'
import {
  deleteLocalInboxConversation,
  deleteLocalInboxMessage,
  getLocalInboxConversation,
  getLocalInboxMessage,
  getLocalInboxThread,
  saveLocalInboxChannel,
  saveLocalInboxConversation,
  saveLocalInboxMessage,
  saveLocalInboxThread,
  saveLocalInboxThreadMessage,
} from '../offline/inbox-store'
import { restoreTrashItem } from '../../server/trash'
import { normalizeFormClosesAt } from '../form-closure'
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
  'feed',
  'inbox',
  'inbox_message',
  'inbox_channel',
  'inbox_thread',
  'inbox_thread_message',
]

let started = false
let enabled = false
let flushing = false
let rerunRequested = false
let recoveredOrphans = false
let flushTimer: number | null = null
let flushTimerAt = 0
let retryTimer: number | null = null
let activeFlushPromise: Promise<void> | null = null
let flushForceRequested = false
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

function dispatchConflict(entry: PendingEntry, conflict: SyncConflict): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent('kylrix-local-sync-conflict', {
      detail: { kind: entry.kind, id: entry.id, conflict },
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
  if (previous && compareMergePreference(previous as LocalRow, stripped) > 0) {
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

type SyncConflict = 'stale' | 'trashed'

type SyncResult = {
  updatedAt?: string | null
  conflict?: SyncConflict
  currentUpdatedAt?: string | null
}

type LocalPatch = Record<string, unknown> | null

function pendingPatchOf(row: LocalRow): LocalPatch {
  const patch = (row as Record<string, unknown>).pendingPatch
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null
  return patch as Record<string, unknown>
}

function expectedBaseOf(row: LocalRow | null): string | null | undefined {
  if (!row) return undefined
  const record = row as Record<string, unknown>
  if (!Object.prototype.hasOwnProperty.call(record, 'pendingBaseUpdatedAt')) return undefined
  const value = record.pendingBaseUpdatedAt
  return typeof value === 'string' && value ? value : null
}

function patchHas(patch: LocalPatch, key: string): boolean {
  return patch ? Object.prototype.hasOwnProperty.call(patch, key) : true
}

function patchAny(patch: LocalPatch, ...keys: string[]): boolean {
  return !patch || keys.some((key) => Object.prototype.hasOwnProperty.call(patch, key))
}

function patchTouches(patch: LocalPatch, ...keys: string[]): boolean {
  return patch
    ? keys.some((key) => Object.prototype.hasOwnProperty.call(patch, key))
    : false
}

function resultOf(value: unknown): SyncResult {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const conflict =
    record.conflict === 'stale' || record.conflict === 'trashed' ? record.conflict : undefined
  return {
    ...(typeof record.updatedAt === 'string' ? { updatedAt: record.updatedAt } : {}),
    ...(conflict ? { conflict } : {}),
    ...(conflict && typeof record.currentUpdatedAt === 'string'
      ? { currentUpdatedAt: record.currentUpdatedAt }
      : conflict
        ? { currentUpdatedAt: null }
        : {}),
  }
}

function conflictFrom(result: SyncResult): SyncResult | null {
  return result.conflict ? result : null
}

function advanceVersion(version: string | null | undefined, result: SyncResult): string | null | undefined {
  return result.updatedAt ?? version
}

async function syncGoal(entry: PendingEntry, row: LocalGoal | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('goal', row)) return {}
    return resultOf(
      await deleteGoal({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const share = Boolean(row.shareChanged) || patchTouches(patch, 'isPublic', 'isGuest')
  const reminder = Boolean(row.reminderChanged) || patchTouches(patch, 'reminderEnabled')
  if (isUnsyncedCreate('goal', row)) {
    const created = resultOf(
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
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (share || row.isPublic) {
      const result = resultOf(
        await setGoalPublic({
          data: { id: row.id, isPublic: Boolean(row.isPublic), expectedUpdatedAt: version ?? null },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    if (reminder || row.reminderEnabled === false) {
      const result = resultOf(
        await setGoalReminderEnabled({
          data: {
            id: row.id,
            enabled: row.reminderEnabled !== false,
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const hasPrimary = patchAny(patch, 'title', 'description', 'priority', 'dueDate', 'status', 'tags')
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      title?: string
      description?: string
      priority?: string
      dueDate?: string | null
      status?: string
      tags?: string[]
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (patchHas(patch, 'title')) payload.title = row.title
    if (patchHas(patch, 'description')) payload.description = row.description
    if (patchHas(patch, 'priority')) payload.priority = row.priority
    if (patchHas(patch, 'dueDate')) payload.dueDate = row.dueDate || null
    if (patchHas(patch, 'status')) payload.status = row.status
    if (patchHas(patch, 'tags')) payload.tags = row.tags
    const result = resultOf(await updateGoal({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const result = resultOf(
      await setGoalPublic({
        data: { id: row.id, isPublic: Boolean(row.isPublic), expectedUpdatedAt: version ?? null },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (reminder) {
    const result = resultOf(
      await setGoalReminderEnabled({
        data: {
          id: row.id,
          enabled: row.reminderEnabled !== false,
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  return { updatedAt: version ?? null }
}

async function syncIdea(entry: PendingEntry, row: LocalIdea | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('idea', row)) return {}
    return resultOf(
      await deleteIdea({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  if (isUnsyncedCreate('idea', row)) {
    return resultOf(
      await createIdea({
        data: {
          id: row.id,
          title: row.title,
          content: row.content,
          tags: row.tags,
          isPinned: row.isPinned,
          isPublic: Boolean(row.isPublic),
          isPublished: Boolean(row.isPublished),
          isArticle: Boolean(row.isArticle),
          workspaceId: row.workspaceId,
        },
      }),
    )
  }
  const patch = pendingPatchOf(row)
  const payload: {
    id: string
    expectedUpdatedAt?: string | null
    title?: string
    content?: string
    isPinned?: boolean
    isPublic?: boolean
    isGuest?: boolean
    isPublished?: boolean
    isArticle?: boolean
    tags?: string[]
  } = { id: row.id, expectedUpdatedAt: expected ?? null }
  if (patchHas(patch, 'title')) payload.title = row.title
  if (patchHas(patch, 'content')) payload.content = row.content
  if (patchHas(patch, 'isPinned')) payload.isPinned = row.isPinned
  if (patchHas(patch, 'isPublic')) payload.isPublic = row.isPublic
  if (patchHas(patch, 'isGuest')) payload.isGuest = row.isGuest
  if (patchHas(patch, 'isPublished')) payload.isPublished = row.isPublished
  if (patchHas(patch, 'isArticle')) payload.isArticle = row.isArticle
  if (patchHas(patch, 'tags')) payload.tags = row.tags
  return resultOf(await updateIdea({ data: payload }))
}

async function syncEvent(entry: PendingEntry, row: LocalEvent | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('event', row)) return {}
    return resultOf(
      await deleteEvent({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const share = Boolean(row.shareChanged) || patchTouches(patch, 'isPublic', 'isGuest')
  const reminder = Boolean(row.reminderChanged) || patchTouches(patch, 'reminderEnabled')
  if (isUnsyncedCreate('event', row)) {
    const created = resultOf(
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
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (share || row.isPublic) {
      const result = resultOf(
        await setEventPublic({
          data: { id: row.id, isPublic: Boolean(row.isPublic), expectedUpdatedAt: version ?? null },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    if (reminder || row.reminderEnabled === false) {
      const result = resultOf(
        await setEventReminderEnabled({
          data: {
            id: row.id,
            enabled: row.reminderEnabled !== false,
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const hasPrimary = patchAny(
    patch,
    'title',
    'description',
    'startTime',
    'endTime',
    'location',
    'meetingUrl',
    'isAllDay',
  )
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      title?: string
      description?: string
      startTime?: string
      endTime?: string
      location?: string | null
      meetingUrl?: string | null
      isAllDay?: boolean
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (patchHas(patch, 'title')) payload.title = row.title
    if (patchHas(patch, 'description')) payload.description = row.description
    if (patchHas(patch, 'startTime')) payload.startTime = row.startTime
    if (patchHas(patch, 'endTime')) payload.endTime = row.endTime
    if (patchHas(patch, 'location')) payload.location = row.location || null
    if (patchHas(patch, 'meetingUrl')) payload.meetingUrl = row.meetingUrl || null
    if (patchHas(patch, 'isAllDay')) payload.isAllDay = row.isAllDay
    const result = resultOf(await updateEvent({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const result = resultOf(
      await setEventPublic({
        data: { id: row.id, isPublic: Boolean(row.isPublic), expectedUpdatedAt: version ?? null },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (reminder) {
    const result = resultOf(
      await setEventReminderEnabled({
        data: {
          id: row.id,
          enabled: row.reminderEnabled !== false,
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  return { updatedAt: version ?? null }
}

async function syncForm(entry: PendingEntry, row: LocalForm | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('form', row)) return {}
    return resultOf(
      await deleteForm({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const detailFields =
    row.detailFields && row.detailFields.length > 0
      ? row.detailFields
      : row.fields.map((label) => ({ id: label, label, type: 'text', required: false, options: [] }))
  const fields = detailFields.map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    required: field.required,
    options: field.options,
  }))
  const share = Boolean(row.shareChanged) || patchTouches(patch, 'isPublic', 'isGuest')
  const closedTouched = patchTouches(patch, 'isClosed')
  const closesAtTouched = patchTouches(patch, 'closesAt')
  const closesAt = normalizeFormClosesAt(row.closesAt)
  const isPoll = Boolean(row.isPoll)
  const pollPublicVotes = isPoll && Boolean(row.pollPublicVotes)
  const pollPublicIdentity = isPoll && Boolean(row.pollPublicIdentity)
  const allowResponseEdit = row.allowResponseEdit !== false
  const allowMultipleSubmissions = Boolean(row.allowMultipleSubmissions)
  const responseSettingsPatch = patchAny(
    patch,
    'isPoll',
    'pollPublicVotes',
    'pollPublicIdentity',
    'allowResponseEdit',
    'allowMultipleSubmissions',
  )

  if (isUnsyncedCreate('form', row)) {
    const created = resultOf(
      await createForm({
        data: {
          id: row.id,
          title: row.title,
          description: row.description,
          fields,
          workspaceId: row.workspaceId,
          isPoll,
          pollPublicVotes,
          pollPublicIdentity,
          allowResponseEdit,
          allowMultipleSubmissions,
          closesAt,
        },
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (row.detailFields && row.detailFields.length > 0) {
      const result = resultOf(
        await updateForm({
          data: {
            id: row.id,
            title: row.title,
            description: row.description,
            fields,
            isPoll,
            pollPublicVotes,
            pollPublicIdentity,
            allowResponseEdit,
            allowMultipleSubmissions,
            closesAt,
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    if (row.isPublic) {
      const result = resultOf(
        await setFormPublic({
          data: { id: row.id, isPublic: true, expectedUpdatedAt: version ?? null },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    if (row.isClosed) {
      const result = resultOf(
        await setFormClosed({
          data: { id: row.id, closed: true, expectedUpdatedAt: version ?? null },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const sendFields = patch
    ? patchHas(patch, 'detailFields') && fields.length > 0
    : fields.length > 0
  const hasPrimary =
    !patch ||
    patchHas(patch, 'title') ||
    patchHas(patch, 'description') ||
    sendFields ||
    responseSettingsPatch ||
    closesAtTouched
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      title?: string
      description?: string
      fields?: typeof fields
      isPoll?: boolean
      pollPublicVotes?: boolean
      pollPublicIdentity?: boolean
      allowResponseEdit?: boolean
      allowMultipleSubmissions?: boolean
      closesAt?: string | null
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (patchHas(patch, 'title')) payload.title = row.title
    if (patchHas(patch, 'description')) payload.description = row.description
    if (sendFields) payload.fields = fields
    if (responseSettingsPatch) {
      payload.isPoll = isPoll
      payload.pollPublicVotes = pollPublicVotes
      payload.pollPublicIdentity = pollPublicIdentity
      payload.allowResponseEdit = allowResponseEdit
      payload.allowMultipleSubmissions = allowMultipleSubmissions
    }
    if (closesAtTouched) payload.closesAt = closesAt
    const result = resultOf(await updateForm({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const shared = resultOf(
      await setFormPublic({
        data: {
          id: row.id,
          isPublic: Boolean(row.isPublic),
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(shared)) return shared
    version = advanceVersion(version, shared)
  }
  if (closedTouched || (share && Boolean(row.isClosed))) {
    const closed = resultOf(
      await setFormClosed({
        data: {
          id: row.id,
          closed: Boolean(row.isClosed),
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(closed)) return closed
    version = advanceVersion(version, closed)
  }
  return { updatedAt: version ?? null }
}

function mapFlowSteps(steps: FlowStep[] | undefined) {
  return steps?.map((step) => ({
    ...(step.title ? { title: step.title } : {}),
    ...(step.detail ? { detail: step.detail } : {}),
    ...(step.actionId ? { actionId: step.actionId } : {}),
    ...(step.flowId ? { flowId: step.flowId } : {}),
    ...(step.params ? { params: step.params } : {}),
    ...(step.condition ? { condition: step.condition } : {}),
    ...(step.continueOnError ? { continueOnError: true } : {}),
    ...(step.type ? { type: step.type } : {}),
    ...(step.entityKinds?.length ? { entityKinds: step.entityKinds } : {}),
    ...(step.tags?.length ? { tags: step.tags } : {}),
  }))
}

async function syncFlow(entry: PendingEntry, row: LocalFlow | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('flow', row)) return {}
    return resultOf(
      await deleteFlow({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const share = Boolean(row.shareChanged) || patchTouches(patch, 'isPublic', 'isGuest')
  if (isUnsyncedCreate('flow', row)) {
    const created = resultOf(
      await createFlow({
        data: {
          id: row.id,
          name: row.name,
          description: row.description,
          kind: row.kind,
          workspaceId: row.workspaceId ?? null,
        },
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (row.detailSteps || row.detailTriggers) {
      const result = resultOf(
        await updateFlow({
          data: {
            id: row.id,
            name: row.name,
            description: row.description,
            steps: mapFlowSteps(row.detailSteps),
            triggers: mapFlowSteps(row.detailTriggers),
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    if (share || row.isPublic) {
      const result = resultOf(
        await setFlowPublic({
          data: { id: row.id, isPublic: Boolean(row.isPublic), expectedUpdatedAt: version ?? null },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const hasPrimary = patchAny(patch, 'name', 'description', 'steps', 'triggers')
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      name?: string
      description?: string
      steps?: ReturnType<typeof mapFlowSteps>
      triggers?: ReturnType<typeof mapFlowSteps>
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (patchHas(patch, 'name')) payload.name = row.name
    if (patchHas(patch, 'description')) payload.description = row.description
    if (patchHas(patch, 'steps')) payload.steps = mapFlowSteps(row.detailSteps)
    if (patchHas(patch, 'triggers')) payload.triggers = mapFlowSteps(row.detailTriggers)
    const result = resultOf(await updateFlow({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const result = resultOf(
      await setFlowPublic({
        data: { id: row.id, isPublic: Boolean(row.isPublic), expectedUpdatedAt: version ?? null },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  return { updatedAt: version ?? null }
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


async function syncVault(entry: PendingEntry, row: LocalVaultItem | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete' || row?.pendingKind === 'delete') {
    if (isUnsyncedCreate('vault', row)) return {}
    return resultOf(
      await deleteVaultSecret({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const share =
    Boolean(row.shareChanged) ||
    patchTouches(patch, 'isPublic', 'isGuest', 'isShared')
  if (isUnsyncedCreate('vault', row)) {
    const created = resultOf(
      await createVaultSecret({
        data: {
          id: row.id,
          type: row.pendingType || row.itemType || row.type || 'login',
          title: row.name,
          metadata: vaultSyncMetadata(row),
          fields: vaultFieldsFromRow(row),
          workspaceId: row.workspaceId ?? null,
        },
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (share || row.isPublic) {
      const result = resultOf(
        await setVaultSecretPublic({
          data: {
            id: row.id,
            isPublic: Boolean(row.isPublic),
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const fieldsAll = vaultFieldsFromRow(row)
  const fields: Record<string, string | null> = patch
    ? Object.fromEntries(
        Object.entries(fieldsAll).filter(([key]) => patchHas(patch, key)),
      )
    : fieldsAll
  const metadataChanged =
    patchAny(patch, 'pendingMetadata', 'dek', 'type', 'itemType', 'pendingType')
  const titleChanged = patchHas(patch, 'name')
  const typeChanged = patchAny(patch, 'type', 'itemType', 'pendingType')
  const workspaceChanged = patch ? patchHas(patch, 'workspaceId') : Boolean(row.workspaceId)
  const hasPrimary =
    !patch ||
    titleChanged ||
    typeChanged ||
    Object.keys(fields).length > 0 ||
    metadataChanged ||
    workspaceChanged
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      title?: string
      type?: string
      metadata?: string
      fields?: Record<string, string | null>
      workspaceId?: string | null
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (titleChanged) payload.title = row.name
    if (typeChanged) payload.type = row.pendingType || row.itemType || row.type || 'login'
    if (Object.keys(fields).length > 0) payload.fields = fields
    if (metadataChanged) payload.metadata = vaultSyncMetadata(row)
    if (workspaceChanged) payload.workspaceId = row.workspaceId ?? null
    const result = resultOf(await updateVaultSecret({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const result = resultOf(
      await setVaultSecretPublic({
        data: {
          id: row.id,
          isPublic: Boolean(row.isPublic),
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  return { updatedAt: version ?? null }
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

async function syncTotp(entry: PendingEntry, row: LocalTotpItem | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete' || row?.pendingKind === 'delete') {
    if (isUnsyncedCreate('totp', row)) return {}
    return resultOf(
      await deleteTotpSecret({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const account =
    [row.pendingAccount, row.issuer, row.accountName, row.account].find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    ) ?? 'Authenticator'
  const share =
    Boolean(row.shareChanged) ||
    patchTouches(patch, 'isPublic', 'isGuest', 'isShared')
  if (isUnsyncedCreate('totp', row)) {
    const created = resultOf(
      await createTotpSecret({
        data: {
          id: row.id,
          account,
          encryptedSecret: row.encryptedSecret,
          metadata: row.pendingMetadata ?? totpMetadataFallback(row),
          workspaceId: row.workspaceId ?? null,
        },
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (share || row.isPublic) {
      const result = resultOf(
        await setTotpSecretPublic({
          data: {
            id: row.id,
            isPublic: Boolean(row.isPublic),
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const accountChanged = patchAny(
    patch,
    'account',
    'accountName',
    'issuer',
    'url',
    'pendingAccount',
  )
  const secretChanged = patchAny(patch, 'encryptedSecret')
  const metadataChanged = patchAny(
    patch,
    'pendingMetadata',
    'issuer',
    'accountName',
    'url',
    'algorithm',
    'digits',
    'period',
    'dek',
  )
  const workspaceChanged = patch ? patchHas(patch, 'workspaceId') : Boolean(row.workspaceId)
  const hasPrimary = !patch || accountChanged || secretChanged || metadataChanged || workspaceChanged
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      account?: string
      encryptedSecret?: string
      metadata?: string
      workspaceId?: string | null
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (accountChanged) payload.account = account
    if (secretChanged) payload.encryptedSecret = row.encryptedSecret
    if (metadataChanged) payload.metadata = row.pendingMetadata ?? totpMetadataFallback(row)
    if (workspaceChanged) payload.workspaceId = row.workspaceId ?? null
    const result = resultOf(await updateTotpSecret({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const result = resultOf(
      await setTotpSecretPublic({
        data: {
          id: row.id,
          isPublic: Boolean(row.isPublic),
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  return { updatedAt: version ?? null }
}

async function syncAgent(entry: PendingEntry, row: LocalAgentSession | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('agent', row)) return {}
    return resultOf(
      await deleteAgentSession({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  const patch = pendingPatchOf(row)
  const share = Boolean(row.shareChanged) || patchTouches(patch, 'isPublic')
  if (isUnsyncedCreate('agent', row)) {
    const created = resultOf(
      await createAgentSession({
        data: { id: row.id, title: row.title, workspaceId: row.workspaceId },
      }),
    )
    if (conflictFrom(created)) return created
    let version = advanceVersion(expected, created)
    if (share || row.isPublic) {
      const result = resultOf(
        await setAgentSessionPublic({
          data: {
            id: row.id,
            isPublic: Boolean(row.isPublic),
            expectedUpdatedAt: version ?? null,
          },
        }),
      )
      if (conflictFrom(result)) return result
      version = advanceVersion(version, result)
    }
    return { updatedAt: version ?? null }
  }

  let version: string | null | undefined = expected
  const hasPrimary = patchAny(patch, 'title', 'isPinned')
  if (hasPrimary) {
    const payload: {
      id: string
      expectedUpdatedAt?: string | null
      title?: string
      isPinned?: boolean
    } = { id: row.id, expectedUpdatedAt: expected ?? null }
    if (patchHas(patch, 'title')) payload.title = row.title
    if (patchHas(patch, 'isPinned')) payload.isPinned = row.isPinned
    const result = resultOf(await updateAgentSession({ data: payload }))
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  if (share) {
    const result = resultOf(
      await setAgentSessionPublic({
        data: {
          id: row.id,
          isPublic: Boolean(row.isPublic),
          expectedUpdatedAt: version ?? null,
        },
      }),
    )
    if (conflictFrom(result)) return result
    version = advanceVersion(version, result)
  }
  return { updatedAt: version ?? null }
}

function feedObjectsPayload(row: LocalFeedItem) {
  return (Array.isArray(row.objects) ? row.objects : []).slice(0, 24).map((entry) => ({
    entityKind: entry.entityKind,
    entityId: entry.entityId,
    title: entry.title,
    summary: entry.summary,
    href: entry.href,
  }))
}

async function syncFeed(entry: PendingEntry, row: LocalFeedItem | null): Promise<SyncResult> {
  const expected = expectedBaseOf(row)
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('feed', row)) return {}
    return resultOf(
      await deleteFeedItem({ data: { id: entry.id, expectedUpdatedAt: expected ?? null } }),
    )
  }
  if (!row) return {}
  if (isUnsyncedCreate('feed', row)) {
    return resultOf(
      await createFeedItem({
        data: {
          id: row.id,
          title: row.title,
          body: row.body,
          summary: row.summary,
          category: row.category,
          coverColor: row.coverColor,
          format: row.format,
          href: row.href,
          objects: feedObjectsPayload(row),
        },
      }),
    )
  }
  const patch = pendingPatchOf(row)
  const payload: {
    id: string
    expectedUpdatedAt?: string | null
    title?: string
    body?: string
    summary?: string | null
    category?: string
    coverColor?: string | null
    format?: string
    isPinned?: boolean
    isPublished?: boolean
    href?: string | null
    objects?: ReturnType<typeof feedObjectsPayload>
  } = { id: row.id, expectedUpdatedAt: expected ?? null }
  if (patchHas(patch, 'title')) payload.title = row.title
  if (patchHas(patch, 'body')) payload.body = row.body
  if (patchHas(patch, 'summary')) payload.summary = row.summary
  if (patchHas(patch, 'category')) payload.category = row.category
  if (patchHas(patch, 'coverColor')) payload.coverColor = row.coverColor
  if (patchHas(patch, 'format')) payload.format = row.format
  if (patchHas(patch, 'isPinned')) payload.isPinned = row.isPinned
  if (patchHas(patch, 'isPublished')) payload.isPublished = row.isPublished
  if (patchHas(patch, 'href')) payload.href = row.href
  if (patchHas(patch, 'objects')) payload.objects = feedObjectsPayload(row)
  return resultOf(await updateFeedItem({ data: payload }))
}

function isInboxSyncKind(kind: ObjectKind): boolean {
  return (
    kind === 'inbox' ||
    kind === 'inbox_message' ||
    kind === 'inbox_channel' ||
    kind === 'inbox_thread' ||
    kind === 'inbox_thread_message'
  )
}

async function persistInboxConversation(
  conversation: Parameters<typeof saveLocalInboxConversation>[0],
  replacedId?: string,
): Promise<void> {
  if (replacedId && replacedId !== conversation.id) {
    await deleteLocalInboxConversation(replacedId)
  }
  await saveLocalInboxConversation({
    ...conversation,
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
    pendingPatch: null,
    asAgentId: null,
  })
}

async function bumpLocalConversationLastMessage(
  conversationId: string,
  patch: {
    lastMessageId?: string | null
    lastMessageAt?: string | null
    lastMessageText?: string | null
    lastMessageSenderId?: string | null
  },
): Promise<void> {
  const current = await getLocalInboxConversation(conversationId)
  if (!current) return
  if (patch.lastMessageId && current.lastMessageId === patch.lastMessageId) return
  await saveLocalInboxConversation({
    ...current,
    lastMessageId: patch.lastMessageId ?? current.lastMessageId,
    lastMessageAt: patch.lastMessageAt ?? current.lastMessageAt,
    lastMessageText: patch.lastMessageText ?? current.lastMessageText,
    lastMessageSenderId: patch.lastMessageSenderId ?? current.lastMessageSenderId,
    interactionCount: current.interactionCount + 1,
    updatedAt: patch.lastMessageAt ?? current.updatedAt,
  })
}

async function syncInbox(
  entry: PendingEntry,
  row: LocalInboxConversation | null,
): Promise<SyncResult> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('inbox', row)) return {}
    await deleteInboxConversationFn({
      data: { conversationId: entry.id, asAgentId: row?.asAgentId ?? null },
    })
    return { updatedAt: new Date().toISOString() }
  }
  if (!row) return {}
  const participants = row.participants
  const others = participants.filter((participant) => participant.id !== row.creatorId)
  const syncParticipants = row.type === 'direct' ? others : participants
  const created = await syncInboxConversationFn({
    data: {
      id: row.id,
      type: row.type,
      inboxType: row.inboxType,
      name: row.name,
      workspaceId: row.workspaceId,
      participantIds: syncParticipants.map((participant) => participant.id),
      participants: syncParticipants.map((participant) => ({
        id: participant.id,
        kind: participant.kind,
      })),
      asAgentId: row.asAgentId ?? null,
    },
  })
  await persistInboxConversation(created, row.id)
  return { updatedAt: created.updatedAt }
}

async function syncInboxMessage(
  entry: PendingEntry,
  row: LocalInboxMessage | null,
): Promise<SyncResult> {
  if (entry.action === 'delete') {
    if (!row) return {}
    if (!isUnsyncedCreate('inbox_message', row)) {
      await deleteInboxMessageFn({
        data: {
          id: entry.id,
          conversationId: row.conversationId,
          asAgentId: row.asAgentId ?? null,
        },
      })
    }
    await deleteLocalInboxMessage(entry.id)
    return { updatedAt: new Date().toISOString() }
  }
  if (!row) return {}
  const isEdit = row.pendingAction === 'update'
  const created = await upsertInboxMessageFn({
    data: {
      id: row.id,
      conversationId: row.conversationId,
      channelId: row.channelId,
      replyToMessageId: row.replyTo ?? null,
      content: row.content,
      isEncrypted: row.isEncrypted,
      asAgentId: row.asAgentId ?? null,
    },
  })
  await saveLocalInboxMessage({
    ...created,
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
    asAgentId: undefined,
  })
  if (isEdit) {
    const current = await getLocalInboxConversation(row.conversationId)
    if (current && current.lastMessageId === created.id) {
      await saveLocalInboxConversation({
        ...current,
        lastMessageText: created.content,
        updatedAt: created.updatedAt,
      })
    }
  } else {
    await bumpLocalConversationLastMessage(row.conversationId, {
      lastMessageId: created.id,
      lastMessageAt: created.createdAt,
      lastMessageText: created.content,
      lastMessageSenderId: created.senderId,
    })
  }
  return { updatedAt: created.updatedAt }
}

async function syncInboxChannel(
  entry: PendingEntry,
  row: LocalInboxChannel | null,
): Promise<SyncResult> {
  if (entry.action === 'delete') {
    if (isUnsyncedCreate('inbox_channel', row)) return {}
    if (!row) return {}
    await deleteInboxChannelFn({
      data: {
        conversationId: row.conversationId,
        channelId: entry.id,
        asAgentId: row.asAgentId ?? null,
      },
    })
    return { updatedAt: new Date().toISOString() }
  }
  if (!row) return {}
  const created =
    row.pendingAction === 'create' || row.localOnly
      ? await createInboxChannelFn({
          data: {
            id: row.id,
            conversationId: row.conversationId,
            name: row.name,
            slug: row.slug,
            kind: row.kind,
            asAgentId: row.asAgentId ?? null,
          },
        })
      : await renameInboxChannelFn({
          data: {
            conversationId: row.conversationId,
            channelId: row.id,
            name: row.name,
            asAgentId: row.asAgentId ?? null,
          },
        })
  await saveLocalInboxChannel({
    ...created,
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
    asAgentId: undefined,
  })
  return { updatedAt: created.updatedAt }
}

async function syncInboxThread(
  entry: PendingEntry,
  row: LocalInboxThread | null,
): Promise<SyncResult> {
  if (entry.action === 'delete' || !row) return {}
  const created = await createInboxThreadFn({
    data: {
      id: row.id,
      messageId: row.targetId,
      title: row.title,
      asAgentId: row.asAgentId ?? null,
    },
  })
  await saveLocalInboxThread({
    ...created,
    conversationId: row.conversationId,
    asAgentId: undefined,
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
  })
  const message = await getLocalInboxMessage(row.targetId)
  if (message) {
    await saveLocalInboxMessage({
      ...message,
      threadCount: Math.max(message.threadCount, 1),
    })
  }
  return { updatedAt: created.updatedAt }
}

async function syncInboxThreadMessage(
  entry: PendingEntry,
  row: LocalInboxThreadMessage | null,
): Promise<SyncResult> {
  if (entry.action === 'delete' || !row) return {}
  const isEdit = row.pendingAction === 'update'
  const created = await upsertInboxThreadMessageFn({
    data: {
      id: row.id,
      threadId: row.threadId,
      content: row.content,
      isEncrypted: row.isEncrypted,
      asAgentId: row.asAgentId ?? null,
    },
  })
  const thread = await getLocalInboxThread(row.threadId)
  await saveLocalInboxThreadMessage({
    ...created,
    conversationId: row.conversationId ?? thread?.conversationId,
    localOnly: false,
    pendingAction: undefined,
    pendingDelete: false,
    asAgentId: undefined,
  })
  if (thread) {
    await saveLocalInboxThread({
      ...thread,
      messageCount: Math.max(thread.messageCount ?? 0, 1),
      updatedAt: isEdit ? created.updatedAt : created.createdAt,
    })
    if (!isEdit) {
      await bumpLocalConversationLastMessage(thread.conversationId, {
        lastMessageAt: created.createdAt,
        lastMessageText: created.content,
        lastMessageSenderId: created.senderId,
      })
    }
  }
  return { updatedAt: created.updatedAt }
}

async function syncRestore(entry: PendingEntry, row: LocalRow | null): Promise<SyncResult> {
  if (isUnsyncedCreate(entry.kind, row)) return {}
  try {
    return resultOf(
      await restoreTrashItem({
        data: {
          kind: entry.kind,
          id: entry.id,
          expectedUpdatedAt: entry.expectedUpdatedAt ?? null,
        },
      }),
    )
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) {
      return { conflict: 'trashed' }
    }
    throw error
  }
}

const SERVER_MOVE_KIND: Partial<Record<ObjectKind, string>> = {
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
  let vault:
    | {
        title: string
        type: string
        fields: Record<string, string | null>
        metadata: string
      }
    | undefined
  let totp:
    | { account: string; encryptedSecret: string; metadata: string }
    | undefined
  if (entry.kind === 'vault') {
    if (!local) throw new Error('Vault item is not ready to move')
    const row = local as unknown as LocalVaultItem
    vault = {
      title: row.name,
      type: row.pendingType || row.itemType || row.type || 'login',
      fields: vaultFieldsFromRow(row),
      metadata: vaultSyncMetadata(row),
    }
  } else if (entry.kind === 'totp') {
    if (!local) throw new Error('Authenticator is not ready to move')
    const row = local as unknown as LocalTotpItem
    const account =
      [row.pendingAccount, row.issuer, row.accountName, row.account].find(
        (value): value is string => typeof value === 'string' && value.trim().length > 0,
      ) ?? 'Authenticator'
    totp = {
      account,
      encryptedSecret: row.encryptedSecret,
      metadata: row.pendingMetadata ?? totpMetadataFallback(row),
    }
  }
  const serverKind = SERVER_MOVE_KIND[entry.kind]
  if (!serverKind) throw new Error('This item cannot be moved between workspaces')
  const result = await moveObjectToWorkspace({
    data: {
      kind: serverKind,
      id: entry.id,
      targetWorkspaceId: target,
      sourceWorkspaceId: source,
      vault,
      totp,
    },
  })
  const entity = result.entity as Record<string, unknown>
  return {
    row: {
      ...entity,
      id: result.entityId,
      workspaceId: result.workspaceId ?? null,
      isWorkspace: Boolean(result.workspaceId),
      updatedAt: result.updatedAt,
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

type SyncEntryOutcome = {
  snapshot: LocalRow | null
  result: SyncResult
}

const MAX_STALE_REBASES = 3

async function syncEntry(entry: PendingEntry): Promise<SyncEntryOutcome> {
  for (let attempt = 0; ; attempt += 1) {
    const snapshot = await getLocalRow(entry.kind, entry.id)
    let result: SyncResult = {}
    if (entry.action === 'restore') {
      result = await syncRestore(entry, snapshot)
    } else {
      switch (entry.kind) {
        case 'goal':
          result = await syncGoal(entry, snapshot as LocalGoal | null)
          break
        case 'idea':
          result = await syncIdea(entry, snapshot as LocalIdea | null)
          break
        case 'event':
          result = await syncEvent(entry, snapshot as LocalEvent | null)
          break
        case 'form':
          result = await syncForm(entry, snapshot as LocalForm | null)
          break
        case 'flow':
          result = await syncFlow(entry, snapshot as LocalFlow | null)
          break
        case 'vault':
          result = await syncVault(entry, snapshot as LocalVaultItem | null)
          break
        case 'totp':
          result = await syncTotp(entry, snapshot as LocalTotpItem | null)
          break
        case 'agent':
          result = await syncAgent(entry, snapshot as LocalAgentSession | null)
          break
        case 'feed':
          result = await syncFeed(entry, snapshot as LocalFeedItem | null)
          break
        case 'inbox':
          result = await syncInbox(entry, snapshot as LocalInboxConversation | null)
          break
        case 'inbox_message':
          result = await syncInboxMessage(entry, snapshot as LocalInboxMessage | null)
          break
        case 'inbox_channel':
          result = await syncInboxChannel(entry, snapshot as LocalInboxChannel | null)
          break
        case 'inbox_thread':
          result = await syncInboxThread(entry, snapshot as LocalInboxThread | null)
          break
        case 'inbox_thread_message':
          result = await syncInboxThreadMessage(entry, snapshot as LocalInboxThreadMessage | null)
          break
      }
    }
    if (
      result.conflict === 'stale' &&
      entry.action === 'upsert' &&
      !isUnsyncedCreate(entry.kind, snapshot)
    ) {
      if (attempt < MAX_STALE_REBASES) {
        const latest = await getLocalRow(entry.kind, entry.id).catch(() => null)
        if (latest && !isUnsyncedCreate(entry.kind, latest)) {
          const nextBase = result.currentUpdatedAt ?? null
          const latestBase =
            Object.prototype.hasOwnProperty.call(latest, 'pendingBaseUpdatedAt')
              ? ((latest as Record<string, unknown>).pendingBaseUpdatedAt ?? null)
              : undefined
          if (latestBase === nextBase) return { snapshot, result }
          await saveLocalRow(entry.kind, {
            ...latest,
            pendingBaseUpdatedAt: nextBase,
          } as LocalRow)
          continue
        }
      }
      throw new Error('Sync version conflict')
    }
    return { snapshot, result }
  }
}

function dispatchTrashRestored(entry: PendingEntry): void {
  if (typeof window === 'undefined') return
  if (entry.kind === 'vault' || entry.kind === 'totp') {
    window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
  }
  if (entry.kind === 'totp') {
    window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
  }
  window.dispatchEvent(
    new CustomEvent('kylrix-local-restored', {
      detail: { kind: entry.kind, id: entry.id },
    }),
  )
  window.dispatchEvent(new CustomEvent('kylrix:trash-changed'))
}

function clearTrashFields<T extends LocalRow>(row: T, updatedAt: string | null): T {
  const copy = { ...stripLocalMarkers(row) } as Record<string, unknown>
  delete copy.deletedAt
  delete copy.isTrashed
  delete copy.isTrash
  delete copy.isDeleted
  if (updatedAt) copy.updatedAt = updatedAt
  return copy as T
}

async function finalizeConflict(
  entry: PendingEntry,
  snapshot: LocalRow | null,
  conflict: SyncConflict,
): Promise<void> {
  const acked = await ackPending(entry.key, entry.revision)
  if (!acked) return
  const current = await getLocalRow(entry.kind, entry.id).catch(() => null)
  const matchesSnapshot = !current || !snapshot || current.updatedAt === snapshot.updatedAt
  if (entry.action === 'delete') {
    // A stale delete lost to a newer server version (for example a restore or
    // edit); discard the tombstone without removing the restored active cache.
    if (matchesSnapshot) await removeLocalRow(entry.kind, entry.id).catch(() => {})
    if (conflict === 'trashed') await removeCacheRow(entry.kind, entry.id).catch(() => {})
    dispatchConflict(entry, conflict)
    dispatchSynced(entry)
    return
  }
  if (entry.action === 'restore') {
    if (matchesSnapshot) await removeLocalRow(entry.kind, entry.id).catch(() => {})
    await removeTrashCacheItem(entry.kind, entry.id).catch(() => {})
    dispatchConflict(entry, conflict)
    dispatchTrashRestored(entry)
    dispatchSynced(entry)
    return
  }
  if (matchesSnapshot) await removeLocalRow(entry.kind, entry.id).catch(() => {})
  await removeCacheRow(entry.kind, entry.id).catch(() => {})
  dispatchConflict(entry, conflict)
  dispatchSynced(entry)
}

async function finalizeSuccess(
  entry: PendingEntry,
  snapshot: LocalRow | null,
  result: SyncResult,
): Promise<void> {
  const acked = await ackPending(entry.key, entry.revision)
  if (!acked) return
  const serverUpdatedAt = result.updatedAt ?? null
  if (entry.action === 'delete') {
    const current = await getLocalRow(entry.kind, entry.id)
    if (snapshot) {
      const trashSnapshot = stripLocalMarkers(
        serverUpdatedAt
          ? { ...snapshot, updatedAt: serverUpdatedAt, deletedAt: serverUpdatedAt }
          : snapshot,
      )
      const trashItem = trashItemFromLocalRow(entry.kind, trashSnapshot)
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
  if (entry.action === 'restore') {
    await removeTrashCacheItem(entry.kind, entry.id).catch(() => {})
    const current = (await getLocalRow(entry.kind, entry.id).catch(() => null)) as
      | (LocalRow & Record<string, unknown>)
      | null
    if (current) {
      const pendingCreate = isUnsyncedCreate(entry.kind, current)
      const pendingPatch = current.pendingPatch
      const hasVaultPendingFields =
        (pendingPatch !== null && pendingPatch !== undefined) ||
        current.shareChanged === true ||
        current.pendingMetadata !== undefined ||
        current.pendingAccount !== undefined ||
        current.pendingType !== undefined
      const pendingUpdate =
        entry.kind === 'vault' || entry.kind === 'totp'
          ? current.pendingKind === 'update' ||
            current.pendingKind === 'create' ||
            hasVaultPendingFields
          : current.pendingAction === 'update' || current.pendingAction === 'create'
      if (pendingCreate || pendingUpdate) {
        const next: Record<string, unknown> = {
          ...current,
          pendingBaseUpdatedAt: pendingCreate
            ? null
            : (serverUpdatedAt ?? current.pendingBaseUpdatedAt ?? null),
        }
        delete next.deletedAt
        delete next.isTrashed
        delete next.isTrash
        delete next.isDeleted
        if (entry.kind === 'vault' || entry.kind === 'totp') {
          next.pendingKind = pendingCreate ? 'create' : 'update'
        } else {
          delete next.pendingDelete
          next.pendingAction = pendingCreate ? 'create' : 'update'
        }
        await saveLocalRow(entry.kind, next as LocalRow)
        await enqueuePending(entry.kind, entry.id, 'upsert')
      } else {
        const restored = clearTrashFields(current, serverUpdatedAt)
        await putCacheRow(entry.kind, restored).catch(() => {})
        await removeLocalRow(entry.kind, entry.id).catch(() => {})
      }
    } else if (snapshot) {
      const restored = clearTrashFields(snapshot, serverUpdatedAt)
      await putCacheRow(entry.kind, restored).catch(() => {})
    } else if (entry.kind !== 'vault' && entry.kind !== 'totp') {
      await invalidateCacheFreshness(CACHE_BY_KIND[entry.kind]).catch(() => undefined)
    }
    dispatchTrashRestored(entry)
    dispatchSynced(entry)
    return
  }
  if (!snapshot) {
    // No local row is left to push (already synced or discarded), so leave the
    // server and cache row intact; only clear the stale queue entry.
    dispatchSynced(entry)
    return
  }
  if (isInboxSyncKind(entry.kind)) {
    if (serverUpdatedAt) {
      const current = await getLocalRow(entry.kind, entry.id)
      if (current) {
        await saveLocalRow(entry.kind, {
          ...current,
          updatedAt: serverUpdatedAt,
          localOnly: false,
          pendingAction: undefined,
          pendingDelete: false,
        } as LocalRow)
      }
    }
    dispatchSynced(entry)
    return
  }
  let finalSnapshot = serverUpdatedAt
    ? { ...snapshot, updatedAt: serverUpdatedAt }
    : snapshot
  if (entry.kind === 'form') {
    const cached = await readCache<Record<string, unknown>>(CACHE_BY_KIND.form).catch(() => [])
    const cachedRow = cached.find((row) => row.id === entry.id) ?? null
    const currentRow = (await getLocalRow('form', entry.id).catch(() => null)) as
      | Record<string, unknown>
      | null
    const responseCount = Math.max(
      Number((snapshot as unknown as Record<string, unknown>).responseCount ?? 0) || 0,
      Number(cachedRow?.responseCount ?? 0) || 0,
      Number(currentRow?.responseCount ?? 0) || 0,
    )
    finalSnapshot = { ...finalSnapshot, responseCount } as LocalRow
  }
  const current = await getLocalRow(entry.kind, entry.id)
  if (!current || current.updatedAt === snapshot.updatedAt) {
    await putCacheRow(entry.kind, finalSnapshot)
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

async function runFlushPass(force: boolean): Promise<void> {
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
        await removeTrashCacheItem(entry.kind, entry.id)
        dispatchSynced(entry)
      }
      continue
    }
    try {
      if (entry.action === 'move') {
        const moved = await syncMove(entry)
        await finalizeMoveSuccess(entry, moved.row, moved.previousWorkspaceId)
      } else {
        const { snapshot, result } = await syncEntry(entry)
        if (result.conflict) {
          await finalizeConflict(entry, snapshot, result.conflict)
        } else {
          await finalizeSuccess(entry, snapshot, result)
        }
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
}

async function flushQueue(force = false): Promise<void> {
  if (!started || !enabled || !isOnline()) return
  if (flushing) {
    rerunRequested = true
    if (force) flushForceRequested = true
    await activeFlushPromise
    return
  }
  flushForceRequested = force
  const shouldRerun = () => rerunRequested && enabled && isOnline()
  const promise = (async () => {
    flushing = true
    try {
      do {
        const forceThisPass = flushForceRequested
        flushForceRequested = false
        rerunRequested = false
        await runFlushPass(forceThisPass)
      } while (shouldRerun())
    } finally {
      flushing = false
      activeFlushPromise = null
      flushForceRequested = false
      rerunRequested = false
    }
  })()
  activeFlushPromise = promise
  await promise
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

export async function flushPendingNow(): Promise<void> {
  if (!started || !enabled || !isOnline()) return
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer)
    flushTimer = null
    flushTimerAt = 0
  }
  await flushQueue(true)
}

export function flushImmediately(): void {
  if (!started || !enabled) return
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
  if (started) return cleanupListeners as () => void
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
    activeFlushPromise = null
    flushForceRequested = false
    cleanupListeners = null
  }
  return cleanupListeners
}
