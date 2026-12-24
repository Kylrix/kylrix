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

beforeEach(() => {
  resetDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('VaultSessionProvider', () => {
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
