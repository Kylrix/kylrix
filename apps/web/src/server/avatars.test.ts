import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  inArray: vi.fn((left: unknown, values: unknown[]) => ({ op: 'inArray', left, values })),
  dbQueue: [] as unknown[][],
  select: vi.fn(),
  update: vi.fn(),
  fetch: vi.fn(),
  updates: [] as Array<Record<string, unknown>>,
  schema: {
    account: {
      userId: { col: 'userId' },
      providerId: { col: 'providerId' },
      accountId: { col: 'accountId' },
      accessToken: { col: 'accessToken' },
      idToken: { col: 'idToken' },
      accessTokenExpiresAt: { col: 'accessTokenExpiresAt' },
    },
    user: { id: { col: 'id' }, image: { col: 'image' } },
  },
}))

vi.mock('drizzle-orm', () => ({
  eq: mocks.eq,
  inArray: mocks.inArray,
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select, update: mocks.update },
}))
vi.mock('./db/schema', () => mocks.schema)

const NOW = new Date('2026-03-01T12:00:00.000Z')

let mod: typeof import('./avatars')

function selectChain(rows: unknown[]) {
  const resolved = Promise.resolve(rows)
  const chain = {
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      resolved.then(resolve, reject),
  }
  return { from: vi.fn(() => chain) }
}

function response(body: unknown, ok = true) {
  return { ok, json: async () => body }
}

function jwt(payload: unknown) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `header.${encoded}.signature`
}

function accountRow(overrides: Record<string, unknown> = {}) {
  return {
    userId: 'user-1',
    providerId: 'github',
    accountId: '123',
    accessToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    fallbackImage: null,
    ...overrides,
  }
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  mocks.dbQueue = []
  mocks.updates = []
  mocks.fetch.mockReset()
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.select.mockImplementation(() => {
    const next = mocks.dbQueue.shift() ?? []
    if (next instanceof Error) throw next
    if (typeof next === 'string') throw next
    return selectChain(next)
  })
  mocks.update.mockImplementation(() => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async () => {
        mocks.updates.push(values)
      }),
    })),
  }))
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.resetModules()
  mod = await import('./avatars')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('resolveUserAvatars', () => {
  it('returns early for empty input and filters blank or duplicate ids', async () => {
    await expect(mod.resolveUserAvatars([null, undefined, '', '   '])).resolves.toEqual(new Map())
    expect(mocks.select).not.toHaveBeenCalled()

    mocks.dbQueue.push([accountRow({ userId: 'user-1', accountId: '42' })])
    const resolved = await mod.resolveUserAvatars([
      'user-1',
      'user-1',
      null,
      undefined,
      '',
      ' ',
    ])
    expect(resolved.size).toBe(1)
    expect(resolved.get('user-1')).toBe('https://avatars.githubusercontent.com/u/42?v=4')
  })

  it('chunks user ids in batches of 200', async () => {
    const ids = Array.from({ length: 201 }, (_, index) => `user-${index}`)
    mocks.dbQueue.push([], [])
    await mod.resolveUserAvatars(ids)
    expect(mocks.select).toHaveBeenCalledTimes(2)
    expect(mocks.inArray.mock.calls.map(([, chunk]) => (chunk).length)).toEqual([
      200, 1,
    ])
  })

  it('resolves numeric GitHub avatars and ignores unsupported providers', async () => {
    mocks.dbQueue.push([
      accountRow({ userId: 'user-1', providerId: 'discord', accountId: 'discord-1' }),
      accountRow({ userId: 'user-1', providerId: 'GITHUB', accountId: ' 12345 ' }),
      accountRow({ userId: 'user-1', providerId: 'GitHub', accountId: '12345' }),
    ])
    const resolved = await mod.resolveUserAvatars(['user-1'])
    expect(resolved.get('user-1')).toBe('https://avatars.githubusercontent.com/u/12345?v=4')
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('uses GitHub fallbacks for blank, unsafe, invalid, and failed lookups', async () => {
    mocks.dbQueue.push([
      accountRow({
        userId: 'blank',
        accountId: '  ',
        fallbackImage: 'https://avatars.githubusercontent.com/u/9',
      }),
      accountRow({
        userId: 'unsafe',
        accountId: '',
        fallbackImage: 'https://evilgithubusercontent.com/avatar.png',
      }),
      accountRow({ userId: 'malformed', accountId: '', fallbackImage: 'http://[bad' }),
      accountRow({ userId: 'nonstring', accountId: '', fallbackImage: 123 }),
      accountRow({ userId: 'blank-fallback', accountId: '', fallbackImage: '   ' }),
      accountRow({ userId: 'unsafe-protocol', accountId: '', fallbackImage: 'javascript:x' }),
      accountRow({ userId: 'http', accountId: '', fallbackImage: 'http://githubusercontent.com/x' }),
    ])
    const resolved = await mod.resolveUserAvatars([
      'blank',
      'unsafe',
      'malformed',
      'nonstring',
      'blank-fallback',
      'unsafe-protocol',
      'http',
    ])
    expect(resolved.get('blank')).toBe('https://avatars.githubusercontent.com/u/9')
    expect(resolved.get('unsafe')).toBeNull()
    expect(resolved.get('malformed')).toBeNull()
    expect(resolved.get('nonstring')).toBeNull()
    expect(resolved.get('blank-fallback')).toBeNull()
    expect(resolved.get('unsafe-protocol')).toBeNull()
    expect(resolved.get('http')).toBe('http://githubusercontent.com/x')
  })

  it('fetches and caches GitHub avatars from account names', async () => {
    const row = accountRow({
      userId: 'octo',
      accountId: 'octocat',
      fallbackImage: 'https://avatars.githubusercontent.com/u/1',
    })
    const fetchSpy = mocks.fetch
    fetchSpy.mockResolvedValueOnce(
      response({ avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=4' }),
    )
    mocks.dbQueue.push([row], [row])
    const first = await mod.resolveUserAvatars(['octo'])
    expect(first.get('octo')).toBe('https://avatars.githubusercontent.com/u/583231?v=4')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0][0]).toBe('https://api.github.com/users/octocat')
    expect(fetchSpy.mock.calls[0][1]).toMatchObject({
      cache: 'no-store',
      headers: expect.objectContaining({
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Kylrix-Avatar-Resolver',
      }),
      signal: expect.any(AbortSignal),
    })

    const cached = await mod.resolveUserAvatars(['octo'])
    expect(cached.get('octo')).toBe('https://avatars.githubusercontent.com/u/583231?v=4')
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(10 * 60 * 1000)
    fetchSpy.mockResolvedValueOnce(
      response({ avatar_url: 'https://avatars.githubusercontent.com/u/583231?v=5' }),
    )
    mocks.dbQueue.push([row])
    const refreshed = await mod.resolveUserAvatars(['octo'])
    expect(refreshed.get('octo')).toBe('https://avatars.githubusercontent.com/u/583231?v=5')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('falls back when GitHub lookups return invalid data, non-ok, or throw', async () => {
    const invalid = accountRow({
      userId: 'invalid',
      accountId: 'invalid-user',
      fallbackImage: 'https://avatars.githubusercontent.com/u/2',
    })
    const badResponse = accountRow({
      userId: 'bad-response',
      accountId: 'bad-user',
    })
    const throws = accountRow({
      userId: 'throws',
      accountId: 'throw-user',
      fallbackImage: 'https://avatars.githubusercontent.com/u/3',
    })
    const fetchSpy = mocks.fetch
    fetchSpy
      .mockResolvedValueOnce(response({ avatar_url: 'javascript:alert(1)' }))
      .mockResolvedValueOnce(response({}, false))
      .mockRejectedValueOnce(new Error('network'))

    mocks.dbQueue.push([invalid, badResponse, throws])
    const resolved = await mod.resolveUserAvatars([
      'invalid',
      'bad-response',
      'throws',
    ])
    expect(resolved.get('invalid')).toBe('https://avatars.githubusercontent.com/u/2')
    expect(resolved.get('bad-response')).toBeNull()
    expect(resolved.get('throws')).toBe('https://avatars.githubusercontent.com/u/3')

    mocks.dbQueue.push([invalid])
    await mod.resolveUserAvatars(['invalid'])
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('resolves Google avatars from id tokens without network calls', async () => {
    const picture = 'https://lh3.googleusercontent.com/a/picture'
    mocks.dbQueue.push([
      accountRow({
        userId: 'google-user',
        providerId: 'Google',
        accountId: 'g-1',
        idToken: jwt({ picture }),
        accessToken: 'unused',
        fallbackImage: 'https://lh3.googleusercontent.com/a/fallback',
      }),
    ])
    const resolved = await mod.resolveUserAvatars(['google-user'])
    expect(resolved.get('google-user')).toBe(picture)
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('falls back for missing, invalid, blank, and unsafe Google token/fallback values', async () => {
    const invalidTokens = [
      null,
      'no-dots',
      'a.invalid-base64!.c',
      jwt([1, 2]),
      jwt(42),
    ]
    const ids = invalidTokens.map((_, index) => `token-${index}`)
    mocks.dbQueue.push(
      invalidTokens.map((idToken, index) =>
        accountRow({
          userId: `token-${index}`,
          providerId: 'google',
          accountId: `g-${index}`,
          idToken,
          fallbackImage:
            index === 0
              ? 'https://lh3.googleusercontent.com/a/fallback'
              : index === 1
                ? 'https://evilgoogleusercontent.com/x'
                : index === 2
                  ? 'not a url'
                  : index === 3
                    ? 'https://googleusercontent.com/x'
                    : null,
        }),
      ),
    )
    const resolved = await mod.resolveUserAvatars(ids)
    expect(resolved.get('token-0')).toBe('https://lh3.googleusercontent.com/a/fallback')
    expect(resolved.get('token-1')).toBeNull()
    expect(resolved.get('token-2')).toBeNull()
    expect(resolved.get('token-3')).toBe('https://googleusercontent.com/x')
    expect(resolved.get('token-4')).toBeNull()
  })

  it('skips expired or missing Google access tokens', async () => {
    const fetchSpy = mocks.fetch
    mocks.dbQueue.push([
      accountRow({
        userId: 'expired',
        providerId: 'google',
        accountId: 'g-exp',
        accessToken: 'token',
        accessTokenExpiresAt: new Date(NOW.getTime()),
        fallbackImage: 'https://lh3.googleusercontent.com/a/fallback',
      }),
      accountRow({
        userId: 'no-token',
        providerId: 'google',
        accountId: 'g-none',
        accessToken: '   ',
        fallbackImage: 'https://lh3.googleusercontent.com/a/fallback',
      }),
      accountRow({
        userId: 'no-expiry',
        providerId: 'google',
        accountId: 'g-noexp',
        accessToken: 'token',
        fallbackImage: 'https://lh3.googleusercontent.com/a/fallback',
      }),
    ])
    fetchSpy.mockResolvedValueOnce(
      response({ picture: 'https://lh3.googleusercontent.com/a/fetched' }),
    )
    const resolved = await mod.resolveUserAvatars(['expired', 'no-token', 'no-expiry'])
    expect(resolved.get('expired')).toBe('https://lh3.googleusercontent.com/a/fallback')
    expect(resolved.get('no-token')).toBe('https://lh3.googleusercontent.com/a/fallback')
    expect(resolved.get('no-expiry')).toBe('https://lh3.googleusercontent.com/a/fetched')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://openidconnect.googleapis.com/v1/userinfo',
    )
    expect(fetchSpy.mock.calls[0][1]).toMatchObject({
      headers: { Authorization: 'Bearer token', Accept: 'application/json' },
    })
  })

  it('caches Google userinfo lookups, falls back on failures, and refreshes after expiry', async () => {
    const fallback = 'https://lh3.googleusercontent.com/a/fallback'
    const row = accountRow({
      userId: 'google-cache',
      providerId: 'google',
      accountId: 'g-cache',
      accessToken: 'token',
      fallbackImage: fallback,
    })
    const fetchSpy = mocks.fetch
    fetchSpy.mockResolvedValueOnce(
      response({ picture: 'https://lh3.googleusercontent.com/a/first' }),
    )
    mocks.dbQueue.push([row], [row])
    expect((await mod.resolveUserAvatars(['google-cache'])).get('google-cache')).toBe(
      'https://lh3.googleusercontent.com/a/first',
    )
    expect((await mod.resolveUserAvatars(['google-cache'])).get('google-cache')).toBe(
      'https://lh3.googleusercontent.com/a/first',
    )
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(10 * 60 * 1000)
    fetchSpy.mockResolvedValueOnce(response({ picture: 'not-valid' }))
    mocks.dbQueue.push([row], [row])
    expect((await mod.resolveUserAvatars(['google-cache'])).get('google-cache')).toBe(fallback)
    expect((await mod.resolveUserAvatars(['google-cache'])).get('google-cache')).toBe(fallback)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    const failing = accountRow({
      userId: 'google-fail',
      providerId: 'google',
      accountId: 'g-fail',
      accessToken: 'token',
      fallbackImage: fallback,
    })
    const throwing = accountRow({
      userId: 'google-throw',
      providerId: 'google',
      accountId: 'g-throw',
      accessToken: 'token',
    })
    fetchSpy.mockResolvedValueOnce(response({}, false)).mockRejectedValueOnce(new Error('down'))
    mocks.dbQueue.push([failing], [throwing])
    const failed = await mod.resolveUserAvatars(['google-fail', 'google-throw'])
    expect(failed.get('google-fail')).toBe(fallback)
    expect(failed.get('google-throw')).toBeNull()
  })

  it('prefers GitHub over Google while continuing after a GitHub failure', async () => {
    mocks.dbQueue.push([
      accountRow({
        userId: 'prefer',
        providerId: 'google',
        accountId: 'g',
        idToken: jwt({ picture: 'https://lh3.googleusercontent.com/a/google' }),
      }),
      accountRow({ userId: 'prefer', providerId: 'github', accountId: '99' }),
      accountRow({ userId: 'fallback', providerId: 'github', accountId: '' }),
      accountRow({
        userId: 'fallback',
        providerId: 'google',
        accountId: 'g2',
        idToken: jwt({ picture: 'https://lh3.googleusercontent.com/a/from-google' }),
      }),
    ])
    const resolved = await mod.resolveUserAvatars(['prefer', 'fallback'])
    expect(resolved.get('prefer')).toBe('https://avatars.githubusercontent.com/u/99?v=4')
    expect(resolved.get('fallback')).toBe('https://lh3.googleusercontent.com/a/from-google')
  })

  it('logs account query errors and resolves null avatars', async () => {
    mocks.select.mockImplementationOnce(() => {
      throw new Error('db down')
    })
    const errorResult = await mod.resolveUserAvatars(['user-1'])
    expect(errorResult.get('user-1')).toBeNull()
    expect(console.warn).toHaveBeenCalledWith(
      '[avatars] Failed to load connected accounts:',
      'db down',
    )

    mocks.select.mockImplementationOnce(() => {
      throw 'string failure'
    })
    await mod.resolveUserAvatars(['user-2'])
    expect(console.warn).toHaveBeenCalledWith(
      '[avatars] Failed to load connected accounts:',
      'string failure',
    )
  })
})

describe('resolveUserAvatar', () => {
  it('returns null for missing ids and delegates for valid ids', async () => {
    await expect(mod.resolveUserAvatar(null)).resolves.toBeNull()
    await expect(mod.resolveUserAvatar('  ')).resolves.toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()

    mocks.dbQueue.push([accountRow({ userId: 'user-1', accountId: '7' })])
    await expect(mod.resolveUserAvatar('user-1')).resolves.toBe(
      'https://avatars.githubusercontent.com/u/7?v=4',
    )
  })
})

describe('syncUserImageForUser', () => {
  it('returns null for empty ids without database work', async () => {
    await expect(mod.syncUserImageForUser('')).resolves.toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('updates the stored image only when it changes', async () => {
    const avatar = 'https://avatars.githubusercontent.com/u/5?v=4'
    mocks.dbQueue.push(
      [accountRow({ userId: 'user-1', accountId: '5' })],
      [{ image: 'https://old.example/avatar.png' }],
    )
    await expect(mod.syncUserImageForUser('user-1')).resolves.toBe(avatar)
    expect(mocks.updates).toEqual([{ image: avatar }])

    mocks.updates = []
    mocks.dbQueue.push(
      [accountRow({ userId: 'user-1', accountId: '5' })],
      [{ image: avatar }],
    )
    await expect(mod.syncUserImageForUser('user-1')).resolves.toBe(avatar)
    expect(mocks.updates).toEqual([])

    mocks.dbQueue.push([accountRow({ userId: 'user-1', accountId: '5' })], [])
    await expect(mod.syncUserImageForUser('user-1')).resolves.toBe(avatar)
    expect(mocks.updates).toEqual([])

    mocks.updates = []
    mocks.dbQueue.push([accountRow({ userId: 'user-1', accountId: '5' })], [{}])
    await expect(mod.syncUserImageForUser('user-1')).resolves.toBe(avatar)
    expect(mocks.updates).toEqual([{ image: avatar }])
  })

  it('logs sync failures and still returns the resolved avatar', async () => {
    const avatar = 'https://avatars.githubusercontent.com/u/6?v=4'
    mocks.dbQueue.push([accountRow({ userId: 'user-1', accountId: '6' })], new Error('sync failed') as any)
    await expect(mod.syncUserImageForUser('user-1')).resolves.toBe(avatar)
    expect(console.warn).toHaveBeenCalledWith(
      '[avatars] Failed to sync account image:',
      'sync failed',
    )

    mocks.dbQueue.push([accountRow({ userId: 'user-2', accountId: '6' })], 'sync string' as any)
    await expect(mod.syncUserImageForUser('user-2')).resolves.toBe(avatar)
    expect(console.warn).toHaveBeenCalledWith(
      '[avatars] Failed to sync account image:',
      'sync string',
    )
  })
})
