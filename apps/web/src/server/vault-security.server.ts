import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { keychain, managedKeySeals, userConvenienceSessions } from './db/schema'
import {
  disableManagedKeys,
  ensureSealTables,
  getOrCreateUserSealKey,
  hasPersonalKeychain,
  isConvenienceEnabled,
  mintManagedKey,
  provisionManagedVaultForUser,
  resolveManagedMek,
  setConvenienceEnabled,
} from './seal-keys'

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function decodeMekBase64(value: string): Uint8Array | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const buffer = Buffer.from(trimmed, 'base64')
    if (buffer.length !== 32) return null
    return new Uint8Array(buffer)
  } catch {
    return null
  }
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
}

export type VaultSecurityStatus = {
  enabled: boolean
  managed: boolean
  legacy: boolean
  needsMint: boolean
  personalKeychain: boolean
  managedAvailable: boolean
  mode: 'managed' | 'personal' | 'none'
}

const EMPTY_STATUS: VaultSecurityStatus = {
  enabled: false,
  managed: false,
  legacy: false,
  needsMint: false,
  personalKeychain: false,
  managedAvailable: false,
  mode: 'none',
}

export const __serverFn_getVaultSecurityStatus_handler = async (): Promise<VaultSecurityStatus> => {
    const userId = await currentUserId()
    if (!userId) return EMPTY_STATUS
    try {
      await ensureSealTables()
      const [enabled, personalKeychain, managedRows, legacyRows, managedKeychainRows] =
        await Promise.all([
          isConvenienceEnabled(userId),
          hasPersonalKeychain(userId),
          db
            .select({ keychainId: managedKeySeals.keychainId })
            .from(managedKeySeals)
            .where(eq(managedKeySeals.userId, userId))
            .limit(1),
          db
            .select({ id: userConvenienceSessions.id })
            .from(userConvenienceSessions)
            .where(eq(userConvenienceSessions.userId, userId))
            .limit(1),
          db
            .select({ id: keychain.id })
            .from(keychain)
            .where(and(eq(keychain.userId, userId), eq(keychain.type, 'managed')))
            .limit(1),
        ])
      const managed = managedRows.length > 0 || managedKeychainRows.length > 0
      const legacy = legacyRows.length > 0
      const needsMint = enabled && !managed && !legacy
      const mode: VaultSecurityStatus['mode'] = enabled
        ? managed || !personalKeychain
          ? 'managed'
          : 'personal'
        : personalKeychain
          ? 'personal'
          : 'none'
      return {
        enabled,
        managed,
        legacy,
        needsMint,
        personalKeychain,
        managedAvailable: enabled,
        mode,
      }
    } catch {
      return EMPTY_STATUS
    }
  }
export const getVaultSecurityStatus = createServerFn({ method: 'GET' }).handler(__serverFn_getVaultSecurityStatus_handler)

export const __serverFn_ensureManagedConvenience_validator = (input: { rawUserMekBase64?: string }) => ({
    rawUserMekBase64: typeof input.rawUserMekBase64 === 'string' ? input.rawUserMekBase64 : '',
  })
export const __serverFn_ensureManagedConvenience_handler = async ({ data }: { data: ReturnType<typeof __serverFn_ensureManagedConvenience_validator> }): Promise<{ success: boolean; skipped?: boolean; existed?: boolean; managed?: boolean }> => {
      const userId = await currentUserId()
      if (!userId) throw new Error('Unauthorized')
      try {
        await ensureSealTables()
        await getOrCreateUserSealKey(userId).catch(() => null)
        if (!(await isConvenienceEnabled(userId))) return { success: true, skipped: true }
        const rows = await db
          .select({ keychainId: managedKeySeals.keychainId })
          .from(managedKeySeals)
          .where(eq(managedKeySeals.userId, userId))
          .limit(1)
        if (rows.length > 0) return { success: true, existed: true }
        const bytes = decodeMekBase64(data.rawUserMekBase64)
        if (!bytes) return { success: false }
        const mek = Buffer.from(bytes)
        await mintManagedKey(userId, mek)
        mek.fill(0)
        return { success: true, managed: true }
      } catch {
        return { success: false }
      }
    }
export const ensureManagedConvenience = createServerFn({ method: 'POST' }).validator(__serverFn_ensureManagedConvenience_validator).handler(__serverFn_ensureManagedConvenience_handler)

export const __serverFn_ensureVaultProvisioned_validator = (input: { replaceBroken?: boolean } | undefined) => ({
    replaceBroken: input?.replaceBroken === true,
  })
export const __serverFn_ensureVaultProvisioned_handler = async ({ data }: { data: ReturnType<typeof __serverFn_ensureVaultProvisioned_validator> }): Promise<
      | {
          active: true
          rawUserMekBase64: string
          source: 'managed' | 'legacy' | 'created'
          provisioned: boolean
        }
      | { active: false; reason?: string }
    > => {
      const userId = await currentUserId()
      if (!userId) return { active: false }
      try {
        await ensureSealTables()
        await getOrCreateUserSealKey(userId).catch(() => null)
        const provisioned = await provisionManagedVaultForUser(userId, {
          replaceBroken: data.replaceBroken,
        })
        if (!provisioned) return { active: false, reason: 'masterpass_required' }
        const mek = provisioned.mek
        const rawUserMekBase64 = toBase64(mek)
        mek.fill(0)
        return {
          active: true,
          rawUserMekBase64,
          source: provisioned.source,
          provisioned: provisioned.created,
        }
      } catch {
        return { active: false }
      }
    }
export const ensureVaultProvisioned = createServerFn({ method: 'POST' }).validator(__serverFn_ensureVaultProvisioned_validator).handler(__serverFn_ensureVaultProvisioned_handler)

export const __serverFn_resolveConvenienceMek_validator = (input: Record<string, never> | undefined) => input ?? {}
export const __serverFn_resolveConvenienceMek_handler = async (): Promise<
      | {
          active: true
          rawUserMekBase64: string
          expiresAt: null
          source: 'managed' | 'legacy'
        }
      | { active: false }
    > => {
      const userId = await currentUserId()
      if (!userId) return { active: false }
      try {
        const resolved = await resolveManagedMek(userId)
        if (!resolved) return { active: false }
        const mek = resolved.mek
        const rawUserMekBase64 = toBase64(mek)
        mek.fill(0)
        return {
          active: true,
          rawUserMekBase64,
          expiresAt: null,
          source: resolved.source,
        }
      } catch {
        return { active: false }
      }
    }
export const resolveConvenienceMek = createServerFn({ method: 'POST' }).validator(__serverFn_resolveConvenienceMek_validator).handler(__serverFn_resolveConvenienceMek_handler)


export const __serverFn_enableManagedConvenience_validator = (input: { rawUserMekBase64?: string; durationSeconds?: number } | undefined) => ({
      rawUserMekBase64:
        typeof input?.rawUserMekBase64 === 'string' ? input.rawUserMekBase64 : '',
      durationSeconds:
        typeof input?.durationSeconds === 'number' ? input.durationSeconds : undefined,
    })
export const __serverFn_enableManagedConvenience_handler = async ({ data }: { data: ReturnType<typeof __serverFn_enableManagedConvenience_validator> }): Promise<{ success: boolean; expiresAt: null }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Unauthorized')
    await ensureSealTables()
    await setConvenienceEnabled(userId, true)
    await getOrCreateUserSealKey(userId).catch(() => null)
    const rows = await db
      .select({ keychainId: managedKeySeals.keychainId })
      .from(managedKeySeals)
      .where(eq(managedKeySeals.userId, userId))
      .limit(1)
    if (rows.length === 0) {
      const bytes = decodeMekBase64(data.rawUserMekBase64)
      if (!bytes) throw new Error('Unlock your vault first')
      const mek = Buffer.from(bytes)
      await mintManagedKey(userId, mek)
      mek.fill(0)
    }
    return { success: true, expiresAt: null }
  }
export const enableManagedConvenience = createServerFn({ method: 'POST' }).validator(__serverFn_enableManagedConvenience_validator).handler(__serverFn_enableManagedConvenience_handler)

export const __serverFn_disableManagedConvenience_validator = (input: Record<string, never> | undefined) => input ?? {}
export const __serverFn_disableManagedConvenience_handler = async (): Promise<{ success: boolean }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Unauthorized')
    await disableManagedKeys(userId)
    return { success: true }
  }
export const disableManagedConvenience = createServerFn({ method: 'POST' }).validator(__serverFn_disableManagedConvenience_validator).handler(__serverFn_disableManagedConvenience_handler)

