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

describe('cache row writes and removals', () => {
  it('sorts event rows by start time and id tie-break before writing', async () => {
    await startSync()
    mocks.state.caches.set('events', [
      { id: 'b', startTime: '2026-01-02T00:00:00Z' },
      { id: 'no-start-2' },
      { id: 'z', startTime: '2026-01-01T00:00:00Z' },
      { id: 'a', startTime: '2026-01-01T00:00:00Z' },
      { startTime: '2026-01-01T00:00:00Z' },
      { startTime: '2026-01-01T00:00:00Z' },
      { id: 'no-start' },
    ])
    seedLocal('event', {
      id: 'e1',
      title: 'Event',
      startTime: '2026-01-01T00:00:00Z',
      endTime: '2026-01-01T01:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'events',
      expect.arrayContaining([
        expect.objectContaining({ id: 'e1' }),
        expect.objectContaining({ id: 'a' }),
      ]),
    )
    const written = mocks.writeCache.mock.calls[0]?.[1] as Array<Record<string, unknown>>
    expect(written.map((item) => item.id)).toEqual([
      'no-start',
      'no-start-2',
      undefined,
      undefined,
      'a',
      'e1',
      'z',
      'b',
    ])
  })

  it('sorts authenticator rows by createdAt descending and id tie-break', async () => {
    await startSync()
    mocks.state.caches.set('vault:totp', [
      { id: 'old', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'z', createdAt: '2026-01-03T00:00:00Z' },
      { id: 'a', createdAt: '2026-01-03T00:00:00Z' },
      { createdAt: '2026-01-03T00:00:00Z' },
    ])
    seedLocal('totp', {
      id: 't1',
      accountName: 'Acct',
      issuer: 'Issuer',
      encryptedSecret: 'enc',
      createdAt: '2026-01-02T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(mocks.putVaultTotpCacheRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
    )
  })

  it('sorts default-kind rows by version descending and id tie-break', async () => {
    await startSync()
    mocks.state.caches.set('ideas', [
      { id: 'old', updatedAt: '2026-01-01T00:00:00Z' },
      { id: 'z', updatedAt: '2026-01-03T00:00:00Z' },
      { id: 'a', updatedAt: '2026-01-03T00:00:00Z' },
      { updatedAt: '2026-01-03T00:00:00Z' },
    ])
    seedLocal('idea', { id: 'i1', title: 'Idea', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    const written = mocks.writeCache.mock.calls[0]?.[1] as Array<Record<string, unknown>>
    expect(written.map((item) => item.id)).toEqual([undefined, 'a', 'z', 'i1', 'old'])
    expect(written[0].updatedAt).toBe('2026-01-03T00:00:00Z')
  })

  it('prefers newer existing cache rows unless local is pending or newer', async () => {
    await startSync()
    mocks.state.caches.set('ideas', [
      { id: 'i1', title: 'Older', updatedAt: '2025-12-01T00:00:00Z' },
    ])
    seedLocal('idea', { id: 'i1', title: 'Local', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache.mock.calls[0][1][0]).toMatchObject({ id: 'i1', title: 'Local' })

    mocks.writeCache.mockClear()
    mocks.state.caches.set('ideas', [
      { id: 'i2', title: 'Newer cache', updatedAt: '2026-06-01T00:00:00Z' },
    ])
    seedLocal('idea', { id: 'i2', title: 'Old local', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'idea', id: 'i2', key: 'idea:i2' }))
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })

  it('falls back to an empty cache when reading cache rows fails', async () => {
    await startSync()
    mocks.state.failReadCache = true
    seedLocal('idea', { id: 'i1', title: 'Idea', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('ideas', [
      expect.objectContaining({ id: 'i1', title: 'Idea' }),
    ])
  })

  it('writes vault and authenticator cache rows through scoped helpers', async () => {
    await startSync()
    seedLocal('vault', {
      id: 'v1',
      name: 'Vault',
      type: 'login',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    seedLocal('totp', {
      id: 't1',
      issuer: 'Issuer',
      encryptedSecret: 'secret',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    queue(entry({ kind: 'vault', id: 'v1' }), entry({ kind: 'totp', id: 't1', key: 'totp:t1' }))
    await flush()
    expect(mocks.putVaultCacheRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'v1', updatedAt: SERVER_UPDATED_AT }),
    )
    expect(mocks.putVaultTotpCacheRow).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1', updatedAt: SERVER_UPDATED_AT }),
    )
  })

  it('removes vault and authenticator cache rows through scoped helpers', async () => {
    await startSync()
    seedLocal('vault', { id: 'v1', name: 'Vault', updatedAt: '2026-01-01T00:00:00Z' })
    seedLocal('totp', { id: 't1', issuer: 'Issuer', updatedAt: '2026-01-01T00:00:00Z' })
    queue(
      entry({ kind: 'vault', id: 'v1', action: 'delete' }),
      entry({ kind: 'totp', id: 't1', action: 'delete', key: 'totp:t1' }),
    )
    await flush()
    expect(mocks.removeVaultCacheRow).toHaveBeenCalledWith('v1')
    expect(mocks.removeVaultTotpCacheRow).toHaveBeenCalledWith('t1')
  })

  it('skips normal cache writes when row is absent and skips writes when read cache fails', async () => {
    await startSync()
    mocks.state.caches.set('goals', [
      { id: 'g1', updatedAt: '2026-01-01T00:00:00Z' },
      { id: 'g2', updatedAt: '2026-01-01T00:00:00Z' },
    ])
    seedLocal('goal', { id: 'g1', title: 'Goal', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete', key: 'goal:g1' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [
      expect.objectContaining({ id: 'g2' }),
    ])

    mocks.writeCache.mockClear()
    mocks.state.failReadCache = true
    seedLocal('goal', { id: 'g3', title: 'Goal', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'goal', id: 'g3', action: 'delete', key: 'goal:g3' }))
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()

    mocks.state.failReadCache = false
    mocks.state.caches.set('goals', [{ id: 'g4', updatedAt: '2026-01-01T00:00:00Z' }])
    seedLocal('goal', { id: 'missing', title: 'Goal', updatedAt: '2026-01-01T00:00:00Z' })
    queue(entry({ kind: 'goal', id: 'missing', action: 'delete', key: 'goal:missing' }))
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalled()
  })
})

describe('conflict finalization', () => {
  it('discards conflicting deletes and trashed cache rows', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.deleteGoal.mockResolvedValue({ conflict: 'trashed' })
      mocks.state.caches.set('goals', [{ id: 'g1', title: 'Cache' }])
      seedLocal('goal', { ...row({ id: 'g1', updatedAt: 'same' }) })
      queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])
    expect(listener.events).toEqual(
      expect.arrayContaining([
        {
          type: 'kylrix-local-sync-conflict',
          detail: { kind: 'goal', id: 'g1', conflict: 'trashed' },
        },
        { type: 'kylrix-local-synced', detail: { kind: 'goal', id: 'g1' } },
      ]),
    )
  })

  it('preserves cache rows for stale delete conflicts and skips changed local rows', async () => {
    await startSync()
    mocks.deleteGoal.mockResolvedValue({ conflict: 'stale' })
    mocks.state.caches.set('goals', [{ id: 'g1', title: 'Cache' }])
    seedLocal('goal', { ...row({ id: 'g1', updatedAt: 'same' }) })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).not.toHaveBeenCalled()

    mocks.removeLocalRow.mockClear()
    mocks.state.pending = []
    const snapshot = row({ id: 'g2', updatedAt: 'old' })
    const current = row({ id: 'g2', updatedAt: 'new' })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(current)
    queue(entry({ kind: 'goal', id: 'g2', action: 'delete', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
  })

  it('discards conflicting upserts and removes vault cache rows', async () => {
    await startSync()
    mocks.updateTotpSecret.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('totp', {
      id: 't1',
      issuer: 'Issuer',
      pendingKind: 'update',
      updatedAt: 'same',
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('totp', 't1')
    expect(mocks.removeVaultTotpCacheRow).toHaveBeenCalledWith('t1')
  })

  it('skips conflicting upsert cleanup when ack fails and tolerates storage errors', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.updateGoal.mockResolvedValue({ conflict: 'trashed' })
      mocks.ackPending.mockResolvedValueOnce(false)
      seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
      queue(entry({ kind: 'goal', id: 'g1' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.writeCache).not.toHaveBeenCalled()
    expect(listener.events).toEqual([])

    mocks.state.pending = []
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove failed'))
    mocks.writeCache.mockRejectedValueOnce(new Error('cache failed'))
    seedLocal('goal', { ...row({ id: 'g2' }) })
    mocks.state.caches.set('goals', [{ id: 'g2' }])
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g2')
    expect(mocks.removeLocalRow).toHaveBeenCalledTimes(1)
  })
})

describe('syncEntry stale rebase', () => {
  it('saves the newer server base and retries an upsert', async () => {
    await startSync()
    seedLocal('goal', {
      ...row({ id: 'g1' }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'old',
    })
    mocks.updateGoal
      .mockResolvedValueOnce({ conflict: 'stale', currentUpdatedAt: 'new' })
      .mockResolvedValue({ updatedAt: 'v3' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
    expect((dataOf(mocks.updateGoal, 0) as Record<string, unknown>).expectedUpdatedAt).toBe('old')
    expect((dataOf(mocks.updateGoal, 1) as Record<string, unknown>).expectedUpdatedAt).toBe('new')
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'goal',
      expect.objectContaining({ id: 'g1', pendingBaseUpdatedAt: 'new' }),
    )
  })

  it('returns the conflict when the local base already matches the server version', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      seedLocal('goal', {
        ...row({ id: 'g1' }),
        pendingAction: 'update',
        pendingBaseUpdatedAt: 'same',
      })
      mocks.updateGoal.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'same' })
      queue(entry({ kind: 'goal', id: 'g1' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()
    expect(listener.events).toContainEqual({
      type: 'kylrix-local-sync-conflict',
      detail: { kind: 'goal', id: 'g1', conflict: 'stale' },
    })
  })

  it('throws a sync version conflict when the latest row is missing or a new create', async () => {
    await startSync()
    const snapshot = { ...row({ id: 'g1' }), pendingAction: 'update' }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(null)
    mocks.updateGoal.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'new' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      expect.objectContaining({ attempts: 1 }),
    )

    mocks.state.pending = []
    mocks.updatePending.mockClear()
    const latestCreate = { ...row({ id: 'g2' }), pendingAction: 'create' }
    mocks.getLocalRow
      .mockResolvedValueOnce({ ...row({ id: 'g2' }), pendingAction: 'update' })
      .mockResolvedValueOnce({ ...row({ id: 'g2' }), pendingAction: 'update' })
      .mockResolvedValueOnce(latestCreate)
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g2' }),
      expect.objectContaining({ attempts: 1 }),
    )
  })

  it('gives up after three rebase attempts', async () => {
    await startSync()
    let version = 1
    mocks.updateGoal.mockImplementation(async () => ({
      conflict: 'stale',
      currentUpdatedAt: `r${version++}`,
    }))
    seedLocal('goal', {
      ...row({ id: 'g1' }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'old',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(4)
    expect(mocks.saveLocalRow).toHaveBeenCalledTimes(3)
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      expect.objectContaining({ attempts: 1 }),
    )
  })
})

describe('success finalization', () => {
  it('moves deleted rows to the trash cache and removes matching local rows', async () => {
    await startSync()
    const snapshot = {
      ...row({ id: 'g1', title: 'Goal' }),
      updatedAt: 'old',
      pendingBaseUpdatedAt: 'base',
    }
    seedLocal('goal', snapshot)
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(mocks.upsertTrashCacheItem).toHaveBeenCalledWith({
      kind: 'goal',
      id: 'g1',
      title: 'Goal',
      deletedAt: SERVER_UPDATED_AT,
    })
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.removeTrashCacheItem).not.toHaveBeenCalled()
  })

  it('skips trash inserts when trash conversion returns nothing', async () => {
    await startSync()
    mocks.trashItemFromLocalRow.mockReturnValueOnce(null)
    mocks.deleteGoal.mockResolvedValue({})
    seedLocal('goal', {
      ...row({ id: 'g1' }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(mocks.upsertTrashCacheItem).not.toHaveBeenCalled()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
  })

  it('keeps local rows edited while a delete syncs and handles absent rows', async () => {
    await startSync()
    const snapshot = {
      ...row({ id: 'g1', updatedAt: 'old' }),
      pendingAction: 'update',
    }
    const current = { ...row({ id: 'g1', updatedAt: 'new' }) }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(current)
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.removeLocalRow.mockClear()
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(null)
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete', key: 'goal:g1' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')

    mocks.state.pending = []
    mocks.removeLocalRow.mockClear()
    mocks.upsertTrashCacheItem.mockClear()
    queue(entry({ kind: 'goal', id: 'missing', action: 'delete', key: 'goal:missing' }))
    await flush()
    expect(mocks.upsertTrashCacheItem).not.toHaveBeenCalled()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'missing')
  })

  it('cleans local and cache rows after successful upserts', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: SERVER_UPDATED_AT })],
    )
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')

    mocks.writeCache.mockClear()
    mocks.removeLocalRow.mockClear()
    mocks.state.pending = []
    mocks.updateIdea.mockResolvedValue({})
    seedLocal('idea', {
      id: 'i1',
      title: 'Idea',
      updatedAt: 'old-version',
      pendingAction: 'update',
    })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'ideas',
      [expect.objectContaining({ id: 'i1', updatedAt: 'old-version' })],
    )
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('idea', 'i1')
  })

  it('skips upsert finalization when the local row changed or disappeared', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }), pendingAction: 'update' }
      const current = { ...row({ id: 'g1', updatedAt: 'new' }) }
      mocks.getLocalRow
        .mockResolvedValueOnce(snapshot)
        .mockResolvedValueOnce(snapshot)
        .mockResolvedValueOnce(current)
      queue(entry({ kind: 'goal', id: 'g1' }))
      await flush()
      expect(mocks.writeCache).not.toHaveBeenCalled()
      expect(mocks.removeLocalRow).not.toHaveBeenCalled()
      expect(listener.events).toEqual([])

      mocks.state.pending = []
      mocks.getLocalRow
        .mockResolvedValueOnce(snapshot)
        .mockResolvedValueOnce(snapshot)
        .mockResolvedValueOnce(null)
      queue(entry({ kind: 'goal', id: 'g1', key: 'goal:g1' }))
      await flush()
      expect(mocks.writeCache).toHaveBeenCalledWith(
        'goals',
        [expect.objectContaining({ id: 'g1' })],
      )
      expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    } finally {
      listener.stop()
    }
  })

  it('only dispatches synced when upsert snapshots are missing', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      queue(entry({ kind: 'goal', id: 'missing' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.writeCache).not.toHaveBeenCalled()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(listener.events).toEqual([
      {
        type: 'kylrix-local-synced',
        detail: { kind: 'goal', id: 'missing' },
      },
    ])
  })

  it('restores local pending creates as creates without calling the server', async () => {
    await startSync()
    seedLocal('goal', {
      id: 'g1',
      title: 'New goal',
      pendingAction: 'create',
      deletedAt: 'trash',
      updatedAt: 'old',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(mocks.restoreTrashItem).not.toHaveBeenCalled()
    expect(localMap('goal').get('g1')).toMatchObject({
      pendingAction: 'create',
      pendingBaseUpdatedAt: null,
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'g1', 'upsert')
  })
})

describe('orphan recovery', () => {
  it('re-queues pending moves and mutations from local rows', async () => {
    await startSync({ drain: false })
    mocks.listPending.mockResolvedValueOnce([
      { key: 'move:goal:gmove-queued', kind: 'goal', id: 'gmove-queued', action: 'move', revision: 1, attempts: 0, queuedAt: DEFAULT_NOW.getTime() },
      { key: 'goal:gqueued', kind: 'goal', id: 'gqueued', action: 'upsert', revision: 1, attempts: 0, queuedAt: DEFAULT_NOW.getTime() },
    ])
    seedLocal('goal', {
      id: 'gmove-queued',
      pendingMove: true,
      pendingMoveSource: 'ws-source',
      pendingMoveTarget: undefined,
    })
    seedLocal('goal', {
      id: 'gmove-new',
      pendingMove: true,
      pendingMoveSource: undefined,
      pendingMoveTarget: 'ws-target',
    })
    seedLocal('goal', {
      id: 'gmove-update',
      pendingMove: true,
      pendingMoveSource: 'ws-s',
      pendingMoveTarget: 'ws-t',
      pendingAction: 'update',
    })
    seedLocal('goal', { id: 'gqueued', pendingAction: 'update' })
    seedLocal('goal', { id: 'gdelete', pendingAction: 'update', pendingDelete: true })
    seedLocal('idea', { id: 'i1', pendingAction: 'update' })
    seedLocal('event', { id: 'plain' })
    seedLocal('vault', { id: 'v1', pendingKind: 'delete' })
    seedLocal('vault', { id: 'v2', pendingKind: 'update' })
    seedLocal('totp', { id: 't1', pendingKind: 'delete' })
    await flush()
    expect(mocks.enqueuePendingMove).not.toHaveBeenCalledWith(
      'goal',
      'gmove-queued',
      expect.anything(),
    )
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('goal', 'gmove-new', {
      sourceWorkspaceId: null,
      targetWorkspaceId: 'ws-target',
    })
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('goal', 'gmove-update', {
      sourceWorkspaceId: 'ws-s',
      targetWorkspaceId: 'ws-t',
    })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'gmove-update', 'upsert')
    expect(mocks.enqueuePending).not.toHaveBeenCalledWith('goal', 'gmove-queued', expect.anything())
    expect(mocks.enqueuePending).not.toHaveBeenCalledWith('goal', 'gqueued', expect.anything())
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'gdelete', 'delete')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('idea', 'i1', 'upsert')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v1', 'delete')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'v2', 'upsert')
    expect(mocks.enqueuePending).toHaveBeenCalledWith('totp', 't1', 'delete')
    expect(mocks.enqueuePending).not.toHaveBeenCalledWith('event', 'plain', expect.anything())
  })

  it('retries orphan recovery after enqueue failures', async () => {
    await startSync({ drain: false })
    mocks.enqueuePending.mockRejectedValueOnce(new Error('queue unavailable'))
    seedLocal('goal', { id: 'g1', pendingAction: 'update' })
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledTimes(1)

    mocks.enqueuePending.mockClear()
    mocks.listLocalRows.mockClear()
    await flush()
    expect(mocks.enqueuePending).toHaveBeenCalledWith('goal', 'g1', 'upsert')
    expect(mocks.listLocalRows).toHaveBeenCalled()
  })

  it('ignores pending and local scan failures during recovery', async () => {
    await startSync({ drain: false })
    mocks.listPending.mockRejectedValueOnce(new Error('pending failed'))
    mocks.state.failListLocal = true
    seedLocal('goal', { id: 'g1', pendingAction: 'update' })
    await flush()
    expect(mocks.enqueuePending).not.toHaveBeenCalled()
    expect(mocks.listLocalRows).toHaveBeenCalled()
  })
})

describe('flush pass edge cases', () => {
  it('honors future nextAttemptAt unless forced and schedules the earliest retry', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(
      entry({
        kind: 'goal',
        id: 'g1',
        nextAttemptAt: DEFAULT_NOW.getTime() + 5000,
      }),
      entry({
        kind: 'goal',
        id: 'g2',
        key: 'goal:g2',
        nextAttemptAt: DEFAULT_NOW.getTime() + 8000,
      }),
    )
    mod.nudgeSync()
    await vi.advanceTimersByTimeAsync(250)
    expect(mocks.updateGoal).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(4750)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    expect((dataOf(mocks.updateGoal, 0) as Record<string, unknown>).id).toBe('g1')

    await vi.advanceTimersByTimeAsync(3000)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
    expect((dataOf(mocks.updateGoal, 1) as Record<string, unknown>).id).toBe('g2')
  })

  it('forces future entries when flushing immediately', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(
      entry({
        kind: 'goal',
        id: 'g1',
        nextAttemptAt: DEFAULT_NOW.getTime() + 60_000,
      }),
    )
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('updates pending attempts with exponential backoff and capped delay', async () => {
    await startSync()
    mocks.updateGoal.mockRejectedValueOnce(new Error('server down'))
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      {
        attempts: 1,
        nextAttemptAt: DEFAULT_NOW.getTime() + 1000,
      },
    )

    mocks.state.pending = []
    mocks.updatePending.mockClear()
    mocks.updateGoal.mockRejectedValueOnce(new Error('still down'))
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2', attempts: 10 }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g2' }),
      {
        attempts: 11,
        nextAttemptAt: DEFAULT_NOW.getTime() + 10_000,
      },
    )
  })

  it('retries failed entries when the scheduled retry timer fires', async () => {
    await startSync()
    mocks.updateGoal.mockRejectedValueOnce(new Error('temporary'))
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
  })

  it('breaks the loop when disabled or offline mid-pass', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    queue(
      entry({ kind: 'goal', id: 'g1' }),
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
    )
    mocks.updateGoal.mockImplementationOnce(async () => {
      mod.setSyncEnabled(false)
      return { updatedAt: SERVER_UPDATED_AT }
    })
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    mocks.state.pending = []
    mocks.updateGoal.mockClear()
    mod.setSyncEnabled(true)
    await flush()
    mocks.state.pending = []
    mocks.updateGoal.mockClear()
    queue(
      entry({ kind: 'goal', id: 'g1' }),
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
    )
    mocks.updateGoal.mockImplementationOnce(async () => {
      mocks.state.online = false
      return { updatedAt: SERVER_UPDATED_AT }
    })
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('finalizes unsynced deletes inline and skips when ack fails', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      seedLocal('goal', { id: 'g1', pendingAction: 'create' })
      mocks.state.caches.set('goals', [{ id: 'g1' }])
      queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.deleteGoal).not.toHaveBeenCalled()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g1')
    expect(listener.events).toEqual([
      {
        type: 'kylrix-local-synced',
        detail: { kind: 'goal', id: 'g1' },
      },
    ])

    const listener2 = collectEvents(SYNC_EVENTS)
    try {
      mocks.state.pending = []
      mocks.removeLocalRow.mockClear()
      mocks.removeTrashCacheItem.mockClear()
      mocks.ackPending.mockResolvedValueOnce(false)
      seedLocal('goal', { id: 'g2', pendingAction: 'create' })
      queue(entry({ kind: 'goal', id: 'g2', action: 'delete', key: 'goal:g2' }))
      await flush()
    } finally {
      listener2.stop()
    }
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.removeTrashCacheItem).not.toHaveBeenCalled()
    expect(listener2.events).toEqual([])
  })

  it('handles local row read errors before deletes', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.getLocalRow.mockRejectedValueOnce(new Error('read failed'))
      mocks.getLocalRow.mockRejectedValueOnce(new Error('read failed again'))
      queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.updatePending).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'g1' }),
      expect.objectContaining({ attempts: 1 }),
    )
    expect(listener.events).toContainEqual({
      type: 'kylrix-local-sync-error',
      detail: { kind: 'goal', id: 'g1', message: 'read failed again' },
    })
  })
})
