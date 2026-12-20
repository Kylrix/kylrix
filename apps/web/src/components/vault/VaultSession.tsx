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
  getVaultKeychain,
  saveVaultKeychain,
} from '../../server/vault'
import type { VaultKeychainEntry } from '../../server/vault'
import {
  ensureManagedConvenience as ensureManagedConvenienceAction,
  ensureVaultProvisioned,
  getVaultSecurityStatus,
  resolveConvenienceMek,
  resolveWorkspaceKeychainMek,
} from '../../server/vault-security'
import type { VaultSecurityStatus } from '../../server/vault-security'
import {
  bytesToBase64,
  deriveMekFromMasterPassword,
  wrapMekForPassword,
} from '../../lib/vault-crypto'
import { readCache, writeCache } from '../../lib/offline/store'
import { unlockMekWithPasskey } from '../../lib/passkey-client'
import { getCurrentSession } from '../../server/session'
import { getPasskeyRegisterFallbackSeed } from '../../server/passkeys'
import { SudoVaultPanel } from './SudoVaultPanel'

export const VAULT_MIN_PASSWORD_LENGTH = 16

export type SudoIntent = 'unlock' | 'setup' | 'change-masterpass'

export type SudoRequest = {
  intent?: SudoIntent
  reason?: string
  onSuccess?: () => void
  onCancel?: () => void
}

type VaultSessionValue = {
  mek: Uint8Array<ArrayBuffer> | null
  setMek: (mek: Uint8Array<ArrayBuffer> | null) => void
  isUnlocked: boolean
  lock: () => void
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
  ensureManagedConvenience: (mekBytes?: Uint8Array<ArrayBuffer>) => Promise<void>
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
const ACTIVE_WORKSPACE_STORAGE_KEY = 'kylrix_active_workspace'

function readActiveWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = window.localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)
    return stored && stored.trim() ? stored : null
  } catch {
    return null
  }
}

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
  const initialWorkspaceRef = useRef<string | null>(readActiveWorkspaceId())

  const applyMek = useCallback((next: Uint8Array<ArrayBuffer> | null) => {
    const previous = mekRef.current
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
  }, [])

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
      const activeWorkspaceId = readActiveWorkspaceId()
      if (activeWorkspaceId) {
        try {
          const workspaceKey = await resolveWorkspaceKeychainMek({
            data: { workspaceId: activeWorkspaceId },
          })
          if (workspaceKey.active) {
            const bytes = bytesFromBase64(workspaceKey.rawUserMekBase64)
            if (bytes.length === 32) {
              if (mekRef.current) {
                bytes.fill(0)
                return mekRef.current
              }
              applyMek(bytes)
              return bytes
            }
            return null
          }
          if (workspaceKey.reason !== 'owner_use_personal') {
            applyMek(null)
            return null
          }
        } catch {
          applyMek(null)
          return null
        }
      }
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

  useEffect(() => {
    if (typeof window === 'undefined') return
    const syncWorkspaceKey = () => {
      const next = readActiveWorkspaceId()
      if (next === initialWorkspaceRef.current) return
      initialWorkspaceRef.current = next
      vaultReadyInflightRef.current = null
      applyMek(null)
      void ensureVaultReadyForUse()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACTIVE_WORKSPACE_STORAGE_KEY) syncWorkspaceKey()
    }
    window.addEventListener('kylrix:active-workspace-changed', syncWorkspaceKey)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('kylrix:active-workspace-changed', syncWorkspaceKey)
      window.removeEventListener('storage', onStorage)
    }
  }, [applyMek, ensureVaultReadyForUse])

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

  const requireVaultUnlocked = useCallback(
    (
      reason: string,
      run: (mekBytes: Uint8Array<ArrayBuffer>) => Promise<void> | void,
      onCancel?: () => void,
    ) => {
      void (async () => {
        let active = mekRef.current
        if (!active) {
          try {
            active = await ensureVaultReadyForUse()
          } catch {
            active = null
          }
        }
        if (active) {
          await run(active)
          return
        }
        requestSudo({
          reason,
          onSuccess: () => {
            void (async () => {
              let latest = mekRef.current
              if (!latest) {
                try {
                  latest = await ensureVaultReadyForUse()
                } catch {
                  latest = null
                }
              }
              if (!latest) {
                onCancel?.()
                return
              }
              await run(latest)
            })()
          },
          onCancel,
        })
      })()
    },
    [ensureVaultReadyForUse, requestSudo],
  )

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
        userId,
        entries: rows,
        signal,
        fetchFallbackSeed: async (credentialId) => {
          const response = await getPasskeyRegisterFallbackSeed({
            data: { credentialId },
          }).catch(() => null)
          return response && response.success && typeof response.seed === 'string'
            ? response.seed
            : null
        },
      })
      if (!result.ok) {
        if (result.reason === 'cancelled') return false
        if (result.reason === 'no-passkeys') {
          throw new Error('No passkeys are registered for this account.')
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
      ensureManagedConvenience,
    }),
    [
      mek,
      setMek,
      lock,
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
      ensureManagedConvenience,
    ],
  )

  return <VaultSessionContext.Provider value={value}>{children}</VaultSessionContext.Provider>
}

export function useVaultSession(): VaultSessionValue {
  const context = useContext(VaultSessionContext)
  if (!context) throw new Error('useVaultSession must be used inside VaultSessionProvider')
  return context
}
