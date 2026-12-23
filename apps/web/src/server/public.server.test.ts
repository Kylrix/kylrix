import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  from: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  limitResult: [] as unknown[],
}))

vi.mock('drizzle-orm', () => ({
  and: vi.fn((...parts: unknown[]) => ({ op: 'and', parts })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  or: vi.fn((...parts: unknown[]) => ({ op: 'or', parts })),
}))
vi.mock('./db/client', () => ({
  db: { select: mocks.select },
}))
vi.mock('./db/schema', () => ({
  ideas: {
    id: { name: 'id' },
    title: { name: 'title' },
    content: { name: 'content' },
    tags: { name: 'tags' },
    isEncrypted: { name: 'isEncrypted' },
    updatedAt: { name: 'updatedAt' },
    isTrashed: { name: 'isTrashed' },
    isPublished: { name: 'isPublished' },
    isPublic: { name: 'isPublic' },
  },
}))

import { readPublicIdea } from './public.server'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.select.mockReturnValue({ from: mocks.from })
  mocks.from.mockReturnValue({ where: mocks.where })
  mocks.where.mockReturnValue({ limit: mocks.limit })
  mocks.limit.mockImplementation(async () => mocks.limitResult)
})

describe('readPublicIdea', () => {
  it('returns null when no visible row exists', async () => {
    mocks.limitResult = []
    await expect(readPublicIdea('idea-1')).resolves.toBeNull()
    expect(mocks.limit).toHaveBeenCalledWith(1)
    expect(mocks.where).toHaveBeenCalledWith({
      op: 'and',
      parts: [
        { op: 'eq', left: { name: 'id' }, right: 'idea-1' },
        { op: 'eq', left: { name: 'isTrashed' }, right: false },
        {
          op: 'or',
          parts: [
            { op: 'eq', left: { name: 'isPublished' }, right: true },
            { op: 'eq', left: { name: 'isPublic' }, right: true },
          ],
        },
      ],
    })
  })

  it('rejects encrypted rows', async () => {
    mocks.limitResult = [
      {
        id: 'idea-1',
        title: 'Secret',
        content: 'hidden',
        tags: '[]',
        isEncrypted: true,
        updatedAt: '2026-01-01',
      },
    ]
    await expect(readPublicIdea('idea-1')).resolves.toBeNull()
  })

  it('returns public ideas with parsed tags and fallback title', async () => {
    mocks.limitResult = [
      {
        id: 'idea-1',
        title: '',
        content: 'Body',
        tags: JSON.stringify(['one', 2, 'three']),
        isEncrypted: false,
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    ]
    await expect(readPublicIdea('idea-1')).resolves.toEqual({
      id: 'idea-1',
      title: 'Untitled idea',
      content: 'Body',
      tags: ['one', 'three'],
      updatedAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('handles null, malformed, and non-array tags', async () => {
    const base = {
      id: 'idea-1',
      title: 'Title',
      content: 'Body',
      isEncrypted: false,
      updatedAt: '2026-01-02T00:00:00.000Z',
    }
    for (const tags of [null, '{bad', '{"a":1}']) {
      mocks.limitResult = [{ ...base, tags }]
      const idea = await readPublicIdea('idea-1')
      expect(idea?.tags).toEqual([])
    }
  })
})
