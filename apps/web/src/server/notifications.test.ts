import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  select: vi.fn(),
  update: vi.fn(),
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
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  count: vi.fn(() => ({ op: 'count' })),
  desc: vi.fn((column: unknown) => ({ op: 'desc', column })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  sql: vi.fn((...parts: unknown[]) => ({ op: 'sql', parts })),
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, update: mocks.update },
}))
vi.mock('./db/schema', () => ({
  notifications: {
    id: { name: 'notifications.id' },
    type: { name: 'notifications.type' },
    metadata: { name: 'notifications.metadata' },
    isRead: { name: 'notifications.isRead' },
    targetPointer: { name: 'notifications.targetPointer' },
    targets: { name: 'notifications.targets' },
    createdAt: { name: 'notifications.createdAt' },
  },
}))

import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications'

const call = (fn: unknown, input?: unknown) =>
  input === undefined
    ? (fn as () => Promise<unknown>)()
    : (fn as (options: { data: unknown }) => Promise<unknown>)({ data: input })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
})

describe('listNotifications', () => {
  it('returns an empty list without a user', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await call(listNotifications)).toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('lists notifications with parsed metadata and fallbacks', async () => {
    const rows = [
      {
        id: 'n1',
        type: 'mention',
        metadata: JSON.stringify({ title: 'Hi', body: 'Body' }),
        isRead: false,
        targetPointer: '/idea/1',
        createdAt: '2026-01-01',
      },
      {
        id: 'n2',
        type: null,
        metadata: '{"title":4,"body":2}',
        isRead: 1,
        targetPointer: null,
        createdAt: null,
      },
      { id: 'n3', type: undefined, metadata: 'not json', isRead: 0 },
      { id: 'n4', metadata: null },
      { id: 'n5', metadata: 'null' },
    ]
    mocks.select.mockReturnValue({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          orderBy: vi.fn(() => ({
            limit: vi.fn(async () => rows),
          })),
        })),
      })),
    })

    expect(await call(listNotifications)).toEqual([
      {
        id: 'n1',
        title: 'Hi',
        body: 'Body',
        type: 'mention',
        pointer: '/idea/1',
        isRead: false,
        createdAt: '2026-01-01',
      },
      {
        id: 'n2',
        title: 'Notification',
        body: '',
        type: 'direct',
        pointer: null,
        isRead: true,
        createdAt: '',
      },
      {
        id: 'n3',
        title: 'Notification',
        body: '',
        type: 'direct',
        pointer: undefined,
        isRead: false,
        createdAt: '',
      },
      {
        id: 'n4',
        title: 'Notification',
        body: '',
        type: 'direct',
        pointer: undefined,
        isRead: false,
        createdAt: '',
      },
      {
        id: 'n5',
        title: 'Notification',
        body: '',
        type: 'direct',
        pointer: undefined,
        isRead: false,
        createdAt: '',
      },
    ])
  })
})

describe('unread count', () => {
  it('returns zero without a user', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await call(countUnreadNotifications)).toBe(0)
  })

  it('returns a numeric unread count', async () => {
    mocks.select.mockReturnValue({
      from: vi.fn(() => ({
        where: vi.fn(async () => [{ total: '4' }]),
      })),
    })
    expect(await call(countUnreadNotifications)).toBe(4)

    mocks.select.mockReturnValue({
      from: vi.fn(() => ({
        where: vi.fn(async () => []),
      })),
    })
    expect(await call(countUnreadNotifications)).toBe(0)
  })
})

describe('mark read mutations', () => {
  it('marks one notification read for the signed-in user', async () => {
    const where = vi.fn(async () => undefined)
    const set = vi.fn(() => ({ where }))
    mocks.update.mockReturnValue({ set })
    await expect(call(markNotificationRead, { id: 42 })).resolves.toEqual({ id: '42' })
    expect(mocks.update).toHaveBeenCalled()
    expect(set).toHaveBeenCalledWith({ isRead: true })
    expect(where).toHaveBeenCalledWith(expect.objectContaining({ op: 'and' }))

    mocks.getSession.mockResolvedValueOnce(null)
    await expect(call(markNotificationRead, { id: 'n1' })).rejects.toThrow(
      'Sign in to update notifications',
    )
  })

  it('marks all notifications read for the signed-in user', async () => {
    const where = vi.fn(async () => undefined)
    const set = vi.fn(() => ({ where }))
    mocks.update.mockReturnValue({ set })
    await expect(call(markAllNotificationsRead)).resolves.toEqual({ ok: true })
    expect(set).toHaveBeenCalledWith({ isRead: true })
    expect(where).toHaveBeenCalledWith(expect.objectContaining({ op: 'sql' }))

    mocks.getSession.mockResolvedValueOnce(null)
    await expect(call(markAllNotificationsRead)).rejects.toThrow(
      'Sign in to update notifications',
    )
  })
})
