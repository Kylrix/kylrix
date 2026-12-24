import { act, render } from '@testing-library/react'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type AnyRow = Record<string, any>

const mocks = vi.hoisted(() => ({
  sidebar: {
    push: vi.fn(),
    close: vi.fn(),
  },
  layerInput: null as AnyRow | null,
  api: null as AnyRow | null,
  cache: {} as Record<string, AnyRow[]>,
  createVaultKeychain: vi.fn(),
  getTotpSecrets: vi.fn(),
  getVaultKeychain: vi.fn(),
  getVaultSecrets: vi.fn(),
  migrateLegacyWorkspaceObject: vi.fn(),
  saveVaultKeychain: vi.fn(),
  ensureManagedConvenienceAction: vi.fn(),
  ensureVaultProvisioned: vi.fn(),
  getVaultSecurityStatus: vi.fn(),
  resolveConvenienceMek: vi.fn(),
  bytesToBase64: vi.fn(),
  deriveMekFromMasterPassword: vi.fn(),
  looksEncrypted: vi.fn(),
  rewrapDekBase64: vi.fn(),
  sealFields: vi.fn(),
  unsealFields: vi.fn(),
  wrapMekForPassword: vi.fn(),
  generateIdentityKeyPair: vi.fn(),
  generateWdek: vi.fn(),
  parseWorkspaceObjectKeyMeta: vi.fn(),
  unwrapIdentityPrivateKey: vi.fn(),
  unwrapWorkspaceKeyFromEnvelope: vi.fn(),
  workspaceKeyMetadataPatch: vi.fn(),
  workspaceObjectDataAad: vi.fn(),
  workspaceObjectDekAad: vi.fn(),
  wrapIdentityPrivateKey: vi.fn(),
  wrapWorkspaceKeyForRecipient: vi.fn(),
  bootstrapWorkspaceKey: vi.fn(),
  getMyIdentityKey: vi.fn(),
  getWorkspaceKeyFanout: vi.fn(),
  getWorkspaceKeyState: vi.fn(),
  listWorkspaceObjectRewrapCandidates: vi.fn(),
  putWorkspaceKeyEnvelope: vi.fn(),
  registerIdentityKey: vi.fn(),
  requestWorkspaceKeyGrant: vi.fn(),
  rewrapWorkspaceObjectDek: vi.fn(),
  readCache: vi.fn(),
  writeCache: vi.fn(),
  unlockMekWithPasskey: vi.fn(),
  getCurrentSession: vi.fn(),
  listPending: vi.fn(),
  flushPendingNow: vi.fn(),
  refreshShell: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => mocks.sidebar,
}))

vi.mock('../../server/vault', () => ({
  createVaultKeychain: mocks.createVaultKeychain,
  getTotpSecrets: mocks.getTotpSecrets,
  getVaultKeychain: mocks.getVaultKeychain,
  getVaultSecrets: mocks.getVaultSecrets,
  migrateLegacyWorkspaceObject: mocks.migrateLegacyWorkspaceObject,
  saveVaultKeychain: mocks.saveVaultKeychain,
}))

vi.mock('../../server/vault-security', () => ({
  ensureManagedConvenience: mocks.ensureManagedConvenienceAction,
  ensureVaultProvisioned: mocks.ensureVaultProvisioned,
  getVaultSecurityStatus: mocks.getVaultSecurityStatus,
  resolveConvenienceMek: mocks.resolveConvenienceMek,
}))

const VAULT_FIELDS = ['name', 'url', 'username', 'password', 'notes', 'customFields', 'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN']

const TOTP_FIELDS = ['issuer', 'accountName', 'secretKey', 'url']

vi.mock('../../lib/vault-crypto', () => ({
  bytesToBase64: mocks.bytesToBase64,
  deriveMekFromMasterPassword: mocks.deriveMekFromMasterPassword,
  looksEncrypted: mocks.looksEncrypted,
  rewrapDekBase64: mocks.rewrapDekBase64,
  sealFields: mocks.sealFields,
  TOTP_FIELDS: ['issuer', 'accountName', 'secretKey', 'url'],
  unsealFields: mocks.unsealFields,
  VAULT_ENCRYPTED_FIELDS: ['name', 'url', 'username', 'password', 'notes', 'customFields', 'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN'],
  wrapMekForPassword: mocks.wrapMekForPassword,
}))

vi.mock('../../lib/workspace-keys', () => ({
  IDENTITY_KEY_ALGORITHM: 'X25519',
  generateIdentityKeyPair: mocks.generateIdentityKeyPair,
  generateWdek: mocks.generateWdek,
  parseWorkspaceObjectKeyMeta: mocks.parseWorkspaceObjectKeyMeta,
  unwrapIdentityPrivateKey: mocks.unwrapIdentityPrivateKey,
  unwrapWorkspaceKeyFromEnvelope: mocks.unwrapWorkspaceKeyFromEnvelope,
  workspaceKeyMetadataPatch: mocks.workspaceKeyMetadataPatch,
  workspaceObjectDataAad: mocks.workspaceObjectDataAad,
  workspaceObjectDekAad: mocks.workspaceObjectDekAad,
  wrapIdentityPrivateKey: mocks.wrapIdentityPrivateKey,
  wrapWorkspaceKeyForRecipient: mocks.wrapWorkspaceKeyForRecipient,
}))

vi.mock('../../server/workspace-keys', () => ({
  bootstrapWorkspaceKey: mocks.bootstrapWorkspaceKey,
  getMyIdentityKey: mocks.getMyIdentityKey,
  getWorkspaceKeyFanout: mocks.getWorkspaceKeyFanout,
  getWorkspaceKeyState: mocks.getWorkspaceKeyState,
  listWorkspaceObjectRewrapCandidates: mocks.listWorkspaceObjectRewrapCandidates,
  putWorkspaceKeyEnvelope: mocks.putWorkspaceKeyEnvelope,
  registerIdentityKey: mocks.registerIdentityKey,
  requestWorkspaceKeyGrant: mocks.requestWorkspaceKeyGrant,
  rewrapWorkspaceObjectDek: mocks.rewrapWorkspaceObjectDek,
}))

vi.mock('../../lib/offline/store', () => ({
  readCache: mocks.readCache,
  writeCache: mocks.writeCache,
}))

vi.mock('../../lib/passkey-client', () => ({
  unlockMekWithPasskey: mocks.unlockMekWithPasskey,
}))

vi.mock('../../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../../lib/local-first/queue', () => ({
  listPending: mocks.listPending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  flushPendingNow: mocks.flushPendingNow,
}))

vi.mock('../../lib/local-first/shell-store', () => ({
  refreshShell: mocks.refreshShell,
}))

vi.mock('./SudoVaultPanel', () => ({
  SudoVaultPanel: () => null,
}))

import { useVaultSession, VaultSessionProvider, type VaultSessionValue } from './VaultSession'

const KEYCHAIN_CACHE = 'vault:keychain'
const PASSKEY_PREF_CACHE = 'vault:passkey-preference'
const VAULT_USER_CACHE = 'vault:session-user'

const EMPTY_STATUS = {
  enabled: false,
  managed: false,
  legacy: false,
  needsMint: false,
  personalKeychain: false,
  managedAvailable: false,
  mode: 'none',
}

const MEK_B64 = btoa(String.fromCharCode(...new Array(32).fill(7)))

const makeBytes = (fill = 9) => new Uint8Array(32).fill(fill)

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function Probe() {
  mocks.api = useVaultSession() as unknown as AnyRow
  return null
}

const mountProvider = async () => {
  const view = render(
    <VaultSessionProvider>
      <Probe />
    </VaultSessionProvider>,
  )
  await flush()
  return { view, api: () => mocks.api as VaultSessionValue }
}

const currentApi = () => mocks.api as unknown as VaultSessionValue

const resetDefaults = () => {
  vi.resetAllMocks()
  mocks.layerInput = null
  mocks.api = null
  mocks.cache = {}
  mocks.sidebar.push.mockImplementation((input: AnyRow) => {
    mocks.layerInput = input
    return 'sudo-key'
  })
  mocks.sidebar.close.mockReturnValue(undefined)
  mocks.createVaultKeychain.mockResolvedValue(undefined)
  mocks.getTotpSecrets.mockResolvedValue([])
  mocks.getVaultKeychain.mockResolvedValue([])
  mocks.getVaultSecrets.mockResolvedValue([])
  mocks.migrateLegacyWorkspaceObject.mockResolvedValue({ updated: false })
  mocks.saveVaultKeychain.mockResolvedValue(undefined)
  mocks.ensureManagedConvenienceAction.mockResolvedValue({ success: true })
  mocks.ensureVaultProvisioned.mockResolvedValue({ active: false })
  mocks.getVaultSecurityStatus.mockResolvedValue({ ...EMPTY_STATUS })
  mocks.resolveConvenienceMek.mockResolvedValue({ active: false })
  mocks.bytesToBase64.mockImplementation((bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes)),
  )
  mocks.deriveMekFromMasterPassword.mockResolvedValue(makeBytes())
  mocks.looksEncrypted.mockImplementation(
    (value: unknown) => typeof value === 'string' && value.startsWith('enc:'),
  )
  mocks.rewrapDekBase64.mockResolvedValue('rewrapped-dek')
  mocks.sealFields.mockImplementation(
    async (fields: Record<string, string | null>) => {
      const encryptedFields: Record<string, string | null> = {}
      for (const key of VAULT_FIELDS) {
        encryptedFields[key] = fields[key] === undefined ? null : `enc:${fields[key]}`
      }
      return { encryptedFields, wrappedDek: 'sealed-dek' }
    },
  )
  mocks.unsealFields.mockImplementation(
    async (raw: Record<string, string | null>) => ({ ...raw }),
  )
  mocks.wrapMekForPassword.mockResolvedValue({
    wrappedKey: 'wrapped',
    salt: 'salt',
    params: '{}',
  })
  mocks.generateIdentityKeyPair.mockResolvedValue({
    publicKey: { kty: 'OKP', x: 'pub' },
    privateKey: { kty: 'OKP', d: 'priv' },
  })
  mocks.generateWdek.mockReturnValue(makeBytes(11))
  mocks.parseWorkspaceObjectKeyMeta.mockReturnValue(null)
  mocks.unwrapIdentityPrivateKey.mockResolvedValue({ kty: 'OKP', d: 'priv' })
  mocks.unwrapWorkspaceKeyFromEnvelope.mockResolvedValue(makeBytes(12))
  mocks.workspaceKeyMetadataPatch.mockReturnValue({
    keyScheme: 'wdek_v1',
    keyWorkspaceId: 'ws1',
    keyId: 'wk1',
    keyEpoch: 1,
    keyAadVersion: 2,
  })
  mocks.workspaceObjectDataAad.mockImplementation(
    ({ workspaceId, objectId }: AnyRow) => `data:${workspaceId}:${objectId}`,
  )
  mocks.workspaceObjectDekAad.mockImplementation(
    ({ workspaceId, objectId, workspaceKeyId, epoch }: AnyRow) =>
      `dek:${workspaceId}:${objectId}:${workspaceKeyId}:${epoch}`,
  )
  mocks.wrapIdentityPrivateKey.mockResolvedValue('wrapped-private')
  mocks.wrapWorkspaceKeyForRecipient.mockResolvedValue('wrapped-wdek')
  mocks.bootstrapWorkspaceKey.mockResolvedValue({ created: true, id: 'wk1', epoch: 1 })
  mocks.getMyIdentityKey.mockResolvedValue({
    userId: 'user-1',
    identity: null,
  })
  mocks.getWorkspaceKeyFanout.mockResolvedValue({
    activeKey: { id: 'wk1', epoch: 1 },
    recipients: [],
  })
  mocks.getWorkspaceKeyState.mockResolvedValue({
    workspaceId: 'ws1',
    scheme: 'wdek_v1',
    isOwner: false,
    canManage: false,
    activeKey: null,
    keys: [],
  })
  mocks.listWorkspaceObjectRewrapCandidates.mockResolvedValue({
    activeKey: null,
    candidates: [],
  })
  mocks.putWorkspaceKeyEnvelope.mockResolvedValue(undefined)
  mocks.registerIdentityKey.mockResolvedValue(undefined)
  mocks.requestWorkspaceKeyGrant.mockResolvedValue(undefined)
  mocks.rewrapWorkspaceObjectDek.mockResolvedValue({ updated: true })
  mocks.readCache.mockImplementation(
    async (name: string) => mocks.cache[name] ?? [],
  )
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.unlockMekWithPasskey.mockResolvedValue({ ok: true, mek: makeBytes() })
  mocks.getCurrentSession.mockResolvedValue({ id: 'user-1' })
  mocks.listPending.mockResolvedValue([])
  mocks.flushPendingNow.mockResolvedValue(undefined)
  mocks.refreshShell.mockResolvedValue(undefined)
}

const setMek = async (bytes: Uint8Array<ArrayBuffer> | null) => {
  await act(async () => {
    currentApi().setMek(bytes)
  })
}

const callReject = async (run: () => Promise<unknown>) => {
  let error: unknown = null
  await act(async () => {
    try {
      await run()
    } catch (caught) {
      error = caught
    }
  })
  return error
}

beforeEach(() => {
  resetDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('VaultSessionProvider', () => {
  it('requires a provider and hydrates caches and passkey preferences', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const Bad = () => {
      useVaultSession()
      return null
    }
    expect(() => render(<Bad />)).toThrow('useVaultSession must be used inside VaultSessionProvider')
    errorSpy.mockRestore()

    const cachedKeychain = [
      { id: 'k-cache', type: 'password', isPending: false },
    ] as AnyRow[]
    mocks.cache[KEYCHAIN_CACHE] = cachedKeychain
    mocks.cache[PASSKEY_PREF_CACHE] = [
      { name: 'other', usePasskeysByDefault: false },
    ]
    mocks.getVaultKeychain.mockRejectedValueOnce(new Error('offline'))
    mocks.getVaultSecurityStatus.mockRejectedValueOnce(new Error('offline'))
    const { view, api } = await mountProvider()
    expect(api().keychain).toEqual(cachedKeychain)
    expect(api().status).toEqual(EMPTY_STATUS)
    expect(api().usePasskeysByDefault).toBe(false)

    await act(async () => {
      api().setUsePasskeysByDefault(true)
    })
    expect(mocks.writeCache).toHaveBeenCalledWith(PASSKEY_PREF_CACHE, [
      { name: 'passkey-preference', usePasskeysByDefault: true },
    ])
    view.unmount()

    // Matching passkey preference and boolean validation.
    mocks.getVaultKeychain.mockResolvedValue([])
    mocks.getVaultSecurityStatus.mockResolvedValue({
      ...EMPTY_STATUS,
      mode: 'managed',
    })
    mocks.readCache.mockImplementation(async (name: string) =>
      name === PASSKEY_PREF_CACHE
        ? [{ name: 'passkey-preference', usePasskeysByDefault: false }]
        : [],
    )
    const second = render(
      <VaultSessionProvider>
        <Probe />
      </VaultSessionProvider>,
    )
    await flush()
    expect(currentApi().usePasskeysByDefault).toBe(false)
    second.unmount()

    mocks.readCache.mockImplementation(async () => [
      { name: 'passkey-preference', usePasskeysByDefault: 'yes' },
    ])
    const third = render(
      <VaultSessionProvider>
        <Probe />
      </VaultSessionProvider>,
    )
    await flush()
    expect(currentApi().usePasskeysByDefault).toBe(true)
    third.unmount()

    // Empty cache rows keep defaults and cancellation stops late hydration.
    const keychainDeferred = deferred<AnyRow[]>()
    const prefDeferred = deferred<AnyRow[]>()
    mocks.readCache.mockImplementation((name: string) =>
      name === KEYCHAIN_CACHE ? keychainDeferred.promise : prefDeferred.promise,
    )
    const fourth = render(
      <VaultSessionProvider>
        <Probe />
      </VaultSessionProvider>,
    )
    await flush()
    fourth.unmount()
    await act(async () => {
      keychainDeferred.resolve([{ id: 'late', type: 'password' }])
      prefDeferred.resolve([{ name: 'late', usePasskeysByDefault: false }])
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(mocks.writeCache).not.toHaveBeenCalledWith(
      KEYCHAIN_CACHE,
      expect.arrayContaining([{ id: 'late' }]),
    )
  })

  it('refreshes keychain and status with cache fallbacks', async () => {
    const { api } = await mountProvider()
    expect(api().keychain).toEqual([])
    expect(api().status).toEqual(EMPTY_STATUS)

    const rows = [{ id: 'k1', type: 'password', isPending: false }] as AnyRow[]
    mocks.getVaultKeychain.mockResolvedValueOnce(rows)
    let refreshed: AnyRow[] = []
    await act(async () => {
      refreshed = await currentApi().refreshKeychain()
    })
    expect(refreshed).toEqual(rows)
    expect(currentApi().keychain).toEqual(rows)
    expect(mocks.writeCache).toHaveBeenCalledWith(KEYCHAIN_CACHE, rows)

    mocks.getVaultKeychain.mockRejectedValueOnce(new Error('offline'))
    mocks.cache[KEYCHAIN_CACHE] = [{ id: 'cached', type: 'password' }]
    await act(async () => {
      refreshed = await currentApi().refreshKeychain()
    })
    expect(refreshed).toEqual([{ id: 'cached', type: 'password' }])
    expect(currentApi().keychain).toEqual([{ id: 'cached', type: 'password' }])

    mocks.getVaultKeychain.mockRejectedValueOnce(new Error('offline'))
    mocks.cache[KEYCHAIN_CACHE] = []
    await act(async () => {
      refreshed = await currentApi().refreshKeychain()
    })
    expect(refreshed).toEqual([])
    expect(currentApi().keychain).toEqual([{ id: 'cached', type: 'password' }])

    const status = { ...EMPTY_STATUS, enabled: true, mode: 'personal' }
    mocks.getVaultSecurityStatus.mockResolvedValueOnce(status)
    let nextStatus: AnyRow | null = null
    await act(async () => {
      nextStatus = await currentApi().refreshStatus()
    })
    expect(nextStatus).toEqual(status)
    expect(currentApi().status).toEqual(status)

    mocks.getVaultSecurityStatus.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      nextStatus = await currentApi().refreshStatus()
    })
    expect(nextStatus).toEqual(EMPTY_STATUS)
  })

  it('applies and clears vault keys with lock events and wipe guards', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    const { api } = await mountProvider()
    const first = makeBytes(3)
    const second = makeBytes(4)
    await setMek(first)
    expect(api().mek).toBe(first)
    expect(api().isUnlocked).toBe(true)
    expect(dispatchSpy.mock.calls.map(([event]) => (event as Event).type)).toEqual(
      expect.arrayContaining(['kylrix:vault-unlocked', 'vault-unlocked']),
    )

    // Same reference skips wiping/clearing caches but still dispatches.
    await setMek(first)
    expect(first[0]).toBe(3)
    expect(dispatchSpy.mock.calls.filter(([event]) => (event as Event).type === 'kylrix:vault-unlocked')).toHaveLength(2)

    await setMek(second)
    expect(first.every((value) => value === 0)).toBe(true)

    const throwing = {
      fill() {
        throw new Error('cannot wipe')
      },
    } as unknown as Uint8Array<ArrayBuffer>
    await setMek(throwing)
    await setMek(null)
    expect(api().mek).toBeNull()
    expect(api().isUnlocked).toBe(false)
    expect(dispatchSpy.mock.calls.map(([event]) => (event as Event).type)).toEqual(
      expect.arrayContaining(['kylrix:vault-locked', 'vault-locked']),
    )

    // Setting null when already null hits the unchanged previous branch.
    await setMek(null)
    expect(api().mek).toBeNull()
  })

  it('unlocks with a master password and upgrades legacy KDF entries', async () => {
    const { api } = await mountProvider()
    const legacyEntry = {
      id: 'k1',
      type: 'password',
      isPending: false,
      isArgon: false,
      salt: 'salt',
      wrappedKey: 'wrapped',
      params: null,
    }
    mocks.getVaultKeychain.mockResolvedValueOnce([])
    let error = await callReject(() => currentApi().unlockWithPassword('pw'))
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('This account does not have a master password yet.')

    mocks.getVaultKeychain.mockResolvedValueOnce([legacyEntry])
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(null)
    error = await callReject(() => currentApi().unlockWithPassword('bad'))
    expect((error as Error).message).toBe('That master password did not unlock the vault.')

    mocks.getVaultKeychain.mockResolvedValue([legacyEntry])
    const derived = makeBytes(5)
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(derived)
    mocks.getVaultSecurityStatus.mockResolvedValue({
      ...EMPTY_STATUS,
      enabled: true,
      needsMint: true,
      managedAvailable: true,
      mode: 'managed',
    })
    let unlocked: Uint8Array<ArrayBuffer> | null = null
    await act(async () => {
      unlocked = await currentApi().unlockWithPassword('correct horse battery staple')
    })
    expect(unlocked).toBe(derived)
    expect(currentApi().mek).toBe(derived)
    expect(mocks.ensureManagedConvenienceAction).toHaveBeenCalledWith({
      data: { rawUserMekBase64: mocks.bytesToBase64(derived) },
    })
    expect(mocks.wrapMekForPassword).toHaveBeenCalledWith('correct horse battery staple', derived)
    expect(mocks.saveVaultKeychain).toHaveBeenCalledWith({
      data: { wrappedKey: 'wrapped', salt: 'salt', params: '{}' },
    })

    // Upgrade failure is best-effort and pending password rows are accepted.
    mocks.getVaultKeychain.mockResolvedValue([
      { ...legacyEntry, isPending: true },
    ])
    const secondDerived = makeBytes(6)
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(secondDerived)
    mocks.saveVaultKeychain.mockRejectedValueOnce(new Error('upgrade failed'))
    await act(async () => {
      unlocked = await currentApi().unlockWithPassword('another password here')
    })
    expect(unlocked).toBe(secondDerived)

    // Argon entries skip the KDF upgrade, and managed convenience errors are ignored.
    mocks.getVaultKeychain.mockResolvedValue([
      { ...legacyEntry, isArgon: true },
    ])
    const thirdDerived = makeBytes(7)
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(thirdDerived)
    mocks.ensureManagedConvenienceAction.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      unlocked = await currentApi().unlockWithPassword('argon password here')
    })
    expect(unlocked).toBe(thirdDerived)
    expect(mocks.saveVaultKeychain).toHaveBeenCalledTimes(2)

    // A non-mint status avoids the managed action call.
    mocks.getVaultKeychain.mockResolvedValue([{ ...legacyEntry, isArgon: true }])
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(makeBytes(8))
    await act(async () => {
      await currentApi().unlockWithPassword('argon password again')
    })
    expect(api().isUnlocked).toBe(true)
  })

  it('unlocks with passkeys and handles every failure reason and user cache path', async () => {
    const { api } = await mountProvider()

    // Session lookup fails, then cached user resolves the id.
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    mocks.cache[VAULT_USER_CACHE] = [{ name: 'session-user', userId: 'cached-user' }]
    mocks.unlockMekWithPasskey.mockResolvedValueOnce({ ok: true, mek: makeBytes(10) })
    let result = false
    await act(async () => {
      result = await currentApi().unlockWithPasskey()
    })
    expect(result).toBe(true)
    expect(mocks.unlockMekWithPasskey).toHaveBeenLastCalledWith({
      entries: [],
      signal: undefined,
    })

    // Session returns user, writes cache, cancelled result returns false.
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'session-user' })
    mocks.unlockMekWithPasskey.mockResolvedValueOnce({ ok: false, reason: 'cancelled' })
    await act(async () => {
      result = await currentApi().unlockWithPasskey(new AbortController().signal)
    })
    expect(result).toBe(false)
    expect(mocks.writeCache).toHaveBeenCalledWith(VAULT_USER_CACHE, [
      { name: 'session-user', userId: 'session-user' },
    ])

    // Cancellation logging failure is ignored too.
    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    mocks.cache[VAULT_USER_CACHE] = [{ name: 'other', userId: 'cached-other' }]
    mocks.unlockMekWithPasskey.mockResolvedValueOnce({ ok: false, reason: 'no-passkeys' })
    let error = await callReject(() => currentApi().unlockWithPasskey())
    expect((error as Error).message).toContain('No passkey with vault unlock support')

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.cache[VAULT_USER_CACHE] = [{ name: 'session-user', userId: 'cached-user' }]
    mocks.unlockMekWithPasskey.mockResolvedValueOnce({
      ok: false,
      reason: 'failed',
      error: 'face id failed',
    })
    error = await callReject(() => currentApi().unlockWithPasskey())
    expect((error as Error).message).toBe('face id failed')

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.cache[VAULT_USER_CACHE] = [{ name: 'session-user', userId: 'cached-user' }]
    mocks.unlockMekWithPasskey.mockResolvedValueOnce({ ok: false, reason: 'failed' })
    error = await callReject(() => currentApi().unlockWithPasskey())
    expect((error as Error).message).toBe('Passkey unlock failed.')

    // No cached user / read failure / invalid cache id all surface sign-in error.
    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.cache[VAULT_USER_CACHE] = []
    error = await callReject(() => currentApi().unlockWithPasskey())
    expect((error as Error).message).toBe('Sign in to unlock your vault with a passkey.')

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('offline'))
    mocks.readCache.mockRejectedValueOnce(new Error('cache failed'))
    error = await callReject(() => currentApi().unlockWithPasskey())
    expect((error as Error).message).toBe('Sign in to unlock your vault with a passkey.')

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    mocks.cache[VAULT_USER_CACHE] = [{ name: 'session-user', userId: 123 }]
    error = await callReject(() => currentApi().unlockWithPasskey())
    expect((error as Error).message).toBe('Sign in to unlock your vault with a passkey.')

    // Successful passkey unlock also refreshes managed convenience.
    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'user-2' })
    const passkeyMek = makeBytes(13)
    mocks.unlockMekWithPasskey.mockResolvedValueOnce({ ok: true, mek: passkeyMek })
    mocks.getVaultSecurityStatus.mockResolvedValue({
      ...EMPTY_STATUS,
      enabled: true,
      needsMint: false,
    })
    await act(async () => {
      result = await currentApi().unlockWithPasskey()
    })
    expect(result).toBe(true)
    expect(api().mek).toBe(passkeyMek)
  })

  it('sets up the vault with validation, provisioning, and fallback key generation', async () => {
    const { api } = await mountProvider()

    let error = await callReject(() => currentApi().setupVault('short'))
    expect((error as Error).message).toBe('Use at least 16 characters')

    mocks.getVaultKeychain.mockResolvedValueOnce([
      { id: 'k1', type: 'password', isPending: false },
    ])
    error = await callReject(() => currentApi().setupVault('long enough password here'))
    expect((error as Error).message).toBe('A master password already exists for this account')

    mocks.getVaultKeychain.mockResolvedValueOnce([
      { id: 'k1', type: 'password', isPending: true },
    ])
    mocks.getVaultSecurityStatus.mockResolvedValueOnce({
      ...EMPTY_STATUS,
      personalKeychain: true,
    })
    error = await callReject(() => currentApi().setupVault('long enough password here'))
    expect((error as Error).message).toBe('You already have a personal unlock method for this vault')

    // Provisioned MEK is adopted.
    mocks.getVaultKeychain.mockResolvedValue([])
    mocks.getVaultSecurityStatus.mockResolvedValue(EMPTY_STATUS)
    mocks.ensureVaultProvisioned.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: MEK_B64,
    })
    let created: Uint8Array<ArrayBuffer> | null = null
    await act(async () => {
      created = await currentApi().setupVault('long enough password here')
    })
    expect(created).toBeInstanceOf(Uint8Array)
    expect(created?.length).toBe(32)
    expect(created?.[0]).toBe(7)
    expect(api().mek).toBe(created)
    expect(mocks.createVaultKeychain).toHaveBeenCalledWith({
      data: { wrappedKey: 'wrapped', salt: 'salt', params: '{}' },
    })

    // Provisioning failure falls back to a fresh random key.
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      created = await currentApi().setupVault('long enough password here')
    })
    expect(created).toBeInstanceOf(Uint8Array)
    expect(created?.length).toBe(32)

    // Inactive provisioning and malformed base64 also fall back.
    mocks.ensureVaultProvisioned.mockResolvedValueOnce({ active: false })
    await act(async () => {
      created = await currentApi().setupVault('long enough password here')
    })
    expect(created?.length).toBe(32)

    mocks.ensureVaultProvisioned.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: btoa('short'),
    })
    await act(async () => {
      created = await currentApi().setupVault('long enough password here')
    })
    expect(created?.length).toBe(32)
  })

  it('changes the master password with unlock, length, and verification checks', async () => {
    const { api } = await mountProvider()
    let error = await callReject(() => currentApi().changeMasterPassword('long enough password'))
    expect((error as Error).message).toBe('Unlock your vault first')

    const mek = makeBytes(14)
    await setMek(mek)
    error = await callReject(() => currentApi().changeMasterPassword('short'))
    expect((error as Error).message).toBe('Use at least 16 characters')

    const wrapped = {
      wrappedKey: 'new-wrapped',
      salt: 'new-salt',
      params: '{"algo":"Argon2id"}',
    }
    mocks.wrapMekForPassword.mockResolvedValue(wrapped)
    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(null)
    error = await callReject(() =>
      currentApi().changeMasterPassword('a sufficiently long password'),
    )
    expect((error as Error).message).toBe('Could not verify the new master password')

    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(makeBytes().slice(0, 16))
    error = await callReject(() =>
      currentApi().changeMasterPassword('a sufficiently long password'),
    )
    expect((error as Error).message).toBe('Could not verify the new master password')

    mocks.deriveMekFromMasterPassword.mockResolvedValueOnce(makeBytes())
    await act(async () => {
      await currentApi().changeMasterPassword('a sufficiently long password')
    })
    expect(mocks.wrapMekForPassword).toHaveBeenCalledWith(
      'a sufficiently long password',
      mek,
    )
    expect(mocks.saveVaultKeychain).toHaveBeenCalledWith({ data: wrapped })
    expect(api().isUnlocked).toBe(true)
  })

  it('provisions or resolves a managed vault key with concurrency guards', async () => {
    const { api } = await mountProvider()
    const existing = makeBytes(15)
    await setMek(existing)
    let ready: Uint8Array<ArrayBuffer> | null = null
    await act(async () => {
      ready = await currentApi().ensureVaultReadyForUse()
    })
    expect(ready).toBe(existing)
    expect(mocks.ensureVaultProvisioned).not.toHaveBeenCalled()

    // Provisioned key, concurrent callers share the inflight request.
    await setMek(null)
    mocks.ensureVaultProvisioned.mockClear()
    const provisionDeferred = deferred<{ active: boolean; rawUserMekBase64?: string }>()
    mocks.ensureVaultProvisioned.mockReturnValueOnce(provisionDeferred.promise)
    let p1: Promise<Uint8Array<ArrayBuffer> | null> | null = null
    let p2: Promise<Uint8Array<ArrayBuffer> | null> | null = null
    act(() => {
      p1 = currentApi().ensureVaultReadyForUse()
      p2 = currentApi().ensureVaultReadyForUse()
    })
    expect(mocks.ensureVaultProvisioned).toHaveBeenCalledTimes(1)
    await act(async () => {
      provisionDeferred.resolve({ active: true, rawUserMekBase64: MEK_B64 })
      ready = await p1
      await p2
    })
    expect(ready?.[0]).toBe(7)
    expect(currentApi().mek).toBe(ready)

    // If another caller sets a key while provisioning is inflight, discard the new bytes.
    await setMek(null)
    const provisionDeferred2 = deferred<{ active: boolean; rawUserMekBase64?: string }>()
    mocks.ensureVaultProvisioned.mockReturnValueOnce(provisionDeferred2.promise)
    let pending: Promise<Uint8Array<ArrayBuffer> | null> | null = null
    act(() => {
      pending = currentApi().ensureVaultReadyForUse()
    })
    const raced = makeBytes(16)
    await setMek(raced)
    await act(async () => {
      provisionDeferred2.resolve({ active: true, rawUserMekBase64: MEK_B64 })
      ready = await pending
    })
    expect(ready).toBe(raced)

    // Convenience resolution paths.
    await setMek(null)
    mocks.ensureVaultProvisioned.mockResolvedValueOnce({ active: false })
    mocks.resolveConvenienceMek.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: MEK_B64,
    })
    await act(async () => {
      ready = await currentApi().ensureVaultReadyForUse()
    })
    expect(ready?.[0]).toBe(7)

    await setMek(null)
    mocks.ensureVaultProvisioned.mockResolvedValueOnce({ active: false })
    const convDeferred = deferred<{ active: boolean; rawUserMekBase64?: string }>()
    mocks.resolveConvenienceMek.mockReturnValueOnce(convDeferred.promise)
    let convPending: Promise<Uint8Array<ArrayBuffer> | null> | null = null
    act(() => {
      convPending = currentApi().ensureVaultReadyForUse()
    })
    const raced2 = makeBytes(17)
    await setMek(raced2)
    await act(async () => {
      convDeferred.resolve({ active: true, rawUserMekBase64: MEK_B64 })
      ready = await convPending
    })
    expect(ready).toBe(raced2)

    await setMek(null)
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    mocks.resolveConvenienceMek.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: btoa('too-short'),
    })
    await act(async () => {
      ready = await currentApi().ensureVaultReadyForUse()
    })
    expect(ready).toBeNull()

    mocks.ensureVaultProvisioned.mockResolvedValueOnce({ active: false })
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      ready = await currentApi().ensureVaultReadyForUse()
    })
    expect(ready).toBeNull()

    mocks.ensureVaultProvisioned.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: btoa('bad-bytes'),
    })
    mocks.resolveConvenienceMek.mockResolvedValueOnce({ active: false })
    await act(async () => {
      ready = await currentApi().ensureVaultReadyForUse()
    })
    expect(ready).toBeNull()
    expect(api().mek).toBeNull()
  })
})
