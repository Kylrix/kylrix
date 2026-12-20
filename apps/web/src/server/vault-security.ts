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
import { getWorkspaceAccess, getWorkspaceOwnerId } from './workspaces'

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function decodeMekBase64(value: unknown): Uint8Array | null {
  if (typeof value !== 'string') return null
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

export const getVaultSecurityStatus = createServerFn({ method: 'GET' }).handler(
  async (): Promise<VaultSecurityStatus> => {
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
  },
)

export const ensureManagedConvenience = createServerFn({ method: 'POST' })
  .validator((input: { rawUserMekBase64?: string }) => ({
    rawUserMekBase64: typeof input.rawUserMekBase64 === 'string' ? input.rawUserMekBase64 : '',
  }))
  .handler(
    async ({
      data,
    }): Promise<{ success: boolean; skipped?: boolean; existed?: boolean; managed?: boolean }> => {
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
    },
  )

export const ensureVaultProvisioned = createServerFn({ method: 'POST' })
  .validator((input: { replaceBroken?: boolean } | undefined) => ({
    replaceBroken: input?.replaceBroken === true,
  }))
  .handler(
    async ({
      data,
    }): Promise<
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
    },
  )

export const resolveConvenienceMek = createServerFn({ method: 'POST' })
  .validator((input: Record<string, never> | undefined) => input ?? {})
  .handler(
    async (): Promise<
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
    },
  )


export const resolveWorkspaceKeychainMek = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId?: string } | undefined) => ({
    workspaceId: String(input?.workspaceId ?? '').trim(),
  }))
  .handler(
    async ({
      data,
    }): Promise<
      | {
          active: true
          rawUserMekBase64: string
          ownerUserId: string
          source: 'managed' | 'legacy'
        }
      | { active: false; reason: string }
    > => {
      const userId = await currentUserId()
      if (!userId) return { active: false, reason: 'signed_out' }
      if (!data.workspaceId) return { active: false, reason: 'workspace_required' }
      try {
        const access = await getWorkspaceAccess(userId, data.workspaceId)
        if (!access) return { active: false, reason: 'not_member' }
        if (!access.keychainScope) return { active: false, reason: 'keychain_scope_required' }
        const ownerId = await getWorkspaceOwnerId(data.workspaceId)
        if (!ownerId) return { active: false, reason: 'owner_missing' }
        if (ownerId === userId) return { active: false, reason: 'owner_use_personal' }
        await ensureSealTables()
        if (await hasPersonalKeychain(ownerId)) {
          return { active: false, reason: 'owner_personal_keychain' }
        }
        const resolved = await resolveManagedMek(ownerId)
        if (!resolved) return { active: false, reason: 'owner_keychain_unavailable' }
        const mek = resolved.mek
        const rawUserMekBase64 = toBase64(mek)
        mek.fill(0)
        return {
          active: true,
          rawUserMekBase64,
          ownerUserId: ownerId,
          source: resolved.source,
        }
      } catch {
        return { active: false, reason: 'unavailable' }
      }
    },
  )

export const enableManagedConvenience = createServerFn({ method: 'POST' })
  .validator(
    (input: { rawUserMekBase64?: string; durationSeconds?: number } | undefined) => ({
      rawUserMekBase64:
        typeof input?.rawUserMekBase64 === 'string' ? input.rawUserMekBase64 : '',
      durationSeconds:
        typeof input?.durationSeconds === 'number' ? input.durationSeconds : undefined,
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean; expiresAt: null }> => {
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
  })

export const disableManagedConvenience = createServerFn({ method: 'POST' })
  .validator((input: Record<string, never> | undefined) => input ?? {})
  .handler(async (): Promise<{ success: boolean }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Unauthorized')
    await disableManagedKeys(userId)
    return { success: true }
  })

