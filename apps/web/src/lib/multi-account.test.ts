// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authClient: {
    multiSession: undefined as unknown,
    signOut: vi.fn(),
  },
  purgeLocalAccountData: vi.fn(),
}))

vi.mock('./auth-client', () => ({ authClient: mocks.authClient }))
vi.mock('./offline/store', () => ({ purgeLocalAccountData: mocks.purgeLocalAccountData }))

import {
  clearAccountTransitionPending,
  forgetKnownAccount,
  getActiveAccountId,
  getPendingAccountTransition,
  listDeviceAccounts,
  markAccountTransitionPending,
  readKnownAccounts,
  reloadAfterAccountChange,
  rememberKnownAccount,
  revokeDeviceAccount,
  setActiveAccountSession,
  signOutAndReset,
} from './multi-account'
import {
  ACCOUNT_TRANSITION_MARKER_KEY,
  ACTIVE_ACCOUNT_ID_KEY,
  KNOWN_ACCOUNTS_KEY,
} from './account-storage-keys'

const originalLocation = window.location

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.authClient.multiSession = undefined
  mocks.purgeLocalAccountData.mockResolvedValue(undefined)
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { assign: vi.fn(), reload: vi.fn(), origin: 'http://localhost', href: 'http://localhost/' },
  })
})
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
})

describe('known account storage', () => {
  it('reads, deduplicates and limits known accounts', () => {
    expect(readKnownAccounts()).toEqual([])
    localStorage.setItem(KNOWN_ACCOUNTS_KEY, 'not-json')
    expect(readKnownAccounts()).toEqual([])
    localStorage.setItem(KNOWN_ACCOUNTS_KEY, '{}')
    expect(readKnownAccounts()).toEqual([])
    localStorage.setItem(
      KNOWN_ACCOUNTS_KEY,
      JSON.stringify([
        null,
        { email: ' Alice@Example.Test ', name: 'Alice', image: 'img' },
        { id: 'only-id', email: 4 },
        { id: '', email: '' },
      ]),
    )
    expect(readKnownAccounts()).toEqual([
      { id: 'alice@example.test', email: 'Alice@Example.Test', name: 'Alice', image: 'img' },
      { id: 'only-id', email: '', name: null, image: null },
    ])
  })

  it('remembers accounts, updates active account and forgets them', () => {
    rememberKnownAccount({})
    rememberKnownAccount({ id: 'a1', email: 'a1@example.test', name: 'A1', image: null })
    expect(getActiveAccountId()).toBe('a1')
    rememberKnownAccount(
      { id: 'a2', email: 'A1@example.test', name: 'A2' },
      { setActive: false },
    )
    rememberKnownAccount({ email: 'a3@example.test' })
    const accounts = readKnownAccounts()
    expect(accounts).toHaveLength(2)
    expect(accounts[0]).toMatchObject({ id: 'a3@example.test' })
    expect(accounts[1]).toMatchObject({ id: 'a2' })
    expect(getActiveAccountId()).toBe('a1')

    for (let index = 0; index < 15; index += 1) {
      rememberKnownAccount({ id: `u${index}`, email: `u${index}@example.test` }, { setActive: false })
    }
    expect(readKnownAccounts()).toHaveLength(10)

    forgetKnownAccount({ id: 'u14' })
    forgetKnownAccount({ email: 'U13@EXAMPLE.TEST' })
    expect(readKnownAccounts().some((entry) => entry.id === 'u14')).toBe(false)
    expect(readKnownAccounts().some((entry) => entry.id === 'u13')).toBe(false)
    forgetKnownAccount({})
  })

  it('clears active id when forgetting the active account', () => {
    rememberKnownAccount({ id: 'active-1', email: 'active@example.test' })
    forgetKnownAccount({ id: 'active-1' })
    expect(getActiveAccountId()).toBeNull()
  })

  it('marks, gets and clears pending account transitions', () => {
    expect(markAccountTransitionPending()).toBeNull()
    expect(getPendingAccountTransition()).toBeNull()
    localStorage.setItem(ACTIVE_ACCOUNT_ID_KEY, 'from-active')
    expect(markAccountTransitionPending()).toBe('from-active')
    expect(getPendingAccountTransition()).toBe('from-active')
    clearAccountTransitionPending()
    expect(getPendingAccountTransition()).toBeNull()
    expect(markAccountTransitionPending(' explicit ')).toBe('explicit')
    clearAccountTransitionPending()
  })
})

describe('device account sessions', () => {
  it('returns empty when multi-session is unavailable', async () => {
    expect(await listDeviceAccounts()).toEqual([])
    expect(await setActiveAccountSession('token')).toEqual({
      ok: false,
      error: 'Account switching is not available.',
    })
    expect(await revokeDeviceAccount('token')).toEqual({
      ok: false,
      error: 'Account revocation is not available.',
    })
  })

  it('lists and normalizes device sessions', async () => {
    const listDeviceSessions = vi.fn().mockResolvedValue({
      data: [
        {
          session: {
            id: 's1',
            token: 't1',
            userId: 'u1',
            expiresAt: '2026-01-01T00:00:00.000Z',
          },
          user: { id: 'u1', name: 'User 1', email: 'u1@example.test', image: 'img' },
        },
        {
          session: { id: 's2', token: 't2', userId: '', expiresAt: new Date('2026-02-01') },
          user: { id: 'u2' },
        },
        { session: { id: 'bad', token: '', userId: 'x' }, user: { id: 'x' } },
        { session: null, user: null },
        null,
      ],
    })
    mocks.authClient.multiSession = { listDeviceSessions }
    const sessions = await listDeviceAccounts()
    expect(sessions).toHaveLength(2)
    expect(sessions[0]).toMatchObject({
      session: { id: 's1', token: 't1', userId: 'u1' },
      user: { id: 'u1', name: 'User 1', email: 'u1@example.test', image: 'img' },
    })
    expect(sessions[1]?.session.expiresAt).toBeInstanceOf(Date)
    expect(readKnownAccounts()).toHaveLength(2)
  })

  it('handles list errors and invalid payloads', async () => {
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue({ error: 'Nope' }),
    }
    expect(await listDeviceAccounts()).toEqual([])
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue({ error: { statusText: 'Bad Gateway' } }),
    }
    expect(await listDeviceAccounts()).toEqual([])
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue({ error: { message: 'Error msg' } }),
    }
    expect(await listDeviceAccounts()).toEqual([])
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue({ error: {} }),
    }
    expect(await listDeviceAccounts()).toEqual([])
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue({ data: 'not-array' }),
    }
    expect(await listDeviceAccounts()).toEqual([])
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockRejectedValue(new Error('boom')),
    }
    expect(await listDeviceAccounts()).toEqual([])
  })

  it('sets the active session and remembers its user', async () => {
    const setActive = vi.fn().mockResolvedValue({
      data: { user: { id: 'u2', email: 'u2@example.test', name: 'User 2' } },
    })
    mocks.authClient.multiSession = { setActive }
    expect(await setActiveAccountSession('t2')).toEqual({ ok: true })
    expect(setActive).toHaveBeenCalledWith({ sessionToken: 't2' })
    expect(getActiveAccountId()).toBe('u2')
  })

  it('reports active session errors', async () => {
    mocks.authClient.multiSession = {
      setActive: vi.fn().mockResolvedValue({ error: { message: 'Denied' } }),
    }
    expect(await setActiveAccountSession('t')).toEqual({ ok: false, error: 'Denied' })
    mocks.authClient.multiSession = {
      setActive: vi.fn().mockRejectedValue(new Error('Network down')),
    }
    expect(await setActiveAccountSession('t')).toEqual({ ok: false, error: 'Network down' })
    mocks.authClient.multiSession = {
      setActive: vi.fn().mockRejectedValue('non-error'),
    }
    expect(await setActiveAccountSession('t')).toEqual({
      ok: false,
      error: 'Could not switch account.',
    })
  })

  it('revokes sessions', async () => {
    const revoke = vi.fn().mockResolvedValue({})
    mocks.authClient.multiSession = { revoke }
    expect(await revokeDeviceAccount('t')).toEqual({ ok: true })
    mocks.authClient.multiSession = { revoke: vi.fn().mockResolvedValue({ error: 'fail' }) }
    expect(await revokeDeviceAccount('t')).toEqual({ ok: false, error: 'fail' })
    mocks.authClient.multiSession = { revoke: vi.fn().mockRejectedValue(new Error('down')) }
    expect(await revokeDeviceAccount('t')).toEqual({ ok: false, error: 'down' })
    mocks.authClient.multiSession = { revoke: vi.fn().mockRejectedValue('x') }
    expect(await revokeDeviceAccount('t')).toEqual({
      ok: false,
      error: 'Could not revoke session.',
    })
  })
})

describe('account transition actions', () => {
  it('purges local data before navigating or reloading', async () => {
    await reloadAfterAccountChange('/next')
    expect(mocks.purgeLocalAccountData).toHaveBeenCalledTimes(1)
    expect(window.location.assign).toHaveBeenCalledWith('/next')
    await reloadAfterAccountChange()
    expect(window.location.reload).toHaveBeenCalledTimes(1)
  })

  it('signs out, cleans up and navigates home', async () => {
    localStorage.setItem(ACTIVE_ACCOUNT_ID_KEY, 'u1')
    const logout = vi.fn()
    window.addEventListener('kylrix:auth:logout', logout)
    mocks.authClient.signOut.mockRejectedValueOnce(new Error('offline'))
    await signOutAndReset()
    expect(mocks.purgeLocalAccountData).toHaveBeenCalled()
    expect(window.location.assign).toHaveBeenCalledWith('/')
    expect(localStorage.getItem(ACTIVE_ACCOUNT_ID_KEY)).toBeNull()
    expect(logout).toHaveBeenCalled()
    window.removeEventListener('kylrix:auth:logout', logout)
  })
})

describe('storage failure resilience', () => {
  it('returns safe defaults when localStorage throws', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readKnownAccounts()).toEqual([])
    expect(getActiveAccountId()).toBeNull()
    expect(markAccountTransitionPending('u')).toBeNull()
    expect(getPendingAccountTransition()).toBeNull()
    expect(() => rememberKnownAccount({ id: 'u', email: 'u@example.test' })).not.toThrow()
    expect(() => rememberKnownAccount({ id: 'u', email: 'u@example.test' }, { setActive: true })).not.toThrow()
    expect(() => forgetKnownAccount({ id: 'u' })).not.toThrow()
    expect(() => clearAccountTransitionPending()).not.toThrow()
    getItem.mockRestore()
    setItem.mockRestore()
    removeItem.mockRestore()
  })
})

describe('session result edge cases and non-browser guards', () => {
  it('handles primitive results, missing data wrappers, and non-string errors', async () => {
    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue(null),
    }
    expect(await listDeviceAccounts()).toEqual([])

    mocks.authClient.multiSession = {
      listDeviceSessions: vi.fn().mockResolvedValue({ error: 42 }),
    }
    expect(await listDeviceAccounts()).toEqual([])

    mocks.authClient.multiSession = {
      setActive: vi.fn().mockResolvedValue({}),
    }
    expect(await setActiveAccountSession('t')).toEqual({ ok: true })
  })

  it('normalizes entries with missing or non-string session fields', async () => {
    const listDeviceSessions = vi.fn().mockResolvedValue({
      data: [
        {
          session: { id: 1, token: 2, userId: 3 },
          user: { id: 4 },
        },
        {
          session: { id: 's3', token: 't3', userId: 'session-user', expiresAt: 123 },
          user: { id: 5, name: 6, email: 7, image: 8 },
        },
      ],
    })
    mocks.authClient.multiSession = { listDeviceSessions }
    await expect(listDeviceAccounts()).resolves.toEqual([
      {
        session: {
          id: 's3',
          token: 't3',
          userId: 'session-user',
          expiresAt: undefined,
        },
        user: {
          id: 'session-user',
          name: null,
          email: null,
          image: null,
        },
      },
    ])
  })

  it('replaces remembered accounts with the same id', () => {
    rememberKnownAccount({ id: 'same', email: 'first@example.test' }, { setActive: false })
    rememberKnownAccount({ id: 'same', email: 'second@example.test' }, { setActive: false })
    expect(readKnownAccounts()).toEqual([
      { id: 'same', email: 'second@example.test', name: null, image: null },
    ])
  })

  it('returns safe defaults when window is unavailable', async () => {
    vi.stubGlobal('window', undefined)
    try {
      expect(readKnownAccounts()).toEqual([])
      expect(() => rememberKnownAccount({ id: 'u', email: 'u@example.test' })).not.toThrow()
      expect(() => forgetKnownAccount({ id: 'u' })).not.toThrow()
      expect(getActiveAccountId()).toBeNull()
      expect(markAccountTransitionPending('u')).toBeNull()
      expect(getPendingAccountTransition()).toBeNull()
      expect(() => clearAccountTransitionPending()).not.toThrow()
      await expect(signOutAndReset()).resolves.toBeUndefined()
      expect(mocks.purgeLocalAccountData).toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

it('skips writing known accounts when window disappears mid-call', () => {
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
    rememberKnownAccount({ id: 'u', email: 'u@example.test' }, { setActive: false })
    expect(storage.setItem).not.toHaveBeenCalled()
  } finally {
    vi.stubGlobal('window', originalWindow)
  }
})
