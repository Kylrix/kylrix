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
    await expect(ws.canAccessPersonalWorkspaceEntity('', 'u', 'read')).resolves.toBe(false)
    await expect(ws.canAccessPersonalWorkspaceEntity('u', '', 'read')).resolves.toBe(false)
    await expect(ws.canAccessPersonalWorkspaceEntity('u', 'u', 'read')).resolves.toBe(true)
    await expect(ws.canAccessPersonalWorkspaceEntity('u', 'v', 'read')).resolves.toBe(false)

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
