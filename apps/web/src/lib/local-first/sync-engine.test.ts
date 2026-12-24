// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function collectEvents(names: string[]) {
  const events: Array<{ type: string; detail?: unknown }> = []
  const listeners = names.map((name) => {
    const listener = (event: Event) => {
      events.push({ type: name, detail: (event as CustomEvent).detail })
    }
    window.addEventListener(name, listener)
    return { name, listener }
  })
  return {
    events,
    stop() {
      for (const { name, listener } of listeners) {
        window.removeEventListener(name, listener)
      }
    },
  }
}

const SYNC_EVENTS = [
  'kylrix-local-synced',
  'kylrix-local-sync-error',
  'kylrix-local-sync-conflict',
  'kylrix-local-restored',
  'kylrix:vault-changed',
  'kylrix:totp-changed',
  'kylrix:trash-changed',
]

function deferredEvent<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const mocks = vi.hoisted(() => {
  const state = {
    pending: [] as Array<Record<string, unknown>>,
    local: new Map<string, Map<string, Record<string, unknown>>>(),
    caches: new Map<string, Array<Record<string, unknown>>>(),
    online: true,
    failGetLocal: false,
    failListLocal: false,
    failReadCache: false,
    failListPending: false,
    failAgentMessages: false,
    failAgentCheckpoints: false,
  }
  const fns = {
    ackPending: vi.fn(),
    enqueuePending: vi.fn(),
    enqueuePendingMove: vi.fn(),
    listPending: vi.fn(),
    updatePending: vi.fn(),
    getLocalRow: vi.fn(),
    listLocalRows: vi.fn(),
    removeLocalRow: vi.fn(),
    saveLocalRow: vi.fn(),
    invalidateCacheFreshness: vi.fn(),
    readCache: vi.fn(),
    writeCache: vi.fn(),
    putVaultCacheRow: vi.fn(),
    putVaultTotpCacheRow: vi.fn(),
    removeVaultCacheRow: vi.fn(),
    removeVaultTotpCacheRow: vi.fn(),
    createGoal: vi.fn(),
    deleteGoal: vi.fn(),
    setGoalPublic: vi.fn(),
    setGoalReminderEnabled: vi.fn(),
    updateGoal: vi.fn(),
    createIdea: vi.fn(),
    deleteIdea: vi.fn(),
    updateIdea: vi.fn(),
    createEvent: vi.fn(),
    deleteEvent: vi.fn(),
    setEventPublic: vi.fn(),
    setEventReminderEnabled: vi.fn(),
    updateEvent: vi.fn(),
    createForm: vi.fn(),
    deleteForm: vi.fn(),
    setFormClosed: vi.fn(),
    setFormPublished: vi.fn(),
    updateForm: vi.fn(),
    createFlow: vi.fn(),
    deleteFlow: vi.fn(),
    setFlowPublic: vi.fn(),
    updateFlow: vi.fn(),
    createTotpSecret: vi.fn(),
    createVaultSecret: vi.fn(),
    deleteTotpSecret: vi.fn(),
    deleteVaultSecret: vi.fn(),
    setTotpSecretPublic: vi.fn(),
    setVaultSecretPublic: vi.fn(),
    updateTotpSecret: vi.fn(),
    updateVaultSecret: vi.fn(),
    removeTrashCacheItem: vi.fn(),
    upsertTrashCacheItem: vi.fn(),
    vaultFieldsFromRow: vi.fn(),
    addAgentCheckpoint: vi.fn(),
    createAgentSession: vi.fn(),
    deleteAgentSession: vi.fn(),
    runAgentTurn: vi.fn(),
    setAgentSessionPublic: vi.fn(),
    updateAgentSession: vi.fn(),
    deleteLocalAgentCheckpoint: vi.fn(),
    deleteLocalAgentMessage: vi.fn(),
    listPendingAgentCheckpoints: vi.fn(),
    listPendingAgentMessages: vi.fn(),
    moveObjectToWorkspace: vi.fn(),
    restoreTrashItem: vi.fn(),
    finalizeWorkspaceMoveLocally: vi.fn(),
    hasNonMovePending: vi.fn(),
    compareMergePreference: vi.fn(),
    rowVersion: vi.fn(),
    trashItemFromLocalRow: vi.fn(),
  }
  return { state, ...fns }
})

vi.mock('./queue', () => ({
  ackPending: mocks.ackPending,
  enqueuePending: mocks.enqueuePending,
  enqueuePendingMove: mocks.enqueuePendingMove,
  listPending: mocks.listPending,
  pendingKey: (kind: string, id: string) => `${kind}:${id}`,
  pendingMoveKey: (kind: string, id: string) => `move:${kind}:${id}`,
  updatePending: mocks.updatePending,
}))

vi.mock('./registry', () => ({
  CACHE_BY_KIND: {
    goal: 'goals',
    idea: 'ideas',
    event: 'events',
    form: 'forms',
    flow: 'flows',
    vault: 'vault:secrets',
    totp: 'vault:totp',
    agent: 'agent-sessions',
  },
  getLocalRow: mocks.getLocalRow,
  isPendingRow: (row: Record<string, unknown>) =>
    Boolean(
      row.pendingAction ||
        row.pendingDelete ||
        row.pendingKind ||
        row.pendingSend ||
        row.pendingMove,
    ),
  listLocalRows: mocks.listLocalRows,
  removeLocalRow: mocks.removeLocalRow,
  saveLocalRow: mocks.saveLocalRow,
  stripLocalMarkers: (row: Record<string, unknown>) => {
    const copy = { ...row }
    for (const key of [
      'localOnly',
      'pendingAction',
      'pendingDelete',
      'pendingKind',
      'pendingType',
      'pendingMetadata',
      'pendingAccount',
      'pendingBaseUpdatedAt',
      'pendingPatch',
      'pendingSend',
      'shareChanged',
      'pendingMove',
      'pendingMoveSource',
      'pendingMoveTarget',
    ]) {
      delete copy[key]
    }
    return copy
  },
}))

vi.mock('../offline/store', () => ({
  invalidateCacheFreshness: mocks.invalidateCacheFreshness,
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))

vi.mock('./vault-cache', () => ({
  putVaultCacheRow: mocks.putVaultCacheRow,
  putVaultTotpCacheRow: mocks.putVaultTotpCacheRow,
  removeVaultCacheRow: mocks.removeVaultCacheRow,
  removeVaultTotpCacheRow: mocks.removeVaultTotpCacheRow,
}))

vi.mock('../../server/goals', () => ({
  createGoal: mocks.createGoal,
  deleteGoal: mocks.deleteGoal,
  setGoalPublic: mocks.setGoalPublic,
  setGoalReminderEnabled: mocks.setGoalReminderEnabled,
  updateGoal: mocks.updateGoal,
}))
vi.mock('../../server/ideas', () => ({
  createIdea: mocks.createIdea,
  deleteIdea: mocks.deleteIdea,
  updateIdea: mocks.updateIdea,
}))
vi.mock('../../server/events', () => ({
  createEvent: mocks.createEvent,
  deleteEvent: mocks.deleteEvent,
  setEventPublic: mocks.setEventPublic,
  setEventReminderEnabled: mocks.setEventReminderEnabled,
  updateEvent: mocks.updateEvent,
}))
vi.mock('../../server/forms', () => ({
  createForm: mocks.createForm,
  deleteForm: mocks.deleteForm,
  setFormClosed: mocks.setFormClosed,
  setFormPublished: mocks.setFormPublished,
  updateForm: mocks.updateForm,
}))
vi.mock('../../server/flows', () => ({
  createFlow: mocks.createFlow,
  deleteFlow: mocks.deleteFlow,
  setFlowPublic: mocks.setFlowPublic,
  updateFlow: mocks.updateFlow,
}))
vi.mock('../../server/vault', () => ({
  createTotpSecret: mocks.createTotpSecret,
  createVaultSecret: mocks.createVaultSecret,
  deleteTotpSecret: mocks.deleteTotpSecret,
  deleteVaultSecret: mocks.deleteVaultSecret,
  setTotpSecretPublic: mocks.setTotpSecretPublic,
  setVaultSecretPublic: mocks.setVaultSecretPublic,
  updateTotpSecret: mocks.updateTotpSecret,
  updateVaultSecret: mocks.updateVaultSecret,
}))
vi.mock('./trash-cache', () => ({
  removeTrashCacheItem: mocks.removeTrashCacheItem,
  isTrashableKind: (kind: string) =>
    ['idea', 'goal', 'event', 'form', 'flow', 'vault', 'totp', 'agent'].includes(kind),
  trashItemFromLocalRow: mocks.trashItemFromLocalRow,
  upsertTrashCacheItem: mocks.upsertTrashCacheItem,
}))
vi.mock('../offline/vault-store', () => ({
  vaultFieldsFromRow: mocks.vaultFieldsFromRow,
}))
vi.mock('../../server/agents', () => ({
  addAgentCheckpoint: mocks.addAgentCheckpoint,
  createAgentSession: mocks.createAgentSession,
  deleteAgentSession: mocks.deleteAgentSession,
  runAgentTurn: mocks.runAgentTurn,
  setAgentSessionPublic: mocks.setAgentSessionPublic,
  updateAgentSession: mocks.updateAgentSession,
}))
vi.mock('../offline/agent-store', () => ({
  deleteLocalAgentCheckpoint: mocks.deleteLocalAgentCheckpoint,
  deleteLocalAgentMessage: mocks.deleteLocalAgentMessage,
  listPendingAgentCheckpoints: mocks.listPendingAgentCheckpoints,
  listPendingAgentMessages: mocks.listPendingAgentMessages,
}))
vi.mock('./merge', () => ({
  compareMergePreference: mocks.compareMergePreference,
  rowVersion: mocks.rowVersion,
}))
vi.mock('../../server/move', () => ({
  moveObjectToWorkspace: mocks.moveObjectToWorkspace,
}))
vi.mock('../../server/trash', () => ({
  restoreTrashItem: mocks.restoreTrashItem,
}))
vi.mock('./move', () => ({
  finalizeWorkspaceMoveLocally: mocks.finalizeWorkspaceMoveLocally,
  hasNonMovePending: mocks.hasNonMovePending,
}))

type SyncModule = typeof import('./sync')
let mod: SyncModule
const cleanups: Array<() => void> = []
const SERVER_FNS = [
  'createGoal',
  'deleteGoal',
  'setGoalPublic',
  'setGoalReminderEnabled',
  'updateGoal',
  'createIdea',
  'deleteIdea',
  'updateIdea',
  'createEvent',
  'deleteEvent',
  'setEventPublic',
  'setEventReminderEnabled',
  'updateEvent',
  'createForm',
  'deleteForm',
  'setFormClosed',
  'setFormPublished',
  'updateForm',
  'createFlow',
  'deleteFlow',
  'setFlowPublic',
  'updateFlow',
  'createTotpSecret',
  'createVaultSecret',
  'deleteTotpSecret',
  'deleteVaultSecret',
  'setTotpSecretPublic',
  'setVaultSecretPublic',
  'updateTotpSecret',
  'updateVaultSecret',
  'addAgentCheckpoint',
  'createAgentSession',
  'deleteAgentSession',
  'runAgentTurn',
  'setAgentSessionPublic',
  'updateAgentSession',
] as const

const DEFAULT_NOW = new Date('2026-01-01T00:00:00.000Z')
const SERVER_UPDATED_AT = '2026-01-02T00:00:00.000Z'

function localMap(kind: string) {
  let rows = mocks.state.local.get(kind)
  if (!rows) {
    rows = new Map()
    mocks.state.local.set(kind, rows)
  }
  return rows
}

function seedLocal(kind: string, row: Record<string, unknown>) {
  localMap(kind).set(String(row.id), row)
  return row
}

function entry(overrides: Record<string, unknown> = {}) {
  const kind = (overrides.kind as string) ?? 'goal'
  const id = (overrides.id as string) ?? 'g1'
  return {
    key: `${kind}:${id}`,
    kind,
    id,
    action: 'upsert',
    revision: 1,
    attempts: 0,
    queuedAt: DEFAULT_NOW.getTime(),
    ...overrides,
  }
}

function queue(...entries: Array<Record<string, unknown>>) {
  mocks.state.pending.push(...(entries as never[]))
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    title: 'Title',
    description: 'Description',
    content: 'Content',
    status: 'todo',
    priority: 'medium',
    dueDate: '',
    tags: ['one'],
    isPinned: false,
    isPublic: false,
    reminderEnabled: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function resetMocks() {
  for (const [name, fn] of Object.entries(mocks)) {
    if (name === 'state') continue
    const mock = fn as ReturnType<typeof vi.fn>
    mock.mockReset()
  }
  for (const name of SERVER_FNS) {
    ;(mocks[name] as ReturnType<typeof vi.fn>).mockResolvedValue({
      updatedAt: SERVER_UPDATED_AT,
    })
  }
  mocks.state.pending = []
  mocks.state.local.clear()
  mocks.state.caches.clear()
  mocks.state.online = true
  mocks.state.failGetLocal = false
  mocks.state.failListLocal = false
  mocks.state.failReadCache = false
  mocks.state.failListPending = false
  mocks.state.failAgentMessages = false
  mocks.state.failAgentCheckpoints = false

  mocks.ackPending.mockImplementation(async (key: string, revision: number) => {
    const index = mocks.state.pending.findIndex(
      (item) => item.key === key && item.revision === revision,
    )
    if (index < 0) return false
    mocks.state.pending.splice(index, 1)
    return true
  })
  mocks.listPending.mockImplementation(async () => [...mocks.state.pending])
  mocks.enqueuePending.mockImplementation(async (kind: string, id: string, action: string) => ({
    key: `${kind}:${id}`,
    kind,
    id,
    action,
    revision: 1,
    attempts: 0,
    queuedAt: Date.now(),
  }))
  mocks.enqueuePendingMove.mockImplementation(
    async (kind: string, id: string, options: Record<string, unknown>) => ({
      key: `move:${kind}:${id}`,
      kind,
      id,
      action: 'move',
      revision: 1,
      attempts: 0,
      queuedAt: Date.now(),
      ...options,
    }),
  )
  mocks.updatePending.mockImplementation(async (target: Record<string, unknown>, patch: Record<string, unknown>) => {
    const index = mocks.state.pending.findIndex(
      (item) => item.key === target.key && item.revision === target.revision,
    )
    if (index >= 0) mocks.state.pending[index] = { ...mocks.state.pending[index], ...patch }
  })
  mocks.getLocalRow.mockImplementation(async (kind: string, id: string) => {
    if (mocks.state.failGetLocal) throw new Error('local read failed')
    return localMap(kind).get(id) ?? null
  })
  mocks.listLocalRows.mockImplementation(async (kind: string) => {
    if (mocks.state.failListLocal) throw new Error('local list failed')
    return [...localMap(kind).values()]
  })
  mocks.saveLocalRow.mockImplementation(async (kind: string, next: Record<string, unknown>) => {
    localMap(kind).set(String(next.id), next)
  })
  mocks.removeLocalRow.mockImplementation(async (kind: string, id: string) => {
    localMap(kind).delete(id)
  })
  mocks.readCache.mockImplementation(async (name: string) => {
    if (mocks.state.failReadCache) throw new Error('cache read failed')
    return [...(mocks.state.caches.get(name) ?? [])]
  })
  mocks.writeCache.mockImplementation(async (name: string, rows: Array<Record<string, unknown>>) => {
    mocks.state.caches.set(name, [...rows])
  })
  mocks.invalidateCacheFreshness.mockResolvedValue(undefined)
  mocks.putVaultCacheRow.mockResolvedValue(undefined)
  mocks.putVaultTotpCacheRow.mockResolvedValue(undefined)
  mocks.removeVaultCacheRow.mockResolvedValue(undefined)
  mocks.removeVaultTotpCacheRow.mockResolvedValue(undefined)
  mocks.vaultFieldsFromRow.mockImplementation((value: Record<string, unknown>) =>
    value.fields ?? { password: 'secret' },
  )
  mocks.removeTrashCacheItem.mockResolvedValue(undefined)
  mocks.upsertTrashCacheItem.mockResolvedValue(undefined)
  mocks.trashItemFromLocalRow.mockImplementation((kind: string, value: Record<string, unknown>) => ({
    kind,
    id: value.id,
    title: value.title ?? value.name ?? 'Item',
    deletedAt: value.deletedAt,
  }))
  mocks.deleteLocalAgentCheckpoint.mockResolvedValue(undefined)
  mocks.deleteLocalAgentMessage.mockResolvedValue(undefined)
  mocks.listPendingAgentCheckpoints.mockResolvedValue([])
  mocks.listPendingAgentMessages.mockResolvedValue([])
  mocks.moveObjectToWorkspace.mockResolvedValue({
    entityId: 'moved-id',
    workspaceId: 'ws-target',
    updatedAt: SERVER_UPDATED_AT,
    previousWorkspaceId: 'ws-prev',
    entity: { title: 'Moved' },
  })
  mocks.restoreTrashItem.mockResolvedValue({ updatedAt: SERVER_UPDATED_AT })
  mocks.finalizeWorkspaceMoveLocally.mockResolvedValue(undefined)
  mocks.hasNonMovePending.mockImplementation((kind: string, value: Record<string, unknown>) => {
    if (value.pendingDelete === true) return true
    if (value.shareChanged === true || value.reminderChanged === true) return true
    if (kind === 'vault' || kind === 'totp') {
      return Boolean(
        value.pendingKind === 'create' ||
          value.pendingKind === 'update' ||
          value.pendingKind === 'delete' ||
          value.pendingType ||
          value.pendingAccount ||
          value.pendingSend,
      )
    }
    return Boolean(
      value.pendingAction === 'create' ||
        value.pendingAction === 'update' ||
        value.pendingSend,
    )
  })
  mocks.rowVersion.mockImplementation((value: Record<string, unknown>) =>
    String(value.updatedAt ?? value.createdAt ?? ''),
  )
  mocks.compareMergePreference.mockImplementation(
    (a: Record<string, unknown>, b: Record<string, unknown>) => {
      const av = String(a.updatedAt ?? a.createdAt ?? '')
      const bv = String(b.updatedAt ?? b.createdAt ?? '')
      return av === bv ? 0 : av > bv ? 1 : -1
    },
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(DEFAULT_NOW)
  vi.resetModules()
  resetMocks()
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => mocks.state.online,
  })
})

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  try {
    delete (navigator as unknown as { onLine?: boolean }).onLine
  } catch {
    /* ignore */
  }
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function startSync({ drain = true } = {}) {
  mod = await import('./sync')
  const cleanup = mod.initSyncEngine()
  cleanups.push(cleanup)
  mod.setSyncEnabled(true)
  if (drain) {
    await mod.flushPendingNow()
    vi.clearAllMocks()
  }
  return { cleanup }
}

async function flush() {
  await mod.flushPendingNow()
}

function dataOf(fn: unknown, call = 0) {
  return (fn as ReturnType<typeof vi.fn>).mock.calls[call]?.[0]?.data
}

describe('restore sync and finalization', () => {
  it('restores entities and re-queues pending updates', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      seedLocal('idea', {
        id: 'i1',
        title: 'Restored',
        pendingAction: 'update',
        pendingDelete: true,
        pendingPatch: { title: true },
        shareChanged: true,
        pendingBaseUpdatedAt: 'base',
        updatedAt: 'old',
        deletedAt: 'trash-date',
      })
      queue(entry({ kind: 'idea', id: 'i1', action: 'restore', expectedUpdatedAt: 'trash-base' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(dataOf(mocks.restoreTrashItem)).toEqual({
      kind: 'idea',
      id: 'i1',
      expectedUpdatedAt: 'trash-base',
    })
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('idea', 'i1')
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'idea',
      expect.objectContaining({
        id: 'i1',
        pendingAction: 'update',
        pendingBaseUpdatedAt: SERVER_UPDATED_AT,
      }),
    )
    const saved = localMap('idea').get('i1')
    expect(saved).toMatchObject({
      pendingBaseUpdatedAt: SERVER_UPDATED_AT,
      pendingAction: 'update',
    })
    expect(saved).not.toHaveProperty('deletedAt')
    expect(saved).not.toHaveProperty('pendingDelete')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'upsert')
    expect(listener.events).toEqual(
      expect.arrayContaining([
        {
          type: 'kylrix-local-restored',
          detail: { kind: 'idea', id: 'i1' },
        },
        { type: 'kylrix-local-synced', detail: { kind: 'idea', id: 'i1' } },
      ]),
    )
    expect(listener.events.some((event) => event.type === 'kylrix:trash-changed')).toBe(true)
  })

  it('restores pending vault creates locally without calling the server', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      seedLocal('vault', {
        id: 'v1',
        name: 'Vault',
        pendingKind: 'create',
        updatedAt: 'old',
        isTrashed: true,
      })
      queue(entry({ kind: 'vault', id: 'v1', action: 'restore' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.restoreTrashItem).not.toHaveBeenCalled()
    expect(localMap('vault').get('v1')).toMatchObject({
      pendingKind: 'create',
      pendingBaseUpdatedAt: null,
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'upsert')
    expect(listener.events.some((event) => event.type === 'kylrix:vault-changed')).toBe(true)
    expect(listener.events.some((event) => event.type === 'kylrix-local-restored')).toBe(true)
  })

  it('restores vault rows with pending fields as updates', async () => {
    await startSync()
    seedLocal('vault', {
      id: 'v1',
      name: 'Vault',
      shareChanged: true,
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'vault', id: 'v1', action: 'restore' }))
    await flush()
    expect(localMap('vault').get('v1')).toMatchObject({
      pendingKind: 'update',
      pendingBaseUpdatedAt: SERVER_UPDATED_AT,
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'upsert')
  })

  it('keeps existing base versions when restore responses omit updatedAt', async () => {
    await startSync()
    mocks.restoreTrashItem.mockResolvedValue({})
    seedLocal('goal', {
      id: 'g1',
      title: 'Goal',
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'keep-base',
      updatedAt: 'old',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(localMap('goal').get('g1')).toMatchObject({
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'keep-base',
    })
  })

  it('writes restored snapshots to cache or clears local rows when no pending edits exist', async () => {
    await startSync()
    seedLocal('goal', {
      id: 'g1',
      title: 'Restored',
      updatedAt: 'old',
      deletedAt: 'trash-date',
      isTrashed: true,
      isTrash: true,
      isDeleted: true,
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [
        expect.objectContaining({
          id: 'g1',
          title: 'Restored',
          updatedAt: SERVER_UPDATED_AT,
        }),
      ],
    )
    const cached = mocks.state.caches.get('goals')?.[0]
    expect(cached).not.toHaveProperty('deletedAt')
    expect(cached).not.toHaveProperty('isTrashed')
    expect(cached).not.toHaveProperty('isTrash')
    expect(cached).not.toHaveProperty('isDeleted')

    mocks.removeLocalRow.mockClear()
    mocks.writeCache.mockClear()
    mocks.state.caches.clear()
    mocks.state.pending = []
    const snapshot = { id: 'g2', title: 'Snapshot', updatedAt: 'old', deletedAt: 'x' }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(null)
    queue(entry({ kind: 'goal', id: 'g2', action: 'restore', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g2', title: 'Snapshot', updatedAt: SERVER_UPDATED_AT })],
    )
  })

  it('invalidates freshness when a restored row has no local snapshot', async () => {
    await startSync()
    queue(entry({ kind: 'goal', id: 'missing', action: 'restore' }))
    await flush()
    expect(mocks.invalidateCacheFreshness).toHaveBeenCalledWith('goals')

    mocks.invalidateCacheFreshness.mockClear()
    mocks.state.pending = []
    queue(entry({ kind: 'vault', id: 'missing-v', action: 'restore', key: 'vault:missing-v' }))
    await flush()
    expect(mocks.invalidateCacheFreshness).not.toHaveBeenCalled()
  })

  it('returns early from restore finalization when ack fails', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.ackPending.mockResolvedValueOnce(false)
      seedLocal('goal', {
        id: 'g1',
        title: 'Goal',
        pendingAction: 'update',
        updatedAt: 'old',
      })
      queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.removeTrashCacheItem).not.toHaveBeenCalled()
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(listener.events).toEqual([])
  })

  it('treats not-found restore errors as trashed conflicts', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.restoreTrashItem.mockRejectedValue(new Error('Item not found'))
      seedLocal('totp', {
        id: 't1',
        issuer: 'Issuer',
        pendingKind: 'update',
        updatedAt: 'old',
      })
      queue(entry({ kind: 'totp', id: 't1', action: 'restore' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('totp', 't1')
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('totp', 't1')
    expect(listener.events).toEqual(
      expect.arrayContaining([
        {
          type: 'kylrix-local-sync-conflict',
          detail: { kind: 'totp', id: 't1', conflict: 'trashed' },
        },
        { type: 'kylrix:vault-changed', detail: null },
        { type: 'kylrix:totp-changed', detail: null },
        { type: 'kylrix:trash-changed', detail: null },
        {
          type: 'kylrix-local-restored',
          detail: { kind: 'totp', id: 't1' },
        },
        { type: 'kylrix-local-synced', detail: { kind: 'totp', id: 't1' } },
      ]),
    )
  })

  it('propagates non-not-found restore errors to retry handling', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.restoreTrashItem
        .mockRejectedValueOnce(new Error('network down'))
        .mockRejectedValueOnce('string failure')
      seedLocal('goal', { id: 'g1', updatedAt: 'old' })
      queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
      await flush()
      expect(listener.events).toContainEqual({
        type: 'kylrix-local-sync-error',
        detail: { kind: 'goal', id: 'g1', message: 'network down' },
      })
      expect(mocks.updatePending).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'g1' }),
        expect.objectContaining({ attempts: 1 }),
      )

      listener.events.length = 0
      mocks.state.pending = []
      mocks.updatePending.mockClear()
      seedLocal('goal', { id: 'g2', updatedAt: 'old' })
      queue(entry({ kind: 'goal', id: 'g2', action: 'restore', key: 'goal:g2' }))
      await flush()
      expect(listener.events).toContainEqual({
        type: 'kylrix-local-sync-error',
        detail: { kind: 'goal', id: 'g2', message: 'string failure' },
      })
    } finally {
      listener.stop()
    }
  })
})

describe('move sync', () => {
  it('maps every object kind to its server move payload and finalizes locally', async () => {
    await startSync()
    const serverKinds: Record<string, string> = {
      goal: 'goal',
      idea: 'note',
      event: 'event',
      form: 'form',
      flow: 'flow',
      vault: 'credential',
      totp: 'totp',
      agent: 'agent_session',
    }
    for (const [index, kind] of Object.entries(serverKinds).map(([k], i) => [i, k] as const)) {
      mocks.state.pending = []
      mocks.moveObjectToWorkspace.mockClear()
      mocks.finalizeWorkspaceMoveLocally.mockClear()
      const local =
        kind === 'vault'
          ? {
              id: 'm1',
              name: 'Vault',
              type: 'login',
              fields: { password: 'pw' },
              metadata: JSON.stringify({ itemType: 'login' }),
              pendingMoveTarget: 'ws-target',
              pendingMoveSource: 'ws-source',
              pendingMove: true,
            }
          : kind === 'totp'
            ? {
                id: 'm1',
                issuer: 'Issuer',
                encryptedSecret: 'enc',
                metadata: JSON.stringify({ issuer: 'Issuer' }),
                pendingMoveTarget: 'ws-target',
                pendingMoveSource: 'ws-source',
                pendingMove: true,
              }
            : {
                id: 'm1',
                title: 'Title',
                workspaceId: 'ws-old',
                pendingMoveTarget: 'ws-target',
                pendingMoveSource: 'ws-source',
                pendingMove: true,
              }
      seedLocal(kind, local)
      queue(entry({ kind, id: 'm1', action: 'move', key: `move:${kind}:m1` }))
      await flush()
      expect(mocks.moveObjectToWorkspace).toHaveBeenCalledWith({
        data: expect.objectContaining({
          kind: serverKinds[kind],
          id: 'm1',
          targetWorkspaceId: 'ws-target',
          sourceWorkspaceId: 'ws-source',
        }),
      })
      if (kind === 'vault') {
        const data = dataOf(mocks.moveObjectToWorkspace) as Record<string, unknown>
        expect(data.vault).toMatchObject({
          title: 'Vault',
          type: 'login',
          fields: { password: 'pw' },
        })
        expect(JSON.parse((data.vault as Record<string, unknown>).metadata as string)).toMatchObject({
          itemType: 'login',
        })
        expect(data.totp).toBeUndefined()
      } else if (kind === 'totp') {
        const data = dataOf(mocks.moveObjectToWorkspace) as Record<string, unknown>
        expect(data.totp).toEqual({
          account: 'Issuer',
          encryptedSecret: 'enc',
          metadata: JSON.stringify({
            issuer: 'Issuer',
            isPublic: false,
            isGuest: false,
            isShared: false,
          }),
        })
        expect(data.vault).toBeUndefined()
      } else {
        const data = dataOf(mocks.moveObjectToWorkspace) as Record<string, unknown>
        expect(data.vault).toBeUndefined()
        expect(data.totp).toBeUndefined()
      }
      expect(mocks.finalizeWorkspaceMoveLocally).toHaveBeenCalledWith(
        kind,
        'm1',
        {
          title: 'Moved',
          id: 'moved-id',
          workspaceId: 'ws-target',
          isWorkspace: true,
          updatedAt: SERVER_UPDATED_AT,
        },
        'ws-prev',
      )
      expect(index).toBeGreaterThanOrEqual(0)
    }
  })

  it('prefers explicit entry workspace ids and falls back to local move targets and workspace', async () => {
    await startSync()
    seedLocal('goal', {
      id: 'g1',
      title: 'Goal',
      workspaceId: 'ws-local',
      pendingMoveTarget: 'ws-pending-target',
      pendingMoveSource: 'ws-pending-source',
    })
    queue(
      entry({
        kind: 'goal',
        id: 'g1',
        action: 'move',
        key: 'move:goal:g1',
        targetWorkspaceId: 'ws-entry-target',
        sourceWorkspaceId: 'ws-entry-source',
      }),
    )
    await flush()
    expect(dataOf(mocks.moveObjectToWorkspace)).toMatchObject({
      targetWorkspaceId: 'ws-entry-target',
      sourceWorkspaceId: 'ws-entry-source',
    })

    mocks.state.pending = []
    mocks.moveObjectToWorkspace.mockClear()
    seedLocal('goal', {
      id: 'g2',
      title: 'Goal',
      workspaceId: 'ws-local',
      pendingMoveSource: 'ws-pending-source',
    })
    queue(
      entry({
        kind: 'goal',
        id: 'g2',
        action: 'move',
        key: 'move:goal:g2',
        targetWorkspaceId: null,
      }),
    )
    await flush()
    expect(dataOf(mocks.moveObjectToWorkspace)).toMatchObject({
      targetWorkspaceId: null,
      sourceWorkspaceId: 'ws-pending-source',
    })

    mocks.state.pending = []
    mocks.moveObjectToWorkspace.mockClear()
    seedLocal('goal', { id: 'g3', title: 'Goal', workspaceId: 'ws-local' })
    queue(entry({ kind: 'goal', id: 'g3', action: 'move', key: 'move:goal:g3' }))
    await flush()
    expect(dataOf(mocks.moveObjectToWorkspace)).toMatchObject({
      targetWorkspaceId: 'ws-local',
      sourceWorkspaceId: null,
    })

    mocks.state.pending = []
    mocks.moveObjectToWorkspace.mockClear()
    seedLocal('goal', { id: 'g4', title: 'Goal' })
    queue(entry({ kind: 'goal', id: 'g4', action: 'move', key: 'move:goal:g4' }))
    await flush()
    expect(dataOf(mocks.moveObjectToWorkspace)).toMatchObject({
      targetWorkspaceId: null,
      sourceWorkspaceId: null,
    })
  })

  it('falls back to source workspace and handles empty server results', async () => {
    await startSync()
    mocks.moveObjectToWorkspace.mockResolvedValue({
      entityId: 'moved-id',
      workspaceId: null,
      updatedAt: SERVER_UPDATED_AT,
      entity: {},
    })
    seedLocal('idea', {
      id: 'i1',
      title: 'Idea',
      pendingMoveSource: 'ws-source',
      pendingMoveTarget: 'ws-target',
    })
    queue(entry({ kind: 'idea', id: 'i1', action: 'move', key: 'move:idea:i1' }))
    await flush()
    expect(mocks.finalizeWorkspaceMoveLocally).toHaveBeenCalledWith(
      'idea',
      'i1',
      {
        id: 'moved-id',
        workspaceId: null,
        isWorkspace: false,
        updatedAt: SERVER_UPDATED_AT,
      },
      'ws-source',
    )
  })

  it('handles local read failures while moving non-vault objects', async () => {
    await startSync()
    mocks.getLocalRow.mockRejectedValue(new Error('local unavailable'))
    queue(entry({ kind: 'agent', id: 'a1', action: 'move', key: 'move:agent:a1' }))
    await flush()
    expect(dataOf(mocks.moveObjectToWorkspace)).toMatchObject({
      kind: 'agent_session',
      id: 'a1',
      targetWorkspaceId: null,
      sourceWorkspaceId: null,
    })
    expect(mocks.finalizeWorkspaceMoveLocally).toHaveBeenCalledWith(
      'agent',
      'a1',
      expect.any(Object),
      'ws-prev',
    )
  })

  it('requires local vault and authenticator rows before moving', async () => {
    await startSync()
    queue(entry({ kind: 'vault', id: 'v-missing', action: 'move', key: 'move:vault:vm' }))
    await flush()
    expect(mocks.moveObjectToWorkspace).not.toHaveBeenCalled()
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v-missing' }),
      expect.objectContaining({ attempts: 1 }),
    )

    mocks.state.pending = []
    mocks.updatePending.mockClear()
    queue(entry({ kind: 'totp', id: 't-missing', action: 'move', key: 'move:totp:tm' }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't-missing' }),
      expect.objectContaining({ attempts: 1 }),
    )
  })

  it('skips local finalization when ack fails during a move', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.ackPending.mockResolvedValueOnce(false)
      seedLocal('goal', { id: 'g1', title: 'Goal' })
      queue(entry({ kind: 'goal', id: 'g1', action: 'move', key: 'move:goal:g1' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.moveObjectToWorkspace).toHaveBeenCalled()
    expect(mocks.finalizeWorkspaceMoveLocally).not.toHaveBeenCalled()
    expect(listener.events).toEqual([])
  })

  it('dispatches move failures and computes capped retry delays', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.moveObjectToWorkspace.mockRejectedValueOnce(new Error('move failed'))
      seedLocal('goal', { id: 'g1', title: 'Goal' })
      queue(entry({ kind: 'goal', id: 'g1', action: 'move', key: 'move:goal:g1' }))
      await flush()
      expect(listener.events).toContainEqual({
        type: 'kylrix-local-sync-error',
        detail: { kind: 'goal', id: 'g1', message: 'move failed' },
      })
      expect(mocks.updatePending).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'g1' }),
        expect.objectContaining({
          attempts: 1,
          nextAttemptAt: DEFAULT_NOW.getTime() + 1000,
        }),
      )

      listener.events.length = 0
      mocks.state.pending = []
      mocks.updatePending.mockClear()
      mocks.moveObjectToWorkspace.mockResolvedValueOnce({
        entityId: 'moved-id',
        workspaceId: 'ws-target',
        updatedAt: SERVER_UPDATED_AT,
        entity: {},
      })
      seedLocal('goal', { id: 'g2', title: 'Goal' })
      queue(
        entry({
          kind: 'goal',
          id: 'g2',
          action: 'move',
          key: 'move:goal:g2',
          attempts: 10,
        }),
      )
      await flush()
    } finally {
      listener.stop()
    }
  })
})

describe('sync scheduling and engine lifecycle', () => {
  it('returns no-op cleanup when initialized without a window', async () => {
    vi.stubGlobal('window', undefined)
    try {
      const fresh = await import('./sync')
      const cleanup = fresh.initSyncEngine()
      expect(cleanup()).toBeUndefined()
      fresh.nudgeSync()
      await expect(fresh.flushPendingNow()).resolves.toBeUndefined()
      fresh.flushImmediately()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('ignores nudges before the engine is started or enabled', async () => {
    const fresh = await import('./sync')
    fresh.nudgeSync()
    fresh.nudgeSync({ typing: true })
    fresh.flushImmediately()
    await expect(fresh.flushPendingNow()).resolves.toBeUndefined()
    mod = fresh
    const cleanup = mod.initSyncEngine()
    cleanups.push(cleanup)
    mod.setSyncEnabled(true)
    mod.setSyncEnabled(false)
    mod.nudgeSync()
    mod.flushImmediately()
    await expect(mod.flushPendingNow()).resolves.toBeUndefined()
    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
  })

  it('debounces queued events with typing, discrete, and hard ceiling delays', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: { entry: entry({ kind: 'goal', id: 'g1' }), typing: true },
      }),
    )
    await vi.advanceTimersByTimeAsync(599)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    mocks.state.pending = []
    mocks.updateGoal.mockClear()
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: {
          entry: entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
          typing: false,
        },
      }),
    )
    await vi.advanceTimersByTimeAsync(249)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('clamps queued event delays to the hard ceiling', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    const overdue = DEFAULT_NOW.getTime() - 3900
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: { entry: entry({ kind: 'goal', id: 'g1', queuedAt: overdue }), typing: true },
      }),
    )
    await vi.advanceTimersByTimeAsync(99)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    mocks.state.pending = []
    mocks.updateGoal.mockClear()
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: {
          entry: entry({
            kind: 'goal',
            id: 'g2',
            key: 'goal:g2',
            queuedAt: DEFAULT_NOW.getTime() - 5000,
          }),
          typing: true,
        },
      }),
    )
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('ignores queued events without entries or while disabled', async () => {
    await startSync()
    window.dispatchEvent(new CustomEvent('kylrix-local-queued'))
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: { entry: entry({ kind: 'goal', id: 'g1' }) },
      }),
    )
    mod.setSyncEnabled(false)
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: { entry: entry({ kind: 'goal', id: 'g1' }), typing: true },
      }),
    )
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
  })

  it('coalesces scheduled flushes to the earliest target', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.ackPending.mockResolvedValue(false)
    mod.nudgeSync()
    mod.nudgeSync({ typing: true })
    await vi.advanceTimersByTimeAsync(250)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(350)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    mocks.updateGoal.mockClear()
    mod.setSyncEnabled(false)
    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
    mocks.ackPending.mockResolvedValue(false)
    mod.nudgeSync({ typing: true })
    mod.nudgeSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(350)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('reruns when nudged while a flush is in flight', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    const first = deferredEvent<unknown>()
    mocks.updateGoal
      .mockImplementationOnce(async () => {
        queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
        mod.nudgeSync()
        return first.promise
      })
      .mockResolvedValue({ updatedAt: SERVER_UPDATED_AT })
    const flushing = mod.flushPendingNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    first.resolve({ updatedAt: SERVER_UPDATED_AT })
    await flushing
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
  })

  it('awaits concurrent forced flushes and forces the rerun pass', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    const first = deferredEvent<unknown>()
    mocks.updateGoal
      .mockImplementationOnce(async () => {
        queue(
          entry({
            kind: 'goal',
            id: 'g2',
            key: 'goal:g2',
            nextAttemptAt: DEFAULT_NOW.getTime() + 60_000,
          }),
        )
        return first.promise
      })
      .mockResolvedValue({ updatedAt: SERVER_UPDATED_AT })
    const flushingOne = mod.flushPendingNow()
    await vi.advanceTimersByTimeAsync(0)
    const flushingTwo = mod.flushPendingNow()
    await vi.advanceTimersByTimeAsync(0)
    first.resolve({ updatedAt: SERVER_UPDATED_AT })
    await Promise.all([flushingOne, flushingTwo])
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
  })

  it('clears pending flush timers for immediate and awaited flushes', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.ackPending.mockResolvedValue(false)
    mod.nudgeSync()
    mod.flushImmediately()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    mocks.updateGoal.mockClear()
    mod.nudgeSync()
    await mod.flushPendingNow()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('ignores online events while disabled and schedules immediate flushes while enabled', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mod.setSyncEnabled(false)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).not.toHaveBeenCalled()

    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
    mocks.ackPending.mockResolvedValue(false)
    mod.setSyncEnabled(false)
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    mod.setSyncEnabled(true)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('offline events cancel scheduled flush and retry timers', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mod.nudgeSync()
    window.dispatchEvent(new Event('offline'))
    await vi.advanceTimersByTimeAsync(300)
    expect(mocks.updateGoal).not.toHaveBeenCalled()

    mocks.updateGoal.mockRejectedValueOnce(new Error('retry me'))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('offline'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('offline'))
  })

  it('resets recovery state and clears timers when toggling enabled', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.updateGoal.mockRejectedValueOnce(new Error('fail once'))
    await flush()
    mod.setSyncEnabled(false)
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    mocks.state.pending = []
    mocks.listLocalRows.mockClear()
    mocks.enqueuePending.mockClear()
    seedLocal('idea', { id: 'orphan', pendingAction: 'update' })
    mod.setSyncEnabled(true)
    mod.setSyncEnabled(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'orphan', 'upsert')
    expect(mocks.listLocalRows).toHaveBeenCalled()
  })

  it('returns the same cleanup for repeated initialization and stops listeners on cleanup', async () => {
    const { cleanup } = await startSync()
    expect(mod.initSyncEngine()).toBe(cleanup)
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mod.nudgeSync()
    cleanup()
    window.dispatchEvent(
      new CustomEvent('kylrix-local-queued', {
        detail: { entry: entry({ kind: 'goal', id: 'g1' }), typing: false },
      }),
    )
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    mod.nudgeSync()
    mod.flushImmediately()
    await expect(mod.flushPendingNow()).resolves.toBeUndefined()
  })

  it('handles navigator-less online checks', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    vi.stubGlobal('navigator', undefined)
    try {
      await flush()
    } finally {
      vi.unstubAllGlobals()
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => mocks.state.online,
      })
    }
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('suppresses DOM events when dispatch runs without a window', async () => {
    await startSync()
    mocks.listPendingAgentMessages.mockResolvedValue([
      { id: 'm1', sessionId: 's1', content: 'hi' },
    ])
    mocks.runAgentTurn.mockResolvedValue({})
    seedLocal('goal', {
      ...row({ id: 'g1' }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    try {
      vi.stubGlobal('window', undefined)
      await mod.flushPendingNow()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.updateGoal).toHaveBeenCalled()
    expect(mocks.runAgentTurn).toHaveBeenCalled()
  })
})
