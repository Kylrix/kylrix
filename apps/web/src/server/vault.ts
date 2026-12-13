import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import { totpSecrets, keychain, vaultItems } from './db/schema'

export type TotpSecretRow = {
  id: string
  createdAt: string
  encryptedSecret: string
  accountName: string | null
  issuer: string | null
  url: string | null
  dek: string | null
  algorithm: string
  digits: number
  period: number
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

export const getTotpSecrets = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TotpSecretRow[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select()
      .from(totpSecrets)
      .where(eq(totpSecrets.userId, userId))
      .orderBy(desc(totpSecrets.createdAt))
      .limit(LIST_LIMIT)

    return rows.map((row) => {
      const meta = parseMetadata(row.metadata)
      const digits = Number(meta.digits)
      const period = Number(meta.period)
      return {
        id: row.id,
        createdAt: row.createdAt,
        encryptedSecret: row.encryptedSecret,
        accountName: metadataString(meta, 'accountName'),
        issuer: metadataString(meta, 'issuer'),
        url: metadataString(meta, 'url'),
        dek: metadataString(meta, 'dek'),
        algorithm:
          typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1',
        digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
        period: Number.isFinite(period) && period > 0 ? period : 30,
      }
    })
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
