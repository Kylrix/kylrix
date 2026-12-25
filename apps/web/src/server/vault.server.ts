import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, gt, inArray, isNull, like, lt, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  totpSecrets,
  keychain,
  totpTempShares,
  vaultItems,
  workspaceKeys,
  workspaceObjects,
  workspaces,
} from './db/schema'
import {
  canAccessPersonalWorkspaceEntity,
  canWriteWithWorkspaceKeychain,
  getPersonalWorkspaceGrants,
  getWorkspaceAccess,
  getWorkspaceCapabilities,
  myWorkspaceIds,
  workspaceKeychainIds,
} from './workspaces.server'
import {
  looksEncrypted,
  parseKeyToBytes,
  sealFields,
  TOTP_FIELDS,
  unsealFields,
  VAULT_ENCRYPTED_FIELDS,
} from '../lib/vault-crypto'
import { parsePasskeyMeta } from '../lib/passkey-webauthn-options'
import { parseWorkspaceObjectKeyMeta, workspaceObjectAadsForMeta } from '../lib/workspace-keys'
import {
  loadWorkspaceLinksForEntities,
  objectWorkspaceContextFromRow,
  resolveObjectWorkspaceContext,
} from './workspace-object-keys'
import type { ObjectWorkspaceContext } from './workspace-object-keys'
import { broadcastRealtimeEvent } from './realtime'
import { conflictResult, isStaleExpected, parseExpectedUpdatedAt } from './sync-guard'
import {
  clearPublicVaultSuspension,
  getPublicVaultSuspensionState,
  PUBLIC_VAULT_SUSPENSION_THRESHOLD,
} from './public-vault-safety'

export type TotpSecretRow = {
  id: string
  userId?: string
  createdAt: string
  updatedAt: string
  account: string
  encryptedSecret: string
  accountName: string | null
  issuer: string | null
  url: string | null
  dek: string | null
  algorithm: string
  digits: number
  period: number
  workspaceId: string | null
  workspaceIds?: string[]
  isWorkspace?: boolean
  metadata: string | null
  isPublic?: boolean
  isGuest?: boolean
  isShared?: boolean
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

function normalizeMetadataInput(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  if (typeof value === 'string') return parseMetadata(value)
  return {}
}

function metadataStringify(value: Record<string, unknown>): string {
  return JSON.stringify(value)
}

function metadataIsShared(meta: Record<string, unknown>): boolean {
  return meta.isPublic === true || meta.isGuest === true || meta.isShared === true
}

async function canReadVaultRow(
  userId: string,
  row: typeof vaultItems.$inferSelect,
  context?: ObjectWorkspaceContext,
): Promise<boolean> {
  const workspaceContext = context ?? (await resolveObjectWorkspaceContext('vault', row))
  if (workspaceContext.ids.length > 0) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const keychainIds = new Set(capabilities.keychainIds)
    return workspaceContext.ids.some((id) => keychainIds.has(id))
  }
  if (row.userId === userId) return true
  return canAccessPersonalWorkspaceEntity(userId, row.userId, 'read', true)
}

async function canWriteVaultRow(
  userId: string,
  row: typeof vaultItems.$inferSelect,
  context?: ObjectWorkspaceContext,
): Promise<boolean> {
  const workspaceContext = context ?? (await resolveObjectWorkspaceContext('vault', row))
  if (workspaceContext.ids.length > 0) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const keychainIds = new Set(capabilities.keychainIds)
    const writeIds = new Set(capabilities.writeIds)
    return workspaceContext.ids.some(
      (id) => keychainIds.has(id) && writeIds.has(id),
    )
  }
  if (row.userId === userId) return true
  return canAccessPersonalWorkspaceEntity(userId, row.userId, 'write', true)
}

async function canMoveVaultRow(
  userId: string,
  row: typeof vaultItems.$inferSelect,
  context: ObjectWorkspaceContext,
): Promise<boolean> {
  if (row.userId === userId) return true
  if (!context.primary) return false
  const access = await getWorkspaceAccess(userId, context.primary)
  return Boolean(access?.isOwner)
}

async function loadAccessibleVaultRowIncludingTrash(
  userId: string,
  id: string,
): Promise<typeof vaultItems.$inferSelect | null> {
  const rows = await db.select().from(vaultItems).where(eq(vaultItems.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) return null
  return (await canReadVaultRow(userId, row)) ? row : null
}

async function canAccessTotpRow(
  userId: string,
  row: { id: string; userId: string; metadata?: string | null },
  mode: 'read' | 'write',
): Promise<boolean> {
  const context = await resolveObjectWorkspaceContext('totp', {
    id: row.id,
    workspaceId: null,
    metadata: row.metadata ?? null,
  })
  if (context.ids.length > 0) {
    const capabilities = await getWorkspaceCapabilities(userId)
    const keychainIds = new Set(capabilities.keychainIds)
    const writeIds = new Set(capabilities.writeIds)
    return context.ids.some(
      (id) => keychainIds.has(id) && (mode === 'read' || writeIds.has(id)),
    )
  }
  if (row.userId === userId) return true
  return canAccessPersonalWorkspaceEntity(userId, row.userId, mode, true)
}

async function loadAccessibleVaultRow(
  userId: string,
  id: string,
): Promise<typeof vaultItems.$inferSelect | null> {
  const row = await loadAccessibleVaultRowIncludingTrash(userId, id)
  if (!row || row.isTrashed) return null
  return row
}

async function loadAccessibleTotpRowIncludingTrash(
  userId: string,
  id: string,
): Promise<typeof totpSecrets.$inferSelect | null> {
  const rows = await db.select().from(totpSecrets).where(eq(totpSecrets.id, id)).limit(1)
  const row = rows.at(0)
  if (!row) return null
  return (await canAccessTotpRow(userId, row, 'read')) ? row : null
}

async function loadAccessibleTotpRow(
  userId: string,
  id: string,
): Promise<typeof totpSecrets.$inferSelect | null> {
  const row = await loadAccessibleTotpRowIncludingTrash(userId, id)
  if (!row || row.isTrashed) return null
  return row
}

function totpRowVersion(row: typeof totpSecrets.$inferSelect): string {
  const meta = parseMetadata(row.metadata)
  return typeof meta.updatedAt === 'string' && meta.updatedAt ? meta.updatedAt : row.createdAt
}

async function attachWorkspaceObject(
  workspaceId: string,
  entityKind: 'credential' | 'totp',
  entityId: string,
  userId: string,
): Promise<void> {
  const existing = await db
    .select({ id: workspaceObjects.id })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.workspaceId, workspaceId),
        eq(workspaceObjects.entityKind, entityKind),
        eq(workspaceObjects.entityId, entityId),
      ),
    )
    .limit(1)
  if (existing.length > 0) return
  await db.insert(workspaceObjects).values({
    id: ulid(),
    workspaceId,
    entityKind,
    entityId,
    userId,
    createdAt: new Date().toISOString(),
  })
}

export const __serverFn_getTotpSecrets_handler = async (): Promise<TotpSecretRow[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const wsIds = await myWorkspaceIds(userId)
    const keychainWsIds = await workspaceKeychainIds(userId)
    const joinedRows =
      wsIds.length > 0
        ? await db
            .select({
              entityId: workspaceObjects.entityId,
              workspaceId: workspaceObjects.workspaceId,
            })
            .from(workspaceObjects)
            .where(
              and(
                inArray(workspaceObjects.workspaceId, wsIds),
                eq(workspaceObjects.entityKind, 'totp'),
              ),
            )
        : []
    const membership = new Map<string, Set<string>>()
    for (const link of joinedRows) {
      const set = membership.get(link.entityId) ?? new Set<string>()
      set.add(link.workspaceId)
      membership.set(link.entityId, set)
    }
    const sharedIds = Array.from(
      new Set(
        joinedRows
          .filter((link) => keychainWsIds.includes(link.workspaceId))
          .map((link) => link.entityId),
      ),
    )
    const personal = await getPersonalWorkspaceGrants(userId)
    const personalKeychainOwners = personal.keychainOwnerIds.filter((id) => id !== userId)
    const inheritedIds: string[] = []
    if (personalKeychainOwners.length > 0) {
      const candidates = await db
        .select({ id: totpSecrets.id, userId: totpSecrets.userId })
        .from(totpSecrets)
        .where(
          and(
            inArray(totpSecrets.userId, personalKeychainOwners),
            eq(totpSecrets.isTrashed, false),
          ),
        )
        .limit(LIST_LIMIT)
      if (candidates.length > 0) {
        const candidateIds = candidates.map((row) => row.id)
        const linkedRows = await db
          .select({ entityId: workspaceObjects.entityId })
          .from(workspaceObjects)
          .where(
            and(
              eq(workspaceObjects.entityKind, 'totp'),
              inArray(workspaceObjects.entityId, candidateIds),
            ),
          )
          .limit(LIST_LIMIT)
        const linkedIds = new Set(linkedRows.map((row) => row.entityId))
        for (const candidate of candidates) {
          if (linkedIds.has(candidate.id)) continue
          inheritedIds.push(candidate.id)
          const set = membership.get(candidate.id) ?? new Set<string>()
          set.add(candidate.userId)
          membership.set(candidate.id, set)
        }
      }
    }
    const scopeParts = [eq(totpSecrets.userId, userId)]
    if (sharedIds.length > 0) scopeParts.push(inArray(totpSecrets.id, sharedIds))
    if (inheritedIds.length > 0) scopeParts.push(inArray(totpSecrets.id, inheritedIds))
    for (const workspaceId of keychainWsIds) {
      scopeParts.push(like(totpSecrets.metadata, `%${workspaceId}%`))
    }
    const scope = scopeParts.length > 1 ? or(...scopeParts) : scopeParts[0]

    const rawRows = await db
      .select()
      .from(totpSecrets)
      .where(and(scope, eq(totpSecrets.isTrashed, false)))
      .orderBy(desc(totpSecrets.createdAt))
      .limit(LIST_LIMIT)
    const rawIds = rawRows.map((row) => row.id)
    const allLinks =
      rawIds.length > 0
        ? await db
            .select({
              entityId: workspaceObjects.entityId,
              workspaceId: workspaceObjects.workspaceId,
            })
            .from(workspaceObjects)
            .where(
              and(
                eq(workspaceObjects.entityKind, 'totp'),
                inArray(workspaceObjects.entityId, rawIds),
              ),
            )
            .limit(LIST_LIMIT * 4)
        : []
    const linkedIds = new Set(allLinks.map((link) => link.entityId))
    const rowLinks = new Map<string, string[]>()
    for (const [entityId, ids] of membership) rowLinks.set(entityId, Array.from(ids))
    for (const link of allLinks) {
      if (!link.workspaceId) continue
      const list = rowLinks.get(link.entityId) ?? []
      if (!list.includes(link.workspaceId)) list.push(link.workspaceId)
      rowLinks.set(link.entityId, list)
    }
    const keychainWsSet = new Set(keychainWsIds)
    const inheritedSet = new Set(inheritedIds)
    const rows = rawRows.filter((row) => {
      const links = rowLinks.get(row.id) ?? []
      if (linkedIds.has(row.id) && links.length === 0) return false
      const context = objectWorkspaceContextFromRow(row, links)
      if (row.userId === userId) {
        if (context.ids.length > 0 && !context.ids.some((id) => keychainWsSet.has(id))) {
          return false
        }
        return true
      }
      if (inheritedSet.has(row.id)) return true
      return context.ids.some((id) => keychainWsSet.has(id))
    })

    return rows.map((row) => {
      const meta = parseMetadata(row.metadata)
      const digits = Number(meta.digits)
      const period = Number(meta.period)
      const links = rowLinks.get(row.id) ?? []
      const context = objectWorkspaceContextFromRow(row, links)
      const membershipIds = Array.from(membership.get(row.id) ?? [])
      const workspaceIds =
        membershipIds.length > 0
          ? membershipIds
          : context.ids.filter((id) => keychainWsSet.has(id))
      return {
        id: row.id,
        userId: row.userId,
        createdAt: row.createdAt,
        updatedAt: metadataString(meta, 'updatedAt') ?? row.createdAt,
        account: row.account || metadataString(meta, 'accountName') || 'Authenticator',
        encryptedSecret: row.encryptedSecret,
        accountName: metadataString(meta, 'accountName'),
        issuer: metadataString(meta, 'issuer'),
        url: metadataString(meta, 'url'),
        dek: metadataString(meta, 'dek'),
        algorithm:
          typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1',
        digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
        period: Number.isFinite(period) && period > 0 ? period : 30,
        workspaceId: workspaceIds[0] ?? null,
        workspaceIds,
        isWorkspace: workspaceIds.length > 0,
        metadata: row.metadata ?? null,
        isPublic: meta.isPublic === true,
        isGuest: meta.isGuest === true,
        isShared: meta.isShared === true,
      }
    })
  }
export const getTotpSecrets = createServerFn({ method: 'GET' }).handler(__serverFn_getTotpSecrets_handler)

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
  credentialId?: string | null
  publicKey?: string | null
  counter?: number
  transports?: string[]
  authPasskey?: boolean
  rpId?: string | null
  prf?: boolean
  name?: string | null
  createdAt?: string | null
  deviceType?: string | null
  backedUp?: boolean | null
  aaguid?: string | null
}

function parseKeychainParams(meta: Record<string, unknown>): VaultKeychainParams | string | null {
  const raw = meta.params !== undefined ? meta.params : meta
  if (typeof raw === 'string') {
    const parsed = parseMetadata(raw)
    return Object.keys(parsed).length > 0 ? (parsed as VaultKeychainParams) : raw
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const entries = Object.entries(raw as Record<string, unknown>).filter(([, value]) => {
      return (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean' ||
        value === null
      )
    })
    if (entries.length > 0) return Object.fromEntries(entries) as VaultKeychainParams
  }
  return null
}

function paramsIndicateArgon(params: VaultKeychainParams | string | null): boolean {
  if (!params) return false
  if (typeof params === 'string') {
    return /argon/i.test(params)
  }
  const algo = typeof params.algo === 'string' ? params.algo : typeof params.algorithm === 'string' ? params.algorithm : ''
  if (/argon/i.test(algo)) return true
  if (typeof params.memory === 'number' || typeof params.memoryCost === 'number') return true
  return false
}

function paramsIndicatePbkdf2(params: VaultKeychainParams | string | null): boolean {
  if (!params) return false
  if (typeof params === 'string') return /pbkdf2/i.test(params)
  const algo = typeof params.algo === 'string' ? params.algo : typeof params.algorithm === 'string' ? params.algorithm : ''
  return /pbkdf2/i.test(algo)
}

function saltByteLength(salt: string): number {
  const trimmed = salt.trim()
  if (/^[0-9a-fA-F]{32,64}$/.test(trimmed)) return Math.floor(trimmed.length / 2)
  try {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4))
    return binary.length
  } catch {
    return trimmed.length
  }
}

function keychainIsArgon(
  type: string,
  salt: string,
  params: VaultKeychainParams | string | null,
  meta: Record<string, unknown>,
): boolean {
  if (type !== 'password') return false
  if (meta.isArgon === true) return true
  if (meta.isArgon === false && !paramsIndicateArgon(params)) return false
  if (paramsIndicateArgon(params)) return true
  if (paramsIndicatePbkdf2(params)) return false
  return saltByteLength(salt) === 32
}

export const __serverFn_getVaultKeychain_handler = async (): Promise<VaultKeychainEntry[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const rows = await db
      .select()
      .from(keychain)
      .where(eq(keychain.userId, userId))
      .limit(200)

    return rows
      .filter((row) => row.type !== 'identity')
      .map((row) => {
      const meta = parseMetadata(row.metadata)
      const salt = row.nonce ?? (typeof meta.salt === 'string' ? meta.salt : '')
      const params = parseKeychainParams(meta)
      const entry: VaultKeychainEntry = {
        id: row.id,
        account: row.account,
        type: row.type,
        wrappedKey: row.encryptedPayload,
        salt,
        params,
        isArgon: keychainIsArgon(row.type, salt, params, meta),
        isPending: meta.isPending === true,
      }
      if (row.type === 'passkey') {
        const parsed = parsePasskeyMeta(row)
        entry.credentialId = parsed.credentialId
        entry.publicKey = parsed.publicKey
        entry.counter = parsed.counter
        entry.transports = parsed.transports
        entry.authPasskey = parsed.authPasskey
        entry.rpId = parsed.rpId
        entry.prf = parsed.prf
        entry.name = parsed.name
        entry.createdAt = parsed.created ?? row.createdAt
        entry.deviceType = parsed.deviceType
        entry.backedUp = parsed.backedUp
        entry.aaguid = parsed.aaguid
      }
      return entry
    })
  }
export const getVaultKeychain = createServerFn({ method: 'GET' }).handler(__serverFn_getVaultKeychain_handler)

export type VaultSecretRow = {
  id: string
  type: string
  itemType: string
  storageVersion: number
  workspaceId: string | null
  workspaceIds?: string[]
  userId?: string
  isWorkspace?: boolean
  createdAt: string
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
  metadata: string | null
  isPublic?: boolean
  isGuest?: boolean
  isShared?: boolean
}

function nonEmptyVaultValue(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function vaultRowReadFields(row: typeof vaultItems.$inferSelect) {
  const meta = parseMetadata(row.metadata)
  const isV2 = Number(row.storageVersion) >= 2
  const pick = (key: string, column: string | null): string | null =>
    nonEmptyVaultValue(isV2 ? column : metadataString(meta, key))
  return {
    name: (isV2 ? row.title : metadataString(meta, 'name') || row.title) || '',
    username: pick('username', row.username),
    password: isV2
      ? nonEmptyVaultValue(row.password)
      : nonEmptyVaultValue(metadataString(meta, 'password') || row.encryptedData),
    url: pick('url', row.url),
    notes: pick('notes', row.notes),
    customFields: pick('customFields', row.customFields),
    cardNumber: pick('cardNumber', row.cardNumber),
    cardholderName: pick('cardholderName', row.cardholderName),
    cardExpiry: pick('cardExpiry', row.cardExpiry),
    cardCVV: pick('cardCVV', row.cardCVV),
    cardPIN: pick('cardPIN', row.cardPIN),
    dek: metadataString(meta, 'dek'),
  }
}

export function vaultRowToSecret(
  row: typeof vaultItems.$inferSelect,
  linkedWorkspaceIds: readonly string[] = [],
): VaultSecretRow & { workspaceIds: string[] } {
  const meta = parseMetadata(row.metadata)
  const isV2 = Number(row.storageVersion) >= 2
  const fields = vaultRowReadFields(row)
  const workspaceContext = objectWorkspaceContextFromRow(row, linkedWorkspaceIds)
  return {
    id: row.id,
    type: row.type,
    itemType: readItemType(row.metadata, row.type),
    storageVersion: isV2 ? 2 : 1,
    workspaceId: workspaceContext.primary ?? row.workspaceId ?? null,
    workspaceIds: workspaceContext.ids,
    userId: row.userId,
    isWorkspace: Boolean(row.isWorkspace || row.workspaceId || workspaceContext.ids.length > 0),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    name: fields.name,
    username: fields.username,
    password: fields.password,
    url: fields.url,
    notes: fields.notes,
    customFields: fields.customFields,
    cardNumber: fields.cardNumber,
    cardholderName: fields.cardholderName,
    cardExpiry: fields.cardExpiry,
    cardCVV: fields.cardCVV,
    cardPIN: fields.cardPIN,
    dek: fields.dek,
    metadata: row.metadata ?? null,
    isPublic: meta.isPublic === true,
    isGuest: meta.isGuest === true,
    isShared: meta.isShared === true,
  }
}

export const __serverFn_getVaultSecrets_handler = async (): Promise<VaultSecretRow[]> => {
    const userId = await currentUserId()
    if (!userId) return []

    const wsIds = await workspaceKeychainIds(userId)
    const joinedRows =
      wsIds.length > 0
        ? await db
            .select({
              entityId: workspaceObjects.entityId,
              workspaceId: workspaceObjects.workspaceId,
            })
            .from(workspaceObjects)
            .where(
              and(
                inArray(workspaceObjects.workspaceId, wsIds),
                inArray(workspaceObjects.entityKind, ['credential', 'secret', 'vault']),
              ),
            )
        : []
    const membership = new Map<string, Set<string>>()
    for (const link of joinedRows) {
      const set = membership.get(link.entityId) ?? new Set<string>()
      set.add(link.workspaceId)
      membership.set(link.entityId, set)
    }
    const joinedIds = Array.from(membership.keys())
    const personal = await getPersonalWorkspaceGrants(userId)
    const personalKeychainOwners = personal.keychainOwnerIds.filter((id) => id !== userId)
    const scopeParts = [eq(vaultItems.userId, userId)]
    if (wsIds.length > 0) {
      scopeParts.push(inArray(vaultItems.workspaceId, wsIds))
      for (const workspaceId of wsIds) {
        scopeParts.push(like(vaultItems.metadata, `%${workspaceId}%`))
      }
    }
    if (joinedIds.length > 0) scopeParts.push(inArray(vaultItems.id, joinedIds))
    if (personalKeychainOwners.length > 0) {
      const personalScope = and(
        isNull(vaultItems.workspaceId),
        inArray(vaultItems.userId, personalKeychainOwners),
      )
      if (personalScope) scopeParts.push(personalScope)
    }
    const scope = scopeParts.length > 1 ? or(...scopeParts) : scopeParts[0]

    const wsSet = new Set(wsIds)
    const rawRows = await db
      .select()
      .from(vaultItems)
      .where(and(eq(vaultItems.isTrashed, false), scope))
      .orderBy(desc(vaultItems.updatedAt))
      .limit(LIST_LIMIT)
    const linksByRow = await loadWorkspaceLinksForEntities(
      'vault',
      rawRows.map((row) => row.id),
    )
    const accessibleRows = rawRows
      .map((row) => ({
        row,
        workspaceContext: objectWorkspaceContextFromRow(
          row,
          linksByRow.get(row.id) ?? [],
        ),
      }))
      .filter(({ workspaceContext }) => {
        if (workspaceContext.ids.length === 0) return true
        return workspaceContext.ids.some((id) => wsSet.has(id))
      })

    return accessibleRows.map(({ row, workspaceContext }) => {
      const secret = vaultRowToSecret(row, linksByRow.get(row.id) ?? [])
      const workspaceIds = new Set<string>(
        workspaceContext.ids.filter((id) => wsSet.has(id)),
      )
      for (const ws of membership.get(row.id) ?? []) {
        if (wsSet.has(ws)) workspaceIds.add(ws)
      }
      if (
        row.userId !== userId &&
        workspaceContext.ids.length === 0 &&
        personal.keychainOwnerIds.includes(row.userId)
      ) {
        workspaceIds.add(row.userId)
      }
      return {
        ...secret,
        workspaceId:
          workspaceIds.size > 0 ? Array.from(workspaceIds)[0] : (secret.workspaceId ?? null),
        workspaceIds: Array.from(workspaceIds),
        isWorkspace: Boolean(secret.isWorkspace || workspaceIds.size > 0),
      }
    })
  }
export const getVaultSecrets = createServerFn({ method: 'GET' }).handler(__serverFn_getVaultSecrets_handler)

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

type VaultFieldKey = (typeof VAULT_FIELD_KEYS)[number]

const VAULT_LEGACY_METADATA_KEYS = ['name', ...VAULT_FIELD_KEYS] as const

function stripLegacyVaultMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const next = { ...meta }
  for (const key of VAULT_LEGACY_METADATA_KEYS) delete next[key]
  return next
}

function staleLegacyWriteAgainstWorkspaceKey(
  existingRaw: string | null,
  incomingMeta: Record<string, unknown> | null,
  incomingMetadataRaw: string | null,
  touchesEncryptedData: boolean,
): boolean {
  if (!parseWorkspaceObjectKeyMeta(existingRaw)) return false
  if (incomingMeta) return !parseWorkspaceObjectKeyMeta(incomingMetadataRaw)
  return touchesEncryptedData
}

function normalizeVaultFields(
  input: Record<string, unknown> | undefined,
): Partial<Record<VaultFieldKey, string | null>> {
  const fields: Partial<Record<VaultFieldKey, string | null>> = {}
  if (!input) return fields
  for (const key of VAULT_FIELD_KEYS) {
    if (!(key in input)) continue
    const value = input[key]
    if (value === null) fields[key] = null
    else if (typeof value === 'string') fields[key] = value
    else if (value !== undefined) fields[key] = String(value)
  }
  return fields
}

function normalizeOptionalWorkspaceId(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = String(value).trim()
  return trimmed ? trimmed.slice(0, 100) : null
}

export const __serverFn_createVaultSecret_validator = (input: {
      id?: string
      type?: string
      title: string
      metadata?: string | Record<string, unknown> | null
      fields?: Record<string, string | null>
      workspaceId?: string | null
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      type: input.type !== undefined ? String(input.type || 'login').slice(0, 40) : undefined,
      title: String(input.title).trim().slice(0, 200),
      metadata:
        input.metadata !== undefined && input.metadata !== null
          ? metadataStringify(normalizeMetadataInput(input.metadata))
          : null,
      fields: normalizeVaultFields(input.fields),
      workspaceId: normalizeOptionalWorkspaceId(input.workspaceId),
    })
export const __serverFn_createVaultSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createVaultSecret_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to save a vault item')
    if (!data.title) throw new Error('Give the item a name')

    const workspaceId = data.workspaceId
    if (workspaceId && !(await canWriteWithWorkspaceKeychain(userId, workspaceId))) {
      throw new Error('You cannot write encrypted items in this workspace')
    }

    const now = new Date().toISOString()
    const id = data.id ?? ulid()

    if (data.id) {
      const existingRows = await db
        .select()
        .from(vaultItems)
        .where(eq(vaultItems.id, data.id))
        .limit(1)
      const existing = existingRows.at(0)
      if (existing) {
        const existingContext = await resolveObjectWorkspaceContext('vault', existing)
        const writable = await canWriteVaultRow(userId, existing, existingContext)
        if (!writable) throw new Error('Vault item not found')
        const existingWorkspaceId = existingContext.primary ?? existing.workspaceId ?? null
        if (
          data.workspaceId !== undefined &&
          data.workspaceId !== existingWorkspaceId &&
          !(await canMoveVaultRow(userId, existing, existingContext))
        ) {
          throw new Error('Only the owner can move a workspace item')
        }
      }
      if (existing) {
        if (existing.isTrashed) {
          return conflictResult(id, 'trashed', existing.updatedAt)
        }
        const previousMeta = parseMetadata(existing.metadata)
        const incomingMeta = data.metadata ? parseMetadata(data.metadata) : null
        if (
          staleLegacyWriteAgainstWorkspaceKey(
            existing.metadata,
            incomingMeta,
            data.metadata,
            true,
          )
        ) {
          return conflictResult(id, 'stale', existing.updatedAt)
        }
        let mergedMeta = incomingMeta ? { ...previousMeta, ...incomingMeta } : previousMeta
        if (data.workspaceId !== undefined && data.workspaceId !== null) {
          mergedMeta.isWorkspace = true
          mergedMeta.workspaceId = data.workspaceId
        }
        const wasV2 = Number(existing.storageVersion) >= 2
        const effective = wasV2 ? null : vaultRowToSecret(existing)
        mergedMeta = stripLegacyVaultMetadata(mergedMeta)
        const patch: Record<string, unknown> = {
          title: data.title,
          type: data.type ?? existing.type,
          metadata: metadataStringify(mergedMeta),
          storageVersion: 2,
          encryptedData: '',
          updatedAt: now,
        }
        for (const key of VAULT_FIELD_KEYS) {
          if (data.fields[key] !== undefined) {
            patch[key] = data.fields[key]
          } else if (effective) {
            patch[key] = effective[key] ?? null
          }
        }
        if (data.workspaceId !== undefined) {
          const existingContext = await resolveObjectWorkspaceContext('vault', existing)
          const existingWorkspaceId = existingContext.primary ?? existing.workspaceId ?? null
          if (
            existing.userId === userId ||
            data.workspaceId === existingWorkspaceId ||
            (await canMoveVaultRow(userId, existing, existingContext))
          ) {
            patch.workspaceId = data.workspaceId
            patch.isWorkspace = Boolean(data.workspaceId)
          }
        }
        if (data.workspaceId) {
          await db
            .update(vaultItems)
            .set(patch)
            .where(eq(vaultItems.id, id))
          await attachWorkspaceObject(data.workspaceId, 'credential', id, userId)
        } else {
          await db
            .update(vaultItems)
            .set(patch)
            .where(eq(vaultItems.id, id))
        }
        await broadcastRealtimeEvent({
          userId,
          kind: 'vault',
          rowId: id,
          action: 'update',
          workspaceId: data.workspaceId ?? existing.workspaceId ?? null,
          tableId: 'vault_items',
          payload: { id, ...patch },
        })
        return { id, updatedAt: now }
      }
    }

    const incomingMeta = data.metadata ? parseMetadata(data.metadata) : {}
    if (workspaceId) {
      incomingMeta.isWorkspace = true
      incomingMeta.workspaceId = workspaceId
    }
    const itemType = data.type ?? 'login'
    const rowMeta = stripLegacyVaultMetadata(incomingMeta)
    if (!rowMeta.itemType) rowMeta.itemType = itemType
    const rowFields = data.fields
    await db.insert(vaultItems).values({
      id,
      userId,
      title: data.title,
      type: itemType,
      encryptedData: '',
      iv: null,
      metadata: metadataStringify(rowMeta),
      username: rowFields.username ?? null,
      password: rowFields.password ?? null,
      url: rowFields.url ?? null,
      notes: rowFields.notes ?? null,
      customFields: rowFields.customFields ?? null,
      cardNumber: rowFields.cardNumber ?? null,
      cardholderName: rowFields.cardholderName ?? null,
      cardExpiry: rowFields.cardExpiry ?? null,
      cardCVV: rowFields.cardCVV ?? null,
      cardPIN: rowFields.cardPIN ?? null,
      isTrashed: false,
      isWorkspace: Boolean(workspaceId),
      workspaceId: workspaceId ?? null,
      storageVersion: 2,
      createdAt: now,
      updatedAt: now,
    })

    if (workspaceId) {
      await attachWorkspaceObject(workspaceId, 'credential', id, userId)
    }

    await broadcastRealtimeEvent({
      userId,
      kind: 'vault',
      rowId: id,
      action: 'create',
      workspaceId: workspaceId ?? null,
      tableId: 'vault_items',
      payload: {
        id,
        title: data.title,
        type: data.type ?? 'login',
        isTrashed: false,
        workspaceId: workspaceId ?? null,
        createdAt: now,
        updatedAt: now,
      },
    })

    return { id, updatedAt: now }
  }
export const createVaultSecret = createServerFn({ method: 'POST' }).validator(__serverFn_createVaultSecret_validator).handler(__serverFn_createVaultSecret_handler)

export const __serverFn_updateVaultSecret_validator = (input: {
      id: string
      title?: string
      type?: string
      metadata?: string | Record<string, unknown> | null
      fields?: Record<string, string | null>
      workspaceId?: string | null
      expectedUpdatedAt?: string | null
    }) => ({
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
      title:
        input.title !== undefined && String(input.title).trim()
          ? String(input.title).trim().slice(0, 200)
          : undefined,
      type: input.type !== undefined ? String(input.type || 'login').slice(0, 40) : undefined,
      metadata:
        input.metadata !== undefined && input.metadata !== null
          ? metadataStringify(normalizeMetadataInput(input.metadata))
          : null,
      fields: normalizeVaultFields(input.fields),
      workspaceId: normalizeOptionalWorkspaceId(input.workspaceId),
    })
export const __serverFn_updateVaultSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateVaultSecret_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update a vault item')

    const row = await loadAccessibleVaultRowIncludingTrash(userId, data.id)
    if (!row) throw new Error('Vault item not found')
    const rowContext = await resolveObjectWorkspaceContext('vault', row)
    if (!(await canWriteVaultRow(userId, row, rowContext))) {
      throw new Error('You do not have write access to this vault item')
    }
    if (row.isTrashed) {
      return conflictResult(data.id, 'trashed', row.updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
      return conflictResult(data.id, 'stale', row.updatedAt)
    }

    const incomingMeta = data.metadata ? parseMetadata(data.metadata) : null
    if (
      staleLegacyWriteAgainstWorkspaceKey(
        row.metadata,
        incomingMeta,
        data.metadata,
        Object.keys(data.fields).length > 0,
      )
    ) {
      return conflictResult(data.id, 'stale', row.updatedAt)
    }

    if (data.workspaceId && !(await canWriteWithWorkspaceKeychain(userId, data.workspaceId))) {
      throw new Error('You cannot write encrypted items in this workspace')
    }
    const rowWorkspaceId = rowContext.primary ?? row.workspaceId ?? null
    if (
      data.workspaceId !== undefined &&
      data.workspaceId !== rowWorkspaceId &&
      !(await canMoveVaultRow(userId, row, rowContext))
    ) {
      throw new Error('Only the owner can move a workspace item')
    }

    const previousMeta = parseMetadata(row.metadata)
    let mergedMeta = incomingMeta ? { ...previousMeta, ...incomingMeta } : previousMeta
    if (data.workspaceId !== undefined && data.workspaceId !== null) {
      mergedMeta.isWorkspace = true
      mergedMeta.workspaceId = data.workspaceId
    }

    const wasV2 = Number(row.storageVersion) >= 2
    const hasIncomingFields = Object.keys(data.fields).length > 0
    const migrateToV2 = !wasV2 && hasIncomingFields
    const effective = migrateToV2 ? vaultRowToSecret(row) : null

    const now = new Date().toISOString()
    const patch: Record<string, unknown> = { updatedAt: now }
    if (data.title) patch.title = data.title
    else if (migrateToV2 && effective?.name) patch.title = effective.name
    if (data.type) patch.type = data.type
    if (migrateToV2) patch.storageVersion = 2
    if (wasV2 || migrateToV2) patch.encryptedData = ''

    for (const key of VAULT_FIELD_KEYS) {
      if (data.fields[key] !== undefined) {
        patch[key] = data.fields[key]
      } else if (effective) {
        patch[key] = effective[key] ?? null
      }
    }

    if (wasV2 || migrateToV2) {
      mergedMeta = stripLegacyVaultMetadata(mergedMeta)
    }
    if (incomingMeta || migrateToV2) {
      patch.metadata = metadataStringify(mergedMeta)
    }
    if (
      data.workspaceId !== undefined &&
      (row.userId === userId ||
        data.workspaceId === rowWorkspaceId ||
        (await canMoveVaultRow(userId, row, rowContext)))
    ) {
      patch.workspaceId = data.workspaceId
      patch.isWorkspace = Boolean(data.workspaceId)
    }

    await db.update(vaultItems).set(patch).where(eq(vaultItems.id, data.id))
    if (data.workspaceId) {
      await attachWorkspaceObject(data.workspaceId, 'credential', data.id, userId)
    }
    await broadcastRealtimeEvent({
      userId,
      kind: 'vault',
      rowId: data.id,
      action: 'update',
      workspaceId: data.workspaceId ?? rowWorkspaceId,
      tableId: 'vault_items',
      payload: { id: data.id, ...patch },
    })
    return { id: data.id, updatedAt: now }
  }
export const updateVaultSecret = createServerFn({ method: 'POST' }).validator(__serverFn_updateVaultSecret_validator).handler(__serverFn_updateVaultSecret_handler)

export const __serverFn_deleteVaultSecret_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteVaultSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteVaultSecret_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete a vault item')

    const row = await loadAccessibleVaultRowIncludingTrash(userId, data.id)
    if (!row) throw new Error('Vault item not found')
    const rowContext = await resolveObjectWorkspaceContext('vault', row)
    if (!(await canWriteVaultRow(userId, row, rowContext))) {
      throw new Error('You do not have write access to this vault item')
    }
    if (row.isTrashed) {
      return { id: data.id, updatedAt: row.updatedAt }
    }
    if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
      return conflictResult(data.id, 'stale', row.updatedAt)
    }

    const now = new Date().toISOString()
    await db
      .update(vaultItems)
      .set({ isTrashed: true, deletedAt: now, updatedAt: now })
      .where(eq(vaultItems.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'vault',
      rowId: data.id,
      action: 'delete',
      workspaceId: rowContext.primary ?? row.workspaceId ?? null,
      tableId: 'vault_items',
      payload: {
        id: data.id,
        title: `Encrypted ${row.type || 'item'}`,
        type: row.type,
        isTrashed: true,
        updatedAt: now,
        deletedAt: now,
      },
    })

    return { id: data.id, updatedAt: now }
  }
export const deleteVaultSecret = createServerFn({ method: 'POST' }).validator(__serverFn_deleteVaultSecret_validator).handler(__serverFn_deleteVaultSecret_handler)

function mergeShareFlags(metadata: string | null, isPublic: boolean): string {
  const meta = parseMetadata(metadata)
  return JSON.stringify({
    ...meta,
    isPublic,
    isGuest: isPublic,
    isShared: isPublic,
  })
}

export const __serverFn_setVaultSecretPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: input.isPublic === true,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setVaultSecretPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setVaultSecretPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share a vault item')

    const row = await loadAccessibleVaultRowIncludingTrash(userId, data.id)
    if (!row) throw new Error('Vault item not found')
    const rowContext = await resolveObjectWorkspaceContext('vault', row)
    if (!(await canWriteVaultRow(userId, row, rowContext))) {
      throw new Error('You do not have write access to this vault item')
    }
    if (row.isTrashed) {
      return conflictResult(data.id, 'trashed', row.updatedAt)
    }
    if (isStaleExpected(data.expectedUpdatedAt, row.updatedAt)) {
      return conflictResult(data.id, 'stale', row.updatedAt)
    }

    const metadata = mergeShareFlags(row.metadata, data.isPublic)
    const now = new Date().toISOString()
    await db
      .update(vaultItems)
      .set({
        metadata,
        updatedAt: now,
      })
      .where(eq(vaultItems.id, data.id))

    // Turning sharing off or back on gives the item a clean slate; reports
    // collected while it was shared must not linger after the owner intervenes.
    await clearPublicVaultSuspension(data.id)

    await broadcastRealtimeEvent({
      userId,
      kind: 'vault',
      rowId: data.id,
      action: 'update',
      workspaceId: rowContext.primary ?? row.workspaceId ?? null,
      tableId: 'vault_items',
      payload: { id: data.id, isPublic: data.isPublic, metadata, updatedAt: now },
    })

    return { id: data.id, isPublic: data.isPublic, updatedAt: now }
  }
export const setVaultSecretPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setVaultSecretPublic_validator).handler(__serverFn_setVaultSecretPublic_handler)

export type PublicVaultShareView =
  | { state: 'active'; secret: PublicVaultSecret }
  | { state: 'suspended'; suspendedAt: string | null; reportCount: number; threshold: number }
  | { state: 'unavailable' }

export type PublicVaultSecret = {
  id: string
  keyAad: string | null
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

async function loadPublicVaultShareState(id: string): Promise<
  | { state: 'active'; row: typeof vaultItems.$inferSelect }
  | { state: 'suspended'; suspendedAt: string | null; reportCount: number }
  | { state: 'unavailable' }
> {
  const rows = await db
    .select()
    .from(vaultItems)
    .where(and(eq(vaultItems.id, id), eq(vaultItems.isTrashed, false)))
    .limit(1)
  const row = rows.at(0)
  if (!row || !metadataIsShared(parseMetadata(row.metadata))) return { state: 'unavailable' }
  const suspension = await getPublicVaultSuspensionState(id)
  if (suspension.suspended) {
    return {
      state: 'suspended',
      suspendedAt: suspension.suspendedAt,
      reportCount: suspension.reportCount,
    }
  }
  return { state: 'active', row }
}

function publicSecretFromRow(row: typeof vaultItems.$inferSelect): PublicVaultSecret {
  const fields = vaultRowReadFields(row)
  const workspaceMeta = parseWorkspaceObjectKeyMeta(row.metadata)
  return {
    id: row.id,
    keyAad: workspaceMeta
      ? workspaceObjectAadsForMeta(workspaceMeta, row.id).dataAad
      : null,
    itemType: readItemType(row.metadata, row.type),
    name: fields.name,
    username: fields.username,
    password: fields.password,
    url: fields.url,
    notes: fields.notes,
    customFields: fields.customFields,
    cardNumber: fields.cardNumber,
    cardholderName: fields.cardholderName,
    cardExpiry: fields.cardExpiry,
    cardCVV: fields.cardCVV,
    cardPIN: fields.cardPIN,
    updatedAt: row.updatedAt,
  }
}

export const __serverFn_getPublicVaultSecret_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getPublicVaultSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicVaultSecret_validator> }): Promise<PublicVaultSecret | null> => {
    const view = await loadPublicVaultShareState(data.id)
    if (view.state !== 'active') return null
    return publicSecretFromRow(view.row)
  }
export const getPublicVaultSecret = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicVaultSecret_validator).handler(__serverFn_getPublicVaultSecret_handler)

export const __serverFn_getPublicVaultShareView_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getPublicVaultShareView_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicVaultShareView_validator> }): Promise<PublicVaultShareView> => {
    const view = await loadPublicVaultShareState(data.id)
    if (view.state === 'active') {
      return { state: 'active', secret: publicSecretFromRow(view.row) }
    }
    if (view.state === 'suspended') {
      return {
        state: 'suspended',
        suspendedAt: view.suspendedAt,
        reportCount: view.reportCount,
        threshold: PUBLIC_VAULT_SUSPENSION_THRESHOLD,
      }
    }
    return { state: 'unavailable' }
  }
export const getPublicVaultShareView = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicVaultShareView_validator).handler(__serverFn_getPublicVaultShareView_handler)

const TOTP_SEALED_FIELDS = ['issuer', 'accountName', 'url', 'secretKey'] as const

export const __serverFn_createTotpSecret_validator = (input: {
      id?: string
      account: string
      encryptedSecret: string
      metadata?: string | Record<string, unknown> | null
      workspaceId?: string | null
    }) => ({
      id: input.id ? String(input.id).slice(0, 64) : undefined,
      account: String(input.account).trim().slice(0, 200),
      encryptedSecret: String(input.encryptedSecret),
      metadata:
        input.metadata !== undefined && input.metadata !== null
          ? metadataStringify(normalizeMetadataInput(input.metadata))
          : null,
      workspaceId: normalizeOptionalWorkspaceId(input.workspaceId),
    })
export const __serverFn_createTotpSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createTotpSecret_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to save an authenticator')
    if (!data.account) throw new Error('Give the authenticator an account name')
    if (!data.encryptedSecret) throw new Error('Missing encrypted secret')
    const workspaceId = data.workspaceId
    if (workspaceId && !(await canWriteWithWorkspaceKeychain(userId, workspaceId))) {
      throw new Error('You cannot write encrypted items in this workspace')
    }

    const now = new Date().toISOString()
    const id = data.id ?? ulid()
    if (data.id) {
      const existingRows = await db
        .select()
        .from(totpSecrets)
        .where(eq(totpSecrets.id, data.id))
        .limit(1)
      const existing = existingRows.at(0)
      if (existing && !(await canAccessTotpRow(userId, existing, 'write'))) {
        throw new Error('Authenticator not found')
      }
      if (existing) {
        if (existing.isTrashed) {
          return conflictResult(id, 'trashed', totpRowVersion(existing))
        }
        const previousMeta = parseMetadata(existing.metadata)
        const incomingMeta = data.metadata ? parseMetadata(data.metadata) : null
        if (
          staleLegacyWriteAgainstWorkspaceKey(
            existing.metadata,
            incomingMeta,
            data.metadata,
            true,
          )
        ) {
          return conflictResult(id, 'stale', totpRowVersion(existing))
        }
        const mergedMeta: Record<string, unknown> = incomingMeta
          ? { ...previousMeta, ...incomingMeta, updatedAt: now }
          : { ...previousMeta, updatedAt: now }
        if (workspaceId) {
          mergedMeta.isWorkspace = true
          mergedMeta.workspaceId = workspaceId
        }
        await db
          .update(totpSecrets)
          .set({
            account: data.account,
            encryptedSecret: data.encryptedSecret,
            metadata: metadataStringify(mergedMeta),
          })
          .where(eq(totpSecrets.id, id))
        if (workspaceId) {
          await attachWorkspaceObject(workspaceId, 'totp', id, userId)
        }
        await broadcastRealtimeEvent({
          userId,
          kind: 'totp',
          rowId: id,
          action: 'update',
          workspaceId: workspaceId ?? null,
          tableId: 'totp_secrets',
          payload: { id, account: data.account, updatedAt: now },
        })
        return { id, updatedAt: now }
      }
    }
    const incomingMeta = data.metadata ? parseMetadata(data.metadata) : {}
    incomingMeta.updatedAt = now
    if (workspaceId) {
      incomingMeta.isWorkspace = true
      incomingMeta.workspaceId = workspaceId
    }
    await db.insert(totpSecrets).values({
      id,
      userId,
      account: data.account,
      encryptedSecret: data.encryptedSecret,
      metadata: metadataStringify(incomingMeta),
      createdAt: now,
    })
    if (workspaceId) {
      await attachWorkspaceObject(workspaceId, 'totp', id, userId)
    }

    await broadcastRealtimeEvent({
      userId,
      kind: 'totp',
      rowId: id,
      action: 'create',
      workspaceId: workspaceId ?? null,
      tableId: 'totp_secrets',
      payload: { id, account: data.account, createdAt: now, updatedAt: now },
    })

    return { id, updatedAt: now }
  }
export const createTotpSecret = createServerFn({ method: 'POST' }).validator(__serverFn_createTotpSecret_validator).handler(__serverFn_createTotpSecret_handler)

export const __serverFn_updateTotpSecret_validator = (input: {
      id: string
      account?: string
      encryptedSecret?: string
      metadata?: string | Record<string, unknown> | null
      workspaceId?: string | null
      expectedUpdatedAt?: string | null
    }) => ({
      id: String(input.id),
      expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
      account:
        input.account !== undefined ? String(input.account).trim().slice(0, 200) : undefined,
      encryptedSecret:
        input.encryptedSecret !== undefined ? String(input.encryptedSecret) : undefined,
      metadata:
        input.metadata !== undefined && input.metadata !== null
          ? metadataStringify(normalizeMetadataInput(input.metadata))
          : null,
      workspaceId: normalizeOptionalWorkspaceId(input.workspaceId),
    })
export const __serverFn_updateTotpSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_updateTotpSecret_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update an authenticator')

    const existing = await loadAccessibleTotpRowIncludingTrash(userId, data.id)
    if (!existing) throw new Error('Authenticator not found')
    if (!(await canAccessTotpRow(userId, existing, 'write'))) {
      throw new Error('You do not have write access to this authenticator')
    }
    const currentVersion = totpRowVersion(existing)
    if (existing.isTrashed) {
      return conflictResult(data.id, 'trashed', existing.deletedAt ?? currentVersion)
    }
    if (isStaleExpected(data.expectedUpdatedAt, currentVersion)) {
      return conflictResult(data.id, 'stale', currentVersion)
    }
    const incoming = data.metadata ? parseMetadata(data.metadata) : null
    if (
      staleLegacyWriteAgainstWorkspaceKey(
        existing.metadata,
        incoming,
        data.metadata,
        data.encryptedSecret !== undefined,
      )
    ) {
      return conflictResult(data.id, 'stale', currentVersion)
    }
    if (data.account !== undefined && !data.account) {
      throw new Error('Give the authenticator an account name')
    }
    if (data.encryptedSecret !== undefined && !data.encryptedSecret) {
      throw new Error('Missing encrypted secret')
    }
    if (data.workspaceId && !(await canWriteWithWorkspaceKeychain(userId, data.workspaceId))) {
      throw new Error('You cannot write encrypted items in this workspace')
    }

    const now = new Date().toISOString()
    const previous = parseMetadata(existing.metadata)
    const merged: Record<string, unknown> = incoming ? { ...previous, ...incoming, updatedAt: now } : { ...previous, updatedAt: now }
    if (data.workspaceId) {
      merged.isWorkspace = true
      merged.workspaceId = data.workspaceId
    }
    const existingContext = await resolveObjectWorkspaceContext('totp', existing)

    const patch: Record<string, unknown> = {}
    if (data.account !== undefined) patch.account = data.account
    if (data.encryptedSecret !== undefined) patch.encryptedSecret = data.encryptedSecret
    if (Object.keys(patch).length > 0 || incoming || data.workspaceId) {
      patch.metadata = metadataStringify(merged)
    }

    if (Object.keys(patch).length > 0) {
      await db.update(totpSecrets).set(patch).where(eq(totpSecrets.id, data.id))
    }
    if (data.workspaceId) {
      await attachWorkspaceObject(data.workspaceId, 'totp', data.id, userId)
    }
    await broadcastRealtimeEvent({
      userId,
      kind: 'totp',
      rowId: data.id,
      action: 'update',
      workspaceId: data.workspaceId ?? existingContext.primary,
      tableId: 'totp_secrets',
      payload: { id: data.id, ...patch, updatedAt: now },
    })
    return { id: data.id, updatedAt: now }
  }
export const updateTotpSecret = createServerFn({ method: 'POST' }).validator(__serverFn_updateTotpSecret_validator).handler(__serverFn_updateTotpSecret_handler)

export const __serverFn_migrateLegacyWorkspaceObject_validator = (input: {
      workspaceId?: string
      kind?: string
      id?: string
      keyId?: string
      epoch?: number
      expectedMetadata?: string | null
      metadata?: string
      title?: string
      fields?: Record<string, string | null>
      encryptedSecret?: string
    }) => ({
      workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
      kind: String(input.kind ?? '').trim(),
      id: String(input.id ?? '').trim().slice(0, 128),
      keyId: String(input.keyId ?? '').trim().slice(0, 128),
      epoch: Number(input.epoch),
      expectedMetadata:
        input.expectedMetadata === null || input.expectedMetadata === undefined
          ? null
          : String(input.expectedMetadata),
      metadata: String(input.metadata ?? ''),
      title: input.title !== undefined ? String(input.title).slice(0, 32_000) : undefined,
      fields: normalizeVaultFields(input.fields),
      encryptedSecret:
        input.encryptedSecret !== undefined ? String(input.encryptedSecret) : undefined,
    })
export const __serverFn_migrateLegacyWorkspaceObject_handler = async ({ data }: { data: ReturnType<typeof __serverFn_migrateLegacyWorkspaceObject_validator> }): Promise<{ updated: boolean }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to upgrade workspace items')
    if (!data.workspaceId || !data.id) throw new Error('Workspace item details are invalid')
    if (data.kind !== 'vault' && data.kind !== 'totp') throw new Error('Unsupported object kind')
    if (!data.keyId || !Number.isInteger(data.epoch) || data.epoch < 1) {
      throw new Error('Workspace key details are invalid')
    }
    const access = await getWorkspaceAccess(userId, data.workspaceId)
    if (
      !access ||
      !access.keychainScope ||
      (access.scope !== 'write' && access.scope !== 'admin')
    ) {
      throw new Error('You do not have keychain write access to this workspace')
    }
    const workspaceRow = (
      await db
        .select({
          keyScheme: workspaces.keyScheme,
          creatorId: workspaces.creatorId,
          ownerId: workspaces.ownerId,
        })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!workspaceRow || workspaceRow.keyScheme !== 'wdek_v1') return { updated: false }
    const activeKey = (
      await db
        .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch })
        .from(workspaceKeys)
        .where(
          and(eq(workspaceKeys.workspaceId, data.workspaceId), eq(workspaceKeys.status, 'active')),
        )
        .orderBy(desc(workspaceKeys.epoch))
        .limit(1)
    ).at(0)
    if (!activeKey || activeKey.id !== data.keyId || activeKey.epoch !== data.epoch) {
      return { updated: false }
    }

    const incomingMeta = parseMetadata(data.metadata)
    const incomingKeyMeta = parseWorkspaceObjectKeyMeta(data.metadata)
    if (
      !incomingKeyMeta ||
      incomingKeyMeta.version !== 2 ||
      incomingKeyMeta.workspaceId !== data.workspaceId ||
      incomingKeyMeta.workspaceKeyId !== activeKey.id ||
      incomingKeyMeta.epoch !== activeKey.epoch ||
      !metadataString(incomingMeta, 'dek')
    ) {
      throw new Error('Workspace item key metadata is invalid')
    }

    const personalOwnerId = workspaceRow.ownerId ?? workspaceRow.creatorId
    const isPersonalWorkspace = data.workspaceId === personalOwnerId
    const now = new Date().toISOString()

    if (data.kind === 'vault') {
      const row = (
        await db.select().from(vaultItems).where(eq(vaultItems.id, data.id)).limit(1)
      ).at(0)
      if (!row || row.isTrashed) return { updated: false }
      if (row.metadata !== data.expectedMetadata) return { updated: false }
      if (parseWorkspaceObjectKeyMeta(row.metadata)) return { updated: false }
      if (row.workspaceId && row.workspaceId !== data.workspaceId) return { updated: false }
      const links = await db
        .select({ workspaceId: workspaceObjects.workspaceId })
        .from(workspaceObjects)
        .where(
          and(
            inArray(workspaceObjects.entityKind, ['credential', 'secret', 'vault']),
            eq(workspaceObjects.entityId, data.id),
          ),
        )
        .limit(20)
      const linkedIds = new Set(links.map((link) => link.workspaceId))
      for (const id of linkedIds) {
        if (id !== data.workspaceId) return { updated: false }
      }
      const currentMeta = parseMetadata(row.metadata)
      const attachedIds = new Set<string>()
      for (const key of ['workspaceId', 'workspace_id', 'projectId', 'project_id', 'keyWorkspaceId']) {
        const attached = metadataString(currentMeta, key)
        if (attached) attachedIds.add(attached)
      }
      if (Array.isArray(currentMeta.workspaceIds)) {
        for (const value of currentMeta.workspaceIds) {
          const attached = metadataString({ workspaceId: value }, 'workspaceId')
          if (attached) attachedIds.add(attached)
        }
      }
      for (const id of attachedIds) {
        if (id !== data.workspaceId) return { updated: false }
      }
      if (isPersonalWorkspace) {
        if (row.userId !== personalOwnerId) return { updated: false }
      } else if (
        row.workspaceId !== data.workspaceId &&
        !linkedIds.has(data.workspaceId) &&
        !attachedIds.has(data.workspaceId)
      ) {
        return { updated: false }
      }
      const migratedMeta: Record<string, unknown> = {
        ...stripLegacyVaultMetadata(incomingMeta),
        workspaceId: data.workspaceId,
        isWorkspace: true,
      }
      const patch: Record<string, unknown> = {
        title: data.title || row.title,
        metadata: metadataStringify(migratedMeta),
        storageVersion: 2,
        encryptedData: '',
        workspaceId: data.workspaceId,
        isWorkspace: true,
        updatedAt: now,
      }
      for (const key of VAULT_FIELD_KEYS) {
        patch[key] = data.fields[key] ?? null
      }
      const metadataWhere =
        data.expectedMetadata === null
          ? isNull(vaultItems.metadata)
          : eq(vaultItems.metadata, data.expectedMetadata)
      const updated = await db
        .update(vaultItems)
        .set(patch)
        .where(
          and(
            eq(vaultItems.id, data.id),
            eq(vaultItems.isTrashed, false),
            metadataWhere,
          ),
        )
        .returning({ id: vaultItems.id })
      if (updated.length === 0) return { updated: false }
      if (!linkedIds.has(data.workspaceId)) {
        await attachWorkspaceObject(data.workspaceId, 'credential', data.id, userId)
      }
      await broadcastRealtimeEvent({
        kind: 'vault',
        rowId: data.id,
        action: 'update',
        workspaceId: data.workspaceId,
        tableId: 'vault_items',
        payload: { id: data.id, workspaceId: data.workspaceId, updatedAt: now },
      })
      return { updated: true }
    }

    const row = (
      await db.select().from(totpSecrets).where(eq(totpSecrets.id, data.id)).limit(1)
    ).at(0)
    if (!row || row.isTrashed) return { updated: false }
    if (row.metadata !== data.expectedMetadata) return { updated: false }
    if (parseWorkspaceObjectKeyMeta(row.metadata)) return { updated: false }
    if (!data.encryptedSecret) throw new Error('Missing encrypted secret')
    const links = await db
      .select({ workspaceId: workspaceObjects.workspaceId })
      .from(workspaceObjects)
      .where(
        and(eq(workspaceObjects.entityKind, 'totp'), eq(workspaceObjects.entityId, data.id)),
      )
      .limit(20)
    const linkedIds = new Set(links.map((link) => link.workspaceId))
    for (const id of linkedIds) {
      if (id !== data.workspaceId) return { updated: false }
    }
    const currentMeta = parseMetadata(row.metadata)
    const attachedIds = new Set<string>()
    for (const key of ['workspaceId', 'workspace_id', 'projectId', 'project_id', 'keyWorkspaceId']) {
      const attached = metadataString(currentMeta, key)
      if (attached) attachedIds.add(attached)
    }
    if (Array.isArray(currentMeta.workspaceIds)) {
      for (const value of currentMeta.workspaceIds) {
        const attached = metadataString({ workspaceId: value }, 'workspaceId')
        if (attached) attachedIds.add(attached)
      }
    }
    for (const id of attachedIds) {
      if (id !== data.workspaceId) return { updated: false }
    }
    if (isPersonalWorkspace) {
      if (row.userId !== personalOwnerId) return { updated: false }
    } else if (!linkedIds.has(data.workspaceId) && !attachedIds.has(data.workspaceId)) {
      return { updated: false }
    }
    const nextMeta = {
      ...incomingMeta,
      workspaceId: data.workspaceId,
      isWorkspace: true,
      updatedAt: now,
    }
    const metadataWhere =
      data.expectedMetadata === null
        ? isNull(totpSecrets.metadata)
        : eq(totpSecrets.metadata, data.expectedMetadata)
    const updated = await db
      .update(totpSecrets)
      .set({
        encryptedSecret: data.encryptedSecret,
        metadata: metadataStringify(nextMeta),
      })
      .where(
        and(
          eq(totpSecrets.id, data.id),
          eq(totpSecrets.isTrashed, false),
          metadataWhere,
        ),
      )
      .returning({ id: totpSecrets.id })
    if (updated.length === 0) return { updated: false }
    if (!linkedIds.has(data.workspaceId)) {
      await attachWorkspaceObject(data.workspaceId, 'totp', data.id, userId)
    }
    await broadcastRealtimeEvent({
      kind: 'totp',
      rowId: data.id,
      action: 'update',
      workspaceId: data.workspaceId,
      tableId: 'totp_secrets',
      payload: { id: data.id, workspaceId: data.workspaceId, updatedAt: now },
    })
    return { updated: true }
  }
export const migrateLegacyWorkspaceObject = createServerFn({ method: 'POST' }).validator(__serverFn_migrateLegacyWorkspaceObject_validator).handler(__serverFn_migrateLegacyWorkspaceObject_handler)

export const __serverFn_deleteTotpSecret_validator = (input: { id: string; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_deleteTotpSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_deleteTotpSecret_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to delete an authenticator')

    const row = await loadAccessibleTotpRowIncludingTrash(userId, data.id)
    if (!row) throw new Error('Authenticator not found')
    if (!(await canAccessTotpRow(userId, row, 'write'))) {
      throw new Error('You do not have write access to this authenticator')
    }
    const currentVersion = totpRowVersion(row)
    if (row.isTrashed) {
      return { id: data.id, updatedAt: row.deletedAt ?? currentVersion }
    }
    if (isStaleExpected(data.expectedUpdatedAt, currentVersion)) {
      return conflictResult(data.id, 'stale', currentVersion)
    }

    const now = new Date().toISOString()
    const metadata = { ...parseMetadata(row.metadata), updatedAt: now }
    await db
      .update(totpSecrets)
      .set({ isTrashed: true, deletedAt: now, metadata: metadataStringify(metadata) })
      .where(eq(totpSecrets.id, data.id))

    const deleteContext = await resolveObjectWorkspaceContext('totp', row)
    await broadcastRealtimeEvent({
      userId,
      kind: 'totp',
      rowId: data.id,
      action: 'delete',
      workspaceId: deleteContext.primary ?? null,
      tableId: 'totp_secrets',
      payload: {
        id: data.id,
        account: row.account,
        isTrashed: true,
        deletedAt: now,
        updatedAt: now,
      },
    })

    return { id: data.id, updatedAt: now }
  }
export const deleteTotpSecret = createServerFn({ method: 'POST' }).validator(__serverFn_deleteTotpSecret_validator).handler(__serverFn_deleteTotpSecret_handler)

export const __serverFn_setTotpSecretPublic_validator = (input: { id: string; isPublic: boolean; expectedUpdatedAt?: string | null }) => ({
    id: String(input.id),
    isPublic: input.isPublic === true,
    expectedUpdatedAt: parseExpectedUpdatedAt(input.expectedUpdatedAt),
  })
export const __serverFn_setTotpSecretPublic_handler = async ({ data }: { data: ReturnType<typeof __serverFn_setTotpSecretPublic_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share an authenticator')

    const row = await loadAccessibleTotpRowIncludingTrash(userId, data.id)
    if (!row) throw new Error('Authenticator not found')
    if (!(await canAccessTotpRow(userId, row, 'write'))) {
      throw new Error('You do not have write access to this authenticator')
    }
    const currentVersion = totpRowVersion(row)
    if (row.isTrashed) {
      return conflictResult(data.id, 'trashed', row.deletedAt ?? currentVersion)
    }
    if (isStaleExpected(data.expectedUpdatedAt, currentVersion)) {
      return conflictResult(data.id, 'stale', currentVersion)
    }

    const now = new Date().toISOString()
    const metadata = metadataStringify({ ...parseMetadata(mergeShareFlags(row.metadata, data.isPublic)), updatedAt: now })
    await db
      .update(totpSecrets)
      .set({ metadata })
      .where(eq(totpSecrets.id, data.id))

    await broadcastRealtimeEvent({
      userId,
      kind: 'totp',
      rowId: data.id,
      action: 'update',
      workspaceId: null,
      tableId: 'totp_secrets',
      payload: { id: data.id, isPublic: data.isPublic, metadata, updatedAt: now },
    })

    return { id: data.id, isPublic: data.isPublic, updatedAt: now }
  }
export const setTotpSecretPublic = createServerFn({ method: 'POST' }).validator(__serverFn_setTotpSecretPublic_validator).handler(__serverFn_setTotpSecretPublic_handler)

export type PublicTotpSecret = {
  id: string
  keyAad: string | null
  account: string
  encryptedSecret: string
  issuer: string | null
  accountName: string | null
  url: string | null
  algorithm: string
  digits: number
  period: number
}

export const __serverFn_getPublicTotpSecret_validator = (input: { id: string }) => ({ id: String(input.id) })
export const __serverFn_getPublicTotpSecret_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getPublicTotpSecret_validator> }): Promise<PublicTotpSecret | null> => {
    const rows = await db
      .select()
      .from(totpSecrets)
      .where(and(eq(totpSecrets.id, data.id), eq(totpSecrets.isTrashed, false)))
      .limit(1)
    const row = rows.at(0)
    if (!row || !metadataIsShared(parseMetadata(row.metadata))) return null

    const meta = parseMetadata(row.metadata)
    const workspaceMeta = parseWorkspaceObjectKeyMeta(row.metadata)
    const digits = Number(meta.digits)
    const period = Number(meta.period)
    return {
      id: row.id,
      keyAad: workspaceMeta
        ? workspaceObjectAadsForMeta(workspaceMeta, row.id).dataAad
        : null,
      account: row.account,
      encryptedSecret: row.encryptedSecret,
      issuer: metadataString(meta, 'issuer'),
      accountName: metadataString(meta, 'accountName'),
      url: metadataString(meta, 'url'),
      algorithm:
        typeof meta.algorithm === 'string' && meta.algorithm ? meta.algorithm : 'SHA1',
      digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
      period: Number.isFinite(period) && period > 0 ? period : 30,
    }
  }
export const getPublicTotpSecret = createServerFn({ method: 'GET' }).validator(__serverFn_getPublicTotpSecret_validator).handler(__serverFn_getPublicTotpSecret_handler)

const TOTP_TEMP_SHARE_TTL_MS = 90_000
const TOTP_TEMP_CIPHERTEXT_MAX = 16 * 1024

let totpTempSchemaPromise: Promise<void> | null = null

function ensureTotpTempSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!totpTempSchemaPromise) {
    totpTempSchemaPromise = db
      .$client.execute(`CREATE TABLE IF NOT EXISTS totp_temp_shares (
        id TEXT PRIMARY KEY,
        totp_id TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        consumed_at INTEGER
      )`)
      .then(() =>
        db.$client.execute(
          `CREATE INDEX IF NOT EXISTS totp_temp_shares_expires_idx ON totp_temp_shares(expires_at)`,
        ),
      )
      .then(() => undefined)
      .catch(() => {
        totpTempSchemaPromise = null
      })
  }
  return totpTempSchemaPromise
}

function randomShareToken(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32))
  let token = ''
  for (const byte of bytes) token += byte.toString(16).padStart(2, '0')
  return token
}

export const __serverFn_createTotpTempShare_validator = (input: { id: string; ciphertext: string }) => ({
    id: String(input.id).slice(0, 64),
    ciphertext: typeof input.ciphertext === 'string' ? input.ciphertext : '',
  })
export const __serverFn_createTotpTempShare_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createTotpTempShare_validator> }): Promise<{ token: string; expiresAt: number }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share an authenticator')
    if (!data.id) throw new Error('Missing authenticator')
    if (!data.ciphertext || data.ciphertext.length > TOTP_TEMP_CIPHERTEXT_MAX) {
      throw new Error('Invalid temporary share payload')
    }

    const row = await loadAccessibleTotpRowIncludingTrash(userId, data.id)
    if (!row || row.isTrashed) throw new Error('Authenticator not found')
    if (!(await canAccessTotpRow(userId, row, 'read'))) {
      throw new Error('You do not have access to this authenticator')
    }

    await ensureTotpTempSchema()
    const now = Date.now()
    void db
      .delete(totpTempShares)
      .where(lt(totpTempShares.expiresAt, now - 3_600_000))
      .catch(() => undefined)

    const token = randomShareToken()
    const expiresAt = now + TOTP_TEMP_SHARE_TTL_MS
    await db.insert(totpTempShares).values({
      id: token,
      totpId: row.id,
      ciphertext: data.ciphertext,
      expiresAt,
      createdAt: now,
    })
    return { token, expiresAt }
  }
export const createTotpTempShare = createServerFn({ method: 'POST' }).validator(__serverFn_createTotpTempShare_validator).handler(__serverFn_createTotpTempShare_handler)

export const __serverFn_consumeTotpTempShare_validator = (input: { token: string }) => ({
    token: String(input.token).slice(0, 128),
  })
export const __serverFn_consumeTotpTempShare_handler = async ({ data }: { data: ReturnType<typeof __serverFn_consumeTotpTempShare_validator> }): Promise<{ ciphertext: string; expiresAt: number } | null> => {
    if (!/^[0-9a-f]{64}$/.test(data.token)) return null
    await ensureTotpTempSchema()
    const now = Date.now()
    const claimed = await db
      .update(totpTempShares)
      .set({ consumedAt: now })
      .where(
        and(
          eq(totpTempShares.id, data.token),
          isNull(totpTempShares.consumedAt),
          gt(totpTempShares.expiresAt, now),
        ),
      )
      .returning({ id: totpTempShares.id })
    if (claimed.length === 0) return null
    const rows = await db
      .select({
        ciphertext: totpTempShares.ciphertext,
        expiresAt: totpTempShares.expiresAt,
      })
      .from(totpTempShares)
      .where(eq(totpTempShares.id, data.token))
      .limit(1)
    const row = rows.at(0)
    if (!row) return null
    return { ciphertext: row.ciphertext, expiresAt: row.expiresAt }
  }
export const consumeTotpTempShare = createServerFn({ method: 'POST' }).validator(__serverFn_consumeTotpTempShare_validator).handler(__serverFn_consumeTotpTempShare_handler)

export const __serverFn_createVaultKeychain_validator = (input: { wrappedKey: string; salt: string; params: string; account?: string }) => ({
      wrappedKey: String(input.wrappedKey),
      salt: String(input.salt),
      params: String(input.params),
      account: String(input.account ?? 'masterpass').slice(0, 120),
    })
export const __serverFn_createVaultKeychain_handler = async ({ data }: { data: ReturnType<typeof __serverFn_createVaultKeychain_validator> }) => {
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
  }
export const createVaultKeychain = createServerFn({ method: 'POST' }).validator(__serverFn_createVaultKeychain_validator).handler(__serverFn_createVaultKeychain_handler)

export const __serverFn_saveVaultKeychain_validator = (input: { wrappedKey: string; salt: string; params: string }) => ({
    wrappedKey: String(input.wrappedKey),
    salt: String(input.salt),
    params: String(input.params),
  })
export const __serverFn_saveVaultKeychain_handler = async ({ data }: { data: ReturnType<typeof __serverFn_saveVaultKeychain_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to update your vault')
    if (!data.wrappedKey || !data.salt) throw new Error('Missing key material')

    const targetId = `keychain_${userId}_password`
    const now = new Date().toISOString()
    const existing = await db
      .select({ id: keychain.id })
      .from(keychain)
      .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
      .limit(1)
    if (existing.length > 0) {
      await db
        .update(keychain)
        .set({
          account: 'masterpass',
          encryptedPayload: data.wrappedKey,
          nonce: data.salt,
          metadata: data.params,
          updatedAt: now,
        })
        .where(and(eq(keychain.userId, userId), eq(keychain.type, 'password')))
    } else {
      await db.insert(keychain).values({
        id: targetId,
        userId,
        account: 'masterpass',
        type: 'password',
        encryptedPayload: data.wrappedKey,
        nonce: data.salt,
        metadata: data.params,
        createdAt: now,
        updatedAt: now,
      })
    }
    return { ok: true }
  }
export const saveVaultKeychain = createServerFn({ method: 'POST' }).validator(__serverFn_saveVaultKeychain_validator).handler(__serverFn_saveVaultKeychain_handler)

function assertUnsealedForReseal(
  source: Record<string, unknown>,
  unsealed: Record<string, string | null>,
  fields: readonly string[],
): void {
  for (const field of fields) {
    const raw = source[field]
    const value = unsealed[field]
    if (typeof raw === 'string' && raw.trim() && looksEncrypted(raw) && value === raw) {
      throw new Error('Could not unlock this item with the current vault key')
    }
  }
}

function decodeMekBase64(value: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const bytes = parseKeyToBytes(value.trim())
    if (bytes.length !== 32) return null
    return bytes
  } catch {
    return null
  }
}

export const __serverFn_prepareVaultShareDek_validator = (input: {
      id: string
      mek: string
      fields?: Record<string, string | null>
      rotate?: boolean
    }) => ({
      id: String(input.id),
      mek: String(input.mek || ''),
      fields: normalizeVaultFields(input.fields),
      rotate: input.rotate === true,
    })
export const __serverFn_prepareVaultShareDek_handler = async ({ data }: { data: ReturnType<typeof __serverFn_prepareVaultShareDek_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share this item')
    const mekBytes = decodeMekBase64(data.mek)
    if (!mekBytes) throw new Error('Unlock your vault to create a share link')

    const row = await loadAccessibleVaultRow(userId, data.id)
    if (!row) throw new Error('Vault item not found')

    const previousMeta = parseMetadata(row.metadata)
    const effective = vaultRowToSecret(row)
    const sourceDek = metadataString(previousMeta, 'dek') ?? effective.dek
    const vaultSource = {
      name: effective.name,
      username: effective.username,
      password: effective.password,
      url: effective.url,
      notes: effective.notes,
      customFields: effective.customFields,
      cardNumber: effective.cardNumber,
      cardholderName: effective.cardholderName,
      cardExpiry: effective.cardExpiry,
      cardCVV: effective.cardCVV,
      cardPIN: effective.cardPIN,
      dek: sourceDek,
    }
    const workspaceMeta = parseWorkspaceObjectKeyMeta(row.metadata)
    if (workspaceMeta) {
      throw new Error('Workspace-key items must be shared and rotated on-device')
    }
    const existingFields = await unsealFields(vaultSource, VAULT_ENCRYPTED_FIELDS, mekBytes)
    assertUnsealedForReseal(vaultSource, existingFields, VAULT_ENCRYPTED_FIELDS)
    const payload: Record<string, string | null | undefined> = { ...existingFields }
    const fields = data.fields as Record<string, string | null | undefined>
    for (const key of VAULT_ENCRYPTED_FIELDS) {
      if (fields[key] !== undefined) payload[key] = fields[key]
    }
    const { encryptedFields, wrappedDek } = await sealFields(
      payload,
      VAULT_ENCRYPTED_FIELDS,
      mekBytes,
      data.rotate ? null : sourceDek,
    )
    const mergedMeta = stripLegacyVaultMetadata({
      ...previousMeta,
      itemType: readItemType(row.metadata, row.type),
      dek: wrappedDek,
    })
    const patch: Record<string, unknown> = {
      metadata: metadataStringify(mergedMeta),
      storageVersion: 2,
      updatedAt: new Date().toISOString(),
    }
    patch.title = encryptedFields.name ?? (effective.name || row.title)
    for (const key of VAULT_FIELD_KEYS) {
      patch[key] = encryptedFields[key] ?? null
    }
    patch.encryptedData = ''

    await db.update(vaultItems).set(patch).where(eq(vaultItems.id, data.id))
    return {
      dek: wrappedDek,
      metadata: metadataStringify(mergedMeta),
      fields: encryptedFields,
    }
  }
export const prepareVaultShareDek = createServerFn({ method: 'POST' }).validator(__serverFn_prepareVaultShareDek_validator).handler(__serverFn_prepareVaultShareDek_handler)

export const __serverFn_prepareTotpShareDek_validator = (input: {
      id: string
      mek: string
      fields?: Record<string, string | null>
      rotate?: boolean
    }) => {
      const fields: Partial<Record<(typeof TOTP_SEALED_FIELDS)[number], string | null>> = {}
      if (input.fields) {
        for (const key of TOTP_SEALED_FIELDS) {
          const value = input.fields[key]
          if (value === null || typeof value === 'string') fields[key] = value
        }
      }
      return {
        id: String(input.id),
        mek: String(input.mek || ''),
        fields,
        rotate: input.rotate === true,
      }
    }
export const __serverFn_prepareTotpShareDek_handler = async ({ data }: { data: ReturnType<typeof __serverFn_prepareTotpShareDek_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to share this code')
    const mekBytes = decodeMekBase64(data.mek)
    if (!mekBytes) throw new Error('Unlock your vault to create a share link')

    const row = await loadAccessibleTotpRow(userId, data.id)
    if (!row) throw new Error('Authenticator not found')

    const previousMeta = parseMetadata(row.metadata)
    const sourceDek = metadataString(previousMeta, 'dek')
    const totpSource = {
      issuer: metadataString(previousMeta, 'issuer'),
      accountName: metadataString(previousMeta, 'accountName'),
      url: metadataString(previousMeta, 'url'),
      secretKey: row.encryptedSecret,
      dek: sourceDek,
    }
    const workspaceMeta = parseWorkspaceObjectKeyMeta(row.metadata)
    if (workspaceMeta) {
      throw new Error('Workspace-key authenticators must be shared and rotated on-device')
    }
    const existingFields = await unsealFields(totpSource, TOTP_FIELDS, mekBytes)
    assertUnsealedForReseal(totpSource, existingFields, TOTP_FIELDS)
    const payload: Record<string, string | null | undefined> = {
      issuer: existingFields.issuer,
      accountName: existingFields.accountName,
      url: existingFields.url,
      secretKey: existingFields.secretKey,
    }
    for (const key of TOTP_SEALED_FIELDS) {
      if (data.fields[key] !== undefined) payload[key] = data.fields[key]
    }
    const { encryptedFields, wrappedDek } = await sealFields(
      payload,
      TOTP_FIELDS,
      mekBytes,
      data.rotate ? null : sourceDek,
    )
    const mergedMeta = {
      ...previousMeta,
      issuer: encryptedFields.issuer ?? null,
      accountName: encryptedFields.accountName ?? null,
      url: encryptedFields.url ?? null,
      dek: wrappedDek,
    }
    await db
      .update(totpSecrets)
      .set({
        encryptedSecret: encryptedFields.secretKey ?? row.encryptedSecret,
        metadata: metadataStringify(mergedMeta),
      })
      .where(eq(totpSecrets.id, data.id))
    return {
      dek: wrappedDek,
      metadata: metadataStringify(mergedMeta),
      fields: {
        issuer: encryptedFields.issuer ?? null,
        accountName: encryptedFields.accountName ?? null,
        url: encryptedFields.url ?? null,
        secretKey: encryptedFields.secretKey ?? null,
      },
    }
  }
export const prepareTotpShareDek = createServerFn({ method: 'POST' }).validator(__serverFn_prepareTotpShareDek_validator).handler(__serverFn_prepareTotpShareDek_handler)

export type { VaultFieldKey }
