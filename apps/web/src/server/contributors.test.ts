import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getRequestHeaders: vi.fn(() => ({})),
  getSession: vi.fn(),
  dbQueue: [] as unknown[][],
  select: vi.fn(),
  fetch: vi.fn(),
  schema: {
    user: {
      id: { col: 'id' },
      username: { col: 'username' },
      isContributor: { col: 'isContributor' },
      contributorLastCheckedAt: { col: 'lastChecked' },
    },
    account: { userId: { col: 'userId' }, providerId: { col: 'providerId' }, accountId: { col: 'accountId' } },
    subscriptions: { userId: { col: 'userId' }, metadata: { col: 'metadata' } },
    profiles: { username: { col: 'username' }, userId: { col: 'userId' } },
  },
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      validator: (fn: (input: unknown) => unknown) => {
        validate = fn
        return builder
      },
      handler: (handler: (ctx: { data: unknown }) => unknown) => (options?: { data?: unknown }) =>
        handler({
          data: validate(options && 'data' in options ? options.data : undefined),
        }),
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
}))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
  schema: mocks.schema,
}))

const NOW = new Date('2026-03-01T12:00:00.000Z')

let mod: typeof import('./contributors')

function response(body: unknown, ok = true) {
  return { ok, json: async () => body }
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.dbQueue = []
  mocks.fetch.mockReset()
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.getSession.mockResolvedValue(null)
  mocks.select.mockImplementation(() => {
    const rows = mocks.dbQueue.shift() ?? []
    return {
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => rows),
        })),
      })),
    }
  })
  vi.resetModules()
  mod = await import('./contributors')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('getContributorOverviewForUser', () => {
  it('returns null for empty user ids', async () => {
    await expect(mod.getContributorOverviewForUser('')).resolves.toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('resolves GitHub accounts, recent commits, grace periods, and caches results', async () => {
    mocks.dbQueue.push(
      [{ isContributor: 0, lastChecked: '2026-02-01T00:00:00.000Z' }],
      [{ accountId: '123/abc' }],
      [],
    )
    mocks.fetch
      .mockResolvedValueOnce(response({ login: 'octocat' }))
      .mockResolvedValueOnce(
        response([
          {
            sha: 'abcdef1234567890',
            html_url: 'https://github.com/Kylrix/kylrix/commit/abcdef1',
            commit: { message: 'Fix bug\n\nDetails', author: { date: '2026-02-20T00:00:00.000Z' } },
          },
          {
            sha: 'deadbeefcafebabe',
            commit: { committer: { date: '2026-02-10T00:00:00.000Z' } },
          },
          {
            sha: '',
            commit: { message: 'Old' },
            html_url: '',
          },
          {
            html_url: 'https://github.com/Kylrix/kylrix/commit/no-sha',
            commit: { message: 'No sha' },
          },
        ]),
      )

    const overview = await mod.getContributorOverviewForUser('user-1')
    expect(overview).toEqual({
      isContributor: false,
      githubUsername: 'octocat',
      recentCommits: [
        {
          sha: 'abcdef1',
          message: 'Fix bug',
          url: 'https://github.com/Kylrix/kylrix/commit/abcdef1',
          date: '2026-02-20T00:00:00.000Z',
        },
        {
          sha: 'deadbee',
          message: 'Commit',
          url: 'https://github.com/Kylrix/kylrix/commit/deadbeefcafebabe',
          date: '2026-02-10T00:00:00.000Z',
        },
      ],
      graceEndsAt: new Date(new Date('2026-02-20T00:00:00.000Z').getTime() + 30 * 86400000).toISOString(),
      checkedAt: '2026-02-01T00:00:00.000Z',
    })
    expect(mocks.fetch.mock.calls[0][0]).toBe('https://api.github.com/user/123%2Fabc')
    expect(mocks.fetch.mock.calls[0][1]).toMatchObject({
      cache: 'no-store',
      headers: expect.objectContaining({ 'X-GitHub-Api-Version': '2022-11-28' }),
      signal: expect.any(AbortSignal),
    })
    const commitsUrl = new URL(String(mocks.fetch.mock.calls[1][0]))
    expect(commitsUrl.pathname).toBe('/repos/Kylrix/kylrix/commits')
    expect(commitsUrl.searchParams.get('sha')).toBe('run')
    expect(commitsUrl.searchParams.get('author')).toBe('octocat')
    expect(commitsUrl.searchParams.get('per_page')).toBe('6')

    const callCount = mocks.select.mock.calls.length
    await expect(mod.getContributorOverviewForUser('user-1')).resolves.toEqual(overview)
    expect(mocks.select.mock.calls.length).toBe(callCount)
    expect(mocks.fetch).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(5 * 60 * 1000 + 1)
    mocks.dbQueue.push(
      [{ isContributor: 1, lastChecked: null }],
      [],
      [{ metadata: JSON.stringify({ contributorGrant: true, expiresAt: '2026-04-01T00:00:00.000Z', githubUsername: 'meta-gh' }) }],
    )
    mocks.fetch.mockReset()
    mocks.fetch.mockResolvedValueOnce(response([], false))
    const refreshed = await mod.getContributorOverviewForUser('user-1')
    expect(refreshed).toEqual({
      isContributor: true,
      githubUsername: 'meta-gh',
      recentCommits: [],
      graceEndsAt: '2026-04-01T00:00:00.000Z',
      checkedAt: null,
    })
  })

  it('reads contributor grants from subscription metadata defensively', async () => {
    mocks.dbQueue.push(
      [{ isContributor: 1, lastChecked: 'invalid-date' }],
      [{ accountId: '42' }],
      [
        { metadata: null },
        { metadata: 'not-json' },
        { metadata: '[]' },
        { metadata: 'null' },
        { metadata: JSON.stringify({ contributorGrant: false }) },
        {
          metadata: JSON.stringify({
            contributorGrant: true,
            expiresAt: '',
            githubUsername: 42,
          }),
        },
        {
          metadata: JSON.stringify({
            contributorGrant: true,
            expiresAt: '2026-03-15T00:00:00.000Z',
            githubUsername: 'meta-user',
          }),
        },
      ],
    )
    mocks.fetch.mockResolvedValueOnce(response({ login: '' }))
    mocks.fetch.mockResolvedValueOnce(response({ not: 'array' }))

    const overview = await mod.getContributorOverviewForUser('user-2')
    expect(overview).toEqual({
      isContributor: true,
      githubUsername: 'meta-user',
      recentCommits: [],
      graceEndsAt: '2026-03-15T00:00:00.000Z',
      checkedAt: 'invalid-date',
    })
    expect(mocks.fetch.mock.calls[0][0]).toBe('https://api.github.com/user/42')
  })

  it('computes grace from checkedAt and tolerates invalid commit dates', async () => {
    mocks.dbQueue.push(
      [{ isContributor: 0, lastChecked: '2026-02-01T00:00:00.000Z' }],
      [{ accountId: '7' }],
      [],
    )
    mocks.fetch
      .mockResolvedValueOnce(response({ login: 'meta-user' }))
      .mockResolvedValueOnce(
        response([
          { sha: 'abc1234', html_url: 'https://github.com/x', commit: { message: 'No date' } },
        ]),
      )
    const overview = await mod.getContributorOverviewForUser('user-3')
    expect(overview?.githubUsername).toBe('meta-user')
    expect(overview?.recentCommits).toEqual([
      { sha: 'abc1234', message: 'No date', url: 'https://github.com/x', date: '' },
    ])
    expect(overview?.graceEndsAt).toBe(
      new Date(new Date('2026-02-01T00:00:00.000Z').getTime() + 30 * 86400000).toISOString(),
    )
  })

  it('ignores unparseable last-checked timestamps', async () => {
    mocks.dbQueue.push([{ isContributor: 0, lastChecked: 'invalid-date' }], [], [])
    await expect(mod.getContributorOverviewForUser('user-invalid-check')).resolves.toEqual({
      isContributor: false,
      githubUsername: null,
      recentCommits: [],
      graceEndsAt: null,
      checkedAt: 'invalid-date',
    })
  })

  it('returns null when database queries fail', async () => {
    mocks.select.mockImplementation(() => {
      throw new Error('db down')
    })
    await expect(mod.getContributorOverviewForUser('user-4')).resolves.toBeNull()
  })

  it('handles non-ok and failed GitHub responses', async () => {
    mocks.dbQueue.push([{ isContributor: 0, lastChecked: null }], [{ accountId: 'net' }], [])
    mocks.fetch.mockRejectedValueOnce(new Error('network'))
    await expect(mod.getContributorOverviewForUser('user-5')).resolves.toEqual({
      isContributor: false,
      githubUsername: null,
      recentCommits: [],
      graceEndsAt: null,
      checkedAt: null,
    })

    mocks.dbQueue.push([{ isContributor: 0, lastChecked: null }], [{ accountId: 'bad' }], [])
    mocks.fetch.mockResolvedValueOnce(response({ login: 'ignored' }, false))
    await expect(mod.getContributorOverviewForUser('user-6')).resolves.toEqual({
      isContributor: false,
      githubUsername: null,
      recentCommits: [],
      graceEndsAt: null,
      checkedAt: null,
    })
  })
})

describe('getMyContributorOverview', () => {
  it('returns null without a session and delegates for sessions', async () => {
    await expect(mod.getMyContributorOverview()).resolves.toBeNull()
    mocks.getSession.mockResolvedValueOnce({ user: { id: 'session-user' } })
    mocks.dbQueue.push([{ isContributor: 1, lastChecked: null }], [], [])
    await expect(mod.getMyContributorOverview()).resolves.toMatchObject({
      isContributor: true,
    })
    expect(mocks.getRequestHeaders).toHaveBeenCalled()
  })
})

describe('getContributorOverviewForUsername', () => {
  it('rejects missing or whitespace usernames', async () => {
    await expect(mod.getContributorOverviewForUsername({ data: null })).resolves.toBeNull()
    await expect(mod.getContributorOverviewForUsername({ data: {} })).resolves.toBeNull()
    await expect(
      mod.getContributorOverviewForUsername({ data: { username: '  @  ' } }),
    ).resolves.toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('resolves handles through profiles, user ids, and usernames', async () => {
    mocks.dbQueue.push(
      [{ userId: 'profile-user' }],
      [{ isContributor: 1, lastChecked: null }],
      [],
      [],
    )
    await expect(
      mod.getContributorOverviewForUsername({ data: { username: ' @Alice ' } }),
    ).resolves.toMatchObject({ isContributor: true })

    mocks.dbQueue.push(
      [],
      [{ id: 'id-user' }],
      [{ isContributor: 0, lastChecked: null }],
      [],
      [],
    )
    await expect(
      mod.getContributorOverviewForUsername({ data: { username: 'exact-id' } }),
    ).resolves.toMatchObject({ isContributor: false })

    mocks.dbQueue.push(
      [],
      [],
      [{ id: 'handle-user' }],
      [{ isContributor: 0, lastChecked: null }],
      [],
      [],
    )
    await expect(
      mod.getContributorOverviewForUsername({ data: { username: 'Handle' } }),
    ).resolves.toMatchObject({ isContributor: false })

    mocks.dbQueue.push([], [], [])
    await expect(
      mod.getContributorOverviewForUsername({ data: { username: 'nobody' } }),
    ).resolves.toBeNull()
  })
})
