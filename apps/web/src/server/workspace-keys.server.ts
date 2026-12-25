import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  keychain,
  totpSecrets,
  userIdentityKeys,
  vaultItems,
  workspaceKeyEnvelopes,
  workspaceKeys,
  workspaceMembers,
  workspaceObjects,
  workspaces,
} from './db/schema'
import { ensureWorkspaceInviteSchema } from './db/migrate-workspaces'
import { getWorkspaceAccess } from './workspaces.server'
import { broadcastRealtimeEvent } from './realtime'
import {
  IDENTITY_KEY_ALGORITHM,
  parseWorkspaceObjectKeyMeta,
  workspaceKeyEnvelopeAad,
} from '../lib/workspace-keys'
import type { WorkspaceKeyScheme } from '../lib/workspace-keys'

async function currentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session?.user.id ?? null
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* ignore malformed json */
  }
  return {}
}

function normalizeScheme(raw: string | null | undefined): WorkspaceKeyScheme {
  if (raw === 'pending' || raw === 'wdek_v1' || raw === 'legacy') return raw
  return 'legacy'
}

export type IdentityKeyBundle = {
  keyId: string
  publicKey: JsonWebKey
  algorithm: string
  wrappedPrivateKey: string
  createdAt: string
}

export type IdentityKeyContext = {
  userId: string
  identity: IdentityKeyBundle | null
}

export const __serverFn_getMyIdentityKey_handler = async (): Promise<IdentityKeyContext | null> => {
    const userId = await currentUserId()
    if (!userId) return null
    await ensureWorkspaceInviteSchema()
    const rows = await db
      .select()
      .from(userIdentityKeys)
      .where(and(eq(userIdentityKeys.userId, userId), eq(userIdentityKeys.status, 'active')))
      .orderBy(desc(userIdentityKeys.createdAt))
      .limit(1)
    const row = rows.at(0)
    if (!row) return { userId, identity: null }
    const keyRows = await db
      .select({ encryptedPayload: keychain.encryptedPayload })
      .from(keychain)
      .where(
        and(
          eq(keychain.userId, userId),
          eq(keychain.type, 'identity'),
          eq(keychain.account, row.keyId),
        ),
      )
      .limit(1)
    const wrappedPrivateKey = keyRows.at(0)?.encryptedPayload
    if (!wrappedPrivateKey) return { userId, identity: null }
    return {
      userId,
      identity: {
        keyId: row.keyId,
        publicKey: parseJsonObject(row.publicKey),
        algorithm: row.algorithm,
        wrappedPrivateKey,
        createdAt: row.createdAt,
      },
    }
  }
export const getMyIdentityKey = createServerFn({ method: 'GET' }).handler(__serverFn_getMyIdentityKey_handler)

export const __serverFn_registerIdentityKey_validator = (input: {
      keyId?: string
      publicKey?: string
      algorithm?: string
      wrappedPrivateKey?: string
    }) => ({
      keyId: String(input.keyId ?? '').trim().slice(0, 128),
      publicKey: String(input.publicKey ?? '').slice(0, 16_000),
      algorithm: String(input.algorithm ?? IDENTITY_KEY_ALGORITHM).trim().slice(0, 64),
      wrappedPrivateKey: String(input.wrappedPrivateKey ?? '').slice(0, 16_000),
    })
export const __serverFn_registerIdentityKey_handler = async ({ data }: { data: ReturnType<typeof __serverFn_registerIdentityKey_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to register an identity key')
    if (!data.keyId || data.keyId.length < 8) throw new Error('Identity key ID is invalid')
    if (data.algorithm !== IDENTITY_KEY_ALGORITHM) throw new Error('Unsupported identity key algorithm')
    if (!data.publicKey || !data.wrappedPrivateKey) throw new Error('Missing identity key material')
    let publicKey: Record<string, unknown>
    try {
      publicKey = JSON.parse(data.publicKey) as Record<string, unknown>
    } catch {
      throw new Error('Identity public key is invalid')
    }
    if (
      publicKey.kty !== 'OKP' ||
      publicKey.crv !== 'X25519' ||
      typeof publicKey.x !== 'string'
    ) {
      throw new Error('Identity public key is invalid')
    }
    await ensureWorkspaceInviteSchema()
    const existing = await db
      .select({ id: userIdentityKeys.id, publicKey: userIdentityKeys.publicKey })
      .from(userIdentityKeys)
      .where(
        and(
          eq(userIdentityKeys.userId, userId),
          eq(userIdentityKeys.keyId, data.keyId),
          eq(userIdentityKeys.status, 'active'),
        ),
      )
      .limit(1)
    if (existing.length > 0) return { ok: true, keyId: data.keyId }
    const now = new Date().toISOString()
    await db
      .update(userIdentityKeys)
      .set({ status: 'revoked', revokedAt: now })
      .where(
        and(eq(userIdentityKeys.userId, userId), eq(userIdentityKeys.status, 'active')),
      )
    await db.insert(userIdentityKeys).values({
      id: ulid(),
      userId,
      keyId: data.keyId,
      publicKey: data.publicKey,
      algorithm: data.algorithm,
      status: 'active',
      createdAt: now,
    })
    await db.insert(keychain).values({
      id: `keychain_${userId}_identity_${data.keyId}`,
      userId,
      account: data.keyId,
      type: 'identity',
      encryptedPayload: data.wrappedPrivateKey,
      nonce: 'identity',
      metadata: JSON.stringify({ algorithm: data.algorithm }),
      createdAt: now,
      updatedAt: now,
    })
    return { ok: true, keyId: data.keyId }
  }
export const registerIdentityKey = createServerFn({ method: 'POST' }).validator(__serverFn_registerIdentityKey_validator).handler(__serverFn_registerIdentityKey_handler)

export type WorkspaceKeyEnvelopeView = {
  recipientKeyId: string
  wrappedWdek: string
}

export type WorkspaceKeyView = {
  id: string
  epoch: number
  status: string
  createdAt: string
  envelope: WorkspaceKeyEnvelopeView | null
}

export type WorkspaceKeyState = {
  workspaceId: string
  scheme: WorkspaceKeyScheme
  isOwner: boolean
  canManage: boolean
  activeKey: { id: string; epoch: number } | null
  keys: WorkspaceKeyView[]
}

async function activeKeyHasEnvelope(workspaceKeyId: string): Promise<boolean> {
  const rows = await db
    .select({ id: workspaceKeyEnvelopes.id })
    .from(workspaceKeyEnvelopes)
    .where(
      and(
        eq(workspaceKeyEnvelopes.workspaceKeyId, workspaceKeyId),
        isNull(workspaceKeyEnvelopes.revokedAt),
      ),
    )
    .limit(1)
  return rows.length > 0
}

function assertValidEnvelope(raw: string, expectedAad: string): void {
  let envelope: unknown
  try {
    envelope = JSON.parse(raw)
  } catch {
    throw new Error('Workspace key envelope is invalid')
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('Workspace key envelope is invalid')
  }
  const parsed = envelope as Record<string, unknown>
  const epk = parsed.epk
  if (
    parsed.v !== 1 ||
    parsed.aad !== expectedAad ||
    !epk ||
    typeof epk !== 'object' ||
    Array.isArray(epk) ||
    (epk as Record<string, unknown>).kty !== 'OKP' ||
    (epk as Record<string, unknown>).crv !== 'X25519' ||
    typeof (epk as Record<string, unknown>).x !== 'string' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.ct !== 'string'
  ) {
    throw new Error('Workspace key envelope is not bound to this member and key')
  }
}

export const __serverFn_getWorkspaceKeyState_validator = (input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  })
export const __serverFn_getWorkspaceKeyState_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getWorkspaceKeyState_validator> }): Promise<WorkspaceKeyState> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to access workspace keys')
    if (!data.workspaceId) throw new Error('Workspace is required')
    await ensureWorkspaceInviteSchema()
    const access = await getWorkspaceAccess(userId, data.workspaceId)
    if (!access || !access.keychainScope) {
      throw new Error('You do not have keychain access to this workspace')
    }
    const workspaceRow = (
      await db
        .select({ keyScheme: workspaces.keyScheme })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    const scheme = normalizeScheme(workspaceRow?.keyScheme)
    const keyRows = await db
      .select()
      .from(workspaceKeys)
      .where(eq(workspaceKeys.workspaceId, data.workspaceId))
      .orderBy(desc(workspaceKeys.epoch))
      .limit(32)
    const identity = (
      await db
        .select({ keyId: userIdentityKeys.keyId })
        .from(userIdentityKeys)
        .where(and(eq(userIdentityKeys.userId, userId), eq(userIdentityKeys.status, 'active')))
        .orderBy(desc(userIdentityKeys.createdAt))
        .limit(1)
    ).at(0)
    const envelopes =
      identity && keyRows.length > 0
        ? await db
            .select()
            .from(workspaceKeyEnvelopes)
            .where(
              and(
                eq(workspaceKeyEnvelopes.workspaceId, data.workspaceId),
                eq(workspaceKeyEnvelopes.recipientUserId, userId),
                eq(workspaceKeyEnvelopes.recipientKeyId, identity.keyId),
                isNull(workspaceKeyEnvelopes.revokedAt),
                inArray(
                  workspaceKeyEnvelopes.workspaceKeyId,
                  keyRows.map((row) => row.id),
                ),
              ),
            )
            .limit(64)
        : []
    const envelopeByKey = new Map(envelopes.map((row) => [row.workspaceKeyId, row]))
    const active = keyRows.find((row) => row.status === 'active') ?? null
    const usableActive = active && (await activeKeyHasEnvelope(active.id)) ? active : null
    return {
      workspaceId: data.workspaceId,
      scheme,
      isOwner: access.isOwner,
      canManage: access.scope === 'admin',
      activeKey: usableActive ? { id: usableActive.id, epoch: usableActive.epoch } : null,
      keys: keyRows.map((row) => {
        const envelope = envelopeByKey.get(row.id)
        return {
          id: row.id,
          epoch: row.epoch,
          status: row.status,
          createdAt: row.createdAt,
          envelope: envelope
            ? {
                recipientKeyId: envelope.recipientKeyId,
                wrappedWdek: envelope.wrappedWdek,
              }
            : null,
        }
      }),
    }
  }
export const getWorkspaceKeyState = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceKeyState_validator).handler(__serverFn_getWorkspaceKeyState_handler)

export const __serverFn_bootstrapWorkspaceKey_validator = (input: {
      workspaceId?: string
      id?: string
      epoch?: number
      recipientKeyId?: string
      wrappedWdek?: string
    }) => ({
      workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
      id: String(input.id ?? '').trim().slice(0, 128),
      epoch: Number(input.epoch),
      recipientKeyId: String(input.recipientKeyId ?? '').trim().slice(0, 128),
      wrappedWdek: String(input.wrappedWdek ?? '').slice(0, 32_000),
    })
export const __serverFn_bootstrapWorkspaceKey_handler = async ({ data }: { data: ReturnType<typeof __serverFn_bootstrapWorkspaceKey_validator> }): Promise<{ id: string; epoch: number; created: boolean }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to initialize workspace keys')
    if (!data.workspaceId || !data.id || data.id.length < 8) {
      throw new Error('Workspace key details are invalid')
    }
    if (!Number.isInteger(data.epoch) || data.epoch < 1) {
      throw new Error('Workspace key epoch is invalid')
    }
    if (!data.recipientKeyId || !data.wrappedWdek) {
      throw new Error('Missing workspace key envelope')
    }
    await ensureWorkspaceInviteSchema()
    const access = await getWorkspaceAccess(userId, data.workspaceId)
    if (!access || access.scope !== 'admin' || !access.keychainScope) {
      throw new Error('Only workspace admins with keychain access can initialize workspace keys')
    }
    const workspaceRow = (
      await db
        .select({ keyScheme: workspaces.keyScheme })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!workspaceRow) throw new Error('Workspace not found')
    const scheme = normalizeScheme(workspaceRow.keyScheme)
    const existingKeys = await db
      .select()
      .from(workspaceKeys)
      .where(eq(workspaceKeys.workspaceId, data.workspaceId))
      .orderBy(desc(workspaceKeys.epoch))
      .limit(64)
    const active = existingKeys.find((row) => row.status === 'active') ?? null
    const now = new Date().toISOString()
    const promoteScheme = async () => {
      if (scheme === 'wdek_v1') return
      await db
        .update(workspaces)
        .set({ keyScheme: 'wdek_v1' })
        .where(eq(workspaces.id, data.workspaceId))
      await broadcastRealtimeEvent({
        workspaceId: data.workspaceId,
        kind: 'workspace',
        rowId: data.workspaceId,
        action: 'update',
        tableId: 'workspaces',
        payload: { id: data.workspaceId, workspaceId: data.workspaceId, keyScheme: 'wdek_v1' },
      })
    }
    if (active && (await activeKeyHasEnvelope(active.id))) {
      await promoteScheme()
      return { id: active.id, epoch: active.epoch, created: false }
    }
    if (active) {
      await db
        .update(workspaceKeys)
        .set({ status: 'rotated', rotatedAt: now })
        .where(eq(workspaceKeys.id, active.id))
    }
    const nextEpoch = (existingKeys[0]?.epoch ?? 0) + 1
    if (data.epoch !== nextEpoch) {
      throw new Error('Workspace key epoch is out of date; reload and try again')
    }
    if (existingKeys.some((row) => row.id === data.id)) {
      throw new Error('Workspace key ID already exists')
    }
    const identity = (
      await db
        .select({ keyId: userIdentityKeys.keyId })
        .from(userIdentityKeys)
        .where(
          and(
            eq(userIdentityKeys.userId, userId),
            eq(userIdentityKeys.keyId, data.recipientKeyId),
            eq(userIdentityKeys.status, 'active'),
          ),
        )
        .limit(1)
    ).at(0)
    if (!identity) throw new Error('Identity key is not active')
    assertValidEnvelope(
      data.wrappedWdek,
      workspaceKeyEnvelopeAad({
        workspaceId: data.workspaceId,
        workspaceKeyId: data.id,
        epoch: data.epoch,
        recipientUserId: userId,
        recipientKeyId: data.recipientKeyId,
      }),
    )
    try {
      await db.insert(workspaceKeys).values({
        id: data.id,
        workspaceId: data.workspaceId,
        epoch: data.epoch,
        status: 'active',
        createdAt: now,
      })
    } catch (error) {
      const raced = (
        await db
          .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch })
          .from(workspaceKeys)
          .where(
            and(
              eq(workspaceKeys.workspaceId, data.workspaceId),
              eq(workspaceKeys.status, 'active'),
            ),
          )
          .limit(1)
      ).at(0)
      if (raced) return { id: raced.id, epoch: raced.epoch, created: false }
      throw error
    }
    try {
      await db.insert(workspaceKeyEnvelopes).values({
        id: ulid(),
        workspaceKeyId: data.id,
        workspaceId: data.workspaceId,
        recipientUserId: userId,
        recipientKeyId: data.recipientKeyId,
        wrappedWdek: data.wrappedWdek,
        createdAt: now,
      })
    } catch (error) {
      await db.delete(workspaceKeys).where(eq(workspaceKeys.id, data.id))
      throw error
    }
    await promoteScheme()
    return { id: data.id, epoch: data.epoch, created: true }
  }
export const bootstrapWorkspaceKey = createServerFn({ method: 'POST' }).validator(__serverFn_bootstrapWorkspaceKey_validator).handler(__serverFn_bootstrapWorkspaceKey_handler)

export type WorkspaceKeyFanout = {
  activeKey: { id: string; epoch: number }
  recipients: Array<{
    userId: string
    keyId: string
    publicKey: JsonWebKey
    algorithm: string
  }>
}

export const __serverFn_getWorkspaceKeyFanout_validator = (input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  })
export const __serverFn_getWorkspaceKeyFanout_handler = async ({ data }: { data: ReturnType<typeof __serverFn_getWorkspaceKeyFanout_validator> }): Promise<WorkspaceKeyFanout> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to distribute workspace keys')
    await ensureWorkspaceInviteSchema()
    const access = await getWorkspaceAccess(userId, data.workspaceId)
    if (!access || !access.keychainScope) {
      throw new Error('You do not have keychain access to this workspace')
    }
    const workspaceRow = (
      await db
        .select({ keyScheme: workspaces.keyScheme, creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!workspaceRow || normalizeScheme(workspaceRow.keyScheme) !== 'wdek_v1') {
      throw new Error('Workspace keys are not initialized')
    }
    const active = (
      await db
        .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch })
        .from(workspaceKeys)
        .where(
          and(eq(workspaceKeys.workspaceId, data.workspaceId), eq(workspaceKeys.status, 'active')),
        )
        .orderBy(desc(workspaceKeys.epoch))
        .limit(1)
    ).at(0)
    if (!active) throw new Error('Workspace key is not active')
    const members = await db
      .select({
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
        keychainScope: workspaceMembers.keychainScope,
      })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, data.workspaceId))
      .limit(500)
    const allowed = new Map<string, boolean>()
    for (const member of members) {
      allowed.set(member.userId, member.role === 'owner' || Boolean(member.keychainScope))
    }
    const ownerId = workspaceRow.ownerId ?? workspaceRow.creatorId
    if (ownerId) allowed.set(ownerId, true)
    const recipientIds = Array.from(allowed.entries())
      .filter(([, permitted]) => permitted)
      .map(([id]) => id)
    if (recipientIds.length === 0) return { activeKey: active, recipients: [] }
    const identities = await db
      .select({
        userId: userIdentityKeys.userId,
        keyId: userIdentityKeys.keyId,
        publicKey: userIdentityKeys.publicKey,
        algorithm: userIdentityKeys.algorithm,
        createdAt: userIdentityKeys.createdAt,
      })
      .from(userIdentityKeys)
      .where(
        and(
          inArray(userIdentityKeys.userId, recipientIds),
          eq(userIdentityKeys.status, 'active'),
        ),
      )
      .orderBy(desc(userIdentityKeys.createdAt))
    const latestIdentity = new Map<string, (typeof identities)[number]>()
    for (const identity of identities) {
      if (!latestIdentity.has(identity.userId)) latestIdentity.set(identity.userId, identity)
    }
    const envelopes = await db
      .select({
        recipientUserId: workspaceKeyEnvelopes.recipientUserId,
        recipientKeyId: workspaceKeyEnvelopes.recipientKeyId,
      })
      .from(workspaceKeyEnvelopes)
      .where(
        and(
          eq(workspaceKeyEnvelopes.workspaceKeyId, active.id),
          isNull(workspaceKeyEnvelopes.revokedAt),
        ),
      )
      .limit(1000)
    const enveloped = new Set(
      envelopes.map((row) => `${row.recipientUserId}:${row.recipientKeyId}`),
    )
    const recipients: WorkspaceKeyFanout['recipients'] = []
    for (const recipientId of recipientIds) {
      const identity = latestIdentity.get(recipientId)
      if (!identity) continue
      if (enveloped.has(`${identity.userId}:${identity.keyId}`)) continue
      recipients.push({
        userId: identity.userId,
        keyId: identity.keyId,
        publicKey: parseJsonObject(identity.publicKey),
        algorithm: identity.algorithm,
      })
    }
    return { activeKey: active, recipients }
  }
export const getWorkspaceKeyFanout = createServerFn({ method: 'GET' }).validator(__serverFn_getWorkspaceKeyFanout_validator).handler(__serverFn_getWorkspaceKeyFanout_handler)

async function activeIdentityForUser(userId: string): Promise<{ keyId: string } | null> {
  const row = (
    await db
      .select({ keyId: userIdentityKeys.keyId })
      .from(userIdentityKeys)
      .where(and(eq(userIdentityKeys.userId, userId), eq(userIdentityKeys.status, 'active')))
      .orderBy(desc(userIdentityKeys.createdAt))
      .limit(1)
  ).at(0)
  return row ?? null
}

export const __serverFn_requestWorkspaceKeyGrant_validator = (input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  })
export const __serverFn_requestWorkspaceKeyGrant_handler = async ({ data }: { data: ReturnType<typeof __serverFn_requestWorkspaceKeyGrant_validator> }): Promise<{ requested: boolean }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to request workspace key access')
    if (!data.workspaceId) throw new Error('Workspace is required')
    await ensureWorkspaceInviteSchema()
    const access = await getWorkspaceAccess(userId, data.workspaceId)
    if (!access || !access.keychainScope) {
      throw new Error('You do not have keychain access to this workspace')
    }
    const workspaceRow = (
      await db
        .select({ keyScheme: workspaces.keyScheme })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!workspaceRow || normalizeScheme(workspaceRow.keyScheme) === 'legacy') {
      return { requested: false }
    }
    const active = (
      await db
        .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch })
        .from(workspaceKeys)
        .where(
          and(eq(workspaceKeys.workspaceId, data.workspaceId), eq(workspaceKeys.status, 'active')),
        )
        .orderBy(desc(workspaceKeys.epoch))
        .limit(1)
    ).at(0)
    if (!active) return { requested: false }
    const identity = await activeIdentityForUser(userId)
    if (!identity) throw new Error('Register an identity key before requesting workspace key access')
    const own = (
      await db
        .select({ id: workspaceKeyEnvelopes.id })
        .from(workspaceKeyEnvelopes)
        .where(
          and(
            eq(workspaceKeyEnvelopes.workspaceKeyId, active.id),
            eq(workspaceKeyEnvelopes.recipientUserId, userId),
            eq(workspaceKeyEnvelopes.recipientKeyId, identity.keyId),
            isNull(workspaceKeyEnvelopes.revokedAt),
          ),
        )
        .limit(1)
    ).at(0)
    if (own) return { requested: false }
    const envelopeRows = await db
      .select({ recipientUserId: workspaceKeyEnvelopes.recipientUserId })
      .from(workspaceKeyEnvelopes)
      .where(
        and(
          eq(workspaceKeyEnvelopes.workspaceKeyId, active.id),
          isNull(workspaceKeyEnvelopes.revokedAt),
        ),
      )
      .limit(500)
    const recipients = Array.from(
      new Set(envelopeRows.map((row) => row.recipientUserId).filter((id) => id && id !== userId)),
    )
    if (recipients.length > 0) {
      await broadcastRealtimeEvent({
        recipientIds: recipients,
        kind: 'workspace',
        rowId: data.workspaceId,
        action: 'update',
        tableId: 'workspaces',
        payload: {
          id: data.workspaceId,
          workspaceId: data.workspaceId,
          workspaceKeyRequest: true,
          requesterUserId: userId,
          requesterKeyId: identity.keyId,
          workspaceKeyId: active.id,
          workspaceKeyEpoch: active.epoch,
        },
      })
    }
    return { requested: recipients.length > 0 }
  }
export const requestWorkspaceKeyGrant = createServerFn({ method: 'POST' }).validator(__serverFn_requestWorkspaceKeyGrant_validator).handler(__serverFn_requestWorkspaceKeyGrant_handler)

export const __serverFn_putWorkspaceKeyEnvelope_validator = (input: {
      workspaceId?: string
      workspaceKeyId?: string
      recipientUserId?: string
      recipientKeyId?: string
      wrappedWdek?: string
    }) => ({
      workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
      workspaceKeyId: String(input.workspaceKeyId ?? '').trim().slice(0, 128),
      recipientUserId: String(input.recipientUserId ?? '').trim().slice(0, 128),
      recipientKeyId: String(input.recipientKeyId ?? '').trim().slice(0, 128),
      wrappedWdek: String(input.wrappedWdek ?? '').slice(0, 32_000),
    })
export const __serverFn_putWorkspaceKeyEnvelope_handler = async ({ data }: { data: ReturnType<typeof __serverFn_putWorkspaceKeyEnvelope_validator> }) => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to grant workspace key access')
    await ensureWorkspaceInviteSchema()
    const actor = await getWorkspaceAccess(userId, data.workspaceId)
    if (!actor || !actor.keychainScope) {
      throw new Error('You do not have keychain access to this workspace')
    }
    const keyRow = (
      await db
        .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch, status: workspaceKeys.status })
        .from(workspaceKeys)
        .where(
          and(
            eq(workspaceKeys.id, data.workspaceKeyId),
            eq(workspaceKeys.workspaceId, data.workspaceId),
          ),
        )
        .limit(1)
    ).at(0)
    if (!keyRow || keyRow.status !== 'active') throw new Error('Workspace key is not active')
    const member = (
      await db
        .select({
          role: workspaceMembers.role,
          keychainScope: workspaceMembers.keychainScope,
        })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, data.workspaceId),
            eq(workspaceMembers.userId, data.recipientUserId),
          ),
        )
        .limit(1)
    ).at(0)
    const workspaceRow = (
      await db
        .select({ creatorId: workspaces.creatorId, ownerId: workspaces.ownerId })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    const isOwnerRecipient =
      data.recipientUserId === workspaceRow?.ownerId ||
      data.recipientUserId === workspaceRow?.creatorId
    const recipientAllowed =
      isOwnerRecipient || (member && (member.role === 'owner' || Boolean(member.keychainScope)))
    if (!recipientAllowed) {
      throw new Error('Recipient does not have keychain access to this workspace')
    }
    const identity = (
      await db
        .select({ keyId: userIdentityKeys.keyId })
        .from(userIdentityKeys)
        .where(
          and(
            eq(userIdentityKeys.userId, data.recipientUserId),
            eq(userIdentityKeys.keyId, data.recipientKeyId),
            eq(userIdentityKeys.status, 'active'),
          ),
        )
        .limit(1)
    ).at(0)
    if (!identity) throw new Error('Recipient identity key is not active')
    assertValidEnvelope(
      data.wrappedWdek,
      workspaceKeyEnvelopeAad({
        workspaceId: data.workspaceId,
        workspaceKeyId: keyRow.id,
        epoch: keyRow.epoch,
        recipientUserId: data.recipientUserId,
        recipientKeyId: data.recipientKeyId,
      }),
    )
    const existing = (
      await db
        .select({ id: workspaceKeyEnvelopes.id, revokedAt: workspaceKeyEnvelopes.revokedAt })
        .from(workspaceKeyEnvelopes)
        .where(
          and(
            eq(workspaceKeyEnvelopes.workspaceKeyId, keyRow.id),
            eq(workspaceKeyEnvelopes.recipientUserId, data.recipientUserId),
            eq(workspaceKeyEnvelopes.recipientKeyId, data.recipientKeyId),
          ),
        )
        .limit(1)
    ).at(0)
    if (existing && !existing.revokedAt) return { ok: true }
    const now = new Date().toISOString()
    if (existing) {
      await db
        .update(workspaceKeyEnvelopes)
        .set({ wrappedWdek: data.wrappedWdek, revokedAt: null, createdAt: now })
        .where(eq(workspaceKeyEnvelopes.id, existing.id))
    } else {
      await db.insert(workspaceKeyEnvelopes).values({
        id: ulid(),
        workspaceKeyId: keyRow.id,
        workspaceId: data.workspaceId,
        recipientUserId: data.recipientUserId,
        recipientKeyId: data.recipientKeyId,
        wrappedWdek: data.wrappedWdek,
        createdAt: now,
      })
    }
    await broadcastRealtimeEvent({
      recipientIds: [data.recipientUserId],
      kind: 'workspace',
      rowId: data.workspaceId,
      action: 'update',
      tableId: 'workspaces',
      payload: {
        id: data.workspaceId,
        workspaceId: data.workspaceId,
        workspaceKeyGranted: true,
        recipientUserId: data.recipientUserId,
        workspaceKeyId: keyRow.id,
        workspaceKeyEpoch: keyRow.epoch,
      },
    })
    return { ok: true }
  }
export const putWorkspaceKeyEnvelope = createServerFn({ method: 'POST' }).validator(__serverFn_putWorkspaceKeyEnvelope_validator).handler(__serverFn_putWorkspaceKeyEnvelope_handler)

const REWRAP_CANDIDATE_LIMIT = 200
const REWRAP_LINK_LIMIT = 500

export type WorkspaceObjectRewrapKind = 'vault' | 'totp'

export type WorkspaceObjectRewrapCandidate = {
  kind: WorkspaceObjectRewrapKind
  id: string
  workspaceKeyId: string
  epoch: number
  wrappedDek: string
}

export type WorkspaceObjectRewrapCandidates = {
  activeKey: { id: string; epoch: number } | null
  candidates: WorkspaceObjectRewrapCandidate[]
}

function metadataWrappedDek(raw: string): string | null {
  const parsed = parseJsonObject(raw)
  return typeof parsed.dek === 'string' && parsed.dek.trim() ? parsed.dek.trim() : null
}

export const __serverFn_listWorkspaceObjectRewrapCandidates_validator = (input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  })
export const __serverFn_listWorkspaceObjectRewrapCandidates_handler = async ({ data }: { data: ReturnType<typeof __serverFn_listWorkspaceObjectRewrapCandidates_validator> }): Promise<WorkspaceObjectRewrapCandidates> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to inspect workspace object keys')
    if (!data.workspaceId) throw new Error('Workspace is required')
    await ensureWorkspaceInviteSchema()
    const access = await getWorkspaceAccess(userId, data.workspaceId)
    if (!access || !access.keychainScope) {
      throw new Error('You do not have keychain access to this workspace')
    }
    const workspaceRow = (
      await db
        .select({ keyScheme: workspaces.keyScheme })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!workspaceRow || normalizeScheme(workspaceRow.keyScheme) !== 'wdek_v1') {
      return { activeKey: null, candidates: [] }
    }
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
    if (!activeKey) return { activeKey: null, candidates: [] }

    const candidates: WorkspaceObjectRewrapCandidate[] = []
    const consider = (
      kind: WorkspaceObjectRewrapKind,
      id: string,
      metadata: string | null,
    ) => {
      const meta = parseWorkspaceObjectKeyMeta(metadata)
      if (!meta || meta.version !== 2 || meta.workspaceId !== data.workspaceId) return
      if (meta.workspaceKeyId === activeKey.id && meta.epoch === activeKey.epoch) return
      const wrappedDek = metadataWrappedDek(metadata!)
      if (!wrappedDek) return
      candidates.push({
        kind,
        id,
        workspaceKeyId: meta.workspaceKeyId,
        epoch: meta.epoch,
        wrappedDek,
      })
    }

    const linkedVaultRows = await db
      .select({ entityId: workspaceObjects.entityId })
      .from(workspaceObjects)
      .where(
        and(
          eq(workspaceObjects.workspaceId, data.workspaceId),
          eq(workspaceObjects.entityKind, 'credential'),
        ),
      )
      .limit(REWRAP_LINK_LIMIT)
    const linkedVaultIds = Array.from(new Set(linkedVaultRows.map((row) => row.entityId)))
    const vaultScope =
      linkedVaultIds.length > 0
        ? or(
            eq(vaultItems.workspaceId, data.workspaceId),
            inArray(vaultItems.id, linkedVaultIds),
          )!
        : eq(vaultItems.workspaceId, data.workspaceId)
    const vaultRows = await db
      .select({
        id: vaultItems.id,
        metadata: vaultItems.metadata,
        workspaceId: vaultItems.workspaceId,
      })
      .from(vaultItems)
      .where(and(eq(vaultItems.isTrashed, false), vaultScope))
      .orderBy(desc(vaultItems.updatedAt))
      .limit(REWRAP_CANDIDATE_LIMIT)
    for (const row of vaultRows) {
      if (candidates.length >= REWRAP_CANDIDATE_LIMIT) break
      if (row.workspaceId && row.workspaceId !== data.workspaceId) continue
      consider('vault', row.id, row.metadata)
    }

    if (candidates.length < REWRAP_CANDIDATE_LIMIT) {
      const linkedTotpRows = await db
        .select({ entityId: workspaceObjects.entityId })
        .from(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.workspaceId, data.workspaceId),
            eq(workspaceObjects.entityKind, 'totp'),
          ),
        )
        .limit(REWRAP_LINK_LIMIT)
      const linkedTotpIds = Array.from(new Set(linkedTotpRows.map((row) => row.entityId)))
      if (linkedTotpIds.length > 0) {
        const totpRows = await db
          .select({ id: totpSecrets.id, metadata: totpSecrets.metadata })
          .from(totpSecrets)
          .where(and(eq(totpSecrets.isTrashed, false), inArray(totpSecrets.id, linkedTotpIds)))
          .orderBy(desc(totpSecrets.createdAt))
          .limit(REWRAP_CANDIDATE_LIMIT)
        for (const row of totpRows) {
          if (candidates.length >= REWRAP_CANDIDATE_LIMIT) break
          consider('totp', row.id, row.metadata)
        }
      }
    }

    return { activeKey, candidates }
  }
export const listWorkspaceObjectRewrapCandidates = createServerFn({ method: 'GET' }).validator(__serverFn_listWorkspaceObjectRewrapCandidates_validator).handler(__serverFn_listWorkspaceObjectRewrapCandidates_handler)

export const __serverFn_rewrapWorkspaceObjectDek_validator = (input: {
      workspaceId?: string
      kind?: string
      id?: string
      fromKeyId?: string
      fromEpoch?: number
      fromWrappedDek?: string
      toKeyId?: string
      toEpoch?: number
      wrappedDek?: string
    }) => ({
      workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
      kind: String(input.kind ?? '').trim(),
      id: String(input.id ?? '').trim().slice(0, 128),
      fromKeyId: String(input.fromKeyId ?? '').trim().slice(0, 128),
      fromEpoch: Number(input.fromEpoch),
      fromWrappedDek: String(input.fromWrappedDek ?? '').slice(0, 32_000),
      toKeyId: String(input.toKeyId ?? '').trim().slice(0, 128),
      toEpoch: Number(input.toEpoch),
      wrappedDek: String(input.wrappedDek ?? '').slice(0, 32_000),
    })
export const __serverFn_rewrapWorkspaceObjectDek_handler = async ({ data }: { data: ReturnType<typeof __serverFn_rewrapWorkspaceObjectDek_validator> }): Promise<{ updated: boolean }> => {
    const userId = await currentUserId()
    if (!userId) throw new Error('Sign in to rotate workspace object keys')
    if (!data.workspaceId || !data.id) throw new Error('Workspace object details are invalid')
    if (data.kind !== 'vault' && data.kind !== 'totp') throw new Error('Unsupported object kind')
    if (
      !data.fromKeyId ||
      !data.toKeyId ||
      !Number.isInteger(data.fromEpoch) ||
      data.fromEpoch < 1 ||
      !Number.isInteger(data.toEpoch) ||
      data.toEpoch < 1 ||
      !data.fromWrappedDek ||
      !data.wrappedDek
    ) {
      throw new Error('Workspace object rewrap details are invalid')
    }
    if (data.fromKeyId === data.toKeyId) return { updated: false }
    await ensureWorkspaceInviteSchema()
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
        .select({ keyScheme: workspaces.keyScheme })
        .from(workspaces)
        .where(eq(workspaces.id, data.workspaceId))
        .limit(1)
    ).at(0)
    if (!workspaceRow || normalizeScheme(workspaceRow.keyScheme) !== 'wdek_v1') {
      return { updated: false }
    }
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
    if (!activeKey || activeKey.id !== data.toKeyId || activeKey.epoch !== data.toEpoch) {
      return { updated: false }
    }
    const sourceKey = (
      await db
        .select({ id: workspaceKeys.id })
        .from(workspaceKeys)
        .where(
          and(
            eq(workspaceKeys.workspaceId, data.workspaceId),
            eq(workspaceKeys.id, data.fromKeyId),
            eq(workspaceKeys.epoch, data.fromEpoch),
          ),
        )
        .limit(1)
    ).at(0)
    if (!sourceKey) return { updated: false }

    let currentMetadata: string | null = null
    let tableId: string
    let rowId: string
    if (data.kind === 'vault') {
      const row = (
        await db
          .select({
            id: vaultItems.id,
            metadata: vaultItems.metadata,
            workspaceId: vaultItems.workspaceId,
            isTrashed: vaultItems.isTrashed,
          })
          .from(vaultItems)
          .where(eq(vaultItems.id, data.id))
          .limit(1)
      ).at(0)
      if (!row || row.isTrashed) return { updated: false }
      if (row.workspaceId && row.workspaceId !== data.workspaceId) return { updated: false }
      if (!row.workspaceId) {
        const link = (
          await db
            .select({ id: workspaceObjects.id })
            .from(workspaceObjects)
            .where(
              and(
                eq(workspaceObjects.workspaceId, data.workspaceId),
                eq(workspaceObjects.entityKind, 'credential'),
                eq(workspaceObjects.entityId, data.id),
              ),
            )
            .limit(1)
        ).at(0)
        if (!link) return { updated: false }
      }
      currentMetadata = row.metadata
      tableId = 'vault_items'
      rowId = data.id
    } else {
      const row = (
        await db
          .select({
            id: totpSecrets.id,
            metadata: totpSecrets.metadata,
            isTrashed: totpSecrets.isTrashed,
          })
          .from(totpSecrets)
          .where(eq(totpSecrets.id, data.id))
          .limit(1)
      ).at(0)
      if (!row || row.isTrashed) return { updated: false }
      const link = (
        await db
          .select({ id: workspaceObjects.id })
          .from(workspaceObjects)
          .where(
            and(
              eq(workspaceObjects.workspaceId, data.workspaceId),
              eq(workspaceObjects.entityKind, 'totp'),
              eq(workspaceObjects.entityId, data.id),
            ),
          )
          .limit(1)
      ).at(0)
      if (!link) return { updated: false }
      currentMetadata = row.metadata
      tableId = 'totp_secrets'
      rowId = data.id
    }

    const meta = parseWorkspaceObjectKeyMeta(currentMetadata)
    if (
      !meta ||
      meta.version !== 2 ||
      meta.workspaceId !== data.workspaceId ||
      meta.workspaceKeyId !== data.fromKeyId ||
      meta.epoch !== data.fromEpoch
    ) {
      return { updated: false }
    }
    const currentDek = metadataWrappedDek(currentMetadata!)
    if (!currentDek || currentDek !== data.fromWrappedDek) return { updated: false }

    const merged = {
      ...parseJsonObject(currentMetadata!),
      keyScheme: 'wdek_v1',
      keyWorkspaceId: data.workspaceId,
      keyId: data.toKeyId,
      keyEpoch: data.toEpoch,
      keyAadVersion: 2,
      dek: data.wrappedDek,
    }
    const nextMetadata = JSON.stringify(merged)
    const updated =
      data.kind === 'vault'
        ? await db
            .update(vaultItems)
            .set({ metadata: nextMetadata })
            .where(
              and(
                eq(vaultItems.id, data.id),
                eq(vaultItems.isTrashed, false),
                eq(vaultItems.metadata, currentMetadata!),
              ),
            )
            .returning({ id: vaultItems.id })
        : await db
            .update(totpSecrets)
            .set({ metadata: nextMetadata })
            .where(
              and(
                eq(totpSecrets.id, data.id),
                eq(totpSecrets.isTrashed, false),
                eq(totpSecrets.metadata, currentMetadata!),
              ),
            )
            .returning({ id: totpSecrets.id })
    const changed = updated.length > 0
    await (changed
      ? broadcastRealtimeEvent({
          kind: data.kind === 'vault' ? 'vault' : 'totp',
          rowId,
          action: 'update',
          workspaceId: data.workspaceId,
          tableId,
          payload: { id: rowId, workspaceId: data.workspaceId },
        })
      : Promise.resolve())
    return { updated: changed }
  }
export const rewrapWorkspaceObjectDek = createServerFn({ method: 'POST' }).validator(__serverFn_rewrapWorkspaceObjectDek_validator).handler(__serverFn_rewrapWorkspaceObjectDek_handler)
