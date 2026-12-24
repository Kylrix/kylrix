import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy({ __table: name } as Record<string, unknown>, {
      get(target, column) {
        if (column === '__table') return name
        if (typeof column === 'symbol') return undefined
        const key = String(column)
        if (!(key in target)) target[key] = { table: name, column: key }
        return target[key]
      },
    })

  const state = {
    tables: {} as Record<string, unknown[]>,
    updates: [] as Array<{ table: string; set: Record<string, unknown>; where: unknown }>,
    updateReturning: {} as Record<string, unknown[]>,
    inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
    insertErrors: [] as Error[],
    upserts: [] as Array<{ table: string; opts: unknown }>,
    deletes: [] as Array<{ table: string; where: unknown }>,
    deleteErrors: [] as Error[],
    ulidCounter: 0,
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry)
  }

  const takeSelect = (tableName: string) => {
    const queue = state.tables[tableName]
    if (!queue || queue.length === 0) {
      return Promise.reject(new Error(`No queued select for table ${tableName}`))
    }
    return resolveEntry(queue.shift())
  }

  const createSelect = () => {
    const tableName = { value: 'unknown' }
    const chain: Record<string, any> = {
      from(tableRef: any) {
        tableName.value = tableRef?.__table ?? 'unknown'
        return chain
      },
      leftJoin() {
        return chain
      },
      innerJoin() {
        return chain
      },
      where() {
        return chain
      },
      orderBy() {
        return chain
      },
      limit() {
        return chain
      },
      then(resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) {
        return takeSelect(tableName.value).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        return takeSelect(tableName.value).catch(onRejected)
      },
    }
    return chain
  }

  const createUpdate = (tableRef: any) => {
    const op = {
      table: tableRef?.__table ?? 'unknown',
      set: {} as Record<string, unknown>,
      where: null as unknown,
      returning: false,
    }
    const chain: Record<string, any> = {
      set(values: Record<string, unknown>) {
        op.set = values
        return chain
      },
      where(where: unknown) {
        op.where = where
        state.updates.push(op)
        return chain
      },
      returning() {
        op.returning = true
        return chain
      },
      then(resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) {
        if (!op.returning) return Promise.resolve(undefined).then(resolve, reject)
        const queue = state.updateReturning[op.table]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        if (!op.returning) return Promise.resolve(undefined).catch(onRejected)
        const queue = state.updateReturning[op.table]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).catch(onRejected)
      },
    }
    return chain
  }

  const createInsert = (tableRef: any) => ({
    values(values: Record<string, unknown>) {
      const tableName = tableRef?.__table ?? 'unknown'
      state.inserts.push({ table: tableName, values })
      const error = state.insertErrors.shift()
      const promise = error ? Promise.reject(error) : Promise.resolve()
      const chain: Record<string, any> = {
        onConflictDoUpdate(opts: unknown) {
          state.upserts.push({ table: tableName, opts })
          return promise
        },
        onConflictDoNothing() {
          return promise
        },
        then(resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) {
          return promise.then(resolve, reject)
        },
        catch(onRejected: (reason: unknown) => unknown) {
          return promise.catch(onRejected)
        },
      }
      return chain
    },
  })

  const createDelete = (tableRef: any) => ({
    where(where: unknown) {
      state.deletes.push({ table: tableRef?.__table ?? 'unknown', where })
      const error = state.deleteErrors.shift()
      return error ? Promise.reject(error) : Promise.resolve()
    },
  })

  return {
    state,
    createSelect,
    createUpdate,
    createInsert,
    createDelete,
    reject: (error: unknown) => ({ __reject: error }),
    getRequestHeaders: vi.fn(() => new Headers()),
    getCookie: vi.fn(),
    setCookie: vi.fn(),
    ulid: vi.fn(),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    asc: vi.fn((value: unknown) => ({ op: 'asc', value })),
    desc: vi.fn((value: unknown) => ({ op: 'desc', value })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    isNull: vi.fn((value: unknown) => ({ op: 'isNull', value })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    sql: vi.fn((...args: unknown[]) => ({ op: 'sql', args })),
    authApi: { getSession: vi.fn() },
    schema: {
      collaborators: table('collaborators'),
      profiles: table('profiles'),
      user: table('user'),
      workspaceInviteUses: table('workspaceInviteUses'),
      workspaceKeyEnvelopes: table('workspaceKeyEnvelopes'),
      workspaceKeys: table('workspaceKeys'),
      workspaceMembers: table('workspaceMembers'),
      workspaceObjects: table('workspaceObjects'),
      workspaceScopedInvites: table('workspaceScopedInvites'),
      workspaces: table('workspaces'),
    },
    ensureWorkspaceInviteSchema: vi.fn(),
    resolveUserAvatar: vi.fn(),
    resolveUserAvatars: vi.fn(),
    createNotification: vi.fn(),
    notifyWorkspaceCollaborator: vi.fn(),
    broadcastRealtimeEvent: vi.fn(),
    assertCanCreateWorkspace: vi.fn(),
    assertWorkspaceMemberCapacity: vi.fn(),
    revokeWorkspaceAccessTokensForUser: vi.fn(),
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const base = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return base
      },
      handler: (handler: (context: { data: any }) => unknown) => {
        return (options?: unknown) =>
          handler({
            data: validate(
              options && typeof options === 'object' && 'data' in options
                ? (options as { data: unknown }).data
                : options,
            ),
          })
      },
    }
    return base
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getCookie: mocks.getCookie,
  getRequestHeaders: mocks.getRequestHeaders,
  setCookie: mocks.setCookie,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  asc: mocks.asc,
  desc: mocks.desc,
  eq: mocks.eq,
  inArray: mocks.inArray,
  isNull: mocks.isNull,
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.authApi.getSession } },
}))
vi.mock('./avatars', () => ({
  resolveUserAvatar: mocks.resolveUserAvatar,
  resolveUserAvatars: mocks.resolveUserAvatars,
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
    update: vi.fn((tableRef: unknown) => mocks.createUpdate(tableRef)),
    insert: vi.fn((tableRef: unknown) => mocks.createInsert(tableRef)),
    delete: vi.fn((tableRef: unknown) => mocks.createDelete(tableRef)),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/migrate-workspaces', () => ({
  ensureWorkspaceInviteSchema: mocks.ensureWorkspaceInviteSchema,
}))
vi.mock('./notifications-send', () => ({
  createNotification: mocks.createNotification,
  notifyWorkspaceCollaborator: mocks.notifyWorkspaceCollaborator,
}))
vi.mock('./realtime', () => ({
  broadcastRealtimeEvent: mocks.broadcastRealtimeEvent,
}))
vi.mock('./billing/entitlements', () => ({
  assertCanCreateWorkspace: mocks.assertCanCreateWorkspace,
  assertWorkspaceMemberCapacity: mocks.assertWorkspaceMemberCapacity,
}))
vi.mock('./pats', () => ({
  revokeWorkspaceAccessTokensForUser: mocks.revokeWorkspaceAccessTokensForUser,
}))

import * as ws from './workspaces'

const state = mocks.state
const isReject = (value: unknown) =>
  Boolean(value && typeof value === 'object' && '__reject' in value)
const queue = (table: string, ...batches: unknown[]) => {
  const list = (state.tables[table] ??= [])
  for (const batch of batches) {
    if (Array.isArray(batch) && batch.length > 0 && batch.every((item) => Array.isArray(item) || isReject(item))) {
      list.push(...batch)
    } else {
      list.push(batch)
    }
  }
}
const signIn = (id = 'user-1') =>
  mocks.authApi.getSession.mockResolvedValue({ user: { id } })
const signOut = () => mocks.authApi.getSession.mockResolvedValue(null)

const personalWorkspaceRow = (userId = 'user-1') => ({
  id: userId,
  inviteCode: 'personal-code',
  creatorId: userId,
  ownerId: userId,
})
const personalMemberRow = (userId = 'user-1') => ({
  id: 'pm-1',
  role: 'owner',
  accessScope: 'admin',
  keychainScope: true,
  userId,
})
const setupExistingPersonal = (
  userId = 'user-1',
  ownedRows: unknown[] = [{ id: userId }],
  membershipRows: unknown[] = [],
) => {
  queue('workspaces', [personalWorkspaceRow(userId)], ownedRows)
  queue('workspaceMembers', [personalMemberRow(userId)], membershipRows)
}

beforeEach(() => {
  state.tables = {}
  state.updates = []
  state.updateReturning = {}
  state.inserts = []
  state.insertErrors = []
  state.upserts = []
  state.deletes = []
  state.deleteErrors = []
  state.ulidCounter = 0
  mocks.ulid.mockReset().mockImplementation(() => `ulid-${++state.ulidCounter}`)
  mocks.getRequestHeaders.mockReset().mockReturnValue(new Headers())
  mocks.getCookie.mockReset().mockReturnValue(undefined)
  mocks.setCookie.mockReset()
  mocks.authApi.getSession.mockReset().mockResolvedValue(null)
  mocks.ensureWorkspaceInviteSchema.mockReset().mockResolvedValue(undefined)
  mocks.resolveUserAvatar.mockReset().mockResolvedValue('avatar-1')
  mocks.resolveUserAvatars.mockReset().mockResolvedValue(new Map())
  mocks.createNotification.mockReset().mockResolvedValue(undefined)
  mocks.notifyWorkspaceCollaborator.mockReset().mockResolvedValue(undefined)
  mocks.broadcastRealtimeEvent.mockReset().mockResolvedValue(undefined)
  mocks.assertCanCreateWorkspace.mockReset().mockResolvedValue(undefined)
  mocks.assertWorkspaceMemberCapacity.mockReset().mockResolvedValue(undefined)
  mocks.revokeWorkspaceAccessTokensForUser.mockReset().mockResolvedValue(undefined)
  mocks.eq.mockClear()
  mocks.and.mockClear()
  mocks.or.mockClear()
  mocks.inArray.mockClear()
  mocks.isNull.mockClear()
  mocks.sql.mockClear()
})

describe('workspace key and collaboration assertions', () => {
  it('requires an initialized workspace key with an active key', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    await expect(ws.assertWorkspaceKeyReadyForKeychain('ws-1')).rejects.toThrow(
      'Initialize workspace keys before granting keychain access',
    )

    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [])
    await expect(ws.assertWorkspaceKeyReadyForKeychain('ws-1')).rejects.toThrow(
      'This workspace has no active workspace key yet.',
    )

    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    await expect(ws.assertWorkspaceKeyReadyForKeychain('ws-1')).resolves.toBeUndefined()
  })

  it('rejects missing and legacy workspaces for collaboration', async () => {
    queue('workspaces', [])
    await expect(ws.assertWorkspaceCollaborationEnabled('ws-1')).rejects.toThrow(
      'Workspace not found',
    )

    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(ws.assertWorkspaceCollaborationEnabled('ws-1')).rejects.toThrow(
      ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE,
    )

    queue('workspaces', [{ keyScheme: 'pending' }])
    await expect(ws.assertWorkspaceCollaborationEnabled('ws-1')).resolves.toBeUndefined()
  })
})

describe('invite expiry helpers', () => {
  it('detects expired and invalid dates', () => {
    expect(ws.isInviteExpired(null)).toBe(false)
    expect(ws.isInviteExpired(undefined)).toBe(false)
    expect(ws.isInviteExpired('not-a-date')).toBe(true)
    expect(ws.isInviteExpired(new Date(Date.now() - 1000).toISOString())).toBe(true)
    expect(ws.isInviteExpired(new Date(Date.now() + 60_000).toISOString())).toBe(false)
  })

  it('normalizes expiresAt and expiresInDays', () => {
    expect(ws.normalizeInviteExpiry({})).toEqual({ value: undefined })
    expect(ws.normalizeInviteExpiry({ expiresAt: null })).toEqual({ value: null })
    expect(ws.normalizeInviteExpiry({ expiresAt: '   ' })).toEqual({ value: null })
    expect(ws.normalizeInviteExpiry({ expiresAt: 'nope' })).toEqual({
      value: undefined,
      error: 'Invite expiry must be a valid date',
    })
    expect(
      ws.normalizeInviteExpiry({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    ).toEqual({ value: undefined, error: 'Invite expiry must be in the future' })
    const future = new Date(Date.now() + 120_000)
    expect(ws.normalizeInviteExpiry({ expiresAt: future.toISOString() })).toEqual({
      value: future.toISOString(),
    })

    expect(ws.normalizeInviteExpiry({ expiresInDays: null })).toEqual({ value: null })
    expect(ws.normalizeInviteExpiry({ expiresInDays: 0 })).toEqual({
      value: undefined,
      error: 'Invite validity must be a positive number of days',
    })
    expect(ws.normalizeInviteExpiry({ expiresInDays: Number.NaN })).toEqual({
      value: undefined,
      error: 'Invite validity must be a positive number of days',
    })
    const value = ws.normalizeInviteExpiry({ expiresInDays: 2 }).value
    expect(typeof value).toBe('string')
    expect(Date.parse(value as string)).toBeGreaterThan(Date.now() + 47 * 60 * 60 * 1000)
    const capped = ws.normalizeInviteExpiry({ expiresInDays: 99999 }).value as string
    expect(Date.parse(capped)).toBeLessThanOrEqual(Date.now() + 36500 * 24 * 60 * 60 * 1000 + 1000)
  })
})

describe('personal workspace', () => {
  it('returns immediately for empty ids and in the browser', async () => {
    await ws.ensurePersonalWorkspace('')
    const originalWindow = (globalThis as { window?: unknown }).window
    ;(globalThis as { window?: unknown }).window = {}
    try {
      await ws.ensurePersonalWorkspace('user-1')
    } finally {
      if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window
      else (globalThis as { window?: unknown }).window = originalWindow
    }
    expect(state.inserts).toHaveLength(0)
  })

  it('refuses a personal workspace id collision', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    queue('workspaces', [{ id: 'user-1', inviteCode: 'c', creatorId: 'other', ownerId: null }])
    await expect(ws.ensurePersonalWorkspace('user-1')).rejects.toThrow(
      'Personal workspace is unavailable',
    )
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('creates personal workspace rows using username, name, or fallback', async () => {
    queue('workspaces', [])
    queue('user', [{ username: '@Alice', name: 'Alice A' }])
    queue('workspaceMembers', [])
    await ws.ensurePersonalWorkspace('user-1')
    expect(state.inserts[0]).toMatchObject({
      table: 'workspaces',
      values: { id: 'user-1', name: "Alice's workspace" },
    })
    expect(state.inserts[1]).toMatchObject({
      table: 'workspaceMembers',
      values: { workspaceId: 'user-1', userId: 'user-1', role: 'owner' },
    })

    queue('workspaces', [])
    queue('user', [{ username: null, name: 'Bob Builder' }])
    queue('workspaceMembers', [])
    await ws.ensurePersonalWorkspace('user-2')
    expect(state.inserts.filter((i) => i.table === 'workspaces').at(-1)?.values.name).toBe("Bob Builder's workspace")

    queue('workspaces', [])
    queue('user', [])
    queue('workspaceMembers', [])
    await ws.ensurePersonalWorkspace('user-3')
    expect(state.inserts.filter((i) => i.table === 'workspaces').at(-1)?.values.name).toBe('My workspace')

    queue('workspaces', [])
    queue('user', [{ username: 123, name: null }])
    queue('workspaceMembers', [])
    await ws.ensurePersonalWorkspace('user-4')
    expect(state.inserts.filter((i) => i.table === 'workspaces').at(-1)?.values.name).toBe('My workspace')
  })

  it('swallows concurrent insert races', async () => {
    queue('workspaces', [])
    queue('user', [{ username: 'race', name: null }])
    queue('workspaceMembers', [])
    state.insertErrors.push(new Error('unique conflict'))
    await ws.ensurePersonalWorkspace('user-1')
    expect(state.inserts.filter((i) => i.table === 'workspaceMembers')).toHaveLength(1)
  })

  it('repairs missing invite codes and member permissions', async () => {
    queue('workspaces', [{ ...personalWorkspaceRow(), inviteCode: null }])
    queue('workspaceMembers', [personalMemberRow()])
    await ws.ensurePersonalWorkspace('user-1')
    expect(state.updates.some((u) => u.table === 'workspaces' && 'inviteCode' in u.set)).toBe(true)

    const repairs = [
      { id: 'm', role: 'member', accessScope: 'admin', keychainScope: true },
      { id: 'm', role: 'owner', accessScope: 'read', keychainScope: true },
      { id: 'm', role: 'owner', accessScope: 'admin', keychainScope: false },
    ]
    for (const member of repairs) {
      state.updates = []
      queue('workspaces', [personalWorkspaceRow()])
      queue('workspaceMembers', [member])
      await ws.ensurePersonalWorkspace('user-1')
      expect(state.updates).toHaveLength(1)
      expect(state.updates[0].set).toEqual({
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
      })
    }

    state.updates = []
    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    await ws.ensurePersonalWorkspace('user-1')
    expect(state.updates).toHaveLength(0)
  })
})

describe('workspace access and capabilities', () => {
  it('lists owned and member accesses with normalized scopes', async () => {
    setupExistingPersonal('user-1', [{ id: 'ws-own' }, { id: 'user-1' }], [
      { workspaceId: 'user-1', role: 'owner', accessScope: 'admin', keychainScope: true },
      { workspaceId: 'ws-read', role: 'member', accessScope: 'read', keychainScope: false },
      { workspaceId: 'ws-write', role: 'member', accessScope: 'bogus', keychainScope: true },
      { workspaceId: 'ws-admin', role: 'admin', accessScope: null, keychainScope: null },
    ])
    const accesses = await ws.getUserWorkspaceAccess('user-1')
    expect(accesses).toEqual([
      {
        workspaceId: 'ws-own',
        userId: 'user-1',
        role: 'owner',
        scope: 'admin',
        keychainScope: true,
        isOwner: true,
      },
      {
        workspaceId: 'user-1',
        userId: 'user-1',
        role: 'owner',
        scope: 'admin',
        keychainScope: true,
        isOwner: true,
      },
      {
        workspaceId: 'ws-read',
        userId: 'user-1',
        role: 'member',
        scope: 'read',
        keychainScope: false,
        isOwner: false,
      },
      {
        workspaceId: 'ws-write',
        userId: 'user-1',
        role: 'member',
        scope: 'write',
        keychainScope: true,
        isOwner: false,
      },
      {
        workspaceId: 'ws-admin',
        userId: 'user-1',
        role: 'admin',
        scope: 'admin',
        keychainScope: false,
        isOwner: false,
      },
    ])
  })

  it('resolves access for personal, owned, member, and missing workspaces', async () => {
    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.getWorkspaceAccess('user-1', 'user-1')).resolves.toMatchObject({
      isOwner: true,
      scope: 'admin',
    })

    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.getWorkspaceAccess('user-1', 'user-1')).resolves.toBeTruthy()

    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    queue('workspaces', [])
    await expect(ws.getWorkspaceAccess('user-1', 'user-1')).resolves.toBeNull()

    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    queue('workspaces', [{ id: 'user-1', creatorId: 'other', ownerId: null }])
    await expect(ws.getWorkspaceAccess('user-1', 'user-1')).resolves.toBeNull()

    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    queue('workspaces', [{ id: 'user-1', creatorId: 'user-1', ownerId: null }])
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.getWorkspaceAccess('user-1', 'user-1')).resolves.toBeNull()

    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.getWorkspaceAccess('user-1', 'ws-x')).resolves.toBeNull()

    queue('workspaces', [])
    queue('workspaceMembers', [
      { role: 'member', accessScope: null, keychainScope: null },
    ])
    await expect(ws.getWorkspaceAccess('user-1', 'ws-x')).resolves.toEqual({
      workspaceId: 'ws-x',
      userId: 'user-1',
      role: 'member',
      scope: 'write',
      keychainScope: false,
      isOwner: false,
    })
  })

  it('computes capabilities and wrapper predicates', async () => {
    setupExistingPersonal('user-1', [{ id: 'ws-own' }], [
      { workspaceId: 'ws-read', role: 'member', accessScope: 'read', keychainScope: false },
      { workspaceId: 'ws-write', role: 'member', accessScope: 'write', keychainScope: true },
    ])
    await expect(ws.getWorkspaceCapabilities('user-1')).resolves.toEqual({
      readIds: ['ws-own', 'ws-read', 'ws-write'],
      writeIds: ['ws-own', 'ws-write'],
      adminIds: ['ws-own'],
      keychainIds: ['ws-own', 'ws-write'],
    })

    setupExistingPersonal('user-1', [{ id: 'ws-own' }], [])
    await expect(ws.myWorkspaceIds('user-1')).resolves.toEqual(['ws-own'])
    setupExistingPersonal('user-1', [{ id: 'ws-own' }], [])
    await expect(ws.workspaceWritableIds('user-1')).resolves.toEqual(['ws-own'])
    setupExistingPersonal('user-1', [{ id: 'ws-own' }], [])
    await expect(ws.workspaceKeychainIds('user-1')).resolves.toEqual(['ws-own'])

    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.canReadWorkspace('user-1', 'ws-1')).resolves.toBe(true)
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.canReadWorkspace('user-1', 'ws-1')).resolves.toBe(false)

    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.canWriteToWorkspace('user-1', 'ws-1')).resolves.toBe(true)
    queue('workspaces', [])
    queue('workspaceMembers', [{ role: 'member', accessScope: 'read', keychainScope: false }])
    await expect(ws.canWriteToWorkspace('user-1', 'ws-1')).resolves.toBe(false)
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.canWriteToWorkspace('user-1', 'ws-1')).resolves.toBe(false)

    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.canUseWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(true)
    queue('workspaces', [])
    queue('workspaceMembers', [{ role: 'member', accessScope: 'read', keychainScope: false }])
    await expect(ws.canUseWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(false)
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.canUseWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(false)

    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.canWriteWithWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(true)
    queue('workspaces', [])
    queue('workspaceMembers', [{ role: 'member', accessScope: 'read', keychainScope: true }])
    await expect(ws.canWriteWithWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(false)
    queue('workspaces', [])
    queue('workspaceMembers', [{ role: 'member', accessScope: 'write', keychainScope: false }])
    await expect(ws.canWriteWithWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(false)
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.canWriteWithWorkspaceKeychain('user-1', 'ws-1')).resolves.toBe(false)
  })

  it('computes personal workspace grants', async () => {
    queue('workspaces', [personalWorkspaceRow()])
    queue('workspaceMembers', [personalMemberRow()])
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.getPersonalWorkspaceGrants('user-1')).resolves.toEqual({
      readOwnerIds: [],
      writeOwnerIds: [],
      keychainOwnerIds: [],
    })

    setupExistingPersonal('user-1', [{ id: 'user-1' }], [
      { workspaceId: 'ws-read', role: 'member', accessScope: 'read', keychainScope: true },
      { workspaceId: 'ws-write', role: 'member', accessScope: 'write', keychainScope: false },
      { workspaceId: 'ws-shared', role: 'owner', accessScope: 'admin', keychainScope: true },
    ])
    queue('workspaces', [
      { id: 'user-1', creatorId: 'user-1', ownerId: null },
      { id: 'ws-read', creatorId: 'ws-read', ownerId: null },
      { id: 'ws-write', creatorId: 'other', ownerId: 'ws-write' },
      { id: 'ws-shared', creatorId: 'other', ownerId: 'other' },
    ])
    await expect(ws.getPersonalWorkspaceGrants('user-1')).resolves.toEqual({
      readOwnerIds: ['user-1', 'ws-read', 'ws-write'],
      writeOwnerIds: ['user-1', 'ws-write'],
      keychainOwnerIds: ['user-1', 'ws-read'],
    })
  })

  it('checks personal entity access and owner ids', async () => {
    await expect(ws.canAccessPersonalWorkspaceEntity('', 'u')).resolves.toBe(false)
    await expect(ws.canAccessPersonalWorkspaceEntity('u', '')).resolves.toBe(false)
    await expect(ws.canAccessPersonalWorkspaceEntity('u', 'u')).resolves.toBe(true)
    await expect(ws.canAccessPersonalWorkspaceEntity('u', 'v')).resolves.toBe(false)

    queue('workspaces', [])
    await expect(ws.getWorkspaceOwnerId('ws-1')).resolves.toBeNull()
    queue('workspaces', [{ creatorId: 'creator', ownerId: null }])
    await expect(ws.getWorkspaceOwnerId('ws-1')).resolves.toBe('creator')
    queue('workspaces', [{ creatorId: 'creator', ownerId: 'owner' }])
    await expect(ws.getWorkspaceOwnerId('ws-1')).resolves.toBe('owner')
  })
})

describe('workspaceRecipientIds', () => {
  it('collects members, creator, and owner, and swallows failures', async () => {
    queue('workspaceMembers', [{ userId: 'm1' }, { userId: 'm2' }])
    queue('workspaces', [{ creatorId: 'c1', ownerId: 'o1' }])
    await expect(ws.workspaceRecipientIds('ws-1')).resolves.toEqual(['m1', 'm2', 'c1', 'o1'])

    queue('workspaceMembers', [{ userId: 'm1' }])
    queue('workspaces', [{ creatorId: null, ownerId: 'o1' }])
    await expect(ws.workspaceRecipientIds('ws-1')).resolves.toEqual(['m1', 'o1'])

    queue('workspaceMembers', [{ userId: 'm1' }])
    queue('workspaces', [{ creatorId: 'c1', ownerId: null }])
    await expect(ws.workspaceRecipientIds('ws-1')).resolves.toEqual(['m1', 'c1'])

    queue('workspaceMembers', [mocks.reject(new Error('db down'))])
    queue('workspaces', [{ creatorId: 'c1', ownerId: null }])
    await expect(ws.workspaceRecipientIds('ws-1')).resolves.toEqual([])
  })
})

describe('listWorkspaces', () => {
  it('returns empty when signed out', async () => {
    await expect((ws.listWorkspaces as any)({})).resolves.toEqual([])
  })

  it('lists owned and shared workspaces sorted with normalized scopes', async () => {
    signIn('user-1')
    queue('workspaces', [personalWorkspaceRow()], [
      {
        id: 'user-1',
        name: 'Zed',
        description: null,
        isAgentic: null,
        keyScheme: 'pending',
        creatorId: 'user-1',
        ownerId: null,
      },
      {
        id: 'ws-own',
        name: 'Alpha',
        description: 'own',
        isAgentic: true,
        keyScheme: 'wdek_v1',
        creatorId: 'creator',
        ownerId: 'user-1',
      },
    ], [
      {
        id: 'ws-b',
        name: 'Beta',
        description: 'b',
        isAgentic: false,
        keyScheme: 'legacy',
        creatorId: 'x',
        ownerId: 'x',
      },
      {
        id: 'ws-a',
        name: 'Aardvark',
        description: null,
        isAgentic: true,
        keyScheme: 'other',
        creatorId: 'x',
        ownerId: 'x',
      },
    ])
    queue('workspaceMembers', [personalMemberRow()], [
      { workspaceId: 'user-1', role: 'owner', accessScope: 'admin', keychainScope: true },
      { workspaceId: 'ws-b', role: 'member', accessScope: 'read', keychainScope: true },
      { workspaceId: 'ws-a', role: null, accessScope: null, keychainScope: null },
    ])
    const result = await (ws.listWorkspaces as any)({})
    expect(result.map((w: any) => w.name)).toEqual(['Aardvark', 'Alpha', 'Beta', 'Zed'])
    expect(result[0]).toMatchObject({
      role: 'member',
      scope: 'write',
      keychainScope: false,
      keyScheme: 'legacy',
      description: '',
    })
    expect(result[1]).toMatchObject({
      role: 'owner',
      scope: 'admin',
      keychainScope: true,
      keyScheme: 'wdek_v1',
      isPersonal: false,
    })
    expect(result[2]).toMatchObject({
      scope: 'read',
      keychainScope: true,
      keyScheme: 'legacy',
    })
    expect(result[3]).toMatchObject({
      isPersonal: true,
      description: '',
      isAgentic: false,
      keyScheme: 'pending',
    })
  })

  it('skips shared lookup when every membership is owned', async () => {
    signIn('user-1')
    queue('workspaces', [personalWorkspaceRow()], [
      {
        id: 'user-1',
        name: 'Only',
        description: '',
        isAgentic: false,
        keyScheme: 'pending',
        creatorId: 'user-1',
        ownerId: 'user-1',
      },
    ])
    queue('workspaceMembers', [personalMemberRow()], [
      { workspaceId: 'user-1', role: 'owner', accessScope: 'admin', keychainScope: true },
    ])
    const result = await (ws.listWorkspaces as any)({})
    expect(result).toHaveLength(1)
  })
})

describe('createWorkspace', () => {
  it('validates auth and name', async () => {
    await expect((ws.createWorkspace as any)({ data: { name: 'X' } })).rejects.toThrow(
      'Sign in to create a workspace',
    )
    signIn('user-1')
    await expect((ws.createWorkspace as any)({ data: { name: '   ' } })).rejects.toThrow(
      'Give the workspace a name',
    )
    await expect((ws.createWorkspace as any)({ data: {} })).rejects.toThrow(
      'Give the workspace a name',
    )
  })

  it('propagates entitlement errors', async () => {
    signIn('user-1')
    mocks.assertCanCreateWorkspace.mockRejectedValueOnce(new Error('limit reached'))
    await expect((ws.createWorkspace as any)({ data: { name: 'W' } })).rejects.toThrow(
      'limit reached',
    )
  })

  it('creates the workspace and owner membership', async () => {
    signIn('user-1')
    const result = await (ws.createWorkspace as any)({
      data: { name: '  Team  ', description: '  desc  ' },
    })
    expect(result).toEqual({ id: 'ulid-1', name: 'Team' })
    expect(state.inserts[0]).toMatchObject({
      table: 'workspaces',
      values: { id: 'ulid-1', name: 'Team', description: 'desc', keyScheme: 'pending' },
    })
    expect(state.inserts[1]).toMatchObject({
      table: 'workspaceMembers',
      values: { workspaceId: 'ulid-1', userId: 'user-1', role: 'owner' },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'create', rowId: 'ulid-1' }),
    )
  })

  it('accepts default description', async () => {
    signIn('user-1')
    await (ws.createWorkspace as any)({ data: { name: 'Solo' } })
    expect(state.inserts[0].values.description).toBe('')
  })
})

describe('canManageWorkspace and setWorkspaceMemberPermissions', () => {
  it('checks admin access', async () => {
    queue('workspaces', [{ role: 'owner' }])
    await expect(ws.canManageWorkspace('user-1', 'ws-1')).resolves.toBe(true)
    queue('workspaces', [])
    queue('workspaceMembers', [{ role: 'member', accessScope: 'write', keychainScope: false }])
    await expect(ws.canManageWorkspace('user-1', 'ws-1')).resolves.toBe(false)
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(ws.canManageWorkspace('user-1', 'ws-1')).resolves.toBe(false)
  })

  it('updates permissions with keychain access', async () => {
    queue('workspaces', [{ keyScheme: 'wdek_v1' }], [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'admin',
      keychainScope: true,
    })
    expect(state.updates[0]).toMatchObject({
      table: 'workspaceMembers',
      set: { role: 'admin', accessScope: 'admin', keychainScope: true },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          permissionsUpdated: true,
          scope: 'admin',
          keychainScope: true,
        }),
      }),
    )
  })

  it('revokes envelopes and retires the key when keychain access is removed', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'write',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual([
      'workspaceMembers',
      'workspaceKeyEnvelopes',
      'workspaceKeys',
    ])
    expect(state.updates[2].set).toMatchObject({ status: 'rotated' })

    state.updates = []
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'read',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceMembers'])
  })

  it('handles envelope lookup failures and retire failures', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [mocks.reject(new Error('nope'))])
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'read',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceMembers'])

    state.updates = []
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    mocks.ensureWorkspaceInviteSchema
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('retire failed'))
    await ws.setWorkspaceMemberPermissions({
      workspaceId: 'ws-1',
      userId: 'target',
      scope: 'read',
      keychainScope: false,
    })
    expect(state.updates.map((u) => u.table)).toEqual([
      'workspaceMembers',
      'workspaceKeyEnvelopes',
    ])
  })
})

describe('listWorkspaceMembers', () => {
  it('handles signed out and non-members', async () => {
    await expect((ws.listWorkspaceMembers as any)({ data: { workspaceId: 'ws-1' } })).resolves.toEqual([])
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect((ws.listWorkspaceMembers as any)({ data: { workspaceId: 'ws-1' } })).resolves.toEqual([])
  })

  it('lists members with avatars and normalized scopes', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }])
    queue('workspaceMembers', [
      {
        userId: 'user-1',
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        name: 'Me',
        email: 'me@x',
        username: null,
      },
      {
        userId: 'user-2',
        role: 'member',
        accessScope: 'read',
        keychainScope: false,
        name: 'Other',
        email: 'o@x',
        username: 'other',
      },
    ])
    mocks.resolveUserAvatars.mockResolvedValueOnce(new Map([['user-2', 'img-2']]))
    const result = await (ws.listWorkspaceMembers as any)({ data: { workspaceId: 'ws-1' } })
    expect(result).toEqual([
      {
        userId: 'user-1',
        name: 'Me',
        email: 'me@x',
        username: null,
        image: null,
        role: 'owner',
        scope: 'admin',
        keychainScope: true,
        isYou: true,
      },
      {
        userId: 'user-2',
        name: 'Other',
        email: 'o@x',
        username: 'other',
        image: 'img-2',
        role: 'member',
        scope: 'read',
        keychainScope: false,
        isYou: false,
      },
    ])
  })

  it('personal workspace member listing upgrades the workspace first', async () => {
    signIn('user-1')
    queue('workspaces', [personalWorkspaceRow()], [personalWorkspaceRow()], [personalWorkspaceRow()], [{ role: 'owner' }])
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [
      {
        userId: 'user-1',
        role: 'owner',
        accessScope: 'admin',
        keychainScope: true,
        name: 'Me',
        email: 'me@x',
        username: 'me',
      },
    ])
    const result = await (ws.listWorkspaceMembers as any)({ data: { workspaceId: 'user-1' } })
    expect(result).toHaveLength(1)
  })
})

describe('findWorkspaceCollaboratorByIdentifier', () => {
  it('returns null for blank or handle-only input', async () => {
    await expect(ws.findWorkspaceCollaboratorByIdentifier('   ')).resolves.toBeNull()
    await expect(ws.findWorkspaceCollaboratorByIdentifier('@')).resolves.toBeNull()
  })

  it('returns null when no account matches', async () => {
    queue('user', [])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('nobody')).resolves.toBeNull()
  })

  it('returns username and profile username with fallbacks', async () => {
    queue('user', [
      { id: 'u1', name: 'One', email: 'one@x', username: 'userone', profileUsername: 'profileone' },
    ])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('@UserOne')).resolves.toEqual({
      id: 'u1',
      name: 'One',
      email: 'one@x',
      username: 'userone',
      profileUsername: 'profileone',
    })

    queue('user', [
      { id: 'u2', name: 'Two', email: 'two@x', username: null, profileUsername: 'profiletwo' },
    ])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('two@x')).resolves.toEqual({
      id: 'u2',
      name: 'Two',
      email: 'two@x',
      username: 'profiletwo',
      profileUsername: 'profiletwo',
    })

    queue('user', [
      { id: 'u3', name: 'Three', email: 'three@x', username: null, profileUsername: null },
    ])
    await expect(ws.findWorkspaceCollaboratorByIdentifier('three@x')).resolves.toEqual({
      id: 'u3',
      name: 'Three',
      email: 'three@x',
      username: null,
      profileUsername: null,
    })
  })
})

describe('addWorkspaceMember', () => {
  const adminAccess = () => queue('workspaces', [{ role: 'owner' }])
  const enabledCollab = () => queue('workspaces', [{ keyScheme: 'pending' }])

  it('validates auth, identifier, and admin permissions', async () => {
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow('Sign in to manage members')

    signIn('user-1')
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: '  ' } }),
    ).rejects.toThrow('Enter an email or username')

    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow('Only workspace admins can add members')
  })

  it('rejects disabling collaboration, missing accounts, self, and existing members', async () => {
    signIn('user-1')
    adminAccess()
    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    adminAccess()
    enabledCollab()
    queue('user', [])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'x' } }),
    ).rejects.toThrow('No Kylrix account matches')

    adminAccess()
    enabledCollab()
    queue('user', [{ id: 'user-1', name: 'Me', email: 'me@x', username: 'me', profileUsername: null }])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 'me' } }),
    ).rejects.toThrow('You are already in this workspace')

    adminAccess()
    enabledCollab()
    queue('user', [{ id: 'target', name: 'T', email: 't@x', username: 't', profileUsername: null }])
    queue('workspaceMembers', [{ id: 'member-existing' }])
    await expect(
      (ws.addWorkspaceMember as any)({ data: { workspaceId: 'ws-1', identifier: 't' } }),
    ).rejects.toThrow('That person is already a member')
  })

  it('adds a member when workspace row is missing and notifications are best effort', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    queue('user', [{ id: 'target', name: 'T', email: 't@x', username: null, profileUsername: null }])
    queue('workspaceMembers', [])
    queue('workspaces', [])
    queue('user', [])
    mocks.notifyWorkspaceCollaborator.mockRejectedValueOnce(new Error('mail fail'))
    const result = await (ws.addWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', identifier: 't@x', keychainScope: false },
    })
    expect(result).toMatchObject({
      userId: 'target',
      username: null,
      role: 'member',
      scope: 'write',
      keychainScope: false,
      isYou: false,
    })
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('user-1', 'ws-1')
    expect(mocks.notifyWorkspaceCollaborator).toHaveBeenCalledWith(
      expect.objectContaining({
        inviterName: null,
        workspaceName: 'a workspace',
        recipientUsername: null,
      }),
    )
  })

  it('adds a keychain-scoped member with creator fallback and inviter name', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    queue('user', [
      { id: 'target', name: 'T', email: 't@x', username: null, profileUsername: 'profile-t' },
    ])
    queue('workspaceMembers', [])
    queue('workspaces', [{ name: 'Team', creatorId: 'creator', ownerId: null }])
    queue('workspaces', [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    queue('user', [{ name: 'Inviter', username: 'inv' }])
    const result = await (ws.addWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', identifier: 't@x', keychainScope: true },
    })
    expect(result).toMatchObject({
      username: 'profile-t',
      keychainScope: true,
    })
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('creator', 'ws-1')
    expect(mocks.notifyWorkspaceCollaborator).toHaveBeenCalledWith(
      expect.objectContaining({ inviterName: 'Inviter', workspaceName: 'Team' }),
    )
  })

  it('uses owner id when present and inviter username fallback', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    queue('user', [
      { id: 'target', name: 'T', email: 't@x', username: 'founduser', profileUsername: 'p' },
    ])
    queue('workspaceMembers', [])
    queue('workspaces', [{ name: 'Team', creatorId: 'creator', ownerId: 'owner' }])
    queue('user', [{ name: null, username: 'invuser' }])
    const result = await (ws.addWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', identifier: 'founduser' },
    })
    expect(result.username).toBe('founduser')
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('owner', 'ws-1')
    expect(mocks.notifyWorkspaceCollaborator).toHaveBeenCalledWith(
      expect.objectContaining({ inviterName: 'invuser' }),
    )
  })
})

describe('updateWorkspaceMember', () => {
  const adminAccess = () => queue('workspaces', [{ role: 'owner' }])
  const enabledCollab = () => queue('workspaces', [{ keyScheme: 'pending' }])
  const workspaceRow = (creatorId = 'owner', ownerId: string | null = 'owner') =>
    queue('workspaces', [{ creatorId, ownerId }])

  it('validates auth, scope, userId, and admin permissions', async () => {
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('Sign in to manage members')

    signIn('user-1')
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'bogus' },
      }),
    ).rejects.toThrow('Choose read, write, or admin access')

    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: '', scope: 'read' },
      }),
    ).rejects.toThrow('Choose a collaborator')

    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('Only workspace admins can change member permissions')
  })

  it('rejects legacy collaboration, missing workspace, owner target, and non-member target', async () => {
    signIn('user-1')
    adminAccess()
    queue('workspaces', [{ keyScheme: 'legacy' }])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    adminAccess()
    enabledCollab()
    queue('workspaces', [])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('Workspace not found')

    adminAccess()
    enabledCollab()
    workspaceRow('target', 'other')
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow("The workspace owner's permissions cannot be changed")

    adminAccess()
    enabledCollab()
    workspaceRow('other', 'target')
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow("The workspace owner's permissions cannot be changed")

    adminAccess()
    enabledCollab()
    workspaceRow()
    queue('workspaceMembers', [])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'ws-1', userId: 'target', scope: 'read' },
      }),
    ).rejects.toThrow('That person is not a member of this workspace')
  })

  it('updates a member without keychain access', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    workspaceRow()
    queue('workspaceMembers', [
      { id: 'm1', name: 'Target', email: 't@x', username: null },
    ])
    queue('workspaces', [{ keyScheme: 'pending' }])
    queue('workspaceKeyEnvelopes', [])
    const result = await (ws.updateWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'target', scope: 'admin', keychainScope: false },
    })
    expect(result).toEqual({
      userId: 'target',
      name: 'Target',
      email: 't@x',
      username: null,
      image: 'avatar-1',
      role: 'admin',
      scope: 'admin',
      keychainScope: false,
      isYou: false,
    })
  })

  it('updates a member with keychain access and self flag', async () => {
    signIn('user-1')
    adminAccess()
    enabledCollab()
    workspaceRow('owner', 'owner')
    queue('workspaceMembers', [
      { id: 'm1', name: 'Target', email: 't@x', username: 'target' },
    ])
    queue('workspaces', [{ keyScheme: 'wdek_v1' }], [{ keyScheme: 'wdek_v1' }])
    queue('workspaceKeys', [{ id: 'key-1' }])
    const result = await (ws.updateWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'user-1', scope: 'write', keychainScope: true },
    })
    expect(result).toMatchObject({
      username: 'target',
      role: 'member',
      scope: 'write',
      keychainScope: true,
      isYou: true,
    })
  })

  it('upgrades a personal workspace before permission checks', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [{ role: 'owner' }],
      [{ keyScheme: 'pending' }],
      [{ creatorId: 'user-1', ownerId: 'user-1' }],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()])
    await expect(
      (ws.updateWorkspaceMember as any)({
        data: { workspaceId: 'user-1', userId: 'user-1', scope: 'read' },
      }),
    ).rejects.toThrow("The workspace owner's permissions cannot be changed")
  })
})

describe('access revocation and cleanup helpers', () => {
  it('revokes collaborators and access tokens with provided linked ids', async () => {
    await ws.revokeUserWorkspaceAccess('ws-1', 'target', ['obj-1', 'obj-1', ''])
    expect(state.deletes[0].table).toBe('collaborators')
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledWith('target', 'ws-1', ['obj-1'])
  })

  it('loads linked ids when omitted and tolerates collaborator delete failures', async () => {
    queue('workspaceObjects', [{ entityId: 'obj-1' }, { entityId: 'obj-1' }, { entityId: '' }])
    state.deleteErrors.push(new Error('missing table'))
    await ws.revokeUserWorkspaceAccess('ws-1', 'target')
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledWith('target', 'ws-1', [
      'obj-1',
    ])

    queue('workspaceObjects', [mocks.reject(new Error('missing table'))])
    await ws.revokeUserWorkspaceAccess('ws-1', 'target')
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledWith('target', 'ws-1', [])
  })

  it('cleans up removed users, deduplicating and retiring keys when envelopes were revoked', async () => {
    queue('workspaceObjects', [{ entityId: 'obj-1' }, { entityId: 'obj-1' }, { entityId: '' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }], [])
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1', 'u1', '', 'u2'])
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceKeyEnvelopes', 'workspaceKeys'])
    expect(state.deletes.filter((d) => d.table === 'collaborators')).toHaveLength(2)
    expect(mocks.revokeWorkspaceAccessTokensForUser).toHaveBeenCalledTimes(2)
  })

  it('does not rotate keys when no envelopes were revoked', async () => {
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [])
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1'])
    expect(state.updates).toHaveLength(0)
    expect(state.deletes).toHaveLength(1)
  })

  it('swallows envelope lookups and retire failures during cleanup', async () => {
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [mocks.reject(new Error('missing table'))])
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1'])
    expect(state.updates).toHaveLength(0)

    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    mocks.ensureWorkspaceInviteSchema.mockRejectedValueOnce(new Error('retire failed'))
    await ws.cleanupWorkspaceRemoval('ws-1', ['u1'])
    expect(state.updates.map((u) => u.table)).toEqual(['workspaceKeyEnvelopes'])
  })

  it('deletes workspace linked collaborators and swallows failures', async () => {
    queue('workspaceObjects', [{ entityId: 'obj-1' }])
    await ws.deleteWorkspaceLinkedCollaborators('ws-1')
    expect(state.deletes[0].table).toBe('collaborators')

    queue('workspaceObjects', [mocks.reject(new Error('missing'))])
    state.deleteErrors.push(new Error('missing table'))
    await ws.deleteWorkspaceLinkedCollaborators('ws-1')
    expect(state.deletes[1].table).toBe('collaborators')
  })
})

describe('removeWorkspaceMember', () => {
  it('validates auth and admin', async () => {
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('Sign in to manage members')
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('Only workspace admins can remove members')
  })

  it('rejects missing workspace and owner removal', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }], [])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('Workspace not found')

    queue('workspaces', [{ role: 'owner' }], [{ creatorId: 'target', ownerId: null }])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('The workspace owner cannot be removed')

    queue('workspaces', [{ role: 'owner' }], [{ creatorId: 'other', ownerId: 'target' }])
    await expect(
      (ws.removeWorkspaceMember as any)({ data: { workspaceId: 'ws-1', userId: 'target' } }),
    ).rejects.toThrow('The workspace owner cannot be removed')
  })

  it('removes a member and cleans up after them', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [{ role: 'owner' }],
      [{ creatorId: 'owner', ownerId: null }],
      [{ creatorId: 'owner', ownerId: null }],
    )
    queue('workspaceMembers', [{ userId: 'member' }])
    queue('workspaceObjects', [{ entityId: 'obj-1' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }])
    const result = await (ws.removeWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'target' },
    })
    expect(result).toEqual({ ok: true })
    expect(state.deletes.find((d) => d.table === 'workspaceMembers')).toBeTruthy()
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientIds: expect.arrayContaining(['member', 'target', 'user-1']),
        payload: expect.objectContaining({ removed: true }),
      }),
    )
  })

  it('does not duplicate existing recipients', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [{ role: 'owner' }],
      [{ creatorId: 'owner', ownerId: null }],
      [{ creatorId: 'owner', ownerId: null }],
    )
    queue('workspaceMembers', [{ userId: 'target' }, { userId: 'user-1' }])
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [])
    await (ws.removeWorkspaceMember as any)({
      data: { workspaceId: 'ws-1', userId: 'target' },
    })
    const call = mocks.broadcastRealtimeEvent.mock.calls[0][0]
    expect(call.recipientIds.filter((id: string) => id === 'target')).toHaveLength(1)
  })
})

describe('workspace invite listings and links', () => {
  const futureIso = () => new Date(Date.now() + 60_000).toISOString()

  it('lists default and scoped invite links with uses', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }], [
      {
        name: 'Team',
        code: 'def-code',
        scope: null,
        keychainScope: null,
        expiresAt: null,
      },
    ])
    queue('workspaceScopedInvites', [
      {
        id: 'i1',
        workspaceId: 'ws-1',
        code: 'sc-1',
        label: null,
        accessScope: 'read',
        keychainScope: true,
        createdBy: 'viewer',
        expiresAt: null,
        createdAt: '2026-01-01',
        keyScheme: 'wdek_v1',
      },
      {
        id: 'i2',
        workspaceId: 'ws-1',
        code: 'sc-2',
        label: 'Label',
        accessScope: 'admin',
        keychainScope: true,
        createdBy: 'other',
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        createdAt: '2026-01-02',
        keyScheme: 'legacy',
      },
    ])
    queue('workspaceInviteUses', [
      {
        id: 'use-anon',
        inviteCode: 'def-code',
        userId: null,
        userName: 'ignored',
        userUsername: null,
        userEmail: null,
        firstViewedAt: '2026-01-01T00:00:00.000Z',
        lastViewedAt: '2026-01-02T00:00:00.000Z',
        joinedAt: null,
        viewCount: '3',
      },
      {
        id: 'use-user',
        inviteCode: 'sc-1',
        userId: 'usr-1',
        userName: null,
        userUsername: null,
        userEmail: null,
        firstViewedAt: '2026-01-01T00:00:00.000Z',
        lastViewedAt: '2026-01-02T00:00:00.000Z',
        joinedAt: '2026-01-03T00:00:00.000Z',
        viewCount: 2,
      },
    ])
    const result = await ws.listWorkspaceInviteLinks('ws-1', 'viewer')
    expect(result.defaultInvite).toEqual({
      kind: 'default',
      id: 'default',
      workspaceId: 'ws-1',
      name: 'Team',
      code: 'def-code',
      label: null,
      scope: 'write',
      keychainScope: false,
      expiresAt: null,
      expired: false,
      createdAt: null,
      createdByYou: false,
      uses: [
        {
          id: 'use-anon',
          userId: null,
          name: 'Anonymous',
          username: null,
          email: null,
          anonymous: true,
          firstViewedAt: '2026-01-01T00:00:00.000Z',
          lastViewedAt: '2026-01-02T00:00:00.000Z',
          joinedAt: null,
          viewCount: 3,
        },
      ],
    })
    expect(result.invites[0]).toEqual({
      kind: 'scoped',
      id: 'i1',
      workspaceId: 'ws-1',
      code: 'sc-1',
      label: null,
      scope: 'read',
      keychainScope: true,
      expiresAt: null,
      expired: false,
      createdAt: '2026-01-01',
      createdByYou: true,
      uses: [
        {
          id: 'use-user',
          userId: 'usr-1',
          name: 'Kylrix user',
          username: null,
          email: null,
          anonymous: false,
          firstViewedAt: '2026-01-01T00:00:00.000Z',
          lastViewedAt: '2026-01-02T00:00:00.000Z',
          joinedAt: '2026-01-03T00:00:00.000Z',
          viewCount: 2,
        },
      ],
    })
    expect(result.invites[1]).toMatchObject({
      id: 'i2',
      label: 'Label',
      scope: 'admin',
      keychainScope: false,
      expired: true,
      createdByYou: false,
      uses: [],
    })
  })

  it('loadWorkspaceInviteUses returns early for empty code filters', async () => {
    await expect(ws.loadWorkspaceInviteUses('ws-1', [])).resolves.toEqual(new Map())
  })

  it('loadWorkspaceInviteUses handles signed-in names and undefined codes', async () => {
    queue('workspaceInviteUses', [
      {
        id: 'u1',
        inviteCode: 'c1',
        userId: 'u1',
        userName: 'Alice',
        userUsername: 'alice',
        userEmail: 'a@x',
        firstViewedAt: 'a',
        lastViewedAt: 'b',
        joinedAt: null,
        viewCount: 1,
      },
    ])
    const map = await ws.loadWorkspaceInviteUses('ws-1')
    expect(map.get('c1')?.[0]).toMatchObject({
      name: 'Alice',
      username: 'alice',
      email: 'a@x',
      anonymous: false,
    })
  })

  it('mints missing default invite codes', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }], [
      { name: 'Team', code: null, scope: 'admin', keychainScope: true, expiresAt: futureIso() },
    ])
    queue('workspaceScopedInvites', [])
    queue('workspaceInviteUses', [])
    const links = await ws.listWorkspaceInviteLinks('ws-1', 'viewer')
    expect(links.defaultInvite.code).toBe('ulid-1')
    expect(links.defaultInvite.scope).toBe('admin')
    expect(links.defaultInvite.keychainScope).toBe(true)
    expect(state.updates.some((u) => u.table === 'workspaces')).toBe(true)
  })

  it('rejects missing workspace in default invite row', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }], [])
    await expect(ws.listWorkspaceInviteLinks('ws-1', 'viewer')).rejects.toThrow('Workspace not found')
  })

  it('reuses default invite, scoped invite, and creates fresh codes', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'read', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceInviteUses', [])
    const reusedDefault = await ws.ensureWorkspaceInviteLink({
      workspaceId: 'ws-1',
      userId: 'user-1',
      scope: 'read',
      keychainScope: false,
    })
    expect(reusedDefault.reused).toBe(true)
    expect(reusedDefault.invite.kind).toBe('default')

    queue('workspaces', [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'write', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceScopedInvites', [
      {
        id: 'old',
        workspaceId: 'ws-1',
        code: 'old-code',
        label: null,
        accessScope: 'read',
        keychainScope: false,
        createdBy: 'x',
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        createdAt: 't1',
      },
      {
        id: 'match',
        workspaceId: 'ws-1',
        code: 'match-code',
        label: 'L',
        accessScope: 'read',
        keychainScope: false,
        createdBy: 'x',
        expiresAt: null,
        createdAt: 't2',
      },
    ])
    queue('workspaceInviteUses', [])
    const reusedScoped = await ws.ensureWorkspaceInviteLink({
      workspaceId: 'ws-1',
      userId: 'user-1',
      scope: 'read',
      keychainScope: false,
    })
    expect(reusedScoped.reused).toBe(true)
    expect(reusedScoped.invite).toMatchObject({ kind: 'scoped', id: 'match', label: 'L' })

    queue('workspaces', [{ keyScheme: 'pending' }], [], [])
    queue('workspaceScopedInvites', [{ id: 'collision' }], [])
    const created = await ws.ensureWorkspaceInviteLink({
      workspaceId: 'ws-1',
      userId: 'user-1',
      scope: 'admin',
      keychainScope: false,
      noReuse: true,
    })
    expect(created.reused).toBe(false)
    expect(created.invite).toMatchObject({
      kind: 'scoped',
      scope: 'admin',
      keychainScope: false,
      label: null,
      expiresAt: null,
      createdByYou: true,
    })
    expect(state.inserts.at(-1)).toMatchObject({
      table: 'workspaceScopedInvites',
      values: { createdBy: 'user-1', accessScope: 'admin' },
    })

    queue('workspaces', [{ keyScheme: 'pending' }], [])
    queue('workspaceScopedInvites', [])
    const labelled = await ws.ensureWorkspaceInviteLink({
      workspaceId: 'ws-1',
      userId: 'user-1',
      scope: 'write',
      keychainScope: false,
      label: ' VIP ',
      expiresAt: futureIso(),
      noReuse: true,
    })
    expect(labelled.invite).toMatchObject({ label: ' VIP ', kind: 'scoped' })
    expect((labelled.invite as any).expiresAt).toBeTruthy()

    queue('workspaces', [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'admin', keychainScope: false, expiresAt: null },
    ], [])
    queue('workspaceScopedInvites', [[], []])
    const createdAfterLookup = await ws.ensureWorkspaceInviteLink({
      workspaceId: 'ws-1',
      userId: 'user-1',
      scope: 'read',
      keychainScope: false,
    })
    expect(createdAfterLookup.reused).toBe(false)

    queue('workspaces', [{ keyScheme: 'pending' }], [{ keyScheme: 'wdek_v1' }], [])
    queue('workspaceKeys', [{ id: 'key-1' }])
    queue('workspaceScopedInvites', [])
    const keyed = await ws.ensureWorkspaceInviteLink({
      workspaceId: 'ws-1',
      userId: 'user-1',
      scope: 'write',
      keychainScope: true,
      noReuse: true,
    })
    expect(keyed.invite.keychainScope).toBe(true)
  })

  it('fails after exhausting invite code attempts', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }], [], [], [], [], [], [])
    queue('workspaceScopedInvites', [{ id: '1' }], [{ id: '2' }], [{ id: '3' }], [{ id: '4' }], [{ id: '5' }])
    await expect(
      ws.ensureWorkspaceInviteLink({
        workspaceId: 'ws-1',
        userId: 'user-1',
        scope: 'read',
        keychainScope: false,
        noReuse: true,
      }),
    ).rejects.toThrow('Could not allocate an invite code; try again')
  })

  it('updates default invite links with and without overrides', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'read', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceInviteUses', [])
    const defaults = await ws.updateWorkspaceInviteLink({
      workspaceId: 'ws-1',
      actorUserId: 'user-1',
      inviteId: 'default',
    })
    expect(defaults).toMatchObject({
      kind: 'default',
      code: 'def',
      scope: 'read',
      keychainScope: false,
      expiresAt: null,
    })
    expect(state.updates[0]).toMatchObject({
      table: 'workspaces',
      set: {
        inviteCode: 'def',
        inviteAccessScope: 'read',
        inviteKeychainScope: false,
        inviteExpiresAt: null,
      },
    })

    const overriddenAt = futureIso()
    queue('workspaces', [{ keyScheme: 'pending' }], [{ keyScheme: 'wdek_v1' }], [
      { name: 'Team', code: 'def', scope: 'read', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceKeys', [{ id: 'key-1' }])
    queue('workspaceInviteUses', [])
    const overridden = await ws.updateWorkspaceInviteLink({
      workspaceId: 'ws-1',
      actorUserId: 'user-1',
      inviteId: 'default',
      scope: 'admin',
      keychainScope: true,
      expiresAt: overriddenAt,
    })
    expect(overridden).toMatchObject({
      scope: 'admin',
      keychainScope: true,
      expiresAt: overriddenAt,
      createdByYou: false,
    })
  })

  it('updates scoped invite links and reports missing rows', async () => {
    queue('workspaces', [{ keyScheme: 'pending' }])
    state.updateReturning['workspaceScopedInvites'] = [
      [
        {
          id: 'inv-1',
          workspaceId: 'ws-1',
          code: 'c1',
          label: null,
          accessScope: 'read',
          keychainScope: false,
          createdBy: 'user-1',
          expiresAt: null,
          createdAt: 't1',
        },
      ],
    ]
    queue('workspaceInviteUses', [])
    const partial = await ws.updateWorkspaceInviteLink({
      workspaceId: 'ws-1',
      actorUserId: 'user-1',
      inviteId: 'inv-1',
    })
    expect(partial).toMatchObject({ kind: 'scoped', id: 'inv-1', createdByYou: true })
    expect(state.updates.at(-1)?.set).toHaveProperty('updatedAt')
    expect(state.updates.at(-1)?.set).not.toHaveProperty('accessScope')

    queue('workspaces', [{ keyScheme: 'pending' }])
    state.updateReturning['workspaceScopedInvites'] = [
      [
        {
          id: 'inv-1',
          workspaceId: 'ws-1',
          code: 'c1',
          label: 'Renamed',
          accessScope: 'admin',
          keychainScope: true,
          createdBy: 'other',
          expiresAt: futureIso(),
          createdAt: 't1',
        },
      ],
    ]
    queue('workspaceInviteUses', [])
    const full = await ws.updateWorkspaceInviteLink({
      workspaceId: 'ws-1',
      actorUserId: 'user-1',
      inviteId: 'inv-1',
      scope: 'admin',
      keychainScope: false,
      label: 'Renamed',
      expiresAt: null,
    })
    expect(full).toMatchObject({ label: 'Renamed', scope: 'admin', createdByYou: false })
    expect(state.updates.at(-1)?.set).toMatchObject({
      accessScope: 'admin',
      keychainScope: false,
      label: 'Renamed',
      expiresAt: null,
    })

    queue('workspaces', [{ keyScheme: 'pending' }])
    state.updateReturning['workspaceScopedInvites'] = [[]]
    await expect(
      ws.updateWorkspaceInviteLink({
        workspaceId: 'ws-1',
        actorUserId: 'user-1',
        inviteId: 'missing',
      }),
    ).rejects.toThrow('Invite not found or already revoked')
  })

  it('revokes scoped links and refuses default revocation', async () => {
    await expect(ws.revokeWorkspaceInviteLink('ws-1', 'default')).rejects.toThrow(
      'The default invite link cannot be revoked',
    )
    await expect(ws.revokeWorkspaceInviteLink('ws-1', 'inv-1')).resolves.toEqual({ id: 'inv-1' })
    expect(state.updates.at(-1)).toMatchObject({
      table: 'workspaceScopedInvites',
      set: { revokedAt: expect.any(String) },
    })
  })

  it('getWorkspaceInvite requires admin and returns the default invite', async () => {
    await expect((ws.getWorkspaceInvite as any)({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'Sign in to view an invite link',
    )
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect((ws.getWorkspaceInvite as any)({ data: { workspaceId: 'ws-1' } })).rejects.toThrow(
      'Only workspace admins can share an invite link',
    )

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'write', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceScopedInvites', [])
    queue('workspaceInviteUses', [])
    await expect((ws.getWorkspaceInvite as any)({ data: { workspaceId: 'ws-1' } })).resolves.toMatchObject({
      kind: 'default',
      code: 'def',
    })
  })

  it('getWorkspaceInvite upgrades personal workspace before checking admin', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [{ role: 'owner' }],
      [{ keyScheme: 'pending' }],
      [{ name: 'Mine', code: 'def', scope: 'read', keychainScope: false, expiresAt: null }],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()])
    queue('workspaceScopedInvites', [])
    queue('workspaceInviteUses', [])
    await expect((ws.getWorkspaceInvite as any)({ data: { workspaceId: 'user-1' } })).resolves.toMatchObject({
      code: 'def',
    })
  })

  it('listWorkspaceScopedInvites requires admin and returns scoped invites', async () => {
    await expect(
      (ws.listWorkspaceScopedInvites as any)({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('Sign in to manage scoped invites')
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.listWorkspaceScopedInvites as any)({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('Only workspace admins can manage scoped invites')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'read', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceScopedInvites', [
      {
        id: 'i1',
        workspaceId: 'ws-1',
        code: 'sc',
        label: null,
        accessScope: 'write',
        keychainScope: false,
        createdBy: 'user-1',
        expiresAt: null,
        createdAt: 't',
        keyScheme: 'wdek_v1',
      },
    ])
    queue('workspaceInviteUses', [])
    const result = await (ws.listWorkspaceScopedInvites as any)({
      data: { workspaceId: 'ws-1' },
    })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'i1', createdByYou: true })
  })

  it('listWorkspaceScopedInvites upgrades a personal workspace', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [])
    await expect(
      (ws.listWorkspaceScopedInvites as any)({ data: { workspaceId: 'user-1' } }),
    ).rejects.toThrow('Only workspace admins can manage scoped invites')
  })

  it('ensureWorkspaceInviteForPermissions validates input branches and auth', async () => {
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: { workspaceId: 'ws-1' },
      }),
    ).rejects.toThrow('Sign in to manage invite links')
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: {
          workspaceId: 'ws-1',
          scope: 'bogus',
          keychainScope: 'yes',
          label: null,
          expiresAt: null,
          expiresInDays: null,
        },
      }),
    ).rejects.toThrow('Sign in to manage invite links')
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: {
          workspaceId: 'ws-1',
          scope: 'admin',
          keychainScope: true,
          label: '  ',
          expiresAt: '   ',
          expiresInDays: 2,
        },
      }),
    ).rejects.toThrow('Sign in to manage invite links')
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: {
          workspaceId: 'ws-1',
          label: '  VIP  ',
          expiresAt: futureIso(),
          noReuse: true,
        },
      }),
    ).rejects.toThrow('Sign in to manage invite links')
  })

  it('ensureWorkspaceInviteForPermissions enforces admin, collaboration, key, expiry', async () => {
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: { workspaceId: 'ws-1' },
      }),
    ).rejects.toThrow('Only workspace admins can manage invite links')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'legacy' }])
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: { workspaceId: 'ws-1' },
      }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }])
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: { workspaceId: 'ws-1', keychainScope: true },
      }),
    ).rejects.toThrow('Initialize workspace keys before granting keychain access')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }])
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: { workspaceId: 'ws-1', expiresAt: 'not-a-date' },
      }),
    ).rejects.toThrow('Invite expiry must be a valid date')
  })

  it('ensureWorkspaceInviteForPermissions upgrades personal workspaces', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [])
    await expect(
      (ws.ensureWorkspaceInviteForPermissions as any)({
        data: { workspaceId: 'user-1' },
      }),
    ).rejects.toThrow('Only workspace admins can manage invite links')
  })

  it('ensureWorkspaceInviteForPermissions creates an invite', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }], [])
    queue('workspaceScopedInvites', [])
    const result = await (ws.ensureWorkspaceInviteForPermissions as any)({
      data: {
        workspaceId: 'ws-1',
        scope: 'write',
        keychainScope: false,
        label: '  Team  ',
        expiresInDays: 1,
        noReuse: true,
      },
    })
    expect(result.reused).toBe(false)
    expect(result.invite).toMatchObject({ kind: 'scoped', label: 'Team', scope: 'write' })
  })

  it('updateWorkspaceScopedInvite validates input branches and auth', async () => {
    for (const input of [
      { workspaceId: 'ws-1', id: 'inv-1' },
      { workspaceId: 'ws-1', id: 'inv-1', scope: 'bogus', keychainScope: true, label: null, expiresAt: null, expiresInDays: null },
      { workspaceId: 'ws-1', id: 'inv-1', scope: 'read', keychainScope: 'nope', label: '', expiresAt: '  ', expiresInDays: 1 },
      { workspaceId: 'ws-1', id: 'inv-1', scope: 'admin', keychainScope: false, label: 'L', expiresAt: futureIso() },
    ]) {
      await expect(
        (ws.updateWorkspaceScopedInvite as any)({ data: input }),
      ).rejects.toThrow('Sign in to update a scoped invite')
    }
  })

  it('updateWorkspaceScopedInvite enforces admin, collaboration, key, expiry', async () => {
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.updateWorkspaceScopedInvite as any)({
        data: { workspaceId: 'ws-1', id: 'inv-1' },
      }),
    ).rejects.toThrow('Only workspace admins can update scoped invites')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'legacy' }])
    await expect(
      (ws.updateWorkspaceScopedInvite as any)({
        data: { workspaceId: 'ws-1', id: 'inv-1' },
      }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }])
    await expect(
      (ws.updateWorkspaceScopedInvite as any)({
        data: { workspaceId: 'ws-1', id: 'inv-1', keychainScope: true },
      }),
    ).rejects.toThrow('Initialize workspace keys before granting keychain access')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }])
    await expect(
      (ws.updateWorkspaceScopedInvite as any)({
        data: { workspaceId: 'ws-1', id: 'inv-1', expiresInDays: 0 },
      }),
    ).rejects.toThrow('Invite validity must be a positive number of days')
  })

  it('updateWorkspaceScopedInvite upgrades personal workspaces', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [])
    await expect(
      (ws.updateWorkspaceScopedInvite as any)({
        data: { workspaceId: 'user-1', id: 'inv-1' },
      }),
    ).rejects.toThrow('Only workspace admins can update scoped invites')
  })

  it('updateWorkspaceScopedInvite updates a link and rejects the default id', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }])
    state.updateReturning['workspaceScopedInvites'] = [
      [
        {
          id: 'inv-1',
          workspaceId: 'ws-1',
          code: 'c1',
          label: 'L',
          accessScope: 'read',
          keychainScope: false,
          createdBy: 'user-1',
          expiresAt: null,
          createdAt: 't',
        },
      ],
    ]
    queue('workspaceInviteUses', [])
    const updated = await (ws.updateWorkspaceScopedInvite as any)({
      data: { workspaceId: 'ws-1', id: 'inv-1', scope: 'read', keychainScope: false, label: ' L ' },
    })
    expect(updated).toMatchObject({ kind: 'scoped', id: 'inv-1', label: 'L' })

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'read', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceInviteUses', [])
    await expect(
      (ws.updateWorkspaceScopedInvite as any)({
        data: { workspaceId: 'ws-1', id: 'default', scope: 'read' },
      }),
    ).rejects.toThrow('Invite not found or already revoked')
  })

  it('updateWorkspaceDefaultInvite validates input branches and auth', async () => {
    for (const input of [
      { workspaceId: 'ws-1' },
      { workspaceId: 'ws-1', scope: 'bogus', keychainScope: true, expiresAt: null, expiresInDays: null },
      { workspaceId: 'ws-1', scope: 'admin', keychainScope: 'x', expiresAt: '  ', expiresInDays: 2 },
      { workspaceId: 'ws-1', scope: 'read', keychainScope: false, expiresAt: futureIso() },
    ]) {
      await expect(
        (ws.updateWorkspaceDefaultInvite as any)({ data: input }),
      ).rejects.toThrow('Sign in to update the invite link')
    }
  })

  it('updateWorkspaceDefaultInvite enforces admin, collaboration, key, expiry', async () => {
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.updateWorkspaceDefaultInvite as any)({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow('Only workspace admins can update the invite link')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'legacy' }])
    await expect(
      (ws.updateWorkspaceDefaultInvite as any)({ data: { workspaceId: 'ws-1' } }),
    ).rejects.toThrow(ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE)

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }])
    await expect(
      (ws.updateWorkspaceDefaultInvite as any)({ data: { workspaceId: 'ws-1', keychainScope: true } }),
    ).rejects.toThrow('Initialize workspace keys before granting keychain access')

    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }])
    await expect(
      (ws.updateWorkspaceDefaultInvite as any)({
        data: { workspaceId: 'ws-1', expiresAt: new Date(Date.now() - 1000).toISOString() },
      }),
    ).rejects.toThrow('Invite expiry must be in the future')
  })

  it('updateWorkspaceDefaultInvite upgrades personal workspaces', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [])
    await expect(
      (ws.updateWorkspaceDefaultInvite as any)({ data: { workspaceId: 'user-1' } }),
    ).rejects.toThrow('Only workspace admins can update the invite link')
  })

  it('updateWorkspaceDefaultInvite updates the invite', async () => {
    signIn('user-1')
    queue('workspaces', [{ role: 'owner' }], [{ keyScheme: 'pending' }], [{ keyScheme: 'pending' }], [
      { name: 'Team', code: 'def', scope: 'read', keychainScope: false, expiresAt: null },
    ])
    queue('workspaceInviteUses', [])
    const updated = await (ws.updateWorkspaceDefaultInvite as any)({
      data: { workspaceId: 'ws-1', scope: 'admin', keychainScope: false, expiresInDays: 2 },
    })
    expect(updated).toMatchObject({ kind: 'default', scope: 'admin', keychainScope: false })
    expect(updated.expiresAt).toBeTruthy()
  })

  it('revokeWorkspaceScopedInvite validates auth/admin and revokes', async () => {
    await expect(
      (ws.revokeWorkspaceScopedInvite as any)({ data: { workspaceId: 'ws-1', id: 'inv-1' } }),
    ).rejects.toThrow('Sign in to revoke a scoped invite')
    signIn('user-1')
    queue('workspaces', [])
    queue('workspaceMembers', [])
    await expect(
      (ws.revokeWorkspaceScopedInvite as any)({ data: { workspaceId: 'ws-1', id: 'inv-1' } }),
    ).rejects.toThrow('Only workspace admins can revoke scoped invites')

    queue('workspaces', [{ role: 'owner' }])
    await expect(
      (ws.revokeWorkspaceScopedInvite as any)({ data: { workspaceId: 'ws-1', id: 'inv-1' } }),
    ).resolves.toEqual({ id: 'inv-1' })

    queue('workspaces', [{ role: 'owner' }])
    await expect(
      (ws.revokeWorkspaceScopedInvite as any)({ data: { workspaceId: 'ws-1', id: 'default' } }),
    ).rejects.toThrow('The default invite link cannot be revoked')
  })

  it('revokeWorkspaceScopedInvite upgrades personal workspaces', async () => {
    signIn('user-1')
    queue(
      'workspaces',
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [personalWorkspaceRow()],
      [],
    )
    queue('workspaceMembers', [personalMemberRow()], [personalMemberRow()], [])
    await expect(
      (ws.revokeWorkspaceScopedInvite as any)({ data: { workspaceId: 'user-1', id: 'inv-1' } }),
    ).rejects.toThrow('Only workspace admins can revoke scoped invites')
  })
})

describe('workspace invite resolution and join preview', () => {
  const scopedRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    code: 'scoped-code',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    workspaceId: 'ws-1',
    name: 'Scoped',
    description: 'desc',
    creatorId: 'creator',
    ownerId: 'owner',
    accessScope: 'read',
    keychainScope: true,
    keyScheme: 'wdek_v1',
    label: 'Label',
    ...overrides,
  })
  const defaultRow = (overrides: Record<string, unknown> = {}) => ({
    workspaceId: 'ws-1',
    code: 'default-code',
    expiresAt: null,
    name: 'Default',
    description: 'desc',
    creatorId: 'creator',
    ownerId: 'owner',
    accessScope: 'write',
    keychainScope: false,
    keyScheme: 'pending',
    ...overrides,
  })

  it('returns null for blank codes and missing or expired invites', async () => {
    await expect(
      (ws.getWorkspaceJoinPreview as any)({ data: { code: '   ' } }),
    ).resolves.toBeNull()

    queue('workspaceScopedInvites', [])
    queue('workspaces', [])
    await expect(
      (ws.getWorkspaceJoinPreview as any)({ data: { code: 'nope' } }),
    ).resolves.toBeNull()

    queue('workspaceScopedInvites', [
      scopedRow({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    ])
    await expect(
      (ws.getWorkspaceJoinPreview as any)({ data: { code: 'expired' } }),
    ).resolves.toBeNull()

    queue('workspaceScopedInvites', [])
    queue('workspaces', [
      defaultRow({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    ])
    await expect(
      (ws.getWorkspaceJoinPreview as any)({ data: { code: 'expired-default' } }),
    ).resolves.toBeNull()
  })

  it('previews anonymous default invites and records visitor upserts', async () => {
    signOut()
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [])
    queue('workspaces', [
      defaultRow({ description: null, keychainScope: null, keyScheme: 'legacy' }),
    ])
    const preview = await (ws.getWorkspaceJoinPreview as any)({ data: { code: ' code ' } })
    expect(preview).toEqual({
      workspaceId: 'ws-1',
      name: 'Default',
      description: '',
      signedIn: false,
      alreadyMember: false,
      isOwner: false,
      currentScope: null,
      currentKeychainScope: null,
      permissionsDiffer: false,
      scope: 'write',
      keychainScope: false,
      scoped: false,
      label: null,
      collaborationDisabled: true,
    })
    expect(state.inserts[0]).toMatchObject({
      table: 'workspaceInviteUses',
      values: { visitorKey: 'anon:ABCDEFGHIJKLMNOP', userId: null, viewCount: 1 },
    })
    expect(state.upserts[0].table).toBe('workspaceInviteUses')

    mocks.setCookie.mockClear()
    mocks.getCookie.mockReturnValueOnce('bad cookie value!')
    const previousNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      queue('workspaceScopedInvites', [])
      queue('workspaces', [defaultRow()])
      await (ws.getWorkspaceJoinPreview as any)({ data: { code: 'code' } })
    } finally {
      process.env.NODE_ENV = previousNodeEnv
    }
    expect(mocks.setCookie).toHaveBeenCalledWith(
      'kylrix_invite_visitor',
      expect.any(String),
      expect.objectContaining({ secure: true, httpOnly: true }),
    )
  })

  it('previews scoped legacy invites and signed-in non-members', async () => {
    signIn('user-1')
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [
      scopedRow({
        description: null,
        label: null,
        keyScheme: 'legacy',
        accessScope: 'bogus',
      }),
    ])
    queue('workspaceInviteUses', [[]])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    const preview = await (ws.getWorkspaceJoinPreview as any)({ data: { code: 'scoped-code' } })
    expect(preview).toMatchObject({
      signedIn: true,
      alreadyMember: false,
      scope: 'write',
      keychainScope: false,
      scoped: true,
      label: null,
      description: '',
      collaborationDisabled: true,
    })
  })

  it('handles invite use identity migrations and owner access', async () => {
    signIn('user-1')
    const cookie = 'ABCDEFGHIJKLMNOP'
    // anon row only, joinedAt preserved
    mocks.getCookie.mockReturnValueOnce(cookie)
    queue('workspaceScopedInvites', [scopedRow()])
    queue('workspaceInviteUses', [
      [
        {
          id: 'anon-1',
          visitorKey: `anon:${cookie}`,
          firstViewedAt: 'a',
          lastViewedAt: 'a',
          joinedAt: 'joined-earlier',
          viewCount: 1,
        },
      ],
    ])
    queue('workspaces', [[{ role: 'owner' }]])
    const ownerPreview = await (ws.getWorkspaceJoinPreview as any)({
      data: { code: 'scoped-code' },
    })
    expect(ownerPreview).toMatchObject({
      alreadyMember: true,
      isOwner: true,
      currentScope: 'admin',
      currentKeychainScope: true,
      permissionsDiffer: false,
    })
    expect(state.updates.find((u) => u.table === 'workspaceInviteUses')?.set).toMatchObject({
      visitorKey: 'user:user-1',
      joinedAt: 'joined-earlier',
      viewCount: 2,
    })

    // anon row only with null joinedAt
    state.updates = []
    mocks.getCookie.mockReturnValueOnce(cookie)
    queue('workspaceScopedInvites', [scopedRow()])
    queue('workspaceInviteUses', [
      [
        {
          id: 'anon-2',
          visitorKey: `anon:${cookie}`,
          firstViewedAt: 'a',
          lastViewedAt: 'a',
          joinedAt: null,
          viewCount: 0,
        },
      ],
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [
      [{ role: 'member', accessScope: 'write', keychainScope: false }],
    ])
    const memberPreview = await (ws.getWorkspaceJoinPreview as any)({
      data: { code: 'scoped-code' },
    })
    expect(memberPreview.permissionsDiffer).toBe(true)
    expect(state.updates.find((u) => u.table === 'workspaceInviteUses')?.set).toMatchObject({
      joinedAt: null,
    })

    // both anon and user rows -> merge, anon earlier, user joinedAt
    state.updates = []
    state.deletes = []
    mocks.getCookie.mockReturnValueOnce(cookie)
    queue('workspaceScopedInvites', [scopedRow()])
    queue('workspaceInviteUses', [
      [
        {
          id: 'anon-3',
          visitorKey: `anon:${cookie}`,
          firstViewedAt: '2026-01-01T00:00:00.000Z',
          lastViewedAt: 'a',
          joinedAt: 'anon-joined',
          viewCount: 2,
        },
        {
          id: 'user-3',
          visitorKey: 'user:user-1',
          firstViewedAt: '2026-02-01T00:00:00.000Z',
          lastViewedAt: 'b',
          joinedAt: 'user-joined',
          viewCount: 3,
        },
      ],
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [
      [{ role: 'member', accessScope: 'read', keychainScope: true }],
    ])
    const mergedPreview = await (ws.getWorkspaceJoinPreview as any)({
      data: { code: 'scoped-code' },
    })
    expect(mergedPreview.permissionsDiffer).toBe(false)
    expect(state.updates.find((u) => u.table === 'workspaceInviteUses')?.set).toMatchObject({
      firstViewedAt: '2026-01-01T00:00:00.000Z',
      joinedAt: 'user-joined',
      viewCount: 6,
    })
    expect(state.deletes.some((d) => d.table === 'workspaceInviteUses')).toBe(true)

    // both rows, anon later, user joinedAt null -> anon joinedAt fallback
    state.updates = []
    state.deletes = []
    mocks.getCookie.mockReturnValueOnce(cookie)
    queue('workspaceScopedInvites', [scopedRow()])
    queue('workspaceInviteUses', [
      [
        {
          id: 'anon-4',
          visitorKey: `anon:${cookie}`,
          firstViewedAt: '2026-03-01T00:00:00.000Z',
          lastViewedAt: 'a',
          joinedAt: 'anon-fallback',
          viewCount: 1,
        },
        {
          id: 'user-4',
          visitorKey: 'user:user-1',
          firstViewedAt: '2026-01-01T00:00:00.000Z',
          lastViewedAt: 'b',
          joinedAt: null,
          viewCount: 1,
        },
      ],
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [
      [{ role: 'member', accessScope: 'read', keychainScope: false }],
    ])
    await (ws.getWorkspaceJoinPreview as any)({ data: { code: 'scoped-code' } })
    expect(state.updates.find((u) => u.table === 'workspaceInviteUses')?.set).toMatchObject({
      firstViewedAt: '2026-01-01T00:00:00.000Z',
      joinedAt: 'anon-fallback',
      viewCount: 3,
    })

    // both rows with both joinedAt null
    state.updates = []
    state.deletes = []
    mocks.getCookie.mockReturnValueOnce(cookie)
    queue('workspaceScopedInvites', [scopedRow()])
    queue('workspaceInviteUses', [
      [
        {
          id: 'anon-5',
          visitorKey: `anon:${cookie}`,
          firstViewedAt: '2026-01-01T00:00:00.000Z',
          lastViewedAt: 'a',
          joinedAt: null,
          viewCount: 1,
        },
        {
          id: 'user-5',
          visitorKey: 'user:user-1',
          firstViewedAt: '2026-02-01T00:00:00.000Z',
          lastViewedAt: 'b',
          joinedAt: null,
          viewCount: 1,
        },
      ],
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[{ role: 'member', accessScope: 'read', keychainScope: true }]])
    await (ws.getWorkspaceJoinPreview as any)({ data: { code: 'scoped-code' } })
    expect(state.updates.find((u) => u.table === 'workspaceInviteUses')?.set).toMatchObject({
      joinedAt: null,
    })
  })

  it('resolves default invite fields with keychain gating and code fallback', async () => {
    signOut()
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [])
    queue('workspaces', [
      defaultRow({
        code: null,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        keychainScope: true,
        keyScheme: 'pending',
        accessScope: null,
      }),
    ])
    const preview = await (ws.getWorkspaceJoinPreview as any)({ data: { code: 'entered' } })
    expect(preview.keychainScope).toBe(false)
    expect(preview.scope).toBe('write')
    expect(state.inserts.at(-1)?.values.inviteCode).toBe('entered')

    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [
      scopedRow({ keychainScope: false, keyScheme: 'wdek_v1', expiresAt: null }),
    ])
    signIn('user-1')
    queue('workspaceInviteUses', [[]])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[{ role: 'member', accessScope: 'read', keychainScope: true }]])
    const scoped = await (ws.getWorkspaceJoinPreview as any)({ data: { code: 'c' } })
    expect(scoped).toMatchObject({ keychainScope: false, permissionsDiffer: true })
  })
})

describe('joinWorkspaceByCode', () => {
  const scopedInvite = (overrides: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    code: 'code',
    expiresAt: null,
    workspaceId: 'ws-1',
    name: 'Team',
    description: 'desc',
    creatorId: 'creator',
    ownerId: 'owner',
    accessScope: 'read',
    keychainScope: false,
    keyScheme: 'pending',
    label: null,
    ...overrides,
  })

  it('validates auth, code, invite validity, and legacy workspaces', async () => {
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })).rejects.toThrow(
      'Sign in to join this workspace',
    )
    signIn('user-1')
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: '   ' } })).rejects.toThrow(
      'This invite link is not valid',
    )

    queue('workspaceScopedInvites', [])
    queue('workspaces', [])
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })).rejects.toThrow(
      'This invite link is no longer valid',
    )

    queue('workspaceScopedInvites', [scopedInvite({ keyScheme: 'legacy' })])
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })).rejects.toThrow(
      ws.LEGACY_WORKSPACE_COLLABORATION_DISABLED_MESSAGE,
    )
  })

  it('returns early for workspace owners and records the view', async () => {
    signIn('user-1')
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [scopedInvite({ accessScope: 'admin' })])
    queue('workspaces', [[{ role: 'owner' }]])
    queue('workspaceInviteUses', [[]])
    const result = await (ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })
    expect(result).toEqual({
      workspaceId: 'ws-1',
      name: 'Team',
      joined: false,
      alreadyMember: true,
      permissionsUpdated: false,
      scope: 'admin',
      keychainScope: true,
    })
  })

  it('updates permissions for existing members, reporting whether they changed', async () => {
    signIn('user-1')
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [scopedInvite()])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[{ role: 'member', accessScope: 'write', keychainScope: false }]])
    queue('workspaces', [[{ keyScheme: 'pending' }]])
    queue('workspaceKeyEnvelopes', [[]])
    queue('workspaceInviteUses', [[]])
    const changed = await (ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })
    expect(changed).toMatchObject({
      joined: false,
      alreadyMember: true,
      permissionsUpdated: true,
      scope: 'read',
      keychainScope: false,
    })

    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [scopedInvite()])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[{ role: 'member', accessScope: 'read', keychainScope: false }]])
    queue('workspaces', [[{ keyScheme: 'pending' }]])
    queue('workspaceKeyEnvelopes', [[]])
    queue('workspaceInviteUses', [[]])
    const unchanged = await (ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })
    expect(unchanged.permissionsUpdated).toBe(false)
  })

  it('adds new members with admin roles and notifies the owner', async () => {
    signIn('user-1')
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [
      scopedInvite({ accessScope: 'admin', keychainScope: true, keyScheme: 'wdek_v1' }),
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    queue('workspaceInviteUses', [[]])
    const result = await (ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })
    expect(result).toEqual({
      workspaceId: 'ws-1',
      name: 'Team',
      joined: true,
      alreadyMember: false,
      permissionsUpdated: false,
      scope: 'admin',
      keychainScope: true,
    })
    expect(state.inserts.find((i) => i.table === 'workspaceMembers')?.values).toMatchObject({
      role: 'admin',
      accessScope: 'admin',
      keychainScope: true,
    })
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('owner', 'ws-1')
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'owner', type: 'workspace' }),
    )
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ joined: true }) }),
    )
    const useInsert = state.inserts.find((i) => i.table === 'workspaceInviteUses')
    expect(useInsert?.values.joinedAt).toEqual(expect.any(String))
  })

  it('falls back to creator and skips self notifications and swallows errors', async () => {
    signIn('user-1')
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [scopedInvite({ ownerId: null })])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    queue('workspaceInviteUses', [[]])
    await (ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })
    expect(mocks.assertWorkspaceMemberCapacity).toHaveBeenCalledWith('creator', 'ws-1')
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'creator' }),
    )

    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    mocks.createNotification.mockReset()
    queue('workspaceScopedInvites', [scopedInvite({ ownerId: 'user-1' })])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    queue('workspaceInviteUses', [[]])
    await (ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })
    expect(mocks.createNotification).not.toHaveBeenCalled()

    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    mocks.createNotification.mockRejectedValueOnce(new Error('notify failed'))
    queue('workspaceScopedInvites', [scopedInvite()])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    queue('workspaceInviteUses', [[]])
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })).resolves.toMatchObject({
      joined: true,
    })

    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [
      scopedInvite({ ownerId: null, creatorId: '' }),
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    queue('workspaceInviteUses', [[]])
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: 'code' } })).resolves.toMatchObject({
      joined: true,
    })
  })

  it('records use through default invite resolution when joining', async () => {
    signIn('user-1')
    mocks.getCookie.mockReturnValueOnce('ABCDEFGHIJKLMNOP')
    queue('workspaceScopedInvites', [])
    queue('workspaces', [
      {
        workspaceId: 'ws-2',
        code: 'default',
        expiresAt: null,
        name: 'Default',
        description: null,
        creatorId: 'creator',
        ownerId: null,
        accessScope: 'write',
        keychainScope: false,
        keyScheme: 'pending',
      },
    ])
    queue('workspaces', [[]])
    queue('workspaceMembers', [[]])
    queue('workspaceInviteUses', [[]])
    await expect((ws.joinWorkspaceByCode as any)({ data: { code: 'default' } })).resolves.toMatchObject({
      workspaceId: 'ws-2',
      joined: true,
    })
  })
})

describe('updateWorkspace', () => {
  it('validates auth and optional input branches', async () => {
    await expect((ws.updateWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Sign in to update a workspace',
    )
  })

  it('requires ownership and non-empty names', async () => {
    signIn('user-1')
    queue('workspaces', [])
    await expect(
      (ws.updateWorkspace as any)({ data: { id: 'ws-1', name: 'New' } }),
    ).rejects.toThrow('Only the workspace owner can change its details')

    queue('workspaces', [[{ id: 'ws-1' }]])
    await expect(
      (ws.updateWorkspace as any)({ data: { id: 'ws-1', name: '   ' } }),
    ).rejects.toThrow('Give the workspace a name')
  })

  it('updates name and description and broadcasts', async () => {
    signIn('user-1')
    queue('workspaces', [[{ id: 'ws-1' }]])
    await expect(
      (ws.updateWorkspace as any)({
        data: { id: 'ws-1', name: '  New  ', description: '  Desc  ' },
      }),
    ).resolves.toEqual({ id: 'ws-1' })
    expect(state.updates[0]).toMatchObject({
      table: 'workspaces',
      set: { name: 'New', description: 'Desc' },
    })
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ name: 'New', description: 'Desc' }),
      }),
    )
  })

  it('updates only timestamps when no fields are provided', async () => {
    signIn('user-1')
    queue('workspaces', [[{ id: 'ws-1' }]])
    await (ws.updateWorkspace as any)({ data: { id: 'ws-1' } })
    expect(state.updates[0].set).not.toHaveProperty('name')
    expect(state.updates[0].set).toHaveProperty('updatedAt')
    const payload = mocks.broadcastRealtimeEvent.mock.calls.at(-1)?.[0].payload
    expect(payload).not.toHaveProperty('name')
    expect(payload).not.toHaveProperty('description')
  })

  it('upgrades personal workspaces before ownership checks', async () => {
    signIn('user-1')
    queue('workspaces', [personalWorkspaceRow()], [[{ id: 'user-1' }]])
    queue('workspaceMembers', [personalMemberRow()])
    await (ws.updateWorkspace as any)({ data: { id: 'user-1', name: 'Renamed' } })
    expect(state.updates[0].set.name).toBe('Renamed')
  })
})

describe('deleteWorkspace', () => {
  it('validates auth, personal workspace, and ownership', async () => {
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Sign in to delete a workspace',
    )
    signIn('user-1')
    await expect((ws.deleteWorkspace as any)({ data: { id: 'user-1' } })).rejects.toThrow(
      'Your personal workspace cannot be deleted',
    )
    queue('workspaces', [])
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Only the workspace owner can delete it',
    )
  })

  it('deletes workspace rows, invite data, members, and linked collaborators', async () => {
    signIn('user-1')
    queue('workspaces', [{ id: 'ws-1' }], [{ creatorId: 'user-1', ownerId: null }])
    queue('workspaceMembers', [{ userId: 'user-1' }])
    queue('workspaceObjects', [[{ entityId: 'obj-1' }]], [[{ entityId: 'obj-1' }]])
    queue('workspaceKeyEnvelopes', [[], []])
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).resolves.toEqual({
      id: 'ws-1',
    })
    const deletedTables = state.deletes.map((d) => d.table)
    expect(deletedTables).toEqual([
      'workspaceInviteUses',
      'workspaceScopedInvites',
      'workspaceMembers',
      'collaborators',
      'collaborators',
      'workspaceObjects',
      'workspaces',
    ])
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete', payload: { id: 'ws-1', workspaceId: 'ws-1', deleted: true } }),
    )
  })

  it('adds the actor to recipients and retires keys after envelope revocation', async () => {
    signIn('user-1')
    queue('workspaces', [{ id: 'ws-1' }], [{ creatorId: 'creator', ownerId: null }])
    queue('workspaceMembers', [])
    queue('workspaceObjects', [{ entityId: 'obj-1' }], [{ entityId: 'obj-1' }])
    queue('workspaceKeyEnvelopes', [{ id: 'env-1' }], [])
    await (ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })
    const call = mocks.broadcastRealtimeEvent.mock.calls[0][0]
    expect(call.recipientIds).toEqual(expect.arrayContaining(['creator', 'user-1']))
    expect(state.updates.some((u) => u.table === 'workspaceKeys')).toBe(true)
  })

  it('reports failures if recipient lookup rejects', async () => {
    signIn('user-1')
    queue('workspaces', [{ id: 'ws-1' }], mocks.reject(new Error('boo')))
    queue('workspaceMembers', mocks.reject(new Error('boo')))
    queue('workspaceObjects', [], [])
    queue('workspaceKeyEnvelopes', [])
    await expect((ws.deleteWorkspace as any)({ data: { id: 'ws-1' } })).resolves.toEqual({
      id: 'ws-1',
    })
  })
})

describe('leaveWorkspace', () => {
  it('validates auth and owner status', async () => {
    await expect((ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Sign in to leave a workspace',
    )
    signIn('user-1')
    queue('workspaces', [[{ id: 'ws-1' }]])
    await expect((ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })).rejects.toThrow(
      'Owners must delete the workspace instead of leaving it',
    )
  })

  it('removes membership, cleans up, and broadcasts leave', async () => {
    signIn('user-1')
    queue('workspaces', [], [{ creatorId: 'owner', ownerId: 'owner' }])
    queue('workspaceMembers', [[{ userId: 'owner' }]])
    queue('workspaceObjects', [[{ entityId: 'obj-1' }]])
    queue('workspaceKeyEnvelopes', [[{ id: 'env-1' }], []])
    await expect((ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })).resolves.toEqual({
      id: 'ws-1',
    })
    expect(state.deletes.some((d) => d.table === 'workspaceMembers')).toBe(true)
    expect(state.updates.some((u) => u.table === 'workspaceKeys')).toBe(true)
    expect(mocks.broadcastRealtimeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientIds: expect.arrayContaining(['owner', 'user-1']),
        payload: expect.objectContaining({ removed: true, left: true }),
      }),
    )
  })

  it('does not duplicate actor in recipients', async () => {
    signIn('user-1')
    queue('workspaces', [], [{ creatorId: 'other', ownerId: null }])
    queue('workspaceMembers', [[{ userId: 'user-1' }, { userId: 'other' }]])
    queue('workspaceObjects', [])
    queue('workspaceKeyEnvelopes', [[], []])
    await (ws.leaveWorkspace as any)({ data: { id: 'ws-1' } })
    const call = mocks.broadcastRealtimeEvent.mock.calls[0][0]
    expect(call.recipientIds.filter((id: string) => id === 'user-1')).toHaveLength(1)
  })
})
