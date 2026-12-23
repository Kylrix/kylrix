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
  }

  const resolveEntry = (entry: unknown) => {
    if (entry && typeof entry === 'object' && '__reject' in entry) {
      return Promise.reject((entry as { __reject: unknown }).__reject)
    }
    if (Array.isArray(entry) && entry.length === 1 && entry[0] && typeof entry[0] === 'object' && '__reject' in entry[0]) {
      return Promise.reject((entry[0] as { __reject: unknown }).__reject)
    }
    return Promise.resolve(entry)
  }

  const createSelect = () => {
    const tableName = { value: 'unknown' }
    const chain: Record<string, any> = {
      from(tableRef: any) {
        tableName.value = tableRef?.__table ?? 'unknown'
        return chain
      },
      where() {
        return chain
      },
      limit() {
        return chain
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).then(resolve, reject)
      },
      catch(onRejected: (reason: unknown) => unknown) {
        const queue = state.tables[tableName.value]
        const entry = queue && queue.length > 0 ? queue.shift() : []
        return resolveEntry(entry).catch(onRejected)
      },
    }
    return chain
  }

  const reject = (error: unknown) => ({ __reject: error })

  return {
    state,
    createSelect,
    reject,
    getRequestHeaders: vi.fn(() => new Headers()),
    and: vi.fn((...items: unknown[]) => ({ op: 'and', items })),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    inArray: vi.fn((left: unknown, right: unknown) => ({ op: 'inArray', left, right })),
    or: vi.fn((...items: unknown[]) => ({ op: 'or', items })),
    schema: {
      agenticSessions: table('agenticSessions'),
      collaborators: table('collaborators'),
      events: table('events'),
      forms: table('forms'),
      goals: table('goals'),
      ideas: table('ideas'),
      totpSecrets: table('totpSecrets'),
      vaultItems: table('vaultItems'),
      workflows: table('workflows'),
      workspaceMembers: table('workspaceMembers'),
      workspaceObjects: table('workspaceObjects'),
      workspaces: table('workspaces'),
    },
    authApi: { getSession: vi.fn() },
    ensureWorkspaceInviteSchema: vi.fn(),
    getOwnedToken: vi.fn(),
    isGrantActive: vi.fn(),
    listTokensForUser: vi.fn(),
    mintScopedTokenForUser: vi.fn(),
    revokeTokenForUser: vi.fn(),
    updateCollaboratorGrantForUser: vi.fn(),
    recordAuditEvent: vi.fn(),
    assertProFeature: vi.fn(),
    resolveUserPlanContext: vi.fn(),
    getWorkspaceAccess: vi.fn(),
  }
})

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
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  inArray: mocks.inArray,
  or: mocks.or,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.authApi.getSession } },
}))
vi.mock('./db/client', () => ({
  db: {
    select: vi.fn(() => mocks.createSelect()),
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/migrate-workspaces', () => ({
  ensureWorkspaceInviteSchema: mocks.ensureWorkspaceInviteSchema,
}))
vi.mock('./pats', () => ({
  getOwnedToken: mocks.getOwnedToken,
  isGrantActive: mocks.isGrantActive,
  listTokensForUser: mocks.listTokensForUser,
  mintScopedTokenForUser: mocks.mintScopedTokenForUser,
  revokeTokenForUser: mocks.revokeTokenForUser,
  updateCollaboratorGrantForUser: mocks.updateCollaboratorGrantForUser,
}))
vi.mock('./audit', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
}))
vi.mock('./billing/entitlements', () => ({
  assertProFeature: mocks.assertProFeature,
  resolveUserPlanContext: mocks.resolveUserPlanContext,
}))
vi.mock('./workspaces', () => ({
  getWorkspaceAccess: mocks.getWorkspaceAccess,
}))

import {
  AccessError,
  apiCreateCollaboratorToken,
  apiGetCollaboratorToken,
  apiListCollaboratorObjects,
  apiListCollaboratorTokens,
  apiRevokeCollaboratorToken,
  apiUpdateCollaboratorToken,
  assertBoundMcpTool,
  assertBoundTokenRequest,
  assertResourceAccess,
  canonicalCollaboratorType,
  collaboratorAccess,
  createCollaboratorToken,
  isBoundCollaboratorToken,
  loadCollabResource,
  listCollaboratorObjects,
  listCollaboratorTokens,
  listCollaboratorTokensForObject,
  normalizeCollaboratorPermission,
  normalizeTokenPermission,
  recordVaultPruneAudit,
  resolveResourceAccess,
  revokeCollaboratorToken,
  resolveUserResourceAccess,
  updateCollaboratorToken,
  userResourcePermission,
} from './access'
import type { AccessDecision, CollabResource } from './access'
import type { BearerAuth, TokenGrantView, TokenView } from './pats'

function queue(tableName: string, ...batches: unknown[][]) {
  const existing = mocks.state.tables[tableName] ?? []
  existing.push(...batches)
  mocks.state.tables[tableName] = existing
}

function grant(overrides: Partial<TokenGrantView> = {}): TokenGrantView {
  return {
    id: 'grant-1',
    tokenId: 'tok-1',
    resourceType: 'note',
    resourceId: 'note-1',
    resources: [{ resourceType: 'note', resourceId: 'note-1' }],
    permission: 'editor',
    createdAt: '2026-01-01T00:00:00.000Z',
    expiresAt: null,
    revokedAt: null,
    ...overrides,
  }
}

function token(overrides: Partial<TokenView> = {}): TokenView {
  return {
    id: 'tok-1',
    name: 'Scoped key',
    prefix: 'kyl_ct_',
    category: 'collaborator_token',
    agentId: null,
    workspaceId: null,
    scopes: ['notes:read'],
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    grant: grant(),
    firstPartyClient: null,
    ...overrides,
  }
}

function actor(overrides: Partial<BearerAuth> = {}): BearerAuth {
  return {
    userId: 'user-1',
    scopes: [],
    tokenId: 'tok-1',
    category: 'collaborator_token',
    grant: grant(),
    ...overrides,
  }
}

function resource(overrides: Partial<CollabResource> = {}): CollabResource {
  return { type: 'note', ownerId: 'owner-1', title: 'Idea', ...overrides }
}

function decision(overrides: Partial<AccessDecision> = {}): AccessDecision {
  return {
    permission: 'admin',
    bound: true,
    allowed: true,
    canRead: true,
    canWrite: true,
    canManage: true,
    resource: resource(),
    ...overrides,
  }
}

async function signInAs(userId = 'user-1') {
  mocks.authApi.getSession.mockResolvedValue({ user: { id: userId } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.tables = {}
  mocks.getRequestHeaders.mockReturnValue(new Headers())
  mocks.ensureWorkspaceInviteSchema.mockReset().mockResolvedValue(undefined)
  mocks.getOwnedToken.mockReset().mockResolvedValue(null)
  mocks.isGrantActive.mockReset().mockReturnValue(true)
  mocks.listTokensForUser.mockReset().mockResolvedValue([])
  mocks.mintScopedTokenForUser.mockReset().mockResolvedValue({
    token: 'kyl_ct_new',
    view: token(),
  })
  mocks.revokeTokenForUser.mockReset().mockResolvedValue({ ok: true })
  mocks.updateCollaboratorGrantForUser.mockReset().mockResolvedValue(token())
  mocks.recordAuditEvent.mockReset().mockResolvedValue(undefined)
  mocks.assertProFeature.mockReset().mockReturnValue(undefined)
  mocks.resolveUserPlanContext.mockReset().mockResolvedValue({ plan: 'pro' })
  mocks.getWorkspaceAccess.mockReset().mockResolvedValue(null)
  mocks.authApi.getSession.mockReset()
})

describe('permission normalization helpers', () => {
  it('exposes AccessError status and optional code', () => {
    const plain = new AccessError(400, 'bad')
    expect(plain).toMatchObject({ message: 'bad', status: 400, code: undefined })
    const coded = new AccessError(403, 'nope', 'forbidden')
    expect(coded).toMatchObject({ status: 403, code: 'forbidden' })
  })

  it('canonicalizes resource type aliases', () => {
    expect(canonicalCollaboratorType(' Idea ')).toBe('note')
    expect(canonicalCollaboratorType('task')).toBe('goal')
    expect(canonicalCollaboratorType('secret')).toBe('vault')
    expect(canonicalCollaboratorType('credential')).toBe('vault')
    expect(canonicalCollaboratorType('project')).toBe('workspace')
    expect(canonicalCollaboratorType('workflow')).toBe('flow')
    expect(canonicalCollaboratorType('agentsession')).toBe('agent_session')
    expect(canonicalCollaboratorType('session')).toBe('agent_session')
    expect(canonicalCollaboratorType('Custom')).toBe('custom')
    expect(canonicalCollaboratorType('')).toBe('')
  })

  it('normalizes collaborator and token permissions', () => {
    expect(normalizeCollaboratorPermission('read')).toBe('viewer')
    expect(normalizeCollaboratorPermission(' VIEWER ')).toBe('viewer')
    expect(normalizeCollaboratorPermission('view')).toBe('viewer')
    expect(normalizeCollaboratorPermission('readonly')).toBe('viewer')
    expect(normalizeCollaboratorPermission('admin')).toBe('admin')
    expect(normalizeCollaboratorPermission('manage')).toBe('admin')
    expect(normalizeCollaboratorPermission('owner')).toBe('admin')
    expect(normalizeCollaboratorPermission('anything')).toBe('editor')
    expect(normalizeCollaboratorPermission(null)).toBe('editor')

    expect(normalizeTokenPermission('admin')).toBe('admin')
    expect(normalizeTokenPermission('manage')).toBe('admin')
    expect(normalizeTokenPermission('owner')).toBe('admin')
    expect(normalizeTokenPermission('editor')).toBe('editor')
    expect(normalizeTokenPermission('write')).toBe('editor')
    expect(normalizeTokenPermission('edit')).toBe('editor')
    expect(normalizeTokenPermission('readwrite')).toBe('editor')
    expect(normalizeTokenPermission(undefined)).toBe('viewer')
    expect(normalizeTokenPermission('')).toBe('viewer')
    expect(normalizeTokenPermission('viewer')).toBe('viewer')
    expect(normalizeTokenPermission('read')).toBe('viewer')
    expect(normalizeTokenPermission('view')).toBe('viewer')
    expect(normalizeTokenPermission('readonly')).toBe('viewer')
    expect(() => normalizeTokenPermission('superuser')).toThrow(AccessError)
  })
})

describe('loadCollabResource', () => {
  it('returns null for empty ids and supports every resource type', async () => {
    expect(await loadCollabResource('note', '')).toBeNull()

    queue('ideas', [{ ownerId: 'u1', title: 'Idea', workspaceId: 'ws-1' }])
    queue('goals', [{ ownerId: 'u2', title: 'Goal', workspaceId: null }])
    queue('events', [{ ownerId: 'u3', title: 'Event', workspaceId: 'ws-2' }])
    queue('forms', [{ ownerId: 'u4', title: 'Form', workspaceId: null }])
    queue('vaultItems', [{ ownerId: 'u5', title: 'Secret', workspaceId: 'ws-3' }])
    queue('totpSecrets', [{ ownerId: 'u6', title: 'Acct' }])
    queue('workspaceObjects', [{ workspaceId: 'ws-4' }])
    queue('workspaces', [{ ownerId: 'owner-ws', creatorId: 'creator-ws', title: 'WS' }])
    queue('workflows', [{ id: 'wf-row', ownerId: null, title: 'Flow', workflowId: 'wf-id', metadata: JSON.stringify({ workspaceId: ' ws-5 ' }) }])
    queue('workspaceObjects', [{ workspaceId: 'ws-6' }])
    queue('agenticSessions', [{ ownerId: 'u7', title: null, workspaceId: null }])

    expect(await loadCollabResource('idea', 'n1')).toEqual({
      type: 'note',
      ownerId: 'u1',
      title: 'Idea',
      workspaceIds: ['ws-1'],
    })
    expect(await loadCollabResource('task', 'g1')).toEqual({
      type: 'goal',
      ownerId: 'u2',
      title: 'Goal',
      workspaceIds: undefined,
    })
    expect(await loadCollabResource('event', 'e1')).toEqual({
      type: 'event',
      ownerId: 'u3',
      title: 'Event',
      workspaceIds: ['ws-2'],
    })
    expect(await loadCollabResource('form', 'f1')).toEqual({
      type: 'form',
      ownerId: 'u4',
      title: 'Form',
      workspaceIds: undefined,
    })
    expect(await loadCollabResource('secret', 'v1')).toEqual({
      type: 'vault',
      ownerId: 'u5',
      title: 'Secret',
      workspaceIds: ['ws-3'],
    })
    expect(await loadCollabResource('totp', 't1')).toEqual({
      type: 'totp',
      ownerId: 'u6',
      title: 'Acct',
      workspaceIds: ['ws-4'],
    })
    expect(await loadCollabResource('workspace', 'ws-1')).toEqual({
      type: 'workspace',
      ownerId: 'owner-ws',
      title: 'WS',
    })
    expect(await loadCollabResource('workflow', 'wf-id')).toEqual({
      type: 'flow',
      ownerId: '',
      title: 'Flow',
      canonicalId: 'wf-id',
      workspaceIds: ['ws-5', 'ws-6'],
    })
    expect(await loadCollabResource('session', 's1')).toEqual({
      type: 'agent_session',
      ownerId: 'u7',
      title: '',
      workspaceIds: undefined,
    })

    queue('goals', [{ ownerId: 'u2', title: 'Goal 2', workspaceId: 'ws-g' }])
    queue('events', [{ ownerId: 'u3', title: 'Event 2', workspaceId: null }])
    queue('forms', [{ ownerId: 'u4', title: 'Form 2', workspaceId: 'ws-f' }])
    queue('vaultItems', [{ ownerId: 'u5', title: 'Secret 2', workspaceId: null }])
    queue('agenticSessions', [{ ownerId: 'u7', title: 'Session 2', workspaceId: 'ws-s' }])
    expect((await loadCollabResource('goal', 'g2'))?.workspaceIds).toEqual(['ws-g'])
    expect((await loadCollabResource('event', 'e2'))?.workspaceIds).toBeUndefined()
    expect((await loadCollabResource('form', 'f2'))?.workspaceIds).toEqual(['ws-f'])
    expect((await loadCollabResource('vault', 'v2'))?.workspaceIds).toBeUndefined()
    expect((await loadCollabResource('agent_session', 's2'))?.workspaceIds).toEqual(['ws-s'])
  })

  it('falls back across missing rows, metadata variants, and malformed data', async () => {
    queue(
      'ideas', [], [], [], [],
    )
    expect(await loadCollabResource('note', 'missing')).toBeNull()
    queue('goals', [])
    expect(await loadCollabResource('goal', 'missing')).toBeNull()
    queue('events', [])
    expect(await loadCollabResource('event', 'missing')).toBeNull()
    queue('forms', [])
    expect(await loadCollabResource('form', 'missing')).toBeNull()
    queue('vaultItems', [])
    expect(await loadCollabResource('vault', 'missing')).toBeNull()
    queue('totpSecrets', [])
    expect(await loadCollabResource('totp', 'missing')).toBeNull()
    queue('workspaces', [])
    expect(await loadCollabResource('workspace', 'missing')).toBeNull()
    queue('workflows', [])
    expect(await loadCollabResource('flow', 'missing')).toBeNull()
    queue('agenticSessions', [])
    expect(await loadCollabResource('agent_session', 'missing')).toBeNull()
    expect(await loadCollabResource('unknown', 'x')).toBeNull()

    queue(
      'workspaces',
      [{ ownerId: null, creatorId: 'creator-ws', title: 'Creator WS' }],
    )
    expect(await loadCollabResource('workspace', 'w')).toEqual({
      type: 'workspace',
      ownerId: 'creator-ws',
      title: 'Creator WS',
    })

    queue('workflows', [
      { id: 'wf-1', ownerId: 'u1', title: 'Project meta', workflowId: 'wid-1', metadata: JSON.stringify({ projectId: ' p1 ' }) },
    ])
    queue('workspaceObjects', [])
    expect(await loadCollabResource('flow', 'wf-1')).toEqual({
      type: 'flow',
      ownerId: 'u1',
      title: 'Project meta',
      canonicalId: 'wid-1',
      workspaceIds: ['p1'],
    })

    queue('workflows', [
      { id: 'wf-2', ownerId: 'u1', title: 'Bad meta', workflowId: null, metadata: '{bad' },
    ])
    queue('workspaceObjects', [])
    expect(await loadCollabResource('flow', 'wf-2')).toEqual({
      type: 'flow',
      ownerId: 'u1',
      title: 'Bad meta',
      canonicalId: null,
      workspaceIds: undefined,
    })

    queue('workflows', [
      { id: 'wf-3', ownerId: 'u1', title: 'Null meta', workflowId: 'wid-3', metadata: null },
    ])
    queue('workspaceObjects', [])
    expect(await loadCollabResource('flow', 'wf-3')?.workspaceIds).toBeUndefined()
  })

  it('swallows database failures', async () => {
    queue('ideas', [mocks.reject(new Error('db down'))])
    expect(await loadCollabResource('note', 'n1')).toBeNull()
  })
})

describe('userResourcePermission', () => {
  it('handles workspace owners, members, and fallback collaborator rows', async () => {
    expect(await userResourcePermission('', resource(), 'r1')).toBeNull()

    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'user-1' }), 'ws-1'),
    ).toBe('admin')

    queue('workspaceMembers', [{ role: 'member', accessScope: 'read' }])
    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'other' }), 'ws-1'),
    ).toBe('viewer')

    queue('workspaceMembers', [{ role: 'owner', accessScope: 'read' }])
    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'other' }), 'ws-1'),
    ).toBe('admin')

    queue('workspaceMembers', [{ role: 'member', accessScope: 'admin' }])
    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'other' }), 'ws-1'),
    ).toBe('admin')

    queue('workspaceMembers', [{ role: 'member', accessScope: 'write' }])
    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'other' }), 'ws-1'),
    ).toBe('editor')

    queue('workspaceMembers', [{ role: 'member', accessScope: 'other' }])
    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'other' }), 'ws-1'),
    ).toBe('editor')

    queue('workspaceMembers', [])
    queue('collaborators', [
      { resourceType: 'workspace', permission: 'write', status: 'accepted', accepted: true, expiresAt: null },
    ])
    expect(
      await userResourcePermission('user-1', resource({ type: 'workspace', ownerId: 'other' }), 'ws-1'),
    ).toBe('editor')
  })

  it('resolves linked workspace membership and picks the highest permission', async () => {
    queue('workspaceMembers', [{ role: 'member', accessScope: 'read' }])
    queue('workspaces', [])
    expect(
      await userResourcePermission('user-1', resource({ workspaceIds: ['ws-1'] }), 'note-1'),
    ).toBe('viewer')

    queue('workspaceMembers', [
      { role: 'member', accessScope: 'read' },
      { role: 'member', accessScope: 'write' },
    ])
    queue('workspaces', [])
    expect(
      await userResourcePermission('user-1', resource({ workspaceIds: ['ws-1', 'ws-2'] }), 'note-1'),
    ).toBe('editor')

    queue('workspaceMembers', [{ role: 'owner', accessScope: 'read' }])
    queue('workspaces', [{ id: 'ws-1' }])
    expect(
      await userResourcePermission('user-1', resource({ workspaceIds: ['ws-1'] }), 'note-1'),
    ).toBe('admin')

    queue('workspaceMembers', [])
    queue('workspaces', [])
    expect(
      await userResourcePermission('user-1', resource({ workspaceIds: ['ws-1'] }), 'note-1'),
    ).toBeNull()

    queue('workspaceMembers', [])
    queue('workspaces', [])
    expect(
      await userResourcePermission('user-1', resource({ workspaceIds: ['ws-1'] }), 'note-1'),
    ).toBeNull()
  })

  it('resolves personal access and collaborator rows with activity checks', async () => {
    expect(
      await userResourcePermission('user-1', resource({ ownerId: 'user-1' }), 'note-1'),
    ).toBe('admin')

    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'member', scope: 'read' })
    expect(
      await userResourcePermission('user-1', resource({ ownerId: 'other' }), 'note-1'),
    ).toBe('viewer')

    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'owner', scope: 'write' })
    expect(
      await userResourcePermission('user-1', resource({ ownerId: 'other' }), 'note-1'),
    ).toBe('admin')

    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'member', scope: 'write' })
    expect(
      await userResourcePermission('user-1', resource({ ownerId: 'other' }), 'note-1'),
    ).toBe('editor')

    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'member', scope: null })
    expect(
      await userResourcePermission('user-1', resource({ ownerId: 'other' }), 'note-1'),
    ).toBe('editor')

    mocks.getWorkspaceAccess.mockResolvedValueOnce(null)
    queue('collaborators', [])
    expect(
      await userResourcePermission('user-1', resource({ ownerId: 'other' }), 'note-1'),
    ).toBeNull()

    queue('collaborators', [])
    expect(
      await userResourcePermission('user-1', resource({ ownerId: '' }), 'note-1'),
    ).toBeNull()

    queue('collaborators', [
      { resourceType: 'goal', permission: 'admin', status: 'accepted', accepted: true, expiresAt: null },
      { resourceType: 'idea', permission: 'write', status: 'accepted', accepted: true, expiresAt: null },
    ])
    expect(
      await userResourcePermission('user-1', resource({ ownerId: '' }), 'note-1'),
    ).toBe('editor')

    const expiry = new Date(Date.now() - 60_000).toISOString()
    const inactiveRows = [
      { expiresAt: expiry, status: 'accepted', accepted: true, permission: 'admin' },
      { expiresAt: null, status: 'declined', accepted: true, permission: 'admin' },
      { expiresAt: null, status: 'revoked', accepted: true, permission: 'admin' },
      { expiresAt: null, status: 'removed', accepted: true, permission: 'admin' },
      { expiresAt: null, status: 'pending', accepted: false, permission: 'admin' },
      { expiresAt: null, status: 'pending', accepted: true, permission: 'read' },
      { expiresAt: null, status: '', accepted: false, permission: 'read' },
      { expiresAt: null, status: 'active', accepted: false, permission: 'read' },
      { expiresAt: null, status: 'accepted', accepted: false, permission: 'read' },
      { expiresAt: null, status: 'something', accepted: false, permission: 'read' },
    ]
    for (const extra of inactiveRows) {
      queue('collaborators', [{ resourceType: 'note', ...extra }])
      const row = await userResourcePermission('user-1', resource({ ownerId: '' }), 'note-1')
      if (extra.expiresAt) expect(row).toBeNull()
      else if (extra.status === 'pending' && extra.accepted === true) expect(row).toBe('viewer')
      else if (extra.status === '' || extra.status === 'active' || extra.status === 'accepted') {
        expect(row, JSON.stringify(extra)).toBe('viewer')
      } else expect(row, JSON.stringify(extra)).toBeNull()
    }
    queue('collaborators', [
      { resourceType: 'note', expiresAt: null, status: undefined, accepted: false, permission: 'read' },
    ])
    expect(await userResourcePermission('user-1', resource({ ownerId: '' }), 'note-1')).toBe('viewer')
  })
})

describe('collaboratorAccess and user token decisions', () => {
  it('wraps user permission into collaborator access flags', async () => {
    queue('collaborators', [])
    expect(await collaboratorAccess('user-1', resource({ ownerId: 'user-1' }), 'r1')).toEqual({
      canManage: true,
      isMember: true,
      permission: 'admin',
    })
    queue('collaborators', [])
    expect(await collaboratorAccess('user-1', resource({ ownerId: '' }), 'r1')).toEqual({
      canManage: false,
      isMember: false,
      permission: null,
    })
  })

  it('detects bound collaborator tokens', () => {
    expect(isBoundCollaboratorToken(null)).toBe(false)
    expect(isBoundCollaboratorToken(undefined)).toBe(false)
    expect(isBoundCollaboratorToken(actor({ category: 'user_pat', grant: null }))).toBe(false)
    expect(isBoundCollaboratorToken(actor())).toBe(true)
    expect(isBoundCollaboratorToken(actor({ category: 'user_pat', grant: grant() }))).toBe(true)
  })

  it('resolves user resource access with optional preloaded resources', async () => {
    queue('ideas', [])
    expect(await resolveUserResourceAccess('user-1', 'note', 'missing')).toMatchObject({
      permission: null,
      bound: false,
      allowed: false,
      canRead: false,
      canWrite: false,
      canManage: false,
      resource: null,
    })

    const preloaded = resource({ ownerId: 'user-1' })
    expect(await resolveUserResourceAccess('user-1', 'idea', 'n1', preloaded)).toMatchObject({
      permission: 'admin',
      allowed: true,
      canWrite: true,
      canManage: true,
      resource: preloaded,
    })
    expect(await resolveUserResourceAccess('user-1', 'idea', 'n1', null)).toMatchObject({
      permission: null,
      allowed: false,
      resource: null,
    })
  })
})

describe('resolveResourceAccess and assertResourceAccess', () => {
  it('handles unbound and missing grant actors', async () => {
    expect(await resolveResourceAccess(null, 'note', 'n1')).toMatchObject({
      bound: false,
      allowed: false,
    })
    expect(await resolveResourceAccess(actor({ category: 'user_pat', grant: null }), 'note', 'n1')).toMatchObject({
      bound: false,
    })
  })

  it('returns denied bound decisions for missing, inactive, and mismatched grants', async () => {
    expect(
      await resolveResourceAccess(actor({ grant: null }), 'note', 'n1'),
    ).toMatchObject({ permission: null, bound: true, allowed: false })

    mocks.isGrantActive.mockReturnValueOnce(false)
    expect(
      await resolveResourceAccess(actor(), 'note', 'n1'),
    ).toMatchObject({ permission: null, bound: true })

    expect(
      await resolveResourceAccess(actor({ grant: grant({ resourceType: 'goal', resourceId: 'goal-1', resources: [] }) }), 'note', 'n1'),
    ).toMatchObject({ permission: null, bound: true })

    expect(
      await resolveResourceAccess(
        actor({
          grant: grant({
            resourceType: 'flow',
            resourceId: 'wf-1',
            resources: [{ resourceType: 'flow', resourceId: 'wf-1' }],
          }),
        }),
        'flow',
        'wf-1',
        resource({ type: 'flow', ownerId: 'u', title: 'Flow' }),
      ),
    ).toMatchObject({ permission: 'editor', bound: true, allowed: true })

    expect(
      await resolveResourceAccess(
        actor({ grant: grant({ resourceType: 'goal', resourceId: 'goal-1', resources: [] }) }),
        'goal',
        'goal-1',
      ),
    ).toMatchObject({ permission: 'editor', bound: true, allowed: true })
  })

  it('loads matched resources and applies workspace caps', async () => {
    queue('ideas', [{ ownerId: 'u1', title: 'Idea' }])
    const loadedDecision = await resolveResourceAccess(actor(), 'note', 'note-1')
    expect(loadedDecision).toMatchObject({
      permission: 'editor',
      bound: true,
      allowed: true,
      resource: { type: 'note', ownerId: 'u1', title: 'Idea' },
    })

    const wsGrant = grant({
      resourceType: 'workspace',
      resourceId: 'ws-1',
      resources: [{ resourceType: 'workspace', resourceId: 'ws-1' }],
      permission: 'editor',
    })
    mocks.getWorkspaceAccess.mockResolvedValueOnce(null)
    expect(
      await resolveResourceAccess(
        actor({ grant: wsGrant }),
        'workspace',
        'ws-1',
        resource({ type: 'workspace', ownerId: 'u', title: 'WS' }),
      ),
    ).toMatchObject({ permission: null, bound: true, resource: { title: 'WS' } })

    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'member', scope: 'read' })
    expect(
      await resolveResourceAccess(
        actor({ grant: grant({ ...wsGrant, permission: 'admin' }) }),
        'workspace',
        'ws-1',
        resource({ type: 'workspace', ownerId: 'u', title: 'WS' }),
      ),
    ).toMatchObject({ permission: 'viewer', bound: true })

    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'owner', scope: 'admin' })
    expect(
      await resolveResourceAccess(
        actor({ grant: wsGrant }),
        'workspace',
        'ws-1',
        resource({ type: 'workspace', ownerId: 'u', title: 'WS' }),
      ),
    ).toMatchObject({ permission: 'editor', bound: true })

    queue('workspaceMembers', [])
    queue('workspaces', [])
    expect(
      await resolveResourceAccess(
        actor(),
        'note',
        'note-1',
        resource({ workspaceIds: ['ws-1'] }),
      ),
    ).toMatchObject({ permission: null, bound: true })

    queue('workspaceMembers', [{ role: 'member', accessScope: 'read' }])
    queue('workspaces', [])
    expect(
      await resolveResourceAccess(
        actor({ grant: grant({ permission: 'admin' }) }),
        'note',
        'note-1',
        resource({ workspaceIds: ['ws-1'] }),
      ),
    ).toMatchObject({ permission: 'viewer', bound: true })

    queue('workspaceMembers', [{ role: 'owner', accessScope: 'read' }])
    queue('workspaces', [])
    expect(
      await resolveResourceAccess(
        actor(),
        'note',
        'note-1',
        resource({ workspaceIds: ['ws-1'] }),
      ),
    ).toMatchObject({ permission: 'editor', bound: true })
  })

  it('falls back to loaded null and user resolution when resource absent', async () => {
    expect(
      await resolveResourceAccess(
        actor(),
        'note',
        'note-1',
        null,
      ),
    ).toMatchObject({ permission: 'editor', bound: true, resource: null })

    queue('ideas', [{ ownerId: 'user-1', title: 'Idea' }])
    expect(
      await resolveResourceAccess(
        actor({ category: 'user_pat', grant: null }),
        'note',
        'note-1',
      ),
    ).toMatchObject({ permission: 'admin', bound: false, allowed: true })
  })

  it('enforces read, write, and manage thresholds with bound and unbound errors', async () => {
    queue(
      'ideas',
      [{ ownerId: 'user-1', title: 'Idea' }],
      [{ ownerId: 'user-1', title: 'Idea' }],
      [{ ownerId: 'user-1', title: 'Idea' }],
    )
    const ok = await assertResourceAccess(
      actor({ category: 'user_pat', grant: null }),
      'note',
      'note-1',
      'read',
    )
    expect(ok.canRead).toBe(true)

    expect(
      await assertResourceAccess(
        actor({ category: 'user_pat', grant: null }),
        'note',
        'note-1',
        'write',
      ),
    ).toMatchObject({ canWrite: true })

    expect(
      await assertResourceAccess(
        actor({ category: 'user_pat', grant: null }),
        'note',
        'note-1',
        'manage',
      ),
    ).toMatchObject({ canManage: true })

    queue('ideas', [{ ownerId: 'user-1', title: 'Idea' }])
    await expect(
      assertResourceAccess(
        actor({ grant: grant({ permission: 'viewer' }) }),
        'note',
        'note-1',
        'write',
      ),
    ).rejects.toMatchObject({
      message: 'This scoped key does not have write access to this object',
      code: 'forbidden',
    })

    await expect(
      assertResourceAccess(
        actor({ grant: grant({ resourceType: 'goal', resources: [] }) }),
        'note',
        'note-1',
        'read',
      ),
    ).rejects.toMatchObject({
      message: 'This scoped key can only access its assigned objects',
      code: 'forbidden',
    })

    queue('ideas', [])
    await expect(
      assertResourceAccess(
        actor({ category: 'user_pat', grant: null }),
        'note',
        'missing',
        'read',
      ),
    ).rejects.toMatchObject({ message: 'Object not found', code: 'not_found', status: 404 })
  })
})

describe('apiCreateCollaboratorToken', () => {
  it('validates requested resource bodies and plan gating', async () => {
    await expect(apiCreateCollaboratorToken('user-1', {})).rejects.toMatchObject({
      message: 'Provide resources (at least one object) for this scoped key',
      status: 400,
    })

    await expect(
      apiCreateCollaboratorToken('user-1', {
        resources: Array.from({ length: 51 }, (_, i) => ({ resourceType: 'note', resourceId: `n${i}` })),
      }),
    ).rejects.toMatchObject({ message: 'A scoped key can include up to 50 objects' })

    await expect(
      apiCreateCollaboratorToken('user-1', {
        resources: [{ resourceType: 'unknown', resourceId: 'x' }],
      }),
    ).rejects.toMatchObject({ message: 'Unsupported object type for a scoped key: unknown' })

    await expect(
      apiCreateCollaboratorToken('user-1', {
        resources: [null, 42, { resourceType: 'goal' }, { resourceId: '' }],
      }),
    ).rejects.toMatchObject({
      message: 'Provide resources (at least one object) for this scoped key',
      status: 400,
    })

    mocks.assertProFeature.mockImplementationOnce(() => {
      throw new Error('Pro required')
    })
    await expect(
      apiCreateCollaboratorToken('user-1', {
        targets: [{ type: 'idea', id: 'note-1' }],
      }),
    ).rejects.toThrow('Pro required')
    expect(mocks.assertProFeature).toHaveBeenCalledWith({ plan: 'pro' }, 'Scoped keys')
  })

  it('resolves typed and untyped targets, errors, and creates canonical resources', async () => {
    queue('ideas', [])
    await expect(
      apiCreateCollaboratorToken('user-1', {
        resources: [{ resourceType: 'note', resourceId: 'missing' }],
      }),
    ).rejects.toMatchObject({ message: 'Object not found: missing', status: 404 })

    queue('ideas', [{ ownerId: 'other', title: 'Idea' }])
    queue('collaborators', [])
    await expect(
      apiCreateCollaboratorToken('user-1', {
        resources: [{ resourceType: 'note', resourceId: 'note-1' }],
      }),
    ).rejects.toMatchObject({
      message: 'Only the owner or an admin collaborator can create scoped keys for these objects',
      status: 403,
    })

    queue('ideas', [{ ownerId: 'user-1', title: 'My Idea' }])
    queue('goals', [{ ownerId: 'user-1', title: 'My Goal' }])
    mocks.mintScopedTokenForUser.mockImplementation(async (_userId, input, binding) => ({
      token: 'kyl_ct_created',
      view: token({
        name: input.name,
        grant: grant({
          permission: binding?.permission,
          resources: binding?.resources,
        }),
      }),
    }))
    const created = await apiCreateCollaboratorToken(
      'user-1',
      {
        resources: [
          { type: 'idea', id: 'note-1' },
          { type: 'idea', id: 'note-1' },
          { type: 'goal', id: 'goal-1' },
        ],
        permission: 'write',
      },
      { source: 'api' },
    )
    expect(created.view.name).toBe('Scoped key for My Idea + 1 more')
    expect(mocks.mintScopedTokenForUser).toHaveBeenCalledWith(
      'user-1',
      {
        name: 'Scoped key for My Idea + 1 more',
        keyCategory: 'collaborator_token',
        scopes: ['notes:read', 'notes:write', 'goals:read', 'goals:write'],
        expiresInDays: undefined,
        expiresAt: undefined,
      },
      {
        resourceType: 'note',
        resourceId: 'note-1',
        permission: 'editor',
        resources: [
          { resourceType: 'note', resourceId: 'note-1' },
          { resourceType: 'goal', resourceId: 'goal-1' },
        ],
      },
    )
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'collaborator.key.create',
        source: 'api',
        metadata: expect.objectContaining({ objectCount: 2 }),
      }),
    )

    queue('ideas', [{ ownerId: 'user-1', title: '' }])
    mocks.mintScopedTokenForUser.mockResolvedValueOnce({ token: 't', view: token() })
    await apiCreateCollaboratorToken('user-1', {
      resources: [{ resourceType: 'note', resourceId: 'note-2' }],
      name: '  Name  ',
      permission: 'read',
      expiresInDays: 3,
      expiresAt: '2030-01-01T00:00:00.000Z',
    })
    expect(mocks.mintScopedTokenForUser.mock.calls.at(-1)?.[1].name).toBe('Name')

    queue('ideas', [{ ownerId: 'user-1', title: 'Titled' }])
    mocks.mintScopedTokenForUser.mockResolvedValueOnce({ token: 't', view: token() })
    await apiCreateCollaboratorToken('user-1', {
      resources: [{ resourceType: 'note', resourceId: 'note-3' }],
      permission: 'admin',
    })
    expect(mocks.mintScopedTokenForUser.mock.calls.at(-1)?.[1].name).toBe('Scoped key for Titled')
  })

  it('handles untyped target scanning across supported types and duplicates', async () => {
    queue('ideas', [])
    queue('goals', [])
    queue('events', [])
    queue('forms', [])
    queue('workflows', [])
    queue('vaultItems', [])
    queue('totpSecrets', [])
    queue('workspaces', [])
    queue('agenticSessions', [])
    await expect(
      apiCreateCollaboratorToken('user-1', { resources: ['missing-id'] }),
    ).rejects.toMatchObject({ message: 'Object not found: missing-id' })

    queue('ideas', [])
    queue('goals', [])
    queue('events', [])
    queue('forms', [])
    queue('workflows', [])
    queue('vaultItems', [])
    queue('totpSecrets', [])
    queue('workspaces', [])
    queue('agenticSessions', [])
    await expect(
      apiCreateCollaboratorToken('user-1', { resources: ['note-missing'] }),
    ).rejects.toMatchObject({ message: 'Object not found: note-missing', status: 404 })

    queue('ideas', [])
    queue('goals', [{ ownerId: 'user-1', title: 'Found Goal' }])
    queue('events', [])
    queue('forms', [])
    queue('workflows', [])
    queue('vaultItems', [])
    queue('totpSecrets', [])
    queue('workspaces', [])
    queue('agenticSessions', [])
    mocks.mintScopedTokenForUser.mockResolvedValueOnce({ token: 't', view: token() })
    await apiCreateCollaboratorToken('user-1', { resources: ['goal-1'], name: '  ' })
    expect(mocks.mintScopedTokenForUser.mock.calls.at(-1)?.[2]).toEqual({
      resourceType: 'goal',
      resourceId: 'goal-1',
      permission: 'viewer',
      resources: [{ resourceType: 'goal', resourceId: 'goal-1' }],
    })

    queue('workflows', [{ id: 'wf-row', ownerId: 'user-1', title: 'Flow', workflowId: 'wf-canon', metadata: '{}' }])
    queue('workspaceObjects', [])
    mocks.mintScopedTokenForUser.mockResolvedValueOnce({ token: 't', view: token() })
    await apiCreateCollaboratorToken('user-1', {
      resourceType: 'flow',
      resourceId: 'wf-row',
      permission: 'viewer',
    })
    expect(mocks.mintScopedTokenForUser.mock.calls.at(-1)?.[2]).toEqual({
      resourceType: 'flow',
      resourceId: 'wf-canon',
      permission: 'viewer',
      resources: [{ resourceType: 'flow', resourceId: 'wf-canon' }],
    })

    // Duplicate canonical targets are deduplicated.
    queue('workflows', [{ id: 'wf-row', ownerId: 'user-1', title: 'Flow', workflowId: 'wf-canon', metadata: '{}' }])
    queue('workspaceObjects', [])
    queue('workflows', [{ id: 'wf-canon', ownerId: 'user-1', title: 'Flow', workflowId: 'wf-canon', metadata: '{}' }])
    queue('workspaceObjects', [])
    mocks.mintScopedTokenForUser.mockResolvedValueOnce({ token: 't', view: token() })
    await apiCreateCollaboratorToken('user-1', {
      resources: [
        { resourceType: 'flow', resourceId: 'wf-row' },
        { resourceType: 'flow', resourceId: 'wf-canon' },
      ],
    })
    expect(mocks.mintScopedTokenForUser.mock.calls.at(-1)?.[2].resources).toHaveLength(1)
  })
})

describe('apiListCollaboratorObjects and token listing', () => {
  it('maps all object domains with fallbacks and tolerates per-query failures', async () => {
    queue('ideas', [{ id: 'i1', title: '', updatedAt: 'now' }, { id: 'i2', title: 'Idea', updatedAt: 'now' }])
    queue('goals', [{ id: 'g1', title: '', status: '' }, { id: 'g2', title: 'Goal', status: 'done' }])
    queue('events', [{ id: 'e1', title: '', startTime: '' }, { id: 'e2', title: 'Event', startTime: '2026' }])
    queue('forms', [{ id: 'f1', title: '', status: '' }, { id: 'f2', title: 'Form', status: 'live' }])
    queue('workflows', [{ id: 'fl1', title: '' }, { id: 'fl2', title: 'Flow' }])
    queue('vaultItems', [{ id: 'v1', title: '', type: '' }, { id: 'v2', title: 'Secret', type: 'login' }])
    queue('totpSecrets', [{ id: 't1', title: '' }])
    queue('workspaces', [{ id: 'w1', title: '' }])
    queue('agenticSessions', [{ id: 's1', title: '', harness: '' }, { id: 's2', title: 'Session', harness: 'codex' }])

    const options = await apiListCollaboratorObjects('user-1')
    expect(options).toEqual([
      { resourceType: 'note', resourceId: 'i1', title: 'Untitled idea', subtitle: 'Idea / note' },
      { resourceType: 'note', resourceId: 'i2', title: 'Idea', subtitle: 'Idea / note' },
      { resourceType: 'goal', resourceId: 'g1', title: 'Untitled goal', subtitle: 'Goal · todo' },
      { resourceType: 'goal', resourceId: 'g2', title: 'Goal', subtitle: 'Goal · done' },
      { resourceType: 'event', resourceId: 'e1', title: 'Untitled event', subtitle: 'Event · ' },
      { resourceType: 'event', resourceId: 'e2', title: 'Event', subtitle: 'Event · 2026' },
      { resourceType: 'form', resourceId: 'f1', title: 'Untitled form', subtitle: 'Form · draft' },
      { resourceType: 'form', resourceId: 'f2', title: 'Form', subtitle: 'Form · live' },
      { resourceType: 'flow', resourceId: 'fl1', title: 'Untitled flow', subtitle: 'Flow' },
      { resourceType: 'flow', resourceId: 'fl2', title: 'Flow', subtitle: 'Flow' },
      { resourceType: 'vault', resourceId: 'v1', title: 'Untitled vault item', subtitle: 'Vault · item' },
      { resourceType: 'vault', resourceId: 'v2', title: 'Secret', subtitle: 'Vault · login' },
      { resourceType: 'totp', resourceId: 't1', title: 'Authenticator code', subtitle: 'Auth code' },
      { resourceType: 'workspace', resourceId: 'w1', title: 'Untitled workspace', subtitle: 'Workspace' },
      { resourceType: 'agent_session', resourceId: 's1', title: 'Untitled session', subtitle: 'Agent session · kylrix' },
      { resourceType: 'agent_session', resourceId: 's2', title: 'Session', subtitle: 'Agent session · codex' },
    ])

    queue('ideas', [mocks.reject(new Error('ideas down'))])
    queue('goals', [{ id: 'g1', title: 'Goal', status: 'todo' }])
    // Missing table queues resolve to empty arrays; only ideas rejects.
    const partial = await apiListCollaboratorObjects('user-1')
    expect(partial).toEqual([
      { resourceType: 'goal', resourceId: 'g1', title: 'Goal', subtitle: 'Goal · todo' },
    ])
  })

  it('filters collaborator tokens by resource type and id', async () => {
    const flowToken = token({
      id: 'flow-token',
      grant: grant({
        resourceType: 'flow',
        resourceId: 'wf-1',
        resources: [{ resourceType: 'flow', resourceId: 'wf-1' }],
      }),
    })
    const noteToken = token({
      id: 'note-token',
      grant: grant({
        resourceType: 'note',
        resourceId: 'note-1',
        resources: [
          { resourceType: 'note', resourceId: 'note-1' },
          { resourceType: 'goal', resourceId: 'goal-1' },
        ],
      }),
    })
    mocks.listTokensForUser.mockResolvedValue([
      token({ id: 'plain', category: 'user_pat', grant: null }),
      token({ id: 'no-grant', grant: null }),
      noteToken,
      flowToken,
    ])

    const all = await apiListCollaboratorTokens('user-1')
    expect(all.tokens.map((item) => item.id)).toEqual(['note-token', 'flow-token'])
    expect(all.items).toEqual(all.tokens)
    expect(all.count).toBe(2)

    const notes = await apiListCollaboratorTokens('user-1', { resourceType: 'idea' })
    expect(notes.tokens.map((item) => item.id)).toEqual(['note-token'])

    const noteMatch = await apiListCollaboratorTokens('user-1', { resourceType: 'note', resourceId: ' note-1 ' })
    expect(noteMatch.tokens.map((item) => item.id)).toEqual(['note-token'])

    const noteMiss = await apiListCollaboratorTokens('user-1', { resourceType: 'note', resourceId: 'note-2' })
    expect(noteMiss.tokens).toEqual([])

    queue('workflows', [{ id: 'wf-row-1', workflowId: 'wf-1' }])
    const flowByCanonical = await apiListCollaboratorTokens('user-1', { resourceType: 'flow', resourceId: 'wf-row-1' })
    expect(flowByCanonical.tokens.map((item) => item.id)).toEqual(['flow-token'])

    queue('workflows', [mocks.reject(new Error('db down'))])
    const flowError = await apiListCollaboratorTokens('user-1', { resourceType: 'flow', resourceId: 'wf-row-1' })
    expect(flowError.tokens).toEqual([])
  })

  it('gets revokes and updates collaborator tokens with validation and audits', async () => {
    await expect(apiGetCollaboratorToken('user-1', 'tok-1')).rejects.toMatchObject({
      message: 'Scoped key not found',
      status: 404,
    })
    mocks.getOwnedToken.mockResolvedValueOnce(token({ category: 'user_pat' }))
    await expect(apiGetCollaboratorToken('user-1', 'tok-1')).rejects.toMatchObject({ status: 404 })
    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: null }))
    await expect(apiGetCollaboratorToken('user-1', 'tok-1')).rejects.toMatchObject({ status: 404 })
    mocks.getOwnedToken.mockResolvedValueOnce(token())
    expect(await apiGetCollaboratorToken('user-1', 'tok-1')).toMatchObject({ id: 'tok-1' })

    mocks.getOwnedToken.mockResolvedValueOnce(null)
    await expect(apiRevokeCollaboratorToken('user-1', 'tok-1')).rejects.toMatchObject({ status: 404 })
    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: null }))
    await expect(apiRevokeCollaboratorToken('user-1', 'tok-1')).rejects.toMatchObject({ status: 404 })
    mocks.getOwnedToken.mockResolvedValueOnce(
      token({
        grant: grant({
          resourceType: 'note',
          resourceId: 'note-1',
          resources: [],
          permission: 'admin',
        }),
      }),
    )
    expect(await apiRevokeCollaboratorToken('user-1', 'tok-1', { source: 'api' })).toEqual({ ok: true })
    expect(mocks.revokeTokenForUser).toHaveBeenCalledWith('user-1', 'tok-1')
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'collaborator.key.revoke',
        source: 'api',
        resourceType: 'note',
        metadata: expect.objectContaining({ objectCount: 1, permission: 'admin' }),
      }),
    )

    mocks.getOwnedToken.mockResolvedValueOnce(null)
    await expect(apiUpdateCollaboratorToken('user-1', 'tok-1', {})).rejects.toMatchObject({
      status: 404,
    })
    mocks.getOwnedToken.mockResolvedValueOnce(token({ status: 'revoked' }))
    await expect(apiUpdateCollaboratorToken('user-1', 'tok-1', {})).rejects.toMatchObject({
      message: 'This scoped key is revoked',
      status: 400,
    })
    mocks.isGrantActive.mockReturnValueOnce(false)
    mocks.getOwnedToken.mockResolvedValueOnce(token())
    await expect(apiUpdateCollaboratorToken('user-1', 'tok-1', {})).rejects.toMatchObject({
      message: 'This scoped key is no longer active',
      status: 400,
    })
  })

  it('caps scoped key updates at the caller permission and audits changes', async () => {
    const multiGrant = grant({
      resourceType: 'note',
      resourceId: 'note-1',
      resources: [
        { resourceType: 'note', resourceId: 'note-1' },
        { resourceType: 'note', resourceId: 'note-2' },
        { resourceType: 'note', resourceId: 'note-3' },
      ],
      permission: 'admin',
    })
    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: multiGrant }))
    queue('ideas', [])
    await expect(apiUpdateCollaboratorToken('user-1', 'tok-1', { permission: 'viewer' })).rejects.toMatchObject({
      message: "One of this key's objects is no longer available",
      status: 404,
    })

    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: multiGrant }))
    queue('ideas', [{ ownerId: 'other', title: 'One' }])
    mocks.getWorkspaceAccess.mockResolvedValueOnce(null)
    queue('collaborators', [])
    await expect(apiUpdateCollaboratorToken('user-1', 'tok-1', { permission: 'viewer' })).rejects.toMatchObject({
      message: 'You no longer have access to every object this key covers',
      status: 403,
    })

    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: multiGrant }))
    queue('ideas', [{ ownerId: 'other', title: 'One' }])
    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'owner', scope: null })
    queue('ideas', [{ ownerId: 'other', title: 'Two' }])
    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'member', scope: 'read' })
    queue('ideas', [{ ownerId: 'other', title: 'Three' }])
    mocks.getWorkspaceAccess.mockResolvedValueOnce({ role: 'member', scope: 'write' })
    mocks.updateCollaboratorGrantForUser.mockResolvedValueOnce(token({ name: 'Updated name' }))
    const updated = await apiUpdateCollaboratorToken(
      'user-1',
      'tok-1',
      { role: 'admin' },
      { source: 'api' },
    )
    expect(updated.name).toBe('Updated name')
    expect(mocks.updateCollaboratorGrantForUser).toHaveBeenCalledWith(
      'user-1',
      'tok-1',
      'viewer',
      ['notes:read'],
    )
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'collaborator.key.update',
        source: 'api',
        metadata: {
          tokenId: 'tok-1',
          name: 'Updated name',
          previousPermission: 'admin',
          permission: 'viewer',
        },
      }),
    )

    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: grant({ permission: 'viewer' }) }))
    queue('ideas', [{ ownerId: 'user-1', title: 'Owned' }])
    await apiUpdateCollaboratorToken('user-1', 'tok-1', { access: 'viewer' })
    expect(mocks.updateCollaboratorGrantForUser.mock.calls.at(-1)?.[2]).toBe('viewer')

    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: grant({ permission: 'admin' }) }))
    queue('ideas', [{ ownerId: 'user-1', title: 'Owned' }])
    await apiUpdateCollaboratorToken('user-1', 'tok-1', { permission: 'editor' })
    expect(mocks.updateCollaboratorGrantForUser.mock.calls.at(-1)?.[2]).toBe('editor')
  })
})

describe('assertBoundTokenRequest', () => {
  it('allows unbound actors and guards token routes', async () => {
    await expect(
      assertBoundTokenRequest(actor({ category: 'user_pat', grant: null }), 'GET', ['ideas', 'n1']),
    ).resolves.toBeUndefined()

    await expect(assertBoundTokenRequest(actor({ grant: null }), 'GET', [])).rejects.toMatchObject({
      message: 'This scoped key no longer has an active object scope',
    })
    mocks.isGrantActive.mockReturnValueOnce(false)
    await expect(assertBoundTokenRequest(actor(), 'GET', [])).rejects.toMatchObject({ status: 403 })

    await expect(assertBoundTokenRequest(actor(), 'GET', ['token'])).resolves.toBeUndefined()
    await expect(assertBoundTokenRequest(actor(), 'DELETE', ['token'])).resolves.toBeUndefined()
    await expect(assertBoundTokenRequest(actor(), 'POST', ['token'])).rejects.toMatchObject({
      message: 'Scoped keys cannot manage token settings',
    })
    await expect(
      assertBoundTokenRequest(actor(), 'GET', ['token', 'extra']),
    ).rejects.toMatchObject({ message: 'Scoped keys cannot manage token settings' })
  })

  it('maps and authorizes direct API routes', async () => {
    const g = grant({
      resourceType: 'note',
      resourceId: 'n1',
      resources: [{ resourceType: 'note', resourceId: 'n1' }],
      permission: 'editor',
    })
    await expect(assertBoundTokenRequest(actor({ grant: g }), 'GET', [])).rejects.toMatchObject({
      message: 'This scoped key can only access its assigned objects',
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['ideas', 'n1', 'extra']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'POST', ['ideas', 'n1']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['ideas', 'n1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'PATCH', ['ideas', 'n1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'DELETE', ['notes', 'n1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['forms', 'f1', 'responses']),
    ).rejects.toMatchObject({ status: 403 })

    const formGrant = grant({
      resourceType: 'form',
      resourceId: 'f1',
      resources: [{ resourceType: 'form', resourceId: 'f1' }],
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: formGrant }), 'GET', ['forms', 'f1', 'responses']),
    ).resolves.toBeUndefined()

    const vaultGrant = grant({
      resourceType: 'vault',
      resourceId: 'v1',
      resources: [{ resourceType: 'vault', resourceId: 'v1' }],
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'POST', ['vault', 'v1', 'prune']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'GET', ['vault', 'v1', 'prune']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'GET', ['vault', 'unlock']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'GET', ['vault', 'v1', 'extra']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'POST', ['vault', 'v1']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'GET', ['vault', 'v1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'PUT', ['vault', 'v1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: vaultGrant }), 'DELETE', ['vault', 'v1']),
    ).resolves.toBeUndefined()

    const flowGrant = grant({
      resourceType: 'flow',
      resourceId: 'wf-1',
      resources: [{ resourceType: 'flow', resourceId: 'wf-1' }],
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: flowGrant }), 'GET', ['flows', 'wf-1', 'extra']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: flowGrant }), 'POST', ['flows', 'wf-1']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: flowGrant }), 'GET', ['flows', 'wf-1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: flowGrant }), 'PATCH', ['flows', 'wf-1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: flowGrant }), 'DELETE', ['flows', 'wf-1']),
    ).resolves.toBeUndefined()

    const wsGrant = grant({
      resourceType: 'workspace',
      resourceId: 'w1',
      resources: [{ resourceType: 'workspace', resourceId: 'w1' }],
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: wsGrant }), 'GET', ['workspaces', 'w1', 'extra']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: wsGrant }), 'DELETE', ['workspaces', 'w1']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: wsGrant }), 'GET', ['projects', 'w1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: wsGrant }), 'PATCH', ['workspaces', 'w1']),
    ).resolves.toBeUndefined()

    const sessionGrant = grant({
      resourceType: 'agent_session',
      resourceId: 's1',
      resources: [{ resourceType: 'agent_session', resourceId: 's1' }],
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'GET', ['agents', 'other', 's1']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'GET', ['agents', 'sessions']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'POST', ['agents', 'sessions', 's1']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'GET', ['agents', 'sessions', 's1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'PATCH', ['agents', 'sessions', 's1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'DELETE', ['agents', 'sessions', 's1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'GET', ['agents', 'sessions', 's1', 'messages']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'POST', ['agents', 'sessions', 's1', 'messages']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'PUT', ['agents', 'sessions', 's1', 'messages']),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundTokenRequest(actor({ grant: sessionGrant }), 'GET', ['agents', 'sessions', 's1', 'other']),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['unknown', 'x']),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('validates flow grants through canonical workflow lookups', async () => {
    const g = grant({
      resourceType: 'flow',
      resourceId: 'wf-1',
      resources: [{ resourceType: 'flow', resourceId: 'wf-1' }],
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['flows', 'wf-1']),
    ).resolves.toBeUndefined()

    queue('workflows', [{ id: 'row-1', workflowId: 'canonical-1' }])
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['flows', 'canonical-1']),
    ).rejects.toMatchObject({ status: 403 })

    const canonicalGrant = grant({
      resourceType: 'flow',
      resourceId: 'canonical-1',
      resources: [{ resourceType: 'flow', resourceId: 'canonical-1' }],
    })
    queue('workflows', [{ id: 'row-1', workflowId: 'canonical-1' }])
    await expect(
      assertBoundTokenRequest(actor({ grant: canonicalGrant }), 'GET', ['flows', 'row-1']),
    ).resolves.toBeUndefined()

    const idGrant = grant({
      resourceType: 'flow',
      resourceId: 'row-1',
      resources: [{ resourceType: 'flow', resourceId: 'row-1' }],
    })
    queue('workflows', [{ id: 'row-1', workflowId: 'canonical-1' }])
    await expect(
      assertBoundTokenRequest(actor({ grant: idGrant }), 'GET', ['flows', 'canonical-1']),
    ).resolves.toBeUndefined()

    const noFlowGrant = grant({
      resourceType: 'note',
      resourceId: 'n1',
      resources: [{ resourceType: 'note', resourceId: 'n1' }],
    })
    queue('workflows', [{ id: 'row-1', workflowId: 'canonical-1' }])
    await expect(
      assertBoundTokenRequest(actor({ grant: noFlowGrant }), 'GET', ['flows', 'row-1']),
    ).rejects.toMatchObject({ status: 403 })

    queue('workflows', [])
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['flows', 'unknown-flow']),
    ).rejects.toMatchObject({ status: 403 })

    queue('workflows', [mocks.reject(new Error('db down'))])
    await expect(
      assertBoundTokenRequest(actor({ grant: g }), 'GET', ['flows', 'unknown-flow']),
    ).rejects.toMatchObject({ status: 403 })

    const viewerFlow = grant({
      resourceType: 'flow',
      resourceId: 'wf-1',
      resources: [{ resourceType: 'flow', resourceId: 'wf-1' }],
      permission: 'viewer',
    })
    await expect(
      assertBoundTokenRequest(actor({ grant: viewerFlow }), 'GET', ['flows', 'wf-1']),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundTokenRequest(actor({ grant: viewerFlow }), 'PATCH', ['flows', 'wf-1']),
    ).rejects.toMatchObject({ message: 'This scoped key has read-only access' })
  })
})

describe('assertBoundMcpTool', () => {
  it('guards MCP tools for bound tokens', async () => {
    await expect(
      assertBoundMcpTool(actor({ category: 'user_pat', grant: null }), 'anything', {}),
    ).resolves.toBeUndefined()
    await expect(assertBoundMcpTool(actor({ grant: null }), 'get_idea', {})).rejects.toMatchObject({
      message: 'This scoped key no longer has an active object scope',
    })
    await expect(assertBoundMcpTool(actor(), 'get_agent_guide', {})).resolves.toBeUndefined()
    await expect(assertBoundMcpTool(actor(), 'unknown_tool', {})).rejects.toMatchObject({
      message: 'This scoped key can only access its assigned objects',
    })
    await expect(
      assertBoundMcpTool(actor(), 'get_idea', { id: 'note-1' }),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundMcpTool(actor(), 'update_idea', { id: 'note-1' }),
    ).resolves.toBeUndefined()
    await expect(
      assertBoundMcpTool(actor(), 'get_idea', { id: 'note-2' }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      assertBoundMcpTool(actor(), 'get_idea', {}),
    ).rejects.toMatchObject({ status: 403 })

    const viewer = actor({ grant: grant({ permission: 'viewer' }) })
    await expect(
      assertBoundMcpTool(viewer, 'update_idea', { id: 'note-1' }),
    ).rejects.toMatchObject({ message: 'This scoped key has read-only access' })

    const flowGrant = grant({
      resourceType: 'flow',
      resourceId: 'wf-1',
      resources: [{ resourceType: 'flow', resourceId: 'wf-1' }],
      permission: 'editor',
    })
    await expect(
      assertBoundMcpTool(actor({ grant: flowGrant }), 'get_flow', { id: 'wf-1' }),
    ).resolves.toBeUndefined()

    const noFlowGrant = grant({
      resourceType: 'note',
      resourceId: 'note-1',
      resources: [{ resourceType: 'note', resourceId: 'note-1' }],
    })
    await expect(
      assertBoundMcpTool(actor({ grant: noFlowGrant }), 'get_flow', { id: 'wf-1' }),
    ).rejects.toMatchObject({ status: 403 })
  })
})

describe('server functions', () => {
  it('handles signed-out and signed-in list endpoints', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    expect(await (listCollaboratorObjects as any)()).toEqual([])

    await signInAs()
    queue('goals', [{ id: 'g1', title: 'Goal', status: 'todo' }])
    const objects = await (listCollaboratorObjects as any)()
    expect(objects).toHaveLength(1)

    mocks.authApi.getSession.mockResolvedValueOnce(null)
    expect(await (listCollaboratorTokens as any)()).toEqual([])

    await signInAs()
    mocks.listTokensForUser.mockResolvedValueOnce([token()])
    const tokens = await (listCollaboratorTokens as any)()
    expect(tokens).toHaveLength(1)

    mocks.authApi.getSession.mockResolvedValueOnce(null)
    expect(await (listCollaboratorTokensForObject as any)({ data: { resourceType: 'note', resourceId: ' note-1 ' } })).toEqual([])

    await signInAs()
    mocks.listTokensForUser.mockResolvedValueOnce([token()])
    const filtered = await (listCollaboratorTokensForObject as any)({
      data: { resourceType: 'note', resourceId: ' note-1 ' },
    })
    expect(filtered).toHaveLength(1)
  })

  it('validates and creates collaborator tokens through the server function', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (listCollaboratorTokensForObject as any)({ data: { resourceType: 5, resourceId: 7 } }),
    ).resolves.toEqual([])

    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (createCollaboratorToken as any)({ data: { name: '  Key  ' } }),
    ).rejects.toThrow('Sign in to create a scoped key')

    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (createCollaboratorToken as any)({
        data: {
          name: '  Key  ',
          resourceType: 'note',
          resourceId: ' note-1 ',
          resources: [
            { resourceType: 'idea', resourceId: ' note-1 ' },
            { resourceId: '' },
            { type: 'goal' },
            ...Array.from({ length: 55 }, (_, i) => ({ resourceType: 'goal', resourceId: `g${i}` })),
          ],
          permission: 'admin',
          expiresInDays: '5',
        },
      }),
    ).rejects.toThrow('Sign in to create a scoped key')

    await signInAs()
    mocks.resolveUserPlanContext.mockResolvedValueOnce({ plan: 'pro' })
    queue('ideas', [{ ownerId: 'user-1', title: 'Idea' }])
    mocks.mintScopedTokenForUser.mockResolvedValueOnce({ token: 't', view: token() })
    await (createCollaboratorToken as any)({
      data: {
        name: undefined,
        resourceType: undefined,
        resourceId: undefined,
        resources: [{ resourceType: undefined, resourceId: 'note-1' }],
        permission: undefined,
        expiresInDays: undefined,
      },
    })
    expect(mocks.mintScopedTokenForUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        name: 'Scoped key for Idea',
        expiresInDays: 0,
      }),
      expect.objectContaining({ permission: 'viewer' }),
    )
  })

  it('validates and revokes collaborator tokens through the server function', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (revokeCollaboratorToken as any)({ data: { id: 'tok-1' } }),
    ).rejects.toThrow('Sign in to revoke scoped keys')

    await signInAs()
    mocks.getOwnedToken.mockResolvedValueOnce(
      token({ grant: grant({ resourceType: 'note', resourceId: 'note-1' }) }),
    )
    expect(await (revokeCollaboratorToken as any)({ data: { id: 123 } })).toEqual({ ok: true })
  })

  it('updates collaborator tokens through the server function', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    await expect(
      (updateCollaboratorToken as any)({ data: { id: 'tok-1', permission: 'editor' } }),
    ).rejects.toThrow('Sign in to update scoped keys')

    await signInAs()
    mocks.getOwnedToken.mockResolvedValueOnce(token({ grant: grant({ permission: 'viewer' }) }))
    queue('ideas', [{ ownerId: 'user-1', title: 'Idea' }])
    mocks.updateCollaboratorGrantForUser.mockResolvedValueOnce(token({ id: 'updated' }))
    const updated = await (updateCollaboratorToken as any)({
      data: { id: 99, permission: 'editor' },
    })
    expect(updated.id).toBe('updated')
    expect(mocks.updateCollaboratorGrantForUser).toHaveBeenCalledWith(
      'user-1',
      '99',
      'editor',
      ['notes:read', 'notes:write'],
    )
  })

  it('validates and audits vault prune events', async () => {
    mocks.authApi.getSession.mockResolvedValueOnce(null)
    expect(await (recordVaultPruneAudit as any)({ data: { id: 'v1', keptCount: 1, removedCount: 1 } })).toEqual({
      ok: false,
    })

    await signInAs()
    expect(await (recordVaultPruneAudit as any)({ data: { id: '   ' } })).toEqual({ ok: false })

    await signInAs()
    const result = await (recordVaultPruneAudit as any)({
      data: {
        id: ' v1 ',
        name: undefined,
        keptCount: 'bad',
        removedCount: -2,
        removed: undefined,
        dryRun: undefined,
      },
    })
    expect(result).toEqual({ ok: true })
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'vault.prune',
        resourceType: 'vault',
        resourceId: 'v1',
        source: 'web',
        metadata: {
          name: '',
          keptCount: 0,
          removedCount: 0,
          removed: [],
          dryRun: false,
        },
      }),
    )

    await signInAs()
    await (recordVaultPruneAudit as any)({
      data: {
        id: 'v2',
        name: '  Item  ',
        keptCount: 2,
        removedCount: 3,
        removed: [123, 'KEY'],
        dryRun: true,
      },
    })
    expect(mocks.recordAuditEvent.mock.calls.at(-1)?.[0].metadata).toEqual({
      name: 'Item',
      keptCount: 2,
      removedCount: 3,
      removed: ['123', 'KEY'],
      dryRun: true,
    })
  })
})
