import { createLocalStore } from './store'

export type ObjectHistoryKind =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent'
  | 'vault'
  | 'totp'
  | 'feed'

export type ObjectHistorySnapshot = Record<string, unknown>

export type ObjectHistoryRecord = {
  id: string
  kind: ObjectHistoryKind
  targetId: string
  past: ObjectHistorySnapshot[]
  future: ObjectHistorySnapshot[]
  updatedAt: string
}

const MAX_HISTORY_STEPS = 20
const HISTORY_EVENT = 'kylrix-object-history-change'
const IGNORED_KEYS = new Set([
  'localOnly',
  'pendingAction',
  'pendingDelete',
  'pendingKind',
  'pendingBaseUpdatedAt',
  'pendingPatch',
  'shareChanged',
  'reminderChanged',
  'updatedAt',
])

const historyStore = createLocalStore<ObjectHistoryRecord>('objectHistory')
const cache = new Map<string, ObjectHistoryRecord>()
const keyOps = new Map<string, Promise<unknown>>()
let suppressionDepth = 0

function historyKey(kind: ObjectHistoryKind, id: string): string {
  return `${kind}:${id}`
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(source).sort()) sorted[key] = canonicalize(source[key])
    return sorted
  }
  return value
}

function cloneSnapshot(value: ObjectHistorySnapshot): ObjectHistorySnapshot {
  return JSON.parse(JSON.stringify(value)) as ObjectHistorySnapshot
}

export function snapshotObjectRow(row: unknown): ObjectHistorySnapshot | null {
  if (!row || typeof row !== 'object') return null
  const source = row as Record<string, unknown>
  const cleaned: ObjectHistorySnapshot = {}
  for (const [key, value] of Object.entries(source)) {
    if (IGNORED_KEYS.has(key)) continue
    if (value === undefined) continue
    cleaned[key] = value
  }
  return cloneSnapshot(cleaned)
}

function snapshotsEqual(
  left: ObjectHistorySnapshot | null | undefined,
  right: ObjectHistorySnapshot | null | undefined,
): boolean {
  if (!left || !right) return left === right
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))
}

function emitHistoryChange(key: string): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<{ key: string }>(HISTORY_EVENT, { detail: { key } }),
  )
}

function enqueueKeyOp<T>(key: string, op: () => Promise<T>): Promise<T> {
  const previous = keyOps.get(key) ?? Promise.resolve()
  const run = previous.then(op, op)
  keyOps.set(key, run)
  void run.finally(() => {
    if (keyOps.get(key) === run) keyOps.delete(key)
  })
  return run
}

async function findHistoryRecord(key: string): Promise<ObjectHistoryRecord | null> {
  const cached = cache.get(key)
  if (cached) return cached
  const rows = await historyStore.list()
  const found = rows.find((row) => row.id === key) ?? null
  if (found) cache.set(key, found)
  return found
}

export async function loadObjectHistory(
  kind: ObjectHistoryKind,
  id: string,
): Promise<ObjectHistoryRecord | null> {
  const key = historyKey(kind, id)
  if (cache.has(key)) return cache.get(key) ?? null
  return enqueueKeyOp(key, () => findHistoryRecord(key))
}

export function getObjectHistorySync(
  kind: ObjectHistoryKind,
  id: string,
): ObjectHistoryRecord | null {
  return cache.get(historyKey(kind, id)) ?? null
}

export function subscribeObjectHistory(
  kind: ObjectHistoryKind,
  id: string,
  listener: (record: ObjectHistoryRecord | null) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  const key = historyKey(kind, id)
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<{ key?: string }>).detail
    if (detail.key !== key) return
    listener(cache.get(key) ?? null)
  }
  const onLocalChange = (event: Event) => {
    const detail = (
      event as CustomEvent<{ store?: string; id?: string; record?: ObjectHistoryRecord }>
    ).detail
    if (detail.store !== 'objectHistory') return
    if (detail.record?.id === key) {
      cache.set(key, detail.record)
      listener(detail.record)
    }
  }
  window.addEventListener(HISTORY_EVENT, onEvent)
  window.addEventListener('kylrix-local-change', onLocalChange)
  return () => {
    window.removeEventListener(HISTORY_EVENT, onEvent)
    window.removeEventListener('kylrix-local-change', onLocalChange)
  }
}

export function withObjectHistorySuppressed<T>(fn: () => T): T {
  suppressionDepth += 1
  try {
    return fn()
  } finally {
    suppressionDepth -= 1
  }
}

export function recordObjectHistory(
  kind: ObjectHistoryKind,
  id: string,
  baseRow: unknown,
  nextRow: unknown,
): void {
  if (suppressionDepth > 0 || !id) return
  const base = snapshotObjectRow(baseRow)
  const next = snapshotObjectRow(nextRow)
  if (!base || !next || snapshotsEqual(base, next)) return
  const key = historyKey(kind, id)
  void enqueueKeyOp(key, async () => {
    const existing = await findHistoryRecord(key)
    const past = existing ? [...existing.past] : []
    if (past.length === 0 || !snapshotsEqual(past.at(-1), base)) {
      past.push(base)
    }
    const trimmed = past.slice(-MAX_HISTORY_STEPS)
    const record: ObjectHistoryRecord = {
      id: key,
      kind,
      targetId: id,
      past: trimmed,
      future: [],
      updatedAt: new Date().toISOString(),
    }
    cache.set(key, record)
    await historyStore.save(record)
    emitHistoryChange(key)
  }).catch(() => undefined)
}

export async function stepObjectHistory(
  kind: ObjectHistoryKind,
  id: string,
  direction: -1 | 1,
  currentRow: unknown,
): Promise<ObjectHistorySnapshot | null> {
  const key = historyKey(kind, id)
  return enqueueKeyOp(key, async () => {
    const existing = await findHistoryRecord(key)
    if (!existing) return null
    const current = snapshotObjectRow(currentRow)
    let target: ObjectHistorySnapshot | undefined
    let past = [...existing.past]
    let future = [...existing.future]
    if (direction < 0) {
      target = past.at(-1)
      if (!target) return null
      past = past.slice(0, -1)
      if (current) future = [current, ...future].slice(0, MAX_HISTORY_STEPS)
    } else {
      target = future.at(0)
      if (!target) return null
      future = future.slice(1)
      if (current) past = [...past, current].slice(-MAX_HISTORY_STEPS)
    }
    const record: ObjectHistoryRecord = {
      ...existing,
      past,
      future,
      updatedAt: new Date().toISOString(),
    }
    cache.set(key, record)
    await historyStore.save(record)
    emitHistoryChange(key)
    return cloneSnapshot(target)
  })
}

export function revertObjectHistoryStep(
  kind: ObjectHistoryKind,
  id: string,
  direction: -1 | 1,
  target: ObjectHistorySnapshot,
): Promise<void> {
  const key = historyKey(kind, id)
  return enqueueKeyOp(key, async () => {
    const existing = await findHistoryRecord(key)
    if (!existing) return
    const past = [...existing.past]
    const future = [...existing.future]
    let nextPast = past
    let nextFuture = future
    if (direction < 0) {
      nextPast = [...past, target].slice(-MAX_HISTORY_STEPS)
      nextFuture = future.slice(1)
    } else {
      nextPast = past.slice(0, -1)
      nextFuture = [target, ...future].slice(0, MAX_HISTORY_STEPS)
    }
    const record: ObjectHistoryRecord = {
      ...existing,
      past: nextPast,
      future: nextFuture,
      updatedAt: new Date().toISOString(),
    }
    cache.set(key, record)
    await historyStore.save(record)
    emitHistoryChange(key)
  })
}
