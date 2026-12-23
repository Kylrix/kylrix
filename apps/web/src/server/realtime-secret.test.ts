import { afterEach, describe, expect, it } from 'vitest'
import { canonicalRealtimePayload } from '../lib/realtime-signature'
import {
  realtimeRoomFor,
  realtimeSigningKey,
  signRealtimeEvent,
} from './realtime-secret'

const original = { realtime: process.env.KYLRIX_REALTIME_SECRET, auth: process.env.BETTER_AUTH_SECRET }
afterEach(() => {
  if (original.realtime === undefined) delete process.env.KYLRIX_REALTIME_SECRET
  else process.env.KYLRIX_REALTIME_SECRET = original.realtime
  if (original.auth === undefined) delete process.env.BETTER_AUTH_SECRET
  else process.env.BETTER_AUTH_SECRET = original.auth
})

describe('canonicalRealtimePayload', () => {
  it('builds a stable newline-delimited payload', () => {
    expect(
      canonicalRealtimePayload({
        kind: 'idea',
        action: 'update',
        id: 'i1',
        timestamp: 123,
        userId: null,
        workspaceId: 'w1',
        payload: { title: 'x' },
      }),
    ).toBe('kylrix-realtime-v1\nidea\nupdate\ni1\n123\n\nw1\n{"title":"x"}')
    expect(
      canonicalRealtimePayload({
        kind: 'goal',
        action: 'delete',
        id: 'g1',
        timestamp: 1,
        userId: 'u1',
        workspaceId: null,
        payload: null,
      }),
    ).toBe('kylrix-realtime-v1\ngoal\ndelete\ng1\n1\nu1\n\nnull')
  })
})

describe('realtime secrets', () => {
  it('derives rooms and signing keys from the configured secret', () => {
    process.env.KYLRIX_REALTIME_SECRET = 'secret-a'
    const roomA = realtimeRoomFor('user-1')
    const keyA = realtimeSigningKey('user-1')
    expect(roomA.startsWith('user-user-1-')).toBe(true)
    expect(keyA).toMatch(/^[0-9a-f]{64}$/)

    process.env.KYLRIX_REALTIME_SECRET = 'secret-b'
    expect(realtimeRoomFor('user-1')).not.toBe(roomA)
    expect(realtimeSigningKey('user-1')).not.toBe(keyA)
  })

  it('falls back to BETTER_AUTH_SECRET and then a process-local secret', () => {
    delete process.env.KYLRIX_REALTIME_SECRET
    process.env.BETTER_AUTH_SECRET = 'auth-secret'
    const key = realtimeSigningKey('u')
    delete process.env.BETTER_AUTH_SECRET
    const fallback = realtimeSigningKey('u')
    expect(fallback).not.toBe(key)
    expect(realtimeSigningKey('u')).toBe(fallback)
  })

  it('signs events deterministically', () => {
    process.env.KYLRIX_REALTIME_SECRET = 'secret'
    const fields = {
      kind: 'idea',
      action: 'create',
      id: 'i1',
      timestamp: 1,
      userId: 'u1',
      workspaceId: null,
      payload: {},
    }
    const sig = signRealtimeEvent('u1', fields)
    expect(sig).toBe(signRealtimeEvent('u1', fields))
    expect(sig).not.toBe(signRealtimeEvent('u2', fields))
  })
})
