import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  raw: vi.fn((statement: string) => ({ sql: statement })),
  run: vi.fn(),
}))

vi.mock('drizzle-orm', () => ({
  sql: { raw: mocks.raw },
}))
vi.mock('./client', () => ({
  db: { run: mocks.run },
}))

import { ensureRealtimeEventsSchema } from './migrate-realtime'

const globals = globalThis as unknown as {
  __kylrixRealtimeSchemaReady?: Promise<void>
  window?: unknown
}

beforeEach(() => {
  vi.clearAllMocks()
  delete globals.__kylrixRealtimeSchemaReady
  mocks.run.mockResolvedValue(undefined)
})

afterEach(() => {
  delete globals.window
  delete globals.__kylrixRealtimeSchemaReady
})

describe('ensureRealtimeEventsSchema', () => {
  it('applies statements once and shares the in-flight promise', async () => {
    const first = ensureRealtimeEventsSchema()
    const second = ensureRealtimeEventsSchema()
    expect(second).toBe(first)
    await first
    expect(mocks.run).toHaveBeenCalledTimes(4)
    expect(mocks.raw.mock.calls.map(([statement]) => statement)).toEqual([
      expect.stringContaining('CREATE TABLE IF NOT EXISTS realtime_events'),
      expect.stringContaining('realtime_events_user_seq_idx'),
      expect.stringContaining('realtime_events_workspace_seq_idx'),
      expect.stringContaining('realtime_events_created_idx'),
    ])

    await ensureRealtimeEventsSchema()
    expect(mocks.run).toHaveBeenCalledTimes(4)
  })

  it('retries after a failure', async () => {
    mocks.run.mockRejectedValueOnce(new Error('schema failed'))
    await expect(ensureRealtimeEventsSchema()).rejects.toThrow('schema failed')
    expect(globals.__kylrixRealtimeSchemaReady).toBeUndefined()

    await expect(ensureRealtimeEventsSchema()).resolves.toBeUndefined()
    expect(mocks.run).toHaveBeenCalledTimes(5)
  })

  it('is a no-op in the browser', async () => {
    globals.window = {}
    await expect(ensureRealtimeEventsSchema()).resolves.toBeUndefined()
    expect(mocks.run).not.toHaveBeenCalled()
  })
})
