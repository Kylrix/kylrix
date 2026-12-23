import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(() => ({ cookie: 'session=abc' })),
  select: vi.fn(),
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
  auth: { api: { getSession: mocks.getSession } },
}))
vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
}))
vi.mock('./db/schema', () => ({
  ideas: { tags: { name: 'ideas.tags' }, userId: { name: 'ideas.userId' }, isTrashed: { name: 'ideas.isTrashed' } },
  goals: { tags: { name: 'goals.tags' }, userId: { name: 'goals.userId' }, isTrashed: { name: 'goals.isTrashed' } },
}))

import { listTags } from './tags'

function selectRows(rows: unknown[]) {
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(async () => rows),
      })),
    })),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('listTags', () => {
  it('returns an empty list without a signed-in user', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(await (listTags as () => Promise<unknown>)()).toEqual([])
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('aggregates and sorts tags across ideas and goals', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.select
      .mockReturnValueOnce(
        selectRows([
          { tags: JSON.stringify([' Work ', 'work', '', 4]) },
          { tags: 'alpha, Beta' },
          { tags: '{"not":"array"}' },
          { tags: null },
        ]),
      )
      .mockReturnValueOnce(
        selectRows([
          { tags: JSON.stringify(['Work', 'Beta']) },
          { tags: 'gamma' },
        ]),
      )
    const result = (await (listTags as () => Promise<Array<{ tag: string; ideas: number; goals: number; total: number }>>)())
    expect(result).toEqual([
      { tag: 'Work', ideas: 2, goals: 1, total: 3 },
      { tag: 'Beta', ideas: 1, goals: 1, total: 2 },
      { tag: '{"not":"array"}', ideas: 1, goals: 0, total: 1 },
      { tag: 'alpha', ideas: 1, goals: 0, total: 1 },
      { tag: 'gamma', ideas: 0, goals: 1, total: 1 },
    ])
    expect(mocks.select).toHaveBeenCalledTimes(2)
  })

  it('falls back to comma parsing and folds case variants into the first tag casing', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.select
      .mockReturnValueOnce(selectRows([{ tags: 'One, two, , THREE' }, { tags: '{"bad":' }]))
      .mockReturnValueOnce(selectRows([{ tags: JSON.stringify(['one', 'Two']) }]))
    const result = (await (listTags as () => Promise<Array<{ tag: string; total: number }>>)())
    expect(result).toEqual([
      { tag: 'One', ideas: 1, goals: 1, total: 2 },
      { tag: 'two', ideas: 1, goals: 1, total: 2 },
      { tag: '{"bad":', ideas: 1, goals: 0, total: 1 },
      { tag: 'THREE', ideas: 1, goals: 0, total: 1 },
    ])
  })
})
