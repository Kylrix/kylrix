import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  keychain,
  userIdentityKeys,
  workspaceKeyEnvelopes,
  workspaceKeys,
  workspaceMembers,
  workspaces,
} from './db/schema'
import { ensureWorkspaceInviteSchema } from './db/migrate-workspaces'
import { getWorkspaceAccess } from './workspaces'
import { broadcastRealtimeEvent } from './realtime'
import {
  IDENTITY_KEY_ALGORITHM,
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

export const getMyIdentityKey = createServerFn({ method: 'GET' }).handler(
  async (): Promise<IdentityKeyContext | null> => {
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
  },
)

export const registerIdentityKey = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      keyId?: string
      publicKey?: string
      algorithm?: string
      wrappedPrivateKey?: string
    }) => ({
      keyId: String(input.keyId ?? '').trim().slice(0, 128),
      publicKey: String(input.publicKey ?? '').slice(0, 16_000),
      algorithm: String(input.algorithm ?? IDENTITY_KEY_ALGORITHM).trim().slice(0, 64),
      wrappedPrivateKey: String(input.wrappedPrivateKey ?? '').slice(0, 16_000),
    }),
  )
  .handler(async ({ data }) => {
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
  })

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

export const getWorkspaceKeyState = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  }))
  .handler(async ({ data }): Promise<WorkspaceKeyState> => {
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
    if (scheme === 'legacy') {
      return {
        workspaceId: data.workspaceId,
        scheme,
        isOwner: access.isOwner,
        canManage: access.scope === 'admin',
        activeKey: null,
        keys: [],
      }
    }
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
  })

export const bootstrapWorkspaceKey = createServerFn({ method: 'POST' })
  .validator(
    (input: {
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
    }),
  )
  .handler(async ({ data }): Promise<{ id: string; epoch: number; created: boolean }> => {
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
    if (scheme === 'legacy') {
      throw new Error(
        'This workspace is legacy and cannot be converted in place. Create a new workspace to use workspace keys.',
      )
    }
    const existingKeys = await db
      .select()
      .from(workspaceKeys)
      .where(eq(workspaceKeys.workspaceId, data.workspaceId))
      .orderBy(desc(workspaceKeys.epoch))
      .limit(64)
    const active = existingKeys.find((row) => row.status === 'active') ?? null
    const now = new Date().toISOString()
    if (active && (await activeKeyHasEnvelope(active.id))) {
      if (scheme !== 'wdek_v1') {
        await db
          .update(workspaces)
          .set({ keyScheme: 'wdek_v1' })
          .where(eq(workspaces.id, data.workspaceId))
      }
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
    if (scheme !== 'wdek_v1') {
      await db
        .update(workspaces)
        .set({ keyScheme: 'wdek_v1' })
        .where(eq(workspaces.id, data.workspaceId))
    }
    return { id: data.id, epoch: data.epoch, created: true }
  })

export type WorkspaceKeyFanout = {
  activeKey: { id: string; epoch: number }
  recipients: Array<{
    userId: string
    keyId: string
    publicKey: JsonWebKey
    algorithm: string
  }>
}

export const getWorkspaceKeyFanout = createServerFn({ method: 'GET' })
  .validator((input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  }))
  .handler(async ({ data }): Promise<WorkspaceKeyFanout> => {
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
  })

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

export const requestWorkspaceKeyGrant = createServerFn({ method: 'POST' })
  .validator((input: { workspaceId?: string }) => ({
    workspaceId: String(input.workspaceId ?? '').trim().slice(0, 128),
  }))
  .handler(async ({ data }): Promise<{ requested: boolean }> => {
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
  })

export const putWorkspaceKeyEnvelope = createServerFn({ method: 'POST' })
  .validator(
    (input: {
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
    }),
  )
  .handler(async ({ data }) => {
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
  })
