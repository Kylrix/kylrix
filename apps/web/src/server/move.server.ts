import { ulid } from '@kylrix/protocol'
import { createServerFn } from '@tanstack/react-start'
import type { JsonObject } from '../lib/json-value'
import type { BearerAuth } from './pats'
import { oauthActorAllowsWorkspace } from './oauth-workspace-grants.server'
import { normalizeFormClosesAt } from '../lib/form-closure'
import { ensureFormResponseMetaSchema } from './db/migrate-form-response-meta'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, count, eq, inArray } from 'drizzle-orm'
import { auth } from './auth'
import { db } from './db/client'
import {
  agenticSessions,
  events,
  formResponses,
  forms,
  goals,
  ideas,
  totpSecrets,
  vaultItems,
  workflows,
  workspaceKeys,
  workspaceObjects,
  workspaces,
} from './db/schema'
import {
  canAccessPersonalWorkspaceEntity,
  canWriteToWorkspace,
  canWriteWithWorkspaceKeychain,
} from './workspaces.server'
import { broadcastRealtimeEvent } from './realtime'
import { isReminderEnabled } from './reminders'
import {
  flowMetadataWithWorkspace,
  flowWorkspaceIdFromMetadata,
  toFlowDetail,
} from './flows.server'
import { vaultRowToSecret } from './vault.server'

export type CanonicalObjectKind =
  | 'note'
  | 'goal'
  | 'event'
  | 'form'
  | 'credential'
  | 'totp'
  | 'flow'
  | 'agent_session'

export type PreparedVaultMove = {
  title: string
  type: string
  fields: Record<string, string | null>
  metadata: string
}

export type PreparedTotpMove = {
  account: string
  encryptedSecret: string
  metadata: string
}

export type MoveObjectInput = {
  kind: string
  id: string
  targetWorkspaceId?: string | null
  sourceWorkspaceId?: string | null
  vault?: PreparedVaultMove | null
  totp?: PreparedTotpMove | null
}

type MovePreparedPayload = {
  vault: PreparedVaultMove | null
  totp: PreparedTotpMove | null
}

const MOVE_VAULT_FIELD_KEYS = [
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

const MOVE_VAULT_LEGACY_METADATA_KEYS = ['name', ...MOVE_VAULT_FIELD_KEYS] as const
const MOVE_KEY_METADATA_KEYS = ['keyScheme', 'keyWorkspaceId', 'keyId', 'keyEpoch', 'keyAadVersion'] as const

function parsePreparedMetadata(raw: unknown): Record<string, unknown> {
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new Error('Invalid encrypted item metadata')
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid encrypted item metadata')
  }
  return { ...(parsed as Record<string, unknown>) }
}

function normalizePreparedVaultPayload(raw: unknown): PreparedVaultMove | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid vault move payload')
  }
  const input = raw as Record<string, unknown>
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : ''
  if (!title) throw new Error('Vault item title is required to move it')
  const type =
    typeof input.type === 'string' && input.type.trim()
      ? input.type.trim().slice(0, 40)
      : 'login'
  const metadata = JSON.stringify(parsePreparedMetadata(input.metadata))
  const rawFields =
    input.fields && typeof input.fields === 'object' && !Array.isArray(input.fields)
      ? (input.fields as Record<string, unknown>)
      : {}
  const fields: Record<string, string | null> = {}
  for (const key of MOVE_VAULT_FIELD_KEYS) {
    const value = rawFields[key]
    if (value === undefined || value === null) fields[key] = null
    else if (typeof value === 'string') fields[key] = value
    else throw new Error('Invalid vault item field')
  }
  return { title, type, fields, metadata }
}

function normalizePreparedTotpPayload(raw: unknown): PreparedTotpMove | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid authenticator move payload')
  }
  const input = raw as Record<string, unknown>
  const account = typeof input.account === 'string' ? input.account.trim().slice(0, 200) : ''
  if (!account) throw new Error('Authenticator account is required to move it')
  if (typeof input.encryptedSecret !== 'string' || !input.encryptedSecret) {
    throw new Error('Encrypted authenticator secret is required to move it')
  }
  const metadata = JSON.stringify(parsePreparedMetadata(input.metadata))
  return { account, encryptedSecret: input.encryptedSecret, metadata }
}

async function assertPreparedItemKey(
  metadata: Record<string, unknown>,
  targetWorkspaceId: string | null,
): Promise<void> {
  const rawScheme = metadata.keyScheme
  const keyWorkspaceId = metadata.keyWorkspaceId
  const keyId = metadata.keyId
  const keyEpoch = metadata.keyEpoch
  const hasWorkspaceKey = rawScheme !== undefined && rawScheme !== null
  let boundaryKeyId: string | null = null
  let boundaryEpoch = 0
  if (hasWorkspaceKey) {
    if (
      rawScheme !== 'wdek_v1' ||
      !targetWorkspaceId ||
      keyWorkspaceId !== targetWorkspaceId ||
      typeof keyId !== 'string' ||
      !keyId ||
      keyId.length > 128 ||
      typeof keyEpoch !== 'number' ||
      !Number.isInteger(keyEpoch) ||
      keyEpoch < 1
    ) {
      throw new Error('Item encryption is not bound to the target workspace')
    }
    boundaryKeyId = keyId
    boundaryEpoch = keyEpoch
  }
  if (!targetWorkspaceId) return
  const target = (
    await db
      .select({ keyScheme: workspaces.keyScheme })
      .from(workspaces)
      .where(eq(workspaces.id, targetWorkspaceId))
      .limit(1)
  ).at(0)
  if (!target) throw new Error('Workspace not found')
  if (!target.keyScheme || target.keyScheme === 'legacy') {
    if (hasWorkspaceKey) {
      throw new Error('Legacy workspaces cannot use a workspace key')
    }
    return
  }
  if (!boundaryKeyId) {
    throw new Error('Encrypt this item with the workspace key before moving it')
  }
  const key = (
    await db
      .select({ id: workspaceKeys.id, epoch: workspaceKeys.epoch })
      .from(workspaceKeys)
      .where(
        and(
          eq(workspaceKeys.id, boundaryKeyId),
          eq(workspaceKeys.workspaceId, targetWorkspaceId),
        ),
      )
      .limit(1)
  ).at(0)
  if (!key || key.epoch !== boundaryEpoch) {
    throw new Error('Item encryption is not bound to the target workspace')
  }
}

function metadataForPreparedMove(
  previousRaw: string | null | undefined,
  incoming: Record<string, unknown>,
  targetWorkspaceId: string | null,
  updatedAt: string,
  stripLegacyVaultFields: boolean,
): string {
  const previous = parseJsonObject(previousRaw)
  const nextIncoming = { ...incoming }
  for (const key of MOVE_KEY_METADATA_KEYS) delete previous[key]
  if (stripLegacyVaultFields) {
    for (const key of MOVE_VAULT_LEGACY_METADATA_KEYS) {
      delete previous[key]
      delete nextIncoming[key]
    }
  }
  return JSON.stringify({
    ...previous,
    ...nextIncoming,
    isWorkspace: Boolean(targetWorkspaceId),
    workspaceId: targetWorkspaceId,
    projectId: targetWorkspaceId,
    updatedAt,
  })
}

export type MoveObjectResult = {
  success: true
  entityKind: CanonicalObjectKind
  entityId: string
  workspaceId: string | null
  isWorkspace: boolean
  updatedAt: string
  previousWorkspaceId: string | null
  entity: JsonObject
  row: JsonObject
}

const KIND_ALIASES: Record<string, CanonicalObjectKind> = {
  note: 'note',
  notes: 'note',
  idea: 'note',
  ideas: 'note',
  goal: 'goal',
  goals: 'goal',
  task: 'goal',
  tasks: 'goal',
  event: 'event',
  events: 'event',
  calendar_event: 'event',
  form: 'form',
  forms: 'form',
  credential: 'credential',
  credentials: 'credential',
  password: 'credential',
  passwords: 'credential',
  secret: 'credential',
  secrets: 'credential',
  vault: 'credential',
  vault_item: 'credential',
  vault_items: 'credential',
  totp: 'totp',
  totps: 'totp',
  totp_secret: 'totp',
  totp_secrets: 'totp',
  flow: 'flow',
  flows: 'flow',
  workflow: 'flow',
  workflows: 'flow',
  agent: 'agent_session',
  agent_session: 'agent_session',
  agentic_session: 'agent_session',
  agentic_sessions: 'agent_session',
  agentsession: 'agent_session',
  'agent-session': 'agent_session',
  agent_sessions: 'agent_session',
}

const JOIN_KINDS: Record<CanonicalObjectKind, string[]> = {
  note: ['note', 'notes', 'idea', 'ideas'],
  goal: ['goal', 'goals', 'task', 'tasks'],
  event: ['event', 'events', 'calendar_event'],
  form: ['form', 'forms'],
  credential: [
    'credential',
    'credentials',
    'password',
    'passwords',
    'secret',
    'secrets',
    'vault',
    'vault_item',
    'vault_items',
  ],
  totp: ['totp', 'totps', 'totp_secret', 'totp_secrets'],
  flow: ['flow', 'flows', 'workflow', 'workflows'],
  agent_session: [
    'agent_session',
    'agentic_session',
    'agentic_sessions',
    'agentsession',
    'agent-session',
    'agent_sessions',
  ],
}

export function canonicalObjectKind(kind: string): CanonicalObjectKind | null {
  const key = String(kind).trim().toLowerCase()
  return KIND_ALIASES[key] ?? null
}

function normalizeTargetWorkspace(raw: unknown, userId: string): string | null {
  if (raw === null || raw === undefined) return null
  const value = String(raw).trim()
  const lower = value.toLowerCase()
  if (
    lower === 'personal' ||
    lower === 'inbox' ||
    lower === 'default' ||
    lower === 'guest' ||
    value === userId
  ) {
    return null
  }
  return value.slice(0, 100)
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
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

function parseTags(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((tag): tag is string => typeof tag === 'string')
      .map((tag) => tag.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function metadataForWorkspace(
  raw: string | null | undefined,
  workspaceId: string | null,
  updatedAt: string,
): string {
  return JSON.stringify({
    ...parseJsonObject(raw),
    isWorkspace: Boolean(workspaceId),
    workspaceId,
    projectId: workspaceId,
    updatedAt,
  })
}

function tagsForWorkspace(
  raw: string | null | undefined,
  workspaceId: string | null,
): string {
  const existing = parseTags(raw).filter((tag) => {
    const lower = tag.toLowerCase()
    return !(
      lower.startsWith('project:') ||
      lower.startsWith('workspace:') ||
      lower.startsWith('ws:')
    )
  })
  if (workspaceId) existing.push(`project:${workspaceId}`)
  return JSON.stringify(Array.from(new Set(existing)))
}

async function oldWorkspaceIdForEntity(
  entityId: string,
  canonicalKind: CanonicalObjectKind,
  fallback: string | null,
): Promise<string | null> {
  const rows = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, entityId),
        inArray(workspaceObjects.entityKind, JOIN_KINDS[canonicalKind]),
      ),
    )
    .limit(1)
  return rows.at(0)?.workspaceId ?? fallback
}

async function linkedWorkspaceIdsForObject(
  entityId: string,
  canonicalKind: CanonicalObjectKind,
): Promise<string[]> {
  const rows = await db
    .select({ workspaceId: workspaceObjects.workspaceId })
    .from(workspaceObjects)
    .where(
      and(
        eq(workspaceObjects.entityId, entityId),
        inArray(workspaceObjects.entityKind, JOIN_KINDS[canonicalKind]),
      ),
    )
    .limit(20)
  return Array.from(new Set(rows.map((row) => row.workspaceId).filter(Boolean)))
}

async function moveWorkspaceObjectRow(
  canonicalKind: CanonicalObjectKind,
  entityId: string,
  targetWorkspaceId: string | null,
  userId: string,
  now: string,
  prepared: MovePreparedPayload,
): Promise<Record<string, unknown>> {
  switch (canonicalKind) {
    case 'note': {
      const row = (await db.select().from(ideas).where(eq(ideas.id, entityId)).limit(1)).at(0)
      if (!row) throw new Error('Idea not found')
      if (row.workspaceId) {
        if (row.isEncrypted) {
          if (!(await canWriteWithWorkspaceKeychain(userId, row.workspaceId))) {
            throw new Error('You do not have access to this idea')
          }
        } else if (!(await canWriteToWorkspace(userId, row.workspaceId))) {
          throw new Error('You do not have access to this idea')
        }
      } else if (
        row.userId !== userId &&
        !(await canAccessPersonalWorkspaceEntity(
          userId,
          row.userId,
          'write',
          Boolean(row.isEncrypted),
        ))
      ) {
        throw new Error('You do not have access to this idea')
      }
      const metadata = metadataForWorkspace(row.metadata, targetWorkspaceId, now)
      const tags = tagsForWorkspace(row.tags, targetWorkspaceId)
      await db
        .update(ideas)
        .set({
          isWorkspace: Boolean(targetWorkspaceId),
          workspaceId: targetWorkspaceId,
          tags,
          metadata,
          updatedAt: now,
        })
        .where(eq(ideas.id, entityId))
      return {
        id: row.id,
        title: row.title,
        content: row.content,
        summary: row.summary,
        tags: parseTags(tags),
        isPinned: Boolean(row.isPinned),
        isPublic: Boolean(row.isPublic),
        isLocked: Boolean(row.isLocked),
        isEncrypted: Boolean(row.isEncrypted),
        workspaceId: targetWorkspaceId,
        isWorkspace: Boolean(targetWorkspaceId),
        createdAt: row.createdAt,
        updatedAt: now,
      }
    }
    case 'goal': {
      const row = (await db.select().from(goals).where(eq(goals.id, entityId)).limit(1)).at(0)
      if (!row) throw new Error('Goal not found')
      if (row.workspaceId) {
        if (row.isEncrypted) {
          if (!(await canWriteWithWorkspaceKeychain(userId, row.workspaceId))) {
            throw new Error('You do not have access to this goal')
          }
        } else if (!(await canWriteToWorkspace(userId, row.workspaceId))) {
          throw new Error('You do not have access to this goal')
        }
      } else if (
        row.userId !== userId &&
        !(await canAccessPersonalWorkspaceEntity(
          userId,
          row.userId,
          'write',
          Boolean(row.isEncrypted),
        ))
      ) {
        throw new Error('You do not have access to this goal')
      }
      const metadata = metadataForWorkspace(row.metadata, targetWorkspaceId, now)
      const tags = tagsForWorkspace(row.tags, targetWorkspaceId)
      await db
        .update(goals)
        .set({
          isWorkspace: Boolean(targetWorkspaceId),
          workspaceId: targetWorkspaceId,
          projectId: targetWorkspaceId,
          tags,
          metadata,
          updatedAt: now,
        })
        .where(eq(goals.id, entityId))
      return {
        id: row.id,
        title: row.title,
        description: row.description ?? '',
        status: row.status,
        priority: row.priority ?? 'medium',
        dueDate: row.dueDate,
        completedAt: row.completedAt,
        workspaceId: targetWorkspaceId,
        tags: parseTags(tags),
        isPublic: parseJsonObject(metadata).isPublic === true,
        reminderEnabled: isReminderEnabled(metadata),
        createdAt: row.createdAt,
        updatedAt: now,
      }
    }
    case 'event': {
      const row = (await db.select().from(events).where(eq(events.id, entityId)).limit(1)).at(0)
      if (!row) throw new Error('Event not found')
      if (row.workspaceId) {
        if (!(await canWriteToWorkspace(userId, row.workspaceId))) {
          throw new Error('You do not have access to this event')
        }
      } else if (
        row.creatorId !== userId &&
        !(await canAccessPersonalWorkspaceEntity(userId, row.creatorId, 'write'))
      ) {
        throw new Error('You do not have access to this event')
      }
      const metadata = metadataForWorkspace(row.metadata, targetWorkspaceId, now)
      await db
        .update(events)
        .set({
          isWorkspace: Boolean(targetWorkspaceId),
          workspaceId: targetWorkspaceId,
          metadata,
          updatedAt: now,
        })
        .where(eq(events.id, entityId))
      return {
        id: row.id,
        title: row.title,
        description: row.description ?? '',
        startTime: row.startTime,
        endTime: row.endTime,
        location: row.location,
        meetingUrl: row.meetingUrl,
        isAllDay: Boolean(row.isAllDay),
        isPublic: Boolean(row.isPublic),
        workspaceId: targetWorkspaceId,
        status: row.status,
        reminderEnabled: isReminderEnabled(metadata),
        createdAt: row.createdAt,
        updatedAt: now,
      }
    }
    case 'form': {
      await ensureFormResponseMetaSchema()
      const row = (await db.select().from(forms).where(eq(forms.id, entityId)).limit(1)).at(0)
      if (!row) throw new Error('Form not found')
      if (row.workspaceId) {
        if (!(await canWriteToWorkspace(userId, row.workspaceId))) {
          throw new Error('You do not have access to this form')
        }
      } else if (
        row.userId !== userId &&
        !(await canAccessPersonalWorkspaceEntity(userId, row.userId, 'write'))
      ) {
        throw new Error('You do not have access to this form')
      }
      const metadata = metadataForWorkspace(row.metadata, targetWorkspaceId, now)
      await db
        .update(forms)
        .set({
          isWorkspace: Boolean(targetWorkspaceId),
          workspaceId: targetWorkspaceId,
          metadata,
          updatedAt: now,
        })
        .where(eq(forms.id, entityId))
      const [{ total }] = await db
        .select({ total: count() })
        .from(formResponses)
        .where(eq(formResponses.formId, entityId))
      let fieldCount = 0
      for (const raw of [row.fields, row.schemaJson]) {
        if (!raw) continue
        try {
          const parsed: unknown = JSON.parse(raw)
          if (Array.isArray(parsed)) {
            fieldCount = parsed.length
            break
          }
          if (parsed && typeof parsed === 'object' && 'fields' in parsed) {
            const inner = (parsed as { fields?: unknown }).fields
            if (Array.isArray(inner)) {
              fieldCount = inner.length
              break
            }
          }
        } catch {
          continue
        }
      }
      return {
        id: row.id,
        title: row.title,
        description: row.description ?? '',
        isPublic: Boolean(row.isPublic),
        isPublished: Boolean(row.isPublished),
        isClosed: Boolean(row.isClosed),
        isPoll: Boolean(row.isPoll),
        pollPublicVotes: Boolean(row.pollPublicVotes),
        pollPublicIdentity: Boolean(row.pollPublicIdentity),
        allowResponseEdit: row.allowResponseEdit !== false,
        allowMultipleSubmissions: Boolean(row.allowMultipleSubmissions),
        closesAt: normalizeFormClosesAt(row.closesAt),
        status: row.status,
        workspaceId: targetWorkspaceId,
        fieldCount,
        responseCount: Number(total),
        createdAt: row.createdAt,
        updatedAt: now,
      }
    }
    case 'flow': {
      const row = (
        await db.select().from(workflows).where(eq(workflows.id, entityId)).limit(1)
      ).at(0)
      if (!row || row.ownerId !== userId) throw new Error('Flow not found')
      const flowWorkspaceIds = new Set<string>(
        await linkedWorkspaceIdsForObject(entityId, 'flow'),
      )
      const metadataWorkspaceId = flowWorkspaceIdFromMetadata(row.metadata)
      if (metadataWorkspaceId) flowWorkspaceIds.add(metadataWorkspaceId)
      for (const workspaceId of flowWorkspaceIds) {
        if (!(await canWriteToWorkspace(userId, workspaceId))) {
          throw new Error('Flow not found')
        }
      }
      const metadata = flowMetadataWithWorkspace(row.metadata, targetWorkspaceId, now)
      await db
        .update(workflows)
        .set({ metadata, updatedAt: now })
        .where(eq(workflows.id, row.id))
      return {
        ...toFlowDetail({ ...row, metadata, updatedAt: now }, true),
        isWorkspace: Boolean(targetWorkspaceId),
      }
    }
    case 'credential': {
      const row = (
        await db.select().from(vaultItems).where(eq(vaultItems.id, entityId)).limit(1)
      ).at(0)
      if (!row) throw new Error('Vault item not found')
      const credentialWorkspaceIds = new Set<string>(
        await linkedWorkspaceIdsForObject(entityId, 'credential'),
      )
      if (row.workspaceId) credentialWorkspaceIds.add(row.workspaceId)
      for (const workspaceId of credentialWorkspaceIds) {
        if (!(await canWriteWithWorkspaceKeychain(userId, workspaceId))) {
          throw new Error('Vault item not found')
        }
      }
      if (row.userId !== userId) throw new Error('Only the owner can move a vault item')
      const vault = prepared.vault!
      const incomingMeta = parseJsonObject(vault.metadata)
      await assertPreparedItemKey(incomingMeta, targetWorkspaceId)
      const metadata = metadataForPreparedMove(
        row.metadata,
        incomingMeta,
        targetWorkspaceId,
        now,
        true,
      )
      await db
        .update(vaultItems)
        .set({
          title: vault.title,
          type: vault.type,
          storageVersion: 2,
          encryptedData: '',
          isWorkspace: Boolean(targetWorkspaceId),
          workspaceId: targetWorkspaceId,
          metadata,
          username: vault.fields.username ?? null,
          password: vault.fields.password ?? null,
          url: vault.fields.url ?? null,
          notes: vault.fields.notes ?? null,
          customFields: vault.fields.customFields ?? null,
          cardNumber: vault.fields.cardNumber ?? null,
          cardholderName: vault.fields.cardholderName ?? null,
          cardExpiry: vault.fields.cardExpiry ?? null,
          cardCVV: vault.fields.cardCVV ?? null,
          cardPIN: vault.fields.cardPIN ?? null,
          updatedAt: now,
        })
        .where(eq(vaultItems.id, entityId))
      const updated = (
        await db.select().from(vaultItems).where(eq(vaultItems.id, entityId)).limit(1)
      ).at(0)
      return updated ? { ...vaultRowToSecret(updated), isWorkspace: Boolean(targetWorkspaceId) } : {}
    }
    case 'totp': {
      const row = (
        await db.select().from(totpSecrets).where(eq(totpSecrets.id, entityId)).limit(1)
      ).at(0)
      if (!row) throw new Error('Smart code not found')
      const totpWorkspaceIds = new Set<string>(
        await linkedWorkspaceIdsForObject(entityId, 'totp'),
      )
      const totpMeta = parseJsonObject(row.metadata)
      const totpWorkspaceId =
        typeof totpMeta.workspaceId === 'string' && totpMeta.workspaceId.trim()
          ? totpMeta.workspaceId.trim()
          : null
      if (totpWorkspaceId) totpWorkspaceIds.add(totpWorkspaceId)
      for (const workspaceId of totpWorkspaceIds) {
        if (!(await canWriteWithWorkspaceKeychain(userId, workspaceId))) {
          throw new Error('Smart code not found')
        }
      }
      if (row.userId !== userId) throw new Error('Only the owner can move this smart code')
      const totp = prepared.totp!
      const incomingMeta = parseJsonObject(totp.metadata)
      await assertPreparedItemKey(incomingMeta, targetWorkspaceId)
      const metadata = metadataForPreparedMove(
        row.metadata,
        incomingMeta,
        targetWorkspaceId,
        now,
        false,
      )
      await db
        .update(totpSecrets)
        .set({
          account: totp.account,
          encryptedSecret: totp.encryptedSecret,
          metadata,
        })
        .where(eq(totpSecrets.id, entityId))
      const updated =
        (await db.select().from(totpSecrets).where(eq(totpSecrets.id, entityId)).limit(1)).at(0) ??
        row
      const meta = parseJsonObject(metadata)
      const digits = Number(meta.digits)
      const period = Number(meta.period)
      const str = (key: string) =>
        typeof meta[key] === 'string' && (meta[key]).trim()
          ? (meta[key])
          : null
      return {
        id: updated.id,
        createdAt: updated.createdAt,
        updatedAt: now,
        account: updated.account || str('accountName') || 'Authenticator',
        encryptedSecret: updated.encryptedSecret,
        accountName: str('accountName'),
        issuer: str('issuer'),
        url: str('url'),
        dek: str('dek'),
        algorithm: str('algorithm') ?? 'SHA1',
        digits: Number.isFinite(digits) && digits > 0 ? digits : 6,
        period: Number.isFinite(period) && period > 0 ? period : 30,
        workspaceId: targetWorkspaceId,
        workspaceIds: targetWorkspaceId ? [targetWorkspaceId] : [],
        isWorkspace: Boolean(targetWorkspaceId),
        metadata,
        isPublic: meta.isPublic === true,
        isGuest: meta.isGuest === true,
        isShared: meta.isShared === true,
      }
    }
    case 'agent_session': {
      const row = (
        await db.select().from(agenticSessions).where(eq(agenticSessions.id, entityId)).limit(1)
      ).at(0)
      if (!row) throw new Error('Session not found')
      if (row.userId !== userId) throw new Error('Session not found')
      const sessionWorkspaceIds = new Set<string>(
        await linkedWorkspaceIdsForObject(entityId, 'agent_session'),
      )
      if (row.workspaceId) sessionWorkspaceIds.add(row.workspaceId)
      if (row.projectId) sessionWorkspaceIds.add(row.projectId)
      for (const workspaceId of sessionWorkspaceIds) {
        if (!(await canWriteToWorkspace(userId, workspaceId))) {
          throw new Error('Session not found')
        }
      }
      const metadata = metadataForWorkspace(row.metadata, targetWorkspaceId, now)
      await db
        .update(agenticSessions)
        .set({
          isWorkspace: Boolean(targetWorkspaceId),
          workspaceId: targetWorkspaceId,
          projectId: targetWorkspaceId,
          metadata,
          updatedAt: now,
        })
        .where(eq(agenticSessions.id, entityId))
      return {
        id: row.id,
        title: row.sessionTitle ?? '',
        harness: row.harness,
        status: row.status,
        isPinned: Boolean(row.isPinned),
        isPublic: Boolean(row.isPublic),
        workspaceId: targetWorkspaceId,
        isWorkspace: Boolean(targetWorkspaceId),
        createdAt: row.createdAt,
        updatedAt: now,
      }
    }
  }
}

export const __serverFn_moveObjectToWorkspace_validator = (input: MoveObjectInput) => ({
    kind: String(input.kind).trim().toLowerCase(),
    id: String(input.id).trim(),
    targetWorkspaceId:
      input.targetWorkspaceId === undefined || input.targetWorkspaceId === null
        ? null
        : String(input.targetWorkspaceId).trim() || null,
    sourceWorkspaceId:
      input.sourceWorkspaceId === undefined || input.sourceWorkspaceId === null
        ? null
        : String(input.sourceWorkspaceId).trim() || null,
    vault: normalizePreparedVaultPayload(input.vault),
    totp: normalizePreparedTotpPayload(input.totp),
  })
export async function moveObjectForUser(
  userId: string,
  input: MoveObjectInput,
  actor?: BearerAuth | null,
): Promise<MoveObjectResult> {
    const data = __serverFn_moveObjectToWorkspace_validator(input)
    if (!userId) throw new Error('Sign in to move this item')
    const canonicalKind = canonicalObjectKind(data.kind)
    if (!canonicalKind) throw new Error('Unsupported object type')
    if (!data.id) throw new Error('Missing object id')
    const targetWorkspaceId = normalizeTargetWorkspace(data.targetWorkspaceId, userId)
    if (!oauthActorAllowsWorkspace(actor, targetWorkspaceId ?? userId)) {
      throw new Error(
        targetWorkspaceId
          ? 'This OAuth client is not allowed to access that workspace'
          : 'This OAuth client is not allowed to access your personal workspace',
      )
    }
    if (targetWorkspaceId) {
      const needsKeychain = canonicalKind === 'credential' || canonicalKind === 'totp'
      const permitted = needsKeychain
        ? await canWriteWithWorkspaceKeychain(userId, targetWorkspaceId)
        : await canWriteToWorkspace(userId, targetWorkspaceId)
      if (!permitted) {
        throw new Error(
          needsKeychain
            ? 'You do not have keychain access to that workspace'
            : 'You do not have access to that workspace',
        )
      }
    }

    if (canonicalKind === 'credential' && !data.vault) {
      throw new Error('Encrypted vault data is required to move this item')
    }
    if (canonicalKind === 'totp' && !data.totp) {
      throw new Error('Encrypted authenticator data is required to move this item')
    }

    const previousKnown = await oldWorkspaceIdForEntity(
      data.id,
      canonicalKind,
      data.sourceWorkspaceId,
    )
    const sourceWorkspaceIds = new Set<string>(
      [
        previousKnown,
        data.sourceWorkspaceId,
        ...(await linkedWorkspaceIdsForObject(data.id, canonicalKind)),
      ].filter((value): value is string => Boolean(value)),
    )
    if (sourceWorkspaceIds.size === 0) {
      if (!oauthActorAllowsWorkspace(actor, userId)) {
        throw new Error('This OAuth client is not allowed to access your personal workspace')
      }
    } else {
      for (const sourceWorkspaceId of sourceWorkspaceIds) {
        if (!oauthActorAllowsWorkspace(actor, sourceWorkspaceId)) {
          throw new Error('This OAuth client is not allowed to access that workspace')
        }
      }
    }

    const entity = await moveWorkspaceObjectRow(
      canonicalKind,
      data.id,
      targetWorkspaceId,
      userId,
      new Date().toISOString(),
      { vault: data.vault, totp: data.totp },
    )
    const entityId = String(entity.id ?? data.id)
    const updatedAt = String(entity.updatedAt ?? new Date().toISOString())

    // Move the object out of its source workspace only. Other joins (other
    // workspaces, external links) must survive a move.
    if (previousKnown) {
      await db
        .delete(workspaceObjects)
        .where(
          and(
            eq(workspaceObjects.entityId, entityId),
            inArray(workspaceObjects.entityKind, JOIN_KINDS[canonicalKind]),
            eq(workspaceObjects.workspaceId, previousKnown),
          ),
        )
    }

    if (targetWorkspaceId) {
      await db.insert(workspaceObjects).values({
        id: ulid(),
        workspaceId: targetWorkspaceId,
        entityKind: canonicalKind === 'credential' ? 'credential' : canonicalKind,
        entityId,
        userId,
        createdAt: updatedAt,
      })
    }

    const workspaceId = targetWorkspaceId
    await broadcastRealtimeEvent({
      userId,
      kind:
        canonicalKind === 'note'
          ? 'idea'
          : canonicalKind === 'credential'
            ? 'vault'
            : canonicalKind === 'agent_session'
              ? 'agent'
              : canonicalKind,
      rowId: entityId,
      action: 'update',
      workspaceId,
      tableId:
        canonicalKind === 'note'
          ? 'ideas'
          : canonicalKind === 'goal'
            ? 'goals'
            : canonicalKind === 'event'
              ? 'events'
              : canonicalKind === 'form'
                ? 'forms'
                : canonicalKind === 'flow'
                  ? 'workflows'
                  : canonicalKind === 'credential'
                    ? 'vault_items'
                    : canonicalKind === 'totp'
                      ? 'totp_secrets'
                      : 'agentic_sessions',
      payload: {
        ...entity,
        id: entityId,
        workspaceId,
        previousWorkspaceId: previousKnown,
        updatedAt,
      },
    })

    return {
      success: true,
      entityKind: canonicalKind,
      entityId,
      workspaceId,
      isWorkspace: Boolean(workspaceId),
      updatedAt,
      previousWorkspaceId: previousKnown,
      entity: entity as JsonObject,
      row: entity as JsonObject,
    }
}
export const __serverFn_moveObjectToWorkspace_handler = async ({
  data,
}: {
  data: ReturnType<typeof __serverFn_moveObjectToWorkspace_validator>
}): Promise<MoveObjectResult> => {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  const userId = session?.user.id ?? null
  if (!userId) throw new Error('Sign in to move this item')
  return moveObjectForUser(userId, data)
}
export const moveObjectToWorkspace = createServerFn({ method: 'POST' }).validator(__serverFn_moveObjectToWorkspace_validator).handler(__serverFn_moveObjectToWorkspace_handler)
