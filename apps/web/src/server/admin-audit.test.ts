import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  selectQueue: [] as unknown[][],
  select: vi.fn(),
  queryAuditLogs: vi.fn(),
  recordAuditEvent: vi.fn(),
  schema: {
    user: {
      id: { col: 'id' },
      email: { col: 'email' },
      emailVerified: { col: 'emailVerified' },
    },
  },
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('./audit', () => ({
  queryAuditLogs: mocks.queryAuditLogs,
  recordAuditEvent: mocks.recordAuditEvent,
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
  schema: mocks.schema,
}))

import {
  assertPersonalAdminActor,
  isAdminAccount,
  isEmailInAdminList,
  isUserIdInAdminList,
  listAdminAuditLogsForUser,
  requireAdminUser,
  validateAdminAuditInput,
} from './admin-audit'

const ENV_KEYS = ['ADMINS', 'ADMIN_USER_IDS']
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.selectQueue = []
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => mocks.selectQueue.shift() ?? []),
      })),
    })),
  }))
  mocks.recordAuditEvent.mockResolvedValue(undefined)
  mocks.queryAuditLogs.mockResolvedValue({
    entries: [],
    nextCursor: null,
    nextCursorId: null,
    hasMore: false,
  })
  delete process.env.ADMINS
  delete process.env.ADMIN_USER_IDS
})

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
})

describe('admin allowlist checks', () => {
  it('matches admin emails while ignoring id entries and case', () => {
    expect(isEmailInAdminList('admin@example.com')).toBe(false)
    expect(isEmailInAdminList(null)).toBe(false)
    process.env.ADMINS = ' Admin@Example.com , id:user-1, other@example.com '
    expect(isEmailInAdminList('admin@example.com')).toBe(true)
    expect(isEmailInAdminList(' OTHER@EXAMPLE.COM ')).toBe(true)
    expect(isEmailInAdminList('id:user-1')).toBe(false)
    expect(isEmailInAdminList('nobody@example.com')).toBe(false)
  })

  it('matches provisioned user ids from both env lists', () => {
    expect(isUserIdInAdminList('')).toBe(false)
    expect(isUserIdInAdminList(null)).toBe(false)
    process.env.ADMINS = 'id:user-1, admin@example.com'
    process.env.ADMIN_USER_IDS = ' user-2 , user-3 '
    expect(isUserIdInAdminList('user-1')).toBe(true)
    expect(isUserIdInAdminList('admin@example.com')).toBe(false)
    expect(isUserIdInAdminList('user-2')).toBe(true)
    expect(isUserIdInAdminList('user-4')).toBe(false)
  })

  it('requires verified email ownership unless the user id is allowlisted', () => {
    process.env.ADMINS = 'id:user-1, admin@example.com'
    expect(isAdminAccount({ userId: 'user-1', email: 'x@example.com', emailVerified: false })).toBe(
      true,
    )
    expect(
      isAdminAccount({ userId: 'user-2', email: 'admin@example.com', emailVerified: true }),
    ).toBe(true)
    expect(
      isAdminAccount({ userId: 'user-2', email: 'admin@example.com', emailVerified: false }),
    ).toBe(false)
    expect(isAdminAccount({ userId: 'user-2', email: 'other@example.com', emailVerified: true })).toBe(
      false,
    )
  })
})

describe('validateAdminAuditInput', () => {
  it('sanitizes strings, truncates fields, and normalizes limits', () => {
    expect(validateAdminAuditInput(null)).toEqual({
      action: null,
      actionPrefix: null,
      workspaceId: null,
      actorUserId: null,
      onBehalfOfUserId: null,
      resourceType: null,
      resourceId: null,
      status: null,
      source: null,
      limit: 50,
      before: null,
      beforeId: null,
    })
    const result = validateAdminAuditInput({
      action: '  admin.login  ',
      actionPrefix: 'a'.repeat(200),
      workspaceId: 'w'.repeat(200),
      actorUserId: '   ',
      onBehalfOfUserId: ' user-2 ',
      resourceType: 42,
      resourceId: 'r'.repeat(300),
      status: 'denied',
      source: 'mcp',
      limit: '25',
      before: 'b'.repeat(80),
      beforeId: 'i'.repeat(140),
    })
    expect(result.action).toBe('admin.login')
    expect(result.actionPrefix).toHaveLength(120)
    expect(result.workspaceId).toHaveLength(100)
    expect(result.actorUserId).toBeNull()
    expect(result.onBehalfOfUserId).toBe('user-2')
    expect(result.resourceType).toBeNull()
    expect(result.resourceId).toHaveLength(200)
    expect(result.status).toBe('denied')
    expect(result.source).toBe('mcp')
    expect(result.limit).toBe(25)
    expect(result.before).toHaveLength(64)
    expect(result.beforeId).toHaveLength(128)
    expect(validateAdminAuditInput({ limit: 0 }).limit).toBe(50)
    expect(validateAdminAuditInput({ limit: 'not-a-number' }).limit).toBe(50)
  })
})

describe('requireAdminUser', () => {
  it('rejects missing users with 401', async () => {
    await expect(requireAdminUser('  ', 'api')).rejects.toMatchObject({
      message: 'Unauthorized',
      status: 401,
      code: 'unauthorized',
    })
    expect(mocks.select).not.toHaveBeenCalled()

    await expect(requireAdminUser(null as never, 'api')).rejects.toMatchObject({
      message: 'Unauthorized',
      status: 401,
      code: 'unauthorized',
    })

    mocks.selectQueue.push([])
    await expect(requireAdminUser('missing', 'api')).rejects.toMatchObject({
      status: 401,
      code: 'unauthorized',
    })
  })

  it('audits and rejects unverified allowlisted emails and non-admin users', async () => {
    process.env.ADMINS = 'admin@example.com'
    mocks.selectQueue.push([{ id: 'user-1', email: 'admin@example.com', emailVerified: false }])
    await expect(requireAdminUser('user-1', 'api')).rejects.toMatchObject({
      message: 'Forbidden: admin privileges required',
      status: 403,
      code: 'forbidden',
    })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accountUserId: 'user-1',
        action: 'admin.access.denied',
        resourceId: 'audit',
        source: 'api',
        metadata: { reason: 'admin_email_not_verified' },
      }),
    )

    mocks.selectQueue.push([{ id: 'user-2', email: 'other@example.com', emailVerified: true }])
    await expect(requireAdminUser('user-2', 'mcp')).rejects.toMatchObject({ status: 403 })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: 'mcp',
        metadata: { reason: 'email_not_in_admins_allowlist' },
      }),
    )
  })

  it('returns verified admins', async () => {
    process.env.ADMINS = 'admin@example.com'
    mocks.selectQueue.push([{ id: 'user-1', email: 'admin@example.com', emailVerified: true }])
    await expect(requireAdminUser('user-1', 'api')).resolves.toEqual({
      id: 'user-1',
      email: 'admin@example.com',
      emailVerified: true,
    })
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled()

    process.env.ADMIN_USER_IDS = 'user-2'
    mocks.selectQueue.push([{ id: 'user-2', email: null, emailVerified: false }])
    await expect(requireAdminUser('user-2', 'api')).resolves.toEqual({
      id: 'user-2',
      email: '',
      emailVerified: false,
    })
  })
})

describe('assertPersonalAdminActor', () => {
  it('allows personal PATs and OAuth actors without workspace or delegation', async () => {
    await expect(
      assertPersonalAdminActor({ userId: 'u1', kind: 'pat', category: null }, 'api'),
    ).resolves.toBeUndefined()
    await expect(
      assertPersonalAdminActor({ userId: 'u1', kind: 'pat', category: 'user_pat' }, 'api'),
    ).resolves.toBeUndefined()
    await expect(
      assertPersonalAdminActor({ userId: 'u1', kind: 'oauth', workspaceId: null }, 'api'),
    ).resolves.toBeUndefined()
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled()
  })

  it('audits and rejects delegated, workspace-scoped, or non-personal actors', async () => {
    await expect(
      assertPersonalAdminActor(
        { userId: 'u1', kind: 'pat', category: 'collaborator' as any },
        'api',
      ),
    ).rejects.toMatchObject({
      message: 'Forbidden: admin audit requires your personal account credentials',
      status: 403,
      code: 'forbidden',
    })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'admin.access.denied',
        source: 'api',
        metadata: {
          reason: 'admin_audit_requires_personal_credentials',
          kind: 'pat',
          category: 'collaborator',
          workspaceScoped: false,
          delegated: false,
        },
      }),
    )

    mocks.recordAuditEvent.mockClear()
    await expect(
      assertPersonalAdminActor({ userId: 'u2', kind: 'oauth', workspaceId: 'ws-1' }, 'mcp'),
    ).rejects.toMatchObject({ status: 403 })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: 'mcp',
        metadata: expect.objectContaining({ workspaceScoped: true, delegated: false }),
      }),
    )

    await expect(
      assertPersonalAdminActor({ userId: 'u3', grant: { scope: 'read' } }, 'api'),
    ).rejects.toMatchObject({ status: 403 })
    expect(mocks.recordAuditEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ kind: null, category: null, delegated: true }),
      }),
    )
  })
})

describe('listAdminAuditLogsForUser', () => {
  const actor = { userId: 'admin-1', kind: 'pat', category: 'user_pat' } as any

  it('validates actor, admin, and forwards normalized filters', async () => {
    process.env.ADMIN_USER_IDS = 'admin-1'
    mocks.selectQueue.push([{ id: 'admin-1', email: 'admin@example.com', emailVerified: true }])
    const result = await listAdminAuditLogsForUser(
      actor,
      { action: ' admin.login ', limit: '10', before: 'cursor' },
      { source: 'api-v1' },
    )
    expect(result).toEqual({
      entries: [],
      nextCursor: null,
      nextCursorId: null,
      hasMore: false,
    })
    expect(mocks.queryAuditLogs).toHaveBeenCalledWith({
      visibility: { admin: true },
      action: 'admin.login',
      actionPrefix: null,
      workspaceId: null,
      actorUserId: null,
      onBehalfOfUserId: null,
      resourceType: null,
      resourceId: null,
      status: null,
      source: null,
      before: 'cursor',
      beforeId: null,
      limit: 10,
    })
  })

  it('defaults source and returns an empty page when the query fails', async () => {
    process.env.ADMIN_USER_IDS = 'admin-2'
    mocks.selectQueue.push([{ id: 'admin-2', email: '', emailVerified: false }])
    mocks.queryAuditLogs.mockRejectedValueOnce(new Error('audit down'))
    await expect(
      listAdminAuditLogsForUser({ userId: 'admin-2', kind: 'oauth' }, {}),
    ).resolves.toEqual({ entries: [], nextCursor: null, nextCursorId: null, hasMore: false })
  })

  it('rejects non-personal actors before loading the admin user', async () => {
    await expect(
      listAdminAuditLogsForUser({ userId: 'admin-3', kind: 'pat', workspaceId: 'ws-1' }, {}),
    ).rejects.toMatchObject({ status: 403 })
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('prunes expired admin audit rate-limit buckets when the map grows past 500', async () => {
    process.env.ADMINS = 'admin@example.com'
    const nowSpy = vi.spyOn(Date, 'now')
    const base = Date.now() + 120_000
    mocks.select.mockImplementation(() => ({
      from: vi.fn(() => ({
        where: vi.fn((condition: { right: string }) => ({
          limit: vi.fn(async () => [
            { id: condition.right, email: 'admin@example.com', emailVerified: true },
          ]),
        })),
      })),
    }))

    nowSpy.mockReturnValue(base)
    for (let i = 0; i < 500; i += 1) {
      await listAdminAuditLogsForUser({ userId: `bulk-${i}`, kind: 'oauth' }, {})
    }

    nowSpy.mockReturnValue(base + 70_000)
    await listAdminAuditLogsForUser({ userId: 'bulk-0', kind: 'oauth' }, {})
    await listAdminAuditLogsForUser({ userId: 'bulk-fresh', kind: 'oauth' }, {})
    nowSpy.mockRestore()

    await expect(
      listAdminAuditLogsForUser({ userId: 'bulk-after', kind: 'oauth' }, {}),
    ).resolves.toBeDefined()
  })

  it('rate limits repeated admin audit requests', async () => {
    process.env.ADMIN_USER_IDS = 'rate-admin'
    mocks.select.mockImplementation(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => [{ id: 'rate-admin', email: '', emailVerified: false }]),
        })),
      })),
    }))
    for (let i = 0; i < 120; i += 1) {
      await expect(
        listAdminAuditLogsForUser({ userId: 'rate-admin', kind: 'oauth' }, {}),
      ).resolves.toBeDefined()
    }
    await expect(
      listAdminAuditLogsForUser({ userId: 'rate-admin', kind: 'oauth' }, {}),
    ).rejects.toMatchObject({
      message: 'Too many admin audit requests. Please wait a moment.',
      status: 429,
      code: 'rate_limited',
    })
  })
})
