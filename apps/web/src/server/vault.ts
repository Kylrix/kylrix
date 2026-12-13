import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { totpSecrets, keychain, vaultItems } from './db/schema'

export type VaultItem = {
  id: string
  type: string
  itemType: string
  createdAt: string
  updatedAt: string
  workspaceId: string | null
}

export type TotpItem = {
  id: string
  createdAt: string
}

const LIST_LIMIT = 500

function readItemType(metadata: string | null, fallback: string): string {
  if (!metadata) return fallback
  try {
    const parsed = JSON.parse(metadata) as { itemType?: unknown; type?: unknown }
    if (typeof parsed.itemType === 'string' && parsed.itemType) return parsed.itemType
    if (typeof parsed.type === 'string' && parsed.type) return parsed.type
    return fallback
  } catch {
    return fallback
  }
}

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

export const listVaultItems = createServerFn({ method: 'GET' }).handler(
  async (): Promise<VaultItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select({
        id: vaultItems.id,
        type: vaultItems.type,
        metadata: vaultItems.metadata,
        workspaceId: vaultItems.workspaceId,
        createdAt: vaultItems.createdAt,
        updatedAt: vaultItems.updatedAt,
      })
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, false)))
      .orderBy(desc(vaultItems.updatedAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      itemType: readItemType(row.metadata, row.type),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      workspaceId: row.workspaceId,
    }))
  },
)

export const listTotpSecrets = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TotpItem[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select({ id: totpSecrets.id, createdAt: totpSecrets.createdAt })
      .from(totpSecrets)
      .where(eq(totpSecrets.userId, userId))
      .orderBy(desc(totpSecrets.createdAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => ({ id: row.id, createdAt: row.createdAt }))
  },
)

export type VaultKeychainEntry = {
  id: string
  account: string
  type: string
  wrappedKey: string
  salt: string
  params: unknown
  isArgon: boolean
  isPending: boolean
}

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    return {}
  }
  return {}
}

function metadataString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.trim() ? value : null
}

export const getVaultKeychain = createServerFn({ method: 'GET' }).handler(
  async (): Promise<VaultKeychainEntry[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select()
      .from(keychain)
      .where(eq(keychain.userId, userId))
      .limit(20)

    return rows.map((row) => {
      const meta = parseMetadata(row.metadata)
      const salt = row.nonce ?? (typeof meta.salt === 'string' ? meta.salt : '')
      const params = meta.params ?? null
      const paramsIsArgon =
        typeof params === 'string'
          ? params.includes('Argon2id')
          : Boolean(params && typeof params === 'object' && 'algo' in params && (params as { algo?: unknown }).algo === 'Argon2id')
      const isArgon =
        row.type === 'password' &&
        (salt.length === 32 || salt.length === 44 || paramsIsArgon || meta.isArgon === true)
      return {
        id: row.id,
        account: row.account,
        type: row.type,
        wrappedKey: row.encryptedPayload,
        salt,
        params,
        isArgon,
        isPending: meta.isPending === true,
      }
    })
  },
)

export type VaultSecretRow = {
  id: string
  type: string
  itemType: string
  storageVersion: number
  workspaceId: string | null
  updatedAt: string
  name: string
  username: string | null
  password: string | null
  url: string | null
  notes: string | null
  customFields: string | null
  cardNumber: string | null
  cardholderName: string | null
  cardExpiry: string | null
  cardCVV: string | null
  cardPIN: string | null
  dek: string | null
}

export const getVaultSecrets = createServerFn({ method: 'GET' }).handler(
  async (): Promise<VaultSecretRow[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select()
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), eq(vaultItems.isTrashed, false)))
      .orderBy(desc(vaultItems.updatedAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => {
      const meta = parseMetadata(row.metadata)
      return {
        id: row.id,
        type: row.type,
        itemType: readItemType(row.metadata, row.type),
        storageVersion: Number(row.storageVersion) >= 2 ? 2 : 1,
        workspaceId: row.workspaceId,
        updatedAt: row.updatedAt,
        name: row.title || metadataString(meta, 'name') || '',
        username: row.username ?? metadataString(meta, 'username'),
        password: row.password ?? row.encryptedData ?? metadataString(meta, 'password'),
        url: row.url ?? metadataString(meta, 'url'),
        notes: row.notes ?? metadataString(meta, 'notes'),
        customFields: row.customFields ?? metadataString(meta, 'customFields'),
        cardNumber: row.cardNumber ?? metadataString(meta, 'cardNumber'),
        cardholderName: row.cardholderName ?? metadataString(meta, 'cardholderName'),
        cardExpiry: row.cardExpiry ?? metadataString(meta, 'cardExpiry'),
        cardCVV: row.cardCVV ?? metadataString(meta, 'cardCVV'),
        cardPIN: row.cardPIN ?? metadataString(meta, 'cardPIN'),
        dek: metadataString(meta, 'dek'),
      }
    })
  },
)
