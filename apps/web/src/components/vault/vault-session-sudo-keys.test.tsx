import { act, render } from '@testing-library/react'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type AnyRow = Record<string, any>

const EMPTY_STATUS = {
  enabled: false,
  managed: false,
  legacy: false,
  needsMint: false,
  personalKeychain: false,
  managedAvailable: false,
  mode: 'none',
}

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

import { useVaultSession, VaultSessionProvider  } from './VaultSession'
import type {VaultSessionValue} from './VaultSession';

const MEK_B64 = btoa(String.fromCharCode(...new Array(32).fill(7)))

const makeBytes = (fill = 9) => new Uint8Array(32).fill(fill)

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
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

const callValue = async <T,>(run: () => Promise<T>): Promise<T> => {
  let value: T
  await act(async () => {
    value = await run()
  })
  return value!
}

beforeEach(() => {
  resetDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('VaultSessionProvider', () => {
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
})
