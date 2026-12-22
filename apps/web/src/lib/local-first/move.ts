import {
  getLocalRow,
  listLocalRowsSync,
  removeLocalRow,
  saveLocalRow,
  stripLocalMarkers,
} from './registry'
import type { LocalRow } from './registry'
import type { ObjectKind } from './queue'
import { cancelPendingUpsert, enqueuePending, enqueuePendingMove } from './queue'
import {
  listCacheSync,
  readCache,
  readCacheEntry,
  readCacheSync,
  writeCache,
} from '../offline/store'
import {
  putVaultCacheRow,
  putVaultTotpCacheRow,
} from './vault-cache'

export type MoveObjectLocalInput = {
  kind: ObjectKind
  id: string
  targetWorkspaceId: string | null
  sourceWorkspaceId?: string | null
  row?: Record<string, unknown> | null
  title?: string
  prepareRow?: (
    base: Record<string, unknown>,
    context: { sourceWorkspaceId: string | null; targetWorkspaceId: string | null },
  ) => Promise<Record<string, unknown> | null | undefined>
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) }
  }
  if (typeof raw !== 'string' || !raw.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...(parsed as Record<string, unknown>) }
    }
  } catch {
    /* ignore malformed metadata */
  }
  return {}
}

function workspaceMetadata(
  raw: unknown,
  targetWorkspaceId: string | null,
  updatedAt: string,
): string {
  return JSON.stringify({
    ...parseJsonObject(raw),
    isWorkspace: Boolean(targetWorkspaceId),
    workspaceId: targetWorkspaceId,
    projectId: targetWorkspaceId,
    updatedAt,
  })
}

function workspaceTags(raw: unknown, targetWorkspaceId: string | null): string[] {
  const tags = (Array.isArray(raw) ? raw : [])
    .map((tag) => String(tag).trim())
    .filter(Boolean)
    .filter((tag) => !/^(?:project|workspace|ws):/i.test(tag))
  if (targetWorkspaceId) tags.push(`project:${targetWorkspaceId}`)
  return Array.from(new Set(tags))
}

function normalizeTarget(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const trimmed = String(value).trim()
  if (!trimmed) return null
  const lowered = trimmed.toLowerCase()
  if (
    lowered === 'personal' ||
    lowered === 'inbox' ||
    lowered === 'default' ||
    lowered === 'guest'
  ) {
    return null
  }
  return trimmed
}

export function hasNonMovePending(kind: ObjectKind, row: Record<string, unknown>): boolean {
  if (row.pendingDelete === true) return true
  if (row.shareChanged === true || row.reminderChanged === true) return true
  if (kind === 'vault' || kind === 'totp') {
    return Boolean(
      row.pendingKind === 'create' ||
        row.pendingKind === 'update' ||
        row.pendingKind === 'delete' ||
        row.pendingType ||
        row.pendingAccount ||
        row.pendingSend,
    )
  }
  return Boolean(
    row.pendingAction === 'create' ||
      row.pendingAction === 'update' ||
      row.pendingSend,
  )
}

export function isUnsyncedLocalCreate(
  kind: ObjectKind,
  row: Record<string, unknown>,
): boolean {
  if (kind === 'vault' || kind === 'totp') return row.pendingKind === 'create'
  return row.pendingAction === 'create'
}

export function applyWorkspaceMoveFields<T extends LocalRow>(
  kind: ObjectKind,
  row: T,
  targetWorkspaceId: string | null,
  updatedAt: string,
): T {
  const target = normalizeTarget(targetWorkspaceId)
  const next = { ...(row as Record<string, unknown>) }
  next.updatedAt = updatedAt
  next.workspaceId = target
  next.isWorkspace = Boolean(target)

  if (kind === 'goal' || kind === 'agent') {
    next.projectId = target
  }

  if (kind === 'idea' || kind === 'goal') {
    next.tags = workspaceTags(next.tags, target)
  }

  if (kind === 'vault' || kind === 'totp') {
    next.workspaceIds = target ? [target] : []
    next.metadata = workspaceMetadata(next.metadata, target, updatedAt)
    if (typeof next.pendingMetadata === 'string') {
      next.pendingMetadata = workspaceMetadata(next.pendingMetadata, target, updatedAt)
    }
  } else if (
    kind === 'idea' ||
    kind === 'goal' ||
    kind === 'event' ||
    kind === 'form' ||
    kind === 'agent'
  ) {
    next.metadata = workspaceMetadata(next.metadata, target, updatedAt)
  }

  return next as T
}

export async function writeMovedRowToCaches(
  kind: ObjectKind,
  row: Record<string, unknown>,
  userIdHint?: string | null,
): Promise<void> {
  const stripped = stripLocalMarkers(row)
  if (kind === 'vault') {
    await putVaultCacheRow(
      stripped as unknown as Parameters<typeof putVaultCacheRow>[0],
      userIdHint,
    )
    return
  }
  if (kind === 'totp') {
    await putVaultTotpCacheRow(
      stripped as unknown as Parameters<typeof putVaultTotpCacheRow>[0],
      userIdHint,
    )
    return
  }

  const cacheName =
    kind === 'goal'
      ? 'goals'
      : kind === 'idea'
        ? 'ideas'
        : kind === 'event'
          ? 'events'
          : kind === 'form'
            ? 'forms'
            : kind === 'flow'
              ? 'flows'
              : 'agent-sessions'
  const existing = await readCache<Record<string, unknown>>(cacheName).catch(() => [])
  const index = existing.findIndex((item) => item.id === row.id)
  const next =
    index === -1
      ? [stripped, ...existing]
      : existing.map((item, itemIndex) => (itemIndex === index ? stripped : item))
  await writeCache(cacheName, next)

  const detailCacheName =
    kind === 'form'
      ? `form:${row.id}`
      : kind === 'flow'
        ? `flow:${row.id}`
        : kind === 'agent'
          ? `agent:session:${row.id}`
          : null
  if (detailCacheName) {
    const detail = await readCacheEntry<Record<string, unknown>>(detailCacheName).catch(
      () => null,
    )
    if (detail?.items.length) {
      const updatedDetail = detail.items.map((item) =>
        item.id === row.id ? { ...item, ...stripped } : item,
      )
      await writeCache(detailCacheName, updatedDetail)
    }
  }
}

export function dispatchObjectMoved(detail: {
  kind: ObjectKind
  id: string
  workspaceId: string | null
  previousWorkspaceId: string | null
}): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('kylrix-object-moved', { detail }))
  if (detail.kind === 'vault') {
    window.dispatchEvent(new CustomEvent('kylrix:vault-changed', { detail }))
  } else if (detail.kind === 'totp') {
    window.dispatchEvent(new CustomEvent('kylrix:totp-changed', { detail }))
  }
}

function findCachedRow(kind: ObjectKind, id: string): Record<string, unknown> | null {
  const names =
    kind === 'vault'
      ? ['vault:secrets']
      : kind === 'totp'
        ? ['vault:totp']
        : kind === 'agent'
          ? ['agent-sessions', `agent:session:${id}`]
          : kind === 'form'
            ? ['forms', `form:${id}`]
            : kind === 'flow'
              ? ['flows', `flow:${id}`]
              : kind === 'goal'
                ? ['goals']
                : kind === 'idea'
                  ? ['ideas']
                  : ['events']
  for (const name of names) {
    const entry = readCacheSync<Record<string, unknown>>(name)
    const row = entry?.items.find((item) => item.id === id)
    if (row) return row
  }
  const prefixes =
    kind === 'vault'
      ? ['vault_credentials_']
      : kind === 'totp'
        ? ['vault_totp_']
        : []
  for (const prefix of prefixes) {
    for (const entry of listCacheSync<Record<string, unknown>>(prefix)) {
      const row = entry.items.find((item) => item.id === id)
      if (row) return row
    }
  }
  const local = listLocalRowsSync(kind).find((row) => row.id === id)
  return (local as Record<string, unknown> | undefined) ?? null
}

export async function moveObjectLocalFirst(
  input: MoveObjectLocalInput,
): Promise<Record<string, unknown>> {
  const { kind, id } = input
  const targetWorkspaceId = normalizeTarget(input.targetWorkspaceId)
  const local = await getLocalRow(kind, id).catch(() => null)
  const base =
    (local as Record<string, unknown> | null) ??
    input.row ??
    findCachedRow(kind, id) ??
    { id }

  if (base.pendingDelete === true || base.pendingKind === 'delete') {
    return base
  }

  const rawSource =
    typeof base.workspaceId === 'string' && base.workspaceId
      ? base.workspaceId
      : input.sourceWorkspaceId ?? null
  const sourceWorkspaceId = normalizeTarget(rawSource)

  if (sourceWorkspaceId === targetWorkspaceId && local) {
    return base
  }

  const preparedPatch = input.prepareRow
    ? await input.prepareRow(base, { sourceWorkspaceId, targetWorkspaceId })
    : null
  const preparedBase = preparedPatch ? { ...base, ...preparedPatch } : base
  const now = new Date().toISOString()
  const moved = applyWorkspaceMoveFields(
    kind,
    preparedBase as LocalRow,
    targetWorkspaceId,
    now,
  ) as Record<string, unknown>
  moved.localOnly = true

  if (isUnsyncedLocalCreate(kind, base)) {
    await saveLocalRow(kind, moved as LocalRow)
    await enqueuePending(kind, id, 'upsert')
    await writeMovedRowToCaches(kind, moved).catch(() => undefined)
    dispatchObjectMoved({ kind, id, workspaceId: targetWorkspaceId, previousWorkspaceId: sourceWorkspaceId })
    return moved
  }

  if (preparedPatch && (kind === 'vault' || kind === 'totp')) {
    await cancelPendingUpsert(kind, id)
    delete moved.pendingKind
    delete moved.pendingType
    delete moved.pendingAccount
    delete moved.pendingPatch
    delete moved.pendingBaseUpdatedAt
    delete moved.shareChanged
  }

  moved.pendingMove = true
  moved.pendingMoveSource = sourceWorkspaceId
  moved.pendingMoveTarget = targetWorkspaceId
  await saveLocalRow(kind, moved as LocalRow)
  await enqueuePendingMove(kind, id, {
    sourceWorkspaceId,
    targetWorkspaceId,
  })
  await writeMovedRowToCaches(kind, moved).catch(() => undefined)
  dispatchObjectMoved({ kind, id, workspaceId: targetWorkspaceId, previousWorkspaceId: sourceWorkspaceId })
  return moved
}

export async function finalizeWorkspaceMoveLocally(
  kind: ObjectKind,
  id: string,
  serverRow: Record<string, unknown>,
  previousWorkspaceId: string | null,
): Promise<void> {
  const current = (await getLocalRow(kind, id).catch(() => null)) as
    | Record<string, unknown>
    | null
  const targetWorkspaceId = normalizeTarget(serverRow.workspaceId)
  const updatedAt = String(serverRow.updatedAt ?? new Date().toISOString())

  if (current && hasNonMovePending(kind, current)) {
    const keep = applyWorkspaceMoveFields(kind, current as LocalRow, targetWorkspaceId, updatedAt) as
      Record<string, unknown>
    delete keep.pendingMove
    delete keep.pendingMoveSource
    delete keep.pendingMoveTarget
    await saveLocalRow(kind, keep as LocalRow)
  } else {
    await removeLocalRow(kind, id).catch(() => undefined)
  }

  await writeMovedRowToCaches(kind, serverRow).catch(() => undefined)
  dispatchObjectMoved({
    kind,
    id,
    workspaceId: targetWorkspaceId,
    previousWorkspaceId,
  })
}
