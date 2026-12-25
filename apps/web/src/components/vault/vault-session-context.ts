import { createContext, useContext } from 'react'
import type { VaultKeychainEntry } from '../../server/vault'
import type { VaultSecurityStatus } from '../../server/vault-security'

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

export type VaultSessionValue = {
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

export const VaultSessionContext = createContext<VaultSessionValue | null>(null)

export function useVaultSession(): VaultSessionValue {
  const context = useContext(VaultSessionContext)
  if (!context) throw new Error('useVaultSession must be used inside VaultSessionProvider')
  return context
}
