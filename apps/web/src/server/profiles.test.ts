import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const schema = {
    profiles: {
      id: { col: 'profiles.id' },
      userId: { col: 'profiles.userId' },
      username: { col: 'profiles.username' },
      displayName: { col: 'profiles.displayName' },
      bio: { col: 'profiles.bio' },
      website: { col: 'profiles.website' },
      socialLinks: { col: 'profiles.socialLinks' },
      metadata: { col: 'profiles.metadata' },
      avatar: { col: 'profiles.avatar' },
      status: { col: 'profiles.status' },
      isPublic: { col: 'profiles.isPublic' },
      createdAt: { col: 'profiles.createdAt' },
      updatedAt: { col: 'profiles.updatedAt' },
    },
    user: {
      id: { col: 'user.id' },
      name: { col: 'user.name' },
      username: { col: 'user.username' },
      email: { col: 'user.email' },
      createdAt: { col: 'user.createdAt' },
    },
  }
  return {
    schema,
    ulid: vi.fn(() => 'profile-id-1'),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    getSession: vi.fn(),
    getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
    resolveUserAvatar: vi.fn(),
    ensureUsernameForUser: vi.fn(),
    select: vi.fn(),
    selectQueue: [] as unknown[],
    selectCalls: [] as Array<{ fields: Record<string, unknown> }>,
    update: vi.fn(),
    updateCalls: [] as Array<{
      table: unknown
      values: Record<string, unknown>
      condition: unknown
    }>,
    insert: vi.fn(),
    insertCalls: [] as Array<{
      table: unknown
      values: Record<string, unknown>
      conflict: string
    }>,
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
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
vi.mock('drizzle-orm', () => ({ eq: mocks.eq }))
vi.mock('./auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('./avatars', () => ({
  resolveUserAvatar: mocks.resolveUserAvatar,
}))
vi.mock('./db/client', () => ({
  db: {
    select: mocks.select,
    update: mocks.update,
    insert: mocks.insert,
  },
}))
vi.mock('./db/schema', () => mocks.schema)
vi.mock('./usernames', () => ({
  ensureUsernameForUser: mocks.ensureUsernameForUser,
}))

import {
  ensureProfileForUser,
  getMyProfileDetails,
  getPublicProfile,
  getPublicProfileForUsername,
  normalizeUsername,
  updateProfileDetails,
  updateProfileForUser,
} from './profiles'

const makeSelectChain = (rows: unknown[]) => {
  const promise = Promise.resolve(rows)
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
  }
  chain.then = promise.then.bind(promise)
  return chain
}

const callServerFn = async (fn: unknown, data?: unknown) => {
  const wrapped = fn as (options?: { data?: unknown }) => Promise<unknown>
  return data === undefined ? wrapped() : wrapped({ data })
}

const banner = {
  mode: 'solid' as const,
  from: '#112233',
  to: '#445566',
  angle: 90,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.selectQueue = []
  mocks.selectCalls = []
  mocks.updateCalls = []
  mocks.insertCalls = []
  mocks.ulid.mockReset()
  mocks.ulid.mockReturnValue('profile-id-1')
  mocks.resolveUserAvatar.mockReset()
  mocks.resolveUserAvatar.mockResolvedValue('https://cdn.example/avatar.png')
  mocks.ensureUsernameForUser.mockReset()
  mocks.ensureUsernameForUser.mockResolvedValue('ensured-user')
  mocks.getSession.mockReset()
  mocks.getSession.mockResolvedValue(null)

  mocks.select.mockImplementation((fields: Record<string, unknown>) => {
    mocks.selectCalls.push({ fields })
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    return makeSelectChain(next as unknown[])
  })

  mocks.update.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn(async (condition: unknown) => {
        mocks.updateCalls.push({ table, values, condition })
      }),
    })),
  }))

  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn((values: Record<string, unknown>) => ({
      onConflictDoNothing: vi.fn(async () => {
        mocks.insertCalls.push({ table, values, conflict: 'do-nothing' })
      }),
    })),
  }))
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('normalizeUsername', () => {
  it('trims, removes one leading at-sign, and lowercases', () => {
    expect(normalizeUsername('  @Alice  ')).toBe('alice')
    expect(normalizeUsername('@@Bob')).toBe('@bob')
    expect(normalizeUsername('')).toBe('')
  })
})

describe('ensureProfileForUser', () => {
  it('updates an existing profile handle when the account handle changed and is free', async () => {
    mocks.selectQueue = [
      [{ username: 'old_handle' }],
      [{ username: '  New.Handle!  ' }],
      [],
      [],
    ]

    await expect(ensureProfileForUser('u-1')).resolves.toBe('new.handle')

    expect(mocks.selectCalls).toHaveLength(4)
    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]?.table).toBe(mocks.schema.profiles)
    expect(mocks.updateCalls[0]?.values.username).toBe('new.handle')
    expect(mocks.updateCalls[0]?.values.updatedAt).toEqual(expect.any(String))
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.profiles.userId, 'u-1')
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })

  it('keeps the existing profile handle when the account handle sanitizes empty', async () => {
    mocks.selectQueue = [
      [{ username: 'keep-me' }],
      [{ username: '!!!' }],
    ]

    await expect(ensureProfileForUser('u-1')).resolves.toBe('keep-me')
    expect(mocks.updateCalls).toHaveLength(0)
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })

  it('keeps the existing profile handle when the account is missing and no ensured username exists', async () => {
    mocks.selectQueue = [[{ username: 'keep-me' }], []]
    mocks.ensureUsernameForUser.mockResolvedValueOnce(null)

    await expect(ensureProfileForUser('u-1')).resolves.toBe('keep-me')
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({ id: 'u-1' })
    expect(mocks.updateCalls).toHaveLength(0)
  })

  it('keeps the existing profile handle when it already matches', async () => {
    mocks.selectQueue = [
      [{ username: 'alice' }],
      [{ username: ' ALICE ' }],
    ]

    await expect(ensureProfileForUser('u-1')).resolves.toBe('alice')
    expect(mocks.updateCalls).toHaveLength(0)
  })

  it('uses ensured usernames and avoids collisions with other profiles', async () => {
    mocks.selectQueue = [
      [{ username: 'old' }],
      [{ username: null }],
      [{ userId: 'other' }],
    ]
    mocks.ensureUsernameForUser.mockResolvedValueOnce('  ensured  ')

    await expect(ensureProfileForUser('u-1')).resolves.toBe('old')
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({ id: 'u-1' })
    expect(mocks.updateCalls).toHaveLength(0)
  })

  it('keeps the existing handle when the normalized account handle collides with another account', async () => {
    mocks.selectQueue = [
      [{ username: 'old' }],
      [{ username: 'taken' }],
      [],
      [{ id: 'other' }],
    ]

    await expect(ensureProfileForUser('u-1')).resolves.toBe('old')
    expect(mocks.updateCalls).toHaveLength(0)
  })

  it('returns null when no profile exists and the account is missing', async () => {
    mocks.selectQueue = [[], []]

    await expect(ensureProfileForUser('u-1')).resolves.toBeNull()
    expect(mocks.insertCalls).toHaveLength(0)
  })

  it('creates a profile using the account username with a suffix when taken', async () => {
    mocks.selectQueue = [
      [],
      [
        {
          name: 'Alice Account',
          username: 'alice',
          email: 'alice@example.com',
        },
      ],
      [{ userId: 'other' }],
      [{ username: 'alice' }],
    ]
    mocks.ensureUsernameForUser.mockResolvedValue(null)

    await expect(ensureProfileForUser('User-ABC123456789')).resolves.toBe('alice')

    expect(mocks.insertCalls).toHaveLength(1)
    expect(mocks.insertCalls[0]?.table).toBe(mocks.schema.profiles)
    expect(mocks.insertCalls[0]?.values).toEqual({
      id: 'profile-id-1',
      userId: 'User-ABC123456789',
      username: `alice_${'UserABC123456789'.slice(-6).toLowerCase()}`,
      displayName: 'alice',
      avatar: 'https://cdn.example/avatar.png',
      status: 'active',
      isPublic: true,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    })
    expect(mocks.insertCalls[0]?.values.createdAt).toBe(
      mocks.insertCalls[0]?.values.updatedAt,
    )
  })

  it('creates a profile from the username fallback and ensures a username', async () => {
    mocks.selectQueue = [
      [],
      [{ name: null, username: null, email: 'Foo.Bar@example.com' }],
      [],
      [],
      [{ username: 'foo.bar' }],
    ]
    mocks.ensureUsernameForUser.mockResolvedValueOnce(null)

    await expect(ensureProfileForUser('u-1')).resolves.toBe('foo.bar')
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({
      id: 'u-1',
      email: 'Foo.Bar@example.com',
      name: null,
    })
    expect(mocks.insertCalls[0]?.values.username).toBe('foo.bar')
    expect(mocks.insertCalls[0]?.values.displayName).toBeNull()
  })

  it('uses ensured username display names and sanitized fallback bases', async () => {
    mocks.selectQueue = [
      [],
      [{ name: 'Fallback Name', username: '  ', email: 'a@example.com' }],
      [],
      [],
      [{ username: 'ensured' }],
    ]
    mocks.ensureUsernameForUser.mockResolvedValueOnce('ensured')

    await expect(ensureProfileForUser('u-1')).resolves.toBe('ensured')
    expect(mocks.insertCalls[0]?.values.displayName).toBe('ensured')
  })

  it('uses the userId fallback when account email has no local part and no username', async () => {
    mocks.selectQueue = [
      [],
      [{ name: 'Name', username: null, email: '' }],
      [],
      [],
      [{ username: 'u23456789' }],
    ]
    mocks.ensureUsernameForUser.mockResolvedValueOnce('')

    await expect(ensureProfileForUser('User-ABC123456789')).resolves.toBe('u23456789')
    expect(mocks.insertCalls[0]?.values.username).toBe('u23456789')
    expect(mocks.insertCalls[0]?.values.displayName).toBe('Name')
  })

  it('truncates long base handles when appending a collision suffix', async () => {
    const longHandle = 'abcdefghijklmnopqrstuvwxyz1234567890'
    const expected = `${longHandle.slice(0, 24)}_${'UserABC123456789'.slice(-6).toLowerCase()}`
    mocks.selectQueue = [
      [],
      [{ name: 'Name', username: longHandle, email: 'x@example.com' }],
      [{ userId: 'other' }],
      [{ username: expected }],
    ]

    await expect(ensureProfileForUser('User-ABC123456789')).resolves.toBe(expected)
    expect(mocks.insertCalls[0]?.values.username).toBe(expected)
  })

  it('returns null when the inserted profile cannot be read back', async () => {
    mocks.selectQueue = [
      [],
      [{ name: 'Name', username: 'alice', email: 'a@example.com' }],
      [],
      [],
    ]

    await expect(ensureProfileForUser('u-1')).resolves.toBeNull()
  })

  it('returns null when the created row has no username', async () => {
    mocks.selectQueue = [
      [],
      [{ name: 'Name', username: 'alice', email: 'a@example.com' }],
      [],
      [{ username: null }],
    ]

    await expect(ensureProfileForUser('u-1')).resolves.toBeNull()
  })
})

describe('getPublicProfile', () => {
  it('returns null for empty normalized usernames', async () => {
    await expect(getPublicProfile('')).resolves.toBeNull()
    await expect(getPublicProfile(' @ ')).resolves.toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('maps a profile row with display-name, website, social, banner, and self variants', async () => {
    mocks.selectQueue = [
      [
        {
          userId: 'u-1',
          username: 'alice',
          displayName: '',
          bio: 'Hello',
          website: 'example.com',
          socialLinks: '{"site":"  https://x.example  ","empty":"  ","bad":42}',
          metadata: JSON.stringify({ banner }),
          createdAt: '2025-01-01T00:00:00.000Z',
          accountName: 'Account Name',
          accountUsername: 'account-user',
        },
      ],
    ]

    await expect(getPublicProfile(' @Alice ', 'u-1')).resolves.toEqual({
      userId: 'u-1',
      username: 'alice',
      displayName: 'account-user',
      bio: 'Hello',
      avatarUrl: 'https://cdn.example/avatar.png',
      website: 'https://example.com/',
      socialLinks: { site: 'https://x.example' },
      banner,
      joinedAt: '2025-01-01T00:00:00.000Z',
      isSelf: true,
    })
    expect(mocks.resolveUserAvatar).toHaveBeenCalledWith('u-1')
  })

  it('falls back through account name and username for display names', async () => {
    const baseRow = {
      userId: 'u-1',
      username: 'alice',
      displayName: null,
      bio: null,
      website: null,
      socialLinks: null,
      metadata: null,
      createdAt: null,
      accountName: null,
      accountUsername: null,
    }
    mocks.selectQueue = [[{ ...baseRow, displayName: 'Display', accountUsername: 'acct' }]]
    await expect(getPublicProfile('alice', 'other')).resolves.toMatchObject({
      displayName: 'Display',
      website: null,
      socialLinks: null,
      banner: null,
      isSelf: false,
    })

    mocks.selectQueue = [[{ ...baseRow, accountName: 'Account' }]]
    await expect(getPublicProfile('alice')).resolves.toMatchObject({
      displayName: 'Account',
      isSelf: false,
    })

    mocks.selectQueue = [[baseRow]]
    await expect(getPublicProfile('alice')).resolves.toMatchObject({
      displayName: 'alice',
    })
  })

  it('handles invalid, empty, non-object, and mixed social link payloads', async () => {
    const baseRow = {
      userId: 'u-1',
      username: 'alice',
      displayName: 'Alice',
      bio: null,
      website: null,
      metadata: null,
      createdAt: null,
      accountName: null,
      accountUsername: null,
    }
    const socialLinksCases = [
      ['{bad json', null],
      ['null', null],
      ['"text"', null],
      ['[]', null],
      ['{"bad":42,"blank":"   "}', null],
    ] as const
    for (const [socialLinks, expected] of socialLinksCases) {
      mocks.selectQueue = [[{ ...baseRow, socialLinks }]]
      await expect(getPublicProfile('alice')).resolves.toMatchObject({
        socialLinks: expected,
      })
    }
    mocks.selectQueue = [[{ ...baseRow, socialLinks: '{"site":"https://x"}' }]]
    await expect(getPublicProfile('alice')).resolves.toMatchObject({
      socialLinks: { site: 'https://x' },
    })
  })

  it('parses banner metadata across malformed and non-object metadata', async () => {
    const baseRow = {
      userId: 'u-1',
      username: 'alice',
      displayName: 'Alice',
      bio: null,
      website: null,
      socialLinks: null,
      createdAt: null,
      accountName: null,
      accountUsername: null,
    }
    for (const metadata of [
      '{bad',
      'null',
      '"str"',
      '[]',
      JSON.stringify({ other: true }),
    ]) {
      mocks.selectQueue = [[{ ...baseRow, metadata }]]
      await expect(getPublicProfile('alice')).resolves.toMatchObject({ banner: null })
    }

    mocks.selectQueue = [
      [
        {
          ...baseRow,
          metadata: JSON.stringify({ banner, extra: 'kept' }),
        },
      ],
    ]
    await expect(getPublicProfile('alice')).resolves.toMatchObject({ banner })
  })

  it('sanitizes profile websites across scheme, host, trim, and URL failures', async () => {
    const baseRow = {
      userId: 'u-1',
      username: 'alice',
      displayName: 'Alice',
      bio: null,
      socialLinks: null,
      metadata: null,
      createdAt: null,
      accountName: null,
      accountUsername: null,
    }
    const cases: Array<[string | null, string | null]> = [
      ['   ', null],
      ['javascript:alert(1)', null],
      ['//example.com', null],
      ['http://example.com/path', 'http://example.com/path'],
      ['HTTPS://Example.COM/Path', 'https://example.com/Path'],
      ['example.com', 'https://example.com/'],
      ['http://exa mple.com', null],
      [null, null],
    ]
    for (const [website, expected] of cases) {
      mocks.selectQueue = [[{ ...baseRow, website }]]
      await expect(getPublicProfile('alice')).resolves.toMatchObject({ website: expected })
    }
  })

  it('falls back to account usernames with raw and normalized lookup', async () => {
    const accountRow = {
      id: 'u-1',
      name: 'Alice',
      username: 'alice',
      createdAt: '2025-02-03T04:05:06.000Z',
    }
    mocks.selectQueue = [[], [], [accountRow]]
    await expect(getPublicProfile(' @Alice ', 'u-1')).resolves.toEqual({
      userId: 'u-1',
      username: 'alice',
      displayName: 'Alice',
      bio: null,
      avatarUrl: 'https://cdn.example/avatar.png',
      website: null,
      socialLinks: null,
      banner: null,
      joinedAt: '2025-02-03T04:05:06.000Z',
      isSelf: true,
    })

    mocks.selectQueue = [[], [accountRow]]
    await expect(getPublicProfile('alice', 'other')).resolves.toMatchObject({
      displayName: 'Alice',
      isSelf: false,
    })

    mocks.selectQueue = [[], [{ ...accountRow, name: null }]]
    await expect(getPublicProfile('alice')).resolves.toMatchObject({
      displayName: 'alice',
    })
  })

  it('returns null when no account fallback row or username exists', async () => {
    mocks.selectQueue = [[], []]
    await expect(getPublicProfile('alice')).resolves.toBeNull()

    mocks.selectQueue = [[], [{ id: 'u-1', name: 'Alice', username: null, createdAt: null }]]
    await expect(getPublicProfile('alice')).resolves.toBeNull()
  })
})

describe('updateProfileForUser', () => {
  const queueExistingProfile = () => {
    mocks.selectQueue.push([{ username: 'alice' }], [{ username: 'alice' }])
  }

  it('updates trimmed and clamped profile fields and removes empty values', async () => {
    queueExistingProfile()
    await updateProfileForUser('u-1', {
      displayName: '  Alice  ',
      bio: '  Bio text  ',
      website: 'example.com',
    })
    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]?.values).toMatchObject({
      displayName: 'Alice',
      bio: 'Bio text',
      website: 'https://example.com/',
      updatedAt: expect.any(String),
    })
    expect(mocks.updateCalls[0]?.values).not.toHaveProperty('metadata')

    mocks.updateCalls = []
    queueExistingProfile()
    await updateProfileForUser('u-1', {
      displayName: '   ',
      bio: '\n\t',
      website: 'javascript:alert(1)',
    })
    expect(mocks.updateCalls[0]?.values).toMatchObject({
      displayName: null,
      bio: null,
      website: null,
    })
  })

  it('writes only updatedAt when no patch fields are provided', async () => {
    queueExistingProfile()
    await updateProfileForUser('u-1', {})
    expect(mocks.updateCalls[0]?.values).toEqual({
      updatedAt: expect.any(String),
    })
  })

  it('merges valid banners into existing metadata and deletes cleared banners', async () => {
    queueExistingProfile()
    mocks.selectQueue.push([
      { metadata: JSON.stringify({ theme: 'dark', banner: { mode: 'solid' } }) },
    ])
    await updateProfileForUser('u-1', { banner })
    expect(mocks.updateCalls[0]?.values.metadata).toBe(
      JSON.stringify({ theme: 'dark', banner }),
    )

    mocks.updateCalls = []
    queueExistingProfile()
    mocks.selectQueue.push([{ metadata: JSON.stringify({ theme: 'dark', banner }) }])
    await updateProfileForUser('u-1', { banner: null })
    expect(mocks.updateCalls[0]?.values.metadata).toBe(JSON.stringify({ theme: 'dark' }))
  })

  it('clears metadata when deleting the only remaining key', async () => {
    queueExistingProfile()
    mocks.selectQueue.push([{ metadata: JSON.stringify({ banner }) }])
    await updateProfileForUser('u-1', { banner: null })
    expect(mocks.updateCalls[0]?.values.metadata).toBeNull()
  })

  it('handles missing profile rows and malformed metadata while setting a banner', async () => {
    queueExistingProfile()
    mocks.selectQueue.push([])
    await updateProfileForUser('u-1', { banner })
    expect(mocks.updateCalls[0]?.values.metadata).toBe(JSON.stringify({ banner }))

    mocks.updateCalls = []
    queueExistingProfile()
    mocks.selectQueue.push([{ metadata: '{bad json' }])
    await updateProfileForUser('u-1', { banner: { invalid: true } as any })
    expect(mocks.updateCalls[0]?.values.metadata).toBeNull()
  })
})

describe('profile server functions', () => {
  const queueExistingProfile = () => {
    mocks.selectQueue.push([{ username: 'alice' }], [{ username: 'alice' }])
  }

  it('loads my profile details for signed-in users and returns null when signed out', async () => {
    await expect(callServerFn(getMyProfileDetails)).resolves.toBeNull()

    mocks.selectQueue = [];
    queueExistingProfile()
    mocks.selectQueue.push([
      {
        displayName: 'Alice',
        bio: 'Bio',
        website: 'example.com',
        metadata: JSON.stringify({ banner }),
      },
    ])
    mocks.getSession.mockResolvedValue({ user: { id: 'u-1' } })
    await expect(callServerFn(getMyProfileDetails)).resolves.toEqual({
      displayName: 'Alice',
      bio: 'Bio',
      website: 'https://example.com/',
      banner,
    })
    expect(mocks.getRequestHeaders).toHaveBeenCalled()
  })

  it('returns null details when a signed-in profile row is missing', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u-1' } })
    queueExistingProfile()
    mocks.selectQueue.push([])
    await expect(callServerFn(getMyProfileDetails)).resolves.toBeNull()
  })

  it('validates public profile usernames and returns signed-out empty results', async () => {
    const cases: Array<[unknown, string]> = [
      [{ username: ' alice ' }, 'alice'],
      [{ username: null }, ''],
      [{}, ''],
      [null, ''],
      ['not-an-object', ''],
    ]
    for (const [input, expectedUsername] of cases) {
      mocks.selectQueue = []
      const result = (await callServerFn(getPublicProfileForUsername, input)) as {
        signedIn: boolean
        profile: null
        viewer: null
        ownProfile: null
      }
      expect(result).toEqual({
        signedIn: false,
        profile: null,
        viewer: null,
        ownProfile: null,
      })
      if (expectedUsername) {
        expect(mocks.selectCalls[0]?.fields).toBeDefined()
      }
      mocks.selectQueue = []
    }
  })

  it('returns viewer, profile, and own profile details for signed-in requests', async () => {
    const sessionUser = {
      id: 'u-1',
      name: 'Alice',
      email: 'alice@example.com',
      username: '  Alice  ',
      image: null,
      emailVerified: true,
    }
    mocks.getSession.mockResolvedValue({ user: sessionUser })
    queueExistingProfile()
    mocks.selectQueue.push([
      {
        userId: 'u-1',
        username: 'alice',
        displayName: 'Alice',
        bio: 'Bio',
        website: null,
        socialLinks: null,
        metadata: null,
        createdAt: '2025-01-01T00:00:00.000Z',
        accountName: 'Alice',
        accountUsername: 'alice',
      },
    ])
    mocks.selectQueue.push([
      {
        displayName: 'Alice',
        bio: 'Bio',
        website: null,
        metadata: null,
      },
    ])

    const result = (await callServerFn(getPublicProfileForUsername, {
      username: 'alice',
    })) as any
    expect(result.signedIn).toBe(true)
    expect(result.profile).toMatchObject({ username: 'alice', isSelf: true })
    expect(result.viewer).toEqual({
      id: 'u-1',
      name: 'Alice',
      email: 'alice@example.com',
      username: 'Alice',
      image: 'https://cdn.example/avatar.png',
      emailVerified: true,
    })
    expect(result.ownProfile).toEqual({
      displayName: 'Alice',
      bio: 'Bio',
      website: null,
      banner: null,
    })
    expect(mocks.ensureUsernameForUser).not.toHaveBeenCalled()
  })

  it('ensures missing viewer usernames and handles rejected lookups', async () => {
    mocks.getSession.mockResolvedValue({
      user: {
        id: 'u-1',
        name: 'Alice',
        email: 'alice@example.com',
        image: null,
        emailVerified: false,
      },
    })
    mocks.ensureUsernameForUser.mockResolvedValueOnce('generated')
    queueExistingProfile()
    mocks.selectQueue.push([])
    let result = (await callServerFn(getPublicProfileForUsername, {
      username: 'missing',
    })) as any
    expect(mocks.ensureUsernameForUser).toHaveBeenCalledWith({
      id: 'u-1',
      email: 'alice@example.com',
      name: 'Alice',
    })
    expect(result.viewer).toMatchObject({
      username: 'generated',
      emailVerified: false,
    })
    expect(result.ownProfile).toBeNull()
    expect(result.profile).toBeNull()

    mocks.ensureUsernameForUser.mockReset()
    mocks.ensureUsernameForUser.mockResolvedValueOnce(null)
    mocks.getSession.mockResolvedValue({
      user: {
        id: 'u-1',
        name: 'Alice',
        email: 'alice@example.com',
        username: 123,
        image: null,
        emailVerified: true,
      },
    })
    mocks.selectQueue = []
    queueExistingProfile()
    mocks.selectQueue.push([
      {
        userId: 'other',
        username: 'other',
        displayName: 'Other',
        bio: null,
        website: null,
        socialLinks: null,
        metadata: null,
        createdAt: null,
        accountName: null,
        accountUsername: null,
      },
    ])
    result = (await callServerFn(getPublicProfileForUsername, {
      username: 'other',
    })) as any
    expect(result.viewer.username).toBeNull()
    expect(result.ownProfile).toBeNull()

    mocks.ensureUsernameForUser.mockReset()
    mocks.ensureUsernameForUser.mockRejectedValueOnce(new Error('lookup failed'))
    mocks.getSession.mockResolvedValue({
      user: {
        id: 'u-1',
        name: 'Alice',
        email: 'alice@example.com',
        username: '   ',
        image: null,
        emailVerified: true,
      },
    })
    mocks.selectQueue = []
    queueExistingProfile()
    mocks.selectQueue.push([
      {
        userId: 'other',
        username: 'other',
        displayName: 'Other',
        bio: null,
        website: null,
        socialLinks: null,
        metadata: null,
        createdAt: null,
        accountName: null,
        accountUsername: null,
      },
    ])
    result = (await callServerFn(getPublicProfileForUsername, {
      username: 'other',
    })) as any
    expect(result.viewer.username).toBeNull()
  })

  it('updates profile details through the server function and rejects signed-out updates', async () => {
    await expect(
      callServerFn(updateProfileDetails, {
        displayName: '   ',
        bio: 42,
        website: null,
        banner: undefined,
      }),
    ).rejects.toThrow('Sign in to edit your profile')

    mocks.getSession.mockResolvedValue({ user: { id: 'u-1' } })
    queueExistingProfile()
    mocks.selectQueue.push([{ metadata: null }])
    await expect(
      callServerFn(updateProfileDetails, {
        displayName: '  Alice  ',
        bio: '  Bio  ',
        website: 'example.com',
        banner,
      }),
    ).resolves.toEqual({ ok: true })

    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]?.values).toMatchObject({
      displayName: 'Alice',
      bio: 'Bio',
      website: 'https://example.com/',
      metadata: JSON.stringify({ banner }),
    })

    mocks.updateCalls = []
    mocks.getSession.mockResolvedValue({ user: { id: 'u-1' } })
    queueExistingProfile()
    mocks.selectQueue.push([{ metadata: null }])
    await expect(
      callServerFn(updateProfileDetails, {
        displayName: null,
        bio: null,
        website: 7,
        banner: 'invalid',
      }),
    ).resolves.toEqual({ ok: true })
    expect(mocks.updateCalls[0]?.values).toEqual({
      updatedAt: expect.any(String),
      metadata: null,
    })
  })
})
