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
    expect(api().mek).toBeNull()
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
    const error = await callReject(() => currentApi().ensureWorkspaceKey('ws-empty'))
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
})
