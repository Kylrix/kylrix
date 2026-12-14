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
  isPublic?: boolean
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
        isPublic: meta.isPublic === true || meta.isGuest === true,
      }
    })
  },
)

export type VaultKeychainParams = Record<string, string | number | boolean | null>

export type VaultKeychainEntry = {
  id: string
  account: string
  type: string
  wrappedKey: string
  salt: string
  params: VaultKeychainParams | string | null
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
      const params = (meta.params ?? null) as VaultKeychainParams | string | null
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
  isPublic?: boolean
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
        isPublic: meta.isPublic === true || meta.isGuest === true,
      }
    })
  },
)

const VAULT_FIELD_KEYS = [
  'username',
  'password',
  'url',
  'notes',
  'customFields',
  'cardNumber',
  'cardholderName',
  'cardExpiry',
  'cardCVV',
  'cardPIN',
] as const

export const createVaultSecret = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string
      type: string
      title: string
      metadata?: string | null
      fields?: Record<string, string | null>
    }) => {
      const fields: Partial<Record<(typeof VAULT_FIELD_KEYS)[number], string | null>> = {}
      for (const key of VAULT_FIELD_KEYS) {
        const value = input.fields?.[key]
        if (typeof value === 'string' && value.length > 0) fields[key] = value
      }
      return {
        id: input.id ? String(input.id).slice(0, 64) : undefined,
        type: String(input.type || 'login').slice(0, 40),
        title: String(input.title).trim().slice(0, 200),
        metadata: input.metadata ? String(input.metadata).slice(0, 20_000) : null,
        fields,
      }
    },
  )
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to save a vault item')
    if (!data.title) throw new Error('Give the item a name')

    const now = new Date().toISOString()
    const id = data.id ?? crypto.randomUUID()

    if (data.id) {
      const existingRows = await db
        .select({ userId: vaultItems.userId })
        .from(vaultItems)
        .where(eq(vaultItems.id, data.id))
        .limit(1)
      const existing = existingRows.at(0)
      if (existing && existing.userId !== userId) {
        throw new Error('Vault item not found')
      }
      if (existing) {
        await db
          .update(vaultItems)
          .set({
            title: data.title,
            type: data.type,
            metadata: data.metadata,
            encryptedData: data.fields.password ?? null,
            username: data.fields.username ?? null,
            password: data.fields.password ?? null,
            url: data.fields.url ?? null,
            notes: data.fields.notes ?? null,
            customFields: data.fields.customFields ?? null,
            cardNumber: data.fields.cardNumber ?? null,
            cardholderName: data.fields.cardholderName ?? null,
            cardExpiry: data.fields.cardExpiry ?? null,
            cardCVV: data.fields.cardCVV ?? null,
            cardPIN: data.fields.cardPIN ?? null,
            updatedAt: now,
          })
          .where(eq(vaultItems.id, id))
        return { id }
      }
    }

    await db.insert(vaultItems).values({
      id,
      userId,
      title: data.title,
      type: data.type,
      encryptedData: data.fields.password ?? null,
      iv: null,
      metadata: data.metadata,
      username: data.fields.username ?? null,
      password: data.fields.password ?? null,
      url: data.fields.url ?? null,
      notes: data.fields.notes ?? null,
      customFields: data.fields.customFields ?? null,
      cardNumber: data.fields.cardNumber ?? null,
      cardholderName: data.fields.cardholderName ?? null,
      cardExpiry: data.fields.cardExpiry ?? null,
      cardCVV: data.fields.cardCVV ?? null,
      cardPIN: data.fields.cardPIN ?? null,
      isTrashed: false,
      isWorkspace: false,
      workspaceId: null,
      storageVersion: 2,
      createdAt: now,
      updatedAt: now,
    })

    return { id }
  })

export const updateVaultSecret = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id: string
      title?: string
      fields?: Record<string, string | null>
    }) => {
      const fields: Partial<Record<(typeof VAULT_FIELD_KEYS)[number], string | null>> = {}
      for (const key of VAULT_FIELD_KEYS) {
        const value = input.fields?.[key]
        if (value === null || typeof value === 'string') fields[key] = value
      }
      return {
        id: String(input.id),
        title: input.title ? String(input.title).trim().slice(0, 200) : null,
        fields,
      }
    },
  )
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a vault item')

    const rows = await db
      .select({ id: vaultItems.id })
      .from(vaultItems)
      .where(and(eq(vaultItems.id, data.id), eq(vaultItems.userId, userId)))
      .limit(1)
    if (rows.length === 0) throw new Error('Vault item not found')

    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() }
    if (data.title) patch.title = data.title
    for (const key of VAULT_FIELD_KEYS) {
      const value = data.fields[key]
      if (value !== undefined) patch[key] = value
    }
    if (data.fields.password !== undefined) patch.encryptedData = data.fields.password

    await db.update(vaultItems).set(patch).where(eq(vaultItems.id, data.id))
    return { id: data.id }
  })

export const deleteVaultSecret = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a vault item')

    await db
      .update(vaultItems)
      .set({ isTrashed: true, updatedAt: new Date().toISOString() })
      .where(and(eq(vaultItems.id, data.id), eq(vaultItems.userId, userId)))

    return { id: data.id }
  })

function mergeShareFlags(metadata: string | null, isPublic: boolean): string {
  const meta = parseMetadata(metadata)
  return JSON.stringify({ ...meta, isPublic, isGuest: isPublic })
}

function isSharedMetadata(metadata: string | null): boolean {
  const meta = parseMetadata(metadata)
  return meta.isPublic === true || meta.isGuest === true
}

export const setVaultSecretPublic = createServerFn({ method: 'POST' })
  .validator((input: { id: string; isPublic: boolean }) => ({
    id: String(input.id),
    isPublic: input.isPublic === true,
  }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a vault item')

    const rows = await db
      .select({ id: vaultItems.id, metadata: vaultItems.metadata })
      .from(vaultItems)
      .where(and(eq(vaultItems.id, data.id), eq(vaultItems.userId, userId)))
      .limit(1)
    const row = rows.at(0)
    if (!row) throw new Error('Vault item not found')

    await db
      .update(vaultItems)
      .set({
        metadata: mergeShareFlags(row.metadata, data.isPublic),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(vaultItems.id, data.id))

    return { id: data.id, isPublic: data.isPublic }
  })

export type PublicVaultSecret = {
  id: string
  itemType: string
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
  updatedAt: string
}

export const getPublicVaultSecret = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<PublicVaultSecret | null> => {
    const rows = await db
      .select()
      .from(vaultItems)
      .where(and(eq(vaultItems.id, data.id), eq(vaultItems.isTrashed, false)))
      .limit(1)
    const row = rows.at(0)
    if (!row || !isSharedMetadata(row.metadata)) return null

    return {
      id: row.id,
      itemType: readItemType(row.metadata, row.type),
      name: row.title || '',
      username: row.username,
      password: row.password ?? row.encryptedData,
      url: row.url,
      notes: row.notes,
      customFields: row.customFields,
      cardNumber: row.cardNumber,
      cardholderName: row.cardholderName,
      cardExpiry: row.cardExpiry,
      cardCVV: row.cardCVV,
      cardPIN: row.cardPIN,
      updatedAt: row.updatedAt,
    }
  })

export const createTotpSecret = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id?: string
      account: string
      encryptedSecret: string
      metadata?: string | null
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      account: String(input.account).trim().slice(0, 200),
      encryptedSecret: String(input.encryptedSecret),
      metadata: input.metadata ? String(input.metadata).slice(0, 20_000) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to save an authenticator')
    if (!data.account) throw new Error('Give the authenticator an account name')
    if (!data.encryptedSecret) throw new Error('Missing encrypted secret')

    const now = new Date().toISOString()
    const id = data.id ?? crypto.randomUUID()
    if (data.id) {
      const existingRows = await db
        .select({ userId: totpSecrets.userId })
        .from(totpSecrets)
        .where(eq(totpSecrets.id, data.id))
        .limit(1)
      const existing = existingRows.at(0)
      if (existing && existing.userId !== userId) {
        throw new Error('Authenticator not found')
      }
      if (existing) {
        await db
          .update(totpSecrets)
          .set({
            account: data.account,
            encryptedSecret: data.encryptedSecret,
            metadata: data.metadata,
          })
          .where(eq(totpSecrets.id, id))
        return { id }
      }
    }
    await db.insert(totpSecrets).values({
      id,
      userId,
      account: data.account,
      encryptedSecret: data.encryptedSecret,
      metadata: data.metadata,
      createdAt: now,
    })

    return { id }
  })

export const updateTotpSecret = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id: string
      account: string
      encryptedSecret: string
      metadata?: string | null
    }) => ({
      id: String(input.id),
      account: String(input.account).trim().slice(0, 200),
      encryptedSecret: String(input.encryptedSecret),
      metadata: input.metadata ? String(input.metadata).slice(0, 20_000) : null,
    }),
  )
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update an authenticator')
    if (!data.account) throw new Error('Give the authenticator an account name')
    if (!data.encryptedSecret) throw new Error('Missing encrypted secret')

    const rows = await db
      .select({ id: totpSecrets.id, metadata: totpSecrets.metadata })
      .from(totpSecrets)
      .where(and(eq(totpSecrets.id, data.id), eq(totpSecrets.userId, userId)))
      .limit(1)
    const existing = rows.at(0)
    if (!existing) throw new Error('Authenticator not found')

    const previous = parseMetadata(existing.metadata)
    const next = parseMetadata(data.metadata)
    const merged = {
      ...next,
      ...(previous.isPublic === true ? { isPublic: true } : {}),
      ...(previous.isGuest === true ? { isGuest: true } : {}),
    }

    await db
      .update(totpSecrets)
      .set({
        account: data.account,
        encryptedSecret: data.encryptedSecret,
        metadata: JSON.stringify(merged),
      })
      .where(eq(totpSecrets.id, data.id))

    return { id: data.id }
  })

export const deleteTotpSecret = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete an authenticator')

    await db
      .delete(totpSecrets)
      .where(and(eq(totpSecrets.id, data.id), eq(totpSecrets.userId, userId)))

    return { id: data.id }
  })

export const setTotpSecretPublic = createServerFn({ method: 'POST' })
  .validator((input: { id: string; isPublic: boolean }) => ({
    id: String(input.id),
    isPublic: input.isPublic === true,
  }))
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share an authenticator')

    const rows = await db
      .select({ id: totpSecrets.id, metadata: totpSecrets.metadata })
      .from(totpSecrets)
      .where(and(eq(totpSecrets.id, data.id), eq(totpSecrets.userId, userId)))
      .limit(1)
    const row = rows.at(0)
    if (!row) throw new Error('Authenticator not found')

    await db
      .update(totpSecrets)
      .set({ metadata: mergeShareFlags(row.metadata, data.isPublic) })
      .where(eq(totpSecrets.id, data.id))

    return { id: data.id, isPublic: data.isPublic }
  })

export type PublicTotpSecret = {
  id: string
  account: string
  encryptedSecret: string
  issuer: string | null
  accountName: string | null
  algorithm: string
  digits: number
  period: number
}

export const getPublicTotpSecret = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id) }))
  .handler(async ({ data }): Promise<PublicTotpSecret | null> => {
    const rows = await db
      .select()
      .from(totpSecrets)
      .where(eq(totpSecrets.id, data.id))
      .limit(1)
    const row = rows.at(0)
    if (!row || !isSharedMetadata(row.metadata)) return null

    const meta = parseMetadata(row.metadata)
    const digits = Number(meta.digits)
    const period = Number(meta.period)
    return {
      id: row.id,
      account: row.account,
      encryptedSecret: row.encryptedSecret,
      issuer: metadataString(meta, 'issuer'),
      accountName: metadataString(meta, 'accountName'),
      algorithm:
        typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1',
      digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
      period: Number.isFinite(period) && period > 0 ? period : 30,
    }
  })

export const createVaultKeychain = createServerFn({ method: 'POST' })
  .validator(
    (input: { wrappedKey: string; salt: string; params: string; account?: string }) => ({
      wrappedKey: String(input.wrappedKey),
      salt: String(input.salt),
      params: String(input.params),
      account: String(input.account ?? 'masterpass').slice(0, 120),
    }),
  )
  .handler(async ({ data }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to set up your vault')
    if (!data.wrappedKey || !data.salt) throw new Error('Missing key material')

    const existing = await db
      .select({ id: keychain.id })
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
      .limit(1)
    if (existing.length > 0) throw new Error('A master password already exists for this account')

    const now = new Date().toISOString()
    await db.insert(keychain).values({
      id: `keychain_${userId}_password`,
      userId,
      account: data.account,
      type: 'password',
      encryptedPayload: data.wrappedKey,
      nonce: data.salt,
      metadata: data.params,
      createdAt: now,
      updatedAt: now,
    })

    return { ok: true }
  })
