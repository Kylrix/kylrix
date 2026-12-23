import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  userHasTeamsAccess: vi.fn(),
  auditWorkspaceIdsForUser: vi.fn(),
  queryAuditLogs: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: unknown }) => unknown) => {
        return (options?: { data?: unknown }) => handler({ data: validate(options?.data) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./billing/entitlements', () => ({
  userHasTeamsAccess: mocks.userHasTeamsAccess,
}))
vi.mock('./audit', () => ({
  auditWorkspaceIdsForUser: mocks.auditWorkspaceIdsForUser,
  queryAuditLogs: mocks.queryAuditLogs,
}))

import { getMyAuditLogs } from './audit-actions'

const invoke = (data: unknown) =>
  (getMyAuditLogs as (input: { data: unknown }) => Promise<unknown>)({ data })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.userHasTeamsAccess.mockResolvedValue(true)
  mocks.auditWorkspaceIdsForUser.mockResolvedValue(['ws-1'])
  mocks.queryAuditLogs.mockResolvedValue({ rows: [], total: 0 })
})

describe('getMyAuditLogs', () => {
  it('requires a signed-in user and Teams access', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(invoke({})).rejects.toThrow('Sign in to view audit logs')

    mocks.userHasTeamsAccess.mockResolvedValueOnce(false)
    await expect(invoke({})).rejects.toThrow('Forbidden: audit logs require a Teams plan')
  })

  it('rejects workspace requests outside the account', async () => {
    await expect(invoke({ workspaceId: 'ws-other' })).rejects.toThrow(
      'Forbidden: workspace is outside your account',
    )
    expect(mocks.queryAuditLogs).not.toHaveBeenCalled()
  })

  it('normalizes filters and queries audit logs with account visibility', async () => {
    const result = await invoke({
      action: '  idea.update  ',
      actionPrefix: 'idea.',
      workspaceId: ' ws-1 ',
      actorUserId: 'actor',
      onBehalfOfUserId: 'owner',
      resourceType: 'idea',
      resourceId: 'idea-1',
      status: 'ok',
      source: 'api',
      before: 'cursor',
      beforeId: 'id',
      limit: 0,
    })
    expect(result).toEqual({ rows: [], total: 0 })
    expect(mocks.queryAuditLogs).toHaveBeenCalledWith({
      visibility: { accountUserId: 'user-1', workspaceIds: ['ws-1'] },
      action: 'idea.update',
      actionPrefix: 'idea.',
      workspaceId: 'ws-1',
      actorUserId: 'actor',
      onBehalfOfUserId: 'owner',
      resourceType: 'idea',
      resourceId: 'idea-1',
      status: 'ok',
      source: 'api',
      before: 'cursor',
      beforeId: 'id',
      limit: 50,
    })
  })

  it('treats blank string filters as null', async () => {
    await invoke({ action: '   ', workspaceId: '\t' })
    expect(mocks.queryAuditLogs).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: null, workspaceId: null }),
    )
  })

  it('truncates oversized filters and handles non-object and empty input', async () => {
    await invoke('not-an-object')
    expect(mocks.queryAuditLogs).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: null,
        workspaceId: null,
        limit: 50,
      }),
    )

    mocks.auditWorkspaceIdsForUser.mockResolvedValueOnce(['c'.repeat(100)])
    await invoke({
      action: 'a'.repeat(300),
      actionPrefix: 'b'.repeat(300),
      workspaceId: 'c'.repeat(200),
      actorUserId: 'd'.repeat(300),
      onBehalfOfUserId: 'e'.repeat(300),
      resourceType: 'f'.repeat(200),
      resourceId: 'g'.repeat(300),
      status: 'h'.repeat(100),
      source: 'i'.repeat(100),
      before: 'j'.repeat(100),
      beforeId: 'k'.repeat(300),
      limit: '25',
    })
    expect(mocks.queryAuditLogs).toHaveBeenLastCalledWith({
      visibility: { accountUserId: 'user-1', workspaceIds: ['c'.repeat(100)] },
      action: 'a'.repeat(200),
      actionPrefix: 'b'.repeat(120),
      workspaceId: 'c'.repeat(100),
      actorUserId: 'd'.repeat(120),
      onBehalfOfUserId: 'e'.repeat(120),
      resourceType: 'f'.repeat(80),
      resourceId: 'g'.repeat(200),
      status: 'h'.repeat(32),
      source: 'i'.repeat(32),
      before: 'j'.repeat(64),
      beforeId: 'k'.repeat(128),
      limit: 25,
    })
  })
})
