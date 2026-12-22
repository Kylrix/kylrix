import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import {
  createVaultKeychain,
  getTotpSecrets,
  getVaultKeychain,
  getVaultSecrets,
  migrateLegacyWorkspaceObject,
  saveVaultKeychain,
} from '../../server/vault'
import type { VaultKeychainEntry } from '../../server/vault'
import {
  ensureManagedConvenience as ensureManagedConvenienceAction,
  ensureVaultProvisioned,
  getVaultSecurityStatus,
  resolveConvenienceMek,
} from '../../server/vault-security'
import type { VaultSecurityStatus } from '../../server/vault-security'
import {
  bytesToBase64,
  deriveMekFromMasterPassword,
  looksEncrypted,
  rewrapDekBase64,
  sealFields,
  TOTP_FIELDS,
  unsealFields,
  VAULT_ENCRYPTED_FIELDS,
  wrapMekForPassword,
} from '../../lib/vault-crypto'
import {
  IDENTITY_KEY_ALGORITHM,
  generateIdentityKeyPair,
  generateWdek,
  parseWorkspaceObjectKeyMeta,
  unwrapIdentityPrivateKey,
  unwrapWorkspaceKeyFromEnvelope,
  workspaceKeyMetadataPatch,
  workspaceObjectDataAad,
  workspaceObjectDekAad,
  wrapIdentityPrivateKey,
  wrapWorkspaceKeyForRecipient,
} from '../../lib/workspace-keys'
import {
  bootstrapWorkspaceKey,
  getMyIdentityKey,
  getWorkspaceKeyFanout,
  getWorkspaceKeyState,
  listWorkspaceObjectRewrapCandidates,
  putWorkspaceKeyEnvelope,
  registerIdentityKey,
  requestWorkspaceKeyGrant,
  rewrapWorkspaceObjectDek,
} from '../../server/workspace-keys'
import type { WorkspaceKeyState } from '../../server/workspace-keys'
import { readCache, writeCache } from '../../lib/offline/store'
import { unlockMekWithPasskey } from '../../lib/passkey-client'
import { getCurrentSession } from '../../server/session'
import type { RemoteRealtimeDetail } from '../../lib/realtime'
import { listPending } from '../../lib/local-first/queue'
import { flushPendingNow } from '../../lib/local-first/sync'
import { refreshShell } from '../../lib/local-first/shell-store'
import { SudoVaultPanel } from './SudoVaultPanel'

export const VAULT_MIN_PASSWORD_LENGTH = 16

export type SudoIntent = 'unlock' | 'setup' | 'change-masterpass'

export type SudoRequest = {
  intent?: SudoIntent
  reason?: string
  onSuccess?: () => void
  onCancel?: () => void
}

export type ResolvedVaultKey = {
  key: Uint8Array<ArrayBuffer>
  scheme: 'mek' | 'legacy' | 'wdek_v1'
  workspaceId: string | null
  keyId?: string
  epoch?: number
}

type CachedWorkspaceKeyEntry = {
  wdek: Uint8Array<ArrayBuffer>
  keyId: string
  epoch: number
}

type CachedWorkspaceKeyring = {
  state: WorkspaceKeyState
  byId: Map<string, CachedWorkspaceKeyEntry>
  byEpoch: Map<number, CachedWorkspaceKeyEntry>
  userId: string
}

type IdentityMaterial = {
  userId: string
  keyId: string
  publicKey: JsonWebKey
  privateKey: JsonWebKey
}

type VaultSessionValue = {
  mek: Uint8Array<ArrayBuffer> | null
  setMek: (mek: Uint8Array<ArrayBuffer> | null) => void
  isUnlocked: boolean
  lock: () => void
  resolveScopeKey: (
    workspaceId: string | null,
    options?: { keyId?: string | null; epoch?: number | null },
  ) => Promise<ResolvedVaultKey>
  ensureWorkspaceKey: (
    workspaceId: string,
    options?: { force?: boolean; requestGrant?: boolean },
  ) => Promise<void>
  prepareWorkspaceKeyForAction: (workspaceId: string, reason: string) => Promise<boolean>
  ensureIdentityKey: () => Promise<void>
  unlockVaultForAction: (reason: string) => Promise<Uint8Array<ArrayBuffer> | null>
  keychain: VaultKeychainEntry[]
  status: VaultSecurityStatus | null
  refreshKeychain: () => Promise<VaultKeychainEntry[]>
  refreshStatus: () => Promise<VaultSecurityStatus>
  requestSudo: (options?: SudoRequest) => void
  openSudo: (options?: SudoRequest) => void
  closeSudo: () => void
  ensureVaultReadyForUse: () => Promise<Uint8Array<ArrayBuffer> | null>
  requireVaultUnlocked: (
    reason: string,
    run: (mekBytes: Uint8Array<ArrayBuffer>) => Promise<void> | void,
    onCancel?: () => void,
  ) => void
  unlockWithPassword: (password: string) => Promise<Uint8Array<ArrayBuffer>>
  unlockWithPasskey: (signal?: AbortSignal) => Promise<boolean>
  usePasskeysByDefault: boolean
  setUsePasskeysByDefault: (enabled: boolean) => void
  setupVault: (password: string) => Promise<Uint8Array<ArrayBuffer>>
  changeMasterPassword: (newPassword: string) => Promise<void>
}

type PasskeyPreferenceCache = {
  name: string
  usePasskeysByDefault?: boolean
}

type CachedVaultUser = {
  name: string
  userId?: string
}

const PASSKEY_PREF_CACHE = 'vault:passkey-preference'
const PASSKEY_PREF_NAME = 'passkey-preference'
const VAULT_USER_CACHE = 'vault:session-user'
const VAULT_USER_NAME = 'session-user'

const VaultSessionContext = createContext<VaultSessionValue | null>(null)

const EMPTY_STATUS: VaultSecurityStatus = {
  enabled: false,
  managed: false,
  legacy: false,
  needsMint: false,
  personalKeychain: false,
  managedAvailable: false,
  mode: 'none',
}

function bytesFromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function parseMetadataRecord(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* ignore malformed metadata */
  }
  return {}
}

function dispatchVaultEvent(unlocked: boolean) {
  if (typeof window === 'undefined') return
  const names = unlocked
    ? ['kylrix:vault-unlocked', 'vault-unlocked']
    : ['kylrix:vault-locked', 'vault-locked']
  for (const name of names) {
    window.dispatchEvent(new CustomEvent(name))
  }
}

export function VaultSessionProvider({ children }: { children: ReactNode }) {
  const sidebar = useNativeSidebar()
  const [mek, setMekState] = useState<Uint8Array<ArrayBuffer> | null>(null)
  const mekRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const [keychain, setKeychain] = useState<VaultKeychainEntry[]>([])
  const [status, setStatus] = useState<VaultSecurityStatus | null>(null)
  const [usePasskeysByDefault, setUsePasskeysByDefaultState] = useState(true)
  const sudoKeyRef = useRef<string | null>(null)
  const pendingSudoRef = useRef<{ settled: boolean; request: SudoRequest } | null>(null)
  const vaultReadyInflightRef = useRef<Promise<Uint8Array<ArrayBuffer> | null> | null>(null)
  const identityRef = useRef<IdentityMaterial | null>(null)
  const workspaceKeyCacheRef = useRef<Map<string, CachedWorkspaceKeyring>>(new Map())
  const workspaceKeyInflightRef = useRef<Map<string, Promise<CachedWorkspaceKeyring>>>(new Map())
  const workspaceKeyRequestedRef = useRef<Map<string, string>>(new Map())
  const workspaceRewrapAttemptedRef = useRef<Map<string, string>>(new Map())
  const workspaceLegacyMigrationRef = useRef<Map<string, string>>(new Map())

  const clearWorkspaceKeyCache = useCallback((workspaceId?: string) => {
    const wipe = (ring: CachedWorkspaceKeyring) => {
      const seen = new Set<CachedWorkspaceKeyEntry>()
      for (const entry of ring.byId.values()) {
        if (seen.has(entry)) continue
        seen.add(entry)
        try {
          entry.wdek.fill(0)
        } catch {
          /* ignore */
        }
      }
    }
    if (workspaceId) {
      const ring = workspaceKeyCacheRef.current.get(workspaceId)
      if (ring) wipe(ring)
      workspaceKeyCacheRef.current.delete(workspaceId)
      workspaceKeyInflightRef.current.delete(workspaceId)
      workspaceKeyRequestedRef.current.delete(workspaceId)
      workspaceRewrapAttemptedRef.current.delete(workspaceId)
      workspaceLegacyMigrationRef.current.delete(workspaceId)
      return
    }
    for (const ring of workspaceKeyCacheRef.current.values()) wipe(ring)
    workspaceKeyCacheRef.current.clear()
    workspaceKeyInflightRef.current.clear()
    workspaceKeyRequestedRef.current.clear()
    workspaceRewrapAttemptedRef.current.clear()
    workspaceLegacyMigrationRef.current.clear()
  }, [])

  const applyMek = useCallback((next: Uint8Array<ArrayBuffer> | null) => {
    const previous = mekRef.current
    if (previous !== next) {
      identityRef.current = null
      clearWorkspaceKeyCache()
    }
    if (previous && previous !== next) {
      try {
        previous.fill(0)
      } catch {
        /* ignore */
      }
    }
    mekRef.current = next
    setMekState(next)
    dispatchVaultEvent(Boolean(next))
  }, [clearWorkspaceKeyCache])

  const setMek = useCallback(
    (next: Uint8Array<ArrayBuffer> | null) => {
      applyMek(next)
    },
    [applyMek],
  )

  const refreshKeychain = useCallback(async (): Promise<VaultKeychainEntry[]> => {
    try {
      const rows = await getVaultKeychain()
      setKeychain(rows)
      void writeCache('vault:keychain', rows)
      return rows
    } catch {
      const cached = await readCache<VaultKeychainEntry>('vault:keychain')
      if (cached.length > 0) setKeychain(cached)
      return cached
    }
  }, [])

  const refreshStatus = useCallback(async (): Promise<VaultSecurityStatus> => {
    try {
      const next = await getVaultSecurityStatus()
      setStatus(next)
      return next
    } catch {
      setStatus(EMPTY_STATUS)
      return EMPTY_STATUS
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void readCache<VaultKeychainEntry>('vault:keychain').then((cached) => {
      if (!cancelled && cached.length > 0) setKeychain(cached)
    })
    void refreshKeychain()
    void refreshStatus()
    return () => {
      cancelled = true
    }
  }, [refreshKeychain, refreshStatus])

  useEffect(() => {
    let cancelled = false
    void readCache<PasskeyPreferenceCache>(PASSKEY_PREF_CACHE).then((rows) => {
      if (cancelled) return
      const preference =
        rows.find((row) => row.name === PASSKEY_PREF_NAME) ?? rows.at(0) ?? null
      if (preference && typeof preference.usePasskeysByDefault === 'boolean') {
        setUsePasskeysByDefaultState(preference.usePasskeysByDefault)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const setUsePasskeysByDefault = useCallback((enabled: boolean) => {
    setUsePasskeysByDefaultState(enabled)
    void writeCache<PasskeyPreferenceCache>(PASSKEY_PREF_CACHE, [
      { name: PASSKEY_PREF_NAME, usePasskeysByDefault: enabled },
    ])
  }, [])

  const ensureManagedConvenience = useCallback(
    async (mekBytes?: Uint8Array<ArrayBuffer>): Promise<void> => {
      const raw = mekBytes ?? mekRef.current
      if (!raw) return
      try {
        const current = await refreshStatus()
        if (current.enabled && current.needsMint) {
          await ensureManagedConvenienceAction({
            data: { rawUserMekBase64: bytesToBase64(raw) },
          })
          await refreshStatus()
        }
      } catch {
        /* offline or unavailable: personal unlock still works */
      }
    },
    [refreshStatus],
  )

  const ensureVaultReadyForUse = useCallback(async (): Promise<Uint8Array<ArrayBuffer> | null> => {
    if (mekRef.current) return mekRef.current
    if (vaultReadyInflightRef.current) return vaultReadyInflightRef.current
    const run = (async (): Promise<Uint8Array<ArrayBuffer> | null> => {
      // Vault keys are per-account. A collaborator never receives the
      // workspace owner's MEK, so this always resolves the caller's own key.
      try {
        const provisioned = await ensureVaultProvisioned({ data: { replaceBroken: false } })
        if (provisioned.active) {
          const bytes = bytesFromBase64(provisioned.rawUserMekBase64)
          if (bytes.length === 32) {
            if (mekRef.current) {
              bytes.fill(0)
              return mekRef.current
            }
            applyMek(bytes)
            void refreshStatus()
            return bytes
          }
        }
      } catch {
        /* fall through to convenience resolution */
      }
      try {
        const resolved = await resolveConvenienceMek({ data: {} })
        if (resolved.active) {
          const bytes = bytesFromBase64(resolved.rawUserMekBase64)
          if (bytes.length === 32) {
            if (mekRef.current) {
              bytes.fill(0)
              return mekRef.current
            }
            applyMek(bytes)
            void refreshStatus()
            return bytes
          }
        }
      } catch {
        /* offline: personal unlock still works */
      }
      return null
    })()
    vaultReadyInflightRef.current = run
    try {
      return await run
    } finally {
      if (vaultReadyInflightRef.current === run) vaultReadyInflightRef.current = null
    }
  }, [applyMek, refreshStatus])

  const closeSudo = useCallback(() => {
    const key = sudoKeyRef.current
    sudoKeyRef.current = null
    if (key) sidebar.close(key)
  }, [sidebar])

  const requestSudo = useCallback(
    (options: SudoRequest = {}) => {
      const previous = pendingSudoRef.current
      if (previous && !previous.settled) {
        previous.settled = true
        try {
          previous.request.onCancel?.()
        } catch {
          /* ignore */
        }
      }
      if (sudoKeyRef.current) {
        const oldKey = sudoKeyRef.current
        sudoKeyRef.current = null
        sidebar.close(oldKey)
      }
      const record = { settled: false, request: options }
      pendingSudoRef.current = record
      const key = sidebar.push({
        key: 'vault-sudo',
        width: 420,
        presentation: 'bottom',
        mobileHeight: 72,
        title: options.intent === 'change-masterpass' ? 'Change master password' : 'Vault access',
        render: (api) => (
          <SudoVaultPanel
            intent={options.intent}
            reason={options.reason}
            onCancel={() => {
              if (!record.settled) {
                record.settled = true
                options.onCancel?.()
              }
              pendingSudoRef.current = null
              sudoKeyRef.current = null
              api.close()
            }}
            onSuccess={() => {
              record.settled = true
              pendingSudoRef.current = null
              sudoKeyRef.current = null
              api.close()
              options.onSuccess?.()
            }}
          />
        ),
        onClose: () => {
          sudoKeyRef.current = null
          const active = pendingSudoRef.current
          pendingSudoRef.current = null
          if (active && !active.settled) {
            active.settled = true
            try {
              active.request.onCancel?.()
            } catch {
              /* ignore */
            }
          }
        },
      })
      sudoKeyRef.current = key
    },
    [sidebar],
  )

  const unlockVaultForAction = useCallback(
    (reason: string): Promise<Uint8Array<ArrayBuffer> | null> => {
      return new Promise((resolve) => {
        let settled = false
        const finish = (value: Uint8Array<ArrayBuffer> | null) => {
          if (settled) return
          settled = true
          resolve(value)
        }
        const attempt = async (): Promise<Uint8Array<ArrayBuffer> | null> => {
          let active = mekRef.current
          if (!active) {
            try {
              active = await ensureVaultReadyForUse()
            } catch {
              active = null
            }
          }
          return active
        }
        void attempt().then((active) => {
          if (active) {
            finish(active)
            return
          }
          requestSudo({
            reason,
            onSuccess: () => {
              void attempt().then((latest) => finish(latest))
            },
            onCancel: () => finish(null),
          })
        })
      })
    },
    [ensureVaultReadyForUse, requestSudo],
  )

  const ensureIdentityMaterial = useCallback(
    async (mekBytes: Uint8Array<ArrayBuffer>): Promise<IdentityMaterial> => {
      if (identityRef.current) return identityRef.current
      const context = await getMyIdentityKey()
      if (!context) throw new Error('Sign in to unlock workspace keys')
      if (context.identity) {
        let privateKey: JsonWebKey
        try {
          privateKey = await unwrapIdentityPrivateKey(context.identity.wrappedPrivateKey, mekBytes)
        } catch {
          throw new Error('Could not unlock your identity key with this vault key')
        }
        const material: IdentityMaterial = {
          userId: context.userId,
          keyId: context.identity.keyId,
          publicKey: context.identity.publicKey,
          privateKey,
        }
        identityRef.current = material
        return material
      }
      const pair = await generateIdentityKeyPair()
      const keyId = `idk_${crypto.randomUUID()}`
      const wrappedPrivateKey = await wrapIdentityPrivateKey(pair.privateKey, mekBytes)
      await registerIdentityKey({
        data: {
          keyId,
          publicKey: JSON.stringify(pair.publicKey),
          algorithm: IDENTITY_KEY_ALGORITHM,
          wrappedPrivateKey,
        },
      })
      const material: IdentityMaterial = {
        userId: context.userId,
        keyId,
        publicKey: pair.publicKey,
        privateKey: pair.privateKey,
      }
      identityRef.current = material
      return material
    },
    [],
  )

  const ensureIdentityKey = useCallback(async (): Promise<void> => {
    if (identityRef.current) return
    let mekBytes = mekRef.current
    if (!mekBytes) {
      try {
        mekBytes = await ensureVaultReadyForUse()
      } catch {
        return
      }
    }
    if (!mekBytes) return
    await ensureIdentityMaterial(mekBytes)
  }, [ensureIdentityMaterial, ensureVaultReadyForUse])

  const fanoutWorkspaceKey = useCallback(
    async (
      workspaceId: string,
      activeKey: { id: string; epoch: number },
      wdek: Uint8Array<ArrayBuffer>,
    ): Promise<void> => {
      const fanout = await getWorkspaceKeyFanout({ data: { workspaceId } })
      if (fanout.activeKey.id !== activeKey.id) return
      for (const recipient of fanout.recipients) {
        const wrappedWdek = await wrapWorkspaceKeyForRecipient({
          wdek,
          recipientPublicKey: recipient.publicKey,
          workspaceId,
          workspaceKeyId: fanout.activeKey.id,
          epoch: fanout.activeKey.epoch,
          recipientUserId: recipient.userId,
          recipientKeyId: recipient.keyId,
        })
        await putWorkspaceKeyEnvelope({
          data: {
            workspaceId,
            workspaceKeyId: fanout.activeKey.id,
            recipientUserId: recipient.userId,
            recipientKeyId: recipient.keyId,
            wrappedWdek,
          },
        })
      }
    },
    [],
  )

  const loadWorkspaceKeyring = useCallback(
    (
      workspaceId: string,
      force = false,
      requestGrant = true,
    ): Promise<CachedWorkspaceKeyring> => {
      if (force) {
        clearWorkspaceKeyCache(workspaceId)
      } else {
        const cached = workspaceKeyCacheRef.current.get(workspaceId)
        if (cached) return Promise.resolve(cached)
        const inflight = workspaceKeyInflightRef.current.get(workspaceId)
        if (inflight) return inflight
      }
      const run = (async (): Promise<CachedWorkspaceKeyring> => {
        const mekBytes = mekRef.current
        if (!mekBytes) throw new Error('Unlock your vault to access workspace keys')
        let state = await getWorkspaceKeyState({ data: { workspaceId } })
        const initialScheme = state.scheme
        const identity = await ensureIdentityMaterial(mekBytes)
        const byId = new Map<string, CachedWorkspaceKeyEntry>()
        const byEpoch = new Map<number, CachedWorkspaceKeyEntry>()
        if (!state.activeKey && (state.canManage || state.isOwner)) {
          const nextEpoch = (state.keys[0]?.epoch ?? 0) + 1
          const wdek = generateWdek()
          const keyId = `wsk_${crypto.randomUUID()}`
          const wrappedWdek = await wrapWorkspaceKeyForRecipient({
            wdek,
            recipientPublicKey: identity.publicKey,
            workspaceId,
            workspaceKeyId: keyId,
            epoch: nextEpoch,
            recipientUserId: identity.userId,
            recipientKeyId: identity.keyId,
          })
          const created = await bootstrapWorkspaceKey({
            data: {
              workspaceId,
              id: keyId,
              epoch: nextEpoch,
              recipientKeyId: identity.keyId,
              wrappedWdek,
            },
          })
          if (created.created) {
            const entry: CachedWorkspaceKeyEntry = { wdek, keyId: created.id, epoch: created.epoch }
            byId.set(entry.keyId, entry)
            byEpoch.set(entry.epoch, entry)
          } else {
            wdek.fill(0)
          }
          state = await getWorkspaceKeyState({ data: { workspaceId } })
          if (state.scheme !== initialScheme) {
            void refreshShell({ force: true }).catch(() => undefined)
          }
        } else if (!state.activeKey && state.keys.length === 0) {
          throw new Error('An admin must initialize this workspace key before it can be used')
        }
        for (const key of state.keys) {
          if (byId.has(key.id) || !key.envelope) continue
          const wdek = await unwrapWorkspaceKeyFromEnvelope({
            wrappedEnvelope: key.envelope.wrappedWdek,
            recipientPrivateKey: identity.privateKey,
            workspaceId,
            workspaceKeyId: key.id,
            epoch: key.epoch,
            recipientUserId: identity.userId,
            recipientKeyId: identity.keyId,
          })
          const entry: CachedWorkspaceKeyEntry = { wdek, keyId: key.id, epoch: key.epoch }
          byId.set(key.id, entry)
          byEpoch.set(key.epoch, entry)
        }
        if (state.activeKey && !byId.has(state.activeKey.id)) {
          if (requestGrant) {
            const requestKey = `${state.activeKey.id}:${identity.keyId}`
            if (workspaceKeyRequestedRef.current.get(workspaceId) !== requestKey) {
              workspaceKeyRequestedRef.current.set(workspaceId, requestKey)
              try {
                await requestWorkspaceKeyGrant({ data: { workspaceId } })
              } catch {
                workspaceKeyRequestedRef.current.delete(workspaceId)
              }
            }
          }
          throw new Error(
            'Waiting for a workspace keyholder to grant this device access to the workspace key',
          )
        }
        const ring: CachedWorkspaceKeyring = {
          state,
          byId,
          byEpoch,
          userId: identity.userId,
        }
        workspaceKeyCacheRef.current.set(workspaceId, ring)
        return ring
      })()
      workspaceKeyInflightRef.current.set(workspaceId, run)
      return run.finally(() => {
        if (workspaceKeyInflightRef.current.get(workspaceId) === run) {
          workspaceKeyInflightRef.current.delete(workspaceId)
        }
      })
    },
    [clearWorkspaceKeyCache, ensureIdentityMaterial],
  )

  const resolveScopeKey = useCallback(
    async (
      workspaceId: string | null,
      options?: { keyId?: string | null; epoch?: number | null },
    ): Promise<ResolvedVaultKey> => {
      const mekBytes = mekRef.current
      if (!mekBytes) throw new Error('Unlock your vault to access encrypted items')
      if (!workspaceId) return { key: mekBytes, scheme: 'mek', workspaceId: null }
      const ring = await loadWorkspaceKeyring(workspaceId)
      if (ring.state.scheme === 'legacy') {
        if (ring.state.isOwner) {
          return { key: mekBytes, scheme: 'legacy', workspaceId }
        }
        throw new Error(
          'This workspace is legacy and has no workspace key, so encrypted items cannot be shared. Create a new workspace to enable workspace keys.',
        )
      }
      const requestedId = options?.keyId ?? null
      const requestedEpoch = options?.epoch ?? null
      const entry = requestedId
        ? ring.byId.get(requestedId)
        : requestedEpoch !== null
          ? ring.byEpoch.get(requestedEpoch)
          : ring.state.activeKey
            ? ring.byId.get(ring.state.activeKey.id)
            : undefined
      if (!entry) {
        throw new Error('The workspace key for this item is not available on this device')
      }
      return {
        key: entry.wdek,
        scheme: 'wdek_v1',
        workspaceId,
        keyId: entry.keyId,
        epoch: entry.epoch,
      }
    },
    [loadWorkspaceKeyring],
  )

  const rewrapWorkspaceObjects = useCallback(
    async (workspaceId: string, ring: CachedWorkspaceKeyring): Promise<void> => {
      const activeKey = ring.state.activeKey
      if (!activeKey || ring.state.keys.length <= 1) return
      const activeEntry = ring.byId.get(activeKey.id)
      if (!activeEntry) return
      if (workspaceRewrapAttemptedRef.current.get(workspaceId) === activeKey.id) return
      workspaceRewrapAttemptedRef.current.set(workspaceId, activeKey.id)
      try {
        const result = await listWorkspaceObjectRewrapCandidates({ data: { workspaceId } })
        if (
          !result.activeKey ||
          result.activeKey.id !== activeKey.id ||
          result.activeKey.epoch !== activeKey.epoch
        ) {
          workspaceRewrapAttemptedRef.current.delete(workspaceId)
          return
        }
        let changed = 0
        for (const candidate of result.candidates) {
          if (candidate.workspaceKeyId === activeKey.id) continue
          const oldEntry = ring.byId.get(candidate.workspaceKeyId)
          if (!oldEntry || oldEntry.epoch !== candidate.epoch) continue
          try {
            const fromDekAad = workspaceObjectDekAad({
              workspaceId,
              objectId: candidate.id,
              workspaceKeyId: candidate.workspaceKeyId,
              epoch: candidate.epoch,
            })
            const toDekAad = workspaceObjectDekAad({
              workspaceId,
              objectId: candidate.id,
              workspaceKeyId: activeKey.id,
              epoch: activeKey.epoch,
            })
            const wrappedDek = await rewrapDekBase64({
              wrappedDek: candidate.wrappedDek,
              fromKey: oldEntry.wdek,
              fromAad: fromDekAad,
              toKey: activeEntry.wdek,
              toAad: toDekAad,
            })
            if (wrappedDek === candidate.wrappedDek) continue
            const applied = await rewrapWorkspaceObjectDek({
              data: {
                workspaceId,
                kind: candidate.kind,
                id: candidate.id,
                fromKeyId: candidate.workspaceKeyId,
                fromEpoch: candidate.epoch,
                fromWrappedDek: candidate.wrappedDek,
                toKeyId: activeKey.id,
                toEpoch: activeKey.epoch,
                wrappedDek,
              },
            })
            if (applied.updated) changed += 1
          } catch {
            /* object will migrate on its next edit or share rotation */
          }
        }
        if (changed > 0 && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
          window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
        }
      } catch {
        workspaceRewrapAttemptedRef.current.delete(workspaceId)
      }
    },
    [],
  )

  const migrateLegacyWorkspaceObjects = useCallback(
    async (workspaceId: string, ring: CachedWorkspaceKeyring): Promise<void> => {
      const activeKey = ring.state.activeKey
      if (!activeKey) return
      const activeEntry = ring.byId.get(activeKey.id)
      if (!activeEntry) return
      const mekBytes = mekRef.current
      if (!mekBytes) return
      if (workspaceLegacyMigrationRef.current.get(workspaceId) === activeKey.id) return
      workspaceLegacyMigrationRef.current.set(workspaceId, activeKey.id)
      try {
        await flushPendingNow().catch(() => undefined)
        const pending = await listPending().catch(() => [])
        const pendingKeys = new Set(pending.map((entry) => entry.key))
        const [vaultRows, totpRows] = await Promise.all([getVaultSecrets(), getTotpSecrets()])
        const dataAadFor = (id: string) =>
          workspaceObjectDataAad({ workspaceId, objectId: id })
        const dekAadFor = (id: string) =>
          workspaceObjectDekAad({
            workspaceId,
            objectId: id,
            workspaceKeyId: activeKey.id,
            epoch: activeKey.epoch,
          })
        const keyPatch = workspaceKeyMetadataPatch({
          scheme: 'wdek_v1',
          workspaceId,
          keyId: activeKey.id,
          epoch: activeKey.epoch,
        })
        const isLocalPersonal = workspaceId === ring.userId
        const belongs = (row: {
          userId?: string
          workspaceId?: string | null
          workspaceIds?: string[]
          metadata?: string | null
        }): boolean => {
          const meta = parseMetadataRecord(row.metadata)
          const ids = new Set<string>()
          if (row.workspaceId) ids.add(row.workspaceId)
          for (const id of row.workspaceIds ?? []) {
            if (id) ids.add(id)
          }
          for (const key of ['workspaceId', 'projectId']) {
            const attached = meta[key]
            if (typeof attached === 'string' && attached) ids.add(attached)
          }
          for (const id of ids) {
            if (id !== workspaceId) return false
          }
          if (isLocalPersonal) return row.userId === workspaceId
          return ids.has(workspaceId)
        }
        const rewrapExistingDek = async (
          sourceDek: string | null,
          id: string,
          shared: boolean,
        ): Promise<{ ok: boolean; wrapped: string | null }> => {
          if (!sourceDek || !sourceDek.trim()) return { ok: true, wrapped: null }
          try {
            return {
              ok: true,
              wrapped: await rewrapDekBase64({
                wrappedDek: sourceDek.trim(),
                fromKey: mekBytes,
                toKey: activeEntry.wdek,
                toAad: dekAadFor(id),
              }),
            }
          } catch {
            return { ok: !shared, wrapped: null }
          }
        }
        const legacyUnseal = async (
          raw: Record<string, string | null>,
          fields: readonly string[],
          dek: string | null,
        ): Promise<Record<string, string | null> | null> => {
          const unsealed = await unsealFields(
            { ...raw, dek: dek ?? null },
            fields,
            mekBytes,
          )
          for (const field of fields) {
            const value = raw[field]
            if (
              typeof value === 'string' &&
              value.trim() &&
              looksEncrypted(value) &&
              unsealed[field] === value
            ) {
              return null
            }
          }
          return unsealed
        }

        let changedVault = false
        for (const row of vaultRows) {
          if (pendingKeys.has(`vault:${row.id}`)) continue
          if (parseWorkspaceObjectKeyMeta(row.metadata)) continue
          if (!belongs(row)) continue
          try {
            const rawFields: Record<string, string | null> = {
              name: row.name,
              username: row.username,
              password: row.password,
              url: row.url,
              notes: row.notes,
              customFields: row.customFields,
              cardNumber: row.cardNumber,
              cardholderName: row.cardholderName,
              cardExpiry: row.cardExpiry,
              cardCVV: row.cardCVV,
              cardPIN: row.cardPIN,
            }
            const unsealed = await legacyUnseal(rawFields, VAULT_ENCRYPTED_FIELDS, row.dek)
            if (!unsealed) continue
            const shared = Boolean(row.isPublic || row.isGuest || row.isShared)
            const preserved = await rewrapExistingDek(row.dek, row.id, shared)
            if (!preserved.ok) continue
            const sealed = await sealFields(
              unsealed,
              VAULT_ENCRYPTED_FIELDS,
              activeEntry.wdek,
              preserved.wrapped,
              dataAadFor(row.id),
              dekAadFor(row.id),
            )
            const nextMeta: Record<string, unknown> = {
              ...parseMetadataRecord(row.metadata),
              ...keyPatch,
              dek: sealed.wrappedDek,
            }
            for (const field of VAULT_ENCRYPTED_FIELDS) delete nextMeta[field]
            const fields: Record<string, string | null> = {}
            for (const field of VAULT_ENCRYPTED_FIELDS) {
              if (field === 'name') continue
              fields[field] = sealed.encryptedFields[field] ?? null
            }
            const result = await migrateLegacyWorkspaceObject({
              data: {
                workspaceId,
                kind: 'vault',
                id: row.id,
                keyId: activeKey.id,
                epoch: activeKey.epoch,
                expectedMetadata: row.metadata ?? null,
                metadata: JSON.stringify(nextMeta),
                title: sealed.encryptedFields.name ?? row.name,
                fields,
              },
            })
            if (result.updated) changedVault = true
          } catch {
            /* leave this legacy item readable via MEK until its next edit */
          }
        }

        let changedTotp = false
        for (const row of totpRows) {
          if (pendingKeys.has(`totp:${row.id}`)) continue
          if (parseWorkspaceObjectKeyMeta(row.metadata)) continue
          if (!belongs(row)) continue
          try {
            const rawFields: Record<string, string | null> = {
              issuer: row.issuer,
              accountName: row.accountName,
              url: row.url,
              secretKey: row.encryptedSecret,
            }
            const unsealed = await legacyUnseal(rawFields, TOTP_FIELDS, row.dek)
            if (!unsealed) continue
            const shared = Boolean(row.isPublic || row.isGuest || row.isShared)
            const preserved = await rewrapExistingDek(row.dek, row.id, shared)
            if (!preserved.ok) continue
            const sealed = await sealFields(
              unsealed,
              TOTP_FIELDS,
              activeEntry.wdek,
              preserved.wrapped,
              dataAadFor(row.id),
              dekAadFor(row.id),
            )
            const secret = sealed.encryptedFields.secretKey
            if (!secret) continue
            const nextMeta: Record<string, unknown> = {
              ...parseMetadataRecord(row.metadata),
              issuer: sealed.encryptedFields.issuer ?? null,
              accountName: sealed.encryptedFields.accountName ?? null,
              url: sealed.encryptedFields.url ?? null,
              ...keyPatch,
              dek: sealed.wrappedDek,
            }
            const result = await migrateLegacyWorkspaceObject({
              data: {
                workspaceId,
                kind: 'totp',
                id: row.id,
                keyId: activeKey.id,
                epoch: activeKey.epoch,
                expectedMetadata: row.metadata ?? null,
                metadata: JSON.stringify(nextMeta),
                encryptedSecret: secret,
              },
            })
            if (result.updated) changedTotp = true
          } catch {
            /* leave this legacy authenticator readable via MEK until its next edit */
          }
        }

        if (changedVault && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
        }
        if (changedTotp && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
        }
      } catch {
        workspaceLegacyMigrationRef.current.delete(workspaceId)
      }
    },
    [],
  )

  const ensureWorkspaceKey = useCallback(
    async (
      workspaceId: string,
      options?: { force?: boolean; requestGrant?: boolean },
    ): Promise<void> => {
      if (!workspaceId || !mekRef.current) return
      const ring = await loadWorkspaceKeyring(
        workspaceId,
        options?.force === true,
        options?.requestGrant !== false,
      )
      if (!ring.state.activeKey) return
      const activeEntry = ring.byId.get(ring.state.activeKey.id)
      if (!activeEntry) return
      await fanoutWorkspaceKey(workspaceId, ring.state.activeKey, activeEntry.wdek)
      void migrateLegacyWorkspaceObjects(workspaceId, ring).catch(() => undefined)
      void rewrapWorkspaceObjects(workspaceId, ring).catch(() => undefined)
    },
    [
      fanoutWorkspaceKey,
      loadWorkspaceKeyring,
      migrateLegacyWorkspaceObjects,
      rewrapWorkspaceObjects,
    ],
  )

  const prepareWorkspaceKeyForAction = useCallback(
    async (workspaceId: string, reason: string): Promise<boolean> => {
      let active = mekRef.current
      if (!active) {
        try {
          active = await ensureVaultReadyForUse()
        } catch {
          active = null
        }
      }
      if (active) {
        let hasActiveKey = false
        try {
          const state = await getWorkspaceKeyState({ data: { workspaceId } })
          hasActiveKey = state.scheme === 'wdek_v1' && Boolean(state.activeKey)
        } catch {
          hasActiveKey = false
        }
        if (hasActiveKey) {
          await ensureWorkspaceKey(workspaceId).catch(() => undefined)
          return true
        }
        await ensureWorkspaceKey(workspaceId, { force: true })
        return true
      }
      try {
        const state = await getWorkspaceKeyState({ data: { workspaceId } })
        if (state.scheme === 'wdek_v1' && state.activeKey) return true
      } catch {
        /* unlock below so we can initialize or surface the real error */
      }
      const unlocked = await unlockVaultForAction(reason)
      if (!unlocked) return false
      await ensureWorkspaceKey(workspaceId, { force: true })
      return true
    },
    [ensureVaultReadyForUse, ensureWorkspaceKey, unlockVaultForAction],
  )

  const requireVaultUnlocked = useCallback(
    (
      reason: string,
      run: (mekBytes: Uint8Array<ArrayBuffer>) => Promise<void> | void,
      onCancel?: () => void,
    ) => {
      void unlockVaultForAction(reason).then(async (active) => {
        if (!active) {
          onCancel?.()
          return
        }
        await run(active)
      })
    },
    [unlockVaultForAction],
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onRemote = (event: Event) => {
      const detail = (event as CustomEvent<RemoteRealtimeDetail | null>).detail
      if (!detail || detail.kind !== 'workspace' || !detail.workspaceId) return
      const workspaceId = detail.workspaceId
      const payload = detail.payload ?? {}
      const localUserId = identityRef.current?.userId ?? null
      if (payload.workspaceKeyRequest === true) {
        const requesterUserId =
          typeof payload.requesterUserId === 'string' ? payload.requesterUserId : null
        if (requesterUserId && localUserId && requesterUserId === localUserId) return
        if (!mekRef.current) return
        void ensureWorkspaceKey(workspaceId, { force: true, requestGrant: false }).catch(
          () => undefined,
        )
        return
      }
      if (payload.workspaceKeyGranted === true) {
        const recipientUserId =
          typeof payload.recipientUserId === 'string' ? payload.recipientUserId : null
        if (recipientUserId && localUserId && recipientUserId !== localUserId) return
        clearWorkspaceKeyCache(workspaceId)
        if (!mekRef.current) return
        void ensureWorkspaceKey(workspaceId, { force: true, requestGrant: false })
          .then(() => {
            window.dispatchEvent(new CustomEvent('kylrix:vault-changed'))
            window.dispatchEvent(new CustomEvent('kylrix:totp-changed'))
          })
          .catch(() => undefined)
        return
      }
      if (payload.permissionsUpdated === true && payload.keychainScope === false) {
        clearWorkspaceKeyCache(workspaceId)
        if (!mekRef.current) return
        void ensureWorkspaceKey(workspaceId, { force: true, requestGrant: false }).catch(
          () => undefined,
        )
        return
      }
      if (payload.removed === true || payload.left === true || payload.deleted === true) {
        clearWorkspaceKeyCache(workspaceId)
        if (!mekRef.current) return
        void ensureWorkspaceKey(workspaceId, { force: true, requestGrant: false }).catch(
          () => undefined,
        )
      }
    }
    window.addEventListener('kylrix-remote-change', onRemote)
    return () => window.removeEventListener('kylrix-remote-change', onRemote)
  }, [clearWorkspaceKeyCache, ensureWorkspaceKey])

  const unlockWithPassword = useCallback(
    async (password: string): Promise<Uint8Array<ArrayBuffer>> => {
      const rows = await refreshKeychain()
      const entry =
        rows.find((item) => item.type === 'password' && !item.isPending) ??
        rows.find((item) => item.type === 'password')
      if (!entry) throw new Error('This account does not have a master password yet.')
      const derived = await deriveMekFromMasterPassword({
        password,
        salt: entry.salt,
        wrappedKey: entry.wrappedKey,
        params: entry.params,
        isArgon: entry.isArgon,
      })
      if (!derived) throw new Error('That master password did not unlock the vault.')
      applyMek(derived)
      await ensureManagedConvenience(derived)
      if (!entry.isArgon) {
        try {
          const wrapped = await wrapMekForPassword(password, derived)
          await saveVaultKeychain({ data: wrapped })
          await refreshKeychain()
        } catch {
          /* upgrading the KDF is best-effort */
        }
      }
      return derived
    },
    [applyMek, ensureManagedConvenience, refreshKeychain],
  )

  const unlockWithPasskey = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      let userId: string | null = null
      try {
        const session = await getCurrentSession()
        userId = session?.id ?? null
        if (userId) {
          void writeCache<CachedVaultUser>(VAULT_USER_CACHE, [
            { name: VAULT_USER_NAME, userId },
          ])
        }
      } catch {
        /* offline: use cached account id below */
      }
      if (!userId) {
        const cachedUsers = await readCache<CachedVaultUser>(VAULT_USER_CACHE).catch(() => [])
        const cached =
          cachedUsers.find((row) => row.name === VAULT_USER_NAME) ?? cachedUsers.at(0) ?? null
        if (cached && typeof cached.userId === 'string' && cached.userId) {
          userId = cached.userId
        }
      }
      if (!userId) throw new Error('Sign in to unlock your vault with a passkey.')
      const rows = await refreshKeychain()
      const result = await unlockMekWithPasskey({
        entries: rows,
        signal,
      })
      if (!result.ok) {
        if (result.reason === 'cancelled') return false
        if (result.reason === 'no-passkeys') {
          throw new Error(
            'No passkey with vault unlock support is registered. Legacy passkeys cannot unlock the vault; use your master password or add a new passkey from an unlocked vault.',
          )
        }
        throw new Error(result.error || 'Passkey unlock failed.')
      }
      applyMek(result.mek)
      await ensureManagedConvenience(result.mek)
      return true
    },
    [applyMek, ensureManagedConvenience, refreshKeychain],
  )

  const setupVault = useCallback(
    async (password: string): Promise<Uint8Array<ArrayBuffer>> => {
      if (password.length < VAULT_MIN_PASSWORD_LENGTH) {
        throw new Error(`Use at least ${VAULT_MIN_PASSWORD_LENGTH} characters`)
      }
      const rows = await refreshKeychain()
      const existingLocal = rows.find((item) => item.type === 'password' && !item.isPending)
      if (existingLocal) {
        throw new Error('A master password already exists for this account')
      }
      const current = await refreshStatus()
      if (current.personalKeychain) {
        throw new Error('You already have a personal unlock method for this vault')
      }
      let mekBytes: Uint8Array<ArrayBuffer> | null = null
      try {
        const provisioned = await ensureVaultProvisioned({ data: { replaceBroken: true } })
        if (provisioned.active) {
          const candidate = bytesFromBase64(provisioned.rawUserMekBase64)
          if (candidate.length === 32) mekBytes = candidate
        }
      } catch {
        /* fall back to a fresh random key */
      }
      if (!mekBytes) mekBytes = crypto.getRandomValues(new Uint8Array(32))
      const wrapped = await wrapMekForPassword(password, mekBytes)
      await createVaultKeychain({
        data: { wrappedKey: wrapped.wrappedKey, salt: wrapped.salt, params: wrapped.params },
      })
      applyMek(mekBytes)
      await refreshKeychain()
      await refreshStatus()
      await ensureManagedConvenience(mekBytes)
      return mekBytes
    },
    [applyMek, ensureManagedConvenience, refreshKeychain, refreshStatus],
  )

  const changeMasterPassword = useCallback(
    async (newPassword: string): Promise<void> => {
      const currentMek = mekRef.current
      if (!currentMek) throw new Error('Unlock your vault first')
      if (newPassword.length < VAULT_MIN_PASSWORD_LENGTH) {
        throw new Error(`Use at least ${VAULT_MIN_PASSWORD_LENGTH} characters`)
      }
      const wrapped = await wrapMekForPassword(newPassword, currentMek)
      const roundtrip = await deriveMekFromMasterPassword({
        password: newPassword,
        salt: wrapped.salt,
        wrappedKey: wrapped.wrappedKey,
        params: wrapped.params,
        isArgon: true,
      })
      if (!roundtrip || roundtrip.length !== 32) {
        throw new Error('Could not verify the new master password')
      }
      await saveVaultKeychain({ data: wrapped })
      await refreshKeychain()
      await ensureManagedConvenience(currentMek)
    },
    [ensureManagedConvenience, refreshKeychain],
  )

  const lock = useCallback(() => {
    applyMek(null)
  }, [applyMek])

  const value = useMemo<VaultSessionValue>(
    () => ({
      mek,
      setMek,
      isUnlocked: Boolean(mek),
      lock,
      resolveScopeKey,
      ensureWorkspaceKey,
      prepareWorkspaceKeyForAction,
      ensureIdentityKey,
      unlockVaultForAction,
      keychain,
      status,
      refreshKeychain,
      refreshStatus,
      requestSudo,
      openSudo: requestSudo,
      closeSudo,
      ensureVaultReadyForUse,
      requireVaultUnlocked,
      unlockWithPassword,
      unlockWithPasskey,
      usePasskeysByDefault,
      setUsePasskeysByDefault,
      setupVault,
      changeMasterPassword,
    }),
    [
      mek,
      setMek,
      lock,
      resolveScopeKey,
      ensureWorkspaceKey,
      prepareWorkspaceKeyForAction,
      ensureIdentityKey,
      unlockVaultForAction,
      keychain,
      status,
      refreshKeychain,
      refreshStatus,
      requestSudo,
      closeSudo,
      ensureVaultReadyForUse,
      requireVaultUnlocked,
      unlockWithPassword,
      unlockWithPasskey,
      usePasskeysByDefault,
      setUsePasskeysByDefault,
      setupVault,
      changeMasterPassword,
    ],
  )

  return <VaultSessionContext.Provider value={value}>{children}</VaultSessionContext.Provider>
}

export function useVaultSession(): VaultSessionValue {
  const context = useContext(VaultSessionContext)
  if (!context) throw new Error('useVaultSession must be used inside VaultSessionProvider')
  return context
}
