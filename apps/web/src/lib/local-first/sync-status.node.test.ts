// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('react', () => ({
  useSyncExternalStore: (
    subscribe: (listener: () => void) => () => void,
    getSnapshot: () => boolean,
    getServerSnapshot: () => boolean,
  ) => {
    const unsubscribe = subscribe(() => {})
    void getSnapshot()
    const server = getServerSnapshot()
    unsubscribe()
    return server
  },
}))
vi.mock('./queue', () => ({
  listPending: vi.fn(async () => []),
  pendingKey: (kind: string, id: string) => `${kind}:${id}`,
}))
vi.mock('../offline/store', () => ({
  subscribeLocalChanges: vi.fn(),
}))

import { useSyncPending } from './sync-status'

describe('sync status without a window', () => {
  it('subscribes and unsubscribes without starting watchers', () => {
    expect(useSyncPending('idea', 'i1')).toBe(false)
  })
})
