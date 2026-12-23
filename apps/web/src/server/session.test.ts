import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  ensureUsernameSchema: vi.fn(),
  ensureUsernameForUser: vi.fn(),
  isUserLocked: vi.fn(),
  resolveUserAvatar: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: (handler: unknown) => handler,
  }),
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  rawAuth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./usernames', () => ({
  ensureUsernameSchema: mocks.ensureUsernameSchema,
  ensureUsernameForUser: mocks.ensureUsernameForUser,
}))
vi.mock('./account-lock-store', () => ({
  isUserLocked: mocks.isUserLocked,
}))
vi.mock('./avatars', () => ({
  resolveUserAvatar: mocks.resolveUserAvatar,
}))

import { getCurrentSession } from './session'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.ensureUsernameSchema.mockResolvedValue(undefined)
  mocks.ensureUsernameForUser.mockResolvedValue('assigned')
  mocks.isUserLocked.mockResolvedValue(false)
  mocks.resolveUserAvatar.mockResolvedValue('https://avatar.test/u.png')
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('getCurrentSession', () => {
  it('returns null without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await (getCurrentSession as () => Promise<unknown>)()).toBeNull()
    expect(mocks.getRequestHeaders).toHaveBeenCalled()
  })

  it('returns verified sessions with an existing username', async () => {
    mocks.getSession.mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.test',
        username: '  ada  ',
        emailVerified: true,
      },
    })
    await expect((getCurrentSession as () => Promise<unknown>)()).resolves.toEqual({
      id: 'u1',
      name: 'Ada',
      email: 'ada@example.test',
      username: 'ada',
      image: 'https://avatar.test/u.png',
      emailVerified: true,
      locked: false,
    })
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })

  it('assigns a username for verified sessions without one', async () => {
    mocks.getSession.mockResolvedValue({
      user: {
        id: 'u2',
        name: 'Grace',
        email: 'grace@example.test',
        username: ' ',
        emailVerified: true,
      },
    })
    const session = await (getCurrentSession as () => Promise<unknown>)() as { username: string | null }
    expect(session.username).toBe('assigned')
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({
      id: 'u2',
      email: 'grace@example.test',
      name: 'Grace',
    })
  })

  it('falls back to null username and logs failures', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u3', name: 'Lin', email: 'lin@example.test', emailVerified: true },
    })
    mocks.ensureUsernameSchema.mockRejectedValueOnce(new Error('schema missing'))
    mocks.ensureUsernameForUser.mockRejectedValueOnce('plain error')
    const session = await (getCurrentSession as () => Promise<unknown>)() as { username: string | null }
    expect(session.username).toBeNull()
    expect(console.warn).toHaveBeenCalledWith(
      '[session] Failed to ensure username schema:',
      'schema missing',
    )
    expect(console.warn).toHaveBeenCalledWith('[session] Failed to assign username:', 'plain error')
  })

  it('logs non-Error schema failures and Error username failures', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u5', name: 'Sam', email: 'sam@example.test', emailVerified: true },
    })
    mocks.ensureUsernameSchema.mockRejectedValueOnce('schema string')
    mocks.ensureUsernameForUser.mockRejectedValueOnce(new Error('assign failed'))
    const session = await (getCurrentSession as () => Promise<unknown>)() as { username: string | null }
    expect(session.username).toBeNull()
    expect(console.warn).toHaveBeenCalledWith(
      '[session] Failed to ensure username schema:',
      'schema string',
    )
    expect(console.warn).toHaveBeenCalledWith(
      '[session] Failed to assign username:',
      'assign failed',
    )
  })

  it('skips username assignment for unverified users and supports missing flags', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u4', name: 'New', email: 'new@example.test' },
    })
    const session = await (getCurrentSession as () => Promise<unknown>)() as {
      emailVerified: boolean
      username: string | null
    }
    expect(session.emailVerified).toBe(false)
    expect(session.username).toBeNull()
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })
})
