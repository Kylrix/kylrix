import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readPublicIdea: vi.fn(),
}))

vi.mock('./public.server', () => ({
  readPublicIdea: mocks.readPublicIdea,
}))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input
    const builder = {
      validator: (fn: (input: { id: string }) => { id: string }) => {
        validate = fn
        return builder
      },
      handler: (handler: (context: { data: { id: string } }) => unknown) => {
        return (options?: { data?: unknown }) => handler({ data: validate(options?.data) as { id: string } })
      },
    }
    return builder
  },
}))

import { getPublicIdea } from './public'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.readPublicIdea.mockResolvedValue(null)
})

describe('getPublicIdea server function', () => {
  it('normalizes the id and delegates to the public idea reader', async () => {
    mocks.readPublicIdea.mockResolvedValueOnce({
      id: '123',
      title: 'T',
      content: 'C',
      tags: [],
      updatedAt: 'now',
    })
    await expect((getPublicIdea as (input: { data: { id: unknown } }) => Promise<unknown>)({ data: { id: 123 } })).resolves.toEqual({
      id: '123',
      title: 'T',
      content: 'C',
      tags: [],
      updatedAt: 'now',
    })
    expect(mocks.readPublicIdea).toHaveBeenCalledWith('123')
  })
})
