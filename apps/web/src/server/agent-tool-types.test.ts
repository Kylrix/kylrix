import { beforeEach, describe, expect, it, vi } from 'vitest'

const ulid = vi.hoisted(() => vi.fn(() => 'generated-ulid'))
vi.mock('@kylrix/protocol', () => ({ ulid }))

import { sanitizeToolCalls } from './agent-tool-types'

beforeEach(() => {
  ulid.mockClear()
})

describe('sanitizeToolCalls', () => {
  it('returns an empty array for non-arrays and skips invalid entries', () => {
    expect(sanitizeToolCalls(null)).toEqual([])
    expect(sanitizeToolCalls({})).toEqual([])
    expect(sanitizeToolCalls('nope')).toEqual([])
    expect(
      sanitizeToolCalls([
        null,
        'bad',
        123,
        {},
        { name: '' },
        { name: 42 },
        { name: 'lookup' },
      ]),
    ).toEqual([
      {
        id: 'generated-ulid',
        name: 'lookup',
        arguments: {},
        status: 'ok',
        resultPreview: '',
        durationMs: 0,
      },
    ])
  })

  it('normalizes call fields and statuses', () => {
    const calls = sanitizeToolCalls([
      {
        id: 'call-1',
        name: 'search',
        arguments: { query: 'term' },
        status: 'error',
        resultPreview: 'failed preview',
        error: 'boom',
        durationMs: 42.6,
      },
      {
        id: '',
        name: 'read',
        arguments: ['bad'],
        status: 'other',
        resultPreview: 123,
        error: '',
        durationMs: -5,
      },
      {
        name: 'list',
        arguments: null,
        status: 'error',
        error: 'err',
        durationMs: Number.NaN,
      },
      {
        name: 'inf',
        durationMs: Number.POSITIVE_INFINITY,
      },
      {
        name: 'zero',
        durationMs: 0,
      },
    ])
    expect(calls).toEqual([
      {
        id: 'call-1',
        name: 'search',
        arguments: { query: 'term' },
        status: 'error',
        resultPreview: 'failed preview',
        error: 'boom',
        durationMs: 43,
      },
      {
        id: 'generated-ulid',
        name: 'read',
        arguments: {},
        status: 'ok',
        resultPreview: '',
        durationMs: 0,
      },
      {
        id: 'generated-ulid',
        name: 'list',
        arguments: {},
        status: 'error',
        resultPreview: '',
        error: 'err',
        durationMs: 0,
      },
      {
        id: 'generated-ulid',
        name: 'inf',
        arguments: {},
        status: 'ok',
        resultPreview: '',
        durationMs: 0,
      },
      {
        id: 'generated-ulid',
        name: 'zero',
        arguments: {},
        status: 'ok',
        resultPreview: '',
        durationMs: 0,
      },
    ])
    expect(ulid).toHaveBeenCalledTimes(4)
  })

  it('caps the call list at forty entries', () => {
    const input = Array.from({ length: 45 }, (_, index) => ({
      id: `c${index}`,
      name: 'tool',
      durationMs: index,
    }))
    const calls = sanitizeToolCalls(input)
    expect(calls).toHaveLength(40)
    expect(calls[0].id).toBe('c0')
    expect(calls[39].id).toBe('c39')
  })
})
