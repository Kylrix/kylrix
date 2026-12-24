// @vitest-environment jsdom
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

const dispatchRemote = (detail: AnyRow | null) => {
  act(() => {
    window.dispatchEvent(
      new CustomEvent('kylrix-remote-change', { detail }),
    )
  })
}


const keyState = (overrides: AnyRow = {}) => ({
  workspaceId: 'ws1',
  scheme: 'wdek_v1',
  isOwner: false,
  canManage: false,
  activeKey: { id: 'wk1', epoch: 1 },
  keys: [
    {
      id: 'wk1',
      epoch: 1,
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
      envelope: { recipientKeyId: 'idk1', wrappedWdek: 'env-wk1' },
    },
  ],
  ...overrides,
})

const primeIdentity = async (userId = 'user-1') => {
  mocks.getMyIdentityKey.mockResolvedValue({
    userId,
    identity: {
      keyId: 'idk1',
      publicKey: { kty: 'OKP', x: 'pub' },
      algorithm: 'X25519',
      wrappedPrivateKey: 'wrapped',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  })
  mocks.unwrapIdentityPrivateKey.mockResolvedValue({ kty: 'OKP', d: 'priv' })
  await act(async () => {
    await currentApi().ensureIdentityKey()
  })
}

const vaultRow = (overrides: AnyRow = {}): AnyRow => ({
  id: 'v-default',
  userId: 'user-1',
  workspaceId: 'ws-mig',
  workspaceIds: [],
  metadata: null,
  name: 'Default',
  username: null,
  password: null,
  url: null,
  notes: null,
  customFields: null,
  cardNumber: null,
  cardholderName: null,
  cardExpiry: null,
  cardCVV: null,
  cardPIN: null,
  dek: null,
  isPublic: false,
  isGuest: false,
  isShared: false,
  ...overrides,
})

const totpRow = (overrides: AnyRow = {}): AnyRow => ({
  id: 't-default',
  userId: 'user-1',
  workspaceId: 'ws-mig',
  workspaceIds: [],
  metadata: null,
  issuer: null,
  accountName: null,
  url: null,
  encryptedSecret: 'enc:secret',
  dek: null,
  isPublic: false,
  isGuest: false,
  isShared: false,
  ...overrides,
})

const callValue = async <T,>(run: () => Promise<T>): Promise<T> => {
  let value: T
  await act(async () => {
    value = await run()
  })
  return value!
}

const layerApi = () => ({
  key: 'sudo-key',
  close: vi.fn(),
  back: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(),
})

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

  it('opens, replaces, succeeds, cancels, closes, and dismisses sudo layers', async () => {
    const { api } = await mountProvider()
    const apiLayer = {
      key: 'sudo-key',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }

    // Opening a sudo layer renders the SudoVaultPanel with its title.
    await act(async () => {
      api().requestSudo({ intent: 'change-masterpass', reason: 'rotate', onSuccess: vi.fn() })
    })
    expect(mocks.layerInput).toMatchObject({
      key: 'vault-sudo',
      title: 'Change master password',
    })

    // Success settles and closes.
    const success = vi.fn()
    const cancel = vi.fn()
    await act(async () => {
      api().requestSudo({ reason: 'edit', onSuccess: success, onCancel: cancel })
    })
    const currentLayer = mocks.layerInput!
    const element = currentLayer.render(apiLayer) as any
    expect(element.props.intent).toBeUndefined()
    expect(element.props.reason).toBe('edit')
    act(() => {
      element.props.onSuccess()
    })
    expect(apiLayer.close).toHaveBeenCalledTimes(1)
    expect(success).toHaveBeenCalledTimes(1)
    // Late cancel after success is ignored.
    act(() => {
      element.props.onCancel()
    })
    expect(cancel).not.toHaveBeenCalled()

    // Replacing an unsettled request cancels the previous request and closes its layer.
    const previousCancel = vi.fn(() => {
      throw new Error('cancel boom')
    })
    await act(async () => {
      api().requestSudo({ reason: 'first', onCancel: previousCancel })
    })
    mocks.sidebar.close.mockClear()
    const secondCancel = vi.fn()
    await act(async () => {
      api().requestSudo({ reason: 'second', onCancel: secondCancel })
    })
    expect(previousCancel).toHaveBeenCalledTimes(1)
    expect(mocks.sidebar.close).toHaveBeenCalledWith('sudo-key')
    const secondLayer = mocks.layerInput!
    const secondElement = secondLayer.render(apiLayer) as any
    act(() => {
      secondElement.props.onCancel()
    })
    expect(secondCancel).toHaveBeenCalledTimes(1)
    expect(apiLayer.close).toHaveBeenCalledTimes(3)

    // Layer onClose path cancels unsettled requests, including throwing handlers.
    const onLayerCloseCancel = vi.fn(() => {
      throw new Error('close cancel boom')
    })
    await act(async () => {
      api().requestSudo({ onCancel: onLayerCloseCancel })
    })
    const closeLayer = mocks.layerInput!
    act(() => {
      closeLayer.onClose()
    })
    expect(onLayerCloseCancel).toHaveBeenCalledTimes(1)
    // A second onClose with no active request is a no-op.
    act(() => {
      closeLayer.onClose()
    })

    // Settled request onClose skips cancellation.
    const settledCancel = vi.fn()
    await act(async () => {
      api().requestSudo({ onCancel: settledCancel })
    })
    const settledLayer = mocks.layerInput!
    const settledElement = settledLayer.render(apiLayer) as any
    act(() => {
      settledElement.props.onSuccess()
      settledLayer.onClose()
    })
    expect(settledCancel).not.toHaveBeenCalled()

    // closeSudo closes the active sidebar key, then is a no-op.
    await act(async () => {
      api().requestSudo({ reason: 'close me' })
    })
    mocks.sidebar.close.mockClear()
    await act(async () => {
      api().closeSudo()
      api().closeSudo()
    })
    expect(mocks.sidebar.close).toHaveBeenCalledTimes(1)
    expect(mocks.sidebar.close).toHaveBeenCalledWith('sudo-key')
  })

  it('resolves unlockVaultForAction directly, via provisioning, and through sudo callbacks', async () => {
    const { api } = await mountProvider()
    const existing = makeBytes(18)
    await setMek(existing)
    let unlocked: Uint8Array<ArrayBuffer> | null = null
    await act(async () => {
      unlocked = await currentApi().unlockVaultForAction('edit')
    })
    expect(unlocked).toBe(existing)

    // No key yet: provisioning supplies it.
    await setMek(null)
    mocks.ensureVaultProvisioned.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: MEK_B64,
    })
    await act(async () => {
      unlocked = await currentApi().unlockVaultForAction('edit')
    })
    expect(unlocked?.[0]).toBe(7)

    // Provisioning fails: sudo opens. Cancel resolves null.
    await setMek(null)
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('offline'))
    let pending: Promise<Uint8Array<ArrayBuffer> | null> | null = null
    act(() => {
      pending = currentApi().unlockVaultForAction('reveal')
    })
    await flush()
    const layer = mocks.layerInput!
    const element = layer.render({
      key: 'sudo-key',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }) as any
    await act(async () => {
      element.props.onCancel()
      unlocked = await pending
    })
    expect(unlocked).toBeNull()
    // Late success after cancellation is ignored by the settled guard.
    await act(async () => {
      element.props.onSuccess()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    // Success callback resolves the latest available key.
    await setMek(null)
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('offline'))
    act(() => {
      pending = currentApi().unlockVaultForAction('reveal')
    })
    await flush()
    const layer2 = mocks.layerInput!
    const element2 = layer2.render({
      key: 'sudo-key',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }) as any
    const supplied = makeBytes(19)
    await setMek(supplied)
    await act(async () => {
      element2.props.onSuccess()
      await new Promise((resolve) => setTimeout(resolve, 0))
      unlocked = await pending
    })
    expect(unlocked).toBe(supplied)

    // Success callback with no key resolves null.
    await setMek(null)
    mocks.ensureVaultProvisioned.mockResolvedValue({ active: false })
    mocks.resolveConvenienceMek.mockResolvedValue({ active: false })
    act(() => {
      pending = currentApi().unlockVaultForAction('reveal')
    })
    await flush()
    const layer3 = mocks.layerInput!
    const element3 = layer3.render({
      key: 'sudo-key',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }) as any
    await act(async () => {
      element3.props.onSuccess()
      await new Promise((resolve) => setTimeout(resolve, 0))
      unlocked = await pending
    })
    expect(unlocked).toBeNull()

    // ensureVaultReadyForUse throwing is treated as no key.
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('provision throw'))
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('resolve throw'))
    mocks.getMyIdentityKey.mockClear()
    expect(api().isUnlocked).toBe(false)
  })

  it('ensures identity keys and surfaces identity errors', async () => {
    const { api } = await mountProvider()
    // No vault key available yet: returns without error.
    await act(async () => {
      await currentApi().ensureIdentityKey()
    })

    const mek = makeBytes(20)
    await setMek(mek)
    // ensureVaultReadyForUse is not needed when mek exists.
    mocks.getMyIdentityKey.mockResolvedValueOnce(null)
    let error = await callReject(() => currentApi().ensureIdentityKey())
    expect((error as Error).message).toBe('Sign in to unlock workspace keys')

    // Existing wrapped identity that cannot be unwrapped.
    mocks.getMyIdentityKey.mockResolvedValueOnce({
      userId: 'user-1',
      identity: {
        keyId: 'idk1',
        publicKey: { kty: 'OKP', x: 'pub' },
        wrappedPrivateKey: 'wrapped',
      },
    })
    mocks.unwrapIdentityPrivateKey.mockRejectedValueOnce(new Error('bad key'))
    error = await callReject(() => currentApi().ensureIdentityKey())
    expect((error as Error).message).toBe('Could not unlock your identity key with this vault key')

    // Existing identity unwraps and caches.
    mocks.getMyIdentityKey.mockResolvedValue({
      userId: 'user-1',
      identity: {
        keyId: 'idk1',
        publicKey: { kty: 'OKP', x: 'pub' },
        wrappedPrivateKey: 'wrapped',
      },
    })
    mocks.unwrapIdentityPrivateKey.mockResolvedValueOnce({ kty: 'OKP', d: 'priv' })
    await act(async () => {
      await currentApi().ensureIdentityKey()
    })
    expect(mocks.unwrapIdentityPrivateKey).toHaveBeenCalledWith('wrapped', mek)
    // Cached identity avoids another server call.
    mocks.getMyIdentityKey.mockClear()
    await act(async () => {
      await currentApi().ensureIdentityKey()
    })
    expect(mocks.getMyIdentityKey).not.toHaveBeenCalled()

    // New account generates and registers an identity key.
    await setMek(makeBytes(21))
    mocks.getMyIdentityKey.mockResolvedValueOnce({ userId: 'user-2', identity: null })
    await act(async () => {
      await currentApi().ensureIdentityKey()
    })
    expect(mocks.registerIdentityKey).toHaveBeenCalledWith({
      data: {
        keyId: expect.stringContaining('idk_'),
        publicKey: JSON.stringify({ kty: 'OKP', x: 'pub' }),
        algorithm: 'X25519',
        wrappedPrivateKey: 'wrapped-private',
      },
    })
    expect(api().isUnlocked).toBe(true)
  })

  it('retries ensureIdentityKey when provisioning throws or returns no key', async () => {
    await mountProvider()
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      await currentApi().ensureIdentityKey()
    })
    mocks.ensureVaultProvisioned.mockResolvedValue({ active: false })
    mocks.resolveConvenienceMek.mockResolvedValue({ active: false })
    await act(async () => {
      await currentApi().ensureIdentityKey()
    })
    expect(mocks.getMyIdentityKey).not.toHaveBeenCalled()
  })

  it('runs requireVaultUnlocked with success and cancellation paths', async () => {
    await mountProvider()
    const existing = makeBytes(22)
    await setMek(existing)
    const run = vi.fn()
    await act(async () => {
      currentApi().requireVaultUnlocked('edit', run)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(run).toHaveBeenCalledWith(existing)

    await setMek(null)
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('offline'))
    const cancel = vi.fn()
    act(() => {
      currentApi().requireVaultUnlocked('edit', run, cancel)
    })
    await flush()
    const layer = mocks.layerInput!
    const element = layer.render({
      key: 'sudo-key',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }) as any
    await act(async () => {
      element.props.onCancel()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledTimes(1)

    // No onCancel callback is tolerated.
    mocks.ensureVaultProvisioned.mockRejectedValueOnce(new Error('offline'))
    mocks.resolveConvenienceMek.mockRejectedValueOnce(new Error('offline'))
    act(() => {
      currentApi().requireVaultUnlocked('edit', run)
    })
    await flush()
    const layer2 = mocks.layerInput!
    const element2 = layer2.render({
      key: 'sudo-key',
      close: vi.fn(),
      back: vi.fn(),
      send: vi.fn(),
      subscribe: vi.fn(),
    }) as any
    await act(async () => {
      element2.props.onCancel()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(run).toHaveBeenCalledTimes(1)
  })
  it('resolves scope keys across mek, legacy, and workspace keyrings', async () => {
    await mountProvider()
    let error = await callReject(() => currentApi().resolveScopeKey('ws1'))
    expect((error as Error).message).toBe('Unlock your vault to access encrypted items')

    const mek = makeBytes(30)
    await setMek(mek)
    let resolved: AnyRow = await callValue(() => currentApi().resolveScopeKey(null))
    expect(resolved).toEqual({ key: mek, scheme: 'mek', workspaceId: null })

    await primeIdentity()

    // Owner of a legacy workspace falls back to the MEK.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(
      keyState({ workspaceId: 'ws-legacy-owner', scheme: 'legacy', isOwner: true }),
    )
    resolved = await callValue(() => currentApi().resolveScopeKey('ws-legacy-owner'))
    expect(resolved.scheme).toBe('legacy')
    expect(resolved.key).toBe(mek)

    // Non-owner legacy workspace with keys but no active key errors.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-legacy-other',
      scheme: 'legacy',
      isOwner: false,
      canManage: false,
      activeKey: null,
      keys: [
        {
          id: 'revoked',
          epoch: 0,
          status: 'revoked',
          createdAt: '2026-01-01T00:00:00.000Z',
          envelope: null,
        },
      ],
    })
    error = await callReject(() => currentApi().resolveScopeKey('ws-legacy-other'))
    expect((error as Error).message).toContain('This workspace is legacy')

    // Workspace keyring resolves by key id, epoch, and active key.
    mocks.unwrapWorkspaceKeyFromEnvelope.mockImplementation(
      async ({ workspaceKeyId }: AnyRow) => makeBytes(workspaceKeyId === 'wk1' ? 51 : 52),
    )
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(
      keyState({
        workspaceId: 'ws-keyed',
        activeKey: { id: 'wk2', epoch: 2 },
        keys: [
          {
            id: 'wk1',
            epoch: 1,
            status: 'rotated',
            createdAt: '2026-01-01T00:00:00.000Z',
            envelope: { recipientKeyId: 'idk1', wrappedWdek: 'env-wk1' },
          },
          {
            id: 'wk2',
            epoch: 2,
            status: 'active',
            createdAt: '2026-01-02T00:00:00.000Z',
            envelope: { recipientKeyId: 'idk1', wrappedWdek: 'env-wk2' },
          },
        ],
      }),
    )
    resolved = await callValue(() => currentApi().resolveScopeKey('ws-keyed'))
    expect(resolved).toMatchObject({ scheme: 'wdek_v1', keyId: 'wk2', epoch: 2 })
    resolved = await callValue(() =>
      currentApi().resolveScopeKey('ws-keyed', { keyId: 'wk1' }),
    )
    expect(resolved).toMatchObject({ keyId: 'wk1', epoch: 1 })
    resolved = await callValue(() =>
      currentApi().resolveScopeKey('ws-keyed', { epoch: 1 }),
    )
    expect(resolved).toMatchObject({ keyId: 'wk1', epoch: 1 })
    error = await callReject(() =>
      currentApi().resolveScopeKey('ws-keyed', { keyId: 'missing' }),
    )
    expect((error as Error).message).toBe(
      'The workspace key for this item is not available on this device',
    )
    error = await callReject(() =>
      currentApi().resolveScopeKey('ws-keyed', { epoch: 99 }),
    )
    expect((error as Error).message).toBe(
      'The workspace key for this item is not available on this device',
    )

    // Cached ring avoids another server read.
    mocks.getWorkspaceKeyState.mockClear()
    resolved = await callValue(() => currentApi().resolveScopeKey('ws-keyed'))
    expect(resolved.keyId).toBe('wk2')
    expect(mocks.getWorkspaceKeyState).not.toHaveBeenCalled()

    // A wdek workspace with no active key and no envelopes errors on lookup.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-no-active',
      scheme: 'wdek_v1',
      isOwner: false,
      canManage: false,
      activeKey: null,
      keys: [
        {
          id: 'wk-null',
          epoch: 1,
          status: 'pending',
          createdAt: '2026-01-01T00:00:00.000Z',
          envelope: null,
        },
      ],
    })
    error = await callReject(() => currentApi().resolveScopeKey('ws-no-active'))
    expect((error as Error).message).toBe(
      'The workspace key for this item is not available on this device',
    )
  })

  it('rejects malformed workspace key state payloads with a clear error', async () => {
    await mountProvider()
    await setMek(makeBytes(35))
    await primeIdentity()

    const malformed: unknown[] = [undefined, 'not-an-object', {}, { scheme: 'wdek_v1' }]
    for (const [index, payload] of malformed.entries()) {
      mocks.getWorkspaceKeyState.mockResolvedValueOnce(payload)
      const error = await callReject(() => currentApi().ensureWorkspaceKey(`ws-invalid-${index}`))
      expect((error as Error).message).toBe('Could not load workspace key state. Try again.')
    }
  })

  it('bootstraps workspace keys, fans out envelopes, caches rings, and wipes on lock', async () => {
    const { api } = await mountProvider()
    const mek = makeBytes(31)
    await setMek(mek)
    await primeIdentity()
    const wdek = makeBytes(41)
    mocks.generateWdek.mockReturnValue(wdek)
    mocks.bootstrapWorkspaceKey.mockResolvedValueOnce({ created: true, id: 'wk1', epoch: 1 })
    mocks.getWorkspaceKeyState
      .mockResolvedValueOnce({
        workspaceId: 'ws-boot',
        scheme: 'pending',
        isOwner: true,
        canManage: false,
        activeKey: null,
        keys: [],
      })
      .mockResolvedValueOnce({
        workspaceId: 'ws-boot',
        scheme: 'wdek_v1',
        isOwner: true,
        canManage: false,
        activeKey: { id: 'wk1', epoch: 1 },
        keys: [
          {
            id: 'wk1',
            epoch: 1,
            status: 'active',
            createdAt: '2026-01-01T00:00:00.000Z',
            envelope: null,
          },
        ],
      })
    mocks.refreshShell.mockRejectedValueOnce(new Error('shell failed'))
    mocks.getWorkspaceKeyFanout.mockResolvedValueOnce({
      activeKey: { id: 'wk1', epoch: 1 },
      recipients: [
        {
          userId: 'user-2',
          keyId: 'idk2',
          publicKey: { kty: 'OKP', x: 'recipient' },
          algorithm: 'X25519',
        },
      ],
    })

    await callValue(() => currentApi().ensureWorkspaceKey('ws-boot'))
    await flush()
    expect(mocks.bootstrapWorkspaceKey).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-boot',
        id: expect.stringContaining('wsk_'),
        epoch: 1,
        recipientKeyId: 'idk1',
        wrappedWdek: 'wrapped-wdek',
      },
    })
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    expect(mocks.wrapWorkspaceKeyForRecipient).toHaveBeenCalledWith(
      expect.objectContaining({
        wdek,
        recipientKeyId: 'idk2',
        recipientUserId: 'user-2',
        workspaceId: 'ws-boot',
      }),
    )
    expect(mocks.putWorkspaceKeyEnvelope).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-boot',
        workspaceKeyId: 'wk1',
        recipientUserId: 'user-2',
        recipientKeyId: 'idk2',
        wrappedWdek: 'wrapped-wdek',
      },
    })

    // Cached ring is reused on the next call.
    mocks.getWorkspaceKeyState.mockClear()
    mocks.putWorkspaceKeyEnvelope.mockClear()
    await callValue(() => currentApi().ensureWorkspaceKey('ws-boot'))
    await flush()
    expect(mocks.getWorkspaceKeyState).not.toHaveBeenCalled()
    expect(mocks.getWorkspaceKeyFanout).toHaveBeenCalledTimes(2)

    // Locking wipes the cached workspace key.
    await act(async () => {
      currentApi().lock()
    })
    expect(api().meK ?? api().mek).toBeNull()
    expect(wdek.every((value) => value === 0)).toBe(true)

    // Bootstrap losing a creation race wipes the generated key and returns without active key.
    const raceWdek = { fill: vi.fn() } as unknown as Uint8Array<ArrayBuffer>
    mocks.generateWdek.mockReturnValueOnce(raceWdek)
    mocks.bootstrapWorkspaceKey.mockResolvedValueOnce({ created: false })
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-race',
      scheme: 'pending',
      isOwner: true,
      canManage: false,
      activeKey: null,
      keys: [],
    })
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-race',
      scheme: 'pending',
      isOwner: true,
      canManage: false,
      activeKey: null,
      keys: [],
    })
    await setMek(makeBytes(32))
    await primeIdentity()
    mocks.getWorkspaceKeyFanout.mockClear()
    await callValue(() => currentApi().ensureWorkspaceKey('ws-race'))
    await flush()
    expect((raceWdek as AnyRow).fill).toHaveBeenCalledWith(0)
    expect(mocks.getWorkspaceKeyFanout).not.toHaveBeenCalled()

    // No active key and no keys/manage rights throws the admin error.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-empty',
      scheme: 'wdek_v1',
      isOwner: false,
      canManage: false,
      activeKey: null,
      keys: [],
    })
    let error = await callReject(() => currentApi().ensureWorkspaceKey('ws-empty'))
    expect((error as Error).message).toBe(
      'An admin must initialize this workspace key before it can be used',
    )

    // Fanout returns a different active key: skip all recipients.
    mocks.putWorkspaceKeyEnvelope.mockClear()
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(
      keyState({ workspaceId: 'ws-fanout-mismatch' }),
    )
    mocks.getWorkspaceKeyFanout.mockResolvedValueOnce({
      activeKey: { id: 'other', epoch: 1 },
      recipients: [
        { userId: 'u2', keyId: 'idk2', publicKey: { kty: 'OKP', x: 'y' }, algorithm: 'X25519' },
      ],
    })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-fanout-mismatch'))
    await flush()
    expect(mocks.putWorkspaceKeyEnvelope).not.toHaveBeenCalled()

    // Empty identifiers and locked state are no-ops.
    await callValue(() => currentApi().ensureWorkspaceKey(''))
    await act(async () => {
      currentApi().setMek(null)
    })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-locked'))
  })

  it('requests workspace key grants, deduplicates requests, and handles in-flight clearing', async () => {
    await mountProvider()
    await setMek(makeBytes(33))
    await primeIdentity()

    const missingActive = {
      workspaceId: 'ws-wait',
      scheme: 'wdek_v1',
      isOwner: false,
      canManage: false,
      activeKey: { id: 'wk9', epoch: 3 },
      keys: [],
    }
    mocks.getWorkspaceKeyState.mockResolvedValue(missingActive)
    let error = await callReject(() => currentApi().ensureWorkspaceKey('ws-wait'))
    expect((error as Error).message).toContain('Waiting for a workspace keyholder')
    expect(mocks.requestWorkspaceKeyGrant).toHaveBeenCalledTimes(1)
    error = await callReject(() => currentApi().ensureWorkspaceKey('ws-wait'))
    expect((error as Error).message).toContain('Waiting for a workspace keyholder')
    expect(mocks.requestWorkspaceKeyGrant).toHaveBeenCalledTimes(1)

    // A failed grant request clears the dedupe marker so it can retry.
    mocks.requestWorkspaceKeyGrant.mockRejectedValueOnce(new Error('offline'))
    mocks.getWorkspaceKeyState.mockResolvedValue({ ...missingActive, workspaceId: 'ws-wait2' })
    error = await callReject(() => currentApi().ensureWorkspaceKey('ws-wait2'))
    expect((error as Error).message).toContain('Waiting for a workspace keyholder')
    expect(mocks.requestWorkspaceKeyGrant).toHaveBeenCalledTimes(2)
    error = await callReject(() => currentApi().ensureWorkspaceKey('ws-wait2'))
    expect(mocks.requestWorkspaceKeyGrant).toHaveBeenCalledTimes(3)

    // requestGrant false skips the server request.
    mocks.getWorkspaceKeyState.mockResolvedValue({ ...missingActive, workspaceId: 'ws-nogrant' })
    error = await callReject(() =>
      currentApi().ensureWorkspaceKey('ws-nogrant', { requestGrant: false }),
    )
    expect((error as Error).message).toContain('Waiting for a workspace keyholder')
    expect(mocks.requestWorkspaceKeyGrant).toHaveBeenCalledTimes(3)

    // In-flight loads share the same ring request.
    const inflight = deferred<AnyRow>()
    mocks.getWorkspaceKeyState.mockReset()
    mocks.getWorkspaceKeyState.mockReturnValueOnce(inflight.promise)
    let first: Promise<void> | null = null
    let second: Promise<void> | null = null
    act(() => {
      first = currentApi().ensureWorkspaceKey('ws-inflight')
      second = currentApi().ensureWorkspaceKey('ws-inflight')
    })
    expect(mocks.getWorkspaceKeyState).toHaveBeenCalledTimes(1)
    await act(async () => {
      inflight.resolve(keyState({ workspaceId: 'ws-inflight' }))
      await Promise.all([first, second])
    })
    await flush()

    // Locking while a load is pending clears inflight state and skips migration.
    const pending = deferred<AnyRow>()
    mocks.getWorkspaceKeyState.mockReset()
    mocks.getWorkspaceKeyState.mockReturnValueOnce(pending.promise)
    let pendingCall: Promise<void> | null = null
    act(() => {
      pendingCall = currentApi().ensureWorkspaceKey('ws-clear-pending')
    })
    await act(async () => {
      currentApi().setMek(null)
    })
    await act(async () => {
      pending.resolve(keyState({ workspaceId: 'ws-clear-pending' }))
      await pendingCall
    })
    await flush()
    expect(mocks.migrateLegacyWorkspaceObject).not.toHaveBeenCalled()
  })

  it('prepares workspace keys for actions across unlocked, locked, and failed states', async () => {
    await mountProvider()
    await setMek(makeBytes(34))
    await primeIdentity()

    // Active local key + active server key; ensure failure is swallowed.
    mocks.getWorkspaceKeyState
      .mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-1' }))
      .mockRejectedValueOnce(new Error('ensure failed'))
    let ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-1', 'edit'),
    )
    expect(ready).toBe(true)

    // State lookup fails, so force initialization runs.
    mocks.getWorkspaceKeyState
      .mockRejectedValueOnce(new Error('state failed'))
      .mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-2' }))
    ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-2', 'edit'),
    )
    expect(ready).toBe(true)

    // State exists but has no active key, so force initialization runs.
    mocks.getWorkspaceKeyState
      .mockResolvedValueOnce({
        workspaceId: 'ws-prep-3',
        scheme: 'wdek_v1',
        isOwner: false,
        canManage: false,
        activeKey: null,
        keys: [],
      })
      .mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-3' }))
    ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-3', 'edit'),
    )
    expect(ready).toBe(true)

    // Non-wdek scheme with an active key also forces initialization.
    mocks.getWorkspaceKeyState
      .mockResolvedValueOnce({
        workspaceId: 'ws-prep-4',
        scheme: 'legacy',
        isOwner: false,
        canManage: false,
        activeKey: { id: 'wk1', epoch: 1 },
        keys: [],
      })
      .mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-4' }))
    ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-4', 'edit'),
    )
    expect(ready).toBe(true)

    // Locked: active server key returns true without unlocking.
    await setMek(null)
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-5' }))
    ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-5', 'edit'),
    )
    expect(ready).toBe(true)
    expect(mocks.ensureVaultProvisioned).toHaveBeenCalledTimes(1)

    // Locked: provisioning supplies key, then force initialization runs.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-prep-6',
      scheme: 'pending',
      isOwner: false,
      canManage: false,
      activeKey: null,
      keys: [],
    })
    mocks.ensureVaultProvisioned.mockResolvedValueOnce({
      active: true,
      rawUserMekBase64: MEK_B64,
    })
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-6' }))
    ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-6', 'edit'),
    )
    expect(ready).toBe(true)
    await primeIdentity()

    // Locked state lookup throws, then sudo unlock succeeds via provisioning.
    await setMek(null)
    mocks.getWorkspaceKeyState.mockRejectedValueOnce(new Error('state failed'))
    mocks.ensureVaultProvisioned
      .mockResolvedValueOnce({ active: false })
      .mockResolvedValueOnce({
        active: true,
        rawUserMekBase64: MEK_B64,
      })
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-prep-7' }))
    ready = await callValue(() =>
      currentApi().prepareWorkspaceKeyForAction('ws-prep-7', 'edit'),
    )
    expect(ready).toBe(true)

    // Locked, state has no active key, provisioning fails, sudo cancels -> false.
    await setMek(null)
    mocks.getWorkspaceKeyState.mockResolvedValueOnce({
      workspaceId: 'ws-prep-8',
      scheme: 'wdek_v1',
      isOwner: false,
      canManage: false,
      activeKey: null,
      keys: [],
    })
    mocks.ensureVaultProvisioned.mockResolvedValue({ active: false })
    mocks.resolveConvenienceMek.mockResolvedValue({ active: false })
    let pending: Promise<boolean> | null = null
    act(() => {
      pending = currentApi().prepareWorkspaceKeyForAction('ws-prep-8', 'edit')
    })
    await flush()
    const layer = mocks.layerInput!
    const element = layer.render(layerApi()) as any
    let value = true
    await act(async () => {
      element.props.onCancel()
      value = await pending!
    })
    expect(value).toBe(false)
  })

  it('handles realtime workspace key events for fanout, grants, permissions, and removals', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    await mountProvider()
    dispatchRemote(null)
    dispatchRemote({ kind: 'other', workspaceId: 'ws1' })
    dispatchRemote({ kind: 'workspace' })
    dispatchRemote({ kind: 'workspace', workspaceId: 'ws1', payload: null })

    // Events before signing in are ignored safely.
    dispatchRemote({ kind: 'workspace', workspaceId: 'ws-locked', payload: { removed: true } })
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-locked',
      payload: { workspaceKeyRequest: true, requesterUserId: 'user-1' },
    })
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-locked',
      payload: { workspaceKeyGranted: true },
    })
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-locked',
      payload: { permissionsUpdated: true, keychainScope: false },
    })

    await setMek(makeBytes(35))
    await primeIdentity('user-1')
    mocks.getWorkspaceKeyState.mockResolvedValue(keyState({ workspaceId: 'ws-rt' }))

    // Key request from the same user is ignored; a different requester triggers a forced load.
    mocks.getWorkspaceKeyState.mockClear()
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-rt',
      payload: { workspaceKeyRequest: true, requesterUserId: 'user-1' },
    })
    await flush()
    expect(mocks.getWorkspaceKeyState).not.toHaveBeenCalled()

    // Non-string requester id becomes null and triggers a load.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-rt-2' }))
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-rt-2',
      payload: { workspaceKeyRequest: true, requesterUserId: 42 },
    })
    await flush()
    expect(mocks.getWorkspaceKeyState).toHaveBeenCalledWith({ data: { workspaceId: 'ws-rt-2' } })

    // Load failures during key request are swallowed.
    mocks.getWorkspaceKeyState.mockRejectedValueOnce(new Error('offline'))
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-rt-fail',
      payload: { workspaceKeyRequest: true, requesterUserId: 'someone' },
    })
    await flush()

    // Grant for another recipient is ignored; matching recipient loads and emits events.
    mocks.getWorkspaceKeyState.mockClear()
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-grant-other',
      payload: { workspaceKeyGranted: true, recipientUserId: 'user-2' },
    })
    await flush()
    expect(mocks.getWorkspaceKeyState).not.toHaveBeenCalled()

    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-grant' }))
    dispatchSpy.mockClear()
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-grant',
      payload: { workspaceKeyGranted: true, recipientUserId: 'user-1' },
    })
    await flush()
    expect(dispatchSpy.mock.calls.map(([event]) => (event as Event).type)).toEqual(
      expect.arrayContaining(['kylrix:vault-changed', 'kylrix:totp-changed']),
    )

    // Grant without recipient id is accepted, and failures are swallowed.
    mocks.getWorkspaceKeyState.mockRejectedValueOnce(new Error('offline'))
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-grant-fail',
      payload: { workspaceKeyGranted: true },
    })
    await flush()

    // Permissions updated with keychainScope false triggers reload; true does not.
    mocks.getWorkspaceKeyState.mockClear()
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-perm-noop',
      payload: { permissionsUpdated: true, keychainScope: true },
    })
    await flush()
    expect(mocks.getWorkspaceKeyState).not.toHaveBeenCalled()

    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-perm' }))
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-perm',
      payload: { permissionsUpdated: true, keychainScope: false },
    })
    await flush()
    expect(mocks.getWorkspaceKeyState).toHaveBeenCalledWith({ data: { workspaceId: 'ws-perm' } })

    mocks.getWorkspaceKeyState.mockRejectedValueOnce(new Error('offline'))
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-perm-fail',
      payload: { permissionsUpdated: true, keychainScope: false },
    })
    await flush()

    // Removed/left/deleted variants each trigger a reload.
    for (const flag of ['removed', 'left', 'deleted'] as const) {
      mocks.getWorkspaceKeyState.mockResolvedValueOnce(
        keyState({ workspaceId: `ws-${flag}` }),
      )
      dispatchRemote({
        kind: 'workspace',
        workspaceId: `ws-${flag}`,
        payload: { [flag]: true },
      })
      await flush()
      expect(mocks.getWorkspaceKeyState).toHaveBeenCalledWith({
        data: { workspaceId: `ws-${flag}` },
      })
    }
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-none',
      payload: { removed: false, left: false, deleted: false },
    })
    await flush()

    // Removal reload failures are swallowed.
    mocks.getWorkspaceKeyState.mockRejectedValueOnce(new Error('offline'))
    dispatchRemote({
      kind: 'workspace',
      workspaceId: 'ws-removed-fail',
      payload: { removed: true },
    })
    await flush()
  })


  it('rewraps legacy DEKs across candidate outcome branches', async () => {
    await mountProvider()
    await setMek(makeBytes(34))
    await primeIdentity()
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    dispatchSpy.mockClear()

    const multiKeyState = (workspaceId: string) => ({
      workspaceId,
      scheme: 'wdek_v1',
      isOwner: false,
      canManage: false,
      activeKey: { id: 'wk2', epoch: 2 },
      keys: [
        {
          id: 'wk2',
          epoch: 2,
          status: 'active',
          createdAt: '2026-01-01T00:00:00.000Z',
          envelope: { recipientKeyId: 'idk1', wrappedWdek: 'env-wk2' },
        },
        {
          id: 'wk1',
          epoch: 1,
          status: 'retired',
          createdAt: '2026-01-01T00:00:00.000Z',
          envelope: { recipientKeyId: 'idk1', wrappedWdek: 'env-wk1' },
        },
      ],
    })
    const workspaceIds = [
      'ws-rewrap-ok',
      'ws-rewrap-null',
      'ws-rewrap-id',
      'ws-rewrap-epoch',
      'ws-rewrap-throw',
    ]
    const states: Record<string, AnyRow> = {}
    for (const id of workspaceIds) states[id] = multiKeyState(id)
    mocks.getWorkspaceKeyState.mockImplementation(async ({ data }: AnyRow) => states[data.workspaceId])
    mocks.getWorkspaceKeyFanout.mockImplementation(async () => ({
      activeKey: { id: 'wk2', epoch: 2 },
      recipients: [],
    }))
    mocks.rewrapDekBase64.mockImplementation(async ({ wrappedDek }: AnyRow) => {
      if (wrappedDek === 'fail-dek') throw new Error('rewrap failed')
      if (wrappedDek === 'same-dek') return 'same-dek'
      return `new-${wrappedDek}`
    })
    mocks.rewrapWorkspaceObjectDek.mockImplementation(async ({ data }: AnyRow) => ({
      updated: data.id !== 'no-update',
    }))

    mocks.listWorkspaceObjectRewrapCandidates.mockResolvedValueOnce({
      activeKey: { id: 'wk2', epoch: 2 },
      candidates: [
        { kind: 'vault', id: 'active', workspaceKeyId: 'wk2', epoch: 2, wrappedDek: 'active' },
        { kind: 'vault', id: 'missing', workspaceKeyId: 'wk-missing', epoch: 9, wrappedDek: 'x' },
        { kind: 'vault', id: 'wrong-epoch', workspaceKeyId: 'wk1', epoch: 9, wrappedDek: 'x' },
        { kind: 'vault', id: 'ok', workspaceKeyId: 'wk1', epoch: 1, wrappedDek: 'old-dek' },
        { kind: 'vault', id: 'same', workspaceKeyId: 'wk1', epoch: 1, wrappedDek: 'same-dek' },
        { kind: 'vault', id: 'fail', workspaceKeyId: 'wk1', epoch: 1, wrappedDek: 'fail-dek' },
        { kind: 'vault', id: 'no-update', workspaceKeyId: 'wk1', epoch: 1, wrappedDek: 'noupd' },
      ],
    })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-ok'))
    await flush()
    await flush()
    expect(mocks.rewrapDekBase64).toHaveBeenCalledWith(
      expect.objectContaining({ wrappedDek: 'old-dek' }),
    )
    expect(mocks.rewrapWorkspaceObjectDek).toHaveBeenCalledTimes(2)
    expect(mocks.rewrapWorkspaceObjectDek).toHaveBeenCalledWith({
      data: expect.objectContaining({ id: 'ok', wrappedDek: 'new-old-dek' }),
    })
    const eventTypes = dispatchSpy.mock.calls.map(([event]) => (event as Event).type)
    expect(eventTypes).toContain('kylrix:vault-changed')
    expect(eventTypes).toContain('kylrix:totp-changed')

    // Same active key is attempted only once per cached ring.
    mocks.listWorkspaceObjectRewrapCandidates.mockClear()
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-ok'))
    await flush()
    expect(mocks.listWorkspaceObjectRewrapCandidates).not.toHaveBeenCalled()

    // Force refresh wipes the cached ring and allows a fresh zero-change attempt.
    mocks.listWorkspaceObjectRewrapCandidates.mockResolvedValueOnce({
      activeKey: { id: 'wk2', epoch: 2 },
      candidates: [],
    })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-ok', { force: true }))
    await flush()
    expect(mocks.listWorkspaceObjectRewrapCandidates).toHaveBeenCalledTimes(1)

    // Null active key clears the marker so the next load retries.
    mocks.listWorkspaceObjectRewrapCandidates.mockClear()
    mocks.listWorkspaceObjectRewrapCandidates
      .mockResolvedValueOnce({ activeKey: null, candidates: [] })
      .mockResolvedValueOnce({ activeKey: { id: 'wk2', epoch: 2 }, candidates: [] })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-null'))
    await flush()
    expect(mocks.listWorkspaceObjectRewrapCandidates).toHaveBeenCalledTimes(1)
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-null'))
    await flush()
    expect(mocks.listWorkspaceObjectRewrapCandidates).toHaveBeenCalledTimes(2)

    // Active key id mismatch.
    mocks.listWorkspaceObjectRewrapCandidates.mockResolvedValueOnce({
      activeKey: { id: 'other', epoch: 2 },
      candidates: [],
    })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-id'))
    await flush()

    // Active key epoch mismatch.
    mocks.listWorkspaceObjectRewrapCandidates.mockResolvedValueOnce({
      activeKey: { id: 'wk2', epoch: 9 },
      candidates: [],
    })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-epoch'))
    await flush()

    // Candidate list failure clears the marker so it can be retried.
    mocks.listWorkspaceObjectRewrapCandidates.mockClear()
    mocks.listWorkspaceObjectRewrapCandidates
      .mockRejectedValueOnce(new Error('list failed'))
      .mockResolvedValueOnce({ activeKey: { id: 'wk2', epoch: 2 }, candidates: [] })
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-throw'))
    await flush()
    await callValue(() => currentApi().ensureWorkspaceKey('ws-rewrap-throw'))
    await flush()
    expect(mocks.listWorkspaceObjectRewrapCandidates).toHaveBeenCalledTimes(2)
  })

  it('migrates legacy vault and authenticator rows across every branch', async () => {
    await mountProvider()
    await setMek(makeBytes(35))
    await primeIdentity()
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')
    dispatchSpy.mockClear()

    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'ws-mig' }))
    mocks.listPending.mockResolvedValueOnce([
      { key: 'vault:v-pending' },
      { key: 'totp:t-pending' },
      { key: 'other:skip' },
    ])
    mocks.parseWorkspaceObjectKeyMeta.mockImplementation((metadata: unknown) =>
      typeof metadata === 'string' && metadata.includes('"keyed"')
        ? { keyId: 'wk-old', epoch: 1 }
        : null,
    )
    mocks.unsealFields.mockImplementation(async (raw: Record<string, string | null>) => {
      const out: Record<string, string | null> = { ...raw }
      for (const [key, value] of Object.entries(raw)) {
        if (typeof value !== 'string') continue
        if (value.startsWith('enc:stuck')) out[key] = value
        else if (value.startsWith('enc:')) out[key] = value.slice(4)
      }
      return out
    })
    mocks.sealFields.mockImplementation(
      async (fields: Record<string, string | null>) => {
        if (fields.name === 'throw-seal') throw new Error('seal failed')
        if (fields.name === 'drop-name') {
          return {
            encryptedFields: { name: null, username: 'enc:new-user', url: null },
            wrappedDek: 'sealed-drop',
          }
        }
        if (fields.name === 'first-name') {
          return {
            encryptedFields: { name: 'enc:new-name', username: 'enc:new-user' },
            wrappedDek: 'sealed-first',
          }
        }
        if (fields.issuer === 'totp-missing') {
          return {
            encryptedFields: { issuer: 'enc:i', accountName: null, url: null, secretKey: null },
            wrappedDek: 'sealed-totp-missing',
          }
        }
        if (fields.issuer === 'totp-one') {
          return {
            encryptedFields: {
              issuer: 'enc:iss',
              accountName: null,
              url: 'enc:url',
              secretKey: 'enc:sec',
            },
            wrappedDek: 'sealed-t1',
          }
        }
        if (fields.issuer === 'totp-two') {
          return {
            encryptedFields: {
              issuer: null,
              accountName: 'enc:acct',
              url: null,
              secretKey: 'enc:sec2',
            },
            wrappedDek: 'sealed-t2',
          }
        }
        return {
          encryptedFields: { name: 'enc:new-name', secretKey: 'enc:totp' },
          wrappedDek: 'sealed-default',
        }
      },
    )
    mocks.rewrapDekBase64.mockImplementation(async ({ wrappedDek }: AnyRow) => {
      if (wrappedDek === 'dek-fail') throw new Error('rewrap failed')
      return `rewrapped-${wrappedDek}`
    })
    mocks.migrateLegacyWorkspaceObject.mockImplementation(async ({ data }: AnyRow) => {
      if (data.id === 't-throw') throw new Error('migrate failed')
      return { updated: data.id === 'v-updated' || data.id === 't-updated' }
    })

    mocks.getVaultSecrets.mockResolvedValueOnce([
      vaultRow({ id: 'v-pending', name: 'Pending' }),
      vaultRow({ id: 'v-keyed', metadata: '{"keyed":true}', name: 'Keyed' }),
      vaultRow({
        id: 'v-conflict-ws',
        workspaceId: 'other',
        workspaceIds: ['ws-mig'],
        name: 'Conflict workspace',
      }),
      vaultRow({
        id: 'v-conflict-meta',
        workspaceIds: undefined,
        metadata: '{"workspaceId":"other"}',
        name: 'Conflict metadata',
      }),
      vaultRow({
        id: 'v-meta-match',
        workspaceId: null,
        workspaceIds: undefined,
        metadata: '{"workspaceId":"ws-mig","projectId":"ws-mig"}',
        name: 'first-name',
        username: null,
        password: 'plain',
        url: '',
        dek: '  dek-ok  ',
      }),
      vaultRow({
        id: 'v-stuck',
        workspaceIds: ['ws-mig', ''],
        metadata: '',
        name: 'enc:stuck',
      }),
      vaultRow({
        id: 'v-array-meta',
        metadata: '[]',
        name: 'drop-name',
        dek: null,
      }),
      vaultRow({
        id: 'v-primitive-meta',
        metadata: '42',
        name: 'primitive',
        dek: '   ',
      }),
      vaultRow({
        id: 'v-null-meta',
        metadata: 'null',
        name: 'null-meta',
        dek: null,
      }),
      vaultRow({
        id: 'v-malformed-meta',
        metadata: '{bad',
        name: 'malformed',
        password: 'enc:ok',
        dek: 'dek-fail',
      }),
      vaultRow({
        id: 'v-shared-public',
        metadata: null,
        name: 'shared-public',
        dek: 'dek-fail',
        isPublic: true,
      }),
      vaultRow({
        id: 'v-shared-guest',
        name: 'shared-guest',
        dek: 'dek-fail',
        isGuest: true,
      }),
      vaultRow({
        id: 'v-shared-shared',
        name: 'shared-shared',
        dek: 'dek-fail',
        isShared: true,
      }),
      vaultRow({ id: 'v-updated', name: 'updated', dek: null }),
      vaultRow({ id: 'v-throw-seal', name: 'throw-seal', dek: null }),
    ])
    mocks.getTotpSecrets.mockResolvedValueOnce([
      totpRow({ id: 't-pending', issuer: 'Pending' }),
      totpRow({ id: 't-keyed', metadata: '{"keyed":true}', issuer: 'Keyed' }),
      totpRow({ id: 't-conflict', workspaceId: 'other', issuer: 'Conflict' }),
      totpRow({ id: 't-stuck', encryptedSecret: 'enc:stuck' }),
      totpRow({
        id: 't-public',
        encryptedSecret: 'enc:ok',
        dek: 'dek-fail',
        isPublic: true,
      }),
      totpRow({
        id: 't-guest',
        encryptedSecret: 'enc:ok',
        dek: 'dek-fail',
        isGuest: true,
      }),
      totpRow({
        id: 't-shared',
        encryptedSecret: 'enc:ok',
        dek: 'dek-fail',
        isShared: true,
      }),
      totpRow({
        id: 't-missing',
        issuer: 'totp-missing',
        encryptedSecret: 'enc:ok',
        metadata: '{"issuer":"old"}',
        dek: null,
      }),
      totpRow({
        id: 't-one',
        issuer: 'totp-one',
        accountName: 'acct',
        url: 'https://example.test',
        encryptedSecret: 'enc:secret',
        metadata: '{"type":"totp"}',
        dek: '  dek-t  ',
      }),
      totpRow({
        id: 't-two',
        issuer: 'totp-two',
        accountName: null,
        url: null,
        encryptedSecret: 'enc:secret2',
        metadata: null,
        dek: null,
      }),
      totpRow({
        id: 't-updated',
        issuer: 'totp-updated',
        encryptedSecret: 'enc:ok',
        metadata: null,
        dek: null,
      }),
      totpRow({
        id: 't-throw',
        issuer: 'totp-throw',
        encryptedSecret: 'enc:ok',
        metadata: null,
        dek: null,
      }),
    ])

    await callValue(() => currentApi().ensureWorkspaceKey('ws-mig'))
    await flush()
    await flush()

    const migrated = mocks.migrateLegacyWorkspaceObject.mock.calls.map(
      ([arg]) => `${arg.data.kind}:${arg.data.id}`,
    )
    expect(migrated).toEqual(
      expect.arrayContaining([
        'vault:v-meta-match',
        'vault:v-array-meta',
        'vault:v-primitive-meta',
        'vault:v-null-meta',
        'vault:v-malformed-meta',
        'vault:v-updated',
        'totp:t-one',
        'totp:t-two',
        'totp:t-updated',
      ]),
    )
    expect(migrated).not.toContain('vault:v-pending')
    expect(migrated).not.toContain('vault:v-keyed')
    expect(migrated).not.toContain('vault:v-conflict-ws')
    expect(migrated).not.toContain('vault:v-conflict-meta')
    expect(migrated).not.toContain('vault:v-stuck')
    expect(migrated).not.toContain('vault:v-shared-public')
    expect(migrated).not.toContain('vault:v-shared-guest')
    expect(migrated).not.toContain('vault:v-shared-shared')
    expect(migrated).not.toContain('vault:v-throw-seal')
    expect(migrated).not.toContain('totp:t-pending')
    expect(migrated).not.toContain('totp:t-keyed')
    expect(migrated).not.toContain('totp:t-conflict')
    expect(migrated).not.toContain('totp:t-stuck')
    expect(migrated).not.toContain('totp:t-public')
    expect(migrated).not.toContain('totp:t-guest')
    expect(migrated).not.toContain('totp:t-shared')
    expect(migrated).not.toContain('totp:t-missing')
    expect(migrated).toContain('totp:t-throw')
    expect(mocks.rewrapDekBase64).toHaveBeenCalledWith(
      expect.objectContaining({ wrappedDek: 'dek-ok' }),
    )
    expect(mocks.rewrapDekBase64).toHaveBeenCalledWith(
      expect.objectContaining({ wrappedDek: 'dek-t' }),
    )
    expect(mocks.migrateLegacyWorkspaceObject).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workspaceId: 'ws-mig',
        kind: 'vault',
        id: 'v-updated',
        keyId: 'wk1',
        epoch: 1,
        expectedMetadata: null,
        title: 'enc:new-name',
      }),
    })
    expect(mocks.migrateLegacyWorkspaceObject).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workspaceId: 'ws-mig',
        kind: 'totp',
        id: 't-updated',
        encryptedSecret: 'enc:totp',
      }),
    })
    const eventTypes = dispatchSpy.mock.calls.map(([event]) => (event as Event).type)
    expect(eventTypes).toContain('kylrix:vault-changed')
    expect(eventTypes).toContain('kylrix:totp-changed')
  })

  it('migrates personal-scope rows and recovers from pending and fetch failures', async () => {
    await mountProvider()
    await setMek(makeBytes(36))
    await primeIdentity('user-1')

    // Personal scope belongs() checks the row userId against the personal workspace id.
    mocks.getWorkspaceKeyState.mockResolvedValueOnce(keyState({ workspaceId: 'user-1' }))
    mocks.getVaultSecrets.mockResolvedValueOnce([
      vaultRow({ id: 'p-ok', workspaceId: 'user-1', name: 'Personal', dek: null }),
      vaultRow({
        id: 'p-other-user',
        workspaceId: 'user-1',
        userId: 'someone-else',
        name: 'Other user',
        dek: null,
      }),
      vaultRow({
        id: 'p-no-scope',
        workspaceId: null,
        workspaceIds: undefined,
        userId: 'user-1',
        metadata: '{"workspaceId":"","projectId":5}',
        name: 'No scope',
        dek: null,
      }),
    ])
    await callValue(() => currentApi().ensureWorkspaceKey('user-1'))
    await flush()
    await flush()
    const personalMigrated = mocks.migrateLegacyWorkspaceObject.mock.calls.map(
      ([arg]) => `${arg.data.kind}:${arg.data.id}`,
    )
    expect(personalMigrated).toContain('vault:p-ok')
    expect(personalMigrated).toContain('vault:p-no-scope')
    expect(personalMigrated).not.toContain('vault:p-other-user')

    // Pending list and flush failures fall back; fetch failure clears the marker for retry.
    mocks.migrateLegacyWorkspaceObject.mockClear()
    mocks.getVaultSecrets.mockClear()
    mocks.getWorkspaceKeyState.mockResolvedValue(keyState({ workspaceId: 'ws-mig-err' }))
    mocks.flushPendingNow.mockRejectedValueOnce(new Error('flush failed'))
    mocks.listPending.mockRejectedValueOnce(new Error('pending failed'))
    mocks.getVaultSecrets.mockRejectedValueOnce(new Error('vault fetch failed'))
    await callValue(() => currentApi().ensureWorkspaceKey('ws-mig-err'))
    await flush()
    expect(mocks.flushPendingNow).toHaveBeenCalled()
    expect(mocks.listPending).toHaveBeenCalled()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(1)

    mocks.getVaultSecrets.mockResolvedValueOnce([])
    await callValue(() => currentApi().ensureWorkspaceKey('ws-mig-err'))
    await flush()
    expect(mocks.getVaultSecrets).toHaveBeenCalledTimes(2)
  })




})
