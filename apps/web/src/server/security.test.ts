import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  listSessions: vi.fn(),
  revokeSession: vi.fn(),
  revokeOtherSessions: vi.fn(),
  changePassword: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  getMasterpassSyncStatus: vi.fn(),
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
        return (options?: { data?: unknown; unknown?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
      listSessions: mocks.listSessions,
      revokeSession: mocks.revokeSession,
      revokeOtherSessions: mocks.revokeOtherSessions,
      changePassword: mocks.changePassword,
    },
  },
}))
vi.mock('./auth-status', () => ({
  getMasterpassSyncStatus: mocks.getMasterpassSyncStatus,
}))

import {
  changeAccountPassword,
  getAccountPasswordSyncStatus,
  listActiveSessions,
  revokeActiveSession,
  revokeOtherSessions,
} from './security'

const call = (fn: unknown, input?: unknown) =>
  input === undefined
    ? (fn as () => Promise<unknown>)()
    : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ session: { id: 'current' }, user: { id: 'user-1' } })
  mocks.listSessions.mockResolvedValue([])
  mocks.revokeSession.mockResolvedValue(undefined)
  mocks.revokeOtherSessions.mockResolvedValue(undefined)
  mocks.changePassword.mockResolvedValue(undefined)
  mocks.getMasterpassSyncStatus.mockResolvedValue({
    hasVault: true,
    hasCredential: true,
    synced: true,
  })
})

describe('active sessions', () => {
  it('returns an empty list without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await call(listActiveSessions)).toEqual([])
  })

  it('maps and sorts sessions with the current session first', async () => {
    mocks.listSessions.mockResolvedValue([
      {
        id: 'old',
        token: 'tok-old',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        expiresAt: new Date('2026-02-01T00:00:00.000Z'),
        ipAddress: '1.2.3.4',
        userAgent: 'Firefox',
      },
      {
        id: 'current',
        token: 'tok-current',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        expiresAt: new Date('2026-02-02T00:00:00.000Z'),
        ipAddress: null,
        userAgent: null,
      },
      {
        id: 'newer',
        token: 'tok-newer',
        createdAt: new Date('2026-01-03T00:00:00.000Z'),
        expiresAt: new Date('2026-02-03T00:00:00.000Z'),
      },
    ])
    const sessions = await call(listActiveSessions) as Array<Record<string, unknown>>
    expect(sessions.map((session) => session.id)).toEqual(['current', 'newer', 'old'])
    expect(sessions[0]).toEqual({
      id: 'current',
      createdAt: '2026-01-02T00:00:00.000Z',
      expiresAt: '2026-02-02T00:00:00.000Z',
      ipAddress: null,
      userAgent: null,
      isCurrent: true,
    })
    expect(sessions[2]).toMatchObject({ ipAddress: '1.2.3.4', userAgent: 'Firefox' })
  })

  it('revokes a target session', async () => {
    mocks.listSessions.mockResolvedValue([{ id: '123', token: 'tok-1' }])
    await expect(call(revokeActiveSession, { sessionId: 123 })).resolves.toEqual({ ok: true })
    expect(mocks.revokeSession).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
      body: { token: 'tok-1' },
    })
  })

  it('rejects unauthorized or missing target revocations', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(call(revokeActiveSession, { sessionId: 'x' })).rejects.toThrow(
      'Sign in to manage devices',
    )
    await expect(call(revokeActiveSession, { sessionId: 'missing' })).rejects.toThrow(
      'Session not found',
    )
  })

  it('revokes other sessions', async () => {
    mocks.getSession.mockResolvedValueOnce(null)
    await expect(call(revokeOtherSessions)).rejects.toThrow('Sign in to manage devices')
    await expect(call(revokeOtherSessions)).resolves.toEqual({ ok: true })
    expect(mocks.revokeOtherSessions).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
    })
  })
})

describe('account password helpers', () => {
  it('reports password sync status with fallbacks for missing or failing state', async () => {
    expect(await call(getAccountPasswordSyncStatus)).toEqual({
      hasVault: true,
      hasCredential: true,
      synced: true,
    })

    mocks.getSession.mockResolvedValueOnce(null)
    expect(await call(getAccountPasswordSyncStatus)).toEqual({
      hasVault: false,
      hasCredential: false,
      synced: false,
    })

    mocks.getMasterpassSyncStatus.mockRejectedValueOnce(new Error('db down'))
    expect(await call(getAccountPasswordSyncStatus)).toEqual({
      hasVault: false,
      hasCredential: false,
      synced: false,
    })
  })

  it('validates and changes the account password', async () => {
    await expect(
      call(changeAccountPassword, { currentPassword: 'old', newPassword: 'short' }),
    ).rejects.toThrow('New password must be at least 8 characters')
    expect(mocks.changePassword).not.toHaveBeenCalled()

    await expect(
      call(changeAccountPassword, {
        currentPassword: 12345678,
        newPassword: 87654321,
      }),
    ).resolves.toEqual({ ok: true })
    expect(mocks.changePassword).toHaveBeenCalledWith({
      headers: { cookie: 'session=abc' },
      body: {
        currentPassword: '12345678',
        newPassword: '87654321',
        revokeOtherSessions: true,
      },
    })
  })
})
