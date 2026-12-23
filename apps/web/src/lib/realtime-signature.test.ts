import { describe, expect, it } from 'vitest'
import { canonicalRealtimePayload } from './realtime-signature'

describe('canonicalRealtimePayload', () => {
  it('builds a deterministic newline-joined payload', () => {
    const payload = canonicalRealtimePayload({
      kind: 'idea',
      action: 'upsert',
      id: 'obj-1',
      timestamp: 1700000000000,
      userId: 'user-1',
      workspaceId: 'ws-1',
      payload: { b: 1, a: 2 },
    })
    expect(payload).toBe(
      ['kylrix-realtime-v1', 'idea', 'upsert', 'obj-1', '1700000000000', 'user-1', 'ws-1', '{"b":1,"a":2}'].join(
        '\n',
      ),
    )
  })

  it('uses empty strings for absent scopes and null payloads', () => {
    expect(
      canonicalRealtimePayload({
        kind: 'goal',
        action: 'delete',
        id: 'g1',
        timestamp: 1,
        userId: null,
        workspaceId: null,
        payload: null,
      }),
    ).toBe(['kylrix-realtime-v1', 'goal', 'delete', 'g1', '1', '', '', 'null'].join('\n'))
  })
})
