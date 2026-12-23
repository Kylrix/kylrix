import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type RowResult = unknown[] | { rows?: unknown } | null | { __throw: unknown }

const mocks = vi.hoisted(() => {
  const schema = {
    user: {
      id: { col: 'user.id' },
      email: { col: 'user.email' },
      name: { col: 'user.name' },
      username: { col: 'user.username' },
      displayUsername: { col: 'user.displayUsername' },
      emailVerified: { col: 'user.emailVerified' },
      createdAt: { col: 'user.createdAt' },
    },
    profiles: {
      userId: { col: 'profiles.userId' },
      username: { col: 'profiles.username' },
    },
  }
  return {
    schema,
    ulid: vi.fn(() => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'),
    eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
    and: vi.fn((...conditions: unknown[]) => ({ op: 'and', conditions })),
    or: vi.fn((...conditions: unknown[]) => ({ op: 'or', conditions })),
    isNull: vi.fn((value: unknown) => ({ op: 'isNull', value })),
    sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      op: 'sql',
      strings: [...strings],
      values,
    })),
    execute: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
    executeQueue: [] as RowResult[],
    executeCalls: [] as string[],
    selectQueue: [] as unknown[],
    selectCalls: [] as Array<{ fields: Record<string, unknown> }>,
    updateWhereQueue: [] as Array<unknown | { __throw: unknown }>,
    updateReturningQueue: [] as Array<unknown[] | Error | { __throw: unknown }>,
    updateCalls: [] as Array<{
      table: unknown
      values: Record<string, unknown>
      condition: unknown
      returningSelection?: unknown
    }>,
  }
})

vi.mock('@kylrix/protocol', () => ({ ulid: mocks.ulid }))
vi.mock('drizzle-orm', () => ({
  and: mocks.and,
  eq: mocks.eq,
  isNull: mocks.isNull,
  or: mocks.or,
  sql: mocks.sql,
}))
vi.mock('./db/client', () => ({
  db: {
    $client: { execute: mocks.execute },
    select: mocks.select,
    update: mocks.update,
  },
}))
vi.mock('./db/schema', () => mocks.schema)

import {
  UsernameClaimError,
  assignUsernameForNewUser,
  buildUsernameCandidates,
  claimUsernameForUser,
  ensureUsernameForUser,
  ensureUsernameSchema,
  normalizeClaimedUsername,
  pickAvailableUsername,
} from './usernames'

const resetSchemaCache = () => {
  delete (globalThis as unknown as { __kylrixUsernameSchemaReady?: Promise<void> })
    .__kylrixUsernameSchemaReady
}

const makeSelectChain = (rows: unknown[]) => {
  const promise = Promise.resolve(rows)
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
  }
  chain.then = promise.then.bind(promise)
  return chain
}

const makeUpdateWhereResult = (entry: unknown) => {
  let promise: Promise<unknown>
  if (entry instanceof Error) {
    promise = Promise.reject(entry)
  } else if (entry && typeof entry === 'object' && '__throw' in entry) {
    promise = Promise.reject((entry as { __throw: unknown }).__throw)
  } else {
    promise = Promise.resolve(entry)
  }
  const result: Record<string, unknown> = {
    returning: vi.fn(async () => {
      const next = mocks.updateReturningQueue.shift()
      if (next instanceof Error) throw next
      if (next && typeof next === 'object' && '__throw' in next) {
        throw (next as { __throw: unknown }).__throw
      }
      return next ?? []
    }),
  }
  result.then = promise.then.bind(promise)
  result.catch = promise.catch.bind(promise)
  return result
}

const queueThrow = (value: unknown): RowResult => ({ __throw: value })

beforeEach(() => {
  vi.clearAllMocks()
  resetSchemaCache()
  mocks.executeQueue = []
  mocks.executeCalls = []
  mocks.selectQueue = []
  mocks.selectCalls = []
  mocks.updateWhereQueue = []
  mocks.updateReturningQueue = []
  mocks.updateCalls = []
  mocks.ulid.mockReset()
  mocks.ulid.mockReturnValue('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')

  mocks.execute.mockImplementation(async (statement: string) => {
    mocks.executeCalls.push(statement)
    const next = mocks.executeQueue.shift()
    if (next instanceof Error) throw next
    if (next && typeof next === 'object' && '__throw' in next) {
      throw (next as { __throw: unknown }).__throw
    }
    return next ?? { rows: [] }
  })

  mocks.select.mockImplementation((fields: Record<string, unknown>) => {
    mocks.selectCalls.push({ fields })
    const next = mocks.selectQueue.shift() ?? []
    if (next instanceof Error) throw next
    return makeSelectChain(next as unknown[])
  })

  mocks.update.mockImplementation((table: unknown) => ({
    set: vi.fn((values: Record<string, unknown>) => ({
      where: vi.fn((condition: unknown) => {
        const call: (typeof mocks.updateCalls)[number] = {
          table,
          values,
          condition,
        }
        mocks.updateCalls.push(call)
        const entry = mocks.updateWhereQueue.shift()
        const result = makeUpdateWhereResult(entry)
        const returning = result.returning as ((selection: unknown) => Promise<unknown[]>)
        result.returning = vi.fn(async (selection: unknown) => {
          call.returningSelection = selection
          return returning(selection)
        })
        return result
      }),
    })),
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  resetSchemaCache()
})

describe('UsernameClaimError', () => {
  it('uses default and explicit status metadata', () => {
    const error = new UsernameClaimError('bad username')
    expect(error).toMatchObject({
      name: 'UsernameClaimError',
      message: 'bad username',
      status: 400,
      code: 'username_error',
    })

    const conflict = new UsernameClaimError('taken', 409, 'username_taken')
    expect(conflict.status).toBe(409)
    expect(conflict.code).toBe('username_taken')
  })
})

describe('buildUsernameCandidates', () => {
  it('normalizes email local parts, accent names, and deduplicates bases', () => {
    const candidates = buildUsernameCandidates({
      email: 'Alicé.Smith+tag@example.com',
      name: 'Alice Smith',
    })

    expect(candidates[0]).toBe('alicesmith')
    expect(candidates[1]).toBe('alice.smith')
    expect(candidates[2]).toBe('alicesmith2')
    expect(new Set(candidates).size).toBe(candidates.length)
  })

  it('collapses repeated dots and underscores and trims boundary punctuation', () => {
    const candidates = buildUsernameCandidates({
      email: '..a.b..@example.com',
      name: '',
    })
    expect(candidates[0]).toBe('a.b')

    const underscored = buildUsernameCandidates({
      email: 'a__b@example.com',
      name: '',
    })
    expect(underscored[0]).toBe('a_b')
  })

  it('adds numbered variants from trailing email digits', () => {
    const candidates = buildUsernameCandidates({
      email: 'bob123@example.com',
    })

    expect(candidates[0]).toBe('bob')
    expect(candidates.slice(0, 5)).toEqual(['bob', 'bob123', 'bob124', 'bob125', 'bob126'])
    expect(candidates).toContain('bob2')
  })

  it('skips numeric variants when trailing digits are not a safe integer', () => {
    const digits = '9'.repeat(30)
    const candidates = buildUsernameCandidates({
      email: `a${digits}@example.com`,
    })

    expect(candidates[0]).toBe(`a${digits}`)
    expect(candidates).not.toContain(`a${digits}1`)
  })

  it('falls back to the user id and then to the plain user base', () => {
    expect(
      buildUsernameCandidates({ name: '  😀!! ', userId: 'User-ID-123456789' })[0],
    ).toBe('user23456789')

    expect(buildUsernameCandidates({ name: 'Al', userId: null })[0]).toBe('user')
    expect(buildUsernameCandidates({})[0]).toBe('user')

    expect(buildUsernameCandidates({ name: 'Alice' })[0]).toBe('alice')
  })
})

describe('pickAvailableUsername', () => {
  it('returns the first free candidate and handles account or profile collisions', async () => {
    await expect(
      pickAvailableUsername({ email: 'alice@example.com', userId: 'user-1' }),
    ).resolves.toBe('alice')

    mocks.selectQueue = [
      [{ id: 'user-1' }],
      [{ userId: 'other' }],
      [],
      [],
    ]
    await expect(
      pickAvailableUsername({ email: 'alice@example.com', userId: 'user-1' }),
    ).resolves.toBe('alice2')

    mocks.selectQueue = [[{ id: 'other' }], [], []]
    await expect(
      pickAvailableUsername({ email: 'alice@example.com', userId: 'user-1' }),
    ).resolves.toBe('alice2')

    mocks.selectQueue = [[], [{ userId: 'user-1' }], [], []]
    await expect(
      pickAvailableUsername({ email: 'alice@example.com', userId: 'user-1' }),
    ).resolves.toBe('alice')
  })

  it('skips excluded candidates without querying them', async () => {
    const result = await pickAvailableUsername(
      { email: 'alice@example.com' },
      new Set(['alice', 'alice2']),
    )
    expect(result).toBe('alice3')
    expect(mocks.select).toHaveBeenCalledTimes(2)
  })

  it('uses suffixed candidates when all generated candidates are taken', async () => {
    const seed = { name: null, email: null, userId: 'u1' }
    const candidateCount = buildUsernameCandidates(seed).length
    let accountChecks = 0
    mocks.select.mockImplementation((fields: Record<string, unknown>) => {
      mocks.selectCalls.push({ fields })
      if ('id' in fields) {
        accountChecks++
        return makeSelectChain(accountChecks <= candidateCount ? [{ id: 'other' }] : [])
      }
      return makeSelectChain([])
    })

    await expect(pickAvailableUsername(seed)).resolves.toBe('useru1u1')
    expect(accountChecks).toBe(candidateCount + 1)
  })

  it('falls through random suffixes and finally returns a random fallback', async () => {
    const seed = { name: null, email: null, userId: 'u1' }
    const candidateCount = buildUsernameCandidates(seed).length
    mocks.select.mockImplementation((fields: Record<string, unknown>) => {
      mocks.selectCalls.push({ fields })
      return makeSelectChain('id' in fields ? [{ id: 'other' }] : [])
    })

    await expect(
      pickAvailableUsername(seed, new Set(['useru1u1'])),
    ).resolves.toBe('userabcdefghijkl')
    expect(mocks.selectCalls.length).toBe(candidateCount + 39 + 20)
  })

  it('returns a successful random candidate from the second fallback loop', async () => {
    const seed = { name: null, email: null, userId: null }
    const candidateCount = buildUsernameCandidates(seed).length
    let accountChecks = 0
    mocks.select.mockImplementation((fields: Record<string, unknown>) => {
      mocks.selectCalls.push({ fields })
      if ('id' in fields) {
        accountChecks++
        return makeSelectChain(accountChecks <= candidateCount + 40 ? [{ id: 'other' }] : [])
      }
      return makeSelectChain([])
    })

    await expect(pickAvailableUsername(seed)).resolves.toBe('userabcdefgh')
  })

  it('skips invalid generated suffixes from an unexpected token', async () => {
    mocks.ulid.mockReturnValue('!!!!')
    mocks.select.mockImplementation((fields: Record<string, unknown>) => {
      mocks.selectCalls.push({ fields })
      return makeSelectChain('id' in fields ? [{ id: 'other' }] : [])
    })

    const seed = { name: null, email: null, userId: null }
    await expect(pickAvailableUsername(seed)).resolves.toBe('user!!!!')
  })
})

describe('ensureUsernameSchema', () => {
  it('no-ops in browser environments', async () => {
    vi.stubGlobal('window', {})
    await expect(ensureUsernameSchema()).resolves.toBeUndefined()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('caches a successful migration and skips repair when unique indexes succeed', async () => {
    const first = ensureUsernameSchema()
    const second = ensureUsernameSchema()
    expect(second).toBe(first)
    await expect(first).resolves.toBeUndefined()
    expect(mocks.execute).toHaveBeenCalledTimes(3)
    await expect(ensureUsernameSchema()).resolves.toBeUndefined()
    expect(mocks.execute).toHaveBeenCalledTimes(3)
    expect(mocks.executeCalls[0]).toContain('TRIM(username) =')
    expect(mocks.executeCalls[1]).toContain('LOWER(TRIM(username))')
    expect(mocks.executeCalls[2]).toContain('CREATE UNIQUE INDEX')
  })

  it('repairs duplicate usernames after a unique error during normalization', async () => {
    mocks.executeQueue = [
      null,
      queueThrow(new Error('UNIQUE constraint failed: user.username')),
      null,
      {
        rows: [
          { username: ' Alice ' },
          { username: 123 },
          { username: '   ' },
          { username: 'Bob' },
        ],
      },
      null,
      null,
    ]
    mocks.selectQueue = [
      [
        {
          id: 'u1',
          email: 'a1@example.com',
          name: 'One',
          displayUsername: null,
        },
        {
          id: 'u2',
          email: 'a2@example.com',
          name: 'Two',
          displayUsername: '  Custom  ',
        },
        {
          id: 'u3',
          email: 'a3@example.com',
          name: 'Three',
          displayUsername: '   ',
        },
      ],
    ]

    await expect(ensureUsernameSchema()).resolves.toBeUndefined()

    expect(mocks.executeCalls).toHaveLength(6)
    expect(mocks.updateCalls).toHaveLength(2)
    expect(mocks.updateCalls.map((call) => call.values.displayUsername)).toEqual([
      'Custom',
      'three',
    ])
    expect(mocks.updateCalls.map((call) => call.values.username)).toEqual(['two', 'three'])
    expect(mocks.updateCalls[0]?.values.updatedAt).toBeInstanceOf(Date)
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.user.id, 'u2')
  })

  it('repairs duplicate usernames after a unique error creating the index', async () => {
    mocks.executeQueue = [
      null,
      null,
      queueThrow(new Error('SQLITE_CONSTRAINT_UNIQUE')),
      { rows: [] },
      null,
      null,
    ]

    await expect(ensureUsernameSchema()).resolves.toBeUndefined()
    expect(mocks.executeCalls).toHaveLength(6)
    expect(mocks.updateCalls).toHaveLength(0)
  })

  it('handles null and non-array duplicate query results', async () => {
    mocks.executeQueue = [
      null,
      null,
      queueThrow(new Error('sqlite_constraint')),
      null,
      null,
      null,
    ]
    await expect(ensureUsernameSchema()).resolves.toBeUndefined()
    expect(mocks.executeCalls).toHaveLength(6)

    resetSchemaCache()
    mocks.executeCalls = []
    mocks.executeQueue = [
      null,
      null,
      queueThrow(new Error('unique')),
      { rows: 'not-an-array' },
      null,
      null,
    ]
    await expect(ensureUsernameSchema()).resolves.toBeUndefined()
    expect(mocks.executeCalls).toHaveLength(6)
  })

  it('detects unique constraint errors from codes, messages, and causes', async () => {
    const uniqueErrors = [
      { code: 'SQLITE_CONSTRAINT_UNIQUE' },
      { message: 'UNIQUE constraint failed: user.username' },
      { cause: new Error('unique constraint') },
      { cause: 'sqlite_constraint' },
    ]
    for (const error of uniqueErrors) {
      resetSchemaCache()
      mocks.executeCalls = []
      mocks.executeQueue = [null, queueThrow(error), null, { rows: [] }, null, null]
      await expect(ensureUsernameSchema()).resolves.toBeUndefined()
      expect(mocks.executeCalls).toHaveLength(6)
    }
  })

  it('rethrows non-unique migration failures and clears the schema cache', async () => {
    const nonUniqueErrors = [
      new Error('disk full'),
      { code: 123, message: 456, cause: 789 },
      null,
    ]

    for (const error of nonUniqueErrors) {
      resetSchemaCache()
      mocks.executeCalls = []
      mocks.executeQueue = [null, queueThrow(error), null]
      const result = await ensureUsernameSchema().then(
        () => 'resolved',
        (caught) => caught,
      )
      expect(result).toEqual(error)
      expect(
        (globalThis as unknown as { __kylrixUsernameSchemaReady?: Promise<void> })
          .__kylrixUsernameSchemaReady,
      ).toBeUndefined()
    }

    mocks.executeCalls = []
    mocks.executeQueue = []
    await expect(ensureUsernameSchema()).resolves.toBeUndefined()
    expect(mocks.executeCalls).toHaveLength(3)
  })

  it('rethrows non-unique index creation failures', async () => {
    const error = new Error('index write failed')
    mocks.executeQueue = [null, null, queueThrow(error)]
    await expect(ensureUsernameSchema()).rejects.toBe(error)
  })
})

describe('assignUsernameForNewUser', () => {
  it('assigns a username and preserves a trimmed display username', async () => {
    await expect(
      assignUsernameForNewUser({
        email: 'Alice@example.com',
        name: 'Alice',
        id: 'u-1',
        displayUsername: '  Aly  ',
      }),
    ).resolves.toEqual({ username: 'alice', displayUsername: 'Aly' })
    expect(mocks.execute).toHaveBeenCalledTimes(3)
  })

  it('falls back for non-string fields and blank or non-string display usernames', async () => {
    await expect(
      assignUsernameForNewUser({
        email: 123,
        name: null,
        id: undefined,
        displayUsername: '   ',
      }),
    ).resolves.toEqual({ username: 'user', displayUsername: 'user' })

    await expect(
      assignUsernameForNewUser({
        email: 'Bob@example.com',
        name: 'Bob',
        id: 'u-2',
        displayUsername: 42,
      }),
    ).resolves.toEqual({ username: 'bob', displayUsername: 'bob' })
  })
})

describe('ensureUsernameForUser', () => {
  const baseRow = {
    id: 'u-1',
    email: 'alice@example.com',
    name: 'Alice',
    username: null,
    displayUsername: null,
    emailVerified: true,
  }

  it('returns null for missing ids or browser environments', async () => {
    await expect(ensureUsernameForUser({ id: '' })).resolves.toBeNull()

    vi.stubGlobal('window', {})
    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBeNull()
    vi.unstubAllGlobals()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('returns null for missing or unverified user rows', async () => {
    mocks.selectQueue = [[]]
    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBeNull()

    resetSchemaCache()
    mocks.selectQueue = [[{ ...baseRow, emailVerified: false }]]
    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBeNull()
  })

  it('returns an existing trimmed username without updating', async () => {
    mocks.selectQueue = [[{ ...baseRow, username: '  Existing  ' }]]
    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBe('Existing')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('assigns and returns a username saved by the conditional update', async () => {
    mocks.selectQueue = [[{ ...baseRow, displayUsername: '  Display  ' }], [], []]
    mocks.updateReturningQueue = [[{ username: '  alice  ' }]]

    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBe('alice')
    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]?.values).toMatchObject({
      username: 'alice',
      displayUsername: 'Display',
    })
    expect(mocks.updateCalls[0]?.returningSelection).toEqual({
      username: mocks.schema.user.username,
    })
    expect(mocks.and).toHaveBeenCalled()
    expect(mocks.or).toHaveBeenCalled()
    expect(mocks.isNull).toHaveBeenCalledWith(mocks.schema.user.username)
  })

  it('returns a username written concurrently when the update returns nothing', async () => {
    mocks.selectQueue = [
      [baseRow],
      [],
      [],
      [{ ...baseRow, username: '  Refreshed  ' }],
    ]
    mocks.updateReturningQueue = [[]]

    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBe('Refreshed')
    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]?.values.displayUsername).toBe('alice')
  })

  it('retries after a unique collision and returns the next saved candidate', async () => {
    const uniqueError = Object.assign(new Error('UNIQUE constraint failed'), {
      code: 'SQLITE_CONSTRAINT_UNIQUE',
    })
    mocks.selectQueue = [
      [{ ...baseRow, email: 'bob@example.com', name: 'Bob' }],
      [],
      [],
      [{ ...baseRow, email: 'bob@example.com', name: 'Bob' }],
      [],
      [],
    ]
    mocks.updateReturningQueue = [uniqueError, [{ username: 'bob2' }]]

    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBe('bob2')
    expect(mocks.updateCalls).toHaveLength(2)
    expect(mocks.updateCalls[0]?.values.username).toBe('bob')
    expect(mocks.updateCalls[1]?.values.username).toBe('bob2')
    expect(mocks.updateCalls[1]?.values.displayUsername).toBe('bob2')
  })

  it('rethrows non-unique update errors', async () => {
    const error = new Error('write failed')
    mocks.selectQueue = [[baseRow], [], []]
    mocks.updateReturningQueue = [error]

    await expect(ensureUsernameForUser({ id: 'u-1' })).rejects.toBe(error)
  })

  it('returns null after exhausting assignment attempts', async () => {
    mocks.select.mockImplementation((fields: Record<string, unknown>) => {
      mocks.selectCalls.push({ fields })
      if ('emailVerified' in fields) return makeSelectChain([baseRow])
      return makeSelectChain([])
    })

    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBeNull()
    expect(mocks.updateCalls).toHaveLength(12)
  })

  it('returns the username loaded by the final fallback after exhausting attempts', async () => {
    let loadCount = 0
    mocks.select.mockImplementation((fields: Record<string, unknown>) => {
      mocks.selectCalls.push({ fields })
      if ('emailVerified' in fields) {
        loadCount++
        if (loadCount === 25) {
          return makeSelectChain([{ ...baseRow, username: '  FinalUser  ' }])
        }
        return makeSelectChain([baseRow])
      }
      return makeSelectChain([])
    })

    await expect(ensureUsernameForUser({ id: 'u-1' })).resolves.toBe('FinalUser')
    expect(mocks.updateCalls).toHaveLength(12)
  })
})

describe('normalizeClaimedUsername', () => {
  it('normalizes valid claimed usernames', () => {
    expect(normalizeClaimedUsername('  @@Alice.Name_1  ')).toBe('alice.name_1')
    expect(normalizeClaimedUsername(123)).toBe('123')
  })

  it('rejects invalid claimed usernames', () => {
    for (const input of [null, undefined, 'ab', 'a'.repeat(33), 'ab-cd', 'bad name']) {
      expect(() => normalizeClaimedUsername(input)).toThrowError(UsernameClaimError)
    }
    try {
      normalizeClaimedUsername('ab')
      throw new Error('expected failure')
    } catch (error) {
      expect(error).toMatchObject({
        status: 400,
        code: 'invalid_username',
      })
    }
  })
})

describe('claimUsernameForUser', () => {
  const verifiedRow = {
    id: 'u-1',
    email: 'alice@example.com',
    name: 'Alice',
    username: null,
    displayUsername: null,
    emailVerified: true,
  }

  it('rejects missing users and browser environments before running migrations', async () => {
    await expect(claimUsernameForUser('', 'alice')).rejects.toMatchObject({
      status: 404,
      code: 'account_not_found',
    })

    vi.stubGlobal('window', {})
    await expect(claimUsernameForUser('u-1', 'alice')).rejects.toMatchObject({
      status: 404,
      code: 'account_not_found',
    })
    vi.unstubAllGlobals()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('rejects missing and unverified accounts', async () => {
    mocks.selectQueue = [[]]
    await expect(claimUsernameForUser('u-1', 'alice')).rejects.toMatchObject({
      status: 404,
      code: 'account_not_found',
    })

    resetSchemaCache()
    mocks.selectQueue = [[{ ...verifiedRow, emailVerified: false }]]
    await expect(claimUsernameForUser('u-1', 'alice')).rejects.toMatchObject({
      status: 403,
      code: 'email_verification_required',
    })
  })

  it('rejects invalid and already-taken usernames', async () => {
    mocks.selectQueue = [[verifiedRow]]
    await expect(claimUsernameForUser('u-1', 'ab')).rejects.toMatchObject({
      status: 400,
      code: 'invalid_username',
    })

    resetSchemaCache()
    mocks.selectQueue = [[verifiedRow], [{ id: 'other' }]]
    await expect(claimUsernameForUser('u-1', 'alice')).rejects.toMatchObject({
      status: 409,
      code: 'username_taken',
    })
  })

  it('claims an available username even when the account and profile belong to the user', async () => {
    mocks.selectQueue = [
      [verifiedRow],
      [{ id: 'u-1' }],
      [{ userId: 'u-1' }],
    ]

    await expect(claimUsernameForUser('u-1', '@@Alice')).resolves.toEqual({
      username: 'alice',
      displayUsername: 'alice',
    })
    expect(mocks.updateCalls).toHaveLength(1)
    expect(mocks.updateCalls[0]?.values).toMatchObject({
      username: 'alice',
      displayUsername: 'alice',
    })
    expect(mocks.updateCalls[0]?.values.updatedAt).toBeInstanceOf(Date)
    expect(mocks.eq).toHaveBeenCalledWith(mocks.schema.user.id, 'u-1')
  })

  it('maps unique update conflicts to taken errors and rethrows others', async () => {
    mocks.selectQueue = [[verifiedRow], [], []]
    mocks.updateWhereQueue = [new Error('UNIQUE constraint failed: user.username')]
    await expect(claimUsernameForUser('u-1', 'alice')).rejects.toMatchObject({
      status: 409,
      code: 'username_taken',
    })

    const failure = new Error('network failure')
    mocks.selectQueue = [[verifiedRow], [], []]
    mocks.updateWhereQueue = [failure]
    await expect(claimUsernameForUser('u-1', 'alice')).rejects.toBe(failure)
  })
})
