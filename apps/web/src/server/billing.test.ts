import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  apiBillingStatus: vi.fn(),
  select: vi.fn(),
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
        return (options?: { data?: unknown }) =>
          handler({ data: validate(options && 'data' in options ? options.data : options) })
      },
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeaders: mocks.getRequestHeaders,
}))
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./api-v1', () => ({
  apiBillingStatus: mocks.apiBillingStatus,
}))
const schema = vi.hoisted(() => ({
  profiles: {
    userId: 'profiles.userId',
    username: 'profiles.username',
    displayName: 'profiles.displayName',
  },
  user: {
    id: 'user.id',
    name: 'user.name',
    username: 'user.username',
  },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
  schema,
}))

import { getBillingStatus, resolveGiftRecipient } from './billing'

const status = { plan: 'pro', active: true }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.apiBillingStatus.mockResolvedValue(status)
})

const call = (fn: unknown, input?: unknown) =>
  input === undefined
    ? (fn as () => Promise<unknown>)()
    : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

describe('getBillingStatus', () => {
  it('returns null without a session', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(getBillingStatus)).resolves.toBeNull()
    expect(mocks.apiBillingStatus).not.toHaveBeenCalled()
  })

  it('returns billing status for the signed-in user', async () => {
    await expect(call(getBillingStatus)).resolves.toBe(status)
    expect(mocks.apiBillingStatus).toHaveBeenCalledWith('user-1')
  })
})

describe('resolveGiftRecipient', () => {
  function setQueries(...results: unknown[][]) {
    mocks.select.mockImplementation(() => {
      const rows = results.shift() ?? []
      return {
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(async () => rows),
          })),
        })),
      }
    })
  }

  it('requires auth and a non-empty query', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call(resolveGiftRecipient, { query: 'alice' })).resolves.toEqual({
      ok: false,
      error: 'Sign in to gift a plan.',
    })
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    await expect(call(resolveGiftRecipient, { query: '   ' })).resolves.toEqual({
      ok: false,
      error: 'Enter a recipient username or user ID.',
    })
    await expect(call(resolveGiftRecipient, null)).resolves.toEqual({
      ok: false,
      error: 'Enter a recipient username or user ID.',
    })
    await expect(call(resolveGiftRecipient, {})).resolves.toEqual({
      ok: false,
      error: 'Enter a recipient username or user ID.',
    })
  })

  it('resolves by profile username first', async () => {
    setQueries([{ userId: 'u1', username: 'alice', displayName: 'Alice A' }])
    await expect(call(resolveGiftRecipient, { query: ' @Alice ' })).resolves.toEqual({
      ok: true,
      userId: 'u1',
      name: 'Alice A',
      username: 'alice',
    })
    expect(mocks.select).toHaveBeenCalledTimes(1)

    setQueries([{ userId: 'u2', username: 'bob', displayName: '' }])
    await expect(call(resolveGiftRecipient, { query: 'bob' })).resolves.toEqual({
      ok: true,
      userId: 'u2',
      name: '@bob',
      username: 'bob',
    })
  })

  it('resolves by account id, then username', async () => {
    setQueries([], [{ id: 'id-1', name: 'Id User', username: 'iduser' }])
    await expect(call(resolveGiftRecipient, { query: 'id-1' })).resolves.toEqual({
      ok: true,
      userId: 'id-1',
      name: 'Id User',
      username: 'iduser',
    })

    setQueries([], [], [{ id: 'u2', name: '', username: 'carol' }])
    await expect(call(resolveGiftRecipient, { query: '@Carol' })).resolves.toEqual({
      ok: true,
      userId: 'u2',
      name: '@carol',
      username: 'carol',
    })

    setQueries([], [], [{ id: 'u3', name: '', username: null }])
    await expect(call(resolveGiftRecipient, { query: 'u3' })).resolves.toEqual({
      ok: true,
      userId: 'u3',
      name: 'u3',
      username: null,
    })
  })

  it('returns not found when no account matches', async () => {
    setQueries([], [], [])
    await expect(call(resolveGiftRecipient, { query: 'missing' })).resolves.toEqual({
      ok: false,
      error: 'No matching account found for that username or user ID.',
    })
  })
})
