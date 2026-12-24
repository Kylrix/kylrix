import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  isUserLocked: vi.fn(),
  resolveUserAvatar: vi.fn(),
  ensureUsernameForUser: vi.fn(),
  ensureUsernameSchema: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: (handler: () => unknown) => () => handler(),
  }),
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('./auth', () => ({
  rawAuth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./account-lock-store', () => ({ isUserLocked: mocks.isUserLocked }))
vi.mock('./avatars', () => ({ resolveUserAvatar: mocks.resolveUserAvatar }))
vi.mock('./usernames', () => ({
  ensureUsernameForUser: mocks.ensureUsernameForUser,
  ensureUsernameSchema: mocks.ensureUsernameSchema,
}))

import { getCurrentSession } from './session'

const call = () => (getCurrentSession as unknown as () => Promise<unknown>)()

const user = (overrides: Record<string, unknown> = {}) => ({
  id: 'u-1',
  name: 'Alice',
  email: 'alice@example.com',
  emailVerified: true,
  username: 'alice',
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockReset()
  mocks.ensureUsernameSchema.mockReset()
  mocks.ensureUsernameSchema.mockResolvedValue(undefined)
  mocks.ensureUsernameForUser.mockReset()
  mocks.ensureUsernameForUser.mockResolvedValue('ensured')
  mocks.resolveUserAvatar.mockReset()
  mocks.resolveUserAvatar.mockResolvedValue('https://cdn.example/a.png')
  mocks.isUserLocked.mockReset()
  mocks.isUserLocked.mockResolvedValue(false)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getCurrentSession', () => {
  it('returns null when there is no session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call()).resolves.toBeNull()
    expect(mocks.ensureUsernameSchema).not.toHaveBeenCalled()
  })

  it('returns a verified session with its existing trimmed username', async () => {
    mocks.getSession.mockResolvedValue({ user: user({ username: '  alice  ' }) })
    mocks.isUserLocked.mockResolvedValue(true)
    await expect(call()).resolves.toEqual({
      id: 'u-1',
      name: 'Alice',
      email: 'alice@example.com',
      username: 'alice',
      image: 'https://cdn.example/a.png',
      emailVerified: true,
      locked: true,
    })
    expect(mocks.ensureUsernameSchema).toHaveBeenCalledTimes(1)
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })

  it('treats missing emailVerified as unverified and skips username assignment', async () => {
    const { emailVerified: _omit, ...base } = user()
    mocks.getSession.mockResolvedValue({ user: base })
    await expect(call()).resolves.toMatchObject({
      username: null,
      emailVerified: false,
    })
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', undefined],
    ['non-string', 123],
    ['blank', '   '],
  ])('assigns a username for a verified user with %s username', async (_label, username) => {
    const raw = user()
    if (username === undefined) delete (raw as Record<string, unknown>).username
    else raw.username = username as string
    mocks.getSession.mockResolvedValue({ user: raw })
    mocks.ensureUsernameForUser.mockResolvedValue('assigned')
    await expect(call()).resolves.toMatchObject({ username: 'assigned' })
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({
      id: 'u-1',
      email: 'alice@example.com',
      name: 'Alice',
    })
  })

  it('logs schema failures and continues with Error and non-Error values', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.getSession.mockResolvedValue({ user: user() })

    mocks.ensureUsernameSchema.mockRejectedValueOnce(new Error('boom'))
    await call()
    expect(warn).toHaveBeenCalledWith('[session] Failed to ensure username schema:', 'boom')

    mocks.ensureUsernameSchema.mockRejectedValueOnce('plain')
    await call()
    expect(warn).toHaveBeenCalledWith('[session] Failed to ensure username schema:', 'plain')
  })

  it('logs username assignment failures and returns null username', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.getSession.mockResolvedValue({ user: user({ username: null }) })

    mocks.ensureUsernameForUser.mockRejectedValueOnce(new Error('nope'))
    await expect(call()).resolves.toMatchObject({ username: null })
    expect(warn).toHaveBeenCalledWith('[session] Failed to assign username:', 'nope')

    mocks.ensureUsernameForUser.mockRejectedValueOnce({ code: 'x' })
    await expect(call()).resolves.toMatchObject({ username: null })
    expect(warn).toHaveBeenCalledWith('[session] Failed to assign username:', { code: 'x' })
  })
})
