import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  select: vi.fn(),
  builders: [] as Array<{
    where: unknown
    orderBy: unknown
    limit: unknown
    leftJoin: unknown
  }>,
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
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  like: vi.fn((left: unknown, right: unknown) => ({ op: 'like', left, right })),
  or: vi.fn((...parts: unknown[]) => ({ op: 'or', parts })),
  sql: Object.assign(
    vi.fn((...args: unknown[]) => ({ op: 'sql', args })),
    {},
  ) as unknown as (...args: unknown[]) => unknown,
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
const schema = vi.hoisted(() => ({
  profiles: {
    userId: 'profiles.userId',
    username: 'profiles.username',
    displayName: 'profiles.displayName',
    avatar: 'profiles.avatar',
  },
  user: {
    id: 'user.id',
    name: 'user.name',
    username: 'user.username',
    displayUsername: 'user.displayUsername',
    email: 'user.email',
    image: 'user.image',
    updatedAt: 'user.updatedAt',
  },
}))
vi.mock('./db/schema', () => schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
  schema,
}))

import {
  normalizeUserQueryTokens,
  queryUserDirectory,
  searchUsers,
  toIsoTimestamp,
} from './user-search'

function mockDirectory(rows: unknown[]) {
  const captured: {
    where?: unknown
    orderBy?: unknown
    limit?: unknown
    leftJoin?: unknown
  } = {}
  mocks.builders.push(captured as never)
  mocks.select.mockImplementation(() => ({
    from: vi.fn(() => ({
      leftJoin: vi.fn((_table: unknown, _condition: unknown) => {
        captured.leftJoin = true
        return {
          where: vi.fn((clause: unknown) => {
            captured.where = clause
            return {
              orderBy: vi.fn((order: unknown) => {
                captured.orderBy = order
                return {
                  limit: vi.fn(async (limit: number) => {
                    captured.limit = limit
                    return rows
                  }),
                }
              }),
            }
          }),
        }
      }),
    })),
  }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReset()
  mocks.builders.length = 0
  mocks.getSession.mockResolvedValue({ user: { id: 'me' } })
})

describe('user search helpers', () => {
  it('normalizes timestamps across supported inputs', () => {
    const iso = '2026-03-01T00:00:00.000Z'
    expect(toIsoTimestamp(new Date(iso))).toBe(iso)
    expect(toIsoTimestamp(new Date('invalid'))).toBe('')
    expect(toIsoTimestamp(1772323200)).toBe(iso)
    expect(toIsoTimestamp(1772323200000)).toBe(iso)
    expect(toIsoTimestamp(Number.NaN)).toBe('')
    expect(toIsoTimestamp(` ${iso} `)).toBe(iso)
    expect(toIsoTimestamp('1772323200')).toBe(iso)
    expect(toIsoTimestamp('  ')).toBe('')
    expect(toIsoTimestamp('not a date')).toBe('')
    expect(toIsoTimestamp('1772323200000')).toBe(iso)
    expect(toIsoTimestamp(null)).toBe('')
    expect(toIsoTimestamp({})).toBe('')
    expect(toIsoTimestamp(1e308)).toBe('')
    expect(toIsoTimestamp('9'.repeat(200))).toBe('')
    expect(toIsoTimestamp('9'.repeat(400))).toBe('')
  })

  it('normalizes query tokens and caps them', () => {
    expect(normalizeUserQueryTokens('  @@Alice   BOB  ')).toEqual(['alice', 'bob'])
    expect(normalizeUserQueryTokens('  ')).toEqual([])
    expect(normalizeUserQueryTokens('@@@@')).toEqual([])
    expect(normalizeUserQueryTokens('a b c d e f g h')).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })

  it('returns empty directory results for blank tokens', async () => {
    await expect(queryUserDirectory({ tokens: [' ', '@@'] })).resolves.toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('queries the directory with normalized tokens, raw matching, and clamped limits', async () => {
    mockDirectory([{ id: 'u1' }])
    await expect(
      queryUserDirectory({
        tokens: ['@@Alice', ' ', 'SMITH Team Extra A B C'],
        rawQuery: ' Alice@Example.test ',
        fetchLimit: 400.9,
      }),
    ).resolves.toEqual([{ id: 'u1' }])
    const first = mocks.builders[0]
    expect(first.leftJoin).toBe(true)
    expect(first.limit).toBe(200)
    expect(JSON.stringify(first.where)).toContain('user.email')
    expect(JSON.stringify(first.where)).toContain('%alice%')
    expect(JSON.stringify(first.where)).toContain('%smith team extra a b c%')

    mockDirectory([])
    await queryUserDirectory({ tokens: ['alice'], fetchLimit: 0 })
    expect(mocks.builders[1].limit).toBe(1)
    mockDirectory([])
    await queryUserDirectory({ tokens: ['alice'] })
    expect(mocks.builders[2].limit).toBe(60)

    mockDirectory([])
    await queryUserDirectory({
      tokens: ['alice'],
      rawQuery: '@alice',
      fetchLimit: Number.NaN,
    })
    expect(JSON.stringify(mocks.builders[3].where)).not.toContain('user.email')
    expect(mocks.builders[3].limit).toBe(60)
  })
})

describe('searchUsers server function', () => {
  const call = (input?: unknown) =>
    (searchUsers as unknown as (options?: { data?: unknown }) => Promise<unknown>)({ data: input })

  it('returns empty results without a session or meaningful query', async () => {
    mocks.getSession.mockResolvedValue(null)
    await expect(call({ query: 'alice' })).resolves.toEqual([])

    mocks.getSession.mockResolvedValue({ user: { id: 'me' } })
    for (const query of ['', 'a', '@a', '@@@']) {
      await expect(call({ query })).resolves.toEqual([])
    }
    await expect(call(null)).resolves.toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('ranks, maps, and limits directory users', async () => {
    mockDirectory([
      {
        id: 'me',
        name: 'Alice Smith',
        username: 'alice',
        displayUsername: null,
        image: 'me.png',
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: new Date('2026-02-01T00:00:00.000Z'),
      },
      {
        id: 'u2',
        name: '',
        username: null,
        displayUsername: 'alice2',
        image: null,
        profileUsername: 'alice',
        profileDisplayName: 'Alice Profile',
        profileAvatar: 'profile.png',
        updatedAt: null,
      },
      {
        id: 'u3',
        name: 'Malice',
        username: 'xalice',
        displayUsername: null,
        image: null,
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: 1772323200,
      },
      {
        id: 'u4',
        name: 'Alice',
        username: 'other',
        displayUsername: null,
        image: null,
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: 'bad',
      },
      {
        id: 'alice-extra',
        name: 'Zed',
        username: 'z',
        displayUsername: null,
        image: null,
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: null,
      },
    ])
    const results = await call({ query: ' @alice ', limit: 4 })
    expect(mocks.builders[0].limit).toBe(30)
    expect(results).toEqual([
      {
        id: 'me',
        name: 'Alice Smith',
        username: 'alice',
        image: 'me.png',
        updatedAt: '2026-02-01T00:00:00.000Z',
        isSelf: true,
      },
      {
        id: 'u2',
        name: 'Alice Profile',
        username: 'alice',
        image: 'profile.png',
        updatedAt: '',
        isSelf: false,
      },
      {
        id: 'u3',
        name: 'Malice',
        username: 'xalice',
        image: null,
        updatedAt: '2026-03-01T00:00:00.000Z',
        isSelf: false,
      },
      {
        id: 'u4',
        name: 'Alice',
        username: 'other',
        image: null,
        updatedAt: '',
        isSelf: false,
      },
    ])
  })

  it('scores username and name exact, prefix, and contains matches', async () => {
    const base = {
      displayUsername: null,
      image: null,
      profileUsername: null,
      profileDisplayName: null,
      profileAvatar: null,
      updatedAt: null,
    }
    mockDirectory([
      { ...base, id: 'name-includes', name: 'The Alice Files', username: 'n1' },
      { ...base, id: 'name-starts', name: 'Alice In Wonderland', username: 'n2' },
      { ...base, id: 'name-exact', name: 'Alice', username: 'n3' },
      { ...base, id: 'username-starts', name: 'Zed', username: 'alice-handle' },
    ])
    const results = await call({ query: 'alice', limit: 10 })
    expect(results.map((row) => row.id)).toEqual([
      'username-starts',
      'name-exact',
      'name-starts',
      'name-includes',
    ])
  })

  it('breaks score ties by username, profile username, empty fallback, and name', async () => {
    const base = {
      displayUsername: null,
      image: null,
      profileDisplayName: null,
      profileAvatar: null,
      updatedAt: null,
    }

    mockDirectory([
      { ...base, id: 'u-bob', name: 'Row B', username: 'bob', profileUsername: null },
      { ...base, id: 'u-amy', name: 'Row A', username: 'amy', profileUsername: null },
    ])
    const byUsername = await call({ query: 'qqq', limit: 10 })
    expect(byUsername.map((row) => row.id)).toEqual(['u-amy', 'u-bob'])

    mockDirectory([
      { ...base, id: 'p-zeta', name: 'Row B', username: null, profileUsername: 'zeta' },
      { ...base, id: 'p-alpha', name: 'Row A', username: null, profileUsername: 'alpha' },
    ])
    const byProfile = await call({ query: 'qqq', limit: 10 })
    expect(byProfile.map((row) => row.id)).toEqual(['p-alpha', 'p-zeta'])

    mockDirectory([
      { ...base, id: 'n-b', name: 'Name B', username: null, profileUsername: null },
      { ...base, id: 'n-a', name: 'Name A', username: null, profileUsername: null },
    ])
    const byName = await call({ query: 'qqq', limit: 10 })
    expect(byName.map((row) => row.id)).toEqual(['n-a', 'n-b'])
  })

  it('matches exact ids, returns empty rows early, and defaults names', async () => {
    mockDirectory([])
    await expect(call({ query: 'alice', limit: 2 })).resolves.toEqual([])

    mockDirectory([
      {
        id: 'alice',
        name: 'x'.repeat(200),
        username: null,
        displayUsername: null,
        image: null,
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: null,
      },
      {
        id: 'u2',
        name: '',
        username: null,
        displayUsername: null,
        image: null,
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: null,
      },
    ])
    const results = await call({ query: 'alice', limit: 2 })
    expect(results).toEqual([
      {
        id: 'alice',
        name: 'x'.repeat(200),
        username: null,
        image: null,
        updatedAt: '',
        isSelf: false,
      },
      {
        id: 'u2',
        name: 'Kylrix user',
        username: null,
        image: null,
        updatedAt: '',
        isSelf: false,
      },
    ])

    mockDirectory([
      {
        id: 'u3',
        name: '',
        username: 'handle',
        displayUsername: null,
        image: null,
        profileUsername: null,
        profileDisplayName: null,
        profileAvatar: null,
        updatedAt: null,
      },
    ])
    const fallback = await call({ query: 'handle' })
    expect(fallback).toEqual([
      {
        id: 'u3',
        name: 'handle',
        username: 'handle',
        image: null,
        updatedAt: '',
        isSelf: false,
      },
    ])
  })

  it('clamps validator limits and slices queries', async () => {
    mockDirectory([])
    await call({ query: '  alice  ', limit: 99 })
    expect(mocks.builders[0].limit).toBe(80)

    mockDirectory([])
    await call({ query: 'alice', limit: 0 })
    expect(mocks.builders[1].limit).toBe(30)

    mockDirectory([])
    await call({ query: 'alice', limit: 2.9 })
    expect(mocks.builders[2].limit).toBe(30)

    mockDirectory([])
    await call({ query: 'alice', limit: Number.NaN })
    expect(mocks.builders[3].limit).toBe(32)

    mockDirectory([])
    await call({ query: 'alice', limit: Number.POSITIVE_INFINITY })
    expect(mocks.builders[4].limit).toBe(32)
  })
})
