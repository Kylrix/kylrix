import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { db } from './db/client'
import {
  keychain,
  userIdentityKeys,
  workspaceKeyEnvelopes,
  workspaceKeys,
  workspaceObjects,
  workspaces,
} from './db/schema'
import {
  WORKSPACE_KEY_SCHEME,
  parseWorkspaceObjectKeyMeta,
  unwrapIdentityPrivateKey,
  unwrapWorkspaceKeyFromEnvelope,
  workspaceKeyMetadataPatch,
  workspaceObjectAads,
  workspaceObjectAadsForMeta,
} from '../lib/workspace-keys'
import type {
  WorkspaceKeyScheme,
  WorkspaceObjectAads,
} from '../lib/workspace-keys'
import { getWorkspaceAccess } from './workspaces.server'

const NON_WORKSPACE_SCOPES = new Set(['personal', 'inbox', 'default'])

function normalizeWorkspaceId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return NON_WORKSPACE_SCOPES.has(trimmed.toLowerCase()) ? null : trimmed
}

function parseMeta(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* ignore malformed metadata */
  }
  return {}
}

export type ObjectWorkspaceContext = {
  ids: string[]
  primary: string | null
}

export function objectWorkspaceContextFromRow(
  row: { workspaceId?: string | null; metadata?: string | null },
  linkedWorkspaceIds: readonly string[] = [],
): ObjectWorkspaceContext {
  const meta = parseMeta(row.metadata)
  const ids: string[] = []
  const seen = new Set<string>()
  const add = (value: unknown) => {
    const id = normalizeWorkspaceId(value)
    if (!id || seen.has(id)) return
    seen.add(id)
    ids.push(id)
  }
  const column = normalizeWorkspaceId(row.workspaceId)
  add(column)
  for (const linked of linkedWorkspaceIds) add(linked)
  add(meta.keyWorkspaceId)
  add(meta.workspaceId)
  add(meta.workspace_id)
  add(meta.projectId)
  add(meta.project_id)
  if (Array.isArray(meta.workspaceIds)) {
    for (const id of meta.workspaceIds) add(id)
  }
  const primaryCandidates = [
    column,
    normalizeWorkspaceId(linkedWorkspaceIds[0]),
    normalizeWorkspaceId(meta.keyWorkspaceId),
    normalizeWorkspaceId(meta.workspaceId),
    normalizeWorkspaceId(meta.workspace_id),
    normalizeWorkspaceId(meta.projectId),
    normalizeWorkspaceId(meta.project_id),
    ids[0],
  ]
  let primary: string | null = null
  for (const candidate of primaryCandidates) {
    if (candidate) {
      primary = candidate
      break
    }
  }
  return { ids, primary }
}

function entityKindsFor(kind: 'vault' | 'totp'): string[] {
  return kind === 'vault' ? ['credential', 'secret', 'vault'] : ['totp']
}

export async function loadWorkspaceLinksForEntity(
  kind: 'vault' | 'totp',
  entityId: string,
): Promise<string[]> {
  const rows = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, entityId),
        inArray(workspaceObjects.entityKind, entityKindsFor(kind)),
      ),
    )
    .limit(50)
  return Array.from(new Set(rows.map((row) => row.workspaceId).filter(Boolean)))
}

export async function loadWorkspaceLinksForEntities(
  kind: 'vault' | 'totp',
  entityIds: readonly string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (entityIds.length === 0) return map
  const rows = await db
    .select({
      entityId: workspaceObjects.entityId,
      workspaceId: workspaceObjects.workspaceId,
    })
    .from(workspaceObjects)
    .where(
      and(
        inArray(workspaceObjects.entityId, entityIds),
        inArray(workspaceObjects.entityKind, entityKindsFor(kind)),
      ),
    )
    .limit(Math.min(2000, entityIds.length * 4))
  for (const row of rows) {
    if (!row.workspaceId) continue
    const list = map.get(row.entityId) ?? []
    if (!list.includes(row.workspaceId)) list.push(row.workspaceId)
    map.set(row.entityId, list)
  }
  return map
}

export async function resolveObjectWorkspaceContext(
  kind: 'vault' | 'totp',
  row: { id: string; workspaceId?: string | null; metadata?: string | null },
): Promise<ObjectWorkspaceContext> {
  const links = await loadWorkspaceLinksForEntity(kind, row.id)
  return objectWorkspaceContextFromRow(row, links)
}

export type ResolvedWorkspaceObjectKey = {
  workspaceId: string
  workspaceKeyId: string
  epoch: number
  version: 1 | 2
  key: Uint8Array<ArrayBuffer>
  aads: WorkspaceObjectAads
  metadataPatch: Record<string, unknown>
}

export type WorkspaceObjectKeyResolver = {
  workspaceKeyScheme: (workspaceId: string) => Promise<WorkspaceKeyScheme>
  resolveObjectKey: (input: {
    userId: string
    mek: Uint8Array<ArrayBuffer> | null | undefined
    objectId: string
    metadata: string | null | undefined
  }) => Promise<ResolvedWorkspaceObjectKey | null>
  resolveActiveObjectKey: (input: {
    userId: string
    mek: Uint8Array<ArrayBuffer> | null | undefined
    workspaceId: string
    objectId: string
  }) => Promise<ResolvedWorkspaceObjectKey | null>
}

type IdentityMaterial = {
  keyId: string
  privateKey: JsonWebKey
}

function normalizeScheme(raw: string | null | undefined): WorkspaceKeyScheme {
  if (raw === 'pending' || raw === 'wdek_v1' || raw === 'legacy') return raw
  return 'legacy'
}

export function createWorkspaceObjectKeyResolver(): WorkspaceObjectKeyResolver {
  const schemeCache = new Map<string, WorkspaceKeyScheme>()
  const identityCache = new Map<string, IdentityMaterial | null>()
  const wdekCache = new Map<string, Uint8Array<ArrayBuffer> | null>()

  async function workspaceKeyScheme(workspaceId: string): Promise<WorkspaceKeyScheme> {
    const cached = schemeCache.get(workspaceId)
    if (cached) return cached
    const row = (
      await db
        .select({ keyScheme: workspaces.keyScheme })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1)
    ).at(0)
    const scheme = row ? normalizeScheme(row.keyScheme) : 'legacy'
    schemeCache.set(workspaceId, scheme)
    return scheme
  }

  async function loadIdentity(
    userId: string,
    mek: Uint8Array<ArrayBuffer> | null | undefined,
  ): Promise<IdentityMaterial | null> {
    if (!mek) return null
    const cached = identityCache.get(userId)
    if (cached) return cached
    const identity = (
      await db
        .select({ keyId: userIdentityKeys.keyId })
        .from(userIdentityKeys)
        .where(and(eq(userIdentityKeys.userId, userId), eq(userIdentityKeys.status, 'active')))
        .orderBy(desc(userIdentityKeys.createdAt))
        .limit(1)
    ).at(0)
    if (!identity) return null
    const wrapped = (
      await db
        .select({ encryptedPayload: keychain.encryptedPayload })
        .from(keychain)
        .where(
          and(
            eq(keychain.userId, userId),
            eq(keychain.type, 'identity'),
            eq(keychain.account, identity.keyId),
          ),
        )
        .limit(1)
    ).at(0)?.encryptedPayload
    if (!wrapped) return null
    try {
      const privateKey = await unwrapIdentityPrivateKey(wrapped, mek)
      const material = { keyId: identity.keyId, privateKey }
      identityCache.set(userId, material)
      return material
    } catch {
      return null
    }
  }

  async function unwrapWdek(input: {
    userId: string
    mek: Uint8Array<ArrayBuffer> | null | undefined
    workspaceId: string
    workspaceKeyId: string
    epoch: number
  }): Promise<Uint8Array<ArrayBuffer> | null> {
    if (!input.mek) return null
    const cacheKey = `${input.userId}:${input.workspaceId}:${input.workspaceKeyId}:${input.epoch}`
    if (wdekCache.has(cacheKey)) return wdekCache.get(cacheKey) ?? null
    const access = await getWorkspaceAccess(input.userId, input.workspaceId)
    if (!access?.keychainScope) {
      wdekCache.set(cacheKey, null)
      return null
    }
    const identity = await loadIdentity(input.userId, input.mek)
    if (!identity) return null
    const envelope = (
      await db
        .select({ wrappedWdek: workspaceKeyEnvelopes.wrappedWdek })
        .from(workspaceKeyEnvelopes)
        .where(
          and(
            eq(workspaceKeyEnvelopes.workspaceId, input.workspaceId),
            eq(workspaceKeyEnvelopes.workspaceKeyId, input.workspaceKeyId),
            eq(workspaceKeyEnvelopes.recipientUserId, input.userId),
            eq(workspaceKeyEnvelopes.recipientKeyId, identity.keyId),
            isNull(workspaceKeyEnvelopes.revokedAt),
          ),
        )
        .limit(1)
    ).at(0)
    if (!envelope) return null
    try {
      const key = await unwrapWorkspaceKeyFromEnvelope({
        wrappedEnvelope: envelope.wrappedWdek,
        recipientPrivateKey: identity.privateKey,
        workspaceId: input.workspaceId,
        workspaceKeyId: input.workspaceKeyId,
        epoch: input.epoch,
        recipientUserId: input.userId,
        recipientKeyId: identity.keyId,
      })
      wdekCache.set(cacheKey, key)
      return key
    } catch {
      return null
    }
  }

  async function resolveObjectKey(input: {
    userId: string
    mek: Uint8Array<ArrayBuffer> | null | undefined
    objectId: string
    metadata: string | null | undefined
  }): Promise<ResolvedWorkspaceObjectKey | null> {
    if (!input.mek) return null
    const meta = parseWorkspaceObjectKeyMeta(input.metadata)
    if (!meta) return null
    const key = await unwrapWdek({
      userId: input.userId,
      mek: input.mek,
      workspaceId: meta.workspaceId,
      workspaceKeyId: meta.workspaceKeyId,
      epoch: meta.epoch,
    })
    if (!key) return null
    return {
      workspaceId: meta.workspaceId,
      workspaceKeyId: meta.workspaceKeyId,
      epoch: meta.epoch,
      version: meta.version,
      key,
      aads: workspaceObjectAadsForMeta(meta, input.objectId),
      metadataPatch: {
        keyScheme: WORKSPACE_KEY_SCHEME,
        keyWorkspaceId: meta.workspaceId,
        keyId: meta.workspaceKeyId,
        keyEpoch: meta.epoch,
        keyAadVersion: meta.version,
      },
    }
  }

  async function resolveActiveObjectKey(input: {
    userId: string
    mek: Uint8Array<ArrayBuffer> | null | undefined
    workspaceId: string
    objectId: string
  }): Promise<ResolvedWorkspaceObjectKey | null> {
    if (!input.mek || !input.workspaceId) return null
    const scheme = await workspaceKeyScheme(input.workspaceId)
    if (scheme !== WORKSPACE_KEY_SCHEME) return null
    const active = (
      await db
        .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch })
        .from(workspaceKeys)
        .where(
          and(
            eq(workspaceKeys.workspaceId, input.workspaceId),
            eq(workspaceKeys.status, 'active'),
          ),
        )
        .orderBy(desc(workspaceKeys.epoch))
        .limit(1)
    ).at(0)
    if (!active) return null
    const key = await unwrapWdek({
      userId: input.userId,
      mek: input.mek,
      workspaceId: input.workspaceId,
      workspaceKeyId: active.id,
      epoch: active.epoch,
    })
    if (!key) return null
    const aads = workspaceObjectAads({
      workspaceId: input.workspaceId,
      objectId: input.objectId,
      workspaceKeyId: active.id,
      epoch: active.epoch,
      version: 2,
    })
    return {
      workspaceId: input.workspaceId,
      workspaceKeyId: active.id,
      epoch: active.epoch,
      version: 2,
      key,
      aads,
      metadataPatch: workspaceKeyMetadataPatch({
        scheme: WORKSPACE_KEY_SCHEME,
        workspaceId: input.workspaceId,
        keyId: active.id,
        epoch: active.epoch,
      }),
    }
  }

  return { workspaceKeyScheme, resolveObjectKey, resolveActiveObjectKey }
}
