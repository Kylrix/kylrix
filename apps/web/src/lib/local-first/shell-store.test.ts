// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  purgeLocalWorkspaceData: vi.fn(async (_workspaceId: string) => {}),
  readCache: vi.fn(async (_name: string): Promise<unknown[]> => []),
  writeCache: vi.fn(async (_name: string, _rows: unknown[]) => {}),
  listNotifications: vi.fn(async (): Promise<unknown> => []),
  getCurrentSession: vi.fn(async (): Promise<unknown> => null),
  listWorkspaces: vi.fn(async (): Promise<unknown> => []),
  queuePreferencePatch: vi.fn(),
}))

vi.mock('../offline/store', () => ({
  purgeLocalWorkspaceData: mocks.purgeLocalWorkspaceData,
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))
vi.mock('../../server/notifications', () => ({
  listNotifications: mocks.listNotifications,
}))
vi.mock('../../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))
vi.mock('../../server/workspaces', () => ({
  listWorkspaces: mocks.listWorkspaces,
}))
vi.mock('./freshness', () => ({ LOCAL_FIRST_TTL_MS: 1000 }))
vi.mock('../preference-sync', () => ({
  queuePreferencePatch: mocks.queuePreferencePatch,
}))
vi.mock('../preferences', () => ({
  ACTIVE_WORKSPACE_PREFERENCE_KEY: 'activeWorkspaceId',
}))

type ShellModule = typeof import('./shell-store')
let mod: ShellModule

const user: any = {
  id: 'u1',
  name: 'Alice',
  email: 'alice@example.com',
  username: 'alice',
  image: 'https://avatar/1.png',
  locked: false,
}

const otherUser: any = {
  id: 'u2',
  name: 'Bob',
  email: 'bob@example.com',
  username: 'bob',
  image: 'https://avatar/2.png',
  locked: true,
}

const ws1: any = { id: 'ws1', name: 'Workspace One' }
const ws2: any = { id: 'ws2', name: 'Workspace Two' }
const notification: any = { id: 'n1', title: 'Notice' }
const otherNotification: any = { id: 'n2', title: 'Other notice' }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function state(overrides: Record<string, unknown> = {}) {
  return {
    user,
    workspaces: [ws1],
    notifications: [notification],
    ...overrides,
  }
}

function resetMocks() {
  mocks.purgeLocalWorkspaceData.mockResolvedValue(undefined)
  mocks.readCache.mockResolvedValue([])
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.listNotifications.mockResolvedValue([])
  mocks.getCurrentSession.mockResolvedValue(null)
  mocks.listWorkspaces.mockResolvedValue([])
  mocks.queuePreferencePatch.mockReset()
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
  vi.resetModules()
  vi.clearAllMocks()
  resetMocks()
  window.localStorage.clear()
  mod = await import('./shell-store')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('shell state reads and subscriptions', () => {
  it('reads shell state and user safely before seeding', () => {
    expect(mod.getShellState()).toBeNull()
    expect(mod.getShellUser()).toBeNull()
  })

  it('seeds, normalizes, emits, and deduplicates shell state', () => {
    const listener = vi.fn()
    const unsubscribe = mod.subscribeShell(listener)

    mod.seedShell({
      user,
      workspaces: 'bad' as never,
      notifications: null as never,
    })
    expect(mod.getShellState()).toEqual({ user, workspaces: [], notifications: [] })
    expect(mod.getShellUser()).toEqual(user)
    expect(listener).toHaveBeenCalledTimes(1)

    mod.seedShell({ user, workspaces: [], notifications: [] })
    expect(listener).toHaveBeenCalledTimes(1)

    mod.seedShell(state())
    expect(listener).toHaveBeenCalledTimes(2)
    expect(mod.getShellState()).toEqual(state())

    unsubscribe()
    mod.seedShell({ user: null, workspaces: [], notifications: [] })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('detects every shell field difference when deduplicating', () => {
    const listener = vi.fn()
    mod.subscribeShell(listener)
    mod.seedShell(state())
    expect(listener).toHaveBeenCalledTimes(1)

    const changes: Array<Record<string, unknown>> = [
      { user: { ...user, id: 'u9' } },
      { user: { ...user, name: 'Changed' } },
      { user: { ...user, email: 'changed@example.com' } },
      { user: { ...user, username: 'changed' } },
      { user: { ...user, image: 'https://avatar/9.png' } },
      { user: { ...user, locked: true } },
      { workspaces: [ws1, ws2] },
      { notifications: [notification, otherNotification] },
      { workspaces: [{ ...ws1, name: 'Renamed' }] },
    ]
    for (const change of changes) {
      mod.seedShell(state(change))
    }
    expect(listener).toHaveBeenCalledTimes(1 + changes.length)

    mod.seedShell(state({ user: null, workspaces: [], notifications: [] }))
    mod.seedShell(state({ user: null, workspaces: [ws1], notifications: [] }))
    expect(listener).toHaveBeenCalledTimes(1 + changes.length + 2)
  })

  it('ignores shell mutations outside a browser', () => {
    vi.stubGlobal('window', undefined)
    mod.seedShell(state())
    mod.updateShell({ user: otherUser })
    expect(mod.getShellState()).toBeNull()

    vi.unstubAllGlobals()
  })

  it('updates shell state partially, normalizes arrays, and skips equal updates', () => {
    const listener = vi.fn()
    mod.subscribeShell(listener)

    mod.updateShell({ user })
    expect(mod.getShellState()).toEqual({ user, workspaces: [], notifications: [] })
    expect(listener).toHaveBeenCalledTimes(1)

    mod.updateShell({ user })
    expect(listener).toHaveBeenCalledTimes(1)

    mod.updateShell({
      workspaces: [ws1],
      notifications: [notification],
    })
    expect(mod.getShellState()).toEqual(state())
    expect(listener).toHaveBeenCalledTimes(2)

    mod.updateShell({ workspaces: 'bad' as never })
    expect(mod.getShellState()).toEqual({
      user,
      workspaces: [],
      notifications: [notification],
    })
    expect(listener).toHaveBeenCalledTimes(3)
  })
})

describe('shell cache reads and writes', () => {
  it('reads cached shell and notifications with fallbacks', async () => {
    mocks.readCache.mockImplementation(async (name: string) => {
      if (name === 'shell') return [{ user, workspaces: [ws1] }]
      return [notification]
    })
    await expect(mod.readShellCache()).resolves.toEqual({
      user,
      workspaces: [ws1],
      notifications: [notification],
    })

    mocks.readCache.mockImplementation(async (name: string) => {
      if (name === 'shell') return [{ user: null, workspaces: 'bad' }]
      return 'bad' as never
    })
    await expect(mod.readShellCache()).resolves.toEqual({
      user: null,
      workspaces: [],
      notifications: [],
    })

    mocks.readCache.mockResolvedValue([])
    await expect(mod.readShellCache()).resolves.toBeNull()

    mocks.readCache.mockResolvedValue('bad' as never)
    await expect(mod.readShellCache()).resolves.toBeNull()

    mocks.readCache.mockRejectedValue(new Error('cache failed'))
    await expect(mod.readShellCache()).resolves.toBeNull()
  })

  it('persists shell cache and swallows write errors', async () => {
    await mod.persistShellCache(state())
    expect(mocks.writeCache).toHaveBeenNthCalledWith(1, 'shell', [
      { user, workspaces: [ws1] },
    ])
    expect(mocks.writeCache).toHaveBeenNthCalledWith(2, 'notifications', [notification])

    mocks.writeCache.mockClear()
    await mod.persistShellCache(state({ user: null }))
    expect(mocks.writeCache).toHaveBeenNthCalledWith(1, 'shell', [
      { user: null, workspaces: [ws1] },
    ])
    expect(mocks.writeCache).toHaveBeenNthCalledWith(2, 'notifications', [])

    mocks.writeCache.mockClear()
    mocks.writeCache.mockRejectedValueOnce(new Error('write failed'))
    await expect(mod.persistShellCache(state())).resolves.toBeUndefined()
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)

    mocks.writeCache.mockResolvedValue(undefined)
    vi.stubGlobal('window', undefined)
    await expect(mod.persistShellCache(state())).resolves.toBeUndefined()
    expect(mocks.writeCache).toHaveBeenCalledTimes(1)
  })
})

describe('refreshShell', () => {
  it('returns immediately without a window', async () => {
    vi.stubGlobal('window', undefined)
    await expect(mod.refreshShell({ force: true })).resolves.toBeUndefined()
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()
  })

  it('honors TTL, throttle, and force bypasses', async () => {
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws1])
    mocks.listNotifications.mockResolvedValue([notification])

    mod.seedShell(state(), Date.now())
    await mod.refreshShell()
    expect(mocks.getCurrentSession).not.toHaveBeenCalled()

    mod.seedShell(state(), 1)
    await mod.refreshShell({ throttleMs: 5000 })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)
    expect(mod.getShellState()).toEqual(state())

    vi.advanceTimersByTime(1000)
    await mod.refreshShell({ throttleMs: 5000 })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(5000)
    await mod.refreshShell({ throttleMs: 5000 })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(2)

    await mod.refreshShell({ force: true })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(3)

    mod.seedShell(state(), Number.NaN)
    mod.seedShell(state(), -1)
    mod.seedShell(state(), 0)
    await mod.refreshShell({ force: true })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(4)
  })

  it('refreshes all shell data, persists, and emits once for unchanged data', async () => {
    const listener = vi.fn()
    mod.subscribeShell(listener)
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws1])
    mocks.listNotifications.mockResolvedValue([notification])

    await mod.refreshShell()
    expect(mod.getShellState()).toEqual(state())
    expect(listener).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).toHaveBeenCalledWith('shell', [
      { user, workspaces: [ws1] },
    ])
    expect(mocks.writeCache).toHaveBeenCalledWith('notifications', [notification])

    mocks.writeCache.mockClear()
    await mod.refreshShell({ force: true })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).toHaveBeenCalledTimes(2)
  })

  it('clears workspaces and notifications when the session is unauthenticated', async () => {
    mod.seedShell(state())
    mocks.getCurrentSession.mockResolvedValue(null)
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.listNotifications.mockResolvedValue([otherNotification])

    await mod.refreshShell({ force: true })
    expect(mod.getShellState()).toEqual({
      user: null,
      workspaces: [],
      notifications: [],
    })
    expect(mocks.writeCache).toHaveBeenCalledWith('notifications', [])
  })

  it('revalidates immediately after a signed-out session instead of treating it as fresh', async () => {
    mod.seedShell(state())
    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.listWorkspaces.mockResolvedValue([])
    mocks.listNotifications.mockResolvedValue([])

    await mod.refreshShell()
    expect(mod.getShellState()?.user).toBeNull()

    mocks.getCurrentSession.mockResolvedValueOnce(user)
    mocks.listWorkspaces.mockResolvedValue([ws1])
    mocks.listNotifications.mockResolvedValue([notification])
    await mod.refreshShell()

    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(2)
    expect(mod.getShellState()).toEqual(state())
  })

  it('does not seed a fresh sync timestamp from a signed-out cached shell', async () => {
    mod.seedShell({ user: null, workspaces: [], notifications: [] }, Date.now())
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws1])
    mocks.listNotifications.mockResolvedValue([notification])

    await mod.refreshShell()
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)
    expect(mod.getShellState()).toEqual(state())
  })

  it('keeps prior collections when fulfilled responses are not arrays', async () => {
    mod.seedShell(state())
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue('bad')
    mocks.listNotifications.mockResolvedValue(null)

    await mod.refreshShell({ force: true })
    expect(mod.getShellState()).toEqual(state())
  })

  it('keeps prior session data when the session request fails and skips synced timestamps', async () => {
    mod.seedShell(state())
    mocks.getCurrentSession.mockRejectedValue(new Error('session failed'))
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.listNotifications.mockResolvedValue([otherNotification])
    mocks.purgeLocalWorkspaceData.mockClear()

    await mod.refreshShell({ force: true })
    expect(mod.getShellState()).toEqual({
      user,
      workspaces: [ws2],
      notifications: [otherNotification],
    })
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()

    // Failed session refresh does not update shellSyncedAt, so the next non-forced call retries.
    await mod.refreshShell()
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(2)
  })

  it('keeps prior workspaces when the workspace request fails', async () => {
    mod.seedShell(state())
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockRejectedValue(new Error('workspace failed'))
    mocks.listNotifications.mockResolvedValue([otherNotification])

    await mod.refreshShell({ force: true })
    expect(mod.getShellState()).toEqual({
      user,
      workspaces: [ws1],
      notifications: [otherNotification],
    })
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()
  })

  it('uses cached shell state when every request fails', async () => {
    const listener = vi.fn()
    mod.subscribeShell(listener)
    mocks.getCurrentSession.mockRejectedValue(new Error('session failed'))
    mocks.listWorkspaces.mockRejectedValue(new Error('workspace failed'))
    mocks.listNotifications.mockRejectedValue(new Error('notifications failed'))
    mocks.readCache.mockImplementation(async (name: string) => {
      if (name === 'shell') return [{ user, workspaces: [ws1] }]
      return [notification]
    })

    await mod.refreshShell({ force: true })
    expect(mod.getShellState()).toEqual(state())
    expect(listener).toHaveBeenCalledTimes(1)
    expect(mocks.writeCache).not.toHaveBeenCalled()

    mod.seedShell({ user: otherUser, workspaces: [], notifications: [] })
    listener.mockClear()
    mocks.readCache.mockResolvedValue([])
    await mod.refreshShell({ force: true })
    expect(listener).not.toHaveBeenCalled()
  })

  it('dedupes non-forced refreshes while a refresh is in flight', async () => {
    const session = deferred<unknown>()
    mocks.getCurrentSession.mockReturnValueOnce(session.promise)
    mocks.listWorkspaces.mockResolvedValue([ws1])
    mocks.listNotifications.mockResolvedValue([notification])

    const first = mod.refreshShell()
    const second = mod.refreshShell()
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)
    session.resolve(user)
    await Promise.all([first, second])
    expect(mod.getShellState()).toEqual(state())
  })

  it('persists synthesized defaults when refresh keeps the empty initial shell', async () => {
    mocks.getCurrentSession.mockResolvedValue(null)
    mocks.listWorkspaces.mockResolvedValue([])
    mocks.listNotifications.mockResolvedValue([])

    await mod.refreshShell({ force: true })
    expect(mod.getShellState()).toBeNull()
    expect(mocks.writeCache).toHaveBeenCalledWith('shell', [
      { user: null, workspaces: [] },
    ])
    expect(mocks.writeCache).toHaveBeenCalledWith('notifications', [])
  })

  it('tolerates the window disappearing while workspace cleanup is applied', async () => {
    mod.seedShell(state({ workspaces: [ws1, ws2] }))
    const workspaces = deferred<unknown>()
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockReturnValueOnce(workspaces.promise)
    mocks.listNotifications.mockResolvedValue([notification])

    const refresh = mod.refreshShell({ force: true })
    vi.stubGlobal('window', undefined)
    workspaces.resolve([ws2])
    await expect(refresh).resolves.toBeUndefined()
    vi.unstubAllGlobals()
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('ws1')
  })

  it('queues a single forced refresh behind an in-flight refresh', async () => {
    mod.seedShell(state())
    const workspaces = deferred<unknown>()
    mocks.listWorkspaces.mockReturnValueOnce(workspaces.promise)
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listNotifications.mockResolvedValue([otherNotification])
    mocks.purgeLocalWorkspaceData
      .mockRejectedValueOnce(new Error('purge failed'))
      .mockResolvedValueOnce(undefined)

    const first = mod.refreshShell({ force: true })
    const firstOutcome = first.catch((error: unknown) => error)
    const second = mod.refreshShell({ force: true })
    mod.refreshShell({ force: true })
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(1)

    workspaces.resolve([ws2])
    await expect(firstOutcome).resolves.toEqual(new Error('purge failed'))
    await expect(second).resolves.toBeUndefined()
    expect(mocks.getCurrentSession).toHaveBeenCalledTimes(2)
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('ws1')
    expect(mod.getShellState()).toEqual({
      user,
      workspaces: [ws2],
      notifications: [otherNotification],
    })
  })

  it('purges removed workspaces, clears an active removed workspace, and notifies listeners', async () => {
    mod.seedShell(state({ workspaces: [ws1, ws2] }))
    window.localStorage.setItem('kylrix_active_workspace', 'ws1')
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.listNotifications.mockResolvedValue([notification])
    const events: string[] = []
    const listener = () => events.push('changed')
    window.addEventListener('kylrix:active-workspace-changed', listener)
    try {
      await mod.refreshShell({ force: true })
    } finally {
      window.removeEventListener('kylrix:active-workspace-changed', listener)
    }

    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledTimes(1)
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('ws1')
    expect(window.localStorage.getItem('kylrix_active_workspace')).toBeNull()
    expect(events).toEqual(['changed'])
    expect(mocks.queuePreferencePatch).toHaveBeenCalledWith('u1', {
      activeWorkspaceId: null,
    })
  })

  it('does not clear active workspace storage when it is not removed or user changed', async () => {
    mod.seedShell(state({ workspaces: [ws1, ws2] }))
    window.localStorage.setItem('kylrix_active_workspace', 'ws2')
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.listNotifications.mockResolvedValue([notification])

    await mod.refreshShell({ force: true })
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('ws1')
    expect(window.localStorage.getItem('kylrix_active_workspace')).toBe('ws2')
    expect(mocks.queuePreferencePatch).not.toHaveBeenCalled()

    mod.seedShell(state({ user: otherUser, workspaces: [ws1, ws2] }))
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.purgeLocalWorkspaceData.mockClear()
    await mod.refreshShell({ force: true })
    expect(mocks.purgeLocalWorkspaceData).not.toHaveBeenCalled()
  })

  it('tolerates localStorage get failure and remove failure during cleanup', async () => {
    mod.seedShell(state({ workspaces: [ws1, ws2] }))
    mocks.getCurrentSession.mockResolvedValue(user)
    mocks.listWorkspaces.mockResolvedValue([ws2])
    mocks.listNotifications.mockResolvedValue([notification])

    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied')
    })
    await mod.refreshShell({ force: true })
    expect(mocks.purgeLocalWorkspaceData).toHaveBeenCalledWith('ws1')
    expect(mocks.queuePreferencePatch).not.toHaveBeenCalled()
    getSpy.mockRestore()

    mod.seedShell(state({ workspaces: [ws1, ws2] }))
    window.localStorage.setItem('kylrix_active_workspace', 'ws1')
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('remove denied')
    })
    const events: string[] = []
    const listener = () => events.push('changed')
    window.addEventListener('kylrix:active-workspace-changed', listener)
    try {
      await mod.refreshShell({ force: true })
    } finally {
      window.removeEventListener('kylrix:active-workspace-changed', listener)
    }
    expect(events).toEqual(['changed'])
    expect(mocks.queuePreferencePatch).toHaveBeenCalledWith('u1', {
      activeWorkspaceId: null,
    })
    removeSpy.mockRestore()
  })
})
