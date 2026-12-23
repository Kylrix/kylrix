// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getMyPreferences: vi.fn(),
  updateMyPreferences: vi.fn(),
}))

vi.mock('../server/preferences', () => ({
  getMyPreferences: mocks.getMyPreferences,
  updateMyPreferences: mocks.updateMyPreferences,
}))

import {
  applyRemotePreferences,
  flushPendingPreferences,
  queuePreferencePatch,
  subscribeToLocalPreferenceChanges,
  syncPreferencesFromServer,
} from './preference-sync'
import { PREFERENCES_CHANGE_EVENT, PREFERENCES_SYNC_EVENT } from './preferences'
import { THEME_STORAGE_KEY } from './theme'

function syncEvents() {
  return new Promise<CustomEvent[]>((resolve) => {
    const events: CustomEvent[] = []
    const handler = (event: Event) => events.push(event as CustomEvent)
    window.addEventListener(PREFERENCES_SYNC_EVENT, handler)
    window.setTimeout(() => {
      window.removeEventListener(PREFERENCES_SYNC_EVENT, handler)
      resolve(events)
    }, 10)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  mocks.updateMyPreferences.mockResolvedValue({
    preferences: { theme: 'dark' },
    updatedAt: '2026-01-01T00:00:00.000Z',
    revision: 2,
  })
  mocks.getMyPreferences.mockResolvedValue({
    preferences: { theme: 'light' },
    updatedAt: '2026-01-01T00:00:00.000Z',
    revision: 3,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('queuePreferencePatch and flush', () => {
  it('queues merged patches and flushes them to the server', async () => {
    const eventPromise = syncEvents()
    queuePreferencePatch('user-flush-1', { theme: 'light', extra: 'a' })
    queuePreferencePatch('user-flush-1', { extra: 'b' })
    await vi.waitFor(() => expect(mocks.updateMyPreferences).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(mocks.updateMyPreferences).toHaveBeenCalledWith({
      data: { preferences: { theme: 'light', extra: 'b' } },
    })
    expect(localStorage.getItem('kylrix_preferences_pending:user-flush-1')).toBeNull()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    const events = await eventPromise
    expect(events.at(-1)?.detail).toMatchObject({
      source: 'server',
      revision: 2,
      preferences: { theme: 'dark' },
    })
  })

  it('ignores empty or invalid queue operations', async () => {
    queuePreferencePatch('user-empty', null)
    queuePreferencePatch('user-empty', { 'bad key': 1 })
    queuePreferencePatch('', { theme: 'dark' })
    expect(mocks.updateMyPreferences).not.toHaveBeenCalled()
  })

  it('dedupes in-flight flushes and handles snapshot updates', async () => {
    let resolveUpdate: (value: unknown) => void = () => {}
    mocks.updateMyPreferences.mockReturnValue(new Promise((resolve) => {
      resolveUpdate = resolve
    }))
    localStorage.setItem(
      'kylrix_preferences_pending:user-inflight',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    const first = flushPendingPreferences('user-inflight')
    const second = flushPendingPreferences('user-inflight')
    resolveUpdate({
      preferences: { theme: 'light' },
      updatedAt: 'not-a-date',
      revision: null,
    })
    await Promise.all([first, second])
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(1)
  })

  it('retries failed flushes and skips while offline', async () => {
    const onlineSpy = vi.spyOn(window.navigator, 'onLine', 'get')
    onlineSpy.mockReturnValue(true)
    vi.useFakeTimers()
    localStorage.setItem(
      'kylrix_preferences_pending:user-retry',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    mocks.updateMyPreferences.mockRejectedValueOnce(new Error('offline'))
    await flushPendingPreferences('user-retry')
    expect(localStorage.getItem('kylrix_preferences_pending:user-retry')).not.toBeNull()

    mocks.updateMyPreferences.mockResolvedValueOnce({
      preferences: { theme: 'dark' },
      updatedAt: '2026-01-01T00:00:00.000Z',
      revision: 4,
    })
    await vi.advanceTimersByTimeAsync(600)
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('kylrix_preferences_pending:user-retry')).toBeNull()

    onlineSpy.mockReturnValue(false)
    localStorage.setItem(
      'kylrix_preferences_pending:user-offline',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    await flushPendingPreferences('user-offline')
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(2)
    onlineSpy.mockRestore()
  })

  it('keeps pending data on null snapshots and newer pending timestamps', async () => {
    localStorage.setItem(
      'kylrix_preferences_pending:user-null',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    mocks.updateMyPreferences.mockResolvedValueOnce(null)
    await flushPendingPreferences('user-null')
    expect(localStorage.getItem('kylrix_preferences_pending:user-null')).not.toBeNull()

    localStorage.setItem(
      'kylrix_preferences_pending:user-newer',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    mocks.updateMyPreferences.mockImplementationOnce(async () => {
      localStorage.setItem(
        'kylrix_preferences_pending:user-newer',
        JSON.stringify({ preferences: { theme: 'dark' }, at: 11 }),
      )
      return { preferences: {}, updatedAt: null, revision: null }
    })
    await flushPendingPreferences('user-newer')
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(3)
  })

  it('retries newer pending writes within one flush pass', async () => {
    localStorage.setItem(
      'kylrix_preferences_pending:user-loop',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    let calls = 0
    mocks.updateMyPreferences.mockImplementation(async () => {
      calls += 1
      if (calls === 1) {
        localStorage.setItem(
          'kylrix_preferences_pending:user-loop',
          JSON.stringify({ preferences: { theme: 'dark' }, at: 11 }),
        )
      }
      return { preferences: { theme: 'dark' }, updatedAt: null, revision: null }
    })
    await flushPendingPreferences('user-loop')
    expect(calls).toBe(2)
  })

  it('reads malformed pending data safely', async () => {
    localStorage.setItem('kylrix_preferences_pending:user-malformed', '{not json')
    await flushPendingPreferences('user-malformed')
    localStorage.setItem(
      'kylrix_preferences_pending:user-malformed',
      JSON.stringify({ preferences: { 'bad key': 'x' }, at: 'x' }),
    )
    await flushPendingPreferences('user-malformed')
    expect(mocks.updateMyPreferences).not.toHaveBeenCalled()
  })
})

describe('syncPreferencesFromServer', () => {
  it('fetches snapshots, applies them and throttles repeat fetches', async () => {
    await syncPreferencesFromServer('user-sync-1')
    expect(mocks.getMyPreferences).toHaveBeenCalledTimes(1)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    await syncPreferencesFromServer('user-sync-1')
    expect(mocks.getMyPreferences).toHaveBeenCalledTimes(1)

    mocks.getMyPreferences.mockRejectedValueOnce(new Error('network'))
    await syncPreferencesFromServer('user-sync-error')
    mocks.getMyPreferences.mockResolvedValueOnce(null)
    await syncPreferencesFromServer('user-sync-null')
    expect(mocks.getMyPreferences).toHaveBeenCalledTimes(3)
  })

  it('skips stale revisions and empty users', async () => {
    await syncPreferencesFromServer('')
    mocks.getMyPreferences.mockResolvedValue({
      preferences: { theme: 'dark' },
      updatedAt: null,
      revision: 100,
    })
    await syncPreferencesFromServer('user-stale')
    const eventsBefore = vi.fn()
    window.addEventListener(PREFERENCES_SYNC_EVENT, eventsBefore)
    mocks.getMyPreferences.mockResolvedValue({
      preferences: { theme: 'light' },
      updatedAt: null,
      revision: 90,
    })
    await syncPreferencesFromServer('user-stale')
    window.removeEventListener(PREFERENCES_SYNC_EVENT, eventsBefore)
    expect(eventsBefore).not.toHaveBeenCalled()
  })

  it('avoids fetching when pending writes exist', async () => {
    localStorage.setItem(
      'kylrix_preferences_pending:user-pending-skip',
      JSON.stringify({ preferences: { theme: 'light' }, at: 1 }),
    )
    mocks.updateMyPreferences.mockResolvedValueOnce(null)
    await syncPreferencesFromServer('user-pending-skip')
    expect(mocks.getMyPreferences).not.toHaveBeenCalled()
  })

  it('dedupes concurrent fetches', async () => {
    let resolveFetch: (value: unknown) => void = () => {}
    mocks.getMyPreferences.mockReturnValueOnce(new Promise((resolve) => {
      resolveFetch = resolve
    }))
    const first = syncPreferencesFromServer('user-concurrent')
    const second = syncPreferencesFromServer('user-concurrent')
    resolveFetch({ preferences: { theme: 'dark' }, updatedAt: null, revision: 1 })
    await Promise.all([first, second])
    expect(mocks.getMyPreferences).toHaveBeenCalledTimes(1)
  })
})

describe('applyRemotePreferences and local events', () => {
  it('applies realtime payload preferences and respects revisions and pending writes', () => {
    const listener = vi.fn()
    window.addEventListener(PREFERENCES_SYNC_EVENT, listener)
    applyRemotePreferences('user-rt', null)
    applyRemotePreferences('', { theme: 'dark' })
    applyRemotePreferences('user-rt', { preferences: null })
    applyRemotePreferences('user-rt', {
      preferences: { theme: 'dark' },
      revision: 5,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(listener).toHaveBeenCalledTimes(1)
    applyRemotePreferences('user-rt', {
      preferences: { theme: 'light' },
      revision: 4,
    })
    expect(listener).toHaveBeenCalledTimes(1)
    localStorage.setItem(
      'kylrix_preferences_pending:user-rt-pending',
      JSON.stringify({ preferences: { theme: 'light' }, at: 1 }),
    )
    applyRemotePreferences('user-rt-pending', {
      preferences: { theme: 'light' },
      revision: 9,
    })
    expect(listener).toHaveBeenCalledTimes(1)
    applyRemotePreferences('user-rt-no-rev', { preferences: { theme: 'light' } })
    expect(listener).toHaveBeenCalledTimes(2)
    window.removeEventListener(PREFERENCES_SYNC_EVENT, listener)
  })

  it('subscribes to local preference change events', async () => {
    const unsubscribe = subscribeToLocalPreferenceChanges('user-local-events')
    window.dispatchEvent(new Event(PREFERENCES_CHANGE_EVENT))
    window.dispatchEvent(
      new CustomEvent(PREFERENCES_CHANGE_EVENT, { detail: { preferences: { theme: 'light' }, at: 1 } }),
    )
    await vi.waitFor(() => expect(mocks.updateMyPreferences).toHaveBeenCalled())
    unsubscribe()
    expect(subscribeToLocalPreferenceChanges('')).toEqual(expect.any(Function))
  })

  it('applies matching stored theme choice when storage differs', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    document.documentElement.setAttribute('data-theme', 'light')
    applyRemotePreferences('user-theme-match', { preferences: { theme: 'light' } })
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    applyRemotePreferences('user-theme-mismatch', { preferences: { theme: 'light' } })
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})


describe('retry lifecycle and mid-flight edge cases', () => {
  it('reads malformed payload shapes and defaults invalid timestamps', async () => {
    const key = 'kylrix_preferences_pending:user-shapes'
    for (const raw of ['null', '[]', '5']) {
      localStorage.setItem(key, raw)
      await flushPendingPreferences('user-shapes')
    }
    expect(mocks.updateMyPreferences).not.toHaveBeenCalled()

    localStorage.setItem(key, JSON.stringify({ preferences: { theme: 'light' }, at: 'x' }))
    await flushPendingPreferences('user-shapes')
    expect(mocks.updateMyPreferences).toHaveBeenCalledWith({
      data: { preferences: { theme: 'light' } },
    })
  })

  it('clears a pending retry timer when a later flush succeeds', async () => {
    vi.useFakeTimers()
    const key = 'kylrix_preferences_pending:user-clear-timer'
    localStorage.setItem(key, JSON.stringify({ preferences: { theme: 'light' }, at: 10 }))
    mocks.updateMyPreferences.mockRejectedValueOnce(new Error('fail'))
    await flushPendingPreferences('user-clear-timer')
    mocks.updateMyPreferences.mockResolvedValueOnce({
      preferences: { theme: 'dark' },
      updatedAt: null,
      revision: 2,
    })
    await flushPendingPreferences('user-clear-timer')
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(2)
  })

  it('skips duplicate retry scheduling and offline timer execution', async () => {
    vi.useFakeTimers()
    const onlineSpy = vi.spyOn(window.navigator, 'onLine', 'get')
    onlineSpy.mockReturnValue(true)
    const key = 'kylrix_preferences_pending:user-dup-timer'
    localStorage.setItem(key, JSON.stringify({ preferences: { theme: 'light' }, at: 10 }))
    mocks.updateMyPreferences.mockRejectedValue(new Error('fail'))
    await flushPendingPreferences('user-dup-timer')
    await flushPendingPreferences('user-dup-timer')
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(2)

    onlineSpy.mockReturnValue(false)
    await vi.advanceTimersByTimeAsync(600)
    expect(mocks.updateMyPreferences).toHaveBeenCalledTimes(2)
    onlineSpy.mockRestore()
  })

  it('does not schedule a retry when a failure happens offline', async () => {
    const onlineSpy = vi.spyOn(window.navigator, 'onLine', 'get')
    onlineSpy.mockReturnValue(true)
    const key = 'kylrix_preferences_pending:user-offline-fail'
    localStorage.setItem(key, JSON.stringify({ preferences: { theme: 'light' }, at: 10 }))
    let rejectUpdate: ((error: unknown) => void) | undefined
    mocks.updateMyPreferences.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectUpdate = reject
        }),
    )
    const flush = flushPendingPreferences('user-offline-fail')
    await vi.waitFor(() => expect(rejectUpdate).toBeDefined())
    onlineSpy.mockReturnValue(false)
    rejectUpdate?.(new Error('offline'))
    await flush
    expect(localStorage.getItem(key)).not.toBeNull()
    onlineSpy.mockRestore()
  })

  it('handles window removal during flush completion', async () => {
    const key = 'kylrix_preferences_pending:user-windowless-success'
    localStorage.setItem(key, JSON.stringify({ preferences: { theme: 'light' }, at: 10 }))
    let resolveUpdate: ((value: unknown) => void) | undefined
    mocks.updateMyPreferences.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve
        }),
    )
    const flush = flushPendingPreferences('user-windowless-success')
    await vi.waitFor(() => expect(resolveUpdate).toBeDefined())
    vi.stubGlobal('window', undefined)
    resolveUpdate?.({
      preferences: { theme: 'dark' },
      updatedAt: null,
      revision: 2,
    })
    await flush
    vi.unstubAllGlobals()
  })

  it('handles window removal while scheduling a retry', async () => {
    const key = 'kylrix_preferences_pending:user-windowless-fail'
    localStorage.setItem(key, JSON.stringify({ preferences: { theme: 'light' }, at: 10 }))
    let rejectUpdate: ((error: unknown) => void) | undefined
    mocks.updateMyPreferences.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectUpdate = reject
        }),
    )
    const flush = flushPendingPreferences('user-windowless-fail')
    await vi.waitFor(() => expect(rejectUpdate).toBeDefined())
    vi.stubGlobal('window', undefined)
    rejectUpdate?.(new Error('fail'))
    await flush
    vi.unstubAllGlobals()
  })

  it('handles window removal before writing queued preferences', () => {
    const originalWindow = window
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    }
    const fakeWindow = {
      get localStorage() {
        vi.stubGlobal('window', undefined)
        return storage
      },
    }
    vi.stubGlobal('window', fakeWindow)
    try {
      queuePreferencePatch('user-windowless-queue', { theme: 'dark' })
      expect(storage.setItem).not.toHaveBeenCalled()
      expect(mocks.updateMyPreferences).not.toHaveBeenCalled()
    } finally {
      vi.stubGlobal('window', originalWindow)
    }
  })

  it('stops applying a fetched snapshot when pending writes appear in flight', async () => {
    let resolveFetch: ((value: unknown) => void) | undefined
    mocks.getMyPreferences.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    const listener = vi.fn()
    window.addEventListener(PREFERENCES_SYNC_EVENT, listener)
    const sync = syncPreferencesFromServer('user-pending-race')
    await vi.waitFor(() => expect(resolveFetch).toBeDefined())
    localStorage.setItem(
      'kylrix_preferences_pending:user-pending-race',
      JSON.stringify({ preferences: { theme: 'light' }, at: 1 }),
    )
    resolveFetch?.({ preferences: { theme: 'dark' }, updatedAt: null, revision: 1 })
    await sync
    expect(listener).not.toHaveBeenCalled()
    window.removeEventListener(PREFERENCES_SYNC_EVENT, listener)
  })

  it('skips stale sync snapshots and applies snapshots without a positive revision', async () => {
    vi.useFakeTimers()
    mocks.getMyPreferences.mockResolvedValueOnce({
      preferences: { theme: 'dark' },
      updatedAt: null,
      revision: 100,
    })
    await syncPreferencesFromServer('user-stale-sync')
    vi.advanceTimersByTime(1300)
    const listener = vi.fn()
    window.addEventListener(PREFERENCES_SYNC_EVENT, listener)
    mocks.getMyPreferences.mockResolvedValueOnce({
      preferences: { theme: 'light' },
      updatedAt: null,
      revision: 90,
    })
    await syncPreferencesFromServer('user-stale-sync')
    expect(listener).not.toHaveBeenCalled()
    window.removeEventListener(PREFERENCES_SYNC_EVENT, listener)

    mocks.getMyPreferences.mockResolvedValueOnce({
      preferences: { theme: 'light' },
      updatedAt: null,
      revision: null,
    })
    await syncPreferencesFromServer('user-zero-rev')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('skips applying empty preference snapshots', async () => {
    localStorage.setItem(
      'kylrix_preferences_pending:user-empty-snapshot',
      JSON.stringify({ preferences: { theme: 'light' }, at: 10 }),
    )
    mocks.updateMyPreferences.mockResolvedValueOnce({
      preferences: {},
      updatedAt: null,
      revision: null,
    })
    const listener = vi.fn()
    window.addEventListener(PREFERENCES_SYNC_EVENT, listener)
    await flushPendingPreferences('user-empty-snapshot')
    expect(listener).not.toHaveBeenCalled()
    window.removeEventListener(PREFERENCES_SYNC_EVENT, listener)
  })
})
