// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
  const fns: Record<string, ReturnType<typeof vi.fn>> = {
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

describe('goal sync', () => {
  it('deletes synced goals and skips deleting unsynced creates', async () => {
    await startSync()
    seedLocal('goal', {
      ...row(),
      pendingBaseUpdatedAt: 'base-1',
      updatedAt: '2026-01-01T00:00:00Z',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteGoal)).toEqual({
      id: 'g1',
      expectedUpdatedAt: 'base-1',
    })

    mocks.deleteGoal.mockClear()
    mocks.upsertTrashCacheItem.mockClear()
    mocks.state.pending = []
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(row({ id: 'g2' }))
    queue(entry({ kind: 'goal', id: 'g2', action: 'delete', key: 'goal:g2' }))
    await flush()
    expect(mocks.deleteGoal).not.toHaveBeenCalled()
    expect(mocks.upsertTrashCacheItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'goal', id: 'g2' }),
    )
    expect(localMap('goal').has('g2')).toBe(false)

    mocks.deleteGoal.mockClear()
    mocks.state.pending = []
    queue(entry({ kind: 'goal', id: 'g3', action: 'delete', key: 'goal:g3' }))
    await flush()
    expect(dataOf(mocks.deleteGoal)).toEqual({ id: 'g3', expectedUpdatedAt: null })
  })

  it('creates goals and chains public and reminder updates with version advancement', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setGoalReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('goal', {
      ...row({
        id: 'g1',
        isPublic: false,
        reminderEnabled: false,
        dueDate: '',
        workspaceId: 'ws1',
        shareChanged: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(dataOf(mocks.createGoal)).toEqual({
      id: 'g1',
      title: 'Title',
      description: 'Description',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      tags: ['one'],
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g1',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setGoalReminderEnabled)).toEqual({
      id: 'g1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: 'v3' })],
    )
  })

  it('supports public defaults and expected base versions during goal creation', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValue({})
    mocks.setGoalReminderEnabled.mockResolvedValue({})
    seedLocal('goal', {
      ...row({ id: 'g1', isPublic: true, reminderEnabled: false, dueDate: '2026-02-01' }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base-expected',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(dataOf(mocks.createGoal).dueDate).toBe('2026-02-01')
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g1',
      isPublic: true,
      expectedUpdatedAt: 'base-expected',
    })
    expect(dataOf(mocks.setGoalReminderEnabled)).toEqual({
      id: 'g1',
      enabled: false,
      expectedUpdatedAt: SERVER_UPDATED_AT,
    })
  })

  it('short-circuits goal creation when any chained response conflicts', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValue({ conflict: 'stale', updatedAt: 'v1' })
    mocks.state.caches.set('goals', [
      { id: 'g1', title: 'Old', updatedAt: '2025-01-01T00:00:00Z' },
    ])
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'create' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.setGoalPublic).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()
    expect(localMap('goal').has('g1')).toBe(false)
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])

    mocks.state.pending = []
    mocks.createGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('goal', { ...row({ id: 'g2', shareChanged: true }), pendingAction: 'create' })
    queue(entry({ kind: 'goal', id: 'g2' }))
    await flush()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setGoalPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setGoalReminderEnabled.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'v9' })
    seedLocal('goal', {
      ...row({ id: 'g3', shareChanged: true, reminderChanged: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g3' }))
    await flush()
    expect(mocks.setGoalReminderEnabled).toHaveBeenCalled()
  })

  it('updates goals with full and partial patches and chains share/reminder changes', async () => {
    await startSync()
    mocks.updateGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setGoalReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('goal', {
      ...row({
        id: 'g1',
        dueDate: '',
        isPublic: true,
        reminderEnabled: false,
        shareChanged: true,
        reminderChanged: true,
        pendingBaseUpdatedAt: 'base-1',
      }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(dataOf(mocks.updateGoal)).toEqual({
      id: 'g1',
      expectedUpdatedAt: 'base-1',
      title: 'Title',
      description: 'Description',
      priority: 'medium',
      dueDate: null,
      status: 'todo',
      tags: ['one'],
    })
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g1',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setGoalReminderEnabled)).toEqual({
      id: 'g1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })

    mocks.updateGoal.mockClear()
    mocks.setGoalPublic.mockClear()
    mocks.setGoalReminderEnabled.mockClear()
    mocks.state.pending = []
    seedLocal('goal', {
      ...row({ id: 'g2', status: 'done' }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: '',
      pendingPatch: { status: 'done', isPublic: true },
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(dataOf(mocks.updateGoal)).toEqual({
      id: 'g2',
      expectedUpdatedAt: null,
      status: 'done',
    })
    expect(dataOf(mocks.setGoalPublic)).toEqual({
      id: 'g2',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()
  })

  it('handles reminder-only goal patches and invalid or missing patch shapes', async () => {
    await startSync()
    seedLocal('goal', {
      ...row({ id: 'g1', reminderEnabled: false }),
      pendingAction: 'update',
      pendingPatch: { reminderEnabled: true },
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).toHaveBeenCalledWith({
      data: { id: 'g1', enabled: false, expectedUpdatedAt: null },
    })

    mocks.updateGoal.mockClear()
    mocks.setGoalReminderEnabled.mockClear()
    mocks.state.pending = []
    seedLocal('goal', {
      ...row({ id: 'g2' }),
      pendingAction: 'update',
      pendingPatch: ['not', 'an', 'object'],
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(dataOf(mocks.updateGoal)).toMatchObject({
      id: 'g2',
      expectedUpdatedAt: null,
      title: 'Title',
    })

    mocks.state.pending = []
    queue(entry({ kind: 'goal', id: 'missing', key: 'goal:missing' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('stops goal updates and share/reminder chains when server responses conflict', async () => {
    await startSync()
    mocks.updateGoal.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'v2' })
    mocks.state.failGetLocal = false
    seedLocal('goal', {
      ...row({ id: 'g1', shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.setGoalPublic).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()

    mocks.updateGoal.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setGoalPublic.mockResolvedValue({ conflict: 'stale' })
    mocks.state.pending = []
    seedLocal('goal', {
      ...row({ id: 'g2', shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setGoalReminderEnabled.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('goal', {
      ...row({ id: 'g3', reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g3', key: 'goal:g3' }))
    await flush()
    expect(mocks.upsertTrashCacheItem).not.toHaveBeenCalled()
  })
})

describe('idea sync', () => {
  it('creates and updates ideas with full and partial payloads', async () => {
    await startSync()
    mocks.createIdea.mockResolvedValue({ updatedAt: 'v1' })
    seedLocal('idea', {
      ...row({
        id: 'i1',
        content: 'Body',
        isPinned: true,
        isPublic: true,
        workspaceId: 'ws1',
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(dataOf(mocks.createIdea)).toEqual({
      id: 'i1',
      title: 'Title',
      content: 'Body',
      tags: ['one'],
      isPinned: true,
      isPublic: true,
      workspaceId: 'ws1',
    })

    mocks.updateIdea.mockResolvedValue({ updatedAt: 'v2' })
    mocks.state.pending = []
    seedLocal('idea', {
      ...row({ id: 'i2', content: 'Changed', tags: ['two'], isPinned: true, isPublic: true }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'idea', id: 'i2', key: 'idea:i2' }))
    await flush()
    expect(dataOf(mocks.updateIdea)).toEqual({
      id: 'i2',
      expectedUpdatedAt: 'base',
      title: 'Title',
      content: 'Changed',
      isPinned: true,
      isPublic: true,
      tags: ['two'],
    })

    mocks.updateIdea.mockClear()
    mocks.state.pending = []
    seedLocal('idea', {
      ...row({ id: 'i3' }),
      pendingAction: 'update',
      pendingPatch: { title: 'New', tags: ['x'] },
    })
    queue(entry({ kind: 'idea', id: 'i3', key: 'idea:i3' }))
    await flush()
    expect(dataOf(mocks.updateIdea)).toEqual({
      id: 'i3',
      expectedUpdatedAt: null,
      title: 'Title',
      tags: ['one'],
    })

    mocks.state.pending = []
    queue(entry({ kind: 'idea', id: 'missing', key: 'idea:missing' }))
    await flush()
    expect(mocks.updateIdea).toHaveBeenCalledTimes(1)
  })

  it('deletes ideas and returns conflicts from create responses', async () => {
    await startSync()
    seedLocal('idea', {
      ...row({ id: 'i1' }),
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'idea', id: 'i1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteIdea)).toEqual({ id: 'i1', expectedUpdatedAt: 'base' })

    mocks.deleteIdea.mockClear()
    mocks.state.pending = []
    mocks.createIdea.mockResolvedValue({ conflict: 'stale', currentUpdatedAt: 'v2' })
    seedLocal('idea', { ...row({ id: 'i2' }), pendingAction: 'create' })
    queue(entry({ kind: 'idea', id: 'i2', key: 'idea:i2' }))
    await flush()
    expect(mocks.updateIdea).not.toHaveBeenCalled()
    expect(mocks.deleteIdea).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'idea', id: 'missing', action: 'delete', key: 'idea:missing' }))
    await flush()
    expect(dataOf(mocks.deleteIdea)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    seedLocal('idea', { ...row({ id: 'i3' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(row({ id: 'i3' }))
    queue(entry({ kind: 'idea', id: 'i3', action: 'delete', key: 'idea:i3' }))
    await flush()
    expect(mocks.deleteIdea).toHaveBeenCalledTimes(1)
  })
})

describe('event sync', () => {
  const eventRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'e1',
    title: 'Event',
    description: 'Desc',
    startTime: '2026-02-01T10:00:00Z',
    endTime: '2026-02-01T11:00:00Z',
    location: undefined,
    meetingUrl: undefined,
    isAllDay: false,
    isPublic: false,
    reminderEnabled: true,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates events and chains share and reminder updates', async () => {
    await startSync()
    mocks.createEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('event', {
      ...eventRow({ shareChanged: true, reminderEnabled: false }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(dataOf(mocks.createEvent)).toEqual({
      id: 'e1',
      title: 'Event',
      description: 'Desc',
      startTime: '2026-02-01T10:00:00Z',
      endTime: '2026-02-01T11:00:00Z',
      location: '',
      meetingUrl: '',
      isAllDay: false,
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.setEventPublic)).toEqual({
      id: 'e1',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setEventReminderEnabled)).toEqual({
      id: 'e1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })
  })

  it('supports public defaults and conflicts during event creation', async () => {
    await startSync()
    mocks.createEvent.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', { ...eventRow({ id: 'e1', isPublic: true }), pendingAction: 'create' })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.setEventPublic).not.toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('event', { ...eventRow({ id: 'e2', isPublic: true }), pendingAction: 'create' })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', {
      ...eventRow({ id: 'e3', isPublic: true, reminderEnabled: false }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(mocks.setEventReminderEnabled).toHaveBeenCalled()
  })

  it('updates events with full and partial patches', async () => {
    await startSync()
    mocks.updateEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('event', {
      ...eventRow({
        id: 'e1',
        location: '',
        meetingUrl: '',
        isPublic: true,
        reminderEnabled: false,
        shareChanged: true,
        reminderChanged: true,
      }),
      pendingAction: 'update',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(dataOf(mocks.updateEvent)).toEqual({
      id: 'e1',
      expectedUpdatedAt: 'base',
      title: 'Event',
      description: 'Desc',
      startTime: '2026-02-01T10:00:00Z',
      endTime: '2026-02-01T11:00:00Z',
      location: null,
      meetingUrl: null,
      isAllDay: false,
    })
    expect(dataOf(mocks.setEventPublic)).toEqual({
      id: 'e1',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setEventReminderEnabled)).toEqual({
      id: 'e1',
      enabled: false,
      expectedUpdatedAt: 'v2',
    })

    mocks.updateEvent.mockClear()
    mocks.setEventPublic.mockClear()
    mocks.setEventReminderEnabled.mockClear()
    mocks.state.pending = []
    seedLocal('event', {
      ...eventRow({ id: 'e2', location: 'Room', meetingUrl: 'https://meet' }),
      pendingAction: 'update',
      pendingPatch: { title: 'Renamed', location: 'Room', meetingUrl: 'https://meet' },
    })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(dataOf(mocks.updateEvent)).toEqual({
      id: 'e2',
      expectedUpdatedAt: null,
      title: 'Event',
      location: 'Room',
      meetingUrl: 'https://meet',
    })
    expect(mocks.setEventPublic).not.toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.updateEvent.mockClear()
    mocks.state.pending = []
    seedLocal('event', {
      ...eventRow({ id: 'e3' }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true, reminderEnabled: true },
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(mocks.updateEvent).not.toHaveBeenCalled()
    expect(mocks.setEventPublic).toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).toHaveBeenCalled()
  })

  it('short-circuits event updates when responses conflict', async () => {
    await startSync()
    mocks.updateEvent.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', {
      ...eventRow({ shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.setEventPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateEvent.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('event', {
      ...eventRow({ id: 'e2', shareChanged: true, reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setEventPublic.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValue({ conflict: 'stale' })
    seedLocal('event', {
      ...eventRow({ id: 'e3', reminderChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(mocks.setEventReminderEnabled).toHaveBeenCalled()
  })

  it('deletes events and handles unsynced event deletes plus missing rows', async () => {
    await startSync()
    seedLocal('event', { ...eventRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'event', id: 'e1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteEvent)).toEqual({ id: 'e1', expectedUpdatedAt: 'base' })

    mocks.deleteEvent.mockClear()
    mocks.state.pending = []
    seedLocal('event', { ...eventRow({ id: 'e2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(eventRow({ id: 'e2' }))
    queue(entry({ kind: 'event', id: 'e2', action: 'delete', key: 'event:e2' }))
    await flush()
    expect(mocks.deleteEvent).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'event', id: 'missing', action: 'delete', key: 'event:missing' }))
    await flush()
    expect(dataOf(mocks.deleteEvent)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'event', id: 'missing-upsert', key: 'event:missing-upsert' }))
    await flush()
    expect(mocks.updateEvent).not.toHaveBeenCalled()
  })
})

describe('form sync', () => {
  const formRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'f1',
    title: 'Form',
    description: 'Desc',
    fields: ['Name', 'Email'],
    detailFields: undefined,
    isPublished: false,
    isClosed: false,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates forms with fallback fields and skips detail updates', async () => {
    await startSync()
    seedLocal('form', { ...formRow({ detailFields: [] }), pendingAction: 'create' })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.createForm)).toEqual({
      id: 'f1',
      title: 'Form',
      description: 'Desc',
      fields: [
        { id: 'Name', label: 'Name', type: 'text', required: false, options: [] },
        { id: 'Email', label: 'Email', type: 'text', required: false, options: [] },
      ],
      workspaceId: 'ws1',
    })
    expect(mocks.updateForm).not.toHaveBeenCalled()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()
    expect(mocks.setFormClosed).not.toHaveBeenCalled()
  })

  it('creates forms with detail fields and chains publish and close updates', async () => {
    await startSync()
    mocks.createForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v3' })
    mocks.setFormClosed.mockResolvedValue({ updatedAt: 'v4' })
    const fields = [
      { id: 'd1', label: 'Choice', type: 'select', required: true, options: ['a'] },
    ]
    seedLocal('form', {
      ...formRow({
        detailFields: fields,
        isPublished: true,
        isClosed: true,
        shareChanged: true,
      }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.createForm)).toEqual({
      id: 'f1',
      title: 'Form',
      description: 'Desc',
      fields,
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f1',
      title: 'Form',
      description: 'Desc',
      fields,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setFormPublished)).toEqual({
      id: 'f1',
      published: true,
      expectedUpdatedAt: 'v2',
    })
    expect(dataOf(mocks.setFormClosed)).toEqual({
      id: 'f1',
      closed: true,
      expectedUpdatedAt: 'v3',
    })
  })

  it('short-circuits form creation when any chained request conflicts', async () => {
    await startSync()
    mocks.createForm.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ detailFields: [{ id: 'x', label: 'X', type: 'text', required: false, options: [] }], isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateForm.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('form', {
      ...formRow({ id: 'f2', detailFields: [{ id: 'x', label: 'X', type: 'text', required: false, options: [] }], isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormPublished.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ id: 'f3', detailFields: [{ id: 'x', label: 'X', type: 'text', required: false, options: [] }], isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(mocks.setFormClosed).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v3' })
    mocks.setFormClosed.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('form', {
      ...formRow({ id: 'f4', isPublished: true, isClosed: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f4', key: 'form:f4' }))
    await flush()
    expect(mocks.setFormClosed).toHaveBeenCalled()
  })

  it('updates forms with full, partial, and field-only patches', async () => {
    await startSync()
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormClosed.mockResolvedValue({ updatedAt: 'v3' })
    seedLocal('form', { ...formRow(), pendingAction: 'update', pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f1',
      expectedUpdatedAt: 'base',
      title: 'Form',
      description: 'Desc',
      fields: [
        { id: 'Name', label: 'Name', type: 'text', required: false, options: [] },
        { id: 'Email', label: 'Email', type: 'text', required: false, options: [] },
      ],
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f2' }),
      pendingAction: 'update',
      pendingPatch: { title: 'New', description: 'New desc', detailFields: true },
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f2',
      expectedUpdatedAt: null,
      title: 'Form',
      description: 'Desc',
      fields: [
        { id: 'Name', label: 'Name', type: 'text', required: false, options: [] },
        { id: 'Email', label: 'Email', type: 'text', required: false, options: [] },
      ],
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f3' }),
      pendingAction: 'update',
      pendingPatch: { title: 'Only title' },
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f3',
      expectedUpdatedAt: null,
      title: 'Form',
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f4' }),
      pendingAction: 'update',
      pendingPatch: { description: 'Only desc' },
    })
    queue(entry({ kind: 'form', id: 'f4', key: 'form:f4' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f4',
      expectedUpdatedAt: null,
      description: 'Desc',
    })

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f5', detailFields: [{ id: 'd', label: 'D', type: 'text', required: false, options: [] }] }),
      pendingAction: 'update',
      pendingPatch: { detailFields: true },
    })
    queue(entry({ kind: 'form', id: 'f5', key: 'form:f5' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f5',
      expectedUpdatedAt: null,
      fields: [{ id: 'd', label: 'D', type: 'text', required: false, options: [] }],
    })
  })

  it('skips primary form updates when only sharing changes and handles empty forms', async () => {
    await startSync()
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFormClosed.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('form', {
      ...formRow(),
      pendingAction: 'update',
      pendingPatch: { isPublished: true },
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()
    expect(dataOf(mocks.setFormPublished)).toEqual({
      id: 'f1',
      published: false,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setFormClosed)).toEqual({
      id: 'f1',
      closed: false,
      expectedUpdatedAt: 'v1',
    })

    mocks.updateForm.mockClear()
    mocks.setFormPublished.mockClear()
    mocks.setFormClosed.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f2', fields: [], detailFields: undefined }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(dataOf(mocks.updateForm)).toEqual({
      id: 'f2',
      expectedUpdatedAt: null,
      title: 'Form',
      description: 'Desc',
    })
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.updateForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f3', fields: [], detailFields: [] }),
      pendingAction: 'update',
      pendingPatch: { detailFields: true },
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()

    mocks.state.pending = []
    seedLocal('form', {
      ...formRow({ id: 'f4', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { title: 'T' },
    })
    queue(entry({ kind: 'form', id: 'f4', key: 'form:f4' }))
    await flush()
    expect(mocks.setFormPublished).toHaveBeenCalled()
  })

  it('short-circuits form updates when any response conflicts', async () => {
    await startSync()
    mocks.updateForm.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ shareChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(mocks.setFormPublished).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateForm.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFormPublished.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('form', {
      ...formRow({ id: 'f2', shareChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(mocks.setFormClosed).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.setFormPublished.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFormClosed.mockResolvedValue({ conflict: 'stale' })
    seedLocal('form', {
      ...formRow({ id: 'f3', shareChanged: true }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'form', id: 'f3', key: 'form:f3' }))
    await flush()
    expect(mocks.setFormClosed).toHaveBeenCalled()
  })

  it('deletes forms, skips unsynced creates, and handles missing rows', async () => {
    await startSync()
    seedLocal('form', { ...formRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'form', id: 'f1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteForm)).toEqual({ id: 'f1', expectedUpdatedAt: 'base' })

    mocks.deleteForm.mockClear()
    mocks.state.pending = []
    seedLocal('form', { ...formRow({ id: 'f2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(formRow({ id: 'f2' }))
    queue(entry({ kind: 'form', id: 'f2', action: 'delete', key: 'form:f2' }))
    await flush()
    expect(mocks.deleteForm).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'form', id: 'missing', action: 'delete', key: 'form:missing' }))
    await flush()
    expect(dataOf(mocks.deleteForm)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'form', id: 'missing-upsert', key: 'form:missing-upsert' }))
    await flush()
    expect(mocks.updateForm).not.toHaveBeenCalled()
  })
})

describe('flow sync', () => {
  const flowRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'fl1',
    name: 'Flow',
    description: 'Desc',
    kind: 'manual',
    workspaceId: 'ws1',
    detailSteps: undefined,
    detailTriggers: undefined,
    isPublic: false,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates flows with mapped detail steps and triggers', async () => {
    await startSync()
    mocks.createFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFlowPublic.mockResolvedValue({ updatedAt: 'v3' })
    const steps = [
      {
        title: 'Step',
        detail: 'Do it',
        actionId: 'notify.user',
        flowId: 'f2',
        params: { a: 1 },
        condition: 'x',
        continueOnError: true,
        type: 'action',
        entityKinds: ['idea'],
        tags: ['tag'],
      },
      {},
    ]
    seedLocal('flow', {
      ...flowRow({ id: 'fl1', detailSteps: steps, detailTriggers: [{ title: 'Trigger' }], isPublic: true }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(dataOf(mocks.createFlow)).toEqual({
      id: 'fl1',
      name: 'Flow',
      description: 'Desc',
      kind: 'manual',
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.updateFlow)).toEqual({
      id: 'fl1',
      name: 'Flow',
      description: 'Desc',
      steps,
      triggers: [{ title: 'Trigger' }],
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setFlowPublic)).toEqual({
      id: 'fl1',
      isPublic: true,
      expectedUpdatedAt: 'v2',
    })
  })

  it('creates flows without detail updates and short-circuits on conflicts', async () => {
    await startSync()
    mocks.createFlow.mockResolvedValue({ conflict: 'stale' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl1', detailSteps: [{ actionId: 'a' }], isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateFlow.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl2', detailSteps: [{ actionId: 'a' }], isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl2', key: 'flow:fl2' }))
    await flush()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v2' })
    mocks.setFlowPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl3', detailSteps: [{ actionId: 'a' }], isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl3', key: 'flow:fl3' }))
    await flush()
    expect(mocks.setFlowPublic).toHaveBeenCalledTimes(1)

    mocks.state.pending = []
    mocks.createFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.updateFlow.mockClear()
    mocks.setFlowPublic.mockClear()
    seedLocal('flow', { ...flowRow({ id: 'fl4' }), pendingAction: 'create' })
    queue(entry({ kind: 'flow', id: 'fl4', key: 'flow:fl4' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()
  })

  it('updates flows with full, partial, and sharing-only patches', async () => {
    await startSync()
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFlowPublic.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('flow', {
      ...flowRow({ detailSteps: [{ title: 'S' }], detailTriggers: [{ title: 'T' }] }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(dataOf(mocks.updateFlow)).toEqual({
      id: 'fl1',
      expectedUpdatedAt: null,
      name: 'Flow',
      description: 'Desc',
      steps: [{ title: 'S' }],
      triggers: [{ title: 'T' }],
    })

    for (const [index, patch] of [
      { name: 'Only name' },
      { description: 'Only desc' },
      { steps: true },
      { triggers: true },
    ].entries()) {
      mocks.updateFlow.mockClear()
      mocks.state.pending = []
      seedLocal('flow', {
        ...flowRow({ id: `p${index}` }),
        pendingAction: 'update',
        pendingPatch: patch,
      })
      queue(entry({ kind: 'flow', id: `p${index}`, key: `flow:p${index}` }))
      await flush()
      expect(dataOf(mocks.updateFlow)).toMatchObject({ id: `p${index}`, expectedUpdatedAt: null })
    }

    mocks.updateFlow.mockClear()
    mocks.state.pending = []
    seedLocal('flow', {
      ...flowRow({ id: 'sh1', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true },
    })
    queue(entry({ kind: 'flow', id: 'sh1', key: 'flow:sh1' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(dataOf(mocks.setFlowPublic)).toEqual({
      id: 'sh1',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.setFlowPublic.mockClear()
    mocks.state.pending = []
    seedLocal('flow', {
      ...flowRow({ id: 'sh2' }),
      pendingAction: 'update',
      pendingPatch: { name: 'N', isPublic: true },
    })
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v1' })
    queue(entry({ kind: 'flow', id: 'sh2', key: 'flow:sh2' }))
    await flush()
    expect(dataOf(mocks.setFlowPublic)).toEqual({
      id: 'sh2',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
  })

  it('short-circuits flow updates on update and public conflicts', async () => {
    await startSync()
    mocks.updateFlow.mockResolvedValue({ conflict: 'stale' })
    seedLocal('flow', {
      ...flowRow({ shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateFlow.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setFlowPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('flow', {
      ...flowRow({ id: 'fl2', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'flow', id: 'fl2', key: 'flow:fl2' }))
    await flush()
    expect(mocks.setFlowPublic).toHaveBeenCalled()
  })

  it('deletes flows and skips unsynced creates or missing rows', async () => {
    await startSync()
    seedLocal('flow', { ...flowRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'flow', id: 'fl1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteFlow)).toEqual({ id: 'fl1', expectedUpdatedAt: 'base' })

    mocks.deleteFlow.mockClear()
    mocks.state.pending = []
    seedLocal('flow', { ...flowRow({ id: 'fl2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(flowRow({ id: 'fl2' }))
    queue(entry({ kind: 'flow', id: 'fl2', action: 'delete', key: 'flow:fl2' }))
    await flush()
    expect(mocks.deleteFlow).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'flow', id: 'missing', action: 'delete', key: 'flow:missing' }))
    await flush()
    expect(dataOf(mocks.deleteFlow)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'flow', id: 'missing-up', key: 'flow:missing-up' }))
    await flush()
    expect(mocks.updateFlow).not.toHaveBeenCalled()
  })
})

describe('vault sync', () => {
  const vaultRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'v1',
    name: 'Secret',
    type: 'login',
    fields: { password: 'pw' },
    metadata: undefined,
    pendingMetadata: undefined,
    dek: undefined,
    isPublic: undefined as boolean | undefined,
    isGuest: undefined as boolean | undefined,
    isShared: undefined as boolean | undefined,
    workspaceId: undefined,
    pendingKind: undefined,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates vault secrets with merged metadata, fields, and sharing', async () => {
    await startSync()
    mocks.createVaultSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setVaultSecretPublic.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('vault', {
      ...vaultRow({
        pendingKind: 'create',
        type: undefined,
        workspaceId: 'ws1',
        metadata: JSON.stringify({ itemType: 'note', type: 'card', dek: 'base-dek', extra: 1 }),
        pendingMetadata: JSON.stringify({ type: 'pending-type', override: true }),
        fields: { username: 'alice' },
        isPublic: undefined,
        isGuest: undefined,
        isShared: undefined,
      }),
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    const data = dataOf(mocks.createVaultSecret) as Record<string, unknown>
    expect(data).toMatchObject({
      id: 'v1',
      type: 'login',
      title: 'Secret',
      fields: { username: 'alice' },
      workspaceId: 'ws1',
    })
    expect(JSON.parse(data.metadata as string)).toEqual({
      itemType: 'note',
      type: 'pending-type',
      dek: 'base-dek',
      extra: 1,
      override: true,
      isPublic: false,
      isGuest: false,
      isShared: false,
    })
    expect(dataOf(mocks.setVaultSecretPublic)).toBeUndefined()

    mocks.createVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', {
      ...vaultRow({
        id: 'v2',
        pendingKind: 'create',
        pendingType: 'api',
        itemType: 'login',
        dek: 'row-dek',
        metadata: JSON.stringify({ itemType: 'secret', isPublic: true }),
        pendingMetadata: 'not json',
        isPublic: true,
        isGuest: false,
        isShared: false,
        shareChanged: true,
      }),
    })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    const data2 = dataOf(mocks.createVaultSecret) as Record<string, unknown>
    expect(data2.type).toBe('api')
    expect(JSON.parse(data2.metadata as string)).toEqual({
      itemType: 'api',
      dek: 'row-dek',
      isPublic: true,
      isGuest: false,
      isShared: false,
    })
    expect(dataOf(mocks.setVaultSecretPublic)).toEqual({
      id: 'v2',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })

    mocks.state.pending = []
    mocks.createVaultSecret.mockClear()
    mocks.setVaultSecretPublic.mockClear()
    seedLocal('vault', {
      ...vaultRow({
        id: 'v3',
        pendingKind: 'create',
        metadata: JSON.stringify(['bad']),
        isGuest: true,
        isShared: true,
      }),
    })
    queue(entry({ kind: 'vault', id: 'v3', key: 'vault:v3' }))
    await flush()
    const data3 = dataOf(mocks.createVaultSecret) as Record<string, unknown>
    expect(JSON.parse(data3.metadata as string)).toMatchObject({
      itemType: 'login',
      dek: null,
      isPublic: false,
      isGuest: true,
      isShared: true,
    })
    expect(mocks.setVaultSecretPublic).not.toHaveBeenCalled()
  })

  it('short-circuits vault creation when create or share conflicts', async () => {
    await startSync()
    mocks.createVaultSecret.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('vault', { ...vaultRow({ pendingKind: 'create', isPublic: true }) })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    expect(mocks.setVaultSecretPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createVaultSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setVaultSecretPublic.mockResolvedValue({ conflict: 'stale' })
    seedLocal('vault', { ...vaultRow({ id: 'v2', pendingKind: 'create', isPublic: true }) })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(mocks.setVaultSecretPublic).toHaveBeenCalled()
  })

  it('updates vault secrets with full and partial patches', async () => {
    await startSync()
    mocks.updateVaultSecret.mockResolvedValue({ updatedAt: 'v1' })
    seedLocal('vault', {
      ...vaultRow({
        workspaceId: 'ws1',
        metadata: JSON.stringify({ itemType: 'login', isPublic: true }),
        fields: { password: 'pw', username: 'u' },
      }),
      pendingKind: 'update',
    })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret)).toEqual({
      id: 'v1',
      expectedUpdatedAt: null,
      title: 'Secret',
      type: 'login',
      fields: { password: 'pw', username: 'u' },
      metadata: expect.any(String),
      workspaceId: 'ws1',
    })

    mocks.updateVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', {
      ...vaultRow({ id: 'v2', workspaceId: 'ws1' }),
      pendingKind: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret)).toEqual({
      id: 'v2',
      expectedUpdatedAt: null,
      title: 'Secret',
    })

    mocks.updateVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', {
      ...vaultRow({ id: 'v3', pendingType: 'api' }),
      pendingKind: 'update',
      pendingPatch: { pendingType: true },
    })
    queue(entry({ kind: 'vault', id: 'v3', key: 'vault:v3' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret)).toMatchObject({
      id: 'v3',
      expectedUpdatedAt: null,
      type: 'api',
      metadata: expect.any(String),
    })

    mocks.updateVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', {
      ...vaultRow({ id: 'v4', pendingMetadata: JSON.stringify({ k: 1 }) }),
      pendingKind: 'update',
      pendingPatch: { pendingMetadata: true },
    })
    queue(entry({ kind: 'vault', id: 'v4', key: 'vault:v4' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret)).toMatchObject({
      id: 'v4',
      expectedUpdatedAt: null,
      metadata: expect.any(String),
    })

    mocks.updateVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', {
      ...vaultRow({ id: 'v5', workspaceId: 'ws2' }),
      pendingKind: 'update',
      pendingPatch: { workspaceId: true, password: true },
    })
    queue(entry({ kind: 'vault', id: 'v5', key: 'vault:v5' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret)).toEqual({
      id: 'v5',
      expectedUpdatedAt: null,
      workspaceId: 'ws2',
      fields: { password: 'pw' },
    })
  })

  it('skips vault primary updates for non-primary and sharing-only patches', async () => {
    await startSync()
    mocks.updateVaultSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setVaultSecretPublic.mockResolvedValue({ updatedAt: 'v1' })
    seedLocal('vault', {
      ...vaultRow(),
      pendingKind: 'update',
      pendingPatch: { unrelated: true, isPublic: true },
    })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    expect(mocks.updateVaultSecret).not.toHaveBeenCalled()
    expect(dataOf(mocks.setVaultSecretPublic)).toMatchObject({
      id: 'v1',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.updateVaultSecret.mockClear()
    mocks.setVaultSecretPublic.mockClear()
    mocks.state.pending = []
    seedLocal('vault', {
      ...vaultRow({ id: 'v2', shareChanged: true }),
      pendingKind: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret)).toEqual({
      id: 'v2',
      expectedUpdatedAt: null,
      title: 'Secret',
    })
    expect(dataOf(mocks.setVaultSecretPublic)).toMatchObject({
      id: 'v2',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
  })

  it('short-circuits vault updates when primary or sharing requests conflict', async () => {
    await startSync()
    mocks.updateVaultSecret.mockResolvedValue({ conflict: 'stale' })
    seedLocal('vault', {
      ...vaultRow({ shareChanged: true }),
      pendingKind: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    expect(mocks.setVaultSecretPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateVaultSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setVaultSecretPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('vault', {
      ...vaultRow({ id: 'v2', shareChanged: true }),
      pendingKind: 'update',
      pendingPatch: { name: 'N' },
    })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(mocks.setVaultSecretPublic).toHaveBeenCalled()
  })

  it('deletes vault secrets including pending delete rows and unsynced creates', async () => {
    await startSync()
    seedLocal('vault', { ...vaultRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'vault', id: 'v1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteVaultSecret)).toEqual({ id: 'v1', expectedUpdatedAt: 'base' })

    mocks.deleteVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', { ...vaultRow({ id: 'v2', pendingKind: 'delete' }) })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(dataOf(mocks.deleteVaultSecret)).toEqual({ id: 'v2', expectedUpdatedAt: null })

    mocks.deleteVaultSecret.mockClear()
    mocks.state.pending = []
    seedLocal('vault', { ...vaultRow({ id: 'v3', pendingKind: 'create' }) })
    mocks.getLocalRow.mockResolvedValueOnce(vaultRow({ id: 'v3' }))
    queue(entry({ kind: 'vault', id: 'v3', action: 'delete', key: 'vault:v3' }))
    await flush()
    expect(mocks.deleteVaultSecret).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'vault', id: 'missing', action: 'delete', key: 'vault:missing' }))
    await flush()
    expect(dataOf(mocks.deleteVaultSecret)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'vault', id: 'missing-up', key: 'vault:missing-up' }))
    await flush()
    expect(mocks.updateVaultSecret).not.toHaveBeenCalled()
  })
})

describe('totp sync', () => {
  const totpRow = (overrides: Record<string, unknown> = {}) => ({
    id: 't1',
    encryptedSecret: 'enc-secret',
    metadata: undefined,
    pendingMetadata: undefined,
    issuer: 'Issuer',
    accountName: 'Account Name',
    account: 'account',
    pendingAccount: undefined,
    url: 'otpauth://totp',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    dek: 'dek-value',
    isPublic: undefined as boolean | undefined,
    isGuest: undefined as boolean | undefined,
    isShared: undefined as boolean | undefined,
    workspaceId: undefined,
    pendingKind: undefined,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates authenticators with account precedence, metadata fallback, and sharing', async () => {
    await startSync()
    mocks.createTotpSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setTotpSecretPublic.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('totp', {
      ...totpRow({
        pendingKind: 'create',
        pendingAccount: '  ',
        issuer: 'Issuer',
        pendingMetadata: JSON.stringify({ custom: true }),
        workspaceId: 'ws1',
        shareChanged: true,
        isPublic: true,
      }),
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(dataOf(mocks.createTotpSecret)).toEqual({
      id: 't1',
      account: 'Issuer',
      encryptedSecret: 'enc-secret',
      metadata: JSON.stringify({ custom: true }),
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.setTotpSecretPublic)).toEqual({
      id: 't1',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })

    mocks.state.pending = []
    mocks.createTotpSecret.mockClear()
    mocks.setTotpSecretPublic.mockClear()
    seedLocal('totp', {
      ...totpRow({
        id: 't2',
        pendingKind: 'create',
        pendingAccount: 'Pending',
        metadata: JSON.stringify({ extra: 'x', isPublic: true }),
        pendingMetadata: undefined,
        issuer: undefined,
        url: undefined,
        dek: undefined,
        isPublic: true,
        isGuest: true,
        isShared: true,
      }),
    })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    const created2 = dataOf(mocks.createTotpSecret) as Record<string, unknown>
    expect(created2.account).toBe('Pending')
    expect(JSON.parse(created2.metadata as string)).toEqual({
      extra: 'x',
      accountName: 'Account Name',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      isPublic: true,
      isGuest: true,
      isShared: true,
    })
    expect(dataOf(mocks.setTotpSecretPublic)).toMatchObject({
      id: 't2',
      isPublic: true,
    })

    mocks.state.pending = []
    mocks.createTotpSecret.mockClear()
    mocks.setTotpSecretPublic.mockClear()
    seedLocal('totp', {
      ...totpRow({
        id: 't3',
        pendingKind: 'create',
        pendingAccount: undefined,
        issuer: undefined,
        accountName: undefined,
        account: undefined,
        isPublic: false,
      }),
    })
    queue(entry({ kind: 'totp', id: 't3', key: 'totp:t3' }))
    await flush()
    expect((dataOf(mocks.createTotpSecret) as Record<string, unknown>).account).toBe('Authenticator')
    expect(mocks.setTotpSecretPublic).not.toHaveBeenCalled()

    mocks.createTotpSecret.mockClear()
    mocks.state.pending = []
    seedLocal('totp', {
      ...totpRow({
        id: 't4',
        pendingKind: 'create',
        issuer: undefined,
        accountName: '  ',
        account: 'Account Fallback',
        isPublic: false,
      }),
    })
    queue(entry({ kind: 'totp', id: 't4', key: 'totp:t4' }))
    await flush()
    expect((dataOf(mocks.createTotpSecret, 0) as Record<string, unknown>).account).toBe(
      'Account Fallback',
    )
  })

  it('short-circuits authenticator creation conflicts', async () => {
    await startSync()
    mocks.createTotpSecret.mockResolvedValue({ conflict: 'stale' })
    seedLocal('totp', { ...totpRow({ pendingKind: 'create', isPublic: true }) })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(mocks.setTotpSecretPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createTotpSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setTotpSecretPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('totp', { ...totpRow({ id: 't2', pendingKind: 'create', isPublic: true }) })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    expect(mocks.setTotpSecretPublic).toHaveBeenCalled()
  })

  it('updates authenticators for every primary patch key', async () => {
    await startSync()
    mocks.updateTotpSecret.mockResolvedValue({ updatedAt: 'v1' })
    seedLocal('totp', {
      ...totpRow({ workspaceId: 'ws1' }),
      pendingKind: 'update',
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(dataOf(mocks.updateTotpSecret)).toEqual({
      id: 't1',
      expectedUpdatedAt: null,
      account: 'Issuer',
      encryptedSecret: 'enc-secret',
      metadata: expect.any(String),
      workspaceId: 'ws1',
    })

    for (const key of ['account', 'accountName', 'issuer', 'url', 'pendingAccount']) {
      mocks.updateTotpSecret.mockClear()
      mocks.state.pending = []
      seedLocal('totp', {
        ...totpRow({ id: `a-${key}` }),
        pendingKind: 'update',
        pendingPatch: { [key]: true },
      })
      queue(entry({ kind: 'totp', id: `a-${key}`, key: `totp:a-${key}` }))
      await flush()
      expect(dataOf(mocks.updateTotpSecret)).toMatchObject({ id: `a-${key}`, expectedUpdatedAt: null })
    }

    for (const key of [
      'pendingMetadata',
      'issuer',
      'accountName',
      'url',
      'algorithm',
      'digits',
      'period',
      'dek',
    ]) {
      mocks.updateTotpSecret.mockClear()
      mocks.state.pending = []
      seedLocal('totp', {
        ...totpRow({ id: `m-${key}`, pendingMetadata: JSON.stringify({ pending: true }) }),
        pendingKind: 'update',
        pendingPatch: { [key]: true },
      })
      queue(entry({ kind: 'totp', id: `m-${key}`, key: `totp:m-${key}` }))
      await flush()
      expect(dataOf(mocks.updateTotpSecret)).toMatchObject({ id: `m-${key}`, expectedUpdatedAt: null })
    }

    mocks.updateTotpSecret.mockClear()
    mocks.state.pending = []
    seedLocal('totp', {
      ...totpRow({ id: 's1' }),
      pendingKind: 'update',
      pendingPatch: { encryptedSecret: true },
    })
    queue(entry({ kind: 'totp', id: 's1', key: 'totp:s1' }))
    await flush()
    expect(dataOf(mocks.updateTotpSecret)).toEqual({
      id: 's1',
      expectedUpdatedAt: null,
      encryptedSecret: 'enc-secret',
    })

    mocks.updateTotpSecret.mockClear()
    mocks.state.pending = []
    seedLocal('totp', {
      ...totpRow({ id: 'w1', workspaceId: 'ws9' }),
      pendingKind: 'update',
      pendingPatch: { workspaceId: true },
    })
    queue(entry({ kind: 'totp', id: 'w1', key: 'totp:w1' }))
    await flush()
    expect(dataOf(mocks.updateTotpSecret)).toEqual({
      id: 'w1',
      expectedUpdatedAt: null,
      workspaceId: 'ws9',
    })

    mocks.updateTotpSecret.mockClear()
    mocks.state.pending = []
    seedLocal('totp', {
      ...totpRow({
        id: 'pm1',
        pendingMetadata: JSON.stringify({ direct: 1 }),
      }),
      pendingKind: 'update',
      pendingPatch: { pendingMetadata: true },
    })
    queue(entry({ kind: 'totp', id: 'pm1', key: 'totp:pm1' }))
    await flush()
    expect(dataOf(mocks.updateTotpSecret)).toMatchObject({
      id: 'pm1',
      expectedUpdatedAt: null,
      metadata: JSON.stringify({ direct: 1 }),
    })
  })

  it('skips authenticator primary updates for non-primary and sharing patches', async () => {
    await startSync()
    mocks.updateTotpSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setTotpSecretPublic.mockResolvedValue({ updatedAt: 'v1' })
    seedLocal('totp', {
      ...totpRow(),
      pendingKind: 'update',
      pendingPatch: { unrelated: true, isPublic: true },
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(mocks.updateTotpSecret).not.toHaveBeenCalled()
    expect(dataOf(mocks.setTotpSecretPublic)).toMatchObject({
      id: 't1',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.updateTotpSecret.mockClear()
    mocks.setTotpSecretPublic.mockClear()
    mocks.state.pending = []
    seedLocal('totp', {
      ...totpRow({ id: 't2', shareChanged: true }),
      pendingKind: 'update',
      pendingPatch: { account: true },
    })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    expect(mocks.updateTotpSecret).toHaveBeenCalled()
    expect(dataOf(mocks.setTotpSecretPublic)).toMatchObject({
      id: 't2',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
  })

  it('short-circuits authenticator updates when primary or sharing conflicts', async () => {
    await startSync()
    mocks.updateTotpSecret.mockResolvedValue({ conflict: 'stale' })
    seedLocal('totp', {
      ...totpRow({ shareChanged: true }),
      pendingKind: 'update',
      pendingPatch: { account: true },
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(mocks.setTotpSecretPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateTotpSecret.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setTotpSecretPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('totp', {
      ...totpRow({ id: 't2', shareChanged: true }),
      pendingKind: 'update',
      pendingPatch: { account: true },
    })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    expect(mocks.setTotpSecretPublic).toHaveBeenCalled()
  })

  it('deletes authenticators including pending delete rows and unsynced creates', async () => {
    await startSync()
    seedLocal('totp', { ...totpRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'totp', id: 't1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteTotpSecret)).toEqual({ id: 't1', expectedUpdatedAt: 'base' })

    mocks.deleteTotpSecret.mockClear()
    mocks.state.pending = []
    seedLocal('totp', { ...totpRow({ id: 't2', pendingKind: 'delete' }) })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    expect(dataOf(mocks.deleteTotpSecret)).toEqual({ id: 't2', expectedUpdatedAt: null })

    mocks.deleteTotpSecret.mockClear()
    mocks.state.pending = []
    seedLocal('totp', { ...totpRow({ id: 't3', pendingKind: 'create' }) })
    mocks.getLocalRow.mockResolvedValueOnce(totpRow({ id: 't3' }))
    queue(entry({ kind: 'totp', id: 't3', action: 'delete', key: 'totp:t3' }))
    await flush()
    expect(mocks.deleteTotpSecret).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'totp', id: 'missing', action: 'delete', key: 'totp:missing' }))
    await flush()
    expect(dataOf(mocks.deleteTotpSecret)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'totp', id: 'missing-up', key: 'totp:missing-up' }))
    await flush()
    expect(mocks.updateTotpSecret).not.toHaveBeenCalled()
  })
})

describe('agent sync', () => {
  const agentRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'a1',
    title: 'Agent',
    isPinned: false,
    workspaceId: 'ws1',
    isPublic: false,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('creates agent sessions with optional public sharing', async () => {
    await startSync()
    mocks.createAgentSession.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setAgentSessionPublic.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('agent', {
      ...agentRow({ shareChanged: true, isPublic: true }),
      pendingAction: 'create',
      pendingBaseUpdatedAt: 'base',
    })
    queue(entry({ kind: 'agent', id: 'a1' }))
    await flush()
    expect(dataOf(mocks.createAgentSession)).toEqual({
      id: 'a1',
      title: 'Agent',
      workspaceId: 'ws1',
    })
    expect(dataOf(mocks.setAgentSessionPublic)).toEqual({
      id: 'a1',
      isPublic: true,
      expectedUpdatedAt: 'v1',
    })

    mocks.state.pending = []
    mocks.createAgentSession.mockClear()
    mocks.setAgentSessionPublic.mockClear()
    seedLocal('agent', {
      ...agentRow({ id: 'a2', isPublic: false }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'agent', id: 'a2', key: 'agent:a2' }))
    await flush()
    expect(mocks.setAgentSessionPublic).not.toHaveBeenCalled()
  })

  it('short-circuits agent creation conflicts', async () => {
    await startSync()
    mocks.createAgentSession.mockResolvedValue({ conflict: 'stale' })
    seedLocal('agent', { ...agentRow({ isPublic: true }), pendingAction: 'create' })
    queue(entry({ kind: 'agent', id: 'a1' }))
    await flush()
    expect(mocks.setAgentSessionPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.createAgentSession.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setAgentSessionPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('agent', {
      ...agentRow({ id: 'a2', isPublic: true }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'agent', id: 'a2', key: 'agent:a2' }))
    await flush()
    expect(mocks.setAgentSessionPublic).toHaveBeenCalled()
  })

  it('updates agent sessions and chains sharing', async () => {
    await startSync()
    mocks.updateAgentSession.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setAgentSessionPublic.mockResolvedValue({ updatedAt: 'v2' })
    seedLocal('agent', { ...agentRow(), pendingAction: 'update' })
    queue(entry({ kind: 'agent', id: 'a1' }))
    await flush()
    expect(dataOf(mocks.updateAgentSession)).toEqual({
      id: 'a1',
      expectedUpdatedAt: null,
      title: 'Agent',
      isPinned: false,
    })

    mocks.updateAgentSession.mockClear()
    mocks.state.pending = []
    seedLocal('agent', {
      ...agentRow({ id: 'a2' }),
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'agent', id: 'a2', key: 'agent:a2' }))
    await flush()
    expect(dataOf(mocks.updateAgentSession)).toEqual({
      id: 'a2',
      expectedUpdatedAt: null,
      title: 'Agent',
    })

    mocks.updateAgentSession.mockClear()
    mocks.state.pending = []
    seedLocal('agent', {
      ...agentRow({ id: 'a3', isPinned: true }),
      pendingAction: 'update',
      pendingPatch: { isPinned: true },
    })
    queue(entry({ kind: 'agent', id: 'a3', key: 'agent:a3' }))
    await flush()
    expect(dataOf(mocks.updateAgentSession)).toEqual({
      id: 'a3',
      expectedUpdatedAt: null,
      isPinned: true,
    })

    mocks.updateAgentSession.mockClear()
    mocks.setAgentSessionPublic.mockClear()
    mocks.state.pending = []
    seedLocal('agent', {
      ...agentRow({ id: 'a4' }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true },
    })
    queue(entry({ kind: 'agent', id: 'a4', key: 'agent:a4' }))
    await flush()
    expect(mocks.updateAgentSession).not.toHaveBeenCalled()
    expect(dataOf(mocks.setAgentSessionPublic)).toMatchObject({
      id: 'a4',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.updateAgentSession.mockClear()
    mocks.setAgentSessionPublic.mockClear()
    mocks.state.pending = []
    seedLocal('agent', {
      ...agentRow({ id: 'a5', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { title: true, isPublic: true },
    })
    queue(entry({ kind: 'agent', id: 'a5', key: 'agent:a5' }))
    await flush()
    expect(dataOf(mocks.setAgentSessionPublic)).toMatchObject({
      id: 'a5',
      expectedUpdatedAt: 'v1',
    })
  })

  it('short-circuits agent updates when update or public conflicts', async () => {
    await startSync()
    mocks.updateAgentSession.mockResolvedValue({ conflict: 'stale' })
    seedLocal('agent', {
      ...agentRow({ shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'agent', id: 'a1' }))
    await flush()
    expect(mocks.setAgentSessionPublic).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.updateAgentSession.mockResolvedValue({ updatedAt: 'v1' })
    mocks.setAgentSessionPublic.mockResolvedValue({ conflict: 'trashed' })
    seedLocal('agent', {
      ...agentRow({ id: 'a2', shareChanged: true }),
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'agent', id: 'a2', key: 'agent:a2' }))
    await flush()
    expect(mocks.setAgentSessionPublic).toHaveBeenCalled()
  })

  it('deletes agent sessions and skips unsynced creates or missing rows', async () => {
    await startSync()
    seedLocal('agent', { ...agentRow(), pendingBaseUpdatedAt: 'base' })
    queue(entry({ kind: 'agent', id: 'a1', action: 'delete' }))
    await flush()
    expect(dataOf(mocks.deleteAgentSession)).toEqual({ id: 'a1', expectedUpdatedAt: 'base' })

    mocks.deleteAgentSession.mockClear()
    mocks.state.pending = []
    seedLocal('agent', { ...agentRow({ id: 'a2' }), pendingAction: 'create' })
    mocks.getLocalRow.mockResolvedValueOnce(agentRow({ id: 'a2' }))
    queue(entry({ kind: 'agent', id: 'a2', action: 'delete', key: 'agent:a2' }))
    await flush()
    expect(mocks.deleteAgentSession).not.toHaveBeenCalled()

    mocks.state.pending = []
    queue(entry({ kind: 'agent', id: 'missing', action: 'delete', key: 'agent:missing' }))
    await flush()
    expect(dataOf(mocks.deleteAgentSession)).toEqual({ id: 'missing', expectedUpdatedAt: null })

    mocks.state.pending = []
    queue(entry({ kind: 'agent', id: 'missing-up', key: 'agent:missing-up' }))
    await flush()
    expect(mocks.updateAgentSession).not.toHaveBeenCalled()
  })
})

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

describe('agent extras flush', () => {
  it('syncs pending messages and checkpoints, skipping failures', async () => {
    await startSync()
    const listener = collectEvents(SYNC_EVENTS)
    try {
      mocks.listPendingAgentMessages.mockResolvedValue([
        { id: 'm1', sessionId: 's1', content: 'hello' },
        { id: 'm2', sessionId: 's2', content: 'fail' },
      ])
      mocks.runAgentTurn
        .mockResolvedValueOnce({ ok: true })
        .mockRejectedValueOnce(new Error('turn failed'))
      mocks.listPendingAgentCheckpoints.mockResolvedValue([
        { id: 'c1', sessionId: 's1', summary: 'sum', next: 'next', kind: 'note' },
        { id: 'c2', sessionId: 's2', summary: 's', next: 'n', kind: 'note' },
      ])
      mocks.addAgentCheckpoint
        .mockResolvedValueOnce({ ok: true })
        .mockRejectedValueOnce(new Error('checkpoint failed'))
      await flush()
    } finally {
      listener.stop()
    }
    expect(mocks.runAgentTurn).toHaveBeenNthCalledWith(1, {
      data: { sessionId: 's1', content: 'hello' },
    })
    expect(mocks.runAgentTurn).toHaveBeenNthCalledWith(2, {
      data: { sessionId: 's2', content: 'fail' },
    })
    expect(mocks.deleteLocalAgentMessage).toHaveBeenCalledTimes(1)
    expect(mocks.deleteLocalAgentMessage).toHaveBeenCalledWith('m1')
    expect(mocks.addAgentCheckpoint).toHaveBeenNthCalledWith(1, {
      data: { id: 's1', summary: 'sum', next: 'next', kind: 'note' },
    })
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledTimes(1)
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledWith('c1')
    expect(listener.events).toEqual([
      { type: 'kylrix-local-synced', detail: { kind: 'agent', id: 's1' } },
      { type: 'kylrix-local-synced', detail: { kind: 'agent', id: 's1' } },
    ])
  })

  it('stops message and checkpoint loops when going offline or disabled', async () => {
    await startSync()
    mocks.listPendingAgentMessages.mockResolvedValue([
      { id: 'm1', sessionId: 's1', content: 'one' },
      { id: 'm2', sessionId: 's1', content: 'two' },
    ])
    mocks.runAgentTurn.mockImplementationOnce(async () => {
      mocks.state.online = false
      return {}
    })
    mocks.listPendingAgentCheckpoints.mockResolvedValue([
      { id: 'c1', sessionId: 's1', summary: 's', next: 'n', kind: 'note' },
    ])
    await flush()
    expect(mocks.runAgentTurn).toHaveBeenCalledTimes(1)
    expect(mocks.deleteLocalAgentMessage).toHaveBeenCalledWith('m1')
    expect(mocks.addAgentCheckpoint).not.toHaveBeenCalled()

    mocks.state.online = true
    mocks.state.pending = []
    mocks.listPendingAgentMessages.mockResolvedValue([
      { id: 'm3', sessionId: 's2', content: 'one' },
      { id: 'm4', sessionId: 's2', content: 'two' },
    ])
    mocks.runAgentTurn.mockImplementationOnce(async () => {
      mod.setSyncEnabled(false)
      return {}
    })
    mocks.listPendingAgentCheckpoints.mockResolvedValue([
      { id: 'c2', sessionId: 's2', summary: 's', next: 'n', kind: 'note' },
      { id: 'c3', sessionId: 's2', summary: 's', next: 'n', kind: 'note' },
    ])
    mocks.addAgentCheckpoint.mockImplementationOnce(async () => {
      mocks.state.online = false
      return {}
    })
    await flush()
    expect(mocks.runAgentTurn).toHaveBeenCalledTimes(2)
    expect(mocks.addAgentCheckpoint).not.toHaveBeenCalled()
  })

  it('stops checkpoint loops and ignores list failures', async () => {
    await startSync()
    mocks.listPendingAgentMessages.mockRejectedValue(new Error('list messages failed'))
    mocks.listPendingAgentCheckpoints.mockRejectedValue(new Error('list checkpoints failed'))
    await flush()
    expect(mocks.runAgentTurn).not.toHaveBeenCalled()
    expect(mocks.addAgentCheckpoint).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.listPendingAgentMessages.mockResolvedValue([])
    mocks.listPendingAgentCheckpoints.mockResolvedValue([
      { id: 'c1', sessionId: 's1', summary: 's', next: 'n', kind: 'note' },
      { id: 'c2', sessionId: 's1', summary: 's', next: 'n', kind: 'note' },
    ])
    mocks.addAgentCheckpoint.mockImplementationOnce(async () => {
      mod.setSyncEnabled(false)
      return {}
    })
    await flush()
    expect(mocks.addAgentCheckpoint).toHaveBeenCalledTimes(1)
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledTimes(1)
    expect(mocks.deleteLocalAgentCheckpoint).toHaveBeenCalledWith('c1')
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

function deferredEvent<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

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

describe('payload branch coverage', () => {
  const baseEvent = (overrides: Record<string, unknown> = {}) => ({
    id: 'e1',
    title: 'Event',
    description: 'Desc',
    startTime: '2026-02-01T10:00:00Z',
    endTime: '2026-02-01T11:00:00Z',
    location: undefined,
    meetingUrl: undefined,
    isAllDay: false,
    isPublic: false,
    reminderEnabled: true,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseForm = (overrides: Record<string, unknown> = {}) => ({
    id: 'f1',
    title: 'Form',
    description: 'Desc',
    fields: ['Name'],
    detailFields: undefined,
    isPublished: false,
    isClosed: false,
    workspaceId: 'ws1',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseFlow = (overrides: Record<string, unknown> = {}) => ({
    id: 'fl1',
    name: 'Flow',
    description: 'Desc',
    kind: 'manual',
    workspaceId: undefined,
    detailSteps: undefined,
    detailTriggers: undefined,
    isPublic: false,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseVault = (overrides: Record<string, unknown> = {}) => ({
    id: 'v1',
    name: 'Secret',
    type: undefined,
    itemType: undefined,
    pendingType: undefined,
    fields: { password: 'pw' },
    metadata: undefined,
    pendingMetadata: undefined,
    dek: undefined,
    isPublic: false,
    isGuest: undefined,
    isShared: undefined,
    workspaceId: undefined,
    pendingKind: undefined,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  const baseTotp = (overrides: Record<string, unknown> = {}) => ({
    id: 't1',
    encryptedSecret: 'enc',
    metadata: undefined,
    pendingMetadata: undefined,
    issuer: 'Issuer',
    accountName: 'Account',
    account: 'account',
    pendingAccount: undefined,
    url: 'otpauth://totp',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    dek: 'dek',
    isPublic: false,
    isGuest: undefined,
    isShared: undefined,
    workspaceId: undefined,
    pendingKind: undefined,
    shareChanged: undefined,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  })

  it('covers goal create and update default branches', async () => {
    await startSync()
    mocks.createGoal.mockResolvedValueOnce({})
    seedLocal('goal', {
      id: 'g1',
      title: 'Title',
      description: 'Description',
      status: 'todo',
      priority: 'medium',
      dueDate: '',
      tags: [],
      isPublic: false,
      reminderEnabled: true,
      updatedAt: 'u1',
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.setGoalPublic).not.toHaveBeenCalled()
    expect(mocks.setGoalReminderEnabled).not.toHaveBeenCalled()
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: 'u1' })],
    )

    mocks.createGoal.mockResolvedValueOnce({})
    mocks.setGoalPublic.mockResolvedValueOnce({})
    mocks.setGoalReminderEnabled.mockResolvedValueOnce({})
    seedLocal('goal', {
      id: 'g2',
      title: 'Title',
      description: 'Description',
      status: 'todo',
      priority: 'medium',
      dueDate: '',
      tags: [],
      isPublic: false,
      reminderEnabled: true,
      shareChanged: true,
      reminderChanged: true,
      updatedAt: 'u2',
      pendingAction: 'create',
    })
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(dataOf(mocks.setGoalPublic, 0)).toEqual({
      id: 'g2',
      isPublic: false,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setGoalReminderEnabled, 0)).toEqual({
      id: 'g2',
      enabled: true,
      expectedUpdatedAt: null,
    })

    mocks.updateGoal.mockResolvedValueOnce({ updatedAt: 'v1' })
    seedLocal('goal', {
      ...row({ id: 'g3' }),
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'goal', id: 'g3', key: 'goal:g3' }))
    await flush()
    expect(dataOf(mocks.updateGoal, 0)).toEqual({
      id: 'g3',
      expectedUpdatedAt: null,
      title: 'Title',
    })

    mocks.setGoalPublic.mockResolvedValueOnce({})
    seedLocal('goal', {
      ...row({ id: 'g4' }),
      pendingAction: 'update',
      pendingPatch: { isPublic: true },
    })
    queue(entry({ kind: 'goal', id: 'g4', key: 'goal:g4' }))
    await flush()
    expect(dataOf(mocks.setGoalPublic, 1)).toEqual({
      id: 'g4',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    seedLocal('goal', {
      ...row({ id: 'g5' }),
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'goal', id: 'g5', key: 'goal:g5' }))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)
  })

  it('covers idea partial patches without tags and non-object server responses', async () => {
    await startSync()
    mocks.updateIdea.mockResolvedValueOnce(null)
    seedLocal('idea', {
      id: 'i1',
      title: 'Idea',
      content: 'Content',
      tags: ['one'],
      isPinned: false,
      isPublic: false,
      updatedAt: 'u1',
      pendingAction: 'update',
      pendingPatch: { title: true },
    })
    queue(entry({ kind: 'idea', id: 'i1' }))
    await flush()
    expect(dataOf(mocks.updateIdea)).toEqual({
      id: 'i1',
      expectedUpdatedAt: null,
      title: 'Idea',
    })
  })

  it('covers event create and update default branches', async () => {
    await startSync()
    mocks.createEvent.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({ id: 'e1' }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e1' }))
    await flush()
    expect(mocks.setEventPublic).not.toHaveBeenCalled()
    expect(mocks.setEventReminderEnabled).not.toHaveBeenCalled()

    mocks.createEvent.mockResolvedValueOnce({})
    mocks.setEventPublic.mockResolvedValueOnce({})
    mocks.setEventReminderEnabled.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({
        id: 'e2',
        isPublic: true,
        reminderEnabled: false,
        shareChanged: true,
        reminderChanged: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'event', id: 'e2', key: 'event:e2' }))
    await flush()
    expect(dataOf(mocks.setEventPublic, 0)).toEqual({
      id: 'e2',
      isPublic: true,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setEventReminderEnabled, 0)).toEqual({
      id: 'e2',
      enabled: false,
      expectedUpdatedAt: null,
    })

    mocks.updateEvent.mockResolvedValueOnce({ updatedAt: 'v1' })
    seedLocal('event', {
      ...baseEvent({
        id: 'e3',
        title: 'Event',
        location: 'Room',
        meetingUrl: 'https://meet',
      }),
      pendingAction: 'update',
      pendingPatch: { startTime: true },
    })
    queue(entry({ kind: 'event', id: 'e3', key: 'event:e3' }))
    await flush()
    expect(dataOf(mocks.updateEvent, 0)).toEqual({
      id: 'e3',
      expectedUpdatedAt: null,
      startTime: '2026-02-01T10:00:00Z',
    })

    mocks.updateEvent.mockResolvedValueOnce({ updatedAt: 'v1' })
    mocks.setEventPublic.mockResolvedValueOnce({ updatedAt: 'v2' })
    mocks.setEventReminderEnabled.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({ id: 'e4' }),
      pendingAction: 'update',
      pendingPatch: { title: true, isPublic: true, reminderEnabled: true },
    })
    queue(entry({ kind: 'event', id: 'e4', key: 'event:e4' }))
    await flush()
    expect(dataOf(mocks.updateEvent, 1)).toMatchObject({
      id: 'e4',
      expectedUpdatedAt: null,
      title: 'Event',
    })
    expect(dataOf(mocks.setEventPublic, 1)).toEqual({
      id: 'e4',
      isPublic: false,
      expectedUpdatedAt: 'v1',
    })
    expect(dataOf(mocks.setEventReminderEnabled, 1)).toEqual({
      id: 'e4',
      enabled: true,
      expectedUpdatedAt: 'v2',
    })

    seedLocal('event', {
      ...baseEvent({ id: 'e5' }),
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'event', id: 'e5', key: 'event:e5' }))
    await flush()
    expect(mocks.updateEvent).toHaveBeenCalledTimes(2)

    mocks.setEventReminderEnabled.mockResolvedValueOnce({})
    seedLocal('event', {
      ...baseEvent({ id: 'e6', reminderEnabled: true }),
      pendingAction: 'update',
      pendingPatch: { reminderEnabled: true },
    })
    queue(entry({ kind: 'event', id: 'e6', key: 'event:e6' }))
    await flush()
    expect(dataOf(mocks.setEventReminderEnabled, 2)).toEqual({
      id: 'e6',
      enabled: true,
      expectedUpdatedAt: null,
    })
  })

  it('covers form create and update null base chains', async () => {
    await startSync()
    mocks.createForm.mockResolvedValueOnce({})
    mocks.updateForm.mockResolvedValueOnce({})
    mocks.setFormPublished.mockResolvedValueOnce({})
    mocks.setFormClosed.mockResolvedValueOnce({})
    seedLocal('form', {
      ...baseForm({
        id: 'f1',
        detailFields: [
          { id: 'd1', label: 'Detail', type: 'text', required: false, options: [] },
        ],
        isPublished: true,
        isClosed: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'form', id: 'f1' }))
    await flush()
    expect(dataOf(mocks.updateForm, 0)).toMatchObject({ expectedUpdatedAt: null })
    expect(dataOf(mocks.setFormPublished, 0)).toEqual({
      id: 'f1',
      published: true,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setFormClosed, 0)).toEqual({
      id: 'f1',
      closed: true,
      expectedUpdatedAt: null,
    })

    mocks.setFormPublished.mockResolvedValueOnce({})
    mocks.setFormClosed.mockResolvedValueOnce({})
    seedLocal('form', {
      ...baseForm({ id: 'f2' }),
      pendingAction: 'update',
      pendingPatch: { isPublished: true },
    })
    queue(entry({ kind: 'form', id: 'f2', key: 'form:f2' }))
    await flush()
    expect(dataOf(mocks.setFormPublished, 1)).toEqual({
      id: 'f2',
      published: false,
      expectedUpdatedAt: null,
    })
    expect(dataOf(mocks.setFormClosed, 1)).toEqual({
      id: 'f2',
      closed: false,
      expectedUpdatedAt: null,
    })
  })

  it('covers flow create and update default branches', async () => {
    await startSync()
    mocks.createFlow.mockResolvedValueOnce({})
    seedLocal('flow', { ...baseFlow({ id: 'fl1' }), pendingAction: 'create' })
    queue(entry({ kind: 'flow', id: 'fl1' }))
    await flush()
    expect(dataOf(mocks.createFlow, 0)).toMatchObject({ workspaceId: null })
    expect(mocks.updateFlow).not.toHaveBeenCalled()
    expect(mocks.setFlowPublic).not.toHaveBeenCalled()

    mocks.createFlow.mockResolvedValueOnce({})
    mocks.updateFlow.mockResolvedValueOnce({})
    mocks.setFlowPublic.mockResolvedValueOnce({})
    seedLocal('flow', {
      ...baseFlow({
        id: 'fl2',
        detailSteps: [{ title: 'Step' }],
        shareChanged: true,
        isPublic: true,
      }),
      pendingAction: 'create',
    })
    queue(entry({ kind: 'flow', id: 'fl2', key: 'flow:fl2' }))
    await flush()
    expect(dataOf(mocks.updateFlow, 0)).toMatchObject({ expectedUpdatedAt: null })
    expect(dataOf(mocks.setFlowPublic, 0)).toEqual({
      id: 'fl2',
      isPublic: true,
      expectedUpdatedAt: null,
    })

    seedLocal('flow', {
      ...baseFlow({ id: 'fl3' }),
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'flow', id: 'fl3', key: 'flow:fl3' }))
    await flush()
    expect(mocks.updateFlow).toHaveBeenCalledTimes(1)
    expect(mocks.setFlowPublic).toHaveBeenCalledTimes(1)
  })

  it('covers vault metadata and update branch defaults', async () => {
    await startSync()
    mocks.createVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({
        id: 'v1',
        metadata: JSON.stringify({ type: '' }),
      }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'vault', id: 'v1' }))
    await flush()
    expect(dataOf(mocks.createVaultSecret, 0)).toMatchObject({ type: 'login' })
    expect(
      JSON.parse((dataOf(mocks.createVaultSecret, 0) as Record<string, unknown>).metadata as string),
    ).toMatchObject({ itemType: 'login' })

    mocks.createVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({
        id: 'v2',
        metadata: JSON.stringify({ type: 'card' }),
      }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'vault', id: 'v2', key: 'vault:v2' }))
    await flush()
    expect(dataOf(mocks.createVaultSecret, 1)).toMatchObject({ type: 'login' })
    expect(
      JSON.parse((dataOf(mocks.createVaultSecret, 1) as Record<string, unknown>).metadata as string),
    ).toMatchObject({ itemType: 'card' })

    mocks.createVaultSecret.mockResolvedValueOnce({})
    mocks.setVaultSecretPublic.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({
        id: 'v3',
        metadata: '{}',
        shareChanged: true,
      }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'vault', id: 'v3', key: 'vault:v3' }))
    await flush()
    expect(
      JSON.parse((dataOf(mocks.createVaultSecret, 2) as Record<string, unknown>).metadata as string),
    ).toMatchObject({ itemType: 'login' })
    expect(dataOf(mocks.setVaultSecretPublic, 0)).toEqual({
      id: 'v3',
      isPublic: false,
      expectedUpdatedAt: null,
    })

    mocks.updateVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({ id: 'v4', metadata: '{}' }),
      pendingKind: 'update',
      pendingPatch: { type: true },
    })
    queue(entry({ kind: 'vault', id: 'v4', key: 'vault:v4' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret, 0)).toMatchObject({
      id: 'v4',
      type: 'login',
      expectedUpdatedAt: null,
    })

    mocks.updateVaultSecret.mockResolvedValueOnce({})
    seedLocal('vault', {
      ...baseVault({ id: 'v5', metadata: '{}' }),
      pendingKind: 'update',
      pendingPatch: { workspaceId: true },
    })
    queue(entry({ kind: 'vault', id: 'v5', key: 'vault:v5' }))
    await flush()
    expect(dataOf(mocks.updateVaultSecret, 1)).toMatchObject({
      id: 'v5',
      workspaceId: null,
    })

    seedLocal('vault', {
      ...baseVault({ id: 'v6' }),
      pendingKind: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'vault', id: 'v6', key: 'vault:v6' }))
    await flush()
    expect(mocks.updateVaultSecret).toHaveBeenCalledTimes(2)
  })

  it('covers authenticator and agent default branch chains', async () => {
    await startSync()
    mocks.createTotpSecret.mockResolvedValueOnce({})
    mocks.setTotpSecretPublic.mockResolvedValueOnce({})
    seedLocal('totp', {
      ...baseTotp({ id: 't1', isPublic: true, shareChanged: true }),
      pendingKind: 'create',
    })
    queue(entry({ kind: 'totp', id: 't1' }))
    await flush()
    expect(dataOf(mocks.setTotpSecretPublic, 0)).toEqual({
      id: 't1',
      isPublic: true,
      expectedUpdatedAt: null,
    })

    mocks.updateTotpSecret.mockResolvedValueOnce({})
    seedLocal('totp', {
      ...baseTotp({ id: 't2' }),
      pendingKind: 'update',
      pendingPatch: { workspaceId: true },
    })
    queue(entry({ kind: 'totp', id: 't2', key: 'totp:t2' }))
    await flush()
    expect(dataOf(mocks.updateTotpSecret, 0)).toMatchObject({
      id: 't2',
      workspaceId: null,
      expectedUpdatedAt: null,
    })

    seedLocal('totp', {
      ...baseTotp({ id: 't3' }),
      pendingKind: 'update',
      pendingPatch: { unrelated: true },
    })
    queue(entry({ kind: 'totp', id: 't3', key: 'totp:t3' }))
    await flush()
    expect(mocks.updateTotpSecret).toHaveBeenCalledTimes(1)

    mocks.createAgentSession.mockResolvedValueOnce({})
    mocks.setAgentSessionPublic.mockResolvedValueOnce({})
    seedLocal('agent', {
      id: 'a1',
      title: 'Agent',
      isPinned: false,
      workspaceId: 'ws1',
      isPublic: true,
      shareChanged: true,
      pendingAction: 'create',
      updatedAt: 'u1',
    })
    queue(entry({ kind: 'agent', id: 'a1' }))
    await flush()
    expect(dataOf(mocks.setAgentSessionPublic, 0)).toEqual({
      id: 'a1',
      isPublic: true,
      expectedUpdatedAt: null,
    })

    mocks.createAgentSession.mockResolvedValueOnce({})
    seedLocal('agent', {
      id: 'a2',
      title: 'Agent',
      isPinned: false,
      workspaceId: 'ws1',
      isPublic: false,
      pendingAction: 'create',
      updatedAt: 'u2',
    })
    queue(entry({ kind: 'agent', id: 'a2', key: 'agent:a2' }))
    await flush()
    expect(mocks.createAgentSession).toHaveBeenCalledTimes(2)

    seedLocal('agent', {
      id: 'a3',
      title: 'Agent',
      isPinned: false,
      workspaceId: 'ws1',
      isPublic: false,
      pendingAction: 'update',
      pendingPatch: { unrelated: true },
      updatedAt: 'u3',
    })
    queue(entry({ kind: 'agent', id: 'a3', key: 'agent:a3' }))
    await flush()
    expect(mocks.updateAgentSession).not.toHaveBeenCalled()
  })

  it('covers vault and authenticator move payload fallbacks', async () => {
    await startSync()
    seedLocal('vault', {
      id: 'mv1',
      name: 'Vault',
      type: undefined,
      itemType: undefined,
      pendingType: undefined,
      fields: { password: 'pw' },
      metadata: '{}',
      pendingMoveTarget: 'ws-target',
      pendingMoveSource: undefined,
    })
    seedLocal('totp', {
      id: 'mt1',
      pendingAccount: '   ',
      issuer: '',
      accountName: undefined,
      account: 'Fallback Account',
      encryptedSecret: 'enc',
      metadata: '{}',
    })
    seedLocal('totp', {
      id: 'mt2',
      pendingAccount: undefined,
      issuer: undefined,
      accountName: undefined,
      account: undefined,
      encryptedSecret: 'enc',
      metadata: '{}',
    })
    queue(
      entry({ kind: 'vault', id: 'mv1', action: 'move', key: 'move:vault:mv1' }),
      entry({ kind: 'totp', id: 'mt1', action: 'move', key: 'move:totp:mt1' }),
      entry({ kind: 'totp', id: 'mt2', action: 'move', key: 'move:totp:mt2' }),
    )
    await flush()
    const vaultData = dataOf(mocks.moveObjectToWorkspace, 0) as Record<string, unknown>
    expect(vaultData.vault).toMatchObject({ type: 'login' })
    const totpData = dataOf(mocks.moveObjectToWorkspace, 1) as Record<string, unknown>
    expect(totpData.totp).toEqual({
      account: 'Fallback Account',
      encryptedSecret: 'enc',
      metadata: expect.any(String),
    })
    const totpFallback = dataOf(mocks.moveObjectToWorkspace, 2) as Record<string, unknown>
    expect(totpFallback.totp).toMatchObject({ account: 'Authenticator' })
  })
})

describe('finalization error and branch coverage', () => {
  it('tolerates storage failures during delete conflict finalization', async () => {
    await startSync()
    mocks.deleteGoal.mockResolvedValue({ conflict: 'trashed' })
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove local'))
    mocks.writeCache.mockRejectedValueOnce(new Error('write cache'))
    mocks.state.caches.set('goals', [{ id: 'g1' }])
    seedLocal('goal', { ...row({ id: 'g1', updatedAt: 'same' }) })
    queue(entry({ kind: 'goal', id: 'g1', action: 'delete' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])
    expect(mocks.updatePending).not.toHaveBeenCalled()
  })

  it('covers restore conflict cleanup and changed local rows', async () => {
    await startSync()
    mocks.restoreTrashItem.mockResolvedValue({ conflict: 'trashed' })
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove local'))
    mocks.removeTrashCacheItem.mockRejectedValueOnce(new Error('remove trash'))
    seedLocal('goal', {
      ...row({ id: 'g1', updatedAt: 'same' }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.updatePending).not.toHaveBeenCalled()

    mocks.removeLocalRow.mockClear()
    mocks.removeTrashCacheItem.mockClear()
    const snapshot = { ...row({ id: 'g2', updatedAt: 'old' }), pendingAction: 'update' }
    const current = row({ id: 'g2', updatedAt: 'new' })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(current)
    queue(entry({ kind: 'goal', id: 'g2', action: 'restore', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g2')
  })

  it('covers upsert conflict changed rows and read failures', async () => {
    await startSync()
    mocks.updateGoal.mockResolvedValue({ conflict: 'trashed' })
    mocks.state.caches.set('goals', [{ id: 'g1' }])
    const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }), pendingAction: 'update' }
    const current = row({ id: 'g1', updatedAt: 'new' })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(current)
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalled()
    expect(mocks.writeCache).toHaveBeenCalledWith('goals', [])

    mocks.state.pending = []
    mocks.removeLocalRow.mockClear()
    const snapshot2 = { ...row({ id: 'g2', updatedAt: 'same' }), pendingAction: 'update' }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot2)
      .mockResolvedValueOnce(snapshot2)
      .mockRejectedValueOnce(new Error('read current failed'))
    queue(entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g2')
  })

  it('tolerates delete and restore finalization errors', async () => {
    await startSync()
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove missing'))
    queue(entry({ kind: 'goal', id: 'missing', action: 'delete' }))
    await flush()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'missing')
    expect(mocks.updatePending).not.toHaveBeenCalled()

    mocks.state.pending = []
    mocks.removeTrashCacheItem.mockRejectedValueOnce(new Error('remove trash'))
    const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }) }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockRejectedValueOnce(new Error('read current'))
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore', key: 'goal:g1' }))
    await flush()
    expect(mocks.removeTrashCacheItem).toHaveBeenCalledWith('goal', 'g1')
    expect(mocks.writeCache).toHaveBeenCalledWith(
      'goals',
      [expect.objectContaining({ id: 'g1', updatedAt: SERVER_UPDATED_AT })],
    )
  })

  it('handles restore base fallbacks, missing timestamps, and cache errors', async () => {
    await startSync()
    mocks.restoreTrashItem.mockResolvedValueOnce({})
    seedLocal('goal', {
      ...row({ id: 'g1', updatedAt: 'old' }),
      pendingAction: 'update',
    })
    queue(entry({ kind: 'goal', id: 'g1', action: 'restore' }))
    await flush()
    expect(mocks.saveLocalRow).toHaveBeenCalledWith(
      'goal',
      expect.objectContaining({ id: 'g1', pendingBaseUpdatedAt: null }),
    )

    mocks.state.pending = []
    mocks.restoreTrashItem.mockResolvedValueOnce({})
    seedLocal('goal', {
      ...row({ id: 'g2', updatedAt: 'old' }),
      deletedAt: 'trash',
      isTrashed: true,
    })
    queue(entry({ kind: 'goal', id: 'g2', action: 'restore', key: 'goal:g2' }))
    await flush()
    const cached = mocks.state.caches.get('goals')?.find((item) => item.id === 'g2')
    expect(cached).toMatchObject({ id: 'g2', updatedAt: 'old' })
    expect(cached).not.toHaveProperty('deletedAt')

    mocks.state.pending = []
    mocks.restoreTrashItem.mockResolvedValue({ updatedAt: SERVER_UPDATED_AT })
    mocks.writeCache.mockRejectedValueOnce(new Error('write failed'))
    mocks.removeLocalRow.mockRejectedValueOnce(new Error('remove failed'))
    seedLocal('goal', {
      ...row({ id: 'g3', updatedAt: 'old' }),
      deletedAt: 'trash',
    })
    queue(entry({ kind: 'goal', id: 'g3', action: 'restore', key: 'goal:g3' }))
    await flush()
    expect(mocks.writeCache).toHaveBeenCalled()
    expect(mocks.removeLocalRow).toHaveBeenCalledWith('goal', 'g3')

    mocks.state.pending = []
    mocks.writeCache.mockRejectedValueOnce(new Error('snapshot write failed'))
    const snapshot = { ...row({ id: 'g4', updatedAt: 'old' }), deletedAt: 'trash' }
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(null)
    queue(entry({ kind: 'goal', id: 'g4', action: 'restore', key: 'goal:g4' }))
    await flush()
    expect(mocks.removeLocalRow).not.toHaveBeenCalledWith('goal', 'g4')

    mocks.state.pending = []
    mocks.invalidateCacheFreshness.mockRejectedValueOnce(new Error('invalidate failed'))
    queue(entry({ kind: 'goal', id: 'missing', action: 'restore', key: 'goal:missing' }))
    await flush()
    expect(mocks.invalidateCacheFreshness).toHaveBeenCalledWith('goals')
    expect(mocks.updatePending).not.toHaveBeenCalled()
  })

  it('handles stale rebase local read failures', async () => {
    await startSync()
    const snapshot = { ...row({ id: 'g1', updatedAt: 'old' }), pendingAction: 'update' }
    mocks.updateGoal.mockResolvedValue({
      conflict: 'stale',
      currentUpdatedAt: 'server-version',
    })
    mocks.getLocalRow
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce(snapshot)
      .mockRejectedValueOnce(new Error('latest read failed'))
    queue(entry({ kind: 'goal', id: 'g1' }))
    await flush()
    expect(mocks.updatePending).toHaveBeenCalled()
    expect(mocks.saveLocalRow).not.toHaveBeenCalled()
  })

  it('recovers move targets with null workspace ids', async () => {
    await startSync({ drain: false })
    seedLocal('goal', {
      id: 'gmove-null',
      pendingMove: true,
      pendingMoveSource: undefined,
      pendingMoveTarget: undefined,
    })
    await flush()
    expect(mocks.enqueuePendingMove).toHaveBeenCalledWith('goal', 'gmove-null', {
      sourceWorkspaceId: null,
      targetWorkspaceId: null,
    })
  })
})

describe('remaining sync engine coverage', () => {
  it('tracks the earliest retry when multiple entries fail in one pass', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    mocks.updateGoal
      .mockRejectedValueOnce(new Error('first failure'))
      .mockRejectedValueOnce(new Error('second failure'))
    queue(
      entry({ kind: 'goal', id: 'g1' }),
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
    )
    await flush()
    expect(mocks.updatePending).toHaveBeenCalledTimes(2)
  })

  it('breaks the flush loop when the connection drops mid-pass', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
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
    mocks.state.online = true
  })

  it('guards a scheduled flush that fires while offline', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mod.nudgeSync()
    mocks.state.online = false
    await vi.advanceTimersByTimeAsync(250)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
    mocks.state.online = true
  })

  it('handles non-forced flushes triggered while a flush is in flight', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.updateGoal.mockRejectedValueOnce(new Error('temporary failure'))
    await flush()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(1)

    const gate = deferredEvent<unknown>()
    mocks.updateGoal.mockImplementationOnce(async () => {
      await gate.promise
      return { updatedAt: SERVER_UPDATED_AT }
    })
    const active = mod.flushPendingNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(1000)
    gate.resolve({})
    await active
    await Promise.resolve()
    expect(mocks.updateGoal).toHaveBeenCalledTimes(2)
  })

  it('ignores enabling and flushing immediately without timers', async () => {
    const fresh = await import('./sync')
    fresh.setSyncEnabled(true)
    fresh.setSyncEnabled(false)
    mod = fresh
    const cleanup = mod.initSyncEngine()
    cleanups.push(cleanup)
    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
    mod.flushImmediately()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.updateGoal).not.toHaveBeenCalled()
  })

  it('suppresses error, conflict, and restore dispatch events without a window', async () => {
    await startSync()
    seedLocal('goal', { ...row({ id: 'g1' }), pendingAction: 'update' })
    queue(entry({ kind: 'goal', id: 'g1' }))
    mocks.updateGoal.mockImplementationOnce(async () => {
      mod.setSyncEnabled(false)
      throw new Error('failure')
    })
    try {
      vi.stubGlobal('window', undefined)
      await mod.flushPendingNow()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.updatePending).toHaveBeenCalled()

    mod.setSyncEnabled(true)
    await mod.flushPendingNow()
    vi.clearAllMocks()
    mocks.updateGoal.mockResolvedValueOnce({ conflict: 'trashed' })
    mocks.restoreTrashItem.mockResolvedValueOnce({ updatedAt: SERVER_UPDATED_AT })
    seedLocal('goal', { ...row({ id: 'g2' }), pendingAction: 'update' })
    seedLocal('goal', { ...row({ id: 'g3', updatedAt: 'old' }), deletedAt: 'trash' })
    queue(
      entry({ kind: 'goal', id: 'g2', key: 'goal:g2' }),
      entry({ kind: 'goal', id: 'g3', action: 'restore', key: 'goal:g3' }),
    )
    try {
      vi.stubGlobal('window', undefined)
      await mod.flushPendingNow()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(mocks.updateGoal).toHaveBeenCalled()
    expect(mocks.restoreTrashItem).toHaveBeenCalled()
  })
})
